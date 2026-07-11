/**
 * Save / load (CONCEPT.md §5, §10): the canonical full-model persistence.
 *
 * The save file is the entire `SceneModel` as JSON. Loading goes through the
 * schema load gate, so a save file is validated exactly like any other input.
 * The core functions are pure; the browser helpers are thin, DOM-guarded wrappers
 * so this module stays importable in tests (CLAUDE.md #10 — stateless).
 */
import type { SceneModel } from '../core/model.ts';
import { deserializeScene, serializeScene } from '../core/schema.ts';

/** Serialize a model to the canonical save-file string. */
export function toSaveFile(model: SceneModel): string {
  return serializeScene(model, true);
}

/** Parse a save-file string back into a validated model (the load gate). */
export function fromSaveFile(json: string): SceneModel {
  return deserializeScene(json);
}

/** Default download filename for a save file. */
export const DEFAULT_SAVE_FILENAME = 'site.scene.json';

/**
 * Trigger a browser download of `text` as `filename`. No-op outside a browser
 * (keeps the module importable in Node/test environments).
 */
export function downloadText(
  filename: string,
  text: string,
  mime = 'application/json',
): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Download the model as a canonical save file. */
export function downloadSaveFile(
  model: SceneModel,
  filename = DEFAULT_SAVE_FILENAME,
): void {
  downloadText(filename, toSaveFile(model));
}
