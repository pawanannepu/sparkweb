"use client";

import {
  describeElementReference,
  formatElementLocation,
  type PromptElementReference,
} from "@spark/shared";
import { MousePointerClick, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SelectedElementChipsProps {
  elements: readonly PromptElementReference[];
  /** Shown as removable chips when given; read-only otherwise. */
  onRemove?: (element: PromptElementReference) => void;
  className?: string;
}

export function SelectedElementChips({ elements, onRemove, className }: SelectedElementChipsProps) {
  if (elements.length === 0) return null;
  return (
    <ul aria-label="Selected preview elements" className={cn("flex flex-wrap gap-1.5", className)}>
      {elements.map((element) => {
        const label = describeElementReference(element);
        const location = formatElementLocation(element);
        return (
          <li
            key={`${element.selector}:${element.file ?? ""}:${element.line ?? ""}:${element.textContent}`}
            title={location ? `${label} · ${location}` : label}
            className="inline-flex max-w-full items-center gap-1 rounded-md border border-primary/30 bg-primary/10 py-0.5 pl-1.5 pr-1 text-2xs text-foreground"
          >
            <MousePointerClick className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate font-mono">{label}</span>
            {location && (
              <span className="hidden shrink-0 font-mono text-2xs text-muted-foreground sm:inline">
                {location}
              </span>
            )}
            {onRemove && (
              <button
                type="button"
                aria-label={`Remove ${label}`}
                onClick={() => onRemove(element)}
                className="ml-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-primary/15 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
