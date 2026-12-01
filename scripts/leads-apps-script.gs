// Lead inbox for silage.khamarvest.com: a Google Sheet, no server.
//
// One-time setup (5 minutes, owner's Google account):
//   1. Create a new Google Sheet, name it "Khamarvest Leads".
//   2. Extensions > Apps Script. Delete what is there, paste this whole file, Save.
//   3. Pick "setup" in the function dropdown at the top, press Run, and allow
//      the permissions. It creates the tabs, schedules the 8am daily email and
//      sends you one right away so you know email works.
//   4. Deploy > New deployment > type "Web app".
//        Execute as: Me.   Who has access: Anyone.
//      Copy the Web app URL (ends in /exec).
//   5. Paste that URL into LEADS_URL in js/leads.js, then `npm run verify` and push.
//
//
// REDEPLOY NEEDED for the /review page ("রিভিউ", reviews from farmers who already bought):
//   1. Paste this whole file over the old one, Save.
//   2. Optional Script property TG_TOPIC_REVIEW = thread id of a topic for new-review alerts
//      (else they go to the TG_TOPIC_OTHER topic, else the group's General topic).
//   3. Run setup() once from the editor. It creates the "রিভিউ" tab (columns: তারিখ, নাম, জেলা,
//      উপজেলা, তারা, মন্তব্য, মোবাইল, দেখানোর অনুমতি, অবস্থা) with the অবস্থা dropdown
//      অপেক্ষায় (default) / অনুমোদিত / বাদ.
//   4. Deploy > Manage deployments > Edit (pencil) > Version: New version > Deploy.
// How it works: /review posts form_type 'review'. It is handled FIRST and ends there: the row goes
// to the "রিভিউ" tab only, never to Leads, never into the 8am digest, the weekly summary or the
// "ফোন করা হয়নি" stale alert, and there is no auto-reply. The owner gets an email and a Telegram
// alert with a "📊 শিট" button. A review is only accepted with the consent box ticked and 1-5
// stars. Nothing is public: set অবস্থা to "অনুমোদিত" on the rows you want on the site, then
// `npm run reviews:sync` in the site repo (see scripts/reviews-sync.mjs). The sheet itself is never
// published and this script has no doGet that reads it: doGet only answers "inbox is live".
//
// REDEPLOY NEEDED for the /courier page ("কুরিয়ার অর্ডার", Sundarban Courier orders):
//   1. Paste this whole file over the old one, Save.
//   2. Project Settings (gear) > Script properties > Add (names exact, values are secrets,
//      they live ONLY here, never in this file or the repo):
//        TG_TOKEN          the Telegram bot token (from @BotFather)
//        TG_CHAT_ID        the group's chat id. From a topic link t.me/c/1234567890/5 the chat id
//                          is -100 followed by the first number: -1001234567890, and 5 is the
//                          topic (thread) id. Add the bot to the group, make it allowed to post
//                          in topics (admin, or "Post messages" on), then use these keys:
//        TG_TOPIC_COURIER  thread id of the courier-orders topic (optional)
//        TG_TOPIC_CALL     thread id of the /form "silage hishab" topic (optional)
//        TG_TOPIC_OTHER    thread id for callback, advance booking, shared delivery, homepage orders (optional)
//        TG_TOPIC_REVIEW   thread id for new /review alerts (optional, see the /review section above)
//      A missing TG_TOKEN or TG_CHAT_ID silently turns Telegram off; a missing topic id posts
//      to the group's General topic. This script only SENDS messages (sendMessage only,
//      URL buttons only). It never calls getUpdates, setWebhook or deleteWebhook, so the
//      bot's existing handler elsewhere keeps working.
//   3. Show the manifest: Project Settings > tick "Show appsscript.json manifest file in editor",
//      open appsscript.json and make sure it has these scopes (Telegram needs web requests):
//        "oauthScopes": [
//          "https://www.googleapis.com/auth/spreadsheets",
//          "https://www.googleapis.com/auth/script.external_request",
//          "https://www.googleapis.com/auth/script.send_mail",
//          "https://www.googleapis.com/auth/script.scriptapp",
//          "https://www.googleapis.com/auth/userinfo.email"
//        ]
//   4. Run setup() once from the editor and approve the new permissions. It creates the
//      "কুরিয়ার" tab.
//   5. Optional check: run tgTest() once; it posts one line to each configured topic.
//   6. Deploy > Manage deployments > Edit (pencil) > Version: New version > Deploy.
//
// Courier tab "কুরিয়ার": one row per /courier order: অর্ডার নম্বর (KV-C-0001, 0002, ...),
// তারিখ, নাম, মোবাইল, বিকল্প নম্বর, জেলা, উপজেলা, সুন্দরবন শাখা, বস্তা, সাইলেজ (টাকা),
// কুরিয়ার (টাকা), মোট, ট্রাক দরকার, মাধ্যম (বিকাশ/নগদ), কিসের টাকা, TrxID, পাঠানো টাকা,
// নোট, অবস্থা (dropdown, default "নতুন"), CN নম্বর (you fill it in after booking). The same
// order is also a row in the Leads tab (মাধ্যম "কুরিয়ার"), emailed to you as
// "কুরিয়ার অর্ডার: <নাম> (<জেলা>)" and counted in the 8am digest. Telegram gets the order
// text at once, with buttons "WhatsApp" (reply to the farmer) and "শিট". There is no slip page:
// it was removed because saving it as a photo failed on the owner's phone.
//
// Extra Telegram alerts (all optional, all skip silently without TG_TOKEN and TG_CHAT_ID):
//   - every 30 min (7:00-22:00 Dhaka): one "ফোন করা হয়নি (২ ঘণ্টার বেশি)" message for Leads and
//     কুরিয়ার rows still "নতুন" after 2 hours, each row once (Script property STALE_ALERTED)
//   - the 8am digest also goes to Telegram ("আজকের সারাংশ"); Friday 9:00 "সাপ্তাহিক হিসাব"
//   - a district crossing a truck size posts to Telegram too (with the farmers' list)
//   - site alerts from the GitHub watchdog: form_type 'site_alert' with key = Script property
//     ALERT_KEY (also a GitHub secret named ALERT_KEY); wrong or unset key is ignored
//   - SilageBD questions post as "SilageBD প্রশ্ন"
//   Optional Script property TG_TOPIC_ALERTS = topic for stale, truck and site alerts (else the
//   main chat). The digest and weekly summary go to the main chat. setup() installs the triggers
//   (dailyDigest, staleCheck every 30 min, weeklySummary Friday 9:00), replacing its own old ones.
//
// REDEPLOY NEEDED for "খামারি প্রোফাইল" (the merged two-step form on the homepage and district pages):
//   1. Paste this whole file over the old one, Save.
//   2. Run setup() once from the editor (adds the Leads columns L-O and the new মাধ্যম option).
//   3. Deploy > Manage deployments > Edit (pencil) > Version: New version > Deploy.
// Until then the old script stores both steps as two separate "ওয়েবসাইট ফর্ম" rows (everything is in
// the note), and the shared-delivery pool does not run for profile sign-ups.
// How it works: step 1 (mobile + district) appends a Leads row (মাধ্যম "খামারি প্রোফাইল") with a
// random লিড আইডি in column L. Step 2 sends the same id; the row with that id is UPDATED in place
// (name, এলাকা, বস্তা, নোট, খামারের নাম, পশু, address), never মাধ্যম/অবস্থা/নোট (নিজের), so your own
// status and notes are safe. If the id is not found, step 2 is appended as a new row instead. Either
// way you get a second email and Telegram message, "খামারি প্রোফাইল পূর্ণ", with the new details.
// If "একসাথে ডেলিভারিতে নিতে চাই" was ticked, step 2 also adds a row to the "একসাথে ডেলিভারি" pool tab
// (bags = the monthly bags typed), so the truck alerts keep working.
//
// Emails go to the Google account that owns this script. Put another address
// in NOTIFY_EMAIL to send them elsewhere, or 'off' to stop them.
//
// After editing this script later, use Deploy > Manage deployments > Edit >
// Version: New version > Deploy, so the same /exec URL keeps working.
// (Needed once now: the script also receives silagebd.com questions, see below.
// Redeploy as a NEW VERSION of the SAME deployment, never a new deployment.)
//
// REDEPLOY NEEDED for "একসাথে ডেলিভারি" (shared delivery): Deploy > Manage deployments >
// Edit (pencil) > Version: New version > Deploy. Without it the site's shared-delivery
// sign-ups still land in the Leads tab (the details are in the note), but the pool tab,
// the truck-full alert and the digest section below do not run. Then run setup() once
// more from the editor so the pool tab exists.
//
// Shared delivery: the form on district pages, the homepage and the price guide posts
// form_type 'shared_delivery'. Each sign-up is one row in the Leads tab (মাধ্যম
// "একসাথে ডেলিভারি") AND one row in the "একসাথে ডেলিভারি" tab (তারিখ, নাম, মোবাইল, জেলা,
// উপজেলা, বস্তা, কবে লাগবে, অবস্থা "অপেক্ষায়"). District = route for now. Bags of every
// row still "অপেক্ষায়" are totalled per district; when a total crosses a truck size
// in TRUCKS below that it had not crossed before, you get one email listing the
// farmers. When you set a row's অবস্থা to anything else (order done), the total falls
// and the alert re-arms for the next crossing. The 8am digest lists every district's
// waiting bags. Truck sizes live ONLY here (the website names none, and quotes no cost).
//
// Third tab, "SilageBD প্রশ্ন": questions from the question box on silagebd.com
// (public/js/questions.js there posts to this same /exec URL with form_type
// 'silagebd_question'). Columns: তারিখ, প্রশ্ন, জেলা, মোবাইল, পেজ, গাইড, উৎস,
// অবস্থা ("নতুন"). Each question emails the owner "SilageBD: নতুন প্রশ্ন (<জেলা>)",
// with a WhatsApp reply link when a number was given. They never go to the Leads tab.
//
// Two tabs: "Leads" (homepage order form: name, mobile, area, bags) and
// "Clicks" (every WhatsApp / call tap on any page: time, page, button, source;
// no phone number, the site never sees it). Match a WhatsApp chat's time to a
// click row to see which page and source sent that farmer.
//
// The page sends text/plain JSON so the browser makes no CORS preflight; the
// response is never read, which is why errors here are logged, not returned.

