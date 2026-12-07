import { useId } from "react";
import { cn } from "@/lib/utils";

/**
 * An empty horizon: a low vermilion sun, a long ultramarine sea and a single
 * small boat drifting far from any shore. Used for "lost" and error states.
 */
export function DriftScene({ className }: { className?: string }) {
  const uid = useId().replace(/:/g, "");
  const seaId = `drift-sea-${uid}`;
  const sunClip = `drift-sun-${uid}`;

  return (
    <svg
      viewBox="0 0 800 520"
      preserveAspectRatio="xMidYMid slice"
      className={cn("h-full w-full", className)}
      role="img"
      aria-label="A small boat drifts alone on an open sea beneath a low red sun."
    >
      <defs>
        <linearGradient id={seaId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="[stop-color:#22357f]" />
          <stop offset="1" className="[stop-color:#0e1530]" />
        </linearGradient>
        <clipPath id={sunClip}>
          <rect x="0" y="0" width="800" height="300" />
        </clipPath>
      </defs>

      <circle cx="470" cy="300" r="110" className="fill-ember-500" clipPath={`url(#${sunClip})`} />
      <g fill="none" strokeLinecap="round" className="stroke-foreground/60" strokeWidth="2">
        <path d="M300 140q7-7 14 0q7-7 14 0" />
        <path d="M350 170q5-5 10 0q5-5 10 0" />
      </g>

      <rect x="0" y="300" width="800" height="220" fill={`url(#${seaId})`} />
      <g fill="none" stroke="#ece4d3" strokeLinecap="round">
        <path d="M0 301h800" strokeOpacity="0.8" strokeWidth="1.5" />
        <path
          d="M390 322h160M415 342h110M440 362h60"
          className="stroke-ember-400"
          strokeOpacity="0.55"
          strokeWidth="3"
        />
        <path
          d="M60 340h90M110 390h140M300 430h80M640 420h110M80 470h60M420 480h150"
          strokeOpacity="0.18"
        />
      </g>

      <g transform="translate(100 0)">
        <g className="animate-drift">
          <path d="M222 372h56l-8 10h-40Z" fill="#ece4d3" />
          <path d="M250 372v-46" stroke="#ece4d3" strokeWidth="1.6" />
          <path d="M252 330l20 38h-20Z" className="fill-ember-500" />
          <path d="M218 388c20 4 44 4 64 0" fill="none" stroke="#ece4d3" strokeOpacity="0.4" />
        </g>
      </g>
    </svg>
  );
}
