# CLAUDE.md — project memory & working agreement

## Project summary

**web-cad-visualizer** is a browser-based, CAD-like planning tool for metric,
optionally-georeferenced sites. It has three modes over one shared model —
**site** (2D site plan), **interior** (2D floor plan), and **3d** (interactive
render) — and runs **stateless**: state persists to a single JSON save file (and
an optional share link).

**Source of truth:** [`CONCEPT.md`](./CONCEPT.md) defines the architecture, data
model, and invariants. When this file and `CONCEPT.md` disagree, `CONCEPT.md`
wins — update this file to match.

---

## Invariants / guardrails (hard rules — never violate)

Copied from `CONCEPT.md §2` and §12. Encode these as tests wherever possible; at
every VERIFY step at least one test must fail if the invariant is broken.

1. **Metric core.** All geometry is stored in **meters**. Pixels (2D) and
   Three.js units (3D) are **view-only derivations**, never stored.
   **1 Three.js unit = 1 meter.**
2. **World coordinates are the single source of truth.** Every edit mutates the
   model in metric world coordinates; screen-space edits convert back via the
   **inverse** transform.
3. **Y-flip is isolated in `transform.ts`.** Model Y points up; screen/SVG Y
   points down. The flip lives in exactly one place and has an explicit
   point-maps-to-pixel-and-back test.
4. **CRS-agnostic, georeference optional.** The core needs only meters. A `Frame`
   may attach a CRS + origin; without it the model is a pure local sketch. The
   app must run with no CRS.
5. **One model, many views.** `site`, `interior`, `3d` all read the same
   `SceneModel`. The 3D scene is derived on the fly, never persisted as a
   parallel model.
6. **Every object is addressable.** Every feature, wall, opening, and surface has
   a stable unique `id` (+ optional user `label`).
7. **Three axis mappings (3D):**
   - Extrusion: build the shape in `(x, -z)`, then `rotation.x = -PI/2`.
   - Ground: `ShapeGeometry` with `rotation.x = +PI/2` and **`DoubleSide`**.
   - Roofs: own `BufferGeometry`, **`DoubleSide`** (avoid winding issues).
8. **Mobile-first.** Touch + pinch are the **primary** input. `touch-action: none`
   on every canvas (SVG + WebGL). Finger-sized hit targets. Verify on phone and
   tablet viewports each milestone.
9. **Modern Three.js (r160+).** ES modules, official `OrbitControls` with
   touch/pinch. Never reintroduce r128 or a hand-rolled controller.
10. **Stateless.** No backend/network required to run. Everything works from a
    local file; state ⇄ JSON.
11. **Anonymization.** Zero real-world references — no real places, streets,
    house numbers, or coordinates — in code, comments, docs, tests, or fixtures.
    Only the fictional `examples/sample-site/` dataset.

---

## Architecture map (module layout — `CONCEPT.md §5`)

```
src/
  core/
    model.ts          factories + invariant constants; re-exports schema-derived types (no shapes)
    schema.ts         zod schemas = the ONE definition of every shape; z.infer types; load gate
    transform.ts      makeTransform(bbox,S,pad) -> {tx,ty,inverse,W,H}; worldToLocal3D   [M1/M4]
    geometry.ts       shoelaceArea, centroid, longAxis, pointInPolygon, offset, ...       [M1+]
    crs.ts            proj4 wrappers, presets, detect/reproject                           [M1]
    constraints.ts    enforce(containment|anchor) during drag; snap()                     [M2]
    ids.ts            stable id/label helpers                                             [M2]
  parse/
    import.ts         WKT/GeoJSON -> SceneModel; CRS detect; elevation ingest             [M1]
  render2d/           SVG rendering + editing (site, interior)                            [M1+]
  render3d/           Three.js scene builder (primitives, roofs, openings, terrain, env)  [M4+]
  export/             geojson · dxf · gltf · png · html · sharelink · save                [M1/M6]
  ui/                 toolbar, panels, mode switch, layer/variant toggles, inspector      [M1+]
  app/                composition, split view, state, undo/redo                           [M0+]
```

Module ownership: `core/` owns the model and all math; nothing outside `core/`
re-implements geometry or transforms. `parse/` and `export/` are pure adapters
between external formats and `SceneModel`. `render2d/` and `render3d/` are views —
they read the model and emit edits as world-coordinate mutations, never store a
parallel state. `app/` owns the store, undo/redo, and composition.

State & persistence: single store holding `SceneModel`; transforms are `useMemo`
derivations. Undo/redo is a command/patch stack over the model. Save/load is full
`SceneModel` ⇄ JSON. Share link is `deflate(JSON) → base64url` in the URL fragment.

---

## Conventions

- **Language:** all code, comments, and public docs in **English**.
- **TypeScript:** `strict` on (+ `noUnusedLocals/Parameters`,
  `noUncheckedIndexedAccess`, `noFallthroughCasesInSwitch`). No `any` in
  committed code; prefer discriminated unions and exhaustive `switch`. Prefix
  intentionally-unused bindings with `_`.
- **World coordinates only.** Model data is meters. Pixels and Three units are
  computed in views and never written back to the model except through the
  inverse transform.
- **One model source.** The `SceneModel` and every sub-type are defined once as
  zod schemas in `core/schema.ts`; TS types are derived via `z.infer`, never
  hand-maintained in parallel. `core/model.ts` re-exports the derived types plus
  factories/constants and must not redeclare shapes. All loading goes through the
  schema (`parseScene`/`deserializeScene`) — the single load gate.
