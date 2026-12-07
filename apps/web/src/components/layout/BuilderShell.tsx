"use client";

import { Laptop, Moon, Sun } from "lucide-react";
import Link from "next/link";
import type * as React from "react";
import { UserMenu } from "@/components/auth/UserMenu";
import { Logo } from "@/components/brand";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTheme } from "@/hooks/useTheme";
import type { UserSession } from "@/lib/auth";
import { cn } from "@/lib/utils";

export interface BuilderShellProps {
  children: React.ReactNode;
  projectName?: string;
  projectSwitcher?: React.ReactNode;
  projectBadge?: React.ReactNode;
  headerActions?: React.ReactNode;
  branchSwitcher?: React.ReactNode;
  user?: UserSession | null;
  className?: string;
}

export function BuilderShell({
  children,
  projectName = "Untitled App",
  projectSwitcher,
  projectBadge,
  headerActions,
  branchSwitcher,
  user,
  className,
}: BuilderShellProps) {
  const { setTheme, resolvedTheme } = useTheme();

  return (
    <div className={cn("flex min-h-screen flex-col bg-background text-foreground", className)}>
      {/* Studio Top Navigation Bar (z-40 keeps inline header popovers above main workspace stacking contexts) */}
      <header className="relative z-40 flex h-14 items-center justify-between border-b border-border bg-background/90 px-4 backdrop-blur">
        {/* Brand & Project Identity */}
        <div className="flex items-center gap-3">
          <Logo href={user ? "/dashboard" : "/"} className="[&_span>span:first-child]:text-xl" />

          <span className="h-5 w-px bg-foreground/20" aria-hidden="true" />

          {projectSwitcher ?? (
            <Badge variant="outline" className="font-mono text-xs">
              {projectName}
            </Badge>
          )}

          {projectBadge}

          {branchSwitcher}
        </div>

        {/* Right Header Actions & Theme Toggle */}
        <div className="flex items-center gap-2">
          {headerActions}

          {/* Theme Dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Toggle theme">
                {resolvedTheme === "dark" ? (
                  <Moon className="h-4 w-4" />
                ) : (
                  <Sun className="h-4 w-4" />
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => setTheme("light")} className="gap-2">
                <Sun className="h-4 w-4" />
                <span>Paper</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setTheme("dark")} className="gap-2">
                <Moon className="h-4 w-4" />
                <span>Night sea</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setTheme("system")} className="gap-2">
                <Laptop className="h-4 w-4" />
                <span>System</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {user ? (
            <UserMenu user={user} compact />
          ) : user === null ? (
            <Link
              href="/signin"
              className={buttonVariants({
                variant: "outline",
                size: "sm",
                className: "h-8 text-xs",
              })}
            >
              Sign In
            </Link>
          ) : null}
        </div>
      </header>

      {/* Main Studio Workspace Container */}
      <main className="flex-1 overflow-hidden">{children}</main>
    </div>
  );
}