var SHEET_NAME = 'Leads';
var NOTIFY_EMAIL = ''; // '' = this script owner's Gmail; or an address; or 'off'
var DIGEST_HOUR = 8;  // daily summary email, Bangladesh time
var TZ = 'Asia/Dhaka';
var CLICKS_NAME = 'Clicks';
var CLICK_HEADERS = ['সময়', 'মাধ্যম', 'পাতার নাম', 'পাতা', 'বোতাম', 'উৎস', 'ডিভাইস', 'কল নম্বর'];
var SHARED_NAME = 'একসাথে ডেলিভারি';
var SHARED_HEADERS = ['তারিখ', 'নাম', 'মোবাইল', 'জেলা', 'উপজেলা', 'বস্তা', 'কবে লাগবে', 'অবস্থা', 'ঠিকানা'];
var SHARED_PENDING = 'অপেক্ষায়';
var SHARED_STATUSES = ['অপেক্ষায়', 'গাড়ির তালিকায়', 'ডেলিভারি হয়েছে', 'বাতিল'];
// Truck sizes, smallest first: bags of 50 kg.
var TRUCKS = [
  { bags: 60, label: '৩ টনের গাড়ি' },
  { bags: 100, label: '৫ টনের গাড়ি' },
  { bags: 200, label: '১০ টনের গাড়ি' },
  { bags: 300, label: '১৫ টনের গাড়ি' }
];
var REVIEW_NAME = 'রিভিউ';
var REVIEW_HEADERS = ['তারিখ', 'নাম', 'জেলা', 'উপজেলা', 'তারা', 'মন্তব্য', 'মোবাইল', 'দেখানোর অনুমতি', 'অবস্থা'];
var REVIEW_STATUSES = ['অপেক্ষায়', 'অনুমোদিত', 'বাদ'];
var REVIEW_PENDING = 'অপেক্ষায়';
var REVIEW_STATUS_COL = 9; // I
var COURIER_NAME = 'কুরিয়ার';
var COURIER_HEADERS = ['অর্ডার নম্বর', 'তারিখ', 'নাম', 'মোবাইল', 'বিকল্প নম্বর', 'জেলা', 'উপজেলা', 'সুন্দরবন শাখা',
  'বস্তা', 'সাইলেজ (টাকা)', 'কুরিয়ার (টাকা)', 'মোট', 'ট্রাক দরকার', 'মাধ্যম', 'কিসের টাকা', 'TrxID', 'পাঠানো টাকা',
  'নোট', 'অবস্থা', 'CN নম্বর'];
var COURIER_STATUSES = ['নতুন', 'ফোন হয়েছে', 'টাকা মিলেছে', 'বুক হয়েছে', 'পৌঁছেছে', 'বাতিল'];
var COURIER_NEW = 'নতুন';
var COURIER_STATUS_COL = 19; // S
var HEADERS = ['সময়', 'নাম', 'মোবাইল', 'এলাকা', 'বস্তা', 'অতিরিক্ত তথ্য', 'পাতা', 'উৎস', 'মাধ্যম', 'অবস্থা', 'নোট (নিজের)',
  'লিড আইডি', 'খামারের নাম', 'পশু', 'যোগাযোগের অনুমতি'];
var PROFILE_ID_COL = 12; // L: lead id of the খামারি প্রোফাইল form (step 2 updates the row with the same id)
var LEAD_SOURCES = ['ওয়েবসাইট ফর্ম', 'WhatsApp', 'ফোন কল', 'Facebook', 'আগাম চাহিদা', 'একসাথে ডেলিভারি', 'খামারি প্রোফাইল', 'কুরিয়ার', 'অন্যান্য'];

function doPost(e) {
  try {
    var d = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (d.form_type === 'site_alert') return siteAlert(d);
    if (d.website) return ok(); // honeypot: real farmers never see this field
    if (d.type === 'click') return logClick(d);
    if (d.form_type === 'silagebd_question') return logQuestion(d);
    if (d.form_type === 'review') return logReview(d); // own tab only: never Leads, digest or stale alerts

    var phone = toAsciiDigits(clip(d.phone, 30)).replace(/[^\d+]/g, '');
    var name = clip(d.name, 80);
    if (!name && !phone) return ok();

    // Advance booking (আগাম চাহিদা) form: same tab, মাধ্যম says so. The months, animals and
    // yearly answers arrive inside the note (and as d.months, d.animals, d.yearly).
    var booking = d.form_type === 'advance_booking';
    var shared = d.form_type === 'shared_delivery';
    var callForm = d.form_type === 'call_form'; // the /form page linked from the WhatsApp auto-reply
    var courier = d.form_type === 'courier_order'; // the /courier page
    var profile = d.form_type === 'farmer_profile'; // homepage and district pages, two steps
    if (profile && Number(d.step) === 2 && updateProfile(d, name, phone)) return ok();
    var order = courier ? logCourier(d, name, phone) : null; // gets the order number first
    // Address (ঠিকানা) arrives as d.address and, from the current site, already inside the note.
    // Older or other senders: add it to the note so it is never lost. Booking sends no
    // d.location from older pages, so rebuild "জেলা, উপজেলা" from the separate fields.
    var addr = clip(d.address, 200);
    var noteTxt = clip(d.note, 500);
    if (addr && noteTxt.indexOf(addr) === -1 && !courier) noteTxt = clip(noteTxt + ' | ঠিকানা: ' + addr, 700);
    var locTxt = clip(d.location, 120) || [clip(d.district, 60), clip(d.upazila, 60)].filter(Boolean).join(', ');
    var sheet = getSheet();
    var animalsTxt = profile ? profileAnimals(d) : '';
    sheet.appendRow([
      new Date(),
      name,
      "'" + phone, // keep the leading 0
      locTxt,
      toAsciiDigits(clip(d.bags, 20)),
      (courier ? order.no + ' | ' : '') + (courier ? clip(d.note, 500) : noteTxt),
      clip(d.page, 200),
      clip(d.source, 80),
      courier ? 'কুরিয়ার' : profile ? 'খামারি প্রোফাইল' : booking ? 'আগাম চাহিদা' : (shared ? 'একসাথে ডেলিভারি' : (callForm ? 'ফর্ম (WhatsApp থেকে)' : 'ওয়েবসাইট ফর্ম')),
      'নতুন',
      '',
      profile ? clip(d.lead_id, 40) : '',
      profile ? clip(d.farm_name, 80) : '',
      animalsTxt,
      profile ? contactOk(d) : ''
    ]);

    if (shared) logShared(d, name, phone);
    if (profile && d.shared_delivery === true) logShared(d, name, phone); // step 2 never reaches here unless the id was not found
    var to = ownerEmail();
    if (to) {
      if (courier) {
        MailApp.sendEmail(to, 'কুরিয়ার অর্ডার: ' + name + ' (' + order.district + ')', courierText(order) +
          '\nপাতা: ' + clip(d.page, 200) + '\nউৎস: ' + clip(d.source, 80) +
          '\n\nশিট: ' + SpreadsheetApp.getActiveSpreadsheet().getUrl());
      } else {
        MailApp.sendEmail(to, (d.site === 'compost' ? 'কম্পোস্ট: ' : '') + (profile ? 'খামারি প্রোফাইল: ' : booking ? 'আগাম চাহিদা: ' : (shared ? 'একসাথে ডেলিভারি: ' : (callForm ? 'ফোনের অনুরোধ: ' : 'নতুন লিড: '))) + (name || phone) + ' (' + clip(locTxt, 40) + ')',
          'নাম: ' + name + '\nমোবাইল: ' + phone + '\nএলাকা: ' + locTxt + (addr ? '\nঠিকানা: ' + addr : '') +
          '\nবস্তা: ' + clip(d.bags, 20) + '\nতথ্য: ' + clip(d.note, 500) +
          '\nপাতা: ' + clip(d.page, 200) + '\nউৎস: ' + clip(d.source, 80) +
          '\n\nশিট: ' + SpreadsheetApp.getActiveSpreadsheet().getUrl());
      }
    }
    // Telegram last, so a Telegram problem can never lose the lead or the email.
    if (courier) telegramCourier(order);
    else telegramLead(d, name, phone, profile ? '<b>খামারি প্রোফাইল</b>' : booking ? '<b>আগাম চাহিদা</b>' : (shared ? '<b>একসাথে ডেলিভারি</b>' : (callForm ? '📞 <b>ফোনের অনুরোধ / হিসাব</b>' : '<b>নতুন লিড</b>')), callForm ? 'CALL' : 'OTHER');
  } catch (err) {
    console.error(err);
  }
  return ok();
}

