// In-page video player for "watch our work" links, so a visitor never leaves the site.
//
// A link <a href="/gallery#videos" data-video-id="ID" data-video-shape="vertical"
// data-video-title="..." data-cta="..."> opens a full-screen dialog with a
// youtube-nocookie iframe created on tap (nothing is loaded before that). Without
// JavaScript the href still goes to our own gallery, where the videos play in place.
// Looks like the gallery photo lightbox: solid #0b0f0c backdrop, top bar with a close
// button aligned to the video's column, safe-area padding. Esc, the backdrop and the
// close button close it, Tab stays inside, focus returns to the link, the page does
// not scroll behind it, and the iframe is REMOVED on close so the audio stops.
// The markup is built here; every Tailwind class below is picked up by tailwind.config.cjs
// (public/js is scanned), so run npm run build:css after editing it.
(function () {
  var root = null;
  var frame = null;
  var closeBtn = null;
  var lastFocus = null;
  var prevOverflow = '';

  function track(params) {
    if (typeof window.gaEvent === 'function') window.gaEvent('video_play', params);
  }

  function build() {
    root = document.createElement('div');
    root.id = 'video-modal';
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.className = 'fixed inset-0 z-[60] bg-[#0b0f0c]';
    root.innerHTML =
      '<div data-vm-backdrop class="flex h-[100dvh] w-full items-center justify-center px-3 pb-[max(14px,env(safe-area-inset-bottom))] pt-[max(10px,env(safe-area-inset-top))] md:px-6">' +
        '<div data-vm-column class="flex w-full flex-col">' +
          '<div class="flex h-14 shrink-0 items-center justify-end">' +
            '<button type="button" data-vm-close aria-label="বন্ধ করুন" class="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/15 text-[26px] leading-none text-white transition hover:bg-white/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">&times;</button>' +
          '</div>' +
          '<div data-vm-slot class="w-full overflow-hidden rounded-[8px] bg-black"></div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(root);
    closeBtn = root.querySelector('[data-vm-close]');
    closeBtn.addEventListener('click', close);
    root.querySelector('[data-vm-backdrop]').addEventListener('click', function (e) {
      if (e.target === e.currentTarget) close();
    });
    root.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key !== 'Tab') return;
      // Focus cycles between the close button and the player.
      var stops = [closeBtn];
      if (frame) stops.push(frame);
      var i = stops.indexOf(document.activeElement);
      var next = e.shiftKey ? (i <= 0 ? stops.length - 1 : i - 1) : (i === stops.length - 1 ? 0 : i + 1);
      e.preventDefault();
      stops[next].focus();
    });
  }

  function open(link) {
    if (!root) build();
    var id = link.getAttribute('data-video-id');
    var title = link.getAttribute('data-video-title') || 'ভিডিও';
    var vertical = link.getAttribute('data-video-shape') === 'vertical';
    lastFocus = link;
    var column = root.querySelector('[data-vm-column]');
    var slot = root.querySelector('[data-vm-slot]');
    // Vertical: 9:16 and at most 85dvh tall. Wide: 16:9, at most 1000px and 85dvh tall.
    column.style.maxWidth = vertical ? 'min(100%, calc(85dvh * 9 / 16))' : 'min(100%, 1000px, calc(85dvh * 16 / 9))';
    slot.style.aspectRatio = vertical ? '9 / 16' : '16 / 9';
    root.setAttribute('aria-label', title);
    frame = document.createElement('iframe');
    frame.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(id) + '?autoplay=1&rel=0&playsinline=1&modestbranding=1';
    frame.title = title;
    frame.className = 'block h-full w-full border-0';
    frame.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture; fullscreen');
    frame.setAttribute('allowfullscreen', '');
    slot.appendChild(frame);
    prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    root.hidden = false;
    closeBtn.focus();
    track({ video_id: id, video_title: title, link_location: link.getAttribute('data-cta') || 'video_link' });
  }

  function close() {
    if (!root || root.hidden) return;
    if (frame) { frame.remove(); frame = null; } // removing the iframe stops the sound
    root.hidden = true;
    document.body.style.overflow = prevOverflow;
    if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
  }

  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var link = e.target.closest && e.target.closest('a[data-video-id]');
    if (!link) return;
    e.preventDefault();
    open(link);
  });
})();
