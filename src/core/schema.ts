/**
 * Runtime validation for the data model. The zod schema mirrors the TypeScript
 * types in model.ts and is the gate for every load (save file, share link,
 * import). Parsing is the ONLY sanctioned way to turn untrusted JSON into a
 * `SceneModel`.
 */
import { z } from 'zod';
import type { SceneModel } from './model.ts';

const vec2 = z.tuple([z.number(), z.number()]);
const vec3 = z.tuple([z.number(), z.number(), z.number()]);
const coord = z.union([vec2, vec3]);

const ring = z.object({
  coords: z.array(coord),
});

const roofDef = z.object({
  kind: z.enum(['gable', 'flat', 'hip', 'mono']),
  ridgeAxis: z.union([z.enum(['front', 'long']), z.number()]).optional(),
  overhang: z.number().optional(),
});

// The three `three` variants are structurally ambiguous (RoomDef3D and
// SurfaceDef are all-optional objects). `.strict()` makes each reject foreign
// keys so a plain union resolves to the correct member instead of silently
// stripping fields (e.g. a SurfaceDef's `thickness`) to match RoomDef3D first.
const buildingDef = z
  .object({
    role: z.enum(['existing', 'planned', 'context']),
    levels: z.number(),
    eave: z.number(),
    ridge: z.number().optional(),
    roof: roofDef,
    styleRef: z.string().optional(),
  })
  .strict();

const roomDef3D = z
  .object({
    ceiling: z.number().optional(),
  })
  .strict();

const surfaceDef = z
  .object({
    thickness: z.number().optional(),
    elevated: z.boolean().optional(),
  })
  .strict();

const three = z.union([buildingDef, roomDef3D, surfaceDef]);

const feature = z.object({
  id: z.string(),
  kind: z.enum([
    'parcel',
    'building',
    'room',
    'surface',
    'context',
    'terrain',
    'annotation',
  ]),
  label: z.string().optional(),
  rings: z.array(ring),
  parentId: z.string().optional(),
  storey: z.number().optional(),
  styleRef: z.string().optional(),
  three: three.optional(),
  meta: z.record(z.unknown()).optional(),
});

const opening = z.object({
  id: z.string(),
  label: z.string().optional(),
  kind: z.enum(['window', 'door']),
  u: z.number(),
  w: z.number(),
  h: z.number(),
  sill: z.number(),
  styleRef: z.string().optional(),
});

const wall = z.object({
  id: z.string(),
  buildingId: z.string(),
  label: z.string().optional(),
  alias: z.enum(['front', 'back', 'left', 'right']).optional(),
  openings: z.array(opening),
});

const frame = z.object({
  crs: z.string().optional(),
  originEN: coord.optional(),
  frontEdgeRef: z
    .object({ featureId: z.string(), edgeIndex: z.number() })
    .optional(),
  frontAngleDeg: z.number().optional(),
});

const terrain = z.object({
  mode: z.enum(['flat', 'slope', 'mesh']),
  plane: z.object({ p0: vec3, p1: vec3, p2: vec3 }).optional(),
  gradient: z.object({ dir: vec2, slope: z.number() }).optional(),
});

const constraint = z.object({
  id: z.string(),
  type: z.enum(['containment', 'anchor']),
  subjectId: z.string(),
  containerId: z.string().optional(),
  anchors: z
    .array(
      z.object({
        refId: z.string(),
        refEdge: z.number().optional(),
        refPoint: vec2.optional(),
      }),
    )
    .optional(),
});

const variantLayer = z.object({
  id: z.string(),
  label: z.string(),
  default: z.boolean(),
  hidesFeatureIds: z.array(z.string()).optional(),
  addFeatureIds: z.array(z.string()).optional(),
});

const style = z.object({
  id: z.string(),
  fill: z.string().optional(),
  stroke: z.string().optional(),
  strokeWidth: z.number().optional(),
  color: z.string().optional(),
  roughness: z.number().optional(),
  metalness: z.number().optional(),
  texture: z.string().optional(),
});

const openingStyle = z.object({
  id: z.string(),
  props: z.record(z.unknown()),
});

export const sceneModelSchema = z.object({
  version: z.string(),
  units: z.literal('m'),
  frame,
  terrain,
  features: z.array(feature),
  walls: z.array(wall),
  constraints: z.array(constraint),
  variants: z.array(variantLayer),
  styles: z.array(style),
  openingStyles: z.array(openingStyle),
});

/**
 * Validate untrusted JSON (parsed object) into a typed `SceneModel`.
 * Throws `ZodError` on any structural violation.
 */
export function parseScene(data: unknown): SceneModel {
  return sceneModelSchema.parse(data) as SceneModel;
}

/** Safe variant: returns a discriminated result instead of throwing. */
export function safeParseScene(data: unknown) {
  return sceneModelSchema.safeParse(data);
}

/** Canonical serialization used for save files. */
export function serializeScene(model: SceneModel, pretty = true): string {
  return JSON.stringify(model, null, pretty ? 2 : 0);
}

/** Parse a save-file string straight into a validated `SceneModel`. */
export function deserializeScene(json: string): SceneModel {
  return parseScene(JSON.parse(json));
}
