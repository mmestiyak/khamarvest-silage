// Convert a full HTML document into a page that uses src/layouts/Base.astro.
//
// The layout owns the <html>/<head>/<body> wrappers and the mobile order bar; the
// page keeps its own head (title, meta, links, JSON-LD, stylesheet stamp) and
// body as slots, so the rendered HTML is identical to the old full-document page.
// Scripts and braces are handled by toAstro() first. Idempotent: an already
// converted page is returned unchanged.
import { toAstro } from './astroify.mjs';
import { ORDER_BAR_SKIP } from './order-bar.mjs';

const ORDER_BAR = /[ \t]*<!-- order-bar:start -->[\s\S]*?<!-- order-bar:end -->\n{0,2}/;

export function wrapWithBase(html, pagePath) {
  if (html.includes('import Base from')) return html;
  const doc = toAstro(html);

  const slug = pagePath.replace(/\.astro$/, '');
  const depth = (pagePath.match(/\//g) || []).length;
  const rel = `${'../'.repeat(depth + 1)}layouts/Base.astro`;

  const headOpen = /<head(\s[^>]*)?>/i.exec(doc);
  const headClose = doc.indexOf('</head>');
  const bodyOpen = /<body(\s[^>]*)?>/i.exec(doc);
  const bodyClose = doc.indexOf('</body>');
  if (!headOpen || headClose < 0 || !bodyOpen || bodyClose < 0) {
    throw new Error(`wrapWithBase: ${pagePath} is missing <head> or <body>`);
  }
  const headInner = doc.slice(headOpen.index + headOpen[0].length, headClose);
  const bodyInner = doc.slice(bodyOpen.index + bodyOpen[0].length, bodyClose).replace(ORDER_BAR, '');

  const lang = (/<html[^>]*\blang="([^"]*)"/i.exec(doc)?.[1]) || 'bn';
  const bodyClass = (/class="([^"]*)"/.exec(bodyOpen[1] || '')?.[1]) || '';
  const orderBar = !ORDER_BAR_SKIP.has(slug);

  return `---
import Base from '${rel}';
---
<Base lang="${lang}" bodyClass="${bodyClass}" orderBar={${orderBar}}>
<Fragment slot="head">
${headInner}
</Fragment>
${bodyInner}
</Base>
`;
}
