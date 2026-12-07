import { useId } from "react";
import { cn } from "@/lib/utils";

export interface IslandSceneProps {
  className?: string;
  /** Hide the rowboat (e.g. when the scene is used small). */
  showBoat?: boolean;
  /** Which side of the art to keep when the frame crops it. */
  anchor?: "center" | "right";
}

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

/** Rough painted edge of the ultramarine wash, built from a seeded jitter. */
function buildWashPath(): string {
  const rand = seeded(7);
  const points: string[] = [];
  const steps = 48;
  const top = -80;
  const bottom = 418;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const y = top + t * (bottom - top);
    const bulge = Math.sin(t * Math.PI * 1.6 + 0.6) * 46;
    const x = 300 + bulge + (rand() - 0.5) * 38 - Math.max(0, t - 0.8) * 160;
    points.push(`${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return `M${points.join(" L")} L900 ${bottom} L900 ${top}Z`;
}

const WASH_PATH = buildWashPath();

const TREE_BLOBS = (() => {
  const rand = seeded(19);
  return Array.from({ length: 26 }, () => {
    const angle = rand() * Math.PI * 2;
    const radius = rand() * 34;
    return {
      cx: 640 + Math.cos(angle) * radius * 1.35,
      cy: 352 + Math.sin(angle) * radius * 0.8,
      r: 10 + rand() * 14,
    };
  });
})();

/**
 * A white house and a vermilion tree on a still shore, with an ultramarine wash
 * torn across the paper, and a lone rower in the foreground.
 */
export function IslandScene({ className, showBoat = true, anchor = "center" }: IslandSceneProps) {
  const uid = useId().replace(/:/g, "");
  const roughId = `wash-rough-${uid}`;
  const foliageId = `foliage-${uid}`;
  const reflectId = `reflect-${uid}`;
  const fadeId = `fade-${uid}`;

  const scene = (
    <>
      <path
        d={WASH_PATH}
        className="fill-tide-700 dark:fill-tide-800"
        filter={`url(#${roughId})`}
      />
      {/* Shore */}
      <path d="M380 418c60-6 160-8 270-6 70 1 140 3 200 6Z" className="fill-[#1b1d22]" />
      {/* House */}
      <g>
        <path d="M478 330h120v84H478Z" className="fill-[#f1ece2]" />
        <path d="M468 334 538 286l70 48Z" className="fill-[#26282e]" />
        <path d="M478 334 538 292l60 42Z" className="fill-[#e7e0d2]" />
        <path d="M412 360h66v54h-66Z" className="fill-[#e9e3d7]" />
        <path d="M404 364 445 336l41 28Z" className="fill-[#26282e]" />
        <path d="M528 414v-30a12 12 0 0 1 24 0v30Z" className="fill-[#1b1d22]" />
        <rect x="496" y="348" width="12" height="14" className="fill-[#1b1d22]" />
        <rect x="432" y="378" width="10" height="12" className="fill-[#1b1d22]" />
      </g>
      {/* Vermilion tree */}
      <path d="M636 414c2-22 4-36 2-52" strokeWidth="4" fill="none" className="stroke-[#2a1c18]" />
      <g filter={`url(#${foliageId})`} className="fill-ember-500">
        {TREE_BLOBS.map((blob) => (
          <circle key={`${blob.cx}-${blob.cy}`} cx={blob.cx} cy={blob.cy} r={blob.r} />
        ))}
      </g>
    </>
  );

  return (
    <svg
      viewBox="0 0 800 640"
      preserveAspectRatio={anchor === "right" ? "xMaxYMid slice" : "xMidYMid slice"}
      className={cn("h-full w-full", className)}
      role="img"
      aria-label="A white house and a red tree on a still shore beside a deep blue painted sea, with a lone rower in a small boat."
    >
      <defs>
        <filter id={roughId} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="4" seed="4" />
          <feDisplacementMap in="SourceGraphic" scale="34" />
        </filter>
        <filter id={foliageId} x="-20%" y="-20%" width="140%" height="140%">
          <feTurbulence type="fractalNoise" baseFrequency="0.16" numOctaves="3" seed="9" />
          <feDisplacementMap in="SourceGraphic" scale="12" />
        </filter>
        <linearGradient id={fadeId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="white" stopOpacity="0.55" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </linearGradient>
        <mask id={reflectId}>
          <rect x="0" y="418" width="800" height="222" fill={`url(#${fadeId})`} />
        </mask>
      </defs>

      {scene}

      {/* Water and the mirrored reflection */}
      <g mask={`url(#${reflectId})`}>
        <g transform="translate(0 836) scale(1 -1)">{scene}</g>
      </g>
      <g fill="none" strokeLinecap="round" className="stroke-foreground/25">
        <path d="M60 470h90M210 492h60M380 452h140M600 480h120M140 540h70M470 560h110" />
      </g>

      {showBoat && (
        <g className="animate-drift">
          <path d="M150 432h70l-9 10h-52Z" className="fill-foreground" />
          <circle cx="186" cy="418" r="5" className="fill-foreground" />
          <path d="M182 422h8v10h-8Z" className="fill-foreground" />
          <path d="M168 426l38 14" strokeWidth="1.6" className="stroke-foreground" />
          <path
            d="M150 448c20 3 50 3 70 0"
            strokeWidth="1"
            fill="none"
            className="stroke-foreground/30"
          />
        </g>
      )}
    </svg>
  );
}
