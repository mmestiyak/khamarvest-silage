// Ensures every page declares the favicon. Run: npm run build:favicon (part of build).
//
// Why: only the homepage declared an icon, and it did so as a `data:` URI, which
// Google's favicon crawler does not accept. /favicon.ico returned 404, which is
// the "Not found (404)" Search Console was reporting. The result was a generic
// globe next to every one of our results in mobile search.
//
// Idempotent: it strips the block it previously wrote before inserting.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = process.cwd();
const PAGES = join(root, 'src/pages');
const OPEN = '<!-- favicon:start -->';
const CLOSE = '<!-- favicon:end -->';
const BLOCK = `${OPEN}<link rel="icon" href="/favicon.ico" sizes="32x32"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/favicon-180.png">${CLOSE}`;

async function walk(dir) {
  const out = [];
  for (const e of await readdir(join(PAGES, dir || '.'), { withFileTypes: true })) {
    const rel = dir ? `${dir}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...await walk(rel));
    else if (e.name.endsWith('.astro')) out.push(rel);
  }
  return out;
}

let changed = 0;
for (const file of await walk('')) {
  const before = await readFile(join(PAGES, file), 'utf8');
  // The homepage carried a data: URI icon, which Google cannot fetch.
  // The data URI contains an inline SVG, so the tag ends at the first `">`
  // after the href, not at the first `>`: an earlier [^>]* version left the
  // tail of the SVG (`...🌽</text></svg>">`) visible at the top of the homepage.
  let html = before.replace(/\s*<link rel="icon" href="data:image\/svg\+xml[\s\S]*?">/g, '');
  // Idempotent without moving an existing block: a page that already declares
  // the favicon (including the one malformed article whose block the browser
  // parses inside <body>) is left exactly where it is, so the output DOM does
  // not change between builds.
  if (!html.includes(OPEN)) {
    // Layout pages keep their head in a <Fragment slot="head">; older full-document
    // pages still close with </head>. Insert right before whichever closes the head.
    if (html.includes('</Fragment>')) {
      html = html.replace('</Fragment>', `  ${BLOCK}\n</Fragment>`);
    } else if (html.includes('</head>')) {
      html = html.replace('</head>', `  ${BLOCK}\n</head>`);
    } else {
      if (html !== before) { await writeFile(join(PAGES, file), html); changed += 1; }
      continue;
    }
  }
  if (html !== before) { await writeFile(join(PAGES, file), html); changed += 1; }
}
console.log(`Favicon links written into ${changed} page(s).`);
