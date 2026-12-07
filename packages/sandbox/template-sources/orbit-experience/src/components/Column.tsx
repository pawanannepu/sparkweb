import { type CSSProperties, useId } from "react";

/** An Ionic column; `broken` snaps the capital off for the ruined one. */
export function Column({
  broken = false,
  className,
  style,
}: {
  broken?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const uid = useId().replace(/:/g, "");
  const stone = `url(#stone-${uid})`;
  const flutes = [30, 42, 54, 66, 78, 90];
  return (
    <svg viewBox="0 0 120 440" className={className} style={style} aria-hidden="true">
      <defs>
        <linearGradient id={`stone-${uid}`} x1="0" x2="1">
          <stop offset="0" stopColor="#c9c1b0" />
          <stop offset="0.35" stopColor="#fffdf6" />
          <stop offset="0.7" stopColor="#e8e1d2" />
          <stop offset="1" stopColor="#a9a190" />
        </linearGradient>
      </defs>
      {broken ? (
        <path d="M22 70 L36 58 L48 66 L60 52 L74 64 L86 56 L98 70 L98 400 L22 400 Z" fill={stone} />
      ) : (
        <>
          <rect x="8" y="34" width="104" height="12" rx="2" fill={stone} />
          <circle cx="18" cy="56" r="14" fill={stone} />
          <circle cx="102" cy="56" r="14" fill={stone} />
          <circle cx="18" cy="56" r="6" fill="none" stroke="#b9b09d" strokeWidth="2" />
          <circle cx="102" cy="56" r="6" fill="none" stroke="#b9b09d" strokeWidth="2" />
          <rect x="18" y="46" width="84" height="22" rx="6" fill={stone} />
          <rect x="22" y="68" width="76" height="332" fill={stone} />
        </>
      )}
      {flutes.map((x) => (
        <line
          key={x}
          x1={x}
          x2={x}
          y1={broken ? 74 : 72}
          y2="396"
          stroke="#b3aa97"
          strokeOpacity="0.55"
          strokeWidth="2"
        />
      ))}
      <rect x="14" y="400" width="92" height="14" rx="2" fill={stone} />
      <rect x="6" y="414" width="108" height="18" rx="2" fill={stone} />
    </svg>
  );
}
