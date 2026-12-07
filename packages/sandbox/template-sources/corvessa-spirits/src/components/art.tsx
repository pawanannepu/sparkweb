import { type CSSProperties, useId } from "react";

export const INK = "#121010";
export const PAPER = "#efe4d2";
export const RED = "#c82924";
export const BLOOD = "#592223";

/** Shared comic textures, mounted once at the top of the app. */
export function ComicDefs() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
      <defs>
        <pattern
          id="dots-red"
          width="7"
          height="7"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(30)"
        >
          <circle cx="3.5" cy="3.5" r="1.9" fill={RED} />
        </pattern>
        <pattern
          id="dots-ink"
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(30)"
        >
          <circle cx="3" cy="3" r="1.4" fill={INK} />
        </pattern>
        <pattern
          id="dots-paper"
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(30)"
        >
          <circle cx="3" cy="3" r="1.2" fill={PAPER} />
        </pattern>
        <pattern
          id="hatch"
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <line x1="0" y1="0" x2="0" y2="6" stroke={INK} strokeWidth="1.6" />
        </pattern>
        <filter id="ink-rough">
          <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" seed="3" />
          <feDisplacementMap in="SourceGraphic" scale="3" />
        </filter>
      </defs>
    </svg>
  );
}

export function Moon({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 200 200" className={className} style={style} aria-hidden="true">
      <circle cx="100" cy="100" r="80" fill={PAPER} />
      <circle cx="100" cy="100" r="80" fill="url(#dots-red)" opacity="0.35" />
      <circle cx="132" cy="84" r="72" fill="#1f1d1d" />
      <circle cx="66" cy="120" r="9" fill="#d9ccb5" />
      <circle cx="54" cy="84" r="5" fill="#d9ccb5" />
    </svg>
  );
}

const BUILDINGS = [
  [0, 230, 60],
  [55, 190, 50],
  [100, 250, 70],
  [165, 160, 44],
  [205, 215, 66],
  [300, 205, 52],
  [348, 240, 72],
  [415, 175, 48],
  [458, 225, 62],
  [515, 195, 45],
] as const;

export function Skyline({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 560 360"
      preserveAspectRatio="xMidYMax slice"
      className={className}
      aria-hidden="true"
    >
      <rect width="560" height="360" fill={RED} />
      <rect width="560" height="360" fill="url(#dots-ink)" opacity="0.18" />
      <g transform="translate(360 30)">
        <circle cx="60" cy="60" r="52" fill={PAPER} />
        <circle cx="82" cy="48" r="46" fill={RED} />
      </g>
      {BUILDINGS.map(([x, y, w]) => (
        <g key={x}>
          <rect x={x} y={y} width={w} height={360 - y} fill={INK} />
          {Array.from({ length: 6 }, (_, i) => (
            <rect
              key={i}
              x={x + 8 + (i % 2) * (w / 2 - 4)}
              y={y + 16 + Math.floor(i / 2) * 26}
              width="8"
              height="12"
              fill={(x + i) % 3 === 0 ? PAPER : BLOOD}
            />
          ))}
        </g>
      ))}
      <path
        d="M248 360 L248 150 L262 150 L262 110 L270 70 L278 110 L278 150 L292 150 L292 360 Z"
        fill={INK}
      />
      <path
        d="M236 360 L236 180 L246 168 L246 360 Z M294 360 L294 168 L304 180 L304 360 Z"
        fill={INK}
      />
      <rect x="0" y="330" width="560" height="30" fill={INK} />
    </svg>
  );
}

