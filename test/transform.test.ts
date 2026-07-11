import { describe, it, expect } from 'vitest';
import { makeTransform } from '../src/core/transform.ts';
import type { Bbox } from '../src/core/geometry.ts';

const bbox: Bbox = { minx: 0, miny: 0, maxx: 40, maxy: 30 };

describe('transform (CONCEPT.md §4.1)', () => {
  it('Y-flip round-trips: world → pixel → inverse ≈ original', () => {
    const t = makeTransform(bbox, 10, 2);
    const samples: Array<[number, number]> = [
      [0, 0],
      [40, 30],
      [12.5, 7.25],
      [40, 0],
      [0, 30],
    ];
    for (const [x, y] of samples) {
      const [px, py] = t.toPixel([x, y]);
      const [ix, iy] = t.inverse(px, py);
      expect(ix).toBeCloseTo(x, 9);
      expect(iy).toBeCloseTo(y, 9);
    }
  });

  it('north maps up: a larger world-Y yields a smaller pixel-Y', () => {
    // This is the guard that protects the 3D frame later — if the Y-flip is
    // dropped, north/south silently inverts.
    const t = makeTransform(bbox, 10, 2);
    const low = t.ty(5);
    const high = t.ty(25);
    expect(high).toBeLessThan(low);
  });

  it('is to scale: a known-length segment maps to length × S pixels', () => {
    const S = 10;
    const t = makeTransform(bbox, S, 2);
    // Parcel bottom edge: [0,0] → [40,0], 40 m long.
    const [ax, ay] = t.toPixel([0, 0]);
    const [bx, by] = t.toPixel([40, 0]);
    expect(Math.hypot(bx - ax, by - ay)).toBeCloseTo(40 * S, 9);
    expect(ay).toBeCloseTo(by, 9); // horizontal edge stays horizontal
  });

  it('canvas size accounts for padding on both sides', () => {
    const S = 10;
    const pad = 2;
    const t = makeTransform(bbox, S, pad);
    expect(t.W).toBeCloseTo((40 + 2 * pad) * S, 9);
    expect(t.H).toBeCloseTo((30 + 2 * pad) * S, 9);
  });
});
