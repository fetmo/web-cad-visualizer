/**
 * The single application store (CONCEPT.md §5). One `SceneModel` lives here and
 * every view reads from it — no view keeps a parallel copy (CLAUDE.md #5).
 *
 * M1 is view-only: the store holds the model and supports whole-model
 * replacement (load / import). Command-based undo/redo is M2.
 */
import { create } from 'zustand';
import type { SceneModel } from '../core/model.ts';
import { fromSaveFile } from '../export/save.ts';
import { geoJSONToScene } from '../parse/import.ts';
import { sampleLocalScene } from './sampleScene.ts';

export interface SceneStore {
  scene: SceneModel;
  /** Replace the whole model (e.g. after a load or import). */
  setScene(scene: SceneModel): void;
  /** Load a canonical save-file string through the load gate. */
  loadFromSaveFile(json: string): void;
  /** Import GeoJSON (object or string) and make it the active model. */
  importGeoJSON(input: unknown): void;
}

export const useSceneStore = create<SceneStore>((set) => ({
  scene: sampleLocalScene,
  setScene: (scene) => set({ scene }),
  loadFromSaveFile: (json) => set({ scene: fromSaveFile(json) }),
  importGeoJSON: (input) => set({ scene: geoJSONToScene(input) }),
}));