- **Naming:** `camelCase` values/functions, `PascalCase` types/components,
  `SCREAMING_SNAKE_CASE` module constants. Files are `camelCase.ts`; React
  components `PascalCase.tsx`. IDs are stable, opaque strings.
- **Imports:** explicit `.ts`/`.tsx` extensions, enabled by
  `"allowImportingTsExtensions": true` + `"noEmit": true` in `tsconfig.json`
  (Vite/esbuild transpiles; `tsc` only typechecks).
- **Commits:** [Conventional Commits](https://www.conventionalcommits.org/) —
  `feat:`, `fix:`, `test:`, `chore:`, `docs:`, `refactor:`. Small, loop-aligned
  (a VERIFY-green slice per commit where practical).
- **Branches:** one milestone per branch (e.g. `m4-3d-core`), PR into `main`, CI
  green before merge.
- **Remote actions need explicit approval.** Never merge a PR, force-push,
  close/reopen a PR, or take any other hard-to-reverse remote action without the
  user's explicit go-ahead for that specific action — even after green CI. Open
  the PR, report that checks pass, and hand off for review.
- **Tests:** Vitest. Every milestone adds tests for its DoD and at least one
  invariant-guard test that fails if the invariant is violated (Y-flip,
  world-coords-only, DoubleSide, containment, …).

---

## Anonymization rule

No real-world references anywhere — no real places, streets, house numbers, or
coordinates in code, comments, docs, tests, or fixtures. The only dataset is the
invented `examples/sample-site/`. The georeferenced sample uses a **synthetic,
non-real** origin purely to exercise the CRS code path.

---

## Known open decisions / risks

Structural questions deliberately left open. **Rule:** when a milestone reaches
one of these, **stop** — propose the approach in `docs/PROGRESS.md` and confirm
before implementing.

- **(a) Stable wall identity across edge splits — decide before M5.** Today
  (`CONCEPT.md §9.2`) new edges get new ids and openings re-anchor to the nearest
  resulting wall by `u`. True _persistent_ edge identity (an opening staying bound
  to "the same wall" through inserts/splits/merges) is the open question to
  resolve before openings land in M5.
- **(b) CSG openings — post-v1.** v1 renders windows/doors as styled surface boxes
  (`CONCEPT.md §8.3`). Introduce **no** CSG dependency in any v1 code path;
  boolean wall cutting is deferred behind a future flag.
- **(c) Share-link size ceiling — decide when building M6.** Define the maximum
  encoded model size and the threshold above which sharing falls back to a file
  (`CONCEPT.md §5` share link). Record the chosen limit in `docs/PROGRESS.md`.

---

## The build loop (follow this every session)

```
LOOP (per milestone, then per task within it):
  1. READ    — re-read the relevant CONCEPT.md section + this file before coding.
  2. PLAN    — short task list + Definition of Done (DoD) for this unit.
  3. BUILD   — implement the smallest coherent slice.
  4. VERIFY  — tests + checks against the DoD and invariants. Include ≥1 test
               that FAILS if an invariant is violated.
  5. REVIEW  — self-review the diff: dead code, type holes, unhandled errors,
               mobile input, naming, anonymization. List findings.
  6. FIX     — address findings; return to VERIFY until fully green.
  7. COMMIT  — conventional commit; update the progress log below.
  8. NEXT    — only now proceed.
```

- A milestone is **done** only when its DoD (`CONCEPT.md §14`) is demonstrably
  met and the loop ran green with no skipped checks.
- Ambiguous decision → prefer the `CONCEPT.md` default, record the assumption in
  the progress log, continue (don't stall).
- Concept wrong/underspecified on something structural (data model, transforms,
  exports) → stop, propose the change in the progress log, ask before diverging.

---

## Commands

```bash
npm run dev         # Vite dev server
npm run build       # typecheck + production build
npm test            # Vitest (run once)
npm run test:watch  # Vitest (watch)
npm run lint        # ESLint
npm run typecheck   # tsc --noEmit
npm run format      # Prettier write  (format:check to verify)
```

---

## Progress log — pointer

The full, append-only history lives in
[`docs/PROGRESS.md`](./docs/PROGRESS.md). **On each COMMIT:** append the complete
entry there, then refresh the last-3 summary below (newest first). Do **not**
inline the full log here.

**Recent (newest first):**

- **M4 — 3D core** (2026-07-11) — `worldToLocal3D` (front at z≈0, right-handed) +
  front-edge detection; terrain flat/slope base heights; Three.js (r185) scene
  builder with the three axis mappings (extrude/ground/roof), OrbitControls, sun +
  shadows; 2D/3D/Split layout with live 3D. 83 tests incl. front-at-z≈0,
  right-handed, terrain, and axis-mapping guards. Verified in-browser. DoD met.
- **M3 — Interior** (2026-07-11) — interior mode: inner-wall contour via inward
  polygon offset (`offsetRing`), draw rooms clamped to the contour with per-room
  - usable-area metrics and storeys; site/interior share one generic `PlanEditor`
    (SiteView interaction generalized); Site/Interior mode switch. 65 tests incl.
    offset, containment, and round-trip guards. Verified in-browser. DoD met.
- **M2 — 2D editor** (2026-07-11) — draw building/surface rectangles, grid +
  corner snapping, parcel containment (buildings), live metrics, command/patch
  undo/redo with drag coalescing; SVG tools + toolbar + keyboard, click-to-select
  via pointer-up hit test. 56 tests incl. containment, snapping, and single-step
  drag-undo guards. Verified in-browser. DoD met.

_(Full history — including M0–M1 — in [`docs/PROGRESS.md`](./docs/PROGRESS.md).)_
