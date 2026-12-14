// Shared helpers for the photo gallery (/gallery and the homepage marquee).
//
// The single source of truth is src/data/gallery.json. Both pages, the sitemap
// generator, the checker and scripts/photos-add.mjs read it through this file,
// so there is exactly one place that knows where the image variants live.
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

export const SITE = 'https://silage.khamarvest.com';

// Where the optimized variants are served from. ONE constant: to move the
// photos to an R2 custom domain later, change it to e.g.
// 'https://photos.khamarvest.com/gallery' and the pages, the image sitemap and
// the JSON-LD follow. GALLERY_DIR is where photos:add writes them on disk.
export const GALLERY_BASE = '/img/gallery';
export const GALLERY_DIR = join(process.cwd(), 'public/img/gallery');
export const MANIFEST_PATH = join(process.cwd(), 'src/data/gallery.json');

// Standard widths. photos:add also adds the photo's own width when it is not one
// of these (a 900 px wide portrait gets 480, 800 and 900), so nothing is upscaled.
export const WIDTHS = [480, 800, 1200, 1600];

export const STAGES = [
  { id: 'field', title: 'মাঠে ভুট্টা' },
  { id: 'chopping', title: 'চপ করা' },
  { id: 'bagging', title: 'বস্তায় ভরা' },
  { id: 'delivery', title: 'লোড ও ডেলিভারি' },
];
export const STAGE_IDS = STAGES.map((s) => s.id);

export const absUrl = (url) => (/^https?:/.test(url) ? url : `${SITE}${url}`);

export function loadManifest() {
  return JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
}

// Cached per directory mtime, not per process: `astro dev` is a long-running
// process, and a once-only cache made pages crash after `npm run photos:add`
// added files while the dev server was up (new entries found no variants).
let dirCache;
let dirStamp;
const dirFiles = () => {
  if (!existsSync(GALLERY_DIR)) return [];
  const stamp = statSync(GALLERY_DIR).mtimeMs;
  if (stamp !== dirStamp) { dirCache = readdirSync(GALLERY_DIR); dirStamp = stamp; }
  return dirCache;
};

// Every file in public/img/gallery that belongs to a manifest entry.
const VARIANT = /^(.+)-(\d+)w\.(jpeg|webp)$/;

// What exists on disk for one entry: jpeg and webp lists sorted by width, and the
// largest jpeg as the "full" image the lightbox opens.
export function view(entry) {
  const jpeg = [];
  const webp = [];
  for (const f of dirFiles()) {
    const m = VARIANT.exec(f);
    if (!m || m[1] !== entry.file) continue;
    (m[3] === 'jpeg' ? jpeg : webp).push({ w: Number(m[2]), url: `${GALLERY_BASE}/${f}` });
  }
  jpeg.sort((a, b) => a.w - b.w);
  webp.sort((a, b) => a.w - b.w);
  const full = jpeg.at(-1);
  return {
    ...entry,
    jpeg,
    webp,
    full,
    ratio: entry.w / entry.h,
    // Intrinsic size of the file the <img> falls back to (the 800w one if any).
    img: jpeg.find((v) => v.w >= 800) || full,
  };
}

export const srcset = (list) => list.map((v) => `${v.url} ${v.w}w`).join(', ');

// Photos for a stage in manifest order.
export function byStage(manifest, id) {
  return manifest.filter((e) => e.stage === id).map(view);
}

// Every photo in the order /gallery shows them (stage by stage). The homepage
// marquee links to /gallery#photo-N with N taken from this order.
export function galleryOrder(manifest) {
  return STAGES.flatMap((s) => byStage(manifest, s.id));
}

// Homepage marquee: entries flagged home:true in "homeOrder" order (entries without one
// follow, delivery first, then manifest order), capped.
export function marqueePhotos(manifest, cap = 12) {
  const rank = (s) => (s === 'delivery' ? 0 : 1);
  return manifest
    .map((e, i) => [view(e), i])
    .filter(([p]) => p.home)
    .sort((a, b) => (a[0].homeOrder ?? 1e6) - (b[0].homeOrder ?? 1e6) || rank(a[0].stage) - rank(b[0].stage) || a[1] - b[1])
    .map(([p]) => p)
    .slice(0, cap);
}

