/**
 * Core model access point — factories and invariant constants.
 *
 * The model's SHAPE lives in exactly one place: the zod schemas in `schema.ts`.
 * This module re-exports the derived types (so callers can `import type` from a
 * single, stable path) and owns only the values that describe how to *build* a
 * model — never a parallel type declaration.
 *
 * INVARIANTS (CONCEPT.md §2 — never violate):
 *  - Metric core: every coordinate is in meters. Pixels (2D) and Three.js units
 *    (3D) are view-only derivations. 1 Three.js unit = 1 meter.
 *  - World coordinates are authoritative; screen-space edits convert back via the
 *    inverse transform (see transform.ts).
 *  - CRS-agnostic: the core needs only meters. A `Frame` may attach a CRS + origin;
 *    without it the model is a purely local sketch.
 */

// Re-export the single, schema-derived type set.
export type {
  Vec2,
  Vec3,
  Coord,
  Ring,
  FeatureKind,
  Feature,
  Wall,
  Opening,
  BuildingDef,
  RoofDef,
  RoomDef3D,
  SurfaceDef,
  Frame,
  Terrain,
  Constraint,
  VariantLayer,
  Style,
  OpeningStyle,
  SceneModel,
} from './schema.ts';

import type { SceneModel } from './schema.ts';

/** Current save-file schema version. Bump on breaking model changes. */
export const MODEL_VERSION = '1.0.0';
/** Default storey height in meters (CONCEPT.md §9.3). */
export const DEFAULT_STOREY_HEIGHT = 3.0;
/** Default outer-wall thickness in meters (CONCEPT.md §7). */
export const DEFAULT_WALL_THICKNESS = 0.24;

/**
 * Factory: an empty but structurally-complete local sketch (no CRS, flat terrain).
 * Every array is present so consumers never branch on `undefined` collections.
 */
export function createEmptyScene(): SceneModel {
  return {
    version: MODEL_VERSION,
    units: 'm',
    frame: {},
    terrain: { mode: 'flat' },
    features: [],
    walls: [],
    constraints: [],
    variants: [],
    styles: [],
    openingStyles: [],
  };
}
