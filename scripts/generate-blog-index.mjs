import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { readMap as readLastmodMap } from './lastmod.mjs';
import { product } from './product.mjs';
import { wrapWithBase } from './basewrap.mjs';
import { isNoindexDistrict } from './area-noindex.mjs';
import { absUrl, galleryOrder, loadManifest } from './gallery-lib.mjs';

const root = process.cwd();
const PAGES = join(root, 'src/pages');
const siteUrl = 'https://silage.khamarvest.com';
const blogDir = join(PAGES, 'blog');
const rootPost = 'vutta-silage-prothombar-khawano-rules.astro';

function text(match) { return match?.[1]?.replace(/\s+/g, ' ').trim() || ''; }
function esc(value) { return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

const files = [rootPost, ...(await readdir(blogDir)).filter((file) => file.endsWith('.astro') && file !== 'index.astro').map((file) => `blog/${file}`)];
const posts = [];
for (const file of files) {
  const html = await readFile(join(PAGES, file), 'utf8');
  if (/<meta name="robots" content="noindex/i.test(html)) continue;
  const title = text(html.match(/<title>([\s\S]*?)<\/title>/i)).replace(/\s*\|[^|]*$/u, '');
  const description = text(html.match(/<meta name="description" content="([\s\S]*?)"/i));
  const date = text(html.match(/"datePublished"\s*:\s*"(\d{4}-\d{2}-\d{2})"/i));
  const modified = text(html.match(/"dateModified"\s*:\s*"(\d{4}-\d{2}-\d{2})"/i)) || date;
  if (!title || !description || !date) throw new Error(`${file} needs a title, description and datePublished structured data.`);
  // Cloudflare serves .html files at extensionless URLs (and 307-redirects the .html
  // form), so all published links must be extensionless.
  posts.push({ file, url: `/${file.replace(/\.astro$/, '')}`, title, description, date, modified });
}
posts.sort((a, b) => b.date.localeCompare(a.date));

const cards = posts.map((post) => `
      <article class="rounded-xl border border-green-900/10 bg-white p-6 shadow-sm">
        <p class="text-sm font-medium text-green-700">খামারি গাইড · ${post.date}</p>
        <h2 class="mt-2 text-2xl font-bold leading-tight text-green-900"><a href="${esc(post.url)}" class="hover:underline">${esc(post.title)}</a></h2>
        <p class="mt-3 leading-7 text-stone-600">${esc(post.description)}</p>
        <a href="${esc(post.url)}" class="mt-4 inline-block font-semibold text-green-800 underline">গাইডটি পড়ুন →</a>
      </article>`).join('');
// Blog index structured data. The ItemList is the point: it hands crawlers and
// AI assistants the whole guide library, titles and URLs included, in one
// machine-readable block instead of making them parse 29 cards of markup.
const blogSchema = JSON.stringify({
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'CollectionPage',
      '@id': `${siteUrl}/blog/`,
      name: 'সাইলেজ ও গরুর খাদ্য গাইড',
      description: 'ভুট্টা সাইলেজ, গরুর খাদ্য ও খামার ব্যবস্থাপনা নিয়ে সহজ, ব্যবহারিক বাংলা গাইড।',
      inLanguage: 'bn-BD',
      url: `${siteUrl}/blog/`,
      isPartOf: { '@type': 'WebSite', name: 'খামারভেস্ট সাইলেজ', url: `${siteUrl}/` },
      publisher: { '@type': 'Organization', name: 'খামারভেস্ট (Khamarvest)', url: `${siteUrl}/` },
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: posts.length,
        itemListOrder: 'https://schema.org/ItemListOrderDescending',
        itemListElement: posts.map((post, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          url: `${siteUrl}${post.url}`,
          name: post.title,
        })),
      },
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'হোম', item: `${siteUrl}/` },
        { '@type': 'ListItem', position: 2, name: 'খামারি গাইড', item: `${siteUrl}/blog/` },
      ],
    },
  ],
}).normalize('NFC');
const bnNum = (n) => String(n).replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[+d]);
const index = `<!DOCTYPE html>
<html lang="bn"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>সাইলেজ ও গরুর খাদ্য: ${bnNum(posts.length)}টি গাইড, খরচ ও খাওয়ানোর নিয়ম | খামারভেস্ট সাইলেজ</title><meta name="description" content="ভুট্টা সাইলেজ, গরুর খাদ্য ও খামার ব্যবস্থাপনা নিয়ে ${bnNum(posts.length)}টি ব্যবহারিক বাংলা গাইড: সাইলেজের দাম, খাওয়ানোর পরিমাণ, সংরক্ষণ, দুধ ও মোটাতাজাকরণের হিসাব, রোগ ও ভেজাল চেনার নিয়ম।"><link rel="canonical" href="${siteUrl}/blog/"><meta name="robots" content="index, follow, max-image-preview:large"><meta property="og:type" content="website"><meta property="og:locale" content="bn_BD"><meta property="og:site_name" content="খামারভেস্ট (Khamarvest)"><meta property="og:title" content="সাইলেজ ও গরুর খাদ্য: ${bnNum(posts.length)}টি গাইড"><meta property="og:description" content="ভুট্টা সাইলেজ, গরুর খাদ্য ও খামার ব্যবস্থাপনা নিয়ে ${bnNum(posts.length)}টি ব্যবহারিক বাংলা গাইড: সাইলেজের দাম, খাওয়ানোর পরিমাণ, সংরক্ষণ, দুধ ও মোটাতাজাকরণের হিসাব, রোগ ও ভেজাল চেনার নিয়ম।"><meta property="og:url" content="${siteUrl}/blog/"><meta property="og:image" content="${siteUrl}/img/silage-bag-1200.jpeg"><meta property="og:image:alt" content="খামারভেস্ট ভুট্টা সাইলেজের বস্তা"><meta name="twitter:card" content="summary_large_image"><link rel="preload" href="/fonts/noto-serif-bengali-400-700-bengali.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/css/site.css"><link rel="alternate" type="application/rss+xml" title="খামারভেস্ট সাইলেজ গাইড" href="/feed.xml"><script type="application/ld+json">${blogSchema}</script></head>
<body class="bg-stone-50 font-noto text-stone-800"><header class="border-b border-green-900/10 bg-white"><nav class="mx-auto flex max-w-4xl items-center justify-between px-5 py-4"><a href="/" class="whitespace-nowrap text-lg font-bold text-green-800 sm:text-xl">খামারভেস্ট সাইলেজ</a><div class="flex gap-2 sm:gap-4 items-center"><a href="/" class="hidden whitespace-nowrap text-sm font-medium text-green-800 underline sm:inline">সাইলেজ দেখুন</a><a href="/about" class="hidden whitespace-nowrap text-sm font-medium text-green-800 underline sm:inline">আমাদের সম্পর্কে</a><a href="/gallery" class="whitespace-nowrap text-sm font-medium text-green-800 underline">ছবি</a><a href="/corn-silage-bangladesh" lang="en" class="whitespace-nowrap text-sm font-medium text-green-800 underline">English</a><a aria-label="Facebook" href="https://www.facebook.com/khamarvestSilage/" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 rounded-full bg-[#0b5fcc]/10 px-3 py-1 text-sm font-semibold text-[#0b5fcc] transition hover:bg-[#0b5fcc] hover:text-white"><svg class="w-4 h-4 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg><span class="hidden sm:inline">Facebook</span></a></div></nav></header><main class="mx-auto max-w-4xl px-5 py-12 md:py-16"><p class="font-medium text-green-700">খামারি গাইড</p><h1 class="mt-2 text-4xl font-bold text-green-900 md:text-5xl">সাইলেজ ও গরুর খাদ্য গাইড</h1><p class="mt-4 max-w-2xl text-lg leading-8 text-stone-600">খামারের দৈনন্দিন সিদ্ধান্তে কাজে লাগে এমন সহজ, বাস্তবভিত্তিক বাংলা তথ্য।</p><section class="mt-8 rounded-xl border border-green-900/10 bg-white p-5"><p class="text-sm font-bold text-green-700">ফ্রি টুলস (কোনো শর্ত নেই)</p><div class="mt-2 flex flex-wrap gap-x-5 gap-y-1.5"><a href="/tools/ration-generator" class="font-semibold text-green-800 underline">রেশন জেনারেটর</a><a href="/tools/silage-calculator" class="font-semibold text-green-800 underline">সাইলেজ ক্যালকুলেটর</a><a href="/tools/dudher-labh-calculator" class="font-semibold text-green-800 underline">দুধের লাভ-লস ক্যালকুলেটর</a><a href="/tools/motatajakoron-khoroch-calculator" class="font-semibold text-green-800 underline">মোটাতাজাকরণ খরচ</a><a href="/tools/khaddo-talika-chart" class="font-semibold text-green-800 underline">খাদ্য তালিকা চার্ট</a><a href="/tools/tika-krimi-calendar" class="font-semibold text-green-800 underline">টিকার রেকর্ড</a><a href="/tools/hishab-khata" class="font-semibold text-green-800 underline">হিসাব খাতা</a><a href="/tools/delivery-challan" class="font-semibold text-green-800 underline">ডেলিভারি চালান</a><a href="/tools/gorur-ojon-mapar-chart" class="font-semibold text-green-800 underline">গরুর ওজন চার্ট</a><a href="/tools/" class="font-semibold text-green-800 underline">সব টুল →</a></div></section><section class="mt-6 grid gap-5 md:grid-cols-2">${cards}</section><section data-cta="blog_index" class="mt-10 rounded-2xl bg-green-900 px-6 py-7 text-white"><p class="text-sm font-semibold text-green-200">খামারভেস্ট সাইলেজ (Khamarvest Silage)</p><h2 class="mt-1 text-2xl font-bold">ভুট্টা সাইলেজ ${product.perKgBn} টাকা কেজি, ${product.bagKgBn} কেজি বস্তা ${product.bagPriceBn} টাকা</h2><p class="mt-2 text-green-100">পণ্য হাতে পেয়ে টাকা। পরিবহন খরচ ঠিকানা ও পরিমাণভেদে, কনফার্মেশন কলে আগেই জানানো হয়।</p><div class="mt-4 flex flex-wrap gap-3"><a href="https://wa.me/8801334211984" target="_blank" rel="noopener" class="inline-flex rounded-xl bg-white px-5 py-3 font-bold text-green-900 hover:bg-green-50">WhatsApp-এ অর্ডার করুন</a><a href="/area/" class="inline-flex rounded-xl border border-white/40 px-5 py-3 font-bold text-white hover:bg-white/10">আপনার জেলায় ডেলিভারি দেখুন</a></div></section></main><script src="/js/ga.js" defer></script></body></html>`;
// Normalise so the generated page does not mix Bengali forms (see AGENTS.md).
await writeFile(join(blogDir, 'index.astro'), wrapWithBase(index.normalize('NFC'), 'blog/index.astro'));

