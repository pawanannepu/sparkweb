"use client";

import {
  ChevronDown,
  FolderKanban,
  Globe,
  KeyRound,
  Laptop,
  Layers,
  LogOut,
  Menu,
  Moon,
  Search,
  Settings,
  SquarePen,
  Sun,
  User as UserIcon,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Logo, LogoMark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTheme } from "@/hooks/useTheme";
import type { UserSession } from "@/lib/auth";
import { hardNavigate } from "@/lib/navigation";
import { cn } from "@/lib/utils";

export interface DashboardShellProps {
  user: UserSession;
  children: React.ReactNode;
  onSearchClick?: () => void;
  projectsCount?: number;
}

export function getDisplayFirstName(user: UserSession): string {
  const raw = user.name?.trim() || user.email.split("@")[0] || "Creator";
  return raw.split(/\s+/)[0] || raw;
}

export function DashboardShell({
  user,
  children,
  onSearchClick,
  projectsCount,
}: DashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { setTheme, resolvedTheme } = useTheme();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);

  const firstName = getDisplayFirstName(user);
  const fullName = user.name?.trim() || user.email.split("@")[0] || "Creator";
  const initials = fullName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  const handleSignOut = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    try {
      await fetch("/api/auth/signout", { method: "POST" });
      hardNavigate("/");
    } finally {
      setIsSigningOut(false);
    }
  };

  const handleSearchAction = () => {
    setMobileNavOpen(false);
    if (onSearchClick) {
      onSearchClick();
      return;
    }
    router.push("/dashboard?focus=search");
  };

  const isActiveRoute = (href: string) => {
    if (href === "/dashboard") {
      return pathname === "/dashboard";
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const navItems = [
    { href: "/dashboard", label: "New", icon: SquarePen },
    { href: "/projects", label: "Projects", icon: FolderKanban, count: projectsCount },
    { href: "/templates", label: "Templates", icon: Layers },
    { href: "/deployments", label: "Deployments", icon: Globe },
    { href: "/settings", label: "AI & Keys", icon: KeyRound },
  ];

  const renderSidebarBody = (onNavigate?: () => void) => (
    <div className="flex h-full flex-col justify-between px-3 py-3.5">
      <div className="space-y-4">
        {/* Top brand + theme control */}
        <div className="flex items-center justify-between px-1.5">
          <Link
            href="/dashboard"
            onClick={onNavigate}
            className="flex items-center gap-2 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <LogoMark className="h-7 w-7" />
            <span className="font-serif text-xl leading-none text-foreground">sparkweb</span>
          </Link>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground hover:text-foreground"
                aria-label="Toggle theme"
              >
                {resolvedTheme === "dark" ? (
                  <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => setTheme("light")} className="gap-2">
                <Sun className="h-3.5 w-3.5" />
                <span>Paper</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setTheme("dark")} className="gap-2">
                <Moon className="h-3.5 w-3.5" />
                <span>Night sea</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setTheme("system")} className="gap-2">
                <Laptop className="h-3.5 w-3.5" />
                <span>System</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Workspace / Account Selector */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex w-full items-center justify-between gap-2 rounded-[3px] border border-foreground/15 bg-background/50 px-2.5 py-2 text-left transition-colors hover:border-foreground/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="flex min-w-0 items-center gap-2">
                {user.image ? (
                  // biome-ignore lint/performance/noImgElement: OAuth provider avatar URL
                  <img
                    src={user.image}
                    alt={fullName}
                    referrerPolicy="no-referrer"
                    className="h-6 w-6 shrink-0 rounded-full object-cover"
                  />
                ) : (
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ember-500 font-mono text-2xs font-semibold text-[#fbf6ee]">
                    {initials || <UserIcon className="h-3.5 w-3.5" aria-hidden="true" />}
                  </span>
                )}
                <span className="truncate text-xs font-semibold text-foreground">
                  {firstName}&apos;s sparkweb
                </span>
              </div>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuLabel className="font-normal">
              <p className="truncate text-xs font-semibold text-foreground">{fullName}</p>
              <p className="truncate text-2xs text-muted-foreground">{user.email}</p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/settings" className="gap-2 text-xs">
                <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Account &amp; API Keys</span>
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/projects" className="gap-2 text-xs">
                <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
                <span>All Projects</span>
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {
                void handleSignOut();
              }}
              disabled={isSigningOut}
              className="gap-2 text-xs text-destructive focus:text-destructive"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isSigningOut ? "Signing out..." : "Sign out"}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Left Side Navigation */}
        <p className="eyebrow px-2.5 pt-2">Chart room</p>
        <nav aria-label="Dashboard navigation" className="space-y-0.5">
          {navItems.slice(0, 1).map((item) => {
            const Icon = item.icon;
            const active = isActiveRoute(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex items-center justify-between gap-2.5 rounded-[3px] px-2.5 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "bg-foreground/[0.07] text-foreground before:absolute before:-left-3 before:top-1.5 before:bottom-1.5 before:w-[3px] before:bg-ember-500"
                    : "text-foreground/65 hover:bg-foreground/[0.04] hover:text-foreground"
                )}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={handleSearchAction}
            className="flex w-full items-center gap-2.5 rounded-[3px] px-2.5 py-2 text-left text-sm text-foreground/65 transition-colors hover:bg-foreground/[0.04] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Search</span>
          </button>

          {navItems.slice(1).map((item) => {
            const Icon = item.icon;
            const active = isActiveRoute(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex items-center justify-between gap-2.5 rounded-[3px] px-2.5 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "bg-foreground/[0.07] text-foreground before:absolute before:-left-3 before:top-1.5 before:bottom-1.5 before:w-[3px] before:bg-ember-500"
                    : "text-foreground/65 hover:bg-foreground/[0.04] hover:text-foreground"
                )}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                {typeof item.count === "number" && (
                  <span className="font-mono text-2xs tabular-nums text-muted-foreground">
                    {item.count}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Sidebar Bottom Card */}
      <div className="space-y-2 pt-4">
        <Link
          href="/settings"
          onClick={onNavigate}
          className="group relative flex items-center justify-between gap-2 overflow-hidden rounded-[4px] bg-tide-800 px-3 py-2.5 text-[#ece4d3] transition-colors hover:bg-tide-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="min-w-0">
            <p className="truncate text-xs font-medium">AI Providers &amp; Keys</p>
            <p className="truncate text-2xs text-[#ece4d3]/65">Manage your API keys</p>
          </div>
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ember-500 text-[#fbf6ee]">
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </Link>

        <div className="flex items-center justify-between gap-2 px-1.5 pt-1">
          <div className="flex min-w-0 items-center gap-2">
            {user.image ? (
              // biome-ignore lint/performance/noImgElement: OAuth provider avatar URL
              <img
                src={user.image}
                alt={fullName}
                referrerPolicy="no-referrer"
                className="h-6 w-6 shrink-0 rounded-full object-cover"
              />
            ) : (
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-foreground/20 font-mono text-2xs text-foreground">
                {initials || <UserIcon className="h-3 w-3" aria-hidden="true" />}
              </span>
            )}
            <span className="truncate text-2xs text-muted-foreground">{user.email}</span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Sign out"
            disabled={isSigningOut}
            onClick={() => {
              void handleSignOut();
            }}
            className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Desktop Left Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-sidebar-border bg-sidebar lg:block">
        <div className="sticky top-0 h-screen">{renderSidebarBody()}</div>
      </aside>

      {/* Mobile Top Header & Drawer */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-background/85 px-4 backdrop-blur lg:hidden">
          <Logo href="/dashboard" />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={mobileNavOpen ? "Close sidebar" : "Open sidebar"}
            onClick={() => setMobileNavOpen((prev) => !prev)}
          >
            {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </Button>
        </header>

        {mobileNavOpen && (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <button
              type="button"
              aria-label="Close navigation backdrop"
              className="fixed inset-0 bg-[#0b0f18]/55 backdrop-blur-[2px]"
              onClick={() => setMobileNavOpen(false)}
            />
            <aside className="relative z-50 h-full w-64 border-r border-sidebar-border bg-sidebar shadow-2xl">
              {renderSidebarBody(() => setMobileNavOpen(false))}
            </aside>
          </div>
        )}

        <main className="flex min-w-0 flex-1 flex-col">{children}</main>
      </div>
    </div>
  );
}
