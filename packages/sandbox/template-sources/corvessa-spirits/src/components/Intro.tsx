import { useEffect, useRef, useState } from "react";
import { BRAND } from "../content";
import { Crest } from "./art";
import { BrushCanvas } from "./BrushCanvas";

type Phase = "loading" | "gate" | "denied" | "leaving";

const STORAGE_KEY = "corvessa:of-age";

// Storage can be blocked (private modes, sandboxed frames); the gate must still work.
function rememberedOfAge(): boolean {
  try {
    return sessionStorage.getItem(STORAGE_KEY) === "yes";
  } catch {
    return false;
  }
}

function rememberOfAge(): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, "yes");
  } catch {
    // Not remembered; the visitor will simply be asked again next visit.
  }
}

/** Ink-fill loader, then the legal drinking age gate. Calls onEnter once passed. */
export function Intro({ onEnter }: { onEnter: () => void }) {
  const [phase, setPhase] = useState<Phase>("loading");
  const [percent, setPercent] = useState(0);
  const yesRef = useRef<HTMLButtonElement>(null);

  // Move focus into the gate as soon as it appears, for keyboard and screen reader users.
  useEffect(() => {
    if (phase === "gate") yesRef.current?.focus();
  }, [phase]);

  useEffect(() => {
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 2200);
      setPercent(Math.round((1 - (1 - t) ** 3) * 100));
      if (t < 1) {
        frame = requestAnimationFrame(tick);
      } else if (rememberedOfAge()) {
        setPhase("leaving");
        window.setTimeout(onEnter, 900);
      } else {
        setPhase("gate");
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [onEnter]);

  const accept = () => {
    rememberOfAge();
    setPhase("leaving");
    window.setTimeout(onEnter, 900);
  };

  return (
    <div
      className={`intro intro--${phase}`}
      role="dialog"
      aria-modal="true"
      aria-label="Age verification"
    >
      <BrushCanvas />
      <div className="intro__inner">
        <Crest className="intro__crest" />
        <p className="intro__house">{BRAND.house}</p>
        {phase === "loading" || phase === "leaving" ? (
          <div className="loader" aria-live="polite">
            <span className="loader__word" data-text={BRAND.experience[1]}>
              <span className="loader__fill" style={{ clipPath: `inset(${100 - percent}% 0 0 0)` }}>
                {BRAND.experience[1]}
              </span>
              {BRAND.experience[1]}
            </span>
            <span className="loader__pct">{String(percent).padStart(3, "0")}</span>
          </div>
        ) : phase === "gate" ? (
          <div className="gatebox">
            <h1 className="gatebox__q">Are you of legal drinking age in your country?</h1>
            <div className="gatebox__actions">
              <button type="button" className="ink-btn" onClick={accept} ref={yesRef}>
                <span>Yes, pour me one</span>
              </button>
              <button
                type="button"
                className="ink-btn ink-btn--ghost"
                onClick={() => setPhase("denied")}
              >
                <span>Not yet</span>
              </button>
            </div>
            <p className="gatebox__small">By entering you agree to enjoy Corvessa responsibly.</p>
          </div>
        ) : (
          <div className="gatebox">
            <h1 className="gatebox__q">Come back when the night is yours.</h1>
            <button
              type="button"
              className="ink-btn ink-btn--ghost"
              onClick={() => setPhase("gate")}
            >
              <span>Go back</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
