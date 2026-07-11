import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { parseScene } from '../src/core/schema.ts';
import type { SceneModel } from '../src/core/model.ts';
import { makeFeature, rectangleRing } from '../src/core/edit.ts';
import { computeSiteMetrics } from '../src/core/metrics.ts';
import { useSceneStore } from '../src/app/store.ts';

const here = dirname(fileURLToPath(import.meta.url));
function loadScene(name: string): SceneModel {
  return parseScene(
    JSON.parse(
      readFileSync(resolve(here, '../examples/sample-site', name), 'utf8'),
    ),
  );
}

const base = loadScene('local.json');

describe('store undo/redo (CONCEPT.md §5)', () => {
  beforeEach(() => {
    useSceneStore.setState({ scene: base, past: [], future: [] });
  });

  it('an edit is undoable and redoable (deep-equal round-trip)', () => {
    const store = useSceneStore.getState();
    store.addFeature(makeFeature('building', rectangleRing([2, 2], [12, 12])));

    expect(
      computeSiteMetrics(useSceneStore.getState().scene).builtArea,
    ).toBeCloseTo(220, 6);
    expect(useSceneStore.getState().past).toHaveLength(1);

    useSceneStore.getState().undo();
    expect(useSceneStore.getState().scene).toEqual(base); // exactly restored
    expect(
      computeSiteMetrics(useSceneStore.getState().scene).builtArea,
    ).toBeCloseTo(120, 6);

    useSceneStore.getState().redo();
    expect(
      computeSiteMetrics(useSceneStore.getState().scene).builtArea,
    ).toBeCloseTo(220, 6);
  });

  it('a new edit clears the redo stack', () => {
    const s = useSceneStore.getState();
    s.addFeature(makeFeature('building', rectangleRing([0, 0], [5, 5])));
    useSceneStore.getState().undo();
    expect(useSceneStore.getState().future).toHaveLength(1);

    useSceneStore
      .getState()
      .addFeature(makeFeature('surface', rectangleRing([0, -6], [40, 0])));
    expect(useSceneStore.getState().future).toHaveLength(0);
  });

  it('undo at the beginning and redo at the end are no-ops', () => {
    useSceneStore.getState().undo();
    expect(useSceneStore.getState().scene).toEqual(base);
    useSceneStore.getState().redo();
    expect(useSceneStore.getState().scene).toEqual(base);
  });

  it('coalesces a transient drag into a single undo step', () => {
    const s = useSceneStore.getState();
    s.beginTransientEdit();
    s.liveMoveVertex('bld-shed', 0, 0, [27, 19]);
    useSceneStore.getState().liveMoveVertex('bld-shed', 0, 0, [26, 18]);
    useSceneStore.getState().liveMoveVertex('bld-shed', 0, 0, [25, 17]);
    useSceneStore.getState().endTransientEdit();

    // Many live updates, exactly one history entry.
    expect(useSceneStore.getState().past).toHaveLength(1);
    expect(useSceneStore.getState().scene).not.toEqual(base);

    useSceneStore.getState().undo();
    expect(useSceneStore.getState().scene).toEqual(base); // whole drag undone at once
  });

  it('a transient edit that changes nothing adds no history entry', () => {
    const s = useSceneStore.getState();
    s.beginTransientEdit();
    s.endTransientEdit();
    expect(useSceneStore.getState().past).toHaveLength(0);
  });

  it('setScene resets history (load / import)', () => {
    const s = useSceneStore.getState();
    s.addFeature(makeFeature('building', rectangleRing([0, 0], [5, 5])));
    expect(useSceneStore.getState().past.length).toBeGreaterThan(0);
    useSceneStore.getState().setScene(base);
    expect(useSceneStore.getState().past).toHaveLength(0);
    expect(useSceneStore.getState().future).toHaveLength(0);
  });
});