// Static tool pages (tools/*.html) — keep in sync when adding a tool.
const toolPages = ['/tools/', '/tools/ration-generator', '/tools/silage-calculator', '/tools/dudher-labh-calculator', '/tools/motatajakoron-khoroch-calculator', '/tools/khamar-shastho-checklist', '/tools/delivery-challan', '/tools/gorur-ojon-mapar-chart', '/tools/khaddo-talika-chart', '/tools/tika-krimi-calendar', '/tools/hishab-khata'];
// Standalone root pages that are not Bangla blog posts (kept out of the /blog/
// index). Discovered rather than listed, so a new root page cannot silently miss
// the sitemap. `excluded` are internal or non-indexable pages.
const excluded = new Set(['index.astro', rootPost, 'guide-book.astro', '404.astro', 'form.astro', 'courier.astro', 'review.astro']);
const staticPages = (await readdir(PAGES, { withFileTypes: true }))
  .filter((e) => e.isFile() && e.name.endsWith('.astro') && !excluded.has(e.name))
  .map((e) => `/${e.name.replace(/\.astro$/, '')}`)
  .sort();
// District pages are scanned from area/ (generated by scripts/generate-area-pages.mjs).
const areaPages = (await readdir(join(PAGES, 'area')))
  .filter((file) => file.endsWith('.astro'))
  // Noindexed districts (scripts/area-noindex.mjs) stay out of the sitemap.
  .filter((file) => !isNoindexDistrict(file.replace(/^silage-|\.astro$/g, '')))
  .map((file) => (file === 'index.astro' ? '/area/' : `/area/${file.replace(/\.astro$/, '')}`));
