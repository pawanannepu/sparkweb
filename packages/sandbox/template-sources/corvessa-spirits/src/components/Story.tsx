import { type CSSProperties, type ReactNode, useRef } from "react";
import { BRAND, STORY } from "../content";
import { useInView, useSectionProgress } from "../hooks/useSectionProgress";
import { easeInOutCubic, range } from "../lib/math";
import { BarScene, Coupe, Moon, PAPER, RED, Skyline } from "./art";
import { BrushCanvas } from "./BrushCanvas";

export function Opening({ ready }: { ready: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const p = useSectionProgress(ref);
  const fade = 1 - range(p, 0.28, 0.6);
  const [the, word, experience] = BRAND.experience;
  const last = experience?.slice(-1) ?? "";
  return (
    <section id="top" ref={ref} className="opening" aria-label={BRAND.experience.join(" ")}>
      <div className="pin">
        <BrushCanvas />
        <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
          <filter id="ink-bleed">
            <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="3" seed="9" />
            <feDisplacementMap in="SourceGraphic" scale="0">
              {ready && (
                <animate
                  attributeName="scale"
                  from="90"
                  to="0"
                  dur="2.4s"
                  fill="freeze"
                  calcMode="spline"
                  keySplines="0.2 0.8 0.2 1"
                  keyTimes="0;1"
                />
              )}
            </feDisplacementMap>
          </filter>
        </svg>
        {/* Scroll styles live on the wrapper: the title's own fade-in animation fills forwards and would override them. */}
        <div
          className="title-wrap"
          style={{ opacity: fade, transform: `translateY(${-p * 18}vh) scale(${1 - p * 0.12})` }}
        >
          <h1 className={`title${ready ? " is-ready" : ""}`}>
            <span className="title__the">{the}</span>
            <span className="title__word">{word}</span>
            <span className="title__word title__word--exp">
              {experience?.slice(0, -1)}
              <span className="title__swash">{last}</span>
            </span>
          </h1>
        </div>
        <Moon
          className="opening__moon"
          style={{
            transform: `translateY(${(1 - easeInOutCubic(range(p, 0.2, 0.95))) * 70}vh) rotate(${p * 20}deg)`,
          }}
        />
        <p
          className="opening__quote"
          style={{
            opacity: range(p, 0.62, 0.82),
            transform: `translateY(${(1 - range(p, 0.62, 0.82)) * 30}px)`,
          }}
        >
          <em>“Begin at midnight. Explain nothing at dawn.”</em>
        </p>
        <div className="scroll-cue" style={{ opacity: 1 - range(p, 0, 0.12) }} aria-hidden="true">
          <span>Scroll to begin</span>
          <i />
        </div>
      </div>
    </section>
  );
}

function Panel({
  index,
  children,
  className = "",
  tilt,
}: {
  index: number;
  children: ReactNode;
  className?: string;
  tilt: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, 0.35);
  return (
    <div
      ref={ref}
      className={`panel ${className}${seen ? " is-in" : ""}`}
      style={{ "--tilt": `${tilt}deg`, "--delay": `${index * 90}ms` } as CSSProperties}
    >
      {children}
    </div>
  );
}

function Caption({ text, place = "top" }: { text: string; place?: "top" | "bottom" }) {
  return (
    <p className={`caption caption--${place}`}>
      <span className="caption__type" style={{ "--chars": text.length } as CSSProperties}>
        {text}
      </span>
    </p>
  );
}

export function StoryPanels() {
  const [city, bar, glass, sfx] = STORY;
  return (
    <section id="story" className="story" aria-labelledby="story-title">
      <header className="story__head">
        <p className="eyebrow">Chapter I</p>
        <h2 id="story-title">The door with no sign</h2>
      </header>
      <div className="comic">
        <Panel index={0} className="panel--wide" tilt={-1.2}>
          <Skyline className="panel__art" />
          {city && <Caption text={city.caption} />}
        </Panel>
        <Panel index={1} tilt={1.4}>
          <BarScene className="panel__art" />
          {bar && <Caption text={bar.caption} place="bottom" />}
          {bar?.bubble && <p className="bubble">{bar.bubble}</p>}
        </Panel>
        <Panel index={2} className="panel--glass" tilt={-0.8}>
          <div className="panel__art panel__art--dots" />
          <Coupe className="panel__coupe" />
          {glass && <Caption text={glass.caption} />}
        </Panel>
        <Panel index={3} className="panel--sfx panel--wide" tilt={0.9}>
          <div className="door" aria-hidden="true">
            <span className="door__light" />
          </div>
          <p className="sfx" aria-hidden="true">
            {sfx?.sfx}
          </p>
          {sfx && <Caption text={sfx.caption} place="bottom" />}
        </Panel>
      </div>
    </section>
  );
}

export function MidnightClock() {
  const ref = useRef<HTMLElement>(null);
  const p = useSectionProgress(ref);
  const t = easeInOutCubic(range(p, 0.05, 0.7));
  const minutes = 45 + t * 15;
  const stamp = range(p, 0.7, 0.82);
  return (
    <section ref={ref} className="clock-section" aria-label="Midnight">
      <div className="pin pin--red">
        <div
          className="speedlines"
          style={{ opacity: 0.25 + t * 0.5, transform: `rotate(${p * 40}deg)` }}
        />
        <svg
          viewBox="0 0 300 300"
          className="clock"
          style={{ transform: `scale(${1 - stamp * 0.25})` }}
          aria-hidden="true"
        >
          <circle cx="150" cy="150" r="138" fill={PAPER} stroke="#121010" strokeWidth="8" />
          <circle cx="150" cy="150" r="138" fill="url(#dots-red)" opacity="0.25" />
          {Array.from({ length: 12 }, (_, i) => (
            <line
              key={i}
              x1="150"
              y1="22"
              x2="150"
              y2={i % 3 === 0 ? 48 : 38}
              stroke="#121010"
              strokeWidth={i % 3 === 0 ? 8 : 4}
              transform={`rotate(${i * 30} 150 150)`}
            />
          ))}
          <line
            x1="150"
            y1="150"
            x2="150"
            y2="78"
            stroke="#121010"
            strokeWidth="10"
            strokeLinecap="round"
            transform={`rotate(${(11 + minutes / 60) * 30} 150 150)`}
          />
          <line
            x1="150"
            y1="150"
            x2="150"
            y2="44"
            stroke={RED}
            strokeWidth="6"
            strokeLinecap="round"
            transform={`rotate(${minutes * 6} 150 150)`}
          />
          <circle cx="150" cy="150" r="10" fill="#121010" />
        </svg>
        <p className="clock-sfx clock-sfx--a" style={{ opacity: range(p, 0.3, 0.4) * (1 - stamp) }}>
          TICK
        </p>
        <p
          className="clock-sfx clock-sfx--b"
          style={{ opacity: range(p, 0.45, 0.55) * (1 - stamp) }}
        >
          TOCK
        </p>
        <h2
          className="mezzanotte"
          style={{
            opacity: stamp,
            transform: `scale(${2.2 - stamp * 1.2}) rotate(${-4 + stamp * 2}deg)`,
          }}
        >
          {BRAND.experience[1]}
          <small>(n.) midnight. the hour Corvessa was made for.</small>
        </h2>
      </div>
    </section>
  );
}
