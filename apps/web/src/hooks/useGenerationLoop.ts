"use client";

import { computeErrorFingerprint, normalizeDiagnosticFilename } from "@spark/sandbox";
import {
  type AiProvider,
  type DesignAttachmentDto,
  type DesignOutlineDto,
  type DesignOutlinePayload,
  type FileOperation,
  type HealingAttempt,
  type HealingCategory,
  type HealingTelemetry,
  isAiProvider,
  type PlanStep,
  type PreviewErrorPayload,
  type PreviewHealthStatusPayload,
  type ProjectFile,
  type PromptElementReference,
  resolveModelProvider,
  type ThreadMessageDto,
} from "@spark/shared";
import { useCallback, useRef, useState } from "react";

export interface ExtractionErrorState {
  message: string;
  code?: string;
  suggestion?: string;
}

export interface OutlineExtractionTurnResult {
  outline: DesignOutlineDto;
  userMessage: ThreadMessageDto;
  outlineMessage: ThreadMessageDto;
  attachments: DesignAttachmentDto[];
}

export interface ExtractOutlineParams {
  prompt: string;
  model?: string;
  threadId?: string;
  attachmentIds: string[];
  sourceUrl?: string;
  visionOverride?: boolean;
}

export interface SubmitBuildFromOutlineParams {
  outlineId: string;
  editedOutline?: DesignOutlinePayload;
  model?: string;
  promptSummary?: string;
}

export type TurnPhase =
  | "idle"
  | "thinking"
  | "writing"
  | "verifying"
  | "repairing"
  | "done"
  | "failed"
  | "stopped";

export interface ContextStats {
  historyTurns: number;
  filesShown: number;
  filesOmitted: number;
  hasMemory: boolean;
  imageCount: number;
}

/** Outcome of a finished turn, reported once the preview has been verified (or gave up). */
export interface TurnResult {
  kind: "generation" | "repair";
  messageId: string | null;
  summary: string;
  files: string[];
  verification: "clean" | "healed" | "exhausted";
  snapshotId: string | null;
  repairs: number;
}

export interface SubmitPromptOptions {
  attachmentIds?: string[];
  visionOverride?: boolean;
  /** Elements picked in the preview with the inspector; the turn targets them. */
  selectedElements?: PromptElementReference[];
}

export interface UseGenerationLoopOptions {
  projectId: string;
  threadId?: string;
  getCurrentFiles?: () => Record<string, string>;
  requestHealthCheck?: (timeoutMs?: number) => Promise<PreviewHealthStatusPayload>;
  onFileChange?: (file: ProjectFile) => void;
  onFinish?: (snapshotId: string, treeHash: string) => void;
  onError?: (error: string) => void;
  onProviderKeyMissing?: (provider: AiProvider) => void;
  onHealingTelemetryChange?: (telemetry: HealingTelemetry) => void;
  onTurnComplete?: (result: TurnResult) => void;
  onProjectRenamed?: (name: string) => void;
}

export interface UseGenerationLoopReturn {
  turnPhase: TurnPhase;
  turnStartedAt: number | null;
  contextStats: ContextStats | null;
  isStreaming: boolean;
  isExtractingOutline: boolean;
  extractionError: ExtractionErrorState | null;
  clearExtractionError: () => void;
  streamingAssistantText: string;
  streamingFileContents: Record<string, string>;
  activeStreamingFilePath: string | null;
  planSteps: PlanStep[];
  fileOperations: FileOperation[];
  activeFiles: ProjectFile[];
  error: string | null;
  healingTelemetry: HealingTelemetry;
  submitPrompt: (prompt: string, model?: string, options?: SubmitPromptOptions) => Promise<void>;
  extractOutline: (params: ExtractOutlineParams) => Promise<OutlineExtractionTurnResult | null>;
  submitBuildFromOutline: (params: SubmitBuildFromOutlineParams) => Promise<boolean>;
  triggerRepair: (error: PreviewErrorPayload, model?: string) => Promise<void>;
  cancelGeneration: () => void;
  reset: () => void;
}

// Hard cap for one preview health check. The runner answers after a short quiet wait, but
// waits through page reloads and dependency installs, which can take most of a minute.
const HEALTH_CHECK_MAX_WAIT_MS = 90_000;

interface LoopOutcome {
  verification: "clean" | "healed" | "exhausted";
  snapshotId: string | null;
  repairs: number;
  messageId: string | null;
  patchedFiles: string[];
}

const INITIAL_TELEMETRY: HealingTelemetry = {
  status: "none",
  totalRepairs: 0,
  attempts: [],
};

