/**
 * Live site metrics (CONCEPT.md §6): footprint areas and a GRZ-style coverage
 * ratio. Pure derivations over the model in world meters — recomputed on demand,
 * never stored (CLAUDE.md #1).
 */
import type { SceneModel } from './model.ts';
import { shoelaceArea } from './geometry.ts';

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
  const parcelArea = parcel?.rings[0] ? shoelaceArea(parcel.rings[0]) : 0;

  const buildings = scene.features.filter((f) => f.kind === 'building');
  let builtArea = 0;
  for (const b of buildings) {
    if (b.rings[0]) builtArea += shoelaceArea(b.rings[0]);
  }

  return {
    parcelArea,
    builtArea,
    coverage: parcelArea > 0 ? builtArea / parcelArea : 0,
    remaining: Math.max(0, parcelArea - builtArea),
    buildingCount: buildings.length,
  };
}