// Opening the /exec URL in a browser shows this, a quick "is it live" check.
function doGet() {
  return ContentService.createTextOutput('Khamarvest lead inbox is live.');
}

function logClick(d) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(CLICKS_NAME) || ss.insertSheet(CLICKS_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(CLICK_HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, CLICK_HEADERS.length).setFontWeight('bold');
    sheet.getRange('A:A').setNumberFormat('dd/MM/yyyy HH:mm');
  }
  sheet.appendRow([
    new Date(),
    d.channel === 'call' ? 'ফোন কল' : 'WhatsApp',
    clip(d.title, 100),
    clip(d.page, 200),
    clip(d.button, 60),
    clip(d.source, 80),
    clip(d.device, 20),
    clip(d.number, 20)
  ]);
  return ok();
}

// silagebd.com question box: own tab, own email. Rejects empty or oversize text.
var QUESTIONS_NAME = 'SilageBD প্রশ্ন';
var QUESTION_HEADERS = ['তারিখ', 'প্রশ্ন', 'জেলা', 'মোবাইল', 'পেজ', 'গাইড', 'উৎস', 'অবস্থা'];

function logQuestion(d) {
  var question = clip(d.question, 100000);
  if (question.length < 10 || question.length > 1000) return ok();
  var district = clip(d.district, 60);
  var phone = toAsciiDigits(clip(d.phone, 20)).replace(/[^\d+]/g, '');
  var page = clip(d.page, 200);
  var source = clip(d.ai_source, 40) || clip(d.referrer_host, 80) || clip(d.source, 80) || 'direct';
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(QUESTIONS_NAME) || ss.insertSheet(QUESTIONS_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(QUESTION_HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, QUESTION_HEADERS.length).setFontWeight('bold');
    sheet.getRange('A:A').setNumberFormat('dd/MM/yyyy HH:mm');
    sheet.getRange('H2:H').setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList(['নতুন', 'উত্তর দেওয়া হয়েছে', 'প্রশ্নোত্তর পেজে গেছে', 'বাদ'], true).build());
  }
  sheet.appendRow([new Date(), question, district, "'" + phone, page, clip(d.guide_slug, 100), source, 'নতুন']);
  var to = ownerEmail();
  if (to) {
    var body = 'প্রশ্ন:\n' + question + '\n\nজেলা: ' + (district || '(দেননি)') + '\nপেজ: ' + page + '\nউৎস: ' + source;
    if (phone) {
      var n = phone.replace(/\D/g, '');
      if (n.indexOf('88') !== 0) n = '88' + n;
      var msg = 'আসসালামু আলাইকুম, SilageBD-তে আপনি একটা প্রশ্ন পাঠিয়েছিলেন। এখন কি উত্তরটা জানানো যাবে?';
      body += '\nমোবাইল: ' + phone + '\n\nWhatsApp-এ উত্তর দিতে: https://wa.me/' + n + '?text=' + encodeURIComponent(msg);
    } else {
      body += '\nমোবাইল: (দেননি, তাই শুধু প্রশ্নোত্তর পেজের জন্য)';
    }
    body += '\n\nশিট: ' + ss.getUrl();
    MailApp.sendEmail(to, 'SilageBD: নতুন প্রশ্ন (' + (district || 'জেলা জানা নেই') + ')', body);
  }
  telegramQuestion(question, district, phone);
  return ok();
}

// ---- Shared delivery pool ----

function sharedSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHARED_NAME) || ss.insertSheet(SHARED_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(SHARED_HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, SHARED_HEADERS.length).setFontWeight('bold');
    sheet.getRange('A:A').setNumberFormat('dd/MM/yyyy HH:mm');
    sheet.getRange('H2:H').setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList(SHARED_STATUSES, true).build());
  }
  // Sheets created before the address column existed: add its header once (column I).
  if (sheet.getLastRow() > 0 && !sheet.getRange(1, 9).getValue()) sheet.getRange(1, 9).setValue('ঠিকানা').setFontWeight('bold');
  return sheet;
}

function logShared(d, name, phone) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var district = clip(d.district, 60) || clip(d.location, 60) || '(জেলা জানা নেই)';
    var bags = parseInt(toAsciiDigits(clip(d.bags, 10)).replace(/\D/g, ''), 10) || 0;
    sharedSheet().appendRow([new Date(), name, "'" + phone, district, clip(d.upazila, 60), bags,
      clip(d.when, 30) || 'যেকোনো সময়', SHARED_PENDING, clip(d.address, 200)]);
    checkTruckAlert(district);
  } finally {
    lock.releaseLock();
  }
}

// Pending sign-ups grouped by district: { district: { bags, rows: [...] } }.
function pendingPool() {
  var pool = {};
  dataRows(SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHARED_NAME)).forEach(function (r) {
    if (r[7] !== SHARED_PENDING) return;
    var key = String(r[3] || '(জেলা জানা নেই)').trim();
    pool[key] = pool[key] || { bags: 0, rows: [] };
    pool[key].bags += Number(r[5]) || 0;
    pool[key].rows.push(r);
  });
  return pool;
}

// Index of the biggest truck the total fills, -1 if none.
function truckIndex(bags) {
  var idx = -1;
  TRUCKS.forEach(function (t, i) { if (bags >= t.bags) idx = i; });
  return idx;
}

// Next truck size not yet filled: { label, need } or null above the biggest.
function nextTruck(bags) {
  for (var i = 0; i < TRUCKS.length; i++) {
    if (bags < TRUCKS[i].bags) return { label: TRUCKS[i].label, size: TRUCKS[i].bags, need: TRUCKS[i].bags - bags };
  }
  return null;
}

// Emails once when a district's waiting total crosses a truck size it had not
// crossed before. The last alerted level is kept per district; when the total
// falls (owner marked orders done) the level drops with it, so the next
// crossing alerts again.
function checkTruckAlert(district) {
  var props = PropertiesService.getScriptProperties();
  var key = 'truck:' + district;
  var pool = pendingPool()[district] || { bags: 0, rows: [] };
  var now = truckIndex(pool.bags);
  var was = parseInt(props.getProperty(key) || '-1', 10);
  if (now < was) { props.setProperty(key, String(now)); return; }
  if (now === was) return;
  props.setProperty(key, String(now));
  var to = ownerEmail();
  var t = TRUCKS[now];
  var line = district + ': ' + pool.rows.length + ' জন খামারির ' + bn(pool.bags) + ' বস্তা জমেছে। ' +
    t.label + ' (' + bn(t.bags) + ' বস্তা) ভরার মতো।';
  var nx = nextTruck(pool.bags);
  if (nx) line += ' ' + nx.label + ' (' + bn(nx.size) + ') ভরতে আর ' + bn(nx.need) + ' বস্তা লাগবে।';
  var body = [line, '', 'খামারিদের তালিকা:'];
  pool.rows.forEach(function (r) {
    body.push('  - ' + r[1] + ', ' + r[2] + ', ' + (r[4] || 'উপজেলা দেননি') + ', ' + bn(Number(r[5]) || 0) + ' বস্তা, ' + r[6]);
  });
  body.push('', 'গাড়ি ঠিক হলে "একসাথে ডেলিভারি" ট্যাবে এদের অবস্থা বদলে দিন, তাহলে এই জেলার হিসাব আবার শূন্য থেকে শুরু হবে।',
    '', 'শিট: ' + SpreadsheetApp.getActiveSpreadsheet().getUrl());
  if (to) MailApp.sendEmail(to, 'একসাথে ডেলিভারি: ' + district + ', ' + bn(pool.bags) + ' বস্তা জমেছে', body.join('\n'));
  telegramTruck(district, pool, t, nx);
}

// Called from the daily digest: lowers stored levels for districts whose
// waiting total fell since (rows marked done by hand), so alerts re-arm.
function resyncTruckLevels() {
  var props = PropertiesService.getScriptProperties();
  var pool = pendingPool();
  var all = props.getProperties();
  Object.keys(all).forEach(function (k) {
    if (k.indexOf('truck:') !== 0) return;
    var cur = pool[k.slice(6)] ? truckIndex(pool[k.slice(6)].bags) : -1;
    if (cur < parseInt(all[k], 10)) props.setProperty(k, String(cur));
  });
}

// Digest section: per district, bags waiting, farmers, next truck.
function sharedDigestLines() {
  var pool = pendingPool();
  var keys = Object.keys(pool).sort(function (a, b) { return pool[b].bags - pool[a].bags; });
  if (!keys.length) return [];
  var lines = ['একসাথে ডেলিভারি, অপেক্ষায় থাকা:'];
  keys.forEach(function (k) {
    var p = pool[k];
    var nx = nextTruck(p.bags);
    var tail = nx ? 'পরের গাড়ি ' + nx.label + ' (' + bn(nx.size) + ' বস্তা), আর ' + bn(nx.need) + ' বস্তা লাগবে' : 'সবচেয়ে বড় গাড়িও ভরার মতো';
    lines.push('  - ' + k + ': ' + bn(p.bags) + ' বস্তা, ' + bn(p.rows.length) + ' জন। ' + tail);
  });
  lines.push('');
  return lines;
}

