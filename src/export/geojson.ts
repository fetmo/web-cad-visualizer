/**
 * GeoJSON export (CONCEPT.md §10). Pure adapter: `SceneModel` → GeoJSON object.
 *
 * Coordinates are emitted in the model's own CRS (no reprojection) so that
 * export → import is coordinate-exact — the "world coordinates are the single
 * source of truth" invariant (CLAUDE.md #2). A georeferenced model annotates the
 * FeatureCollection with a legacy `crs` member; a local model omits it.
 */
import type { Coord, Feature, SceneModel } from '../core/model.ts';
import { isLocal } from '../core/crs.ts';

// --- GeoJSON structural types (shared with the importer) -----------------

/** `[x, y]` or `[x, y, z]` in the model CRS. */
export type GJPosition = number[];

export interface GJPolygon {
  type: 'Polygon';
  coordinates: GJPosition[][];
}

export interface GJMultiPolygon {
  type: 'MultiPolygon';
  coordinates: GJPosition[][][];
}

export type GJGeometry = GJPolygon | GJMultiPolygon;

export interface GJFeature {
  type: 'Feature';
  geometry: GJGeometry | null;
  properties: Record<string, unknown> | null;
}

export interface GJCrsMember {
  type: 'name';
  properties: { name: string };
}

export interface GJFeatureCollection {
  type: 'FeatureCollection';
  crs?: GJCrsMember;
  features: GJFeature[];
}

// --- Export --------------------------------------------------------------

function coordToPosition(c: Coord): GJPosition {
  return c.length === 3 ? [c[0], c[1], c[2]] : [c[0], c[1]];
}

/** Feature identity/classification carried through GeoJSON properties. */
function featureProperties(f: Feature): Record<string, unknown> {
  const props: Record<string, unknown> = { id: f.id, kind: f.kind };
  if (f.label !== undefined) props.label = f.label;
  if (f.styleRef !== undefined) props.styleRef = f.styleRef;
  if (f.parentId !== undefined) props.parentId = f.parentId;
  if (f.storey !== undefined) props.storey = f.storey;
  return props;
}

function featureToGeoJSON(f: Feature): GJFeature | null {
  const rings = f.rings.filter((r) => r.coords.length > 0);
  if (rings.length === 0) return null; // nothing to place (e.g. empty annotation)
  return {
    type: 'Feature',
    geometry: {
      type: 'Polygon',
      coordinates: rings.map((r) => r.coords.map(coordToPosition)),
    },
    properties: featureProperties(f),
  };
}

/**
 * Convert a `SceneModel` to a GeoJSON `FeatureCollection`. The 2D geometry and
 * feature identity round-trip through `geoJSONToScene`; 3D-only fields (`three`,
 * walls, styles) are intentionally not part of the GeoJSON view.
 */
export function sceneToGeoJSON(model: SceneModel): GJFeatureCollection {
  const features: GJFeature[] = [];
  for (const f of model.features) {
    const gj = featureToGeoJSON(f);
    if (gj) features.push(gj);
  }
  const fc: GJFeatureCollection = { type: 'FeatureCollection', features };
  if (!isLocal(model.frame.crs)) {
    fc.crs = {
      type: 'name',
      properties: {
        name: `urn:ogc:def:crs:EPSG::${model.frame.crs!.split(':')[1]}`,
      },
    };
  }
  return fc;
}

/** Serialize a `SceneModel` straight to a GeoJSON string. */
export function sceneToGeoJSONString(model: SceneModel, pretty = true): string {
  return JSON.stringify(sceneToGeoJSON(model), null, pretty ? 2 : 0);
}
