/**
 * The light constraint + snapping system (CONCEPT.md §11). Not a general solver:
 * just containment, anchoring, and snapping, evaluated during interaction.
 *
 * INVARIANT (CLAUDE.md #2): these operate purely in world meters. Views convert a
 * screen edit to world coordinates via the inverse transform *first*, then pass
 * the world point here — never the other way round.
 */
import type { Coord, Ring } from './model.ts';
import { nearestPointOnRing, pointInPolygon } from './geometry.ts';

/**
 * Containment (CONCEPT.md §11): keep `p` inside the `container` ring. If `p` is
 * already inside (or on the boundary) it is returned unchanged; otherwise it is
 * clamped to the nearest point on the container boundary.
 *
 * LIMITATION: this clamps a single point and assumes a (roughly) convex
 * container. For a non-convex parcel (e.g. an L-shape) the nearest-boundary
 * point can land in a concavity, and a rectangle whose two corners are each
 * clamped independently can still bulge outside the parcel. Adequate for v1's
 * rectangle-on-convex-parcel case; a general fix (clip the drawn polygon to the
 * parcel, or reject the draw) is deferred. Tracked in docs/PROGRESS.md.
 */
export function clampInside(p: Coord, container: Ring): [number, number] {
  if (pointInPolygon(container, p)) return [p[0], p[1]];
  return nearestPointOnRing(container, p);
}

export interface SnapTarget {
  /** Candidate world points to snap to (e.g. existing feature corners). */
  corners?: Coord[];
  /** Grid spacing in meters (0 or undefined disables grid snap). */
  grid?: number;
  /** Snap radius in world meters — the max distance a snap may move a point. */
  tolerance: number;
}

export interface SnapResult {
  point: [number, number];
  snapped: 'corner' | 'grid' | null;
}

/**
 * Snap `p` to the nearest snapping target within `tolerance` (CONCEPT.md §11).
 * Corners win over the grid when both are in range. Returns the (possibly
 * unchanged) point and what it snapped to.
 */
export function snapPoint(p: Coord, target: SnapTarget): SnapResult {
  const { corners, grid, tolerance } = target;

  // Corners take priority.
  if (corners && corners.length > 0) {
    let best: [number, number] | null = null;
    let bestDist = tolerance;
    for (const c of corners) {
      const d = Math.hypot(c[0] - p[0], c[1] - p[1]);
      if (d <= bestDist) {
        bestDist = d;
        best = [c[0], c[1]];
      }
    }
    if (best) return { point: best, snapped: 'corner' };
  }

  // Grid snap.
  if (grid && grid > 0) {
    const gx = Math.round(p[0] / grid) * grid;
    const gy = Math.round(p[1] / grid) * grid;
    if (Math.hypot(gx - p[0], gy - p[1]) <= tolerance) {
      return { point: [gx, gy], snapped: 'grid' };
    }
  }

  return { point: [p[0], p[1]], snapped: null };
}
