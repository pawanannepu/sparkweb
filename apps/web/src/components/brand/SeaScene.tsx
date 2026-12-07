import { useId } from "react";
import { cn } from "@/lib/utils";

export interface SeaSceneProps {
  className?: string;
  /** Hide the gulls, e.g. when a headline sits over the sky. */
  showBirds?: boolean;
}

const HORIZON_Y = 420;
/** The whale is drawn at waterline 372; scale it down and set it off to the right. */
const WHALE_SCALE = 0.64;
const WHALE_TRANSFORM = `translate(458 ${HORIZON_Y - 372 * WHALE_SCALE}) scale(${WHALE_SCALE})`;

/**
 * One continuous silhouette of the humpback, facing right: head, back, and a tail stock
 * that sweeps up out of the water toward the fluke. The sea covers everything below 372.
 */
const WHALE_BODY =
  "M352 238C380 290 430 340 476 344C520 340 560 306 640 288C720 270 820 264 872 280C920 294 944 326 940 360C936 400 900 420 840 432C700 448 540 446 470 428C420 414 380 380 360 330C350 304 340 278 335 252Z";
/** Where the tail stock ends and how the fluke is turned, in whale coordinates. */
const FLUKE_TRANSFORM = "translate(344 245) rotate(-40) scale(0.8)";
/** The fluke, drawn upright around its own stem at the origin; FLUKE_TRANSFORM tilts it. */
const WHALE_FLUKE =
  "M-11 14C-13 -6-30-22-62-30C-86-36-104-32-118-42C-100-56-70-68-40-66C-20-64-8-58 0-48C8-58 20-64 40-66C70-68 100-56 118-42C104-32 86-36 62-30C30-22 13-6 11 14Z";

/** Deterministic pseudo-random sequence so server and client render the same art. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

const rand = seeded(42);
const FISH = Array.from({ length: 34 }, () => ({
  x: 70 + rand() * 1080,
  y: HORIZON_Y + 70 + rand() * 210,
  s: 0.6 + rand() * 0.9,
  flip: rand() > 0.55,
}));
const SPECKS = Array.from({ length: 70 }, () => ({
  x: rand() * 1200,
  y: HORIZON_Y + 20 + rand() * 260,
  r: 0.6 + rand() * 1.3,
}));
const WHALE_DOTS = Array.from({ length: 300 }, () => ({
  x: 330 + rand() * 610,
  y: 232 + rand() * 160,
  r: 0.6 + rand() * 1.1,
}));
/** Knobbly tubercles along the top of the head. */
const TUBERCLES = Array.from({ length: 11 }, (_, i) => ({
  x: 820 + i * 9 + rand() * 4,
  y: 276 + i * 4.2 + rand() * 4,
  r: 2 + rand() * 1.6,
}));
/** Spray from the blowhole, a loose heart-shaped plume. */
const MIST = Array.from({ length: 46 }, () => {
  const side = rand() > 0.5 ? 1 : -1;
  const t = rand();
  return {
    x: 742 + side * (8 + t * 46 + rand() * 14),
    y: 270 - t * 96 - rand() * 18 + t * t * 30,
    r: 1.2 + rand() * 3.2 * (0.4 + t),
  };
});
/** Water running off the fluke tips. */
const DRIPS = [
  { x: 398, y: 178, r: 2.1 },
  { x: 401, y: 206, r: 1.6 },
  { x: 399, y: 236, r: 1.2 },
  { x: 249, y: 296, r: 2 },
  { x: 246, y: 322, r: 1.5 },
  { x: 250, y: 348, r: 1.1 },
];

/**
 * Editorial hero illustration: a giant vermilion humpback surfacing through a printed
 * ultramarine sea, spout rising and fluke raised, under a paper moon.
 */
