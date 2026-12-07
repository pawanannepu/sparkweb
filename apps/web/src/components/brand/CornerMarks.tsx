import { cn } from "@/lib/utils";

/** Registration crosshairs in the four corners of a framed surface. */
export function CornerMarks({ className }: { className?: string }) {
  const positions = ["left-4 top-4", "right-4 top-4", "bottom-4 left-4", "bottom-4 right-4"];
  return (
    <div aria-hidden="true" className={cn("pointer-events-none absolute inset-0", className)}>
      {positions.map((position) => (
        <svg
          aria-hidden="true"
          key={position}
          viewBox="0 0 14 14"
          className={cn("absolute h-3.5 w-3.5 text-foreground/40", position)}
        >
          <path d="M7 0v14M0 7h14" stroke="currentColor" strokeWidth="1" />
        </svg>
      ))}
    </div>
  );
}

/** A small mono caption, as printed in the margin of a chart. */
export function Eyebrow({
  children,
  className,
  as: Tag = "p",
}: {
  children: React.ReactNode;
  className?: string;
  as?: "p" | "span" | "div";
}) {
  return <Tag className={cn("eyebrow", className)}>{children}</Tag>;
}

/** Vertical depth gauge with labelled ticks. */
export function DepthGauge({ marks, className }: { marks: readonly string[]; className?: string }) {
  return (
    <ol
      aria-hidden="true"
      className={cn(
        "relative flex flex-col gap-8 pl-4 before:absolute before:bottom-1 before:left-0 before:top-1 before:w-px before:bg-current before:opacity-40",
        className
      )}
    >
      {marks.map((mark) => (
        <li key={mark} className="relative font-mono text-2xs uppercase tracking-label">
          <span className="absolute -left-4 top-1/2 h-px w-2.5 bg-current opacity-60" />
          {mark}
        </li>
      ))}
    </ol>
  );
}
