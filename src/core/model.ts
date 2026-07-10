/**
 * Core data model — the single source of truth for the whole application.
 *
 * INVARIANTS (CONCEPT.md §2 — never violate):
 *  - Metric core: every coordinate is in meters. Pixels (2D) and Three.js units
 *    (3D) are view-only derivations. 1 Three.js unit = 1 meter.
 *  - World coordinates are authoritative; screen-space edits convert back via the
 *    inverse transform (see transform.ts).
 *  - CRS-agnostic: the core needs only meters. A `Frame` may attach a CRS + origin;
 *    without it the model is a purely local sketch.
 *
 * The entire application state serializes to one `SceneModel` JSON object.
 */

/** Current save-file schema version. Bump on breaking model changes. */
export const MODEL_VERSION = '1.0.0';

export type Vec2 = [number, number];
export type Vec3 = [number, number, number];
/** Optional third component = elevation in meters. */
export type Coord = Vec2 | Vec3;

/** A closed ring; by convention first coord == last coord. */
export interface Ring {
  coords: Coord[];
}

export type FeatureKind =
  | 'parcel' // site boundary
  | 'building' // a built volume (footprint)
  | 'room' // interior subdivision (child of a building)
  | 'surface' // context ground surface: street, parking, green, sidewalk, paving
  | 'context' // neighboring/context building (not analyzed, just placed)
  | 'terrain' // ground / slope reference
  | 'annotation'; // text/marker

export interface Feature {
  id: string;
  kind: FeatureKind;
  label?: string;
  /** [0] outer ring, [1..] holes. */
  rings: Ring[];
  parentId?: string; // e.g. room -> building
  storey?: number; // for rooms / multi-level
  styleRef?: string; // key into the style registry
  three?: BuildingDef | RoomDef3D | SurfaceDef;
  meta?: Record<string, unknown>;
}

/** Walls are derived from building edges but carry stable ids (CONCEPT.md §9.2). */
export interface Wall {
  id: string;
  buildingId: string;
  label?: string;
  /** Derived from the Frame, not authoritative. */
  alias?: 'front' | 'back' | 'left' | 'right';
  openings: Opening[];
}

export interface Opening {
  id: string;
  label?: string;
  kind: 'window' | 'door';
  /** Normalized position along the wall [0..1]. */
  u: number;
  w: number;
  h: number;
  sill: number; // meters
  styleRef?: string;
}

export interface BuildingDef {
  role: 'existing' | 'planned' | 'context';
  levels: number;
  /** Eave height (m); default levels * DEFAULT_STOREY_HEIGHT. */
  eave: number;
  /** Ridge height (m) for pitched roofs. */
  ridge?: number;
  roof: RoofDef;
  styleRef?: string;
}

export interface RoofDef {
  kind: 'gable' | 'flat' | 'hip' | 'mono'; // v1: gable + flat
  ridgeAxis?: 'front' | 'long' | number; // number = angle in degrees
  overhang?: number;
}

export interface RoomDef3D {
  ceiling?: number;
}

export interface SurfaceDef {
  thickness?: number;
  elevated?: boolean;
}

/** Optional georeference + orientation for the 3D frame. */
export interface Frame {
  crs?: string; // e.g. 'EPSG:25832'; absent = local sketch
  originEN?: Coord; // world origin for the local 3D frame
  frontEdgeRef?: { featureId: string; edgeIndex: number };
  frontAngleDeg?: number; // derived from frontEdgeRef; overridable
}

export interface Terrain {
  mode: 'flat' | 'slope' | 'mesh';
  plane?: { p0: Vec3; p1: Vec3; p2: Vec3 };
  gradient?: { dir: Vec2; slope: number };
}

export interface Constraint {
  id: string;
  type: 'containment' | 'anchor';
  subjectId: string;
  containerId?: string;
  anchors?: { refId: string; refEdge?: number; refPoint?: Vec2 }[];
}

export interface VariantLayer {
  id: string;
  label: string;
  default: boolean;
  hidesFeatureIds?: string[];
  addFeatureIds?: string[];
}

export interface Style {
  id: string;
  // 2D
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  // 3D
  color?: string;
  roughness?: number;
  metalness?: number;
  texture?: string;
}

export interface OpeningStyle {
  id: string;
  props: Record<string, unknown>;
}

export interface SceneModel {
  version: string;
  units: 'm';
  frame: Frame;
  terrain: Terrain;
  features: Feature[];
  walls: Wall[];
  constraints: Constraint[];
  variants: VariantLayer[];
  styles: Style[];
  openingStyles: OpeningStyle[];
}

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
