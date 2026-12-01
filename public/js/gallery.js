// Gallery page (/gallery): click-to-load YouTube players and a photo lightbox.
//
// Why click-to-load: an embedded <iframe> pulls about 1 MB of YouTube script and
// fonts before the first frame, on a phone that is most of the page budget. The
// cards ship a thumbnail only; the player is created on tap, exactly like the
// drone video on the homepage.
//
// Why a lightbox rather than linking the image: the photos have different
// aspect ratios (portrait, landscape, square). A column grid shows them all at
// once, and a tapped photo opens at full size instead of jumping to a file.
(function () {
  function track(name, params) {
    if (typeof window.gaEvent === 'function') window.gaEvent(name, params);
  }
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- videos ------------------------------------------------------------
  document.querySelectorAll('[data-video-id]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var id = btn.getAttribute('data-video-id');
      var title = btn.getAttribute('data-video-title') || 'ভিডিও';
      var vertical = btn.getAttribute('data-video-shape') === 'vertical';
      track('video_play', { video_id: id, video_title: title, link_location: 'gallery' });
      var frame = document.createElement('iframe');
      frame.src = 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&rel=0&playsinline=1';
      frame.title = title;
      frame.className = 'absolute inset-0 h-full w-full';
      frame.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture; fullscreen');
      frame.setAttribute('allowfullscreen', '');
      frame.setAttribute('loading', 'lazy');
      btn.innerHTML = '';
      btn.removeAttribute('data-video-id');
      btn.classList.remove('group');
      btn.classList.add(vertical ? 'aspect-[9/16]' : 'aspect-video', 'bg-black');
      btn.appendChild(frame);
      frame.focus();
    });
  });

  // ---- lightbox ----------------------------------------------------------
  var box = document.getElementById('gallery-lightbox');
  var items = Array.prototype.slice.call(document.querySelectorAll('[data-gallery-photo]'));
  if (!box || !items.length) return;

  var img = box.querySelector('[data-lightbox-img]');
  var cap = box.querySelector('[data-lightbox-caption]');
  var count = box.querySelector('[data-lightbox-count]');
  var btnClose = box.querySelector('[data-lightbox-close]');
  var btnPrev = box.querySelector('[data-lightbox-prev]');
  var btnNext = box.querySelector('[data-lightbox-next]');
  var index = 0;
  var lastFocus = null;
  var bn = function (n) { return String(n).replace(/[0-9]/g, function (d) { return '০১২৩৪৫৬৭৮৯'[+d]; }); };

  function show(i) {
    index = (i + items.length) % items.length;
    var el = items[index];
    var full = el.getAttribute('data-full');
    img.src = full;
    img.alt = el.getAttribute('data-alt') || '';
    img.width = el.getAttribute('data-w') || 1200;
    img.height = el.getAttribute('data-h') || 900;
    cap.textContent = el.getAttribute('data-caption') || '';
    count.textContent = bn(index + 1) + ' / ' + bn(items.length);
    if (location.hash !== '#photo-' + (index + 1)) {
      try { history.replaceState(null, '', '#photo-' + (index + 1)); } catch (e) {}
    }
  }

  function open(i) {
    lastFocus = document.activeElement;
    show(i);
    box.hidden = false;
    document.body.classList.add('gallery-open');
    btnClose.focus();
  }

  function close() {
    box.hidden = true;
    document.body.classList.remove('gallery-open');
    if (location.hash.indexOf('#photo-') === 0) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
    }
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  items.forEach(function (el, i) {
    el.addEventListener('click', function (event) { event.preventDefault(); open(i); });
  });
  btnClose.addEventListener('click', close);
  btnPrev.addEventListener('click', function () { show(index - 1); });
  btnNext.addEventListener('click', function () { show(index + 1); });
  box.addEventListener('click', function (event) { if (event.target === box) close(); });

  document.addEventListener('keydown', function (event) {
    if (box.hidden) return;
    if (event.key === 'Escape') { close(); }
    else if (event.key === 'ArrowLeft') { show(index - 1); }
    else if (event.key === 'ArrowRight') { show(index + 1); }
    else if (event.key === 'Tab') {
      // Keep focus inside the dialog while it is open.
      var focusables = [btnClose, btnPrev, btnNext];
      var at = focusables.indexOf(document.activeElement);
      event.preventDefault();
      focusables[(at + (event.shiftKey ? -1 : 1) + focusables.length) % focusables.length].focus();
    }
  });

  // Swipe left/right on a phone, where the arrows are small targets.
  var startX = null, startY = null;
  box.addEventListener('touchstart', function (event) {
    var t = event.changedTouches[0];
    startX = t.clientX; startY = t.clientY;
  }, { passive: true });
  box.addEventListener('touchend', function (event) {
    if (startX === null) return;
    var t = event.changedTouches[0];
    var dx = t.clientX - startX, dy = t.clientY - startY;
    startX = null;
    if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy)) return;
    show(index + (dx < 0 ? 1 : -1));
  }, { passive: true });

  // A shared link (#photo-3) opens that photo directly.
  var m = /^#photo-(\d+)$/.exec(location.hash);
  if (m) { var n = Number(m[1]) - 1; if (n >= 0 && n < items.length) open(n); }

  if (reduced) box.classList.add('motion-reduce');
})();
