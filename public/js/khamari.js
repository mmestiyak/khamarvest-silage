// khamari.bd promo helpers (loaded by /js/ga.js). Two jobs:
// 1. Reveal a hidden calculator card only after the visitor has actually used the
//    calculator ([data-khamari-reveal] = selector of the calculator container).
// 2. Fire the GA4 event khamari_click { placement } when any [data-khamari] link
//    is clicked (same gaEvent helper as the other link events).
(function () {
  document.querySelectorAll('[data-khamari-reveal]').forEach(function (card) {
    var box = document.querySelector(card.getAttribute('data-khamari-reveal'));
    if (!box) return;
    var show = function () {
      card.hidden = false;
      box.removeEventListener('input', show);
      box.removeEventListener('click', show);
    };
    box.addEventListener('input', show);
    box.addEventListener('click', show);
  });
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-khamari]');
    if (!a || typeof window.gaEvent !== 'function') return;
    window.gaEvent('khamari_click', { placement: a.getAttribute('data-khamari'), page_path: window.location.pathname });
  });
})();
