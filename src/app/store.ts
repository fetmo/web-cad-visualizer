/**
 * The single application store (CONCEPT.md §5). One `SceneModel` lives here and
 * every view reads from it (CLAUDE.md #5).
 *
 * Undo/redo is a command/patch stack over the model: each edit computes a new
 * `SceneModel` (via the pure ops in core/edit.ts) and commits it, pushing the
 * previous model onto the undo stack. Loads/imports reset history.
 */
import { create } from 'zustand';
import type { Coord, Feature, Ring, SceneModel } from '../core/model.ts';
import {
  addFeature,
  deleteFeature,
  moveVertex,
  replaceFeatureRings,
} from '../core/edit.ts';
import { fromSaveFile } from '../export/save.ts';
import { geoJSONToScene } from '../parse/import.ts';
import { sampleLocalScene } from './sampleScene.ts';

/** Max retained undo steps. */
const HISTORY_LIMIT = 100;

export interface SceneStore {
  scene: SceneModel;
  past: SceneModel[];
  future: SceneModel[];

  // history
  undo(): void;
  redo(): void;
  /** Replace the whole model and reset history (load / import). */
  setScene(scene: SceneModel): void;

  // loads (reset history)
  loadFromSaveFile(json: string): void;
  importGeoJSON(input: unknown): void;

  // edits (undoable)
  addFeature(feature: Feature): void;
  deleteFeature(id: string): void;
  replaceFeatureRings(id: string, rings: Ring[]): void;
  moveVertex(
    id: string,
    ringIndex: number,
    vertexIndex: number,
    point: Coord,
  ): void;

  // transient edits: coalesce a continuous gesture (e.g. a vertex drag) into a
  // single undo step. beginTransientEdit() snapshots; liveMoveVertex() updates
  // without touching history; endTransientEdit() records one history entry.
  beginTransientEdit(): void;
  liveMoveVertex(
    id: string,
    ringIndex: number,
    vertexIndex: number,
    point: Coord,
  ): void;
  endTransientEdit(): void;
}

export const useSceneStore = create<SceneStore>((set, get) => {
  /** Push a new model, recording the previous one for undo. */
  const commit = (next: SceneModel): void => {
    const { scene, past } = get();
    const trimmed =
      past.length >= HISTORY_LIMIT
        ? past.slice(past.length - HISTORY_LIMIT + 1)
        : past;
    set({ scene: next, past: [...trimmed, scene], future: [] });
  };

  const replaceAll = (scene: SceneModel): void =>
    set({ scene, past: [], future: [] });

  // Snapshot captured at the start of a transient gesture (drag).
  let dragBase: SceneModel | null = null;

  return {
    scene: sampleLocalScene,
    past: [],
    future: [],

    undo: () => {
      const { past, future, scene } = get();
      const prev = past[past.length - 1];
      if (!prev) return;
      set({ scene: prev, past: past.slice(0, -1), future: [scene, ...future] });
    },
    redo: () => {
      const { past, future, scene } = get();
      const next = future[0];
      if (!next) return;
      set({ scene: next, past: [...past, scene], future: future.slice(1) });
    },

    setScene: replaceAll,
    loadFromSaveFile: (json) => replaceAll(fromSaveFile(json)),
    importGeoJSON: (input) => replaceAll(geoJSONToScene(input)),

    addFeature: (feature) => commit(addFeature(get().scene, feature)),
    deleteFeature: (id) => commit(deleteFeature(get().scene, id)),
    replaceFeatureRings: (id, rings) =>
      commit(replaceFeatureRings(get().scene, id, rings)),
    moveVertex: (id, ringIndex, vertexIndex, point) =>
      commit(moveVertex(get().scene, id, ringIndex, vertexIndex, point)),

    beginTransientEdit: () => {
      dragBase = get().scene;
    },
    liveMoveVertex: (id, ringIndex, vertexIndex, point) =>
      set({
        scene: moveVertex(get().scene, id, ringIndex, vertexIndex, point),
      }),
    endTransientEdit: () => {
      const base = dragBase;
      dragBase = null;
      if (!base || base === get().scene) return; // no-op gesture
      const { past } = get();
      const trimmed =
        past.length >= HISTORY_LIMIT
          ? past.slice(past.length - HISTORY_LIMIT + 1)
          : past;
      set({ past: [...trimmed, base], future: [] });
    },
  };
});
