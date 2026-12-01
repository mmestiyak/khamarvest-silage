// Writes three trust blocks into the pages that need them. Run: npm run build:trust
// (part of npm run build, after the generators and before build:images, which
// wraps the <img> tags written here in <picture>).
//
// 1. photo-strip: four real photos of our own work, field to bag, on the
//    homepage, /about and every district page. Before this the site showed one
//    production photo per page, and a farmer weighing an unknown online seller
//    had no way to see that the silage, the machine and the people are real.
// 2. buy-steps: "how buying works" in three steps on the homepage, right after
//    the price. The facts (message, confirmation call with the transport cost,
//    pay on delivery) were on the page but scattered across four sections.
//    District pages already carry their own district-specific steps.
// 3. mid-guide: a "how many bags?" box with the calculator and the same three
//    steps, halfway through every guide about silage itself. On a phone the
//    only order link in a guide sat after 11-13 screens of reading. Health and
//    general guides do not get it: an order box in a mastitis guide is pushy.
//
// 5. farmer-profile (2026-11-25): the merged two-step form that replaces 4 and 4b on the homepage and district
//    pages (guides keep them). See profileCard below.
// 4b. shared-delivery: "অল্প বস্তা? একসাথে ডেলিভারিতে যোগ দিন" form (homepage, district pages, price guide)
// 4. advance-booking: the "নতুন মৌসুমের সাইলেজ: আগে থেকে জানিয়ে রাখুন" form
//    (owner decision 2026-10-27, see AGENTS.md) on the homepage after the buy
//    steps, on every district page after the FAQ, and in four harvest-season
//    guides before the FAQ. It never touches the callback form: on district
//    pages the FAQ sits between them, in guides the references do.
//
// 6. reviews (/review feature): approved farmer reviews on /about, from scripts/reviews.json (written by
//    npm run reviews:sync from the owner's private sheet). Renders NOTHING while the file has no
//    approved review, so the page never shows an empty or invented block. All visitor text is
//    HTML-escaped. No review JSON-LD on purpose (see AGENTS.md).
//
// Idempotent: each block is stripped and rewritten on every run.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { product } from './product.mjs';
import { CALL_TEL, WA_NUMBER } from './contact.mjs';

const root = process.cwd();
const PAGES = join(root, 'src/pages');
const block = (name, body) => `<!-- ${name}:start -->\n${body}\n<!-- ${name}:end -->`;
const strip = (html, name) => html.replace(new RegExp(`[ \\t]*<!-- ${name}:start -->[\\s\\S]*?<!-- ${name}:end -->\\n{0,2}`, 'g'), '');
const link = 'font-semibold text-[#0b6a3e] underline underline-offset-4';

const PHOTOS = [
  ['corn-harvest-1200', 900, 1200, 'দানা-ভরা ভুট্টা কাটা হচ্ছে', '১. দানা আসার পর সঠিক সময়ে ভুট্টা কাটা'],
  ['silage-production-1400', 1400, 1050, 'মাঠে মেশিনে ভুট্টা চপ করা হচ্ছে', '২. মাঠেই মেশিনে আস্ত গাছ কুচি করা'],
  ['silage-bagging-1200', 900, 1200, 'কুচি করা ভুট্টা সাথে সাথে বস্তায় ভরা হচ্ছে', '৩. সাথে সাথে এয়ারটাইট বস্তায় ভরা'],
  ['silage-closeup-1200', 1200, 900, 'কাছ থেকে তৈরি ভুট্টা সাইলেজ, দানাসহ', '৪. যা আপনার খামারে পৌঁছায়: দানাসহ কুচি করা গাছ'],
];

const photoStrip = `      <section data-cta="photo_strip" class="mx-auto mt-9 w-full max-w-5xl">
        <h2 class="text-2xl font-bold text-[#123b28]">মাঠ থেকে বস্তা পর্যন্ত, আমাদের নিজেদের কাজ</h2>
        <p class="mt-2 text-base leading-7 text-[#456451]">এগুলো আমাদের নিজেদের মাঠ আর কাজের ছবি, কোনো স্টক ছবি নয়।</p>
        <div class="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
${PHOTOS.map(([f, w, h, alt, cap]) => `          <figure><img src="/img/${f}.jpeg" alt="${alt}, খামারভেস্ট সাইলেজ" width="${w}" height="${h}" loading="lazy" decoding="async" class="aspect-[4/3] w-full rounded-xl object-cover shadow-sm"><figcaption class="mt-2 text-sm leading-6 text-[#33483a]">${cap}</figcaption></figure>`).join('\n')}
        </div>
        <p class="mt-3 text-base text-[#456451]"><a href="https://www.youtube.com/shorts/n8sSOV0KQ64" target="_blank" rel="noopener" class="${link}">পুরো কাজ ভিডিওতে দেখুন</a> · <a href="/about" class="${link}">আমরা কারা</a></p>
      </section>`;

