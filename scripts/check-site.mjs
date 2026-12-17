// Site convention checker. Run: npm run check
//
// Every rule here comes from AGENTS.md. The point is that adding article number
// 20, 30 or 50 stays safe without re-reading the conventions each time: this
// catches the mistakes we have actually made (a .html internal link, a page
// shipped without Open Graph tags, an em dash, a raw multi-MB image, a page
// missing from the sitemap) before they reach production.
import { readdir, readFile, stat } from 'node:fs/promises';
import { GALLERY_DIR, galleryOrder, hasGps, hasMetadata, loadManifest, manifestProblems } from './gallery-lib.mjs';
import { join, dirname, resolve, relative } from 'node:path';
import { product as PRODUCT, money } from './product.mjs';
import { evaluate, MARKER } from './calc.mjs';
import { parse as parseFaq } from './faq.mjs';
import { cssHash } from './css-version.mjs';
import { bareNumbers } from './link-contact.mjs';
import { NOINDEX_DISTRICTS } from './area-noindex.mjs';
const CSS_V = await cssHash();

const root = process.cwd();
// Published files live in dist/ (the built site). Repo tooling (scripts/*.json,
// wrangler.jsonc, the owner docs) stays at the repo root and is read from there.
const DIST = join(root, 'dist');
const site = 'https://silage.khamarvest.com';

// Trust rules from AGENTS.md. They apply to every word we publish, including
// llms.txt, which is the file AI assistants read and quote back to farmers: a
// promised profit figure there reaches people as ours just as surely as one in
// an article, and nothing on the page would show it to us.
const INVENTED_TESTIMONIAL = ['তারা বলেন', 'খামারিরা বলেন', 'সফল হয়েছেন'];
const PROMISED_EARNINGS = ['লাভ করুন', 'আয় করুন', 'গ্যারান্টি', 'মুনাফা নিশ্চিত', 'লাভ বাড়ান', 'লাভ তত', 'লাভ শুরু হবে'];

