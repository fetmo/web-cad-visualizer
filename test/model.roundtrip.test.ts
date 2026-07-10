import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import {
  parseScene,
  safeParseScene,
  serializeScene,
  deserializeScene,
} from '../src/core/schema.ts';
import { createEmptyScene, MODEL_VERSION } from '../src/core/model.ts';

const here = dirname(fileURLToPath(import.meta.url));
const sampleDir = resolve(here, '../examples/sample-site');

function loadRaw(name: string): unknown {
  return JSON.parse(readFileSync(resolve(sampleDir, name), 'utf8'));
}

describe('SceneModel round-trip', () => {
  for (const name of ['local.json', 'georeferenced.json']) {
    it(`parse → serialize → parse is deep-equal for ${name}`, () => {
      const raw = loadRaw(name);
      const model = parseScene(raw);

      // parse → serialize → deserialize must reproduce the model exactly.
      const roundTripped = deserializeScene(serializeScene(model));
      expect(roundTripped).toEqual(model);

      // The validated model must also equal the original raw JSON (no fields
      // silently dropped or added by the schema).
      expect(model).toEqual(raw);
    });
  }

  it('empty factory scene round-trips and is structurally complete', () => {
    const empty = createEmptyScene();
    const roundTripped = deserializeScene(serializeScene(empty));
    expect(roundTripped).toEqual(empty);

    // Every collection is present so consumers never branch on undefined.
    expect(empty.units).toBe('m');
    expect(empty.version).toBe(MODEL_VERSION);
    for (const key of [
      'features',
      'walls',
      'constraints',
      'variants',
      'styles',
      'openingStyles',
    ] as const) {
      expect(Array.isArray(empty[key])).toBe(true);
    }
  });
});

describe('SceneModel schema guards (invariants)', () => {
  it('is metric-only: rejects any non-meter unit', () => {
    // Would FAIL if the metric-core invariant (CONCEPT.md §2.1) were relaxed.
    const bad = { ...createEmptyScene(), units: 'ft' };
    expect(safeParseScene(bad).success).toBe(false);
  });

  it('rejects malformed coordinates (wrong arity)', () => {
    const base = createEmptyScene();
    const bad = {
      ...base,
      features: [
        {
          id: 'x',
          kind: 'parcel',
          rings: [{ coords: [[1]] }], // not a Vec2 or Vec3
        },
      ],
    };
    expect(safeParseScene(bad).success).toBe(false);
  });

  it('accepts both Vec2 and Vec3 (optional elevation) coordinates', () => {
    const base = createEmptyScene();
    const ok = {
      ...base,
      features: [
        {
          id: 'x',
          kind: 'parcel',
          rings: [
            {
              coords: [
                [0, 0],
                [1, 0, 2.5], // elevation carried on one vertex
                [1, 1],
                [0, 0],
              ],
            },
          ],
        },
      ],
    };
    expect(safeParseScene(ok).success).toBe(true);
  });

  it('rejects unknown feature kinds', () => {
    const base = createEmptyScene();
    const bad = {
      ...base,
      features: [{ id: 'x', kind: 'spaceship', rings: [] }],
    };
    expect(safeParseScene(bad).success).toBe(false);
  });
});

describe('Load gate', () => {
  // Loading a save file MUST go through the schema (deserializeScene ->
  // parseScene -> sceneModelSchema.parse). These tests fail if a code path ever
  // returns an unvalidated model.
  it('accepts a valid save-file string and returns a typed model', () => {
    const empty = createEmptyScene();
    const loaded = deserializeScene(serializeScene(empty));
    expect(loaded).toEqual(empty);
  });

  it('rejects a structurally-invalid save file (missing required fields)', () => {
    const truncated = JSON.stringify({ version: '1.0.0', units: 'm' });
    expect(() => deserializeScene(truncated)).toThrow();
  });

  it('rejects malformed JSON before it can become a model', () => {
    expect(() => deserializeScene('{ not json')).toThrow();
  });

  it('the schema-derived type and the factory agree (single definition)', () => {
    // If model.ts redeclared a shape that drifted from schema.ts, the factory
    // output would fail the schema here.
    expect(safeParseScene(createEmptyScene()).success).toBe(true);
  });
});