const steps = [
  ['১. মেসেজ বা কল', 'নাম, ঠিকানা আর কত বস্তা লাগবে জানান। কোনো ন্যূনতম অর্ডার নেই, এক বস্তাও নেওয়া যায়।'],
  ['২. কনফার্মেশন কল', 'পরিবহনসহ মোট খরচ আর ডেলিভারির তারিখ আগেই জানানো হয়। পরে বাড়তি কিছু নেই।'],
  ['৩. বস্তা হাতে পেয়ে টাকা', 'আগে কোনো টাকা নয়। নগদে, বা শুধু খামারভেস্টের নিজের নামের ব্যাংক অ্যাকাউন্টে।'],
];

// Styled to match the homepage hero and price section (owner, 2026-11-21): site font, calm cards, hero buttons.
const buySteps = `  <section data-cta="buy_steps" class="bg-white px-[10px] pb-16 font-hind md:pb-20">
    <div class="mx-auto max-w-[1140px]">
      <h2 class="text-center font-semibold text-[rgb(14,124,75)] text-[30px] leading-[1.35] md:text-[44px] md:leading-[1.3]">কীভাবে কিনবেন, ৩ ধাপে</h2>
      <ol class="mt-8 grid gap-5 md:grid-cols-3">
${steps.map(([t, d]) => `        <li class="rounded-2xl border border-[#0b5b38]/10 bg-[#fafefb] p-6 text-[17px] leading-[32px] text-[#4b5a51] md:p-7 md:text-[18px] md:leading-[34px]"><strong class="mb-2 block text-[19px] font-bold leading-[1.4] text-[rgb(14,124,75)] md:text-[20px]">${t}</strong>${d}</li>`).join('\n')}
      </ol>
      <div class="mt-8 flex flex-wrap justify-center gap-3">
        <a href="https://wa.me/${WA_NUMBER}" target="_blank" rel="noopener" class="inline-flex min-h-12 items-center whitespace-nowrap rounded-[8px] bg-[#ea580c] px-5 py-3 text-[17px] font-medium leading-none text-white transition hover:-translate-y-0.5">WhatsApp-এ মেসেজ পাঠান</a>
        <a href="tel:${CALL_TEL}" class="inline-flex min-h-12 items-center whitespace-nowrap rounded-[8px] border-2 border-[rgb(0,105,68)] bg-[rgb(0,105,68)] px-5 py-3 text-[17px] font-medium leading-none text-white transition hover:-translate-y-0.5">কল করুন</a>
      </div>
    </div>
  </section>`;

const midGuide = `          <aside data-cta="mid_guide" class="mt-9 rounded-2xl border border-[#0b5b38]/20 bg-[#eaf5eb] p-5 sm:p-6">
            <p class="text-xl font-bold text-[#123b28]">আপনার খামারে কত বস্তা লাগবে?</p>
            <p class="mt-2 text-base leading-7 text-[#33483a]">পশুর ধরন, সংখ্যা আর কত দিন, এই তিনটা বসালেই <a href="/tools/silage-calculator" class="${link}">সাইলেজ ক্যালকুলেটর</a> দৈনিক কেজি, মোট বস্তা আর খরচ বলে দেবে। খামারভেস্ট সাইলেজ ${product.perKgBn} টাকা কেজি, ${product.bagKgBn} কেজির বস্তা ${product.bagPriceBn} টাকা।</p>
            <p class="mt-3 text-base leading-7 text-[#33483a]"><strong>কেনার নিয়ম:</strong> মেসেজ বা কল → কনফার্মেশন কলে পরিবহনসহ মোট খরচ → বস্তা হাতে পেয়ে টাকা।</p>
            <div class="mt-4 flex flex-wrap gap-3">
              <a href="/tools/silage-calculator" class="inline-flex min-h-11 items-center rounded-xl bg-[#0b5b38] px-4 text-base font-bold text-white hover:bg-[#0e7c4b]">বস্তার হিসাব করুন</a>
              <a href="https://wa.me/${WA_NUMBER}" target="_blank" rel="noopener" class="inline-flex min-h-11 items-center rounded-xl border border-[#0b5b38]/40 bg-white px-4 text-base font-bold text-[#0b5b38] hover:bg-[#e7f3e9]">WhatsApp-এ জানুন</a>
            </div>
          </aside>`;

