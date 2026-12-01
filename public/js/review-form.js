// /review: private page the owner sends to farmers who already bought, to collect a review.
// Validates in Bengali and saves through window.saveLead (js/leads.js, form_type 'review';
// the Apps Script writes the "রিভিউ" tab with status "অপেক্ষায়" and alerts the owner on
// Telegram). Nothing appears on the site until the owner approves the row and runs
// npm run reviews:sync. After a successful save the thank-you card is shown, with a Google
// review link for EVERY submitter whatever the stars (Google forbids rating-based gating).
// If the save fails the form stays, with an error, so a farmer never sees a false thank-you.
(function () {
  var form = document.querySelector('form[data-review-form]');
  if (!form) return;
  var mount = document.querySelector('[data-review-mount]');
  var done = document.querySelector('[data-review-done]');
  var BN = '০১২৩৪৫৬৭৮৯';
  function bn(n) { return String(n).replace(/\d/g, function (d) { return BN[d]; }); }
  function en(s) { return String(s).replace(/[০-৯]/g, function (d) { return BN.indexOf(d); }); }
  function input(k) { return form.elements[k]; }
  var PHONE_RE = /^01\d{9}$/;
  var NAMES = { 1: 'একদম ভালো না', 2: 'ভালো না', 3: 'মোটামুটি', 4: 'ভালো', 5: 'খুব ভালো' };
  var sending = false;

  function phoneOf(v) { return en(v).replace(/[\s-]/g, ''); }
  function stars() {
    var r = form.querySelector('input[name=stars]:checked');
    return r ? parseInt(r.value, 10) : 0;
  }
  function errEl(k) { return document.getElementById('e-' + k); }
  function setErr(k, msg) {
    var e = errEl(k);
    if (e) e.textContent = msg;
    var f = form.elements[k];
    if (f && f.setAttribute && k !== 'stars') f.setAttribute('aria-invalid', 'true');
  }
  function clearErr(k) {
    var e = errEl(k);
    if (e) e.textContent = '';
    var f = form.elements[k];
    if (f && f.removeAttribute && k !== 'stars') f.removeAttribute('aria-invalid');
  }
  ['name', 'district', 'upazila', 'phone', 'consent'].forEach(function (k) {
    var el = input(k);
    if (!el) return;
    ['input', 'change'].forEach(function (ev) { el.addEventListener(ev, function () { clearErr(k); }); });
  });

  // Star label text under the stars.
  var starText = form.querySelector('[data-star-text]');
  form.querySelectorAll('input[name=stars]').forEach(function (r) {
    r.addEventListener('change', function () {
      clearErr('stars');
      if (starText) starText.textContent = bn(stars()) + ' তারা: ' + NAMES[stars()];
    });
  });

  function focusTarget(k) {
    if (k === 'stars') return form.querySelector('input[name=stars]');
    var el = input(k);
    if (k === 'district') {
      var btn = document.getElementById('f-district-btn');
      if (btn && el.className.indexOf('sr-only') > -1) return btn;
    }
    return el;
  }

  function validate() {
    var first = null;
    function bad(k, m) { setErr(k, m); if (!first) first = k; }
    if (!stars()) bad('stars', 'কত তারা দেবেন বেছে নিন');
    if (!input('name').value.trim()) bad('name', 'আপনার নাম লিখুন');
    if (!input('district').value) bad('district', 'জেলা বেছে নিন');
    var p = phoneOf(input('phone').value);
    if (p && !PHONE_RE.test(p)) bad('phone', '১১ সংখ্যার মোবাইল নম্বর দিন, যেমন ০১৭১২৩৪৫৬৭৮, অথবা ঘরটি ফাঁকা রাখুন');
    if (!input('consent').checked) bad('consent', 'সাইটে দেখানোর অনুমতি না দিলে মতামত পাঠানো যাবে না');
    if (first) { focusTarget(first).focus(); return false; }
    return true;
  }

  var sendErr = form.querySelector('[data-send-error]');
  var btn = form.querySelector('button[type=submit]');
  var label = form.querySelector('[data-btn-label]');
  function busy(on) {
    sending = on;
    if (btn) btn.disabled = on;
    if (label) label.textContent = on ? 'পাঠানো হচ্ছে...' : 'আমার মতামত পাঠান';
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (form.elements.website && form.elements.website.value) return; // honeypot
    if (sending) return;
    if (sendErr) sendErr.textContent = '';
    if (!validate()) return;
    busy(true);
    var saved = false;
    try { saved = typeof window.saveLead === 'function' && !!window.saveLead(payload()); } catch (err) { saved = false; }
    if (!saved) {
      busy(false);
      if (sendErr) sendErr.textContent = 'মতামত পাঠানো যায়নি। ইন্টারনেট দেখে একটু পরে আবার চেষ্টা করুন।';
      return;
    }
    if (typeof window.gaEvent === 'function') window.gaEvent('review_submitted', { stars: stars(), page_path: location.pathname });
    mount.hidden = true;
    done.hidden = false;
    done.focus();
    done.scrollIntoView({ block: 'start' });
  });

  function payload() {
    var p = phoneOf(input('phone').value);
    return {
      form_type: 'review',
      stars: stars(),
      name: input('name').value.trim(),
      district: input('district').value,
      upazila: input('upazila').value.trim(),
      comment: input('comment').value.trim(),
      phone: p,
      consent: !!input('consent').checked,
      website: form.elements.website ? form.elements.website.value : ''
    };
  }
})();
