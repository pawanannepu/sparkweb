import { useEffect, useRef } from "react";

interface Petal {
  x: number;
  y: number;
  z: number;
  rot: number;
  spin: number;
  flip: number;
  flipSpeed: number;
  sway: number;
}

function spawn(width: number, height: number, anywhere: boolean): Petal {
  return {
    x: Math.random() * width * 1.2 - width * 0.1,
    y: anywhere ? Math.random() * height : -40 - Math.random() * height * 0.3,
    z: 0.35 + Math.random() * 1.4,
    rot: Math.random() * Math.PI * 2,
    spin: (Math.random() - 0.5) * 0.04,
    flip: Math.random() * Math.PI * 2,
    flipSpeed: 0.02 + Math.random() * 0.04,
    sway: Math.random() * Math.PI * 2,
  };
}

/** Falling rose petals with depth, tumble and a breeze that follows the pointer. */
export function Petals({ count = 70, intensity = 1 }: { count?: number; intensity?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const intensityRef = useRef(intensity);
  intensityRef.current = intensity;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    let width = 0;
    let height = 0;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio, 2);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    let wind = 0;
    let windTarget = 0;
    const onMove = (event: PointerEvent) => {
      windTarget = (event.clientX / window.innerWidth - 0.5) * 2.4;
    };
    window.addEventListener("pointermove", onMove);

    const petals = Array.from({ length: count }, () => spawn(width, height, true));
    let frame = 0;
    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      wind += (windTarget - wind) * 0.02;
      const alpha = intensityRef.current;
      for (let i = 0; i < petals.length; i++) {
        let p = petals[i];
        if (!p) continue;
        p.sway += 0.012;
        p.flip += p.flipSpeed;
        p.rot += p.spin;
        p.y += (0.6 + p.z * 0.9) * 0.9;
        p.x += Math.sin(p.sway) * 0.6 * p.z + wind * p.z * 0.6 + 0.25;
        if (p.y > height + 60 || p.x > width + 80 || p.x < -80) {
          p = spawn(width, height, false);
          petals[i] = p;
        }
        const size = 9 * p.z;
        ctx.save();
        ctx.globalAlpha = alpha * Math.min(1, 0.45 + p.z * 0.4);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, Math.max(0.15, Math.abs(Math.cos(p.flip))));
        if (p.z > 1.45) ctx.filter = "blur(2px)";
        const grad = ctx.createLinearGradient(-size, 0, size, 0);
        grad.addColorStop(0, "#ffd6e4");
        grad.addColorStop(0.6, "#ff9fc2");
        grad.addColorStop(1, "#f0749f");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(-size, 0);
        ctx.bezierCurveTo(-size * 0.6, -size * 0.9, size * 0.7, -size * 0.8, size, 0);
        ctx.bezierCurveTo(size * 0.6, size * 0.7, -size * 0.6, size * 0.6, -size, 0);
        ctx.fill();
        ctx.restore();
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
    };
  }, [count]);

  return <canvas ref={canvasRef} className="petals" />;
}
