import Link from "next/link";
import { useId } from "react";
import { cn } from "@/lib/utils";

export interface LogoMarkProps {
  className?: string;
  /** Accessible label; omit when the mark sits next to the wordmark. */
  title?: string;
}

/**
 * The Sparkweb mark: a full moon disc, a tide line across its lower third and a
 * single vermilion sail. The disc follows the text colour (ink on paper, cream
 * at night) so the mark reads in both themes.
 */
export function LogoMark({ className, title }: LogoMarkProps) {
  const clipId = useId();
  return (
    <svg
      viewBox="0 0 32 32"
      className={cn("h-8 w-8 shrink-0", className)}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <defs>
        <clipPath id={clipId}>
          <circle cx="16" cy="16" r="15" />
        </clipPath>
      </defs>
      <circle cx="16" cy="16" r="15" className="fill-foreground" />
      <g clipPath={`url(#${clipId})`}>
        <path
          d="M0 21.2c2.7-1.3 5.3-1.3 8 0s5.3 1.3 8 0 5.3-1.3 8 0 5.3 1.3 8 0V32H0Z"
          className="fill-tide-600 dark:fill-tide-500"
        />
        <path
          d="M0 25.2c2.7-1 5.3-1 8 0s5.3 1 8 0 5.3-1 8 0 5.3 1 8 0"
          fill="none"
          strokeWidth="0.7"
          className="stroke-background/50"
        />
      </g>
      <path
        d="M16.1 6.2v13.6"
        strokeWidth="0.9"
        strokeLinecap="round"
        className="stroke-background"
      />
      <path d="M16.9 7.2 23.4 18.4h-6.5Z" className="fill-ember-500" />
      <path d="M15.3 10.6 11.2 18.4h4.1Z" className="fill-ember-500 opacity-80" />
      <path d="M10 19.4h12.6l-1.9 2.4h-8.8Z" className="fill-background" />
    </svg>
  );
}

export interface LogoProps {
  href?: string;
  className?: string;
  /** Hide the wordmark on narrow surfaces (rails, compact headers). */
  compact?: boolean;
  /** Show the small coordinate caption under the wordmark. */
  caption?: boolean;
}

export function Logo({ href = "/", className, compact = false, caption = false }: LogoProps) {
  const content = (
    <>
      <LogoMark className={compact ? "h-7 w-7" : "h-8 w-8"} />
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="font-serif text-xl text-foreground">sparkweb</span>
          {caption && <span className="eyebrow mt-1 text-2xs">Small prompts · vast software</span>}
        </span>
      )}
    </>
  );

  return (
    <Link
      href={href}
      aria-label="sparkweb home"
      className={cn(
        "inline-flex items-center gap-2.5 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className
      )}
    >
      {content}
    </Link>
  );
}
