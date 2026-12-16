// ============================================================
// LabDrop "Log in with phone" (computer side)
//
// Adds a "Log in with phone" button to the page's login popup. It shows a QR
// code; scanning it with the LabDrop app (or a logged-in phone browser) and
// tapping Approve logs this computer in. The login lasts 3 hours or until the
// browser closes, and the phone can end it at any time.
// ============================================================
(function () {
  'use strict';

  var MODALS = ['#authModal', '#hubAuthModal', '#classesAuthModal'];
  var MAX_AUTO_REFRESH = 4;
  var POLL_MS = 2000;

  var host = location.hostname;
  var IS_APP = Boolean(
    window.AndroidBridge ||
    (window.LABDROP_CONFIG && window.LABDROP_CONFIG.isAndroidApp) ||
    ((host === '127.0.0.1' || host === 'localhost') && location.port === '8080')
  );
  var API = IS_APP ? ((window.LABDROP_CONFIG && window.LABDROP_CONFIG.onlineProxyBase) || '/online-proxy') : '';

  var ICONS = {
    phone: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/></svg>',
    check: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
    refresh: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>',
    x: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
    shield: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>'
  };

  function ensureStyles() {
    if (document.querySelector('link[data-links-css]')) return;
    var link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/css/links.css?v=2';
    link.setAttribute('data-links-css', '');
    document.head.appendChild(link);
  }

  function readTokenPayload(token) {
    try {
      var part = String(token || '').split('.')[1];
      if (!part) return null;
      var b64 = part.replace(/-/g, '+').replace(/_/g, '/');
      return JSON.parse(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)));
    } catch (_) {
      return null;
    }
  }

  function currentToken() {
    if (window.LabAuthStorage) return window.LabAuthStorage.getToken();
    try { return sessionStorage.getItem('labdrop_token'); } catch (_) { return null; }
  }

  // ---------- After logging in elsewhere, go back to the page that asked for it ----------
  window.addEventListener('labdrop:auth-changed', function (e) {
    if (!e.detail || !e.detail.loggedIn) return;
    var target = '';
    try {
      target = sessionStorage.getItem('labdrop_return_to') || '';
      sessionStorage.removeItem('labdrop_return_to');
    } catch (_) {}
    if (/^\/(link|pair)(\.html)?(#[A-Za-z0-9_.-]*)?$/.test(target)) {
      setTimeout(function () { location.href = target; }, 400);
    }
  });

  // ---------- Logging out a QR-login computer also ends it on the server ----------
  document.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('#navLogoutBtn, #drawerNavLogoutBtn') : null;
    if (!btn) return;
    var token = currentToken();
    var payload = readTokenPayload(token);
    if (!payload || !payload.sid) return;
    try {
      fetch(API + '/api/qr-login/sessions/current/logout', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token },
        keepalive: true
      }).catch(function () {});
    } catch (_) {}
  }, true);

  if (IS_APP) return; // the app is the phone that approves logins

  // ---------- A QR-login computer notices when the phone logs it out (or time runs out) ----------
  var WATCH_MS = 30 * 1000;
  setInterval(function () {
    if (document.hidden) return;
    var token = currentToken();
    var payload = readTokenPayload(token);
    if (!payload || !payload.sid) return;
    fetch(API + '/api/me', { headers: { Authorization: 'Bearer ' + token } }).then(function (r) {
      if (r.status !== 401 || currentToken() !== token) return;
      if (window.LabAuthStorage) window.LabAuthStorage.clearSession();
      else {
        try { sessionStorage.removeItem('labdrop_token'); } catch (_) {}
      }
      try { sessionStorage.setItem('labdrop_logged_out_notice', '1'); } catch (_) {}
      location.reload();
    }).catch(function () {});
  }, WATCH_MS);

  // After that reload, say why
  try {
    if (sessionStorage.getItem('labdrop_logged_out_notice') === '1') {
      sessionStorage.removeItem('labdrop_logged_out_notice');
      document.addEventListener('DOMContentLoaded', function () {
        var box = document.getElementById('toastContainer');
        if (!box) return;
        var t = document.createElement('div');
        t.className = 'toast toast--info';
        t.textContent = 'This computer was logged out.';
        box.appendChild(t);
        setTimeout(function () { t.remove(); }, 4000);
      }, { once: true });
    }
  } catch (_) {}

  // ---------- One "Log in with phone" panel per login popup ----------
  function setup(overlay) {
    var modal = overlay.querySelector('.modal');
    var form = modal && modal.querySelector('form');
    if (!modal || !form || modal.querySelector('.qrl-entry')) return;
    ensureStyles();

    var entry = document.createElement('div');
    entry.className = 'qrl-entry';
    entry.innerHTML =
      '<div class="qrl-or">or</div>' +
      '<button type="button" class="qrl-open-btn">' + ICONS.phone + '<span>Log in with phone</span></button>';
    form.parentNode.insertBefore(entry, form.nextSibling);

    var panel = document.createElement('div');
    panel.className = 'qrl-panel';
    panel.innerHTML =
      '<p class="qrl-panel__lead">Scan with the LabDrop app on your phone.</p>' +
      '<div class="lk-qr-box is-dimmed" data-qrl-box>' +
        '<img alt="Login QR code" data-qrl-img />' +
        '<div class="lk-qr-cover" data-qrl-cover></div>' +
      '</div>' +
      '<div class="lk-timer" data-qrl-timer></div>' +
      '<ol class="lk-steps">' +
        '<li><span class="lk-steps__num">1</span><span>Open LabDrop on your phone</span></li>' +
        '<li><span class="lk-steps__num">2</span><span>Tap <b>Scan</b> and point it here</span></li>' +
        '<li><span class="lk-steps__num">3</span><span>Tap <b>Approve</b> on your phone</span></li>' +
      '</ol>' +
      '<p class="lk-note">' + ICONS.shield + '<span>No password typed here. Logs out when the browser closes, or after 3 hours.</span></p>' +
      '<div class="qrl-panel__back"><button type="button" class="lk-link-btn" data-qrl-back>Use password instead</button></div>';
    modal.appendChild(panel);

    var box = panel.querySelector('[data-qrl-box]');
    var img = panel.querySelector('[data-qrl-img]');
    var cover = panel.querySelector('[data-qrl-cover]');
    var timer = panel.querySelector('[data-qrl-timer]');

    var ticket = null;
    var stream = null;
    var pollTimer = 0;
    var countdown = 0;
    var autoRefreshes = 0;
    var busy = false;
    var active = false;

    function showCover(html) {
      cover.innerHTML = html;
      box.classList.add('is-dimmed');
    }

    function hideCover() {
      box.classList.remove('is-dimmed');
    }

    function retryCover(icon, iconClass, text, label) {
      showCover(
        '<span class="lk-qr-cover__icon ' + iconClass + '">' + icon + '</span>' +
        '<span>' + text + '</span>' +
        '<button type="button" class="btn btn--primary btn--sm" data-qrl-retry>' + label + '</button>'
      );
      cover.querySelector('[data-qrl-retry]').addEventListener('click', function () {
        autoRefreshes = 0;
        newCode();
      });
    }

    function stopWatching() {
      if (stream) { try { stream.close(); } catch (_) {} stream = null; }
      if (pollTimer) { clearInterval(pollTimer); pollTimer = 0; }
      if (countdown) { clearInterval(countdown); countdown = 0; }
    }

    function tick() {
      if (!ticket) { timer.textContent = ''; return; }
      var left = Math.max(0, Math.round((ticket.expiresAt - Date.now()) / 1000));
      timer.textContent = ticket.status === 'waiting' && left > 0 ? 'New code in ' + left + 's' : '';
    }

    function onStatus(status) {
      if (!ticket || !active) return;
      ticket.status = status.status || status;
      if (status.expiresAt) ticket.expiresAt = status.expiresAt;
      tick();
      if (ticket.status === 'scanned') {
        showCover('<span class="lk-qr-cover__icon lk-qr-cover__icon--ok">' + ICONS.check + '</span><span>Scanned. Tap Approve on your phone.</span>');
      } else if (ticket.status === 'approved') {
        showCover('<span class="lk-spinner"></span><span>Logging in…</span>');
        claim();
      } else if (ticket.status === 'denied') {
        stopWatching();
        retryCover(ICONS.x, 'lk-qr-cover__icon--warn', 'Login declined on the phone.', 'Try again');
      } else if (ticket.status === 'expired') {
        stopWatching();
        if (autoRefreshes < MAX_AUTO_REFRESH) {
          autoRefreshes += 1;
          newCode();
        } else {
          retryCover(ICONS.refresh, '', 'Code expired.', 'Show new code');
        }
      }
    }

    function watch() {
      var qs = '?claim=' + encodeURIComponent(ticket.claimSecret);
      var base = API + '/api/qr-login/' + encodeURIComponent(ticket.ticketId);
      var poll = function () {
        fetch(base + '/status' + qs).then(function (r) { return r.json(); }).then(onStatus).catch(function () {});
      };
      if (typeof window.EventSource === 'function') {
        stream = new EventSource(base + '/events' + qs);
        stream.addEventListener('status', function (e) {
          try { onStatus(JSON.parse(e.data)); } catch (_) {}
        });
        stream.onerror = function () {
          // Fall back to checking every few seconds if live updates drop
          if (!pollTimer) pollTimer = setInterval(poll, POLL_MS);
        };
      } else {
        pollTimer = setInterval(poll, POLL_MS);
      }
      countdown = setInterval(tick, 1000);
      tick();
    }

    function newCode() {
      if (busy || !active) return;
      busy = true;
      stopWatching();
      ticket = null;
      tick();
      showCover('<span class="lk-spinner"></span>');
      fetch(API + '/api/qr-login/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) {
          if (r.status === 404 && /endpoint not found/i.test(d.error || '')) d.error = 'Not live yet. Available after the next update.';
          return { ok: r.ok, d: d };
        }); })
        .then(function (res) {
          busy = false;
          if (!active) return;
          if (!res.ok || !res.d.qr) throw new Error(res.d.error || 'Could not create a code.');
          ticket = { ticketId: res.d.ticketId, claimSecret: res.d.claimSecret, expiresAt: res.d.expiresAt, status: 'waiting' };
          img.src = res.d.qr;
          hideCover();
          watch();
        })
        .catch(function (err) {
          busy = false;
          if (active) retryCover(ICONS.refresh, '', (err && err.message) || 'No connection.', 'Try again');
        });
    }

    function claim() {
      var t = ticket;
      stopWatching();
      fetch(API + '/api/qr-login/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticketId: t.ticketId, claimSecret: t.claimSecret })
      })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (res) {
          if (!res.ok || !res.d.token) throw new Error(res.d.error || 'Could not log in.');
          finish(res.d);
        })
        .catch(function (err) {
          retryCover(ICONS.refresh, '', (err && err.message) || 'Could not log in.', 'Try again');
        });
    }

    function finish(data) {
      close();
      // Pages that can update without reloading (the home page) handle this event.
      var evt = new CustomEvent('labdrop:qr-login', { cancelable: true, detail: { token: data.token, user: data.user } });
      var handled = !window.dispatchEvent(evt);
      if (handled) return;
      if (window.LabAuthStorage) window.LabAuthStorage.setSession(data.token, data.user && data.user.email, false);
      else {
        try { sessionStorage.setItem('labdrop_token', data.token); } catch (_) {}
      }
      location.reload();
    }

    function open() {
      active = true;
      autoRefreshes = 0;
      modal.classList.add('qrl-active');
      newCode();
    }

    function close() {
      active = false;
      stopWatching();
      ticket = null;
      modal.classList.remove('qrl-active');
    }

    entry.querySelector('.qrl-open-btn').addEventListener('click', open);
    panel.querySelector('[data-qrl-back]').addEventListener('click', close);

    // Stop when the popup closes
    new MutationObserver(function () {
      if (active && !overlay.classList.contains('active') && overlay.style.display !== 'flex') close();
    }).observe(overlay, { attributes: true, attributeFilter: ['class', 'style'] });
  }

  function init() {
    MODALS.forEach(function (sel) {
      var overlay = document.querySelector(sel);
      if (overlay) setup(overlay);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
