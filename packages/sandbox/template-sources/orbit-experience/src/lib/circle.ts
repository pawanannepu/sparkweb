export interface Point {
  x: number;
  y: number;
}

export interface CircleVerdict {
  isCircle: boolean;
  /** 0..1, how much of a full turn the stroke sweeps around its centre. */
  coverage: number;
  centre: Point;
  radius: number;
}

const MIN_POINTS = 12;
const MIN_RADIUS = 28;

/**
 * Judges whether a free-hand stroke is a recognisable "O": it must sweep
 * most of a full turn around its centroid, keep a steady radius and end
 * near where it began. Pure, so the gate can be unit tested.
 */
export function judgeCircle(points: readonly Point[]): CircleVerdict {
  const empty: CircleVerdict = { isCircle: false, coverage: 0, centre: { x: 0, y: 0 }, radius: 0 };
  if (points.length < MIN_POINTS) return empty;

  const centre = points.reduce<Point>(
    (acc, p) => ({ x: acc.x + p.x / points.length, y: acc.y + p.y / points.length }),
    { x: 0, y: 0 }
  );
  const radii = points.map((p) => Math.hypot(p.x - centre.x, p.y - centre.y));
  const radius = radii.reduce((a, r) => a + r, 0) / radii.length;
  if (radius < MIN_RADIUS) return { ...empty, centre, radius };

  const deviation = Math.sqrt(radii.reduce((a, r) => a + (r - radius) ** 2, 0) / radii.length);
  const steadiness = deviation / radius;

  let swept = 0;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    if (!prev || !curr) continue;
    const a0 = Math.atan2(prev.y - centre.y, prev.x - centre.x);
    const a1 = Math.atan2(curr.y - centre.y, curr.x - centre.x);
    let delta = a1 - a0;
    if (delta > Math.PI) delta -= Math.PI * 2;
    if (delta < -Math.PI) delta += Math.PI * 2;
    swept += delta;
  }
  const coverage = Math.min(1, Math.abs(swept) / (Math.PI * 2));

  const first = points[0];
  const last = points[points.length - 1];
  const gap = first && last ? Math.hypot(first.x - last.x, first.y - last.y) : Infinity;

  const isCircle = coverage > 0.82 && steadiness < 0.34 && gap < radius * 1.1;
  return { isCircle, coverage, centre, radius };
}