function bn(n) {
  return String(n).replace(/\d/g, function (c) { return String.fromCharCode(0x09E6 + Number(c)); });
}

function ownerEmail() {
  if (NOTIFY_EMAIL === 'off') return '';
  if (NOTIFY_EMAIL) return NOTIFY_EMAIL;
  // Preferred: Project Settings > Script properties > NOTIFY_EMAIL = your Gmail.
  // Keeps the address out of this public file and needs no extra permission.
  var prop = PropertiesService.getScriptProperties().getProperty('NOTIFY_EMAIL');
  if (prop) return prop.trim();
  // Needs the "see your email address" permission; if it was not granted,
  // skip the email instead of crashing the whole request.
  try { return Session.getEffectiveUser().getEmail(); } catch (e) { console.error(e); return ''; }
}

// Run once from the editor (step 3). Safe to run again: it replaces its trigger.
function setup() {
  var mine = ['dailyDigest', 'staleCheck', 'weeklySummary'];
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (mine.indexOf(t.getHandlerFunction()) > -1) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('dailyDigest').timeBased().everyDays(1).atHour(DIGEST_HOUR).inTimezone(TZ).create();
  ScriptApp.newTrigger('staleCheck').timeBased().everyMinutes(30).create();
  ScriptApp.newTrigger('weeklySummary').timeBased().onWeekDay(ScriptApp.WeekDay.FRIDAY).atHour(9).inTimezone(TZ).create();
  getSheet();
  ensureProfileColumns(getSheet());
  sharedSheet();
  courierSheet();
  reviewSheet();
  dailyDigest(true);
}

// Every morning: who still has not been called, and what the site did in the
// last 24 hours. Skipped on a day with nothing to report.
function dailyDigest(force) {
  try { telegramDigest(force === true); } catch (err) { console.error('telegramDigest: ' + err); }
  var to = ownerEmail();
  if (!to) return;
  resyncTruckLevels();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var since = new Date(Date.now() - 24 * 3600 * 1000);
  var leads = dataRows(ss.getSheetByName(SHEET_NAME));
  var clicks = dataRows(ss.getSheetByName(CLICKS_NAME));
  var fresh = leads.filter(function (r) { return r[0] instanceof Date && r[0] >= since; });
  var waiting = leads.filter(function (r) { return r[9] === 'নতুন'; });
  var dayClicks = clicks.filter(function (r) { return r[0] instanceof Date && r[0] >= since; });
  var sharedLines = sharedDigestLines();
  var newCourier = dataRows(ss.getSheetByName(COURIER_NAME)).filter(function (r) { return r[COURIER_STATUS_COL - 1] === COURIER_NEW; });
  if (force !== true && !fresh.length && !waiting.length && !dayClicks.length && !sharedLines.length && !newCourier.length) return;

  var wa = dayClicks.filter(function (r) { return r[1] === 'WhatsApp'; }).length;
  var lines = [
    'গত ২৪ ঘণ্টা: ' + fresh.length + 'টি নতুন লিড (ফর্ম), ' + wa + ' বার WhatsApp, ' + (dayClicks.length - wa) + ' বার কল বোতামে ট্যাপ।',
    ''
  ];
  if (waiting.length) {
    lines.push('এখনো ফোন করা হয়নি (' + waiting.length + 'জন), অবস্থা "নতুন":');
    waiting.slice(0, 40).forEach(function (r) {
      lines.push('  - ' + r[1] + ', ' + r[2] + ', ' + r[3] + (r[4] ? ', ' + r[4] + ' বস্তা' : '') + ' (' + Utilities.formatDate(r[0], TZ, 'dd/MM HH:mm') + ')');
    });
    lines.push('ফোন করার পর শিটে "অবস্থা" বদলে দিন, তাহলে কাল আর এই তালিকায় আসবে না।', '');
  }
  if (newCourier.length) {
    lines.push('কুরিয়ার অর্ডার, অবস্থা "নতুন" (' + newCourier.length + 'টি):');
    newCourier.slice(0, 30).forEach(function (r) {
      lines.push('  - ' + r[0] + ': ' + r[2] + ', ' + r[3] + ', ' + r[5] + ', ' + r[8] + ' বস্তা' + (r[12] === 'হ্যাঁ' ? ' (ট্রাক)' : ''));
    });
    lines.push('');
  }
  if (sharedLines.length) sharedLines.forEach(function (l) { lines.push(l); });
  if (dayClicks.length) {
    lines.push('কোন পাতা থেকে বেশি ট্যাপ:');
    top(dayClicks, 2, 5).forEach(function (t) { lines.push('  - ' + t[0] + ': ' + t[1]); });
    lines.push('', 'কোথা থেকে এসেছেন:');
    top(dayClicks, 5, 5).forEach(function (t) { lines.push('  - ' + t[0] + ': ' + t[1]); });
  }
  var qs = dataRows(ss.getSheetByName(QUESTIONS_NAME)).filter(function (r) { return r[7] === 'নতুন'; });
  if (qs.length) lines.push('', 'SilageBD প্রশ্ন: ' + qs.length);
  lines.push('', 'শিট: ' + ss.getUrl());
  MailApp.sendEmail(to, 'খামারভেস্ট লিড: ' + fresh.length + ' নতুন, ' + waiting.length + ' জনকে ফোন বাকি', lines.join('\n'));
}

function dataRows(sheet) {
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues();
}

function top(rows, col, n) {
  var c = {};
  rows.forEach(function (r) { var k = String(r[col] || '(জানা নেই)'); c[k] = (c[k] || 0) + 1; });
  return Object.keys(c).map(function (k) { return [k, c[k]]; })
    .sort(function (a, b) { return b[1] - a[1]; }).slice(0, n);
}

function getSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
    sheet.getRange('A:A').setNumberFormat('dd/MM/yyyy HH:mm');
    var status = SpreadsheetApp.newDataValidation()
      .requireValueInList(['নতুন', 'কল করা হয়েছে', 'দাম জানানো হয়েছে', 'অর্ডার হয়েছে', 'ডেলিভারি হয়েছে', 'বাতিল'], true).build();
    sheet.getRange('J2:J').setDataValidation(status);
    var source = SpreadsheetApp.newDataValidation()
      .requireValueInList(['ওয়েবসাইট ফর্ম', 'WhatsApp', 'ফোন কল', 'Facebook', 'আগাম চাহিদা', 'একসাথে ডেলিভারি', 'কুরিয়ার', 'অন্যান্য'], true).build();
    sheet.getRange('I2:I').setDataValidation(source);
  }
  ensureProfileColumns(sheet);
  return sheet;
}

// Sheets created before the খামারি প্রোফাইল form: add the extra headers (L-O) once and allow the new
// মাধ্যম value. Safe to run again.
function ensureProfileColumns(sheet) {
  if (sheet.getLastRow() < 1 || sheet.getRange(1, PROFILE_ID_COL).getValue()) return;
  sheet.getRange(1, PROFILE_ID_COL, 1, 4).setValues([HEADERS.slice(PROFILE_ID_COL - 1)]).setFontWeight('bold');
  sheet.getRange('I2:I').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(LEAD_SOURCES, true).build());
}

function contactOk(d) {
  var c = clip(d.contact_ok, 20);
  return c === 'phone,sms' ? 'ফোন, SMS' : (c ? 'ফোন' : '');
}

// "গরু ১০, ছাগল/ভেড়া ২, মহিষ ১ (মোট ১৩)" from the three counts, or '' when none given.
function profileAnimals(d) {
  var c = parseInt(toAsciiDigits(clip(d.cows, 6)).replace(/\D/g, ''), 10) || 0;
  var g = parseInt(toAsciiDigits(clip(d.goats, 6)).replace(/\D/g, ''), 10) || 0;
  var b = parseInt(toAsciiDigits(clip(d.buffalo, 6)).replace(/\D/g, ''), 10) || 0;
  var parts = [];
  if (c) parts.push('গরু ' + bn(c));
  if (g) parts.push('ছাগল/ভেড়া ' + bn(g));
  if (b) parts.push('মহিষ ' + bn(b));
  return parts.length ? parts.join(', ') + ' (মোট ' + bn(c + g + b) + ')' : '';
}