// Photos for the "proof" rows on the homepage order section, district pages, guides
// and /about (src/components/ProofPhotos.astro). Always manifest order, so the owner's
// ordering of src/data/gallery.json decides what shows first.
//   stages    only these stages (default: all)
//   landscape true: only photos wider than tall (they fill a wide row without a heavy crop)
//   exclude   RegExp tested against the photo's alt text (e.g. /নৌকা/ to skip the boat)
//   untagged  true: skip photos with a "district" (owner-confirmed location, shown only on that
//             district's page, never in the generic rows that repeat on every district page)
//   n         how many (default 4)
export function pickPhotos(manifest, { stages, landscape = false, exclude, untagged = false, n = 4 } = {}) {
  return manifest
    .filter((e) => !untagged || !e.district)
    .filter((e) => !stages || stages.includes(e.stage))
    .filter((e) => !landscape || e.w > e.h)
    .filter((e) => !exclude || !exclude.test(e.alt))
    .map(view)
    .filter((p) => p.jpeg.length > 0)
    .slice(0, n);
}

// Photos the owner confirmed were taken in this district (manifest "district" = area slug).
export function districtPhotos(manifest, slug) {
  return manifest
    .filter((e) => e.district === slug)
    .map(view)
    .filter((p) => p.jpeg.length > 0);
}

// English district name for a manifest "district" slug (scripts/bd-districts.json), for the
// ImageObject contentLocation on /gallery.
export function districtEnglish(slug) {
  const all = JSON.parse(readFileSync(join(process.cwd(), 'scripts/bd-districts.json'), 'utf8'));
  const hit = all.find((x) => x.en.toLowerCase() === slug || String(x.aliases || '').split(/\s+/).includes(slug));
  return hit ? hit.en : slug.charAt(0).toUpperCase() + slug.slice(1);
}

// Homepage order-section row: the entries the owner picked with "orderRow" (1, 2, 3...),
// in that order. Hand-picked, not automatic, so a new import can never push an
// unsuitable photo (a child in frame, a selfie with no load) next to the WhatsApp button.
export function pickOrderRow(manifest) {
  return manifest
    .filter((e) => Number.isInteger(e.orderRow))
    .sort((a, b) => a.orderRow - b.orderRow)
    .map(view)
    .filter((p) => p.jpeg.length > 0);
}

// One photo per group, each group a list of stages: the first landscape photo of the
// group in manifest order (any orientation if the group has no landscape one).
export function pickOnePerGroup(manifest, groups) {
  return groups
    .map((stages) => {
      const inGroup = manifest.filter((e) => stages.includes(e.stage));
      const e = inGroup.find((x) => x.w > x.h) || inGroup[0];
      return e && view(e);
    })
    .filter((p) => p && p.jpeg.length > 0);
}

// Problems with the manifest, for the checker. Empty array means healthy.
export function manifestProblems(manifest = loadManifest()) {
  const out = [];
  const seen = new Set();
  const files = existsSync(GALLERY_DIR) ? readdirSync(GALLERY_DIR) : [];
  manifest.forEach((e, i) => {
    const id = `entry ${i + 1} (${e.file || '?'})`;
    if (!e.file) { out.push(`${id}: no "file"`); return; }
    if (seen.has(e.file)) out.push(`${id}: duplicate file`);
    seen.add(e.file);
    if (!STAGE_IDS.includes(e.stage)) out.push(`${id}: stage must be one of ${STAGE_IDS.join('|')}`);
    if (!String(e.caption || '').trim()) out.push(`${id}: empty caption (fill it in src/data/gallery.json)`);
    if (e.short !== undefined && String(e.short).length > 40) out.push(`${id}: "short" (marquee label) is over 40 characters`);
    if (!String(e.alt || '').trim()) out.push(`${id}: empty alt (fill it in src/data/gallery.json)`);
    if (!(e.w > 0 && e.h > 0)) out.push(`${id}: w and h must be the real pixel size`);
    if (e.date && !/^\d{4}-\d{2}$/.test(e.date)) out.push(`${id}: date must be YYYY-MM`);
    if (e.homeOrder !== undefined && !(Number.isInteger(e.homeOrder) && e.homeOrder > 0)) out.push(`${id}: homeOrder must be a positive integer`);
    if (e.orderRow !== undefined && !(Number.isInteger(e.orderRow) && e.orderRow > 0)) out.push(`${id}: orderRow must be a positive integer`);
    if (e.district !== undefined && !/^[a-z]+(-[a-z]+)*$/.test(e.district)) out.push(`${id}: district must be an area slug like "bagerhat" (owner-confirmed location only)`);
    if (e.focusY !== undefined && !(Number.isFinite(e.focusY) && e.focusY >= 0 && e.focusY <= 100)) out.push(`${id}: focusY must be 0-100 (percent from the top)`);
    if (typeof e.home !== 'boolean') out.push(`${id}: home must be true or false`);
    const mine = files.filter((f) => VARIANT.exec(f)?.[1] === e.file);
    if (!mine.some((f) => f.endsWith('.jpeg'))) out.push(`${id}: no .jpeg variant in public/img/gallery (file missing)`);
  });
  for (const f of files) {
    if (f.startsWith('.')) continue;
    const m = VARIANT.exec(f);
    if (!m || !seen.has(m[1])) out.push(`orphan image public/img/gallery/${f}: not in src/data/gallery.json (add an entry or delete it)`);
  }
  return out;
}

