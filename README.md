# web-cad-visualizer

A browser-based, CAD-like planning tool. Import a parcel/site as **metric**
coordinates (optionally georeferenced), draw and edit buildings and interiors in
2D, add a third dimension (heights, roofs, openings, terrain), and view it as an
interactive 3D scene.

It runs **stateless** — no backend, no database. The whole application state
lives in a single JSON save file (and, optionally, in a shareable link).

> **Source of truth:** the architecture, data model, and invariants are defined
> in [`CONCEPT.md`](./CONCEPT.md). Working conventions and the build loop live in
> [`CLAUDE.md`](./CLAUDE.md).

## Status

Early development. Milestones are tracked in `CONCEPT.md §14` and the progress log
in `CLAUDE.md`. Current baseline: **M0 — scaffold & model**.

## Quickstart

```bash
npm install
npm run dev        # start the dev server (empty canvas for now)
```

Other commands:

```bash
npm run build      # typecheck + production build
npm test           # run the test suite (Vitest)
npm run lint       # ESLint
npm run typecheck  # TypeScript, no emit
npm run format     # Prettier (write)
```

## Sample data

A fully **fictional** reference site lives in
[`examples/sample-site/`](./examples/sample-site/) — a local-metric variant and a
georeferenced variant. It is the acceptance fixture used throughout development.
The project references **no real places or coordinates** anywhere.

## Deployment

The app is a pure static SPA, so `npm run build` produces a `dist/` folder that
any static host can serve. It ships with a **GitHub Pages** workflow
(`.github/workflows/deploy.yml`) that deploys on every push to `main` — enable it
once via **Settings → Pages → Source → “GitHub Actions”**. See
[`docs/DEPLOY.md`](./docs/DEPLOY.md) for details and the future Cloudflare Pages
option.

## License

[MIT](./LICENSE).