const fieldCls = 'mt-1 block min-h-11 w-full rounded-lg border border-[#6f8f7c] bg-white px-3 py-2 text-base font-normal text-black placeholder:text-[#6b7280]';
const labelCls = 'text-base font-semibold text-[#123b28]';
const optional = ' <span class="font-normal text-[#456451]">(ঐচ্ছিক)</span>';
// All 64 districts as a <select> (searchable via js/district-picker.js), so the Apps Script pools
// sign-ups on one exact spelling per district. Generator names that differ in spelling are mapped here.
const BD = JSON.parse(await readFile(join(root, 'scripts/bd-districts.json'), 'utf8'));
const SPELL = { 'নীলফামারী': 'নিলফামারী' };
const districtOptions = (sel = '') => {
  const want = SPELL[sel] || sel;
  if (want && !BD.some((d) => d.bn === want)) throw new Error(`district "${sel}" is not in scripts/bd-districts.json`);
  return `<option value="">জেলা বেছে নিন</option>` + BD.map((d) => `<option value="${d.bn}" data-en="${d.aliases}"${d.bn === want ? ' selected' : ''}>${d.bn}</option>`).join('') + `<option value="অন্য জেলা">অন্য জেলা</option>`;
};
const advanceCard = (district = '') => `<section id="advance-booking" data-cta="advance_booking" class="rounded-2xl border border-[#0b5b38]/25 bg-[#eaf5eb] p-5 sm:p-6">
        <h2 class="text-xl font-bold text-[#123b28] sm:text-2xl">নতুন মৌসুমের সাইলেজ: আগে থেকে জানিয়ে রাখুন</h2>
        <p class="mt-2 text-base leading-7 text-[#33483a]">ভুট্টা কাটা আর সাইলেজ তৈরি হয় ডিসেম্বর-জানুয়ারিতে, আর সেই সাইলেজ দিয়েই সারা বছরের সরবরাহ চলে। আপনার কত লাগবে আগে জানালে আমরা পরিমাণ ঠিক করে নিতে পারি। তৈরি হলে আপনাকে আগে ফোন করব। এখন কোনো টাকা দিতে হবে না, আর সারা বছরের সরবরাহের শর্ত ফোনে দুই পক্ষের সুবিধামতো ঠিক হবে।</p>
        <p class="mt-2 text-base leading-7 text-[#33483a]">দাম <!--=price-->${product.perKgBn}<!--/=--> টাকা কেজি (লোড পয়েন্টে, পরিবহন আলাদা), সারা বছর একই, ২০২৭ সাল পর্যন্ত। এটা জানিয়ে রাখার ফর্ম, বস্তা আটকে রাখার নিশ্চয়তা নয়।</p>
        <form data-booking-form onsubmit="event.preventDefault()" class="mt-4 grid gap-3 sm:grid-cols-2">
          <label class="${labelCls}">আপনার নাম${optional}<input name="name" autocomplete="name" class="${fieldCls}" placeholder="যেমন: রহিম উদ্দিন"></label>
          <label class="${labelCls}">মোবাইল নম্বর<input name="phone" required inputmode="tel" autocomplete="tel" class="${fieldCls}" placeholder="01XXXXXXXXX"></label>
          <div><label for="ab-district" class="${labelCls}">জেলা${optional}</label><select id="ab-district" name="district" class="${fieldCls}">${districtOptions(district)}</select></div>
          <label class="${labelCls}" for="ab-upazila">উপজেলা${optional}<input id="ab-upazila" name="upazila" autocomplete="address-level2" class="${fieldCls}" placeholder="যেমন: শেরপুর"></label>
          <label class="${labelCls} sm:col-span-2" for="ab-address">গ্রাম / বাড়ির ঠিকানা${optional}<input id="ab-address" name="address" autocomplete="street-address" class="${fieldCls}" placeholder="যেমন: গ্রাম, ইউনিয়ন বা কাছের বাজার"></label>
          <label class="${labelCls}">গরুর সংখ্যা${optional}<input name="animals" inputmode="numeric" class="${fieldCls}" placeholder="যেমন: ১৫"></label>
          <label class="${labelCls}">মাসে আনুমানিক কত বস্তা${optional}<input name="bags" inputmode="numeric" class="${fieldCls}" placeholder="যেমন: ২০"></label>
          <label class="${labelCls}">কোন মাসগুলোতে লাগবে${optional}<input name="months" class="${fieldCls}" placeholder="যেমন: সারা বছর, বা মার্চ থেকে জুন"></label>
          <label class="flex min-h-11 items-start gap-3 text-base font-semibold text-[#123b28] sm:col-span-2"><input type="checkbox" name="yearly" class="mt-1 h-6 w-6 shrink-0 accent-[#0b5b38]"><span>সারা বছরের সাইলেজ আমার জন্য পরিকল্পনায় রাখুন</span></label>
          <label class="${labelCls} sm:col-span-2">কিছু জানাতে চান?${optional}<textarea name="note" rows="2" class="${fieldCls}"></textarea></label>
          <input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="hidden">
          <button type="submit" class="min-h-11 rounded-xl bg-[#0b5b38] px-5 py-3 text-base font-bold text-white hover:bg-[#0e7c4b] disabled:opacity-60 sm:col-span-2 sm:justify-self-start">আগে থেকে জানিয়ে রাখুন</button>
          <p class="text-sm text-[#456451] sm:col-span-2">নাম আর নম্বর শুধু এই যোগাযোগের জন্য আমাদের কাছে থাকে।</p>
          <p data-lead-status hidden role="status" class="rounded-lg bg-white p-3 font-semibold text-[#0b5b38] sm:col-span-2">পেয়েছি, ধন্যবাদ। নতুন মৌসুমের সাইলেজ তৈরি হলে আমরা আপনাকে এই নম্বরে আগে ফোন করব। এখন কোনো টাকা লাগবে না।<span class="mt-1 block font-normal">অপেক্ষার সময় আরও জানতে খামারিদের <a href="https://www.facebook.com/groups/3200411093487700" target="_blank" rel="noopener" data-cta="fb_group" class="underline underline-offset-2">Silage BD ফেসবুক গ্রুপে</a> যোগ দিন।</span></p>
        </form>
        <script src="/js/district-picker.js" defer is:inline></script>
      </section>`;
