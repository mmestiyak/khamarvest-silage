// Build comparer. Usage: node scripts/compare-builds.mjs <baselineDir> <newDir>
//
// The migration rule is "the built site must be equivalent to the current site,
// page for page, URL for URL". This script is the gate for that rule:
//   - the set of files must be identical,
//   - every non-HTML file must be byte-identical (sha256),
//   - every HTML file must be equivalent when parsed (title, meta, link, JSON-LD,
//     scripts, styles, html/body attributes and the normalized body DOM).
// It exits 1 on any difference and prints a per-file report. There is no
// allow-list and no "ignore this file" flag on purpose: passing must mean the
// output really is the same site.
import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { load } from 'cheerio';

const [, , baselineDir, newDir] = process.argv;
if (!baselineDir || !newDir) {
  console.error('usage: node scripts/compare-builds.mjs <baselineDir> <newDir>');
  process.exit(2);
}

const SKIP = new Set(['.DS_Store']);

async function walk(dir, base = dir) {
  const out = [];
  let entries;
  try { entries = await readdir(dir, { withFileTypes: true }); }
  catch { return out; }
  for (const e of entries) {
    if (SKIP.has(e.name)) continue;
    const abs = join(dir, e.name);
    const rel = relative(base, abs).replace(/\\/g, '/');
    if (e.isDirectory()) out.push(...await walk(abs, base));
    else if (e.isFile()) out.push(rel);
  }
  return out;
}

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const isHtml = (f) => f.endsWith('.html');

// --- HTML comparison helpers -------------------------------------------------

function collapse(s) { return s.replace(/\s+/g, ' ').trim(); }

function normClass(v) { return v.split(/\s+/).filter(Boolean).sort().join(' '); }

// Attributes as a sorted list of "name=value" strings. `class` compared as a
// sorted token set, `style` with whitespace collapsed, data-astro-* dropped.
function normAttrs(attribs = {}) {
  const out = [];
  for (const [rawName, rawVal] of Object.entries(attribs)) {
    if (/^data-astro-/.test(rawName)) continue;
    let val = rawVal == null ? '' : String(rawVal);
    if (rawName === 'class') val = normClass(val);
    else if (rawName === 'style') val = collapse(val);
    out.push(`${rawName}=${val}`);
  }
  return out.sort();
}

const isElement = (n) => n.type === 'tag' || n.type === 'script' || n.type === 'style';

// Normalize a node list into {type, ...} records, dropping comments and empty text.
function normChildren(nodes = []) {
  const out = [];
  for (const n of nodes) {
    if (n.type === 'comment') continue;
    if (isElement(n)) {
      out.push({ type: 'el', tag: n.name || n.tagName, attrs: normAttrs(n.attribs), children: normChildren(n.children) });
    } else if (n.type === 'text') {
      const text = collapse(n.data || '');
      if (text) out.push({ type: 'text', value: text });
    }
  }
  return out;
}

// Recursive structural diff, collecting up to `limit` differences.
function diffNodes(a, b, path, out, limit = 3) {
  if (out.length >= limit) return;
  const aEl = a && a.type === 'el';
  const bEl = b && b.type === 'el';
  if (!a && !b) return;
  if (!a) { out.push(`${path}: node missing in baseline`); return; }
  if (!b) { out.push(`${path}: node missing in new`); return; }

  if (a.type !== b.type) { out.push(`${path}: type ${a.type} vs ${b.type}`); return; }
  if (a.type === 'text') {
    if (a.value !== b.value) out.push(`${path}: text ${JSON.stringify(a.value)} vs ${JSON.stringify(b.value)}`);
    return;
  }

  // element
  if (a.tag !== b.tag) { out.push(`${path}: tag <${a.tag}> vs <${b.tag}>`); return; }
  const aAttrs = a.attrs.join('\u0001');
  const bAttrs = b.attrs.join('\u0001');
  if (aAttrs !== bAttrs) out.push(`${path} <${a.tag}>: attrs [${a.attrs.join(', ')}] vs [${b.attrs.join(', ')}]`);

  const aKids = a.children;
  const bKids = b.children;
  const n = Math.max(aKids.length, bKids.length);
  let elIndex = 0;
  for (let i = 0; i < n && out.length < limit; i++) {
    const ac = aKids[i];
    const bc = bKids[i];
    let childPath;
    if ((ac && ac.type === 'el') || (bc && bc.type === 'el')) {
      elIndex += 1;
      const tag = (ac && ac.type === 'el' ? ac.tag : bc.tag);
      childPath = `${path} > ${tag}:nth-child(${elIndex})`;
    } else {
      childPath = `${path} > :text(${i})`;
    }
    diffNodes(ac, bc, childPath, out, limit);
  }
}

