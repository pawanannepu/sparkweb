"use client";

import type { PreviewErrorPayload } from "@spark/shared";
import { AlertCircle, Loader2, RefreshCw, Wrench, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isEnvironmentPreviewError } from "@/lib/preview-errors";

export interface PreviewErrorBannerProps {
  error: PreviewErrorPayload | null;
  onRepair?: (error: PreviewErrorPayload) => void;
  isRepairing?: boolean;
  remainingRetries?: number;
  onDismiss?: () => void;
  /** Reloads the workspace; offered instead of AI repair for sandbox environment errors. */
  onReloadWorkspace?: () => void;
  className?: string;
}

export function PreviewErrorBanner({
  error,
  onRepair,
  isRepairing = false,
  remainingRetries = 3,
  onDismiss,
  onReloadWorkspace,
  className,
}: PreviewErrorBannerProps) {
  if (!error) return null;
  const isEnvironmentError = isEnvironmentPreviewError(error);

  return (
    <div
      className={`relative flex items-start gap-3 rounded-xl border border-rose-900/60 bg-rose-950/40 p-3.5 text-xs text-rose-200 shadow-sm backdrop-blur-sm ${
        className || ""
      }`}
    >
      <AlertCircle className="h-5 w-5 shrink-0 text-rose-400 mt-0.5" />
      <div className="flex-1 space-y-2">
        <div className="flex items-center gap-2 font-semibold text-rose-300">
          <span>
            {isEnvironmentError ? "Preview sandbox could not start" : "Preview Compilation Warning"}
          </span>
          {error.category && (
            <span className="rounded bg-rose-900/60 px-1.5 py-0.5 font-mono text-2xs text-rose-200 uppercase">
              {error.category}
            </span>
          )}
          {error.filename && (
            <span className="rounded bg-rose-900/50 px-1.5 py-0.5 font-mono text-2xs text-rose-300">
              {error.filename}
              {error.line !== undefined ? `:${error.line}` : ""}
            </span>
          )}
        </div>

        <p className="font-mono text-2xs leading-relaxed text-rose-200/90 whitespace-pre-wrap">
          {error.message}
        </p>

        {/* Environment errors are not code problems: offer a reload instead of AI repair */}
        {isEnvironmentError && onReloadWorkspace ? (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button
              variant="outline"
              size="sm"
              onClick={onReloadWorkspace}
              className="h-7 gap-1.5 px-2.5 text-xs bg-rose-900/30 border-rose-800 text-rose-200 hover:bg-rose-900/60 hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
              <span>Reload workspace</span>
            </Button>
            <span className="text-2xs text-rose-300/80">
              This is a browser sandbox issue, not a bug in your app&apos;s code.
            </span>
          </div>
        ) : onRepair ? (
          <div className="flex items-center gap-2 pt-1">
            <Button
              variant="outline"
              size="sm"
              onClick={() => onRepair(error)}
              disabled={isRepairing || remainingRetries <= 0}
              className="h-7 gap-1.5 px-2.5 text-xs bg-rose-900/30 border-rose-800 text-rose-200 hover:bg-rose-900/60 hover:text-white"
            >
              {isRepairing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-rose-300" />
              ) : (
                <Wrench className="h-3.5 w-3.5 text-rose-400" />
              )}
              <span>
                {isRepairing
                  ? "Repairing preview..."
                  : `Repair in sparkweb (${remainingRetries} tries left)`}
              </span>
            </Button>
            <span className="text-2xs text-rose-300/80">
              Run targeted self healing pass on this file
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 pt-1 text-2xs text-rose-300/80">
            <Wrench className="h-3 w-3" />
            <span>Prompt sparkweb to repair this syntax issue, or edit the file directly.</span>
          </div>
        )}
      </div>

      {onDismiss && (
        <Button
          variant="ghost"
          size="sm"
          onClick={onDismiss}
          className="h-6 w-6 p-0 text-rose-400 hover:bg-rose-900/40 hover:text-rose-200"
        >
          <X className="h-3.5 w-3.5" />
          <span className="sr-only">Dismiss</span>
        </Button>
      )}
    </div>
  );
}