// Patterns a phrase list misses, from the 2026-09-29 brand review. Each one was
// live on the site. They run on every public page and on the Facebook posts,
// not only on articles: the homepage said "কেন শত শত খামারি..." for months
// because the trust rules skipped everything that was not an article.
const TRUST_PATTERNS = [
  [/(শত শত|হাজারো|হাজার হাজার|অসংখ্য)\s*খামারি|খামারি[^।<"]{0,40}(ভরসা রাখেন|আস্থা রাখেন)|ব্যবহারকারী[^।<"]{0,20}খামারি/, 'invented social proof (we hold no customer data or quotes). State the mechanism instead'],
  [/(খরচ|ব্যয়)[^।<"]{0,20}[০-৯0-9]+\s*%\s*(কম|সাশ্রয়)|cut your feed costs by \d+%|[০-৯]+\s*দিনে ডেলিভারি|ডেলিভারি পান [০-৯]/, 'percentage-savings or delivery-days promise; state the price, not an imagined saving or a date'],
  [/দ্রুত ডেলিভারি|[০-৯]+\s*ঘণ্টায়\s*(পৌঁছ|ডেলিভারি)|পরদিন ডেলিভারি/, 'promises a delivery speed. Dates are confirmed on the confirmation call'],
  [/(সবসময়|সব সময়)\s*সুস্থ|(গরু|গাভী) সুস্থ থাকে(?! না)|দুধ উৎপাদন বেশি হয়|হজমশক্তি বাড়ায়/, 'health or yield promise. Cite a source or describe the feed, not the outcome'],
  [/(পচার|পচন)[^।<"]{0,15}(কোনো সমস্যা নেই|ধরে না)|নষ্ট(ের| হওয়ার) ভয় নেই/, 'absolute no-spoilage claim; the guides themselves warn about punctures and rodents'],
  [/খামারভেস্ট[^।<"]{0,30}(সবচেয়ে (কার্যকর|নির্ভরযোগ্য|ভালো)|সেরা)|ভেজালমুক্ত নিশ্চয়তা/, 'unsupported superlative or guarantee about the brand'],
  [/তাজা (সবুজ )?খাবারের মতো(ই)? পুষ্টি/, 'nutrition equivalence we have no lab report for (see /about)'],
  // The price is the same all year. A real, permanent price cut may be shown
  // (see the price-history marker below); a "sale" or "stock is running out"
  // frame may not, because it tells the farmer the price is about to go back up.
  [/স্টক\s*(আপডেট|সংবাদ)/, 'public stock wording ('+'"স্টক আপডেট"/"স্টক সংবাদ"); write "সাইলেজ আপডেট"'],
  [/ছাড় চলছে|স্টক থাকতেই|স্টক শেষ হওয়ার আগে|স্টক নিয়ে(ও)? চিন্তা|অফার শেষ/, 'temporary-sale or false-urgency framing; the price is the same all year'],
];
// Warnings: an invented precision figure.
const TRUST_WARNINGS = [
  [/[০-৯]+\s*%\s*নির্ভুল/, 'precision figure ("X% নির্ভুল") with no source. Owner decision pending'],
];

// Every trust rule over one text. Comments are stripped: they are not published.
function trustProblems(text) {
  // A page may quote a banned claim in order to disown it (/about's "যে দাবিগুলো
  // আমরা করি না"). Wrap that in <!-- trust:quoted-start --> / <!-- trust:quoted-end -->.
  const t = text.replace(/<!-- trust:quoted-start -->[\s\S]*?<!-- trust:quoted-end -->/g, '').replace(/<!--[\s\S]*?-->/g, '').normalize('NFC');
  const out = [];
  for (const phrase of INVENTED_TESTIMONIAL) if (t.includes(phrase)) out.push(['err', `invented customer testimonial: "${phrase}". Use a real attributed quote or drop it`]);
  for (const m of t.matchAll(/[০-৯][০-৯,]*\s*টাকা\s*লাভ|লাভজনক একটি বিনিয়োগ|বছরে লাভ/g)) out.push(['err', `names a profit figure or endorses the investment: "${m[0]}". Link /tools/dudher-labh-calculator instead`]);
  for (const phrase of PROMISED_EARNINGS) if (t.includes(phrase)) out.push(['err', `promises earnings or gives a guarantee: "${phrase}"`]);
  if (/অর্ধেকের নিচে|অর্ধেক কমি/.test(t)) out.push(['err', 'unsupported savings claim (halving). State the price, not the saving']);
  for (const [re, msg] of TRUST_PATTERNS) { const m = t.match(re); if (m) out.push(['err', `${msg}: "${m[0]}"`]); }
  // "আগের দাম" is only true if product.json records an earlier price.
  if (/আগের দাম/.test(t) && !PRODUCT.previous) out.push(['err', 'shows an "আগের দাম" but scripts/product.json > history has no earlier price']);
  for (const [re, msg] of TRUST_WARNINGS) { const m = t.match(re); if (m) out.push(['warn', `${msg}: "${m[0]}"`]); }
  return out;
}

const errors = [];
const warnings = [];
const err = (file, msg) => errors.push(`${file}: ${msg}`);
const warn = (file, msg) => warnings.push(`${file}: ${msg}`);

// Files that are in the repo but not public pages (mirrors .assetsignore).
const NOT_PUBLIC = new Set(['blog/article-template.html', 'gmb-cover-photo.html']);
// Public but not article-style pages, so they skip the article-only rules.
// 404.html is served by Cloudflare for unknown paths: intentionally noindex,
// no canonical and absent from the sitemap, so it skips the SEO page rules and
// gets its own assertions at the bottom of this file instead.
// District pages (owner decision 2026-12-17, see scripts/area-noindex.mjs): the
// 14 in NOINDEX_DISTRICTS are noindex, follow with a self canonical (like
// /guide-book) and stay out of sitemap/llms/IndexNow; the rest are indexable.
// KNOWN_DISTRICTS is the explicit allow-list: owner rule, no NEW district pages
// until the kept ones have real local details, so a new slug fails the checker
// until someone adds it here on purpose.
const KNOWN_DISTRICTS = new Set(('bogura pabna sirajganj natore rangpur dinajpur mymensingh tangail dhaka gazipur kushtia jashore khulna satkhira cumilla noakhali chattogram coxsbazar rajshahi naogaon joypurhat gaibandha nilphamari kurigram lalmonirhat thakurgaon jamalpur kishoreganj brahmanbaria sylhet habiganj faridpur barishal chapainawabganj panchagarh sherpur netrokona manikganj jhenaidah chuadanga meherpur bagerhat').split(' '));
const areaSlug = (file) => file.match(/^area\/silage-(.+)\.html$/)?.[1];
const isNoindexArea = (file) => NOINDEX_DISTRICTS.includes(areaSlug(file));
const UTILITY = new Set(['guide-book.html', '404.html', 'form.html', 'courier.html', 'review.html']);
// Generated, checked as a page but not as an article.
const GENERATED = new Set(['blog/index.html']);

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(join(DIST, dir || '.'), { withFileTypes: true })) {
    if (['node_modules', '.git', '.wrangler', '.claude', 'img', 'js', 'scripts', 'css', 'fonts'].includes(entry.name)) continue;
    const rel = dir ? `${dir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...await walk(rel));
    else if (entry.name.endsWith('.html')) out.push(rel);
  }
  return out;
}

const exists = async (p) => { try { await stat(p); return true; } catch { return false; } };

// Does an extensionless site path resolve to a real file? Mirrors how
// Cloudflare Workers Assets serves the built site in dist/.
async function resolves(urlPath) {
  const clean = urlPath.split(/[?#]/)[0].replace(/\/$/, '') || '/';
  if (clean === '/') return exists(join(DIST, 'index.html'));
  const base = clean.replace(/^\//, '');
  return (await exists(join(DIST, `${base}.html`)))
    || (await exists(join(DIST, base, 'index.html')))
    || (await exists(join(DIST, base)));
}

const files = (await walk('')).filter((f) => !NOT_PUBLIC.has(f)).sort();
const articles = files.filter((f) => (f.startsWith('blog/') && !GENERATED.has(f)) || f === 'vutta-silage-prothombar-khawano-rules.html');
const canonicals = new Map();
const titles = new Map();
const descriptions = new Map();

for (const file of files) {
  const html = await readFile(join(DIST, file), 'utf8');
  const pick = (re) => html.match(re)?.[1]?.trim();
  const isArticle = articles.includes(file);
  const isUtility = UTILITY.has(file);

  // --- Rules that apply to every public page ---

  // Owner considers em/en dashes an AI tell. Plain hyphen for ranges.
  if (/[—–]/.test(html)) err(file, 'contains an em or en dash');
  // Markup that leaked into visible text. The homepage showed `🌽">` above the
  // header for a week after the data-URI favicon was removed with a regex that
  // stopped at the first `>` inside the SVG.
  if (/<\/(?:svg|script|style)>\s*">/.test(html) || /<\/script><text /.test(html)) err(file, 'stray markup leaked into visible text (leftover of a removed tag)');

  // A file mixing precomposed and decomposed Bengali stores the same word as two
  // different byte sequences, so find/replace silently edits only some of them.
  if (html.normalize('NFC') !== html) warn(file, 'Bengali text is not NFC-normalised, find/replace on it can miss occurrences');

  // Tailwind is compiled into /css/site.css and the fonts are self-hosted in
  // /fonts. The CDN script and Google Fonts each cost a rural phone seconds of
  // blank screen before any Bengali renders.
  if (/cdn\.tailwindcss\.com/.test(html)) err(file, 'loads Tailwind from the CDN, link /css/site.css instead (npm run build:css)');
  if (/fonts\.(googleapis|gstatic)\.com/.test(html)) err(file, 'loads Google Fonts remotely, fonts are self-hosted (see scripts/fetch-fonts.mjs)');
  if (/<script>\s*tailwind\.config/.test(html)) err(file, 'inline tailwind.config, the config lives in tailwind.config.cjs');

  // Every indexable page links to /gallery from its site header (the real-work
  // photos, and the only way /gallery gets internal links). The gallery itself
  // and the utility pages (404, form, courier, guide-book, review) are exempt.
  // The homepage has a top <nav> instead of a <header>.
  if (!isUtility && file !== 'gallery.html') {
    const bar = html.match(/<header\b[\s\S]*?<\/header>/)?.[0] ?? html.match(/<nav\b[\s\S]*?<\/nav>/)?.[0] ?? '';
    const n = (bar.match(/<a\s[^>]*href="\/gallery"/g) || []).length;
    if (n !== 1) err(file, `site header must link to /gallery exactly once (found ${n})`);
  }

  // Devanagari letters look close enough to Bengali to survive proofreading:
  // "टाका" sat in a published article until a price codemod walked past it.
  // U+0964 danda is shared punctuation and legitimately used everywhere.
  const deva_letters = html.match(/[\u0900-\u0963\u0966-\u097F]+/g);
  if (deva_letters) err(file, `Devanagari letters instead of Bengali: ${[...new Set(deva_letters)].join(' ')}`);

  // Bengali digits are ০-৯. Devanagari ०-९ look similar and have slipped in before.
  const deva = html.match(/[०-९]+/g);
  if (deva) err(file, `Devanagari digits instead of Bengali: ${[...new Set(deva)].join(' ')}`);

  // Internal links must be extensionless and must resolve. Relative hrefs are
  // checked too: index.html links to "blog/" and "corn-silage-bangladesh"
  // without a leading slash, and a typo there would 404 silently.
  for (const m of html.matchAll(/(?:href|src)="([^"#?]*)"/g)) {
    let target = m[1];
    if (!target || /^(https?:|data:|mailto:|tel:|#|\/\/)/.test(target)) continue;
    if (target.includes("' +") || target.includes('${')) continue; // built in JS at runtime
    if (!target.startsWith('/')) {
      const dir = dirname(file) === '.' ? '' : `${dirname(file)}/`;
      target = `/${relative(root, resolve(root, dir, target)).replace(/\\/g, '/')}`;
    }
    if (/^\/(img|js|css|fonts)\//.test(target)) {
      if (!await exists(join(DIST, target.slice(1)))) err(file, `missing asset ${target}`);
      continue;
    }
    if (target.endsWith('.html')) err(file, `internal link uses .html: ${target}`);
    else if (!await resolves(target)) err(file, `internal link does not resolve: ${target}`);
  }

  // Responsive sources must resolve. A typo in a srcset fails silently: the
  // browser quietly falls back to the full-size <img src>, so the page still
  // looks right while every visitor pays for the large file.
  for (const m of html.matchAll(/srcset="([^"]+)"/g)) {
    for (const candidate of m[1].split(',')) {
      const url = candidate.trim().split(/\s+/)[0];
      if (!url || url.startsWith('http') || url.startsWith('data:')) continue;
      const abs = url.startsWith('/') ? join(DIST, url.slice(1)) : resolve(DIST, dirname(file), url);
      if (!await exists(abs)) err(file, `srcset references a missing file: ${url}`);
    }
  }
  // Same for CSS image-set()/url() backgrounds pointing into img/.
  for (const m of html.matchAll(/url\((["']?)((?:\.\.\/)*img\/[^"')]+)\1\)/g)) {
    const url = m[2];
    const abs = url.startsWith('/') ? join(DIST, url.slice(1)) : resolve(DIST, dirname(file), url);
    if (!await exists(abs)) err(file, `CSS background references a missing image: ${url}`);
  }

  // Images must be the optimized copies, and must exist.
  for (const m of html.matchAll(/<img\b[^>]*>/g)) {
    const tag = m[0];
    const src = tag.match(/src="([^"]+)"/)?.[1];
    if (!src) { err(file, 'img tag without src'); continue; }
    if (/IMG_\d+\.JPG\.jpeg/i.test(src)) err(file, `uses a raw multi-MB image: ${src}`);
    if (src.startsWith('http')) continue;
    const abs = src.startsWith('/') ? join(DIST, src.slice(1)) : resolve(DIST, dirname(file), src);
    if (!await exists(abs)) err(file, `image not found: ${src}`);
    if (!/width=/.test(tag) || !/height=/.test(tag)) warn(file, `img without width/height (layout shift): ${src}`);
  }

  if (isUtility) continue;

  if (!/<link rel="stylesheet" href="\/css\/site\.css\?v=[0-9a-f]{8}">/.test(html)) err(file, 'missing /css/site.css?v=<hash> stylesheet (npm run build:css)');
  else if (!html.includes(`/css/site.css?v=${CSS_V}"`)) err(file, `stylesheet version is stale, css/site.css is now ?v=${CSS_V} (npm run build:css)`);
  if (!/<link rel="preload" href="\/fonts\/[^"]+\.woff2" as="font" type="font\/woff2" crossorigin(?:="")?>/.test(html)) warn(file, 'no font preload, first Bengali paint will be late');

  // --- SEO rules for real pages ---

  const title = pick(/<title>([\s\S]*?)<\/title>/i);
  if (!title) err(file, 'no <title>');
  else {
    const isEnglish = /<html lang="en"/.test(html);
    const ok = isEnglish ? /\|\s*Khamarvest/.test(title) : /\|\s*খামারভেস্ট/.test(title);
    if (!ok) err(file, `title does not end with | ${isEnglish ? 'Khamarvest Silage' : 'খামারভেস্ট'}`);
    // Google truncates a title around 55-60 characters and Bengali glyphs are
    // wider than Latin, so anything past that is written for nobody. The
    // homepage was 91 characters, 40 of which never rendered.
    const visible = title.split('|')[0].trim();
    if (visible.length > 60) err(file, `title's visible span is ${visible.length} chars and will be cut off in search results`);
    if (titles.has(title)) err(file, `duplicate <title>, same as ${titles.get(title)}`);
    titles.set(title, file);
  }

  const desc = pick(/<meta name="description" content="([\s\S]*?)"/i);
  if (!desc) err(file, 'no meta description');
  else {
    if (desc.length < 70 || desc.length > 320) warn(file, `meta description is ${desc.length} chars`);
    if (descriptions.has(desc)) err(file, `duplicate meta description, same as ${descriptions.get(desc)}`);
    descriptions.set(desc, file);
  }

  const robots = pick(/<meta name="robots" content="([^"]*)"/i);
  if (!robots) err(file, 'no meta robots');
  else if (areaSlug(file) !== undefined && isNoindexArea(file)) {
    if (!/noindex/i.test(robots) || !/follow/i.test(robots) || /nofollow/i.test(robots)) err(file, `district is in NOINDEX_DISTRICTS, so robots must be "noindex, follow" (got "${robots}")`);
  } else if (/noindex/i.test(robots)) err(file, 'still set to noindex');

  const canonical = pick(/<link rel="canonical" href="([^"]*)"/i);
  if (!canonical) err(file, 'no canonical');
  else {
    if (canonical.endsWith('.html')) err(file, 'canonical uses .html (it 307-redirects)');
    if (!canonical.startsWith(site)) err(file, `canonical is not on ${site}`);
    const expected = file === 'index.html' ? `${site}/`
      : file.endsWith('/index.html') ? `${site}/${file.replace(/index\.html$/, '')}`
      : `${site}/${file.replace(/\.html$/, '')}`;
    if (canonical !== expected) err(file, `canonical should be ${expected}, found ${canonical}`);
    if (canonicals.has(canonical)) err(file, `duplicate canonical, also in ${canonicals.get(canonical)}`);
    canonicals.set(canonical, file);
  }

  // Open Graph: without these, Facebook and WhatsApp shares render bare.
  for (const prop of ['og:title', 'og:description', 'og:image', 'og:url']) {
    if (!new RegExp(`property="${prop}"`).test(html)) err(file, `missing ${prop}`);
  }
  const ogUrl = pick(/property="og:url" content="([^"]*)"/);
  if (ogUrl && canonical && ogUrl !== canonical) err(file, 'og:url does not match canonical');
  const ogImg = pick(/property="og:image" content="([^"]*)"/);
  if (ogImg) {
    if (!ogImg.startsWith('http')) err(file, 'og:image must be an absolute URL');
    else if (!await exists(join(DIST, new URL(ogImg).pathname.slice(1)))) err(file, `og:image file missing: ${ogImg}`);
  }

  // Structured data must parse, or Google silently drops the rich result.
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      const data = JSON.parse(m[1]);
      const nodes = data['@graph'] || [data];
      const article = nodes.find((n) => n['@type'] === 'Article');
      if (article) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(article.datePublished || '')) err(file, 'Article datePublished missing or malformed');
        if (article.dateModified) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(article.dateModified)) err(file, 'Article dateModified malformed');
          else if (article.datePublished && article.dateModified < article.datePublished) err(file, 'dateModified is earlier than datePublished');
        }
        if (article.mainEntityOfPage && canonical && article.mainEntityOfPage !== canonical) err(file, 'JSON-LD mainEntityOfPage does not match canonical');
        if (article.publisher?.name !== 'খামারভেস্ট (Khamarvest)') err(file, 'Article publisher should be "খামারভেস্ট (Khamarvest)"');
        // Authorship rule (AGENTS.md > Ranking...): the brand owns the page, but
        // product and buying guides may carry a real person. A Person author only
        // counts if it points at the on-site author page and is corroborated by
        // the personal site; otherwise it is a name with nothing behind it.
        const byline = article.author || {};
        const orgAuthor = byline.name === 'খামারভেস্ট (Khamarvest)';
        const personAuthor = byline['@type'] === 'Person' && byline.name === 'Meer Estiyak'
          && byline.url === `${site}/author/meer-estiyak`
          && [].concat(byline.sameAs || []).some((u) => /mmestiyak\.com/.test(u));
        if (!orgAuthor && !personAuthor) err(file, 'Article author must be the Organization, or Meer Estiyak as a Person with url /author/meer-estiyak and sameAs mmestiyak.com');
      }
      if (file === 'index.html') {
        const product = nodes.find((n) => n['@type'] === 'Product');
        const offers = [].concat(product?.offers || []);
        if (!product) err(file, 'homepage has no Product schema');
        else if (!offers.length || offers.some((o) => o.priceCurrency !== 'BDT' || !o.price)) err(file, 'homepage Product needs Offer(s) with price and priceCurrency BDT');
        const biz = nodes.find((n) => n['@type'] === 'LocalBusiness' || n['@type'] === 'Organization');
        const sameAs = [].concat(biz?.sameAs || []);
        if (!sameAs.some((u) => /facebook\.com/.test(u)) || !sameAs.some((u) => /youtube\.com/.test(u))) err(file, 'homepage LocalBusiness.sameAs must link the Facebook page and YouTube channel');
        // Country-only is what we had, and it is close to no location signal at
        // all for Google local results or for an AI asked about nearby suppliers.
        if (!biz?.address?.addressLocality) err(file, 'homepage LocalBusiness.address needs addressLocality (see AGENTS.md > production base)');
      }
    } catch (e) {
      err(file, `invalid JSON-LD: ${e.message}`);
    }
  }

  // --- Trust rules (AGENTS.md: never invent results, customer stories or promises) ---
  // Every public page, not only articles.
  for (const [level, msg] of trustProblems(html)) (level === 'err' ? err : warn)(file, msg);

  if (!isArticle) continue;

  // --- Article-only rules ---

  // Brand in the body is what makes search engines and AI assistants cite us.
  const body = (html.split(/<article[^>]*>/)[1] || '').split('</article>')[0];
  const brandInBody = (body.match(/খামারভেস্ট/g) || []).length;
  if (brandInBody < 2) err(file, `brand appears ${brandInBody}x in the article body, needs at least 2`);

  if (!/<script src="\/js\/ga\.js"/.test(html)) err(file, 'missing /js/ga.js, clicks will not be tracked');
  // Every article ends with a generated "সম্পর্কিত গাইড" block. Without it an
  // article is a dead end for the reader and a leaf for the crawler.
  if (!html.includes('<!-- related-guides:start -->')) err(file, 'no related-guides block, run npm run build:related');
  if (!/"@type"\s*:\s*"FAQPage"/.test(html)) warn(file, 'no FAQPage schema (AI assistants pull answers from it)');
  if (!/"@type"\s*:\s*"BreadcrumbList"/.test(html)) warn(file, 'no BreadcrumbList schema');

  // --- Ranking rules (AGENTS.md > Ranking, retention and the monthly rhythm) ---
  // A guide must answer before it explains: two to four sentences with the
  // number, the condition and the caveat, before the first numbered section.
  // That block is what AI assistants quote, and ai_referral is now ~15% of
  // users. New articles fail without it; the older ones are nudged until they
  // are refreshed, so the rule cannot silently rot.
  if (!/এক কথায় উত্তর|সংক্ষেপে উত্তর/.test(body)) {
    const published = (html.match(/"datePublished"\s*:\s*"([^"]+)"/) || [])[1] || '';
    if (published >= '2026-11-07') err(file, 'new article has no direct answer block (এক কথায় উত্তর)');
    else warn(file, 'no direct answer block (এক কথায় উত্তর), add one when this guide is next refreshed');
  }
  // A claim without a source is the one thing a competitor can copy faster than
  // the claim itself. Every article carries at least one external source link.
  if (!/href="https?:\/\/(?!silage\.khamarvest\.com)/.test(body)) err(file, 'article has no external source link (তথ্যসূত্র)');
}

// --- Facebook posts (scripts/social-posts.json) ---
// They reach more farmers than the site does, so the same trust rules apply.
{
  const posts = await readFile(join(root, 'scripts/social-posts.json'), 'utf8');
  const strings = [];
  (function collect(v) { if (typeof v === 'string') strings.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(collect); })(JSON.parse(posts));
  for (const [level, msg] of trustProblems(strings.join('\n'))) (level === 'err' ? errors.push(`scripts/social-posts.json: ${msg}`) : warn('scripts/social-posts.json', msg));
}

// --- Sitemap and llms.txt coverage ---
const sitemap = await readFile(join(DIST, 'sitemap.xml'), 'utf8');
const sitemapUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
for (const url of sitemapUrls) {
  if (!await resolves(new URL(url).pathname)) errors.push(`sitemap.xml: lists a URL that does not resolve: ${url}`);
}
for (const [canonical, file] of canonicals) {
  if (GENERATED.has(file)) continue;
  if (isNoindexArea(file)) continue; // checked below: must be ABSENT
  if (!sitemapUrls.includes(canonical)) errors.push(`sitemap.xml: missing ${canonical} (${file}). Run npm run build:blog`);
}

// llms.txt is the short index (one line per page) that assistants fetch first;
// llms-full.txt carries the per-guide summaries. The trust, dash and digit rules
// apply to both, because both are quoted verbatim.
const LLMS_FILES = ['llms.txt', 'llms-full.txt'];
// The owner's paste-in copy for GBP, Facebook and directories. Not served, but
// once pasted it is what assistants quote, and until 2026-10-01 it still said
// 10 tk, "দ্রুত ডেলিভারি" and "খরচ ৩০% কমান" with nothing checking it.
const COPY_DOCS = ['BUSINESS_DESCRIPTIONS.md', 'DISTRIBUTION.md', 'GMB_SETUP.md'];
for (const name of COPY_DOCS) {
  const text = await readFile(join(root, name), 'utf8');
  for (const [level, msg] of trustProblems(text)) (level === 'err' ? errors.push(`${name}: ${msg}`) : warn(name, msg));
  if (name === 'BUSINESS_DESCRIPTIONS.md' && /[—–]/.test(text)) errors.push(`${name}: contains an em or en dash; this copy is pasted onto public profiles`);
}
const llmsText = {};
for (const name of LLMS_FILES) {
  if (!await exists(join(DIST, name))) { errors.push(`${name}: missing`); llmsText[name] = ''; continue; }
  llmsText[name] = await readFile(join(DIST, name), 'utf8');
}
const llms = llmsText['llms.txt'];
const llmsFull = llmsText['llms-full.txt'];

// District indexation split (owner 2026-12-17): the 14 noindexed districts are absent
// from sitemap and llms files, the others are indexable and in the sitemap, and the
// set of district pages is closed (no new ones until the kept ones get real details).
{
  const areaFiles = files.filter((f) => areaSlug(f) !== undefined);
  for (const f of areaFiles) {
    const slug = areaSlug(f);
    if (!KNOWN_DISTRICTS.has(slug)) errors.push(`${f}: new district page. Owner rule: no new district pages until the kept ones have real local details (see AGENTS.md). Add "${slug}" to KNOWN_DISTRICTS in scripts/check-site.mjs only with the owner's go-ahead`);
  }
  for (const slug of KNOWN_DISTRICTS) if (!areaFiles.includes(`area/silage-${slug}.html`)) errors.push(`area/silage-${slug}.html: known district page is missing`);
  for (const slug of NOINDEX_DISTRICTS) if (!KNOWN_DISTRICTS.has(slug)) errors.push(`NOINDEX_DISTRICTS: "${slug}" is not a known district`);
  if (NOINDEX_DISTRICTS.length !== 14) errors.push(`NOINDEX_DISTRICTS has ${NOINDEX_DISTRICTS.length} slugs, the 2026-12-17 owner decision is 14`);
  for (const f of areaFiles) {
    const slug = areaSlug(f);
    const url = `${site}/area/silage-${slug}`;
    const mapped = sitemapUrls.includes(url);
    if (NOINDEX_DISTRICTS.includes(slug)) {
      if (mapped) errors.push(`sitemap.xml: lists noindexed district ${url}`);
      for (const [name, text] of Object.entries(llmsText)) if (new RegExp(`area/silage-${slug}(?![\\w-])`).test(text) || new RegExp(`slug:[^\\n]*\\b${slug}\\b`).test(text)) errors.push(`${name}: lists noindexed district ${slug}`);
    } else {
      if (!mapped) errors.push(`sitemap.xml: missing indexable district ${url}`);
      if (/noindex/i.test(await readFile(join(DIST, f), 'utf8').then((h) => h.match(/<meta name="robots" content="([^"]*)"/i)?.[1] || ''))) errors.push(`${f}: indexable district is noindex (remove it from NOINDEX_DISTRICTS or fix the page)`);
    }
  }
}

for (const [name, text] of Object.entries(llmsText)) {
  if (/[—–]/.test(text)) errors.push(`${name}: contains an em or en dash`);
  for (const phrase of PROMISED_EARNINGS) {
    if (text.includes(phrase)) errors.push(`${name}: promises earnings or gives a guarantee: "${phrase}". Assistants quote this file verbatim`);
  }
  for (const phrase of INVENTED_TESTIMONIAL) {
    if (text.includes(phrase)) errors.push(`${name}: invented customer testimonial: "${phrase}"`);
  }
  const deva = text.match(/[०-९]+/g);
  if (deva) errors.push(`${name}: Devanagari digits instead of Bengali: ${[...new Set(deva)].join(' ')}`);
  // Every site URL it hands an assistant must exist and be extensionless.
  for (const m of text.matchAll(/https:\/\/silage\.khamarvest\.com(\/[\w\/.#-]*)?(?![\w\/.#<-])/g)) {
    const path = m[1] || '/';
    if (/\.html(#|$)/.test(path)) errors.push(`${name}: .html URL ${m[0]}, use the extensionless form`);
    else if (!await resolves(path)) errors.push(`${name}: URL does not resolve: ${m[0]}`);
  }
}
// Many assistants truncate a long llms.txt, and it had grown to 58 KB. Keep it
// an index: one line per page, summaries go in llms-full.txt.
const llmsBytes = Buffer.byteLength(llms, 'utf8');
if (llmsBytes > 16 * 1024) errors.push(`llms.txt: ${(llmsBytes / 1024).toFixed(1)} KB, keep it under 16 KB (one line per page; move summaries to llms-full.txt)`);
if (!llms.includes(`${site}/llms-full.txt`)) errors.push('llms.txt: does not point to llms-full.txt');
for (const file of articles) {
  const slug = file.replace(/\.html$/, '');
  if (!llms.includes(slug)) warnings.push(`llms.txt: does not list ${slug}, AI assistants will not see it`);
  if (!llmsFull.includes(slug)) warnings.push(`llms-full.txt: has no summary of ${slug}`);
}

// --- Recovery page ---
// Cloudflare serves this for every unknown path (wrangler.jsonc >
// assets.not_found_handling). A 404 that dead-ends loses the visitor and wastes
// the crawl, so it must stay noindex, styled, and full of ways back in.
{
  const html = await readFile(join(DIST, '404.html'), 'utf8');
  if (!/<meta name="robots" content="noindex/i.test(html)) errors.push('404.html: must be noindex, it is not a real page');
  if (!/<link rel="stylesheet" href="\/css\/site\.css\?v=[0-9a-f]{8}">/.test(html)) errors.push('404.html: missing /css/site.css');
  const links = new Set([...html.matchAll(/href="(\/[^"]*)"/g)].map((m) => m[1]));
  for (const must of ['/', '/blog/', '/tools/', '/area/']) {
    if (!links.has(must)) errors.push(`404.html: no way back to ${must}`);
  }
  const wrangler = await readFile(join(root, 'wrangler.jsonc'), 'utf8');
  if (!/"not_found_handling"\s*:\s*"404-page"/.test(wrangler)) errors.push('wrangler.jsonc: assets.not_found_handling must be "404-page" or 404.html is never served');
}

// --- /courier: orders must reach the lead pipeline ---
{
  const cf = await readFile(join(DIST, 'js/courier-form.js'), 'utf8');
  if (!/saveLead\(/.test(cf) || !cf.includes("'courier_order'")) errors.push("js/courier-form.js: must call saveLead with form_type 'courier_order'");
  if (!cf.includes('courier_whatsapp')) errors.push('js/courier-form.js: missing the WhatsApp fallback (courier_whatsapp)');
}

// --- /form (WhatsApp auto-reply landing page) ---
// Noindex utility page, never in sitemap/feed/llms. Phone is the one required field.
{
  const html = await readFile(join(DIST, 'form.html'), 'utf8');
  if (!/<meta name="robots" content="noindex/i.test(html)) errors.push('form.html: must be noindex, it is a WhatsApp landing page');
  if (/rel="canonical"/.test(html)) errors.push('form.html: must not carry a canonical');
  const form = html.match(/<form[^>]*data-call-form[^>]*>[\s\S]*?<\/form>/)?.[0] || '';
  if (!form) errors.push('form.html: missing form[data-call-form]');
  else if (!/<input[^>]*name="phone"[^>]*required|<input[^>]*required[^>]*name="phone"/.test(form)) errors.push('form.html: phone field must be required');
  const leads = await readFile(join(DIST, 'js/leads.js'), 'utf8');
  if (!leads.includes('data-call-form')) errors.push('js/leads.js: no handler for form[data-call-form]');
  for (const f of ['sitemap.xml', 'feed.xml', 'llms.txt', 'llms-full.txt']) {
    if (/khamarvest\.com\/form(?![\w-])/.test(await readFile(join(DIST, f), 'utf8'))) errors.push(`${f}: /form must stay out of it (noindex utility page)`);
  }
}

// --- /courier (Sundarban Courier order form, design-first) ---
// Same status as /form: noindex utility page, never in sitemap/feed/llms.
{
  const html = await readFile(join(DIST, 'courier.html'), 'utf8');
  if (!/<meta name="robots" content="noindex/i.test(html)) errors.push('courier.html: must be noindex');
  if (/rel="canonical"/.test(html)) errors.push('courier.html: must not carry a canonical');
  const form = html.match(/<form[^>]*data-courier-form[^>]*>[\s\S]*?<\/form>/)?.[0] || '';
  if (!form) errors.push('courier.html: missing form[data-courier-form]');
  else if (!/<input[^>]*name="phone"[^>]*required/.test(form) || !/<input[^>]*name="office"[^>]*required/.test(form)) errors.push('courier.html: phone and office fields must be required');
  { const mp = JSON.parse(await readFile(join(root, 'scripts/site.json'), 'utf8')).mobilePayment; if (!mp || !html.includes(mp)) errors.push('courier.html: must show site.json > mobilePayment'); }
  if (!/<span data-bag-price(?:="")?><!--=courierBag-->/.test(html)) errors.push('courier.html: bag price must come from span[data-bag-price] with the <!--=courierBag--> marker');
  for (const f of ['sitemap.xml', 'feed.xml', 'llms.txt', 'llms-full.txt']) {
    if (/khamarvest\.com\/courier(?![\w-])/.test(await readFile(join(DIST, f), 'utf8'))) errors.push(`${f}: /courier must stay out of it (noindex utility page)`);
  }
}

// --- /review (private review collection page) + approved reviews on /about ---
// Noindex utility page, never in sitemap/feed/llms. Consent is required, there is no rating-based
// gating of the Google link, and the public data file may not carry phone numbers.
{
  // The /review page was deliberately left out of the cutover (MIGRATION_NOTES.md). Its page checks run
  // only if review.html exists in the build; the reviews.json and /about checks below always run.
  const reviewPage = await readFile(join(DIST, 'review.html'), 'utf8').catch(() => null);
  if (reviewPage !== null) {
  const html = reviewPage;
  if (!/<meta name="robots" content="noindex/i.test(html)) errors.push('review.html: must be noindex, it is a private page sent by link');
  if (/rel="canonical"/.test(html)) errors.push('review.html: must not carry a canonical');
  const form = html.match(/<form[^>]*data-review-form[^>]*>[\s\S]*?<\/form>/)?.[0] || '';
  if (!form) errors.push('review.html: missing form[data-review-form]');
  else {
    if (!/<input[^>]*name="consent"[^>]*required/.test(form) || !/name="consent"[\s\S]{0,400}অনুমতি/.test(form)) errors.push('review.html: the consent checkbox must exist and be required');
    if (!/<input[^>]*name="name"[^>]*required/.test(form)) errors.push('review.html: name must be required');
    if (!/<input[^>]*name="stars"/.test(form)) errors.push('review.html: missing the star rating');
  }
  if (!/<a[^>]*data-google[^>]*href="https:\/\/g\.page\/r\/CTcyrzI134fVEAI\/review"/.test(html) && !/<a[^>]*href="https:\/\/g\.page\/r\/CTcyrzI134fVEAI\/review"[^>]*data-google/.test(html)) errors.push('review.html: missing the Google review link');
  const rf = await readFile(join(DIST, 'js/review-form.js'), 'utf8');
  if (!/saveLead\(/.test(rf) || !rf.includes("'review'")) errors.push("js/review-form.js: must call saveLead with form_type 'review'");
  if (/stars\(\)\s*[<>]=?\s*[0-9]|google/i.test(rf.replace(/\/\/.*$/gm, ''))) errors.push('js/review-form.js: the Google review link must not depend on the rating (Google forbids review gating)');
  for (const f of ['sitemap.xml', 'feed.xml', 'llms.txt', 'llms-full.txt']) {
    if (/khamarvest\.com\/review(?![\w-])/.test(await readFile(join(DIST, f), 'utf8'))) errors.push(`${f}: /review must stay out of it (noindex utility page)`);
  }
  }
  let rv = null;
  try { rv = JSON.parse(await readFile(join(root, 'scripts/reviews.json'), 'utf8')); } catch (e) { errors.push('scripts/reviews.json: missing or invalid JSON (use [] when there are no approved reviews)'); }
  if (rv) {
    if (!Array.isArray(rv)) errors.push('scripts/reviews.json: must be an array');
    else {
      const allowed = new Set(['name', 'district', 'upazila', 'stars', 'comment', 'date']);
      for (const r of rv) {
        for (const k of Object.keys(r)) if (!allowed.has(k)) errors.push(`scripts/reviews.json: field "${k}" is not allowed (phone numbers and other private fields must never be stored here)`);
        if (!Number.isInteger(r.stars) || r.stars < 1 || r.stars > 5) errors.push(`scripts/reviews.json: bad stars for "${r.name}"`);
        if (/(?<!\d)(?:\+?88)?01[3-9][\d\s-]{8,10}(?!\d)/.test(JSON.stringify(r))) errors.push(`scripts/reviews.json: a phone number is inside the review by "${r.name}"`);
      }
      const about = await readFile(join(DIST, 'about.html'), 'utf8');
      const has = about.includes('<!-- reviews:start -->');
      if (rv.length && !has) errors.push('about.html: approved reviews exist but the reviews block is missing. Run npm run build:trust');
      if (!rv.length && has) errors.push('about.html: reviews block present although scripts/reviews.json is empty. Run npm run build:trust');
      if (/"(aggregateRating|Review)"|\bAggregateRating\b/.test(about) && !rv.length) errors.push('about.html: review structured data with no approved reviews');
    }
  }
}

// --- RSS feed ---
// An always-current feed is a machine-readable "what changed" endpoint for
// aggregators and AI crawlers, and one discovery path that does not wait on
// Google. It is generated by npm run build:blog, so a stale feed means the
// build was skipped.
{
  const feed = await readFile(join(DIST, 'feed.xml'), 'utf8');
  if (/[—–]/.test(feed)) errors.push('feed.xml: contains an em or en dash');
  const items = [...feed.matchAll(/<link>([^<]+)<\/link>/g)].map((m) => m[1]).filter((u) => u !== `${site}/blog/`);
  if (items.length < 10) errors.push(`feed.xml: only ${items.length} items, run npm run build:blog`);
  for (const url of items) {
    if (!await resolves(new URL(url).pathname)) errors.push(`feed.xml: item does not resolve: ${url}`);
    if (!sitemapUrls.includes(url)) errors.push(`feed.xml: ${url} is not in sitemap.xml, run npm run build:blog`);
  }
  for (const f of ['index.html', 'blog/index.html']) {
    if (!/rel="alternate" type="application\/rss\+xml"/.test(await readFile(join(DIST, f), 'utf8'))) errors.push(`${f}: no <link rel="alternate"> to /feed.xml, nothing can discover the feed`);
  }
}

// --- Sitemap freshness signals ---
// Stamping every URL with today's date teaches crawlers the field is noise and
// they stop using it to prioritise recrawls. Dates come from each article's
// dateModified and from git for everything else.
{
  const stamps = [...sitemap.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]);
  if (new Set(stamps).size < 2) errors.push('sitemap.xml: every lastmod is the same date, which crawlers treat as noise (see scripts/generate-blog-index.mjs)');
  // No single date may cover more than a quarter of the URLs. A git-history
  // lastmod collapsed to the tip commit date for 58 of 114 URLs after the Astro
  // migration; this catches that class of regression.
  // /area/ pages are excluded from the count: one generator edit legitimately
  // re-dates all 41 at once (a third of the sitemap on its own).
  const dated = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g)].filter((m) => !new URL(m[1]).pathname.startsWith('/area/')).map((m) => m[2]);
  const byDate = new Map();
  for (const stamp of dated) byDate.set(stamp, (byDate.get(stamp) || 0) + 1);
  for (const [stamp, n] of byDate) {
    if (n / dated.length > 0.25) errors.push(`sitemap.xml: ${n} of ${dated.length} non-area URLs share lastmod ${stamp} (over 25%), the date is not truthful. See scripts/lastmod.mjs`);
  }
  // Bangladesh is UTC+6, so for six hours a day the owner's date is a day ahead
  // of UTC. Allow that one-day skew; anything beyond it is a real typo.
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  for (const stamp of stamps) {
    if (stamp > tomorrow) errors.push(`sitemap.xml: lastmod is more than a day in the future: ${stamp}`);
  }
}

// --- Price consistency ---
// The price is written in ~400 places across ~80 files. A change that lands in
// most of them but not all is the worst outcome available: a farmer reads one
// price and is charged another. scripts/product.json is the source of truth,
// `npm run set-price` does the rewrite, and this makes a partial change
// impossible to ship.
{
  const product = JSON.parse(await readFile(join(root, 'scripts/product.json'), 'utf8'));
  const bn = (n) => Number(n).toLocaleString('en-US').replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[+d]);

  // 1. The offers Google reads must match the source of truth.
  const home = await readFile(join(DIST, 'index.html'), 'utf8');
  // The homepage is the strongest page; every district page must be one click
  // from it. The chips are written by build:areas, so a miss means a stale build.
  for (const f of await readdir(join(DIST, 'area'))) {
    const m = f.match(/^(silage-[a-z]+)\.html$/);
    if (m && !home.includes(`href="/area/${m[1]}"`)) errors.push(`index.html: no link to /area/${m[1]} (run npm run build:areas)`);
  }
  // Compared as numbers: the schema writes a non-whole price as "8.50".
  const schemaPrices = [...home.matchAll(/"price":\s*"([\d.]+)"/g)].map((m) => Number(m[1]));
  for (const [label, value] of [['per kg', product.pricePerKg], ['per bag', product.bagPrice]]) {
    if (!schemaPrices.includes(value)) {
      errors.push(`index.html: Product schema has no ${label} offer of ${value}, but scripts/product.json says it should`);
    }
  }
  if (!home.includes(`"priceValidUntil": "${product.priceValidUntil}"`)) {
    errors.push(`index.html: priceValidUntil does not match scripts/product.json (${product.priceValidUntil})`);
  }
  // validFrom is the day the current price took effect (Merchant listings
  // asks for it). It must be the latest date in product.json > history, which
  // set-price keeps in step.
  const priceFrom = product.history.at(-1).from;
  if (!home.includes(`"validFrom": "${priceFrom}"`)) {
    errors.push(`index.html: offers have no validFrom of ${priceFrom} (the latest date in scripts/product.json > history)`);
  }
  for (const file of files) {
    const html = await readFile(join(DIST, file), 'utf8');
    for (const m of html.matchAll(/"validFrom":\s*"([^"]*)"/g)) {
      if (m[1] !== priceFrom) errors.push(`${file}: validFrom ${m[1]} does not match the current price's start date ${priceFrom}`);
    }
  }

  // The homepage calculator prices by the bag. It kept 500 through the
  // 2026-09-30 change to 425, because set-price did not know the constant.
  for (const m of home.matchAll(/PRICE_PER_BAG\s*=\s*(\d+)/g)) {
    if (Number(m[1]) !== product.bagPrice) errors.push(`index.html: homepage calculator uses ${m[1]} tk/bag but the price is ${product.bagPrice}`);
  }

  // 2. Calculators must charge what the pages advertise.
  for (const file of files.filter((f) => f.startsWith('tools/'))) {
    const html = await readFile(join(DIST, file), 'utf8');
    for (const m of html.matchAll(/(?:SILAGE_PRICE|PRICE)\s*=\s*(\d+(?:\.\d+)?)/g)) {
      if (Number(m[1]) !== product.pricePerKg) {
        errors.push(`${file}: calculator uses ${m[1]} tk/kg but the price is ${product.pricePerKg}`);
      }
    }
  }

  // 3. llms.txt and llms-full.txt are what assistants quote, so they must not lag the site.
  for (const [name, text] of Object.entries(llmsText)) {
    if (!text.includes(`${money(product.pricePerKg)} টাকা`)) {
      errors.push(`${name}: does not state the current price of ${money(product.pricePerKg)} টাকা`);
    }
  }

  // 3b. The homepage LocalBusiness priceRange follows the price too.
  {
    const range = (await readFile(join(DIST, 'index.html'), 'utf8')).match(/"priceRange":\s*"([^"]*)"/)?.[1];
    const want = `৳${product.pricePerKg.toFixed(product.pricePerKg % 1 ? 2 : 0)}-${product.bagPrice}`;
    if (range !== want) errors.push(`index.html: LocalBusiness priceRange is "${range}", expected "${want}". npm run set-price rewrites it`);
  }

  // 4. No page may still show a price we have moved away from.
  const superseded = product.history
    .filter((h) => h.pricePerKg !== product.pricePerKg || h.bagPrice !== product.bagPrice);
  for (const old of superseded) {
    const oK = bn(old.pricePerKg);
    const oB = bn(old.bagPrice);
    const patterns = [
      new RegExp(`${oK} টাকা কেজি`),
      new RegExp(`${oK} টাকা/কেজি`),
      new RegExp(`কেজি(?:<[^>]*>|\\s)*${oK} টাকা`),
      // A bag price only in bag context, and not a transport figure in between:
      // "২০ বস্তা ... পরিবহন ২,০০০ ÷ ৪ = ৫০০ টাকা" is a share, not a price.
      new RegExp(`বস্তা(?:(?!পরিবহন)[^।"]){0,60}?(?<![০-৯,])${oB} টাকা`),
      // English wording, on corn-silage-bangladesh and in the llms files.
      new RegExp(`BDT ${old.pricePerKg}(?:/kg| per kg)`),
      new RegExp(`BDT ${old.bagPrice}(?![\\d,])`),
    ];
    for (const file of [...files, ...LLMS_FILES, ...COPY_DOCS]) {
      // A page may state the old price as history ("আগে ১২ টাকা ছিল, এখন ১০"),
      // wrapped in <!-- price-history:start --> / <!-- price-history:end -->.
      // Published files (pages, llms) are in dist; the paste-in docs are repo files.
      const src = COPY_DOCS.includes(file) ? join(root, file) : join(DIST, file);
      const html = (await readFile(src, 'utf8')).replace(/<!-- price-history:start -->[\s\S]*?<!-- price-history:end -->/g, '');
      if (patterns.some((re) => re.test(html))) {
        err(file, `still shows the superseded price (${old.pricePerKg}/kg, ${old.bagPrice}/bag). Run npm run set-price, then fix whatever it reports as needing a human`);
      }
    }
  }
}

// --- Social post library ---
// Every post links to a guide. A typo in a slug sends a farmer who clicked a
// Facebook link to a 404, which is the worst possible first impression.
{
  const { posts } = JSON.parse(await readFile(join(root, 'scripts/social-posts.json'), 'utf8'));
  for (const post of posts) {
    if (!await resolves(`/${post.slug}`)) errors.push(`scripts/social-posts.json: "${post.slug}" does not resolve`);
    if (!post.hook || !post.points?.length || !post.close) errors.push(`scripts/social-posts.json: "${post.slug}" is missing hook, points or close`);
  }
  const seasons = new Set(posts.map((p) => p.season));
  for (const needed of ['monsoon', 'winter', 'summer', 'qurbani']) {
    if (!seasons.has(needed)) warnings.push(`scripts/social-posts.json: no post tagged "${needed}", that season will fall back to evergreen`);
  }
}

// --- Favicon ---
// Search Console reported a "Not found (404)", which was /favicon.ico, and only
// the homepage declared an icon at all, as a data: URI that Google's favicon
// crawler cannot fetch. The result was a generic globe beside every result in
// mobile search.
{
  for (const f of ['favicon.ico', 'favicon.svg', 'favicon-48.png', 'favicon-180.png', 'favicon-192.png']) {
    if (!await exists(join(DIST, f))) errors.push(`missing ${f}, run npm run favicon`);
  }
  const missing = [];
  for (const file of files) {
    const html = await readFile(join(DIST, file), 'utf8');
    // Assert the actual icons, not a marker comment: Astro drops HTML comments in
    // the head, but the <link>s are what Google's crawler fetches.
    if (!/href="\/favicon\.ico"/.test(html) || !/rel="apple-touch-icon"[^>]*href="\/favicon-180\.png"/.test(html)) missing.push(file);
    if (/<link rel="icon" href="data:/.test(html)) err(file, 'declares a data: URI favicon, which Google cannot fetch. Use /favicon.ico');
  }
  if (missing.length) errors.push(`${missing.length} page(s) declare no favicon, run npm run build:favicon: ${missing.slice(0, 3).join(', ')}`);
}

// --- Calculated figures and FAQ (single sources) ---
// A figure with a formula must show what the formula gives today, and the
// FAQPage schema must be exactly the visible FAQ. Either failing means a hand
// edit went around the build; `npm run build` repairs both.
for (const file of files) {
  const html = await readFile(join(DIST, file), 'utf8');
  for (const s of html.matchAll(/<script[\s\S]*?<\/script>/g)) {
    if (s[0].includes('<!--=')) err(file, 'a calc marker sits inside a <script>; markers belong in visible text only');
  }
  for (const m of html.matchAll(MARKER)) {
    let want;
    try { want = evaluate(m[1], file); } catch (e) { err(file, e.message); continue; }
    if (m[2] !== want) err(file, `figure "${m[2]}" should be ${want} by its formula "${m[1]}". Run npm run build`);
  }
  // khamari.bd promo: at most one card per page; area pages carry no card; home carries none (footer text link only).
  const kCards = [...html.matchAll(/data-khamari-card="([a-z_]+)"/g)].map((m) => m[1]);
  if (kCards.length > 1) err(file, `more than one khamari.bd card (${kCards.join(', ')}); the rule is one per page`);
  if (file.startsWith('area/') && kCards.length) err(file, 'area pages carry no khamari.bd card (only the profile thank-you line)');
  if (file === 'index.html' && kCards.length) err(file, 'home page carries no khamari.bd card (it competes with the WhatsApp order CTA); only the footer text link');
  if (/data-khamari="sidebar"/.test(html) && !kCards.some((c) => c.startsWith('blog'))) err(file, 'khamari sidebar link without the guide card (only KHAMARI_GUIDES pages get both)');
  // Inline editorial link to a khamari.bd blog article: guides only, at most one per page, always with data-khamari="inline_blog".
  const kInline = [...html.matchAll(/<a [^>]*href="https:\/\/khamari\.bd\/blog\/[^"]*"[^>]*>/g)].map((m) => m[0]);
  if (kInline.length > 1) err(file, 'more than one inline khamari.bd blog link; the rule is one per page');
  if (kInline.length && !file.startsWith('blog/')) err(file, 'inline khamari.bd blog links belong in guides only (not home, tools or area pages)');
  if (kInline.some((l) => !l.includes('data-khamari="inline_blog"'))) err(file, 'inline khamari.bd blog link must carry data-khamari="inline_blog"');
  const a = html.indexOf('<!-- faq:start -->');
  if (a !== -1) {
    const clean = (x) => x.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
    const visible = parseFaq(html.slice(a, html.indexOf('<!-- faq:end -->'))).map(([q, ans]) => [clean(q), clean(ans)]);
    const schema = [];
    for (const s of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      try { const j = JSON.parse(s[1]); for (const n of j['@graph'] || [j]) if (n['@type'] === 'FAQPage') schema.push(...n.mainEntity.map((q) => [q.name, q.acceptedAnswer.text])); } catch {}
    }
    if (JSON.stringify(visible) !== JSON.stringify(schema)) err(file, 'FAQPage schema differs from the visible FAQ. Edit the visible FAQ only, then run npm run build');
  } else if (/"@type"\s*:\s*"FAQPage"/.test(html) && !file.startsWith('area/')) {
    err(file, 'has FAQPage schema but no visible <!-- faq:start --> block (Google wants FAQ markup to match what readers see)');
  }
}

// "দাম কমেছে" is only true after a price cut. After an increase the homepage
// price block (struck-through old price, "টাকা কম" badge) must be rewritten.
if (PRODUCT.previous && PRODUCT.previous.pricePerKg < PRODUCT.pricePerKg) {
  const home = await readFile(join(DIST, 'index.html'), 'utf8');
  if (/দাম কমেছে|টাকা কম/.test(home)) errors.push(`index.html: the price went up (${PRODUCT.previous.pricePerKg} -> ${PRODUCT.pricePerKg}) but the page still says the price came down. Rewrite the price block`);
}

// --- Business facts (scripts/site.json) ---
// Pages must agree with site.json: a forgotten `npm run build` after editing
// it fails here, and so does any phone number that is not one of ours, which
// is how a typo or a stale number would otherwise survive.
{
  const site = JSON.parse(await readFile(join(root, 'scripts/site.json'), 'utf8'));
  const applied = JSON.parse(await readFile(join(root, 'scripts/site.applied.json'), 'utf8'));
  const strip = (o) => JSON.stringify(Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith('_'))));
  if (strip(site) !== strip(applied)) errors.push('scripts/site.json has changes the pages do not have yet. Run npm run build');
  const ours = new Set([site.whatsapp, site.call, ...site.callExtra].map((n) => n.replace(/\D/g, '').slice(1)));
  for (const file of [...files, ...LLMS_FILES]) {
    // An input's placeholder is an example ("যেমন: 01712-345678" on /form), never a contact number.
    const text = (await readFile(join(DIST, file), 'utf8')).replace(/placeholder="[^"]*"/g, '');
    for (const m of text.matchAll(/(?:\+?880[ -]?|(?<![0-9])0)(1[3-9]\d{2})-?(\d{6})(?![0-9])/g)) {
      // site.mobilePayment (bKash/Nagad/Rocket send-money number) is allowed on /courier only.
      if (file === 'courier.html' && site.mobilePayment && (m[1] + m[2]) === site.mobilePayment.replace(/\D/g, '').slice(1)) continue;
      if (!ours.has(m[1] + m[2])) err(file, `phone number ${m[0]} is not in scripts/site.json`);
    }
  }
}

// --- Mobile order bar ---
// Only the homepage had a floating order button; a phone reader of a guide
// scrolled 11-13 screens to the first WhatsApp link. scripts/order-bar.mjs
// writes the bar into every page except the two with a bottom bar of their own.
{
  const OWN_BAR = new Set(['tools/ration-generator.html', 'guide-book.html', 'form.html', 'courier.html', 'review.html']);
  const missing = [];
  for (const file of files) {
    if (OWN_BAR.has(file)) continue;
    const html = await readFile(join(DIST, file), 'utf8');
    if (!html.includes('<!-- order-bar:start -->')) missing.push(file);
  }
  if (missing.length) errors.push(`${missing.length} page(s) have no mobile order bar, run npm run build:orderbar: ${missing.slice(0, 3).join(', ')}`);
}

// --- Tap-to-open phone numbers (scripts/link-contact.mjs) ---
{
  const bare = [];
  for (const file of files) if (bareNumbers(await readFile(join(DIST, file), 'utf8')).length) bare.push(file);
  if (bare.length) errors.push(`${bare.length} page(s) show a phone number as plain text, run npm run build:contact: ${bare.slice(0, 3).join(', ')}`);
}

// --- Silage BD Facebook group: in-content line with data-cta="fb_group" ---
{
  const re = /<a href="https:\/\/www\.facebook\.com\/groups\/3200411093487700"[^>]*data-cta="fb_group"/;
  const need = files.filter((f) => f === 'about.html' || f === '404.html' || f.startsWith('tools/') || /^area\/silage-.+\.html$/.test(f));
  const bad = [];
  for (const f of need) if (!re.test(await readFile(join(DIST, f), 'utf8'))) bad.push(f);
  if (bad.length) errors.push(`${bad.length} page(s) lack the Silage BD Facebook group line (data-cta="fb_group"), run npm run build or edit by hand: ${bad.slice(0, 3).join(', ')}`);
}

// --- Footer credit and founder schema (scripts/credit.mjs) ---
{
  const missing = [];
  for (const file of files) {
    const html = await readFile(join(DIST, file), 'utf8');
    if (html.includes('<!-- credit:start -->')) {
      // Owner rule 2026-12-17: sitewide footer links to khamari.bd and silagebd.com, and the profile_thanks line, are rel="nofollow".
      for (const t of html.match(/<a\b[^>]*>/g) || []) {
        const h = (t.match(/href="([^"]*)"/) || [])[1] || '';
        const generic = /khamari\.bd\/?\?[^"]*utm_content=(footer|profile_thanks|sidebar)\b/.test(h) || /^https:\/\/silagebd\.com\/$/.test(h) && t.length < 400 && /min-h-10/.test(t);
        if (generic && !/rel="[^"]*nofollow/.test(t)) errors.push(`${file}: footer/profile_thanks/sidebar sister-site link lacks rel="nofollow" (${h.slice(0, 60)}), run npm run build:credit / build:related`);
      }
    }
    if (html.includes('</footer>') && !html.includes('<!-- credit:start -->')) missing.push(file);
    else if (html.includes('<!-- credit:start -->') && !/<!-- credit:start -->[\s\S]*href="https:\/\/compost\.khamarvest\.com\/"[\s\S]*<!-- credit:end -->/.test(html)) errors.push(`${file}: footer lacks the compost.khamarvest.com cross-link, run npm run build:credit`);
    else if (html.includes('<!-- credit:start -->') && !/<!-- credit:start -->[\s\S]*href="https:\/\/silagebd\.com\/"[\s\S]*<!-- credit:end -->/.test(html)) errors.push(`${file}: footer lacks the silagebd.com cross-link, run npm run build:credit`);
    else if (html.includes('<!-- credit:start -->') && !/<!-- credit:start -->[\s\S]*href="https:\/\/www\.facebook\.com\/groups\/3200411093487700"[\s\S]*<!-- credit:end -->/.test(html)) errors.push(`${file}: footer lacks the Silage BD Facebook group link, run npm run build:credit`);
  }
  if (missing.length) errors.push(`${missing.length} page(s) have a footer without the credit line, run npm run build:credit: ${missing.slice(0, 3).join(', ')}`);
  for (const f of ['index.html', 'about.html']) {
    if (!(await readFile(join(DIST, f), 'utf8')).includes('"founder"')) errors.push(`${f}: LocalBusiness has no founder, run npm run build:credit`);
  }
}

// --- Trust blocks ---
// scripts/trust-blocks.mjs writes the field-to-bag photo strip (homepage,
// /about, district pages) and the three buying steps (homepage). They are the
// site's proof that the silage, the machine and the people are real.
{
  // The homepage shows the photo marquee instead of the strip (see the Photo gallery block below).
  const need = [['index.html', 'buy-steps'], ['about.html', 'photo-strip']];
  for (const file of files.filter((f) => /^area\/silage-.+\.html$/.test(f))) need.push([file, 'photo-strip']);
  const missing = [];
  for (const [file, name] of need) {
    const html = await readFile(join(DIST, file), 'utf8');
    if (!html.includes(`<!-- ${name}:start -->`)) missing.push(`${file} (${name})`);
  }
  if (missing.length) errors.push(`${missing.length} trust block(s) missing, run npm run build:trust: ${missing.slice(0, 3).join(', ')}`);
}

// --- No "watch our work" link may send a visitor to YouTube ---
// The owner wants the video to play in the page (public/js/video-modal.js), with
// href="/gallery#videos" as the no-JS fallback. Fails on any new-tab link to YouTube
// whose text mentions a video or that points at the work shorts.
for (const file of files) {
  const html = await readFile(join(DIST, file), 'utf8');
  for (const m of html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)) {
    const a = m[0];
    if (/href="https?:\/\/(?:www\.)?(?:youtube\.com|youtu\.be)[^"]*"/.test(a) && /target="_blank"/.test(a) && (/ভিডিও/.test(a) || /n8sSOV0KQ64/.test(a))) {
      err(file, 'a "watch our work" video link opens YouTube in a new tab, use data-video-id + href="/gallery#videos" (public/js/video-modal.js)');
    }
  }
}

// --- Photo proof blocks (src/components/ProofPhotos.astro) ---
// The order section, every district page and every guide show real-work photos that
// link to /gallery. Rendered from the gallery manifest, so a missing block means the
// component or its injection (trust-blocks.mjs / related-guides.mjs) broke.
{
  const need = [['index.html', 'order_photos']];
  for (const f of files.filter((f) => /^area\/silage-.+\.html$/.test(f))) need.push([f, 'area_photos']);
  for (const f of articles) need.push([f, 'guide_photos']);
  for (const [file, cta] of need) {
    const html = await readFile(join(DIST, file), 'utf8');
    const hasBlock = html.includes(`data-cta="${cta}"`);
    const imgs = hasBlock ? (html.slice(html.indexOf(`data-cta="${cta}"`)).split('</section>')[0].match(/<img /g) || []).length : 0;
    const links = hasBlock && new RegExp(`<a href="/gallery"[^>]*data-cta="${cta}"`).test(html);
    if (!hasBlock || imgs < 3 || !links) err(file, `photo block "${cta}" missing, has fewer than 3 photos or no link to /gallery (npm run build:trust / build:related)`);
  }
}

// --- District links from articles ---
// District pages convert best (11.2% CTR) but 34 of 38 articles linked none.
// The related-guides block carries a strip of every district page.
for (const file of articles) {
  const html = await readFile(join(DIST, file), 'utf8');
  const block = html.split('<!-- related-guides:start -->')[1]?.split('<!-- related-guides:end -->')[0] || '';
  if (!/href="\/area\/silage-/.test(block)) err(file, 'related-guides block has no district links, run npm run build:related');
}

// --- IndexNow ---
// Bing verifies ownership by fetching /<key>.txt. If the key in the script and
// the file drift apart every submission is silently rejected.
{
  const src = await readFile(join(root, 'scripts/indexnow.mjs'), 'utf8');
  const key = src.match(/INDEXNOW_KEY = '([a-f0-9]{32})'/)?.[1];
  if (!key) errors.push('scripts/indexnow.mjs: no 32-hex INDEXNOW_KEY');
  else {
    const keyFile = join(DIST, `${key}.txt`);
    if (!await exists(keyFile)) errors.push(`missing IndexNow key file ${key}.txt at the repo root`);
    else if ((await readFile(keyFile, 'utf8')).trim() !== key) errors.push(`${key}.txt does not contain the key`);
  }
}

// --- Analytics ---
// AI-assistant referrals are the main lead source; both GA bootstraps must tag them.
for (const f of ['js/ga.js', 'index.html']) {
  const src = await readFile(join(DIST, f), 'utf8');
  if (!src.includes('ai_referral')) errors.push(`${f}: does not fire the ai_referral event (see AGENTS.md > Analytics)`);
  // Farmers who call instead of typing are leads too; every tel: link is tracked.
  if (!src.includes('phone_click')) errors.push(`${f}: does not fire phone_click for tel: links (see AGENTS.md > Analytics)`);
}

// --- WhatsApp prefills must be complete as sent (AGENTS.md > WhatsApp prefill) ---
// Farmers press send without editing, so a prefill ending in a blank label
// ("এলাকা: ", "বস্তা: ") reaches the owner as an incomplete message.
{
  const BLANK = /(?:^|\n|[।.?!] )[^\n:]{1,40}:[ \t]*(?:\n|$)/;
  const jsFiles = (await readdir(join(DIST, 'js'))).filter((f) => f.endsWith('.js')).map((f) => `js/${f}`);
  const walkHtml = async (dir) => {
    const out = [];
    for (const e of await readdir(join(DIST, dir), { withFileTypes: true })) {
      if (['node_modules', '.git', '.wrangler', '.claude', 'img', 'js', 'css', 'fonts', 'scripts'].includes(e.name)) continue;
      const rel = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) out.push(...await walkHtml(rel));
      else if (e.name.endsWith('.html')) out.push(rel);
    }
    return out;
  };
  for (const f of [...await walkHtml(''), ...jsFiles]) {
    const src = await readFile(join(DIST, f), 'utf8');
    for (const m of src.matchAll(/wa\.me\/\d*\?text=([^"'<>\s]+)/g)) {
      let text; try { text = decodeURIComponent(m[1]); } catch { continue; }
      if (/:\s*$/.test(text) || BLANK.test(text)) errors.push(`${f}: WhatsApp prefill ends in a blank field, so it is incomplete when sent: ${JSON.stringify(text.slice(-40))}`);
    }
    // Raw (unencoded) hand-written texts, with spaces.
    for (const m of src.matchAll(/wa\.me\/\d*\?text=([^"'<>]+)"/g)) {
      let text; try { text = decodeURIComponent(m[1]); } catch { continue; }
      if (/:\s*$/.test(text) || BLANK.test(text)) errors.push(`${f}: WhatsApp prefill ends in a blank field: ${JSON.stringify(text.slice(-40))}`);
    }
    // Template strings in scripts: a label with nothing after it, as in '\nএলাকা: ' or 'বস্তা: '.
    for (const m of src.matchAll(/'((?:\\n)?[^'\n+]{1,30}: ?)'(?!\s*\+)/g)) {
      if (/(এলাকা|বস্তা|উপজেলা|জেলা|নাম|মোবাইল|পশু|গরু)\s*:\s*$/.test(m[1]) && /(msg|message|text=|PREFILL)/.test(src.slice(Math.max(0, m.index - 200), m.index + 200)))
        errors.push(`${f}: WhatsApp message template ends in a blank label ${JSON.stringify(m[1])}`);
    }
  }
}

// --- Lead capture (AGENTS.md > Lead capture) ---
// Leads go to the owner's Google Sheet; a page that stops loading js/leads.js
// loses them without any visible sign.
{
  const leads = await readFile(join(DIST, 'js/leads.js'), 'utf8');
  if (!/LEADS_URL = 'https:\/\/script\.google\.com\/macros\/s\/[^']+\/exec'/.test(leads)) errors.push('js/leads.js: LEADS_URL is not a Google Apps Script /exec URL, so no lead is saved');
  if (!(await readFile(join(DIST, 'js/ga.js'), 'utf8')).includes("'/js/leads.js'")) errors.push('js/ga.js: no longer loads /js/leads.js, so WhatsApp and call taps are not logged');
  if (!(await readFile(join(DIST, 'index.html'), 'utf8')).includes('src="/js/leads.js"')) errors.push('index.html: does not load /js/leads.js, so the order form saves nothing');
  // Farmer profile (খামারি প্রোফাইল, phase 1): homepage and every district page carry the merged
  // two-step form and no longer carry the callback, advance-booking or shared-delivery boxes.
  const districtPages = (await readdir(join(DIST, 'area'))).filter((f) => f.startsWith('silage-') && f.endsWith('.html')).map((f) => `area/${f}`);
  // Recent deliveries (owner-reported, optional `deliveries` per district in generate-area-pages.mjs):
  // each entry needs a valid YYYY-MM month and non-empty text and must render on its own page only.
  {
    const gen = await readFile(join(root, 'scripts/generate-area-pages.mjs'), 'utf8');
    const withDeliveries = new Map();
    for (const line of gen.split('\n')) {
      const sm = line.match(/^\s*\{ name: .*?slug: '([a-z]+)'/);
      if (!sm) continue;
      const dm = line.match(/deliveries: \[(.*?)\](?=, upazilas|, localCall|, ctx| \}|,\s*$)/);
      if (!dm) continue;
      const entries = [...dm[1].matchAll(/\{ month: '([^']*)', text: '([^']*)' \}/g)];
      if (!entries.length) errors.push(`generate-area-pages.mjs: ${sm[1]} has a deliveries field the checker cannot parse`);
      for (const [, month, text] of entries) {
        if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) errors.push(`generate-area-pages.mjs: ${sm[1]} delivery month "${month}" is not YYYY-MM`);
        if (!text.trim()) errors.push(`generate-area-pages.mjs: ${sm[1]} has an empty delivery text`);
      }
      withDeliveries.set(sm[1], entries.map((e) => e[2]));
    }
    for (const f of districtPages) {
      const h = await readFile(join(DIST, f), 'utf8');
      const slug = f.replace(/^area\/silage-/, '').replace(/\.html$/, '');
      const texts = withDeliveries.get(slug);
      if (texts) {
        if ((h.match(/data-recent-delivery/g) || []).length !== 1) errors.push(`${f}: needs exactly one recent-delivery note (deliveries field is set)`);
        for (const t of texts) if (!h.includes(t)) errors.push(`${f}: delivery text not rendered: ${t}`);
      } else if (h.includes('data-recent-delivery')) errors.push(`${f}: recent-delivery note on a district without a deliveries field`);
      if (/"@type"\s*:\s*"(Review|AggregateRating)"/.test(h)) errors.push(`${f}: no Review/AggregateRating markup on district pages`);
    }
  }
  for (const f of ['index.html', ...districtPages]) {
    const h = await readFile(join(DIST, f), 'utf8');
    const fm = h.match(/<form data-farmer-profile[\s\S]*?<\/form>/);
    if (!fm || !h.includes('<!-- farmer-profile:start -->')) { errors.push(`${f}: has no farmer profile form (data-farmer-profile). Run npm run build:trust`); continue; }
    const sel = fm[0].match(/<select id="fp-district" name="district"[\s\S]*?<\/select>/); const n = sel ? (sel[0].match(/<option value="[^"]+"/g) || []).length - 1 : 0;
    if (!sel || n !== 64) errors.push(`${f}: farmer profile needs select#fp-district[name=district] with 64 districts plus "অন্য জেলা" (found ${n})`);
    for (const k of ['phone', 'name', 'farm_name', 'upazila', 'address', 'cows', 'goats', 'buffalo', 'bags', 'when', 'shared_delivery', 'yearly', 'note', 'contact_ok']) if (!new RegExp(`name="${k}"`).test(fm[0])) errors.push(`${f}: farmer profile lacks field "${k}"`);
    if (!/data-fp-step2/.test(fm[0]) || !/data-fp-saved/.test(fm[0])) errors.push(`${f}: farmer profile lacks the step 2 container or the saved line`);
    if ((h.match(/\/js\/district-picker\.js/g) || []).length !== 1) errors.push(`${f}: district-picker.js must be loaded exactly once`);
    for (const old of ['data-booking-form', 'data-shared-delivery-form', 'data-lead-form']) if (h.includes(old)) errors.push(`${f}: still carries ${old}; the farmer profile replaced it here`);
    if (/ছাড় চলছে|স্টক|এখনই পাবেন|SMS|অফার/.test(fm[0])) errors.push(`${f}: farmer profile contains SMS, offer or stock wording (SMS only via SMS_PROMISE in scripts/trust-blocks.mjs, and the checker then needs updating)`);
  }
  { const g = await readFile(join(root, 'scripts/trust-blocks.mjs'), 'utf8'); if (!/const SMS_PROMISE = false;/.test(g)) errors.push('scripts/trust-blocks.mjs: SMS_PROMISE must stay false until the owner really sends SMS'); }
  for (const k of ["form_type: 'farmer_profile'", "'farmer_profile_complete'", 'lead_id', 'contact_ok']) if (!leads.includes(k)) errors.push(`js/leads.js: farmer profile handler lost ${k}`);
  // Advance booking (আগাম চাহিদা): the four harvest guides (homepage and district pages use the farmer profile).
  const bookingPages = [
    ...['silage-er-jonno-vutta-chash', 'silage-kinben-naki-nije-banaben', 'shiter-jonno-silage-mojud', 'silage-ki-kivabe-toiri-upokarita'].map((g) => `blog/${g}.html`)];
  for (const f of bookingPages) {
    const h = await readFile(join(DIST, f), 'utf8');
    if (!h.includes('data-booking-form') || !h.includes('<!-- advance-booking:start -->')) errors.push(`${f}: has no advance-booking form (data-booking-form). Run npm run build:trust`);
    { const bm = h.match(/<form data-booking-form[\s\S]*?<\/form>/); if (bm) {
      const sel = bm[0].match(/<select id="ab-district" name="district"[\s\S]*?<\/select>/); const n = sel ? (sel[0].match(/<option value="[^"]+"/g) || []).length - 1 : 0;
      if (!sel || n !== 64) errors.push(`${f}: booking form needs select#ab-district[name=district] with 64 districts plus "অন্য জেলা" (found ${n}). Run npm run build:trust`);
      if (!/name="upazila"/.test(bm[0]) || !/name="address"/.test(bm[0])) errors.push(`${f}: booking form lacks the upazila or address (ঠিকানা) field`);
      if (!h.includes('/js/district-picker.js')) errors.push(`${f}: booking form page does not load /js/district-picker.js`);
    } }
    { const ids = [...h.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]); const dup = [...new Set(ids.filter((x, i) => ids.indexOf(x) !== i))]; if (dup.length) errors.push(`${f}: duplicate id(s): ${dup.join(', ')}`); }
  }
  if (!leads.includes("form_type: 'advance_booking'") || !leads.includes("'advance_booking'")) errors.push('js/leads.js: advance-booking form no longer tags leads form_type advance_booking');
  // Shared delivery (একসাথে ডেলিভারি): the price guide only (homepage and district pages use the farmer profile).
  for (const f of ['blog/vutta-silage-dam-koto-kothay-kinben.html']) {
    const h = await readFile(join(DIST, f), 'utf8');
    { const sm = h.match(/<form data-shared-delivery-form[\s\S]*?<\/form>/); const sel = sm && sm[0].match(/<select id="sd-district" name="district"[\s\S]*?<\/select>/); const n = sel ? (sel[0].match(/<option value="[^"]+"/g) || []).length - 1 : 0; if (sm && (!sel || n !== 64)) errors.push(`${f}: shared-delivery form needs select[name=district] with 64 districts plus "অন্য জেলা" (found ${n}). Run npm run build:trust`); if (sm && !/name="address"/.test(sm[0])) errors.push(`${f}: shared-delivery form lacks the address (ঠিকানা) field`); if (sm && !h.includes('/js/district-picker.js')) errors.push(`${f}: shared-delivery form page does not load /js/district-picker.js`); }
    if (!h.includes('data-shared-delivery-form') || !h.includes('<!-- shared-delivery:start -->')) errors.push(`${f}: has no shared-delivery form (data-shared-delivery-form). Run npm run build:trust`);
  }
  { const bd = JSON.parse(await readFile(join(root, 'scripts/bd-districts.json'), 'utf8')); if (bd.length !== 64) errors.push(`scripts/bd-districts.json has ${bd.length} entries, expected 64`); }
  if (!leads.includes("form_type: 'shared_delivery'") || !leads.includes("'shared_delivery'")) errors.push('js/leads.js: shared-delivery form no longer tags leads form_type shared_delivery');
}

// --- Photo gallery (/gallery and the homepage marquee) ---
// Both are rendered from src/data/gallery.json (scripts/gallery-lib.mjs). A photo
// without a caption or alt text, a manifest entry whose files are gone, an image
// nobody listed, or any EXIF/GPS left in a published file fails here.
{
  for (const problem of manifestProblems()) errors.push(`src/data/gallery.json: ${problem}`);
  const { readFile: rf } = await import('node:fs/promises');
  for (const f of await readdir(GALLERY_DIR).catch(() => [])) {
    if (f.startsWith('.')) continue;
    if (hasMetadata(await rf(join(GALLERY_DIR, f)))) errors.push(`public/img/gallery/${f}: carries EXIF/XMP/ICC metadata (phone photos hold GPS). Re-run npm run photos:add on the original`);
  }
  // GPS location must never ship, in ANY published image (the older photos in img/ came straight from phones).
  const walkImgs = async (dir) => (await readdir(dir, { withFileTypes: true })).flatMap((e) => (e.isDirectory() ? [] : [join(dir, e.name)]));
  const imgRoot = join(root, 'public/img');
  const allImgs = [...await walkImgs(imgRoot), ...await walkImgs(GALLERY_DIR).catch(() => [])].filter((f) => /\.(jpe?g|webp)$/i.test(f));
  for (const f of allImgs) if (hasGps(await rf(f))) errors.push(`${f.slice(root.length + 1)}: contains GPS location EXIF. Strip it (sharp drops metadata by default; never use withMetadata)`);
  const manifest = loadManifest();
  const photos = galleryOrder(manifest);
  const page = await rf(join(DIST, 'gallery.html'), 'utf8').catch(() => '');
  if (!page) errors.push('gallery.html: page missing from the build');
  else {
    const grid = page.split('<main>')[1] || '';
    if ((page.match(/<h1[ >]/g) || []).length !== 1) errors.push('gallery.html: needs exactly one <h1>');
    if ((page.match(/data-gallery-photo/g) || []).length !== photos.length) errors.push(`gallery.html: shows ${(page.match(/data-gallery-photo/g) || []).length} photos, the manifest has ${photos.length}`);
    if ((page.match(/"@type":\s*"ImageObject"/g) || []).length !== photos.length) errors.push('gallery.html: ImageGallery JSON-LD does not list every photo as an ImageObject');
    if (!/"@type":\s*"ImageGallery"/.test(page) || !/"@type":\s*"BreadcrumbList"/.test(page)) errors.push('gallery.html: needs ImageGallery and BreadcrumbList JSON-LD');
    if (!page.includes('src="/js/gallery.js"')) errors.push('gallery.html: does not load /js/gallery.js');
    const imgs = [...grid.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]).filter((t) => /\/img\/gallery\//.test(t));
    if (imgs.length !== photos.length) errors.push(`gallery.html: ${imgs.length} gallery <img> tags for ${photos.length} photos`);
    if (imgs.length && !/fetchpriority="high"/.test(imgs[0])) errors.push('gallery.html: the first image should be loading=eager fetchpriority=high');
    if (imgs.slice(1).some((t) => /fetchpriority="high"|loading="eager"/.test(t))) errors.push('gallery.html: only the first image may be eager');
    for (const t of imgs) {
      if (!/\balt="[^"]+"/.test(t)) errors.push('gallery.html: a photo has empty alt text');
      if (!/\bwidth="\d+"/.test(t) || !/\bheight="\d+"/.test(t)) errors.push('gallery.html: a photo lacks width/height');
    }
    for (const id of ['field', 'chopping', 'bagging', 'delivery']) {
      if (manifest.some((e) => e.stage === id) && !page.includes(`id="${id}"`)) errors.push(`gallery.html: missing the "${id}" section`);
    }
  }
  // Owner-confirmed photo locations (manifest "district"). A photo may name a district only when it is
  // tagged with it; tagged photos show on their own district page and in no other district's page.
  {
    const areaFiles = (await readdir(join(DIST, 'area'))).filter((f) => f.startsWith('silage-') && f.endsWith('.html'));
    const slugs = new Set(areaFiles.map((f) => f.slice('silage-'.length, -'.html'.length)));
    const bd = JSON.parse(await rf(join(root, 'scripts/bd-districts.json'), 'utf8'));
    const gen = await rf(join(root, 'scripts/generate-area-pages.mjs'), 'utf8');
    const names = new Set(bd.flatMap((x) => [x.bn, x.en]));
    for (const m of gen.matchAll(/\{ name: '([^']+)', loc: '([^']+)', slug: '[a-z]+', en: '([^']+)'/g)) { names.add(m[1]); names.add(m[3]); }
    const tagged = manifest.filter((e) => e.district !== undefined);
    for (const e of manifest) {
      if (e.district !== undefined && !slugs.has(e.district)) errors.push(`gallery.json ${e.file}: district "${e.district}" is not an area page slug`);
      const ownEntry = e.district === undefined ? null : bd.find((x) => x.en.toLowerCase() === e.district || String(x.aliases || '').split(/\s+/).includes(e.district));
      const own = ownEntry ? [ownEntry.bn, ownEntry.en] : [];
      for (const field of ['caption', 'alt', 'short']) {
        // "ঢাকা" also means "covered" (গাছে ঢাকা খেত); that phrase is not a place.
        const text = String(e[field] || '').replace(/(গাছে|ছাদে|ত্রিপলে) ঢাকা/g, '');
        for (const n of names) {
          if (!n || !text.toLowerCase().includes(n.toLowerCase())) continue;
          if (field === 'short') errors.push(`gallery.json ${e.file}: "short" (marquee label) must not name a place ("${n}")`);
          else if (!own.includes(n)) errors.push(`gallery.json ${e.file}: ${field} names "${n}" but the photo is ${e.district ? `tagged "${e.district}"` : 'not tagged with a district (only owner-confirmed photos may name one)'}`);
        }
      }
    }
    for (const e of tagged) {
      if (!slugs.has(e.district)) continue;
      for (const f of areaFiles) {
        const h = await rf(join(DIST, 'area', f), 'utf8');
        const mine = f === `silage-${e.district}.html`;
        const shown = h.includes(e.file);
        if (mine && !shown) errors.push(`area/${f}: owner-tagged photo ${e.file} is missing from its district page`);
        if (mine && !h.includes(`data-district-photo="${e.file}"`)) errors.push(`area/${f}: ${e.file} must render as data-district-photo`);
        if (!mine && shown) errors.push(`area/${f}: shows ${e.file}, which is tagged to ${e.district} only (generic rows must skip tagged photos)`);
      }
    }
  }
  const home = await rf(join(DIST, 'index.html'), 'utf8');
  if (!home.includes('data-cta="photo_marquee"')) errors.push('index.html: photo marquee missing (src/components/PhotoMarquee.astro)');
  else {
    const marquee = home.split('data-cta="photo_marquee"')[1].split('</section>')[0];
    const lists = marquee.match(/<ul\b[^>]*>/g) || [];
    if (lists.length !== 2 || !/aria-hidden="true"/.test(lists[1])) errors.push('index.html: the marquee must hold the photo list twice, the second copy aria-hidden');
    if (!marquee.includes('href="/gallery"')) errors.push('index.html: the marquee has no link to /gallery');
    if (marquee.split('<li').length - 1 !== 2 * manifest.filter((e) => e.home).slice(0, 12).length) errors.push('index.html: marquee photo count does not match the home:true entries in the manifest');
  }
  if (home.includes('<!-- photo-strip:start -->')) errors.push('index.html: the old photo strip is back, the marquee replaced it (scripts/trust-blocks.mjs)');
  if (!sitemap.includes('xmlns:image=') || (sitemap.match(/<image:loc>/g) || []).length !== photos.length) errors.push('sitemap.xml: /gallery must list every photo as an <image:image> (npm run build:blog)');
  const headers = await rf(join(root, 'public/_headers'), 'utf8');
  if (!/\/img\/gallery\/\*\s+(?:!\s*Cache-Control\s+)?Cache-Control:[^\n]*immutable/.test(headers)) errors.push('public/_headers: /img/gallery/* needs Cache-Control ... immutable');
}

// --- Report ---
const label = `${files.length} pages, ${articles.length} articles`;
if (warnings.length) console.log(`\nWarnings (${warnings.length}):\n` + warnings.map((w) => `  ~ ${w}`).join('\n'));
if (errors.length) {
  console.log(`\nErrors (${errors.length}):\n` + errors.map((e) => `  x ${e}`).join('\n'));
  console.log(`\nFAILED: ${label}\n`);
  process.exit(1);
}
console.log(`\nOK: ${label}, no errors.\n`);
