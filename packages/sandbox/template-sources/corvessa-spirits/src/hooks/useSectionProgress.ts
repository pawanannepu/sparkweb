import { type RefObject, useEffect, useState } from "react";
import { clamp } from "../lib/math";

/**
 * 0..1 progress of a tall section scrolling past a pinned (sticky) viewport:
 * 0 when its top meets the viewport top, 1 when its bottom meets the viewport bottom.
 */
export function useSectionProgress(ref: RefObject<HTMLElement | null>): number {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      const el = ref.current;
      if (el) {
        const rect = el.getBoundingClientRect();
        const travel = rect.height - window.innerHeight;
        const next = travel > 0 ? clamp(-rect.top / travel) : rect.top < 0 ? 1 : 0;
        setProgress((prev) => (Math.abs(prev - next) > 0.0005 ? next : prev));
      }
      frame = requestAnimationFrame(measure);
    };
    frame = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(frame);
  }, [ref]);
  return progress;
}

/** True once the element has entered the viewport (stays true). */
export function useInView(ref: RefObject<HTMLElement | null>, threshold = 0.25): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true);
          observer.disconnect();
        }
      },
      { threshold }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, threshold]);
  return seen;
}
