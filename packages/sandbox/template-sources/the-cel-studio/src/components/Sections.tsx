import { type CSSProperties, useEffect, useRef, useState } from "react";
import { AWARDS, CLIENTS, NEWS, PRESS, PROJECTS, type Project, STUDIO } from "../content";
import { useScrollY, useViewportPosition } from "../hooks/useScroll";
import { useSectionProgress } from "../hooks/useSectionProgress";
import { easeOutCubic, lerp, range } from "../lib/math";
import { Artwork } from "./Artwork";
import { Label, Reveal } from "./Reveal";
import { Wordmark } from "./Wordmark";

function Arrow({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`arrow ${className}`} aria-hidden="true">
      <path d="M3 12h17M13 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.2" />
    </svg>
  );
}

export function Hero({ onPlay }: { onPlay: () => void }) {
  const y = useScrollY();
  const vh = typeof window === "undefined" ? 900 : window.innerHeight;
  const out = Math.min(1, y / vh);
  return (
    <>
      <section
        id="top"
        className="hero"
        data-theme="dark"
        aria-label={`${STUDIO.name} animation studio`}
      >
        <div
          className="hero__media"
          style={{ transform: `translateY(${y * 0.35}px) scale(${1 + out * 0.12})` }}
        >
          <Artwork variant="hero" slot="hero" />
        </div>
        <Wordmark
          className="hero__mark"
          registered
          style={{ transform: `translateY(${-out * 12}vh)` }}
        />
        <p className="hero__cue" style={{ opacity: 1 - out * 3 }}>
          SCROLL TO EXPLORE
        </p>
      </section>
      <section className="teaser" data-theme="dark" aria-label="Showreel teaser">
        <button
          type="button"
          className="teaser__btn"
          onClick={onPlay}
          data-cursor={`PLAY (${STUDIO.reelLength})`}
          aria-label={`Play showreel, ${STUDIO.reelLength}`}
        >
          <Artwork variant="teaser" slot="teaser" />
        </button>
      </section>
    </>
  );
}

export function ReelModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [playing, setPlaying] = useState(true);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      setPlaying(true);
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog ref={ref} className="reel-modal" onClose={onClose} aria-label="Showreel">
      <div className={`reel-modal__screen${playing ? "" : " is-paused"}`}>
        <Artwork variant="sky" slot="reel" label="Showreel" />
      </div>
      <div className="reel-modal__bar">
        <button type="button" onClick={() => setPlaying(!playing)}>
          {playing ? "PAUSE" : "PLAY"}
        </button>
        <span className={`reel-modal__progress${playing ? "" : " is-paused"}`} />
        <span>{STUDIO.reelLength}</span>
        <button type="button" onClick={onClose}>
          CLOSE ✕
        </button>
      </div>
    </dialog>
  );
}

export function Highlights() {
  return (
    <section id="work" className="highlights" data-theme="light">
      <Label>ABOUT THE CEL</Label>
      <Reveal text="Highlights" className="giant" />
      <div className="highlights__links">
        <a href="#work" className="ulink">
          The Work<sup>[{PROJECTS.length * 29 - 1}]</sup> <Arrow />
        </a>
        <a href="#studio" className="ulink">
          The Studio <Arrow />
        </a>
      </div>
    </section>
  );
}

function SafeAreas() {
  return (
    <div className="safe" aria-hidden="true">
      <div className="safe__overscan">
        <span>OVERSCAN</span>
        <b>1573 × 1094</b>
      </div>
      <div className="safe__crop">
        <span>CROP</span>
        <b>1448 × 969</b>
        <i className="safe__ratio">⇲ [ 16:9 ]</i>
        <i className="safe__zoom">100%</i>
      </div>
      <div className="safe__action">
        <span>ACTION SAFE</span>
        <b>1374 × 907</b>
      </div>
      <span className="safe__cross safe__cross--top" />
      <span className="safe__cross safe__cross--left" />
    </div>
  );
}

