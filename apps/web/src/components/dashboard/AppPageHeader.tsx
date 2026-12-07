import type { ReactNode } from "react";
import { IslandScene } from "@/components/brand";
import { cn } from "@/lib/utils";

export interface AppPageHeaderProps {
  index: string;
  eyebrow: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

/** Page heading for signed-in workspace pages: chart caption, serif title, actions. */
export function AppPageHeader({
  index,
  eyebrow,
  title,
  description,
  actions,
  className,
}: AppPageHeaderProps) {
  return (
    <div
      className={cn(
        "flex flex-col justify-between gap-6 border-b border-foreground/70 pb-7 sm:flex-row sm:items-end",
        className
      )}
    >
      <div className="space-y-3">
        <p className="eyebrow flex items-center gap-3">
          <span className="text-ember-600 dark:text-ember-400">{index}</span>
          <span aria-hidden="true" className="h-px w-8 bg-foreground/30" />
          <span>{eyebrow}</span>
        </p>
        <h1 className="font-serif text-4xl sm:text-5xl">{title}</h1>
        {description && (
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">{description}</p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export interface EmptyHarbourProps {
  title: string;
  description: ReactNode;
  children?: ReactNode;
  className?: string;
}

/** Empty state: a small island vignette beside a short serif message. */
export function EmptyHarbour({ title, description, children, className }: EmptyHarbourProps) {
  return (
    <div
      className={cn(
        "grid overflow-hidden rounded-[6px] border border-border bg-card/60 md:grid-cols-[1fr_1.1fr]",
        className
      )}
    >
      <div className="flex flex-col justify-center gap-3 p-8 sm:p-10">
        <h2 className="font-serif text-3xl leading-tight">{title}</h2>
        <p className="max-w-md text-sm leading-relaxed text-muted-foreground">{description}</p>
        {children && <div className="mt-3 flex flex-wrap gap-2">{children}</div>}
      </div>
      <div className="relative min-h-[220px]">
        <IslandScene className="absolute inset-0" anchor="right" />
      </div>
    </div>
  );
}
