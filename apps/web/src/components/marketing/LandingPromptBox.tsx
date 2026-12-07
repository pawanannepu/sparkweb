"use client";

import { ArrowRight, CornerDownLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export interface LandingPromptBoxProps {
  isAuthenticated: boolean;
  className?: string;
  /** Render the suggestion row for a dark (deep-sea) band. */
  onDark?: boolean;
}

const SUGGESTIONS = [
  "Build a SaaS revenue dashboard with monthly metrics and customer cohorts",
  "Create a clinic appointment booking app backed by PostgreSQL tables",
  "Design an internal CRM pipeline with deal stages and contact notes",
] as const;

export function LandingPromptBox({
  isAuthenticated,
  className,
  onDark = false,
}: LandingPromptBoxProps) {
  const router = useRouter();
  const [prompt, setPrompt] = useState("");

  const submitPrompt = (text: string) => {
    const trimmed = text.trim();
    const targetUrl = trimmed
      ? isAuthenticated
        ? `/studio?prompt=${encodeURIComponent(trimmed)}`
        : `/signup?prompt=${encodeURIComponent(trimmed)}`
      : isAuthenticated
        ? "/studio"
        : "/signup";

    router.push(targetUrl);
  };

  return (
    <div className={cn("w-full space-y-4", className)}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitPrompt(prompt);
        }}
        className="group relative rounded-[4px] border border-foreground/20 bg-card shadow-[0_24px_60px_-30px_rgba(8,14,24,0.55)] transition-colors focus-within:border-foreground/50"
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
          <span className="eyebrow">Log entry · new voyage</span>
          <span aria-hidden="true" className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-ember-500" />
            <span className="font-mono text-2xs uppercase tracking-label text-muted-foreground">
              Ready
            </span>
          </span>
        </div>
        <label htmlFor="landing-prompt-input" className="sr-only">
          Describe the application you want to build
        </label>
        <Textarea
          id="landing-prompt-input"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              submitPrompt(prompt);
            }
          }}
          placeholder="A client booking portal with PostgreSQL scheduling and calendar views…"
          rows={3}
          autoGrow
          className="min-h-[104px] max-h-[45vh] resize-none rounded-none border-0 bg-transparent px-4 py-3.5 font-serif text-xl leading-snug shadow-none placeholder:text-foreground/35 focus-visible:border-0 focus-visible:ring-0"
        />
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3">
          <span className="inline-flex items-center gap-2 font-mono text-2xs uppercase tracking-label text-muted-foreground">
            <CornerDownLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>React · Tailwind CSS · PGlite PostgreSQL</span>
          </span>
          <Button type="submit" variant="ember" className="gap-2 px-5">
            <span>{isAuthenticated ? "Launch in Studio" : "Start Building"}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </form>

      <div className="flex flex-wrap items-center gap-2">
        <span className={cn("eyebrow mr-1", onDark && "text-[#ece4d3]/60")}>Or begin with</span>
        {SUGGESTIONS.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => submitPrompt(item)}
            className={cn(
              "rounded-full border px-3 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              onDark
                ? "border-[#ece4d3]/25 text-[#ece4d3]/80 hover:border-[#ece4d3]/70 hover:text-[#ece4d3]"
                : "border-foreground/20 text-foreground/75 hover:border-foreground/60 hover:text-foreground"
            )}
          >
            {item.length > 46 ? `${item.slice(0, 46)}…` : item}
          </button>
        ))}
      </div>
    </div>
  );
}
