import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import { COPY } from "../content";
import { easeInOutCubic, easeOutCubic, lerp, range, windowed } from "../lib/math";
import { Column } from "./Column";
import { Hand } from "./Hand";
import { Petals } from "./Petals";

const layer = (opacity: number, extra?: CSSProperties): CSSProperties => ({
  opacity,
  visibility: opacity <= 0.001 ? "hidden" : "visible",
  ...extra,
});

export function BelievedScene({ progress }: { progress: number }) {
  const out = range(progress, 0.12, 0.22);
  return (
    <section className="scene scene--believed" style={layer(1 - out)} aria-label="Chapter one">
      <h2
        className="believed"
        style={{ transform: `scale(${1 + out * 0.5})`, filter: `blur(${out * 12}px)` }}
      >
        <span className="believed__you">{COPY.believed.lead}</span>
        <span className="believed__word">
          <span className="believed__script">{COPY.believed.script}</span>
          {COPY.believed.rest}
        </span>
      </h2>
    </section>
  );
}

export function PromiseScene({ progress }: { progress: number }) {
  const opacity = range(progress, 0.13, 0.21) * (1 - range(progress, 0.46, 0.56));
  const rise = easeOutCubic(range(progress, 0.15, 0.32));
  const reach = easeInOutCubic(range(progress, 0.32, 0.5));
  const scatter = range(progress, 0.18, 0.5);
  const coins = useMemo(
    () =>
      COPY.coins.map((glyph, i) => {
        const angle = (i / COPY.coins.length) * Math.PI * 2 + 0.4;
        return { glyph, angle, distance: 120 + (i % 3) * 60, depth: 0.6 + (i % 4) * 0.25 };
      }),
    []
  );

  return (
    <section className="scene scene--promise" style={layer(opacity)} aria-label="Chapter two">
      <div className="promise__glow" />
      <div
        className="promise__hand"
        style={{
          transform: `translate(${lerp(-10, -38, reach)}vw, ${lerp(70, 6, rise) - reach * 18}vh) rotate(${lerp(-78, -22, reach)}deg)`,
        }}
      >
        <Hand tone="jade" />
      </div>
      {coins.map((coin) => {
        const d = coin.distance + scatter * 520 * coin.depth;
        const x = Math.cos(coin.angle + scatter * 1.2) * d;
        const y = Math.sin(coin.angle + scatter * 1.2) * d * 0.6 - rise * 40;
        return (
          <span
            key={coin.glyph}
            className="coin"
            aria-hidden="true"
            style={{
              transform: `translate(${x}px, ${y}px) scale(${coin.depth}) rotateY(${scatter * 540 + coin.angle * 60}deg)`,
              filter: coin.depth > 1.2 ? "blur(3px)" : undefined,
              opacity: 1 - range(progress, 0.4, 0.5),
            }}
          >
            {coin.glyph}
          </span>
        );
      })}
      <p
        className="promise__a"
        style={layer(windowed(progress, 0.2, 0.26, 0.42, 0.5), {
          transform: `translateY(${(1 - range(progress, 0.2, 0.28)) * 30}px)`,
        })}
      >
        <span className="script-cap">{COPY.promise.a[0]}</span>
        {COPY.promise.a.slice(1)}
        <small>{COPY.promise.b}</small>
      </p>
      <p
        className="promise__b"
        style={layer(windowed(progress, 0.27, 0.33, 0.42, 0.5), {
          transform: `translateY(${(1 - range(progress, 0.27, 0.35)) * 30}px)`,
        })}
      >
        <small>{COPY.promise.c}</small>
        <span className="script-cap">{COPY.promise.d[0]?.toUpperCase()}</span>
        {COPY.promise.d.slice(1)}
      </p>
    </section>
  );
}

const HOLD_MS = 1600;

export interface GardenSceneProps {
  progress: number;
  connected: boolean;
  onConnected: () => void;
}

