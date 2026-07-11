/**
 * Stable id / label helpers (CONCEPT.md §5). Ids are opaque, stable, unique
 * strings. Generated once when an object is created and never re-derived, so
 * undo/redo replays preserve identity.
 */

/**
 * Create a unique id with a readable prefix, e.g. `building-3f9a2c`. Uses
 * `crypto.randomUUID` when available and falls back to a time/counter-based
 * suffix otherwise (Node/test environments without the WebCrypto global).
 */
let fallbackCounter = 0;
export function createId(prefix: string): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) {
    return `${prefix}-${g.crypto.randomUUID().slice(0, 8)}`;
  }
  fallbackCounter += 1;
  return `${prefix}-${fallbackCounter.toString(36)}${Date.now().toString(36)}`;
}

/** True if the id is unused among the given existing ids. */
export function isUniqueId(id: string, existing: Iterable<string>): boolean {
  for (const e of existing) if (e === id) return false;
  return true;
}
