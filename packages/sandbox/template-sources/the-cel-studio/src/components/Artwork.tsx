import { useEffect, useRef } from "react";
import { MEDIA } from "../media";

export type ArtVariant =
  | "hero"
  | "teaser"
  | "mountain"
  | "cliffs"
  | "pop"
  | "desk"
  | "sky"
  | "jungle"
  | "poster";

type Ctx = CanvasRenderingContext2D;
interface Frame {
  ctx: Ctx;
  w: number;
  h: number;
  t: number;
  px: number;
  py: number;
}

function rand(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function ridge(
  f: Frame,
  base: number,
  amp: number,
  freq: number,
  phase: number,
  color: string,
  shift = 0
) {
  const { ctx, w, h } = f;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x <= w + 10; x += 10) {
    const y =
      base * h -
      (Math.sin(x * freq + phase) * 0.6 + Math.sin(x * freq * 2.3 + phase * 1.7) * 0.4) * amp * h;
    ctx.lineTo(x + shift, y);
  }
  ctx.lineTo(w, h);
  ctx.fill();
}

function halftone(f: Frame, cx: number, cy: number, radius: number, color: string, step = 9) {
  const { ctx } = f;
  ctx.fillStyle = color;
  for (let y = cy - radius; y < cy + radius; y += step) {
    for (let x = cx - radius; x < cx + radius; x += step) {
      const d = Math.hypot(x - cx, y - cy) / radius;
      if (d > 1) continue;
      ctx.beginPath();
      ctx.arc(x, y, (1 - d) * step * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function focusLines(f: Frame, color: string, count: number, inner: number) {
  const { ctx, w, h, t } = f;
  const r = rand(Math.floor(t * 12) + 1);
  ctx.strokeStyle = color;
  const cx = w / 2;
  const cy = h * 0.45;
  const outer = Math.hypot(w, h);
  for (let i = 0; i < count; i++) {
    const a = r() * Math.PI * 2;
    const start = inner * (0.8 + r() * 0.6) * Math.min(w, h);
    ctx.lineWidth = 0.5 + r() * 2.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * start, cy + Math.sin(a) * start);
    ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
    ctx.stroke();
  }
}

function grain(f: Frame, alpha: number) {
  const { ctx, w, h, t } = f;
  const r = rand(Math.floor(t * 24) + 7);
  ctx.fillStyle = `rgba(0,0,0,${alpha})`;
  for (let i = 0; i < (w * h) / 900; i++) ctx.fillRect(r() * w, r() * h, 1.5, 1.5);
}

const SCENES: Record<ArtVariant, (f: Frame) => void> = {
  hero(f) {
    const { ctx, w, h, t, px } = f;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#ff4a2b");
    g.addColorStop(1, "#a8180a");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    halftone(f, w * 0.5 + px * 20, h * 0.38, Math.min(w, h) * 0.34, "rgba(90, 8, 0, 0.55)", 11);
    focusLines(f, "rgba(40, 4, 0, 0.35)", 120, 0.32);
    ridge(f, 0.78, 0.05, 0.004, 1.2, "rgba(70, 6, 0, 0.85)", px * -12);
    // Caped figure on the ridge, cape rippling.
    const fx = w * 0.5 + px * -24;
    const fy = h * 0.72;
    const s = Math.min(w, h) / 600;
    ctx.fillStyle = "#1a0200";
    ctx.beginPath();
    ctx.moveTo(fx - 14 * s, fy - 120 * s);
    for (let i = 0; i <= 10; i++) {
      const k = i / 10;
      ctx.lineTo(
        fx + 20 * s + k * 120 * s,
        fy - 110 * s + k * 100 * s + Math.sin(t * 4 + k * 5) * 14 * s * k
      );
    }
    ctx.lineTo(fx + 10 * s, fy);
    ctx.lineTo(fx - 18 * s, fy);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(fx, fy - 136 * s, 16 * s, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 6; i++) {
      const y = h * (0.62 + i * 0.06) + Math.sin(t * 0.6 + i) * 8;
      ctx.fillStyle = `rgba(255, 140, 110, ${0.08 + (i % 2) * 0.05})`;
      ctx.beginPath();
      ctx.ellipse(((t * 30 * (i + 1)) % (w + 600)) - 300, y, 260, 28, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    grain(f, 0.18);
  },
  teaser(f) {
    const { ctx, w, h, t } = f;
    ctx.fillStyle = "#07090d";
    ctx.fillRect(0, 0, w, h);
    const vy = h * 0.42;
    ctx.strokeStyle = "rgba(255, 200, 120, 0.5)";
    for (let i = 0; i < 14; i++) {
      const z = ((i / 14 + t * 0.6) % 1) ** 2;
      const y = vy + z * (h - vy);
      ctx.lineWidth = 1 + z * 10;
      ctx.beginPath();
      ctx.moveTo(w * 0.5 - z * 30, y);
      ctx.lineTo(w * 0.5 + z * 30, y);
      ctx.stroke();
    }
    for (const side of [-1, 1]) {
      const g = ctx.createRadialGradient(
        w * 0.5 + side * w * 0.18,
        h * 0.7,
        0,
        w * 0.5 + side * w * 0.18,
        h * 0.7,
        w * 0.3
      );
      g.addColorStop(0, "rgba(255, 240, 210, 0.85)");
      g.addColorStop(1, "rgba(255, 240, 210, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    const r = rand(Math.floor(t * 30));
    ctx.strokeStyle = "rgba(180, 200, 255, 0.35)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 120; i++) {
      const x = r() * w;
      const y = r() * h;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 6, y + 26);
      ctx.stroke();
    }
    grain(f, 0.25);
  },
  mountain(f) {
    const { ctx, w, h, t, px } = f;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#0c1b33");
    g.addColorStop(0.6, "#2d4f7c");
    g.addColorStop(1, "#7fa0c4");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const r = rand(3);
    for (let i = 0; i < 160; i++) {
      const x = r() * w;
      const y = r() * h * 0.6;
      ctx.fillStyle = `rgba(255,255,255,${0.3 + 0.7 * Math.abs(Math.sin(t * 2 + i))})`;
      ctx.fillRect(x, y, 1.6, 1.6);
    }
    ctx.fillStyle = "#f4efe0";
    ctx.beginPath();
    ctx.arc(w * 0.72 + px * 10, h * 0.24, Math.min(w, h) * 0.07, 0, Math.PI * 2);
    ctx.fill();
    ridge(f, 0.62, 0.12, 0.0035, 0.4 + t * 0.02, "#3b5a80", px * -10);
    ridge(f, 0.74, 0.1, 0.005, 2.1 + t * 0.03, "#22395a", px * -22);
    ridge(f, 0.88, 0.07, 0.007, 4.4 + t * 0.05, "#101d31", px * -40);
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fillRect(0, h * 0.55 + Math.sin(t) * 6, w, h * 0.05);
    grain(f, 0.12);
  },
  cliffs(f) {
    const { ctx, w, h, t, px } = f;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#ffd9a8");
    g.addColorStop(0.5, "#f7a86b");
    g.addColorStop(1, "#7d4e6b");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const sun = ctx.createRadialGradient(w * 0.6, h * 0.3, 0, w * 0.6, h * 0.3, w * 0.5);
    sun.addColorStop(0, "rgba(255,255,230,0.95)");
    sun.addColorStop(1, "rgba(255,255,230,0)");
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#a4596a";
    ctx.fillRect(w * 0.04 + px * -12, h * 0.2, w * 0.22, h);
    ctx.fillStyle = "#c8737a";
    ctx.fillRect(w * 0.08 + px * -12, h * 0.2, w * 0.05, h);
    ctx.fillStyle = "rgba(240, 250, 255, 0.85)";
    for (let i = 0; i < 40; i++) {
      const x = w * 0.27 + (i % 8) * 6 + px * -12;
      const y = ((t * 220 + i * 47) % (h * 0.9)) + h * 0.2;
      ctx.fillRect(x, y, 3, 30);
    }
    ridge(f, 0.86, 0.08, 0.006, 1.3, "#5a3650", px * -30);
    ctx.strokeStyle = "#3a2236";
    ctx.lineWidth = 2;
    for (let i = 0; i < 5; i++) {
      const bx = ((t * 40 + i * 140) % (w + 100)) - 50;
      const by = h * 0.18 + i * 22 + Math.sin(t * 3 + i) * 6;
      ctx.beginPath();
      ctx.moveTo(bx - 8, by - 4 + Math.sin(t * 10 + i) * 3);
      ctx.lineTo(bx, by);
      ctx.lineTo(bx + 8, by - 4 + Math.sin(t * 10 + i) * 3);
      ctx.stroke();
    }
    grain(f, 0.08);
  },
  pop(f) {
    const { ctx, w, h, t } = f;
    ctx.fillStyle = "#ff8db4";
    ctx.fillRect(0, 0, w, h);
    halftone(f, w * 0.5, h * 0.5, Math.max(w, h) * 0.7, "rgba(255, 60, 120, 0.4)", 14);
    ctx.fillStyle = "#ffe23d";
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.48, Math.min(w, h) * 0.32 + Math.sin(t * 2) * 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.rotate(Math.sin(t * 0.8) * 0.12);
    ctx.fillStyle = "#e5262b";
    ctx.beginPath();
    ctx.moveTo(-w * 0.12, h * 0.3);
    ctx.quadraticCurveTo(-w * 0.16, -h * 0.25, 0, -h * 0.22);
    ctx.quadraticCurveTo(w * 0.16, -h * 0.25, w * 0.12, h * 0.3);
    ctx.fill();
    ctx.fillStyle = "#2fa86a";
    ctx.beginPath();
    ctx.ellipse(0, -h * 0.06, w * 0.07, h * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#111";
    ctx.fillRect(-w * 0.045, -h * 0.08, w * 0.03, h * 0.012);
    ctx.fillRect(w * 0.015, -h * 0.08, w * 0.03, h * 0.012);
    ctx.restore();
    ctx.strokeStyle = "#111";
    ctx.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05 + t * 0.3;
      ctx.beginPath();
      ctx.moveTo(w * 0.5 + Math.cos(a) * w * 0.36, h * 0.5 + Math.sin(a) * h * 0.4);
      ctx.lineTo(w * 0.5 + Math.cos(a) * w * 0.46, h * 0.5 + Math.sin(a) * h * 0.5);
      ctx.stroke();
    }
    grain(f, 0.1);
  },
  desk(f) {
    const { ctx, w, h, t } = f;
    ctx.fillStyle = "#c9a57a";
    ctx.fillRect(0, 0, w, h);
    const sheets = [
      [0.12, 0.1, -0.12],
      [0.42, 0.18, 0.06],
      [0.22, 0.5, 0.1],
      [0.6, 0.48, -0.08],
    ] as const;
    sheets.forEach(([x, y, rot], i) => {
      ctx.save();
      ctx.translate(w * x, h * y);
      ctx.rotate(rot);
      const sw = w * 0.3;
      const sh = h * 0.36;
      ctx.fillStyle = "rgba(0,0,0,0.25)";
      ctx.fillRect(8, 10, sw, sh);
      ctx.fillStyle = "#fbf7ee";
      ctx.fillRect(0, 0, sw, sh);
      const progress = (t * 0.25 + i * 0.25) % 1;
      ctx.strokeStyle = i % 2 ? "#e5262b" : "#1b1b1b";
      ctx.lineWidth = 2;
      ctx.beginPath();
      const steps = Math.floor(progress * 60);
      for (let k = 0; k <= steps; k++) {
        const a = (k / 60) * Math.PI * 2;
        const px = sw / 2 + Math.cos(a) * sw * 0.25 + Math.sin(a * 3) * sw * 0.05;
        const py = sh / 2 + Math.sin(a) * sh * 0.3;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
    });
    grain(f, 0.1);
  },
  sky(f) {
    const { ctx, w, h, t } = f;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#2f8fe0");
    g.addColorStop(1, "#bfe4ff");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 9; i++) {
      const x = w - (((t * (180 + i * 40) + i * 300) % (w + 600)) - 300);
      const y = h * (0.15 + (i % 4) * 0.22);
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      for (let k = 0; k < 5; k++) {
        ctx.beginPath();
        ctx.arc(x + k * 40, y + Math.sin(k) * 12, 40 + (k % 2) * 18, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.strokeStyle = "rgba(255,255,255,0.7)";
    ctx.lineWidth = 2;
    const r = rand(Math.floor(t * 20));
    for (let i = 0; i < 40; i++) {
      const y = r() * h;
      const x = r() * w;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 120 + r() * 200, y);
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(w * 0.32 + Math.sin(t * 2) * 10, h * 0.55 + Math.cos(t * 3) * 8);
    ctx.rotate(-0.3);
    ctx.fillStyle = "#3b4b7a";
    ctx.fillRect(-70, -30, 140, 60);
    ctx.fillStyle = "#e8c23a";
    ctx.beginPath();
    ctx.arc(40, 0, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  },
  jungle(f) {
    const { ctx, w, h, t } = f;
    ctx.fillStyle = "#7fb38a";
    ctx.fillRect(0, 0, w, h);
    const r = rand(11);
    for (let layer = 0; layer < 3; layer++) {
      const shade = ["#4f8a5c", "#2f6a43", "#1d4a2e"][layer] ?? "#1d4a2e";
      for (let i = 0; i < 14; i++) {
        const x = r() * w;
        const y = h * (0.2 + layer * 0.25) + r() * h * 0.3;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(r() * Math.PI + Math.sin(t + i + layer) * 0.08);
        ctx.fillStyle = shade;
        ctx.beginPath();
        ctx.ellipse(0, 0, 60 + layer * 30, 18 + layer * 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    const x = w * 0.55 + Math.sin(t) * 6;
    ctx.fillStyle = "#c8282a";
    ctx.beginPath();
    ctx.moveTo(x, h * 0.5);
    ctx.lineTo(x - 40 + Math.sin(t * 4) * 8, h * 0.74);
    ctx.lineTo(x + 6, h * 0.72);
    ctx.fill();
    ctx.fillStyle = "#2a1a12";
    ctx.beginPath();
    ctx.arc(x, h * 0.47, 10, 0, Math.PI * 2);
    ctx.fill();
  },
  poster(f) {
    const { ctx, w, h, t } = f;
    ctx.fillStyle = "#ff391e";
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w * 0.68, h * 0.5);
    ctx.rotate(t * 0.4);
    ctx.fillStyle = "#ffcf3d";
    ctx.beginPath();
    for (let i = 0; i < 24; i++) {
      const rr = i % 2 ? h * 0.22 : h * 0.34;
      const a = (i / 24) * Math.PI * 2;
      ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#fff";
    ctx.font = `900 ${Math.round(h * 0.17)}px Archivo, sans-serif`;
    ctx.fillText("POP", w * 0.08, h * 0.46);
    ctx.fillText("UP!", w * 0.08, h * 0.66);
    grain(f, 0.12);
  },
};

export interface ArtworkProps {
  variant: ArtVariant;
  /** Key into MEDIA; when that slot holds footage or a still, it replaces the artwork. */
  slot?: string;
  className?: string;
  label?: string;
}

/** Animated canvas artwork that only runs while visible. */
export function Artwork({ variant, slot, className = "", label }: ArtworkProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const media = slot ? MEDIA[slot] : null;

  useEffect(() => {
    if (media) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let visible = false;
    let frame = 0;
    const pointer = { x: 0, y: 0 };
    const resize = () => {
      const scale = Math.min(window.devicePixelRatio, 1.5);
      canvas.width = Math.max(1, canvas.clientWidth * scale);
      canvas.height = Math.max(1, canvas.clientHeight * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
    };
    const start = performance.now() - Math.random() * 4000;
    const render = () => {
      SCENES[variant]({
        ctx,
        w: canvas.clientWidth,
        h: canvas.clientHeight,
        t: (performance.now() - start) / 1000,
        px: pointer.x,
        py: pointer.y,
      });
      if (visible && !reduced) frame = requestAnimationFrame(render);
    };
    const onMove = (event: PointerEvent) => {
      pointer.x = event.clientX / window.innerWidth - 0.5;
      pointer.y = event.clientY / window.innerHeight - 0.5;
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      cancelAnimationFrame(frame);
      if (visible) frame = requestAnimationFrame(render);
    });
    // Observe size, not window resize: a canvas mounted hidden (e.g. in a closed dialog) sizes itself once shown.
    const sizer = new ResizeObserver(() => {
      resize();
      render();
    });
    resize();
    render();
    observer.observe(canvas);
    sizer.observe(canvas);
    window.addEventListener("pointermove", onMove);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      sizer.disconnect();
      window.removeEventListener("pointermove", onMove);
    };
  }, [variant, media]);

  if (media?.video) {
    return (
      <video
        className={`art ${className}`}
        src={media.video}
        autoPlay
        muted
        loop
        playsInline
        aria-label={label}
      />
    );
  }
  if (media?.image) {
    return <img className={`art ${className}`} src={media.image} alt={label ?? ""} />;
  }
  return (
    <canvas
      ref={canvasRef}
      className={`art ${className}`}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}
