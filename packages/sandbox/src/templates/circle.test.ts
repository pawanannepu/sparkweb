import { describe, expect, it } from "vitest";
// The Orbit template's gate logic is plain TS with no React, so it can be tested in place.
import { judgeCircle } from "../../template-sources/orbit-experience/src/lib/circle";

const ring = (cx: number, cy: number, r: number, turns = 1, steps = 60) =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const a = (i / steps) * Math.PI * 2 * turns;
    return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
  });

describe("orbit gate circle judge", () => {
  it("accepts a closed, steady loop", () => {
    expect(judgeCircle(ring(200, 200, 120)).isCircle).toBe(true);
  });

  it("rejects a straight scribble", () => {
    const line = Array.from({ length: 30 }, (_, i) => ({ x: i * 10, y: 100 }));
    expect(judgeCircle(line).isCircle).toBe(false);
  });

  it("rejects an arc that only goes half way round", () => {
    const verdict = judgeCircle(ring(200, 200, 120, 0.5));
    expect(verdict.isCircle).toBe(false);
    // Measured around the stroke's own centroid, a half arc reads ~0.68: under the 0.82 bar.
    expect(verdict.coverage).toBeLessThan(0.82);
  });

  it("rejects a tiny tap-sized loop", () => {
    expect(judgeCircle(ring(50, 50, 10)).isCircle).toBe(false);
  });
});