const sitemapUrls = ['/', ...posts.map((post) => post.url), ...toolPages, ...staticPages, '/author/meer-estiyak', ...areaPages];
const today = new Date().toISOString().slice(0, 10);

// lastmod has to be truthful. A sitemap that stamps every URL with today's date
// is a known quality signal against the site: crawlers learn the field is noise
// and stop using it to prioritise recrawls. Articles carry their own
// dateModified in JSON-LD; every other page uses the committed map
// scripts/lastmod.json (NOT git history: Cloudflare clones shallowly and the
// Astro migration moved every file). Refresh it with `npm run lastmod:update`.
const lastmodMap = await readLastmodMap();
function mapDate(url) {
  const entry = lastmodMap[url];
  if (entry?.date) return entry.date;
  console.warn(`lastmod: ${url} is not in scripts/lastmod.json, using today. Run npm run lastmod:update.`);
  return today;
}
const postModified = new Map(posts.map((post) => [post.url, post.modified]));
// The /blog/ listing is wholly generated, so a source hash can never advance:
// its lastmod is the newest guide date it lists (dateModified, else datePublished).
const newestPost = posts.map((post) => post.modified).sort().at(-1);
const lastmodFor = (url) => (url === '/blog/' ? newestPost : postModified.get(url) || mapDate(url));

