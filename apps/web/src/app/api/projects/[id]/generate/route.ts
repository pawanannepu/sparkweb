import {
  and,
  db,
  desc,
  designAttachments,
  eq,
  getPendingAttachmentsByIds,
  getThreadMemory,
  inArray,
  projects,
  promptMessages,
  promptThreads,
  snapshots,
  startOutlineBuildTransaction,
  type ThreadMemoryRecord,
} from "@spark/db";
import {
  enforceRuntimeInvariants,
  type FileOperation,
  type GenerationPlan,
  mergeOrPreserveDbWrapper,
  type PlanStep,
  type ProjectFile,
  type SnapshotFilesMap,
  STARTER_TEMPLATE_FILES,
} from "@spark/sandbox";
import {
  type AiProvider,
  connectedDatabaseInstructions,
  type DesignOutlinePayload,
  DesignOutlinePayloadSchema,
  formatConfirmedOutlineForPrompt,
  getEffectiveOutlinePayload,
  isAiProvider,
  MAX_DESIGN_IMAGES,
  PromptElementReferencesSchema,
  resolveModelProvider,
} from "@spark/shared";
import { generateText, streamText } from "ai";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  classifyProviderApiError,
  createAiLanguageModel,
  parseGeneratedFilesPayload,
  resolveProviderApiKey,
} from "@/lib/ai-provider";
import { getCurrentUser } from "@/lib/auth";
import { buildGenerationRequest, computeContextBudget, type HistoryMessage } from "@/lib/chat";
import { buildMockAppContent } from "@/lib/chat/mock-generation";
import {
  findRecentImageMessageId,
  generateAndApplyProjectTitle,
  type LoadedImage,
  loadMessageImages,
  loadThreadHistory,
  type ResolvedModel,
  resolveUtilityModel,
  updateThreadMemoryAfterTurn,
} from "@/lib/chat/services";
import { resolveModelCapabilities } from "@/lib/model-capabilities";
import { handleMultimodalRouteError } from "@/lib/multimodal/serializers";
import {
  buildRepairUserPrompt,
  GENERATION_SYSTEM_PROMPT,
  REPAIR_SYSTEM_PROMPT,
  SparkStreamParser,
  sanitizeGeneratedFileContent,
  validateGeneratedFileSyntax,
} from "@/lib/prompts";
import { loadDatabaseConnection } from "@/lib/publishing/publish-target";
import { isValidUuid } from "@/lib/utils";

export const dynamic = "force-dynamic";

const DEFAULT_IMAGE_PROMPT =
  "Build this interface from the attached reference image(s), matching its layout, colors, and typography as closely as possible.";

const MAX_WORKSPACE_FILES = 800;
const MAX_WORKSPACE_BYTES = 8 * 1024 * 1024;
const TITLE_WAIT_MS = 6_000;

const GenerateBodySchema = z.object({
  prompt: z.string().optional(),
  threadId: z.string().optional(),
  model: z.string().max(200).optional(),
  provider: z.string().optional(),
  activeFiles: z.array(z.string()).optional(),
  outlineId: z.string().optional(),
  editedOutline: z.unknown().optional(),
  attachmentIds: z.array(z.string()).max(MAX_DESIGN_IMAGES).optional(),
  visionOverride: z.boolean().optional(),
  /** Elements the user picked in the preview with the inspector. */
  selectedElements: PromptElementReferencesSchema.optional(),
  /** The client's live workspace: the source of truth even when no snapshot was saved yet. */
  workspaceFiles: z.record(z.string(), z.string()).optional(),
});

