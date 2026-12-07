"use client";

import type { CreateProjectResponse, ProjectSummaryDto } from "@spark/shared";
import { ArrowRight, GitFork, LayoutTemplate, Loader2, Plus, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { AppPageHeader, DashboardShell, EmptyHarbour } from "@/components/dashboard";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { UserSession } from "@/lib/auth";

export interface ProjectsDashboardProps {
  user: UserSession;
  initialProjects: ProjectSummaryDto[];
}

export function ProjectsDashboard({ user, initialProjects }: ProjectsDashboardProps) {
  const router = useRouter();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [projects, setProjects] = useState<ProjectSummaryDto[]>(initialProjects);
  const [searchQuery, setSearchQuery] = useState("");
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [deletingProject, setDeletingProject] = useState<ProjectSummaryDto | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (proj) =>
        proj.name.toLowerCase().includes(q) ||
        proj.slug.toLowerCase().includes(q) ||
        (proj.description ?? "").toLowerCase().includes(q)
    );
  }, [projects, searchQuery]);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreating) return;
    setIsCreating(true);
    setError(null);

    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          name: newName.trim() || undefined,
          description: newDescription.trim() || undefined,
        }),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || "Failed to create project");
      }
      const data = (await res.json()) as CreateProjectResponse;
      setIsCreateOpen(false);
      setNewName("");
      setNewDescription("");
      router.push(data.redirectUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create project");
    } finally {
      setIsCreating(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingProject || isDeleting) return;
    setIsDeleting(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${deletingProject.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || "Failed to delete project");
      }
      setProjects((prev) => prev.filter((item) => item.id !== deletingProject.id));
      setDeletingProject(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete project");
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <DashboardShell
      user={user}
      projectsCount={projects.length}
      onSearchClick={() => searchInputRef.current?.focus()}
    >
      <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-8 sm:py-14">
        <AppPageHeader
          index="02"
          eyebrow={`Logbook · ${projects.length} ${projects.length === 1 ? "voyage" : "voyages"}`}
          title="Your Projects"
          description="Open any application in the studio, start from blank, or remix a curated template."
          actions={
            <>
              <Link
                href="/templates"
                className={buttonVariants({ variant: "outline", className: "gap-1.5" })}
              >
                <LayoutTemplate className="h-4 w-4" aria-hidden="true" />
                <span>Templates</span>
              </Link>
              <Button type="button" onClick={() => setIsCreateOpen(true)} className="gap-1.5">
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>New Project</span>
              </Button>
            </>
          }
        />

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:w-80">
            <label htmlFor="projects-search" className="sr-only">
              Search projects
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              ref={searchInputRef}
              id="projects-search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search your projects..."
              className="h-9 pl-9 text-sm"
            />
          </div>

          <div className="flex items-center gap-3 font-mono text-2xs uppercase tracking-label text-muted-foreground">
            <Link href="/deployments" className="hover:text-foreground hover:underline">
              View Deployments & Domains
            </Link>
            <span aria-hidden="true">·</span>
            <Link href="/settings" className="hover:text-foreground hover:underline">
              API Keys & Settings
            </Link>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-[3px] border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-destructive"
          >
            {error}
          </div>
        )}

        {filteredProjects.length === 0 ? (
          <EmptyHarbour
            className="mt-8"
            title={projects.length === 0 ? "No projects yet" : "No matching projects"}
            description={
              projects.length === 0
                ? "Create your first application workspace from scratch or remix a starter template."
                : "Try clearing your search filter or create a new project."
            }
          >
            <Button type="button" onClick={() => setIsCreateOpen(true)}>
              Create Blank Project
            </Button>
            <Link href="/templates" className={buttonVariants({ variant: "outline" })}>
              Browse Templates
            </Link>
          </EmptyHarbour>
        ) : (
          <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredProjects.map((project, index) => (
              <li
                key={project.id}
                className="group relative flex flex-col justify-between rounded-[4px] border border-border bg-card p-6 transition-[border-color,box-shadow] hover:border-foreground/35 hover:shadow-[0_24px_50px_-32px_rgba(8,14,24,0.55)]"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="eyebrow mb-3">No. {String(index + 1).padStart(2, "0")}</p>
                      <h2 className="truncate font-serif text-2xl leading-tight text-foreground">
                        {project.name}
                      </h2>
                      <p className="truncate font-mono text-2xs text-muted-foreground">
                        {project.slug}
                      </p>
                    </div>
                    {project.forkedFromProjectId && (
                      <Badge variant="secondary" className="shrink-0 gap-1 text-2xs">
                        <GitFork className="h-2.5 w-2.5" aria-hidden="true" />
                        <span>Remix</span>
                      </Badge>
                    )}
                  </div>

                  <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                    {project.description || "Full-stack React, Tailwind CSS, and PGlite workspace."}
                  </p>
                </div>

                <div className="mt-6 flex items-center justify-between gap-2 border-t border-border pt-4">
                  <span className="font-mono text-2xs uppercase tracking-label text-muted-foreground">
                    Updated {new Date(project.updatedAt).toLocaleDateString()}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Delete ${project.name}`}
                      onClick={() => setDeletingProject(project)}
                      className="h-8 w-8 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Link
                      href={`/projects/${project.id}`}
                      className={buttonVariants({ size: "sm", className: "h-8 gap-1.5 text-xs" })}
                    >
                      <span>Open Studio</span>
                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create New Project</DialogTitle>
            <DialogDescription>
              Start a blank React, Tailwind CSS, and PGlite PostgreSQL studio workspace.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateProject} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="new-project-name" className="eyebrow">
                Project Name
              </label>
              <Input
                id="new-project-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Customer Portal"
                disabled={isCreating}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="new-project-desc" className="eyebrow">
                Description (optional)
              </label>
              <Input
                id="new-project-desc"
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Short summary of what you are building"
                disabled={isCreating}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsCreateOpen(false)}
                disabled={isCreating}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isCreating} className="gap-1.5">
                {isCreating && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                <span>Create & Open Studio</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(deletingProject)}
        onOpenChange={(open) => {
          if (!open) setDeletingProject(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete Project</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete{" "}
              <strong className="text-foreground">{deletingProject?.name}</strong>? All snapshots,
              chat history, and live deployments for this project will be removed.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeletingProject(null)}
              disabled={isDeleting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isDeleting}
              onClick={() => {
                void handleConfirmDelete();
              }}
              className="gap-1.5"
            >
              {isDeleting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              <span>Delete Project</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardShell>
  );
}
