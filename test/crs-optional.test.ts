import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

// Replace proj4 with a transform that explodes if ever invoked. `.defs` is a
// separate no-op so preset registration (not a coordinate transform) is allowed.
const proj4Transform = vi.fn(() => {
  throw new Error('proj4 transform must NOT be called for a local model');
});
vi.mock('proj4', () => {
  const fn = Object.assign(proj4Transform, { defs: vi.fn() });
  return { default: fn };
});

// Import AFTER the mock is registered.
const { parseScene } = await import('../src/core/schema.ts');
const { sceneToGeoJSON } = await import('../src/export/geojson.ts');
const { geoJSONToScene } = await import('../src/parse/import.ts');

const here = dirname(fileURLToPath(import.meta.url));
const localRaw = JSON.parse(
  readFileSync(resolve(here, '../examples/sample-site/local.json'), 'utf8'),
);

describe('CRS is optional (CLAUDE.md #4)', () => {
  it('imports and exports the local sample with zero proj4 transform calls', () => {
    const scene = parseScene(localRaw);
    const gj = sceneToGeoJSON(scene);
    const back = geoJSONToScene(gj);

    expect(back.frame.crs).toBeUndefined(); // stayed a pure local sketch
    expect(proj4Transform).not.toHaveBeenCalled();
  });
});
