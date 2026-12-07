import { type FormEvent, useEffect, useRef, useState } from "react";
import { BRAND, NAV } from "../content";
import { useSectionProgress } from "../hooks/useSectionProgress";
import { range } from "../lib/math";
import { OfferingHand } from "./art";

export function Accomplice() {
  const ref = useRef<HTMLElement>(null);
  const hand = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const el = hand.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.3;
      const cy = rect.top + rect.height * 0.7;
      const angle = Math.atan2(event.clientY - cy, event.clientX - cx) * (180 / Math.PI);
      const clamped = Math.max(-35, Math.min(25, angle + 10));
      el.style.transform = `rotate(${clamped}deg) translateX(${Math.min(40, Math.hypot(event.clientX - cx, event.clientY - cy) / 20)}px)`;
    };
    window.addEventListener("pointermove", onMove);
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  return (
    <section ref={ref} className="accomplice" aria-labelledby="accomplice-title">
      <div ref={hand} className="accomplice__hand">
        <OfferingHand />
      </div>
      <h2 id="accomplice-title">
        Every night needs <em>an accomplice.</em>
      </h2>
    </section>
  );
}

interface Particle {
  angle: number;
  radius: number;
  speed: number;
  size: number;
  red: boolean;
}

export function Vortex() {
  const ref = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const p = useSectionProgress(ref);
  const progressRef = useRef(0);
  progressRef.current = p;
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "error" | "done">("idle");

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    let width = 0;
    let height = 0;
    const resize = () => {
      width = canvas.width = canvas.clientWidth;
      height = canvas.height = canvas.clientHeight;
    };
    resize();
    window.addEventListener("resize", resize);
    const spawn = (): Particle => ({
      angle: Math.random() * Math.PI * 2,
      radius: Math.max(width, height) * (0.25 + Math.random() * 0.6),
      speed: 0.002 + Math.random() * 0.006,
      size: 0.6 + Math.random() * 2.4,
      red: Math.random() < 0.35,
    });
    const particles = Array.from({ length: 900 }, spawn);
    let frame = 0;
    const draw = () => {
      const pull = 0.2 + progressRef.current * 2.2;
      ctx.fillStyle = "rgba(18, 16, 16, 0.22)";
      ctx.fillRect(0, 0, width, height);
      const cx = width / 2;
      const cy = height / 2;
      for (let i = 0; i < particles.length; i++) {
        const pt = particles[i];
        if (!pt) continue;
        pt.angle += pt.speed * (1 + pull * (300 / (pt.radius + 40)));
        pt.radius -= 0.25 * pull + pt.radius * 0.0015 * pull;
        if (pt.radius < 6) particles[i] = spawn();
        const x = cx + Math.cos(pt.angle) * pt.radius;
        const y = cy + Math.sin(pt.angle) * pt.radius * 0.62;
        ctx.fillStyle = pt.red ? "#c82924" : "rgba(239, 228, 210, 0.75)";
        ctx.fillRect(x, y, pt.size, pt.size);
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
    };
  }, []);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setStatus(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? "done" : "error");
  };

  const [first, second] = BRAND.tagline.split(". ");
  const reveal = range(p, 0.15, 0.55);
  const cta = range(p, 0.6, 0.8);
  return (
    <section ref={ref} className="vortex" aria-labelledby="vortex-title">
      <div className="pin">
        <canvas ref={canvasRef} className="vortex__canvas" />
        <h2
          id="vortex-title"
          className="vortex__title"
          style={{
            opacity: reveal,
            transform: `scale(${0.4 + reveal * 0.6}) rotate(${(1 - reveal) * -20}deg)`,
            letterSpacing: `${(1 - reveal) * 0.4}em`,
          }}
        >
          <span>{first}.</span>
          <span className="vortex__red">{second}</span>
        </h2>
        <div
          className="vortex__cta"
          style={{
            opacity: cta,
            transform: `translateY(${(1 - cta) * 40}px)`,
            pointerEvents: cta > 0.5 ? "auto" : "none",
          }}
        >
          {status === "done" ? (
            <p className="vortex__done" role="status">
              You are on the list. The next bottle drop finds you first.
            </p>
          ) : (
            <form onSubmit={submit} className="vortex__form" noValidate>
              <label htmlFor="news-email">Join the midnight list</label>
              <div className={`vortex__field${status === "error" ? " has-error" : ""}`}>
                <input
                  id="news-email"
                  type="email"
                  autoComplete="email"
                  placeholder="your@email.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-invalid={status === "error" || undefined}
                  aria-describedby={status === "error" ? "news-error" : undefined}
                />
                <button type="submit" className="ink-btn ink-btn--small">
                  <span>Sign me up</span>
                </button>
              </div>
              {status === "error" && (
                <p id="news-error" className="field-error" role="alert">
                  That email looks unfinished.
                </p>
              )}
            </form>
          )}
        </div>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer id="footer" className="footer">
      <p className="footer__mark" aria-hidden="true">
        {BRAND.name}
      </p>
      <div className="footer__cols">
        <div>
          <p className="eyebrow">Visit</p>
          <p>
            Via dei Segreti 12
            <br />
            20121 Milano
          </p>
        </div>
        <div>
          <p className="eyebrow">Navigate</p>
          <ul>
            {NAV.map((n) => (
              <li key={n.href}>
                <a href={n.href} className="link">
                  {n.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="eyebrow">Follow</p>
          <ul>
            {["Instagram", "TikTok", "Spotify"].map((s) => (
              <li key={s}>
                <a href="#footer" className="link">
                  {s}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <p className="footer__legal">
        Please enjoy {BRAND.name} responsibly. © {new Date().getFullYear()} {BRAND.house}.{" "}
        {BRAND.founded}.
      </p>
    </footer>
  );
}
