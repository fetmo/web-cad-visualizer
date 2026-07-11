import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { parseScene } from '../src/core/schema.ts';
import type { SceneModel } from '../src/core/model.ts';
import { sceneToGeoJSON } from '../src/export/geojson.ts';
import { geoJSONToScene, wktToScene } from '../src/parse/import.ts';
import { toSaveFile, fromSaveFile } from '../src/export/save.ts';
import { shoelaceArea } from '../src/core/geometry.ts';

const here = dirname(fileURLToPath(import.meta.url));
const sampleDir = resolve(here, '../examples/sample-site');
function loadScene(name: string): SceneModel {
  return parseScene(JSON.parse(readFileSync(resolve(sampleDir, name), 'utf8')));
}

/** All coordinates of a scene, keyed by feature id, as flat number arrays. */
function coordsById(scene: SceneModel): Map<string, number[][]> {
  const map = new Map<string, number[][]>();
  for (const f of scene.features) {
    const flat: number[][] = [];
    for (const ring of f.rings) for (const c of ring.coords) flat.push([...c]);
    map.set(f.id, flat);
  }
  return map;
}

function expectCoordsClose(
  a: Map<string, number[][]>,
  b: Map<string, number[][]>,
) {
  expect([...b.keys()].sort()).toEqual([...a.keys()].sort());
  for (const [id, coordsA] of a) {
    const coordsB = b.get(id)!;
    expect(coordsB.length).toBe(coordsA.length);
    coordsA.forEach((ca, i) => {
      const cb = coordsB[i]!;
      expect(cb.length).toBe(ca.length);
      ca.forEach((v, k) => expect(cb[k]).toBeCloseTo(v, 9));
    });
  }
}

describe('GeoJSON round-trip preserves world coordinates', () => {
  for (const name of ['local.json', 'georeferenced.json']) {
    it(`import(export(${name})) preserves every coordinate`, () => {
      const scene = loadScene(name);
      const back = geoJSONToScene(sceneToGeoJSON(scene));
      expectCoordsClose(coordsById(scene), coordsById(back));
    });
  }

  it('carries the CRS through export → import for the georeferenced sample', () => {
    const scene = loadScene('georeferenced.json');
    const back = geoJSONToScene(sceneToGeoJSON(scene));
    expect(back.frame.crs).toBe('EPSG:25832');
  });

  it('emits no crs member for a local (CRS-less) model', () => {
    const scene = loadScene('local.json');
    expect(sceneToGeoJSON(scene).crs).toBeUndefined();
  });
});

describe('Save / load reproduces the model exactly', () => {
  for (const name of ['local.json', 'georeferenced.json']) {
    it(`toSaveFile → fromSaveFile is deep-equal for ${name}`, () => {
      const scene = loadScene(name);
      expect(fromSaveFile(toSaveFile(scene))).toEqual(scene);
    });
  }
});

describe('WKT import', () => {
  it('parses a POLYGON into a typed feature with the right area', () => {
    const scene = wktToScene('POLYGON ((0 0, 10 0, 10 5, 0 5, 0 0))', {
      defaultKind: 'building',
    });
    expect(scene.features).toHaveLength(1);
    const f = scene.features[0]!;
    expect(f.kind).toBe('building');
    expect(shoelaceArea(f.rings[0]!)).toBeCloseTo(50, 6);
  });

  it('ingests optional Z from POLYGON Z', () => {
    const scene = wktToScene(
      'POLYGON Z ((0 0 1.5, 10 0 1.5, 10 5 1.5, 0 5 1.5, 0 0 1.5))',
    );
    const first = scene.features[0]!.rings[0]!.coords[0]!;
    expect(first).toEqual([0, 0, 1.5]);
  });

  it('parses MULTIPOLYGON into one feature per polygon', () => {
    const scene = wktToScene(
      'MULTIPOLYGON (((0 0, 2 0, 2 2, 0 2, 0 0)), ((5 5, 7 5, 7 7, 5 7, 5 5)))',
      { defaultKind: 'surface' },
    );
    expect(scene.features).toHaveLength(2);
    expect(scene.features.every((f) => f.kind === 'surface')).toBe(true);
  });

  it('rejects unsupported WKT', () => {
    expect(() => wktToScene('POINT (1 2)')).toThrow();
  });
});
