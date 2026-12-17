// Appends a "সম্পর্কিত গাইড" block to the end of every article body.
// Run: npm run build:related (part of npm run build).
//
// Why: thirty articles each linked to three or four others by hand, chosen
// while writing, so the graph is lopsided and a reader who finishes an article
// often has nowhere obvious to go next. A consistent block at the end of every
// article gives every guide inbound links, spreads crawl depth evenly, and
// keeps a farmer reading.
//
// Related guides are picked by shared topic tags below, preferring articles the
// current one does NOT already link to, so the block adds paths instead of
// repeating the ones already in the text. Tags are explicit rather than derived
// from keywords: a wrong "related" link is worse than none, and this way the
// choices are reviewable in one place.
//
// Idempotent: it strips any block it previously wrote before adding a new one.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CALL_TEL, WA_NUMBER } from './contact.mjs';
import { product } from './product.mjs';
import { khamariCard, khamariSidebarLink } from './khamari-card.mjs';

// Guides about cattle feeding, fattening, feed cost, buying/selling cows and qurbani get the
// khamari.bd card (one per page). Pure silage-making, storage, crop, dairy-health and
// unrelated guides do not. Review this list when adding a guide.
const KHAMARI_GUIDES = new Set([
  'goru-motatajakoron-khaddo-talika',
  'goru-motatajakoron-dainik-ojon-briddhi',
  'qurbani-goru-motatajakoron-porikolpona',
  'kena-goru-anar-por-prothom-3-soptaho',
  'gorur-khaddo-khoroch-komanor-upay',
  'gorur-khamar-shuru-korar-upay',
  'vutta-silage-khawanor-poriman-o-hishab',
  'silage-vs-kacha-ghas-vs-khor',
  'danadar-khaddo-goru-ration',
]);

// khamari.bd card placement. Default: right after the article body, before the FAQ
// (placement "blog"). Cost-heavy guides get it mid-article instead, just before the
// named h2 id, i.e. right after the section with the main cost table or worked cost
// example (placement "blog_mid"). Written between <!-- khamari:start/end --> markers
// and stripped on every run, so rebuilds are idempotent. A sidebar text link goes in
// between <!-- khamari-side:start/end --> (same guides only). One card per page.
const KHAMARI_MID = {
  'gorur-khaddo-khoroch-komanor-upay': 'straw', // after section 3, the second cost table
  'goru-motatajakoron-khaddo-talika': 'routine', // after the daily feed table and its cost line
  'qurbani-goru-motatajakoron-porikolpona': 'section5', // after "খাদ্য খরচের হিসাব"
};
const KHAMARI_OPEN = '<!-- khamari:start -->';
const KHAMARI_CLOSE = '<!-- khamari:end -->';
const SIDE_OPEN = '<!-- khamari-side:start -->';
const SIDE_CLOSE = '<!-- khamari-side:end -->';
const stripMarked = (html, open, close) => html.replace(new RegExp(`\\n?[ \\t]*${open}[\\s\\S]*?${close}`, 'g'), '');
const lineStart = (html, idx) => html.lastIndexOf('\n', idx) + 1;

const BUY_ROW = [
  ['/blog/silage-kothay-pawa-jay', 'সাইলেজ কোথায় পাওয়া যায়'],
  ['/blog/vutta-silage-dam-koto-kothay-kinben', 'দাম যাচাইয়ের নিয়ম'],
  ['/blog/nirapode-silage-kenar-niyom', 'নিরাপদে কেনার নিয়ম'],
  ['/tools/silage-calculator', 'কত বস্তা লাগবে: ক্যালকুলেটর'],
];

const FB_GROUP = 'https://www.facebook.com/groups/3200411093487700';
const root = process.cwd();
const PAGES = join(root, 'src/pages');
const MARKER_OPEN = '<!-- related-guides:start -->';
const MARKER_CLOSE = '<!-- related-guides:end -->';

