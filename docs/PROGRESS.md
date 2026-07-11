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
