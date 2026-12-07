"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BuilderWorkspace } from "@/components/layout/BuilderWorkspace";
import type { UserSession } from "@/lib/auth";
import { hardNavigate } from "@/lib/navigation";
import { takePendingPrompt } from "@/lib/pending-prompt";

export interface ProjectWorkspaceClientProps {
  projectId: string;
  user: UserSession;
  initialPrompt?: string | null;
  autoStartPrompt?: boolean;
}

const ISOLATION_RELOAD_KEY = "sparkweb:isolation-reload";

/**
 * WebContainers need `crossOriginIsolated`, which only applies when the document itself was
 * loaded with COOP/COEP headers. Client-side navigation from a non-isolated page (landing,
 * dashboard) keeps the old document, so reload once to pick up the headers.
 */
function useCrossOriginIsolation(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (window.crossOriginIsolated) {
      window.sessionStorage.removeItem(ISOLATION_RELOAD_KEY);
      setReady(true);
      return;
    }
    const attemptedFor = window.sessionStorage.getItem(ISOLATION_RELOAD_KEY);
    if (attemptedFor === window.location.pathname) {
      // Already reloaded once and the browser still is not isolated; continue anyway.
      setReady(true);
      return;
    }
    window.sessionStorage.setItem(ISOLATION_RELOAD_KEY, window.location.pathname);
    window.location.reload();
  }, []);
  return ready;
}

export function ProjectWorkspaceClient({
  projectId,
  user,
  initialPrompt,
  autoStartPrompt = false,
}: ProjectWorkspaceClientProps) {
  const router = useRouter();
  const isolationReady = useCrossOriginIsolation();
  // `undefined` until the stashed prompt (if any) has been read after isolation settles.
  const [stashedPrompt, setStashedPrompt] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    if (!isolationReady) return;
    setStashedPrompt(takePendingPrompt(projectId));
  }, [isolationReady, projectId]);

  if (!isolationReady || stashedPrompt === undefined) {
    return (
      <div className="flex h-screen items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        <span>Preparing the live sandbox…</span>
      </div>
    );
  }

  return (
    <BuilderWorkspace
      key={projectId}
      projectId={projectId}
      user={user}
      initialPrompt={stashedPrompt ?? initialPrompt}
      autoStartPrompt={autoStartPrompt}
      // Hard navigation keeps every workspace document cross-origin isolated.
      onNavigate={(url) => {
        if (url.startsWith("/projects/")) {
          hardNavigate(url);
        } else {
          router.push(url);
        }
      }}
    />
  );
}
