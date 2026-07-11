/**
 * Interior-mode derivations (CONCEPT.md §7). The inner contour is the building
 * footprint offset inward by the outer-wall thickness; rooms are child features
 * that must stay within it. All pure, world meters (CLAUDE.md #1, #2).
 */
import type { Feature, Ring, SceneModel } from './model.ts';
import { DEFAULT_WALL_THICKNESS } from './model.ts';
import { offsetRing, shoelaceArea } from './geometry.ts';

/**
 * Inner wall contour of a building: its outer ring offset inward by
 * `thickness` (default outer-wall thickness). Returns `null` when the building
 * is too small to have a usable interior at that thickness.
 */
export function innerContour(
  building: Feature,
  thickness: number = DEFAULT_WALL_THICKNESS,
): Ring | null {
  const outer = building.rings[0];
  if (!outer) return null;
  return offsetRing(outer, thickness);
}

/** Rooms belonging to a building on a given storey (default storey 0). */
export function roomsOf(
  scene: SceneModel,
  buildingId: string,
  storey = 0,
): Feature[] {
  return scene.features.filter(
    (f) =>
      f.kind === 'room' &&
      f.parentId === buildingId &&
      (f.storey ?? 0) === storey,
  );
}

export interface InteriorMetrics {
  /** Usable floor area = inner-contour area (m²); 0 if no interior. */
  usableArea: number;
  /** Sum of room footprint areas (m²). */
  roomArea: number;
  /** usableArea − roomArea, floored at 0 (m²). */
  remaining: number;
  roomCount: number;
  /** True when rooms overflow the usable area (a modeling error to surface). */
  overCapacity: boolean;
}

export function computeInteriorMetrics(
  scene: SceneModel,
  buildingId: string,
  thickness: number = DEFAULT_WALL_THICKNESS,
  storey = 0,
): InteriorMetrics {
  const building = scene.features.find((f) => f.id === buildingId);
  const inner = building ? innerContour(building, thickness) : null;
  const usableArea = inner ? shoelaceArea(inner) : 0;

  const rooms = roomsOf(scene, buildingId, storey);
  // Plain sum of footprints: overlapping rooms are double-counted (which can
  // inflate roomArea and trip overCapacity). Fine for the v1 non-overlapping
  // case; unioning room polygons before measuring is a future refinement.
  let roomArea = 0;
  for (const r of rooms) {
    if (r.rings[0]) roomArea += shoelaceArea(r.rings[0]);
  }

  return {
    usableArea,
    roomArea,
    remaining: Math.max(0, usableArea - roomArea),
    roomCount: rooms.length,
    overCapacity: roomArea > usableArea + 1e-6,
  };
}
