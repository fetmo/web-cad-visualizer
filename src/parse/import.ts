/**
 * Import adapters (CONCEPT.md §6, §10): external formats → `SceneModel`.
 *
 * Everything funnels through the schema load gate (`parseScene`) so an imported
 * model is validated exactly like a save file (CLAUDE.md — single load gate).
 * Import is CRS-agnostic: with no CRS and no requested target, no proj4 call is
 * made (CLAUDE.md #4).
 */
import { createEmptyScene } from '../core/model.ts';
import type { FeatureKind, SceneModel } from '../core/model.ts';
import { parseScene } from '../core/schema.ts';
import { detectCrsFromGeoJSON, isLocal, reproject } from '../core/crs.ts';
import type {
  GJFeature,
  GJFeatureCollection,
  GJGeometry,
  GJPosition,
} from '../export/geojson.ts';

export interface ImportOptions {
  /** Kind assigned to geometry that carries no `kind` property. */
  defaultKind?: FeatureKind;
  /** If set (and non-local), reproject imported coordinates into this CRS. */
  targetCrs?: string;
  /** Prefix for generated ids when the source has none. */
  idPrefix?: string;
}

// --- helpers -------------------------------------------------------------

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null
    ? (v as Record<string, unknown>)
    : null;
}

function positionToCoord(pos: GJPosition): number[] {
  const x = pos[0];
  const y = pos[1];
  if (typeof x !== 'number' || typeof y !== 'number') {
    throw new Error('Invalid GeoJSON position: expected numeric [x, y]');
  }
  const z = pos[2];
  return typeof z === 'number' ? [x, y, z] : [x, y];
}

function maybe<T>(
  value: unknown,
  guard: (v: unknown) => v is T,
): T | undefined {
  return guard(value) ? value : undefined;
}
const isString = (v: unknown): v is string => typeof v === 'string';
const isNumber = (v: unknown): v is number => typeof v === 'number';

/** Rings of a GeoJSON geometry as one polygon per outer ring set. */
function geometryPolygons(geom: GJGeometry): GJPosition[][][] {
  return geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
}

// --- GeoJSON -------------------------------------------------------------

/**
 * Convert GeoJSON (object or string) into a validated `SceneModel`. Detects the
 * CRS from the collection's `crs` member; ingests optional Z on each vertex.
 */
export function geoJSONToScene(
  input: unknown,
  opts: ImportOptions = {},
): SceneModel {
  const gj = typeof input === 'string' ? (JSON.parse(input) as unknown) : input;
  const root = asRecord(gj);
  if (
    !root ||
    root.type !== 'FeatureCollection' ||
    !Array.isArray(root.features)
  ) {
    throw new Error('Unsupported GeoJSON: expected a FeatureCollection');
  }

  const sourceCrs = detectCrsFromGeoJSON(gj);
  const target = opts.targetCrs;
  const willReproject =
    !!target &&
    !isLocal(target) &&
    !!sourceCrs &&
    !isLocal(sourceCrs) &&
    target !== sourceCrs;
  const prefix = opts.idPrefix ?? 'feat';

  const rawFeatures: unknown[] = [];
  let index = 0;
  for (const rawFeat of (root as unknown as GJFeatureCollection).features) {
    const feat = asRecord(rawFeat) as GJFeature | null;
    if (!feat || feat.type !== 'Feature' || !feat.geometry) continue;
    const geom = feat.geometry;
    if (geom.type !== 'Polygon' && geom.type !== 'MultiPolygon') continue;
    const props = asRecord(feat.properties) ?? {};

    for (const polygon of geometryPolygons(geom)) {
      const rings = polygon.map((ring) => ({
        coords: ring.map((pos) => {
          const c = positionToCoord(pos);
          if (!willReproject) return c;
          const [rx, ry, rz] = reproject(
            c as [number, number],
            sourceCrs!,
            target!,
          );
          return rz !== undefined ? [rx, ry, rz] : [rx, ry];
        }),
      }));

      rawFeatures.push({
        id: maybe(props.id, isString) ?? `${prefix}-${index}`,
        kind: maybe(props.kind, isString) ?? opts.defaultKind ?? 'building',
        ...(maybe(props.label, isString) !== undefined
          ? { label: props.label }
          : {}),
        ...(maybe(props.styleRef, isString) !== undefined
          ? { styleRef: props.styleRef }
          : {}),
        ...(maybe(props.parentId, isString) !== undefined
          ? { parentId: props.parentId }
          : {}),
        ...(maybe(props.storey, isNumber) !== undefined
          ? { storey: props.storey }
          : {}),
        rings,
      });
      index++;
    }
  }

  const base = createEmptyScene();
  const rawModel = {
    ...base,
    frame: willReproject
      ? { crs: target }
      : sourceCrs
        ? { crs: sourceCrs }
        : {},
    features: rawFeatures,
  };
  return parseScene(rawModel); // the load gate validates kinds, coords, etc.
}

// --- WKT ------------------------------------------------------------------

/** Parse one WKT ring body ("x y, x y z, ...") into coordinate arrays. */
function parseWktRing(body: string): number[][] {
  return body
    .split(',')
    .map((pair) => pair.trim().split(/\s+/).map(Number))
    .map((nums) => {
      if (nums.length < 2 || nums.some((n) => Number.isNaN(n))) {
        throw new Error(`Invalid WKT coordinate: "${nums.join(' ')}"`);
      }
      const [x, y, z] = nums;
      return z !== undefined ? [x!, y!, z] : [x!, y!];
    });
}

/** Split "(ring),(ring)" (one polygon's ring list) into ring bodies. */
function splitRings(polygonBody: string): string[] {
  const rings: string[] = [];
  const re = /\(([^()]*)\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(polygonBody)) !== null) {
    if (m[1] !== undefined) rings.push(m[1]);
  }
  return rings;
}

/**
 * Convert WKT (`POLYGON`/`MULTIPOLYGON`, optional `Z`) into a validated
 * `SceneModel`. WKT carries no attributes, so `kind` comes from
 * `opts.defaultKind` (default `building`) and ids are generated.
 */
export function wktToScene(text: string, opts: ImportOptions = {}): SceneModel {
  const src = text.trim();
  const kind: FeatureKind = opts.defaultKind ?? 'building';
  const prefix = opts.idPrefix ?? 'feat';

  const upper = src.toUpperCase();
  let polygonBodies: string[];
  if (upper.startsWith('MULTIPOLYGON')) {
    // Each polygon is a "((ring),(ring))" group.
    const inner = src.slice(src.indexOf('(') + 1, src.lastIndexOf(')'));
    polygonBodies = [];
    const re = /\(\s*\([^]*?\)\s*\)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(inner)) !== null) polygonBodies.push(m[0]);
  } else if (upper.startsWith('POLYGON')) {
    polygonBodies = [src.slice(src.indexOf('('), src.lastIndexOf(')') + 1)];
  } else {
    throw new Error('Unsupported WKT: expected POLYGON or MULTIPOLYGON');
  }

  const rawFeatures = polygonBodies.map((body, i) => ({
    id: `${prefix}-${i}`,
    kind,
    rings: splitRings(body).map((ring) => ({ coords: parseWktRing(ring) })),
  }));

  const base = createEmptyScene();
  const rawModel = {
    ...base,
    frame: !isLocal(opts.targetCrs) ? { crs: opts.targetCrs } : {},
    features: rawFeatures,
  };
  return parseScene(rawModel);
}