// slug -> topic tags. First tag is the primary one.
const TAGS = {
  'silage-ki-kivabe-toiri-upokarita': ['silage-basics', 'feeding'],
  'silage-pushtiman-dm-cp-tdn': ['silage-basics', 'buying'],
  'silage-gajon-report-bujhben': ['silage-basics', 'buying'],
  'vutta-silage-prothombar-khawano-rules': ['feeding', 'silage-basics'],
  'vutta-silage-khawanor-poriman-o-hishab': ['feeding', 'cost'],
  'silage-songrokkhon-niyom': ['storage', 'silage-basics'],
  'silage-koto-dine-toiri-hoy': ['silage-basics', 'storage', 'seasonal'],
  'silage-additive-molasses-inoculant': ['silage-basics', 'feeding', 'seasonal'],
  'silage-songrokkhon-poddhoti-bag-drum-pit-bunker': ['storage', 'silage-basics', 'seasonal'],
  'vutta-silage-noshto-chinben': ['storage', 'buying'],
  'silage-mano-jachai': ['buying', 'storage'],
  'silage-kothay-pawa-jay': ['buying', 'cost'],
  'nirapode-silage-kenar-niyom': ['buying', 'cost'],
  'vutta-silage-dam-koto-kothay-kinben': ['cost', 'buying'],
  'silage-vs-kacha-ghas-vs-khor': ['cost', 'feeding'],
  'silage-kinben-naki-nije-banaben': ['cost', 'silage-basics'],
  'silage-er-jonno-vutta-chash': ['silage-basics', 'cost', 'seasonal'],
  'silage-er-jonno-vutta-kuchi-chopper': ['silage-basics', 'seasonal', 'storage'],
  'silage-chhatrak-mycotoxin': ['storage', 'silage-basics', 'buying'],
  'nepier-ghas-vs-vutta-silage': ['feeding', 'cost'],
  'silage-niye-vul-dharona': ['silage-basics', 'feeding'],
  'mohisher-khaddo-o-silage': ['feeding', 'dairy'],
  'chagol-vera-silage-khawano-guide': ['feeding', 'silage-basics'],
  'holstein-friesian-cross-gavir-khaddo-silage': ['dairy', 'feeding'],
  'black-bengal-chagoler-khaddo-silage': ['feeding', 'silage-basics'],
  'rumen-kivabe-kaj-kore': ['feeding', 'health'],
  'go-khaddo-shobdokosh': ['feeding', 'silage-basics'],
  'khonij-lobon-mineral-mixture': ['feeding', 'health'],
  'danadar-khaddo-goru-ration': ['feeding', 'dairy'],
  'gavir-dudh-baranor-upay': ['dairy', 'feeding'],
  'gorvoboti-gavir-khaddo-dry-period': ['dairy', 'breeding'],
  'gavir-heat-o-projonon-niyom': ['breeding', 'dairy'],
  'bachur-jotno-o-khaddo': ['breeding', 'health'],
  'kom-jaiyay-gavir-palan-labh': ['dairy', 'management'],
  'goru-motatajakoron-khaddo-talika': ['beef', 'feeding'],
  'qurbani-goru-motatajakoron-porikolpona': ['beef', 'management'],
  'kena-goru-anar-por-prothom-3-soptaho': ['beef', 'management'],
  'goru-motatajakoron-dainik-ojon-briddhi': ['beef', 'feeding'],
  'gorur-ojon-mapar-niyom': ['management', 'feeding'],
  'gorur-khamar-shuru-korar-upay': ['management', 'cost'],
  'goru-tika-o-krimi-tarik-talika': ['health', 'management'],
  'gorur-khura-rog-fmd-lokkhon-o-koronio': ['health'],
  'gorur-pet-fapa-hole-koronio': ['health', 'feeding'],
  'gorome-gorur-jotno-heat-stress': ['seasonal', 'health'],
  'shite-gorur-thanda-jhuki-o-khaddo': ['seasonal', 'health'],
  'goru-shitokale-khaddo-vyobosthapna': ['seasonal', 'feeding'],
  'shiter-jonno-silage-mojud': ['seasonal', 'storage', 'cost'],
  'silage-poribohon-khoroch': ['cost', 'buying'],
  'go-khaddo-mousumi-calendar': ['seasonal', 'feeding'],
  'borshakale-gorur-khaddo-babosthapona': ['seasonal', 'feeding'],
  'gorur-khaddo-khoroch-komanor-upay': ['cost', 'feeding', 'buying'],
  'silage-diye-tmr-mishro-khaddo': ['feeding', 'dairy'],
  'gorur-khoil-sorisha-til-soybean': ['feeding', 'cost', 'dairy'],
  'vushi-kunra-protein-koto': ['feeding', 'cost', 'dairy'],
  'gavir-olan-fola-mastitis': ['health', 'dairy'],
  'gorur-panir-chahida': ['feeding', 'dairy', 'health'],
  'gobor-diye-compost-vermicompost-toiri': ['management', 'storage'],
  'khor-urea-prokriyajat-korar-niyom': ['feeding', 'seasonal', 'cost'],
};