// Step 2 of the খামারি প্রোফাইল form: fill the row that step 1 created (found by লিড আইডি).
// Touches only the farmer's own answers; অবস্থা, মাধ্যম and "নোট (নিজের)" stay as the owner left them.
// Returns false when the id is not found (then the caller appends a normal row).
function updateProfile(d, name, phone) {
  var id = clip(d.lead_id, 40);
  if (!id) return false;
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var row = -1, sheet, locTxt = '';
  try {
    sheet = getSheet();
    var last = sheet.getLastRow();
    if (last < 2) return false;
    var ids = sheet.getRange(2, PROFILE_ID_COL, last - 1, 1).getValues();
    for (var i = ids.length - 1; i >= 0; i--) { if (String(ids[i][0]) === id) { row = i + 2; break; } }
    if (row < 0) return false;
    locTxt = clip(d.location, 120) || [clip(d.district, 60), clip(d.upazila, 60)].filter(Boolean).join(', ');
    if (name) sheet.getRange(row, 2).setValue(name);
    if (phone) sheet.getRange(row, 3).setValue("'" + phone);
    if (locTxt) sheet.getRange(row, 4).setValue(locTxt);
    var bags = toAsciiDigits(clip(d.bags, 20));
    if (bags) sheet.getRange(row, 5).setValue(bags);
    sheet.getRange(row, 6).setValue(clip(d.note, 700));
    sheet.getRange(row, 13, 1, 2).setValues([[clip(d.farm_name, 80), profileAnimals(d)]]);
    if (d.shared_delivery === true) logShared(d, name, phone);
  } finally {
    lock.releaseLock();
  }
  var to = ownerEmail();
  if (to) {
    MailApp.sendEmail(to, 'খামারি প্রোফাইল পূর্ণ: ' + (name || phone) + ' (' + clip(locTxt, 40) + ')',
      'নাম: ' + (name || '(দেননি)') + '\nমোবাইল: ' + phone + '\nএলাকা: ' + locTxt +
      (clip(d.address, 200) ? '\nঠিকানা: ' + clip(d.address, 200) : '') + '\nখামার: ' + (clip(d.farm_name, 80) || '(দেননি)') +
      '\nপশু: ' + (profileAnimals(d) || '(দেননি)') + '\nমাসে বস্তা: ' + (toAsciiDigits(clip(d.bags, 20)) || '(দেননি)') +
      '\nতথ্য: ' + clip(d.note, 700) + '\nপাতা: ' + clip(d.page, 200) + '\nউৎস: ' + clip(d.source, 80) +
      '\n\nশিট: ' + SpreadsheetApp.getActiveSpreadsheet().getUrl() + ' (সারি ' + row + ')');
  }
  telegramLead(d, name, phone, '<b>খামারি প্রোফাইল পূর্ণ</b>', 'OTHER');
  return true;
}


// ---- Reviews (/review) ----
// Own tab, own alert. Deliberately outside the Leads tab and every lead counter: a review is not
// someone waiting for a call, so it must not appear in the digest, the stale alert or the weekly total.

function reviewSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(REVIEW_NAME) || ss.insertSheet(REVIEW_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(REVIEW_HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, REVIEW_HEADERS.length).setFontWeight('bold');
    sheet.getRange('A:A').setNumberFormat('dd/MM/yyyy HH:mm');
  }
  sheet.getRange(2, REVIEW_STATUS_COL, Math.max(sheet.getMaxRows() - 1, 1), 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(REVIEW_STATUSES, true).build());
  return sheet;
}

// Text typed by a visitor goes into a cell: a leading = + - @ would run as a formula.
function cellText(v) {
  var t = String(v == null ? '' : v);
  return /^[=+\-@]/.test(t) ? "'" + t : t;
}

function logReview(d) {
  var stars = parseInt(toAsciiDigits(String(d.stars == null ? '' : d.stars)), 10);
  var name = clip(d.name, 60);
  if (!name || !(stars >= 1 && stars <= 5) || d.consent !== true) return ok();
  var district = clip(d.district, 60), upazila = clip(d.upazila, 60), comment = clip(d.comment, 400);
  var phone = toAsciiDigits(clip(d.phone, 30)).replace(/[^\d+]/g, '');
  reviewSheet().appendRow([new Date(), cellText(name), cellText(district), cellText(upazila), stars, cellText(comment),
    phone ? "'" + phone : '', 'হ্যাঁ', REVIEW_PENDING]);
  var to = ownerEmail();
  if (to) {
    try {
      MailApp.sendEmail(to, 'নতুন রিভিউ: ' + name + ' (' + bn(stars) + ' তারা)',
        'তারা: ' + bn(stars) + '\nনাম: ' + name + '\nজেলা: ' + [district, upazila].filter(Boolean).join(', ') +
        '\nমন্তব্য: ' + (comment || '(দেননি)') + '\n\nসাইটে দেখাতে শিটে অবস্থা "অনুমোদিত" করুন।\nশিট: ' + sheetUrl());
    } catch (err) { console.error('review mail: ' + err); }
  }
  telegramReview(name, district, upazila, stars, comment);
  return ok();
}

function telegramReview(name, district, upazila, stars, comment) {
  try {
    if (!tgConfig()) return;
    var cfg = tgConfig();
    var key = tgTopic(cfg, 'REVIEW') ? 'REVIEW' : 'OTHER';
    var bar = new Array(stars + 1).join('★') + new Array(6 - stars).join('☆');
    var blocks = [['⭐ <b>নতুন রিভিউ</b> (অনুমোদনের অপেক্ষায়)'], [bar + '  ' + bn(stars) + '/৫'],
      ['<b>' + esc(name) + '</b>', esc([district, upazila].filter(Boolean).join(', '))],
      [comment ? esc(comment) : '<i>মন্তব্য দেননি</i>'], [bnWhen(new Date())]];
    tgSend(tgJoin(blocks), key, [[{ text: '📊 শিট', url: sheetUrl() }]]);
  } catch (err) { console.error('telegramReview: ' + err); }
}

// ---- Courier orders (/courier) ----

function courierSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(COURIER_NAME) || ss.insertSheet(COURIER_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(COURIER_HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, COURIER_HEADERS.length).setFontWeight('bold');
    sheet.getRange('B:B').setNumberFormat('dd/MM/yyyy HH:mm');
  }
  sheet.getRange(2, COURIER_STATUS_COL, Math.max(sheet.getMaxRows() - 1, 1), 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(COURIER_STATUSES, true).build());
  return sheet;
}

function pad4(n) { return ('0000' + n).slice(-4); }

// Appends the courier row and returns the order object. The sequence number lives in a
// Script property, guarded by a lock, and is never lower than the tab's row count.
function logCourier(d, name, phone) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sheet = courierSheet();
    var props = PropertiesService.getScriptProperties();
    var seq = Math.max(parseInt(props.getProperty('COURIER_SEQ') || '0', 10), Math.max(sheet.getLastRow() - 1, 0)) + 1;
    props.setProperty('COURIER_SEQ', String(seq));
    var o = {
      no: 'KV-C-' + pad4(seq),
      date: new Date(),
      name: name,
      phone: phone,
      alt: toAsciiDigits(clip(d.alt_phone, 30)).replace(/[^\d+]/g, ''),
      district: clip(d.district, 60),
      upazila: clip(d.upazila, 80),
      address: clip(d.address, 200),
      branch: clip(d.branch, 120),
      bags: parseInt(toAsciiDigits(clip(d.bags, 10)).replace(/\D/g, ''), 10) || 0,
      silage: Number(d.silage_amount) || 0,
      fee: Number(d.courier_amount) || 0,
      total: Number(d.total) || 0,
      truck: d.truck_mode === true || d.truck_mode === 'true',
      svc: clip(d.service, 20),
      paytype: clip(d.pay_type, 40),
      trx: clip(d.trx_id, 30),
      sent: Number(d.amount_sent) || 0,
      note: clip(d.note, 600)
    };
    sheet.appendRow([o.no, o.date, o.name, "'" + o.phone, o.alt ? "'" + o.alt : '', o.district, o.upazila, o.branch,
      o.bags, o.silage, o.fee, o.total, o.truck ? 'হ্যাঁ' : 'না', o.svc, o.paytype, o.trx, o.sent || '',
      o.note, COURIER_NEW, '']);
    return o;
  } finally {
    lock.releaseLock();
  }
}

function courierFromRow(r) {
  return {
    no: String(r[0]), date: r[1], name: String(r[2]), phone: String(r[3]).replace(/^'/, ''), alt: String(r[4] || '').replace(/^'/, ''),
    district: String(r[5]), upazila: String(r[6]), branch: String(r[7]), bags: Number(r[8]) || 0,
    silage: Number(r[9]) || 0, fee: Number(r[10]) || 0, total: Number(r[11]) || 0, truck: r[12] === 'হ্যাঁ',
    svc: String(r[13] || ''), paytype: String(r[14] || ''), trx: String(r[15] || ''), sent: Number(r[16]) || 0, note: String(r[17] || '')
  };
}

function findCourier(no) {
  var rows = dataRows(SpreadsheetApp.getActiveSpreadsheet().getSheetByName(COURIER_NAME));
  for (var i = 0; i < rows.length; i++) if (String(rows[i][0]) === no) return courierFromRow(rows[i]);
  return null;
}

function payLine(o) {
  if (!o.trx) return 'কুরিয়ার খরচ এখনো পাঠাননি';
  return o.svc + (o.paytype ? ' (' + o.paytype + ')' : '') + (o.sent ? ' ' + bn(o.sent) + ' টাকা' : '') + ' পাঠিয়েছেন, TrxID ' + o.trx;
}

function amountLine(o) {
  if (o.truck) return bn(o.bags) + ' বস্তা, ৫ টন বা বেশি: ট্রাকে পাঠাতে হবে, ফোন করুন';
  return bn(o.bags) + ' বস্তা, সাইলেজ ' + bn(o.silage) + ' + কুরিয়ার ' + bn(o.fee) + ' = মোট ' + bn(o.total) + ' টাকা';
}

