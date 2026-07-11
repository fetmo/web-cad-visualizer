import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { parseScene } from '../src/core/schema.ts';
import type { SceneModel } from '../src/core/model.ts';
import {
  bboxOfFeatures,
  centroid,
  edgeLengths,
  shoelaceArea,
} from '../src/core/geometry.ts';

const here = dirname(fileURLToPath(import.meta.url));
const sampleDir = resolve(here, '../examples/sample-site');
function loadScene(name: string): SceneModel {
  return parseScene(JSON.parse(readFileSync(resolve(sampleDir, name), 'utf8')));
}

const local = loadScene('local.json');
const feat = (id: string) => local.features.find((f) => f.id === id)!;

describe('geometry helpers on the sample', () => {
  it('shoelaceArea matches known footprints (m²)', () => {
    expect(shoelaceArea(feat('parcel-1').rings[0]!)).toBeCloseTo(40 * 30, 6);
    expect(shoelaceArea(feat('bld-main').rings[0]!)).toBeCloseTo(12 * 9, 6);
    expect(shoelaceArea(feat('bld-shed').rings[0]!)).toBeCloseTo(4 * 3, 6);
  });

  it('edgeLengths returns each edge in order for a closed ring', () => {
    expect(edgeLengths(feat('parcel-1').rings[0]!)).toEqual([40, 30, 40, 30]);
  });

  it('centroid of the parcel is its center', () => {
    const [cx, cy] = centroid(feat('parcel-1').rings[0]!);
    expect(cx).toBeCloseTo(20, 6);
    expect(cy).toBeCloseTo(15, 6);
  });

  it('bboxOfFeatures spans parcel and the context lane (which sits below y=0)', () => {
    const bb = bboxOfFeatures(local.features)!;
    expect(bb).toEqual({ minx: 0, miny: -6, maxx: 40, maxy: 30 });
  });

  it('bboxOfFeatures is null for an empty feature set', () => {
    expect(bboxOfFeatures([])).toBeNull();
  });
});
