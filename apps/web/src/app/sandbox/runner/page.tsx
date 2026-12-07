"use client";

import { upgradeLegacyDbTemplate, WebContainerRunner } from "@spark/sandbox";
import type {
  BridgeMessage,
  PreviewBootPayload,
  PreviewErrorPayload,
  PreviewStatus,
  PreviewWriteFilesPayload,
} from "@spark/shared";
import { AlertCircle, Loader2, Terminal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { LogoMark } from "@/components/brand";
import { resolveAppRoute } from "@/lib/preview-route";

// Longest a health check waits for a quiet preview before calling it healthy.
const HEALTH_QUIET_WAIT_MS = 4000;
// After Vite reloads the page (or the app remounts after an install), its startup code runs
// again; errors from that run must land before a verdict.
const APP_RELOAD_SETTLE_MS = 3000;

export default function SandboxRunnerPage() {
  const [status, setStatus] = useState<PreviewStatus>("idle");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [logs, setLogs] = useState<Array<{ id: string; text: string }>>([]);
  const [error, setError] = useState<PreviewErrorPayload | null>(null);
  const runnerRef = useRef<WebContainerRunner | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  previewUrlRef.current = previewUrl;
  const latestErrorRef = useRef<PreviewErrorPayload | null>(null);
  const writeSeqRef = useRef(0);
  const hmrCompletedForSeqRef = useRef(-1);
  const appSettleUntilRef = useRef(0);
  /** The app's current route, as last reported by its inspector client. */
  const appRouteRef = useRef("/");
  const pendingHealthCheckRef = useRef<{
    timeoutId: NodeJS.Timeout;
    resolve: (healthy: boolean, err?: PreviewErrorPayload) => void;
    evaluate: () => void;
  } | null>(null);

  useEffect(() => {
    // Only execute inside browser
    if (typeof window === "undefined") return;

    const postToHost = (type: BridgeMessage["type"], payload: Record<string, unknown> = {}) => {
      if (window.parent && window.parent !== window) {
        const msg: BridgeMessage = {
          protocol: "sparkweb:bridge:v1",
          type,
          source: "sparkweb:sandbox",
          payload,
          timestamp: Date.now(),
        };
        window.parent.postMessage(msg, "*");
      }
    };

    const hasErrorOverlay = (): boolean => {
      try {
        const iframe = document.getElementById("sandbox-app-frame") as HTMLIFrameElement | null;
        if (iframe?.contentDocument) {
          const overlay = iframe.contentDocument.querySelector("vite-error-overlay");
          if (overlay) return true;
        }
      } catch {
        // Cross origin fallback
      }
      return false;
    };

    const runner = new WebContainerRunner({
      onStatusChange: (newStatus) => {
        setStatus(newStatus);
        if (newStatus === "running") {
          // The app frame remounts and loads fresh (first boot or after a reinstall)
          appSettleUntilRef.current = Date.now() + APP_RELOAD_SETTLE_MS;
        }
        if (newStatus === "error" && pendingHealthCheckRef.current) {
          const errPayload = latestErrorRef.current || {
            message: "Runner transitioned to error status",
          };
          pendingHealthCheckRef.current.resolve(false, errPayload);
        }
      },
      onReady: (url) => {
        setPreviewUrl(url);
        postToHost("PREVIEW_READY", { url });
      },
      onError: (err) => {
        setError(err);
        latestErrorRef.current = err;
        postToHost("PREVIEW_ERROR", err as unknown as Record<string, unknown>);
        if (pendingHealthCheckRef.current) {
          pendingHealthCheckRef.current.resolve(false, err);
        }
      },
      onAppReload: () => {
        appSettleUntilRef.current = Date.now() + APP_RELOAD_SETTLE_MS;
      },
      onLog: (line) => {
        setLogs((prev) => [
          ...prev.slice(-100),
          { id: `${Date.now()}-${Math.random()}`, text: line },
        ]);
      },
    });

    runnerRef.current = runner;

    const handleMessage = async (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== "object" || data.protocol !== "sparkweb:bridge:v1") {
        return;
      }

      const msg = data as BridgeMessage;

      // Check if message came from parent host
      const isFromParent = event.source === window.parent;

      if (isFromParent) {
        if (msg.type === "PREVIEW_BOOT") {
          try {
            const payload = msg.payload as unknown as PreviewBootPayload;
            const bootFiles = payload?.files ? upgradeLegacyDbTemplate(payload.files) : undefined;
            if (runner.getStatus() === "idle") {
              await runner.boot(bootFiles);
            } else if (bootFiles && Object.keys(bootFiles).length > 0) {
              // If auto-boot already started before PREVIEW_BOOT arrived, wait for it to finish
              // (if still booting/installing) then apply hydrated files and reload the frame.
              if (runner.getStatus() !== "running") {
                await runner.boot();
              }
              const fileList = Object.entries(bootFiles).map(([path, entry]) => ({
                path,
                content: entry.content,
              }));
              await runner.applyFileUpdates(fileList);
              if (previewUrlRef.current) {
                const iframe = document.getElementById("sandbox-app-frame") as HTMLIFrameElement;
                if (iframe) {
                  iframe.src = previewUrlRef.current;
                }
              }
            }
          } catch (err: unknown) {
            console.error("Runner boot error:", err);
          }
        } else if (msg.type === "PREVIEW_HEARTBEAT") {
          if (runner.getStatus() === "idle") {
            postToHost("PREVIEW_HEARTBEAT", { status: "runner_ready" });
          }
        } else if (msg.type === "PREVIEW_WRITE_FILES") {
          try {
            const payload = msg.payload as unknown as PreviewWriteFilesPayload;
            if (payload?.files && payload.files.length > 0) {
              writeSeqRef.current += 1;
              latestErrorRef.current = null;
              setError(null);
              await runner.applyFileUpdates(payload.files);
            }
          } catch (err: unknown) {
            console.error("Failed to write files to sandbox:", err);
          }
        } else if (msg.type === "PREVIEW_HEALTH_CHECK") {
          const payload = msg.payload as { timeoutMs?: number };
          const timeoutMs = payload?.timeoutMs || 4000;

          if (pendingHealthCheckRef.current) {
            clearTimeout(pendingHealthCheckRef.current.timeoutId);
          }

          const resolveHealthCheck = (healthy: boolean, err?: PreviewErrorPayload) => {
            if (pendingHealthCheckRef.current) {
              clearTimeout(pendingHealthCheckRef.current.timeoutId);
              pendingHealthCheckRef.current = null;
            }
            postToHost("PREVIEW_HEALTH_STATUS", {
              healthy,
              ...(err ? { error: err } : {}),
            });
          };

          // timeoutMs is the host's hard cap; the normal quiet wait stays short
          const deadline = Date.now() + timeoutMs;

          const evaluateCurrentHealth = () => {
            const overlayPresent = hasErrorOverlay();
            if (overlayPresent || latestErrorRef.current || runner.getStatus() === "error") {
              const reportError = latestErrorRef.current || {
                message: overlayPresent
                  ? "Vite error overlay detected in preview DOM"
                  : "Health check timed out with preview error",
              };
              resolveHealthCheck(false, reportError);
              return;
            }

            // An install or page reload in flight means the app has not run its latest code yet
            const now = Date.now();
            const busyUntil =
              runner.getStatus() === "installing" || runner.getStatus() === "booting"
                ? now + 500
                : appSettleUntilRef.current;
            if (now < busyUntil) {
              if (now >= deadline) {
                resolveHealthCheck(false, {
                  category: "runtime",
                  message: `Preview did not finish installing or reloading within ${Math.round(timeoutMs / 1000)}s`,
                });
                return;
              }
              const retryId = setTimeout(
                evaluateCurrentHealth,
                Math.min(busyUntil, deadline) - now
              );
              if (pendingHealthCheckRef.current) {
                pendingHealthCheckRef.current.timeoutId = retryId;
              }
              return;
            }
            resolveHealthCheck(true);
          };

          // If HMR already completed for the latest file write before health check arrived,
          // evaluate after a brief 50ms settle window instead of waiting the full quiet wait.
          const effectiveTimeout =
            writeSeqRef.current > 0 && hmrCompletedForSeqRef.current === writeSeqRef.current
              ? Math.min(timeoutMs, 50)
              : Math.min(timeoutMs, HEALTH_QUIET_WAIT_MS);

          const timeoutId = setTimeout(evaluateCurrentHealth, effectiveTimeout);

          pendingHealthCheckRef.current = {
            timeoutId,
            resolve: resolveHealthCheck,
            evaluate: evaluateCurrentHealth,
          };
        } else if (msg.type === "PREVIEW_RELOAD") {
          if (previewUrlRef.current) {
            const iframe = document.getElementById("sandbox-app-frame") as HTMLIFrameElement;
            if (iframe) {
              // Reload at the route the user is on (host's path wins, else the app's last).
              const requested = (msg.payload as { path?: unknown })?.path;
              const route = typeof requested === "string" ? requested : appRouteRef.current;
              iframe.src = resolveAppRoute(previewUrlRef.current, route);
            }
          }
        } else if (
          msg.type === "PREVIEW_INSPECT_MODE" ||
          msg.type === "PREVIEW_NAVIGATE" ||
          msg.type === "PREVIEW_INJECT_STYLES" ||
          msg.type === "PREVIEW_UPDATE_TEXT" ||
          msg.type === "DB_INTROSPECT_REQUEST" ||
          msg.type === "DB_QUERY_REQUEST" ||
          msg.type === "DB_MUTATE_REQUEST" ||
          msg.type === "DB_EXPORT_SEED_REQUEST" ||
          msg.type === "DB_MUTATED_EVENT"
        ) {
          // Forward inspector and database bridge commands from host down to application iframe
          const iframe = document.getElementById("sandbox-app-frame") as HTMLIFrameElement;
          if (iframe?.contentWindow) {
            iframe.contentWindow.postMessage(msg, "*");
          }
        }
      } else {
        // Message originated from inner application iframe -> forward upstream to parent host
        if (msg.type === "PREVIEW_ERROR") {
          const errPayload = msg.payload as unknown as PreviewErrorPayload;
          setError(errPayload);
          latestErrorRef.current = errPayload;
          postToHost("PREVIEW_ERROR", msg.payload);
          if (pendingHealthCheckRef.current) {
            pendingHealthCheckRef.current.resolve(false, errPayload);
          }
        } else if (msg.type === "PREVIEW_NAVIGATE") {
          const route = (msg.payload as { path?: unknown })?.path;
          if (typeof route === "string") appRouteRef.current = route;
          postToHost("PREVIEW_NAVIGATE", msg.payload);
        } else if (msg.type === "PREVIEW_HMR_COMPLETE") {
          hmrCompletedForSeqRef.current = writeSeqRef.current;
          postToHost("PREVIEW_HMR_COMPLETE", msg.payload);
          const pending = pendingHealthCheckRef.current;
          if (pending) {
            // Same checks as the timeout path, so a reload still in flight defers the verdict
            clearTimeout(pending.timeoutId);
            pending.timeoutId = setTimeout(pending.evaluate, 50);
          }
        } else if (
          msg.type === "PREVIEW_ELEMENT_HOVER" ||
          msg.type === "PREVIEW_ELEMENT_SELECT" ||
          msg.type === "PREVIEW_UPDATE_TEXT" ||
          msg.type === "DB_READY_EVENT" ||
          msg.type === "DB_INTROSPECT_RESPONSE" ||
          msg.type === "DB_QUERY_RESPONSE" ||
          msg.type === "DB_MUTATE_RESPONSE" ||
          msg.type === "DB_MUTATED_EVENT" ||
          msg.type === "DB_EXPORT_SEED_RESPONSE"
        ) {
          if (window.parent && window.parent !== window) {
            window.parent.postMessage(msg, "*");
          }
        }
      }
    };

    window.addEventListener("message", handleMessage);
    postToHost("PREVIEW_HEARTBEAT", { status: "runner_ready" });

    // Give the parent host window time to hydrate the project snapshot and send PREVIEW_BOOT
    // before falling back to booting the starter template directly.
    const isEmbedded = window.parent && window.parent !== window;
    const bootTimer = setTimeout(
      () => {
        if (runner.getStatus() === "idle") {
          runner.boot().catch((err) => {
            console.warn("Auto boot error", err);
          });
        }
      },
      isEmbedded ? 6000 : 500
    );

    return () => {
      clearTimeout(bootTimer);
      window.removeEventListener("message", handleMessage);
    };
  }, []);

  if (previewUrl && status === "running") {
    return (
      <iframe
        id="sandbox-app-frame"
        src={previewUrl}
        title="WebContainer Application"
        className="h-screen w-screen border-0 bg-background"
        allow="autoplay; camera; microphone; geolocation"
      />
    );
  }

  return (
    <div className="flex h-screen w-screen flex-col items-center justify-center bg-[#0b1220] p-6 text-[#ece4d3]">
      <div className="w-full max-w-lg rounded-[6px] border border-[#ece4d3]/12 bg-[#101a2c] p-8 shadow-[0_40px_90px_-40px_rgba(0,0,0,0.8)]">
        <div className="mb-6 flex items-center justify-between border-b border-[#ece4d3]/12 pb-5">
          <div className="flex items-center gap-3">
            <LogoMark className="h-10 w-10 [&_.fill-foreground]:fill-[#ece4d3] [&_.fill-background]:fill-[#101a2c] [&_.stroke-background]:stroke-[#101a2c]" />
            <div>
              <h2 className="font-serif text-2xl leading-none">Sparkweb Sandbox</h2>
              <p className="mt-1 font-mono text-2xs uppercase tracking-label text-[#ece4d3]/55">
                WebAssembly Node.js Runtime
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-2xs uppercase tracking-label ${
                status === "running"
                  ? "bg-emerald-500/10 text-emerald-400"
                  : status === "error"
                    ? "bg-rose-500/10 text-rose-400"
                    : "bg-ember-500/10 text-ember-400"
              }`}
            >
              {status}
            </span>
          </div>
        </div>

        {error ? (
          <div className="mb-6 rounded-[4px] border border-ember-500/40 bg-ember-950/40 p-4 text-xs text-ember-200">
            <div className="flex items-center gap-2 font-semibold">
              <AlertCircle className="h-4 w-4 text-ember-400" />
              Runtime Diagnostic
            </div>
            <p className="mt-2 font-mono whitespace-pre-wrap">{error.message}</p>
            {error.filename && (
              <p className="mt-1 text-[#ece4d3]/55">
                Location: {error.filename}:{error.line}:{error.column}
              </p>
            )}
          </div>
        ) : (
          <div className="mb-6 flex flex-col items-center justify-center py-6 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-ember-500" />
            <p className="mt-4 font-serif text-xl text-[#ece4d3]/90">
              {status === "booting" && "Mounting virtual file system and booting container..."}
              {status === "installing" && "Resolving template packages via npm..."}
              {status === "idle" && "Initializing preview environment..."}
            </p>
            <p className="mt-1 font-mono text-2xs uppercase tracking-label text-[#ece4d3]/45">
              Vite dev server starting in browser WebAssembly
            </p>
          </div>
        )}

        <div className="rounded-[4px] border border-[#ece4d3]/10 bg-[#070c16] p-3">
          <div className="mb-2 flex items-center gap-2 font-mono text-2xs uppercase tracking-label text-[#ece4d3]/55">
            <Terminal className="h-3.5 w-3.5" />
            <span>Terminal Output</span>
          </div>
          <div className="max-h-36 overflow-y-auto font-mono text-2xs leading-relaxed text-[#ece4d3]/60">
            {logs.length === 0 ? (
              <span className="text-[#ece4d3]/35">Waiting for process logs...</span>
            ) : (
              logs.map((item) => (
                <div key={item.id} className="whitespace-pre-wrap">
                  {item.text}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
