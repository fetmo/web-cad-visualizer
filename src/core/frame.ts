/**
 * The 3D frame (CONCEPT.md §4.2, §9.1): where the local 3D origin sits and which
 * way the "front" faces. The frame lives on the model (`SceneModel.frame`); this
 * module resolves it into concrete numbers for `worldToLocal3D`, detecting a
 * front edge when the model doesn't pin one.
 */
import type { Feature, SceneModel } from './model.ts';
import type { LocalFrame3D } from './transform.ts';
import { centroid } from './geometry.ts';

/** A directed edge of a feature ring: its start point and bearing. */
interface EdgeRef {
  featureId: string;
  edgeIndex: number;
  start: [number, number];
  angleDeg: number;
}

function edgeOf(feature: Feature, edgeIndex: number): EdgeRef | null {
  const ring = feature.rings[0];
  const a = ring?.coords[edgeIndex];
  const b = ring?.coords[edgeIndex + 1];
  if (!a || !b) return null;
  return {
    featureId: feature.id,
    edgeIndex,
    start: [a[0], a[1]],
    angleDeg: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI,
  };
}

/**
 * Detect the front edge: the parcel edge whose midpoint is nearest the main
 * building's centroid (CONCEPT.md §4.2 — "nearest the main building"). Returns
 * `null` when there is no parcel or building to reason about. This is a
 * pragmatic default; the user can override the front edge via `frame.frontEdgeRef`.
 */
export function detectFrontEdge(model: SceneModel): EdgeRef | null {
  const parcel = model.features.find((f) => f.kind === 'parcel');
  const building = model.features.find((f) => f.kind === 'building');
  const ring = parcel?.rings[0];
  if (!parcel || !ring || !building?.rings[0]) return null;

  const [bx, by] = centroid(building.rings[0]);
  let best: EdgeRef | null = null;
  let bestDist = Infinity;
  for (let i = 0; i < ring.coords.length - 1; i++) {
    const a = ring.coords[i];
    const b = ring.coords[i + 1];
    if (!a || !b) continue;
    const mx = (a[0] + b[0]) / 2;
    const my = (a[1] + b[1]) / 2;
    const d = Math.hypot(mx - bx, my - by);
    if (d < bestDist) {
      bestDist = d;
      best = edgeOf(parcel, i);
    }
  }
  return best;
}

/**
 * Resolve the concrete local 3D frame (origin + front angle) for a model:
 *  - `frame.frontEdgeRef` (user-set) wins; otherwise the front edge is detected.
 *  - the origin is `frame.originEN` when present, else the front edge's start
 *    vertex (so the front edge passes through the origin → z≈0 along it).
 *  - the angle is `frame.frontAngleDeg` when present, else the front edge bearing.
 * Falls back to origin `[0,0]`, angle `0` for a bare sketch with no parcel.
 */
export function resolveFrame(model: SceneModel): LocalFrame3D {
  const ref = model.frame.frontEdgeRef;
  let edge: EdgeRef | null = null;
  if (ref) {
    const feat = model.features.find((f) => f.id === ref.featureId);
    if (feat) edge = edgeOf(feat, ref.edgeIndex);
  }
  if (!edge) edge = detectFrontEdge(model);

  const originEN: [number, number] = model.frame.originEN
    ? [model.frame.originEN[0], model.frame.originEN[1]]
    : (edge?.start ?? [0, 0]);

  const frontAngleDeg = model.frame.frontAngleDeg ?? edge?.angleDeg ?? 0;

  return { originEN, frontAngleDeg };
}