// Plain text, for the owner email.
function courierText(o) {
  return ['অর্ডার: ' + o.no, 'নাম: ' + o.name, 'মোবাইল: ' + o.phone + (o.alt ? ' (বিকল্প ' + o.alt + ')' : ''),
    'জেলা: ' + o.district, 'উপজেলা: ' + o.upazila, o.address ? 'ঠিকানা: ' + o.address : '', 'সুন্দরবন শাখা: ' + o.branch, amountLine(o), 'পেমেন্ট: ' + payLine(o),
    'নোট: ' + o.note].filter(Boolean).join('\n');
}

// ---- Telegram (config only from Script properties; sends only, never reads updates) ----

function esc(t) {
  return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function tgConfig() {
  var p = PropertiesService.getScriptProperties();
  var token = (p.getProperty('TG_TOKEN') || '').trim(), chat = (p.getProperty('TG_CHAT_ID') || '').trim();
  if (!token || !chat) return null;
  return { token: token, chat: chat, props: p };
}

function tgTopic(cfg, key) {
  if (!key) return 0;
  var t = (cfg.props.getProperty('TG_TOPIC_' + key) || '').trim();
  return t ? parseInt(t, 10) : 0;
}

// buttons: [[{text, url}, ...], ...]. URL buttons only, no callback_data.
// Returns true when Telegram accepted it. Never throws.
function tgSend(text, topicKey, buttons) {
  try {
    var cfg = tgConfig();
    if (!cfg) return false;
    var payload = { chat_id: cfg.chat, text: text, parse_mode: 'HTML', disable_web_page_preview: true };
    var thread = tgTopic(cfg, topicKey);
    if (thread) payload.message_thread_id = thread;
    if (buttons && buttons.length) payload.reply_markup = { inline_keyboard: buttons };
    var res = UrlFetchApp.fetch('https://api.telegram.org/bot' + cfg.token + '/sendMessage', {
      method: 'post', contentType: 'application/json', payload: JSON.stringify(payload), muteHttpExceptions: true
    });
    if (res.getResponseCode() !== 200) { console.error('tgSend ' + res.getResponseCode() + ' ' + res.getContentText().slice(0, 300)); return false; }
    return true;
  } catch (err) {
    console.error('tgSend: ' + err);
    return false;
  }
}

function sheetUrl() { return SpreadsheetApp.getActiveSpreadsheet().getUrl(); }

// Phone as 8801XXXXXXXXX, or '' when it is not a Bangladeshi mobile. Accepts 01712345678,
// 1712345678, 8801712345678, +8801712345678, 008801712345678, "+88 017-1234-5678", Bengali digits.
function normBd(p) {
  var n = toAsciiDigits(String(p || '')).replace(/\D/g, '');
  if (n.indexOf('00') === 0) n = n.slice(2);
  if (n.indexOf('880') === 0) { /* keep */ }
  else if (n.charAt(0) === '0') n = '88' + n;
  else if (n.length === 10 && n.charAt(0) === '1') n = '880' + n;
  return /^8801[3-9]\d{8}$/.test(n) ? n : '';
}

// Run from the editor: logs sample inputs and what they become.
function phoneTest() {
  ['01712345678', '1712345678', '8801712345678', '+8801712345678', '008801712345678', '+88 017-1234-5678',
    '০১৭১২৩৪৫৬৭৮', '(017) 1234.5678', '12345', '01212345678'].forEach(function (x) {
    Logger.log(x + ' -> ' + (normBd(x) ? '+' + normBd(x) : '(invalid, shown as typed)'));
  });
}

// Plain text (never inside <b>/<code>/a link) so Telegram offers tap-to-call.
function phoneLine(p, label) {
  var n = normBd(p);
  return (label ? label + ': ' : '') + (n ? '+' + n : esc(p));
}

function waButton(phone, text) {
  var n = normBd(phone);
  return n ? { text: '💬 WhatsApp', url: 'https://wa.me/' + n + '?text=' + encodeURIComponent(text) } : null;
}

// Prefilled WhatsApp replies behind the 💬 button: the farmer sees their own details back and
// the message ends in a question, so it can be sent as is. No dates, no stock words.
function waHello(name) {
  name = String(name || '').trim();
  return 'আসসালামু আলাইকুম' + (name ? ' ' + name : '') + ', খামারভেস্ট থেকে বলছি। ';
}

function waCourierText(o) {
  var head = waHello(o.name) + 'আপনার কুরিয়ার অর্ডার #' + o.no + ' পেয়েছি: ' + bn(o.bags) + ' বস্তা';
  if (o.truck) return head + '। এত বস্তা মিনি ট্রাকে পাঠাতে হবে, খরচটা ফোনে জানাব। কখন ফোন করলে সুবিধা হবে?';
  return head + (o.branch ? ', সুন্দরবন কুরিয়ার ' + o.branch + ' শাখা' : '') + '। সাইলেজ ' + fmtMoney(o.silage) +
    ' টাকা + কুরিয়ার খরচ ' + fmtMoney(o.fee) + ' টাকা = মোট ' + fmtMoney(o.total) + ' টাকা। সব ঠিক আছে কি?';
}

function waLeadText(d, name) {
  var hi = waHello(name);
  var bags = toAsciiDigits(clip(d.bags, 20));
  var bagTxt = /^\d+$/.test(bags) ? bn(bags) + ' বস্তা' : '';
  var where = [clip(d.upazila, 40), clip(d.district, 40)].filter(Boolean).join(', ') || clip(d.location, 80);
  if (d.site === 'compost') return hi + 'কম্পোস্টের জন্য আপনার অনুরোধ পেয়েছি। কখন ফোন করলে সুবিধা হবে?';
  if (d.form_type === 'courier_order') return hi + 'আপনার কুরিয়ার অর্ডার পেয়েছি। কখন ফোন করলে সুবিধা হবে?';
  if (d.form_type === 'call_form') {
    var cows = toAsciiDigits(clip(d.animals, 10));
    return hi + 'আপনার খামারের সাইলেজের হিসাবের অনুরোধ পেয়েছি' + (/^\d+$/.test(cows) ? ' (' + bn(cows) + 'টা গরু)' : '') +
      '। কখন ফোন করলে সুবিধা হবে?';
  }
  if (d.form_type === 'farmer_profile')
    return hi + 'নতুন মৌসুমের সাইলেজের জন্য আপনার তথ্য পেয়েছি। সাইলেজ তৈরি হলে বা সরবরাহ নিয়ে খবর থাকলে আপনাকে আগে ফোন করব। এর মধ্যে আর কিছু জানতে চান?';
  if (d.form_type === 'advance_booking')
    return hi + 'নতুন মৌসুমের সাইলেজের জন্য আপনার চাহিদা পেয়েছি। নতুন সাইলেজ তৈরি হলে আপনাকে আগে ফোন করব। এর মধ্যে আর কিছু জানতে চান?';
  if (d.form_type === 'shared_delivery')
    return hi + 'একসাথে ডেলিভারির জন্য আপনার চাহিদা পেয়েছি' + (bagTxt || where ? ' (' + [bagTxt, where].filter(Boolean).join(', ') + ')' : '') +
      '। ডেলিভারির আগে ফোন করে সব জানাব। এর মধ্যে আর কিছু জানতে চান?';
  return hi + 'সাইলেজের জন্য আপনার অনুরোধ পেয়েছি' + (bagTxt || where ? ' (' + [bagTxt, where].filter(Boolean).join(', ') + ')' : '') +
    '। কখন ফোন করলে সুবিধা হবে?';
}

function fmtMoney(n) {
  var s = String(Math.round(Number(n) || 0)), o = '';
  while (s.length > 3) { o = ',' + s.slice(-3) + o; s = s.slice(0, -3); }
  return bn(s + o);
}

var BN_MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];

// "২৩ নভেম্বর, রাত ১১:১৭"
function bnWhen(date) {
  var d = date instanceof Date ? date : new Date();
  var day = Number(Utilities.formatDate(d, TZ, 'd')), mon = Number(Utilities.formatDate(d, TZ, 'M')) - 1;
  var h = Number(Utilities.formatDate(d, TZ, 'H')), m = Utilities.formatDate(d, TZ, 'mm');
  var part = h < 4 ? 'রাত' : h < 6 ? 'ভোর' : h < 12 ? 'সকাল' : h < 15 ? 'দুপুর' : h < 17 ? 'বিকাল' : h < 19 ? 'সন্ধ্যা' : 'রাত';
  var h12 = h % 12 === 0 ? 12 : h % 12;
  return bn(day) + ' ' + BN_MONTHS[mon] + ', ' + part + ' ' + bn(h12) + ':' + bn(m);
}

// Blocks of lines, blank line between blocks, empty blocks and lines dropped.
function tgJoin(blocks) {
  return blocks.map(function (b) { return b.filter(Boolean).join('\n'); }).filter(Boolean).join('\n\n');
}

