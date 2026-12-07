import { useEffect, useRef, useState } from "react";

/** A label pill that trails the pointer over anything marked data-cursor="…". */
export function CursorLabel() {
  const ref = useRef<HTMLDivElement>(null);
  const [label, setLabel] = useState("");

  useEffect(() => {
    if (!window.matchMedia("(pointer: fine)").matches) return;
    const pos = { x: 0, y: 0 };
    const lag = { x: 0, y: 0 };
    const pick = () => {
      const target = document.elementFromPoint(pos.x, pos.y)?.closest("[data-cursor]");
      setLabel(target?.getAttribute("data-cursor") ?? "");
    };
    const onMove = (event: PointerEvent) => {
      pos.x = event.clientX;
      pos.y = event.clientY;
      pick();
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("scroll", pick, { passive: true });
    let frame = 0;
    const tick = () => {
      lag.x += (pos.x - lag.x) * 0.2;
      lag.y += (pos.y - lag.y) * 0.2;
      if (ref.current) ref.current.style.transform = `translate(${lag.x}px, ${lag.y}px)`;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", pick);
    };
  }, []);

  return (
    <div ref={ref} className="cursor-label" aria-hidden="true">
      <span className={label ? "is-on" : ""}>{label}</span>
    </div>
  );
}
