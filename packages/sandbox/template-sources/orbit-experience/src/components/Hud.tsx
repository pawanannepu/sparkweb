import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { COPY } from "../content";

const TICKS = Array.from({ length: 51 }, (_, i) => i * 2);
const PX_PER_UNIT = 6;

export function Ruler({ progress, onSeek }: { progress: number; onSeek: (to: number) => void }) {
  const value = Math.round(-100 + progress * 100);
  return (
    <nav className="ruler" aria-label="Story position">
      <div className="ruler__window">
        <div
          className="ruler__strip"
          style={{ transform: `translateX(${-progress * 100 * PX_PER_UNIT}px)` }}
        >
          {TICKS.map((t) => (
            <span
              key={t}
              className={`ruler__tick${t % 25 === 0 ? " is-major" : ""}`}
              style={{ left: t * PX_PER_UNIT }}
            />
          ))}
          {[0, 25, 50, 75, 100].map((t) => (
            <button
              key={t}
              type="button"
              className="ruler__label"
              style={{ left: t * PX_PER_UNIT }}
              onClick={() => onSeek(t / 100)}
              aria-label={`Jump to ${t - 100} ${COPY.era}`}
            >
              {t - 100} {COPY.era}
            </button>
          ))}
        </div>
        <span className="ruler__needle" aria-hidden="true" />
      </div>
      <span className="sr-only" aria-live="polite">
        {value} {COPY.era}
      </span>
    </nav>
  );
}

export function XpPill({ xp }: { xp: number }) {
  const [shown, setShown] = useState(xp);
  const [glow, setGlow] = useState(false);
  const previous = useRef(xp);

  useEffect(() => {
    if (xp === previous.current) return;
    const from = previous.current;
    previous.current = xp;
    setGlow(true);
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 900);
      setShown(Math.round(from + (xp - from) * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    const off = window.setTimeout(() => setGlow(false), 1600);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(off);
    };
  }, [xp]);

  return (
    <output className={`xp${glow ? " is-glowing" : ""}`} aria-label={`${xp} experience points`}>
      <span className="xp__star" aria-hidden="true">
        ✦
      </span>
      <span className="xp__value">{shown}</span>
      <span className="xp__unit">XP</span>
    </output>
  );
}

function Sheet({
  title,
  open,
  onClose,
  children,
}: {
  title: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={title}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <div className="sheet__body">
        <header className="sheet__head">
          <p className="sheet__title">{title}</p>
          <button type="button" className="glass-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export function JoinSheet({
  open,
  onClose,
  onJoined,
}: {
  open: boolean;
  onClose: () => void;
  onJoined: () => void;
}) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [joined, setJoined] = useState(false);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }
    setError(null);
    setJoined(true);
    onJoined();
  };

  return (
    <Sheet title={COPY.join.title} open={open} onClose={onClose}>
      {joined ? (
        <div className="join__done">
          <span className="join__badge">+50 XP</span>
          <h2>{COPY.join.doneTitle}</h2>
          <p>{COPY.join.doneBody}</p>
        </div>
      ) : (
        <form className="join" onSubmit={submit} noValidate>
          <h2>{COPY.join.heading}</h2>
          <p>{COPY.join.body}</p>
          <label htmlFor="join-email" className="sr-only">
            Email address
          </label>
          <div className={`join__field${error ? " has-error" : ""}`}>
            <input
              id="join-email"
              type="email"
              autoComplete="email"
              placeholder="you@email.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "join-error" : undefined}
            />
            <button type="submit" className="pill pill--dark">
              Reserve my seat
            </button>
          </div>
          {error && (
            <p id="join-error" className="join__error" role="alert">
              {error}
            </p>
          )}
        </form>
      )}
    </Sheet>
  );
}

export function MenuSheet({
  open,
  onClose,
  onJoin,
}: {
  open: boolean;
  onClose: () => void;
  onJoin: () => void;
}) {
  return (
    <Sheet title="Menu" open={open} onClose={onClose}>
      <ul className="menu">
        {COPY.menu.map((item, index) => (
          <li key={item.label} style={{ animationDelay: `${index * 60}ms` }}>
            <a href={item.href} onClick={onClose}>
              <span className="menu__index">0{index + 1}</span>
              <span className="menu__label">{item.label}</span>
              <span className="menu__arrow" aria-hidden="true">
                →
              </span>
            </a>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="pill pill--dark pill--wide"
        onClick={() => {
          onClose();
          onJoin();
        }}
      >
        Join Beta
      </button>
    </Sheet>
  );
}

export function Dock({
  showToast,
  onJoin,
  onMenu,
  onOrb,
}: {
  showToast: boolean;
  onJoin: () => void;
  onMenu: () => void;
  onOrb: () => void;
}) {
  return (
    <div className="dock-wrap">
      <div className={`toast${showToast ? " is-visible" : ""}`} role="status">
        <span>{COPY.toast}</span>
        <button type="button" className="toast__cta" onClick={onJoin}>
          Start now
        </button>
      </div>
      <div className="dock">
        <button type="button" className="orb" onClick={onOrb} aria-label="About Orbit">
          <span className="orb__core" />
        </button>
        <button type="button" className="pill pill--dark pill--dock" onClick={onJoin}>
          <span className="pill__shine" aria-hidden="true" />
          Join Beta
        </button>
        <button type="button" className="glass-btn" onClick={onMenu} aria-label="Open menu">
          <span className="burger" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