function courierMessage(o, sample) {
  var head = '🚚 <b>নতুন কুরিয়ার অর্ডার</b>  #' + esc(o.no);
  var money = o.truck
    ? '<b>৫ টন বা বেশি</b>: মিনি ট্রাকে পাঠাতে হবে, ফোন করুন'
    : 'সাইলেজ ' + fmtMoney(o.silage) + ' + কুরিয়ার ' + fmtMoney(o.fee) + ' = <b>' + fmtMoney(o.total) + ' টাকা</b>';
  var pay = o.trx ? ['পেমেন্ট: ' + esc([o.svc, o.paytype, o.sent ? fmtMoney(o.sent) + ' টাকা' : ''].filter(Boolean).join(' · ')),
    'TrxID: <b>' + esc(o.trx) + '</b>'] : [];
  var note = o.note && o.note.indexOf(' | ') === -1 ? 'নোট: ' + esc(o.note) : ''; // the web form's note is a generated summary
  return tgJoin([
    sample ? ['<i>নমুনা (আসল অর্ডার নয়)</i>'] : [],
    [head],
    ['<b>' + esc(o.name) + '</b>', phoneLine(o.phone), o.alt ? phoneLine(o.alt, 'বিকল্প') : ''],
    [esc([o.address, o.upazila, o.district].filter(Boolean).join(', ')), 'শাখা: <b>' + esc(o.branch) + '</b>'],
    ['<b>' + bn(o.bags) + ' বস্তা</b> (' + bn(o.bags * 50) + ' কেজি)', money],
    pay,
    [note, bnWhen(o.date)]
  ]);
}

// Message for every non-courier form lead. d = the posted fields.
function leadMessage(d, name, phone, label) {
  var compost = d.site === 'compost';
  var head = compost ? '🌱 <b>কম্পোস্ট লিড</b>' : label;
  var note = clip(d.note, 400);
  var noteLines = [];
  if (compost) note = note.replace(/^সাইট:\s*কম্পোস্ট[\s|:,.\-]*/, '');
  if (note.indexOf(' | ') > -1) {
    note.split(' | ').slice(1).forEach(function (part) { if (part.trim()) noteLines.push(esc(part.trim())); });
  } else if (note) {
    noteLines.push('নোট: ' + esc(note));
  }
  var bags = toAsciiDigits(clip(d.bags, 20));
  return tgJoin([
    [head],
    ['<b>' + esc(name || 'নাম দেননি') + '</b>', phone ? phoneLine(phone) : ''],
    [clip(d.location, 120) ? esc(clip(d.location, 120)) : '', bags ? '<b>' + esc(/^\d+$/.test(bags) ? bn(bags) + ' বস্তা' : bags) + '</b>' : ''],
    noteLines,
    [bnWhen(new Date())]
  ]);
}

function telegramLead(d, name, phone, label, topicKey) {
  try {
    if (!tgConfig()) return;
    var row1 = [];
    var wa = waButton(phone, waLeadText(d, name));
    if (wa) row1.push(wa);
    var kb = [];
    if (row1.length) kb.push(row1);
    kb.push([{ text: '📊 শিট', url: sheetUrl() }]);
    tgSend(leadMessage(d, name, phone, label), topicKey, kb);
  } catch (err) { console.error('telegramLead: ' + err); }
}

function telegramCourier(o) {
  try {
    if (!tgConfig()) return;
    var row1 = [];
    var wa = waButton(o.phone, waCourierText(o));
    if (wa) row1.push(wa);
    var kb = [];
    if (row1.length) kb.push(row1);
    kb.push([{ text: '📊 শিট', url: sheetUrl() }]);
    tgSend(courierMessage(o, false), 'COURIER', kb);
  } catch (err) { console.error('telegramCourier: ' + err); }
}

// Run from the editor to check the bot, chat and topics: a sample courier message to the
// courier topic (marked "নমুনা", nothing is saved) and one line to the other topics.
function tgTest() {
  var sample = { no: 'KV-C-0007', date: new Date(), name: 'আব্দুল করিম', phone: '01712345678', alt: '01811111111',
    district: 'সিরাজগঞ্জ', upazila: 'উল্লাপাড়া', branch: 'উল্লাপাড়া বাসস্ট্যান্ড', bags: 13, silage: 6175, fee: 3900, total: 10075,
    truck: false, svc: 'বিকাশ', paytype: 'কুরিয়ার খরচ', trx: '9A7K3XQ2LM', sent: 3900, note: '' };
  Logger.log('COURIER: ' + tgSend(courierMessage(sample, true), 'COURIER', [[waButton(sample.phone, waCourierText(sample))], [{ text: '📊 শিট', url: sheetUrl() }]]));
  ['CALL', 'OTHER'].forEach(function (k) {
    Logger.log(k + ': ' + tgSend('✅ খামারভেস্ট লিড বট: সংযোগ ঠিক আছে (' + k + ')', k, null));
  });
}

// ---- More Telegram alerts: stale orders, digests, truck, site alerts, questions ----

function isTest(name) { return /TEST/i.test(String(name || '')); }

// Which form a Leads row came from: its মাধ্যম, with compost leads told apart by the note.
function leadMedium(r) {
  if (/^সাইট:\s*কম্পোস্ট/.test(String(r[5] || ''))) return 'কম্পোস্ট';
  return String(r[8] || 'ওয়েবসাইট ফর্ম');
}

// Leads rows that count (not tests, not courier: those are listed from the courier tab).
function realLeads() {
  return dataRows(SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME)).filter(function (r) {
    return r[0] instanceof Date && !isTest(r[1]) && r[8] !== 'কুরিয়ার';
  });
}

function realCourier() {
  return dataRows(SpreadsheetApp.getActiveSpreadsheet().getSheetByName(COURIER_NAME)).filter(function (r) {
    return r[1] instanceof Date && !isTest(r[2]);
  });
}

function bnAgo(ms) {
  var m = Math.floor(ms / 60000);
  if (m < 60) return bn(m) + ' মিনিট';
  var h = Math.floor(m / 60);
  if (h < 48) return bn(h) + ' ঘণ্টা';
  return bn(Math.floor(h / 24)) + ' দিন';
}

function more(n, shown) { return n > shown ? '\nআরও ' + bn(n - shown) + 'টি' : ''; }

// 1. Rows still "নতুন" after 2 hours, once each, 7:00-22:00 Dhaka.
function staleCheck() {
  try {
    if (!tgConfig()) return;
    var hour = Number(Utilities.formatDate(new Date(), TZ, 'H'));
    if (hour < 7 || hour >= 22) return;
    var props = PropertiesService.getScriptProperties();
    var seen = [];
    try { seen = JSON.parse(props.getProperty('STALE_ALERTED') || '[]'); } catch (e) { seen = []; }
    var now = Date.now(), items = [];
    realLeads().forEach(function (r) {
      if (r[9] !== 'নতুন' || now - r[0].getTime() < 2 * 3600 * 1000) return;
      items.push({ key: SHEET_NAME + '|' + r[0].getTime() + '|' + r[2], name: r[1], phone: r[2], where: r[3], at: r[0], courier: '' });
    });
    realCourier().forEach(function (r) {
      if (r[COURIER_STATUS_COL - 1] !== COURIER_NEW || now - r[1].getTime() < 2 * 3600 * 1000) return;
      items.push({ key: COURIER_NAME + '|' + r[1].getTime() + '|' + r[3], name: r[2], phone: r[3], where: r[5], at: r[1], courier: String(r[0]) });
    });
    items = items.filter(function (it) { return seen.indexOf(it.key) === -1; });
    if (!items.length) return;
    items.sort(function (a, b) { return a.at - b.at; });
    var shown = items.slice(0, 15);
    var blocks = [['⏰ <b>ফোন করা হয়নি (২ ঘণ্টার বেশি)</b>']];
    shown.forEach(function (it) {
      blocks.push(['<b>' + esc(it.name || 'নাম দেননি') + '</b>', phoneLine(it.phone), (it.where ? esc(it.where) + ' · ' : '') + bnAgo(now - it.at.getTime()) + ' আগে']);
    });
    var text = tgJoin(blocks) + more(items.length, shown.length);
    var kb = [];
    if (items.length === 1) {
      var b = waButton(items[0].phone, items[0].courier
        ? waHello(items[0].name) + 'আপনার কুরিয়ার অর্ডার #' + items[0].courier + ' পেয়েছি। অর্ডারটা কনফার্ম করতে কখন ফোন করলে সুবিধা হবে?'
        : waHello(items[0].name) + 'আপনার অনুরোধ পেয়েছি। কখন ফোন করলে সুবিধা হবে?');
      if (b) kb.push([b]);
    }
    kb.push([{ text: '📊 শিট', url: sheetUrl() }]);
    if (tgSend(text, 'ALERTS', kb)) {
      items.forEach(function (it) { seen.push(it.key); });
      props.setProperty('STALE_ALERTED', JSON.stringify(seen.slice(-500)));
    }
  } catch (err) { console.error('staleCheck: ' + err); }
}

