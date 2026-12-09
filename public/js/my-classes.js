// ============================================================
// LabDrop — My Joined Private Classes Page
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

  const unauthCard = $('#classesUnauthCard');
  const authedWrap = $('#classesAuthedWrap');
  const myClassesLoading = $('#myClassesLoading');
  const myClassesList = $('#myClassesList');
  const myClassesEmpty = $('#myClassesEmpty');
  const myClassesCountText = $('#myClassesCountText');
  const myClassesAccountText = $('#myClassesAccountText');
  const myClassesSearchInput = $('#myClassesSearchInput');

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
      if (myClassesAccountText) myClassesAccountText.textContent = `Signed in as ${authUser.email || ''}`;
    } else {
      document.documentElement.classList.remove('has-cached-auth');
      if (loggedOut) loggedOut.style.display = 'flex';
      if (loggedIn) loggedIn.style.display = 'none';
    }
  }

  function openAuthModal(mode = 'login') {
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
    authedWrap.style.display = 'flex';
    await loadMyClasses();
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
      if (myClassesCountText) myClassesCountText.textContent = `${allClasses.length} joined class${allClasses.length === 1 ? '' : 'es'}`;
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
      const joinedDate = new Date(sp.joinedAt || sp.createdAt || Date.now()).toLocaleDateString();
      const lockBadge = sp.requirePin
        ? `<span class="hub-badge hub-badge--warn">${clsIconSvg('lock')} PIN Protected</span>`
        : `<span class="hub-badge hub-badge--ok">${clsIconSvg('unlock')} Private Class</span>`;
      const roleBadge = sp.role === 'creator'
        ? `<span class="hub-badge hub-badge--crown">Creator</span>`
        : `<span class="hub-badge hub-badge--exp">Member</span>`;

      return `
        <article class="hub-request-card" style="background:#FFFFFF;">
          <div class="hub-req-top-row">
            <div class="hub-req-badges">
              <span class="hub-class-chip-code">${escapeHtml(sp.spaceCode)}</span>
              ${lockBadge}
              ${roleBadge}
            </div>
          </div>
          <div style="font-weight:700;font-size:1.04rem;color:#1F2937;">${escapeHtml(sp.name)}</div>
          ${sp.description ? `<div style="font-size:0.82rem;color:#4B5563;">${escapeHtml(sp.description)}</div>` : ''}
          <div style="font-size:0.78rem;color:#6B7280;">
            ${sp.packCount || 0} active pack(s) &bull; ${sp.openRequestCount || 0} open request(s) &bull; Joined ${escapeHtml(joinedDate)}
          </div>
          <div class="hub-req-actions">
            <a href="/community.html?space=${encodeURIComponent(sp.spaceCode)}" class="btn btn--primary btn--sm" style="text-decoration: none;">Open Class Feed →</a>
            <button type="button" class="btn btn--outline btn--sm mycls-leave-btn" data-leave-code="${escapeHtml(sp.spaceCode)}" data-leave-name="${escapeHtml(sp.name)}">Leave</button>
          </div>
        </article>
      `;
    }).join('');
  }

  async function joinClassByCode(code) {
    const cleaned = String(code || '').trim().toUpperCase();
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
          openAuthModal('login');
          return;
        }
        if (body.requirePin) {
          const entered = window.LabDialog
            ? await window.LabDialog.prompt(`Enter PIN to join class "${cleaned}":`, '')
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
      showToast(`Joined class "${data.space.name}"!`);
      $('#myClassesJoinCodeInput').value = '';
      await loadMyClasses();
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

  const openCreateFn = () => openModal(classesCreateModal);
  if ($('#btnOpenCreateClass')) $('#btnOpenCreateClass').addEventListener('click', openCreateFn);
  if ($('#btnEmptyCreateClass')) $('#btnEmptyCreateClass').addEventListener('click', openCreateFn);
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
      if (!res.ok) throw new Error(data.error || 'Could not create private class.');
      closeModal(classesCreateModal);
      classesCreateForm.reset();
      showToast(`Created & joined "${data.space.name}"!`);
      await loadMyClasses();
    } catch (err) {
      showToast(err.message);
    } finally {
      btn.disabled = false;
    }
  });

  myClassesList.addEventListener('click', async (e) => {
    const leaveBtn = e.target.closest('.mycls-leave-btn');
    if (!leaveBtn) return;
    const code = leaveBtn.getAttribute('data-leave-code');
    const name = leaveBtn.getAttribute('data-leave-name');
    const ok = window.LabDialog
      ? await window.LabDialog.confirm(`Leave private class "${name}" (${code})?`, 'Leave Class')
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

  initPage();
})();
