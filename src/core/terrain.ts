/**
 * Terrain sampling (CONCEPT.md §4.4). Given the model's `Terrain`, return the
 * ground elevation (meters, +up) at a world XY. Buildings sit on the sampled
 * height. v1 supports `flat` and `slope`; `mesh` (TIN) is deferred.
 */
import type { Feature, Terrain, Vec3 } from './model.ts';
import { centroid } from './geometry.ts';

function planeHeight(
  plane: { p0: Vec3; p1: Vec3; p2: Vec3 },
  x: number,
  y: number,
): number {
  const { p0, p1, p2 } = plane;
  const ux = p1[0] - p0[0];
  const uy = p1[1] - p0[1];
  const uz = p1[2] - p0[2];
  const vx = p2[0] - p0[0];
  const vy = p2[1] - p0[1];
  const vz = p2[2] - p0[2];
  // Plane normal = u × v.
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  if (Math.abs(nz) < 1e-12) return p0[2]; // vertical plane — degenerate
  return p0[2] - (nx * (x - p0[0]) + ny * (y - p0[1])) / nz;
}

function gradientHeight(
  gradient: { dir: [number, number]; slope: number },
  x: number,
  y: number,
): number {
  const len = Math.hypot(gradient.dir[0], gradient.dir[1]) || 1;
  const nx = gradient.dir[0] / len;
  const ny = gradient.dir[1] / len;
  return gradient.slope * (nx * x + ny * y);
}

/** Ground elevation (m) at world `(x, y)`. */
export function sampleHeight(terrain: Terrain, x: number, y: number): number {
  switch (terrain.mode) {
    case 'flat':
      return 0;
    case 'slope':
      if (terrain.plane) return planeHeight(terrain.plane, x, y);
      if (terrain.gradient) return gradientHeight(terrain.gradient, x, y);
      return 0;
    case 'mesh':
      return 0; // TIN interpolation deferred (M4 covers flat/slope, DoD)
  }
}

/**
 * Base elevation for a feature: terrain sampled at its footprint centroid.
 *
 * The building is a level pad at its centroid elevation (real foundations are
 * level), so on a `slope` the extruded box's flat bottom meets the ground only
 * at the centroid: the downhill footprint edge floats slightly above the ground
 * plane and the uphill edge dips below it. That is a known v1 simplification, not
 * a sampling bug — there is no foundation skirt yet to close the gap.
 */
export function sampleFeatureBase(terrain: Terrain, feature: Feature): number {
  const outer = feature.rings[0];
  if (!outer || outer.coords.length === 0) return 0;
  const [cx, cy] = centroid(outer);
  return sampleHeight(terrain, cx, cy);
}
