// ============================================================
// LabDrop — Classes page: join (code / invite link), create + invite, your classes
// ============================================================
(function () {
  'use strict';

  const $ = (sel) => document.querySelector(sel);

  const IS_ANDROID_APP = Boolean(
    window.AndroidBridge ||
    (window.LABDROP_CONFIG && window.LABDROP_CONFIG.isAndroidApp) ||
    ((window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') && window.location.port === '8080')
  );
  const isLocalApkOrigin = (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') && window.location.port === '8080';
  const API_BASE = IS_ANDROID_APP
    ? ((isLocalApkOrigin && window.LABDROP_CONFIG && window.LABDROP_CONFIG.onlineProxyBase) || (window.LABDROP_CONFIG && window.LABDROP_CONFIG.onlineApiBase) || 'https://labdrop.online')
    : '';

  let authToken = window.LabAuthStorage
    ? window.LabAuthStorage.getToken()
    : (sessionStorage.getItem('labdrop_token') || ((IS_ANDROID_APP || localStorage.getItem('labdrop_remember_device') === '1') ? localStorage.getItem('labdrop_token') : null));
  let authUser = null;
  let authMode = 'login';
  let allClasses = [];
  let searchQuery = '';
  let pendingAfterAuth = null;
  let mutedSpaces = new Set();

  const PUBLIC_ORIGIN = (window.LABDROP_CONFIG && window.LABDROP_CONFIG.onlineApiBase) ||
    (IS_ANDROID_APP ? 'https://labdrop.online' : window.location.origin);
  const inviteLinkFor = (code) => `${PUBLIC_ORIGIN}/space/${encodeURIComponent(code)}`;
  const boardUrlFor = (code) => `/community.html?space=${encodeURIComponent(code)}`;

  // Accepts "CSESEM4", "https://labdrop.online/space/CSESEM4" or "...community.html?space=CSESEM4".
  function parseClassCode(raw) {
    const text = String(raw || '').trim();
    if (!text) return '';
    const fromPath = text.match(/\/space\/([A-Za-z0-9_-]+)/i);
    if (fromPath) return fromPath[1].toUpperCase();
    const fromQuery = text.match(/[?&]space=([A-Za-z0-9_-]+)/i);
    if (fromQuery) return fromQuery[1].toUpperCase();
    return text.replace(/[^A-Za-z0-9_-]/g, '').toUpperCase();
  }

  const unauthCard = $('#classesUnauthCard');
  const authedWrap = $('#classesAuthedWrap');
  const myClassesLoading = $('#myClassesLoading');
  const myClassesList = $('#myClassesList');
  const myClassesEmpty = $('#myClassesEmpty');
  const myClassesCountChip = $('#myClassesCountChip');
  const myClassesSearchInput = $('#myClassesSearchInput');
  const clsCompare = $('#clsCompare');
  const classesInviteModal = $('#classesInviteModal');

  const classesAuthModal = $('#classesAuthModal');
  const classesAuthForm = $('#classesAuthForm');
  const classesAuthTitle = $('#classesAuthTitle');
  const classesAuthError = $('#classesAuthError');
  const clsAuthEmail = $('#clsAuthEmail');
  const clsAuthPassword = $('#clsAuthPassword');
  const clsAuthSubmitBtn = $('#clsAuthSubmitBtn');
  const clsAuthSwitchText = $('#clsAuthSwitchText');
  const clsAuthToggleBtn = $('#clsAuthToggleBtn');

  const classesCreateModal = $('#classesCreateModal');
  const classesCreateForm = $('#classesCreateForm');

  function getAuthHeaders(extra = {}) {
    const h = { ...extra };
    if (authToken) h.Authorization = `Bearer ${authToken}`;
    return h;
  }

  async function readJsonSafe(res) {
    const text = await res.text().catch(() => '');
    if (!text) return {};
    const trimmed = text.trim();
    if (trimmed.startsWith('<')) {
      return {
        _nonJson: true,
        error: res.status === 404
          ? 'Lab Hub service is temporarily unavailable (HTTP 404). Please try again shortly.'
          : `Server returned an unexpected HTML response (HTTP ${res.status || 0}).`
      };
    }
    try {
      return JSON.parse(text);
    } catch (_) {
      return {
        _nonJson: true,
        error: res.status === 404
          ? 'Hub endpoints are not available on this server yet (HTTP 404).'
          : `Invalid server response (HTTP ${res.status || 0}).`
      };
    }
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function clsIconSvg(kind, size = 11) {
    const path = kind === 'lock'
      ? '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path>'
      : '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 9.9-1"></path>';
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;flex-shrink:0;" aria-hidden="true">${path}</svg>`;
  }

  function showToast(msg) {
    const container = $('#toastContainer');
    if (!container || !msg) return;
    const t = document.createElement('div');
    t.className = 'toast toast--info';
    t.textContent = msg;
    container.appendChild(t);
    setTimeout(() => {
      t.classList.add('toast--leaving');
      setTimeout(() => { if (t.parentNode) t.parentNode.removeChild(t); }, 250);
    }, 3500);
  }

  function openModal(el) { if (el) el.classList.add('active'); }
  function closeModal(el) { if (el) el.classList.remove('active'); }

  function updateAuthHeaderUi() {
    const loggedOut = $('#authLoggedOut');
    const loggedIn = $('#authLoggedIn');
    const navUserEmail = $('#navUserEmail');
    const dropdownUserEmail = $('#dropdownUserEmail');
    if (authToken && authUser) {
      document.documentElement.classList.add('has-cached-auth');
      if (loggedOut) loggedOut.style.display = 'none';
      if (loggedIn) loggedIn.style.display = 'flex';
      if (navUserEmail) navUserEmail.textContent = authUser.email || 'Account';
      if (dropdownUserEmail) dropdownUserEmail.textContent = authUser.email || 'Account';
    } else {
      document.documentElement.classList.remove('has-cached-auth');
      if (loggedOut) loggedOut.style.display = 'flex';
      if (loggedIn) loggedIn.style.display = 'none';
    }
  }

  function openAuthModal(mode = 'login', onAuthed = null) {
    if (typeof onAuthed === 'function') pendingAfterAuth = onAuthed;
    authMode = mode === 'register' ? 'register' : 'login';
    classesAuthError.style.display = 'none';
    const rememberChk = $('#clsAuthRememberCheck');
    if (rememberChk) rememberChk.checked = false;
    classesAuthTitle.textContent = authMode === 'login' ? 'Log In to LabDrop' : 'Create LabDrop Account';
    clsAuthSubmitBtn.textContent = authMode === 'login' ? 'Log In' : 'Sign Up';
    clsAuthSwitchText.textContent = authMode === 'login' ? "Don't have an account?" : 'Already have an account?';
    clsAuthToggleBtn.textContent = authMode === 'login' ? 'Sign Up' : 'Log In';
    openModal(classesAuthModal);
  }

  async function initPage() {
    loadListedClasses();
    authToken = window.LabAuthStorage
      ? window.LabAuthStorage.getToken()
      : (sessionStorage.getItem('labdrop_token') || ((IS_ANDROID_APP || localStorage.getItem('labdrop_remember_device') === '1') ? localStorage.getItem('labdrop_token') : null));

    if (!authToken) {
      authUser = null;
      updateAuthHeaderUi();
      unauthCard.style.display = 'block';
      authedWrap.style.display = 'none';
      return;
    }

    try {
      const meRes = await fetch(`${API_BASE}/api/me`, { headers: getAuthHeaders() });
      if (meRes.status === 401 || meRes.status === 403) {
        if (window.LabAuthStorage) window.LabAuthStorage.clearSession();
        authToken = null;
        authUser = null;
        updateAuthHeaderUi();
        unauthCard.style.display = 'block';
        authedWrap.style.display = 'none';
        return;
      }
      if (meRes.ok) {
        const me = await readJsonSafe(meRes);
        authUser = me.user || null;
        if (window.LabAuthStorage && authUser && authUser.email) {
          window.LabAuthStorage.setSession(authToken, authUser.email);
        }
      }
    } catch (_) {
      const cached = window.LabAuthStorage ? window.LabAuthStorage.getEmail() : '';
      if (cached) authUser = { email: cached };
    }

    updateAuthHeaderUi();
    unauthCard.style.display = 'none';
    authedWrap.style.display = 'block';
    await loadMyClasses();
    loadListedClasses();
  }

  async function loadMyClasses() {
    myClassesLoading.style.display = 'block';
    myClassesList.innerHTML = '';
    myClassesEmpty.style.display = 'none';

    try {
      const res = await fetch(`${API_BASE}/api/hub/my-classes`, { headers: getAuthHeaders() });
      if (res.status === 401) {
        unauthCard.style.display = 'block';
        authedWrap.style.display = 'none';
        return;
      }
      const data = await readJsonSafe(res);
      if (!res.ok) {
        allClasses = [];
        myClassesList.innerHTML = '';
        myClassesEmpty.style.display = 'block';
        myClassesEmpty.textContent = data.error || `Could not load joined classes (HTTP ${res.status}).`;
        showToast(data.error || `Could not load joined classes (HTTP ${res.status}).`);
        return;
      }
      allClasses = data.classes || [];
      try {
        const prefRes = await fetch(`${API_BASE}/api/hub/notify-prefs`, { headers: getAuthHeaders() });
        if (prefRes.ok) {
          const prefs = await readJsonSafe(prefRes);
          mutedSpaces = new Set(Array.isArray(prefs.mutedSpaces) ? prefs.mutedSpaces : []);
        }
      } catch (_) {}
      if (myClassesCountChip) {
        myClassesCountChip.textContent = String(allClasses.length);
        myClassesCountChip.hidden = allClasses.length === 0;
      }
      if (myClassesSearchInput) myClassesSearchInput.hidden = allClasses.length < 6;
      if (clsCompare) clsCompare.hidden = allClasses.length > 0;
      renderClassesList();
    } catch (err) {
      showToast('Could not load joined classes.');
    } finally {
      myClassesLoading.style.display = 'none';
    }
  }

  function renderClassesList() {
    const q = (searchQuery || '').trim().toLowerCase();
    const list = q
      ? allClasses.filter(c =>
          (c.name || '').toLowerCase().includes(q) ||
          (c.spaceCode || '').toLowerCase().includes(q) ||
          (c.description || '').toLowerCase().includes(q)
        )
      : allClasses;

    if (allClasses.length === 0) {
      myClassesList.innerHTML = '';
      myClassesEmpty.style.display = 'block';
      return;
    }

    myClassesEmpty.style.display = 'none';
    if (list.length === 0) {
      myClassesList.innerHTML = `<div style="grid-column:1/-1;color:#6B7280;font-size:0.9rem;padding:14px 0;">No joined classes match "${escapeHtml(searchQuery)}".</div>`;
      return;
    }

    myClassesList.innerHTML = list.map(sp => {
      const lock = sp.requirePin ? `<span class="cls-card__pin" title="PIN protected">${clsIconSvg('lock')} PIN</span>` : '';
      const role = sp.role === 'creator' ? '<span class="cls-card__role">You created this</span>' : '';
      const files = sp.packCount || 0;
      const asks = sp.openRequestCount || 0;
      return `
        <article class="cls-card">
          <a class="cls-card__main" href="${boardUrlFor(sp.spaceCode)}">
            <span class="cls-card__name">${clsIconSvg('lock', 13)} ${escapeHtml(sp.name)}</span>
            <span class="cls-card__stats">${files} file${files === 1 ? '' : 's'} &middot; ${asks} ask${asks === 1 ? '' : 's'} ${role}</span>
          </a>
          <div class="cls-card__foot">
            <span class="hub-audience__code">${escapeHtml(sp.spaceCode)}</span>
            ${lock}
            <span style="flex:1"></span>
            <button type="button" class="hub-alert-toggle hub-alert-toggle--icon${mutedSpaces.has(sp.spaceCode) ? '' : ' is-on'} mycls-alert-btn" data-alert-code="${escapeHtml(sp.spaceCode)}"
              aria-pressed="${!mutedSpaces.has(sp.spaceCode)}" title="${mutedSpaces.has(sp.spaceCode) ? 'Alerts off — tap to get notified about new files & requests' : 'Alerts on — tap to mute this class'}">
              ${mutedSpaces.has(sp.spaceCode) ? BELL_OFF_SVG : BELL_SVG}
            </button>
            <button type="button" class="btn btn--secondary btn--sm mycls-invite-btn" data-invite-code="${escapeHtml(sp.spaceCode)}" data-invite-name="${escapeHtml(sp.name)}">Invite</button>
            <button type="button" class="btn btn--ghost btn--sm mycls-leave-btn" data-leave-code="${escapeHtml(sp.spaceCode)}" data-leave-name="${escapeHtml(sp.name)}">Leave</button>
          </div>
        </article>
      `;
    }).join('');
  }

  async function shareInvite(code, name) {
    const link = inviteLinkFor(code);
    // Android app: native share sheet (WhatsApp, Telegram, ...). WebView has no navigator.share.
    if (window.AndroidBridge && typeof window.AndroidBridge.shareText === 'function') {
      window.AndroidBridge.shareText(`Invite to ${name}`, `Join "${name}" on LabDrop to get our lab files`, link);
      return;
    }
    if (navigator.share) {
      try { await navigator.share({ title: name, text: `Join "${name}" on LabDrop to get our lab files`, url: link }); return; } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(link);
      showToast('Invite link copied — send it to your classmates.');
    } catch (_) {
      if (window.LabDialog) window.LabDialog.prompt('Copy this invite link:', link);
      else window.prompt('Copy this invite link:', link);
    }
  }

  const BELL_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>';
  const BELL_OFF_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.73 21a2 2 0 0 1-3.46 0"></path><path d="M18.63 13A17.89 17.89 0 0 1 18 8"></path><path d="M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14"></path><path d="M18 8a6 6 0 0 0-9.33-5"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>';

  async function toggleClassAlerts(code) {
    const turnOn = mutedSpaces.has(code);
    if (turnOn && window.LabNotify) await window.LabNotify.requestPermissionAndSubscribe();
    try {
      const res = await fetch(`${API_BASE}/api/hub/notify-prefs`, {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ spaceCode: code, muted: !turnOn })
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'Could not change alerts.');
      mutedSpaces = new Set(data.mutedSpaces || []);
      renderClassesList();
      showToast(turnOn ? 'Alerts on for this class.' : 'Class muted — no more alerts from it.');
    } catch (err) {
      showToast(err.message);
    }
  }

  function showInviteStep(space, hadPin) {
    const link = inviteLinkFor(space.spaceCode);
    $('#clsInviteName').textContent = space.name;
    $('#clsInviteLinkInput').value = link;
    $('#clsInviteCode').textContent = space.spaceCode;
    $('#clsInvitePinNote').hidden = !hadPin;
    $('#clsInviteOpenBtn').setAttribute('href', boardUrlFor(space.spaceCode));
    const shareBtn = $('#clsInviteShareBtn');
    shareBtn.hidden = !(navigator.share || (window.AndroidBridge && typeof window.AndroidBridge.shareText === 'function'));
    shareBtn.onclick = () => shareInvite(space.spaceCode, space.name);
    openModal(classesInviteModal);
  }

  async function loadListedClasses() {
    const wrap = $('#clsListedWrap');
    const chips = $('#clsListedChips');
    if (!wrap || !chips) return;
    try {
      const res = await fetch(`${API_BASE}/api/hub/spaces`, { headers: getAuthHeaders() });
      if (!res.ok) return;
      const data = await readJsonSafe(res);
      const joined = new Set(allClasses.map(c => c.spaceCode));
      const spaces = (data.spaces || []).filter(sp => !joined.has(sp.spaceCode)).slice(0, 12);
      wrap.hidden = spaces.length === 0;
      chips.innerHTML = spaces.map(sp => `
        <button type="button" class="hub-board-tab" data-join-code="${escapeHtml(sp.spaceCode)}" title="${sp.requirePin ? 'Needs a PIN' : 'Open to join'}">
          ${sp.requirePin ? clsIconSvg('lock', 12) : clsIconSvg('unlock', 12)}<span>${escapeHtml(sp.name)}</span>
        </button>`).join('');
    } catch (_) {}
  }

  async function joinClassByCode(code) {
    const cleaned = parseClassCode(code);
    if (!cleaned || cleaned === 'PUBLIC') return;

    try {
      let pin = '';
      let res = await fetch(`${API_BASE}/api/hub/spaces/${encodeURIComponent(cleaned)}/join`, {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({})
      });
      if (res.status === 401 || res.status === 403) {
        const body = await readJsonSafe(res);
        if (body.requireAuth) {
          openAuthModal('login', () => joinClassByCode(cleaned));
          return;
        }
        if (body.requirePin) {
          const entered = window.LabDialog
            ? await window.LabDialog.prompt(`"${cleaned}" needs a PIN. Ask whoever created it:`, '')
            : window.prompt(`Enter PIN to join class "${cleaned}":`);
          if (entered === null) return;
          pin = entered.trim();
          res = await fetch(`${API_BASE}/api/hub/spaces/${encodeURIComponent(cleaned)}/join`, {
            method: 'POST',
            headers: getAuthHeaders({ 'Content-Type': 'application/json', 'X-Space-Pin': pin }),
            body: JSON.stringify({ pin })
          });
        }
      }
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'Could not join class.');
      $('#myClassesJoinCodeInput').value = '';
      window.location.href = boardUrlFor(data.space.spaceCode);
    } catch (err) {
      showToast(err.message);
    }
  }

  // ---- Wire Events ----
  if ($('#navLoginBtn')) $('#navLoginBtn').addEventListener('click', () => openAuthModal('login'));
  if ($('#btnPromptLogin')) $('#btnPromptLogin').addEventListener('click', () => openAuthModal('login'));
  if ($('#btnPromptSignup')) $('#btnPromptSignup').addEventListener('click', () => openAuthModal('register'));
  if ($('#classesAuthClose')) $('#classesAuthClose').addEventListener('click', () => closeModal(classesAuthModal));
  if (classesAuthModal) {
    classesAuthModal.addEventListener('click', (e) => { if (e.target === classesAuthModal) closeModal(classesAuthModal); });
  }
  if (clsAuthToggleBtn) {
    clsAuthToggleBtn.addEventListener('click', () => openAuthModal(authMode === 'login' ? 'register' : 'login'));
  }
  if ($('#clsForgotPwdBtn')) {
    $('#clsForgotPwdBtn').addEventListener('click', () => {
      if (window.LabPasswordReset) {
        window.LabPasswordReset.open({
          apiBase: API_BASE,
          initialEmail: clsAuthEmail.value.trim(),
          onSuccess: (email) => { clsAuthEmail.value = email || clsAuthEmail.value; }
        });
      }
    });
  }

  classesAuthForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clsAuthSubmitBtn.disabled = true;
    classesAuthError.style.display = 'none';
    const endpoint = authMode === 'login' ? '/api/login' : '/api/register';
    const rememberChk = $('#clsAuthRememberCheck');
    const rememberDevice = IS_ANDROID_APP || Boolean(rememberChk && rememberChk.checked);
    try {
      const res = await fetch(`${API_BASE}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: clsAuthEmail.value.trim(), password: clsAuthPassword.value, rememberDevice })
      });
      const data = await readJsonSafe(res);
      if (!res.ok || !data.token) throw new Error(data.error || 'Authentication failed.');
      authToken = data.token;
      authUser = data.user || { email: clsAuthEmail.value.trim() };
      if (window.LabAuthStorage) {
        window.LabAuthStorage.setSession(authToken, authUser.email, rememberDevice);
      } else {
        sessionStorage.setItem('labdrop_token', authToken);
        if (rememberDevice) {
          localStorage.setItem('labdrop_remember_device', '1');
          localStorage.setItem('labdrop_token', authToken);
        } else {
          localStorage.removeItem('labdrop_remember_device');
          localStorage.removeItem('labdrop_token');
        }
      }
      closeModal(classesAuthModal);
      showToast('Signed in successfully!');
      await initPage();
      if (pendingAfterAuth) {
        const next = pendingAfterAuth;
        pendingAfterAuth = null;
        next();
      }
    } catch (err) {
      classesAuthError.textContent = err.message;
      classesAuthError.style.display = 'block';
    } finally {
      clsAuthSubmitBtn.disabled = false;
    }
  });

  if ($('#navLogoutBtn')) {
    $('#navLogoutBtn').addEventListener('click', () => {
      if (window.LabAuthStorage) window.LabAuthStorage.clearSession();
      else {
        localStorage.removeItem('labdrop_token');
        sessionStorage.removeItem('labdrop_token');
      }
      authToken = null;
      authUser = null;
      allClasses = [];
      initPage();
      showToast('Logged out.');
    });
  }

  if (myClassesSearchInput) {
    myClassesSearchInput.addEventListener('input', () => {
      searchQuery = myClassesSearchInput.value.trim();
      renderClassesList();
    });
  }

  $('#myClassesQuickJoinForm').addEventListener('submit', (e) => {
    e.preventDefault();
    joinClassByCode($('#myClassesJoinCodeInput').value);
  });

  const openCreateFn = () => {
    if (!authToken) {
      openAuthModal('register', () => openModal(classesCreateModal));
      return;
    }
    openModal(classesCreateModal);
  };
  if ($('#btnOpenCreateClass')) $('#btnOpenCreateClass').addEventListener('click', openCreateFn);
  if ($('#classesInviteClose')) $('#classesInviteClose').addEventListener('click', () => closeModal(classesInviteModal));
  if (classesInviteModal) {
    classesInviteModal.addEventListener('click', (e) => { if (e.target === classesInviteModal) closeModal(classesInviteModal); });
  }
  if ($('#clsInviteCopyBtn')) {
    $('#clsInviteCopyBtn').addEventListener('click', async () => {
      const input = $('#clsInviteLinkInput');
      try { await navigator.clipboard.writeText(input.value); } catch (_) { input.select(); document.execCommand('copy'); }
      $('#clsInviteCopyBtn').textContent = 'Copied ✓';
      setTimeout(() => { $('#clsInviteCopyBtn').textContent = 'Copy'; }, 1800);
    });
  }
  const listedChips = $('#clsListedChips');
  if (listedChips) {
    listedChips.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-join-code]');
      if (btn) joinClassByCode(btn.getAttribute('data-join-code'));
    });
  }
  if ($('#classesCreateClose')) $('#classesCreateClose').addEventListener('click', () => closeModal(classesCreateModal));
  if (classesCreateModal) {
    classesCreateModal.addEventListener('click', (e) => { if (e.target === classesCreateModal) closeModal(classesCreateModal); });
  }

  classesCreateForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#btnSubmitCreateClass');
    btn.disabled = true;
    try {
      const res = await fetch(`${API_BASE}/api/hub/spaces`, {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          name: $('#clsNameInput').value.trim(),
          spaceCode: $('#clsCodeInput').value.trim(),
          visibility: $('#clsVisSelect').value,
          pin: $('#clsPinInput').value.trim()
        })
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'Could not create class.');
      const hadPin = Boolean($('#clsPinInput').value.trim());
      closeModal(classesCreateModal);
      classesCreateForm.reset();
      await loadMyClasses();
      showInviteStep(data.space, hadPin);
    } catch (err) {
      showToast(err.message);
    } finally {
      btn.disabled = false;
    }
  });

  myClassesList.addEventListener('click', async (e) => {
    const alertBtn = e.target.closest('.mycls-alert-btn');
    if (alertBtn) {
      toggleClassAlerts(alertBtn.getAttribute('data-alert-code'));
      return;
    }
    const inviteBtn = e.target.closest('.mycls-invite-btn');
    if (inviteBtn) {
      shareInvite(inviteBtn.getAttribute('data-invite-code'), inviteBtn.getAttribute('data-invite-name'));
      return;
    }
    const leaveBtn = e.target.closest('.mycls-leave-btn');
    if (!leaveBtn) return;
    const code = leaveBtn.getAttribute('data-leave-code');
    const name = leaveBtn.getAttribute('data-leave-name');
    const ok = window.LabDialog
      ? await window.LabDialog.confirm(`Leave "${name}"? You can rejoin with its code.`, 'Leave Class')
      : window.confirm(`Leave "${name}" (${code})?`);
    if (!ok) return;

    const res = await fetch(`${API_BASE}/api/hub/my-classes/${encodeURIComponent(code)}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    if (res.ok) {
      showToast(`Left "${name}".`);
      await loadMyClasses();
    } else {
      showToast('Could not leave class.');
    }
  });

  const prefill = new URLSearchParams(window.location.search).get('join');
  if (prefill && $('#myClassesJoinCodeInput')) $('#myClassesJoinCodeInput').value = prefill;

  initPage();
})();
