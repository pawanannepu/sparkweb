"use client";

import type {
  AiProvider,
  CreateProjectResponse,
  ProjectSummaryDto,
  RemixTemplateResponse,
  TemplateSummaryDto,
} from "@spark/shared";
import { AI_PROVIDERS, TEMPLATE_CATEGORY_LABELS } from "@spark/shared";
import {
  ArrowRight,
  ChevronDown,
  Cpu,
  FolderKanban,
  GitFork,
  KeyRound,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { CornerMarks, SeaScene } from "@/components/brand";
import { ApiKeysDialog } from "@/components/settings";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAiSettings } from "@/hooks/useAiSettings";
import type { UserSession } from "@/lib/auth";
import { hardNavigate } from "@/lib/navigation";
import { stashPendingPrompt } from "@/lib/pending-prompt";
import { cn } from "@/lib/utils";
import { DashboardShell, getDisplayFirstName } from "./DashboardShell";

export interface DashboardHomeProps {
  user: UserSession;
  initialProjects: ProjectSummaryDto[];
  templates: TemplateSummaryDto[];
}

const PROVIDER_LABELS: Record<AiProvider, string> = {
  openrouter: "OpenRouter",
  anthropic: "Anthropic",
  openai: "OpenAI",
  gemini: "Gemini",
};

type ProviderFilterTab = "all" | AiProvider;
type ShelfTab = "templates" | "projects";

function buildProjectTitleFromPrompt(prompt: string): string {
  const cleaned = prompt.trim().replace(/\s+/g, " ");
  if (cleaned.length <= 48) return cleaned;
  return `${cleaned.slice(0, 45).trimEnd()}...`;
}

