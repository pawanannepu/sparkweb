"use client";

import type { DeviceMode } from "@spark/shared";
import {
  ExternalLink,
  History,
  Monitor,
  MousePointerClick,
  RotateCw,
  Smartphone,
  Tablet,
} from "lucide-react";
import * as React from "react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export interface PreviewToolbarProps {
  activeDevice: DeviceMode;
  onDeviceChange: (device: DeviceMode) => void;
  onReload: () => void;
  currentPath?: string;
  onNavigate?: (path: string) => void;
  isConnected?: boolean;
  /** Showing the saved static build instead of the live sandbox. */
  isInstantPreview?: boolean;
  /** The preview reported a runtime or build error. */
  hasPreviewError?: boolean;
  /**
   * Absolute URL of the app currently on screen at the current route, for "Open in new
   * tab". Null while nothing is running yet (the button is then disabled).
   */
  externalUrl?: string | null;
  isInspectMode?: boolean;
  onToggleInspect?: () => void;
  branchSwitcher?: React.ReactNode;
  isHistoryOpen?: boolean;
  onToggleHistory?: () => void;
}

export function PreviewToolbar({
  activeDevice,
  onDeviceChange,
  onReload,
  currentPath = "/",
  onNavigate,
  isConnected = false,
  isInstantPreview = false,
  hasPreviewError = false,
  externalUrl = null,
  isInspectMode = false,
  onToggleInspect,
  branchSwitcher,
  isHistoryOpen = false,
  onToggleHistory,
}: PreviewToolbarProps) {
  const [inputPath, setInputPath] = useState(currentPath);

  React.useEffect(() => {
    setInputPath(currentPath);
  }, [currentPath]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      onNavigate?.(inputPath);
    } else if (e.key === "Escape") {
      setInputPath(currentPath);
      e.currentTarget.blur();
    }
  };

  const handleOpenExternal = () => {
    if (!externalUrl) return;
    window.open(externalUrl, "_blank", "noopener,noreferrer");
  };

  const status = hasPreviewError
    ? {
        dot: "bg-rose-500 shadow-sm shadow-rose-500/50",
        label: "Preview error",
        title: "The preview reported an error",
      }
    : isInstantPreview
      ? {
          dot: "bg-sky-500 shadow-sm shadow-sky-500/50",
          label: "Instant preview",
          title: "Instant preview of the last saved version. Editing starts the live sandbox.",
        }
      : isConnected
        ? {
            dot: "bg-emerald-500 shadow-sm shadow-emerald-500/50",
            label: "Connected",
            title: "Live sandbox connected",
          }
        : {
            dot: "animate-pulse bg-amber-500",
            label: "Connecting",
            title: "Starting the live sandbox…",
          };

  return (
    <TooltipProvider delayDuration={300}>
      <header className="flex h-11 items-center justify-between gap-2 border-b border-border bg-card/60 px-3 py-1.5 backdrop-blur">
        {/* Device Mode Switcher */}
        <div className="flex items-center gap-1">
          {branchSwitcher && <div className="mr-1">{branchSwitcher}</div>}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant={activeDevice === "desktop" ? "secondary" : "ghost"}
                size="icon"
                className="h-7 w-7"
                onClick={() => onDeviceChange("desktop")}
                aria-label="Desktop viewport"
              >
                <Monitor className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Desktop (100%)</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant={activeDevice === "tablet" ? "secondary" : "ghost"}
                size="icon"
                className="h-7 w-7"
                onClick={() => onDeviceChange("tablet")}
                aria-label="Tablet viewport"
              >
                <Tablet className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Tablet (768 × 1024)</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant={activeDevice === "mobile" ? "secondary" : "ghost"}
                size="icon"
                className="h-7 w-7"
                onClick={() => onDeviceChange("mobile")}
                aria-label="Mobile viewport"
              >
                <Smartphone className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Mobile (375 × 667)</TooltipContent>
          </Tooltip>
        </div>

        {/* Address Path Bar */}
        <div className="flex max-w-sm flex-1 items-center gap-1.5">
          <div
            role="status"
            className={`h-2 w-2 shrink-0 rounded-full transition-colors ${status.dot}`}
            title={status.title}
            aria-label={status.label}
          />
          <Input
            value={inputPath}
            onChange={(e) => setInputPath(e.target.value)}
            onKeyDown={handleKeyDown}
            onBlur={() => setInputPath(currentPath)}
            placeholder="/"
            className="h-7 text-xs font-mono bg-background/50 focus-visible:bg-background"
            aria-label="Preview address bar"
          />
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-1">
          {/* Version History Toggle (AC-4, AC-5) */}
          {onToggleHistory && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant={isHistoryOpen ? "secondary" : "ghost"}
                  size="icon"
                  className={cn(
                    "h-7 w-7 transition-colors",
                    isHistoryOpen && "bg-primary text-primary-foreground hover:bg-primary/90"
                  )}
                  onClick={onToggleHistory}
                  aria-label={isHistoryOpen ? "Close version history" : "Open version history"}
                  aria-pressed={isHistoryOpen}
                >
                  <History className="h-3.5 w-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Version history & snapshots</TooltipContent>
            </Tooltip>
          )}

          {/* Canvas Inspector Toggle (AC-1) */}
          {onToggleInspect && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant={isInspectMode ? "secondary" : "ghost"}
                  size="icon"
                  className={cn(
                    "h-7 w-7 transition-colors",
                    isInspectMode && "bg-ember-600 text-white hover:bg-ember-500 hover:text-white"
                  )}
                  onClick={onToggleInspect}
                  aria-label={
                    isInspectMode ? "Exit canvas inspect mode" : "Enable canvas inspect mode"
                  }
                  aria-pressed={isInspectMode}
                >
                  <MousePointerClick className="h-3.5 w-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                {isInspectMode ? "Exit inspect mode" : "Inspect canvas element"}
              </TooltipContent>
            </Tooltip>
          )}

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={onReload}
                aria-label="Reload preview"
              >
                <RotateCw className="h-3.5 w-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Reload preview</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              {/* A span keeps the tooltip working while the button is disabled. */}
              <span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  onClick={handleOpenExternal}
                  disabled={!externalUrl}
                  aria-label="Open in new window"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>
              {externalUrl ? "Open in new tab" : "Available once the preview is running"}
            </TooltipContent>
          </Tooltip>
        </div>
      </header>
    </TooltipProvider>
  );
}
