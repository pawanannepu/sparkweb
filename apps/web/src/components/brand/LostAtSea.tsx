import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { CornerMarks } from "./CornerMarks";
import { DriftScene } from "./DriftScene";
import { Logo } from "./Logo";

export interface LostAtSeaProps {
  code: string;
  posterTop: string;
  posterBottom: string;
  title: string;
  description: ReactNode;
  actions: ReactNode;
  coordinates?: string;
  className?: string;
}

/** Full-page poster layout shared by the 404 and error screens. */
export function LostAtSea({
  code,
  posterTop,
  posterBottom,
  title,
  description,
  actions,
  coordinates = "Position unknown · ??.????° N · ??.????° E",
  className,
}: LostAtSeaProps) {
  return (
    <div
      className={cn(
        "flex min-h-screen flex-col bg-background text-foreground lg:flex-row",
        className
      )}
    >
      <div className="paper-grain relative flex flex-1 flex-col">
        <CornerMarks className="hidden sm:block" />
        <header className="flex h-16 items-center px-6 sm:px-10">
          <Logo />
        </header>
        <main className="flex flex-1 flex-col justify-center px-6 pb-16 pt-6 sm:px-10 lg:px-16">
          <p className="eyebrow flex items-center gap-3">
            <span className="text-ember-600 dark:text-ember-400">{code}</span>
            <span aria-hidden="true" className="h-px w-8 bg-foreground/30" />
            <span>{coordinates}</span>
          </p>
          <p
            aria-hidden="true"
            className="animate-rise mt-6 font-poster text-7xl uppercase sm:text-9xl xl:text-9xl"
          >
            {posterTop}
            <br />
            {posterBottom}
          </p>
          <h1 className="mt-8 max-w-lg font-serif text-4xl leading-tight">{title}</h1>
          <div className="mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">
            {description}
          </div>
          <div className="mt-8 flex flex-wrap items-center gap-4">{actions}</div>
        </main>
      </div>
      <div aria-hidden="true" className="relative min-h-[300px] lg:w-[44%]">
        <DriftScene className="absolute inset-0" />
      </div>
    </div>
  );
}
