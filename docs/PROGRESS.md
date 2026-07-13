# Progress log

Append-only full history. **Newest last.** On every COMMIT, append the complete
entry here, then refresh the short "last 3" summary in
[`CLAUDE.md`](../CLAUDE.md). `CLAUDE.md` never inlines the full log.

Entry shape:

```
## <Mn — title> — <YYYY-MM-DD> — <commit sha>
**DoD met:** …
**Delivered:** …
**Decisions:** …
**Open assumptions carried forward:** …
```

---

## M0 — Scaffold & model — 2026-07-10 — 4f2edf2830ab4b71384671fec07c0e54d5f25992

**DoD met:** `npm run dev` boots an empty canvas · schema round-trips the
fictional sample (parse → serialize → deep-equal for `local.json` and
`georeferenced.json`) · CI green on `main` (typecheck + lint + format check +
test + build; run #2, conclusion `success`).

**Delivered:** Vite + React 18 + TypeScript (strict) scaffold; ESLint (flat
config) + Prettier; Vitest; CI workflow (`.github/workflows/ci.yml`); LICENSE
(MIT); English README; `CONCEPT.md` at repo root as source of truth; `SceneModel`
zod schema + derived types + `createEmptyScene()` factory + invariant constants;
`examples/sample-site/` (local + synthetic-georeferenced variant, fictional
`EPSG:25832` origin `[500000, 5700000]`); round-trip + invariant-guard test
suite; app shell that boots an empty `touch-action: none` canvas.

**Decisions:**

- **State store = Zustand.** A small store held outside the React tree fits this
  app: `site`/`interior`/`3d` are multiple views over one `SceneModel` (split
  view), undo/redo is a command/patch stack over that store, and transforms are
  `useMemo` derivations — Zustand gives this without prop-drilling or a reducer's
  boilerplate. Decided now; the store itself lands with the first editing/undo
  work (M1–M2). The M0 shell holds the model locally and adds no store yet.
- **zod is the canonical model source (TS via `z.infer`).** Shapes are defined
  once in `core/schema.ts`; TS types are derived, never hand-maintained in
  parallel. `core/model.ts` re-exports the derived types and owns only
  factories/constants. _(Adopted in the follow-up docs/consolidation pass on
  2026-07-10 — the original M0 scaffold commit above hand-wrote the interfaces;
  they were collapsed to `z.infer` with zero shape/behavior change, verified by
  the unchanged round-trip suite.)_
- **Import extensions = explicit `.ts`/`.tsx` (Option A).** Kept explicit
  extensions with `"allowImportingTsExtensions": true` + `"noEmit": true` in
  `tsconfig.json` (Vite/esbuild transpiles; `tsc` only typechecks).

**Open assumptions carried forward:** see "Known open decisions / risks" in
`CLAUDE.md` (stable wall identity → decide before M5; CSG openings → post-v1;
share-link size ceiling → decide in M6). Georeferenced sample origin is
synthetic and not a real location.

---

## M1 — 2D core — 2026-07-11 — a097c85b4cf45740160d2cca2cb59cb697324683

**DoD met:** the sample imports (WKT + GeoJSON, CRS detected when present) ·
renders to scale in site mode (verified in-browser: parcel/buildings/surface,
corner points, edge-length labels, area metrics — 1200 m² parcel, 120 m² built,
10% coverage) · GeoJSON export → import preserves every coordinate for both
samples · save/load reproduces the model exactly · 36 tests green · CI green.

**Delivered:**

- `core/transform.ts` — `makeTransform(bbox, S, pad) → { tx, ty, toPixel,
inverse, W, H }`; the Y-flip is isolated here (invariant #3). Pure, no React.
- `core/geometry.ts` — read-only helpers: `shoelaceArea`, `centroid`,
  `edgeLengths`, `distance`, `bboxOfCoords`/`bboxOfFeatures` (elevation ignored;
  `longAxis`/`offset` deferred to M2/M3).
- `core/crs.ts` — proj4 presets (`local`, `EPSG:25832`, `EPSG:25833`,
  `EPSG:4326`), `detectCrsFromGeoJSON`/`normalizeCrs`, `reproject`, `isLocal`.
  Local/equal CRSs return coordinates untouched with no proj4 call (invariant #4).
- `parse/import.ts` — `geoJSONToScene` (CRS detect, optional Z) and `wktToScene`
  (POLYGON/MULTIPOLYGON, optional Z); both validate through the schema load gate.
- `export/geojson.ts` — `sceneToGeoJSON` (coordinate-exact; emits a `crs` member
  only when georeferenced; carries id/kind/label/styleRef/parentId/storey).
  `export/save.ts` — `toSaveFile`/`fromSaveFile` + DOM-guarded download helpers.
- `app/store.ts` — single Zustand store holding the `SceneModel` (no undo/redo);
  `app/sampleScene.ts` seeds the bundled local sample through the load gate.
- `render2d/SiteView.tsx` — SVG site view with `touch-action: none` and view-only
  pan / pinch / wheel zoom (no editing). `App.tsx` reads from the store.

**Guard tests:** Y-flip round-trip + north-up + scale-correctness
(`test/transform.test.ts`); GeoJSON coordinate-preservation for local + geo
(`test/import-export.test.ts`); CRS-optional = zero proj4 calls with proj4 mocked
(`test/crs-optional.test.ts`); save/load deep-equal; CRS reproject round-trip
(`test/crs.test.ts`); geometry areas/lengths (`test/geometry.test.ts`); WKT import.

**Decisions / assumptions:**

- GeoJSON is exported in the model's **own CRS** (no reprojection to WGS84) so
  export → import is coordinate-exact; a `crs` member records the CRS. This keeps
  the round-trip lossless and honors "world coordinates are the source of truth".
- `tsconfig` `include` gained `examples/` so the app can bundle the sample scene
  through a normal JSON import (still validated via `parseScene`).
- Added deps: `proj4` (+ `@types/proj4`) for CRS, `zustand` for the store.
- **Deferred:** import/load **error UX** — `store.importGeoJSON`/`loadFromSaveFile`
  currently throw on invalid input; user-facing error handling arrives with the
  import UI (M2/M6). WKT parsing covers POLYGON/MULTIPOLYGON without nested holes
  (GeoJSON is the primary import path).

---

## M2 — 2D editor — 2026-07-11 — ef00f94ca3302f6aafd98e43cfc6e9605b7f7cfc

**DoD met:** draw a building constrained to the parcel · metrics update live ·
undo works. Verified in-browser: drawing a building took Built 120 → 147.3 m²
(coverage 10 → 12.3%) instantly; Undo restored 120 m²/10%; a rectangle dragged
250 px past the east boundary was clamped to the parcel (0 px overflow);
click-to-select, vertex-drag (single undo step), and deselect all work. 56 tests
green; CI pending on the PR.

**Delivered:**

- `core/geometry.ts` (+): `pointInPolygon`, `pointOnSegment` (zero-length safe),
  `nearestPointOnSegment`/`nearestPointOnRing` — containment + hit-test math.
- `core/constraints.ts`: `clampInside` (containment) and `snapPoint`
  (grid + corner; corners take priority). `core/ids.ts`: stable id helpers.
- `core/edit.ts`: pure `SceneModel → SceneModel` ops — `addFeature`,
  `deleteFeature` (removes children), `replaceFeatureRings`, `moveVertex`
  (keeps closed rings closed), `rectangleRing`, `makeFeature`.
- `core/metrics.ts`: `computeSiteMetrics` (parcel / built / coverage / free).
- `app/store.ts`: command/patch **undo/redo** stack + transient-edit API
  (`beginTransientEdit` / `liveMoveVertex` / `endTransientEdit`) that coalesces a
  drag into one undo step.
- `render2d/SiteView.tsx`: tools (select · draw building/surface rectangle),
  5 m grid, vertex-drag editing, delete, toolbar with Undo/Redo, keyboard
  (Ctrl/⌘+Z, Shift+Ctrl/⌘+Z, Escape, Delete). `touch-action: none`,
  finger-sized handles, view-only pan/pinch/zoom retained from M1.

**Guard tests:** containment clamps an outside point inside the parcel
(`test/editor.test.ts`); screen→world via the inverse transform; grid + corner
snapping; undo/redo deep-equal round-trip and single-step drag coalescing
(`test/history.test.ts`); live metrics update on add.

**Decisions / assumptions:**

- **Undo/redo = snapshot stack.** Each edit computes a new immutable `SceneModel`
  (core/edit.ts) and the store keeps past/future model snapshots — the simplest
  correct "command/patch over the model" for v1 (history capped at 100).
- **Continuous drags coalesce** to one undo entry via the transient-edit API, so
  a vertex drag isn't dozens of history steps.
- **Click-to-select is done on pointer-up via a `data-feature-id` hit test**, not
  the DOM `click` event: `setPointerCapture` (needed for smooth pan/drag)
  retargets `click` to the `<svg>`, so `onClick` on a polygon never fires.
- **Containment applies to buildings only**; context `surface`s may lie outside
  the parcel (CONCEPT.md §3), so they are snapped but not clamped.
- Recorded a working-agreement rule in `CLAUDE.md`: no merges / force-pushes /
  other irreversible remote actions without explicit approval.
- **Deferred to later milestones:** polygon-draw tool and insert/delete-vertex
  (rectangle draw + vertex drag cover the M2 DoD); anchor constraints (M2 ships
  containment + snapping; anchoring lands with the features that need it).

**Known limitations (from PR #2 review — recorded, fixes deferred):**

- **Containment assumes a (roughly) convex parcel.** `clampInside` clamps a
  single point to the nearest boundary edge, and the draw path clamps the two
  rectangle corners independently. For a non-convex parcel (e.g. an L-shape) a
  clamped corner can land in a concavity and the axis-aligned rectangle can still
  bulge outside. The "0 px overflow" result holds for convex/rectangular parcels,
  not the general case. A real fix (clip the drawn polygon to the parcel, or
  reject the draw) is deferred.
- **Two grids by design:** a `0.25 m` fine **snap** lattice (`GRID_SNAP_M`,
  CONCEPT.md §6) and a `5 m` **visible reference** grid (`GRID_MAJOR_M`). They are
  intentionally different (fine snap, coarse reference); named together in
  `SiteView.tsx` so the relationship is explicit.

**Post-review polish (PR #2):** metrics now subtract interior-ring (hole) areas
from footprints (correct once holes land); pan/zoom is preserved across edits
(refit is now the explicit **Fit** button, not an auto-reset on every bbox
change); the global key handler ignores keystrokes while an editable element is
focused (guards a future inspector/label input).

---

## M3 — Interior — 2026-07-11 — 6c631e1480852821e4002f603f7bd35ad0366f77

**DoD met:** rooms stay inside the exterior walls · per-room areas correct ·
round-trips to site. Verified in-browser: entering interior on the main house
shows Usable 98.2 m² (= 11.52 × 8.52 inner contour); drawing rooms updates
per-room area labels (5.1 m²) and Usable/Rooms/Free live; a room dragged 300 px
past the wall clamps to the inner contour (0 px overflow); switching back to site
leaves the building intact and does not show rooms. 65 tests green; CI pending
on the PR.

**Delivered:**

- `core/geometry.ts` (+): `signedArea`; `offsetRing(ring, d)` — inward polygon
  offset by edge-offset + re-intersection, with collapse/inversion detection via
  edge-direction reversal (a 4 m square offset inward by 3 m returns `null`).
- `core/interior.ts`: `innerContour` (footprint offset by wall thickness),
  `roomsOf` (per building + storey), `computeInteriorMetrics` (usable / room /
  remaining + `overCapacity`).
- `render2d/PlanEditor.tsx`: the generic 2D editor extracted from SiteView
  (pan/zoom, draw-rect, vertex-drag, select, snap, containment, undo/redo). Site
  and interior now share **one** editor, parameterized by a small config
  (`features`, `drawTools`, `containment`, `underlay`/`overlay`, metrics,
  toolbar extras). `SiteView`/`InteriorView` are thin config providers;
  `EmptyCanvas` + `MetricsPanel` are shared components.
- Interior view: rooms are contained by the inner contour, snap to inner walls +
  grid, and show centroid area labels; the building renders as a wall band +
  floor. Site mode no longer renders `room` features.
- `app/App.tsx`: Site/Interior mode switch, building picker, storey ± control; a
  mode/building/storey change remounts the editor (re-fits the view via a `key`).

**Guard tests (`test/interior.test.ts`):** `offsetRing` insets to correct
dimensions and rejects collapse; the inner contour lies inside the outer; a room
clamped to the inner contour stays inside; interior metrics usable/sum/remaining;
per-storey room separation; rooms survive save/load (site ↔ interior round-trip).

**Decisions / assumptions:**

- **Rooms are plain features** (`kind:'room'`, `parentId` = building, optional
  `storey`; storey defaults to 0). No wall/opening identity yet — that is M5 and
  the open "stable wall identity" decision, untouched here.
- **Inner contour = outer footprint offset by `DEFAULT_WALL_THICKNESS` (0.24 m).**
  `offsetRing` is correct for convex polygons (v1 buildings are rectangles);
  non-convex offsetting can self-intersect — deferred with buildings staying
  rectangular in v1. A building too small for an interior shows a message.
- **One shared editor.** The M2 SiteView interaction was generalized into
  `PlanEditor` rather than duplicated for interior — the reuse a reviewer would
  otherwise flag.
- **Deferred:** dragging exterior building walls does not yet re-offset the inner
  contour live in interior mode (re-enter interior to refresh); room resize is
  via corner drag only (no partition-wall tool). Not required by the M3 DoD.

**Post-review (PR #3):**

- **Fixed a regression:** the PlanEditor refactor dropped M2's parcel-delete
  guard, making the site boundary deletable. Restored via a `canDelete?(f)`
  predicate on `PlanEditorConfig`; `SiteView` marks the parcel protected
  (`sitePolicy.ts`), guarding both the Delete button and the Delete/Backspace
  key. Regression test added; verified in-browser (parcel selects but Delete is
  disabled and the key is a no-op).
- **Storey `+` is capped** at the highest room storey + 1, so the user can add
  the next storey but not page off into empty infinity.
- **Known limitation (recorded):** `roomArea` sums room footprints, so
  overlapping rooms are double-counted (can inflate `roomArea` / trip
  `overCapacity`). Fine for the v1 non-overlapping case; unioning room polygons
  before measuring is a future refinement.

---

## M4 — 3D core — 2026-07-11 — 4caab2722f427f805aa1883e113bcf7f63d6ad7a

_(Branch `m4-3d-core` is stacked on `m3-interior` to reuse the mode-switch
scaffolding; to be rebased onto `main` after M3 merges.)_

**DoD met:** front edge at **z≈0**, **right-handed** (no mirror); **buildings sit
on sloped terrain**; orbit + environment; **split view** (2D beside live 3D).
Verified by unit tests + in-browser (software WebGL): extruded main house with a
gable roof casting a shadow on the parcel ground, and the split 2D│3D layout
updating live. 83 tests green; CI pending on the PR.

**Delivered:**

- `core/transform.ts` +`worldToLocal3D` (§4.2): `R(−frontAngle)·(worldXY −
originEN) → [x, z]`, `y` = height. Rigid transform (determinant +1) → no mirror,
  front edge at z≈0. 1 Three.js unit = 1 m.
- `core/frame.ts`: `resolveFrame` (honors `frame.frontEdgeRef`/`originEN`/
  `frontAngleDeg`, else detects) and `detectFrontEdge` (parcel edge nearest the
  main building; user-overridable).
- `core/terrain.ts`: `sampleHeight` (flat; slope via plane or gradient) +
  `sampleFeatureBase` (terrain at footprint centroid).
- `render3d/primitives.ts`: the **three axis mappings** (invariant #7) —
  `extrudeFootprint` (shape in `(x,−z)`, `rotation.x=−PI/2`), `groundShape`
  (`+PI/2`, `DoubleSide`), `gableRoof`/`flatRoof` (own `BufferGeometry`,
  `DoubleSide`).
- `render3d/scene.ts`: `buildScene` — buildings (extrude to eave + gable/flat
  roof), surfaces + parcel (ground), context, on sampled base heights, in the
  local 3D frame. The 3D scene is rebuilt from the model, never persisted
  (invariant #5).
- `render3d/View3D.tsx`: `WebGLRenderer` + official `OrbitControls` (r185,
  touch/pinch), hemisphere + directional sun with soft shadows, reference grid;
  rebuilds on store change (2D edits update 3D live); `touch-action: none`.
- `app/App.tsx`: **2D / 3D / Split** layout + Site/Interior 2D selector.

**Guard tests** (`test/frame3d.test.ts`, `test/render3d.test.ts`): front edge →
z≈0; right-handed (triangle orientation + area preserved, no mirror);
georeferenced origin → local `[0,0]`; front-edge detection; terrain flat/slope/
gradient + building-on-slope base; axis-mapping guards (extrude `−PI/2`, ground
`+PI/2` & `DoubleSide`, roof `DoubleSide`); `buildScene` composition + buildings
raised on sloped terrain.

**Decisions / assumptions:**

- **Three.js r185** (satisfies r160+); official `OrbitControls` from
  `three/examples/jsm`. Added deps: `three` (+ `@types/three`).
- **Local frame origin** falls back to the front-edge start vertex when
  `frame.originEN` is absent, so the front edge lands on z≈0 even for a bare
  local sketch.
- **Roof corners** use the footprint's local axis-aligned bbox (`FL/FR/BL/BR`) —
  exact for frame-aligned rectangles (v1 buildings); a rotated or non-rectangular
  footprint gets an approximate roof.

**Known limitations (recorded, deferred):**

- **Gable ends aren't capped:** walls extrude to the eave and the roof reaches the
  ridge, leaving an open triangle at each gable end. Gable-end wall infill is a
  future refinement (not required by the M4 DoD).
- Rooms → interior walls in 3D (§8.2), openings/context styling, and the sun/
  shadow slider are **M5**; `terrain: 'mesh'` (TIN) is deferred (M4 covers
  flat/slope per the DoD).
- **Level foundation pad on slopes:** `sampleFeatureBase` samples terrain at the
  footprint centroid only, so a building is a flat pad at its centroid elevation.
  On a slope the extruded box meets the ground at the centroid — the downhill
  edge floats slightly above the ground plane and the uphill edge dips below it.
  This is the real-foundation behaviour (level pads), not a sampling bug; a
  foundation skirt to close the gap is a future refinement. Documented in the
  `sampleFeatureBase` doc comment.

**Post-review (PR #5):**

- **Three.js is now code-split.** 3D is opt-in (`layout` defaults to `'2d'`), so
  `View3D` is loaded via `React.lazy` behind a `<Suspense>`; three.js +
  `OrbitControls` land in a separate chunk fetched only when the user first opens
  a 3D / Split layout, keeping them out of the common 2D first paint (and clearing
  the `chunkSizeWarningLimit` warning on the main bundle).
- **Roof-orientation convention documented:** the gable ridge runs front→back
  (along local z), i.e. perpendicular to the front edge with the slopes facing
  left/right — a deliberate, footprint-proportion-independent convention, now
  stated in `scene.ts`. The bbox-corner caveat (roof over the local bbox, exact
  for frame-aligned rectangles) is likewise spelled out on `corners()`.