// True if an output file still carries EXIF/XMP/ICC-style metadata. Phone photos
// hold GPS coordinates in EXIF, so a published image must have none.
export function hasMetadata(buf) {
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let p = 2;
    while (p + 4 <= buf.length) {
      if (buf[p] !== 0xff) break;
      const marker = buf[p + 1];
      if (marker === 0xda) break; // start of scan: no more headers
      const len = buf.readUInt16BE(p + 2);
      // APP1 (EXIF/XMP) and APP13 (IPTC). APP2 is the ICC profile: harmless but flagged too.
      if (marker === 0xe1 || marker === 0xed || marker === 0xe2) return true;
      p += 2 + len;
    }
    return false;
  }
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    let p = 12;
    while (p + 8 <= buf.length) {
      const tag = buf.toString('ascii', p, p + 4);
      if (tag === 'EXIF' || tag === 'XMP ' || tag === 'ICCP') return true;
      p += 8 + buf.readUInt32LE(p + 4) + (buf.readUInt32LE(p + 4) % 2);
    }
    return false;
  }
  return false;
}

// DateTimeOriginal ("YYYY-MM") from the EXIF block sharp hands back, else null.
export function exifMonth(exif) {
  try {
    if (!exif) return null;
    const t = exif.toString('ascii', 0, 6) === 'Exif\0\0' ? exif.subarray(6) : exif;
    const le = t.toString('ascii', 0, 2) === 'II';
    const u16 = (p) => (le ? t.readUInt16LE(p) : t.readUInt16BE(p));
    const u32 = (p) => (le ? t.readUInt32LE(p) : t.readUInt32BE(p));
    const ifd = (off) => {
      const out = {};
      const n = u16(off);
      for (let i = 0; i < n; i += 1) {
        const e = off + 2 + i * 12;
        out[u16(e)] = { count: u32(e + 4), value: u32(e + 8) };
      }
      return out;
    };
    const text = (ent) => (ent ? t.toString('ascii', ent.value, ent.value + ent.count - 1) : null);
    const ifd0 = ifd(u32(4));
    const sub = ifd0[0x8769] ? ifd(ifd0[0x8769].value) : {};
    const raw = text(sub[0x9003]) || text(sub[0x9004]) || text(ifd0[0x0132]);
    const m = /^(\d{4}):(\d{2}):\d{2}/.exec(raw || '');
    return m && Number(m[1]) >= 2000 ? `${m[1]}-${m[2]}` : null;
  } catch {
    return null;
  }
}

// True if the file carries a GPS block in its EXIF (tag 0x8825 in IFD0). Checked
// on every image in public/img, not only the gallery.
export function hasGps(buf) {
  try {
    let tiff = null;
    if (buf[0] === 0xff && buf[1] === 0xd8) {
      let p = 2;
      while (p + 4 <= buf.length && buf[p] === 0xff && buf[p + 1] !== 0xda) {
        const len = buf.readUInt16BE(p + 2);
        if (buf[p + 1] === 0xe1 && buf.toString('ascii', p + 4, p + 10) === 'Exif\0\0') { tiff = buf.subarray(p + 10, p + 2 + len); break; }
        p += 2 + len;
      }
    } else if (buf.toString('ascii', 0, 4) === 'RIFF') {
      let p = 12;
      while (p + 8 <= buf.length) {
        const size = buf.readUInt32LE(p + 4);
        if (buf.toString('ascii', p, p + 4) === 'EXIF') { const d = buf.subarray(p + 8, p + 8 + size); tiff = d.toString('ascii', 0, 6) === 'Exif\0\0' ? d.subarray(6) : d; break; }
        p += 8 + size + (size % 2);
      }
    }
    if (!tiff) return false;
    const le = tiff.toString('ascii', 0, 2) === 'II';
    const u16 = (o) => (le ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o));
    const u32 = (o) => (le ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o));
    const ifd = u32(4);
    const n = u16(ifd);
    for (let i = 0; i < n; i += 1) if (u16(ifd + 2 + i * 12) === 0x8825) return true;
    return false;
  } catch {
    return false;
  }
}
