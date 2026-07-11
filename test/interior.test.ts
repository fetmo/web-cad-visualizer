import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import {
  parseScene,
  serializeScene,
  deserializeScene,
} from '../src/core/schema.ts';
import type { SceneModel } from '../src/core/model.ts';
import { DEFAULT_WALL_THICKNESS } from '../src/core/model.ts';
import {
  offsetRing,
  shoelaceArea,
  pointInPolygon,
} from '../src/core/geometry.ts';
import {
  innerContour,
  roomsOf,
  computeInteriorMetrics,
} from '../src/core/interior.ts';
import { addFeature, makeFeature, rectangleRing } from '../src/core/edit.ts';
import { clampInside } from '../src/core/constraints.ts';

const here = dirname(fileURLToPath(import.meta.url));
function loadScene(name: string): SceneModel {
  return parseScene(
    JSON.parse(
      readFileSync(resolve(here, '../examples/sample-site', name), 'utf8'),
    ),
  );
}
const local = loadScene('local.json');
const mainBuilding = local.features.find((f) => f.id === 'bld-main')!;

describe('offsetRing (inner wall contour, CONCEPT.md §7)', () => {
  it('insets a 10×10 rectangle by 1 m to 8×8 (area 64)', () => {
    const inner = offsetRing(rectangleRing([0, 0], [10, 10]), 1)!;
    expect(shoelaceArea(inner)).toBeCloseTo(64, 6);
  });

  it('insets the sample main house (12×9) by the default wall thickness', () => {
    const inner = innerContour(mainBuilding, DEFAULT_WALL_THICKNESS)!;
    const w = 12 - 2 * DEFAULT_WALL_THICKNESS;
    const h = 9 - 2 * DEFAULT_WALL_THICKNESS;
    expect(shoelaceArea(inner)).toBeCloseTo(w * h, 6);
  });

  it('returns null when the offset collapses the polygon', () => {
    // 4 m square offset inward by 3 m would invert.
    expect(offsetRing(rectangleRing([0, 0], [4, 4]), 3)).toBeNull();
  });

  it('the inner contour lies strictly inside the outer footprint', () => {
    const inner = innerContour(mainBuilding)!;
    for (const c of inner.coords) {
      expect(pointInPolygon(mainBuilding.rings[0]!, c)).toBe(true);
    }
  });
});

describe('room containment against the inner contour', () => {
  it('clamps a room corner drawn outside the inner wall back inside', () => {
    const inner = innerContour(mainBuilding)!;
    // A point well outside the building.
    const clamped = clampInside([25, 20], inner);
    expect(pointInPolygon(inner, clamped)).toBe(true);
  });
});

describe('interior metrics (CONCEPT.md §7)', () => {
  it('reports usable area and subtracts room areas', () => {
    // Add two rooms inside the main house on storey 0.
    let scene = addFeature(
      local,
      makeFeature('room', rectangleRing([8.5, 6.5], [13.5, 14.5]), {
        parentId: 'bld-main',
        storey: 0,
      }),
    );
    scene = addFeature(
      scene,
      makeFeature('room', rectangleRing([14, 6.5], [19.5, 14.5]), {
        parentId: 'bld-main',
        storey: 0,
      }),
    );
    const m = computeInteriorMetrics(scene, 'bld-main');
    const usable =
      (12 - 2 * DEFAULT_WALL_THICKNESS) * (9 - 2 * DEFAULT_WALL_THICKNESS);
    expect(m.usableArea).toBeCloseTo(usable, 6);
    expect(m.roomCount).toBe(2);
    expect(m.roomArea).toBeCloseTo(5 * 8 + 5.5 * 8, 6);
    expect(m.remaining).toBeCloseTo(Math.max(0, usable - m.roomArea), 6);
  });

  it('separates rooms by storey', () => {
    let scene = addFeature(
      local,
      makeFeature('room', rectangleRing([9, 7], [12, 12]), {
        parentId: 'bld-main',
        storey: 0,
      }),
    );
    scene = addFeature(
      scene,
      makeFeature('room', rectangleRing([13, 7], [18, 12]), {
        parentId: 'bld-main',
        storey: 1,
      }),
    );
    expect(roomsOf(scene, 'bld-main', 0)).toHaveLength(1);
    expect(roomsOf(scene, 'bld-main', 1)).toHaveLength(1);
  });
});

describe('round-trip: rooms survive save/load (site ↔ interior)', () => {
  it('a room added in interior mode persists through JSON', () => {
    const scene = addFeature(
      local,
      makeFeature('room', rectangleRing([9, 7], [12, 12]), {
        parentId: 'bld-main',
        storey: 0,
      }),
    );
    const back = deserializeScene(serializeScene(scene));
    const room = back.features.find((f) => f.kind === 'room');
    expect(room?.parentId).toBe('bld-main');
    expect(back).toEqual(scene);
  });
});