export function BarScene({ className }: { className?: string }) {
  const bottles = [40, 78, 112, 150, 300, 336, 372, 410, 446];
  return (
    <svg
      viewBox="0 0 520 360"
      preserveAspectRatio="xMidYMid slice"
      className={className}
      aria-hidden="true"
    >
      <rect width="520" height="360" fill={INK} />
      <rect y="70" width="520" height="6" fill={BLOOD} />
      <rect y="150" width="520" height="6" fill={BLOOD} />
      {bottles.map((x, i) => (
        <g key={x} transform={`translate(${x} ${i % 2 ? 96 : 20})`}>
          <rect x="6" width="8" height="14" fill={i % 3 ? BLOOD : RED} />
          <rect y="14" width="20" height="38" rx="4" fill={i % 3 ? BLOOD : RED} />
          <rect y="26" width="20" height="10" fill={PAPER} opacity="0.7" />
        </g>
      ))}
      <circle cx="260" cy="150" r="120" fill={RED} opacity="0.85" />
      <circle cx="260" cy="150" r="120" fill="url(#dots-ink)" opacity="0.35" />
      <path d="M190 360 C190 270 214 236 260 232 C306 236 330 270 330 360 Z" fill={INK} />
      <circle cx="260" cy="196" r="34" fill={INK} />
      <path d="M232 190 C240 160 290 158 292 192 C280 176 246 178 232 190 Z" fill={BLOOD} />
      <path
        d="M318 270 C340 240 350 200 342 150"
        stroke={INK}
        strokeWidth="22"
        strokeLinecap="round"
        fill="none"
      />
      <rect
        x="326"
        y="98"
        width="30"
        height="58"
        rx="6"
        fill={PAPER}
        transform="rotate(14 341 127)"
      />
      <rect
        x="326"
        y="98"
        width="30"
        height="58"
        rx="6"
        fill="url(#hatch)"
        opacity="0.4"
        transform="rotate(14 341 127)"
      />
      <rect y="300" width="520" height="60" fill={BLOOD} />
      <rect y="300" width="520" height="8" fill={RED} />
    </svg>
  );
}

