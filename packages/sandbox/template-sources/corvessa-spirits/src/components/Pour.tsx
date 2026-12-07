import { useCallback, useEffect, useRef, useState } from "react";
import { FLAVORS } from "../content";
import { clamp } from "../lib/math";
import { Bottle, Burst, Coupe } from "./art";

interface Drop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

const FILL_PER_DROP = 0.0042;
/** Rotation pivot inside the 110 x 283 bottle box, and the pivot-to-mouth distance. */
const BOTTLE_PIVOT = { x: 55, y: 120 };
const MOUTH_REACH = 112;

/** Mouse-driven pour: move to aim the bottle, hold to tilt and pour into the coupe. */
export function Pour() {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bottleRef = useRef<HTMLDivElement>(null);
  const glassRef = useRef<HTMLDivElement>(null);
  const pouring = useRef(false);
  const aim = useRef(0.35);
  const [level, setLevel] = useState(0);
  const [spills, setSpills] = useState(0);
  const levelRef = useRef(0);
  const liquid = FLAVORS[0]?.liquid ?? "#c82924";
  const full = level >= 1;

  const reset = useCallback(() => {
    levelRef.current = 0;
    setLevel(0);
    setSpills(0);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !stage || !ctx) return;
    const resize = () => {
      canvas.width = stage.clientWidth;
      canvas.height = stage.clientHeight;
    };
    resize();
    window.addEventListener("resize", resize);

    let drops: Drop[] = [];
    let tilt = 0;
    let x = stage.clientWidth * aim.current;
    let frame = 0;
    let spilled = 0;
    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      x += (aim.current * w - x) * 0.12;
      tilt += ((pouring.current && levelRef.current < 1 ? 1 : 0) - tilt) * 0.1;
      const angleDeg = -12 - tilt * 113;
      const top = h * 0.08;
      if (bottleRef.current) {
        bottleRef.current.style.transform = `translate(${x - BOTTLE_PIVOT.x}px, ${top}px) rotate(${angleDeg}deg)`;
      }
      // The mouth sits MOUTH_REACH px above the pivot; rotate that offset with the bottle.
      const angle = (angleDeg * Math.PI) / 180;
      const mouthX = x + MOUTH_REACH * Math.sin(angle);
      const mouthY = top + BOTTLE_PIVOT.y - MOUTH_REACH * Math.cos(angle);
      if (tilt > 0.7) {
        for (let i = 0; i < 3; i++) {
          drops.push({
            x: mouthX + (Math.random() - 0.5) * 6,
            y: mouthY,
            vx: -0.6 + Math.random() * 0.4,
            vy: 1 + Math.random(),
            life: 1,
          });
        }
      }
      const glass = glassRef.current?.getBoundingClientRect();
      const stageRect = stage.getBoundingClientRect();
      const rimY = glass ? glass.top - stageRect.top + glass.height * 0.16 : h * 0.7;
      const rimL = glass ? glass.left - stageRect.left + glass.width * 0.12 : 0;
      const rimR = glass ? glass.right - stageRect.left - glass.width * 0.12 : 0;

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = liquid;
      const next: Drop[] = [];
      let caught = 0;
      for (const d of drops) {
        d.vy += 0.45;
        d.x += d.vx;
        d.y += d.vy;
        if (d.life === 1 && d.y >= rimY && d.y - d.vy < rimY) {
          if (d.x > rimL && d.x < rimR) {
            caught++;
            continue;
          }
          d.life = 0.99;
          spilled++;
        }
        if (d.y > h) continue;
        ctx.beginPath();
        ctx.ellipse(d.x, d.y, 3.2, 5 + d.vy * 0.4, 0, 0, Math.PI * 2);
        ctx.fill();
        next.push(d);
      }
      drops = next;
      if (caught) {
        levelRef.current = clamp(levelRef.current + caught * FILL_PER_DROP);
        setLevel(levelRef.current);
      }
      if (spilled > 40) {
        setSpills((s) => s + 1);
        spilled = 0;
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
    };
  }, [liquid]);

  return (
    <section id="pour" className="pour" aria-labelledby="pour-title">
      <header className="section-head">
        <p className="eyebrow">Chapter III</p>
        <h2 id="pour-title">Pour it yourself</h2>
        <p className="pour__hint">
          Move to aim. Press and hold to pour. Keyboard: ← → to aim, hold Space.
        </p>
      </header>
      <div
        ref={stageRef}
        className={`pour__stage${full ? " is-full" : ""}`}
        data-cursor="pour"
        role="application"
        aria-label="Pouring game. Use left and right arrows to aim, hold space to pour."
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the stage is a keyboard-playable game area
        tabIndex={0}
        onPointerMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          aim.current = clamp((event.clientX - rect.left) / rect.width, 0.12, 0.92);
        }}
        onPointerDown={() => {
          pouring.current = true;
        }}
        onPointerUp={() => {
          pouring.current = false;
        }}
        onPointerLeave={() => {
          pouring.current = false;
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") aim.current = clamp(aim.current - 0.03, 0.12, 0.92);
          if (event.key === "ArrowRight") aim.current = clamp(aim.current + 0.03, 0.12, 0.92);
          if (event.key === " ") {
            event.preventDefault();
            pouring.current = true;
          }
        }}
        onKeyUp={(event) => {
          if (event.key === " ") pouring.current = false;
        }}
      >
        <canvas ref={canvasRef} className="pour__canvas" />
        <div ref={bottleRef} className="pour__bottle" aria-hidden="true">
          <Bottle liquid={liquid} level={1 - level * 0.6} sub="Notte" />
        </div>
        <div ref={glassRef} className="pour__glass">
          <Coupe liquid={liquid} level={level} />
        </div>
        <div className="pour__meter" aria-live="polite">
          <span>{Math.round(level * 100)}% full</span>
          {spills > 0 && <span className="pour__spill">Spilled ×{spills}. Nonna is watching.</span>}
        </div>
        {full && (
          <div className="pour__done">
            <Burst label="SALUTE!" className="pour__burst" />
            <button type="button" className="ink-btn" onClick={reset}>
              <span>Pour another</span>
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
