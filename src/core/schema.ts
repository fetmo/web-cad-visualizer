/**
 * The single source of truth for the model's SHAPE.
 *
 * Every `SceneModel` sub-type is defined once here as a zod schema; the matching
 * TypeScript types are derived via `z.infer` and re-exported (see `model.ts` for
 * factories/constants). Nothing hand-maintains a parallel `interface` — change a
 * shape in exactly one place.
 *
 * This module is also the **load gate**: parsing is the only sanctioned way to
 * turn untrusted JSON (save file, share link, import) into a typed `SceneModel`.
 */
import { z } from 'zod';

const vec2Schema = z.tuple([z.number(), z.number()]);
const vec3Schema = z.tuple([z.number(), z.number(), z.number()]);
/** Optional third component = elevation in meters. */
const coordSchema = z.union([vec2Schema, vec3Schema]);

/** A closed ring; by convention first coord == last coord. */
const ringSchema = z.object({
  coords: z.array(coordSchema),
});

const featureKindSchema = z.enum([
  'parcel', // site boundary
  'building', // a built volume (footprint)
  'room', // interior subdivision (child of a building)
  'surface', // context ground surface: street, parking, green, sidewalk, paving
  'context', // neighboring/context building (not analyzed, just placed)
  'terrain', // ground / slope reference
  'annotation', // text/marker
]);

const roofDefSchema = z.object({
  kind: z.enum(['gable', 'flat', 'hip', 'mono']), // v1: gable + flat
  ridgeAxis: z.union([z.enum(['front', 'long']), z.number()]).optional(),
  overhang: z.number().optional(),
});

// The three `three` variants are structurally ambiguous (RoomDef3D and
// SurfaceDef are all-optional objects). `.strict()` makes each reject foreign
// keys so a plain union resolves to the correct member instead of silently
// stripping fields (e.g. a SurfaceDef's `thickness`) to match RoomDef3D first.
const buildingDefSchema = z
  .object({
    role: z.enum(['existing', 'planned', 'context']),
    levels: z.number(),
    eave: z.number(), // eave height (m); default levels * DEFAULT_STOREY_HEIGHT
    ridge: z.number().optional(), // ridge height (m) for pitched roofs
    roof: roofDefSchema,
    styleRef: z.string().optional(),
  })
  .strict();

const roomDef3DSchema = z
  .object({
    ceiling: z.number().optional(),
  })
  .strict();

const surfaceDefSchema = z
  .object({
    thickness: z.number().optional(),
    elevated: z.boolean().optional(),
  })
  .strict();

const threeSchema = z.union([
  buildingDefSchema,
  roomDef3DSchema,
  surfaceDefSchema,
]);

const featureSchema = z.object({
  id: z.string(),
  kind: featureKindSchema,
  label: z.string().optional(),
  rings: z.array(ringSchema), // [0] outer ring, [1..] holes
  parentId: z.string().optional(), // e.g. room -> building
  storey: z.number().optional(), // for rooms / multi-level
  styleRef: z.string().optional(), // key into the style registry
  three: threeSchema.optional(),
  meta: z.record(z.unknown()).optional(),
});

const openingSchema = z.object({
  id: z.string(),
  label: z.string().optional(),
  kind: z.enum(['window', 'door']),
  u: z.number(), // normalized position along the wall [0..1]
  w: z.number(),
  h: z.number(),
  sill: z.number(), // meters
  styleRef: z.string().optional(),
});

/** Walls are derived from building edges but carry stable ids (CONCEPT.md §9.2). */
const wallSchema = z.object({
  id: z.string(),
  buildingId: z.string(),
  label: z.string().optional(),
  alias: z.enum(['front', 'back', 'left', 'right']).optional(), // derived, not authoritative
  openings: z.array(openingSchema),
});

/** Optional georeference + orientation for the 3D frame. */
const frameSchema = z.object({
  crs: z.string().optional(), // e.g. 'EPSG:25832'; absent = local sketch
  originEN: coordSchema.optional(), // world origin for the local 3D frame
  frontEdgeRef: z
    .object({ featureId: z.string(), edgeIndex: z.number() })
    .optional(),
  frontAngleDeg: z.number().optional(), // derived from frontEdgeRef; overridable
});

