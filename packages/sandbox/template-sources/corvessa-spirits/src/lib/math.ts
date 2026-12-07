export function clamp(value: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, value));
}

/** Maps `value` from [start, end] onto [0, 1], clamped. */
export function range(value: number, start: number, end: number): number {
  if (end === start) return value >= end ? 1 : 0;
  return clamp((value - start) / (end - start));
}

export function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

export function easeOutCubic(t: number): number {
  return 1 - (1 - t) ** 3;
}

export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

/** 0 → 1 → 0 window: rises over [a, b], holds until c, falls over [c, d]. */
export function windowed(value: number, a: number, b: number, c: number, d: number): number {
  return Math.min(range(value, a, b), 1 - range(value, c, d));
}