const entries = [...sitemapUrls.map((url) => ({ url, priority: url === '/' ? '1.0' : '0.8', changefreq: url === '/' ? 'weekly' : 'monthly' })),
  { url: '/blog/', priority: '0.9', changefreq: 'weekly' }];
// /gallery lists every photo of src/data/gallery.json as an image sitemap entry
// (xmlns:image), so Google Images can find the photos and their captions.
const galleryImages = galleryOrder(loadManifest());
const imageTags = (url) => (url !== '/gallery' ? '' : galleryImages.map((p) => `\n    <image:image>\n      <image:loc>${esc(absUrl(p.full.url))}</image:loc>\n      <image:caption>${esc(p.caption)}</image:caption>\n    </image:image>`).join(''));
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${entries.map(({ url, priority, changefreq }) => `  <url>\n    <loc>${siteUrl}${url}</loc>\n    <lastmod>${lastmodFor(url)}</lastmod>\n    <changefreq>${changefreq}</changefreq>\n    <priority>${priority}</priority>${imageTags(url)}\n  </url>`).join('\n')}\n</urlset>\n`;
await writeFile(join(root, 'public/sitemap.xml'), sitemap);

// RSS feed. Feed readers are a small audience here, but an always-current feed
// is a cheap, machine-readable "what changed" endpoint: Bing/IndexNow, AI
// crawlers and aggregators all consume it, and it is one more discovery path
// that does not depend on Google indexing us first.
const rfc822 = (date) => new Date(`${date}T06:00:00+06:00`).toUTCString();
const feedItems = posts.slice(0, 25).map((post) => `    <item>
      <title>${esc(post.title)}</title>
      <link>${siteUrl}${post.url}</link>
      <guid isPermaLink="true">${siteUrl}${post.url}</guid>
      <pubDate>${rfc822(post.date)}</pubDate>
      <description>${esc(post.description)}</description>
    </item>`).join('\n');
const feed = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>খামারভেস্ট সাইলেজ, খামারি গাইড</title>
    <link>${siteUrl}/blog/</link>
    <atom:link href="${siteUrl}/feed.xml" rel="self" type="application/rss+xml"/>
    <description>ভুট্টা সাইলেজ, গরুর খাদ্য ও খামার ব্যবস্থাপনা নিয়ে বাংলা গাইড।</description>
    <language>bn-BD</language>
    <lastBuildDate>${rfc822(posts[0]?.modified || today)}</lastBuildDate>
${feedItems}
  </channel>
</rss>
`;
await writeFile(join(root, 'public/feed.xml'), feed.normalize('NFC'));

console.log(`Published index for ${posts.length} article(s) and refreshed sitemap.xml + feed.xml.`);