function slugOf(file) {
  return file.replace(/^blog\//, '').replace(/\.astro$/, '');
}
function urlOf(file) {
  return `/${file.replace(/\.astro$/, '')}`;
}

const files = [
  'vutta-silage-prothombar-khawano-rules.astro',
  ...(await readdir(join(PAGES, 'blog')))
    .filter((f) => f.endsWith('.astro') && f !== 'index.astro')
    .map((f) => `blog/${f}`),
];

const articles = [];
for (const file of files) {
  const html = await readFile(join(PAGES, file), 'utf8');
  const slug = slugOf(file);
  const tags = TAGS[slug];
  if (!tags) throw new Error(`scripts/related-guides.mjs: no tags for ${slug}. Add it to TAGS.`);
  const title = (html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '').replace(/\s*\|[^|]*$/u, '').trim();
  articles.push({ file, slug, tags, title, url: urlOf(file), html });
}

// Every district page, for the "আপনার জেলায়" strip. District pages convert
// best on the site (11.2% CTR vs 2.4% for the homepage), yet 34 of 38 articles
// linked none of them, so a reader who had just decided to try silage had no
// path to the page that answers "does it reach my district, and for how much".
// Read from the generated pages so a new district appears here automatically.
const districts = [];
for (const f of (await readdir(join(PAGES, 'area'))).filter((f) => /^silage-.+\.astro$/.test(f)).sort()) {
  const html = await readFile(join(PAGES, 'area', f), 'utf8');
  const name = html.match(/"position":3,"name":"([^"]+)"/)?.[1];
  if (!name) throw new Error(`area/${f}: no district name in its BreadcrumbList`);
  districts.push({ name, url: `/area/${f.replace(/\.astro$/, '')}` });
}
districts.sort((x, y) => x.name.localeCompare(y.name, 'bn'));
const districtLinks = districts.map((d) => `<a href="${d.url}" class="inline-flex min-h-11 items-center rounded-full border border-[#184d32]/25 bg-white px-3.5 text-sm font-medium text-[#0b6a3e] hover:border-[#0e7c4b]">${d.name}</a>`).join('\n              ');

function score(a, b) {
  let s = 0;
  b.tags.forEach((t, i) => {
    const j = a.tags.indexOf(t);
    if (j === -1) return;
    s += (a.tags.length - j) + (b.tags.length - i); // primary-to-primary scores highest
  });
  return s;
}

