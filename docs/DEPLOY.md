# Deployment

`web-cad-visualizer` is a **pure static single-page app** — no backend, no
server-side runtime (invariant #10: stateless). `npm run build` emits a `dist/`
folder of static assets that can be served from any static host or CDN.
`vite.config.ts` sets `base: './'` (relative asset URLs), so the build works at a
domain root **or** any sub-path (e.g. a GitHub Pages project URL) without
reconfiguration.

Share links use the URL **fragment** (`#d=…`), which never reaches the server, so
sharing needs no server rewrite rules and works identically on every host.

## Current target: GitHub Pages (automated)

`.github/workflows/deploy.yml` builds and publishes `dist/` on every push to
`main` (and via manual "Run workflow").

**One-time setup (must be done once by a repo admin):**

1. Repo **Settings → Pages**.
2. **Build and deployment → Source → “GitHub Actions”**.

That's it — the next push to `main` deploys. The live URL is
`https://<owner>.github.io/<repo>/` and is also shown on the workflow's
`github-pages` environment. Until Pages is enabled, the `deploy` job will fail
(the build job still succeeds); this is expected.

Deploy locally-equivalent output for a sanity check:

```bash
npm run build      # → dist/
npm run preview    # serve dist/ locally
```

## Future option: Cloudflare Pages

If we outgrow GitHub Pages (e.g. we need custom response headers for COOP/COEP
cross-origin isolation, or per-PR preview deployments), Cloudflare Pages is the
planned switch:

- Connect the GitHub repo in the Cloudflare dashboard.
- Build command: `npm run build` · Output directory: `dist`.
- Add a `_headers` / `_redirects` file at the project root if custom headers or an
  SPA fallback are needed (GitHub Pages supports neither).

No application code changes are required to switch — only where `dist/` is hosted.

## Notes

- **Assets are content-hashed** by Vite, so they can be cached immutably;
  `index.html` should be served with a short cache. Default host behavior is fine.
- **SPA routing:** the app currently has no client-side router, so no
  404→`index.html` fallback is required. If routes are added later, configure a
  fallback (GitHub Pages: a `404.html` copy of `index.html`; Cloudflare/Vercel/
  Netlify: a rewrite rule).
