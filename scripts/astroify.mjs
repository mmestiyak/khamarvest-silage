// Turns a plain HTML document string into a valid Astro page without changing
// what the browser receives.
//
// Two things Astro does that raw HTML does not:
//   1. `<script>` and `<style>` are processed/hoisted unless they carry
//      `is:inline`. We add it, so the output is the same script the page had.
//   2. A `{` or `}` outside those blocks starts a JS expression and breaks the
//      build. We replace them with numeric character references, which the
//      browser decodes back to `{`/`}` (so the rendered DOM is unchanged).
// Stray closing `</script>`/`<style>` tags outside a real element (one page has
// a malformed pair) are dropped: a parser ignores them anyway.
//
// Idempotent: re-running never stacks `is:inline` or double-escapes.
const ELEMENT = /<(script|style)\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi;

function escapeOutside(s) {
  return s
    .replace(/<\/\s*(?:script|style)\s*>/gi, '')
    .replace(/\{/g, '&#123;')
    .replace(/\}/g, '&#125;');
}

export function toAstro(html) {
  let out = '';
  let last = 0;
  for (const m of html.matchAll(ELEMENT)) {
    out += escapeOutside(html.slice(last, m.index));
    const tag = m[1];
    const attrs = m[2].replace(/\s+is:inline(?:=(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, '');
    out += `<${tag}${attrs} is:inline>${m[3]}</${tag}>`;
    last = m.index + m[0].length;
  }
  out += escapeOutside(html.slice(last));
  return out;
}

// CLI: normalise every src/pages page in place. Run right before `astro build`
// so any marker script that injected a fresh <script> or a literal brace is
// turned back into valid Astro, no matter which step wrote it.
if (import.meta.url === `file://${process.argv[1]}`) {
  const { readdir, readFile, writeFile } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const root = process.cwd();
  const PAGES = join(root, 'src/pages');
  async function walk(dir) {
    const out = [];
    for (const e of await readdir(join(PAGES, dir || '.'), { withFileTypes: true })) {
      const rel = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) out.push(...await walk(rel));
      else if (e.name.endsWith('.astro')) out.push(rel);
    }
    return out;
  }
  let n = 0;
  for (const file of await walk('')) {
    const before = await readFile(join(PAGES, file), 'utf8');
    // Layout-using pages are already valid Astro (frontmatter, <Base>, slots);
    // escaping braces there would corrupt them. Their injected scripts carry is:inline.
    if (before.includes('import Base from')) continue;
    const after = toAstro(before);
    if (after !== before) { await writeFile(join(PAGES, file), after); n += 1; }
  }
  console.log(`Astroify: normalised ${n} page(s).`);
}