// Helper: resolve relative imported sibling files from source file
export function resolveSiblingImports(
  sourcePath: string,
  sourceContent: string,
  allFiles: Record<string, string>
): ProjectFile[] {
  const siblings: ProjectFile[] = [];
  const importRegex = /(?:import|export)\s+.*?from\s+["'](\.[^"']+)["']/g;

  const sourceDir = sourcePath.includes("/")
    ? sourcePath.slice(0, sourcePath.lastIndexOf("/"))
    : "";

  let match = importRegex.exec(sourceContent);
  while (match !== null) {
    const importPath = match[1];
    if (importPath) {
      const candidateBases = [sourceDir ? `${sourceDir}/${importPath}` : importPath].map((p) =>
        p.replace(/\/\.\//g, "/").replace(/^\.\//, "")
      );

      const extensions = ["", ".tsx", ".ts", ".jsx", ".js", "/index.tsx", "/index.ts"];

      for (const base of candidateBases) {
        for (const ext of extensions) {
          const fullPath = (base + ext).replace(/^[./]+/, "");
          if (allFiles[fullPath] && !siblings.some((s) => s.path === fullPath)) {
            siblings.push({
              path: fullPath,
              content: allFiles[fullPath] || "",
            });
          }
        }
      }
    }
    match = importRegex.exec(sourceContent);
  }
  return siblings;
}

export function useGenerationLoop({
  projectId,
  threadId,
  getCurrentFiles,
  requestHealthCheck,
  onFileChange,
  onFinish,
  onError,
  onProviderKeyMissing,
  onHealingTelemetryChange,
  onTurnComplete,
  onProjectRenamed,
}: UseGenerationLoopOptions): UseGenerationLoopReturn {
  const [turnPhase, setTurnPhase] = useState<TurnPhase>("idle");
  const [turnStartedAt, setTurnStartedAt] = useState<number | null>(null);
  const [contextStats, setContextStats] = useState<ContextStats | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isExtractingOutline, setIsExtractingOutline] = useState(false);
  const [extractionError, setExtractionError] = useState<ExtractionErrorState | null>(null);
  const [streamingAssistantText, setStreamingAssistantText] = useState("");
  const [streamingFileContents, setStreamingFileContents] = useState<Record<string, string>>({});
  const [activeStreamingFilePath, setActiveStreamingFilePath] = useState<string | null>(null);
  const [planSteps, setPlanSteps] = useState<PlanStep[]>([]);
  const [fileOperations, setFileOperations] = useState<FileOperation[]>([]);
  const [activeFiles, setActiveFiles] = useState<ProjectFile[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [healingTelemetry, setHealingTelemetry] = useState<HealingTelemetry>(INITIAL_TELEMETRY);

  const clearExtractionError = useCallback(() => {
    setExtractionError(null);
  }, []);

  const abortControllerRef = useRef<AbortController | null>(null);
  const activeFilesRef = useRef<ProjectFile[]>([]);
  const lastAssistantMessageIdRef = useRef<string | null>(null);
  // The verification loop outlives the render that started it, so it must read the
  // caller's latest getCurrentFiles; a captured one returns pre-generation files.
  const getCurrentFilesRef = useRef(getCurrentFiles);
  getCurrentFilesRef.current = getCurrentFiles;
  // Files written by the server during the current turn. React may not have re-rendered
  // the caller yet when the loop reads files, so these are laid over its view.
  const turnFilesRef = useRef<Record<string, string>>({});
  const readCurrentFiles = useCallback((): Record<string, string> => {
    const base = getCurrentFilesRef.current
      ? getCurrentFilesRef.current()
      : Object.fromEntries(activeFilesRef.current.map((f) => [f.path, f.content]));
    return { ...base, ...turnFilesRef.current };
  }, []);

  const updateTelemetry = useCallback(
    (telemetry: HealingTelemetry) => {
      setHealingTelemetry(telemetry);
      onHealingTelemetryChange?.(telemetry);
    },
    [onHealingTelemetryChange]
  );

  const reset = useCallback(() => {
    setPlanSteps([]);
    setFileOperations([]);
    setActiveFiles([]);
    activeFilesRef.current = [];
    setStreamingAssistantText("");
    setStreamingFileContents({});
    setActiveStreamingFilePath(null);
    setError(null);
    setExtractionError(null);
    updateTelemetry(INITIAL_TELEMETRY);
    setTurnPhase("idle");
    setTurnStartedAt(null);
    setContextStats(null);
    lastAssistantMessageIdRef.current = null;
  }, [updateTelemetry]);

  const cancelGeneration = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsStreaming(false);
    setTurnPhase("stopped");
    setPlanSteps((prev) =>
      prev.map((step) => (step.status === "running" ? { ...step, status: "failed" } : step))
    );
  }, []);

  // Central Verification & Self-Healing Loop (AC-2, AC-4, AC-6, AC-7)
  const runSelfHealingVerificationLoop = useCallback(
    async (
      initialMessageId: string | null,
      turnDescription: string,
      model = "",
      initialError?: PreviewErrorPayload,
      signal?: AbortSignal
    ): Promise<LoopOutcome | null> => {
      let activeMessageId = initialMessageId;
      let attemptsCount = 0;
      const seenFingerprints = new Set<string>();
      const currentAttempts: HealingAttempt[] = [];

      // Update step 3 to running
      setPlanSteps((prev) =>
        prev.map((s) => (s.id === "step-3" ? { ...s, status: "running" } : s))
      );

      while (attemptsCount <= 3) {
        if (signal?.aborted) {
          return null;
        }

        // Step 1: Health Check Handshake
        let healthStatus: PreviewHealthStatusPayload;
        if (attemptsCount === 0 && initialError) {
          healthStatus = { healthy: false, error: initialError };
        } else {
          healthStatus = requestHealthCheck
            ? await requestHealthCheck(HEALTH_CHECK_MAX_WAIT_MS)
            : { healthy: true };
        }

        if (signal?.aborted) {
          return null;
        }

        if (healthStatus.healthy) {
          // Verification passed!
          const finalTelemetry: HealingTelemetry = {
            status: attemptsCount > 0 ? "healed" : "none",
            totalRepairs: attemptsCount,
            attempts: currentAttempts,
          };
          updateTelemetry(finalTelemetry);

          setPlanSteps((prev) =>
            prev.map((s) => (s.id === "step-3" ? { ...s, status: "completed" } : s))
          );

          // Commit verified clean snapshot (AC-7)
          const allFilesMap = readCurrentFiles();

          const filesPayload = Object.fromEntries(
            Object.entries(allFilesMap).map(([p, content]) => [p, { content }])
          );

          const snapRes = await fetch(`/api/projects/${projectId}/snapshots`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal,
            body: JSON.stringify({
              files: filesPayload,
              message:
                attemptsCount > 0
                  ? `${turnDescription} (with ${attemptsCount} automated repair${attemptsCount > 1 ? "s" : ""})`
                  : turnDescription,
              ...(activeMessageId ? { messageId: activeMessageId } : {}),
              healingTelemetry: finalTelemetry,
              status: attemptsCount > 0 ? "healed" : "clean",
            }),
          });

          let committedSnapshotId: string | null = null;
          if (snapRes.ok) {
            const snapData = await snapRes.json();
            committedSnapshotId = snapData.id ?? null;
            onFinish?.(snapData.id, snapData.treeHash);
          }
          return {
            verification: attemptsCount > 0 ? "healed" : "clean",
            snapshotId: committedSnapshotId,
            repairs: attemptsCount,
            messageId: activeMessageId,
            patchedFiles: currentAttempts.flatMap((a) => a.patchFiles),
          };
        }

        // Verification failed -> inspect error
        const detectedError = healthStatus.error || {
          message: "Preview application failed health verification",
        };

        const allFilesForResolution = readCurrentFiles();

        const cleanedDiagnosticPath = normalizeDiagnosticFilename(
          detectedError.filename || "src/App.tsx"
        );
        const matchedSuffixKey =
          cleanedDiagnosticPath in allFilesForResolution
            ? cleanedDiagnosticPath
            : Object.keys(allFilesForResolution)
                .sort((a, b) => b.length - a.length)
                .find(
                  (key) =>
                    cleanedDiagnosticPath.endsWith(`/${key}`) || cleanedDiagnosticPath.endsWith(key)
                );

        const errorCategory: HealingCategory = detectedError.category || "compiler";
        const normalizedFilename = matchedSuffixKey || cleanedDiagnosticPath || "src/App.tsx";
        const fingerprint =
          detectedError.errorFingerprint ||
          computeErrorFingerprint(errorCategory, normalizedFilename, detectedError.message);

        // Check Loop Invariant: duplicate fingerprint or max 3 retries (AC-6)
        if (seenFingerprints.has(fingerprint) || attemptsCount >= 3) {
          // Halt immediately and mark exhausted
          const exhaustedTelemetry: HealingTelemetry = {
            status: "exhausted",
            totalRepairs: attemptsCount,
            attempts: currentAttempts,
          };
          updateTelemetry(exhaustedTelemetry);

          setPlanSteps((prev) =>
            prev.map((s) => (s.id === "step-3" ? { ...s, status: "failed" } : s))
          );

          const exhaustedReason = seenFingerprints.has(fingerprint)
            ? "Duplicate error fingerprint detected across repair attempts."
            : "Maximum three repair attempts exhausted.";

          const warningMessage = `Self-healing halted: ${exhaustedReason} Preview progress preserved.`;
          setError(warningMessage);
          onError?.(warningMessage);

          // Still commit snapshot marked as exhausted so creator progress is preserved (AC-7)
          const allFilesMap = readCurrentFiles();

          const filesPayload = Object.fromEntries(
            Object.entries(allFilesMap).map(([p, content]) => [p, { content }])
          );

          let exhaustedSnapshotId: string | null = null;
          try {
            if (signal?.aborted) {
              return null;
            }
            const snapRes = await fetch(`/api/projects/${projectId}/snapshots`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              signal,
              body: JSON.stringify({
                files: filesPayload,
                message: `[Unverified - healing exhausted] ${turnDescription}`,
                ...(activeMessageId ? { messageId: activeMessageId } : {}),
                healingTelemetry: exhaustedTelemetry,
                status: "exhausted",
              }),
            });
            if (snapRes.ok) {
              const snapData = await snapRes.json();
              exhaustedSnapshotId = snapData.id ?? null;
              onFinish?.(snapData.id, snapData.treeHash);
            }
          } catch (e) {
            if ((e as Error)?.name === "AbortError") {
              return null;
            }
            console.warn("Failed to save exhausted snapshot", e);
          }
          return {
            verification: "exhausted",
            snapshotId: exhaustedSnapshotId,
            repairs: attemptsCount,
            messageId: activeMessageId,
            patchedFiles: currentAttempts.flatMap((a) => a.patchFiles),
          };
        }

        // Record fingerprint
        seenFingerprints.add(fingerprint);
        attemptsCount += 1;
        setTurnPhase("repairing");

        const attempt: HealingAttempt = {
          attemptIndex: attemptsCount,
          errorFingerprint: fingerprint,
          category: errorCategory,
          message: detectedError.message,
          filePath: normalizedFilename,
          line: detectedError.line,
          column: detectedError.column,
          patchFiles: [],
          status: "analyzing",
          timestamp: Date.now(),
        };
        currentAttempts.push(attempt);

        updateTelemetry({
          status: "in_progress",
          totalRepairs: attemptsCount,
          attempts: [...currentAttempts],
        });

        // Resolve failing file and sibling imports (AC-3)
        const allFilesMap = readCurrentFiles();

        const failingFileContent =
          allFilesMap[normalizedFilename] ||
          activeFilesRef.current.find((f) => f.path === normalizedFilename)?.content ||
          "";

        const siblingFiles = resolveSiblingImports(
          normalizedFilename,
          failingFileContent,
          allFilesMap
        );

        currentAttempts[currentAttempts.length - 1] = {
          ...attempt,
          status: "patching",
        };
        updateTelemetry({
          status: "in_progress",
          totalRepairs: attemptsCount,
          attempts: [...currentAttempts],
        });

        // Call server repair route (AC-3)
        const repairProvider = resolveModelProvider(model);
        const repairRes = await fetch(`/api/projects/${projectId}/repair`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal,
          body: JSON.stringify({
            ...(activeMessageId ? { messageId: activeMessageId } : {}),
            error: {
              ...detectedError,
              category: errorCategory,
              errorFingerprint: fingerprint,
            },
            failingFile: {
              path: normalizedFilename,
              content: failingFileContent,
            },
            importedSiblingFiles: siblingFiles,
            model,
            provider: repairProvider,
          }),
        });

        if (signal?.aborted) {
          return null;
        }

        if (!repairRes.ok) {
          let repairErrMessage = `Repair request failed (${repairRes.status})`;
          try {
            const errData = (await repairRes.json()) as {
              error?: string;
              provider?: string;
              message?: string;
            };
            if (errData?.message) repairErrMessage = errData.message;
            if (
              errData?.error === "PROVIDER_KEY_MISSING" &&
              typeof errData.provider === "string" &&
              isAiProvider(errData.provider)
            ) {
              onProviderKeyMissing?.(errData.provider);
            }
          } catch {
            // Keep fallback error message
          }
          throw new Error(repairErrMessage);
        }

        const repairReader = repairRes.body?.getReader();
        if (!repairReader) {
          throw new Error("Unable to read repair stream");
        }

        const decoder = new TextDecoder();
        let repairBuffer = "";

        while (true) {
          if (signal?.aborted) {
            await repairReader.cancel().catch(() => {});
            return null;
          }
          const { done, value } = await repairReader.read();
          if (done) break;
          if (signal?.aborted) {
            return null;
          }

          repairBuffer += decoder.decode(value, { stream: true });
          const messages = repairBuffer.split("\n\n");
          repairBuffer = messages.pop() || "";

          for (const raw of messages) {
            if (!raw.trim()) continue;
            const eventMatch = raw.match(/^event:\s*(\w+)/m);
            const dataMatch = raw.match(/^data:\s*(.+)$/m);
            const eventType = eventMatch ? eventMatch[1] : "message";
            const dataStr = dataMatch ? dataMatch[1] : "";
            if (!dataStr) continue;

            try {
              const data = JSON.parse(dataStr);
              if (typeof data.messageId === "string" && data.messageId) {
                activeMessageId = data.messageId;
                lastAssistantMessageIdRef.current = data.messageId;
              }
              if (eventType === "file_op") {
                const patchedFile: ProjectFile = {
                  path: data.path,
                  content: data.content,
                };

                setActiveFiles((prev) => {
                  const filtered = prev.filter((f) => f.path !== patchedFile.path);
                  return [...filtered, patchedFile];
                });

                activeFilesRef.current = [
                  ...activeFilesRef.current.filter((f) => f.path !== patchedFile.path),
                  patchedFile,
                ];

                turnFilesRef.current = {
                  ...turnFilesRef.current,
                  [patchedFile.path]: patchedFile.content,
                };

                setFileOperations((prev) => [
                  ...prev.filter((op) => op.path !== data.path),
                  {
                    path: data.path,
                    op: data.op || "write",
                    status: "completed",
                    diff: data.diff || `+ self-healed patch applied`,
                  },
                ]);

                const latestAttempt = currentAttempts[currentAttempts.length - 1];
                if (latestAttempt && !latestAttempt.patchFiles.includes(data.path)) {
                  currentAttempts[currentAttempts.length - 1] = {
                    ...latestAttempt,
                    patchFiles: [...latestAttempt.patchFiles, data.path],
                  };
                }

                // Push patch directly to preview runner (AC-4)
                onFileChange?.(patchedFile);
              } else if (eventType === "healing_status") {
                if (data.status) {
                  const latestAttempt = currentAttempts[currentAttempts.length - 1];
                  if (latestAttempt) {
                    currentAttempts[currentAttempts.length - 1] = {
                      ...latestAttempt,
                      status: data.status,
                    };
                  }
                  updateTelemetry({
                    status: "in_progress",
                    totalRepairs: attemptsCount,
                    attempts: [...currentAttempts],
                  });
                }
              } else if (eventType === "error") {
                const repairErrText =
                  typeof data.message === "string" && data.message
                    ? data.message
                    : "Repair generation failed";
                if (
                  (data.error === "PROVIDER_KEY_INVALID" ||
                    data.error === "PROVIDER_KEY_MISSING") &&
                  typeof data.provider === "string" &&
                  isAiProvider(data.provider)
                ) {
                  onProviderKeyMissing?.(data.provider);
                }
                const latestAttempt = currentAttempts[currentAttempts.length - 1];
                if (latestAttempt) {
                  currentAttempts[currentAttempts.length - 1] = {
                    ...latestAttempt,
                    status: "unfixable",
                  };
                }
                updateTelemetry({
                  status: "exhausted",
                  totalRepairs: attemptsCount,
                  attempts: [...currentAttempts],
                });
                setError(repairErrText);
                onError?.(repairErrText);
                return null;
              }
            } catch {
              // Ignore payload parse error
            }
          }
        }

        const latestAttempt = currentAttempts[currentAttempts.length - 1];
        if (latestAttempt) {
          currentAttempts[currentAttempts.length - 1] = {
            ...latestAttempt,
            status: "verifying",
          };
        }
        updateTelemetry({
          status: "in_progress",
          totalRepairs: attemptsCount,
          attempts: [...currentAttempts],
        });

        setTurnPhase("verifying");
        // Loop continues to next health check handshake
      }
      return null;
    },
    [
      onFileChange,
      onFinish,
      onError,
      onProviderKeyMissing,
      projectId,
      readCurrentFiles,
      requestHealthCheck,
      updateTelemetry,
    ]
  );

  // Manual repair action triggered by user outside generation turn (AC-8)
  const triggerRepair = useCallback(
    async (manualError: PreviewErrorPayload, model = "") => {
      if (isStreaming) return;
      setIsStreaming(true);
      setError(null);
      turnFilesRef.current = {};
      setPlanSteps([]);
      setFileOperations([]);
      setStreamingAssistantText("");
      setContextStats(null);
      setTurnPhase("repairing");
      setTurnStartedAt(Date.now());

      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const outcome = await runSelfHealingVerificationLoop(
          null,
          "Manual error repair pass",
          model,
          manualError,
          controller.signal
        );
        if (outcome) {
          setTurnPhase(outcome.verification === "exhausted" ? "failed" : "done");
          onTurnComplete?.({
            kind: "repair",
            messageId: outcome.messageId,
            summary: "",
            files: Array.from(new Set(outcome.patchedFiles)),
            verification: outcome.verification,
            snapshotId: outcome.snapshotId,
            repairs: outcome.repairs,
          });
        } else {
          setTurnPhase(controller.signal.aborted ? "stopped" : "failed");
        }
      } catch (err: unknown) {
        const errorObj = err as Error;
        if (errorObj.name === "AbortError") {
          setTurnPhase("stopped");
          return;
        }
        const msg = errorObj.message || "Manual repair failed";
        setTurnPhase("failed");
        setError(msg);
        onError?.(msg);
      } finally {
        setIsStreaming(false);
        setActiveStreamingFilePath(null);
        setStreamingFileContents({});
        abortControllerRef.current = null;
      }
    },
    [isStreaming, onError, onTurnComplete, runSelfHealingVerificationLoop]
  );

  // Shared SSE runner for both text prompts and confirmed outline builds
  const runGenerationStream = useCallback(
    async (params: {
      requestBody: Record<string, unknown>;
      turnDescription: string;
      model?: string;
    }): Promise<boolean> => {
      if (isStreaming || isExtractingOutline) return false;

      setIsStreaming(true);
      setError(null);
      setStreamingAssistantText("");
      turnFilesRef.current = {};
      setStreamingFileContents({});
      setActiveStreamingFilePath(null);
      setPlanSteps([]);
      setFileOperations([]);
      setContextStats(null);
      setTurnPhase("thinking");
      setTurnStartedAt(Date.now());
      updateTelemetry(INITIAL_TELEMETRY);

      const controller = new AbortController();
      abortControllerRef.current = controller;
      let turnSummary = "";
      let turnFiles: string[] = [];
      let streamFailed = false;

      try {
        // Send the live workspace so follow-ups build on the newest code, even when the
        // previous turn has not been snapshotted yet.
        const workspaceFiles = readCurrentFiles();
        const response = await fetch(`/api/projects/${projectId}/generate`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ...params.requestBody,
            ...(Object.keys(workspaceFiles).length > 0 ? { workspaceFiles } : {}),
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          let errorMessage = `Generation failed (${response.status})`;
          try {
            const errData = (await response.json()) as {
              error?: string;
              provider?: string;
              message?: string;
            };
            if (errData?.message) errorMessage = errData.message;
            else if (errData?.error) errorMessage = errData.error;
            if (
              errData?.error === "PROVIDER_KEY_MISSING" &&
              typeof errData.provider === "string" &&
              isAiProvider(errData.provider)
            ) {
              onProviderKeyMissing?.(errData.provider);
            }
          } catch {
            // Keep fallback
          }
          throw new Error(errorMessage);
        }

        const reader = response.body?.getReader();
        if (!reader) {
          throw new Error("Unable to read generation stream response");
        }

        const decoder = new TextDecoder();
        let buffer = "";
        let assistantMessageId: string | null = null;
        let directSnapshotId: string | null = null;
        let directTreeHash: string | null = null;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n\n");
          buffer = lines.pop() || "";

          for (const rawMessage of lines) {
            if (!rawMessage.trim()) continue;

            const eventMatch = rawMessage.match(/^event:\s*(\w+)/m);
            const dataMatch = rawMessage.match(/^data:\s*(.+)$/m);

            const eventType = eventMatch ? eventMatch[1] : "message";
            const dataStr = dataMatch ? dataMatch[1] : "";

            if (!dataStr) continue;

            try {
              const data = JSON.parse(dataStr);

              if (eventType === "plan") {
                if (data.messageId) {
                  assistantMessageId = data.messageId;
                  lastAssistantMessageIdRef.current = data.messageId;
                }
                if (data.steps && Array.isArray(data.steps)) {
                  setPlanSteps(data.steps);
                }
              } else if (eventType === "text_delta" && typeof data.delta === "string") {
                setStreamingAssistantText((prev) => prev + data.delta);
              } else if (eventType === "context") {
                setContextStats(data as ContextStats);
              } else if (eventType === "project_renamed" && typeof data.name === "string") {
                onProjectRenamed?.(data.name);
              } else if (eventType === "file_start" && typeof data.path === "string") {
                setTurnPhase("writing");
                setActiveStreamingFilePath(data.path);
                setStreamingFileContents((prev) => ({
                  ...prev,
                  [data.path]: prev[data.path] ?? "",
                }));
                setFileOperations((prev) => {
                  const filtered = prev.filter((op) => op.path !== data.path);
                  return [
                    ...filtered,
                    {
                      path: data.path,
                      op: "write",
                      status: "streaming",
                    },
                  ];
                });
              } else if (
                eventType === "file_delta" &&
                typeof data.path === "string" &&
                typeof data.delta === "string"
              ) {
                setStreamingFileContents((prev) => ({
                  ...prev,
                  [data.path]: (prev[data.path] ?? "") + data.delta,
                }));
              } else if (eventType === "file_op") {
                const file: ProjectFile = {
                  path: data.path,
                  content: data.content,
                };

                setActiveFiles((prev) => {
                  const filtered = prev.filter((f) => f.path !== file.path);
                  return [...filtered, file];
                });

                activeFilesRef.current = [
                  ...activeFilesRef.current.filter((f) => f.path !== file.path),
                  file,
                ];

                turnFilesRef.current = { ...turnFilesRef.current, [file.path]: file.content };

                setStreamingFileContents((prev) => {
                  if (!(file.path in prev)) return prev;
                  const next = { ...prev };
                  delete next[file.path];
                  return next;
                });

                setFileOperations((prev) => {
                  const filtered = prev.filter((op) => op.path !== data.path);
                  return [
                    ...filtered,
                    {
                      path: data.path,
                      op: data.op || "write",
                      status: "completed",
                      diff: data.diff,
                    },
                  ];
                });

                onFileChange?.(file);
              } else if (eventType === "finish") {
                if (typeof data.summary === "string") turnSummary = data.summary;
                if (Array.isArray(data.files)) {
                  turnFiles = data.files.filter((f: unknown): f is string => typeof f === "string");
                }
                if (data.messageId) {
                  assistantMessageId = data.messageId;
                  lastAssistantMessageIdRef.current = data.messageId;
                }
                if (data.snapshotId) {
                  directSnapshotId = data.snapshotId;
                  directTreeHash = data.treeHash;
                }
              } else if (eventType === "error") {
                const errText = data.message || "Generation error occurred";
                if (
                  (data.error === "PROVIDER_KEY_INVALID" ||
                    data.error === "PROVIDER_KEY_MISSING") &&
                  typeof data.provider === "string" &&
                  isAiProvider(data.provider)
                ) {
                  onProviderKeyMissing?.(data.provider);
                }
                streamFailed = true;
                setTurnPhase("failed");
                setError(errText);
                onError?.(errText);
              }
            } catch (parseErr) {
              console.warn("Failed to parse SSE payload", parseErr, dataStr);
            }
          }
        }

        if (directSnapshotId) {
          setTurnPhase("done");
          onFinish?.(directSnapshotId, directTreeHash || "");
          return true;
        }

        if (assistantMessageId && !controller.signal.aborted && !streamFailed) {
          setTurnPhase("verifying");
          const outcome = await runSelfHealingVerificationLoop(
            assistantMessageId,
            params.turnDescription,
            params.model,
            undefined,
            controller.signal
          );
          if (outcome) {
            setTurnPhase(outcome.verification === "exhausted" ? "failed" : "done");
            onTurnComplete?.({
              kind: "generation",
              messageId: assistantMessageId,
              summary: turnSummary,
              files: Array.from(new Set([...turnFiles, ...outcome.patchedFiles])),
              verification: outcome.verification,
              snapshotId: outcome.snapshotId,
              repairs: outcome.repairs,
            });
          } else if (controller.signal.aborted) {
            setTurnPhase("stopped");
          }
        } else if (controller.signal.aborted) {
          setTurnPhase("stopped");
        }
        return true;
      } catch (err: unknown) {
        const errorObj = err as Error;
        if (errorObj.name === "AbortError") {
          setTurnPhase("stopped");
          return false;
        }
        const message = errorObj?.message || "Failed to complete generation";
        setTurnPhase("failed");
        setError(message);
        onError?.(message);
        return false;
      } finally {
        setIsStreaming(false);
        setActiveStreamingFilePath(null);
        setStreamingFileContents({});
        abortControllerRef.current = null;
      }
    },
    [
      isExtractingOutline,
      isStreaming,
      onError,
      onFileChange,
      onFinish,
      onProjectRenamed,
      onProviderKeyMissing,
      onTurnComplete,
      projectId,
      readCurrentFiles,
      runSelfHealingVerificationLoop,
      updateTelemetry,
    ]
  );

  // Submit Text Prompt Implementation
  const submitPrompt = useCallback(
    async (prompt: string, model?: string, options?: SubmitPromptOptions) => {
      const attachmentIds = options?.attachmentIds ?? [];
      if ((!prompt.trim() && attachmentIds.length === 0) || isStreaming || isExtractingOutline) {
        return;
      }
      const modelId = model?.trim() || "";
      const provider = modelId ? resolveModelProvider(modelId) : undefined;
      await runGenerationStream({
        requestBody: {
          prompt: prompt.trim(),
          threadId,
          ...(modelId ? { model: modelId, provider } : {}),
          ...(attachmentIds.length > 0 ? { attachmentIds } : {}),
          ...(options?.visionOverride ? { visionOverride: true } : {}),
          ...(options?.selectedElements && options.selectedElements.length > 0
            ? { selectedElements: options.selectedElements }
            : {}),
        },
        turnDescription: prompt.trim() || "Build from attached reference images",
        model: modelId,
      });
    },
    [isExtractingOutline, isStreaming, runGenerationStream, threadId]
  );

  // Step 1 of Multimodal Flow: Extract Editable Design Outline
  const extractOutline = useCallback(
    async (params: ExtractOutlineParams): Promise<OutlineExtractionTurnResult | null> => {
      if (isStreaming || isExtractingOutline) return null;

      setIsExtractingOutline(true);
      setExtractionError(null);
      setError(null);

      try {
        const modelId = params.model?.trim() || "";
        const provider = modelId ? resolveModelProvider(modelId) : undefined;
        const res = await fetch(`/api/projects/${projectId}/outlines`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: params.prompt.trim(),
            threadId: params.threadId ?? threadId,
            ...(modelId ? { model: modelId, provider } : {}),
            attachmentIds: params.attachmentIds,
            sourceUrl: params.sourceUrl?.trim() || undefined,
            visionOverride: params.visionOverride,
          }),
        });

        if (!res.ok) {
          const errData = (await res.json().catch(() => ({}))) as {
            error?: string;
            message?: string;
            code?: string;
            suggestion?: string;
            provider?: string;
          };

          if (
            errData.error === "PROVIDER_KEY_MISSING" &&
            typeof errData.provider === "string" &&
            isAiProvider(errData.provider)
          ) {
            onProviderKeyMissing?.(errData.provider);
          }

          setExtractionError({
            message:
              errData.message || errData.error || `Outline extraction failed (${res.status})`,
            code: errData.code,
            suggestion: errData.suggestion,
          });
          return null;
        }

        const data = (await res.json()) as OutlineExtractionTurnResult;
        return data;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to extract design outline";
        setExtractionError({ message: msg });
        return null;
      } finally {
        setIsExtractingOutline(false);
      }
    },
    [isExtractingOutline, isStreaming, onProviderKeyMissing, projectId, threadId]
  );

  // Step 2 of Multimodal Flow: Confirm Outline and Stream Code Generation
  const submitBuildFromOutline = useCallback(
    async (params: SubmitBuildFromOutlineParams): Promise<boolean> => {
      const modelId = params.model?.trim() || "";
      const provider = modelId ? resolveModelProvider(modelId) : undefined;
      return runGenerationStream({
        requestBody: {
          outlineId: params.outlineId,
          editedOutline: params.editedOutline,
          ...(modelId ? { model: modelId, provider } : {}),
        },
        turnDescription: params.promptSummary || "Build from confirmed design outline",
        model: modelId,
      });
    },
    [runGenerationStream]
  );

  return {
    turnPhase,
    turnStartedAt,
    contextStats,
    isStreaming,
    isExtractingOutline,
    extractionError,
    clearExtractionError,
    streamingAssistantText,
    streamingFileContents,
    activeStreamingFilePath,
    planSteps,
    fileOperations,
    activeFiles,
    error,
    healingTelemetry,
    submitPrompt,
    extractOutline,
    submitBuildFromOutline,
    triggerRepair,
    cancelGeneration,
    reset,
  };
}
