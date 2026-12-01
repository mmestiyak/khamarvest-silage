// Gallery page (/gallery): click-to-load YouTube players and a photo lightbox.
//
// Click-to-load: an embedded <iframe> pulls about 1 MB of YouTube script and fonts
// before the first frame, which on a phone is most of the page budget. The cards
// ship a thumbnail only; the player is created on tap, like the homepage video.
//
// Lightbox: photos come in portrait, landscape and square, so the grid shows them
// uncropped and a tap opens the large file. Esc, the backdrop and the close button
// close it, arrow keys and a swipe move between photos, Tab stays inside the dialog
// and focus returns to the photo that was tapped. #photo-N opens photo N directly
// (the homepage marquee links there).
(function () {
  function track(name, params) {
    if (typeof window.gaEvent === 'function') window.gaEvent(name, params);
  }
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- videos ------------------------------------------------------------
  document.querySelectorAll('button[data-video-id]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var id = btn.getAttribute('data-video-id');
      var title = btn.getAttribute('data-video-title') || 'ভিডিও';
      var vertical = btn.getAttribute('data-video-shape') === 'vertical';
      track('video_play', { video_id: id, video_title: title, link_location: 'gallery' });
      var box = document.createElement('div');
      box.className = 'relative w-full overflow-hidden rounded-[8px] border-[5px] border-[rgb(14,124,75)] bg-black ' + (vertical ? 'mx-auto max-w-[240px] aspect-[9/16]' : 'aspect-video');
      var frame = document.createElement('iframe');
      frame.src = 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&rel=0&playsinline=1';
      frame.title = title;
      frame.className = 'absolute inset-0 h-full w-full';
      frame.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture; fullscreen');
      frame.setAttribute('allowfullscreen', '');
      box.appendChild(frame);
      btn.replaceWith(box);
      frame.focus();
    });
  });

  // ---- lightbox ----------------------------------------------------------
  var box = document.getElementById('gallery-lightbox');
  var items = Array.prototype.slice.call(document.querySelectorAll('[data-gallery-photo]'));
  if (!box || !items.length) return;

  // Created here rather than in the markup: an <img> without a src is invalid HTML.
  var img = document.createElement('img');
  img.alt = '';
  img.className = 'h-auto max-h-full w-auto max-w-full rounded-[8px] object-contain';
  box.querySelector('[data-lightbox-slot]').appendChild(img);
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
    if (!reduced) {
      img.style.transition = 'none';
      img.style.opacity = '0';
      requestAnimationFrame(function () { img.style.transition = 'opacity .18s'; img.style.opacity = '1'; });
    }
    img.src = el.getAttribute('data-full');
    img.alt = el.getAttribute('data-alt') || '';
    img.width = el.getAttribute('data-w') || 1200;
    img.height = el.getAttribute('data-h') || 900;
    cap.textContent = el.getAttribute('data-caption') || '';
    count.textContent = bn(index + 1) + ' / ' + bn(items.length);
    try { history.replaceState(null, '', '#photo-' + (index + 1)); } catch (e) {}
  }

  function open(i, fromHash) {
    lastFocus = document.activeElement;
    show(i);
    box.hidden = false;
    document.body.classList.add('overflow-hidden');
    btnClose.focus();
    if (!fromHash) track('gallery_photo_open', { photo: items[index].getAttribute('data-file'), stage: items[index].getAttribute('data-stage'), position: index + 1 });
  }

  function close() {
    box.hidden = true;
    document.body.classList.remove('overflow-hidden');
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
  box.addEventListener('click', function (event) {
    // The backdrop is the dialog itself or an element marked data-lightbox-backdrop (the column
    // wrapper and the photo slot around the image), never the photo or a button.
    if (event.target === box || event.target.hasAttribute('data-lightbox-backdrop')) close();
  });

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

  // Swipe left or right on a phone, where the arrows are small targets.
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

  // A shared link or the marquee (/gallery#photo-3) opens that photo directly.
  var m = /^#photo-(\d+)$/.exec(location.hash);
  if (m) { var n = Number(m[1]) - 1; if (n >= 0 && n < items.length) open(n, true); }
})();
