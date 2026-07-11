import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { parseScene } from '../src/core/schema.ts';
import type { Ring, SceneModel } from '../src/core/model.ts';
import {
  nearestPointOnRing,
  pointInPolygon,
  shoelaceArea,
} from '../src/core/geometry.ts';
import { clampInside, snapPoint } from '../src/core/constraints.ts';
import {
  addFeature,
  deleteFeature,
  makeFeature,
  moveVertex,
  rectangleRing,
  replaceFeatureRings,
} from '../src/core/edit.ts';
import { computeSiteMetrics } from '../src/core/metrics.ts';
import { makeTransform } from '../src/core/transform.ts';
import { canDeleteSiteFeature } from '../src/render2d/sitePolicy.ts';

const here = dirname(fileURLToPath(import.meta.url));
const sampleDir = resolve(here, '../examples/sample-site');
function loadScene(name: string): SceneModel {
  return parseScene(JSON.parse(readFileSync(resolve(sampleDir, name), 'utf8')));
}
const local = loadScene('local.json');
const parcelRing: Ring = local.features.find((f) => f.id === 'parcel-1')!
  .rings[0]!;

describe('geometry: point-in-polygon and nearest boundary point', () => {
  it('classifies inside / outside / on-edge points', () => {
    expect(pointInPolygon(parcelRing, [20, 15])).toBe(true);
    expect(pointInPolygon(parcelRing, [-1, 15])).toBe(false);
    expect(pointInPolygon(parcelRing, [0, 15])).toBe(true); // on edge
  });

  it('finds the nearest point on the parcel boundary', () => {
    expect(nearestPointOnRing(parcelRing, [50, 15])).toEqual([40, 15]);
  });
});

describe('constraints: containment (CONCEPT.md §11)', () => {
  it('leaves an inside point unchanged', () => {
    expect(clampInside([20, 15], parcelRing)).toEqual([20, 15]);
  });

  it('clamps an outside point back onto the parcel — the containment guard', () => {
    const clamped = clampInside([55, 15], parcelRing);
    expect(pointInPolygon(parcelRing, clamped)).toBe(true);
    expect(clamped[0]).toBeCloseTo(40, 9);
  });

  it('world-coords-only: a screen edit outside the parcel is inverted then clamped inside', () => {
    // Simulate a drag whose pixel lands outside the parcel to the east.
    const t = makeTransform({ minx: 0, miny: 0, maxx: 40, maxy: 30 }, 10, 2);
    const px = t.tx(60); // world x = 60, well outside
    const py = t.ty(15);
    const world = t.inverse(px, py); // back to world (invariant #2)
    expect(world[0]).toBeCloseTo(60, 9);
    const clamped = clampInside(world, parcelRing);
    expect(pointInPolygon(parcelRing, clamped)).toBe(true);
  });
});

describe('constraints: snapping (CONCEPT.md §11)', () => {
  it('snaps to the grid within tolerance', () => {
    const r = snapPoint([0.03, 0.48], { grid: 0.25, tolerance: 0.1 });
    expect(r.snapped).toBe('grid');
    expect(r.point).toEqual([0, 0.5]);
  });

  it('does not snap when nothing is within tolerance', () => {
    const r = snapPoint([0.13, 0.13], { grid: 0.25, tolerance: 0.05 });
    expect(r.snapped).toBeNull();
    expect(r.point).toEqual([0.13, 0.13]);
  });

  it('prefers a corner over the grid', () => {
    const r = snapPoint([5.04, 5.03], {
      corners: [[5, 5]],
      grid: 0.25,
      tolerance: 0.2,
    });
    expect(r.snapped).toBe('corner');
    expect(r.point).toEqual([5, 5]);
  });
});

describe('edit ops (pure)', () => {
  it('addFeature appends without mutating the input', () => {
    const f = makeFeature('building', rectangleRing([0, 0], [10, 10]));
    const next = addFeature(local, f);
    expect(next.features).toHaveLength(local.features.length + 1);
    expect(local.features).toHaveLength(4); // unchanged
  });

  it('deleteFeature removes the feature and its children', () => {
    const withRoom = addFeature(
      local,
      makeFeature('room', rectangleRing([9, 7], [12, 12]), {
        parentId: 'bld-main',
      }),
    );
    const pruned = deleteFeature(withRoom, 'bld-main');
    expect(pruned.features.find((f) => f.id === 'bld-main')).toBeUndefined();
    expect(pruned.features.some((f) => f.parentId === 'bld-main')).toBe(false);
  });

  it('moveVertex keeps a closed ring closed when moving an endpoint', () => {
    const f = makeFeature('building', rectangleRing([0, 0], [10, 10]));
    const scene = addFeature(local, f);
    const moved = moveVertex(scene, f.id, 0, 0, [1, 1]);
    const ring = moved.features.find((x) => x.id === f.id)!.rings[0]!;
    const last = ring.coords.length - 1;
    expect(ring.coords[0]).toEqual([1, 1]);
    expect(ring.coords[last]).toEqual([1, 1]); // closing vertex followed along
  });

  it('replaceFeatureRings swaps geometry', () => {
    const next = replaceFeatureRings(local, 'bld-shed', [
      rectangleRing([28, 20], [34, 26]),
    ]);
    const shed = next.features.find((f) => f.id === 'bld-shed')!;
    expect(shoelaceArea(shed.rings[0]!)).toBeCloseTo(36, 9);
  });
});

describe('site delete protection (regression: parcel is not deletable)', () => {
  it('never offers the parcel as deletable, but allows other features', () => {
    const parcel = local.features.find((f) => f.kind === 'parcel')!;
    const building = local.features.find((f) => f.kind === 'building')!;
    const surface = local.features.find((f) => f.kind === 'surface')!;
    expect(canDeleteSiteFeature(parcel)).toBe(false);
    expect(canDeleteSiteFeature(building)).toBe(true);
    expect(canDeleteSiteFeature(surface)).toBe(true);
  });
});

describe('metrics: live site metrics (CONCEPT.md §6)', () => {
  it('computes parcel/built/coverage for the sample', () => {
    const m = computeSiteMetrics(local);
    expect(m.parcelArea).toBeCloseTo(1200, 6);
    expect(m.builtArea).toBeCloseTo(120, 6);
    expect(m.coverage).toBeCloseTo(0.1, 9);
    expect(m.remaining).toBeCloseTo(1080, 6);
    expect(m.buildingCount).toBe(2);
  });

  it('updates when a building is added', () => {
    const next = addFeature(
      local,
      makeFeature('building', rectangleRing([2, 2], [12, 12])),
    );
    const m = computeSiteMetrics(next);
    expect(m.builtArea).toBeCloseTo(220, 6);
    expect(m.buildingCount).toBe(3);
  });

  it('subtracts interior rings (holes) from footprint area', () => {
    // 10×10 outer (100 m²) with a 2×2 courtyard hole (4 m²) → net 96 m².
    const withHole = {
      ...makeFeature('building', rectangleRing([0, 0], [10, 10])),
      rings: [rectangleRing([0, 0], [10, 10]), rectangleRing([2, 2], [4, 4])],
    };
    const m = computeSiteMetrics(addFeature(local, withHole));
    expect(m.builtArea).toBeCloseTo(120 + 96, 6); // sample 120 + net 96
  });
});
