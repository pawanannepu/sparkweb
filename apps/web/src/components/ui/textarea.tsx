import * as React from "react";
import { cn } from "@/lib/utils";

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  error?: boolean;
  /**
   * Grow with the content instead of scrolling inside a fixed box. Cap the growth with a
   * `max-h-*` class; past it the field scrolls.
   */
  autoGrow?: boolean;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, error, autoGrow = false, value, ...props }, forwardedRef) => {
    const innerRef = React.useRef<HTMLTextAreaElement | null>(null);

    const setRefs = React.useCallback(
      (node: HTMLTextAreaElement | null) => {
        innerRef.current = node;
        if (typeof forwardedRef === "function") forwardedRef(node);
        else if (forwardedRef) forwardedRef.current = node;
      },
      [forwardedRef]
    );

    // Re-measure whenever the value changes; `value` is the trigger, not read.
    // biome-ignore lint/correctness/useExhaustiveDependencies: value change drives the resize
    React.useLayoutEffect(() => {
      const el = innerRef.current;
      if (!autoGrow || !el) return;
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    }, [autoGrow, value]);

    return (
      <textarea
        className={cn(
          "flex min-h-[60px] w-full rounded-[3px] border border-input bg-card/60 px-3 py-2 text-sm shadow-none placeholder:text-muted-foreground focus-visible:outline-none focus-visible:border-foreground/50 focus-visible:ring-2 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50",
          autoGrow && "overflow-y-auto",
          error && "border-destructive focus-visible:ring-destructive",
          className
        )}
        ref={setRefs}
        value={value}
        {...props}
      />
    );
  }
);
Textarea.displayName = "Textarea";