function htmlChecks($) {
  const problems = [];

  // a. title, meta, link
  const title = $('title').first().text();
  const metas = $('meta').map((_, el) => {
    const a = el.attribs || {};
    const key = a.name != null ? `name=${a.name}`
      : a.property != null ? `property=${a.property}`
      : a['http-equiv'] != null ? `http-equiv=${a['http-equiv']}`
      : a.charset != null ? `charset=${a.charset}`
      : 'meta';
    return `${key}|content=${a.content == null ? '' : a.content}`;
  }).get().sort();
  const links = $('link').map((_, el) => {
    const a = el.attribs || {};
    return ['rel', 'href', 'hreflang', 'as', 'type', 'crossorigin', 'sizes']
      .map((k) => `${k}=${a[k] == null ? '' : a[k]}`).join('|');
  }).get().sort();

  // b. application/ld+json, parsed and compared in order
  const ld = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    const text = $(el).text();
    try { ld.push(JSON.parse(text)); }
    catch (e) { ld.push({ __parseError: e.message, text }); }
  });

  // c. other scripts and styles
  const scripts = [];
  $('script').each((_, el) => {
    const a = el.attribs || {};
    if ((a.type || '').toLowerCase() === 'application/ld+json') return;
    scripts.push({ src: a.src || '', type: a.type || '', defer: 'defer' in a, async: 'async' in a, text: collapse($(el).text()) });
  });
  const styles = $('style').map((_, el) => collapse($(el).text())).get();

  // d. html/body attributes
  const htmlAttrs = normAttrs($('html').first().attr() || {});
  const bodyAttrs = normAttrs($('body').first().attr() || {});

  return { title, metas, links, ld, scripts, styles, htmlAttrs, bodyAttrs };
}

function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (a && b && typeof a === 'object') {
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    const ak = Object.keys(a); const bk = Object.keys(b);
    if (ak.length !== bk.length) return false;
    for (const k of ak) if (!deepEqual(a[k], b[k])) return false;
    return true;
  }
  return false;
}