const terrainSchema = z.object({
  mode: z.enum(['flat', 'slope', 'mesh']),
  plane: z
    .object({ p0: vec3Schema, p1: vec3Schema, p2: vec3Schema })
    .optional(),
  gradient: z.object({ dir: vec2Schema, slope: z.number() }).optional(),
});

const constraintSchema = z.object({
  id: z.string(),
  type: z.enum(['containment', 'anchor']),
  subjectId: z.string(),
  containerId: z.string().optional(),
  anchors: z
    .array(
      z.object({
        refId: z.string(),
        refEdge: z.number().optional(),
        refPoint: vec2Schema.optional(),
      }),
    )
    .optional(),
});

const variantLayerSchema = z.object({
  id: z.string(),
  label: z.string(),
  default: z.boolean(),
  hidesFeatureIds: z.array(z.string()).optional(),
  addFeatureIds: z.array(z.string()).optional(),
});

const styleSchema = z.object({
  id: z.string(),
  // 2D
  fill: z.string().optional(),
  stroke: z.string().optional(),
  strokeWidth: z.number().optional(),
  // 3D
  color: z.string().optional(),
  roughness: z.number().optional(),
  metalness: z.number().optional(),
  texture: z.string().optional(),
});

const openingStyleSchema = z.object({
  id: z.string(),
  props: z.record(z.unknown()),
});

/** The whole application state serializes to one object of this shape. */
export const sceneModelSchema = z.object({
  version: z.string(),
  units: z.literal('m'),
  frame: frameSchema,
  terrain: terrainSchema,
  features: z.array(featureSchema),
  walls: z.array(wallSchema),
  constraints: z.array(constraintSchema),
  variants: z.array(variantLayerSchema),
  styles: z.array(styleSchema),
  openingStyles: z.array(openingStyleSchema),
});

// --- Derived TypeScript types (the ONLY definition of each shape) ---------

export type Vec2 = z.infer<typeof vec2Schema>;
export type Vec3 = z.infer<typeof vec3Schema>;
export type Coord = z.infer<typeof coordSchema>;
export type Ring = z.infer<typeof ringSchema>;
export type FeatureKind = z.infer<typeof featureKindSchema>;
export type RoofDef = z.infer<typeof roofDefSchema>;
export type BuildingDef = z.infer<typeof buildingDefSchema>;
export type RoomDef3D = z.infer<typeof roomDef3DSchema>;
export type SurfaceDef = z.infer<typeof surfaceDefSchema>;
export type Feature = z.infer<typeof featureSchema>;
export type Opening = z.infer<typeof openingSchema>;
export type Wall = z.infer<typeof wallSchema>;
export type Frame = z.infer<typeof frameSchema>;
export type Terrain = z.infer<typeof terrainSchema>;
export type Constraint = z.infer<typeof constraintSchema>;
export type VariantLayer = z.infer<typeof variantLayerSchema>;
export type Style = z.infer<typeof styleSchema>;
export type OpeningStyle = z.infer<typeof openingStyleSchema>;
export type SceneModel = z.infer<typeof sceneModelSchema>;

// --- Load gate + serialization -------------------------------------------

/**
 * Validate untrusted JSON (already parsed to an object) into a typed
 * `SceneModel`. Throws `ZodError` on any structural violation.
 */
export function parseScene(data: unknown): SceneModel {
  return sceneModelSchema.parse(data);
}

/** Safe variant: returns a discriminated result instead of throwing. */
export function safeParseScene(data: unknown) {
  return sceneModelSchema.safeParse(data);
}

/** Canonical serialization used for save files. */
export function serializeScene(model: SceneModel, pretty = true): string {
  return JSON.stringify(model, null, pretty ? 2 : 0);
}

/** Parse a save-file string straight through the load gate. */
export function deserializeScene(json: string): SceneModel {
  return parseScene(JSON.parse(json));
}
