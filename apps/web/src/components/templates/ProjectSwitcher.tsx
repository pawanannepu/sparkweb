"use client";

import type { CreateProjectResponse, ListProjectsResponse, ProjectSummaryDto } from "@spark/shared";
import {
  Check,
  ChevronDown,
  FolderKanban,
  LayoutGrid,
  LayoutTemplate,
  Loader2,
  Plus,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export interface ProjectSwitcherProps {
  currentProjectId: string;
  currentProjectName: string;
  onNavigate?: (url: string) => void;
}

export function ProjectSwitcher({
  currentProjectId,
  currentProjectName,
  onNavigate,
}: ProjectSwitcherProps) {
  const [open, setOpen] = useState(false);
  const [projects, setProjects] = useState<ProjectSummaryDto[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const navigateTo = (url: string) => {
    if (onNavigate) {
      onNavigate(url);
      return;
    }
    window.location.assign(url);
  };

  const loadProjects = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/projects?limit=24");
      if (!res.ok) {
        throw new Error("Could not load projects");
      }
      const data = (await res.json()) as ListProjectsResponse;
      if (Array.isArray(data.projects)) {
        setProjects(data.projects);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load projects");
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen) {
      void loadProjects();
    }
  };

  const handleCreateBlank = async () => {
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
        body: JSON.stringify({}),
      });
      if (!res.ok) {
        throw new Error("Failed to create blank project");
      }
      const data = (await res.json()) as CreateProjectResponse;
      setOpen(false);
      navigateTo(data.redirectUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create blank project");
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <DropdownMenu open={open} onOpenChange={handleOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label="Switch project"
          className="h-8 max-w-[220px] gap-1.5 bg-muted/40 font-mono text-xs"
        >
          <FolderKanban className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="truncate">{currentProjectName}</span>
          <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">
          Your Projects
        </DropdownMenuLabel>

        {isLoading ? (
          <div className="flex items-center gap-2 px-2 py-3 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            <span>Loading projects...</span>
          </div>
        ) : error ? (
          <p className="px-2 py-2 text-xs text-destructive">{error}</p>
        ) : projects.length === 0 ? (
          <p className="px-2 py-2 text-xs text-muted-foreground">No saved projects yet.</p>
        ) : (
          <div className="max-h-56 overflow-y-auto">
            {projects.map((proj) => {
              const targetHref = `/projects/${proj.id}`;
              const isCurrent = proj.id === currentProjectId;
              return (
                <DropdownMenuItem key={proj.id} asChild>
                  <Link
                    href={targetHref}
                    className={cn(
                      "flex items-center justify-between gap-2 text-xs",
                      isCurrent && "bg-accent font-medium"
                    )}
                  >
                    <span className="truncate">{proj.name}</span>
                    {isCurrent && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                  </Link>
                </DropdownMenuItem>
              );
            })}
          </div>
        )}

        <DropdownMenuSeparator />

        <DropdownMenuItem
          disabled={isCreating}
          onSelect={(e) => {
            e.preventDefault();
            void handleCreateBlank();
          }}
          className="gap-2 text-xs"
        >
          {isCreating ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>New Blank Project</span>
        </DropdownMenuItem>

        <DropdownMenuItem asChild>
          <Link href="/templates" className="gap-2 text-xs">
            <LayoutTemplate className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Browse Templates</span>
          </Link>
        </DropdownMenuItem>

        <DropdownMenuItem asChild>
          <Link href="/projects" className="gap-2 text-xs">
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
            <span>All Projects</span>
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
