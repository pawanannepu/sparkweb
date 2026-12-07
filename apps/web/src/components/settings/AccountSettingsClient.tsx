"use client";

import type { AiProvider, ApiKeySummaryDto } from "@spark/shared";
import {
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Laptop,
  Loader2,
  LogOut,
  Moon,
  ShieldCheck,
  Sun,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AppPageHeader, DashboardShell } from "@/components/dashboard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAiSettings } from "@/hooks/useAiSettings";
import { useTheme } from "@/hooks/useTheme";
import type { UserSession } from "@/lib/auth";
import { BackgroundModelSettings } from "./BackgroundModelSettings";

export interface AccountSettingsClientProps {
  user: UserSession;
  connectedProviders: string[];
}

const PROVIDER_CARDS: ReadonlyArray<{
  id: AiProvider;
  label: string;
  placeholder: string;
  description: string;
  recommended?: boolean;
}> = [
  {
    id: "openrouter",
    label: "OpenRouter",
    placeholder: "sk-or-v1-...",
    description:
      "Recommended: access free (:free) and paid models across Claude, GPT, Gemini, DeepSeek, and Llama with one key.",
    recommended: true,
  },
  {
    id: "anthropic",
    label: "Anthropic (Direct)",
    placeholder: "sk-ant-...",
    description: "Direct API key for Claude models.",
  },
  {
    id: "openai",
    label: "OpenAI (Direct)",
    placeholder: "sk-proj-...",
    description: "Direct API key for GPT models.",
  },
  {
    id: "gemini",
    label: "Google Gemini (Direct)",
    placeholder: "AIza...",
    description: "Direct API key for Gemini models.",
  },
];

