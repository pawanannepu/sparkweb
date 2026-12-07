"use client";

import {
  ChevronDown,
  FolderKanban,
  Globe,
  LogOut,
  Settings,
  Sparkles,
  User as UserIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
import type { UserSession } from "@/lib/auth";

export interface UserMenuProps {
  user: UserSession;
  compact?: boolean;
}

export function UserMenu({ user, compact = false }: UserMenuProps) {
  const router = useRouter();
  const [isSigningOut, setIsSigningOut] = useState(false);

  const displayName = user.name?.trim() || user.email.split("@")[0] || "Creator";
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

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
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label="Account menu"
          className="h-8 gap-2 px-2 text-xs"
        >
          {user.image ? (
            // biome-ignore lint/performance/noImgElement: OAuth provider avatar URL
            <img
              src={user.image}
              alt={displayName}
              referrerPolicy="no-referrer"
              className="h-5 w-5 rounded-full object-cover"
            />
          ) : (
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/15 text-2xs font-semibold text-primary">
              {initials || <UserIcon className="h-3 w-3" aria-hidden="true" />}
            </span>
          )}
          {!compact && <span className="max-w-[120px] truncate font-medium">{displayName}</span>}
          <ChevronDown className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="font-normal">
          <div className="flex flex-col space-y-0.5">
            <p className="truncate text-xs font-semibold text-foreground">{displayName}</p>
            <p className="truncate text-2xs text-muted-foreground">{user.email}</p>
          </div>
        </DropdownMenuLabel>

        <DropdownMenuSeparator />

        <DropdownMenuItem asChild>
          <Link href="/dashboard" className="gap-2 text-xs">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Dashboard</span>
          </Link>
        </DropdownMenuItem>

        <DropdownMenuItem asChild>
          <Link href="/projects" className="gap-2 text-xs">
            <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Projects Dashboard</span>
          </Link>
        </DropdownMenuItem>

        <DropdownMenuItem asChild>
          <Link href="/studio" className="gap-2 text-xs">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Open Studio</span>
          </Link>
        </DropdownMenuItem>

        <DropdownMenuItem asChild>
          <Link href="/deployments" className="gap-2 text-xs">
            <Globe className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Deployments & Domains</span>
          </Link>
        </DropdownMenuItem>

        <DropdownMenuItem asChild>
          <Link href="/settings" className="gap-2 text-xs">
            <Settings className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Account & API Keys</span>
          </Link>
        </DropdownMenuItem>

        <DropdownMenuSeparator />

        <DropdownMenuItem
          disabled={isSigningOut}
          onSelect={(e) => {
            e.preventDefault();
            void handleSignOut();
          }}
          className="gap-2 text-xs text-destructive focus:text-destructive"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isSigningOut ? "Signing out..." : "Sign Out"}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
