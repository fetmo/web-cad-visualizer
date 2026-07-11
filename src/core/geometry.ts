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

/**
 * Point-in-polygon test (ray casting) against a ring's outer boundary. Points
 * exactly on an edge are treated as inside. Elevation is ignored.
 */
export function pointInPolygon(ring: Ring, p: Coord): boolean {
  const c = ring.coords;
  const n = c.length;
  const [px, py] = p;
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const a = c[i];
    const b = c[j];
    if (!a || !b) continue;
    const [ax, ay] = a;
    const [bx, by] = b;
    if (pointOnSegment([px, py], [ax, ay], [bx, by])) return true;
    const intersects =
      ay > py !== by > py && px < ((bx - ax) * (py - ay)) / (by - ay) + ax;
    if (intersects) inside = !inside;
  }
  return inside;
}

const EPS = 1e-9;

/** True if `p` lies on the segment `a→b` (within a small tolerance). */
export function pointOnSegment(p: Coord, a: Coord, b: Coord): boolean {
  const lenSq = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
  if (lenSq < EPS) {
    // Degenerate (zero-length) segment: on it only if p coincides with a.
    return (p[0] - a[0]) ** 2 + (p[1] - a[1]) ** 2 < EPS;
  }
  const cross = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  if (Math.abs(cross) > EPS) return false;
  const dot = (p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1]);
  if (dot < -EPS) return false;
  return dot <= lenSq + EPS;
}

/** Closest point on segment `a→b` to `p`, plus the squared distance. */
export function nearestPointOnSegment(
  p: Coord,
  a: Coord,
  b: Coord,
): { point: [number, number]; distSq: number } {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const lenSq = abx * abx + aby * aby;
  let t = lenSq === 0 ? 0 : ((p[0] - a[0]) * abx + (p[1] - a[1]) * aby) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const point: [number, number] = [a[0] + t * abx, a[1] + t * aby];
  const dx = p[0] - point[0];
  const dy = p[1] - point[1];
  return { point, distSq: dx * dx + dy * dy };
}

/** Closest point on a ring's boundary to `p` (across all edges). */
export function nearestPointOnRing(ring: Ring, p: Coord): [number, number] {
  const c = ring.coords;
  let best: [number, number] = [p[0], p[1]];
  let bestDist = Infinity;
  for (let i = 0; i < c.length - 1; i++) {
    const a = c[i];
    const b = c[i + 1];
    if (!a || !b) continue;
    const { point, distSq } = nearestPointOnSegment(p, a, b);
    if (distSq < bestDist) {
      bestDist = distSq;
      best = point;
    }
  }
  return best;
}
