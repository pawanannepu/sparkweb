"use client";

import {
  AI_PROVIDERS,
  type AiModelOption,
  type AiProvider,
  ALLOWED_IMAGE_MIME_TYPES,
  type DesignAttachmentDto,
  isOpenRouterModelId,
  MAX_DESIGN_IMAGES,
  MAX_IMAGE_BYTES,
  type OpenRouterKeyBudgetDto,
  type PromptElementReference,
  resolveModelProvider,
} from "@spark/shared";
import {
  AlertTriangle,
  Check,
  Cpu,
  Globe,
  ImagePlus,
  KeyRound,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import {
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { ExtractionErrorState } from "@/hooks/useGenerationLoop";
import { SelectedElementChips } from "./SelectedElementChips";

export interface MultimodalSubmitPayload {
  prompt: string;
  model: string;
  attachmentIds: string[];
  sourceUrl?: string;
  visionOverride?: boolean;
}

export interface PromptSubmitOptions {
  /** Pending image attachments sent straight to the code model with this message. */
  attachmentIds?: string[];
  visionOverride?: boolean;
  /** Elements picked in the preview with the inspector; the model targets them. */
  selectedElements?: PromptElementReference[];
}

export interface PromptComposerProps {
  projectId?: string;
  threadId?: string | null;
  onSubmit: (prompt: string, model: string, options?: PromptSubmitOptions) => void;
  onSubmitMultimodal?: (payload: MultimodalSubmitPayload) => Promise<boolean> | boolean;
  onCancel?: () => void;
  isStreaming?: boolean;
  isExtractingOutline?: boolean;
  disabled?: boolean;
  className?: string;
  selectedModel?: string;
  onModelChange?: (modelId: string) => void;
  openRouterModels?: readonly AiModelOption[];
  directModels?: readonly AiModelOption[];
  configuredProviders?: readonly AiProvider[];
  providerErrors?: Partial<Record<AiProvider, string>>;
  isLoadingModels?: boolean;
  onRefreshModels?: (provider?: AiProvider) => void | Promise<void>;
  openRouterKeyBudget?: OpenRouterKeyBudgetDto | null;
  hasOpenRouterKey?: boolean;
  onOpenApiKeys?: () => void;
  pendingAttachments?: readonly DesignAttachmentDto[];
  onAttachmentUploaded?: (attachment: DesignAttachmentDto) => void;
  onAttachmentRemoved?: (attachmentId: string) => void;
  extractionError?: ExtractionErrorState | null;
  onDismissExtractionError?: () => void;
  initialPrompt?: string | null;
  /** True once the project has code, so the composer invites follow-up changes. */
  hasExistingApp?: boolean;
  /** Elements picked in the preview; sent with the next message. */
  selectedElements?: readonly PromptElementReference[];
  onRemoveSelectedElement?: (element: PromptElementReference) => void;
  /** Changes whenever the composer should take focus (e.g. after picking an element). */
  focusRequest?: number;
}

type ProviderFilterTab = "all" | AiProvider;
type TierFilterTab = "all" | "free" | "paid";

const PROVIDER_TAB_LABELS: Record<ProviderFilterTab, string> = {
  all: "All",
  openrouter: "OpenRouter",
  anthropic: "Anthropic",
  openai: "OpenAI",
  gemini: "Gemini",
};

function formatBytesLabel(sizeBytes: number | null): string {
  if (!sizeBytes) return "";
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  if (sizeBytes < 1024 * 1024) return `${Math.round(sizeBytes / 1024)} KB`;
  return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function PromptComposer({
  projectId,
  threadId,
  onSubmit,
  onSubmitMultimodal,
  onCancel,
  isStreaming = false,
  isExtractingOutline = false,
  disabled = false,
  className,
  selectedModel: controlledModel,
  onModelChange,
  openRouterModels = [],
  directModels = [],
  configuredProviders,
  providerErrors = {},
  isLoadingModels = false,
  onRefreshModels,
  openRouterKeyBudget = null,
  hasOpenRouterKey = false,
  onOpenApiKeys,
  pendingAttachments = [],
  onAttachmentUploaded,
  onAttachmentRemoved,
  extractionError = null,
  onDismissExtractionError,
  initialPrompt,
  hasExistingApp = false,
  selectedElements = [],
  onRemoveSelectedElement,
  focusRequest = 0,
}: PromptComposerProps) {
  const [prompt, setPrompt] = useState(initialPrompt ?? "");
  const [internalModel, setInternalModel] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [providerTab, setProviderTab] = useState<ProviderFilterTab>("all");
  const [tierTab, setTierTab] = useState<TierFilterTab>("all");
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [modelRequiredHint, setModelRequiredHint] = useState(false);

  const [sourceUrl, setSourceUrl] = useState("");
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [visionOverride, setVisionOverride] = useState(false);
  const [isDragActive, setIsDragActive] = useState(false);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [reviewOutlineFirst, setReviewOutlineFirst] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (focusRequest > 0) textareaRef.current?.focus();
  }, [focusRequest]);

  const selectedModel = (controlledModel ?? internalModel).trim();
  const hasSelectedModel = selectedModel.length > 0;
  const isBusy = isStreaming || isExtractingOutline;

  const selectModel = (modelId: string) => {
    if (controlledModel === undefined) {
      setInternalModel(modelId);
    }
    onModelChange?.(modelId);
    setModelRequiredHint(false);
    setVisionOverride(false);
    setSearchQuery("");
    setIsMenuOpen(false);
  };

  const handleSelectProviderTab = (tab: ProviderFilterTab) => {
    setProviderTab(tab);
    if (tab !== "all" && tab !== "openrouter") {
      setTierTab("all");
    }
    if (tab !== "all") {
      void onRefreshModels?.(tab);
    } else {
      void onRefreshModels?.();
    }
  };

  const configuredDirectModels = useMemo<readonly AiModelOption[]>(() => {
    if (!configuredProviders) return directModels;
    return directModels.filter((m) => configuredProviders.includes(m.provider));
  }, [configuredProviders, directModels]);

  const visibleOpenRouterModels = useMemo<readonly AiModelOption[]>(() => {
    if (!configuredProviders || configuredProviders.length === 0) return openRouterModels;
    return configuredProviders.includes("openrouter") ? openRouterModels : [];
  }, [configuredProviders, openRouterModels]);

  const allKnownModels = useMemo<readonly AiModelOption[]>(
    () => [...openRouterModels, ...directModels],
    [directModels, openRouterModels]
  );

  const isCustomModelId = useMemo(
    () => hasSelectedModel && !allKnownModels.some((m) => m.id === selectedModel),
    [allKnownModels, hasSelectedModel, selectedModel]
  );

  const activeModelObj = useMemo<AiModelOption | null>(() => {
    if (!hasSelectedModel) return null;
    const found = allKnownModels.find((m) => m.id === selectedModel);
    if (found) return found;

    const provider = resolveModelProvider(selectedModel);
    const isFree = selectedModel.endsWith(":free");
    return {
      id: selectedModel,
      name: selectedModel,
      provider,
      tier: isFree ? "free" : "paid",
      supportsVision: false,
      badge: provider === "openrouter" ? (isFree ? "Free" : "OpenRouter") : provider,
    };
  }, [allKnownModels, hasSelectedModel, selectedModel]);

  const configuredVisionModels = useMemo<readonly AiModelOption[]>(() => {
    const pool = [...configuredDirectModels, ...visibleOpenRouterModels];
    return pool.filter((m) => m.supportsVision);
  }, [configuredDirectModels, visibleOpenRouterModels]);

  const hasImages = pendingAttachments.length > 0;
  const hasUrl = sourceUrl.trim().length > 0;
  const isVisionBlocked =
    hasImages &&
    Boolean(activeModelObj) &&
    !activeModelObj?.supportsVision &&
    !(isCustomModelId && visionOverride);
  const canSubmit =
    (prompt.trim().length > 0 || hasImages || hasUrl) &&
    !isBusy &&
    !disabled &&
    uploadingCount === 0 &&
    !isVisionBlocked;

  const uploadFiles = async (files: File[]) => {
    if (!projectId || files.length === 0 || isBusy || disabled) return;
    setUploadError(null);

    const remainingSlots = MAX_DESIGN_IMAGES - pendingAttachments.length;
    if (remainingSlots <= 0) {
      setUploadError(`You can attach up to ${MAX_DESIGN_IMAGES} images per message.`);
      return;
    }

    const candidates = files.slice(0, remainingSlots);
    if (files.length > remainingSlots) {
      setUploadError(
        `Only ${remainingSlots} more image${remainingSlots === 1 ? "" : "s"} can be attached (max ${MAX_DESIGN_IMAGES}).`
      );
    }

    for (const file of candidates) {
      if (
        !(ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(file.type) &&
        !/\.(png|jpe?g|webp)$/i.test(file.name)
      ) {
        setUploadError(`"${file.name}" is not a supported PNG, JPEG, or WebP image.`);
        continue;
      }

      if (file.size > MAX_IMAGE_BYTES) {
        setUploadError(`"${file.name}" exceeds the 5 MB image upload limit.`);
        continue;
      }

      setUploadingCount((c) => c + 1);
      try {
        const formData = new FormData();
        formData.append("file", file);
        if (threadId) {
          formData.append("threadId", threadId);
        }

        const res = await fetch(`/api/projects/${projectId}/attachments`, {
          method: "POST",
          body: formData,
        });

        if (!res.ok) {
          const errData = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errData.error || `Upload failed (${res.status})`);
        }

        const uploaded = (await res.json()) as DesignAttachmentDto;
        onAttachmentUploaded?.(uploaded);
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : "Failed to upload image");
      } finally {
        setUploadingCount((c) => Math.max(0, c - 1));
      }
    }
  };

  const handleRemoveAttachment = async (attachmentId: string) => {
    if (!projectId || isBusy) return;
    setUploadError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/attachments/${attachmentId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || "Failed to remove attachment");
      }
      onAttachmentRemoved?.(attachmentId);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Failed to remove attachment");
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    if (!projectId || isBusy || disabled) return;
    const pastedFiles: File[] = [];
    for (const item of Array.from(e.clipboardData?.items ?? [])) {
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) pastedFiles.push(file);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      void uploadFiles(pastedFiles);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLElement>) => {
    if (!projectId || isBusy || disabled) return;
    if (e.dataTransfer?.types.includes("Files")) {
      e.preventDefault();
      setIsDragActive(true);
    }
  };

  const handleDragLeave = (e: DragEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsDragActive(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLElement>) => {
    setIsDragActive(false);
    if (!projectId || isBusy || disabled) return;
    const dropped = Array.from(e.dataTransfer?.files ?? []);
    if (dropped.length > 0) {
      e.preventDefault();
      void uploadFiles(dropped);
    }
  };

  const handleSubmit = async () => {
    if (!canSubmit) return;

    if (!hasSelectedModel) {
      setModelRequiredHint(true);
      setIsMenuOpen(true);
      return;
    }

    setModelRequiredHint(false);

    // Website URLs (and images when the creator opts in) go through the editable design
    // outline step; plain image attachments go straight to the code model.
    if ((hasUrl || (hasImages && reviewOutlineFirst)) && onSubmitMultimodal) {
      const succeeded = await onSubmitMultimodal({
        prompt: prompt.trim(),
        model: selectedModel,
        attachmentIds: pendingAttachments.map((a) => a.id),
        sourceUrl: sourceUrl.trim() || undefined,
        visionOverride: isCustomModelId ? visionOverride : undefined,
      });

      if (succeeded !== false) {
        setPrompt("");
        setSourceUrl("");
        setShowUrlInput(false);
        setVisionOverride(false);
        setUploadError(null);
        setReviewOutlineFirst(false);
      }
      return;
    }

    const elementOptions =
      selectedElements.length > 0 ? { selectedElements: [...selectedElements] } : {};

    if (hasImages) {
      onSubmit(prompt.trim(), selectedModel, {
        attachmentIds: pendingAttachments.map((a) => a.id),
        ...(isCustomModelId && visionOverride ? { visionOverride: true } : {}),
        ...elementOptions,
      });
      setPrompt("");
      setVisionOverride(false);
      setUploadError(null);
      return;
    }

    if (!prompt.trim()) return;
    if (selectedElements.length > 0) {
      onSubmit(prompt.trim(), selectedModel, elementOptions);
    } else {
      onSubmit(prompt.trim(), selectedModel);
    }
    setPrompt("");
  };

  const usesOutlineFlow = hasUrl || (hasImages && reviewOutlineFirst);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredModels = useMemo(() => {
    let source: readonly AiModelOption[] =
      providerTab === "openrouter"
        ? visibleOpenRouterModels
        : providerTab === "all"
          ? [...visibleOpenRouterModels, ...configuredDirectModels]
          : configuredDirectModels.filter((m) => m.provider === providerTab);

    if ((providerTab === "all" || providerTab === "openrouter") && tierTab !== "all") {
      source = source.filter((m) => m.tier === tierTab);
    }

    if (!normalizedQuery) {
      return source.slice(0, 200);
    }

    return source
      .filter(
        (m) =>
          m.id.toLowerCase().includes(normalizedQuery) ||
          m.name.toLowerCase().includes(normalizedQuery) ||
          m.provider.toLowerCase().includes(normalizedQuery)
      )
      .slice(0, 200);
  }, [configuredDirectModels, normalizedQuery, providerTab, tierTab, visibleOpenRouterModels]);

  const trimmedSearch = searchQuery.trim();
  const canUseCustomModel =
    trimmedSearch.length > 0 &&
    (isOpenRouterModelId(trimmedSearch) || providerTab === "openrouter" || providerTab === "all") &&
    !allKnownModels.some((m) => m.id.toLowerCase() === trimmedSearch.toLowerCase());

  const activeProviderError =
    providerTab !== "all" ? providerErrors[providerTab] : Object.values(providerErrors)[0];

  return (
    <section
      aria-label="Prompt composer"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`relative flex flex-col gap-2 rounded-xl border bg-card p-3 shadow-sm transition-colors ${
        isDragActive ? "border-primary bg-primary/5" : "border-border"
      } ${className || ""}`}
    >
      {/* Hidden multi-file picker */}
      {projectId && (
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple
          aria-label="Upload design reference images"
          className="sr-only"
          onChange={(e) => {
            const selected = Array.from(e.target.files ?? []);
            e.target.value = "";
            if (selected.length > 0) {
              void uploadFiles(selected);
            }
          }}
        />
      )}

      {/* Pending Image Chips */}
      {(pendingAttachments.length > 0 || uploadingCount > 0) && (
        <ul className="flex flex-wrap gap-2" aria-label="Attached design images">
          {pendingAttachments.map((att) => (
            <li
              key={att.id}
              className="group relative flex items-center gap-2 rounded-lg border border-border bg-background/80 p-1.5 pr-2 text-xs"
            >
              {att.previewUrl && (
                // biome-ignore lint/performance/noImgElement: authenticated private attachment route
                <img
                  src={att.previewUrl}
                  alt={att.fileName || "Attached design reference"}
                  className="h-9 w-9 rounded object-cover border border-border/70"
                />
              )}
              <div className="min-w-0 max-w-[130px]">
                <p className="truncate text-2xs font-medium text-foreground">
                  {att.fileName || "Image"}
                </p>
                <p className="text-2xs text-muted-foreground">
                  {att.width && att.height ? `${att.width}×${att.height}` : ""}
                  {att.sizeBytes ? ` · ${formatBytesLabel(att.sizeBytes)}` : ""}
                </p>
              </div>
              <button
                type="button"
                aria-label={`Remove ${att.fileName || "image"}`}
                disabled={isBusy}
                onClick={() => void handleRemoveAttachment(att.id)}
                className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}

          {uploadingCount > 0 && (
            <li className="flex items-center gap-1.5 rounded-lg border border-dashed border-border px-2.5 py-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              <span>Uploading {uploadingCount}...</span>
            </li>
          )}
        </ul>
      )}

      {hasImages && onSubmitMultimodal && !hasUrl && (
        <label className="flex cursor-pointer items-center gap-2 px-0.5 text-2xs text-muted-foreground">
          <input
            type="checkbox"
            checked={reviewOutlineFirst}
            onChange={(e) => setReviewOutlineFirst(e.target.checked)}
            disabled={isBusy}
            className="h-3.5 w-3.5 rounded border-input accent-primary"
          />
          <span>Review an editable design outline before building</span>
        </label>
      )}

      {/* Public Website URL Input */}
      {showUrlInput && (
        <div className="flex items-center gap-1.5 rounded-lg border border-border bg-background/80 px-2 py-1">
          <Globe className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <Input
            type="url"
            value={sourceUrl}
            onChange={(e) => setSourceUrl(e.target.value)}
            disabled={isBusy || disabled}
            placeholder="https://example.com (extract layout & theme)"
            aria-label="Reference website URL"
            className="h-7 border-0 bg-transparent px-1 text-xs shadow-none focus-visible:ring-0"
          />
          <button
            type="button"
            aria-label="Clear reference URL"
            disabled={isBusy}
            onClick={() => {
              setSourceUrl("");
              setShowUrlInput(false);
            }}
            className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Vision Model Gating Warning Banner & Custom Override (AC-3) */}
      {(isVisionBlocked ||
        (hasImages && activeModelObj && !activeModelObj.supportsVision && isCustomModelId)) && (
        <div
          role={isVisionBlocked ? "alert" : "status"}
          className={`space-y-2 rounded-lg border p-2.5 text-xs text-foreground ${
            isVisionBlocked
              ? "border-destructive/40 bg-destructive/10"
              : "border-border bg-muted/40"
          }`}
        >
          {isVisionBlocked && activeModelObj && (
            <>
              <div className="flex items-start gap-2">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <p className="font-medium">
                    {activeModelObj.name} does not support image inputs.
                  </p>
                  <p className="text-2xs text-muted-foreground">
                    Switch to a vision capable model to analyze your attached screenshots, or remove
                    the images to build from text or URL only.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {configuredVisionModels.length > 0
                  ? configuredVisionModels.slice(0, 3).map((vm) => (
                      <Button
                        key={`${vm.provider}:${vm.id}`}
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => selectModel(vm.id)}
                        className="h-7 gap-1 px-2 text-2xs"
                      >
                        <Sparkles className="h-3 w-3 text-primary" aria-hidden="true" />
                        Switch to {vm.name}
                      </Button>
                    ))
                  : onOpenApiKeys && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={onOpenApiKeys}
                        className="h-7 gap-1 px-2 text-2xs"
                      >
                        <KeyRound className="h-3 w-3" aria-hidden="true" />
                        Add a vision provider key
                      </Button>
                    )}
              </div>
            </>
          )}

          {isCustomModelId && (
            <label className="flex items-center gap-2 pt-1 text-2xs text-muted-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={visionOverride}
                onChange={(e) => setVisionOverride(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-input accent-primary"
              />
              <span>Override: treat custom model ID as vision capable</span>
            </label>
          )}
        </div>
      )}

      {/* Upload, Extraction, or Model Selection Hint Banner */}
      {(uploadError || extractionError || modelRequiredHint) && (
        <div
          role="alert"
          className="flex items-start justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive"
        >
          <div className="space-y-0.5">
            <p className="font-medium">
              {uploadError ||
                extractionError?.message ||
                "Select a live AI model from your configured provider before generating."}
            </p>
            {extractionError?.suggestion && (
              <p className="text-2xs text-muted-foreground">{extractionError.suggestion}</p>
            )}
          </div>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => {
              setUploadError(null);
              setModelRequiredHint(false);
              onDismissExtractionError?.();
            }}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded hover:bg-destructive/15"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      <SelectedElementChips elements={selectedElements} onRemove={onRemoveSelectedElement} />

      <Textarea
        ref={textareaRef}
        aria-label="Prompt"
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        placeholder={
          isExtractingOutline
            ? "Extracting layout, palette, and components..."
            : isStreaming
              ? "Generation in progress..."
              : selectedElements.length > 0
                ? `Describe the change for the selected element${selectedElements.length === 1 ? "" : "s"}…`
                : hasImages || hasUrl
                  ? "Add instructions for the attached reference (optional)…"
                  : hasExistingApp
                    ? "Ask for a change, e.g. “make the header sticky and use a blue palette” — paste or drop screenshots too…"
                    : "Describe the application or component you want to build, paste a screenshot, or attach a link…"
        }
        disabled={isBusy || disabled}
        rows={3}
        autoGrow
        className="min-h-[76px] max-h-[40vh] resize-none border-0 bg-transparent p-0 text-sm shadow-none focus-visible:ring-0"
      />

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2">
        <div className="flex items-center gap-1">
          <DropdownMenu open={isMenuOpen} onOpenChange={setIsMenuOpen}>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                disabled={isBusy || disabled}
                aria-label="Select AI model"
                className={`h-8 max-w-[220px] gap-1.5 px-2 text-xs font-medium ${
                  hasSelectedModel
                    ? "text-muted-foreground hover:text-foreground"
                    : "text-ember-700 hover:text-ember-600 dark:text-ember-300 dark:hover:text-ember-200"
                }`}
              >
                <Cpu className="h-3.5 w-3.5 shrink-0 text-ember-500" aria-hidden="true" />
                <span className="truncate">
                  {activeModelObj ? activeModelObj.name : "Select model"}
                </span>
                {activeModelObj?.provider === "openrouter" && (
                  <Badge
                    variant="outline"
                    className={`ml-0.5 shrink-0 px-1 py-0 text-2xs ${
                      activeModelObj.tier === "free"
                        ? "border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
                        : "border-ember-500/40 text-ember-600 dark:text-ember-400"
                    }`}
                  >
                    {activeModelObj.tier === "free" ? "Free" : "OR"}
                  </Badge>
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-80 p-0">
              <div className="border-b border-border p-2 space-y-2">
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key !== "Escape") {
                          e.stopPropagation();
                        }
                      }}
                      placeholder="Search live models or type ID..."
                      aria-label="Search AI models or enter custom OpenRouter model ID"
                      className="h-8 pl-8 text-xs"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    disabled={isLoadingModels}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      void onRefreshModels?.(providerTab === "all" ? undefined : providerTab);
                    }}
                    aria-label="Refresh live models"
                    title="Fetch latest live models from provider"
                    className="h-8 w-8 shrink-0"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${isLoadingModels ? "animate-spin" : ""}`}
                      aria-hidden="true"
                    />
                  </Button>
                </div>

                <fieldset
                  className="m-0 flex flex-wrap items-center gap-1 border-0 p-0"
                  aria-label="Filter AI provider"
                >
                  {(["all", ...AI_PROVIDERS] as const).map((tab) => {
                    const isConfigured =
                      tab === "all" || !configuredProviders || configuredProviders.includes(tab);
                    return (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => handleSelectProviderTab(tab)}
                        aria-pressed={providerTab === tab}
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-2xs font-medium transition-colors ${
                          providerTab === tab
                            ? "bg-ember-600 text-white"
                            : isConfigured
                              ? "bg-muted/60 text-muted-foreground hover:text-foreground"
                              : "bg-muted/30 text-muted-foreground/60 hover:text-muted-foreground"
                        }`}
                      >
                        <span>{PROVIDER_TAB_LABELS[tab]}</span>
                        {tab !== "all" && configuredProviders?.includes(tab) && (
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              providerTab === tab ? "bg-emerald-300" : "bg-emerald-500"
                            }`}
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </fieldset>

                {(providerTab === "all" || providerTab === "openrouter") && (
                  <fieldset
                    className="m-0 flex items-center gap-1 border-0 p-0"
                    aria-label="Filter OpenRouter tier"
                  >
                    {(
                      [
                        { id: "all", label: "All Tiers" },
                        { id: "free", label: "Free" },
                        { id: "paid", label: "Paid" },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setTierTab(tab.id)}
                        aria-pressed={tierTab === tab.id}
                        className={`rounded px-2 py-0.5 text-2xs font-medium transition-colors ${
                          tierTab === tab.id
                            ? "bg-secondary text-foreground"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </fieldset>
                )}

                {activeProviderError && (
                  <p
                    role="alert"
                    className="rounded bg-destructive/10 px-2 py-1 text-2xs text-destructive"
                  >
                    {activeProviderError}
                  </p>
                )}

                {openRouterKeyBudget?.freeOnly && (
                  <p className="rounded bg-emerald-500/10 px-2 py-1 text-2xs font-medium text-emerald-700 dark:text-emerald-300">
                    $0 OpenRouter key budget active · Showing live free models only
                  </p>
                )}
              </div>

              <div className="max-h-64 overflow-y-auto p-1">
                {canUseCustomModel && (
                  <>
                    <DropdownMenuItem
                      onClick={() => selectModel(trimmedSearch)}
                      className="flex items-center justify-between gap-2 text-xs text-ember-600 dark:text-ember-400"
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <Plus className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate font-mono">Use custom: {trimmedSearch}</span>
                      </span>
                      <span className="shrink-0 text-2xs font-mono">OpenRouter</span>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                  </>
                )}

                {isLoadingModels && filteredModels.length === 0 ? (
                  <div className="flex items-center justify-center gap-2 px-3 py-5 text-xs text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>Fetching live models from provider...</span>
                  </div>
                ) : filteredModels.length === 0 ? (
                  <div className="px-3 py-4 text-center text-xs text-muted-foreground">
                    {providerTab !== "all" &&
                    configuredProviders &&
                    !configuredProviders.includes(providerTab) ? (
                      <>
                        No {PROVIDER_TAB_LABELS[providerTab]} API key configured yet. Add your key
                        in <span className="font-medium text-foreground">Settings</span> or{" "}
                        <span className="font-medium text-foreground">API Keys</span> to load live
                        models.
                      </>
                    ) : tierTab === "paid" && openRouterKeyBudget?.freeOnly ? (
                      <>
                        Your OpenRouter API key has a $0 budget, so paid models are hidden. Switch
                        to <span className="font-medium text-foreground">Free</span> or{" "}
                        <span className="font-medium text-foreground">All Tiers</span> to pick a
                        live free model.
                      </>
                    ) : (
                      <>
                        No live models loaded. Click Refresh or add an API key in{" "}
                        <span className="font-medium text-foreground">API Keys</span>.
                      </>
                    )}
                  </div>
                ) : (
                  filteredModels.map((model) => {
                    const isSelected = model.id === selectedModel;
                    return (
                      <DropdownMenuItem
                        key={`${model.provider}:${model.id}`}
                        onClick={() => selectModel(model.id)}
                        className="flex items-center justify-between gap-2 py-1.5 text-xs"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-1.5">
                          <Check
                            className={`h-3.5 w-3.5 shrink-0 ${
                              isSelected ? "opacity-100 text-ember-500" : "opacity-0"
                            }`}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 truncate font-medium">
                              <span className="truncate">{model.name}</span>
                              {model.supportsVision && (
                                <span className="shrink-0 rounded bg-primary/10 px-1 py-0.5 text-2xs text-primary">
                                  Vision
                                </span>
                              )}
                            </div>
                            <div className="truncate font-mono text-2xs text-muted-foreground">
                              {model.id}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-2xs ${
                            model.provider === "openrouter"
                              ? model.tier === "free"
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                : "bg-ember-500/15 text-ember-700 dark:text-ember-300"
                              : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {model.badge || (model.tier === "free" ? "Free" : "Paid")}
                        </span>
                      </DropdownMenuItem>
                    );
                  })
                )}
              </div>

              {onOpenApiKeys && (
                <>
                  <DropdownMenuSeparator className="my-0" />
                  <div className="p-1">
                    <DropdownMenuItem
                      onClick={() => {
                        setIsMenuOpen(false);
                        onOpenApiKeys();
                      }}
                      className="flex items-center justify-between gap-2 text-xs font-medium"
                    >
                      <span className="flex items-center gap-1.5">
                        <KeyRound className="h-3.5 w-3.5 text-ember-500" />
                        <span>Configure OpenRouter & API Keys</span>
                      </span>
                      {hasOpenRouterKey && (
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-2xs text-emerald-700 dark:text-emerald-300">
                          Active
                        </span>
                      )}
                    </DropdownMenuItem>
                  </div>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          {projectId && (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isBusy || disabled || pendingAttachments.length >= MAX_DESIGN_IMAGES}
                aria-label="Attach image"
                title="Attach images (PNG, JPEG, WebP, max 5 MB each) — or paste / drop them"
                onClick={() => fileInputRef.current?.click()}
                className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
              >
                <ImagePlus className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant={showUrlInput ? "secondary" : "ghost"}
                size="sm"
                disabled={isBusy || disabled}
                aria-label="Add website design URL"
                aria-expanded={showUrlInput}
                title="Inspect a public website URL"
                onClick={() => setShowUrlInput((prev) => !prev)}
                className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
              >
                <Link2 className="h-4 w-4" aria-hidden="true" />
              </Button>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {isStreaming ? (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={onCancel}
              className="h-8 gap-1.5 px-3 text-xs font-semibold"
            >
              <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              Stop
            </Button>
          ) : (
            <Button
              type="button"
              variant="default"
              size="sm"
              disabled={!canSubmit}
              onClick={() => void handleSubmit()}
              className="h-8 gap-1.5 bg-ember-600 px-3 text-xs font-semibold text-white hover:bg-ember-500"
            >
              {isExtractingOutline ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  Extracting...
                </>
              ) : usesOutlineFlow ? (
                <>
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Extract Outline
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Generate
                </>
              )}
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
