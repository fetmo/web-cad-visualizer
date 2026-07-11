/**
 * Read-only planar geometry helpers (meters in, meters/area out).
 *
 * Everything here operates on world coordinates (CONCEPT.md §2). The optional
 * third coordinate (elevation) is ignored — these are 2D operations. Editing
 * helpers (offset, longAxis, snapping) arrive with M2/M3.
 */
import type { Coord, Feature, Ring } from './model.ts';

/** Axis-aligned world bounding box, meters. */
export interface Bbox {
  minx: number;
  miny: number;
  maxx: number;
  maxy: number;
}

/** Drop the optional elevation and return the planar `[x, y]`. */
export function planar(c: Coord): [number, number] {
  return [c[0], c[1]];
}

/** Euclidean distance in the XY plane (meters). */
export function distance(a: Coord, b: Coord): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/**
 * Absolute polygon area via the shoelace formula (m²). Works whether the ring
 * is explicitly closed (first == last) or not; winding direction is ignored.
 */
export function shoelaceArea(ring: Ring): number {
  const c = ring.coords;
  const n = c.length;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const p = c[i];
    const q = c[(i + 1) % n];
    if (!p || !q) continue;
    sum += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(sum) / 2;
}

/**
 * Area-weighted polygon centroid (world meters). Falls back to the vertex mean
 * for degenerate (zero-area) rings.
 */
export function centroid(ring: Ring): [number, number] {
  const c = ring.coords;
  const n = c.length;
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < n; i++) {
    const p = c[i];
    const q = c[(i + 1) % n];
    if (!p || !q) continue;
    const cross = p[0] * q[1] - q[0] * p[1];
    a += cross;
    cx += (p[0] + q[0]) * cross;
    cy += (p[1] + q[1]) * cross;
  }
  if (a === 0) {
    return vertexMean(c);
  }
  a *= 0.5;
  return [cx / (6 * a), cy / (6 * a)];
}

function vertexMean(coords: Coord[]): [number, number] {
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (const p of coords) {
    sx += p[0];
    sy += p[1];
    n++;
  }
  return n === 0 ? [0, 0] : [sx / n, sy / n];
}

/**
 * Length (meters) of each edge of a ring, in order. A closed ring
 * `[A, B, C, D, A]` yields the four edges `A-B, B-C, C-D, D-A`.
 */
export function edgeLengths(ring: Ring): number[] {
  const c = ring.coords;
  const out: number[] = [];
  for (let i = 0; i < c.length - 1; i++) {
    const p = c[i];
    const q = c[i + 1];
    if (!p || !q) continue;
    out.push(distance(p, q));
  }
  return out;
}

/** Bounding box over a set of coordinates, or `null` if empty. */
export function bboxOfCoords(coords: Iterable<Coord>): Bbox | null {
  let minx = Infinity;
  let miny = Infinity;
  let maxx = -Infinity;
  let maxy = -Infinity;
  let seen = false;
  for (const c of coords) {
    seen = true;
    if (c[0] < minx) minx = c[0];
    if (c[1] < miny) miny = c[1];
    if (c[0] > maxx) maxx = c[0];
    if (c[1] > maxy) maxy = c[1];
  }
  return seen ? { minx, miny, maxx, maxy } : null;
}

/** Every coordinate of a feature (all rings, outer + holes). */
export function* featureCoords(feature: Feature): Generator<Coord> {
  for (const ring of feature.rings) {
    for (const c of ring.coords) {
      yield c;
    }
  }
}

/** Bounding box over all rings of the given features, or `null` if empty. */
export function bboxOfFeatures(features: Iterable<Feature>): Bbox | null {
  function* all(): Generator<Coord> {
    for (const f of features) {
      yield* featureCoords(f);
    }
  }
  return bboxOfCoords(all());
}
