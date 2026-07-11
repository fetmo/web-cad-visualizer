/**
 * Pure model-edit operations (CONCEPT.md §6). Each takes a `SceneModel` and
 * returns a new one — no mutation — so the store can treat them as commands and
 * keep an undo/redo history. All coordinates are world meters (CLAUDE.md #2).
 */
import type { Coord, Feature, FeatureKind, Ring, SceneModel } from './model.ts';
import { createId } from './ids.ts';

/** Replace one feature (matched by id) with the result of `updater`. */
function mapFeature(
  scene: SceneModel,
  id: string,
  updater: (f: Feature) => Feature,
): SceneModel {
  return {
    ...scene,
    features: scene.features.map((f) => (f.id === id ? updater(f) : f)),
  };
}

/** Append a feature. */
export function addFeature(scene: SceneModel, feature: Feature): SceneModel {
  return { ...scene, features: [...scene.features, feature] };
}

/** Remove a feature and any of its children (features whose `parentId` matches). */
export function deleteFeature(scene: SceneModel, id: string): SceneModel {
  return {
    ...scene,
    features: scene.features.filter((f) => f.id !== id && f.parentId !== id),
  };
}

/** Replace all rings of a feature. */
export function replaceFeatureRings(
  scene: SceneModel,
  id: string,
  rings: Ring[],
): SceneModel {
  return mapFeature(scene, id, (f) => ({ ...f, rings }));
}

/**
 * Move a single vertex of a ring to `point`. If the ring is closed (first coord
 * equals last) and the moved vertex is an endpoint, both endpoints move together
 * so the ring stays closed.
 */
export function moveVertex(
  scene: SceneModel,
  id: string,
  ringIndex: number,
  vertexIndex: number,
  point: Coord,
): SceneModel {
  return mapFeature(scene, id, (f) => {
    const ring = f.rings[ringIndex];
    if (!ring) return f;
    const coords = ring.coords.map((c) => [...c] as Coord);
    const last = coords.length - 1;
    const closed =
      last > 0 && coords[0] && coords[last]
        ? coords[0][0] === coords[last][0] && coords[0][1] === coords[last][1]
        : false;
    coords[vertexIndex] = [...point] as Coord;
    if (closed && (vertexIndex === 0 || vertexIndex === last)) {
      coords[0] = [...point] as Coord;
      coords[last] = [...point] as Coord;
    }
    const rings = f.rings.map((r, i) => (i === ringIndex ? { coords } : r));
    return { ...f, rings };
  });
}

/** Build a closed rectangular ring from two opposite corners (world meters). */
export function rectangleRing(a: Coord, b: Coord): Ring {
  const x0 = Math.min(a[0], b[0]);
  const x1 = Math.max(a[0], b[0]);
  const y0 = Math.min(a[1], b[1]);
  const y1 = Math.max(a[1], b[1]);
  return {
    coords: [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
      [x0, y0],
    ],
  };
}

/** Create a feature of `kind` from a single outer ring, with a fresh id. */
export function makeFeature(
  kind: FeatureKind,
  ring: Ring,
  extra: Partial<Omit<Feature, 'id' | 'kind' | 'rings'>> = {},
): Feature {
  return { id: createId(kind), kind, rings: [ring], ...extra };
}
