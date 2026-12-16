// ============================================================
// LabDrop "Log in with phone" (phone side) — /link
//
// Opened by scanning a computer's login QR (/link#<ticket>.<token>).
// Shows which computer is asking and lets you approve or decline it.
// Without a code it lists the computers logged in with your phone.
// ============================================================
(function () {
  'use strict';

  var host = location.hostname;
  var IS_APP = Boolean(
    window.AndroidBridge ||
    (window.LABDROP_CONFIG && window.LABDROP_CONFIG.isAndroidApp) ||
    ((host === '127.0.0.1' || host === 'localhost') && location.port === '8080')
  );
  var API = IS_APP ? ((window.LABDROP_CONFIG && window.LABDROP_CONFIG.onlineProxyBase) || '/online-proxy') : '';
  var COMPUTER_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/></svg>';

  var $ = function (id) { return document.getElementById(id); };
  var ticket = null;

  function token() {
    if (window.LabAuthStorage) return window.LabAuthStorage.getToken();
    try { return sessionStorage.getItem('labdrop_token'); } catch (_) { return null; }
  }

  function show(view) {
    document.querySelectorAll('#linkPage [data-view]').forEach(function (el) {
      el.classList.toggle('lk-hidden', el.getAttribute('data-view') !== view);
    });
  }

  function message(title, text) {
    $('linkMessageTitle').textContent = title;
    $('linkMessageText').textContent = text;
    show('message');
  }

  // The server may not have this feature yet (older deploy): say so plainly.
  var NOT_LIVE = 'Not live yet. Available after the next update.';
  function fixMissing(r, d) {
    if (r.status === 404 && d && /endpoint not found/i.test(d.error || '')) { d.error = NOT_LIVE; d.notLive = true; }
    return d;
  }

  function api(path, options) {
    var opts = options || {};
    var headers = { 'Content-Type': 'application/json' };
    var t = token();
    if (t) headers.Authorization = 'Bearer ' + t;
    return fetch(API + path, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, d: fixMissing(r, d) }; });
    });
  }

  function ago(ms) {
    var s = Math.max(0, Math.round((Date.now() - ms) / 1000));
    if (s < 45) return 'just now';
    var m = Math.round(s / 60);
    if (m < 60) return m + ' min ago';
    return Math.round(m / 60) + ' h ago';
  }

  function until(ms) {
    var m = Math.max(1, Math.round((ms - Date.now()) / 60000));
    return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min';
  }

  function goSignIn() {
    try { sessionStorage.setItem('labdrop_return_to', '/link.html' + (ticket ? '#' + ticket.id + '.' + ticket.token : '')); } catch (_) {}
    location.href = '/?action=login';
  }

  // ---------- Approving a computer ----------

  function inspect() {
    show('loading');
    api('/api/qr-login/inspect', { method: 'POST', body: { ticketId: ticket.id, approveToken: ticket.token } })
      .then(function (res) {
        if (!res.ok) {
          message(res.d.notLive ? 'Coming soon' : res.status === 410 ? 'Code expired' : 'Code not valid', res.d.error || 'Refresh the QR on the computer and scan again.');
          return;
        }
        if (!res.d.signedIn) {
          show('signin');
          return;
        }
        $('linkDevice').textContent = res.d.device || 'Computer';
        $('linkRequested').textContent = 'Requested ' + ago(res.d.requestedAt || Date.now());
        $('linkAccount').textContent = res.d.email ? 'As ' + res.d.email : '';
        show('confirm');
      })
      .catch(function () {
        message('No connection', 'Check your internet and scan again.');
      });
  }

  function decide(approve) {
    var btn = approve ? $('linkApproveBtn') : $('linkDenyBtn');
    var err = $('linkConfirmError');
    err.classList.remove('is-shown');
    $('linkApproveBtn').disabled = true;
    $('linkDenyBtn').disabled = true;
    var label = btn.textContent;
    btn.textContent = approve ? 'Approving…' : 'Declining…';
    api('/api/qr-login/' + (approve ? 'approve' : 'deny'), { method: 'POST', body: { ticketId: ticket.id, approveToken: ticket.token } })
      .then(function (res) {
        if (res.status === 401) { goSignIn(); return; }
        if (!res.ok) throw new Error(res.d.error || 'Something went wrong.');
        if (approve) {
          $('linkDoneDevice').textContent = (res.d.device || 'The computer') + ' is now logged in.';
          show('done');
          loadSessions(true);
        } else {
          $('linkMessageIcon').className = 'lk-head__icon';
          message('Login declined', 'The computer was not logged in.');
        }
      })
      .catch(function (e) {
        err.textContent = e.message || 'No connection.';
        err.classList.add('is-shown');
      })
      .then(function () {
        $('linkApproveBtn').disabled = false;
        $('linkDenyBtn').disabled = false;
        btn.textContent = label;
      });
  }

  // ---------- Computers logged in with this phone ----------

  function renderSessions(list) {
    var ul = $('linkSessionList');
    ul.innerHTML = '';
    if (!list.length) {
      var empty = document.createElement('li');
      empty.className = 'lk-empty';
      empty.textContent = 'No computers are logged in with your phone.';
      ul.appendChild(empty);
      return;
    }
    list.forEach(function (s) {
      var li = document.createElement('li');
      li.className = 'lk-device';
      li.innerHTML =
        '<div><span class="lk-device__icon">' + COMPUTER_ICON + '</span>' +
        '<div style="min-width:0"><div class="lk-device__name"></div><div class="lk-device__meta"></div></div></div>' +
        '<button type="button" class="btn btn--outline btn--sm">Log out</button>';
      li.querySelector('.lk-device__name').textContent = s.device || 'Computer';
      li.querySelector('.lk-device__meta').textContent = 'Logged in ' + ago(s.createdAt) + ' · ends in ' + until(s.expiresAt);
      var btn = li.querySelector('button');
      btn.addEventListener('click', function () {
        btn.disabled = true;
        btn.textContent = 'Logging out…';
        api('/api/qr-login/sessions/' + encodeURIComponent(s.sid) + '/logout', { method: 'POST' })
          .then(function (res) {
            if (!res.ok && res.status !== 404) throw new Error(res.d.error || 'Could not log it out.');
            li.remove();
            if (!ul.children.length) renderSessions([]);
          })
          .catch(function (e) {
            btn.disabled = false;
            btn.textContent = 'Log out';
            var err = $('linkListError');
            err.textContent = e.message || 'No connection.';
            err.classList.add('is-shown');
          });
      });
      ul.appendChild(li);
    });
  }

  function loadSessions(belowOtherCard) {
    var card = $('linkListCard');
    api('/api/qr-login/sessions').then(function (res) {
      if (res.status === 401) {
        if (!belowOtherCard) show('signin');
        return;
      }
      renderSessions((res.d && res.d.sessions) || []);
      if (belowOtherCard) card.classList.remove('lk-hidden');
      else show('list');
    }).catch(function () {
      if (!belowOtherCard) message('No connection', 'Check your internet and try again.');
    });
  }

  // ---------- Start ----------

  function readCode() {
    var m = /^#([A-Za-z0-9_-]{8,40})\.([A-Za-z0-9_-]{16,64})$/.exec(location.hash || '');
    if (!m) return null;
    // Keep the code out of the address bar and history
    try { history.replaceState(null, '', location.pathname); } catch (_) {}
    return { id: m[1], token: m[2] };
  }

  function init() {
    $('linkApproveBtn').addEventListener('click', function () { decide(true); });
    $('linkDenyBtn').addEventListener('click', function () { decide(false); });
    $('linkSigninBtn').addEventListener('click', goSignIn);

    ticket = readCode();
    if (ticket) {
      inspect();
    } else if (!token()) {
      show('signin');
    } else {
      loadSessions(false);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