let updated = 0;
for (const a of articles) {
  // Strip a previously written block so re-running never stacks them.
  const base = stripMarked(stripMarked(a.html.replace(new RegExp(`\\s*${MARKER_OPEN}[\\s\\S]*?${MARKER_CLOSE}`, 'g'), ''), KHAMARI_OPEN, KHAMARI_CLOSE), SIDE_OPEN, SIDE_CLOSE);
  const alreadyLinked = new Set([...base.matchAll(/href="(\/[^"#?]*)"/g)].map((m) => m[1]));

  const ranked = articles
    .filter((b) => b.slug !== a.slug && score(a, b) > 0)
    .map((b) => ({ b, s: score(a, b), fresh: alreadyLinked.has(b.url) ? 0 : 1 }))
    // A guide this article does not already link to is worth more: the block
    // should open new paths, not restate links already in the prose.
    .sort((x, y) => y.fresh - x.fresh || y.s - x.s || x.b.slug.localeCompare(y.b.slug))
    .slice(0, 4)
    .map((x) => x.b);
  if (ranked.length < 3) throw new Error(`${a.slug}: only ${ranked.length} related guides found, check TAGS`);

  const cards = ranked.map((b) => `
          <a href="${b.url}" class="block rounded-xl border border-[#184d32]/10 bg-white p-4 transition hover:border-[#0e7c4b] hover:shadow-sm">
            <span class="block font-semibold leading-7 text-[#0b6a3e]">${b.title}</span>
          </a>`).join('');

  // A fixed "before you buy" row on every article. Tag matching rarely picked
  // the sourcing and price-check guides, which are the ones that turn a reader
  // into a buyer; /blog/silage-kothay-pawa-jay had 2 in-text links site-wide.
  const buyLinks = BUY_ROW
    .filter(([url]) => url !== a.url && !url.endsWith(`/${a.slug}`))
    .map(([url, label]) => `<a href="${url}" class="inline-flex min-h-11 items-center rounded-full border border-[#0b5b38]/25 bg-white px-4 py-2 text-[15px] font-semibold text-[#0b5b38] hover:border-[#0b5b38]">${label}</a>`)
    .join('\n              ');

  const block = `
          ${MARKER_OPEN}
          <ProofPhotos variant="guide" />
          <section data-cta="next_step" class="mt-10 rounded-2xl border border-[#0b5b38]/20 bg-white p-5 sm:p-6">
            <h2 class="text-lg font-bold text-[#123b28]">পরের ধাপ: সাইলেজ নিতে চাইলে</h2>
            <p class="mt-1 text-[#456451]">খামারভেস্ট সাইলেজ ${product.perKgBn} টাকা কেজি, ৫০ কেজি বস্তা ${product.bagPriceBn} টাকা। আগে টাকা নয়, বস্তা হাতে পেয়ে টাকা; পরিবহন খরচ কনফার্মেশন কলে জানানো হয়।</p>
            <div class="mt-4 flex flex-wrap gap-3">
              <a href="https://wa.me/${WA_NUMBER}" target="_blank" rel="noopener" class="inline-flex min-h-11 items-center rounded-xl bg-[#0b5b38] px-5 py-2.5 text-base font-bold text-white hover:bg-[#0e7c4b]">WhatsApp-এ অর্ডার</a>
              <a href="tel:${CALL_TEL}" class="inline-flex min-h-11 items-center rounded-xl border border-[#0b5b38]/40 bg-white px-5 py-2.5 text-base font-bold text-[#0b5b38] hover:bg-[#e7f3e9]">কল করুন</a>
              <a href="/area/" class="inline-flex min-h-11 items-center rounded-xl px-3 py-2.5 text-base font-semibold text-[#0b6a3e] underline underline-offset-4">আপনার জেলায় দাম ও ডেলিভারি</a>
            </div>
            <!-- Callback request, same handler as the district pages (/js/leads.js):
                 saved to the owner's lead sheet, confirmation shown in place. A
                 reader with no WhatsApp, or one who would rather be called, had
                 no path to a lead from a guide before this. -->
            <form data-lead-form onsubmit="event.preventDefault()" class="mt-5 grid gap-3 border-t border-[#184d32]/10 pt-5 sm:grid-cols-[1fr_1fr_auto]">
              <p class="text-base font-bold text-[#123b28] sm:col-span-3">WhatsApp নেই? নম্বর দিন, আমরা ফোন করে দাম ও পরিবহন খরচ জানাব</p>
              <label class="text-sm font-semibold text-[#123b28]">মোবাইল নম্বর<input name="phone" required inputmode="tel" autocomplete="tel" class="mt-1 block min-h-11 w-full rounded-lg border border-[#6f8f7c] bg-white px-3 py-2 text-base font-normal text-black placeholder:text-[#6b7280]" placeholder="01XXXXXXXXX"></label>
              <label class="text-sm font-semibold text-[#123b28]">জেলা ও উপজেলা <span class="font-normal text-[#456451]">(ঐচ্ছিক)</span><input name="upazila" autocomplete="address-level2" class="mt-1 block min-h-11 w-full rounded-lg border border-[#6f8f7c] bg-white px-3 py-2 text-base font-normal text-black placeholder:text-[#6b7280]" placeholder="যেমন: বগুড়া, শেরপুর"></label>
              <input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="hidden">
              <button type="submit" class="min-h-11 self-end rounded-xl border border-[#0b5b38]/40 bg-white px-5 py-2.5 text-base font-bold text-[#0b5b38] hover:bg-[#e7f3e9] disabled:opacity-60">ফোন করে জানান</button>
              <p class="text-sm text-[#456451] sm:col-span-3">আগে কোনো টাকা দিতে হয় না। নম্বর শুধু এই যোগাযোগের জন্য আমাদের কাছে থাকে।</p>
              <p data-lead-status hidden role="status" class="rounded-lg bg-[#eaf5eb] p-3 font-semibold text-[#0b5b38] sm:col-span-3">পেয়েছি, ধন্যবাদ। আমরা এই নম্বরে ফোন করে দাম আর ডেলিভারির খরচ জানাব।<span class="mt-1 block font-normal">অপেক্ষার সময় আরও জানতে খামারিদের <a href="https://www.facebook.com/groups/3200411093487700" target="_blank" rel="noopener" data-cta="fb_group" class="underline underline-offset-2">Silage BD ফেসবুক গ্রুপে</a> যোগ দিন।</span></p>
            </form>
          </section>
          <section class="mt-10 border-t border-[#184d32]/10 pt-7">
            <h2 class="text-lg font-bold text-[#123b28]">সম্পর্কিত গাইড</h2>
            <div class="mt-4 grid gap-3 sm:grid-cols-2">${cards}
            </div>
          </section>
          <section class="mt-8">
            <h2 class="text-lg font-bold text-[#123b28]">সাইলেজ কেনার আগে</h2>
            <div class="mt-3 flex flex-wrap gap-2">
              ${buyLinks}
            </div>
          </section>
          <section class="mt-8 rounded-2xl bg-[#eaf5eb] p-5">
            <h2 class="text-lg font-bold text-[#123b28]">আপনার জেলায় সাইলেজ: দাম ও ডেলিভারি</h2>
            <p class="mt-1 text-sm text-[#456451]">জেলা বেছে নিন, সেখানে কীভাবে অর্ডার ও ডেলিভারি হয় দেখে নিন।</p>
            <div class="mt-3 flex flex-wrap gap-2">
              ${districtLinks}
            </div>
          </section>
          <p class="mt-6 text-[15px] text-[#456451]">এই বিষয়ে আরও প্রশ্ন? খামারিদের গ্রুপে জিজ্ঞেস করুন: <a href="${FB_GROUP}" target="_blank" rel="noopener" class="font-semibold text-[#0b6a3e] underline underline-offset-2">Silage BD ফেসবুক গ্রুপ</a></p>
          ${MARKER_CLOSE}`;

  // Insert just before the article body's closing wrapper.
  const close = '\n        </div>\n      </article>';
  if (!base.includes(close)) throw new Error(`${a.slug}: could not find the article body close to insert before`);
  let out = base.replace(close, `${block}${close}`);
  // "আমাদের কাজের ছবি" (src/components/ProofPhotos.astro, from the gallery manifest) sits in the
  // block just before the order box, so every guide, new ones included, gets it from this script.
  if (!out.includes('import ProofPhotos from')) {
    const imp = a.file.startsWith('blog/') ? '../../components/ProofPhotos.astro' : '../components/ProofPhotos.astro';
    const m = out.match(/^import Base from [^\n]*\n/m);
    if (!m) throw new Error(`${a.slug}: no "import Base" line to add the ProofPhotos import after`);
    out = out.slice(0, m.index + m[0].length) + `import ProofPhotos from '${imp}';\n` + out.slice(m.index + m[0].length);
  }
  if (KHAMARI_GUIDES.has(a.slug)) {
    // Card: mid-article before the named h2, else before the FAQ block (end of body).
    const midId = KHAMARI_MID[a.slug];
    // A guide that already carries a contextual in-article khamari.bd link (inline_tool / inline_blog)
    // keeps that one followed; its generic card button is rel="nofollow". Without one, the card stays followed.
    // The sidebar text link is always nofollow (owner, 2026-12-17).
    const hasContextual = /data-khamari="inline_(tool|blog)"/.test(base);
    const anchor = midId ? `<h2 id="${midId}"` : '<!-- faq:start -->';
    const at = out.indexOf(anchor);
    if (at === -1) throw new Error(`${a.slug}: khamari card anchor ${anchor} not found`);
    const ls = lineStart(out, at);
    out = `${out.slice(0, ls)}          ${KHAMARI_OPEN}\n          ${khamariCard(midId ? 'blog_mid' : 'blog', { nofollow: hasContextual })}\n          ${KHAMARI_CLOSE}\n${out.slice(ls)}`;
    // Sidebar link: before the Facebook box, else before the sidebar's closing tag.
    const side = out.indexOf('<aside class="h-fit');
    if (side === -1) throw new Error(`${a.slug}: no sidebar`);
    const fb = out.slice(side).match(/\n[ \t]*<div class="mt-6 border-t[^"]*">\s*<p class="[^"]*">Facebook পেজ/);
    let ins = fb ? side + fb.index : out.indexOf('</aside>', side);
    if (ins === -1 || (fb === null && out.indexOf('</aside>', side) === -1)) throw new Error(`${a.slug}: no sidebar anchor`);
    if (!fb) ins = lineStart(out, ins) - 1;
    const prevLine = out.slice(0, ins).trimEnd().split('\n').pop().trim();
    const link = khamariSidebarLink().replace('class="mt-3 block', prevLine.startsWith('<a ') ? 'class="mt-3 block' : 'class="mt-5 block border-t border-[#184d32]/10 pt-5');
    out = `${out.slice(0, ins)}\n        ${SIDE_OPEN}${link}${SIDE_CLOSE}${out.slice(ins)}`;
  }
  if (out !== a.html) {
    await writeFile(join(PAGES, a.file), out);
    updated += 1;
  }
}
console.log(`Related-guides block written into ${updated} of ${articles.length} article(s).`);
