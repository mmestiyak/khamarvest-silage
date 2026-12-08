// The one khamari.bd promo card (a free Bangla farm-accounts app, sister product).
// Used in four places, never two on one page: the calculator result (hidden until
// the visitor changes an input), the end of cattle feeding / fattening / cost
// guides (scripts/related-guides.mjs), and the order confirmation on /courier and
// /form. Footer text link lives in scripts/credit.mjs. Clicks fire the GA4 event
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
  order_thanks: {
    h: 'ডেলিভারি আসার আগে খামারের হিসাব গুছিয়ে নিন',
    p: 'খামারী অ্যাপে গরুপ্রতি খরচ, বিক্রি, লাভ আর কর্মীর বেতন লেখা যায়। ফ্রি, মোবাইলেই চলে, গুগল দিয়ে লগইন করা যায়।',
  },
};
export const KHAMARI_BUTTON = 'আজই খামারের হিসাব শুরু করুন';

// opts.hidden: render hidden; opts.reveal: CSS selector of the calculator; the
// card appears on the first input or click inside it (js/khamari.js).
export function khamariCard(placement, opts = {}) {
  const c = COPY[placement];
  if (!c) throw new Error(`khamariCard: unknown placement ${placement}`);
  const attrs = [`data-khamari-card="${placement}"`, opts.reveal ? `data-khamari-reveal="${opts.reveal}"` : '', opts.hidden ? 'hidden' : ''].filter(Boolean).join(' ');
  return `<aside ${attrs} class="mt-8 rounded-2xl border border-[#006A4E]/20 bg-[#f1f8f4] p-5 text-left print:hidden sm:p-6">
      <h2 class="font-hind text-lg font-bold leading-7 text-[#123b28]">${c.h}</h2>
      <p class="mt-1 text-[16px] leading-7 text-[#33483a]">${c.p}</p>
      <a href="${khamariUrl(placement)}" data-khamari="${placement}" class="mt-4 inline-flex min-h-11 items-center justify-center rounded-lg bg-[#006A4E] px-5 py-2.5 text-base font-bold text-white hover:bg-[#005a42]">${KHAMARI_BUTTON}</a>
    </aside>`;
}