function isSafeWorkspacePath(path: string): boolean {
  if (!path || path.startsWith("/") || path.includes("\\")) return false;
  return path.split("/").every((seg) => seg.length > 0 && seg !== "." && seg !== "..");
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;

  // 1. Authenticate user
  const user = await getCurrentUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // 2. Validate request body
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsedBody = GenerateBodySchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return NextResponse.json(
      { error: parsedBody.error.issues[0]?.message ?? "Invalid generation request" },
      { status: 400 }
    );
  }
  const body = parsedBody.data;

  const outlineId = body.outlineId?.trim() ?? "";
  if (outlineId && !isValidUuid(outlineId)) {
    return NextResponse.json({ error: "Invalid outlineId" }, { status: 400 });
  }

  let validatedEditedOutline: DesignOutlinePayload | undefined;
  if (body.editedOutline !== undefined) {
    const parsedOutline = DesignOutlinePayloadSchema.safeParse(body.editedOutline);
    if (!parsedOutline.success) {
      return NextResponse.json(
        { error: parsedOutline.error.issues[0]?.message ?? "Invalid editedOutline payload" },
        { status: 400 }
      );
    }
    validatedEditedOutline = parsedOutline.data;
  }

  const attachmentIds = Array.from(new Set(body.attachmentIds ?? []));
  const selectedElements = body.selectedElements ?? [];
  for (const attachmentId of attachmentIds) {
    if (!isValidUuid(attachmentId)) {
      return NextResponse.json(
        { error: `Invalid attachment ID: ${attachmentId}` },
        { status: 400 }
      );
    }
  }
  if (attachmentIds.length > 0 && outlineId) {
    return NextResponse.json(
      { error: "Attach images to a new message, not to an outline build" },
      { status: 400 }
    );
  }

  let prompt = body.prompt?.trim() ?? "";
  if (!prompt && attachmentIds.length > 0) {
    prompt = DEFAULT_IMAGE_PROMPT;
  }
  if (!prompt && !outlineId) {
    return NextResponse.json({ error: "Prompt is required" }, { status: 400 });
  }

  let workspaceFiles: Record<string, string> | null = null;
  if (body.workspaceFiles) {
    const entries = Object.entries(body.workspaceFiles);
    const totalBytes = entries.reduce((sum, [, c]) => sum + c.length, 0);
    if (entries.length > MAX_WORKSPACE_FILES || totalBytes > MAX_WORKSPACE_BYTES) {
      return NextResponse.json(
        { error: "Workspace is too large to send as generation context" },
        { status: 413 }
      );
    }
    if (entries.some(([p]) => !isSafeWorkspacePath(p))) {
      return NextResponse.json({ error: "Invalid workspace file path" }, { status: 400 });
    }
    workspaceFiles = body.workspaceFiles;
  }

  // 3. Verify project ownership
  const projectRows = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, user.id)))
    .limit(1);

  const project = projectRows[0];
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  // 4. Resolve model provider and API key
  const isMockMode = process.env.MOCK_AI === "true" || process.env.NODE_ENV === "test";
  const rawModel = body.model?.trim() ?? "";
  if (!rawModel && !isMockMode) {
    return NextResponse.json(
      {
        error: "MODEL_REQUIRED",
        message: "Please select a live AI model before generating code.",
      },
      { status: 400 }
    );
  }

  const requestedModel = rawModel || "mock-model";
  const explicitProvider: AiProvider | undefined =
    typeof body.provider === "string" && isAiProvider(body.provider) ? body.provider : undefined;
  const provider = resolveModelProvider(requestedModel, explicitProvider);
  const capabilities = resolveModelCapabilities(provider, requestedModel);

  if (
    attachmentIds.length > 0 &&
    !isMockMode &&
    !capabilities.supportsVision &&
    !body.visionOverride
  ) {
    return NextResponse.json(
      {
        error: "VISION_MODEL_REQUIRED",
        code: "VISION_MODEL_REQUIRED",
        message: `${requestedModel} cannot read images. Switch to a vision-capable model to use your attachments.`,
      },
      { status: 400 }
    );
  }

  const apiKey = await resolveProviderApiKey({ userId: user.id, provider });

  if (!apiKey && !isMockMode) {
    return NextResponse.json(
      {
        error: "PROVIDER_KEY_MISSING",
        provider,
        message: `Please add your ${provider} API key in Settings or API Keys before generating code.`,
      },
      { status: 400 }
    );
  }

  // 5. Resolve prompt thread, record the turn, and confirm design outline when building from one
  let threadId = body.threadId;
  let assistantMessageId: string | undefined;
  let userMessageSeq: number | undefined;
  let historyBeforeSeq: number | undefined;
  let confirmedOutlineContext: string | null = null;
  let confirmedOutlinePayload: DesignOutlinePayload | null = null;

  if (outlineId) {
    try {
      const started = await startOutlineBuildTransaction(db, {
        projectId,
        outlineId,
        userId: user.id,
        editedOutline: validatedEditedOutline,
      });
      threadId = started.threadId;
      assistantMessageId = started.assistantMessage.id;
      historyBeforeSeq = started.assistantMessage.seq;
      userMessageSeq = started.assistantMessage.seq;
      const effectiveOutline = getEffectiveOutlinePayload({
        extractedOutline: started.outline.extractedOutline,
        editedOutline: started.outline.editedOutline,
      });
      confirmedOutlinePayload = effectiveOutline;
      confirmedOutlineContext = formatConfirmedOutlineForPrompt(effectiveOutline);
      if (!prompt) {
        prompt = started.sourceUserContent || effectiveOutline.appSummary;
      }
    } catch (err) {
      return handleMultimodalRouteError(err, "Failed to lock design outline for build");
    }
  } else {
    if (threadId) {
      if (!isValidUuid(threadId)) {
        return NextResponse.json({ error: "Invalid thread ID" }, { status: 400 });
      }
      const ownedThread = await db
        .select({ id: promptThreads.id })
        .from(promptThreads)
        .where(and(eq(promptThreads.id, threadId), eq(promptThreads.projectId, projectId)))
        .limit(1);
      if (ownedThread.length === 0) {
        return NextResponse.json({ error: "Thread not found" }, { status: 404 });
      }
    } else {
      const existingThreads = await db
        .select({ id: promptThreads.id })
        .from(promptThreads)
        .where(eq(promptThreads.projectId, projectId))
        .orderBy(promptThreads.createdAt)
        .limit(1);

      if (existingThreads.length > 0 && existingThreads[0]) {
        threadId = existingThreads[0].id;
      } else {
        const createdThread = await db
          .insert(promptThreads)
          .values({
            projectId,
            title: "Main thread",
          })
          .returning();
        threadId = createdThread[0]?.id;
      }
    }

    if (!threadId) {
      return NextResponse.json({ error: "Failed to resolve prompt thread" }, { status: 500 });
    }

    // Validate images before recording anything so a bad request leaves the thread untouched
    if (attachmentIds.length > 0) {
      try {
        await getPendingAttachmentsByIds(db, { projectId, threadId, attachmentIds });
      } catch (err) {
        return handleMultimodalRouteError(err, "Attached images are not available");
      }
    }

    // 6. Record user message
    const lastMessages = await db
      .select({ seq: promptMessages.seq })
      .from(promptMessages)
      .where(eq(promptMessages.threadId, threadId))
      .orderBy(desc(promptMessages.seq))
      .limit(1);

    const nextSeq = (lastMessages[0]?.seq ?? 0) + 1;
    userMessageSeq = nextSeq;
    historyBeforeSeq = nextSeq;

    const insertedUser = await db
      .insert(promptMessages)
      .values({
        threadId,
        seq: nextSeq,
        role: "user",
        content: prompt,
        ...(selectedElements.length > 0 ? { toolCalls: { selectedElements } } : {}),
        status: "completed",
      })
      .returning();
    const userMessageId = insertedUser?.[0]?.id;

    if (userMessageId && attachmentIds.length > 0) {
      await db
        .update(designAttachments)
        .set({ messageId: userMessageId })
        .where(
          and(
            inArray(designAttachments.id, attachmentIds),
            eq(designAttachments.threadId, threadId)
          )
        );
    }

    // 7. Create assistant message in streaming state
    const assistantResult = await db
      .insert(promptMessages)
      .values({
        threadId,
        seq: nextSeq + 1,
        role: "assistant",
        content: "",
        status: "streaming",
      })
      .returning();

    assistantMessageId = assistantResult[0]?.id;
  }

  // 8. Working memory: the client's live files win over the last verified snapshot,
  // because turns are only snapshotted after the preview verifies them.
  let currentFiles: SnapshotFilesMap = {};
  if (workspaceFiles) {
    currentFiles = Object.fromEntries(
      Object.entries(workspaceFiles).map(([path, content]) => [path, { content }])
    );
  } else if (project.currentSnapshotId) {
    const snapRows = await db
      .select({ files: snapshots.files })
      .from(snapshots)
      .where(eq(snapshots.id, project.currentSnapshotId))
      .limit(1);
    if (snapRows[0]?.files) {
      currentFiles = { ...snapRows[0].files };
    }
  }

  const resolvedThreadId = threadId;
  const chatModel: ResolvedModel | null = apiKey
    ? { provider, modelId: requestedModel, apiKey }
    : null;

  // 9. Prepare Server Sent Events response stream
  const responseStream = new TransformStream();
  const writer = responseStream.writable.getWriter();
  const encoder = new TextEncoder();
  let streamClosed = false;

  const sendEvent = async (type: string, data: unknown) => {
    if (streamClosed) return;
    try {
      const payload = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
      await writer.write(encoder.encode(payload));
    } catch {
      // Stream write error (e.g. client aborted)
    }
  };

  // Run generation loop asynchronously
  (async () => {
    let isCancelled = false;
    req.signal.addEventListener("abort", () => {
      isCancelled = true;
    });

    // Load short-term history and long-term memory up front; both are best effort.
    let history: HistoryMessage[] = [];
    let memory: ThreadMemoryRecord | null = null;
    if (resolvedThreadId && !isMockMode) {
      try {
        [history, memory] = await Promise.all([
          loadThreadHistory(resolvedThreadId, historyBeforeSeq),
          getThreadMemory(db, resolvedThreadId),
        ]);
      } catch (err) {
        console.warn("[generate] failed to load conversation context:", err);
      }
    }

    const utilityModelPromise: Promise<ResolvedModel | null> = isMockMode
      ? Promise.resolve(null)
      : resolveUtilityModel({ userId: user.id, fallback: chatModel }).catch(() => chatModel);

    // Name auto-named projects from the first request while code streams.
    let titlePromise: Promise<void> | null = null;
    if (project.nameSource === "auto") {
      const firstUserTurn = history.find((m) => m.role === "user");
      const firstPrompt = firstUserTurn?.content || prompt;
      const imageCount = firstUserTurn ? firstUserTurn.imageCount : attachmentIds.length;
      titlePromise = utilityModelPromise
        .then((utilityModel) =>
          generateAndApplyProjectTitle({
            projectId,
            userId: user.id,
            firstPrompt,
            imageCount,
            utilityModel,
          })
        )
        .then(async (name) => {
          if (name) await sendEvent("project_renamed", { name });
        })
        .catch(() => {});
    }

    let generationSucceeded = false;
    const generatedFiles: ProjectFile[] = [];
    const fileOps: FileOperation[] = [];
    let generationSummary = "";

    try {
      // Stage 1: Planning pass
      const planSteps: PlanStep[] = [
        {
          id: "step-1",
          title: "Reading your request and project",
          status: "running",
        },
        {
          id: "step-2",
          title: "Thinking",
          status: "pending",
        },
        {
          id: "step-3",
          title: "Verify build & open live preview",
          status: "pending",
        },
      ];

      await sendEvent("plan", {
        messageId: assistantMessageId,
        steps: planSteps,
      });

      if (isCancelled) {
        throw new Error("Generation cancelled by user");
      }

      // Stage 2: Code Generation & Streaming file operations
      let totalTokens = 1240;

      if (!isMockMode && apiKey) {
        // Images for this turn, plus the latest earlier reference if the user is iterating on it
        let images: LoadedImage[] = [];
        let priorImages: LoadedImage[] = [];
        if (resolvedThreadId && historyBeforeSeq !== undefined) {
          try {
            const currentUser = await db
              .select({ id: promptMessages.id })
              .from(promptMessages)
              .where(
                and(
                  eq(promptMessages.threadId, resolvedThreadId),
                  eq(promptMessages.seq, historyBeforeSeq),
                  eq(promptMessages.role, "user")
                )
              )
              .limit(1);
            if (currentUser[0] && attachmentIds.length > 0) {
              images = await loadMessageImages(currentUser[0].id);
            }
            if (capabilities.supportsVision || body.visionOverride) {
              const priorId = await findRecentImageMessageId(resolvedThreadId, historyBeforeSeq);
              if (priorId && images.length === 0) {
                priorImages = await loadMessageImages(priorId);
              }
            }
          } catch (err) {
            console.warn("[generate] failed to load image attachments:", err);
          }
        }
        if (attachmentIds.length > 0 && images.length === 0) {
          throw new Error(
            "Your attached images could not be read. Please re-attach them and try again."
          );
        }

        const connection = await loadDatabaseConnection(db, projectId).catch((err) => {
          console.warn("[generate] failed to load the database connection:", err);
          return null;
        });

        const request = buildGenerationRequest({
          systemPrompt: connection
            ? `${GENERATION_SYSTEM_PROMPT}\n\n${connectedDatabaseInstructions(connection.provider)}`
            : GENERATION_SYSTEM_PROMPT,
          prompt,
          history,
          memory,
          files: Object.fromEntries(
            Object.entries(currentFiles).map(([path, entry]) => [path, entry.content])
          ),
          budget: computeContextBudget(capabilities.contextLength),
          confirmedOutlineContext,
          images,
          priorImages,
          selectedElements,
        });

        const contextParts = [
          request.stats.filesShown > 0
            ? `${request.stats.filesShown} file${request.stats.filesShown === 1 ? "" : "s"}`
            : "empty project",
          request.stats.historyTurns > 0 ? `${request.stats.historyTurns} recent messages` : "",
          request.stats.hasMemory ? "project memory" : "",
          request.stats.imageCount > 0
            ? `${request.stats.imageCount} image${request.stats.imageCount === 1 ? "" : "s"}`
            : "",
        ].filter(Boolean);

        if (planSteps[0]) {
          planSteps[0].title = `Read context: ${contextParts.join(" · ")}`;
          planSteps[0].status = "completed";
        }
        if (planSteps[1]) planSteps[1].status = "running";
        await sendEvent("context", request.stats);
        await sendEvent("plan", { messageId: assistantMessageId, steps: planSteps });

        let streamError: unknown = null;

        const aiStream = streamText({
          model: createAiLanguageModel(provider, requestedModel, apiKey),
          abortSignal: req.signal,
          system: request.system,
          messages: request.messages,
          onError({ error }) {
            streamError = error;
          },
        });

        const parser = new SparkStreamParser();
        const streamedSummaryParts: string[] = [];
        let wroteFirstFile = false;

        const emitStreamEvent = async (
          ev: ReturnType<SparkStreamParser["push"]>[number]
        ): Promise<void> => {
          if (ev.type === "summary_delta") {
            streamedSummaryParts.push(ev.delta);
            await sendEvent("text_delta", {
              messageId: assistantMessageId,
              delta: ev.delta,
            });
          } else if (ev.type === "file_start") {
            const isNewFile = !(ev.path in currentFiles);
            if (planSteps[1]) {
              if (!wroteFirstFile) {
                wroteFirstFile = true;
              }
              planSteps[1].title = `${isNewFile ? "Creating" : "Editing"} ${ev.path}`;
              await sendEvent("plan", {
                messageId: assistantMessageId,
                steps: planSteps,
              });
            }
            await sendEvent("file_start", {
              path: ev.path,
            });
          } else if (ev.type === "file_delta") {
            await sendEvent("file_delta", {
              path: ev.path,
              delta: ev.delta,
            });
          } else if (ev.type === "file_complete") {
            const file: ProjectFile = { path: ev.path, content: ev.content };
            const isNewFile = !(file.path in currentFiles);
            generatedFiles.push(file);
            fileOps.push({
              path: file.path,
              op: "write",
              status: "completed",
              diff: `+ ${isNewFile ? "created" : "updated"} ${file.path} via ${requestedModel}`,
            });
            await sendEvent("file_op", {
              path: file.path,
              op: "write",
              content: file.content,
              diff: `+ ${isNewFile ? "created" : "updated"} ${file.path} via ${requestedModel}`,
            });
          }
        };

        // Reasoning models can think for minutes before the first text token, and some
        // providers do not stream that reasoning. Send elapsed time progress until text
        // arrives so the client never sits on a silent stream.
        const streamStartedAt = Date.now();
        let thinkingTimer: ReturnType<typeof setInterval> | null = setInterval(() => {
          const step = planSteps[1];
          if (!step) return;
          step.title = `Thinking… ${Math.round((Date.now() - streamStartedAt) / 1000)}s`;
          void sendEvent("plan", { messageId: assistantMessageId, steps: planSteps });
        }, 2000);
        const stopThinkingTimer = () => {
          if (thinkingTimer) clearInterval(thinkingTimer);
          thinkingTimer = null;
        };

        try {
          for await (const chunk of aiStream.textStream) {
            if (isCancelled) {
              throw new Error("Generation cancelled by user");
            }
            if (thinkingTimer) {
              stopThinkingTimer();
              if (planSteps[1]) {
                planSteps[1].title = "Writing reply";
                await sendEvent("plan", { messageId: assistantMessageId, steps: planSteps });
              }
            }
            const events = parser.push(chunk);
            for (const ev of events) {
              await emitStreamEvent(ev);
            }
          }
        } finally {
          stopThinkingTimer();
        }

        if (streamError) {
          throw streamError instanceof Error ? streamError : new Error(String(streamError));
        }

        const finalized = parser.finalize();
        for (const ev of finalized.fallbackEvents) {
          await emitStreamEvent(ev);
        }

        if (generatedFiles.length === 0) {
          throw new Error(
            "The model replied without any file changes. Please try again, rephrase the request, or pick a stronger coding model."
          );
        }

        // Pre-emit JSX/TS syntax validation & targeted inline repair pass before finishing
        const generatedMap = new Map<string, string>(
          generatedFiles.map((file) => [file.path, file.content])
        );
        for (let idx = 0; idx < generatedFiles.length; idx++) {
          const targetFile = generatedFiles[idx];
          if (!targetFile) continue;
          const syntaxCheck = validateGeneratedFileSyntax(targetFile.path, targetFile.content);
          if (!syntaxCheck.valid) {
            if (planSteps[1]) {
              planSteps[1].title = `Fixing syntax in ${targetFile.path}...`;
              await sendEvent("plan", {
                messageId: assistantMessageId,
                steps: planSteps,
              });
            }
            try {
              const repairPromptFiles: Record<string, string> = {};
              for (const [p, entry] of Object.entries(currentFiles)) {
                repairPromptFiles[p] = entry.content;
              }
              for (const [p, content] of generatedMap.entries()) {
                repairPromptFiles[p] = content;
              }
              const siblingEntries = Object.entries(repairPromptFiles)
                .filter(([p]) => p !== targetFile.path && p.startsWith("src/"))
                .slice(0, 4)
                .map(([path, content]) => ({ path, content }));

              const fixedResult = await generateText({
                model: createAiLanguageModel(provider, requestedModel, apiKey),
                abortSignal: req.signal,
                system: REPAIR_SYSTEM_PROMPT,
                prompt: buildRepairUserPrompt({
                  category: "syntax",
                  message: syntaxCheck.message,
                  line: syntaxCheck.line,
                  column: syntaxCheck.column,
                  failingFile: targetFile,
                  importedSiblingFiles: siblingEntries,
                }),
              });

              const parsedFix = parseGeneratedFilesPayload(fixedResult.text);
              const replacement =
                parsedFix?.files.find((f) => f.path === targetFile.path) ?? parsedFix?.files[0];
              if (replacement?.content) {
                const sanitizedFix = sanitizeGeneratedFileContent(
                  targetFile.path,
                  replacement.content
                );
                if (validateGeneratedFileSyntax(targetFile.path, sanitizedFix).valid) {
                  const fixedFile: ProjectFile = { path: targetFile.path, content: sanitizedFix };
                  generatedFiles[idx] = fixedFile;
                  generatedMap.set(targetFile.path, sanitizedFix);
                  const opIdx = fileOps.findIndex((op) => op.path === targetFile.path);
                  const nextOp: FileOperation = {
                    path: targetFile.path,
                    op: "write",
                    status: "completed",
                    diff: `+ auto-fixed syntax in ${targetFile.path}`,
                  };
                  if (opIdx >= 0) fileOps[opIdx] = nextOp;
                  else fileOps.push(nextOp);

                  await sendEvent("file_op", {
                    path: targetFile.path,
                    op: "write",
                    content: sanitizedFix,
                    diff: nextOp.diff,
                  });
                }
              }
            } catch {
              // Keep client-side self-healing available if inline syntax fix fails
            }
          }
        }

        // Ensure src/lib/db.ts exports Sparkweb's PGlite wrapper while preserving custom AI exports
        const generatedDbContent = generatedMap.get("src/lib/db.ts");
        const canonicalDbEntry = STARTER_TEMPLATE_FILES["src/lib/db.ts"];
        if (generatedDbContent && canonicalDbEntry) {
          const normalizedDbContent = mergeOrPreserveDbWrapper(
            generatedDbContent,
            canonicalDbEntry.content
          );
          if (normalizedDbContent !== generatedDbContent) {
            const repairedDbFile: ProjectFile = {
              path: "src/lib/db.ts",
              content: normalizedDbContent,
            };
            const dbIdx = generatedFiles.findIndex((f) => f.path === "src/lib/db.ts");
            if (dbIdx >= 0) generatedFiles[dbIdx] = repairedDbFile;
            else generatedFiles.push(repairedDbFile);
            generatedMap.set("src/lib/db.ts", normalizedDbContent);
            const opIdx = fileOps.findIndex((op) => op.path === "src/lib/db.ts");
            const dbOp: FileOperation = {
              path: "src/lib/db.ts",
              op: "write",
              status: "completed",
              diff: "+ normalized PGlite wrapper in src/lib/db.ts",
            };
            if (opIdx >= 0) fileOps[opIdx] = dbOp;
            else fileOps.push(dbOp);
            await sendEvent("file_op", {
              path: "src/lib/db.ts",
              op: "write",
              content: normalizedDbContent,
              diff: dbOp.diff,
            });
          }
        }

        // Materialize essential Vite/WebContainer runtime files only when omitted on empty projects
        const importsLocalDb = generatedFiles.some((f) =>
          /from\s+["'](?:\.\/|\.\.\/)*lib\/db["']/.test(f.content)
        );
        const essentialRuntimePaths = [
          "package.json",
          "index.html",
          "vite.config.ts",
          "tailwind.config.js",
          "postcss.config.js",
          "src/index.css",
          "src/main.tsx",
          "plugins/spark-inspector.js",
          "src/spark-inspector-client.ts",
          "src/spark-db-bridge.ts",
          ...(importsLocalDb ? ["src/lib/db.ts"] : []),
        ];

        for (const runtimePath of essentialRuntimePaths) {
          if (runtimePath in currentFiles || generatedMap.has(runtimePath)) {
            continue;
          }
          const runtimeEntry = STARTER_TEMPLATE_FILES[runtimePath];
          if (!runtimeEntry) continue;
          await sendEvent("file_start", { path: runtimePath });
          const runtimeFile: ProjectFile = { path: runtimePath, content: runtimeEntry.content };
          generatedFiles.push(runtimeFile);
          generatedMap.set(runtimePath, runtimeEntry.content);
          fileOps.push({
            path: runtimePath,
            op: "write",
            status: "completed",
            diff: `+ created runtime ${runtimePath}`,
          });
          await sendEvent("file_op", {
            path: runtimePath,
            op: "write",
            content: runtimeEntry.content,
            diff: `+ created runtime ${runtimePath}`,
          });
        }

        // Keep the build toolchain installable: models often rewrite vite.config.ts or pin
        // clashing versions in package.json, which makes npm install fail in the WebContainer
        const projectContents: Record<string, string> = {};
        for (const [p, entry] of Object.entries(currentFiles)) projectContents[p] = entry.content;
        for (const [p, content] of generatedMap.entries()) projectContents[p] = content;
        const runtimeFixes = enforceRuntimeInvariants(projectContents);
        for (const [fixPath, fixedContent] of Object.entries(runtimeFixes)) {
          const fixedFile: ProjectFile = { path: fixPath, content: fixedContent };
          const fileIdx = generatedFiles.findIndex((f) => f.path === fixPath);
          if (fileIdx >= 0) generatedFiles[fileIdx] = fixedFile;
          else generatedFiles.push(fixedFile);
          generatedMap.set(fixPath, fixedContent);
          const fixOp: FileOperation = {
            path: fixPath,
            op: "write",
            status: "completed",
            diff: `+ kept sandbox runtime intact in ${fixPath}`,
          };
          const opIdx = fileOps.findIndex((op) => op.path === fixPath);
          if (opIdx >= 0) fileOps[opIdx] = fixOp;
          else fileOps.push(fixOp);
          await sendEvent("file_op", {
            path: fixPath,
            op: "write",
            content: fixedContent,
            diff: fixOp.diff,
          });
        }

        if (finalized.summary) {
          generationSummary = finalized.summary;
        } else if (streamedSummaryParts.length > 0) {
          generationSummary = streamedSummaryParts.join("").trim();
        }

        try {
          const usage = await aiStream.totalUsage;
          if (typeof usage?.totalTokens === "number") {
            totalTokens = usage.totalTokens;
          }
        } catch {
          // Keep default token estimate if provider omits usage
        }
      } else {
        // Deterministic mock / test generation
        if (planSteps[0]) planSteps[0].status = "completed";
        const updatedAppContent = buildMockAppContent({
          prompt,
          currentAppContent: currentFiles["src/App.tsx"]?.content || "",
          confirmedOutlinePayload,
        });
        generationSummary = `Built an app for "${prompt.slice(0, 80)}" in src/App.tsx.`;

        generatedFiles.push({
          path: "src/App.tsx",
          content: updatedAppContent,
        });

        fileOps.push({
          path: "src/App.tsx",
          op: "write",
          status: "completed",
          diff: `+ updated App component matching prompt`,
        });

        await sendEvent("file_op", {
          path: "src/App.tsx",
          op: "write",
          content: updatedAppContent,
        });
      }

      if (!generationSummary) {
        const count = generatedFiles.length;
        generationSummary = `Updated ${count} file${count === 1 ? "" : "s"}.`;
      }

      // Stream text chunk
      await sendEvent("text", {
        chunk: generationSummary,
      });

      // Stage 3: Snapshot Persistence & Finish
      if (planSteps[1]) {
        const count = generatedFiles.length;
        planSteps[1].title = `Wrote ${count} file${count === 1 ? "" : "s"}`;
        planSteps[1].status = "completed";
      }
      if (planSteps[2]) {
        planSteps[2].status = isMockMode ? "completed" : "running";
      }
      await sendEvent("plan", {
        messageId: assistantMessageId,
        steps: planSteps,
      });

      if (isCancelled) {
        throw new Error("Generation cancelled by user");
      }

      // Update assistant message with generation metadata; persistence of snapshot
      // is deferred until the client verifies health in the live preview (AC-2)
      if (assistantMessageId) {
        const generationMeta: GenerationPlan = {
          plan: planSteps,
          fileOperations: fileOps,
          model: requestedModel,
          provider,
          totalTokens,
        };

        await db
          .update(promptMessages)
          .set({
            content: generationSummary,
            status: "streaming",
            toolCalls: generationMeta as unknown as Record<string, unknown>,
          })
          .where(eq(promptMessages.id, assistantMessageId));
      }

      generationSucceeded = true;

      // Give a fast title a chance to land before the stream closes.
      if (titlePromise) {
        await Promise.race([
          titlePromise,
          new Promise<void>((resolve) => setTimeout(resolve, TITLE_WAIT_MS)),
        ]);
      }

      // Emit finish event with messageId for deferred snapshot verification (AC-2)
      await sendEvent("finish", {
        messageId: assistantMessageId,
        summary: generationSummary,
        files: Array.from(new Set(fileOps.map((op) => op.path))),
      });
    } catch (err: unknown) {
      const classified = classifyProviderApiError(err, provider);
      const cancelled = isCancelled || req.signal.aborted;
      if (!cancelled) console.error("Generation stream error:", err);

      if (assistantMessageId) {
        await db
          .update(promptMessages)
          .set({
            status: "failed",
            content: cancelled ? "Stopped before any changes were applied." : "",
            toolCalls: { error: cancelled ? "Cancelled by user" : classified.message },
          })
          .where(eq(promptMessages.id, assistantMessageId))
          .catch(() => {});
      }

      await sendEvent("error", {
        error: classified.code,
        provider: classified.provider,
        message: classified.message || "An error occurred during code generation",
      });
    } finally {
      streamClosed = true;
      await writer.close().catch(() => {});
    }

    // Post-turn: fold the finished turn into long-term memory (after the client is released).
    if (titlePromise) await titlePromise;
    if (generationSucceeded && resolvedThreadId && userMessageSeq !== undefined && !isMockMode) {
      const utilityModel = await utilityModelPromise;
      await updateThreadMemoryAfterTurn({
        threadId: resolvedThreadId,
        utilityModel,
        turn: {
          seq: (userMessageSeq ?? 0) + 1,
          userPrompt: prompt,
          assistantSummary: generationSummary,
          filesChanged: Array.from(new Set(fileOps.map((op) => op.path))),
          imageCount: attachmentIds.length,
        },
      });
    }
  })();

  return new Response(responseStream.readable, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