// Homepage only: restyle the cards to match the hero, price and buy-steps sections
// (owner, 2026-11-21). District pages and guides keep the original look.
const homeTheme = (html) => {
  const swaps = [
    ['bg-white px-4 pb-10', 'bg-white px-[10px] pb-16 md:pb-20'],
    [/rounded-2xl border border-\[#0b5b38\]\/25 bg-\[#(?:eaf5eb|f3f8ee)\] p-5 sm:p-6/g, 'rounded-2xl border border-[#0b5b38]/10 bg-[#fafefb] p-6 font-hind md:p-10'],
    [/text-xl font-bold text-\[#123b28\] sm:text-2xl/g, 'text-[24px] font-semibold leading-[1.35] text-[rgb(14,124,75)] md:text-[32px]'],
    [/mt-2 text-base leading-7 text-\[#33483a\]/g, 'mt-3 text-[17px] leading-[32px] text-[#4b5a51] md:text-[18px] md:leading-[34px]'],
    [/mt-4 grid gap-3 sm:grid-cols-2/g, 'mt-6 grid gap-x-5 gap-y-4 sm:grid-cols-2'],
    [/mt-1 block min-h-11 w-full rounded-lg border border-\[#6f8f7c\] bg-white px-3 py-2/g, 'mt-2 block min-h-12 w-full rounded-[8px] border border-[#6f8f7c] bg-white px-4 py-2.5'],
    [/min-h-11 rounded-xl bg-\[#0(?:e7c4b|b5b38)\] px-5 py-3 text-base font-bold text-white hover:bg-\[#0(?:b6a3e|e7c4b)\]/g, 'min-h-12 rounded-[8px] bg-[rgb(0,105,68)] px-6 py-3 text-[17px] font-medium leading-none text-white transition hover:-translate-y-0.5'],
  ];
  for (const [from, to] of swaps) {
    const next = html.replace(from, to);
    if (next === html) throw new Error(`homeTheme: pattern not found: ${from}`);
    html = next;
  }
  return html;
};
const advanceGuide = advanceCard().replace('<section id="advance-booking"', '<section id="advance-booking"').replace(/^/, '          ').replace('data-cta="advance_booking" class="', 'data-cta="advance_booking" class="mt-11 ');
const ADVANCE_GUIDES = ['silage-er-jonno-vutta-chash', 'silage-kinben-naki-nije-banaben', 'shiter-jonno-silage-mojud', 'silage-ki-kivabe-toiri-upokarita'].map((s) => `blog/${s}.astro`);

// Shared delivery ("একসাথে ডেলিভারি"): farmers who want only a few bags leave their need,
// the owner pools them per district and sends one truck. No dates, no amounts, no counter.
const sharedCard = (district = '') => `<section id="shared-delivery" data-cta="shared_delivery" class="rounded-2xl border border-[#0b5b38]/25 bg-[#f3f8ee] p-5 sm:p-6">
        <h2 class="text-xl font-bold text-[#123b28] sm:text-2xl">অল্প বস্তা? একসাথে ডেলিভারিতে যোগ দিন</h2>
        <p class="mt-2 text-base leading-7 text-[#33483a]">খামারভেস্ট সাইলেজে ন্যূনতম অর্ডার নেই, এক বস্তাও নিতে পারেন। তবে অল্প বস্তার জন্য আলাদা গাড়ি গেলে কেজিপ্রতি পরিবহন খরচ বেশি পড়ে। একই এলাকার কয়েকজন খামারি একসাথে নিলে একটা গাড়িতেই সবার বস্তা যায়, তখন কেজিপ্রতি পরিবহন খরচ কমে আসে।</p>
        <p class="mt-2 text-base leading-7 text-[#33483a]">আপনার এলাকার অর্ডার একসাথে হলে আমরা ফোন করে ডেলিভারির তারিখ আর মোট খরচ জানাব। এখন কোনো টাকা লাগবে না, আর আগাম টাকা আমরা কখনোই নিই না। এটা জানিয়ে রাখার ফর্ম।</p>
        <p class="mt-2 text-base leading-7 text-[#33483a]">এখনই লাগবে? তাহলে <a href="https://wa.me/${WA_NUMBER}" target="_blank" rel="noopener" class="${link}">সরাসরি WhatsApp-এ অর্ডার করুন</a>।</p>
        <form data-shared-delivery-form onsubmit="event.preventDefault()" class="mt-4 grid gap-3 sm:grid-cols-2">
          <label class="${labelCls}">আপনার নাম${optional}<input name="name" autocomplete="name" class="${fieldCls}" placeholder="যেমন: রহিম উদ্দিন"></label>
          <label class="${labelCls}">মোবাইল নম্বর<input name="phone" required inputmode="tel" autocomplete="tel" class="${fieldCls}" placeholder="01XXXXXXXXX"></label>
          <div><label for="sd-district" class="${labelCls}">জেলা</label><select id="sd-district" name="district" required class="${fieldCls}">${districtOptions(district)}</select></div>
          <label class="${labelCls}" for="sd-upazila">উপজেলা${optional}<input id="sd-upazila" name="upazila" autocomplete="address-level2" class="${fieldCls}" placeholder="যেমন: ঈশ্বরদী"></label>
          <label class="${labelCls} sm:col-span-2" for="sd-address">গ্রাম / বাড়ির ঠিকানা${optional}<input id="sd-address" name="address" autocomplete="street-address" class="${fieldCls}" placeholder="যেমন: গ্রাম, ইউনিয়ন বা কাছের বাজার"></label>
          <label class="${labelCls}">কত বস্তা লাগবে (৫০ কেজির বস্তা)<input name="bags" type="number" min="1" required inputmode="numeric" class="${fieldCls}" placeholder="যেমন: ১০"></label>
          <label class="${labelCls}">কবে লাগবে<select name="when" class="${fieldCls}"><option value="যেকোনো সময়">যেকোনো সময়</option><option value="এই মাসে">এই মাসে</option><option value="আগামী মাসে">আগামী মাসে</option></select></label>
          <input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="hidden">
          <button type="submit" class="min-h-11 rounded-xl bg-[#0e7c4b] px-5 py-3 text-base font-bold text-white hover:bg-[#0b6a3e] disabled:opacity-60 sm:col-span-2 sm:justify-self-start">একসাথে ডেলিভারিতে যোগ দিন</button>
          <p class="text-sm text-[#456451] sm:col-span-2">নাম আর নম্বর শুধু এই যোগাযোগের জন্য আমাদের কাছে থাকে।</p>
          <p data-lead-status hidden role="status" class="rounded-lg bg-white p-3 font-semibold text-[#0b5b38] sm:col-span-2">পেয়েছি, ধন্যবাদ। আপনার এলাকার অর্ডার একসাথে হলে আমরা এই নম্বরে ফোন করে তারিখ আর মোট খরচ জানাব। এখন কোনো টাকা লাগবে না।<span class="mt-1 block font-normal">অপেক্ষার সময় আরও জানতে খামারিদের <a href="https://www.facebook.com/groups/3200411093487700" target="_blank" rel="noopener" data-cta="fb_group" class="underline underline-offset-2">Silage BD ফেসবুক গ্রুপে</a> যোগ দিন।</span></p>
        </form>
        <script src="/js/district-picker.js" defer is:inline></script>
      </section>`;
const sharedGuide = '          ' + sharedCard().replace('data-cta="shared_delivery" class="', 'data-cta="shared_delivery" class="mt-11 ');

// Farmer profile ("খামারি প্রোফাইল", phase 1, owner 2026-11-25): ONE two-step form that replaces the
// advance-booking, shared-delivery and callback boxes on the HOMEPAGE and every DISTRICT page.
// Guides, /courier and /form keep their own forms for now so lead counts can be compared.
// Step 1 (mobile + district) is saved at once by js/leads.js; step 2 (everything else, all optional)
// updates the same lead by lead_id. Rules: nothing to pay, no stock/urgency/offer wording, no counter.
// SMS_PROMISE: flip to true only once the owner really sends SMS; it changes the promise wording to
// "ফোন ও SMS-এ" and the stored consent flag (contact_ok) from "phone" to "phone,sms". Then run npm run build.
const SMS_PROMISE = false;
const profilePromise = SMS_PROMISE
  ? 'নতুন মৌসুমের সাইলেজ তৈরি হলে বা সরবরাহ নিয়ে কোনো খবর থাকলে আমরা আপনাকে আগে ফোন ও SMS-এ জানাব। কোনো টাকা দিতে হবে না। নম্বর শুধু খামারভেস্টের খবর জানাতে ব্যবহার হবে, অন্য কাউকে দেওয়া হবে না।'
  : 'নতুন মৌসুমের সাইলেজ তৈরি হলে বা সরবরাহ নিয়ে কোনো খবর থাকলে আমরা আপনাকে আগে ফোন করব। কোনো টাকা দিতে হবে না। নম্বর শুধু খামারভেস্টের খবর জানাতে ব্যবহার হবে, অন্য কাউকে দেওয়া হবে না।';
const profileCard = (district = '') => `<section id="farmer-profile" data-cta="farmer_profile" class="rounded-2xl border border-[#0b5b38]/25 bg-[#eaf5eb] p-5 sm:p-6">
        <h2 class="text-xl font-bold text-[#123b28] sm:text-2xl">খামারি প্রোফাইল: নতুন মৌসুমের সাইলেজের খবর আগে পান</h2>
        <p class="mt-2 text-base leading-7 text-[#33483a]">ভুট্টা কাটা আর সাইলেজ তৈরি হয় ডিসেম্বর-জানুয়ারিতে, আর সেই সাইলেজ দিয়েই সারা বছরের সরবরাহ চলে। শুধু মোবাইল নম্বর আর জেলা দিন, বাকি তথ্য চাইলে পরে দিতে পারবেন।</p>
        <p class="mt-2 text-base leading-7 text-[#33483a]">দাম <!--=price-->${product.perKgBn}<!--/=--> টাকা কেজি (লোড পয়েন্টে, পরিবহন আলাদা), সারা বছর একই, ২০২৭ সাল পর্যন্ত। এটা জানিয়ে রাখার ফর্ম, বস্তা আটকে রাখার নিশ্চয়তা নয়। এখনই লাগবে? তাহলে <a href="https://wa.me/${WA_NUMBER}" target="_blank" rel="noopener" class="${link}">সরাসরি WhatsApp-এ অর্ডার করুন</a>।</p>
        <form data-farmer-profile onsubmit="event.preventDefault()" class="mt-4 grid gap-3 sm:grid-cols-2">
          <label class="${labelCls}">মোবাইল নম্বর<input name="phone" required inputmode="tel" autocomplete="tel" class="${fieldCls}" placeholder="01XXXXXXXXX"></label>
          <div><label for="fp-district" class="${labelCls}">জেলা</label><select id="fp-district" name="district" required class="${fieldCls}">${districtOptions(district)}</select></div>
          <input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="hidden">
          <input type="hidden" name="contact_ok" value="${SMS_PROMISE ? 'phone,sms' : 'phone'}">
          <button type="submit" data-fp-step1-btn class="min-h-11 rounded-xl bg-[#0b5b38] px-5 py-3 text-base font-bold text-white hover:bg-[#0e7c4b] disabled:opacity-60 sm:col-span-2 sm:justify-self-start">নতুন মৌসুমের সাইলেজের খবর পেতে নাম লেখান</button>
          <p class="text-base leading-7 text-[#33483a] sm:col-span-2">${profilePromise}</p>
          <p data-fp-saved hidden role="status" tabindex="-1" class="rounded-lg bg-white p-3 font-semibold text-[#0b5b38] sm:col-span-2">আপনার নম্বর রাখা হয়েছে। নিচের তথ্যগুলো দিলে আমরা আপনার খামারের ঠিক হিসাব করে ফোন করতে পারব (ঐচ্ছিক)।</p>
          <div data-fp-step2 hidden class="grid gap-3 sm:col-span-2 sm:grid-cols-2">
            <label class="${labelCls}">আপনার নাম${optional}<input name="name" autocomplete="name" class="${fieldCls}" placeholder="যেমন: রহিম উদ্দিন"></label>
            <label class="${labelCls}">খামারের নাম${optional}<input name="farm_name" class="${fieldCls}" placeholder="যেমন: রহিম ডেইরি ফার্ম"></label>
            <label class="${labelCls}" for="fp-upazila">উপজেলা${optional}<input id="fp-upazila" name="upazila" autocomplete="address-level2" class="${fieldCls}" placeholder="যেমন: শেরপুর"></label>
            <label class="${labelCls}" for="fp-address">গ্রাম / বাড়ির ঠিকানা${optional}<input id="fp-address" name="address" autocomplete="street-address" class="${fieldCls}" placeholder="যেমন: গ্রাম, ইউনিয়ন বা কাছের বাজার"></label>
            <fieldset class="sm:col-span-2"><legend class="${labelCls}">কয়টা পশু আছে?${optional}</legend>
              <div class="grid grid-cols-3 gap-2">
                <label class="text-base font-normal text-[#123b28]">গরু<input name="cows" inputmode="numeric" class="${fieldCls}" placeholder="০"></label>
                <label class="text-base font-normal text-[#123b28]">ছাগল / ভেড়া<input name="goats" inputmode="numeric" class="${fieldCls}" placeholder="০"></label>
                <label class="text-base font-normal text-[#123b28]">মহিষ<input name="buffalo" inputmode="numeric" class="${fieldCls}" placeholder="০"></label>
              </div>
            </fieldset>
            <label class="${labelCls}">মাসে আনুমানিক কত বস্তা${optional}<input name="bags" inputmode="numeric" class="${fieldCls}" placeholder="যেমন: ২০"></label>
            <label class="${labelCls}">কখন লাগবে${optional}<select name="when" class="${fieldCls}"><option value="যেকোনো সময়">যেকোনো সময়</option><option value="এই মাসে">এই মাসে</option><option value="আগামী মাসে">আগামী মাসে</option></select></label>
            <label class="flex min-h-11 items-start gap-3 text-base font-semibold text-[#123b28] sm:col-span-2"><input type="checkbox" name="shared_delivery" class="mt-1 h-6 w-6 shrink-0 accent-[#0b5b38]"><span>অল্প বস্তা, অন্যদের সাথে একসাথে ডেলিভারিতে নিতে চাই<span class="block text-sm font-normal text-[#456451]">একই এলাকার কয়েকজন একসাথে নিলে একটা গাড়িতেই সবার বস্তা যায়, তাই কেজিপ্রতি পরিবহন খরচ কমে আসে। কবে গাড়ি যাবে আর মোট খরচ কত, তা ফোনে জানানো হবে।</span></span></label>
            <label class="flex min-h-11 items-start gap-3 text-base font-semibold text-[#123b28] sm:col-span-2"><input type="checkbox" name="yearly" class="mt-1 h-6 w-6 shrink-0 accent-[#0b5b38]"><span>সারা বছরের সাইলেজ আমার জন্য পরিকল্পনায় রাখুন</span></label>
            <label class="${labelCls} sm:col-span-2">কিছু জানাতে চান?${optional}<textarea name="note" rows="2" class="${fieldCls}"></textarea></label>
            <button type="submit" data-fp-step2-btn class="min-h-11 rounded-xl bg-[#0b5b38] px-5 py-3 text-base font-bold text-white hover:bg-[#0e7c4b] disabled:opacity-60 sm:col-span-2 sm:justify-self-start">তথ্য জমা দিন</button>
          </div>
          <p data-fp-done hidden role="status" tabindex="-1" class="rounded-lg bg-white p-3 font-semibold text-[#0b5b38] sm:col-span-2">ধন্যবাদ, আপনার তথ্য যোগ হয়েছে। নতুন মৌসুমের সাইলেজ তৈরি হলে বা সরবরাহ নিয়ে কোনো খবর থাকলে আমরা আপনাকে আগে ফোন করব। কোনো টাকা লাগবে না।<span class="mt-1 block font-normal">অপেক্ষার সময় আরও জানতে খামারিদের <a href="https://www.facebook.com/groups/3200411093487700" target="_blank" rel="noopener" data-cta="fb_group" class="underline underline-offset-2">Silage BD ফেসবুক গ্রুপে</a> যোগ দিন।</span></p>
        </form>
        <script src="/js/district-picker.js" defer is:inline></script>
      </section>`;
const profileHome = homeTheme(`  <div class="bg-white px-4 pb-10">
    <div class="mx-auto max-w-[1140px]">
      ${profileCard()}
    </div>
  </div>`);
const districtNames = {};
for (const m of (await readFile(join(root, 'scripts/generate-area-pages.mjs'), 'utf8')).matchAll(/\{ name: '([^']+)', loc: '[^']+', slug: '([^']+)'/g)) districtNames[m[2]] = m[1];

async function update(file, fn) {
  const path = join(PAGES, file);
  const before = await readFile(path, 'utf8');
  const after = fn(before);
  if (after !== before) await writeFile(path, after);
  return after !== before;
}

// Insert `text` immediately before the first match of `anchor`, or throw: a
// silently missing block is exactly the failure this file exists to prevent.
function before(html, anchor, text, file) {
  const m = html.match(anchor);
  if (!m) throw new Error(`${file}: anchor not found: ${anchor}`);
  return html.slice(0, m.index) + text + '\n\n' + html.slice(m.index);
}

let changed = 0;

// ---- reviews (approved, from scripts/reviews.json; empty file = no block) ----
const BNUM = (n) => String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]);
const BN_MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
const escHtml = (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
let REVIEWS = [];
try { REVIEWS = JSON.parse(await readFile(join(root, 'scripts/reviews.json'), 'utf8')); } catch { REVIEWS = []; }
if (!Array.isArray(REVIEWS)) throw new Error('scripts/reviews.json must be an array');
REVIEWS = REVIEWS.filter((r) => r && r.name && Number.isInteger(r.stars) && r.stars >= 1 && r.stars <= 5);
const starRow = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);
const reviewsBlock = REVIEWS.length ? (() => {
  const avg = REVIEWS.reduce((a, r) => a + r.stars, 0) / REVIEWS.length;
  const avgTxt = BNUM(avg.toFixed(1));
  const cards = REVIEWS.map((r) => {
    const m = /^(\d{4})-(\d{2})/.exec(r.date || '');
    const when = m ? `${BN_MONTHS[Number(m[2]) - 1]} ${BNUM(m[1])}` : '';
    const where = [r.upazila, r.district].filter(Boolean).join(', ');
    return `          <li class="rounded-xl border border-[#0b5b38]/10 bg-white p-4">
            <p class="text-xl leading-none text-[#d68a00]" role="img" aria-label="${BNUM(r.stars)} তারা, ৫ এর মধ্যে">${starRow(r.stars)}</p>${r.comment ? `
            <p class="mt-2 whitespace-pre-line text-base leading-7 text-[#33483a]">${escHtml(r.comment)}</p>` : ''}
            <p class="mt-2 text-sm text-[#456451]"><strong>${escHtml(r.name)}</strong>${where ? ', ' + escHtml(where) : ''}${when ? ' · ' + when : ''}</p>
          </li>`;
  }).join('\n');
  return `      <section data-cta="reviews" class="mx-auto mt-9 w-full max-w-5xl">
        <h2 class="text-2xl font-bold text-[#123b28]">খামারিদের মতামত</h2>
        <p class="mt-2 text-base leading-7 text-[#456451]">যাঁরা খামারভেস্টের সাইলেজ কিনেছেন, তাঁদের নিজের লেখা। শুধু নাম, জেলা আর মন্তব্য দেখানো হয়, মোবাইল নম্বর নয়। গড় ${avgTxt} তারা (${BNUM(REVIEWS.length)}টি মতামত)।</p>
        <ul class="mt-4 grid list-none gap-3 p-0 md:grid-cols-2">
${cards}
        </ul>
      </section>`;
})() : '';

// Homepage only: the photo strip styled like the restyled homepage sections (owner, 2026-11-21).
// /about and the district pages keep the original strip.
const homePhotoStrip = (() => {
  let html = `  <div class="bg-white px-4 pb-10">\n${photoStrip}\n  </div>`;
  const swaps = [
    ['bg-white px-4 pb-10', 'bg-white px-[10px] py-16 font-hind md:py-24'],
    ['class="mx-auto mt-9 w-full max-w-5xl"', 'class="mx-auto w-full max-w-[1140px] px-[10px]"'],
    ['text-2xl font-bold text-[#123b28]', 'text-center font-semibold text-[rgb(14,124,75)] text-[30px] leading-[1.35] md:text-[44px] md:leading-[1.3]'],
    ['mt-2 text-base leading-7 text-[#456451]', 'mt-4 text-center text-[18px] leading-[32px] text-[#4b5a51] md:text-[20px]'],
    ['mt-4 grid grid-cols-2 gap-3 md:grid-cols-4', 'mt-10 grid grid-cols-2 gap-5 md:grid-cols-4'],
    [/aspect-\[4\/3\] w-full rounded-xl object-cover shadow-sm/g, 'aspect-[4/5] w-full rounded-2xl object-cover'],
    [/mt-2 text-sm leading-6 text-\[#33483a\]/g, 'mt-3 text-[16px] leading-[26px] text-[#33483a]'],
    ['mt-3 text-base text-[#456451]', 'mt-8 text-center text-[17px] text-[#456451]'],
  ];
  for (const [from, to] of swaps) {
    const next = html.replace(from, to);
    if (next === html) throw new Error(`homePhotoStrip: pattern not found: ${from}`);
    html = next;
  }
  return html;
})();

changed += await update('index.astro', (h) => {
  h = strip(strip(strip(strip(strip(h, 'photo-strip'), 'buy-steps'), 'advance-booking'), 'shared-delivery'), 'farmer-profile');
  h = before(h, /[ \t]*<!-- ═+ SECTION 3 · /, block('buy-steps', buySteps) + '\n\n' + block('farmer-profile', profileHome), 'index.astro');
  h = before(h, /[ \t]*<!-- ═+ DELIVERY AREAS/, block('photo-strip', homePhotoStrip), 'index.astro');
  return h;
});

changed += await update('about.astro', (h) => {
  h = before(strip(strip(h, 'photo-strip'), 'reviews'), /[ \t]*<h2 id="how"/, block('photo-strip', photoStrip), 'about.astro');
  return reviewsBlock ? before(h, /[ \t]*<h2 id="how"/, block('reviews', reviewsBlock), 'about.astro') : h;
});

for (const f of (await readdir(join(PAGES, 'area'))).filter((f) => /^silage-.+\.astro$/.test(f))) {
  const file = `area/${f}`;
  changed += await update(file, (h) => {
    h = before(strip(strip(strip(strip(h, 'photo-strip'), 'advance-booking'), 'shared-delivery'), 'farmer-profile'), /[ \t]*<h2[^>]*>[^<]*থেকে অর্ডারের নিয়ম/, block('photo-strip', photoStrip), file);
    const dn = districtNames[f.replace(/^silage-|\.astro$/g, '')];
    if (!dn) throw new Error(`${file}: district name not found in generator`);
    // The profile card sits where the callback box used to (before the bags table).
    return before(h, /[ \t]*<h2 class="mt-9 text-2xl font-bold text-\[#123b28\]">কত বস্তা লাগবে\?<\/h2>/, block('farmer-profile', '      ' + profileCard(dn).replace('data-cta="farmer_profile" class="', 'data-cta="farmer_profile" class="mt-6 ')), file);
  });
}

// Guides about silage itself: the slug says so. Placed before the article's
// third numbered section, which on a phone is roughly a third of the way down.
const guides = [
  ...(await readdir(join(PAGES, 'blog'))).filter((f) => f.endsWith('.astro') && f.includes('silage') && f !== 'index.astro').map((f) => `blog/${f}`),
  'vutta-silage-prothombar-khawano-rules.astro',
];
for (const file of guides) {
  changed += await update(file, (h) => {
    h = strip(h, 'mid-guide');
    const body = h.indexOf('<article');
    if (body < 0) return h;
    const ids = [...h.slice(body).matchAll(/[ \t]*<h2 id="/g)];
    if (ids.length < 4) return h; // too short for a mid-page box
    const at = body + ids[2].index;
    return h.slice(0, at) + block('mid-guide', midGuide) + '\n\n' + h.slice(at);
  });
}

for (const file of ADVANCE_GUIDES) {
  changed += await update(file, (h) => before(strip(h, 'advance-booking'), /[ \t]*<!-- faq:start -->/, block('advance-booking', advanceGuide), file));
}

changed += await update('blog/vutta-silage-dam-koto-kothay-kinben.astro', (h) => before(strip(h, 'shared-delivery'), /[ \t]*<!-- faq:start -->/, block('shared-delivery', sharedGuide), 'blog/vutta-silage-dam-koto-kothay-kinben.astro'));

console.log(`Trust blocks written into ${changed} page(s) (${guides.length} silage guides checked, ${REVIEWS.length} approved review(s)).`);
