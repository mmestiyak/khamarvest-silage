// The one khamari.bd promo card (a free Bangla farm-accounts app, sister product).
// At most ONE card per page (a sidebar text link, the footer line and the profile
// thank-you line are not cards): the calculator result on the two /tools calculators
// (hidden until the visitor changes an input), (the home page carries no card, only the footer text link; khamariHomeSection is unused), the guides in
// KHAMARI_GUIDES (scripts/related-guides.mjs: after the article body, or mid-article
// for the cost-heavy ones), and the order confirmation on /courier and /form.
// Text links: guide sidebar (khamariSidebarLink), profile thank-you (khamariProfileLine),
// footer (scripts/credit.mjs). Clicks fire the GA4 event
// `khamari_click` with `placement` (public/js/khamari.js).
// Copy rules: spoken Bangla, no dashes, claims only what is true (free, phone,
// per-cow cost, sales and profit, staff and salary, Google sign-in).
export const KHAMARI_URL = 'https://khamari.bd/';
export const khamariUrl = (placement) => `${KHAMARI_URL}?utm_source=silage_khamarvest&utm_medium=referral&utm_campaign=khamari_launch&utm_content=${placement}`;

const COPY = {
  calculator: {
    h: 'খাবারের হিসাব তো হলো, এবার পুরো গরুর হিসাব',
    p: 'খামারী অ্যাপে প্রতিটা গরুর খাবার, ওষুধ, বেতন আর বিলের খরচ রোজ লেখা থাকে। বেচার সময় দেখবেন কোন গরুতে কত লাভ হলো। অ্যাপ ফ্রি, মোবাইলেই চলে।',
  },
  blog: {
    h: 'গরুর খরচ লিখে রাখেন কোথায়?',
    p: 'খাবার, ওষুধ, বেতন আর বিল, সব খরচ গরু ধরে ধরে খামারী অ্যাপে লেখা যায়। বিক্রির পর দেখুন কোন গরুতে লাভ হলো, কোনটায় লোকসান। ফ্রি, মোবাইলে চলে, গুগল দিয়ে লগইন করা যায়।',
  },
  home: {
    h: 'গরুর খরচের হিসাব রাখুন ফ্রি অ্যাপে',
    p: 'খাবার, ওষুধ, বেতন আর বিল, সব খরচ গরু ধরে লেখা যায়। বেচার পর দেখুন কোন গরুতে কত লাভ হলো।',
  },
  blog_mid: null, // same copy as blog, set below
  order_thanks: {
    h: 'ডেলিভারি আসার আগে খামারের হিসাব গুছিয়ে নিন',
    p: 'খামারী অ্যাপে গরুপ্রতি খরচ, বিক্রি, লাভ আর কর্মীর বেতন লেখা যায়। ফ্রি, মোবাইলেই চলে, গুগল দিয়ে লগইন করা যায়।',
  },
};
COPY.blog_mid = COPY.blog;
export const KHAMARI_BUTTON = 'আজই খামারের হিসাব শুরু করুন';

// opts.nofollow: rel="nofollow" on the button (generic CTA on a guide that already has a contextual khamari.bd link).
// opts.hidden: render hidden; opts.reveal: CSS selector of the calculator; the
// card appears on the first input or click inside it (js/khamari.js).
export function khamariCard(placement, opts = {}) {
  const c = COPY[placement];
  if (!c) throw new Error(`khamariCard: unknown placement ${placement}`);
  const attrs = [`data-khamari-card="${placement}"`, opts.reveal ? `data-khamari-reveal="${opts.reveal}"` : '', opts.hidden ? 'hidden' : ''].filter(Boolean).join(' ');
  return `<aside ${attrs} class="mt-8 rounded-2xl border border-[#006A4E]/20 bg-[#f1f8f4] p-5 text-left print:hidden sm:p-6">
      <h2 class="font-hind text-lg font-bold leading-7 text-[#123b28]">${c.h}</h2>
      <p class="mt-1 text-[16px] leading-7 text-[#33483a]">${c.p}</p>
      <a href="${khamariUrl(placement)}"${opts.nofollow ? ' rel="nofollow"' : ''} data-khamari="${placement}" class="mt-4 inline-flex min-h-11 items-center justify-center rounded-lg bg-[#006A4E] px-5 py-2.5 text-base font-bold text-white hover:bg-[#005a42]">${KHAMARI_BUTTON}</a>
    </aside>`;
}

// Home page: always visible, calm section right after the calculator (no card box).
export function khamariHomeSection() {
  const c = COPY.home;
  return `<section data-khamari-card="home" class="bg-[#f4f9f5] px-[10px] print:hidden">
    <div class="mx-auto flex max-w-[760px] flex-col items-center gap-3 py-10 text-center md:py-14">
      <h2 class="font-hind text-[24px] font-semibold leading-[1.35] text-[#123b28] md:text-[30px]">${c.h}</h2>
      <p class="font-hind text-[17px] leading-8 text-[#4b5a51] md:text-[18px]">${c.p}</p>
      <a href="${khamariUrl('home')}" data-khamari="home" class="mt-2 inline-flex min-h-12 items-center justify-center rounded-lg bg-[#006A4E] px-6 py-3 font-hind text-[17px] font-bold text-white hover:bg-[#005a42]">${KHAMARI_BUTTON}</a>
    </div>
  </section>`;
}

// Guide sidebar text link (only on KHAMARI_GUIDES pages), styled like its sibling links.
// Generic CTAs never pass link equity (owner, 2026-12-17): the sidebar link is always rel="nofollow".
export const khamariSidebarLink = () => `<a href="${khamariUrl('sidebar')}" rel="nofollow" data-khamari="sidebar" class="mt-3 block text-[16px] font-semibold leading-6 text-[#0b6a3e] underline underline-offset-4">গরুর পুরো খরচের হিসাব রাখুন (ফ্রি অ্যাপ) →</a>`;

// One line in the farmer-profile confirmation (text only, not a card).
export const khamariProfileLine = (cls = 'underline underline-offset-2') => `গরুর খরচের হিসাবও রাখতে চাইলে: <a href="${khamariUrl('profile_thanks')}" rel="nofollow" data-khamari="profile_thanks" class="${cls}">খামারী.বিডি (ফ্রি অ্যাপ)</a>`;
