import { type CSSProperties, useId } from "react";

type Tone = "jade" | "skin";

const TONES: Record<Tone, { light: string; mid: string; dark: string; rim: string }> = {
  jade: { light: "#c9ff8f", mid: "#4fd35a", dark: "#16823b", rim: "#e9ffd0" },
  skin: { light: "#ffe2cc", mid: "#e0a688", dark: "#9c624a", rim: "#fff4ea" },
};

// Finger strokes in a 520 x 260 box; the hand reaches to the right.
const FINGERS = [
  { d: "M292 150 Q326 160 350 174 Q361 183 358 196", w: 19 },
  { d: "M298 139 Q346 146 380 161 Q396 171 396 186", w: 21 },
  { d: "M302 126 Q358 126 404 140 Q425 148 432 165", w: 22 },
] as const;
const INDEX = { d: "M300 112 Q362 100 420 110 Q447 116 466 130", w: 22 };
const THUMB = { d: "M246 104 Q288 82 330 90", w: 24 };

export interface HandProps {
  tone?: Tone;
  className?: string;
  style?: CSSProperties;
}

/** A soft, clay-like hand built from round-capped strokes, so it scales crisply. */
export function Hand({ tone = "jade", className, style }: HandProps) {
  const uid = useId().replace(/:/g, "");
  const colors = TONES[tone];
  const fill = `url(#hand-fill-${uid})`;
  const shine = (d: string, w: number, key: string) => (
    <path
      key={key}
      d={d}
      stroke={colors.rim}
      strokeOpacity={0.55}
      strokeWidth={w * 0.28}
      strokeLinecap="round"
      fill="none"
      transform="translate(0 -5)"
      filter={`url(#hand-soft-${uid})`}
    />
  );

  return (
    <svg viewBox="0 0 520 260" className={className} style={style} aria-hidden="true">
      <defs>
        <linearGradient
          id={`hand-fill-${uid}`}
          x1="0"
          y1="70"
          x2="0"
          y2="210"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor={colors.light} />
          <stop offset="0.45" stopColor={colors.mid} />
          <stop offset="1" stopColor={colors.dark} />
        </linearGradient>
        <radialGradient id={`hand-palm-${uid}`} cx="0.45" cy="0.3" r="0.8">
          <stop offset="0" stopColor={colors.light} />
          <stop offset="0.55" stopColor={colors.mid} />
          <stop offset="1" stopColor={colors.dark} />
        </radialGradient>
        <filter id={`hand-soft-${uid}`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="2.4" />
        </filter>
        <filter id={`hand-shadow-${uid}`} x="-20%" y="-30%" width="140%" height="170%">
          <feDropShadow
            dx="0"
            dy="14"
            stdDeviation="12"
            floodColor={colors.dark}
            floodOpacity="0.35"
          />
        </filter>
      </defs>
      <g filter={`url(#hand-shadow-${uid})`}>
        {FINGERS.map((f) => (
          <path
            key={f.d}
            d={f.d}
            stroke={fill}
            strokeWidth={f.w}
            strokeLinecap="round"
            fill="none"
          />
        ))}
        <path d="M-60 156 L232 128" stroke={fill} strokeWidth={84} strokeLinecap="round" />
        <ellipse
          cx="266"
          cy="128"
          rx="62"
          ry="44"
          transform="rotate(-6 266 128)"
          fill={`url(#hand-palm-${uid})`}
        />
        <path d={INDEX.d} stroke={fill} strokeWidth={INDEX.w} strokeLinecap="round" fill="none" />
        <path d={THUMB.d} stroke={fill} strokeWidth={THUMB.w} strokeLinecap="round" fill="none" />
      </g>
      {FINGERS.map((f) => shine(f.d, f.w, `s-${f.d}`))}
      {shine(INDEX.d, INDEX.w, "s-index")}
      {shine(THUMB.d, THUMB.w, "s-thumb")}
      {shine("M-40 140 L230 114", 60, "s-arm")}
    </svg>
  );
}
