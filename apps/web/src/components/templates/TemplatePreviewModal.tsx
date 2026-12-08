"use client";

import type {
  BridgeMessage,
  DeviceMode,
  GetTemplateDetailResponse,
  SnapshotFilesMap,
  TemplatePreviewBuildResponse,
  TemplateSummaryDto,
} from "@spark/shared";
import { TEMPLATE_CATEGORY_LABELS } from "@spark/shared";
import {
  AlertTriangle,
  ExternalLink,
  Hammer,
  Loader2,
  Monitor,
  Play,
  RotateCcw,
  Smartphone,
  Sparkles,
  Tablet,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { hardNavigate } from "@/lib/navigation";
import { cn } from "@/lib/utils";

export interface TemplatePreviewModalProps {
  template: TemplateSummaryDto | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isRemixing: boolean;
  onRemix: (template: TemplateSummaryDto) => void;
  onTemplateUpdated: (updated: Partial<TemplateSummaryDto> & { slug: string }) => void;
  /** Start the live sandbox as soon as the modal opens (set after an isolation reload). */
  launchLiveOnOpen?: boolean;
}

/** Marks the one full reload tried to make the page cross-origin isolated for a slug. */
const ISOLATION_RELOAD_KEY = "sparkweb:template-isolation-reload";

/** The gallery URL that reopens this template's live sandbox after a full page load. */
export function liveSandboxUrl(slug: string): string {
  return `/templates?preview=${encodeURIComponent(slug)}&live=1`;
}

function readIsolationReload(): string | null {
  try {
    return window.sessionStorage.getItem(ISOLATION_RELOAD_KEY);
  } catch {
    return null;
  }
}

function writeIsolationReload(slug: string | null): void {
  try {
    if (slug) window.sessionStorage.setItem(ISOLATION_RELOAD_KEY, slug);
    else window.sessionStorage.removeItem(ISOLATION_RELOAD_KEY);
  } catch {
    // Storage blocked: the reload still happens, only the loop guard is lost.
  }
}

const DEVICE_WIDTH: Record<DeviceMode, string> = {
  desktop: "100%",
  tablet: "768px",
  mobile: "375px",
};

export function TemplatePreviewModal({
  template,
  open,
  onOpenChange,
  isRemixing,
  onRemix,
  onTemplateUpdated,
  launchLiveOnOpen = false,
}: TemplatePreviewModalProps) {
  const [device, setDevice] = useState<DeviceMode>("desktop");
  const [mode, setMode] = useState<"static" | "sandbox">("static");
  const [isStaticUnavailable, setIsStaticUnavailable] = useState(false);
  const [isBuildingPreview, setIsBuildingPreview] = useState(false);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [staticIframeNonce, setStaticIframeNonce] = useState(0);

  const [sandboxStatus, setSandboxStatus] = useState<
    "idle" | "fetching" | "booting" | "ready" | "error"
  >("idle");
  const [sandboxError, setSandboxError] = useState<string | null>(null);
  const [sandboxNonce, setSandboxNonce] = useState(0);

  const sandboxIframeRef = useRef<HTMLIFrameElement>(null);
  const sandboxFilesRef = useRef<SnapshotFilesMap | null>(null);
  const runnerReadyRef = useRef(false);
  const bootedRef = useRef(false);
  const autoBuildSlugRef = useRef<string | null>(null);

  const slug = template?.slug ?? null;
  const previewStatus = template?.previewStatus;
  const latestPreviewStatusRef = useRef(previewStatus);
  latestPreviewStatusRef.current = previewStatus;

  useEffect(() => {
    if (!open || !slug) {
      autoBuildSlugRef.current = null;
      return;
    }
    setDevice("desktop");
    setMode("static");
    setIsStaticUnavailable(latestPreviewStatusRef.current !== "ready");
    setBuildError(null);
    setSandboxStatus("idle");
    setSandboxError(null);
    sandboxFilesRef.current = null;
    runnerReadyRef.current = false;
    bootedRef.current = false;
  }, [open, slug]);

  useEffect(() => {
    if (!open || !slug) return;
    const handleMessage = (event: MessageEvent) => {
      const data = event.data as BridgeMessage | undefined;
      if (!data || typeof data !== "object" || data.protocol !== "sparkweb:bridge:v1") {
        return;
      }

      if (data.type === ("TEMPLATE_PREVIEW_UNAVAILABLE" as string)) {
        const msgSlug = typeof data.payload?.slug === "string" ? data.payload.slug : null;
        if (!msgSlug || msgSlug === slug) {
          setIsStaticUnavailable(true);
        }
        return;
      }

      if (mode !== "sandbox") return;

      if (
        (data.type === "PREVIEW_HEARTBEAT" && data.payload?.status === "runner_ready") ||
        data.type === "PREVIEW_READY"
      ) {
        if (data.type === "PREVIEW_HEARTBEAT") {
          runnerReadyRef.current = true;
        }
        if (data.type === "PREVIEW_READY") {
          setSandboxStatus("ready");
        }
        if (sandboxFilesRef.current && !bootedRef.current) {
          bootedRef.current = true;
          sandboxIframeRef.current?.contentWindow?.postMessage(
            {
              protocol: "sparkweb:bridge:v1",
              type: "PREVIEW_BOOT",
              source: "sparkweb:host",
              payload: { files: sandboxFilesRef.current },
              timestamp: Date.now(),
            },
            "*"
          );
        }
      } else if (data.type === "PREVIEW_ERROR") {
        const msg =
          typeof data.payload?.message === "string"
            ? data.payload.message
            : "Sandbox runtime error";
        setSandboxError(msg);
        setSandboxStatus("error");
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [mode, open, slug]);

  const startLiveSandbox = useCallback(async () => {
    if (!template) return;
    // WebContainers transfer SharedArrayBuffers, which only work in a cross-origin isolated
    // page. A client-side link into /templates keeps the non-isolated document it came from,
    // so load the gallery once in full to pick up its COOP/COEP headers.
    if (!window.crossOriginIsolated) {
      if (readIsolationReload() !== template.slug) {
        writeIsolationReload(template.slug);
        hardNavigate(liveSandboxUrl(template.slug));
        return;
      }
      writeIsolationReload(null);
      setMode("sandbox");
      setSandboxError(
        "This browser did not enable cross-origin isolation, which the live sandbox needs. Use the static preview, or open the template in Studio."
      );
      setSandboxStatus("error");
      return;
    }
    writeIsolationReload(null);
    setMode("sandbox");
    setSandboxError(null);
    setSandboxStatus("fetching");
    runnerReadyRef.current = false;
    bootedRef.current = false;
    setSandboxNonce((n) => n + 1);

    try {
      const res = await fetch(
        `/api/templates/${encodeURIComponent(template.slug)}?includeFiles=true`
      );
      if (!res.ok) {
        throw new Error("Could not load template files for live sandbox");
      }
      const data = (await res.json()) as GetTemplateDetailResponse;
      if (!data.files || Object.keys(data.files).length === 0) {
        throw new Error("Template snapshot has no files to boot");
      }
      sandboxFilesRef.current = data.files;
      setSandboxStatus("booting");

      if (runnerReadyRef.current && !bootedRef.current) {
        bootedRef.current = true;
        sandboxIframeRef.current?.contentWindow?.postMessage(
          {
            protocol: "sparkweb:bridge:v1",
            type: "PREVIEW_BOOT",
            source: "sparkweb:host",
            payload: { files: data.files },
            timestamp: Date.now(),
          },
          "*"
        );
      }
    } catch (err) {
      setSandboxError(err instanceof Error ? err.message : "Failed to initialize live sandbox");
      setSandboxStatus("error");
    }
  }, [template]);

  useEffect(() => {
    if (mode !== "sandbox" || (sandboxStatus !== "fetching" && sandboxStatus !== "booting")) {
      return;
    }
    const timer = window.setTimeout(() => {
      setSandboxStatus((prev) => {
        if (prev === "fetching" || prev === "booting") {
          setSandboxError("Live sandbox boot timed out. You can retry or remix into Studio.");
          return "error";
        }
        return prev;
      });
    }, 25_000);
    return () => window.clearTimeout(timer);
  }, [mode, sandboxStatus]);

  const handleBuildPreviewNow = async () => {
    if (!template || isBuildingPreview) return;
    setIsBuildingPreview(true);
    setBuildError(null);

    try {
      const res = await fetch(`/api/templates/${encodeURIComponent(template.slug)}/preview-build`, {
        method: "POST",
      });
      const data = (await res.json()) as TemplatePreviewBuildResponse & { error?: string };
      if (!res.ok || data.previewStatus !== "ready") {
        throw new Error(data.errorMessage || data.error || "Failed to build template preview");
      }
      onTemplateUpdated({
        slug: template.slug,
        previewStatus: "ready",
        previewUrl: data.previewUrl,
      });
      setIsStaticUnavailable(false);
      setStaticIframeNonce((n) => n + 1);
    } catch (err) {
      setBuildError(err instanceof Error ? err.message : "Failed to build preview");
    } finally {
      setIsBuildingPreview(false);
    }
  };

  // A template without a saved static bundle gets one built (once, server side) the first time
  // anyone opens it. Every later view then loads the saved bundle with no WebContainer boot.
  const handleBuildRef = useRef(handleBuildPreviewNow);
  handleBuildRef.current = handleBuildPreviewNow;
  useEffect(() => {
    if (!open || !slug || previewStatus === "ready") return;
    if (autoBuildSlugRef.current === slug) return;
    autoBuildSlugRef.current = slug;
    void handleBuildRef.current();
  }, [open, slug, previewStatus]);

  const launchLiveOnOpenRef = useRef(launchLiveOnOpen);
  launchLiveOnOpenRef.current = launchLiveOnOpen;
  const startLiveSandboxRef = useRef(startLiveSandbox);
  startLiveSandboxRef.current = startLiveSandbox;
  useEffect(() => {
    if (open && slug && launchLiveOnOpenRef.current) {
      void startLiveSandboxRef.current();
    }
  }, [open, slug]);

  if (!template) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[88vh] w-[95vw] max-w-6xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-border bg-card/90 px-5 py-3.5 pr-12">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <DialogTitle className="truncate text-base font-semibold">
                  {template.name}
                </DialogTitle>
                <Badge variant="secondary" className="text-2xs">
                  {TEMPLATE_CATEGORY_LABELS[template.category]}
                </Badge>
              </div>
              <DialogDescription className="mt-1 line-clamp-1 text-xs">
                {template.description}
              </DialogDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <fieldset
                className="inline-flex items-center rounded-lg border border-border bg-muted/60 p-0.5 m-0"
                aria-label="Preview viewport size"
              >
                <button
                  type="button"
                  onClick={() => setDevice("desktop")}
                  aria-label="Desktop preview"
                  aria-pressed={device === "desktop"}
                  className={cn(
                    "rounded-md p-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    device === "desktop"
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setDevice("tablet")}
                  aria-label="Tablet preview"
                  aria-pressed={device === "tablet"}
                  className={cn(
                    "rounded-md p-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    device === "tablet"
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Tablet className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setDevice("mobile")}
                  aria-label="Mobile preview"
                  aria-pressed={device === "mobile"}
                  className={cn(
                    "rounded-md p-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    device === "mobile"
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </fieldset>

              <fieldset
                className="inline-flex items-center rounded-lg border border-border bg-muted/60 p-0.5 m-0"
                aria-label="Preview runtime mode"
              >
                <button
                  type="button"
                  onClick={() => setMode("static")}
                  aria-pressed={mode === "static"}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    mode === "static"
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Static Preview
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void startLiveSandbox();
                  }}
                  aria-pressed={mode === "sandbox"}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    mode === "sandbox"
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Play className="h-3 w-3" aria-hidden="true" />
                  <span>Launch Live Sandbox</span>
                </button>
              </fieldset>

              {mode === "static" && !isStaticUnavailable && (
                <a
                  href={template.previewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({
                    variant: "outline",
                    size: "sm",
                    className: "h-8 gap-1.5 text-xs",
                  })}
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Open Tab</span>
                </a>
              )}

              <Button
                type="button"
                size="sm"
                disabled={isRemixing}
                onClick={() => onRemix(template)}
                className="h-8 gap-1.5 text-xs"
              >
                {isRemixing ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>Remixing...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Use Template</span>
                  </>
                )}
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="relative flex flex-1 items-center justify-center overflow-auto bg-muted/30 p-3 sm:p-5">
          {mode === "static" ? (
            isStaticUnavailable ? (
              <div
                role="status"
                className="flex max-w-md flex-col items-center gap-4 rounded-xl border border-border bg-card p-6 text-center shadow-sm"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-muted text-foreground">
                  {isBuildingPreview ? (
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                  )}
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-sm font-semibold text-foreground">
                    {isBuildingPreview
                      ? "Preparing the preview"
                      : "Static preview bundle is not built yet"}
                  </h3>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {isBuildingPreview
                      ? "This template is being compiled once. The result is saved, so every later view loads instantly."
                      : "Build the pre compiled bundle now for instant isolated viewing, or launch the in browser WebContainer sandbox directly."}
                  </p>
                </div>
                {buildError && (
                  <p role="alert" className="text-xs text-destructive">
                    {buildError}
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={isBuildingPreview}
                    onClick={() => {
                      void handleBuildPreviewNow();
                    }}
                    className="gap-1.5"
                  >
                    {isBuildingPreview ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        <span>Building Preview...</span>
                      </>
                    ) : (
                      <>
                        <Hammer className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Build Preview Now</span>
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      void startLiveSandbox();
                    }}
                    className="gap-1.5"
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Launch Live Sandbox</span>
                  </Button>
                </div>
              </div>
            ) : (
              <div
                style={{ width: DEVICE_WIDTH[device] }}
                className={cn(
                  "h-full overflow-hidden bg-background transition-all duration-200",
                  device !== "desktop" && "rounded-lg border border-border shadow-xl"
                )}
              >
                <iframe
                  key={`${template.slug}-${staticIframeNonce}`}
                  src={template.previewUrl}
                  title={`${template.name} preview`}
                  sandbox="allow-scripts allow-same-origin allow-forms"
                  className="h-full w-full border-0 bg-background"
                />
              </div>
            )
          ) : (
            <div
              style={{ width: DEVICE_WIDTH[device] }}
              className={cn(
                "relative h-full overflow-hidden bg-background transition-all duration-200",
                device !== "desktop" && "rounded-lg border border-border shadow-xl"
              )}
            >
              {(sandboxStatus === "fetching" || sandboxStatus === "booting") && (
                <div
                  role="status"
                  className="absolute inset-x-4 top-4 z-10 flex items-center justify-between rounded-lg border border-border bg-card/95 px-3.5 py-2 text-xs text-foreground shadow-sm backdrop-blur"
                >
                  <span className="flex items-center gap-2">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>
                      {sandboxStatus === "fetching"
                        ? "Fetching template files..."
                        : "Booting WebContainer sandbox..."}
                    </span>
                  </span>
                </div>
              )}

              {sandboxStatus === "error" && (
                <div
                  role="alert"
                  className="absolute inset-x-4 top-4 z-20 flex items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-card px-4 py-3 text-xs text-foreground shadow-md"
                >
                  <span className="text-destructive">{sandboxError}</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      void startLiveSandbox();
                    }}
                    className="h-7 gap-1 text-xs"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    <span>Retry</span>
                  </Button>
                </div>
              )}

              <iframe
                key={`sandbox-${template.slug}-${sandboxNonce}`}
                ref={sandboxIframeRef}
                src="/sandbox/runner"
                title={`${template.name} live sandbox`}
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                allow="cross-origin-isolated; autoplay; camera; microphone; geolocation"
                className="h-full w-full border-0 bg-background"
              />
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
