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
// Redesigned 2026-12-10 (owner: the five stacked centred sentences "look so bad"):
// a headed group of four sister links (label above link, 2 cols on phones, 4 from lg up),
// then one small bottom row with the author credit. All footers are light (the dark
// variant was removed the same day: poor readability). A footer tagged data-credit="left"
// (home, /form, /courier: hand-written, left-aligned) gets left alignment and the (c) line
// in the same bottom row; other footers carry their own (c) text and stay centred.
const line = (left, en) => {
  const t = { rule: 'border-[#184d32]/10', head: 'text-[#0b5b38]', label: 'text-[#4a6454]', link: 'text-[#0b6a3e] hover:text-[#0b5b38]', foot: 'text-[#4a6454]', flink: 'text-[#0b6a3e]',
    align: left ? 'text-left' : 'text-center', pad: 'pt-5', row: left ? 'items-start sm:items-center sm:justify-start' : 'items-center sm:justify-center' };
  const a = 'class="inline-block min-h-10 [overflow-wrap:anywhere] py-1.5 text-[14px] font-semibold underline min-[480px]:text-[15px] decoration-1 underline-offset-4 ' + t.link + '"';
  const item = (label, href, text, extra = '') => `<li><span class="block text-[13px] leading-5 ${t.label}">${label}</span><a href="${href}"${extra} ${a}>${text}</a></li>`;
  return `${OPEN}
    <div class="mx-auto mt-6 max-w-[1140px] border-t ${t.rule} ${t.pad} ${t.align} text-[15px]">
      <p class="text-[13px] font-bold uppercase tracking-wider ${t.head}">${en ? 'More from Khamarvest' : 'খামারভেস্টের অন্যান্য'}</p>
      <ul class="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 lg:grid-cols-4">
        ${item(en ? 'Trichoderma compost for rooftop gardens and pots' : 'ছাদবাগান ও টবের ট্রাইকো কম্পোস্ট', COMPOST, en ? 'Khamarvest Compost' : 'খামারভেস্ট কম্পোস্ট')}
        ${item(en ? 'Simple silage guide with references' : 'সাইলেজের সহজ গাইড ও তথ্যসূত্র', SILAGEBD, 'Silage BD', ' rel="nofollow"')}
        ${item(en ? "Free app for a cattle farm's accounts" : 'গরুর খামারের হিসাবের ফ্রি অ্যাপ', KHAMARI_FOOTER, 'খামারী.বিডি', ' rel="nofollow" data-khamari="footer"')}
        ${item(en ? 'Questions and answers for farmers' : 'খামারিদের প্রশ্নোত্তর গ্রুপ', FB_GROUP, en ? 'Silage BD Facebook group' : 'Silage BD ফেসবুক গ্রুপ', ' target="_blank" rel="noopener"')}
      </ul>
      <p class="mt-4 flex flex-col gap-x-2 gap-y-1 sm:flex-row sm:flex-wrap text-[13px] leading-5 ${t.foot} ${t.row}">${left ? '<span>© ২০২৬ খামারভেস্ট (Khamarvest)</span><span aria-hidden="true" class="hidden sm:inline">·</span>' : ''}<span>${en
      ? 'Website built and maintained by'
      : 'ওয়েবসাইট তৈরি ও দেখাশোনা:'} <a href="${SITE}" rel="author" class="underline underline-offset-2 ${t.flink}">${en ? 'Meer Estiyak' : 'মীর ইশতিয়াক (Meer Estiyak)'}</a>, ${en ? 'co-founder, Khamarvest' : 'সহপ্রতিষ্ঠাতা, খামারভেস্ট'}</span></p>
    </div>
    ${CLOSE}`;
};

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
    const left = /<footer[^>]*data-credit="left"/.test(footer);
    // Footers that are one inline <footer>…text…</footer> line need the credit on its own line.
    html = html.replace(/<\/footer>(?![\s\S]*<\/footer>)/, `\n    ${line(left, /<html[^>]*lang="en"|<Base[^>]*lang="en"/.test(html))}\n  </footer>`);
  }
  if (file === 'index.astro') html = addFounder(html, 'LocalBusiness');
  if (file === 'about.astro') html = addFounder(html, 'LocalBusiness');
  if (html !== before) { await writeFile(join(PAGES, file), html); changed += 1; }
}
console.log(`Credit: wrote footer credit / founder schema in ${changed} page(s).`);
