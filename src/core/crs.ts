/**
 * CRS handling (CONCEPT.md §4.3). The core is CRS-agnostic: a model may be a
 * purely local sketch (`local`, no georeference) or carry a projected CRS.
 * `proj4` handles reprojection; presets cover the CRSs the UI offers.
 *
 * INVARIANT (CLAUDE.md #4): georeference is optional. `local` means "no
 * reprojection" — reprojecting to/from `local`, or between equal CRSs, must NOT
 * invoke proj4 at all. This keeps a no-CRS model working with zero proj4 calls.
 */
import proj4 from 'proj4';
import type { Coord } from './model.ts';

/** Sentinel for "no georeference — a purely local metric sketch". */
export const LOCAL = 'local';

/** proj4 definitions for the presets the UI offers (CONCEPT.md §4.3). */
const PRESET_DEFS: Record<string, string> = {
  'EPSG:25832':
    '+proj=utm +zone=32 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  'EPSG:25833':
    '+proj=utm +zone=33 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  'EPSG:4326': '+proj=longlat +datum=WGS84 +no_defs',
};

let registered = false;
function ensurePresetsRegistered(): void {
  if (registered) return;
  for (const [name, def] of Object.entries(PRESET_DEFS)) {
    proj4.defs(name, def);
  }
  registered = true;
}

/** User-facing preset list for the CRS picker (value + label). */
export const CRS_PRESETS: ReadonlyArray<{ value: string; label: string }> = [
  { value: LOCAL, label: 'Local (no georeference)' },
  { value: 'EPSG:25832', label: 'ETRS89 / UTM zone 32N (EPSG:25832)' },
  { value: 'EPSG:25833', label: 'ETRS89 / UTM zone 33N (EPSG:25833)' },
  { value: 'EPSG:4326', label: 'WGS 84 lon/lat (EPSG:4326)' },
];

/** True for the local sentinel or any absent/empty CRS. */
export function isLocal(crs: string | undefined | null): boolean {
  return !crs || crs === LOCAL;
}

/**
 * Normalize a CRS identifier to canonical `EPSG:<code>` form. Accepts the OGC
 * URN (`urn:ogc:def:crs:EPSG::25832`), `EPSG:25832`, a bare code, or the special
 * `CRS84`/`WGS84` names. Returns `undefined` if nothing recognizable is found.
 */
export function normalizeCrs(
  name: string | undefined | null,
): string | undefined {
  if (!name) return undefined;
  const s = name.trim();
  if (!s || s.toLowerCase() === LOCAL) return undefined;
  if (/(?:^|:)crs84$/i.test(s) || /wgs\s*84/i.test(s)) return 'EPSG:4326';
  const m = s.match(/(\d{4,6})\s*$/);
  return m ? `EPSG:${m[1]}` : undefined;
}

/** Minimal shape of the (legacy) GeoJSON `crs` member we read. */
interface GeoJSONCrsMember {
  crs?: { type?: string; properties?: { name?: string } } | null;
}

/**
 * Detect the CRS of a GeoJSON object from its legacy `crs` member. Returns the
 * canonical `EPSG:<code>` string, or `undefined` when absent (⇒ treat as local
 * unless the caller supplies a default).
 */
export function detectCrsFromGeoJSON(gj: unknown): string | undefined {
  if (typeof gj !== 'object' || gj === null) return undefined;
  const member = (gj as GeoJSONCrsMember).crs;
  const name = member?.properties?.name;
  return normalizeCrs(name ?? undefined);
}

/**
 * Reproject a coordinate from `from` to `to`. When either side is local, or the
 * two CRSs are equal, the coordinate is returned unchanged and **proj4 is never
 * called**. Elevation (Z), if present, is passed through untouched.
 */
export function reproject(coord: Coord, from: string, to: string): Coord {
  if (from === to || isLocal(from) || isLocal(to)) {
    return coord.length === 3
      ? [coord[0], coord[1], coord[2]]
      : [coord[0], coord[1]];
  }
  ensurePresetsRegistered();
  const [x, y] = proj4(from, to, [coord[0], coord[1]]);
  return coord.length === 3 ? [x, y, coord[2]] : [x, y];
}
