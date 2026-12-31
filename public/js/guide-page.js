// Guide pages: copy buttons and the "On this page" list.
(function () {
  'use strict';

  document.querySelectorAll('.guide-copy').forEach(function (btn) {
    var label = btn.querySelector('span');
    var code = btn.closest('.guide-code').querySelector('pre');
    btn.hidden = false;
    btn.addEventListener('click', function () {
      copy(code.textContent).then(function () { show('Copied'); }, function () { show('Copy failed'); });
    });
    function show(text) {
      label.textContent = text;
      clearTimeout(btn._t);
      btn._t = setTimeout(function () { label.textContent = 'Copy'; }, 1600);
    }
  });

  function copy(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      var box = document.createElement('textarea');
      box.value = text;
      box.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(box);
      box.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (_) {}
      box.remove();
      ok ? resolve() : reject();
    });
  }

  var toc = document.querySelector('.guide-toc');
  if (!toc) return;
  var wide = window.matchMedia('(min-width: 1100px)');
  function sync() { toc.open = wide.matches; }
  sync();
  if (wide.addEventListener) wide.addEventListener('change', sync);

  if (!('IntersectionObserver' in window)) return;
  var links = {};
  toc.querySelectorAll('a').forEach(function (a) { links[a.hash.slice(1)] = a; });
  var current;
  var seen = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      if (current) current.classList.remove('is-current');
      current = links[e.target.id];
      if (current) current.classList.add('is-current');
    });
  }, { rootMargin: '-90px 0px -70% 0px' });
  document.querySelectorAll('.guide-body h2[id]').forEach(function (h) { seen.observe(h); });
})();
