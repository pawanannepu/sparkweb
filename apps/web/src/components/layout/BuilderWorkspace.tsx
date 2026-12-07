"use client";

import type {
  AiProvider,
  BridgeMessage,
  BridgeMessageType,
  DesignAttachmentDto,
  DesignOutlineDto,
  DesignOutlinePayload,
  DeviceMode,
  ForkedFromTemplateDto,
  InstantPreviewDto,
  ListTemplatesResponse,
  PreviewErrorPayload,
  ProjectFile,
  ProjectHydrationResponse,
  PromptElementReference,
  RemixTemplateResponse,
  SelectedElementState,
  SnapshotFilesMap,
  SnapshotSummary,
  TemplateSummaryDto,
  ThreadMessageDto,
  ThreadStateResponse,
} from "@spark/shared";
import {
  DATABASE_PROVIDER_LABELS,
  extractChatTurnMeta,
  isSameElementReference,
  readElementReferences,
  TEMPLATE_CATEGORY_LABELS,
  toggleElementReference,
  toPromptElementReference,
} from "@spark/shared";
import {
  Code2,
  Database,
  GitFork,
  KeyRound,
  LayoutTemplate,
  Loader2,
  Lock,
  Monitor,
  Sparkles,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LogoMark } from "@/components/brand";
import { type ChatEntry, ChatMarkdown, ChatMessageItem } from "@/components/chat";
import { CodeWorkspace } from "@/components/code";
import { DatabaseViewer } from "@/components/database";
import { ConnectDatabaseDialog } from "@/components/database/ConnectDatabaseDialog";
import {
  DesignOutlineCard,
  GenerationProgressCard,
  type MultimodalSubmitPayload,
  PreviewErrorBanner,
  PromptComposer,
  type PromptSubmitOptions,
} from "@/components/generation";
import {
  BranchSwitcher,
  CreateBranchDialog,
  InspectModeBanner,
  VersionHistoryDrawer,
} from "@/components/history";
import {
  BuilderShell,
  BuilderWorkbench,
  ChatPanel,
  PreviewFrame,
  PreviewToolbar,
} from "@/components/layout";
import { CustomDomainDialog, PublishPopover } from "@/components/publishing";
import { ApiKeysDialog } from "@/components/settings";
import { ProjectSwitcher } from "@/components/templates/ProjectSwitcher";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { useAiSettings } from "@/hooks/useAiSettings";
import { useDatabaseConnection } from "@/hooks/useDatabaseConnection";
import { useDatabaseViewer } from "@/hooks/useDatabaseViewer";
import { useGenerationLoop } from "@/hooks/useGenerationLoop";
import { usePreviewBridge } from "@/hooks/usePreviewBridge";
import { useProjectFiles } from "@/hooks/useProjectFiles";
import { usePublishing } from "@/hooks/usePublishing";
import { useVersionHistory } from "@/hooks/useVersionHistory";
import type { UserSession } from "@/lib/auth";
import { applyConnectionToMessage, connectionChangeFiles } from "@/lib/connections/preview-overlay";
import { normalizeAddressBarPath, resolveAppRoute } from "@/lib/preview-route";
import { cn } from "@/lib/utils";

const DEFAULT_WORKSPACE_ID = "workspace";
const WORKBENCH_TAB_STORAGE_KEY = "sparkweb:workbench-tab";
const EMPTY_FILES: SnapshotFilesMap = {};

function parseDependencies(pkgContent?: string): Record<string, string> {
  if (!pkgContent) return {};
  try {
    const parsed = JSON.parse(pkgContent);
    return { ...parsed.dependencies, ...parsed.devDependencies };
  } catch {
    return {};
  }
}

function areDependenciesEqual(pkgA?: string, pkgB?: string): boolean {
  const depsA = JSON.stringify(parseDependencies(pkgA));
  const depsB = JSON.stringify(parseDependencies(pkgB));
  return depsA === depsB;
}

export interface BuilderWorkspaceProps {
  projectId?: string;
  user?: UserSession | null;
  initialPrompt?: string | null;
  autoStartPrompt?: boolean;
  onNavigate?: (url: string) => void;
}

