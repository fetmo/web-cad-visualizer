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

/**
 * The local 3D frame (CONCEPT.md §4.2): a world origin and the front-edge angle.
 * Both are metric world quantities; the mapping to Three.js units is 1:1.
 */
export interface LocalFrame3D {
  /** World origin subtracted before rotation (m). */
  readonly originEN: readonly [number, number];
  /** Front-edge bearing in degrees; the model is rotated by −this. */
  readonly frontAngleDeg: number;
}

/**
 * World XY → local 3D ground plane `[x, z]` (CONCEPT.md §4.2):
 *
 *   local = R(−frontAngleDeg) · (worldXY − originEN);   x = cross, z = depth.
 *
 * Height (y, up) is added separately by the scene builder. This is a rigid
 * transform (rotation + translation, determinant +1) — no mirror, so handedness
 * is preserved (invariant / DoD: right-handed, front at z≈0). 1 unit = 1 meter.
 */
export function worldToLocal3D(
  worldXY: readonly [number, number] | readonly [number, number, number],
  frame: LocalFrame3D,
): [number, number] {
  const dx = worldXY[0] - frame.originEN[0];
  const dy = worldXY[1] - frame.originEN[1];
  const a = (frame.frontAngleDeg * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  // R(−a) · d
  const x = dx * cos + dy * sin;
  const z = -dx * sin + dy * cos;
  return [x, z];
}
