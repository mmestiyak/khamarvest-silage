// Sitemap lastmod for NON-article pages, kept in a committed map so the build
// never depends on git history (Cloudflare clones shallowly, and the Astro
// migration moved every file, so `git log` gave the wrong date or today's).
//
//   scripts/lastmod.json   { "/path": { "date": "YYYY-MM-DD", "hash": "<sha256 prefix>" } }
//
// The /blog/ listing is derived from its newest article instead (see isListingUrl).
// Articles (/blog/<slug> and the root article) do NOT use this map: their
// lastmod is the JSON-LD dateModified, read by generate-blog-index.mjs.
//
// Usage:
//   npm run lastmod:update              re-date pages whose hashed content changed
//                                       (new pages get today); run after `npm run build`
//   node scripts/lastmod.mjs --seed <sitemap.xml>   one-off: take dates from a sitemap
//                                       (the live one), hashes from the current sources
//   node scripts/lastmod.mjs --status   list pages whose content changed since their date
//
// WHAT IS HASHED: the page source src/pages/<page>.astro with (1) every
// generated block between `<!-- name:start -->` and `<!-- name:end -->` removed,
// except the hand-written `faq` block, (2) the CSS version stamp `?v=xxxxxxxx`
// removed, (3) the footer year in "© YYYY" removed, (4) whitespace collapsed.
// So a CSS rebuild, the order bar, footer credit, favicon block, photo strip,
// related guides and the new-year relabel do not re-date a page; an edit to its
// own text, markup, FAQ, structured data or price figures does.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const root = process.cwd();
export const MAP_FILE = join(root, 'scripts/lastmod.json');
const siteUrl = 'https://silage.khamarvest.com';

export function urlToFile(url) {
  const base = url === '/' ? 'index' : url.replace(/^\//, '').replace(/\/$/, '/index');
  return `src/pages/${base}.astro`;
}
// Pure listing pages: their lastmod is derived at build time from the newest
// article they list (generate-blog-index.mjs), so they are NOT in the map and
// never hashed (their whole body is generated, so a source hash can never move).
export const isListingUrl = (url) => url === '/blog/';
export const isArticleUrl = (url) => url === '/vutta-silage-prothombar-khawano-rules' || /^\/blog\/[^/]+$/.test(url);

export function normalise(src) {
  return src
    .replace(/<!--\s*([\w-]+):start\s*-->[\s\S]*?<!--\s*\1:end\s*-->/g, (m, name) => (name === 'faq' ? m : ''))
    .replace(/\?v=[0-9a-f]{8}/g, '')
    .replace(/(©\s*)\d{4}/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}
export async function hashPage(url) {
  const src = await readFile(join(root, urlToFile(url)), 'utf8');
  return createHash('sha256').update(normalise(src)).digest('hex').slice(0, 16);
}
export async function readMap() {
  try { return JSON.parse(await readFile(MAP_FILE, 'utf8')); } catch { return {}; }
}
async function sitemapPageUrls() {
  const xml = await readFile(join(root, 'public/sitemap.xml'), 'utf8');
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(siteUrl, '')).filter((u) => !isArticleUrl(u) && !isListingUrl(u));
}
const sortObj = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));

if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = process.argv[2];
  const today = new Date().toISOString().slice(0, 10);
  const map = await readMap();
  const urls = await sitemapPageUrls();
  if (arg === '--seed') {
    const xml = await readFile(process.argv[3], 'utf8');
    const live = Object.fromEntries([...xml.matchAll(/<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g)].map((m) => [m[1].replace(siteUrl, ''), m[2]]));
    const out = {};
    for (const url of urls) {
      if (!live[url]) { console.log(`no live date for ${url}, left out (fill by hand)`); continue; }
      out[url] = { date: live[url], hash: await hashPage(url) };
    }
    await writeFile(MAP_FILE, JSON.stringify(sortObj(out), null, 2) + '\n');
    console.log(`seeded ${Object.keys(out).length} pages from ${process.argv[3]}`);
  } else {
    let changed = 0;
    for (const url of urls) {
      const hash = await hashPage(url);
      const cur = map[url];
      if (!cur) { map[url] = { date: today, hash }; console.log(`new     ${url} -> ${today}`); changed++; }
      else if (cur.hash !== hash) {
        console.log(`changed ${url}: ${cur.date} -> ${today}`);
        if (arg !== '--status') map[url] = { date: today, hash };
        changed++;
      }
    }
    for (const url of Object.keys(map)) if (!urls.includes(url)) { console.log(`gone    ${url} (removed from map)`); if (arg !== '--status') delete map[url]; changed++; }
    if (arg !== '--status') await writeFile(MAP_FILE, JSON.stringify(sortObj(map), null, 2) + '\n');
    console.log(changed ? `${changed} page(s) ${arg === '--status' ? 'differ' : 'updated'}` : 'lastmod map is up to date');
  }
}
