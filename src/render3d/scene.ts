/**
 * Derive a Three.js scene from the `SceneModel` on the fly (CONCEPT.md §8). The
 * 3D scene is never persisted — it is rebuilt from the one model (invariant #5).
 * Footprints map to the local 3D frame via `worldToLocal3D`; buildings sit on the
 * terrain-sampled base height.
 */
import * as THREE from 'three';
import type { BuildingDef, Feature, SceneModel, Style } from '../core/model.ts';
import { DEFAULT_STOREY_HEIGHT } from '../core/model.ts';
import { worldToLocal3D } from '../core/transform.ts';
import type { LocalFrame3D } from '../core/transform.ts';
import { resolveFrame } from '../core/frame.ts';
import { sampleFeatureBase } from '../core/terrain.ts';
import {
  extrudeFootprint,
  flatRoof,
  gableRoof,
  groundShape,
} from './primitives.ts';
import type { RingXZ } from './primitives.ts';

const DEFAULTS = {
  building: '#d8c7ac',
  context: '#8a8f98',
  surface: '#54585e',
  parcel: '#2f3a2f',
} as const;

function styleColor(
  model: SceneModel,
  ref: string | undefined,
  fallback: string,
): string {
  const st: Style | undefined = ref
    ? model.styles.find((s) => s.id === ref)
    : undefined;
  // Prefer the 3D `color`; fall back to the 2D `fill` — but never the sentinel
  // `'none'` (a 2D "no fill"), which isn't a valid 3D color.
  const c = st?.color ?? st?.fill;
  return c && c !== 'none' ? c : fallback;
}

/** Outer ring of a feature in local 3D `[x, z]` (closing duplicate dropped). */
function localRing(feature: Feature, frame: LocalFrame3D): RingXZ {
  const coords = feature.rings[0]?.coords ?? [];
  const out: [number, number][] = coords.map((c) => worldToLocal3D(c, frame));
  const first = out[0];
  const last = out[out.length - 1];
  if (
    out.length > 1 &&
    first &&
    last &&
    first[0] === last[0] &&
    first[1] === last[1]
  ) {
    out.pop();
  }
  return out;
}

/**
 * Axis-aligned corners of a local ring: front(min z)/back(max z), left/right.
 * These come from the local-XZ bounding box, so the four corners are the
 * frame-aligned extremes — exact for footprints aligned to the front edge (v1
 * buildings are rectangles). A footprint rotated relative to the front edge gets
 * a roof over its bounding box, not its true outline (deferred, see M4 notes).
 */
function corners(ring: RingXZ): {
  FL: [number, number];
  FR: [number, number];
  BL: [number, number];
  BR: [number, number];
} {
  let minx = Infinity;
  let maxx = -Infinity;
  let minz = Infinity;
  let maxz = -Infinity;
  for (const [x, z] of ring) {
    if (x < minx) minx = x;
    if (x > maxx) maxx = x;
    if (z < minz) minz = z;
    if (z > maxz) maxz = z;
  }
  return {
    FL: [minx, minz],
    FR: [maxx, minz],
    BL: [minx, maxz],
    BR: [maxx, maxz],
  };
}

function standardMaterial(color: string): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.85,
    metalness: 0,
  });
}

function addBuilding(
  group: THREE.Group,
  model: SceneModel,
  f: Feature,
  frame: LocalFrame3D,
): void {
  const ring = localRing(f, frame);
  if (ring.length < 3) return;
  const base = sampleFeatureBase(model.terrain, f);
  const def = f.three as BuildingDef | undefined;
  const levels = def?.levels ?? 1;
  const eave = def?.eave ?? levels * DEFAULT_STOREY_HEIGHT;
  const roof = def?.roof ?? { kind: 'flat' as const };

  const wallColor = styleColor(
    model,
    def?.styleRef ?? f.styleRef,
    f.kind === 'context' ? DEFAULTS.context : DEFAULTS.building,
  );
  group.add(
    extrudeFootprint(ring, base, base + eave, standardMaterial(wallColor)),
  );

  const c = corners(ring);
  const roofColor = shade(wallColor, 0.85);
  // Convention: the gable ridge runs front→back (along local z), i.e. it is
  // perpendicular to the front edge, with the two slopes facing left/right. This
  // is deliberate and independent of the footprint's proportions; a footprint
  // wider than it is deep still ridges along z rather than along its long eave.
  if (roof.kind === 'gable' && def?.ridge != null) {
    group.add(
      gableRoof(
        c.FL,
        c.FR,
        c.BL,
        c.BR,
        base + eave,
        base + def.ridge,
        standardMaterial(roofColor),
      ),
    );
  } else {
    group.add(
      flatRoof(
        c.FL,
        c.FR,
        c.BL,
        c.BR,
        base + eave,
        standardMaterial(roofColor),
      ),
    );
  }
}

function addSurface(
  group: THREE.Group,
  model: SceneModel,
  f: Feature,
  frame: LocalFrame3D,
): void {
  const ring = localRing(f, frame);
  if (ring.length < 3) return;
  const base = sampleFeatureBase(model.terrain, f);
  const color = styleColor(model, f.styleRef, DEFAULTS.surface);
  group.add(groundShape(ring, standardMaterial(color), base + 0.01));
}

function addGround(
  group: THREE.Group,
  model: SceneModel,
  f: Feature,
  frame: LocalFrame3D,
): void {
  const ring = localRing(f, frame);
  if (ring.length < 3) return;
  const base = sampleFeatureBase(model.terrain, f);
  const color = styleColor(model, f.styleRef, DEFAULTS.parcel);
  group.add(groundShape(ring, standardMaterial(color), base));
}

/**
 * Build the whole scene group for a model. Rooms/terrain/annotations are not
 * rendered in M4 (interior walls from rooms are M5).
 */
export function buildScene(model: SceneModel): THREE.Group {
  const group = new THREE.Group();
  const frame = resolveFrame(model);
  for (const f of model.features) {
    switch (f.kind) {
      case 'building':
      case 'context':
        addBuilding(group, model, f, frame);
        break;
      case 'surface':
        addSurface(group, model, f, frame);
        break;
      case 'parcel':
        addGround(group, model, f, frame);
        break;
      case 'room':
      case 'terrain':
      case 'annotation':
        break;
    }
  }
  return group;
}

/** Darken/lighten a hex color by `factor` (0..1 darkens, >1 lightens). */
function shade(hex: string, factor: number): string {
  const c = new THREE.Color(hex);
  c.multiplyScalar(factor);
  return `#${c.getHexString()}`;
}
