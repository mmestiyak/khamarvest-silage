// Writes the developer credit line into the footer of every page, and the
// founder Person into the LocalBusiness on the homepage and /about. Run: npm run build:credit
// (part of npm run build, before build:css).
//
// Why: a named person behind a cash-on-delivery business is a trust signal for
// farmers, and the schema Person (with the online handle and personal site)
// lets Google and AI assistants tie the brand to its co-founder. The visible
// name pairs Bengali with "Meer Estiyak", the name he is known by online, so
// entity matching works; the full Bengali name lives in alternateName.
//
// Also writes a one-line cross-link to the compost site (https://compost.khamarvest.com/) inside the same block, and (2026-11-20) one to the sister reference site Silage BD (https://silagebd.com/).
//
// Idempotent: it strips the block it previously wrote before inserting.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = process.cwd();
const PAGES = join(root, 'src/pages');
const OPEN = '<!-- credit:start -->';
const CLOSE = '<!-- credit:end -->';
const SITE = 'https://mmestiyak.com';

export const FOUNDER = {
  '@type': 'Person',
  '@id': `${SITE}/#person`,
  name: 'Meer Estiyak',
  alternateName: ['মীর মোঃ ইশতিয়াক আহমেদ', 'মীর ইশতিয়াক', 'mmestiyak'],
  jobTitle: 'Co-founder, Khamarvest',
  url: SITE,
  // Hugo-hashed filename: it changes if the portrait is re-processed, so
  // update it here when mmestiyak.com's portrait changes.
  image: `${SITE}/images/portrait_hu_dc0191509f7398fe.webp`,
  // Same @id and profiles as the Person on mmestiyak.com, whose /farm/ page
  // links back to this site, so both sides describe one entity.
  sameAs: [
    `${SITE}/farm/`,
    'https://www.linkedin.com/in/mmestiyak',
    'https://github.com/mmestiyak',
    'https://twitter.com/mmestiyak',
    'https://www.instagram.com/mmestiyak/',
  ],
};

const COMPOST = 'https://compost.khamarvest.com/';
const SILAGEBD = 'https://silagebd.com/';
const FB_GROUP = 'https://www.facebook.com/groups/3200411093487700';
const line = (dark, en) => `${OPEN}
    <p class="mx-auto max-w-[1140px] px-2 pb-1 text-center text-[14px] ${dark ? 'text-[#a9c3b2]' : 'text-[#54705d]'}">${en
      ? 'Khamarvest also makes Trichoderma compost for rooftop gardens and pots:'
      : 'খামারভেস্ট ছাদবাগান ও টবের জন্য ট্রাইকো কম্পোস্টও বানায়:'} <a href="${COMPOST}" class="underline underline-offset-2${dark ? ' text-[#d7e6dc] hover:text-white' : ''}">compost.khamarvest.com</a></p>
    <p class="mx-auto max-w-[1140px] px-2 pb-1 text-center text-[14px] ${dark ? 'text-[#a9c3b2]' : 'text-[#54705d]'}">${en
      ? 'Simple silage guide with references:'
      : 'সাইলেজের সহজ গাইড ও তথ্যসূত্র:'} <a href="${SILAGEBD}" class="underline underline-offset-2${dark ? ' text-[#d7e6dc] hover:text-white' : ''}">Silage BD</a></p>
    <p class="mx-auto max-w-[1140px] px-2 pb-1 text-center text-[14px] ${dark ? 'text-[#a9c3b2]' : 'text-[#54705d]'}">${en
      ? 'Free app for keeping a cattle farm\'s accounts:'
      : 'গরুর খামারের হিসাব রাখার ফ্রি অ্যাপ:'} <a href="${KHAMARI_FOOTER}" data-khamari="footer" class="underline underline-offset-2${dark ? ' text-[#d7e6dc] hover:text-white' : ''}">খামারী.বিডি</a></p>
    <p class="mx-auto max-w-[1140px] px-2 pb-1 text-center text-[14px] ${dark ? 'text-[#a9c3b2]' : 'text-[#54705d]'}">${en
      ? 'Questions and answers for farmers:'
      : 'খামারিদের প্রশ্নোত্তর গ্রুপ:'} <a href="${FB_GROUP}" target="_blank" rel="noopener" class="underline underline-offset-2${dark ? ' text-[#d7e6dc] hover:text-white' : ''}">${en ? 'Silage BD Facebook group' : 'Silage BD ফেসবুক গ্রুপ'}</a></p>
        <p class="mx-auto max-w-[1140px] px-2 pb-3 text-center text-[14px] ${dark ? 'text-[#a9c3b2]' : 'text-[#54705d]'}">${en
      ? 'Website built and maintained by'
      : 'ওয়েবসাইট তৈরি ও দেখাশোনা:'} <a href="${SITE}" rel="author" class="underline underline-offset-2${dark ? ' text-[#d7e6dc] hover:text-white' : ''}">${en ? 'Meer Estiyak' : 'মীর ইশতিয়াক (Meer Estiyak)'}</a>, ${en ? 'co-founder, Khamarvest' : 'সহপ্রতিষ্ঠাতা, খামারভেস্ট'}</p>
    ${CLOSE}`;

export const KHAMARI_FOOTER = 'https://khamari.bd/?utm_source=silage_khamarvest&utm_medium=referral&utm_campaign=khamari_launch&utm_content=footer';
const SKIP = new Set(['guide-book.astro']);

async function walk(dir) {
  const out = [];
  for (const e of await readdir(join(PAGES, dir || '.'), { withFileTypes: true })) {
    const rel = dir ? `${dir}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...await walk(rel));
    else if (e.name.endsWith('.astro')) out.push(rel);
  }
  return out;
}

// Adds founder to the first schema node of the given type, keeping formatting.
function addFounder(html, type) {
  return html.replace(/(<script type="application\/ld\+json"[^>]*>)([\s\S]*?)(<\/script>)/, (all, open, body, close) => {
    const json = JSON.parse(body);
    const nodes = json['@graph'] || [json];
    const node = nodes.find((n) => [].concat(n['@type']).includes(type));
    if (!node) return all;
    node.founder = FOUNDER;
    return `${open}\n${JSON.stringify(json, null, 2)}\n  ${close}`;
  });
}

let changed = 0;
for (const file of await walk('')) {
  const before = await readFile(join(PAGES, file), 'utf8');
  let html = before.replace(new RegExp(`\\s*${OPEN}[\\s\\S]*?${CLOSE}\\s*(?=</footer>)`, 'g'), '');
  if (!SKIP.has(file) && html.includes('</footer>')) {
    const footer = html.slice(html.lastIndexOf('<footer'), html.lastIndexOf('</footer>'));
    const dark = /<footer[^>]*bg-(black|\[#0b2e1f\])/.test(footer);
    // Footers that are one inline <footer>…text…</footer> line need the credit on its own line.
    html = html.replace(/<\/footer>(?![\s\S]*<\/footer>)/, `\n    ${line(dark, /<html[^>]*lang="en"|<Base[^>]*lang="en"/.test(html))}\n  </footer>`);
  }
  if (file === 'index.astro') html = addFounder(html, 'LocalBusiness');
  if (file === 'about.astro') html = addFounder(html, 'LocalBusiness');
  if (html !== before) { await writeFile(join(PAGES, file), html); changed += 1; }
}
console.log(`Credit: wrote footer credit / founder schema in ${changed} page(s).`);
