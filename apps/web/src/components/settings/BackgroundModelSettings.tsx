"use client";

import {
  type AiModelOption,
  AUTO_FREE_UTILITY_MODEL,
  type UserPreferencesDto,
} from "@spark/shared";
import { Brain, Check, Loader2 } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export interface BackgroundModelSettingsProps {
  openRouterModels: readonly AiModelOption[];
  directModels: readonly AiModelOption[];
  hasOpenRouterKey: boolean;
  isLoadingModels: boolean;
}

const AUTO_VALUE = "__auto__";

/**
 * Chooses the lightweight model that names chats and compresses long-term memory.
 * Saved server-side so background work uses it even when the browser tab is closed.
 */
export function BackgroundModelSettings({
  openRouterModels,
  directModels,
  hasOpenRouterKey,
  isLoadingModels,
}: BackgroundModelSettingsProps) {
  const selectId = useId();
  const [saved, setSaved] = useState<string | null>(null);
  const [draft, setDraft] = useState<string>(AUTO_VALUE);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [status, setStatus] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/settings/preferences")
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed to load preferences");
        const data = (await res.json()) as UserPreferencesDto;
        if (cancelled) return;
        setSaved(data.utilityModel);
        setDraft(data.utilityModel ?? AUTO_VALUE);
      })
      .catch(() => {
        if (!cancelled) setStatus({ type: "error", text: "Could not load your saved preference." });
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const freeModels = useMemo(
    () => openRouterModels.filter((m) => m.tier === "free" && m.id !== AUTO_FREE_UTILITY_MODEL),
    [openRouterModels]
  );
  const paidOpenRouter = useMemo(
    () => openRouterModels.filter((m) => m.tier !== "free"),
    [openRouterModels]
  );

  const knownIds = useMemo(
    () => new Set([...openRouterModels, ...directModels].map((m) => m.id)),
    [directModels, openRouterModels]
  );
  const savedIsUnlisted = Boolean(
    saved && !knownIds.has(saved) && saved !== AUTO_FREE_UTILITY_MODEL
  );

  const isDirty = (draft === AUTO_VALUE ? null : draft) !== saved;

  const handleSave = async () => {
    setIsSaving(true);
    setStatus(null);
    try {
      const res = await fetch("/api/settings/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ utilityModel: draft === AUTO_VALUE ? null : draft }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || "Failed to save");
      }
      const data = (await res.json()) as UserPreferencesDto;
      setSaved(data.utilityModel);
      setStatus({ type: "success", text: "Background model saved." });
    } catch (err) {
      setStatus({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to save background model",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const autoDescription = hasOpenRouterKey
    ? "Automatic uses OpenRouter's free models router (openrouter/free), so naming and memory cost nothing."
    : "Automatic uses the model you chat with. Add an OpenRouter key to run this for free.";

  return (
    <section
      aria-label="Background model"
      className="space-y-4 rounded-[6px] border border-border bg-card p-6 sm:p-8"
    >
      <div className="space-y-1">
        <p className="eyebrow flex items-center gap-2">
          <Brain className="h-3.5 w-3.5 text-ember-500" aria-hidden="true" />
          Chat naming &amp; memory
        </p>
        <h2 className="font-serif text-3xl leading-tight">Background Model</h2>
        <p className="text-sm text-muted-foreground">
          A lightweight model that names each new project from your first prompt and keeps a compact
          long-term memory of every conversation (decisions, palette, features), so follow-up
          requests stay consistent. A small free model works well here.
        </p>
      </div>

      {status && (
        <div
          role={status.type === "error" ? "alert" : "status"}
          className={`rounded-[3px] border px-3 py-2 text-xs ${
            status.type === "error"
              ? "border-destructive/40 bg-destructive/10 text-destructive"
              : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
          }`}
        >
          {status.text}
        </div>
      )}

      <div className="space-y-2">
        <label htmlFor={selectId} className="text-xs font-medium text-foreground">
          Model
        </label>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <select
            id={selectId}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              setStatus(null);
            }}
            disabled={isLoading || isSaving}
            className="h-9 w-full flex-1 rounded-md border border-input bg-background px-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
          >
            <option value={AUTO_VALUE}>Automatic (recommended)</option>
            {hasOpenRouterKey && (
              <option value={AUTO_FREE_UTILITY_MODEL}>OpenRouter Free Models Router</option>
            )}
            {savedIsUnlisted && saved && <option value={saved}>{saved}</option>}
            {freeModels.length > 0 && (
              <optgroup label="Free (OpenRouter)">
                {freeModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </optgroup>
            )}
            {paidOpenRouter.length > 0 && (
              <optgroup label="OpenRouter">
                {paidOpenRouter.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </optgroup>
            )}
            {directModels.length > 0 && (
              <optgroup label="Direct providers">
                {directModels.map((m) => (
                  <option key={`${m.provider}:${m.id}`} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <Button
            type="button"
            size="sm"
            onClick={() => void handleSave()}
            disabled={!isDirty || isSaving || isLoading}
            className="h-9 gap-1.5 px-4 text-xs"
          >
            {isSaving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Save
          </Button>
        </div>
        <p className="text-2xs text-muted-foreground">
          {draft === AUTO_VALUE
            ? autoDescription
            : "Uses this model whenever its provider key is available; otherwise falls back to Automatic."}
          {isLoadingModels && " Loading model list…"}
        </p>
        {saved && (
          <Badge variant="secondary" className="font-mono text-2xs">
            Saved: {saved}
          </Badge>
        )}
      </div>
    </section>
  );
}
