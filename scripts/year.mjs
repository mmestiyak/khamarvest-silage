// Keeps every "this year" reference current. Run: npm run build:year (part of
// npm run build).
//
// Why: "© ২০২৬" sat in 91 footers and "দাম (২০২৬)" on 35 price boxes. On
// 1 January each of them would quietly start saying last year, which reads to
// a farmer as a shop that stopped updating, and to Google as a stale page.
//
// What it rewrites, and only these:
//   - "© YYYY" (Bengali digits), the copyright line in every footer;
//   - "দাম (YYYY)", the heading of the price boxes.
// A year inside a sentence ("২০২৬ সালে দাম ছিল ১০ টাকা") is history, not a
// label, and is never touched. Titles that carry a year (the English page)
// are an SEO decision; the watchdog flags them when the year turns.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { bn } from './product.mjs';

const root = process.cwd();
const PAGES = join(root, 'src/pages');
const SCRIPTS = join(root, 'scripts');
// Bengali digits without the thousands comma a plain bn() would add
const year = bn(new Date().getFullYear()).replace(/,/g, '');

async function walkPages(dir) {
  const out = [];
  for (const e of await readdir(join(PAGES, dir || '.'), { withFileTypes: true })) {
    const rel = dir ? `${dir}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...await walkPages(rel));
    else if (e.name.endsWith('.astro')) out.push(`src/pages/${rel}`);
  }
  return out;
}
async function walkScripts() {
  return (await readdir(SCRIPTS)).filter((f) => f.endsWith('.mjs') && f !== 'year.mjs').map((f) => `scripts/${f}`);
}

let changed = 0;
for (const file of [...await walkPages(''), ...await walkScripts()]) {
  const before = await readFile(join(root, file), 'utf8');
  const after = before
    .replace(/©(\s*)[০-৯]{4}/g, `©$1${year}`)
    .replace(/দাম \([০-৯]{4}\)/g, `দাম (${year})`);
  if (after !== before) { await writeFile(join(root, file), after); changed += 1; }
}
console.log(`Year labels set to ${year} in ${changed} file(s).`);
