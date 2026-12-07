"use client";

import type { ChatTurnMeta, DesignAttachmentDto, PromptElementReference } from "@spark/shared";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  FileCode2,
  Globe,
  RotateCcw,
  Wrench,
} from "lucide-react";
import { useState } from "react";
import { LogoMark } from "@/components/brand";
import { SelectedElementChips } from "@/components/generation/SelectedElementChips";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ChatMarkdown } from "./ChatMarkdown";

export interface ChatEntry {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  /** `error` renders as a failure with an optional retry; `notice` as a quiet status line. */
  tone?: "default" | "error" | "notice";
  meta?: ChatTurnMeta;
  /** Prompt to resend when the user clicks Retry on an error entry. */
  retryPrompt?: string;
  /** Preview elements the user attached to this message with the inspector. */
  selectedElements?: readonly PromptElementReference[];
}

export interface ChatMessageItemProps {
  entry: ChatEntry;
  attachments?: readonly DesignAttachmentDto[];
  onRetry?: (prompt: string) => void;
  retryDisabled?: boolean;
  children?: React.ReactNode;
}

function VerificationBadge({ meta }: { meta: ChatTurnMeta }) {
  if (!meta.verification) return null;
  if (meta.verification === "exhausted") {
    return (
      <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
        Preview has errors
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
      {meta.verification === "healed" ? (
        <Wrench className="h-3 w-3" aria-hidden="true" />
      ) : (
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
      )}
      {meta.verification === "healed"
        ? `Verified after ${meta.repairs ?? 1} auto-fix${(meta.repairs ?? 1) > 1 ? "es" : ""}`
        : "Verified in preview"}
    </span>
  );
}

function TurnMetaFooter({ meta }: { meta: ChatTurnMeta }) {
  const [showFiles, setShowFiles] = useState(false);
  const files = meta.files ?? [];
  if (files.length === 0 && !meta.verification) return null;

  return (
    <div className="space-y-1.5 border-t border-border/60 pt-2 text-2xs text-muted-foreground">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <VerificationBadge meta={meta} />
        {files.length > 0 && (
          <button
            type="button"
            onClick={() => setShowFiles((v) => !v)}
            aria-expanded={showFiles}
            className="inline-flex items-center gap-1 rounded hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <FileCode2 className="h-3 w-3" aria-hidden="true" />
            {files.length} file{files.length === 1 ? "" : "s"} changed
            <ChevronDown
              className={cn("h-3 w-3 transition-transform", showFiles && "rotate-180")}
              aria-hidden="true"
            />
          </button>
        )}
        {meta.snapshotId && (
          <span className="font-mono text-2xs text-muted-foreground/80">
            #{meta.snapshotId.slice(0, 7)}
          </span>
        )}
      </div>
      {showFiles && files.length > 0 && (
        <ul className="flex flex-wrap gap-1">
          {files.map((path) => (
            <li
              key={path}
              className="rounded border border-border/70 bg-muted/40 px-1.5 py-0.5 font-mono text-2xs text-foreground/80"
            >
              {path}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ChatMessageItem({
  entry,
  attachments = [],
  onRetry,
  retryDisabled,
  children,
}: ChatMessageItemProps) {
  const isUser = entry.role === "user";

  if (entry.tone === "notice") {
    return (
      <div className="flex items-center gap-2 px-1 text-2xs text-muted-foreground">
        <span className="h-px flex-1 bg-border/60" aria-hidden="true" />
        <span>{entry.content}</span>
        <span className="h-px flex-1 bg-border/60" aria-hidden="true" />
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col gap-1.5", isUser ? "items-end" : "items-start")}>
      <div className="flex items-center gap-1.5 text-2xs font-medium text-muted-foreground">
        {!isUser && <LogoMark className="h-3.5 w-3.5" />}
        <span>{isUser ? "You" : "spark"}</span>
      </div>

      {attachments.length > 0 && (
        <div className={cn("flex max-w-[92%] flex-wrap gap-2", isUser && "justify-end")}>
          {attachments.map((att) =>
            att.kind === "image" && att.previewUrl ? (
              <a
                key={att.id}
                href={att.previewUrl}
                target="_blank"
                rel="noreferrer"
                className="overflow-hidden rounded-lg border border-border bg-card shadow-sm transition hover:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {/* biome-ignore lint/performance/noImgElement: authenticated private attachment route */}
                <img
                  src={att.previewUrl}
                  alt={att.fileName || "Attached reference image"}
                  className="h-24 w-32 object-cover"
                />
              </a>
            ) : att.kind === "url" && att.sourceUrl ? (
              <div
                key={att.id}
                className="flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground shadow-sm"
              >
                <Globe className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                <span className="max-w-[200px] truncate font-medium">
                  {att.urlSnapshot?.title || att.sourceUrl}
                </span>
              </div>
            ) : null
          )}
        </div>
      )}

      {isUser && entry.selectedElements && entry.selectedElements.length > 0 && (
        <SelectedElementChips
          elements={entry.selectedElements}
          className="max-w-[92%] justify-end"
        />
      )}

      {(entry.content || entry.meta) && (
        <div
          className={cn(
            "max-w-[92%] space-y-2 rounded-xl px-3.5 py-2.5 text-sm leading-relaxed shadow-sm",
            isUser
              ? "whitespace-pre-wrap bg-ember-600 font-medium text-white"
              : entry.tone === "error"
                ? "border border-rose-500/40 bg-rose-500/10 text-foreground"
                : "border border-border/80 bg-card text-foreground"
          )}
        >
          {entry.tone === "error" && (
            <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              Something went wrong
            </div>
          )}
          {isUser ? entry.content : entry.content && <ChatMarkdown content={entry.content} />}
          {!isUser && entry.meta && <TurnMetaFooter meta={entry.meta} />}
          {entry.tone === "error" && entry.retryPrompt && onRetry && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={retryDisabled}
              onClick={() => onRetry(entry.retryPrompt ?? "")}
              className="h-7 gap-1.5 px-2.5 text-xs"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Try again
            </Button>
          )}
        </div>
      )}

      {children}
    </div>
  );
}
