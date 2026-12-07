import { useCallback, useEffect, useRef, useState } from "react";
import { judgeCircle, type Point } from "../lib/circle";
import { Hand } from "./Hand";
import { WaterCaustics } from "./WaterCaustics";

type GateState = "idle" | "drawing" | "retry" | "success";

const HINT_RADIUS = 92;

export interface DrawGateProps {
  onComplete: () => void;
  onReward: (xp: number) => void;
}

/** The opening ritual: draw an "O" over moving water to enter. */
export function DrawGate({ onComplete, onReward }: DrawGateProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const handRef = useRef<HTMLDivElement>(null);
  const pointsRef = useRef<Point[]>([]);
  const [state, setState] = useState<GateState>("idle");
  const [ring, setRing] = useState<{ x: number; y: number; r: number } | null>(null);
  const finished = useRef(false);

  const succeed = useCallback(
    (centre: Point, radius: number) => {
      if (finished.current) return;
      finished.current = true;
      setRing({ x: centre.x, y: centre.y, r: radius });
      setState("success");
      onReward(100);
      window.setTimeout(onComplete, 1500);
    },
    [onComplete, onReward]
  );

  // Hint: a fingertip that keeps tracing the O until the visitor starts drawing.
  useEffect(() => {
    if (state !== "idle" && state !== "retry") return;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = ((now - start) / 2600) % 1;
      const angle = -Math.PI / 2 + t * Math.PI * 2;
      const x = Math.cos(angle) * HINT_RADIUS;
      const y = Math.sin(angle) * HINT_RADIUS;
      if (handRef.current) {
        handRef.current.style.transform = `translate(${x}px, ${y}px)`;
      }
      document.documentElement.style.setProperty("--hint", String(t));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [state]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio, 2);
      canvas.width = canvas.clientWidth * dpr;
      canvas.height = canvas.clientHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const paint = () => {
      ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
      const pts = pointsRef.current;
      if (pts.length < 2) return;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.shadowColor = "rgba(225, 255, 240, 0.9)";
      ctx.shadowBlur = 22;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.95)";
      ctx.lineWidth = 7;
      ctx.beginPath();
      const first = pts[0];
      if (first) ctx.moveTo(first.x, first.y);
      for (let i = 1; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        if (a && b) ctx.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
      }
      ctx.stroke();
    };

    const onDown = (event: PointerEvent) => {
      if (finished.current) return;
      canvas.setPointerCapture(event.pointerId);
      pointsRef.current = [{ x: event.clientX, y: event.clientY }];
      setState("drawing");
    };
    const onMove = (event: PointerEvent) => {
      if (finished.current || !canvas.hasPointerCapture(event.pointerId)) return;
      pointsRef.current = [...pointsRef.current, { x: event.clientX, y: event.clientY }];
      paint();
    };
    const onUp = () => {
      if (finished.current) return;
      const verdict = judgeCircle(pointsRef.current);
      if (verdict.isCircle) {
        succeed(verdict.centre, verdict.radius);
      } else {
        setState("retry");
      }
      canvas.classList.add("is-fading");
      window.setTimeout(() => {
        pointsRef.current = [];
        paint();
        canvas.classList.remove("is-fading");
      }, 450);
    };

    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("resize", resize);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
    };
  }, [succeed]);

  const autoDraw = () =>
    succeed({ x: window.innerWidth / 2, y: window.innerHeight / 2 }, HINT_RADIUS);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Enter") autoDraw();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <section className={`gate gate--${state}`} aria-label="Draw an O to begin">
      <WaterCaustics />
      <div className="gate__hint" aria-hidden="true">
        <svg className="gate__ring" viewBox="-110 -110 220 220" aria-hidden="true">
          <circle r={HINT_RADIUS} className="gate__ring-track" />
          <circle r={HINT_RADIUS} className="gate__ring-trace" pathLength={1} />
        </svg>
        <div className="gate__finger" ref={handRef}>
          <span className="gate__dot" />
          <Hand tone="jade" className="gate__hand" />
        </div>
        <p className="gate__label">{state === "retry" ? "CLOSE THE LOOP" : "DRAW AN O"}</p>
      </div>
      <canvas ref={canvasRef} className="gate__canvas" />
      {ring && (
        <svg
          className="gate__perfect"
          aria-hidden="true"
          style={{
            left: ring.x - ring.r - 20,
            top: ring.y - ring.r - 20,
            width: ring.r * 2 + 40,
            height: ring.r * 2 + 40,
          }}
        >
          <circle cx={ring.r + 20} cy={ring.r + 20} r={ring.r} pathLength={1} />
        </svg>
      )}
      <p className="sr-only" aria-live="polite">
        {state === "success"
          ? "Circle accepted. Entering."
          : state === "retry"
            ? "Not quite a circle. Try again."
            : ""}
      </p>
      <button type="button" className="gate__skip" onClick={autoDraw}>
        Skip intro <kbd>↵</kbd>
      </button>
    </section>
  );
}
