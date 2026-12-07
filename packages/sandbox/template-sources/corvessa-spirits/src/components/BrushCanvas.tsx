import { useEffect, useRef } from "react";

interface Stroke {
  image: HTMLCanvasElement;
  y: number;
  speed: number;
  offset: number;
}

function paintStroke(width: number, tone: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  const height = 40 + Math.random() * 90;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const bristles = 14 + Math.floor(Math.random() * 20);
  const amp = 6 + Math.random() * 18;
  const freq = 0.002 + Math.random() * 0.003;
  const phase = Math.random() * Math.PI * 2;
  for (let b = 0; b < bristles; b++) {
    const lane = (b / bristles) * height * 0.6 + height * 0.2;
    const start = Math.random() * width * 0.25;
    const end = width * (0.55 + Math.random() * 0.45);
    ctx.beginPath();
    for (let x = start; x < end; x += 8) {
      const taper = Math.sin(((x - start) / (end - start)) * Math.PI);
      const y = lane + Math.sin(x * freq + phase) * amp + (Math.random() - 0.5) * 1.2;
      if (x === start) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
      ctx.lineWidth = 0.6 + taper * (1.8 + Math.random());
    }
    const shade = tone + Math.floor(Math.random() * 10);
    ctx.strokeStyle = `rgba(${shade}, ${shade}, ${shade}, ${0.25 + Math.random() * 0.45})`;
    ctx.stroke();
  }
  return canvas;
}

/** Drifting dry-brush ink strokes, the backdrop of the opening and the age gate. */
export function BrushCanvas({ className = "brush" }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    let width = 0;
    let height = 0;
    let strokes: Stroke[] = [];
    const build = () => {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = width;
      canvas.height = height;
      strokes = Array.from({ length: 22 }, (_, i) => ({
        image: paintStroke(Math.max(900, width * 1.2), i % 3 === 0 ? 6 : 14),
        y: (i / 22) * height * 1.1 - 40,
        speed: 0.08 + Math.random() * 0.35,
        offset: Math.random() * width,
      }));
    };
    build();
    window.addEventListener("resize", build);

    let frame = 0;
    const draw = () => {
      ctx.fillStyle = "#1f1d1d";
      ctx.fillRect(0, 0, width, height);
      for (const s of strokes) {
        s.offset += s.speed;
        const w = s.image.width;
        const x = (s.offset % (w + width)) - w;
        ctx.drawImage(s.image, x, s.y);
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", build);
    };
  }, []);

  return <canvas ref={canvasRef} className={className} />;
}