export function AccountSettingsClient({ user, connectedProviders }: AccountSettingsClientProps) {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const aiSettings = useAiSettings();
  const [drafts, setDrafts] = useState<Partial<Record<AiProvider, string>>>({});
  const [visibleMap, setVisibleMap] = useState<Partial<Record<AiProvider, boolean>>>({});
  const [busyProvider, setBusyProvider] = useState<AiProvider | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [isSigningOut, setIsSigningOut] = useState(false);

  const handleSaveKey = async (provider: AiProvider) => {
    const raw = (drafts[provider] || "").trim();
    if (!raw) {
      setStatusMessage({ type: "error", text: `Enter a ${provider} API key before saving.` });
      return;
    }
    setBusyProvider(provider);
    setStatusMessage(null);
    try {
      const saved: ApiKeySummaryDto = await aiSettings.saveApiKey(provider, raw);
      setDrafts((prev) => ({ ...prev, [provider]: "" }));
      setStatusMessage({
        type: "success",
        text: `Saved ${provider} API key (${saved.keyHint}).`,
      });
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to save API key",
      });
    } finally {
      setBusyProvider(null);
    }
  };

  const handleRemoveKey = async (provider: AiProvider) => {
    setBusyProvider(provider);
    setStatusMessage(null);
    try {
      await aiSettings.removeApiKey(provider);
      setStatusMessage({ type: "success", text: `Removed saved ${provider} key.` });
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to remove API key",
      });
    } finally {
      setBusyProvider(null);
    }
  };

  const handleSignOut = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    try {
      await fetch("/api/auth/signout", { method: "POST" });
      router.push("/");
      router.refresh();
    } finally {
      setIsSigningOut(false);
    }
  };

  return (
    <DashboardShell user={user}>
      <div className="mx-auto w-full max-w-4xl flex-1 space-y-8 px-4 py-10 sm:px-8 sm:py-14">
        <AppPageHeader
          index="05"
          eyebrow="Captain's quarters"
          title="Account & API Keys"
          description="Manage your OAuth session, encrypted BYOK AI provider keys, and workspace appearance."
        />

        {/* Profile & OAuth Connections */}
        <section
          aria-label="OAuth Profile"
          className="space-y-5 rounded-[6px] border border-border bg-card p-6 sm:p-8"
        >
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              {user.image ? (
                // biome-ignore lint/performance/noImgElement: OAuth avatar image
                <img
                  src={user.image}
                  alt={user.name || user.email}
                  referrerPolicy="no-referrer"
                  className="h-14 w-14 rounded-full border border-border object-cover"
                />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-ember-500 font-serif text-2xl text-[#fbf6ee]">
                  {(user.name || user.email)[0]?.toUpperCase()}
                </div>
              )}
              <div>
                <h2 className="font-serif text-3xl leading-tight">
                  {user.name || "Sparkweb Creator"}
                </h2>
                <p className="font-mono text-2xs text-muted-foreground">{user.email}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {connectedProviders.length > 0 ? (
                    connectedProviders.map((provider) => (
                      <Badge
                        key={provider}
                        variant="secondary"
                        className="gap-1 text-2xs capitalize"
                      >
                        <ShieldCheck className="h-2.5 w-2.5 text-emerald-500" aria-hidden="true" />
                        <span>{provider} OAuth</span>
                      </Badge>
                    ))
                  ) : (
                    <Badge variant="outline" className="text-2xs">
                      Active Session
                    </Badge>
                  )}
                </div>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isSigningOut}
              onClick={() => {
                void handleSignOut();
              }}
              className="gap-1.5 text-xs text-destructive hover:text-destructive"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isSigningOut ? "Signing out..." : "Sign Out"}</span>
            </Button>
          </div>
        </section>

        {/* Appearance */}
        <section
          aria-label="Appearance"
          className="space-y-4 rounded-[6px] border border-border bg-card p-6 sm:p-8"
        >
          <p className="eyebrow">Appearance</p>
          <h2 className="font-serif text-3xl leading-tight">Studio Theme</h2>
          <p className="text-sm text-muted-foreground">
            Choose the default color mode for the builder studio and dashboard.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              type="button"
              variant={theme === "light" ? "default" : "outline"}
              size="sm"
              onClick={() => setTheme("light")}
              className="gap-1.5 text-xs"
            >
              <Sun className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Light · Paper</span>
            </Button>
            <Button
              type="button"
              variant={theme === "dark" ? "default" : "outline"}
              size="sm"
              onClick={() => setTheme("dark")}
              className="gap-1.5 text-xs"
            >
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Dark · Night sea</span>
            </Button>
            <Button
              type="button"
              variant={theme === "system" ? "default" : "outline"}
              size="sm"
              onClick={() => setTheme("system")}
              className="gap-1.5 text-xs"
            >
              <Laptop className="h-3.5 w-3.5" aria-hidden="true" />
              <span>System</span>
            </Button>
          </div>
        </section>

        <BackgroundModelSettings
          openRouterModels={aiSettings.openRouterModels}
          directModels={aiSettings.directModels}
          hasOpenRouterKey={aiSettings.hasKeyForProvider("openrouter")}
          isLoadingModels={aiSettings.isLoadingModels}
        />

        {/* Encrypted AI API Keys */}
        <section
          aria-label="AI Provider API Keys"
          className="space-y-5 rounded-[6px] border border-border bg-card p-6 sm:p-8"
        >
          <div className="space-y-1">
            <p className="eyebrow flex items-center gap-2">
              <KeyRound className="h-3.5 w-3.5 text-ember-500" aria-hidden="true" />
              Bring your own key
            </p>
            <h2 className="font-serif text-3xl leading-tight">AI Provider API Keys (BYOK)</h2>
            <p className="text-sm text-muted-foreground">
              Stored encrypted with AES-256-GCM in PostgreSQL and decrypted only on the server
              during generation or repair requests.
            </p>
          </div>

          {statusMessage && (
            <div
              role={statusMessage.type === "error" ? "alert" : "status"}
              className={`rounded-[3px] border px-3 py-2 text-xs ${
                statusMessage.type === "error"
                  ? "border-destructive/40 bg-destructive/10 text-destructive"
                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              }`}
            >
              {statusMessage.text}
            </div>
          )}

          <div className="space-y-4">
            {PROVIDER_CARDS.map((provider) => {
              const savedKey = aiSettings.configuredKeys.find((k) => k.provider === provider.id);
              const hasEnv = aiSettings.envProviders.includes(provider.id);
              const isVisible = Boolean(visibleMap[provider.id]);
              const draft = drafts[provider.id] || "";
              const isBusy = busyProvider === provider.id;

              return (
                <div
                  key={provider.id}
                  className={`rounded-[4px] border p-5 ${
                    provider.recommended
                      ? "border-ember-500/50 bg-ember-500/[0.05]"
                      : "border-border bg-background/60"
                  }`}
                >
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-serif text-xl">{provider.label}</span>
                      {provider.recommended && (
                        <Badge variant="ember" className="text-2xs">
                          <span>Recommended</span>
                        </Badge>
                      )}
                    </div>

                    {savedKey ? (
                      <Badge
                        variant="outline"
                        className="gap-1 border-emerald-500/40 bg-emerald-500/10 font-mono text-2xs text-emerald-700 dark:text-emerald-300"
                      >
                        <Check className="h-2.5 w-2.5" aria-hidden="true" />
                        <span>{savedKey.keyHint}</span>
                      </Badge>
                    ) : hasEnv ? (
                      <Badge variant="secondary" className="text-2xs">
                        Env key active
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-2xs text-muted-foreground">
                        Not set
                      </Badge>
                    )}
                  </div>

                  <p className="mb-3 text-xs text-muted-foreground">{provider.description}</p>

                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Input
                        type={isVisible ? "text" : "password"}
                        value={draft}
                        onChange={(e) =>
                          setDrafts((prev) => ({ ...prev, [provider.id]: e.target.value }))
                        }
                        placeholder={
                          savedKey ? `Replace key (${savedKey.keyHint})` : provider.placeholder
                        }
                        aria-label={`${provider.label} API key`}
                        className="pr-9 font-mono text-xs"
                        disabled={isBusy}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setVisibleMap((prev) => ({
                            ...prev,
                            [provider.id]: !prev[provider.id],
                          }))
                        }
                        aria-label={
                          isVisible
                            ? `Hide ${provider.label} API key`
                            : `Show ${provider.label} API key`
                        }
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      >
                        {isVisible ? (
                          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      disabled={isBusy || !draft.trim()}
                      onClick={() => {
                        void handleSaveKey(provider.id);
                      }}
                      className="h-9 px-3 text-xs"
                    >
                      {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Save"}
                    </Button>

                    {savedKey && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={isBusy}
                        aria-label={`Remove ${provider.label} API key`}
                        onClick={() => {
                          void handleRemoveKey(provider.id);
                        }}
                        className="h-9 w-9 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </DashboardShell>
  );
}
