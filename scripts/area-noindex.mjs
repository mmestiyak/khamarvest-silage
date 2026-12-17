// Single source of truth for district pages kept OUT of Google's index.
//
// Owner decision 2026-12-17: the 42 /area/silage-* pages are near-identical
// templates (doorway-page risk). Search Console (90 days) shows most earn real
// clicks, so 28 stay indexed and these 14 weak ones (3 clicks or fewer in 90
// days) get `<meta name="robots" content="noindex, follow">`. They stay live
// and linked for visitors; their canonical stays self-referencing (same as
// /guide-book and /form). They are left out of sitemap.xml, llms.txt,
// llms-full.txt and IndexNow submissions.
//
// To restore a district: remove it from this list once it has a real delivery
// or real traffic (ideally a dated "সাম্প্রতিক ডেলিভারি" line, owner-confirmed),
// then rebuild and add it back to llms.txt / llms-full.txt by hand.
//
// Owner rule: no NEW district pages until the kept ones gain real local
// details. scripts/check-site.mjs fails on any area page that is not in the
// known set below (ALLOWED_DISTRICT_COUNT / KNOWN_DISTRICTS in the checker).
export const NOINDEX_DISTRICTS = [
  'joypurhat', 'chuadanga', 'habiganj', 'sherpur', 'satkhira', 'faridpur', 'jhenaidah',
  'coxsbazar', 'chapainawabganj', 'dhaka', 'panchagarh', 'lalmonirhat', 'netrokona', 'meherpur',
];
export const isNoindexDistrict = (slug) => NOINDEX_DISTRICTS.includes(slug);
