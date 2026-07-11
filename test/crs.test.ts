import { describe, it, expect } from 'vitest';
import {
  detectCrsFromGeoJSON,
  isLocal,
  normalizeCrs,
  reproject,
  LOCAL,
} from '../src/core/crs.ts';

describe('CRS handling (CONCEPT.md §4.3)', () => {
  it('normalizes CRS identifiers to canonical EPSG form', () => {
    expect(normalizeCrs('urn:ogc:def:crs:EPSG::25832')).toBe('EPSG:25832');
    expect(normalizeCrs('EPSG:25833')).toBe('EPSG:25833');
    expect(normalizeCrs('urn:ogc:def:crs:OGC:1.3:CRS84')).toBe('EPSG:4326');
    expect(normalizeCrs('local')).toBeUndefined();
    expect(normalizeCrs(undefined)).toBeUndefined();
  });

  it('detects the CRS from a GeoJSON crs member (or undefined when absent)', () => {
    expect(
      detectCrsFromGeoJSON({
        crs: {
          type: 'name',
          properties: { name: 'urn:ogc:def:crs:EPSG::25832' },
        },
      }),
    ).toBe('EPSG:25832');
    expect(
      detectCrsFromGeoJSON({ type: 'FeatureCollection', features: [] }),
    ).toBeUndefined();
  });

  it('treats local / absent CRS as local', () => {
    expect(isLocal(LOCAL)).toBe(true);
    expect(isLocal(undefined)).toBe(true);
    expect(isLocal('')).toBe(true);
    expect(isLocal('EPSG:25832')).toBe(false);
  });

  it('reproject is identity (no-op) for equal or local CRSs', () => {
    const p: [number, number] = [500000, 5700000];
    expect(reproject(p, 'EPSG:25832', 'EPSG:25832')).toEqual(p);
    expect(reproject(p, LOCAL, 'EPSG:25832')).toEqual(p);
    expect(reproject(p, 'EPSG:25832', LOCAL)).toEqual(p);
  });

  it('reproject round-trips through WGS84 within epsilon and preserves Z', () => {
    const p: [number, number, number] = [500000, 5700000, 12.5];
    const ll = reproject(p, 'EPSG:25832', 'EPSG:4326');
    const back = reproject(ll, 'EPSG:4326', 'EPSG:25832');
    expect(back[0]).toBeCloseTo(p[0], 3);
    expect(back[1]).toBeCloseTo(p[1], 3);
    expect(back[2]).toBe(12.5); // elevation passes through untouched
  });
});
