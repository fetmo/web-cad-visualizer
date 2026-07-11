/**
 * The world↔screen transform for 2D views (CONCEPT.md §4.1).
 *
 * INVARIANT (CLAUDE.md #3): the Y-flip lives HERE and nowhere else. The model's
 * Y axis points up (north); SVG/screen Y points down. `ty` performs the flip and
 * `inverse` undoes it — no other module may re-derive this mapping.
 *
 * Pure functions, no React, no DOM. Pixels are a view-only derivation of world
 * meters and are never written back to the model except through `inverse`.
 */
import type { Bbox } from './geometry.ts';
import type { Coord } from './model.ts';

export interface Transform {
  /** Pixels per meter. */
  readonly S: number;
  /** Padding around the content, in meters. */
  readonly pad: number;
  /** Canvas width in pixels. */
  readonly W: number;
  /** Canvas height in pixels. */
  readonly H: number;
  /** The world bbox this transform was built for. */
  readonly bbox: Bbox;
  /** World X (m) → pixel X. */
  tx(x: number): number;
  /** World Y (m) → pixel Y (Y-flip: north maps up / to smaller pixel-Y). */
  ty(y: number): number;
  /** World coord → pixel `[px, py]` (elevation ignored). */
  toPixel(c: Coord): [number, number];
  /** Pixel `[px, py]` → world `[x, y]` (m). The inverse of `tx`/`ty`. */
  inverse(px: number, py: number): [number, number];
}

/**
 * Build an invertible affine transform that maps the world `bbox` (plus `pad`
 * meters of margin) into a pixel canvas at scale `S` (px per meter).
 *
 *   W = (w + 2·pad)·S              H = (h + 2·pad)·S
 *   tx(x) = (x − minx + pad)·S     ty(y) = (maxy − y + pad)·S     // Y-flip
 *   inverse: x = px/S + minx − pad; y = maxy + pad − py/S
 */
export function makeTransform(bbox: Bbox, S: number, pad: number): Transform {
  const { minx, miny, maxx, maxy } = bbox;
  const w = maxx - minx;
  const h = maxy - miny;
  const W = (w + 2 * pad) * S;
  const H = (h + 2 * pad) * S;

  const tx = (x: number): number => (x - minx + pad) * S;
  const ty = (y: number): number => (maxy - y + pad) * S; // the one Y-flip

  return {
    S,
    pad,
    W,
    H,
    bbox,
    tx,
    ty,
    toPixel: (c: Coord): [number, number] => [tx(c[0]), ty(c[1])],
    inverse: (px: number, py: number): [number, number] => [
      px / S + minx - pad,
      maxy + pad - py / S,
    ],
  };
}
