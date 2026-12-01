# Astro migration, status

Branch: `astro-migration`. Nothing pushed, nothing deployed. `main` is untouched.

## What is done

### Phase 0, baseline + comparer (commit `astro: phase 0 ...`)

- The publishable snapshot of the live site is `../silage-baseline` (outside
  the repo, never edited). It is the repo with every `.assetsignore` pattern
  applied, so it is what Cloudflare serves today: 202 files.
- `scripts/compare-builds.mjs` compares a build to that snapshot: identical file
  set, byte-identical non-HTML (sha256), and parsed-equivalent HTML (title,
  meta, link, JSON-LD, scripts, styles, html/body attributes, normalized body
  DOM). It has no allow-list. Self-compare passes; planted text, JSON-LD and
  missing-image changes each fail.
- `npm run compare` runs it (`../silage-baseline` vs `dist`).

### Phase 1, transplant into Astro (commit `astro: phase 1 ...`)

- Pages live in `src/pages/**/*.astro` (same URLs). Assets live in `public/`
  at the same paths. `astro build` writes `dist/`.
- Every `<script>` and `<style>` carries `is:inline`; literal `{`/`}` are
  escaped to `&#123;`/`&#125;`; each page was normalised through an HTML parser
  so the compiler sees balanced tags while the parsed DOM is unchanged.
- All generator and marker scripts read/write `src/pages` and `public/`.
- `scripts/check-site.mjs` validates `dist/` and reads repo tooling
  (`scripts/*.json`, `wrangler.jsonc`, the owner docs) from the repo root.
- Gate is green: `npm run build`, `npm run test:ration`, `npm run check`
  (0 errors, the same 12 warnings the baseline had), and `npm run compare`
  **PASS 202 files**.

## Output equivalence

`npm run compare` reports `PASS 202 files (baseline 202, new 202)`. The built
site is the current site, page for page, URL for URL. No page is listed as a
deviation; there were none.

## Decisions worth knowing

- **`/wrangler.jsonc` is served today** (`curl` returned 200). To keep that,
  `wrangler.jsonc` stays at the repo root for the config and a copy lives in
  `public/wrangler.jsonc` so it is still published from `dist/`. If the owner
  would rather NOT serve the config, delete `public/wrangler.jsonc` and accept
  that one URL disappears (a deliberate change, not part of this migration).
- **`package.json` now has `"type": "module"`**, and `tailwind.config.js` was
  renamed to `tailwind.config.cjs` (it uses `module.exports`). The ration engine
  in `public/js/ration/` is imported by Node (`build:ration`, `test:ration`) as
  ESM; the old `public/js/ration/package.json` marker is not publishable (the
  live site does not serve it), so it was removed and the root `type: module`
  now covers those imports.
- **One article had malformed markup** (`blog/silage-chhatrak-mycotoxin`): a
  stray `}` and a duplicate `</script>` made the browser parse the favicon links
  inside `<body>`. `scripts/favicon-links.mjs` no longer relocates an existing
  favicon block, so that page keeps the exact DOM the baseline has. No content
  was edited.
- Astro serialises boolean attributes as `attr=""` and `crossorigin=""`. Two
  checker regexes were relaxed to accept the empty-value form (same meaning);
  no rule was removed.

## Not done yet (Phases 2 to 5)

- **Phase 2:** a shared `src/layouts/Base.astro` and converting the 119 pages to
  it in batches, then removing the favicon/order-bar/credit injection from
  `build`. Purely structural; output must stay identical.
- **Phase 3:** generated blocks (faq, related-guides, photo-strip, farmer
  profile, etc.) as `src/components/*.astro`, and the 42 district pages as a
  `src/pages/area/[slug].astro` route. Structural.
- **Phase 4:** deployment wiring. `wrangler.jsonc` `assets.directory` -> `dist`,
  `.assetsignore` trimmed, `npx wrangler dev` smoke test vs the baseline, and the
  GitHub workflows (`indexnow`, `watchdog`, `season`, `new-year`, `link-check`)
  pointed at `src/` and `dist/`. **Prepare, do not deploy.**
- **Phase 5:** update `AGENTS.md`, `EDITING.md`, the `write-article` skill and
  the local-preview instructions to the new paths (`npm run dev` / `astro
  preview` / `node .claude/serve.js`).

## Owner actions before this can go live

1. **Cloudflare build settings (required, or the live site breaks on merge).**
   The site currently deploys the repo as-is with no build step. Set:
   - Build command: `npm ci && npm run build`
   - Build output directory: `dist`
   - Node version: `22` or newer (Astro 7 requires Node >= 22.23.4).
2. Do not delete `.assetsignore` until `wrangler.jsonc` points at `dist/`
   (Phase 4). Until then it still protects the repo-root deploy.
3. No Apps Script change is needed; the lead pipeline (`js/leads.js`) is
   unchanged and copied to `dist/js/leads.js`.
