import { type FormEvent, useRef, useState } from "react";
import { NAV, SOCIAL, STUDIO } from "../content";
import { useViewportPosition } from "../hooks/useScroll";
import { RollLink } from "./Header";
import { Label } from "./Reveal";
import { Wordmark } from "./Wordmark";

export function Footer() {
  const ref = useRef<HTMLDivElement>(null);
  const { enter } = useViewportPosition(ref);
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "error" | "done">("idle");
  const [credits, setCredits] = useState(false);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setState(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? "done" : "error");
  };

  return (
    <footer className="footer" data-theme="light">
      <div ref={ref} className="footer__markwrap">
        <Wordmark
          className="footer__mark"
          registered
          style={{ transform: `rotate(${-6 + enter * 3}deg) translateY(${(1 - enter) * 60}px)` }}
        />
      </div>
      <div className="footer__red" data-theme="dark">
        <div className="footer__grid">
          <div>
            <Label>REACH OUT</Label>
            <a href={`mailto:${STUDIO.email}`} className="footer__big ulink">
              {STUDIO.email}
            </a>
            <p className="footer__big">/ {STUDIO.phone}</p>
          </div>
          <div>
            <Label>FIND US</Label>
            <address>
              {STUDIO.address.map((line) => (
                <span key={line}>{line}</span>
              ))}
            </address>
          </div>
          <div>
            <Label>SOCIAL</Label>
            <ul>
              {SOCIAL.map((s) => (
                <li key={s}>
                  <RollLink label={s} href="#top" />
                </li>
              ))}
            </ul>
          </div>
          <div>
            <Label>NAV</Label>
            <ul>
              {NAV.map((n) => (
                <li key={n}>
                  <RollLink label={n} href={`#${n.toLowerCase()}`} />
                </li>
              ))}
            </ul>
          </div>
        </div>
        <form
          className={`newsletter${state === "error" ? " has-error" : ""}`}
          onSubmit={submit}
          noValidate
        >
          <label htmlFor="newsletter-email" className="sr-only">
            Newsletter email
          </label>
          {state === "done" ? (
            <p className="newsletter__done" role="status">
              Subscribed. See you in the next drop.
            </p>
          ) : (
            <>
              <input
                id="newsletter-email"
                type="email"
                placeholder="Newsletter"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={state === "error" || undefined}
              />
              <button type="submit" aria-label="Subscribe">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    d="M3 12h17M13 5l7 7-7 7"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                  />
                </svg>
              </button>
            </>
          )}
        </form>
        <div className="footer__bottom">
          <span>
            © {STUDIO.legal.toUpperCase()} {new Date().getFullYear()}
          </span>
          <span className="slash">/</span>
          <button type="button" onClick={() => setCredits(!credits)} aria-expanded={credits}>
            SITE CREDITS
          </button>
          <span className="slash">/</span>
          <a href="#top">PRIVACY</a>
          <span className="slash">/</span>
          <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>
            UP
          </button>
        </div>
        {credits && (
          <p className="footer__credits">
            ● Site Design / Your Name ● Development / Your Name ● Built with Sparkweb
          </p>
        )}
      </div>
    </footer>
  );
}
