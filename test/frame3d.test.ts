import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { parseScene } from '../src/core/schema.ts';
import type { SceneModel, Terrain } from '../src/core/model.ts';
import { worldToLocal3D } from '../src/core/transform.ts';
import { resolveFrame, detectFrontEdge } from '../src/core/frame.ts';
import { sampleHeight, sampleFeatureBase } from '../src/core/terrain.ts';

const here = dirname(fileURLToPath(import.meta.url));
function loadScene(name: string): SceneModel {
  return parseScene(
    JSON.parse(
      readFileSync(resolve(here, '../examples/sample-site', name), 'utf8'),
    ),
  );
}
const local = loadScene('local.json');
const geo = loadScene('georeferenced.json');

describe('worldToLocal3D (CONCEPT.md §4.2)', () => {
  it('maps the front edge to z ≈ 0 (front faces the viewer)', () => {
    // Local sample: front edge is parcel edge 0, the bottom edge y=0.
    const frame = resolveFrame(local);
    for (const x of [0, 10, 20, 40]) {
      const [, z] = worldToLocal3D([x, 0], frame);
      expect(z).toBeCloseTo(0, 9);
    }
    // A point set back from the front (larger world-y) has larger depth z.
    const [, zBack] = worldToLocal3D([20, 15], frame);
    expect(zBack).toBeGreaterThan(0);
  });

  it('is right-handed: a rigid transform preserves orientation (no mirror)', () => {
    const frame = { originEN: [3, 7] as const, frontAngleDeg: 37 };
    // Signed area of a triangle must keep its sign through the transform.
    const tri: [number, number][] = [
      [0, 0],
      [4, 0],
      [0, 3],
    ];
    const before = signed2(tri[0]!, tri[1]!, tri[2]!);
    const m = tri.map((p) => worldToLocal3D(p, frame)) as [number, number][];
    const after = signed2(m[0]!, m[1]!, m[2]!);
    expect(Math.sign(after)).toBe(Math.sign(before));
    expect(Math.abs(after)).toBeCloseTo(Math.abs(before), 9); // rigid: area preserved
  });

  it('translates a georeferenced model to a local origin at the front edge', () => {
    const frame = resolveFrame(geo);
    // Origin is the front-edge start; that vertex maps to [0, 0].
    const [x0, z0] = worldToLocal3D(
      [frame.originEN[0], frame.originEN[1]],
      frame,
    );
    expect(x0).toBeCloseTo(0, 6);
    expect(z0).toBeCloseTo(0, 6);
  });
});

describe('front-edge resolution (CONCEPT.md §4.2, §9.1)', () => {
  it('honors the model frontEdgeRef and angle', () => {
    const frame = resolveFrame(local);
    expect(frame.frontAngleDeg).toBe(0);
    expect(frame.originEN).toEqual([0, 0]); // parcel edge 0 start
  });

  it('detects the parcel edge nearest the main building when unset', () => {
    const stripped: SceneModel = {
      ...local,
      frame: {}, // no frontEdgeRef / origin / angle
    };
    const edge = detectFrontEdge(stripped)!;
    expect(edge.featureId).toBe('parcel-1');
    expect(edge.edgeIndex).toBe(0); // bottom edge, nearest the main house
  });
});

describe('terrain sampling (CONCEPT.md §4.4)', () => {
  it('flat terrain is 0 everywhere', () => {
    const flat: Terrain = { mode: 'flat' };
    expect(sampleHeight(flat, 0, 0)).toBe(0);
    expect(sampleHeight(flat, 123, -45)).toBe(0);
  });

  it('a sloped plane places points at the plane height', () => {
    // Plane rising 1 m per meter of +y: elevation = y.
    const slope: Terrain = {
      mode: 'slope',
      plane: { p0: [0, 0, 0], p1: [10, 0, 0], p2: [0, 10, 10] },
    };
    expect(sampleHeight(slope, 5, 0)).toBeCloseTo(0, 9);
    expect(sampleHeight(slope, 5, 8)).toBeCloseTo(8, 9);
    expect(sampleHeight(slope, 20, 3)).toBeCloseTo(3, 9);
  });

  it('a building sits on the sampled base height (DoD)', () => {
    const slope: Terrain = {
      mode: 'slope',
      plane: { p0: [0, 0, 0], p1: [10, 0, 0], p2: [0, 10, 10] },
    };
    const building = local.features.find((f) => f.id === 'bld-main')!;
    // Main house centroid is at world y ≈ 10.5 → base ≈ 10.5 on this plane.
    expect(sampleFeatureBase(slope, building)).toBeCloseTo(10.5, 6);
  });

  it('gradient slope rises along its direction', () => {
    const grad: Terrain = {
      mode: 'slope',
      gradient: { dir: [1, 0], slope: 0.5 },
    };
    expect(sampleHeight(grad, 0, 99)).toBeCloseTo(0, 9);
    expect(sampleHeight(grad, 10, 0)).toBeCloseTo(5, 9);
  });
});

/** Twice the signed area of triangle abc (orientation sign). */
function signed2(
  a: [number, number],
  b: [number, number],
  c: [number, number],
): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}
