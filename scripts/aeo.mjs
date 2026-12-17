// Answer-engine (AEO/GEO) facts that must never drift from their sources. Run: npm run build:aeo
// (part of npm run build, after build:faq). Idempotent. Written 2026-12-17.
//
// 1. Articles: the publisher (and a corn-page manufacturer) Organization in JSON-LD carries url,
//    logo, sameAs and contactPoint, all derived from scripts/site.json, so every page describes
//    one entity. A visible "হালনাগাদ <date>" is appended to the kicker line when dateModified
//    differs from datePublished (the date on the page then matches the schema).
// 2. <!-- pricesince:start --><!-- pricesince:end --> is filled from the latest product.json
//    history entry: "price applies since 30 September 2026" (bn or en by page).
// 3. llms.txt / llms-full.txt: the tonne figure (per-kg x 1000) and, in llms.txt, "Last updated".
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { product, bn, money } from './product.mjs';

const root = process.cwd();
const PAGES = join(root, 'src/pages');
const SITE = 'https://silage.khamarvest.com';
const site = JSON.parse(await readFile(join(root, 'scripts/site.json'), 'utf8'));
const phone = '+880' + site.whatsapp.replace(/\D/g, '').replace(/^0/, '');

const ORG_FIELDS = {
  url: `${SITE}/`,
  logo: `${SITE}/favicon-512.png`,
  sameAs: [site.facebook, site.youtube],
  contactPoint: [{ '@type': 'ContactPoint', telephone: phone, contactType: 'sales', url: `https://wa.me/${phone.slice(1)}`, areaServed: 'BD', availableLanguage: ['Bengali', 'English'] }],
};

const BN_MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const bnDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${bn(d)} ${BN_MONTHS[m - 1]} ${String(y).replace(/[0-9]/g, (c) => '০১২৩৪৫৬৭৮৯'[+c])}`; };
const enDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d} ${EN_MONTHS[m - 1]} ${y}`; };

async function walk(dir) {
  const out = [];
  for (const e of await readdir(join(PAGES, dir), { withFileTypes: true })) {
    const rel = dir ? `${dir}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...await walk(rel));
    else if (e.name.endsWith('.astro')) out.push(rel);
  }
  return out;
}

// Replace the object value of `"key": {...}` when it is the Khamarvest Organization.
function enrichOrg(src, key) {
  const re = new RegExp(`"${key}":\\s*\\{`, 'g');
  let out = ''; let last = 0; let m;
  while ((m = re.exec(src))) {
    const start = m.index + m[0].length - 1;
    let depth = 0; let end = -1; let inStr = false;
    for (let i = start; i < src.length; i++) {
      const c = src[i];
      if (inStr) { if (c === '\\') i++; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) { end = i; break; }
    }
    if (end < 0) continue;
    let obj;
    try { obj = JSON.parse(src.slice(start, end + 1)); } catch { continue; }
    if (obj['@type'] !== 'Organization' || !/Khamarvest\)$/.test(obj.name || '')) continue;
    const merged = { '@type': 'Organization', name: obj.name, ...ORG_FIELDS, ...(obj.address ? { address: obj.address } : {}) };
    const lineStart = src.lastIndexOf('\n', m.index) + 1;
    const indent = src.slice(lineStart, m.index).match(/^\s*/)[0];
    const json = JSON.stringify(merged, null, 2).replace(/\n/g, `\n${indent}`);
    out += src.slice(last, start) + json; last = end + 1;
  }
  return out + src.slice(last);
}

const since = [...product.history].reverse().find((h) => h.from)?.from;
const pricesince = (file) => {
  const en = file === 'corn-silage-bangladesh.astro';
  return en ? `This price has applied since ${enDate(since)} (Khamarvest Silage price list).` : `এই দাম ${bnDate(since)} থেকে চালু (খামারভেস্ট সাইলেজের দামের তালিকা)।`;
};

let changed = 0; let newest = '';
for (const file of await walk('')) {
  const p = join(PAGES, file);
  const src = await readFile(p, 'utf8');
  let out = src;
  const isArticle = file.startsWith('blog/') && file !== 'blog/index.astro' || file === 'vutta-silage-prothombar-khawano-rules.astro';
  if (isArticle) {
    out = enrichOrg(out, 'publisher');
    const pub = out.match(/"datePublished":\s*"(\d{4}-\d{2}-\d{2})"/)?.[1];
    const mod = out.match(/"dateModified":\s*"(\d{4}-\d{2}-\d{2})"/)?.[1];
    if (mod && mod > newest) newest = mod;
    out = out.replace(/ ?<!-- updated:start -->[\s\S]*?<!-- updated:end -->/g, '');
    if (pub && mod && mod !== pub) {
      out = out.replace(/(<p class="text-sm font-bold tracking-wide text-\[#147447\]">খামারি গাইড <span[^>]*>·<\/span> [^<]*)(<\/p>)/, `$1 <!-- updated:start --><span class="mx-1 text-[#7aa88a]">·</span> হালনাগাদ <time datetime="${mod}">${bnDate(mod)}</time><!-- updated:end -->$2`);
    }
  }
  if (file === 'corn-silage-bangladesh.astro') out = enrichOrg(out, 'manufacturer');
  out = out.replace(/<!-- pricesince:start -->[\s\S]*?<!-- pricesince:end -->/g, `<!-- pricesince:start -->${pricesince(file)}<!-- pricesince:end -->`);
  if (out !== src) { await writeFile(p, out); changed += 1; }
}

// llms files
const lm = JSON.parse(await readFile(join(root, 'scripts/lastmod.json'), 'utf8'));
for (const v of Object.values(lm)) if (v.date > newest) newest = v.date;
const tonBn = money(product.pricePerKg * 1000); const tonEn = Number(product.pricePerKg * 1000).toLocaleString('en-US');
for (const name of ['llms.txt', 'llms-full.txt']) {
  const p = join(root, 'public', name);
  const src = await readFile(p, 'utf8');
  let out = src
    .replace(/টনপ্রতি (?:দাম = কেজির দাম × ১০০০|[০-৯,]+ টাকা \(কেজির দাম × ১০০০\))/g, `টনপ্রতি ${tonBn} টাকা = কেজির দাম × ১০০০`)
    .replace(/By the tonne: (?:per-kg price x 1000|BDT [\d,]+ \(per-kg price x 1000\))/g, `By the tonne: BDT ${tonEn} = per-kg price x 1000`);
  if (name === 'llms.txt') out = out.replace(/^Last updated: \d{4}-\d{2}-\d{2}\./m, `Last updated: ${newest}.`);
  if (out !== src) { await writeFile(p, out); changed += 1; }
}
console.log(`AEO facts: ${changed} file(s) updated (price since ${since}).`);
