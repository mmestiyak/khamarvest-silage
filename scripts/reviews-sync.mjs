// Pulls the APPROVED reviews out of the owner's private Google Sheet into scripts/reviews.json.
// Run: npm run reviews:sync            (then npm run verify, review the diff, commit, push)
//
// The sheet is private on purpose (it holds phone numbers), so there is no public endpoint to
// read. The simplest safe route is a file the owner exports by hand:
//   1. In the Khamarvest Leads sheet open the "রিভিউ" tab.
//   2. File > Download > Comma-separated values (.csv) (downloads the CURRENT tab only).
//   3. Save it as scripts/reviews-export.csv (git-ignored, and scripts/ is not served), or pass any
//      path:  npm run reviews:sync -- ~/Downloads/Khamarvest\ Leads\ -\ রিভিউ.csv
// Optional: REVIEWS_CSV_URL=<https url of a CSV> reads that instead. Only use it for a CSV that
// has NO phone column: "Publish to web" on the real tab would publish every phone number.
//
// Only rows with অবস্থা = অনুমোদিত AND দেখানোর অনুমতি = হ্যাঁ are kept, and only these fields:
// name, district, upazila, stars, comment, date. The phone column is never read into the output.
// The file is rewritten in full each run, so setting a row back to অপেক্ষায়/বাদ and re-syncing
// removes it from the site. An empty result is valid (the site then shows no reviews block).
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = process.cwd();
const OUT = join(root, 'scripts/reviews.json');
const DEFAULT_CSV = join(root, 'scripts/reviews-export.csv');
const H = { date: 'তারিখ', name: 'নাম', district: 'জেলা', upazila: 'উপজেলা', stars: 'তারা', comment: 'মন্তব্য', consent: 'দেখানোর অনুমতি', status: 'অবস্থা' };
const APPROVED = 'অনুমোদিত';
const YES = 'হ্যাঁ';

// Minimal RFC 4180 parser: quoted fields, doubled quotes, newlines inside quotes.
export function parseCsv(text) {
  const rows = [];
  let row = [], cur = '', q = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cur); cur = '';
      rows.push(row); row = [];
    } else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ''));
}

const en = (s) => String(s).replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d));
// The sheet shows dd/MM/yyyy HH:mm; also accept ISO. Returns YYYY-MM-DD or ''.
function isoDate(s) {
  const t = en(s).trim();
  let m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[0] : '';
}
// The owner dislikes em/en dashes in published text (check-site fails on them): use a comma.
const clean = (s, n) => String(s || '').replace(/\s*[—–]\s*/g, ', ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, n);

export function approvedFrom(rows) {
  const head = rows[0].map((x) => x.trim());
  const col = {};
  for (const [k, v] of Object.entries(H)) {
    col[k] = head.indexOf(v);
    if (col[k] < 0) throw new Error(`CSV has no "${v}" column. Export the রিভিউ tab (header row: ${Object.values(H).join(', ')}, ...).`);
  }
  const out = [];
  for (const r of rows.slice(1)) {
    if ((r[col.status] || '').trim() !== APPROVED || (r[col.consent] || '').trim() !== YES) continue;
    const stars = parseInt(en(r[col.stars] || ''), 10);
    const name = clean(r[col.name], 60);
    if (!name || !(stars >= 1 && stars <= 5)) continue;
    out.push({
      name,
      district: clean(r[col.district], 60),
      upazila: clean(r[col.upazila], 60),
      stars,
      comment: clean(r[col.comment], 400),
      date: isoDate(r[col.date] || ''),
    });
  }
  return out.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

async function load() {
  const url = process.env.REVIEWS_CSV_URL;
  if (url) {
    if (!/^https:\/\//.test(url)) throw new Error('REVIEWS_CSV_URL must be an https URL');
    const res = await fetch(url);
    if (!res.ok) throw new Error(`REVIEWS_CSV_URL answered ${res.status}`);
    return res.text();
  }
  const path = process.argv.slice(2).find((a) => a !== '--') || DEFAULT_CSV;
  try { return await readFile(path, 'utf8'); }
  catch { throw new Error(`No CSV at ${path}. Export the রিভিউ tab (File > Download > CSV) to scripts/reviews-export.csv, or pass a path. See the header of scripts/reviews-sync.mjs.`); }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const rows = parseCsv(await load());
    if (!rows.length) throw new Error('The CSV is empty (no header row).');
    const list = approvedFrom(rows);
    await writeFile(OUT, JSON.stringify(list, null, 2) + '\n');
    console.log(`reviews.json: ${list.length} approved review(s) of ${rows.length - 1} row(s). Now run npm run verify.`);
  } catch (e) {
    console.error('reviews:sync failed: ' + e.message);
    process.exit(1);
  }
}