export function GardenScene({ progress, connected, onConnected }: GardenSceneProps) {
  const opacity = range(progress, 0.42, 0.56);
  const approach = easeInOutCubic(range(progress, 0.5, 0.9));
  const zoom = 1.18 - range(progress, 0.44, 0.95) * 0.18;
  const canHold = progress > 0.88 && !connected;
  const [hold, setHold] = useState(0);
  const holding = useRef(false);

  useEffect(() => {
    if (!canHold) return;
    let frame = 0;
    let last = performance.now();
    let value = 0;
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      value = holding.current ? Math.min(1, value + dt / HOLD_MS) : Math.max(0, value - dt / 500);
      setHold(value);
      if (value >= 1) {
        holding.current = false;
        onConnected();
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [canHold, onConnected]);

  const press = (on: boolean) => {
    holding.current = on;
  };
  const gap = connected ? 0 : lerp(1, 0.18, approach) * (1 - hold * 0.6);

  return (
    <section
      className={`scene scene--garden${connected ? " is-connected" : ""}`}
      style={layer(opacity)}
      aria-label="Chapter three"
    >
      <div className="garden" style={{ transform: `scale(${zoom})` }}>
        <div className="sky">
          <span className="cloud cloud--a" />
          <span className="cloud cloud--b" />
          <span className="cloud cloud--c" />
          <span className="cloud cloud--d" />
        </div>
        <div className="rays" style={{ opacity: 0.45 + approach * 0.4 + hold * 0.3 }} />
        <Landscape />
        <Column className="column column--left" broken />
        <Column className="column column--right" />
      </div>
      <Petals count={80} intensity={opacity} />
      <p className="garden__job" style={layer(windowed(progress, 0.46, 0.52, 0.6, 0.68))}>
        <span className="script-cap">{COPY.promise.job[0]}</span>
        {COPY.promise.job.slice(1)}
      </p>
      <div className="reach" aria-hidden="true">
        <div
          className="reach__hand reach__hand--left"
          style={{ transform: `translateX(${-gap * 46}vw)` }}
        >
          <Hand tone="jade" />
        </div>
        <div
          className="reach__hand reach__hand--right"
          style={{ transform: `translateX(${gap * 46}vw) scaleX(-1)` }}
        >
          <Hand tone="skin" />
        </div>
        <div className="spark" style={{ "--hold": hold } as CSSProperties}>
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="44" className="spark__track" />
            <circle
              cx="60"
              cy="60"
              r="44"
              className="spark__fill"
              pathLength={1}
              style={{ strokeDashoffset: 1 - hold }}
            />
          </svg>
        </div>
      </div>
      <div className="mist" />
      {canHold && (
        <button
          type="button"
          className="hold-zone"
          onPointerDown={() => press(true)}
          onPointerUp={() => press(false)}
          onPointerLeave={() => press(false)}
          onKeyDown={(event) => {
            if (event.key === " " || event.key === "Enter") {
              event.preventDefault();
              press(true);
            }
          }}
          onKeyUp={() => press(false)}
          aria-label="Press and hold to connect"
        />
      )}
      {connected && (
        <div className="final">
          <h1 className="wordmark">{COPY.brand}</h1>
          <p className="final__kicker">{COPY.final.kicker}</p>
          <p className="final__line">{COPY.final.line}</p>
        </div>
      )}
    </section>
  );
}

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function Landscape() {
  const flowers = useMemo(() => {
    const rand = seeded(7);
    const palette = ["#f7a8c8", "#e58fd0", "#b99be8", "#fff4f8", "#f4c2d8", "#d77bb0"];
    const inPond = (x: number, y: number) => x > 380 && x < 1240 && y > 676 && y < 796;
    return Array.from({ length: 320 }, (_, i) => {
      const band = rand();
      return {
        id: i,
        x: rand() * 1600,
        y: 630 + band * 270,
        r: 2 + band * 6 * rand() + 1,
        color: palette[Math.floor(rand() * palette.length)] ?? "#fff",
      };
    }).filter((f) => !inPond(f.x, f.y));
  }, []);

  return (
    <svg
      className="landscape"
      viewBox="0 0 1600 900"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="meadow" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c7dc9a" />
          <stop offset="1" stopColor="#6fa864" />
        </linearGradient>
        <linearGradient id="pond" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e9f7f4" />
          <stop offset="1" stopColor="#9fd0cf" />
        </linearGradient>
        <filter id="haze">
          <feGaussianBlur stdDeviation="6" />
        </filter>
      </defs>
      <path
        d="M0 560 C220 500 420 540 640 520 C860 500 1040 470 1260 510 C1420 540 1520 520 1600 530 L1600 900 L0 900 Z"
        fill="#b9d3a6"
        filter="url(#haze)"
        opacity="0.8"
      />
      <path
        d="M0 610 C260 570 520 600 760 590 C1000 580 1240 560 1600 600 L1600 900 L0 900 Z"
        fill="url(#meadow)"
      />
      <path
        d="M380 700 C520 660 1080 660 1240 700 C1300 740 1180 790 800 792 C460 790 300 750 380 700 Z"
        fill="url(#pond)"
      />
      <path
        d="M480 712 C640 690 980 690 1140 716"
        stroke="#ffffff"
        strokeOpacity="0.7"
        strokeWidth="3"
        fill="none"
      />
      {flowers.map((f) => (
        <circle key={f.id} cx={f.x} cy={f.y} r={f.r} fill={f.color} opacity={0.9} />
      ))}
    </svg>
  );
}
