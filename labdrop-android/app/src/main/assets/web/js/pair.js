// ============================================================
// LabDrop "Pair devices" — /pair
//
// A computer shows a QR; a phone scans it (/pair#<room>.<token>) and both stay
// linked. Files and text sent from either side show up on the other live.
// Files go up as a normal quick transfer; the pair only passes the link along.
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
  var IS_PHONE = IS_APP || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  var STORE_KEY = 'labdrop_pair';
  var MAX_FILE = 250 * 1024 * 1024;
  var QR_AUTO_REFRESHES = 5;

  var ICONS = {
    file: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>',
    text: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/></svg>',
    down: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
    up: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>',
    inbox: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><polyline points="19 12 12 19 5 12"/></svg>',
    copy: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    refresh: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>'
  };

  var $ = function (id) { return document.getElementById(id); };
  var session = null;   // { roomId, key, role }
  var stream = null;
  var pollTimer = null;
  var sseReady = false;
  var isPairedShown = false;
  var seen = {};        // item ids already on screen
  var qrState = null;   // { expiresAt, timer, refreshes }
  var peerName = '';

  // ---------- Helpers ----------

  function deviceLabel() {
    var ua = navigator.userAgent;
    var os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad|iPod/i.test(ua) ? 'iPhone'
      : /CrOS/i.test(ua) ? 'ChromeOS' : /Windows/i.test(ua) ? 'Windows' : /Mac OS X/i.test(ua) ? 'Mac' : /Linux/i.test(ua) ? 'Linux' : 'device';
    if (IS_APP) return 'LabDrop app on ' + os;
    var browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
      : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
    return browser + ' on ' + os;
  }

  function show(view) {
    document.querySelectorAll('#pairPage [data-view]').forEach(function (el) {
      el.classList.toggle('lk-hidden', el.getAttribute('data-view') !== view);
    });
  }

  // The server may not have this feature yet (older deploy): say so plainly.
  var NOT_LIVE = 'Not live yet. Available after the next update.';
  function fixMissing(r, d) {
    if (r.status === 404 && d && /endpoint not found/i.test(d.error || '')) { d.error = NOT_LIVE; d.notLive = true; }
    return d;
  }

  function api(path, body) {
    return fetch(API + path, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, d: fixMissing(r, d) }; });
    });
  }

  function save() {
    try {
      if (session) {
        localStorage.setItem(STORE_KEY, JSON.stringify(session));
        sessionStorage.setItem(STORE_KEY, JSON.stringify(session));
      } else {
        localStorage.removeItem(STORE_KEY);
        sessionStorage.removeItem(STORE_KEY);
      }
    } catch (_) {}
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY) || sessionStorage.getItem(STORE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function toast(text, type) {
    var box = $('toastContainer');
    if (!box || !text) return;
    var t = document.createElement('div');
    t.className = 'toast toast--' + (type || 'success');
    t.textContent = text;
    box.appendChild(t);
    setTimeout(function () {
      t.classList.add('toast--leaving');
      setTimeout(function () { t.remove(); }, 260);
    }, 3000);
  }

  function formatSize(bytes) {
    if (!bytes) return '0 B';
    var units = ['B', 'KB', 'MB', 'GB'];
    var i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
    return (bytes / Math.pow(1024, i)).toFixed(i ? 1 : 0) + ' ' + units[i];
  }

  function timeLabel(ms) {
    var d = new Date(ms);
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }

  function minutesLeft(ms) {
    return Math.max(0, Math.round((ms - Date.now()) / 60000));
  }

  function absoluteUrl(path) {
    try { return new URL(API + path, location.href).href; } catch (_) { return API + path; }
  }

  function download(path, name) {
    var bridge = window.AndroidBridge;
    if (bridge && typeof bridge.downloadDirect === 'function') {
      bridge.downloadDirect(absoluteUrl(path), name, /\.zip$/i.test(name) ? 'application/zip' : '', '');
      toast('Downloading ' + name);
      return;
    }
    var a = document.createElement('a');
    a.href = API + path;
    a.download = name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function linkify(container, text) {
    var parts = String(text).split(/(https?:\/\/[^\s<]+)/g);
    parts.forEach(function (part, i) {
      if (i % 2 === 1) {
        var a = document.createElement('a');
        a.href = part;
        a.textContent = part;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        container.appendChild(a);
      } else if (part) {
        container.appendChild(document.createTextNode(part));
      }
    });
  }

  function copyText(text, btn) {
    var done = function () {
      var old = btn.innerHTML;
      btn.textContent = 'Copied';
      setTimeout(function () { btn.innerHTML = old; }, 1400);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { fallbackCopy(text); done(); });
    } else {
      fallbackCopy(text);
      done();
    }
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (_) {}
    ta.remove();
  }

  // ---------- Showing the pairing QR ----------

  function stopQr() {
    if (qrState && qrState.timer) clearInterval(qrState.timer);
    qrState = null;
  }

  function qrCover(html) {
    $('pairQrCover').innerHTML = html;
    $('pairQrBox').classList.add('is-dimmed');
  }

  function setQr(data) {
    $('pairQrImg').src = data.qr;
    $('pairQrBox').classList.remove('is-dimmed');
    var codeWrap = $('pairCodeWrap');
    var codeVal = $('pairCodeValue');
    if (codeWrap && codeVal) {
      if (data.pairCode) {
        codeVal.textContent = data.pairCode;
        codeWrap.classList.remove('lk-hidden');
      } else {
        codeWrap.classList.add('lk-hidden');
      }
    }
    if (!qrState) qrState = { refreshes: 0 };
    qrState.expiresAt = data.joinExpiresAt;
    if (qrState.timer) clearInterval(qrState.timer);
    qrState.timer = setInterval(qrTick, 1000);
    qrTick();
  }

  function qrTick() {
    if (!qrState) return;
    var left = Math.max(0, Math.round((qrState.expiresAt - Date.now()) / 1000));
    $('pairQrTimer').textContent = left > 0 ? 'New code in ' + left + 's' : '';
    if (left > 0) return;
    clearInterval(qrState.timer);
    qrState.timer = 0;
    if (qrState.refreshes < QR_AUTO_REFRESHES) {
      qrState.refreshes += 1;
      refreshQr();
    } else {
      qrCover('<span class="lk-qr-cover__icon">' + ICONS.refresh + '</span><span>Code expired.</span>' +
        '<button type="button" class="btn btn--primary btn--sm" id="pairQrRetry">Show new code</button>');
      $('pairQrRetry').addEventListener('click', function () {
        qrState.refreshes = 0;
        refreshQr();
      });
    }
  }

  function refreshQr() {
    if (!session || session.role !== 'host') return;
    qrCover('<span class="lk-spinner"></span>');
    api('/api/pair/' + encodeURIComponent(session.roomId) + '/refresh', { key: session.key }).then(function (res) {
      if (res.status === 404) { startHosting(); return; }
      if (res.status === 409) return; // already paired; the live update switches the view
      if (!res.ok) throw new Error();
      setQr(res.d);
    }).catch(function () {
      qrCover('<span class="lk-qr-cover__icon">' + ICONS.refresh + '</span><span>No connection.</span>' +
        '<button type="button" class="btn btn--primary btn--sm" id="pairQrRetry">Try again</button>');
      $('pairQrRetry').addEventListener('click', refreshQr);
    });
  }

  function startHosting() {
    stopQr();
    closeStream();
    session = null;
    save();
    show('qr');
    qrCover('<span class="lk-spinner"></span>');
    api('/api/pair/start', { label: deviceLabel() }).then(function (res) {
      if (!res.ok) throw new Error(res.d.error || '');
      session = { roomId: res.d.roomId, key: res.d.key, role: 'host' };
      save();
      setQr(res.d);
      openStream();
    }).catch(function (err) {
      qrCover('<span class="lk-qr-cover__icon">' + ICONS.refresh + '</span><span>' + ((err && err.message) || 'No connection.') + '</span>' +
        '<button type="button" class="btn btn--primary btn--sm" id="pairQrRetry">Try again</button>');
      $('pairQrRetry').addEventListener('click', startHosting);
    });
  }

  // ---------- Joining from a scanned code ----------

  function finishJoin(d) {
    session = { roomId: d.roomId, key: d.key, role: 'guest' };
    save();
    isPairedShown = false;
    applyState({ status: 'paired', peer: d.peer || 'your device', items: [] });
    setOnline(true);
    openStream();
    syncState();
  }

  function join(roomId, joinToken, pairCode) {
    show('loading');
    $('pairLoadingText').textContent = 'Pairing…';
    var payload = pairCode
      ? { pairCode: pairCode, label: deviceLabel() }
      : { roomId: roomId, joinToken: joinToken, label: deviceLabel() };
    api('/api/pair/join', payload).then(function (res) {
      if (!res.ok) {
        ended(res.d.notLive ? 'Coming soon' : res.status === 410 ? 'Code expired' : 'Could not pair', res.d.error || 'Refresh the QR on the other device and try again.');
        return;
      }
      finishJoin(res.d);
    }).catch(function () {
      ended('No connection', 'Check your internet and try again.');
    });
  }

  function joinByCode(e) {
    e.preventDefault();
    var input = $('pairCodeInput');
    var errEl = $('pairCodeError');
    if (errEl) { errEl.classList.remove('is-shown'); errEl.textContent = ''; }
    var code = (input ? input.value : '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 4) {
      if (errEl) {
        errEl.textContent = 'Enter the 6-character pair code shown on the other device.';
        errEl.classList.add('is-shown');
      }
      return;
    }
    var btn = $('pairJoinCodeBtn');
    if (btn) btn.disabled = true;
    api('/api/pair/join', { pairCode: code, label: deviceLabel() }).then(function (res) {
      if (!res.ok) {
        if (errEl) {
          errEl.textContent = (res.d && res.d.error) || 'Could not pair with that code.';
          errEl.classList.add('is-shown');
        }
        return;
      }
      if (input) input.value = '';
      finishJoin(res.d);
    }).catch(function () {
      if (errEl) {
        errEl.textContent = 'No connection. Check your internet and try again.';
        errEl.classList.add('is-shown');
      }
    }).then(function () {
      if (btn) btn.disabled = false;
    });
  }

  // ---------- Live updates ----------

  function stopPolling() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  }

  function syncState() {
    if (!session) return Promise.resolve();
    var s = session;
    return api('/api/pair/' + encodeURIComponent(s.roomId) + '/state?key=' + encodeURIComponent(s.key)).then(function (res) {
      if (!session || session.roomId !== s.roomId) return;
      if (res.status === 404) { endSession('gone'); return; }
      if (!res.ok) return;
      var wasPaired = isPairedShown;
      applyState(res.d);
      setOnline(true);
      if (!wasPaired && res.d && res.d.status === 'paired' && s.role === 'host') {
        toast('Paired with ' + peerName);
        if (navigator.vibrate) { try { navigator.vibrate(60); } catch (_) {} }
      }
    }).catch(function () {});
  }

  function startPolling() {
    stopPolling();
    pollTimer = setInterval(function () {
      if (!session) { stopPolling(); return; }
      // Fallback polling whenever SSE is buffered, dropped, or still connecting
      if (!sseReady || !stream || stream.readyState !== 1) syncState();
    }, 2500);
  }

  function closeStream() {
    sseReady = false;
    stopPolling();
    if (stream) { try { stream.close(); } catch (_) {} stream = null; }
  }

  function setOnline(online) {
    $('pairStatus').classList.toggle('is-offline', !online);
    $('pairStatusLabel').textContent = online ? 'Paired with' : 'Reconnecting to';
  }

  function openStream() {
    closeStream();
    startPolling();
    var url = API + '/api/pair/' + encodeURIComponent(session.roomId) + '/events?key=' + encodeURIComponent(session.key);
    stream = new EventSource(url);
    stream.addEventListener('state', function (e) {
      sseReady = true;
      applyState(JSON.parse(e.data));
      setOnline(true);
    });
    stream.addEventListener('paired', function (e) {
      sseReady = true;
      var wasPaired = isPairedShown;
      applyState(JSON.parse(e.data));
      setOnline(true);
      if (!wasPaired) {
        toast('Paired with ' + peerName);
        if (navigator.vibrate) { try { navigator.vibrate(60); } catch (_) {} }
      }
    });
    stream.addEventListener('item', function (e) {
      sseReady = true;
      addItem(JSON.parse(e.data), true);
      setOnline(true);
    });
    stream.addEventListener('closed', function (e) {
      var d = {};
      try { d = JSON.parse(e.data); } catch (_) {}
      endSession(d.reason);
    });
    stream.onerror = function () {
      sseReady = false;
      if (!session) return;
      setOnline(false);
      // Find out whether the pair still exists and sync latest items; EventSource retries too
      syncState();
    };
  }

  function applyState(state) {
    peerName = state.peer || 'your device';
    if (state.status === 'waiting') {
      isPairedShown = false;
      if (session.role === 'host') show('qr');
      return;
    }
    isPairedShown = true;
    stopQr();
    $('pairPeer').textContent = peerName;
    $('pairDropTitle').textContent = IS_PHONE ? 'Send files' : 'Drop files to send';
    (state.items || []).forEach(function (item) { addItem(item, false); });
    show('paired');
  }

  function endSession(reason) {
    if (!session) return; // already ended (the live update and the Unpair reply both land here)
    isPairedShown = false;
    closeStream();
    stopQr();
    var mine = session && ((reason === 'host-left' && session.role === 'host') || (reason === 'guest-left' && session.role === 'guest'));
    session = null;
    save();
    var text = mine ? 'You unpaired.'
      : reason === 'expired' ? 'It ended after a long break.'
      : reason === 'gone' ? 'It is no longer active.'
      : (peerName || 'The other device') + ' unpaired.';
    ended('Pairing ended', text);
  }

  function ended(title, text) {
    isPairedShown = false;
    closeStream();
    stopQr();
    $('pairEndedTitle').textContent = title;
    $('pairEndedText').textContent = text;
    show('ended');
  }

  // ---------- The shared feed ----------

  function updateEmpty() {
    $('pairFeedEmpty').classList.toggle('lk-hidden', $('pairFeed').children.length > 0);
  }

  function itemShell(item, incoming) {
    var li = document.createElement('li');
    li.className = 'pr-item' + (incoming ? ' pr-item--in' : '');
    li.innerHTML =
      '<div class="pr-item__head"><span class="pr-chip' + (incoming ? ' pr-chip--in' : '') + '">' +
      (incoming ? ICONS.inbox + 'Received' : ICONS.up + 'Sent') + '</span><span>' + timeLabel(item.at || Date.now()) + '</span></div>';
    return li;
  }

  function addItem(item, live) {
    if (!item || seen[item.id]) return;
    seen[item.id] = true;
    var incoming = session && item.from !== session.role;
    var li = itemShell(item, incoming);

    if (item.kind === 'text') {
      var p = document.createElement('p');
      p.className = 'pr-item__text';
      linkify(p, item.text);
      li.appendChild(p);
      var foot = document.createElement('div');
      foot.className = 'pr-item__foot';
      foot.innerHTML = '<span>Text</span>';
      var copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'pr-icon-btn';
      copy.innerHTML = ICONS.copy + 'Copy';
      copy.addEventListener('click', function () { copyText(item.text, copy); });
      foot.appendChild(copy);
      li.appendChild(foot);
    } else if (item.kind === 'files') {
      (item.files || []).forEach(function (f) {
        var row = document.createElement('div');
        row.className = 'pr-file';
        row.innerHTML = '<span class="pr-file__icon">' + ICONS.file + '</span><span class="pr-file__name"></span><span class="pr-file__size"></span>';
        row.querySelector('.pr-file__name').textContent = f.name;
        row.querySelector('.pr-file__size').textContent = formatSize(f.size);
        if (incoming) {
          var dl = document.createElement('button');
          dl.type = 'button';
          dl.className = 'pr-icon-btn';
          dl.innerHTML = ICONS.down + 'Save';
          dl.addEventListener('click', function () {
            download('/download/' + encodeURIComponent(item.transferId) + '/' + encodeURIComponent(f.id), f.name);
          });
          row.appendChild(dl);
        }
        li.appendChild(row);
      });
      (item.links || []).forEach(function (link) {
        var p = document.createElement('p');
        p.className = 'pr-item__text';
        linkify(p, link);
        li.appendChild(p);
      });
      var footer = document.createElement('div');
      footer.className = 'pr-item__foot';
      var left = minutesLeft(item.expiresAt || 0);
      footer.innerHTML = '<span>' + (left > 0 ? 'Available for ' + left + ' min' : 'Expired') + '</span>';
      if (incoming && (item.files || []).length > 1 && left > 0) {
        var all = document.createElement('button');
        all.type = 'button';
        all.className = 'pr-icon-btn';
        all.innerHTML = ICONS.down + 'Save all (ZIP)';
        all.addEventListener('click', function () {
          download('/download/' + encodeURIComponent(item.transferId) + '/zip', 'LabDrop_files.zip');
        });
        footer.appendChild(all);
      }
      li.appendChild(footer);
    }

    // Our own upload: swap its "Sending" row for the finished one
    var pending = item.placeholder && item.placeholder.parentNode ? item.placeholder : null;
    if (pending) pending.replaceWith(li);
    else $('pairFeed').insertBefore(li, $('pairFeed').firstChild);

    if (live && incoming) {
      li.classList.add('is-new');
      setTimeout(function () { li.classList.remove('is-new'); }, 2500);
      if (navigator.vibrate) { try { navigator.vibrate([40, 40, 40]); } catch (_) {} }
      toast(item.kind === 'text' ? 'Text received' : (item.files.length === 1 ? 'File received' : item.files.length + ' files received'));
    }
    updateEmpty();
  }

  // ---------- Sending ----------

  function sendText(e) {
    e.preventDefault();
    var input = $('pairTextInput');
    var text = input.value.trim();
    if (!text || !session) return;
    $('pairTextSend').disabled = true;
    api('/api/pair/' + encodeURIComponent(session.roomId) + '/send', { key: session.key, kind: 'text', text: text })
      .then(function (res) {
        if (!res.ok) throw new Error(res.d.error || 'Could not send.');
        input.value = '';
        addItem(res.d.item, false);
      })
      .catch(function (err) { toast(err.message || 'Could not send.', 'error'); })
      .then(function () { $('pairTextSend').disabled = false; });
  }

  function placeholder(files) {
    var li = document.createElement('li');
    li.className = 'pr-item';
    var names = files.length === 1 ? files[0].name : files.length + ' files';
    li.innerHTML = '<div class="pr-item__head"><span class="pr-chip">' + ICONS.up + 'Sending</span><span data-pct>0%</span></div>' +
      '<div class="pr-file"><span class="pr-file__icon">' + ICONS.file + '</span><span class="pr-file__name"></span></div>' +
      '<div class="pr-progress"><div class="pr-progress__fill"></div></div>';
    li.querySelector('.pr-file__name').textContent = names;
    $('pairFeed').insertBefore(li, $('pairFeed').firstChild);
    updateEmpty();
    return {
      el: li,
      progress: function (pct) {
        li.querySelector('.pr-progress__fill').style.width = pct + '%';
        li.querySelector('[data-pct]').textContent = pct + '%';
      },
      fail: function (msg) {
        li.classList.add('pr-item--failed');
        li.querySelector('.pr-chip').textContent = 'Not sent';
        li.querySelector('[data-pct]').textContent = '';
        var p = document.createElement('p');
        p.className = 'pr-item__text';
        p.textContent = msg;
        li.appendChild(p);
      }
    };
  }

  function putFile(url, file, onProgress) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open('PUT', url);
      xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
      xhr.upload.addEventListener('progress', function (e) { if (e.lengthComputable) onProgress(e.loaded); });
      xhr.onload = function () { (xhr.status >= 200 && xhr.status < 300) ? resolve() : reject(new Error('Upload failed (' + xhr.status + ').')); };
      xhr.onerror = function () { reject(new Error('Network error while uploading.')); };
      xhr.send(file);
    });
  }

  // Same two ways the home page uploads: straight to storage, or through the server.
  function uploadFiles(files, onProgress) {
    var total = files.reduce(function (s, f) { return s + (f.size || 0); }, 0) || 1;
    var loaded = files.map(function () { return 0; });
    var report = function () {
      var sum = loaded.reduce(function (s, v) { return s + v; }, 0);
      onProgress(Math.min(99, Math.round((sum / total) * 100)));
    };

    var direct = fetch(API + '/api/upload/initiate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        files: files.map(function (f) { return { name: f.name, size: f.size, type: f.type || 'application/octet-stream' }; }),
        links: [],
        transferName: 'Paired devices',
        requirePin: false,
        saveForLater: false,
        isOffline: false,
        proximityLock: false
      })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) { var err = new Error(d.error || 'Upload failed.'); err.noFallback = r.status >= 400 && r.status < 500; throw err; }
        return d;
      });
    }).then(function (init) {
      var urls = init.files || init.uploadUrls || [];
      return Promise.all(files.map(function (file, i) {
        if (!urls[i] || !urls[i].uploadUrl) return Promise.reject(new Error('Missing upload link.'));
        var targetUrl = urls[i].uploadUrl.charAt(0) === '/' ? (API + urls[i].uploadUrl) : urls[i].uploadUrl;
        return putFile(targetUrl, file, function (n) { loaded[i] = n; report(); });
      })).then(function () {
        return fetch(API + '/api/upload/complete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ transferId: init.transferId, pin: init.pin })
        }).then(function (r) {
          return r.json().then(function (d) {
            if (!r.ok) throw new Error(d.error || 'Could not finish the upload.');
            return d.id || d.transferId || init.transferId;
          });
        });
      }, function (err) {
        fetch(API + '/api/transfer/' + encodeURIComponent(init.transferId), { method: 'DELETE' }).catch(function () {});
        throw err;
      });
    });

    return direct.catch(function (err) {
      if (err && err.noFallback) throw err;
      return new Promise(function (resolve, reject) {
        var form = new FormData();
        files.forEach(function (f) { form.append('files', f); });
        form.append('transferName', 'Paired devices');
        form.append('requirePin', 'false');
        var xhr = new XMLHttpRequest();
        xhr.open('POST', API + '/api/upload');
        xhr.upload.addEventListener('progress', function (e) {
          if (e.lengthComputable) onProgress(Math.min(99, Math.round((e.loaded / e.total) * 100)));
        });
        xhr.onload = function () {
          var d = {};
          try { d = JSON.parse(xhr.responseText); } catch (_) {}
          if (xhr.status >= 200 && xhr.status < 300) resolve(d.id || d.transferId);
          else reject(new Error(d.error || 'Upload failed (' + xhr.status + ').'));
        };
        xhr.onerror = function () { reject(new Error('Network error while uploading.')); };
        xhr.send(form);
      });
    });
  }

  function splitIntoBatches(files) {
    var MAX_FILES = 25;
    var MAX_BYTES = 900 * 1024 * 1024;
    var batches = [];
    var current = [];
    var currentBytes = 0;
    files.forEach(function (f) {
      var sz = f.size || 0;
      if (current.length > 0 && (current.length >= MAX_FILES || currentBytes + sz > MAX_BYTES)) {
        batches.push(current);
        current = [];
        currentBytes = 0;
      }
      current.push(f);
      currentBytes += sz;
    });
    if (current.length) batches.push(current);
    return batches;
  }

  function sendOneBatch(batch) {
    var ph = placeholder(batch);
    return uploadFiles(batch, ph.progress)
      .then(function (transferId) {
        ph.progress(100);
        return api('/api/pair/' + encodeURIComponent(session.roomId) + '/send', { key: session.key, kind: 'files', transferId: transferId });
      })
      .then(function (res) {
        if (!res.ok) throw new Error(res.d.error || 'Could not send.');
        var item = res.d.item;
        if (seen[item.id]) {
          ph.el.remove(); // the live update already showed it
          updateEmpty();
        } else {
          item.placeholder = ph.el;
          addItem(item, false);
        }
      })
      .catch(function (err) { ph.fail((err && err.message) || 'Could not send.'); });
  }

  function sendFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length || !session) return;
    var tooBig = files.filter(function (f) { return f.size > MAX_FILE; });
    if (tooBig.length) {
      toast(tooBig[0].name + ' is over 250MB.', 'error');
      return;
    }
    var batches = splitIntoBatches(files);
    batches.reduce(function (chain, batch) {
      return chain.then(function () { return session ? sendOneBatch(batch) : null; });
    }, Promise.resolve());
  }

  function setupDrop() {
    var drop = $('pairDrop');
    var input = $('pairFileInput');
    $('pairPickBtn').addEventListener('click', function () { input.click(); });
    input.addEventListener('change', function () { sendFiles(input.files); input.value = ''; });
    ['dragenter', 'dragover'].forEach(function (type) {
      drop.addEventListener(type, function (e) { e.preventDefault(); drop.classList.add('is-over'); });
    });
    ['dragleave', 'drop'].forEach(function (type) {
      drop.addEventListener(type, function (e) { e.preventDefault(); drop.classList.remove('is-over'); });
    });
    drop.addEventListener('drop', function (e) { sendFiles(e.dataTransfer && e.dataTransfer.files); });
    // Dropping anywhere on the page works too
    document.addEventListener('dragover', function (e) { if (session) e.preventDefault(); });
    document.addEventListener('drop', function (e) {
      if (!session || drop.contains(e.target)) return;
      e.preventDefault();
      sendFiles(e.dataTransfer && e.dataTransfer.files);
    });
    // Pasting files (screenshots) sends them
    document.addEventListener('paste', function (e) {
      if (!session || document.activeElement === $('pairTextInput')) return;
      var files = e.clipboardData && e.clipboardData.files;
      if (files && files.length) sendFiles(files);
    });
  }

  function unpair() {
    if (!session) return;
    var s = session;
    $('pairUnpairBtn').disabled = true;
    api('/api/pair/' + encodeURIComponent(s.roomId) + '/leave', { key: s.key }).catch(function () {}).then(function () {
      $('pairUnpairBtn').disabled = false;
      endSession(s.role === 'host' ? 'host-left' : 'guest-left');
    });
  }

  // ---------- Start ----------

  function readCode() {
    var m = /^#([A-Za-z0-9_-]{8,40})\.([A-Za-z0-9_-]{16,64})$/.exec(location.hash || '');
    if (!m) return null;
    try { history.replaceState(null, '', location.pathname); } catch (_) {}
    return { roomId: m[1], joinToken: m[2] };
  }

  function init() {
    setupDrop();
    $('pairTextForm').addEventListener('submit', sendText);
    if ($('pairCodeForm')) $('pairCodeForm').addEventListener('submit', joinByCode);
    if ($('pairCodeCopyBtn')) {
      $('pairCodeCopyBtn').addEventListener('click', function () {
        var val = $('pairCodeValue') ? $('pairCodeValue').textContent.trim() : '';
        if (val && val !== '------') copyText(val, $('pairCodeCopyBtn'));
      });
    }
    if ($('pairJoinFromQrBtn')) {
      $('pairJoinFromQrBtn').addEventListener('click', function () {
        stopQr();
        closeStream();
        session = null;
        save();
        show('choose');
        if ($('pairCodeInput')) $('pairCodeInput').focus();
      });
    }
    $('pairUnpairBtn').addEventListener('click', unpair);
    $('pairShowCodeBtn').addEventListener('click', startHosting);
    $('pairAgainBtn').addEventListener('click', function () {
      Object.keys(seen).forEach(function (k) { delete seen[k]; });
      $('pairFeed').innerHTML = '';
      if ($('pairCodeInput')) $('pairCodeInput').value = '';
      var errEl = $('pairCodeError');
      if (errEl) { errEl.classList.remove('is-shown'); errEl.textContent = ''; }
      updateEmpty();
      if (IS_PHONE) show('choose');
      else startHosting();
    });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && session && (!stream || stream.readyState === 2)) {
        openStream();
      }
    });
    window.addEventListener('beforeunload', closeStream);

    var code = readCode();
    var saved = load();
    if (code) {
      join(code.roomId, code.joinToken);
    } else if (saved && saved.roomId && saved.key) {
      session = saved;
      $('pairLoadingText').textContent = 'Reconnecting…';
      api('/api/pair/' + encodeURIComponent(saved.roomId) + '/state?key=' + encodeURIComponent(saved.key)).then(function (res) {
        if (!res.ok) { session = null; save(); IS_PHONE ? show('choose') : startHosting(); return; }
        applyState(res.d);
        if (res.d.status === 'waiting' && saved.role === 'host') refreshQr();
        openStream();
      }).catch(function () { openStream(); });
    } else if (IS_PHONE) {
      show('choose');
    } else {
      startHosting();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
