import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import * as THREE from 'three';
import { parseScene } from '../src/core/schema.ts';
import type { SceneModel } from '../src/core/model.ts';
import {
  extrudeFootprint,
  flatRoof,
  gableRoof,
  groundShape,
} from '../src/render3d/primitives.ts';
import { buildScene } from '../src/render3d/scene.ts';

const here = dirname(fileURLToPath(import.meta.url));
function loadScene(name: string): SceneModel {
  return parseScene(
    JSON.parse(
      readFileSync(resolve(here, '../examples/sample-site', name), 'utf8'),
    ),
  );
}
const local = loadScene('local.json');

const square = [
  [0, 0],
  [4, 0],
  [4, 4],
  [0, 4],
] as const;

describe('primitives: the three axis mappings (invariant #7)', () => {
  it('extrudeFootprint rotates -PI/2 and sits at y0', () => {
    const m = extrudeFootprint(square, 2, 5, new THREE.MeshStandardMaterial());
    expect(m.rotation.x).toBeCloseTo(-Math.PI / 2, 9);
    expect(m.position.y).toBeCloseTo(2, 9);
  });

  it('groundShape rotates +PI/2 and is DoubleSide', () => {
    const m = groundShape(square, new THREE.MeshStandardMaterial(), 0);
    expect(m.rotation.x).toBeCloseTo(Math.PI / 2, 9);
    expect((m.material as THREE.Material).side).toBe(THREE.DoubleSide);
  });

  it('gableRoof is DoubleSide and its apex is at ridgeY', () => {
    const m = gableRoof(
      [0, 0],
      [4, 0],
      [0, 4],
      [4, 4],
      3,
      5,
      new THREE.MeshStandardMaterial(),
    );
    expect((m.material as THREE.Material).side).toBe(THREE.DoubleSide);
    m.geometry.computeBoundingBox();
    const bb = m.geometry.boundingBox!;
    expect(bb.max.y).toBeCloseTo(5, 6); // ridge
    expect(bb.min.y).toBeCloseTo(3, 6); // eave
  });

  it('flatRoof is DoubleSide', () => {
    const m = flatRoof(
      [0, 0],
      [4, 0],
      [0, 4],
      [4, 4],
      3,
      new THREE.MeshStandardMaterial(),
    );
    expect((m.material as THREE.Material).side).toBe(THREE.DoubleSide);
  });
});

describe('buildScene (CONCEPT.md §8)', () => {
  it('builds one ground + two buildings (walls + roof) + one surface', () => {
    const group = buildScene(local);
    // parcel ground(1) + main(walls+roof=2) + shed(walls+roof=2) + surface(1) = 6
    expect(group.children).toHaveLength(6);
  });

  it('produces both extrusion (-PI/2) and ground (+PI/2) meshes', () => {
    const group = buildScene(local);
    const rots = group.children.map((c) => Number(c.rotation.x.toFixed(5)));
    expect(rots).toContain(Number((-Math.PI / 2).toFixed(5)));
    expect(rots).toContain(Number((Math.PI / 2).toFixed(5)));
  });

  it('the main house gable reaches its ridge height (≈ 8.5 m on flat terrain)', () => {
    const group = buildScene(local);
    group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(group);
    expect(box.max.y).toBeCloseTo(8.5, 1); // main house ridge
    expect(box.min.y).toBeCloseTo(0, 1); // ground
  });

  it('buildings sit on sloped terrain (raised base) — DoD', () => {
    // Plane rising 1 m per +y: a footprint's base = its centroid y.
    const sloped: SceneModel = {
      ...local,
      terrain: {
        mode: 'slope',
        plane: { p0: [0, 0, 0], p1: [10, 0, 0], p2: [0, 10, 10] },
      },
    };
    // Children order follows feature order: [0]=parcel ground, [1]=main walls.
    const mainWallsFlat = buildScene(local).children[1]!;
    const mainWallsSloped = buildScene(sloped).children[1]!;
    mainWallsFlat.updateMatrixWorld(true);
    mainWallsSloped.updateMatrixWorld(true);
    const flatBase = new THREE.Box3().setFromObject(mainWallsFlat).min.y;
    const slopedBase = new THREE.Box3().setFromObject(mainWallsSloped).min.y;
    expect(flatBase).toBeCloseTo(0, 3); // flat terrain → base 0
    expect(slopedBase).toBeCloseTo(10.5, 1); // centroid y ≈ 10.5 → raised base
  });
});
