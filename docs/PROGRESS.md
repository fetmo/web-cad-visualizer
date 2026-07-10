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