export function DashboardHome({ user, initialProjects, templates }: DashboardHomeProps) {
  const router = useRouter();
  const aiSettings = useAiSettings();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [prompt, setPrompt] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [remixingSlug, setRemixingSlug] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [isModelMenuOpen, setIsModelMenuOpen] = useState(false);
  const [modelQuery, setModelQuery] = useState("");
  const [providerTab, setProviderTab] = useState<ProviderFilterTab>("all");
  const [isApiKeysOpen, setIsApiKeysOpen] = useState(false);

  const [shelfTab, setShelfTab] = useState<ShelfTab>("templates");
  const [shelfSearch, setShelfSearch] = useState("");

  const firstName = getDisplayFirstName(user);
  const allLiveModels = useMemo(() => {
    return [...aiSettings.openRouterModels, ...aiSettings.directModels];
  }, [aiSettings.directModels, aiSettings.openRouterModels]);

  const activeModelOption = useMemo(
    () => allLiveModels.find((m) => m.id === aiSettings.selectedModel),
    [aiSettings.selectedModel, allLiveModels]
  );

  const filteredModels = useMemo(() => {
    const q = modelQuery.trim().toLowerCase();
    return allLiveModels
      .filter((model) => {
        if (providerTab !== "all" && model.provider !== providerTab) {
          return false;
        }
        if (!q) return true;
        return model.name.toLowerCase().includes(q) || model.id.toLowerCase().includes(q);
      })
      .slice(0, 80);
  }, [allLiveModels, modelQuery, providerTab]);

  const filteredTemplates = useMemo(() => {
    const q = shelfSearch.trim().toLowerCase();
    if (!q) return templates;
    return templates.filter(
      (tpl) =>
        tpl.name.toLowerCase().includes(q) ||
        (tpl.description ?? "").toLowerCase().includes(q) ||
        tpl.tags.some((tag) => tag.toLowerCase().includes(q))
    );
  }, [shelfSearch, templates]);

  const filteredProjects = useMemo(() => {
    const q = shelfSearch.trim().toLowerCase();
    if (!q) return initialProjects;
    return initialProjects.filter(
      (proj) =>
        proj.name.toLowerCase().includes(q) ||
        proj.slug.toLowerCase().includes(q) ||
        (proj.description ?? "").toLowerCase().includes(q)
    );
  }, [initialProjects, shelfSearch]);

  const handleSubmitPrompt = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || isCreating) return;

    if (!aiSettings.selectedModel.trim()) {
      setActionError("Please select a live AI model before generating your application.");
      setIsModelMenuOpen(true);
      return;
    }

    setIsCreating(true);
    setActionError(null);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          name: buildProjectTitleFromPrompt(trimmed),
          // The description is a short project blurb; the full prompt is handed off below.
          description: trimmed.slice(0, 500),
          // Placeholder until the background model names the project from this prompt
          nameSource: "auto",
        }),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || "Failed to create project");
      }
      const data = (await res.json()) as CreateProjectResponse;
      // Full navigation so the workspace document loads with cross-origin isolation headers
      // The prompt travels via sessionStorage, not the URL, so its length is unbounded.
      stashPendingPrompt(data.project.id, trimmed);
      hardNavigate(`/projects/${data.project.id}?autostart=1`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not start build");
      setIsCreating(false);
    }
  };

  const handleCreateBlankProject = async () => {
    if (isCreating) return;
    setIsCreating(true);
    setActionError(null);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({}),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || "Failed to create blank workspace");
      }
      const data = (await res.json()) as CreateProjectResponse;
      router.push(data.redirectUrl);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not create workspace");
      setIsCreating(false);
    }
  };

  const handleRemixTemplate = async (template: TemplateSummaryDto) => {
    if (remixingSlug || isCreating) return;
    setRemixingSlug(template.slug);
    setActionError(null);
    try {
      const res = await fetch(`/api/templates/${encodeURIComponent(template.slug)}/remix`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({}),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || "Failed to remix template");
      }
      const data = (await res.json()) as RemixTemplateResponse;
      router.push(data.redirectUrl);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not remix template");
      setRemixingSlug(null);
    }
  };

  const handleFocusSearch = () => {
    searchInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    searchInputRef.current?.focus();
  };

  const configuredCount = aiSettings.configuredProviders.length;

  return (
    <DashboardShell
      user={user}
      onSearchClick={handleFocusSearch}
      projectsCount={initialProjects.length}
    >
      <div className="flex flex-1 flex-col gap-5 p-3 sm:p-5">
        {/* Hero Prompt Surface */}
        <section
          aria-label="Build prompt hero"
          className="paper-grain relative isolate z-20 rounded-[6px] border border-border px-4 pb-10 pt-12 sm:px-10 sm:pb-14 sm:pt-16"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[6px]"
          >
            <SeaScene showBirds={false} className="absolute inset-0 [&_svg]:h-full" />
          </div>
          <CornerMarks />

          <div className="relative z-10 mx-auto flex max-w-3xl flex-col items-start text-left">
            {/* Top API Key / Provider Pill */}
            <button
              type="button"
              onClick={() => setIsApiKeysOpen(true)}
              className="mb-6 inline-flex items-center gap-2 rounded-full border border-foreground/20 bg-background/70 px-3 py-1.5 font-mono text-2xs uppercase tracking-label text-foreground/80 backdrop-blur transition-colors hover:border-foreground/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-ember-500 text-[#fbf6ee]">
                <KeyRound className="h-3 w-3" aria-hidden="true" />
              </span>
              <span>
                {configuredCount > 0
                  ? `${aiSettings.configuredProviders.map((p) => PROVIDER_LABELS[p]).join(", ")} connected`
                  : "Connect your AI provider keys"}
              </span>
              <ArrowRight className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
            </button>

            <p className="eyebrow mb-3">
              <span className="text-ember-600 dark:text-ember-400">01</span> · New voyage
            </p>
            <h1 className="mb-20 text-balance font-serif text-5xl text-foreground sm:mb-36 sm:text-6xl">
              What&apos;s the vision, {firstName}?
            </h1>

            {/* Centered Glassy Composer */}
            <form
              onSubmit={(e) => {
                void handleSubmitPrompt(e);
              }}
              className="relative w-full rounded-[4px] border border-foreground/20 bg-card p-3.5 text-left shadow-[0_30px_70px_-30px_rgba(5,10,20,0.75)]"
            >
              <label htmlFor="dashboard-prompt-input" className="sr-only">
                Describe the application you want to build
              </label>
              <Textarea
                id="dashboard-prompt-input"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void handleSubmitPrompt();
                  }
                }}
                placeholder="Ask sparkweb to create an application..."
                rows={3}
                autoGrow
                disabled={isCreating}
                className="min-h-[84px] max-h-[45vh] resize-none border-0 bg-transparent px-2 py-1 font-serif text-xl leading-snug text-foreground shadow-none placeholder:text-foreground/35 focus-visible:border-0 focus-visible:ring-0"
              />

              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => {
                      void handleCreateBlankProject();
                    }}
                    disabled={isCreating}
                    aria-label="Create blank project"
                    title="Create blank project"
                    className="h-8 w-8 rounded-full border border-foreground/20 text-foreground/80 hover:border-foreground/50 hover:text-foreground"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </Button>

                  {/* Live Model Selector */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setIsModelMenuOpen((prev) => !prev)}
                      aria-expanded={isModelMenuOpen}
                      aria-label="Select AI model"
                      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-foreground/20 px-3 text-xs font-medium text-foreground transition hover:border-foreground/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Cpu className="h-3.5 w-3.5 text-ember-500" aria-hidden="true" />
                      <span className="max-w-[170px] truncate">
                        {activeModelOption?.name ||
                          aiSettings.selectedModel ||
                          (aiSettings.isLoadingModels ? "Loading models..." : "Select model")}
                      </span>
                      <ChevronDown className="h-3 w-3 opacity-60" aria-hidden="true" />
                    </button>

                    {isModelMenuOpen && (
                      <div
                        role="dialog"
                        aria-label="Select live AI model"
                        className="absolute left-0 top-10 z-50 w-80 rounded-[4px] border border-border bg-popover p-3 text-popover-foreground shadow-[0_24px_60px_-20px_rgba(5,10,20,0.5)]"
                      >
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <span className="eyebrow">Live Models</span>
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                void aiSettings.refreshAllModels(
                                  providerTab === "all" ? undefined : providerTab
                                );
                              }}
                              disabled={aiSettings.isLoadingModels}
                              className="h-6 gap-1 px-2 text-2xs"
                            >
                              <RefreshCw
                                className={cn(
                                  "h-3 w-3",
                                  aiSettings.isLoadingModels && "animate-spin"
                                )}
                              />
                              <span>Refresh</span>
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => setIsApiKeysOpen(true)}
                              className="h-6 px-2 text-2xs text-ember-500"
                            >
                              Keys
                            </Button>
                          </div>
                        </div>

                        <Input
                          value={modelQuery}
                          onChange={(e) => setModelQuery(e.target.value)}
                          placeholder="Search models..."
                          aria-label="Filter AI models"
                          className="mb-2 h-8 text-xs"
                        />

                        <div className="mb-2 flex flex-wrap gap-1">
                          <button
                            type="button"
                            onClick={() => setProviderTab("all")}
                            className={cn(
                              "rounded-full px-2 py-0.5 text-2xs font-medium",
                              providerTab === "all"
                                ? "bg-primary text-primary-foreground"
                                : "border border-border text-muted-foreground hover:text-foreground"
                            )}
                          >
                            All
                          </button>
                          {AI_PROVIDERS.map((prov) => (
                            <button
                              key={prov}
                              type="button"
                              onClick={() => {
                                setProviderTab(prov);
                                void aiSettings.refreshAllModels(prov);
                              }}
                              className={cn(
                                "rounded-full px-2 py-0.5 text-2xs font-medium",
                                providerTab === prov
                                  ? "bg-primary text-primary-foreground"
                                  : "bg-muted text-muted-foreground hover:text-foreground"
                              )}
                            >
                              {PROVIDER_LABELS[prov]}
                            </button>
                          ))}
                        </div>

                        <div className="max-h-52 space-y-1 overflow-y-auto pr-1">
                          {filteredModels.length === 0 ? (
                            <div className="py-5 text-center text-xs text-muted-foreground">
                              {configuredCount === 0
                                ? "Add an API key in AI & Keys to load live models."
                                : aiSettings.isLoadingModels
                                  ? "Fetching live models..."
                                  : "No matching models."}
                            </div>
                          ) : (
                            filteredModels.map((model) => {
                              const selected = model.id === aiSettings.selectedModel;
                              return (
                                <button
                                  key={`${model.provider}:${model.id}`}
                                  type="button"
                                  onClick={() => {
                                    aiSettings.setSelectedModel(model.id);
                                    setIsModelMenuOpen(false);
                                    setActionError(null);
                                  }}
                                  className={cn(
                                    "flex w-full items-center justify-between gap-2 rounded-[3px] px-2.5 py-1.5 text-left text-xs transition-colors",
                                    selected
                                      ? "bg-accent font-semibold text-foreground"
                                      : "hover:bg-accent/60"
                                  )}
                                >
                                  <span className="min-w-0 truncate">{model.name}</span>
                                  <Badge
                                    variant={model.tier === "free" ? "secondary" : "outline"}
                                    className="shrink-0 text-2xs"
                                  >
                                    {model.tier === "free"
                                      ? "Free"
                                      : PROVIDER_LABELS[model.provider]}
                                  </Badge>
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <Button
                  type="submit"
                  size="sm"
                  disabled={isCreating || !prompt.trim()}
                  variant="ember"
                  className="h-9 gap-1.5 px-5 text-xs font-semibold"
                >
                  {isCreating ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{isCreating ? "Creating..." : "Build"}</span>
                </Button>
              </div>
            </form>

            {actionError && (
              <p
                role="alert"
                className="mt-3 rounded-[3px] border border-destructive/40 bg-card px-3 py-1.5 text-xs text-destructive"
              >
                {actionError}
              </p>
            )}

            {/* Real Action Shortcuts below prompt */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  void handleCreateBlankProject();
                }}
                disabled={isCreating}
                className="h-8 gap-1.5 rounded-full border border-[#ece4d3]/25 bg-[#07141d]/40 px-3.5 text-xs text-[#ece4d3] backdrop-blur hover:border-[#ece4d3]/60 hover:bg-[#07141d]/60"
              >
                <Plus className="h-3.5 w-3.5 text-ember-400" aria-hidden="true" />
                <span>Create blank app</span>
              </Button>
              <Link
                href="/templates"
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#ece4d3]/25 bg-[#07141d]/40 px-3.5 text-xs font-medium text-[#ece4d3] backdrop-blur transition hover:border-[#ece4d3]/60"
              >
                <Layers className="h-3.5 w-3.5 text-ember-300" aria-hidden="true" />
                <span>Browse templates</span>
              </Link>
              <button
                type="button"
                onClick={() => setIsApiKeysOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#ece4d3]/25 bg-[#07141d]/40 px-3.5 text-xs font-medium text-[#ece4d3] backdrop-blur transition hover:border-[#ece4d3]/60"
              >
                <KeyRound className="h-3.5 w-3.5 text-ember-300" aria-hidden="true" />
                <span>Configure AI keys</span>
              </button>
            </div>
          </div>
        </section>

        {/* Bottom Discovery & Workspace Strip */}
        <section
          aria-label="Workspace templates and recent projects"
          className="rounded-[6px] border border-border bg-card/60 p-4 sm:p-6"
        >
          <div className="flex flex-col gap-3 border-b border-border/60 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-56">
                <label htmlFor="dashboard-shelf-search" className="sr-only">
                  Search templates and projects
                </label>
                <Search
                  className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  ref={searchInputRef}
                  id="dashboard-shelf-search"
                  value={shelfSearch}
                  onChange={(e) => setShelfSearch(e.target.value)}
                  placeholder="Search..."
                  className="h-8 pl-8 text-xs"
                />
              </div>

              <div className="inline-flex rounded-[4px] border border-border bg-muted/50 p-0.5">
                <button
                  type="button"
                  onClick={() => setShelfTab("templates")}
                  className={cn(
                    "rounded-[3px] px-3 py-1 text-xs font-medium transition-colors",
                    shelfTab === "templates"
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Sparkweb templates
                </button>
                <button
                  type="button"
                  onClick={() => setShelfTab("projects")}
                  className={cn(
                    "rounded-[3px] px-3 py-1 text-xs font-medium transition-colors",
                    shelfTab === "projects"
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Your projects ({initialProjects.length})
                </button>
              </div>
            </div>

            <Link
              href={shelfTab === "templates" ? "/templates" : "/projects"}
              className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              <span>Browse all</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {shelfTab === "templates" ? (
            filteredTemplates.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                No templates match your search.
              </div>
            ) : (
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filteredTemplates.map((tpl) => {
                  const busy = remixingSlug === tpl.slug;
                  return (
                    <div
                      key={tpl.id}
                      className="group flex flex-col justify-between rounded-[4px] border border-border bg-background/70 p-5 transition hover:border-foreground/40"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="outline" className="text-2xs">
                            {TEMPLATE_CATEGORY_LABELS[tpl.category]}
                          </Badge>
                          <span className="font-mono text-2xs uppercase tracking-label text-muted-foreground">
                            {tpl.remixCount} remixes
                          </span>
                        </div>
                        <h2 className="font-serif text-2xl leading-tight text-foreground">
                          {tpl.name}
                        </h2>
                        <p className="line-clamp-2 text-xs text-muted-foreground">
                          {tpl.description}
                        </p>
                      </div>
                      <div className="mt-4 flex items-center justify-between gap-2 pt-2">
                        <Link
                          href={`/preview/templates/${tpl.slug}`}
                          target="_blank"
                          className="text-xs text-muted-foreground hover:text-foreground hover:underline"
                        >
                          Live preview
                        </Link>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={remixingSlug !== null}
                          onClick={() => {
                            void handleRemixTemplate(tpl);
                          }}
                          className="h-7 gap-1.5 text-xs"
                        >
                          {busy ? (
                            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <GitFork className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span>{busy ? "Remixing..." : "Remix"}</span>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : filteredProjects.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
              <FolderKanban className="h-7 w-7 text-muted-foreground" aria-hidden="true" />
              <p className="text-xs text-muted-foreground">
                {initialProjects.length === 0
                  ? "No projects yet. Describe your app above to create your first project."
                  : "No projects match your search."}
              </p>
            </div>
          ) : (
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredProjects.map((project) => (
                <Link
                  key={project.id}
                  href={`/projects/${project.id}`}
                  className="group flex flex-col justify-between rounded-[4px] border border-border bg-background/70 p-5 transition hover:border-foreground/40"
                >
                  <div className="space-y-1.5">
                    <h2 className="truncate font-serif text-2xl leading-tight text-foreground">
                      {project.name}
                    </h2>
                    <p className="line-clamp-2 text-xs text-muted-foreground">
                      {project.description || "Open workspace in studio."}
                    </p>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-border pt-3 font-mono text-2xs uppercase tracking-label text-muted-foreground">
                    <span>Updated {new Date(project.updatedAt).toLocaleDateString()}</span>
                    <span className="inline-flex items-center gap-1 font-medium text-foreground">
                      Open <ArrowRight className="h-3 w-3" />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      <ApiKeysDialog
        open={isApiKeysOpen}
        onOpenChange={setIsApiKeysOpen}
        configuredKeys={aiSettings.configuredKeys}
        envProviders={aiSettings.envProviders}
        onSaveKey={aiSettings.saveApiKey}
        onRemoveKey={aiSettings.removeApiKey}
      />
    </DashboardShell>
  );
}