function ProjectCard({ project, index }: { project: Project; index: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const { enter, exit } = useViewportPosition(ref);
  const tilt = (index % 2 ? 1 : -1) * 5 * (1 - easeOutCubic(enter));
  const style = {
    transform: `translateY(${(1 - enter) * 10}vh) rotate(${tilt}deg) scale(${1 - exit * 0.06})`,
    filter: `brightness(${1 - exit * 0.35})`,
  } as CSSProperties;
  return (
    <div ref={ref} className="card-wrap">
      <article className="card" style={style} data-cursor="VIEW PROJECT">
        <header className="card__head">
          <h3>{project.title}</h3>
          <a href={`#${project.id}`} className="ulink card__link">
            View project <Arrow />
          </a>
        </header>
        <div className="card__frame">
          <Artwork
            variant={project.art}
            slot={project.id}
            className="card__art"
            label={project.title}
          />
          <SafeAreas />
        </div>
      </article>
    </div>
  );
}

export function ProjectStack() {
  return (
    <section className="stack" data-theme="light" aria-label="Selected work">
      {PROJECTS.map((project, i) => (
        <ProjectCard key={project.id} project={project} index={i} />
      ))}
    </section>
  );
}

export function Studio() {
  const collage = useRef<HTMLDivElement>(null);
  const { enter } = useViewportPosition(collage);
  return (
    <section id="studio" className="studio" data-theme="light">
      <div className="studio__banner">
        <Artwork variant="pop" slot="studio" />
      </div>
      <Label>MAKE YOUR MARK</Label>
      <Reveal text="The Studio" className="giant" />
      <div className="studio__grid">
        <div ref={collage} className="collage" aria-hidden="true">
          <div
            className="collage__card collage__card--a"
            style={{
              transform: `rotate(${lerp(-14, -4, enter)}deg) translateY(${(1 - enter) * 80}px)`,
            }}
          >
            <Artwork variant="desk" slot="collage-1" />
          </div>
          <div
            className="collage__card collage__card--b"
            style={{
              transform: `rotate(${lerp(16, 5, enter)}deg) translateY(${(1 - enter) * 160}px)`,
            }}
          >
            <Artwork variant="jungle" slot="collage-2" />
          </div>
        </div>
        <div className="studio__copy">
          <Label>THE LOWDOWN</Label>
          <p className="studio__lowdown">{STUDIO.lowdown}</p>
          <Label>AWARDS &amp; MENTIONS</Label>
          <div className="studio__lists">
            <ul>
              {AWARDS.map((a) => (
                <li key={a}>
                  <a href="#studio" className="ulink ulink--thin">
                    {a}
                  </a>
                </li>
              ))}
            </ul>
            <ul>
              {PRESS.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
          <blockquote className="studio__quote">
            <p>{STUDIO.quote.text}</p>
            <cite>– {STUDIO.quote.by}</cite>
          </blockquote>
        </div>
      </div>
    </section>
  );
}

export function Clients() {
  return (
    <section className="clients" data-theme="light" aria-labelledby="clients-label">
      <p className="label" id="clients-label">
        / CLIENTS + PARTNERS
      </p>
      <ul className="clients__list">
        {CLIENTS.map((c, i) => (
          <li key={c}>
            <span className="clients__name">{c}</span>
            {i < CLIENTS.length - 1 && <span className="slash"> / </span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Showreel({ onPlay }: { onPlay: () => void }) {
  const ref = useRef<HTMLElement>(null);
  const p = useSectionProgress(ref);
  const grow = easeOutCubic(range(p, 0.05, 0.75));
  return (
    <section ref={ref} className="showreel" data-theme="dark" aria-label="Showreel">
      <div className="showreel__pin">
        <Artwork variant="sky" slot="reel" />
        <button
          type="button"
          className="showreel__card"
          onClick={onPlay}
          data-cursor={`PLAY (${STUDIO.reelLength})`}
          style={{ width: `${lerp(36, 100, grow)}vw`, height: `${lerp(46, 100, grow)}vh` }}
        >
          <span className="showreel__meta">
            <span>SHOWREEL / 2026</span>
            <span>● {STUDIO.reelLength}</span>
            <span>
              {STUDIO.name} © {STUDIO.year}
            </span>
          </span>
          <span className="showreel__play">
            <span className="showreel__tri" aria-hidden="true" /> Reel
          </span>
        </button>
      </div>
    </section>
  );
}

export function News() {
  return (
    <section id="feed" className="news" data-theme="light">
      <Label>FROM THE STUDIO</Label>
      <div className="news__head">
        <Reveal text="News" className="giant" />
        <a href="#feed" className="ulink">
          See All<sup>[20]</sup> <Arrow />
        </a>
      </div>
      <div className="news__grid">
        {NEWS.map((item) => (
          <a key={item.id} href="#feed" className="news__card" data-cursor="READ MORE">
            <div className="news__media">
              <Artwork variant={item.art} slot={item.id} />
            </div>
            <p className="news__meta">/ STUDIO NEWS / {item.date}</p>
            <h3>{item.title}</h3>
          </a>
        ))}
      </div>
    </section>
  );
}

export function LetsTalk() {
  return (
    <section id="contact" className="talk" data-theme="light">
      <a href={`mailto:${STUDIO.email}`} className="talk__link">
        <span className="talk__text">Let&apos;s Talk</span>
        <Arrow className="talk__arrow" />
      </a>
    </section>
  );
}
