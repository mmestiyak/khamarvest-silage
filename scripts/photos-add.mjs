// Adds new photos to the gallery. Run: npm run photos:add [folder] [--meta file.json] [--stage delivery] [--dry]
//
// Workflow: drop phone photos in the folder (default ~/Desktop/silage-photos),
// run this, fill "caption" and "alt" for the new entries in src/data/gallery.json
// (the checker fails while they are empty), then npm run verify and commit.
//
// For every image whose sha1 is not yet in the manifest ("src_sha1") it:
//   - applies the EXIF rotation, so people are upright,
//   - reads the shooting month (DateTimeOriginal) before the metadata is dropped,
//   - writes jpeg (mozjpeg) and webp variants at 480/800/1200/1600 px wide (never
//     upscaled; the photo's own width is added when it is not one of those) into
//     public/img/gallery/<slug>-<w>w.<ext>,
//   - strips ALL metadata (phone photos carry GPS) and verifies it,
//   - prepends an entry to the manifest, so the newest photo shows first.
// webp is kept for a photo only if it is smaller than the jpeg at every width
// (on grass and stalks mozjpeg often wins, see AGENTS.md "Responsive images").
// The slug is <name or stage-yyyy-mm>-<6 hex of the source sha1>, so a file name
// never changes for the same source and /img/gallery/* can be cached forever.
// The source folder is only read, never modified. Running twice adds nothing.
//
// --meta file.json maps a source file name to presets, used for batch imports:
//   { "IMG_0055.JPG": { "name": "delivery-pickup-team", "stage": "delivery",
//                        "caption": "...", "alt": "...", "home": true } }
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { GALLERY_DIR, MANIFEST_PATH, STAGE_IDS, WIDTHS, exifMonth, hasMetadata, loadManifest } from './gallery-lib.mjs';

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); if (i === -1) return null; const [, v] = args.splice(i, 2); return v; };
const dry = args.includes('--dry') && (args.splice(args.indexOf('--dry'), 1), true);
const metaFile = flag('--meta');
const defaultStage = flag('--stage') || 'delivery';
if (!STAGE_IDS.includes(defaultStage)) throw new Error(`--stage must be one of ${STAGE_IDS.join(', ')}`);
const folder = (args[0] || '~/Desktop/silage-photos').replace(/^~(?=\/|$)/, homedir());
const meta = metaFile ? JSON.parse(readFileSync(metaFile, 'utf8')) : {};

const JPEG_Q = 76;
const WEBP_Q = 70;

const manifest = loadManifest();
const known = new Set(manifest.map((e) => e.src_sha1).filter(Boolean));
// Photos the owner removed from the gallery stay in the source folder; their
// sha1 is listed in src/data/gallery-rejected.json so they are never re-imported.
const rejectedPath = new URL('../src/data/gallery-rejected.json', import.meta.url);
if (existsSync(rejectedPath)) {
  for (const r of JSON.parse(readFileSync(rejectedPath, 'utf8'))) if (r.src_sha1) known.add(r.src_sha1);
}
const taken = new Set(manifest.map((e) => e.file));
const images = readdirSync(folder).filter((f) => !f.startsWith('.') && /\.(jpe?g|png|webp)$/i.test(f)).sort();

const added = [];
const skipped = [];
for (const name of images) {
  const buf = readFileSync(join(folder, name));
  const sha = createHash('sha1').update(buf).digest('hex');
  if (known.has(sha)) { skipped.push(name); continue; }
  const preset = meta[name] || {};
  const stage = preset.stage || defaultStage;
  if (!STAGE_IDS.includes(stage)) throw new Error(`${name}: unknown stage ${stage}`);

  const month = exifMonth((await sharp(buf).metadata()).exif);
  // rotate() with no argument applies the EXIF orientation; sharp drops all metadata on output.
  const base = await sharp(buf).rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = base.info;
  const slug = `${preset.name || `${stage}-${month || 'undated'}`}-${sha.slice(0, 6)}`;
  if (taken.has(slug)) { skipped.push(name); continue; }

  const widths = [...new Set([...WIDTHS.filter((x) => x < w), w])];
  const made = [];
  for (const width of widths) {
    const r = sharp(base.data).resize({ width, withoutEnlargement: true });
    made.push({ width, jpeg: await r.clone().jpeg({ quality: JPEG_Q, mozjpeg: true }).toBuffer(), webp: await r.clone().webp({ quality: WEBP_Q, effort: 5, smartSubsample: true }).toBuffer() });
  }
  const keepWebp = made.every((v) => v.webp.length < v.jpeg.length);
  for (const v of made) {
    for (const [ext, data] of [['jpeg', v.jpeg], ['webp', keepWebp ? v.webp : null]]) {
      if (!data) continue;
      if (hasMetadata(data)) throw new Error(`${slug}-${v.width}w.${ext} still carries metadata, refusing to write`);
    }
  }
  if (!dry) {
    mkdirSync(GALLERY_DIR, { recursive: true });
    for (const v of made) {
      writeFileSync(join(GALLERY_DIR, `${slug}-${v.width}w.jpeg`), v.jpeg);
      if (keepWebp) writeFileSync(join(GALLERY_DIR, `${slug}-${v.width}w.webp`), v.webp);
    }
  }
  // "short" is an optional 40-character label for the homepage marquee chip; the caption is used when absent.
  const entry = { file: slug, w, h, stage, caption: preset.caption || '' };
  if (preset.short) entry.short = preset.short;
  entry.alt = preset.alt || '';
  if (month) entry.date = month;
  entry.home = preset.home ?? false;
  entry.src_sha1 = sha;
  added.push(entry);
  taken.add(slug);
  console.log(`+ ${name} -> ${slug} (${w}x${h}, ${widths.join('/')}w${keepWebp ? ', webp+jpeg' : ', jpeg only'}${month ? `, ${month}` : ''})`);
}

if (!added.length) {
  console.log(`Nothing new in ${folder} (${images.length} image(s), ${skipped.length} already in the manifest).`);
  process.exit(0);
}
if (dry) { console.log('\n--dry: nothing written.'); process.exit(0); }
writeFileSync(MANIFEST_PATH, `${JSON.stringify([...added, ...manifest], null, 2)}\n`);
console.log(`\nAdded ${added.length} photo(s) at the top of src/data/gallery.json (newest first within a stage).`);
const todo = added.filter((e) => !e.caption || !e.alt);
if (todo.length) {
  console.log(`\nTODO: write "caption" and "alt" (Bengali, only what is visible: no places, dates or claims) for:\n${todo.map((e) => `  - ${e.file}`).join('\n')}`);
  console.log('Also check "stage" and set "home": true for the homepage marquee. npm run check fails while caption or alt is empty.');
}
