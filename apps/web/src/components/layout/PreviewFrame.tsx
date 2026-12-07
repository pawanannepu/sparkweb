"use client";

import type { DeviceMode } from "@spark/shared";
import type * as React from "react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export interface PreviewFrameProps {
  src: string;
  device: DeviceMode;
  iframeRef?: React.RefObject<HTMLIFrameElement | null>;
  isDragging?: boolean;
  className?: string;
  onLoad?: () => void;
  title?: string;
}

const DEVICE_DIMENSIONS: Record<DeviceMode, { width: number; height: number; isFluid?: boolean }> =
  {
    desktop: { width: 0, height: 0, isFluid: true },
    tablet: { width: 768, height: 1024 },
    mobile: { width: 375, height: 667 },
  };

/** Gap kept between the device frame and the canvas edge, in CSS pixels per side. */
const FRAME_GUTTER = 16;

/**
 * Largest scale (never above 1) at which a device frame fits the available area in both
 * dimensions, so a tall tablet frame is never cut off at the top or bottom.
 */
export function fitDeviceScale(
  available: { width: number; height: number },
  target: { width: number; height: number }
): number {
  if (target.width <= 0 || target.height <= 0) return 1;
  if (available.width <= 0 || available.height <= 0) return 1;
  return Math.min(1, available.width / target.width, available.height / target.height);
}

export function PreviewFrame({
  src,
  device,
  iframeRef,
  isDragging = false,
  className,
  onLoad,
  title = "Sparkweb Live Preview",
}: PreviewFrameProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  // Fit tablet / mobile frames inside the canvas by width and height.
  useEffect(() => {
    const container = containerRef.current;
    if (device === "desktop" || !container) {
      setScale(1);
      return;
    }

    const target = DEVICE_DIMENSIONS[device];
    const updateScale = () => {
      const next = fitDeviceScale(
        {
          width: container.clientWidth - FRAME_GUTTER * 2,
          height: container.clientHeight - FRAME_GUTTER * 2,
        },
        target
      );
      // Round so sub-pixel resize jitter does not re-render the frame continuously.
      setScale(Math.round(next * 1000) / 1000);
    };

    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(container);
    return () => observer.disconnect();
  }, [device]);

  const targetDim = DEVICE_DIMENSIONS[device];
  const isFluid = Boolean(targetDim.isFluid);

  return (
    <div
      ref={containerRef}
      data-testid="preview-canvas"
      className={cn(
        "relative flex min-h-0 min-w-0 flex-1 overflow-auto bg-muted/20",
        isFluid && "p-2 sm:p-4",
        className
      )}
    >
      {/* Pointer capture shield during active resizer dragging */}
      {isDragging && (
        <div
          className="absolute inset-0 z-50 cursor-col-resize bg-transparent"
          aria-hidden="true"
        />
      )}

      {/*
        One element tree for every device so switching never remounts the iframe (which
        would restart the app). For tablet / mobile the stage takes the frame's on-screen
        (scaled) size and is centered with auto margins, which, unlike flex centering,
        never pushes an overflowing top out of reach.
      */}
      <div
        data-testid="device-stage"
        className={cn("relative", isFluid ? "h-full w-full" : "m-auto shrink-0")}
        style={
          isFluid
            ? undefined
            : { width: `${targetDim.width * scale}px`, height: `${targetDim.height * scale}px` }
        }
      >
        <div
          data-testid="device-frame"
          data-device={device}
          style={
            isFluid
              ? undefined
              : {
                  width: `${targetDim.width}px`,
                  height: `${targetDim.height}px`,
                  transform: scale < 1 ? `scale(${scale})` : undefined,
                  transformOrigin: "top left",
                  transition: "transform 0.2s ease",
                }
          }
          className={cn(
            "overflow-hidden bg-background",
            isFluid
              ? "relative h-full w-full"
              : "absolute left-0 top-0 rounded-lg border border-border shadow-2xl ring-1 ring-border/50"
          )}
        >
          <iframe
            ref={iframeRef}
            src={src}
            title={title}
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
            allow="cross-origin-isolated; autoplay; camera; microphone; geolocation"
            className="h-full w-full border-0 bg-background"
            onLoad={onLoad}
          />
        </div>
      </div>
    </div>
  );
}