export function BuilderWorkspace({
  projectId = DEFAULT_WORKSPACE_ID,
  user,
  initialPrompt,
  autoStartPrompt = false,
  onNavigate,
}: BuilderWorkspaceProps) {
  const [projectName, setProjectName] = useState(
    projectId === DEFAULT_WORKSPACE_ID ? "Workspace" : "Loading Project..."
  );
  const [isHydratingProject, setIsHydratingProject] = useState(projectId !== DEFAULT_WORKSPACE_ID);
  const [forkedFromTemplate, setForkedFromTemplate] = useState<ForkedFromTemplateDto | null>(null);
  const [currentSnapshotTrigger, setCurrentSnapshotTrigger] = useState<string | null>(null);
  const [projectLoadError, setProjectLoadError] = useState<string | null>(null);
  const [starterTemplates, setStarterTemplates] = useState<TemplateSummaryDto[]>([]);
  const [remixingTemplateSlug, setRemixingTemplateSlug] = useState<string | null>(null);
  const [starterStripError, setStarterStripError] = useState<string | null>(null);
  const [isStarterStripDismissed, setIsStarterStripDismissed] = useState(false);
  const [activeWorkbenchTab, setActiveWorkbenchTab] = useState<"preview" | "code" | "database">(
    "preview"
  );

  useEffect(() => {
    try {
      const stored = window.sessionStorage.getItem(WORKBENCH_TAB_STORAGE_KEY);
      if (stored === "preview" || stored === "code" || stored === "database") {
        setActiveWorkbenchTab(stored);
      }
    } catch {
      // Ignore storage access errors in restricted frames
    }
  }, []);

  const handleSelectWorkbenchTab = (tab: "preview" | "code" | "database") => {
    setActiveWorkbenchTab(tab);
    try {
      window.sessionStorage.setItem(WORKBENCH_TAB_STORAGE_KEY, tab);
    } catch {
      // Ignore storage access errors
    }
  };

  const [isGenerationStreaming, setIsGenerationStreaming] = useState(false);
  const [device, setDevice] = useState<DeviceMode>("desktop");
  const [currentPath, setCurrentPath] = useState("/");
  /** WebContainer dev-server URL reported by the runner, for "Open in new tab". */
  const [livePreviewUrl, setLivePreviewUrl] = useState<string | null>(null);
  const isInspectModeRef = useRef(false);
  const [previewError, setPreviewError] = useState<PreviewErrorPayload | null>(null);
  const [isManualRepairSession, setIsManualRepairSession] = useState(false);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [pendingAttachments, setPendingAttachments] = useState<DesignAttachmentDto[]>([]);
  const [promptElements, setPromptElements] = useState<PromptElementReference[]>([]);
  const [composerFocusRequest, setComposerFocusRequest] = useState(0);
  const [attachmentsByMessageId, setAttachmentsByMessageId] = useState<
    Record<string, DesignAttachmentDto[]>
  >({});
  const [outlines, setOutlines] = useState<DesignOutlineDto[]>([]);
  const [messages, setMessages] = useState<ChatEntry[]>([
    {
      id: "initial",
      role: "assistant",
      content:
        "Welcome to sparkweb! Describe the app you want to build in plain words — or paste a screenshot — and I'll write it and run it live. You can keep asking for changes; I remember the whole conversation.",
    },
  ]);
  const lastSubmittedPromptRef = useRef<string>("");
  const chatScrollRef = useRef<HTMLDivElement>(null);

  const [isCreateBranchOpen, setIsCreateBranchOpen] = useState(false);
  const [branchSourceSnapshotId, setBranchSourceSnapshotId] = useState<string | null>(null);
  const [branchSourceMessage, setBranchSourceMessage] = useState<string | null>(null);
  const [isApiKeysOpen, setIsApiKeysOpen] = useState(false);
  const [highlightedKeyProvider, setHighlightedKeyProvider] = useState<AiProvider | null>(null);
  const [isDomainDialogOpen, setIsDomainDialogOpen] = useState(false);

  const aiSettings = useAiSettings();
  const publishing = usePublishing({ projectId });
  const externalDatabase = useDatabaseConnection(projectId);
  const connectionEnvRef = useRef<Record<string, string> | null>(null);
  connectionEnvRef.current = externalDatabase.env;

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const dbBridgeHandlerRef = useRef<((msg: BridgeMessage) => void) | null>(null);
  const runnerReadyRef = useRef(false);
  const snapshotHydratedRef = useRef(false);
  const bootedCurrentRunnerRef = useRef(false);
  const latestFilesRef = useRef<SnapshotFilesMap>(EMPTY_FILES);
  const sandboxUrl = process.env.NEXT_PUBLIC_SANDBOX_URL || "/sandbox/runner";

  // Instant preview: a static build of the saved snapshot shown on reload instead of booting
  // WebContainers. The live runner is mounted only once something needs it (an edit, a
  // prompt, the inspector, the database tab).
  const [instantPreview, setInstantPreview] = useState<InstantPreviewDto | null>(null);
  const [isLiveSandboxRequested, setIsLiveSandboxRequested] = useState(true);
  const liveSandboxRequestedRef = useRef(true);
  const instantPreviewUsedRef = useRef(false);
  // A project opened to auto-run a prompt, or one the user already interacted with before
  // hydration finished, goes straight to the live runner.
  const autoStartPromptRef = useRef(Boolean(autoStartPrompt && initialPrompt?.trim()));
  const liveSandboxStartedByUserRef = useRef(false);
  const [instantFrameKey, setInstantFrameKey] = useState(0);
  const [instantPath, setInstantPath] = useState("/");
  /** The files the static build was made from; any edit makes the static frame stale. */
  const instantFilesRef = useRef<SnapshotFilesMap | null>(null);

  const {
    isConnected,
    sendToPreview: sendToBridge,
    checkPreviewHealth,
    resetConnection,
  } = usePreviewBridge({
    iframeRef,
    targetUrl: sandboxUrl,
    onMessage: (msg) => {
      if (msg.type === "PREVIEW_HEARTBEAT" && msg.payload.status === "runner_ready") {
        runnerReadyRef.current = true;
        if (
          snapshotHydratedRef.current &&
          liveSandboxRequestedRef.current &&
          !bootedCurrentRunnerRef.current
        ) {
          bootedCurrentRunnerRef.current = true;
          sendToRunner("PREVIEW_BOOT", { files: latestFilesRef.current });
        }
      } else if (msg.type === "PREVIEW_READY") {
        if (typeof msg.payload.url === "string") setLivePreviewUrl(msg.payload.url);
        if (
          snapshotHydratedRef.current &&
          liveSandboxRequestedRef.current &&
          !bootedCurrentRunnerRef.current
        ) {
          bootedCurrentRunnerRef.current = true;
          sendToRunner("PREVIEW_BOOT", { files: latestFilesRef.current });
        }
      } else if (msg.type === "PREVIEW_NAVIGATE" && typeof msg.payload.path === "string") {
        setCurrentPath(msg.payload.path);
        // The app also reports its route when it (re)loads; a reload drops the inspector's
        // listeners, so restore inspect mode if it is on.
        if (isInspectModeRef.current) {
          sendToRunner("PREVIEW_INSPECT_MODE", { enabled: true });
        }
      } else if (msg.type === "PREVIEW_ERROR") {
        const errorData = msg.payload as unknown as PreviewErrorPayload;
        setPreviewError(errorData);
        if (!isGenerationStreaming) {
          setIsManualRepairSession(false);
        }
      } else if (msg.type === "PREVIEW_ELEMENT_SELECT") {
        const element = msg.payload as unknown as SelectedElementState;
        // Kept for inline text edits (double-click), which apply to the selected element.
        setSelectedElement(element);
        // A click attaches the element to the next chat message (clicking again detaches it).
        setPromptElements((prev) =>
          toggleElementReference(prev, toPromptElementReference(element))
        );
        setComposerFocusRequest((n) => n + 1);
      } else if (msg.type === "PREVIEW_UPDATE_TEXT") {
        const payload = msg.payload as { text?: string };
        if (payload?.text) {
          applyTextUpdate(payload.text);
        }
      } else if (msg.type.startsWith("DB_")) {
        dbBridgeHandlerRef.current?.(msg);
      }
    },
  });

  /** Every message to the runner passes through here so a connected database stays wired. */
  const sendToRunner = useCallback(
    (type: BridgeMessageType, payload: Record<string, unknown> = {}) => {
      sendToBridge(type, applyConnectionToMessage(type, payload, connectionEnvRef.current));
    },
    [sendToBridge]
  );

  /** Mounts the live WebContainer runner (no-op when it is already requested). */
  const requestLiveSandbox = useCallback(() => {
    liveSandboxStartedByUserRef.current = true;
    if (liveSandboxRequestedRef.current) return;
    liveSandboxRequestedRef.current = true;
    setIsLiveSandboxRequested(true);
  }, []);

  /** Any message for the runtime (writes, inspector, database, health) needs the live runner. */
  const sendToPreview = useCallback(
    (type: BridgeMessageType, payload: Record<string, unknown> = {}) => {
      if (type !== "PREVIEW_HEARTBEAT") requestLiveSandbox();
      sendToRunner(type, payload);
    },
    [requestLiveSandbox, sendToRunner]
  );

  // A static preview has no env vars or api/ functions, so a connected project runs live.
  const connectionEnvKey = externalDatabase.env ? JSON.stringify(externalDatabase.env) : "";
  const appliedConnectionKeyRef = useRef("");
  useEffect(() => {
    if (connectionEnvKey === appliedConnectionKeyRef.current) return;
    appliedConnectionKeyRef.current = connectionEnvKey;
    if (connectionEnvKey) requestLiveSandbox();
    if (!bootedCurrentRunnerRef.current) return;
    const files = connectionChangeFiles(latestFilesRef.current, connectionEnvRef.current);
    if (files.length > 0) sendToBridge("PREVIEW_WRITE_FILES", { files });
  }, [connectionEnvKey, requestLiveSandbox, sendToBridge]);

  // Once the live runner is up, it owns the preview; drop the static frame.
  useEffect(() => {
    if (isConnected && isLiveSandboxRequested) setInstantPreview(null);
  }, [isConnected, isLiveSandboxRequested]);

  const isConnectedRef = useRef(isConnected);
  isConnectedRef.current = isConnected;

  /**
   * Health checks after an edit that started the runner from instant mode must wait for
   * the WebContainer to boot; otherwise the check times out and looks like an app error.
   */
  const checkPreviewHealthWhenLive = useCallback(
    async (timeoutMs?: number) => {
      if (instantPreviewUsedRef.current && !isConnectedRef.current) {
        requestLiveSandbox();
        const deadline = Date.now() + 120_000;
        while (!isConnectedRef.current && Date.now() < deadline) {
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
      }
      return checkPreviewHealth(timeoutMs);
    },
    [checkPreviewHealth, requestLiveSandbox]
  );

  const {
    files,
    setFiles,
    setSelectedElement,
    isInspectMode,
    setIsInspectMode,
    applyTextUpdate,
    updateFileContent,
    hasUnsavedCanvasChanges,
    undo,
    redo,
    canUndo,
    canRedo,
  } = useProjectFiles({
    projectId,
    initialFiles: EMPTY_FILES,
    isStreaming: isGenerationStreaming,
    onWriteFiles: (filesToWrite) => {
      sendToPreview("PREVIEW_WRITE_FILES", { files: filesToWrite });
    },
    onSendBridgeMessage: (type, payload) => {
      sendToPreview(type as BridgeMessageType, payload);
    },
  });

  latestFilesRef.current = files;
  isInspectModeRef.current = isInspectMode;
  const sendToPreviewRef = useRef(sendToPreview);
  sendToPreviewRef.current = sendToPreview;

  useEffect(() => {
    let cancelled = false;

    async function hydrateProjectAndSnapshot() {
      let hydratedFromProjectRoute = false;
      try {
        const projectRes = await fetch(`/api/projects/${projectId}`);
        if (!projectRes.ok) {
          if (
            projectId !== DEFAULT_WORKSPACE_ID &&
            (projectRes.status === 403 || projectRes.status === 404 || projectRes.status === 400)
          ) {
            const errData = (await projectRes.json().catch(() => ({}))) as { error?: string };
            if (!cancelled) {
              setProjectLoadError(errData.error || "Project could not be opened.");
            }
            return;
          }
        } else {
          const data = (await projectRes.json()) as Partial<ProjectHydrationResponse>;
          if (!cancelled && data?.project?.name) {
            setProjectName(data.project.name);
            setForkedFromTemplate(data.forkedFromTemplate ?? null);
            setCurrentSnapshotTrigger(data.currentSnapshot?.trigger ?? null);
            if (data.defaultThreadId) {
              setThreadId((prev) => prev ?? data.defaultThreadId ?? null);
            }
            if (data.currentSnapshot?.files && Object.keys(data.currentSnapshot.files).length > 0) {
              latestFilesRef.current = data.currentSnapshot.files;
              setFiles(data.currentSnapshot.files, { resetHistory: true });
              hydratedFromProjectRoute = true;
              const instant = data.instantPreview;
              if (
                instant?.url &&
                instant.treeHash === data.currentSnapshot.treeHash &&
                !autoStartPromptRef.current &&
                !liveSandboxStartedByUserRef.current
              ) {
                // Show the saved build right away and keep the WebContainer unmounted.
                instantPreviewUsedRef.current = true;
                liveSandboxRequestedRef.current = false;
                setIsLiveSandboxRequested(false);
                resetConnection();
                runnerReadyRef.current = false;
                bootedCurrentRunnerRef.current = false;
                instantFilesRef.current = data.currentSnapshot.files;
                setInstantPreview(instant);
              }
            }
          }
        }

        if (!hydratedFromProjectRoute) {
          const res = await fetch(`/api/projects/${projectId}/snapshots/current`);
          if (res.ok) {
            const data = (await res.json()) as { files?: SnapshotFilesMap | null };
            if (!cancelled && data?.files && Object.keys(data.files).length > 0) {
              latestFilesRef.current = data.files;
              setFiles(data.files, { resetHistory: true });
            }
          }
        }
      } catch {
        // Offline or unit-test render without mocked project route
      } finally {
        if (!cancelled) {
          setIsHydratingProject(false);
          snapshotHydratedRef.current = true;
          if (
            runnerReadyRef.current &&
            liveSandboxRequestedRef.current &&
            !bootedCurrentRunnerRef.current
          ) {
            bootedCurrentRunnerRef.current = true;
            sendToPreviewRef.current("PREVIEW_BOOT", { files: latestFilesRef.current });
          }
        }
      }
    }

    async function hydrateThreadState() {
      try {
        const res = await fetch(`/api/projects/${projectId}/threads/default/state`);
        if (!res.ok) return;
        const data = (await res.json()) as ThreadStateResponse;
        if (cancelled) return;
        setThreadId(data.threadId);
        setPendingAttachments(data.pendingAttachments ?? []);
        setAttachmentsByMessageId(data.attachmentsByMessageId ?? {});
        setOutlines(data.outlines ?? []);
        if (Array.isArray(data.messages) && data.messages.length > 0) {
          let lastUserPrompt = "";
          const hydrated: ChatEntry[] = [];
          for (const m of data.messages) {
            if (m.role === "system") continue;
            if (m.role === "user") {
              lastUserPrompt = m.content;
              const sentElements = readElementReferences(m.toolCalls);
              hydrated.push({
                id: m.id,
                role: "user",
                content: m.content,
                ...(sentElements.length > 0 ? { selectedElements: sentElements } : {}),
              });
              continue;
            }
            if (m.status === "failed") {
              const errorText =
                m.toolCalls && typeof m.toolCalls === "object"
                  ? (m.toolCalls as { error?: unknown }).error
                  : undefined;
              hydrated.push({
                id: m.id,
                role: "assistant",
                tone: "error",
                content:
                  typeof errorText === "string" && errorText
                    ? errorText
                    : m.content || "This request did not finish.",
                retryPrompt: lastUserPrompt || undefined,
              });
              continue;
            }
            const meta = extractChatTurnMeta(m.toolCalls, m.snapshotId);
            hydrated.push({
              id: m.id,
              role: "assistant",
              content: m.content || (meta.files?.length ? "" : "Changes applied."),
              meta,
            });
          }
          if (hydrated.length > 0) setMessages(hydrated);
        }
      } catch {
        // Ignore hydration failures when offline or unmocked
      }
    }

    async function hydrateStarterTemplates() {
      try {
        const res = await fetch("/api/templates?limit=4");
        if (!res.ok) return;
        const data = (await res.json()) as Partial<ListTemplatesResponse>;
        if (!cancelled && Array.isArray(data.templates)) {
          setStarterTemplates(data.templates);
        }
      } catch {
        // Ignore starter strip failures when offline or unmocked
      }
    }

    hydrateProjectAndSnapshot().catch(() => {});
    hydrateThreadState().catch(() => {});
    hydrateStarterTemplates().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [projectId, setFiles, resetConnection]);

  const versionHistory = useVersionHistory({
    projectId,
    isStreaming: isGenerationStreaming,
    hasUnsavedCanvasChanges,
    onInspectFiles: (historicalFiles) => {
      const filesList = Object.entries(historicalFiles).map(([path, entry]) => ({
        path,
        content: entry.content,
      }));
      sendToPreview("PREVIEW_WRITE_FILES", { files: filesList });
    },
    onExitInspect: () => {
      const filesList = Object.entries(files).map(([path, entry]) => ({
        path,
        content: entry.content,
      }));
      sendToPreview("PREVIEW_WRITE_FILES", { files: filesList });
    },
    onRollbackComplete: (restoredFiles: SnapshotFilesMap, snapshot: SnapshotSummary) => {
      const currentPkg = files["package.json"]?.content;
      const restoredPkg = restoredFiles["package.json"]?.content;
      const depsEqual = areDependenciesEqual(currentPkg, restoredPkg);

      if (!depsEqual) {
        sendToPreview("PREVIEW_BOOT", { files: restoredFiles });
      } else {
        const filesList = Object.entries(restoredFiles).map(([path, entry]) => ({
          path,
          content: entry.content,
        }));
        sendToPreview("PREVIEW_WRITE_FILES", { files: filesList });
      }

      setFiles(restoredFiles);
      setMessages((prev) => [
        ...prev,
        {
          id: String(Date.now()),
          role: "assistant",
          content: `Rolled back to snapshot ${snapshot.id.slice(0, 8)}. Preview updated to restored application state.`,
        },
      ]);
    },
    onBranchSwitched: (newFiles: SnapshotFilesMap, branch) => {
      const filesList = Object.entries(newFiles).map(([path, entry]) => ({
        path,
        content: entry.content,
      }));
      sendToPreview("PREVIEW_WRITE_FILES", { files: filesList });
      setFiles(newFiles);
      setMessages((prev) => [
        ...prev,
        {
          id: String(Date.now()),
          role: "assistant",
          content: `Switched active branch to ${branch.name}. Loaded branch head code tree.`,
        },
      ]);
    },
  });

  const {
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
    healingTelemetry,
    submitPrompt,
    extractOutline,
    submitBuildFromOutline,
    triggerRepair,
    cancelGeneration,
  } = useGenerationLoop({
    projectId,
    threadId: threadId ?? undefined,
    getCurrentFiles: () =>
      Object.fromEntries(Object.entries(files).map(([k, v]) => [k, v.content])),
    requestHealthCheck: checkPreviewHealthWhenLive,
    onFileChange: (file: ProjectFile) => {
      sendToPreview("PREVIEW_WRITE_FILES", { files: [file] });
      setPreviewError(null);
      updateFileContent(file.path, file.content, "AI streaming generation");
    },
    onFinish: () => {
      setCurrentSnapshotTrigger("generation");
    },
    onTurnComplete: (result) => {
      const files = result.files;
      let content = result.summary.trim();
      if (result.kind === "repair") {
        content =
          result.verification === "exhausted"
            ? "I couldn't fully fix that error automatically. Describe what you expected, or paste the error, and I'll take another pass."
            : `Fixed the preview error${files.length > 0 ? ` in ${files.map((f) => `\`${f}\``).join(", ")}` : ""}. The app runs cleanly now.`;
      } else if (!content) {
        content = `Updated ${files.length} file${files.length === 1 ? "" : "s"}.`;
      }
      if (result.kind === "generation" && result.verification === "exhausted") {
        content +=
          "\n\nThe preview still reports an error after 3 automatic fixes. Use **Repair** on the error banner or tell me what looks wrong.";
      }
      setMessages((prev) => [
        ...prev,
        {
          id: result.messageId ? `${result.messageId}:${Date.now()}` : String(Date.now()),
          role: "assistant",
          content,
          meta: {
            files,
            verification: result.verification,
            snapshotId: result.snapshotId,
            repairs: result.repairs,
          },
        },
      ]);
    },
    onProjectRenamed: (name: string) => {
      setProjectName(name);
    },
    onError: (errMessage: string) => {
      if (errMessage.startsWith("Self-healing halted")) return; // reported via onTurnComplete
      setMessages((prev) => [
        ...prev,
        {
          id: String(Date.now()),
          role: "assistant",
          tone: "error",
          content: errMessage,
          retryPrompt: lastSubmittedPromptRef.current || undefined,
        },
      ]);
    },
    onProviderKeyMissing: (provider: AiProvider) => {
      setHighlightedKeyProvider(provider);
      setIsApiKeysOpen(true);
    },
  });

  const switchedToCodeForTurnRef = useRef(false);
  const handleSelectWorkbenchTabRef = useRef(handleSelectWorkbenchTab);
  handleSelectWorkbenchTabRef.current = handleSelectWorkbenchTab;

  useEffect(() => {
    setIsGenerationStreaming(isStreaming);
  }, [isStreaming]);

  // Keep the newest message, streamed reply, and live progress in view.
  const scrollSignal = `${messages.length}:${streamingAssistantText.length}:${turnPhase}:${planSteps.length}`;
  useEffect(() => {
    if (!scrollSignal) return;
    const anchor = chatScrollRef.current;
    if (anchor && typeof anchor.scrollIntoView === "function") {
      anchor.scrollIntoView({ block: "end", behavior: "smooth" });
    }
  }, [scrollSignal]);

  useEffect(() => {
    if (!isStreaming) {
      if (switchedToCodeForTurnRef.current) {
        switchedToCodeForTurnRef.current = false;
        handleSelectWorkbenchTabRef.current("preview");
      }
      return;
    }

    const hasStreamStarted =
      planSteps.length > 0 ||
      activeStreamingFilePath !== null ||
      fileOperations.length > 0 ||
      streamingAssistantText.length > 0;

    if (hasStreamStarted && !switchedToCodeForTurnRef.current) {
      switchedToCodeForTurnRef.current = true;
      handleSelectWorkbenchTabRef.current("code");
    }
  }, [
    activeStreamingFilePath,
    fileOperations.length,
    isStreaming,
    planSteps.length,
    streamingAssistantText.length,
  ]);

  // The database viewer talks to the running app, so it needs the live sandbox.
  useEffect(() => {
    if (activeWorkbenchTab === "database") requestLiveSandbox();
  }, [activeWorkbenchTab, requestLiveSandbox]);

  const databaseViewer = useDatabaseViewer({
    projectId,
    isConnected,
    isStreaming,
    sendToPreview,
    onSeedSnapshotSaved: (snapshotId, sql) => {
      setFiles({
        ...files,
        "seed.sql": { content: sql },
      });
      sendToPreview("PREVIEW_WRITE_FILES", {
        files: [{ path: "seed.sql", content: sql }],
      });
      setMessages((prev) => [
        ...prev,
        {
          id: String(Date.now()),
          role: "assistant",
          content: `Exported preview database rows to seed.sql and saved snapshot ${snapshotId.slice(0, 8)} (database_seed).`,
        },
      ]);
    },
  });
  dbBridgeHandlerRef.current = databaseViewer.handleBridgeMessage;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        const active = document.activeElement;
        const isTextInput =
          active &&
          (active.tagName === "INPUT" ||
            active.tagName === "TEXTAREA" ||
            (active as HTMLElement).isContentEditable);

        if (isTextInput && !active.closest("[aria-label='Visual Canvas Inspector Panel']")) {
          return;
        }

        e.preventDefault();
        if (e.shiftKey) {
          if (canRedo) redo();
        } else {
          if (canUndo) undo();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [canUndo, canRedo, undo, redo]);

  const autoStartedPromptRef = useRef(false);

  const handlePromptSubmit = async (
    promptText: string,
    model: string,
    options?: PromptSubmitOptions
  ) => {
    if (!model.trim()) {
      setMessages((prev) => [
        ...prev,
        {
          id: String(Date.now()),
          role: "assistant",
          content: "Please select a live AI model in the prompt composer before sending a prompt.",
        },
      ]);
      return;
    }
    setIsManualRepairSession(false);
    // Start the WebContainer now so it boots while the model is still writing code.
    requestLiveSandbox();
    const localId = `local-${Date.now()}`;
    const attachmentIds = options?.attachmentIds ?? [];
    if (attachmentIds.length > 0) {
      const sent = pendingAttachments.filter((att) => attachmentIds.includes(att.id));
      setAttachmentsByMessageId((prev) => ({ ...prev, [localId]: sent }));
      setPendingAttachments((prev) => prev.filter((att) => !attachmentIds.includes(att.id)));
    }
    lastSubmittedPromptRef.current = promptText;
    const sentElements = options?.selectedElements ?? [];
    setMessages((prev) => [
      ...prev.filter((m) => m.id !== "initial"),
      {
        id: localId,
        role: "user",
        content: promptText,
        ...(sentElements.length > 0 ? { selectedElements: sentElements } : {}),
      },
    ]);
    if (sentElements.length > 0) {
      // The picked elements now belong to this message; the next one starts fresh.
      setPromptElements([]);
      setSelectedElement(null);
      setIsInspectMode(false);
    }
    await submitPrompt(promptText, model, options);
  };

  const handleCancelGeneration = () => {
    cancelGeneration();
    setMessages((prev) => [
      ...prev,
      { id: `stopped-${Date.now()}`, role: "assistant", tone: "notice", content: "Stopped" },
    ]);
  };

  const handleRetryPrompt = (promptText: string) => {
    if (!promptText.trim() || isStreaming) return;
    void handlePromptSubmit(promptText, aiSettings.selectedModel);
  };

  const handlePromptSubmitRef = useRef(handlePromptSubmit);
  handlePromptSubmitRef.current = handlePromptSubmit;

  useEffect(() => {
    const trimmed = initialPrompt?.trim();
    if (!autoStartPrompt || !trimmed || autoStartedPromptRef.current) return;
    if (isHydratingProject || aiSettings.isLoadingModels || !aiSettings.selectedModel.trim()) {
      return;
    }
    if (messages.some((msg) => msg.role === "user")) {
      autoStartedPromptRef.current = true;
      return;
    }
    autoStartedPromptRef.current = true;
    void handlePromptSubmitRef.current(trimmed, aiSettings.selectedModel);
  }, [
    aiSettings.isLoadingModels,
    aiSettings.selectedModel,
    autoStartPrompt,
    initialPrompt,
    isHydratingProject,
    messages,
  ]);

  const handleMultimodalSubmit = async (payload: MultimodalSubmitPayload): Promise<boolean> => {
    setIsManualRepairSession(false);
    const result = await extractOutline({
      prompt: payload.prompt,
      model: payload.model,
      threadId: threadId ?? undefined,
      attachmentIds: payload.attachmentIds,
      sourceUrl: payload.sourceUrl,
      visionOverride: payload.visionOverride,
    });

    if (!result) {
      return false;
    }

    setThreadId(result.outline.threadId);
    setPendingAttachments((prev) => prev.filter((att) => !payload.attachmentIds.includes(att.id)));
    setAttachmentsByMessageId((prev) => ({
      ...prev,
      [result.userMessage.id]: result.attachments,
    }));
    setOutlines((prev) => [
      ...prev.map((o) =>
        o.threadId === result.outline.threadId && o.status === "ready"
          ? { ...o, status: "superseded" as const }
          : o
      ),
      result.outline,
    ]);
    setMessages((prev) => [
      ...prev.filter((m) => m.id !== "initial"),
      {
        id: result.userMessage.id,
        role: result.userMessage.role,
        content: result.userMessage.content,
      },
      {
        id: result.outlineMessage.id,
        role: result.outlineMessage.role,
        content: result.outlineMessage.content,
      },
    ]);
    return true;
  };

  const handleOutlineUpdated = (updated: DesignOutlineDto) => {
    setOutlines((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
  };

  const handleOutlineCloned = (cloned: DesignOutlineDto, outlineMessage: ThreadMessageDto) => {
    setOutlines((prev) => [
      ...prev.map((o) =>
        o.threadId === cloned.threadId && o.status === "ready"
          ? { ...o, status: "superseded" as const }
          : o
      ),
      cloned,
    ]);
    setMessages((prev) => [
      ...prev,
      {
        id: outlineMessage.id,
        role: outlineMessage.role,
        content: outlineMessage.content,
      },
    ]);
  };

  const handleBuildOutline = async (outlineId: string, latestPayload: DesignOutlinePayload) => {
    setIsManualRepairSession(false);
    requestLiveSandbox();
    const previousOutlines = outlines;
    setOutlines((prev) =>
      prev.map((o) =>
        o.id === outlineId
          ? { ...o, status: "confirmed" as const, editedOutline: latestPayload }
          : o
      )
    );

    const started = await submitBuildFromOutline({
      outlineId,
      editedOutline: latestPayload,
      model: aiSettings.selectedModel,
      promptSummary: latestPayload.appSummary,
    });

    if (!started) {
      setOutlines(previousOutlines);
    }
  };

  const handleInlineRemix = async (template: TemplateSummaryDto) => {
    if (remixingTemplateSlug) return;
    setStarterStripError(null);
    setRemixingTemplateSlug(template.slug);
    try {
      const res = await fetch(`/api/templates/${encodeURIComponent(template.slug)}/remix`, {
        method: "POST",
        headers: {
          "Idempotency-Key": crypto.randomUUID(),
        },
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || "Failed to remix template");
      }
      const data = (await res.json()) as RemixTemplateResponse;
      if (onNavigate) {
        onNavigate(data.redirectUrl);
      } else {
        window.location.assign(data.redirectUrl);
      }
    } catch (err) {
      setStarterStripError(err instanceof Error ? err.message : "Could not remix template");
    } finally {
      setRemixingTemplateSlug(null);
    }
  };

  const outlineByMessageId = useMemo(() => {
    const map = new Map<string, DesignOutlineDto>();
    for (const outline of outlines) {
      if (outline.outlineMessageId) {
        map.set(outline.outlineMessageId, outline);
      }
    }
    return map;
  }, [outlines]);

  const [iframeKey, setIframeKey] = useState(0);

  // The static build stays on screen until the live runner is ready, but only while the code
  // still matches it; after an edit the runner (and its boot progress) is shown instead.
  const showInstantPreview =
    instantPreview !== null &&
    files === instantFilesRef.current &&
    (!isLiveSandboxRequested || !isConnected);

  const instantFrameRef = useRef<HTMLIFrameElement>(null);
  const instantOrigin = useMemo(() => {
    if (!instantPreview) return null;
    try {
      return new URL(instantPreview.url).origin;
    } catch {
      return null;
    }
  }, [instantPreview]);

  // The instant build reports its route the same way the live app does.
  useEffect(() => {
    if (!instantOrigin) return;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== instantOrigin) return;
      const data = event.data as Partial<BridgeMessage> | null;
      if (data?.protocol !== "sparkweb:bridge:v1" || data.type !== "PREVIEW_NAVIGATE") return;
      const path = (data.payload as { path?: unknown } | undefined)?.path;
      if (typeof path === "string") setCurrentPath(path);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [instantOrigin]);

  /** Where "Open in new tab" goes: the frame actually on screen, at the current route. */
  const externalPreviewUrl = showInstantPreview
    ? instantPreview
      ? resolveAppRoute(instantPreview.url, currentPath)
      : null
    : isConnected && livePreviewUrl
      ? resolveAppRoute(livePreviewUrl, currentPath)
      : null;

  const handleReload = () => {
    if (showInstantPreview && !isLiveSandboxRequested) {
      setInstantPath(currentPath);
      setInstantFrameKey((prev) => prev + 1);
      return;
    }
    if (isConnected) {
      sendToPreview("PREVIEW_RELOAD", { path: currentPath });
      return;
    }
    resetConnection();
    runnerReadyRef.current = false;
    bootedCurrentRunnerRef.current = false;
    setIframeKey((prev) => prev + 1);
  };

  const handleNavigate = (rawPath: string) => {
    const newPath = normalizeAddressBarPath(rawPath);
    setCurrentPath(newPath);
    if (showInstantPreview && !isLiveSandboxRequested) {
      const frameWindow = instantFrameRef.current?.contentWindow;
      if (frameWindow && instantOrigin) {
        frameWindow.postMessage(
          {
            protocol: "sparkweb:bridge:v1",
            type: "PREVIEW_NAVIGATE",
            source: "sparkweb:host",
            payload: { path: newPath },
            timestamp: Date.now(),
          },
          instantOrigin
        );
      } else {
        setInstantPath(newPath);
      }
      return;
    }
    sendToPreview("PREVIEW_NAVIGATE", { path: newPath });
  };

  const handleToggleInspect = () => {
    setIsInspectMode(!isInspectMode);
  };

  const isEmptyBuilderState =
    !isStarterStripDismissed &&
    messages.every((m) => m.role !== "user") &&
    currentSnapshotTrigger !== "generation" &&
    currentSnapshotTrigger !== "remix" &&
    !forkedFromTemplate;

  if (projectLoadError) {
    return (
      <BuilderShell
        projectName="Project Unavailable"
        user={user}
        projectSwitcher={
          <ProjectSwitcher
            currentProjectId={projectId}
            currentProjectName="Unavailable"
            onNavigate={onNavigate}
          />
        }
      >
        <div className="flex h-[calc(100vh-3.5rem)] items-center justify-center p-6">
          <div className="max-w-md space-y-4 rounded-xl border border-border bg-card p-6 text-center shadow-sm">
            <h1 className="text-lg font-semibold text-foreground">Unable to open workspace</h1>
            <p role="alert" className="text-sm text-muted-foreground">
              {projectLoadError}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Link href="/projects" className={buttonVariants({ size: "sm" })}>
                Back to Projects
              </Link>
              <Link
                href="/templates"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Browse Templates
              </Link>
            </div>
          </div>
        </div>
      </BuilderShell>
    );
  }

  return (
    <BuilderShell
      projectName={projectName}
      user={user}
      projectSwitcher={
        <ProjectSwitcher
          currentProjectId={projectId}
          currentProjectName={projectName}
          onNavigate={onNavigate}
        />
      }
      projectBadge={
        forkedFromTemplate ? (
          <Badge variant="secondary" className="hidden gap-1 text-2xs sm:inline-flex">
            <GitFork className="h-3 w-3" aria-hidden="true" />
            <span>Remixed from {forkedFromTemplate.name}</span>
          </Badge>
        ) : undefined
      }
      headerActions={
        <div className="flex items-center gap-2">
          <Link
            href="/templates"
            className={buttonVariants({
              variant: "ghost",
              size: "sm",
              className: "hidden h-8 gap-1.5 text-xs md:inline-flex",
            })}
          >
            <LayoutTemplate className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Templates</span>
          </Link>

          <PublishPopover
            domain={publishing.domain}
            activeDeployment={publishing.activeDeployment}
            deployments={publishing.deployments}
            inProgressDeployment={publishing.inProgressDeployment}
            isPublishing={publishing.isPublishing}
            isStreaming={isGenerationStreaming}
            previewClean={!previewError}
            error={publishing.error}
            onPublish={() => {
              void publishing.publishNow({
                previewClean: !previewError,
                isStreaming: isGenerationStreaming,
              });
            }}
            onRollback={(depId) => {
              void publishing.rollbackDeployment(depId);
            }}
            onUnpublish={() => {
              void publishing.unpublish();
            }}
            onOpenDomainDialog={() => {
              publishing.clearDomainError();
              setIsDomainDialogOpen(true);
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setHighlightedKeyProvider(null);
              setIsApiKeysOpen(true);
            }}
            aria-label="Configure AI API keys"
            className="h-8 gap-1.5 text-xs"
          >
            <KeyRound className="h-3.5 w-3.5 text-ember-500" />
            <span>API Keys</span>
            {aiSettings.hasKeyForProvider("openrouter") && (
              <Badge
                variant="secondary"
                className="ml-0.5 bg-emerald-500/15 px-1.5 py-0 text-2xs text-emerald-700 dark:text-emerald-300"
              >
                OpenRouter
              </Badge>
            )}
          </Button>
        </div>
      }
      branchSwitcher={
        <BranchSwitcher
          branches={versionHistory.branches}
          activeBranchId={versionHistory.activeBranchId}
          onSwitchBranch={versionHistory.switchBranch}
          onCreateBranchClick={() => {
            setBranchSourceSnapshotId(null);
            setBranchSourceMessage(null);
            setIsCreateBranchOpen(true);
          }}
          onDeleteBranchClick={versionHistory.deleteBranch}
        />
      }
    >
      <BuilderWorkbench
        onToggleInspector={handleToggleInspect}
        revealChatRequest={composerFocusRequest}
        chatContent={
          <ChatPanel title="Prompt Assistant">
            <div className="flex h-full flex-col justify-between space-y-4">
              <div
                className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1"
                role="log"
                aria-live="polite"
                aria-label="Conversation with spark"
              >
                {messages.map((msg) => {
                  const linkedOutline = outlineByMessageId.get(msg.id);
                  return (
                    <ChatMessageItem
                      key={msg.id}
                      entry={msg}
                      attachments={attachmentsByMessageId[msg.id] ?? []}
                      onRetry={handleRetryPrompt}
                      retryDisabled={isStreaming || isExtractingOutline}
                    >
                      {linkedOutline && (
                        <div className="w-full max-w-[98%]">
                          <DesignOutlineCard
                            projectId={projectId}
                            outline={linkedOutline}
                            isBusy={isStreaming || isExtractingOutline}
                            onOutlineUpdated={handleOutlineUpdated}
                            onOutlineCloned={handleOutlineCloned}
                            onBuildOutline={handleBuildOutline}
                          />
                        </div>
                      )}
                    </ChatMessageItem>
                  );
                })}

                {isEmptyBuilderState && starterTemplates.length > 0 && (
                  <section
                    aria-label="Starter templates"
                    className="rounded-xl border border-border bg-card/60 p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-foreground">
                        Start from a template
                      </span>
                      <div className="flex items-center gap-2">
                        <Link
                          href="/templates"
                          className="text-2xs font-medium text-primary hover:underline"
                        >
                          Browse all
                        </Link>
                        <button
                          type="button"
                          onClick={() => setIsStarterStripDismissed(true)}
                          className="text-2xs text-muted-foreground hover:text-foreground"
                        >
                          Blank Starter
                        </button>
                      </div>
                    </div>

                    {starterStripError && (
                      <p role="alert" className="text-xs text-destructive">
                        {starterStripError}
                      </p>
                    )}

                    <div className="grid gap-2 sm:grid-cols-2">
                      {starterTemplates.map((tpl) => {
                        const isBusy = remixingTemplateSlug === tpl.slug;
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            disabled={remixingTemplateSlug !== null}
                            onClick={() => {
                              void handleInlineRemix(tpl);
                            }}
                            className="flex flex-col items-start gap-1 rounded-lg border border-border bg-background/70 p-2.5 text-left transition-colors hover:border-ring hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                          >
                            <div className="flex w-full items-center justify-between gap-1">
                              <span className="truncate text-xs font-medium text-foreground">
                                {tpl.name}
                              </span>
                              {isBusy && (
                                <Loader2
                                  className="h-3 w-3 shrink-0 animate-spin text-muted-foreground"
                                  aria-hidden="true"
                                />
                              )}
                            </div>
                            <span className="text-2xs text-muted-foreground">
                              {TEMPLATE_CATEGORY_LABELS[tpl.category]}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}

                {isStreaming && streamingAssistantText.trim() && (
                  <div className="flex flex-col items-start gap-1.5">
                    <div className="flex items-center gap-1.5 text-2xs font-medium text-muted-foreground">
                      <LogoMark className="h-3.5 w-3.5 animate-pulse" />
                      <span>spark</span>
                    </div>
                    <div className="max-w-[92%] rounded-xl border border-ember-500/30 bg-card px-3.5 py-2.5 text-sm leading-relaxed text-foreground shadow-sm">
                      <ChatMarkdown content={streamingAssistantText} />
                      <span
                        className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse rounded-sm bg-ember-500/70 align-middle"
                        aria-hidden="true"
                      />
                    </div>
                  </div>
                )}

                {isStreaming && (
                  <GenerationProgressCard
                    isStreaming={isStreaming}
                    phase={turnPhase}
                    startedAt={turnStartedAt}
                    contextStats={contextStats}
                    planSteps={planSteps}
                    fileOperations={fileOperations}
                    healingTelemetry={healingTelemetry}
                  />
                )}
                <div ref={chatScrollRef} aria-hidden="true" />
              </div>

              <div className="space-y-3 pt-2 border-t border-border/40">
                {versionHistory.isInspectMode ? (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200">
                    <p className="font-semibold mb-1">Inspect Mode Active</p>
                    <p className="text-2xs text-muted-foreground">
                      Prompt submission and canvas direct edits are locked while inspecting
                      historical versions. Exit inspection or restore this version to make changes.
                    </p>
                  </div>
                ) : (
                  <>
                    {!isStreaming && forkedFromTemplate?.starterPrompt && (
                      <div className="flex flex-wrap gap-1.5">
                        <Badge
                          variant="secondary"
                          className="cursor-pointer hover:bg-accent text-xs font-normal transition"
                          onClick={() =>
                            handlePromptSubmit(
                              forkedFromTemplate.starterPrompt ?? "",
                              aiSettings.selectedModel
                            )
                          }
                        >
                          + {forkedFromTemplate.starterPrompt.slice(0, 56)}
                          {forkedFromTemplate.starterPrompt.length > 56 ? "..." : ""}
                        </Badge>
                      </div>
                    )}

                    <PromptComposer
                      projectId={projectId}
                      threadId={threadId}
                      onSubmit={(text, model, options) => {
                        void handlePromptSubmit(text, model, options);
                      }}
                      onSubmitMultimodal={handleMultimodalSubmit}
                      onCancel={handleCancelGeneration}
                      hasExistingApp={Object.keys(files).length > 0}
                      selectedElements={promptElements}
                      onRemoveSelectedElement={(element) =>
                        setPromptElements((prev) =>
                          prev.filter((item) => !isSameElementReference(item, element))
                        )
                      }
                      focusRequest={composerFocusRequest}
                      isStreaming={isStreaming}
                      isExtractingOutline={isExtractingOutline}
                      selectedModel={aiSettings.selectedModel}
                      onModelChange={aiSettings.setSelectedModel}
                      openRouterModels={aiSettings.openRouterModels}
                      directModels={aiSettings.directModels}
                      configuredProviders={aiSettings.configuredProviders}
                      providerErrors={aiSettings.providerErrors}
                      isLoadingModels={aiSettings.isLoadingModels}
                      onRefreshModels={aiSettings.refreshAllModels}
                      openRouterKeyBudget={aiSettings.openRouterKeyBudget}
                      hasOpenRouterKey={aiSettings.hasKeyForProvider("openrouter")}
                      pendingAttachments={pendingAttachments}
                      onAttachmentUploaded={(att) => {
                        setThreadId(att.threadId);
                        setPendingAttachments((prev) => [...prev, att]);
                      }}
                      onAttachmentRemoved={(attId) => {
                        setPendingAttachments((prev) => prev.filter((a) => a.id !== attId));
                      }}
                      extractionError={extractionError}
                      onDismissExtractionError={clearExtractionError}
                      onOpenApiKeys={() => {
                        setHighlightedKeyProvider("openrouter");
                        setIsApiKeysOpen(true);
                      }}
                      initialPrompt={initialPrompt}
                    />
                  </>
                )}
              </div>
            </div>
          </ChatPanel>
        }
        previewContent={
          <div className="flex h-full w-full flex-col overflow-hidden">
            <div
              role="tablist"
              aria-label="Workbench surface"
              className="flex h-10 shrink-0 items-center justify-between border-b border-border bg-card/80 px-3"
            >
              <div className="inline-flex items-center gap-1 rounded-lg bg-muted p-0.5">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeWorkbenchTab === "preview"}
                  onClick={() => handleSelectWorkbenchTab("preview")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    activeWorkbenchTab === "preview"
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Preview</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeWorkbenchTab === "code"}
                  onClick={() => handleSelectWorkbenchTab("code")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    activeWorkbenchTab === "code"
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Code</span>
                  {activeStreamingFilePath && (
                    <Loader2
                      className="h-3 w-3 animate-spin text-ember-500"
                      aria-label="Streaming code"
                    />
                  )}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeWorkbenchTab === "database"}
                  onClick={() => handleSelectWorkbenchTab("database")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    activeWorkbenchTab === "database"
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Database className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Database</span>
                  {databaseViewer.viewerMode === "STREAMING_LOCKED" ? (
                    <Lock className="h-3 w-3 text-amber-500" aria-label="Read only locked" />
                  ) : (
                    databaseViewer.isDbReady && (
                      <Badge variant="secondary" className="ml-0.5 h-4 px-1.5 font-mono text-2xs">
                        {databaseViewer.tables.length}
                      </Badge>
                    )
                  )}
                </button>
              </div>
            </div>

            <div
              className={cn(
                "flex min-h-0 flex-1 flex-col",
                activeWorkbenchTab !== "preview" && "hidden"
              )}
              aria-hidden={activeWorkbenchTab !== "preview"}
            >
              <PreviewToolbar
                activeDevice={device}
                onDeviceChange={setDevice}
                onReload={handleReload}
                currentPath={currentPath}
                onNavigate={handleNavigate}
                isConnected={isConnected}
                isInstantPreview={showInstantPreview}
                hasPreviewError={previewError !== null}
                externalUrl={externalPreviewUrl}
                isInspectMode={isInspectMode}
                onToggleInspect={handleToggleInspect}
                isHistoryOpen={versionHistory.isDrawerOpen}
                onToggleHistory={versionHistory.toggleDrawer}
              />

              {versionHistory.isInspectMode && versionHistory.inspectSnapshotId && (
                <InspectModeBanner
                  snapshotId={versionHistory.inspectSnapshotId}
                  snapshotMessage={
                    versionHistory.snapshots.find((s) => s.id === versionHistory.inspectSnapshotId)
                      ?.message
                  }
                  onRestore={() => {
                    if (versionHistory.inspectSnapshotId) {
                      versionHistory.executeRollback(versionHistory.inspectSnapshotId);
                    }
                  }}
                  onBranchFromHere={() => {
                    if (versionHistory.inspectSnapshotId) {
                      const snap = versionHistory.snapshots.find(
                        (s) => s.id === versionHistory.inspectSnapshotId
                      );
                      setBranchSourceSnapshotId(versionHistory.inspectSnapshotId);
                      setBranchSourceMessage(snap?.message || null);
                      setIsCreateBranchOpen(true);
                    }
                  }}
                  onExit={versionHistory.exitInspectMode}
                  isRollingBack={versionHistory.isRollingBack}
                />
              )}

              {previewError && (
                <div className="p-3 bg-muted/40 border-b border-border">
                  <PreviewErrorBanner
                    error={previewError}
                    onRepair={(err) => {
                      setIsManualRepairSession(true);
                      void triggerRepair(err, aiSettings.selectedModel);
                    }}
                    onReloadWorkspace={() => window.location.reload()}
                    isRepairing={isStreaming && healingTelemetry.status === "in_progress"}
                    remainingRetries={
                      isManualRepairSession ? Math.max(0, 3 - healingTelemetry.totalRepairs) : 3
                    }
                    onDismiss={() => {
                      setPreviewError(null);
                      setIsManualRepairSession(false);
                    }}
                  />
                </div>
              )}

              <div className="relative flex min-h-0 flex-1 flex-col">
                {isLiveSandboxRequested && (
                  <PreviewFrame
                    key={iframeKey}
                    iframeRef={iframeRef}
                    src={sandboxUrl}
                    device={device}
                    // Boots underneath the instant preview and takes over once ready.
                    className={cn(
                      "flex-1",
                      showInstantPreview && "pointer-events-none absolute inset-0 opacity-0"
                    )}
                    onLoad={() => {
                      if (!runnerReadyRef.current) {
                        sendToPreview("PREVIEW_HEARTBEAT", { ping: true });
                      }
                    }}
                  />
                )}
                {showInstantPreview && instantPreview && (
                  <>
                    <PreviewFrame
                      key={`instant-${instantFrameKey}`}
                      iframeRef={instantFrameRef}
                      src={resolveAppRoute(instantPreview.url, instantPath)}
                      device={device}
                      title="Sparkweb Instant Preview"
                      className="flex-1"
                    />
                    <div
                      role="status"
                      className="pointer-events-none absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full border border-border bg-background/90 px-3 py-1 text-2xs text-muted-foreground shadow-sm backdrop-blur"
                    >
                      {isLiveSandboxRequested ? (
                        <>
                          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                          Starting live sandbox…
                        </>
                      ) : (
                        <>
                          <Zap className="h-3 w-3 text-sky-500" aria-hidden="true" />
                          Instant preview · editing starts the live sandbox
                        </>
                      )}
                    </div>
                  </>
                )}
                {projectId !== DEFAULT_WORKSPACE_ID &&
                  !isHydratingProject &&
                  Object.keys(files).length === 0 &&
                  !isStreaming &&
                  !previewError && (
                    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-background/95 p-6 text-center backdrop-blur-sm">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-ember-500/30 bg-ember-500/10 text-ember-400">
                        <Sparkles className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div className="space-y-1">
                        <p className="text-sm font-medium text-foreground">
                          Ready to build your app
                        </p>
                        <p className="max-w-sm text-xs text-muted-foreground">
                          Send a prompt in the assistant to create files live and launch the
                          preview.
                        </p>
                      </div>
                    </div>
                  )}
              </div>
            </div>

            <div
              className={cn(
                "flex min-h-0 flex-1 flex-col overflow-hidden",
                activeWorkbenchTab !== "code" && "hidden"
              )}
              aria-hidden={activeWorkbenchTab !== "code"}
            >
              {(() => {
                const hasUserActivity =
                  hasUnsavedCanvasChanges ||
                  messages.some((msg) => msg.role === "user") ||
                  fileOperations.length > 0 ||
                  Object.keys(streamingFileContents).length > 0;
                const hasNonEmptyFiles = Object.keys(files).length > 0;
                const hasRealCodeFiles =
                  hasNonEmptyFiles && (currentSnapshotTrigger !== "initial" || hasUserActivity);
                const visibleCodeFiles =
                  !isHydratingProject && hasRealCodeFiles ? files : EMPTY_FILES;
                const isAwaitingGeneration =
                  !isHydratingProject && !hasRealCodeFiles && !isStreaming;

                return (
                  <CodeWorkspace
                    files={visibleCodeFiles}
                    streamingFileContents={streamingFileContents}
                    activeStreamingFilePath={activeStreamingFilePath}
                    isStreaming={isStreaming}
                    isLoading={isHydratingProject}
                    isAwaitingGeneration={isAwaitingGeneration}
                    isReadOnly={versionHistory.isInspectMode}
                    hasUnsavedChanges={hasUnsavedCanvasChanges}
                    onUpdateFile={(filePath, nextContent) => {
                      updateFileContent(filePath, nextContent, "Code editor update");
                      sendToPreview("PREVIEW_WRITE_FILES", {
                        files: [{ path: filePath, content: nextContent }],
                      });
                    }}
                    onSaveCheckpoint={() => {
                      void versionHistory.createManualCheckpoint(files, "Manual code checkpoint");
                    }}
                  />
                );
              })()}
            </div>

            <div
              className={cn(
                "flex min-h-0 flex-1 flex-col overflow-hidden",
                activeWorkbenchTab !== "database" && "hidden"
              )}
              aria-hidden={activeWorkbenchTab !== "database"}
            >
              <DatabaseViewer
                viewerMode={databaseViewer.viewerMode}
                tables={databaseViewer.tables}
                selectedTable={databaseViewer.selectedTable}
                selectedTableName={databaseViewer.selectedTableName}
                isIntrospecting={databaseViewer.isIntrospecting}
                introspectError={databaseViewer.introspectError}
                rows={databaseViewer.rows}
                totalCount={databaseViewer.totalCount}
                page={databaseViewer.page}
                pageSize={databaseViewer.pageSize}
                sortColumn={databaseViewer.sortColumn}
                sortDirection={databaseViewer.sortDirection}
                searchQuery={databaseViewer.searchQuery}
                isLoadingRows={databaseViewer.isLoadingRows}
                rowsError={databaseViewer.rowsError}
                savedQueries={databaseViewer.savedQueries}
                isLoadingQueries={databaseViewer.isLoadingQueries}
                isExportingSeed={databaseViewer.isExportingSeed}
                seedFeedback={databaseViewer.seedFeedback}
                onDismissSeedFeedback={() => databaseViewer.setSeedFeedback(null)}
                onSelectTable={databaseViewer.handleSelectTable}
                onPageChange={databaseViewer.setPage}
                onPageSizeChange={databaseViewer.setPageSize}
                onSortChange={databaseViewer.handleSortChange}
                onSearchChange={databaseViewer.handleSearchChange}
                onRefreshAll={() => {
                  databaseViewer.refreshActiveView().catch(() => {});
                }}
                onExecuteMutation={databaseViewer.executeMutation}
                onExecuteRawSql={databaseViewer.executeRawSql}
                onSaveSnippet={databaseViewer.saveQuerySnippet}
                onUpdateSnippet={databaseViewer.updateQuerySnippet}
                onDeleteSnippet={databaseViewer.deleteQuerySnippet}
                onSaveSeedData={databaseViewer.exportAndSaveSeed}
                onAskSparkSchema={(prompt) => {
                  handlePromptSubmit(prompt, aiSettings.selectedModel);
                }}
                connectedDatabase={
                  externalDatabase.connection
                    ? DATABASE_PROVIDER_LABELS[externalDatabase.connection.provider]
                    : null
                }
                connectionControl={
                  <ConnectDatabaseDialog
                    database={externalDatabase}
                    files={files}
                    isRewireDisabled={isStreaming}
                    onRewire={(prompt) => {
                      handlePromptSubmit(prompt, aiSettings.selectedModel);
                    }}
                  />
                }
              />
            </div>
          </div>
        }
      />

      <VersionHistoryDrawer
        isOpen={versionHistory.isDrawerOpen}
        onClose={versionHistory.closeDrawer}
        snapshots={versionHistory.filteredSnapshots}
        activeSnapshotId={
          versionHistory.activeBranchId
            ? versionHistory.branches.find((b) => b.id === versionHistory.activeBranchId)
                ?.headSnapshotId
            : null
        }
        inspectSnapshotId={versionHistory.inspectSnapshotId}
        inspectDiff={versionHistory.inspectDiff}
        isLoadingSnapshots={versionHistory.isLoadingSnapshots}
        isLoadingDiff={versionHistory.isLoadingDiff}
        nextCursor={versionHistory.nextCursor}
        onLoadMore={versionHistory.loadMoreSnapshots}
        onInspectSnapshot={versionHistory.enterInspectMode}
        onExitInspect={versionHistory.exitInspectMode}
        onRollbackSnapshot={(id) => versionHistory.executeRollback(id)}
        onBranchFromSnapshot={(id, msg) => {
          setBranchSourceSnapshotId(id);
          setBranchSourceMessage(msg);
          setIsCreateBranchOpen(true);
        }}
        onSaveCheckpoint={(msg, tag) => versionHistory.createManualCheckpoint(files, msg, tag)}
        searchQuery={versionHistory.searchQuery}
        onSearchQueryChange={versionHistory.setSearchQuery}
        selectedTriggerFilter={versionHistory.selectedTriggerFilter}
        onTriggerFilterChange={versionHistory.setSelectedTriggerFilter}
      />

      <CreateBranchDialog
        isOpen={isCreateBranchOpen}
        onClose={() => {
          setIsCreateBranchOpen(false);
          setBranchSourceSnapshotId(null);
          setBranchSourceMessage(null);
        }}
        onSubmit={async (name, switchActive) => {
          const b = await versionHistory.createBranch(
            name,
            branchSourceSnapshotId || undefined,
            switchActive
          );
          return Boolean(b);
        }}
        fromSnapshotId={branchSourceSnapshotId}
        fromSnapshotMessage={branchSourceMessage}
      />

      <ApiKeysDialog
        open={isApiKeysOpen}
        onOpenChange={(open) => {
          setIsApiKeysOpen(open);
          if (!open) {
            setHighlightedKeyProvider(null);
          }
        }}
        configuredKeys={aiSettings.configuredKeys}
        envProviders={aiSettings.envProviders}
        highlightedProvider={highlightedKeyProvider}
        onSaveKey={aiSettings.saveApiKey}
        onRemoveKey={aiSettings.removeApiKey}
      />

      <CustomDomainDialog
        open={isDomainDialogOpen}
        onOpenChange={(open) => {
          setIsDomainDialogOpen(open);
          if (!open) {
            publishing.clearDomainError();
          }
        }}
        domain={publishing.domain}
        dnsInstructions={publishing.dnsInstructions}
        isUpdating={publishing.isUpdatingDomain}
        isVerifying={publishing.isVerifyingDomain}
        error={publishing.domainError}
        onUpdateSubdomain={publishing.updateSubdomain}
        onSaveCustomDomain={publishing.saveCustomDomain}
        onVerifyDomain={publishing.verifyCustomDomain}
        onRemoveCustomDomain={publishing.removeCustomDomain}
      />
    </BuilderShell>
  );
}
