import type { ReactNode } from "react";
import { CornerMarks } from "@/components/brand";
import { cn } from "@/lib/utils";

export interface PageIntroProps {
  /** Chapter number shown in the margin, e.g. "02". */
  index: string;
  eyebrow: string;
  title: ReactNode;
  lede?: ReactNode;
  children?: ReactNode;
  aside?: ReactNode;
  className?: string;
}

/** Editorial page opening: chapter caption, large serif title, lede and actions. */
export function PageIntro({
  index,
  eyebrow,
  title,
  lede,
  children,
  aside,
  className,
}: PageIntroProps) {
  return (
    <section
      className={cn("paper-grain relative overflow-hidden border-b border-border", className)}
    >
      <CornerMarks />
      <div className="mx-auto grid max-w-[1320px] gap-10 px-5 pb-16 pt-14 sm:px-8 sm:pb-20 sm:pt-20 lg:grid-cols-12">
        <div className="animate-rise space-y-6 lg:col-span-8">
          <p className="eyebrow flex items-center gap-3">
            <span className="text-ember-600 dark:text-ember-400">{index}</span>
            <span aria-hidden="true" className="h-px w-8 bg-foreground/30" />
            <span>{eyebrow}</span>
          </p>
          <h1 className="text-balance font-serif text-4xl sm:text-5xl">{title}</h1>
          {lede && (
            <p className="max-w-2xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
              {lede}
            </p>
          )}
          {children && <div className="flex flex-wrap items-center gap-4 pt-2">{children}</div>}
        </div>
        {aside && <div className="lg:col-span-4 lg:self-end">{aside}</div>}
      </div>
    </section>
  );
}