export function SeaScene({ className, showBirds = true }: SeaSceneProps) {
  const uid = useId().replace(/:/g, "");
  const seaId = `sea-${uid}`;
  const rayId = `ray-${uid}`;
  const whaleClip = `whale-${uid}`;
  const hatchId = `hatch-${uid}`;

  return (
    <svg
      viewBox="0 0 1200 660"
      preserveAspectRatio="xMidYMid slice"
      className={cn("h-full w-full", className)}
      role="img"
      aria-label="A giant red humpback whale surfaces under a pale moon, its spout rising and its tail raised above a deep blue sea."
    >
      <defs>
        <linearGradient id={seaId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="[stop-color:#2a5a6e] dark:[stop-color:#1d4b5f]" />
          <stop offset="0.35" className="[stop-color:#163f52] dark:[stop-color:#123446]" />
          <stop offset="1" className="[stop-color:#07141d] dark:[stop-color:#050d16]" />
        </linearGradient>
        <linearGradient id={rayId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e9f1ee" stopOpacity="0.28" />
          <stop offset="1" stopColor="#e9f1ee" stopOpacity="0" />
        </linearGradient>
        <pattern id={hatchId} width="7" height="7" patternUnits="userSpaceOnUse">
          <path d="M0 3.5h7" stroke="#0b0d12" strokeOpacity="0.55" strokeWidth="1.2" />
        </pattern>
        <clipPath id={whaleClip}>
          <path d={WHALE_BODY} />
        </clipPath>
      </defs>

      {/* Sky: clouds as layered paper washes */}
      <g className="fill-foreground/[0.06] dark:fill-foreground/[0.05]">
        <ellipse cx="300" cy="250" rx="260" ry="70" />
        <ellipse cx="420" cy="205" rx="170" ry="70" />
        <ellipse cx="230" cy="200" rx="110" ry="56" />
        <ellipse cx="980" cy="300" rx="260" ry="64" />
        <ellipse cx="1060" cy="250" rx="150" ry="62" />
      </g>
      <g className="fill-background/70">
        <ellipse cx="350" cy="236" rx="160" ry="40" />
        <ellipse cx="1020" cy="286" rx="150" ry="34" />
      </g>

      {/* Moon */}
      <circle cx="860" cy="112" r="50" className="fill-[#f6f0e4] dark:fill-[#efe6d2]" />
      <circle
        cx="860"
        cy="112"
        r="50"
        fill="none"
        strokeWidth="1"
        className="stroke-foreground/15 dark:stroke-transparent"
      />
      <circle cx="860" cy="112" r="78" className="fill-[#f6f0e4]/0 dark:fill-[#efe6d2]/[0.06]" />

      {/* Birds */}
      {showBirds && (
        <g fill="none" strokeWidth="2" strokeLinecap="round" className="stroke-foreground/70">
          <path d="M770 120q8-8 16 0q8-8 16 0" />
          <path d="M842 150q6-6 12 0q6-6 12 0" />
          <path d="M700 168q5-5 10 0q5-5 10 0" />
          <path d="M1088 214q6-6 12 0q6-6 12 0" />
        </g>
      )}

      {/* Humpback: fluke and head break the surface; the sea is printed over the rest */}
      <g transform={WHALE_TRANSFORM}>
        {/* Long pectoral fin, glimpsed beneath the surface */}
        <path
          d="M700 404c-30 26-74 58-132 80-20 8-30 0-18-12 34-30 82-60 128-80Z"
          className="fill-ember-700"
        />

        {/* Fluke, at the end of the tail stock (drawn first so the stock overlaps its root) */}
        <g transform={FLUKE_TRANSFORM}>
          <g className="animate-fluke">
            <path d={WHALE_FLUKE} className="fill-ember-600" />
            <path
              d="M0-48C-2-30-4-12-6 8"
              fill="none"
              strokeWidth="1.6"
              className="stroke-ember-800/40"
            />
            <path
              d="M-112-44C-92-56-66-64-42-63M112-44C92-56 66-64 42-63"
              fill="none"
              strokeWidth="2.6"
              strokeLinecap="round"
              className="stroke-[#f6f0e4]/70"
            />
          </g>
        </g>
        <g className="fill-[#e9f1ee]/70">
          {DRIPS.map((d) => (
            <circle key={`${d.x}-${d.y}`} cx={d.x} cy={d.y} r={d.r} />
          ))}
        </g>

        {/* Body */}
        <path d={WHALE_BODY} className="fill-ember-500" />
        <g clipPath={`url(#${whaleClip})`}>
          {/* Shaded band along the back and tail stock */}
          <path
            d="M346 230C380 290 430 340 476 344C520 340 560 306 640 288C720 270 820 264 872 280C900 288 920 300 934 318C910 306 890 300 872 298C820 286 720 292 642 308C562 326 522 360 476 364C424 362 372 306 346 230Z"
            className="fill-ember-700/35"
          />
          <g className="fill-ember-800/50">
            {WHALE_DOTS.map((dot) => (
              <circle key={`${dot.x}-${dot.y}`} cx={dot.x} cy={dot.y} r={dot.r} />
            ))}
          </g>
          {/* Throat pleats */}
          <g fill="none" strokeWidth="1.3" strokeLinecap="round" className="stroke-ember-900/45">
            <path d="M936 354c-62 8-132 10-196 6" />
            <path d="M936 364c-66 9-140 11-210 7" />
          </g>
          {/* Hatching for the submerged half */}
          <path d="M360 376h600v120H360Z" fill={`url(#${hatchId})`} />
        </g>
        {/* Mouth line, sweeping up to the eye */}
        <path
          d="M940 340c-52 12-108 16-156 12-14-1-22-6-26-14"
          fill="none"
          strokeWidth="2.6"
          strokeLinecap="round"
          className="stroke-ember-900/70"
        />
        <g className="fill-ember-300/70">
          {TUBERCLES.map((t) => (
            <circle key={`${t.x}-${t.y}`} cx={t.x} cy={t.y} r={t.r} />
          ))}
        </g>
        {/* Eye */}
        <circle cx="770" cy="318" r="8.5" className="fill-[#f6f0e4]" />
        <circle cx="772" cy="319" r="5" className="fill-[#0b0d12]" />
        <circle cx="770.5" cy="317" r="1.4" className="fill-[#f6f0e4]" />

        {/* Spout */}
        <g className="animate-spout">
          <path
            d="M740 274c-4-26-16-50-38-66-14-10-30-10-36 0 22 2 40 22 52 52 6 14 12 18 22 14Z"
            className="fill-[#f6f0e4]/45"
          />
          <path
            d="M748 274c4-26 16-50 38-66 14-10 30-10 36 0-22 2-40 22-52 52-6 14-12 18-22 14Z"
            className="fill-[#f6f0e4]/45"
          />
          <path d="M742 274c-6-40-4-78 4-104 8 26 10 64 4 104Z" className="fill-[#f6f0e4]/30" />
          <g className="fill-[#f6f0e4]/60">
            {MIST.map((m) => (
              <circle key={`${m.x}-${m.y}`} cx={m.x} cy={m.y} r={m.r} />
            ))}
          </g>
        </g>

        {/* Foam where the whale meets the water */}
        <g fill="none" strokeLinecap="round" className="stroke-[#f6f0e4]">
          <path
            d="M392 372c20-6 34-4 48 0M900 370c18-8 34-8 48-2"
            strokeWidth="3"
            strokeOpacity="0.8"
          />
          <path
            d="M368 374c10-6 20-6 30-2M410 372c10-4 20-4 30 2"
            strokeWidth="2.4"
            strokeOpacity="0.8"
          />
          <path d="M930 360c10-4 22-2 30 6" strokeWidth="2" strokeOpacity="0.5" />
        </g>
      </g>

      {/* Sea */}
      <rect x="0" y={HORIZON_Y} width="1200" height="300" fill={`url(#${seaId})`} opacity="0.93" />
      <g className="animate-swell" fill="none" stroke="#e9f1ee" strokeLinecap="round">
        <path
          d={`M-40 ${HORIZON_Y + 1}c40-6 80-6 120 0s80 6 120 0 80-6 120 0 80 6 120 0 80-6 120 0 80 6 120 0 80-6 120 0 80 6 120 0 80-6 120 0 80 6 120 0 80-6 120 0`}
          strokeOpacity="0.85"
          strokeWidth="2.2"
        />
        <path
          d={`M-40 ${HORIZON_Y + 16}c50-5 100-5 150 0s100 5 150 0 100-5 150 0 100 5 150 0 100-5 150 0 100 5 150 0 100-5 150 0 100 5 150 0 100-5 150 0`}
          strokeOpacity="0.22"
        />
        <path
          d={`M-40 ${HORIZON_Y + 34}c60-4 120-4 180 0s120 4 180 0 120-4 180 0 120 4 180 0 120-4 180 0 120 4 180 0 120-4 180 0`}
          strokeOpacity="0.12"
        />
      </g>

      {/* Light shafts */}
      <g fill={`url(#${rayId})`} transform="translate(150 0)">
        <path d={`M520 ${HORIZON_Y}h40l-90 300h-70Z`} />
        <path d={`M640 ${HORIZON_Y}h26l-10 300h-60Z`} />
        <path d={`M740 ${HORIZON_Y}h50l90 300h-90Z`} />
        <path d={`M860 ${HORIZON_Y}h20l120 300h-50Z`} opacity="0.6" />
      </g>

      {/* Marine snow and a school of fish */}
      <g fill="#e9f1ee" fillOpacity="0.35">
        {SPECKS.map((speck) => (
          <circle key={`${speck.x}-${speck.y}`} cx={speck.x} cy={speck.y} r={speck.r} />
        ))}
      </g>
      <g fill="#081219" fillOpacity="0.75">
        {FISH.map((fish) => (
          <path
            key={`${fish.x}-${fish.y}`}
            transform={`translate(${fish.x} ${fish.y}) scale(${fish.flip ? -fish.s : fish.s} ${fish.s})`}
            d="M0 0c5-4 12-4 16 0-4 4-11 4-16 0Zm16 0 5-4v8Z"
          />
        ))}
      </g>

      {/* Seabed rocks */}
      <g fill="#050b10">
        <path d="M0 660V560c30-20 50-60 90-70 30-8 40 20 70 18 40-4 50 40 90 50 30 8 40 40 60 102Z" />
        <path d="M900 660c20-50 40-80 80-90 30-8 50 10 80 0 40-14 60-40 90-36 20 2 34 14 50 26v100Z" />
      </g>
    </svg>
  );
}