// 2. Short Telegram version of the 8am digest, main chat.
function telegramDigest(force) {
  if (!tgConfig()) return;
  var since = Date.now() - 24 * 3600 * 1000;
  var fresh = realLeads().filter(function (r) { return r[0].getTime() >= since; });
  var courierDay = realCourier().filter(function (r) { return r[1].getTime() >= since; });
  var waiting = realLeads().filter(function (r) { return r[9] === 'নতুন'; });
  var waitingCourier = realCourier().filter(function (r) { return r[COURIER_STATUS_COL - 1] === COURIER_NEW; });
  var pool = pendingPool(), poolKeys = Object.keys(pool);
  if (!force && !fresh.length && !courierDay.length && !waiting.length && !waitingCourier.length && !poolKeys.length) return;
  var by = {};
  fresh.forEach(function (r) { var m = leadMedium(r); by[m] = (by[m] || 0) + 1; });
  var counts = Object.keys(by).map(function (m) { return m + ': ' + bn(by[m]); });
  var people = waiting.map(function (r) { return esc(r[1] || 'নাম দেননি') + '\n' + phoneLine(r[2]); })
    .concat(waitingCourier.map(function (r) { return esc(r[2]) + ' (কুরিয়ার)\n' + phoneLine(r[3]); }));
  var blocks = [
    ['📋 <b>আজকের সারাংশ</b>'],
    ['গত ২৪ ঘণ্টায় নতুন লিড: <b>' + bn(fresh.length) + '</b>'].concat(counts),
    ['কুরিয়ার অর্ডার: <b>' + bn(courierDay.length) + '</b>']
  ];
  if (people.length) blocks.push(['ফোন করা হয়নি: <b>' + bn(people.length) + ' জন</b>', people.slice(0, 10).join('\n\n') + more(people.length, 10)]);
  if (poolKeys.length) blocks.push(['একসাথে ডেলিভারি, অপেক্ষায়:'].concat(poolKeys.map(function (k) {
    return esc(k) + ': <b>' + bn(pool[k].bags) + ' বস্তা</b> (' + bn(pool[k].rows.length) + ' জন)';
  })));
  tgSend(tgJoin(blocks), null, [[{ text: '📊 শিট', url: sheetUrl() }]]);
}

// 3. Truck size crossed (called from checkTruckAlert). Sizes stay in this script only.
function telegramTruck(district, pool, truck, nx) {
  try {
    if (!tgConfig()) return;
    var blocks = [['🚛 <b>' + esc(district) + ': ' + bn(pool.bags) + ' বস্তা জমেছে</b>'],
      [esc(truck.label) + ' (' + bn(truck.bags) + ' বস্তা) ভরার মতো' + (nx ? '\n' + esc(nx.label) + ' ভরতে আর ' + bn(nx.need) + ' বস্তা লাগবে' : '')]];
    pool.rows.slice(0, 25).forEach(function (r) {
      blocks.push(['<b>' + esc(r[1]) + '</b>', phoneLine(r[2]), (r[4] ? esc(r[4]) + ' · ' : '') + bn(Number(r[5]) || 0) + ' বস্তা']);
    });
    tgSend(tgJoin(blocks) + more(pool.rows.length, 25), 'ALERTS', [[{ text: '📊 শিট', url: sheetUrl() }]]);
  } catch (err) { console.error('telegramTruck: ' + err); }
}

// 4. Relay from the GitHub watchdog. Needs Script property ALERT_KEY; never touches a sheet.
function siteAlert(d) {
  try {
    var key = (PropertiesService.getScriptProperties().getProperty('ALERT_KEY') || '').trim();
    if (!key || String(d.key || '') !== key) return ok();
    var title = clip(d.title, 200);
    var url = /^https:\/\//.test(String(d.url || '')) ? clip(d.url, 500) : '';
    var text;
    if (d.resolved === true || d.resolved === 'true') {
      text = tgJoin([['✅ <b>সাইট ঠিক আছে</b>'], title ? [esc(title)] : []]);
    } else {
      text = tgJoin([['⚠️ <b>সাইটে সমস্যা</b>'], title ? ['<b>' + esc(title) + '</b>'] : [], clip(d.body, 1500) ? [esc(clip(d.body, 1500))] : []]);
    }
    tgSend(text, 'ALERTS', url ? [[{ text: 'বিস্তারিত', url: url }]] : null);
  } catch (err) { console.error('siteAlert: ' + err); }
  return ok();
}

// 5. Friday 9:00 Dhaka, main chat.
function weeklySummary() {
  try {
    if (!tgConfig()) return;
    var since = Date.now() - 7 * 24 * 3600 * 1000;
    var rows = realLeads().filter(function (r) { return r[0].getTime() >= since; });
    var courier = realCourier().filter(function (r) { return r[1].getTime() >= since; });
    var bags = courier.reduce(function (a, r) { return a + (Number(r[8]) || 0); }, 0);
    var total = rows.length + courier.length;
    var by = {};
    rows.forEach(function (r) { var m = leadMedium(r); by[m] = (by[m] || 0) + 1; });
    if (courier.length) by['কুরিয়ার'] = courier.length;
    var medium = Object.keys(by).sort(function (a, b) { return by[b] - by[a]; }).map(function (m) { return m + ': ' + bn(by[m]); });
    var area = {};
    rows.forEach(function (r) { var k = String(r[3] || '').trim(); if (k) area[k] = (area[k] || 0) + 1; });
    courier.forEach(function (r) { var k = [r[6], r[5]].filter(Boolean).join(', '); if (k) area[k] = (area[k] || 0) + 1; });
    var topArea = Object.keys(area).sort(function (a, b) { return area[b] - area[a]; }).slice(0, 5)
      .map(function (k) { return esc(k) + ': ' + bn(area[k]); });
    var src = { 'এআই (ChatGPT ইত্যাদি)': 0, 'গুগল': 0, 'ফেসবুক': 0, 'সরাসরি বা অন্য': 0 };
    rows.forEach(function (r) {
      var v = String(r[7] || '').toLowerCase();
      if (/chatgpt|openai|perplexity|copilot|gemini|claude|meta_ai/.test(v)) src['এআই (ChatGPT ইত্যাদি)']++;
      else if (/google/.test(v)) src['গুগল']++;
      else if (/facebook|fb/.test(v)) src['ফেসবুক']++;
      else src['সরাসরি বা অন্য']++;
    });
    var srcLines = Object.keys(src).filter(function (k) { return src[k]; }).map(function (k) { return k + ': ' + bn(src[k]); });
    var blocks = [['📊 <b>সাপ্তাহিক হিসাব</b>', 'গত ৭ দিন'], ['মোট লিড: <b>' + bn(total) + '</b>'].concat(medium)];
    if (topArea.length) blocks.push(['এলাকা (সবচেয়ে বেশি):'].concat(topArea));
    if (srcLines.length) blocks.push(['কোথা থেকে এসেছেন:'].concat(srcLines));
    blocks.push(['কুরিয়ার অর্ডার: <b>' + bn(courier.length) + '</b>', 'মোট বস্তা: <b>' + bn(bags) + '</b>']);
    tgSend(tgJoin(blocks), null, [[{ text: '📊 শিট', url: sheetUrl() }]]);
  } catch (err) { console.error('weeklySummary: ' + err); }
}

// 6. silagebd.com question box.
function telegramQuestion(question, district, phone) {
  try {
    if (!tgConfig()) return;
    var blocks = [['❓ <b>SilageBD প্রশ্ন</b>'], [esc(question)], [district ? esc(district) : '', phone ? phoneLine(phone) : '']];
    var kb = [];
    var b = waButton(phone, 'আসসালামু আলাইকুম, Silage BD থেকে বলছি। আপনার প্রশ্নটি পেয়েছি।');
    if (b) kb.push([b]);
    kb.push([{ text: '📊 শিট', url: sheetUrl() }]);
    tgSend(tgJoin(blocks), 'OTHER', kb);
  } catch (err) { console.error('telegramQuestion: ' + err); }
}

function clip(v, n) {
  return String(v == null ? '' : v).trim().slice(0, n);
}

function toAsciiDigits(s) {
  return s.replace(/[০-৯]/g, function (c) { return String(c.charCodeAt(0) - 0x09E6); });
}

function ok() {
  return ContentService.createTextOutput('ok');
}

// Run from the editor when tgTest() fails: logs which bot the token belongs to
// and the chats it has recently been added to (with their real chat ids).
// Never logs the token. getUpdates only works for a bot without a webhook.
function tgDiagnose() {
  var token = (PropertiesService.getScriptProperties().getProperty('TG_TOKEN') || '').trim();
  if (!token) { Logger.log('TG_TOKEN নেই'); return; }
  var api = 'https://api.telegram.org/bot' + token + '/';
  var me = JSON.parse(UrlFetchApp.fetch(api + 'getMe', { muteHttpExceptions: true }).getContentText());
  Logger.log('বট: ' + (me.ok ? '@' + me.result.username : JSON.stringify(me)));
  var up = JSON.parse(UrlFetchApp.fetch(api + 'getUpdates', { muteHttpExceptions: true }).getContentText());
  if (!up.ok) { Logger.log('getUpdates: ' + up.description); return; }
  var seen = {};
  up.result.forEach(function (u) {
    var m = u.message || u.my_chat_member || u.channel_post || u.edited_message;
    if (m && m.chat && !seen[m.chat.id]) { seen[m.chat.id] = 1; Logger.log('চ্যাট: ' + m.chat.id + ' · ' + (m.chat.title || m.chat.type)); }
  });
  if (!Object.keys(seen).length) Logger.log('কোনো চ্যাট পাওয়া যায়নি: গ্রুপে একটা মেসেজ দিন, তারপর আবার চালান');
}
