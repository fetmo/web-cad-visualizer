/**
 * Live site metrics (CONCEPT.md §6): footprint areas and a GRZ-style coverage
 * ratio. Pure derivations over the model in world meters — recomputed on demand,
 * never stored (CLAUDE.md #1).
 */
import type { Feature, SceneModel } from './model.ts';
import { shoelaceArea } from './geometry.ts';

/**
 * Net footprint area (m²): the outer ring minus any interior rings (holes /
 * courtyards). v1 buildings are rectangles with no holes, but computing the net
 * area now keeps coverage correct once openings/holes land.
 */
function footprintArea(feature: Feature): number {
  const outer = feature.rings[0];
  if (!outer) return 0;
  let area = shoelaceArea(outer);
  for (let i = 1; i < feature.rings.length; i++) {
    const hole = feature.rings[i];
    if (hole) area -= shoelaceArea(hole);
  }
  return Math.max(0, area);
}

export interface SiteMetrics {
  /** Parcel footprint area (m²); 0 if there is no parcel. */
  parcelArea: number;
  /** Sum of building footprint areas (m²). */
  builtArea: number;
  /** built / parcel (0..1); 0 when there is no parcel. */
  coverage: number;
  /** Remaining parcel area not covered by buildings (m²). */
  remaining: number;
  buildingCount: number;
}

export function computeSiteMetrics(scene: SceneModel): SiteMetrics {
  const parcel = scene.features.find((f) => f.kind === 'parcel');
  const parcelArea = parcel ? footprintArea(parcel) : 0;

  const buildings = scene.features.filter((f) => f.kind === 'building');
  let builtArea = 0;
  for (const b of buildings) {
    builtArea += footprintArea(b);
  }

  return {
    parcelArea,
    builtArea,
    coverage: parcelArea > 0 ? builtArea / parcelArea : 0,
    remaining: Math.max(0, parcelArea - builtArea),
    buildingCount: buildings.length,
  };
}