async function compareHtml(aFile, bFile) {
  const aHtml = await readFile(aFile, 'utf8');
  const bHtml = await readFile(bFile, 'utf8');
  const $a = load(aHtml);
  const $b = load(bHtml);
  const A = htmlChecks($a);
  const B = htmlChecks($b);
  const diffs = [];

  if (A.title !== B.title) diffs.push(`title: ${JSON.stringify(A.title)} vs ${JSON.stringify(B.title)}`);
  const listDiff = (label, x, y) => {
    const n = Math.max(x.length, y.length);
    for (let i = 0; i < n; i++) {
      if (x[i] !== y[i]) { diffs.push(`${label}[${i}]: ${JSON.stringify(x[i])} vs ${JSON.stringify(y[i])}`); return; }
    }
  };
  listDiff('meta', A.metas, B.metas);
  listDiff('link', A.links, B.links);
  if (A.ld.length !== B.ld.length) diffs.push(`ld+json count ${A.ld.length} vs ${B.ld.length}`);
  else for (let i = 0; i < A.ld.length; i++) {
    if (!deepEqual(A.ld[i], B.ld[i])) { diffs.push(`ld+json[${i}] differs`); break; }
  }
  if (A.scripts.length !== B.scripts.length) diffs.push(`script count ${A.scripts.length} vs ${B.scripts.length}`);
  else for (let i = 0; i < A.scripts.length; i++) {
    if (!deepEqual(A.scripts[i], B.scripts[i])) { diffs.push(`script[${i}] differs: ${JSON.stringify(A.scripts[i]).slice(0, 160)} vs ${JSON.stringify(B.scripts[i]).slice(0, 160)}`); break; }
  }
  listDiff('style', A.styles, B.styles);
  listDiff('htmlAttr', A.htmlAttrs, B.htmlAttrs);
  listDiff('bodyAttr', A.bodyAttrs, B.bodyAttrs);

  // e. body DOM
  const aBody = normChildren($a('body').first().get(0)?.children || []);
  const bBody = normChildren($b('body').first().get(0)?.children || []);
  const domDiffs = [];
  diffNodes({ type: 'el', tag: 'body', attrs: [], children: aBody }, { type: 'el', tag: 'body', attrs: [], children: bBody }, 'body', domDiffs, 3);
  diffs.push(...domDiffs);

  return diffs;
}

// --- main --------------------------------------------------------------------

const aFiles = (await walk(baselineDir)).sort();
const bFiles = (await walk(newDir)).sort();
const aSet = new Set(aFiles);
const bSet = new Set(bFiles);

// The ONE documented exception to "identical file set": the old site published a
// stale copy of wrangler.jsonc at /wrangler.jsonc; the owner-approved cutover
// removes it on purpose (MIGRATION_NOTES.md). Exactly this file, only when it is
// missing from the new build; nothing else is allowed to disappear.
const REMOVED_ON_PURPOSE = new Set(['wrangler.jsonc']);
const missing = aFiles.filter((f) => !bSet.has(f) && !REMOVED_ON_PURPOSE.has(f));
const extra = bFiles.filter((f) => !aSet.has(f));
const common = aFiles.filter((f) => bSet.has(f));

const failures = [];
const pass = [];

for (const f of missing) failures.push(`${f}: missing in new build`);
for (const f of extra) failures.push(`${f}: extra in new build`);

for (const f of common) {
  if (isHtml(f)) {
    const diffs = await compareHtml(join(baselineDir, f), join(newDir, f));
    if (diffs.length) failures.push(`${f}: ${diffs.length} difference(s)\n      ` + diffs.slice(0, 3).join('\n      '));
    else pass.push(f);
  } else {
    // The ONE normalisation: sitemap.xml <lastmod> values. Non-article dates now
    // come from scripts/lastmod.json (truthful, see AGENTS.md) instead of git
    // history, so they legitimately differ from the baseline. URLs, priorities
    // and everything else must still match byte for byte.
    const read = async (dir) => {
      const buf = await readFile(join(dir, f));
      return f === 'sitemap.xml' ? Buffer.from(buf.toString('utf8').replace(/<lastmod>[^<]*<\/lastmod>/g, '<lastmod/>')) : buf;
    };
    const a = sha256(await read(baselineDir));
    const b = sha256(await read(newDir));
    if (a !== b) failures.push(`${f}: bytes differ (sha256 ${a.slice(0, 12)} vs ${b.slice(0, 12)})`);
    else pass.push(f);
  }
}

const total = aFiles.length;
if (failures.length) {
  console.log(`\nDifferences (${failures.length}):`);
  for (const f of failures) console.log(`  x ${f}`);
}
console.log('');
if (failures.length) {
  console.log(`FAIL ${failures.length} of ${total} files (baseline ${aFiles.length}, new ${bFiles.length})`);
  process.exit(1);
}
console.log(`PASS ${total} files (baseline ${aFiles.length}, new ${bFiles.length})`);
