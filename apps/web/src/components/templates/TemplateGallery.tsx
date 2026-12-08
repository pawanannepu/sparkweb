"use client";

import type {
  CreateProjectResponse,
  RemixTemplateResponse,
  TemplateCategory,
  TemplateSummaryDto,
} from "@spark/shared";
import { TEMPLATE_CATEGORIES, TEMPLATE_CATEGORY_LABELS } from "@spark/shared";
import { Eye, GitFork, Loader2, Plus, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppPageHeader, DashboardShell } from "@/components/dashboard";
import { SiteFooter } from "@/components/marketing/SiteFooter";
import { SiteHeader } from "@/components/marketing/SiteHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { UserSession } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { TemplateCover } from "./TemplateCover";
import { TemplatePreviewModal } from "./TemplatePreviewModal";

export interface TemplateGalleryProps {
  initialTemplates: TemplateSummaryDto[];
  user?: UserSession | null;
}

export function TemplateGallery({ initialTemplates, user = null }: TemplateGalleryProps) {
  const router = useRouter();
  const [templates, setTemplates] = useState<TemplateSummaryDto[]>(initialTemplates);
  const [selectedCategory, setSelectedCategory] = useState<TemplateCategory | "all">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [previewTemplate, setPreviewTemplate] = useState<TemplateSummaryDto | null>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [launchLiveOnOpen, setLaunchLiveOnOpen] = useState(false);
  const [pendingSlug, setPendingSlug] = useState<string | null>(null);
  const [isCreatingBlank, setIsCreatingBlank] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const inFlightRemixKeyRef = useRef<Map<string, string>>(new Map());
  const blankIdempotencyKeyRef = useRef<string | null>(null);

  const availableCategories = useMemo(
    () =>
      TEMPLATE_CATEGORIES.filter((category) => templates.some((tpl) => tpl.category === category)),
    [templates]
  );

  const filteredTemplates = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return templates.filter((tpl) => {
      if (selectedCategory !== "all" && tpl.category !== selectedCategory) {
        return false;
      }
      if (!query) return true;
      return (
        tpl.name.toLowerCase().includes(query) ||
        (tpl.description ?? "").toLowerCase().includes(query) ||
        tpl.tags.some((tag) => tag.toLowerCase().includes(query))
      );
    });
  }, [searchQuery, selectedCategory, templates]);

  const handleRemix = async (template: TemplateSummaryDto) => {
    if (pendingSlug || isCreatingBlank) return;
    setActionError(null);
    setPendingSlug(template.slug);

    const existingKey = inFlightRemixKeyRef.current.get(template.slug);
    const idempotencyKey = existingKey ?? crypto.randomUUID();
    inFlightRemixKeyRef.current.set(template.slug, idempotencyKey);

    try {
      const res = await fetch(`/api/templates/${encodeURIComponent(template.slug)}/remix`, {
        method: "POST",
        headers: {
          "Idempotency-Key": idempotencyKey,
        },
      });

      if (res.status === 401) {
        router.push("/signin?next=/templates");
        return;
      }

      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || "Failed to remix template");
      }

      const data = (await res.json()) as RemixTemplateResponse;
      inFlightRemixKeyRef.current.delete(template.slug);
      setTemplates((prev) =>
        prev.map((item) =>
          item.slug === template.slug ? { ...item, remixCount: item.remixCount + 1 } : item
        )
      );
      setIsPreviewOpen(false);
      router.push(data.redirectUrl);
    } catch (err) {
      inFlightRemixKeyRef.current.delete(template.slug);
      setActionError(err instanceof Error ? err.message : "Could not remix template");
    } finally {
      setPendingSlug(null);
    }
  };

  const handleStartBlank = async () => {
    if (isCreatingBlank || pendingSlug) return;
    setActionError(null);
    setIsCreatingBlank(true);

    const idempotencyKey = blankIdempotencyKeyRef.current ?? crypto.randomUUID();
    blankIdempotencyKeyRef.current = idempotencyKey;

    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({}),
      });

      if (res.status === 401) {
        router.push("/signin?next=/templates");
        return;
      }

      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || "Failed to create blank project");
      }

      const data = (await res.json()) as CreateProjectResponse;
      blankIdempotencyKeyRef.current = null;
      router.push(data.redirectUrl);
    } catch (err) {
      blankIdempotencyKeyRef.current = null;
      setActionError(err instanceof Error ? err.message : "Could not create blank project");
    } finally {
      setIsCreatingBlank(false);
    }
  };

  // `/templates?preview=<slug>&live=1` reopens a template's live sandbox after the full page
  // load that makes the gallery cross-origin isolated (see TemplatePreviewModal).
  const initialTemplatesRef = useRef(initialTemplates);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requested = params.get("preview");
    if (!requested) return;
    const match = initialTemplatesRef.current.find((tpl) => tpl.slug === requested);
    window.history.replaceState(window.history.state, "", window.location.pathname);
    if (!match) return;
    setPreviewTemplate(match);
    setLaunchLiveOnOpen(params.get("live") === "1");
    setIsPreviewOpen(true);
  }, []);

  const handlePreviewOpenChange = (open: boolean) => {
    setIsPreviewOpen(open);
    if (!open) setLaunchLiveOnOpen(false);
  };

  const handleTemplateUpdated = (updated: Partial<TemplateSummaryDto> & { slug: string }) => {
    setTemplates((prev) =>
      prev.map((item) => (item.slug === updated.slug ? { ...item, ...updated } : item))
    );
    setPreviewTemplate((prev) =>
      prev && prev.slug === updated.slug ? { ...prev, ...updated } : prev
    );
  };

  const content = (
    <>
      <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-8 sm:py-14">
        <AppPageHeader
          index="03"
          eyebrow="The harbour · curated starters"
          title={
            <>
              Start from a <em className="italic text-foreground/80">working application</em>
            </>
          }
          description="Preview any starter interactively in your browser, duplicate it into your workspace with one click, and customize everything by chat or direct visual editing."
        />

        <section
          aria-label="Template filters"
          className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <fieldset
            className="flex flex-wrap items-center gap-2 border-0 p-0 m-0"
            aria-label="Category"
          >
            <button
              type="button"
              onClick={() => setSelectedCategory("all")}
              aria-pressed={selectedCategory === "all"}
              className={cn(
                "min-h-[34px] rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                selectedCategory === "all"
                  ? "border-foreground bg-foreground text-background"
                  : "border-foreground/20 text-foreground/70 hover:border-foreground/50 hover:text-foreground"
              )}
            >
              All Templates
            </button>
            {availableCategories.map((category) => (
              <button
                key={category}
                type="button"
                onClick={() => setSelectedCategory(category)}
                aria-pressed={selectedCategory === category}
                className={cn(
                  "min-h-[34px] rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  selectedCategory === category
                    ? "border-foreground bg-foreground text-background"
                    : "border-foreground/20 text-foreground/70 hover:border-foreground/50 hover:text-foreground"
                )}
              >
                {TEMPLATE_CATEGORY_LABELS[category]}
              </button>
            ))}
          </fieldset>

          <div className="relative w-full sm:w-72">
            <label htmlFor="template-search" className="sr-only">
              Search templates
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="template-search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search templates or tags..."
              className="h-9 pl-9 pr-8 text-sm"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </section>

        {actionError && (
          <div
            role="alert"
            className="mt-5 flex items-center justify-between gap-3 rounded-[3px] border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          >
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              aria-label="Dismiss error"
              className="rounded p-1 hover:bg-destructive/15"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        <section aria-label="Template catalog" className="mt-6">
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <li className="flex flex-col justify-between rounded-[4px] border border-dashed border-foreground/30 p-6 transition-colors hover:border-foreground/60">
              <div>
                <div className="flex items-center justify-between">
                  <Badge variant="outline" className="text-2xs">
                    Blank Workspace
                  </Badge>
                </div>
                <h2 className="mt-4 font-serif text-2xl leading-tight text-foreground">
                  Blank Starter
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                  Start from a clean React, Tailwind CSS, and client side PGlite shell ready for
                  prompt generation.
                </p>
              </div>
              <div className="mt-5">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isCreatingBlank || pendingSlug !== null}
                  onClick={() => {
                    void handleStartBlank();
                  }}
                  className="w-full gap-1.5"
                >
                  {isCreatingBlank ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Creating Workspace...</span>
                    </>
                  ) : (
                    <>
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      <span>Start from Blank</span>
                    </>
                  )}
                </Button>
              </div>
            </li>

            {filteredTemplates.map((template, index) => {
              const isCurrentPending = pendingSlug === template.slug;
              return (
                <li
                  key={template.id}
                  className="group flex flex-col justify-between overflow-hidden rounded-[4px] border border-border bg-card transition-[border-color,box-shadow] hover:border-foreground/35 hover:shadow-[0_24px_50px_-32px_rgba(8,14,24,0.55)]"
                >
                  <TemplateCover slug={template.slug} name={template.name} index={index} />
                  <div className="px-5 pt-5">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="outline" className="text-2xs">
                        {TEMPLATE_CATEGORY_LABELS[template.category]}
                      </Badge>
                      <span className="inline-flex items-center gap-1 font-mono text-xs text-muted-foreground">
                        <GitFork className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{template.remixCount}</span>
                      </span>
                    </div>

                    <h2 className="mt-3 font-serif text-2xl leading-tight text-foreground">
                      {template.name}
                    </h2>
                    <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-muted-foreground">
                      {template.description}
                    </p>

                    {template.tags.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {template.tags.slice(0, 4).map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full border border-border px-2 py-0.5 font-mono text-2xs text-muted-foreground"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="mt-5 flex items-center gap-2 px-5 pb-5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setPreviewTemplate(template);
                        setIsPreviewOpen(true);
                      }}
                      className="flex-1 gap-1.5"
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Preview</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={pendingSlug !== null || isCreatingBlank}
                      onClick={() => {
                        void handleRemix(template);
                      }}
                      className="flex-1 gap-1.5"
                    >
                      {isCurrentPending ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          <span>Remixing...</span>
                        </>
                      ) : (
                        <>
                          <GitFork className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Use Template</span>
                        </>
                      )}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>

          {filteredTemplates.length === 0 && (
            <div className="mt-8 flex flex-col items-center justify-center gap-3 rounded-[6px] border border-border bg-card/60 p-10 text-center">
              <p className="font-serif text-2xl text-foreground">
                No templates match your current filter.
              </p>
              <p className="text-xs text-muted-foreground">
                Clear the search filters or start directly from a blank starter workspace.
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSelectedCategory("all");
                    setSearchQuery("");
                  }}
                >
                  Clear filters
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={isCreatingBlank}
                  onClick={() => {
                    void handleStartBlank();
                  }}
                >
                  Start from Blank
                </Button>
              </div>
            </div>
          )}
        </section>
      </div>

      <TemplatePreviewModal
        template={previewTemplate}
        open={isPreviewOpen}
        onOpenChange={handlePreviewOpenChange}
        isRemixing={pendingSlug !== null}
        onRemix={(tpl) => {
          void handleRemix(tpl);
        }}
        onTemplateUpdated={handleTemplateUpdated}
        launchLiveOnOpen={launchLiveOnOpen}
      />
    </>
  );

  if (user) {
    return <DashboardShell user={user}>{content}</DashboardShell>;
  }

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <SiteHeader user={null} />
      <main className="flex flex-1 flex-col">{content}</main>
      <SiteFooter />
    </div>
  );
}
