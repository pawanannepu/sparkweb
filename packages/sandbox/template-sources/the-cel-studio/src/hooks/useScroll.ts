import { type RefObject, useEffect, useState } from "react";
import { clamp } from "../lib/math";

export function useScrollY(): number {
  const [y, setY] = useState(0);
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      setY((prev) => (prev === window.scrollY ? prev : window.scrollY));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
  return y;
}

/**
 * Where an element is relative to the viewport, in viewport heights:
 * `enter` goes 0 → 1 as its top travels from the bottom edge to the top edge,
 * `exit` goes 0 → 1 as its top travels from the top edge one viewport further up.
 */
export function useViewportPosition(ref: RefObject<HTMLElement | null>): {
  enter: number;
  exit: number;
} {
  const [pos, setPos] = useState({ enter: 0, exit: 0 });
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const el = ref.current;
      if (el) {
        const top = el.getBoundingClientRect().top / window.innerHeight;
        const enter = clamp(1 - top);
        const exit = clamp(-top);
        setPos((prev) =>
          Math.abs(prev.enter - enter) + Math.abs(prev.exit - exit) > 0.0008
            ? { enter, exit }
            : prev
        );
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [ref]);
  return pos;
}
