import { useCallback, useEffect, useRef, useState } from "react";
import { clamp } from "../lib/math";

const WHEEL_DISTANCE = 5200;
const TOUCH_DISTANCE = 2600;
const KEY_STEP = 0.045;
const SMOOTHING = 0.075;

export interface Journey {
  /** Smoothed 0..1 progress through the story. */
  progress: number;
  /** Jumps the story to a progress value (used by the ruler and back button). */
  seek: (to: number) => void;
}

/**
 * Turns wheel, touch and keyboard input into a smoothed 0..1 story progress,
 * the way the page "scrolls" without a scrollbar.
 */
export function useJourney(enabled: boolean): Journey {
  const target = useRef(0);
  const current = useRef(0);
  const [progress, setProgress] = useState(0);

  const seek = useCallback((to: number) => {
    target.current = clamp(to);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let touchY: number | null = null;

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      target.current = clamp(target.current + event.deltaY / WHEEL_DISTANCE);
    };
    const onTouchStart = (event: TouchEvent) => {
      touchY = event.touches[0]?.clientY ?? null;
    };
    const onTouchMove = (event: TouchEvent) => {
      const y = event.touches[0]?.clientY;
      if (touchY === null || y === undefined) return;
      target.current = clamp(target.current + (touchY - y) / TOUCH_DISTANCE);
      touchY = y;
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement) return;
      if (event.key === "ArrowDown" || event.key === "PageDown") {
        target.current = clamp(target.current + KEY_STEP);
      } else if (event.key === "ArrowUp" || event.key === "PageUp") {
        target.current = clamp(target.current - KEY_STEP);
      } else if (event.key === "Home") {
        target.current = 0;
      } else if (event.key === "End") {
        target.current = 1;
      }
    };

    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("keydown", onKey);

    let frame = 0;
    const tick = () => {
      const next = current.current + (target.current - current.current) * SMOOTHING;
      if (Math.abs(next - current.current) > 0.00005) {
        current.current = next;
        setProgress(next);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("keydown", onKey);
    };
  }, [enabled]);

  return { progress, seek };
}