export function Coupe({
  liquid = RED,
  level = 0.7,
  className,
  style,
}: {
  liquid?: string;
  level?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const uid = useId().replace(/:/g, "");
  const top = 40 + (1 - level) * 70;
  return (
    <svg viewBox="0 0 200 260" className={className} style={style} aria-hidden="true">
      <defs>
        <clipPath id={`bowl-${uid}`}>
          <path d="M20 40 Q100 40 180 40 Q170 120 100 124 Q30 120 20 40 Z" />
        </clipPath>
      </defs>
      <g clipPath={`url(#bowl-${uid})`}>
        <rect
          x="0"
          y={top}
          width="200"
          height="120"
          fill={liquid}
          style={{ transition: "y 0.25s ease" }}
        />
        <rect x="0" y={top} width="200" height="120" fill="url(#dots-ink)" opacity="0.2" />
        <ellipse cx="100" cy={top} rx="90" ry="6" fill="#ffffff" opacity="0.25" />
      </g>
      <path
        d="M20 40 Q30 120 100 124 Q170 120 180 40"
        fill="none"
        stroke={PAPER}
        strokeWidth="5"
        strokeLinecap="round"
      />
      <line x1="20" y1="40" x2="180" y2="40" stroke={PAPER} strokeWidth="5" strokeLinecap="round" />
      <path d="M100 124 L100 226" stroke={PAPER} strokeWidth="6" />
      <path
        d="M52 236 Q100 218 148 236"
        stroke={PAPER}
        strokeWidth="6"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M40 52 Q46 92 74 108"
        stroke="#fff"
        strokeOpacity="0.6"
        strokeWidth="4"
        fill="none"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Bottle({
  liquid = RED,
  label = "Corvessa",
  sub = "Notte",
  level = 0.85,
  className,
  style,
}: {
  liquid?: string;
  label?: string;
  sub?: string;
  level?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const uid = useId().replace(/:/g, "");
  const top = 110 + (1 - level) * 210;
  return (
    <svg viewBox="0 0 140 360" className={className} style={style} aria-hidden="true">
      <defs>
        <clipPath id={`glass-${uid}`}>
          <path d="M56 40 L84 40 L84 90 C84 104 118 110 118 140 L118 336 Q118 350 104 350 L36 350 Q22 350 22 336 L22 140 C22 110 56 104 56 90 Z" />
        </clipPath>
      </defs>
      <rect x="58" y="6" width="24" height="36" rx="4" fill={BLOOD} />
      <rect x="54" y="30" width="32" height="14" rx="3" fill={RED} />
      <path
        d="M56 40 L84 40 L84 90 C84 104 118 110 118 140 L118 336 Q118 350 104 350 L36 350 Q22 350 22 336 L22 140 C22 110 56 104 56 90 Z"
        fill="#1d1a1a"
      />
      <g clipPath={`url(#glass-${uid})`}>
        <rect
          x="0"
          y={top}
          width="140"
          height="360"
          fill={liquid}
          style={{ transition: "y 0.3s ease, fill 0.6s ease" }}
        />
        <rect x="0" y={top} width="140" height="360" fill="url(#dots-ink)" opacity="0.25" />
      </g>
      <path
        d="M56 40 L84 40 L84 90 C84 104 118 110 118 140 L118 336 Q118 350 104 350 L36 350 Q22 350 22 336 L22 140 C22 110 56 104 56 90 Z"
        fill="none"
        stroke={PAPER}
        strokeWidth="3"
      />
      <path
        d="M34 150 L34 320"
        stroke="#fff"
        strokeOpacity="0.35"
        strokeWidth="6"
        strokeLinecap="round"
      />
      <rect x="30" y="196" width="80" height="104" rx="4" fill={PAPER} />
      <rect
        x="34"
        y="200"
        width="72"
        height="96"
        rx="2"
        fill="none"
        stroke={INK}
        strokeWidth="1.5"
      />
      <circle cx="70" cy="226" r="14" fill="none" stroke={RED} strokeWidth="2.5" />
      <text
        x="70"
        y="232"
        textAnchor="middle"
        fontFamily="Grenze, serif"
        fontWeight="700"
        fontSize="16"
        fill={RED}
      >
        {label[0]}
      </text>
      <text
        x="70"
        y="262"
        textAnchor="middle"
        fontFamily="Grenze, serif"
        fontWeight="700"
        fontSize="13"
        letterSpacing="1.5"
        fill={INK}
      >
        {label.toUpperCase()}
      </text>
      <text
        x="70"
        y="281"
        textAnchor="middle"
        fontFamily="Cormorant Garamond, serif"
        fontStyle="italic"
        fontSize="12"
        fill={BLOOD}
      >
        {sub}
      </text>
    </svg>
  );
}

export function Burst({
  label,
  className,
  style,
}: {
  label: string;
  className?: string;
  style?: CSSProperties;
}) {
  const points = Array.from({ length: 28 }, (_, i) => {
    const r = i % 2 ? 38 : 50;
    const a = (i / 28) * Math.PI * 2;
    return `${50 + Math.cos(a) * r},${50 + Math.sin(a) * r}`;
  }).join(" ");
  return (
    <svg viewBox="0 0 100 100" className={className} style={style} role="img" aria-label={label}>
      <polygon points={points} fill={PAPER} stroke={INK} strokeWidth="3" />
      <text
        x="50"
        y="58"
        textAnchor="middle"
        fontFamily="Bangers, sans-serif"
        fontSize="22"
        fill={RED}
        transform="rotate(-10 50 50)"
      >
        {label}
      </text>
    </svg>
  );
}

/** Line-art hand offering a coupe, drawn in paper ink on the dark page. */
export function OfferingHand({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 420 300" className={className} style={style} aria-hidden="true">
      <g
        fill="none"
        stroke={PAPER}
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
        filter="url(#ink-rough)"
      >
        <path d="M0 250 C60 236 110 226 150 214 C170 208 186 196 204 188" />
        <path d="M0 296 C70 286 140 274 190 254 C220 242 246 232 270 214" />
        <path d="M204 188 C230 176 262 172 286 178 C300 182 300 196 286 198 C268 200 252 200 240 204" />
        <path d="M240 204 C266 204 296 206 312 214 C324 222 316 236 300 234 C282 232 262 230 250 232" />
        <path d="M250 232 C272 236 292 242 300 252 C306 262 294 270 280 264 C268 258 256 254 246 252" />
        <path d="M270 214 C250 230 246 248 252 262" />
        <path d="M150 214 C156 232 168 244 186 252" />
      </g>
      <g transform="translate(250 30) rotate(8)">
        <path d="M0 40 Q10 110 70 114 Q130 110 140 40 Z" fill={RED} />
        <path d="M0 40 Q10 110 70 114 Q130 110 140 40 Z" fill="url(#dots-ink)" opacity="0.25" />
        <path d="M0 40 Q10 110 70 114 Q130 110 140 40" fill="none" stroke={PAPER} strokeWidth="4" />
        <line x1="0" y1="40" x2="140" y2="40" stroke={PAPER} strokeWidth="4" />
        <path d="M70 114 L70 160" stroke={PAPER} strokeWidth="5" />
      </g>
    </svg>
  );
}

export function Crest({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <circle cx="32" cy="32" r="29" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle
        cx="32"
        cy="32"
        r="24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
        strokeDasharray="2 3"
      />
      <text
        x="32"
        y="42"
        textAnchor="middle"
        fontFamily="Grenze, serif"
        fontWeight="700"
        fontSize="30"
        fill="currentColor"
      >
        C
      </text>
    </svg>
  );
}
