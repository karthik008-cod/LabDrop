// ============================================================
// LabDrop Hub — Community Library, Class Spaces, Live Requests,
// Health Shield, Auto-Quarantine & 1-Click Personalize & Remix
// ============================================================
(function () {
  'use strict';

  const $ = (sel) => document.querySelector(sel);

  const CODE_EXTS = new Set(['c', 'cpp', 'cc', 'h', 'hpp', 'java', 'py', 'js', 'mjs', 'ts', 'tsx', 'jsx', 'html', 'htm', 'css', 'json', 'xml', 'sql', 'sh', 'txt', 'md', 'csv', 'r', 'kt', 'rs', 'go', 'php', 'cs', 'yaml', 'yml', 'mmd', 'puml']);
  const IMG_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg']);

  const IS_ANDROID_APP = Boolean(
    window.AndroidBridge ||
    (window.LABDROP_CONFIG && window.LABDROP_CONFIG.isAndroidApp) ||
    ((window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') && window.location.port === '8080')
  );
  const isLocalApkOrigin = (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') && window.location.port === '8080';
  const API_BASE = IS_ANDROID_APP
    ? ((isLocalApkOrigin && window.LABDROP_CONFIG && window.LABDROP_CONFIG.onlineProxyBase) || (window.LABDROP_CONFIG && window.LABDROP_CONFIG.onlineApiBase) || 'https://labdrop.online')
    : '';

  function getStoredToken() {
    if (window.LabAuthStorage && typeof window.LabAuthStorage.getToken === 'function') {
      return window.LabAuthStorage.getToken() || '';
    }
    return sessionStorage.getItem('labdrop_token') ||
      ((IS_ANDROID_APP || localStorage.getItem('labdrop_remember_device') === '1') ? localStorage.getItem('labdrop_token') : '') || '';
  }

  function getDeviceKey() {
    let key = localStorage.getItem('labdrop_hub_device');
    if (!key) {
      key = 'hd_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      localStorage.setItem('labdrop_hub_device', key);
    }
    return key;
  }

  function getAuthHeaders(extra = {}) {
    const token = getStoredToken();
    const h = {
      'X-LabDrop-Device': getDeviceKey(),
      ...extra
    };
    if (token) h.Authorization = `Bearer ${token}`;
    if (state.spaceCode !== 'PUBLIC' && state.spacePin) {
      h['X-Space-Pin'] = state.spacePin;
    }
    return h;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  const HUB_ICON_PATHS = {
    lock: '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path>',
    unlock: '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 9.9-1"></path>',
    clock: '<circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline>',
    check: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline>',
    x: '<circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line>',
    alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><polyline points="9 12 11 14 15 10"></polyline>',
    sparkles: '<path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"></path>',
    globe: '<circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path>',
    share: '<circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>',
    bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path>',
    bellOff: '<path d="M13.73 21a2 2 0 0 1-3.46 0"></path><path d="M18.63 13A17.89 17.89 0 0 1 18 8"></path><path d="M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14"></path><path d="M18 8a6 6 0 0 0-9.33-5"></path><line x1="1" y1="1" x2="23" y2="23"></line>',
    star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>'
  };

  function hubIconSvg(kind, size = 12) {
    const p = HUB_ICON_PATHS[kind] || '';
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;flex-shrink:0;" aria-hidden="true">${p}</svg>`;
  }

  async function readJsonSafe(res) {
    const text = await res.text().catch(() => '');
    if (!text) return {};
    const trimmed = text.trim();
    if (trimmed.startsWith('<')) {
      return {
        _nonJson: true,
        error: res.status === 404
          ? 'Hub service is temporarily unavailable (HTTP 404). Please try again shortly.'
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

  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${(bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : 1)} ${sizes[i]}`;
  }

  function formatDaysLeft(expiresAt) {
    const diff = Math.max(0, (expiresAt || 0) - Date.now());
    const days = Math.ceil(diff / (24 * 60 * 60 * 1000));
    if (days <= 1) {
      const hrs = Math.max(1, Math.ceil(diff / (60 * 60 * 1000)));
      return `${hrs}h left`;
    }
    return `${days}d left`;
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
    }, 3600);
  }

  const initialSpaceMatch = window.location.pathname.match(/^\/space\/([A-Za-z0-9_-]+)/i);
  const initialQuerySpace = new URLSearchParams(window.location.search).get('space');

  const state = {
    spaceCode: (initialSpaceMatch ? initialSpaceMatch[1] : (initialQuerySpace || 'PUBLIC')).toUpperCase(),
    spacePin: '',
    spaceMeta: null,
    subjectFilter: 'All',
    searchQuery: '',
    sort: 'date_desc',
    availableClasses: [],
    classSearchQuery: '',
    dirFilter: 'all',
    dirSearchQuery: '',
    requests: [],
    packs: [],
    quarantined: [],
    eventSource: null,
    preparedUploadFiles: [],
    activeUploadAbortController: null,
    activeUploadCancelled: false,
    currentRemixPack: null,
    currentRemixedFiles: [],
    activeRemixIdx: 0,
    pendingDownload: null,
    myClasses: [],
    notifyPrefs: { publicRequests: true, mutedSpaces: [] },
    pendingHashTarget: (window.location.hash || '').replace(/^#/, '')
  };

  // ---- Elements ----
  const hubActiveHeading = $('#hubActiveHeading');
  const hubActiveSub = $('#hubActiveSub');
  const hubBoardTabs = $('#hubBoardTabs');
  const hubAudienceBar = $('#hubAudienceBar');
  const hubHeroAlerts = $('#hubHeroAlerts');
  const hubTotalBoardChip = $('#hubTotalBoardChip');
  const hubRequestsPanel = $('#hubRequestsPanel');
  const hubUnifiedEmpty = $('#hubUnifiedEmpty');
  const hubRequestsContainer = $('#hubRequestsContainer');
  const hubFilterDropdown = $('#hubFilterDropdown');
  const hubFilterTrigger = $('#hubFilterTrigger');
  const hubFilterLabel = $('#hubFilterLabel');
  const hubFilterSearchInput = $('#hubFilterSearchInput');
  const hubFilterOptions = $('#hubFilterOptions');
  const hubSortDropdown = $('#hubSortDropdown');
  const hubSortTrigger = $('#hubSortTrigger');
  const hubSortLabel = $('#hubSortLabel');
  const hubSortOptions = $('#hubSortOptions');
  const hubSearchInput = $('#hubSearchInput');
  const hubClassDatalist = $('#hubClassDatalist');


  // Modals
  const hubRequestModal = $('#hubRequestModal');
  const hubCreateRequestForm = $('#hubCreateRequestForm');
  const hubPublishModal = $('#hubPublishModal');
  const hubPublishForm = $('#hubPublishForm');
  const pubFileInput = $('#pubFileInput');
  const pubHealthList = $('#pubHealthList');
  const reqSubjectInput = $('#reqSubjectInput');
  const pubSubjectInput = $('#pubSubjectInput');
  const pubExpInput = $('#pubExpInput');
  const pubTitleInput = $('#pubTitleInput');
  const pubAnonymousCheck = $('#pubAnonymousCheck');
  const pubAuthorNameWrap = $('#pubAuthorNameWrap');
  const pubFulfillBanner = $('#pubFulfillBanner');
  const pubRequestIdInput = $('#pubRequestIdInput');

  const hubRemixModal = $('#hubRemixModal');
  const btnRunRemix = $('#btnRunRemix');
  const remixResultArea = $('#remixResultArea');
  const remixSummaryList = $('#remixSummaryList');
  const remixFileTabs = $('#remixFileTabs');
  const remixCodePreview = $('#remixCodePreview');

  const hubPreviewModal = $('#hubPreviewModal');
  const hubPreviewTitle = $('#hubPreviewTitle');
  const hubPreviewBody = $('#hubPreviewBody');

  const downloadModal = $('#downloadModal');
  const hubDlFileLabel = $('#hubDlFileLabel');
  const hubDlFallbackBox = $('#hubDlFallbackBox');
  const hubDlFallbackName = $('#hubDlFallbackName');
  const hubAuthModal = $('#hubAuthModal');
  const hubAuthForm = $('#hubAuthForm');
  const hubAuthTitle = $('#hubAuthTitle');
  const hubAuthSubtitle = $('#hubAuthSubtitle');
  const hubAuthError = $('#hubAuthError');
  const hubAuthEmail = $('#hubAuthEmail');
  const hubAuthPassword = $('#hubAuthPassword');
  const hubAuthSubmitBtn = $('#hubAuthSubmitBtn');
  const hubAuthSwitchText = $('#hubAuthSwitchText');
  const hubAuthToggleBtn = $('#hubAuthToggleBtn');

  let hubAuthMode = 'login';
  let pendingAfterAuth = null;
  let currentUserEmail = window.LabAuthStorage ? window.LabAuthStorage.getEmail() : '';

  function closeAllDropdowns() {
    if (hubFilterDropdown) {
      hubFilterDropdown.classList.remove('open');
      if (hubFilterTrigger) hubFilterTrigger.setAttribute('aria-expanded', 'false');
    }
    if (hubFilterSearchInput) hubFilterSearchInput.value = '';
    if (hubSortDropdown) {
      hubSortDropdown.classList.remove('open');
      if (hubSortTrigger) hubSortTrigger.setAttribute('aria-expanded', 'false');
    }
  }

  function syncClassDatalist() {
    if (!hubClassDatalist) return;
    hubClassDatalist.innerHTML = state.availableClasses
      .map(c => `<option value="${escapeHtml(c)}"></option>`)
      .join('');
  }

  function mergeAvailableClasses(list) {
    const map = new Map();
    const addOne = (raw) => {
      const val = String(raw || '').trim();
      if (!val || val.toLowerCase() === 'all' || val.toLowerCase() === 'auto') return;
      const key = val.toLowerCase();
      if (!map.has(key)) map.set(key, val);
    };
    (state.availableClasses || []).forEach(addOne);
    (Array.isArray(list) ? list : []).forEach(addOne);
    if (state.subjectFilter && state.subjectFilter !== 'All') addOne(state.subjectFilter);
    const nextClasses = Array.from(map.values()).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    const changed = nextClasses.join('\u0000') !== (state.availableClasses || []).join('\u0000');
    if (!changed) return;
    state.availableClasses = nextClasses;
    syncClassDatalist();
    renderFilterOptions();
  }

  function renderFilterOptions() {
    if (!hubFilterOptions) return;
    const q = (hubFilterSearchInput ? hubFilterSearchInput.value : '').trim().toLowerCase();
    const matchedClasses = (state.availableClasses || []).filter(c => !q || c.toLowerCase().includes(q));
    const parts = [];
    if (!q || 'all subjects'.includes(q)) {
      parts.push(`
        <button type="button" class="hub-dd-option${state.subjectFilter === 'All' ? ' active' : ''}" data-filter-type="all">
          <span>All subjects</span>
          <span class="hub-dd-check" aria-hidden="true">✓</span>
        </button>
      `);
    }

    if (matchedClasses.length > 0) {
      parts.push(`<div class="hub-dd-group-label">Subjects</div>`);
      for (const cls of matchedClasses) {
        const isActive = state.subjectFilter.toLowerCase() === cls.toLowerCase();
        parts.push(`
          <button type="button" class="hub-dd-option${isActive ? ' active' : ''}" data-filter-type="subject" data-subject="${escapeHtml(cls)}">
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(cls)}</span>
            <span class="hub-dd-check" aria-hidden="true">✓</span>
          </button>
        `);
      }
    }

    if (parts.length === 0) {
      parts.push(`<div class="hub-dd-empty">No subjects match "${escapeHtml(hubFilterSearchInput.value.trim())}".</div>`);
    }
    hubFilterOptions.innerHTML = parts.join('');
  }

  function initDropdownsAndFilters() {
    renderFilterOptions();

    if (hubFilterTrigger && hubFilterDropdown) {
      hubFilterTrigger.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = !hubFilterDropdown.classList.contains('open');
        closeAllDropdowns();
        if (willOpen) {
          hubFilterDropdown.classList.add('open');
          hubFilterTrigger.setAttribute('aria-expanded', 'true');
          renderFilterOptions();
          if (hubFilterSearchInput) setTimeout(() => hubFilterSearchInput.focus(), 20);
        }
      });
    }

    if (hubFilterSearchInput) {
      hubFilterSearchInput.addEventListener('click', (e) => e.stopPropagation());
      hubFilterSearchInput.addEventListener('input', renderFilterOptions);
    }

    if (hubFilterOptions) {
      hubFilterOptions.addEventListener('click', (e) => {
        const btn = e.target.closest('.hub-dd-option');
        if (!btn) return;
        const type = btn.getAttribute('data-filter-type');
        closeAllDropdowns();
        if (type === 'all') {
          state.subjectFilter = 'All';
          if (hubFilterLabel) hubFilterLabel.textContent = 'All subjects';
          renderFilterOptions();
          loadHubData();
        } else if (type === 'subject') {
          const sub = btn.getAttribute('data-subject') || 'All';
          state.subjectFilter = sub;
          if (hubFilterLabel) hubFilterLabel.textContent = sub;
          renderFilterOptions();
          loadHubData();
        } else if (type === 'space') {
          const code = btn.getAttribute('data-space-code');
          if (code) enterSpace(code);
        }
      });
    }


    if (hubSortTrigger && hubSortDropdown) {
      hubSortTrigger.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = !hubSortDropdown.classList.contains('open');
        closeAllDropdowns();
        if (willOpen) {
          hubSortDropdown.classList.add('open');
          hubSortTrigger.setAttribute('aria-expanded', 'true');
        }
      });
    }

    if (hubSortOptions) {
      hubSortOptions.addEventListener('click', (e) => {
        const btn = e.target.closest('.hub-dd-option');
        if (!btn) return;
        const nextSort = btn.getAttribute('data-sort') || 'date_desc';
        const label = btn.getAttribute('data-label') || 'Date (Newest)';
        state.sort = nextSort;
        if (hubSortLabel) hubSortLabel.textContent = label;
        hubSortOptions.querySelectorAll('.hub-dd-option').forEach(opt => {
          opt.classList.toggle('active', opt === btn);
        });
        closeAllDropdowns();
        loadHubData();
      });
    }

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.hub-dropdown')) {
        closeAllDropdowns();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeAllDropdowns();
    });
  }

  function openModal(el) {
    if (el === hubRequestModal || el === hubPublishModal) renderPostingTo();
    if (el) el.classList.add('active');
  }

  function closeModal(el) {
    if (el) el.classList.remove('active');
  }

  function wireModalClose(modalEl, closeBtnId, onClose) {
    const doClose = () => {
      if (typeof onClose === 'function') onClose(modalEl);
      else closeModal(modalEl);
    };
    const closeBtn = closeBtnId ? document.getElementById(closeBtnId) : null;
    if (closeBtn) closeBtn.addEventListener('click', doClose);
    if (modalEl) {
      modalEl.addEventListener('click', (e) => {
        if (e.target === modalEl) doClose();
      });
    }
  }

  async function releaseRequestClaim(requestId, useKeepalive = false) {
    if (!requestId) return;
    try {
      await fetch(`${API_BASE}/api/hub/requests/${encodeURIComponent(requestId)}/unclaim`, {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: '{}',
        keepalive: Boolean(useKeepalive)
      });
    } catch (_) {}
  }

  async function cancelPublishModal() {
    const claimedReqId = (pubRequestIdInput && pubRequestIdInput.value ? pubRequestIdInput.value : '').trim();
    if (state.activeUploadAbortController) {
      state.activeUploadCancelled = true;
      try { state.activeUploadAbortController.abort(); } catch (_) {}
      state.activeUploadAbortController = null;
    }

    closeModal(hubPublishModal);
    if (pubRequestIdInput) pubRequestIdInput.value = '';
    if (pubFulfillBanner) pubFulfillBanner.style.display = 'none';
    if (hubPublishForm) hubPublishForm.reset();
    if (pubAnonymousCheck) pubAnonymousCheck.checked = true;
    if (pubAuthorNameWrap) pubAuthorNameWrap.style.display = 'none';
    if (pubHealthList) pubHealthList.innerHTML = '';
    state.preparedUploadFiles = [];

    const btn = $('#btnSubmitPublishPack');
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Check & Share';
    }

    if (claimedReqId) {
      await releaseRequestClaim(claimedReqId, false);
      showToast('Upload cancelled — request released back to open.');
      loadHubData();
    }
  }

  wireModalClose(hubRequestModal, 'hubRequestModalClose');
  wireModalClose(hubPublishModal, 'hubPublishModalClose', () => { cancelPublishModal(); });
  wireModalClose(hubRemixModal, 'hubRemixModalClose');
  wireModalClose(hubPreviewModal, 'hubPreviewClose');
  wireModalClose(downloadModal, 'hubDlClose');

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && hubPublishModal && hubPublishModal.classList.contains('active')) {
      cancelPublishModal();
    }
  });

  window.addEventListener('pagehide', () => {
    const claimedReqId = (pubRequestIdInput && pubRequestIdInput.value ? pubRequestIdInput.value : '').trim();
    if (claimedReqId && hubPublishModal && hubPublishModal.classList.contains('active')) {
      releaseRequestClaim(claimedReqId, true);
    }
  });

  function updateHubAuthHeader(email) {
    const tok = getStoredToken();
    const loggedOut = $('#authLoggedOut');
    const loggedIn = $('#authLoggedIn');
    const navUserEmail = $('#navUserEmail');
    const dropdownUserEmail = $('#dropdownUserEmail');
    if (tok) {
      document.documentElement.classList.add('has-cached-auth');
      if (loggedOut) loggedOut.style.display = 'none';
      if (loggedIn) loggedIn.style.display = 'flex';
      const display = email || currentUserEmail || 'Account';
      if (navUserEmail) navUserEmail.textContent = display;
      if (dropdownUserEmail) dropdownUserEmail.textContent = display;
    } else {
      document.documentElement.classList.remove('has-cached-auth');
      if (loggedOut) loggedOut.style.display = 'flex';
      if (loggedIn) loggedIn.style.display = 'none';
    }
  }

  async function checkHubAuth() {
    const tok = getStoredToken();
    updateHubAuthHeader(currentUserEmail);
    if (!tok) return;
    try {
      const res = await fetch(`${API_BASE}/api/me`, { headers: { Authorization: `Bearer ${tok}` } });
      if (res.status === 401 || res.status === 403) {
        if (window.LabAuthStorage) window.LabAuthStorage.clearSession();
        currentUserEmail = '';
        updateHubAuthHeader('');
      } else if (res.ok) {
        const d = await readJsonSafe(res);
        if (d.user && d.user.email) {
          currentUserEmail = d.user.email;
          if (window.LabAuthStorage) window.LabAuthStorage.setSession(tok, d.user.email);
          updateHubAuthHeader(d.user.email);
        }
      }
    } catch (_) {}
  }

  function openHubAuthModal(mode = 'login', customMsg = '', onAuthed = null) {
    hubAuthMode = mode === 'register' ? 'register' : 'login';
    if (typeof onAuthed === 'function') pendingAfterAuth = onAuthed;
    hubAuthError.style.display = 'none';
    const rememberChk = $('#hubAuthRememberCheck');
    if (rememberChk) rememberChk.checked = false;
    hubAuthTitle.textContent = hubAuthMode === 'login' ? 'Log In to Join a Class' : 'Create a Free Account';
    hubAuthSubtitle.textContent = customMsg || 'Log in once and your classes stay saved under My Classes — no need to re-enter codes.';
    hubAuthSubmitBtn.textContent = hubAuthMode === 'login' ? 'Log In & Continue' : 'Sign Up & Continue';
    hubAuthSwitchText.textContent = hubAuthMode === 'login' ? 'New to LabDrop?' : 'Already have an account?';
    hubAuthToggleBtn.textContent = hubAuthMode === 'login' ? 'Create Account' : 'Log In';
    openModal(hubAuthModal);
  }

  function cancelHubAuthModal() {
    closeModal(hubAuthModal);
    const hadPending = Boolean(pendingAfterAuth);
    pendingAfterAuth = null;
    if (hadPending && state.spaceCode !== 'PUBLIC' && !getStoredToken()) {
      enterSpace('PUBLIC', false);
    }
  }
  if ($('#hubAuthClose')) $('#hubAuthClose').addEventListener('click', cancelHubAuthModal);
  if (hubAuthModal) {
    hubAuthModal.addEventListener('click', (e) => { if (e.target === hubAuthModal) cancelHubAuthModal(); });
  }
  if (hubAuthToggleBtn) {
    hubAuthToggleBtn.addEventListener('click', () => {
      openHubAuthModal(hubAuthMode === 'login' ? 'register' : 'login', hubAuthSubtitle.textContent, pendingAfterAuth);
    });
  }
  if ($('#navLoginBtn')) {
    $('#navLoginBtn').addEventListener('click', () => {
      pendingAfterAuth = () => refreshAfterAuth();
      openHubAuthModal('login', 'Log in to see your classes.');
    });
  }
  if ($('#navSignupBtn')) {
    $('#navSignupBtn').addEventListener('click', () => {
      pendingAfterAuth = () => refreshAfterAuth();
      openHubAuthModal('register', 'Create an account to join classes.');
    });
  }
  if ($('#navLogoutBtn')) {
    $('#navLogoutBtn').addEventListener('click', () => {
      if (window.LabAuthStorage) window.LabAuthStorage.clearSession();
      else {
        localStorage.removeItem('labdrop_token');
        sessionStorage.removeItem('labdrop_token');
      }
      currentUserEmail = '';
      state.spacePin = '';
      updateHubAuthHeader('');
      showToast('Logged out.');
      if (state.spaceCode !== 'PUBLIC') enterSpace('PUBLIC', false);
      else refreshAfterAuth();
    });
  }
  if ($('#hubForgotPwdBtn')) {
    $('#hubForgotPwdBtn').addEventListener('click', () => {
      if (window.LabPasswordReset) {
        window.LabPasswordReset.open({
          apiBase: API_BASE,
          initialEmail: hubAuthEmail.value.trim(),
          onSuccess: (em) => { hubAuthEmail.value = em || hubAuthEmail.value; }
        });
      }
    });
  }
  if (hubAuthForm) {
    hubAuthForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      hubAuthSubmitBtn.disabled = true;
      hubAuthError.style.display = 'none';
      const endpoint = hubAuthMode === 'login' ? '/api/login' : '/api/register';
      const rememberChk = $('#hubAuthRememberCheck');
      const rememberDevice = IS_ANDROID_APP || Boolean(rememberChk && rememberChk.checked);
      try {
        const res = await fetch(`${API_BASE}${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: hubAuthEmail.value.trim(), password: hubAuthPassword.value, rememberDevice })
        });
        const data = await readJsonSafe(res);
        if (!res.ok || !data.token) throw new Error(data.error || 'Authentication failed.');
        currentUserEmail = (data.user && data.user.email) || hubAuthEmail.value.trim();
        if (window.LabAuthStorage) {
          window.LabAuthStorage.setSession(data.token, currentUserEmail, rememberDevice);
        } else {
          sessionStorage.setItem('labdrop_token', data.token);
          if (rememberDevice) {
            localStorage.setItem('labdrop_remember_device', '1');
            localStorage.setItem('labdrop_token', data.token);
          } else {
            localStorage.removeItem('labdrop_remember_device');
            localStorage.removeItem('labdrop_token');
          }
        }
        updateHubAuthHeader(currentUserEmail);
        closeModal(hubAuthModal);
        showToast('Signed in!');
        const cb = pendingAfterAuth;
        pendingAfterAuth = null;
        if (typeof cb === 'function') await cb();
        else await refreshAfterAuth();
      } catch (err) {
        hubAuthError.textContent = err.message;
        hubAuthError.style.display = 'block';
      } finally {
        hubAuthSubmitBtn.disabled = false;
      }
    });
  }

  // ---- Client-side Pre-Publish Health Check & WebP Compression ----
  function compressImageToWebp(file) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onerror = () => resolve({ file, compressedFrom: null });
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => resolve({ file, compressedFrom: null });
        img.onload = () => {
          const maxDim = 1600;
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (!w || !h) return resolve({ file, compressedFrom: null });
          if (w > maxDim || h > maxDim) {
            const ratio = Math.min(maxDim / w, maxDim / h);
            w = Math.round(w * ratio);
            h = Math.round(h * ratio);
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve({ file, compressedFrom: null });
          ctx.drawImage(img, 0, 0, w, h);
          canvas.toBlob((blob) => {
            if (!blob || blob.size >= file.size) {
              return resolve({ file, compressedFrom: null });
            }
            const base = file.name.replace(/\.[^.]+$/, '');
            const webpFile = new File([blob], `${base}.webp`, { type: 'image/webp' });
            resolve({ file: webpFile, compressedFrom: file.size });
          }, 'image/webp', 0.84);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function quickClientInspectAndOptimize(rawFiles) {
    const out = [];
    for (const raw of rawFiles) {
      if (!raw || raw.size === 0) {
        out.push({ file: raw, name: raw ? raw.name : 'file', ok: false, note: '0-byte empty file blocked' });
        continue;
      }
      const ext = (raw.name.split('.').pop() || '').toLowerCase();
      if (['png', 'jpg', 'jpeg'].includes(ext) && raw.size > 220 * 1024) {
        const compressed = await compressImageToWebp(raw);
        if (compressed.compressedFrom) {
          out.push({
            file: compressed.file,
            name: compressed.file.name,
            ok: true,
            note: `Compressed to WebP (${formatBytes(compressed.compressedFrom)} -> ${formatBytes(compressed.file.size)})`,
            snippet: ''
          });
          continue;
        }
      }

      let snippet = '';
      let textContent = '';
      if (CODE_EXTS.has(ext) && raw.size < 256 * 1024) {
        try {
          textContent = await raw.text();
          snippet = textContent.slice(0, 3000).trim();
          if (!snippet) {
            out.push({ file: raw, name: raw.name, ok: false, note: 'Blank whitespace-only file blocked' });
            continue;
          }
        } catch (_) {}
      }
      out.push({
        file: raw,
        name: raw.name,
        ok: true,
        note: textContent ? 'Syntax check pending...' : `Healthy (${formatBytes(raw.size)})`,
        snippet,
        textContent
      });
    }
    return out;
  }

  if (pubFileInput) {
    pubFileInput.addEventListener('change', async () => {
      const files = Array.from(pubFileInput.files || []);
      if (files.length === 0) {
        state.preparedUploadFiles = [];
        if (pubHealthList) pubHealthList.innerHTML = '';
        return;
      }
      if (pubHealthList) pubHealthList.innerHTML = '<div style="font-size:0.82rem;color:#6B7280;">Running Health Shield &amp; optimizing images...</div>';

      const checked = await quickClientInspectAndOptimize(files);
      const codeItems = checked.filter(item => item.ok && item.textContent);
      if (codeItems.length > 0) {
        try {
          const inspRes = await fetch(`${API_BASE}/api/hub/inspect`, {
            method: 'POST',
            headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({
              files: codeItems.map(c => ({ name: c.name, content: c.textContent }))
            })
          });
          if (inspRes.ok) {
            const inspData = await readJsonSafe(inspRes);
            const byName = new Map((inspData.results || []).map(r => [r.name, r]));
            for (const item of codeItems) {
              const r = byName.get(item.name);
              if (r) {
                item.ok = Boolean(r.ok);
                item.note = r.healthReason || (item.ok ? 'Syntax check passed' : 'Syntax error detected');
              }
            }
          }
        } catch (_) {}
      }
      state.preparedUploadFiles = checked;
      if (pubHealthList) {
        pubHealthList.innerHTML = checked.map(item => `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:0.8rem;padding:6px 10px;border-radius:6px;background:${item.ok ? '#ECFDF5' : '#FEF2F2'};color:${item.ok ? '#065F46' : '#991B1B'};border:1px solid ${item.ok ? '#A7F3D0' : '#FECACA'};">
            <span style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:42%;">${escapeHtml(item.name)}</span>
            <span style="text-align:right;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(item.note)}</span>
          </div>
        `).join('');
      }

      const validItems = checked.filter(i => i.ok);
      const curSubVal = (pubSubjectInput ? pubSubjectInput.value : '').trim();
      const isAutoSubject = !curSubVal || curSubVal.toLowerCase() === 'auto';
      if (validItems.length > 0 && (!pubTitleInput.value.trim() || isAutoSubject)) {
        try {
          const res = await fetch(`${API_BASE}/api/hub/classify`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              title: pubTitleInput.value.trim(),
              files: validItems.map(v => ({ originalName: v.name, textSnippet: v.snippet }))
            })
          });
          if (res.ok) {
            const cls = await readJsonSafe(res);
            if (isAutoSubject && cls.subject && pubSubjectInput) {
              pubSubjectInput.value = cls.subject;
            }
            if (!pubExpInput.value.trim() && cls.experimentLabel) {
              pubExpInput.value = cls.experimentLabel;
            }
            if (!pubTitleInput.value.trim() && cls.suggestedTitle) {
              pubTitleInput.value = cls.suggestedTitle;
            }
          }
        } catch (_) {}
      }
    });
  }

  if (pubAnonymousCheck && pubAuthorNameWrap) {
    pubAnonymousCheck.addEventListener('change', () => {
      pubAuthorNameWrap.style.display = pubAnonymousCheck.checked ? 'none' : 'block';
    });
  }

  // ---- Load Space / Public Data & Subscribe SSE ----
  function connectHubSse() {
    if (state.eventSource) {
      state.eventSource.close();
      state.eventSource = null;
    }
    const qs = new URLSearchParams({ spaceCode: state.spaceCode });
    if (state.spaceCode !== 'PUBLIC' && state.spacePin) qs.append('pin', state.spacePin);
    const tok = getStoredToken();
    if (state.spaceCode !== 'PUBLIC' && tok) qs.append('token', tok);

    const es = new EventSource(`${API_BASE}/api/hub/events?${qs.toString()}`);
    ['request_created', 'request_updated', 'request_claimed', 'pack_published', 'pack_voted', 'pack_quarantined']
      .forEach((evt) => {
        es.addEventListener(evt, () => loadHubData());
      });
    es.addEventListener('request_fulfilled', () => {
      loadHubData();
      if (window.LabNotify && typeof window.LabNotify.checkNotifications === 'function') {
        setTimeout(() => window.LabNotify.checkNotifications({ force: true }), 180);
      }
    });
    state.eventSource = es;
  }

  async function enterSpace(code, promptPinIfNeeded = true) {
    const prevCode = state.spaceCode;
    const nextCode = String(code || 'PUBLIC').trim().toUpperCase() || 'PUBLIC';
    if (nextCode !== prevCode) {
      state.spacePin = '';
      state.subjectFilter = 'All';
      if (hubFilterLabel) hubFilterLabel.textContent = 'All subjects';
    }
    state.spaceCode = nextCode;
    if (state.spaceCode === 'PUBLIC') {
      state.spacePin = '';
      state.spaceMeta = null;
      renderBoardContext();
      await loadHubData();
      connectHubSse();
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/api/hub/spaces/${encodeURIComponent(state.spaceCode)}`, { headers: getAuthHeaders() });
      if (res.status === 401 || res.status === 403) {
        const errBody = await readJsonSafe(res);
        if (errBody.requireAuth) {
          openHubAuthModal(
            'login',
            `Log in or sign up to join private class "${state.spaceCode}". Your joined classes stay saved in My Classes.`,
            () => enterSpace(state.spaceCode, true)
          );
          return;
        }
        if (!promptPinIfNeeded) return;
        const entered = window.LabDialog
          ? await window.LabDialog.prompt(`This class is PIN-protected. Enter the PIN (ask whoever created it):`, '')
          : window.prompt(`Enter PIN for Class Space "${state.spaceCode}":`);
        if (entered === null) return enterSpace('PUBLIC', false);
        state.spacePin = entered.trim();
        const joinRes = await fetch(`${API_BASE}/api/hub/spaces/${encodeURIComponent(state.spaceCode)}/join`, {
          method: 'POST',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ pin: state.spacePin })
        });
        if (!joinRes.ok) {
          const jErr = await readJsonSafe(joinRes);
          showToast(jErr.error || 'Incorrect Class PIN.');
          state.spacePin = '';
          return enterSpace('PUBLIC', false);
        }
        return enterSpace(state.spaceCode, false);
      }
      if (!res.ok) {
        const err = await readJsonSafe(res);
        showToast(err.error || 'Class Space not found');
        return enterSpace('PUBLIC', false);
      }
      const data = await readJsonSafe(res);
      if (!data.space) {
        showToast(data.error || 'Class Space unavailable');
        return enterSpace('PUBLIC', false);
      }
      state.spaceMeta = data.space;
      // Opening a private class (e.g. from an invite link) joins it — refresh the tab list.
      if (isPrivateMeta(data.space) && !state.myClasses.some(c => c.spaceCode === data.space.spaceCode)) {
        loadMyClasses();
      }
      renderBoardContext();
      await loadHubData();
      connectHubSse();
    } catch (err) {
      showToast('Failed to open Space.');
    }
  }

  // ---- Board context: tabs (Everyone + your classes), "Visible to" bar, invite link ----
  const PUBLIC_ORIGIN = (window.LABDROP_CONFIG && window.LABDROP_CONFIG.onlineApiBase) ||
    (IS_ANDROID_APP ? 'https://labdrop.online' : window.location.origin);

  function isPrivateMeta(meta) {
    return Boolean(meta && meta.visibility && meta.visibility !== 'public');
  }

  function inviteLinkFor(code) {
    return `${PUBLIC_ORIGIN}/space/${encodeURIComponent(code)}`;
  }

  function currentBoardLabel() {
    if (state.spaceCode === 'PUBLIC') return 'Everyone';
    return (state.spaceMeta && state.spaceMeta.name) || state.spaceCode;
  }

  function renderBoardTabs() {
    if (!hubBoardTabs) return;
    // Joined classes are not listed here; they live on the My classes page.
    const hasNew = state.myClasses.some(c => c.spaceCode !== state.spaceCode && (c.newCount || 0) > 0);
    hubBoardTabs.innerHTML = `
      <button type="button" class="hub-board-tab${state.spaceCode === 'PUBLIC' ? ' active' : ''}" data-board="PUBLIC" role="tab" aria-selected="${state.spaceCode === 'PUBLIC'}">
        ${hubIconSvg('globe', 14)}<span>Everyone</span>
      </button>
      <a href="/my-classes.html" class="hub-board-tab hub-board-tab--add"${hasNew ? ' title="New posts in your classes"' : ''}>
        ${hubIconSvg('lock', 14)}<span>My classes</span>${hasNew ? '<i class="hub-new-dot" aria-label="New posts"></i>' : ''}
      </a>`;
  }

  // ---- Alerts bell: public board = "new requests" alerts; class board = everything in that class ----
  function alertsOnForBoard() {
    if (state.spaceCode === 'PUBLIC') return state.notifyPrefs.publicRequests !== false;
    return !(state.notifyPrefs.mutedSpaces || []).includes(state.spaceCode);
  }

  function devicePermissionGranted() {
    if (window.AndroidBridge && typeof window.AndroidBridge.hasNotificationPermission === 'function') {
      try { return Boolean(window.AndroidBridge.hasNotificationPermission()); } catch (_) { return false; }
    }
    return typeof Notification !== 'undefined' && Notification.permission === 'granted';
  }

  function alertsButtonHtml() {
    const on = alertsOnForBoard() && devicePermissionGranted();
    const what = state.spaceCode === 'PUBLIC' ? 'new requests' : 'new files & requests';
    return `
      <button type="button" class="hub-alert-toggle${on ? ' is-on' : ''}" id="hubAlertToggle" aria-pressed="${on}"
        title="${on ? `You'll be notified about ${what}. Tap to turn off.` : `Get notified about ${what}.`}">
        ${hubIconSvg(on ? 'bell' : 'bellOff', 14)}<span>${on ? 'Alerts on' : 'Alerts off'}</span>
      </button>`;
  }

  function wireAlertsButton() {
    const btn = $('#hubAlertToggle');
    if (btn) btn.addEventListener('click', toggleBoardAlerts);
  }

  async function loadNotifyPrefs() {
    try {
      const res = await fetch(`${API_BASE}/api/hub/notify-prefs`, { headers: getAuthHeaders() });
      if (!res.ok) return;
      const data = await readJsonSafe(res);
      if (data && !data._nonJson) {
        state.notifyPrefs = {
          publicRequests: data.publicRequests !== false,
          mutedSpaces: Array.isArray(data.mutedSpaces) ? data.mutedSpaces : []
        };
        renderAudienceBar();
      }
    } catch (_) {}
  }

  async function toggleBoardAlerts() {
    const wasOn = alertsOnForBoard() && devicePermissionGranted();
    const turnOn = !wasOn;
    if (turnOn && !devicePermissionGranted() && window.LabNotify) {
      const perm = await window.LabNotify.requestPermissionAndSubscribe();
      if (perm.permission === 'denied') {
        showToast('Notifications are off. Turn them on to get alerts.');
        return;
      }
    }
    const body = state.spaceCode === 'PUBLIC'
      ? { publicRequests: turnOn }
      : { spaceCode: state.spaceCode, muted: !turnOn };
    try {
      const res = await fetch(`${API_BASE}/api/hub/notify-prefs`, {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(body)
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'Could not change alerts.');
      state.notifyPrefs = { publicRequests: data.publicRequests !== false, mutedSpaces: data.mutedSpaces || [] };
      renderAudienceBar();
      const where = state.spaceCode === 'PUBLIC' ? 'new requests on Lab Hub' : `new files & requests in ${currentBoardLabel()}`;
      showToast(turnOn ? `Alerts on: you'll be notified about ${where}.` : `Alerts off for ${where}.`);
    } catch (err) {
      showToast(err.message);
    }
  }

  function renderAudienceBar() {
    if (!hubAudienceBar) return;
    const meta = state.spaceMeta;
    if (state.spaceCode === 'PUBLIC' || !meta) {
      hubAudienceBar.innerHTML = '';
      hubAudienceBar.style.display = 'none';
      if (hubHeroAlerts) hubHeroAlerts.innerHTML = alertsButtonHtml();
      wireAlertsButton();
      return;
    }
    // Title row keeps only the board name and its buttons (Invite for classes, Alerts for private ones).
    const priv = isPrivateMeta(meta);
    hubAudienceBar.innerHTML = '';
    hubAudienceBar.style.display = 'none';
    if (hubHeroAlerts) {
      hubHeroAlerts.innerHTML = `
        <button type="button" class="btn btn--primary btn--sm hub-audience__invite" id="hubInviteBtn">
          ${hubIconSvg('share', 14)}<span>Invite</span>
        </button>
        ${priv ? alertsButtonHtml() : ''}`;
    }
    if (priv) wireAlertsButton();
    const inviteBtn = $('#hubInviteBtn');
    if (inviteBtn) inviteBtn.addEventListener('click', () => shareInvite(meta));
  }

  async function shareInvite(meta) {
    const link = inviteLinkFor(meta.spaceCode);
    const text = `Join "${meta.name}" on LabDrop to get our lab files`;
    // Android app: native share sheet (WhatsApp, Telegram, ...). WebView has no navigator.share.
    if (window.AndroidBridge && typeof window.AndroidBridge.shareText === 'function') {
      window.AndroidBridge.shareText(`Invite to ${meta.name}`, text, link);
      return;
    }
    if (navigator.share) {
      try { await navigator.share({ title: meta.name, text, url: link }); return; } catch (err) {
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

  function renderPostingTo() {
    const priv = state.spaceCode !== 'PUBLIC' && isPrivateMeta(state.spaceMeta);
    const html = `${priv ? hubIconSvg('lock', 13) : hubIconSvg('globe', 13)}<span>Posting to <strong>${escapeHtml(currentBoardLabel())}</strong>${priv ? ' (members only)' : ''}</span>`;
    document.querySelectorAll('[data-posting-to]').forEach(el => {
      el.className = `hub-posting-to${priv ? ' hub-posting-to--private' : ''}`;
      el.innerHTML = html;
    });
  }

  function syncBoardUrl() {
    try {
      const url = new URL(window.location.href);
      if (state.spaceCode === 'PUBLIC') url.searchParams.delete('space');
      else url.searchParams.set('space', state.spaceCode);
      if (/^\/space\//i.test(url.pathname)) url.pathname = '/community.html';
      if (!state.pendingHashTarget) url.hash = '';
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    } catch (_) {}
  }

  function renderBoardContext() {
    if (hubActiveHeading) hubActiveHeading.textContent = state.spaceCode === 'PUBLIC' ? 'Public Lab Shelf' : currentBoardLabel();
    renderBoardTabs();
    renderAudienceBar();
    renderPostingTo();
    syncBoardUrl();
  }

  async function loadMyClasses() {
    if (!getStoredToken()) {
      state.myClasses = [];
      renderBoardTabs();
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/api/hub/my-classes`, { headers: getAuthHeaders() });
      if (!res.ok) return;
      const data = await readJsonSafe(res);
      state.myClasses = Array.isArray(data.classes) ? data.classes : [];
      renderBoardTabs();
    } catch (_) {}
  }

  // After login/logout: refresh what depends on the account (class dot, alert settings).
  async function refreshAfterAuth() {
    await Promise.all([loadMyClasses(), loadNotifyPrefs()]);
  }

  async function loadHubData() {
    try {
      const qs = new URLSearchParams({
        spaceCode: state.spaceCode,
        subject: state.subjectFilter,
        q: state.searchQuery,
        sort: state.sort
      });
      if (state.spaceCode !== 'PUBLIC' && state.spacePin) qs.append('pin', state.spacePin);

      const [reqRes, packRes] = await Promise.all([
        fetch(`${API_BASE}/api/hub/requests?${qs.toString()}`, { headers: getAuthHeaders() }),
        fetch(`${API_BASE}/api/hub/packs?${qs.toString()}`, { headers: getAuthHeaders() })
      ]);

      const discovered = [];
      if (reqRes.ok) {
        const rData = await readJsonSafe(reqRes);
        state.requests = rData.requests || [];
        if (Array.isArray(rData.availableSubjects)) discovered.push(...rData.availableSubjects);
      } else {
        state.requests = [];
      }
      if (packRes.ok) {
        const pData = await readJsonSafe(packRes);
        state.packs = pData.packs || [];
        state.quarantined = pData.quarantined || [];
        if (Array.isArray(pData.availableSubjects)) discovered.push(...pData.availableSubjects);
      } else {
        state.packs = [];
        state.quarantined = [];
      }
      if (!reqRes.ok && !packRes.ok) {
        renderBoardFeed();
        if (hubUnifiedEmpty) {
          hubUnifiedEmpty.style.display = 'block';
          const status = reqRes.status || packRes.status || 0;
          hubUnifiedEmpty.innerHTML = `
            <div style="font-weight:600;color:#111827;margin-bottom:6px;">Unable to load Lab Hub right now${status ? ` (HTTP ${status})` : ''}</div>
            <div style="font-size:0.84rem;color:#4B5563;margin-bottom:12px;">Check your internet connection and try refreshing.</div>
            <button type="button" id="hubRetryLoadBtn" class="btn btn--primary btn--sm">Retry</button>
          `;
          const retryBtn = $('#hubRetryLoadBtn');
          if (retryBtn) {
            retryBtn.addEventListener('click', () => {
              loadHubData();
              connectHubSse();
            });
          }
        }
        return;
      }
      if (discovered.length > 0) mergeAvailableClasses(discovered);
      renderBoardFeed();
      focusHashTarget();
    } catch (err) {
      showToast('Could not refresh Hub data.');
    }
  }

  function focusHashTarget() {
    const id = state.pendingHashTarget;
    if (!id || !/^(reqCard|packCard)_[\w-]+$/.test(id)) return;
    let el = document.getElementById(id);
    if (!el && id.startsWith('packCard_')) {
      el = hubRequestsContainer.querySelector(`[data-pack="${CSS.escape(id.slice(9))}"]`);
    }
    if (!el) return;
    state.pendingHashTarget = '';
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('hub-card--flash');
    setTimeout(() => el.classList.remove('hub-card--flash'), 2600);
  }

  function packZipUrl(packId, title) {
    const pinQs = (state.spaceCode !== 'PUBLIC' && state.spacePin) ? `&pin=${encodeURIComponent(state.spacePin)}` : '';
    const tok = getStoredToken();
    const tokQs = (state.spaceCode !== 'PUBLIC' && tok) ? `&token=${encodeURIComponent(tok)}` : '';
    return `${API_BASE}/api/hub/download/${encodeURIComponent(packId)}/zip?name=${encodeURIComponent(title || 'LabDrop_Pack')}${pinQs}${tokQs}`;
  }

  function formatListDate(ts) {
    if (!ts) return '—';
    const d = new Date(ts);
    const sameYear = d.getFullYear() === new Date().getFullYear();
    return d.toLocaleDateString('en-IN', sameYear ? { day: '2-digit', month: 'short' } : { day: '2-digit', month: 'short', year: 'numeric' });
  }

  // One row per request, plus files shared without a request (so they stay reachable).
  function buildBoardRows() {
    const rows = state.requests.map(r => ({
      kind: 'request', id: r.id, title: r.title, notes: r.notes, subject: r.subject,
      exp: r.experimentLabel, status: r.status, waiting: r.waitingCount || 0,
      createdAt: r.createdAt, packId: r.status === 'FULFILLED' ? r.fulfilledPackId : '', req: r
    }));
    for (const p of state.packs) {
      if (p.requestId) continue;
      rows.push({
        kind: 'shared', id: p.id, title: p.title, notes: p.description || '', subject: p.subject,
        exp: p.experimentLabel, status: 'SHARED', waiting: null, createdAt: p.createdAt, packId: p.id,
        files: (p.files || []).length
      });
    }
    const byName = (a, b) => (a.title || '').localeCompare(b.title || '', undefined, { sensitivity: 'base' });
    if (state.sort === 'date_asc') rows.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    else if (state.sort === 'name_asc') rows.sort(byName);
    else if (state.sort === 'name_desc') rows.sort((a, b) => byName(b, a));
    else rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    return rows;
  }

  function boardRowHtml(row) {
    const STATUS = {
      OPEN: ['open', 'Open'],
      CLAIMED: ['claimed', 'Uploading'],
      FULFILLED: ['done', 'Available'],
      SHARED: ['done', 'Shared']
    };
    const [tone, label] = STATUS[row.status] || STATUS.OPEN;
    const icon = row.packId ? hubIconSvg('check', 18) : hubIconSvg('clock', 18);
    const reopened = row.kind === 'request' && row.req.reopenedFromBroken;
    const sub = reopened
      ? '<span class="hub-flist__notes hub-flist__notes--warn">Last upload was broken — upload a working one</span>'
      : (row.notes ? `<span class="hub-flist__notes">${escapeHtml(row.notes)}</span>` : '');

    let actions;
    if (row.packId) {
      const pack = state.packs.find(p => p.id === row.packId);
      const zipName = ((pack && pack.title) || row.title || 'LabDrop_Pack').replace(/\s+/g, '_') + '.zip';
      actions = `<button type="button" class="btn btn--primary btn--sm hub-zip-dl-btn" data-url="${escapeHtml(packZipUrl(row.packId, (pack && pack.title) || row.title))}" data-filename="${escapeHtml(zipName)}">Download</button>`;
    } else {
      actions = `
        <button type="button" class="btn btn--outline btn--sm hub-wait-btn" data-req-id="${escapeHtml(row.id)}" title="I need this too — notify me">+1</button>
        <button type="button" class="btn btn--primary btn--sm hub-claim-btn" data-req-id="${escapeHtml(row.id)}">${row.status === 'CLAIMED' ? 'Upload' : 'I Have It'}</button>`;
    }

    const rowId = row.kind === 'request' ? `reqCard_${row.id}` : `packCard_${row.id}`;
    return `
      <div class="hub-flist__row hub-flist__row--${tone}" id="${escapeHtml(rowId)}" role="row"${row.packId ? ` data-pack="${escapeHtml(row.packId)}"` : ''}>
        <div class="hub-flist__name" role="cell">
          <span class="hub-flist__icon">${icon}</span>
          <span class="hub-flist__name-text">
            <span class="hub-flist__title" title="${escapeHtml(row.title)}">${escapeHtml(row.title)}</span>
            ${sub}
          </span>
        </div>
        <span class="hub-flist__cell hub-flist__subject" role="cell">${escapeHtml(row.subject || 'General')}</span>
        <span class="hub-flist__cell hub-flist__exp" role="cell">${escapeHtml(row.exp || 'General')}</span>
        <span class="hub-flist__cell" role="cell"><span class="hub-flist__status hub-flist__status--${tone}">${label}</span></span>
        <span class="hub-flist__cell hub-flist__num" role="cell" title="People waiting">${row.waiting == null ? '—' : row.waiting}</span>
        <span class="hub-flist__cell hub-flist__date" role="cell">${formatListDate(row.createdAt)}</span>
        <div class="hub-flist__actions" role="cell">${actions}</div>
      </div>`;
  }

  function renderBoardFeed() {
    const rows = buildBoardRows();
    if (hubTotalBoardChip) hubTotalBoardChip.textContent = `${rows.length} item${rows.length === 1 ? '' : 's'}`;

    if (rows.length === 0) {
      hubRequestsContainer.innerHTML = '';
      if (hubRequestsPanel) hubRequestsPanel.style.display = 'none';
      if (hubUnifiedEmpty) {
        hubUnifiedEmpty.style.display = 'block';
        hubUnifiedEmpty.innerHTML = 'No requests here yet. Tap <strong>Ask for a Lab</strong> to post one.';
      }
      return;
    }
    if (hubUnifiedEmpty) hubUnifiedEmpty.style.display = 'none';
    if (hubRequestsPanel) hubRequestsPanel.style.display = 'block';

    hubRequestsContainer.innerHTML = `
      <div class="hub-flist__head" role="row">
        <span role="columnheader">Name</span>
        <span role="columnheader">Subject</span>
        <span role="columnheader">Experiment</span>
        <span role="columnheader">Status</span>
        <span role="columnheader" class="hub-flist__num">Waiting</span>
        <span role="columnheader">Date</span>
        <span role="columnheader" class="hub-flist__actions-head">Action</span>
      </div>
      ${rows.map(boardRowHtml).join('')}`;
  }

  // ---- Event Listeners: Spaces, Class Directory, Board Views, Requests, Voting, Preview, Remix, Download ----
  if (hubBoardTabs) {
    hubBoardTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-board]');
      if (!btn) return;
      const code = btn.getAttribute('data-board');
      if (code && code !== state.spaceCode) enterSpace(code, true);
    });
  }
  $('#inlineNewRequestBtn').addEventListener('click', () => openModal(hubRequestModal));

  function openPublishPackModal() {
    pubRequestIdInput.value = '';
    pubFulfillBanner.style.display = 'none';
    openModal(hubPublishModal);
  }
  if ($('#inlinePublishPackBtn')) {
    $('#inlinePublishPackBtn').addEventListener('click', openPublishPackModal);
  }

  hubCreateRequestForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#btnSubmitRequest');
    btn.disabled = true;
    const permPromise = window.LabNotify
      ? window.LabNotify.requestPermissionAndSubscribe()
      : Promise.resolve({ permission: 'unsupported' });
    const reqTitleText = $('#reqTitleInput').value.trim();
    try {
      const res = await fetch(`${API_BASE}/api/hub/requests`, {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          spaceCode: state.spaceCode,
          subject: (reqSubjectInput ? reqSubjectInput.value.trim() : '') || 'General',
          experimentLabel: $('#reqExpInput').value.trim(),
          title: reqTitleText,
          notes: $('#reqNotesInput').value.trim()
        })
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'Failed to post request');
      if (data.request && data.request.id && window.LabNotify) {
        window.LabNotify.markWatched(data.request.id);
      }
      const permRes = await permPromise.catch(() => ({ permission: 'default', pushSubscribed: false }));
      closeModal(hubRequestModal);
      hubCreateRequestForm.reset();
      if (permRes && permRes.permission === 'denied') {
        showToast('Request posted. Turn on notifications to get alerts.');
      } else {
        showToast("Request posted. We'll notify you when it's uploaded.");
      }
      await loadHubData();
    } catch (err) {
      showToast(err.message);
    } finally {
      btn.disabled = false;
    }
  });

  hubRequestsContainer.addEventListener('click', async (e) => {
    const waitBtn = e.target.closest('.hub-wait-btn');
    if (waitBtn) {
      const id = waitBtn.getAttribute('data-req-id');
      const reqObj = state.requests.find(r => r.id === id);
      const reqTitle = reqObj ? reqObj.title : 'this request';
      // Initiate browser/app notification permission prompt synchronously inside the click gesture
      const permPromise = window.LabNotify
        ? window.LabNotify.requestPermissionAndSubscribe()
        : Promise.resolve({ permission: 'unsupported' });

      const waitPromise = fetch(`${API_BASE}/api/hub/requests/${encodeURIComponent(id)}/wait`, {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' })
      });

      const [waitSettled, permSettled] = await Promise.allSettled([waitPromise, permPromise]);
      const res = waitSettled.status === 'fulfilled' ? waitSettled.value : null;
      const permResult = permSettled.status === 'fulfilled' ? permSettled.value : { permission: 'default' };

      if (res && res.ok) {
        if (window.LabNotify) window.LabNotify.markWatched(id);
        loadHubData();
        showToast(permResult.permission === 'denied'
          ? `You're waiting for "${reqTitle}". Turn on notifications to get alerts.`
          : `You're waiting for "${reqTitle}". We'll notify you when it's uploaded.`);
      } else {
        const data = res ? await readJsonSafe(res) : {};
        showToast((data && data.error) || 'Could not add your vote. Try again.');
      }
      return;
    }

    const claimBtn = e.target.closest('.hub-claim-btn');
    if (claimBtn) {
      const id = claimBtn.getAttribute('data-req-id');
      const reqObj = state.requests.find(r => r.id === id);
      const res = await fetch(`${API_BASE}/api/hub/requests/${encodeURIComponent(id)}/claim`, {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ anonymous: true })
      });
      const data = await readJsonSafe(res);
      if (!res.ok && res.status !== 409) {
        showToast(data.error || 'Could not claim request');
        return;
      }
      if (reqObj) {
        pubRequestIdInput.value = reqObj.id;
        pubFulfillBanner.textContent = `Fulfilling request: ${reqObj.subject} · ${reqObj.experimentLabel} — ${reqObj.title}`;
        pubFulfillBanner.style.display = 'block';
        pubSubjectInput.value = reqObj.subject || '';
        pubExpInput.value = reqObj.experimentLabel;
        pubTitleInput.value = reqObj.title;
      }
      openModal(hubPublishModal);
      loadHubData();
      return;
    }

    await handlePackActionsClick(e);
  });

  hubPublishForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const valid = (state.preparedUploadFiles || []).filter(item => item.ok && item.file);
    if (valid.length === 0) {
      showToast('Please select at least one valid, non-empty file.');
      return;
    }
    const btn = $('#btnSubmitPublishPack');
    btn.disabled = true;
    btn.textContent = 'Checking & sharing...';
    const ac = new AbortController();
    state.activeUploadAbortController = ac;
    state.activeUploadCancelled = false;

    try {
      const fd = new FormData();
      fd.append('spaceCode', state.spaceCode);
      fd.append('subject', (pubSubjectInput ? pubSubjectInput.value.trim() : '') || 'auto');
      fd.append('experimentLabel', pubExpInput.value.trim());
      fd.append('title', pubTitleInput.value.trim());
      fd.append('externalLink', $('#pubExternalLinkInput').value.trim());
      fd.append('anonymous', pubAnonymousCheck.checked ? 'true' : 'false');
      if (!pubAnonymousCheck.checked) {
        fd.append('authorName', $('#pubAuthorNameInput').value.trim());
      }
      if (pubRequestIdInput.value) {
        fd.append('requestId', pubRequestIdInput.value);
      }
      for (const item of valid) {
        fd.append('files', item.file, item.name);
      }

      const res = await fetch(`${API_BASE}/api/hub/packs`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: fd,
        signal: ac.signal
      });
      const data = await readJsonSafe(res);
      if (!res.ok) {
        if (res.status === 409) loadHubData();
        if (data.healthBlocked && pubHealthList && Array.isArray(data.corruptedFiles)) {
          pubHealthList.innerHTML = data.corruptedFiles.map(msg => `
            <div style="display:flex;align-items:center;gap:6px;font-size:0.8rem;padding:6px 10px;border-radius:6px;background:#FEF2F2;color:#991B1B;border:1px solid #FECACA;font-weight:600;">${hubIconSvg('x', 13)} <span>${escapeHtml(msg)}</span></div>
          `).join('');
        }
        throw new Error(data.error || 'Failed to publish pack');
      }

      closeModal(hubPublishModal);
      pubRequestIdInput.value = '';
      if (pubFulfillBanner) pubFulfillBanner.style.display = 'none';
      hubPublishForm.reset();
      pubAnonymousCheck.checked = true;
      pubAuthorNameWrap.style.display = 'none';
      pubHealthList.innerHTML = '';
      state.preparedUploadFiles = [];
      showToast(`Published into ${data.pack.subject} · ${data.pack.experimentLabel}!`);
      await loadHubData();
    } catch (err) {
      if (!state.activeUploadCancelled && (!err || err.name !== 'AbortError')) {
        showToast(err.message);
      }
    } finally {
      if (state.activeUploadAbortController === ac) {
        state.activeUploadAbortController = null;
      }
      btn.disabled = false;
      btn.textContent = 'Check & Share';
    }
  });

  async function handlePackActionsClick(e) {
    const voteBtn = e.target.closest('.hub-vote-btn');
    if (voteBtn) {
      const packId = voteBtn.getAttribute('data-pack-id');
      const rawVote = voteBtn.getAttribute('data-vote');
      const isAlreadyActive =
        (rawVote === 'worked' && voteBtn.classList.contains('active-worked')) ||
        (rawVote === 'broken' && voteBtn.classList.contains('active-broken'));
      const vote = isAlreadyActive ? 'none' : rawVote;
      let reason = '';
      if (vote === 'broken') {
        const picked = window.LabDialog
          ? await window.LabDialog.prompt('Why is this pack broken/wrong? (e.g. Wrong question, Syntax error, Missing output)', 'Fails execution / Wrong output')
          : window.prompt('Why is this pack broken/wrong?', 'Fails execution / Wrong output');
        if (picked === null) return;
        reason = picked;
      }
      const res = await fetch(`${API_BASE}/api/hub/packs/${encodeURIComponent(packId)}/vote`, {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ vote, reason })
      });
      const data = await readJsonSafe(res);
      if (res.ok) {
        if (!data.pack.myVote) {
          showToast('Vote removed!');
        } else {
          showToast(data.pack.status === 'QUARANTINED' ? 'Pack auto-quarantined due to broken reports!' : 'Vote saved!');
        }
        loadHubData();
      }
      return;
    }

    const previewBtn = e.target.closest('.hub-preview-btn');
    if (previewBtn) {
      const packId = previewBtn.getAttribute('data-pack-id');
      const fileId = previewBtn.getAttribute('data-file-id');
      const filename = previewBtn.getAttribute('data-filename');
      openInlinePreview(packId, fileId, filename);
      return;
    }

    const fileDlBtn = e.target.closest('.hub-file-dl-btn, .hub-zip-dl-btn');
    if (fileDlBtn) {
      openDownloadModal(
        { type: 'url', url: fileDlBtn.getAttribute('data-url'), filename: fileDlBtn.getAttribute('data-filename') },
        fileDlBtn
      );
      return;
    }

    const remixBtn = e.target.closest('.hub-remix-btn');
    if (remixBtn) {
      const packId = remixBtn.getAttribute('data-remix-pack-id');
      const pack = state.packs.find(p => p.id === packId) || state.quarantined.find(p => p.id === packId);
      if (!pack) return;
      state.currentRemixPack = pack;
      state.currentRemixedFiles = [];
      remixResultArea.style.display = 'none';
      openModal(hubRemixModal);
    }
  }


  async function openInlinePreview(packId, fileId, filename) {
    const ext = (filename || '').split('.').pop().toLowerCase();
    const pinQs = (state.spaceCode !== 'PUBLIC' && state.spacePin) ? `&pin=${encodeURIComponent(state.spacePin)}` : '';
    const tok = getStoredToken();
    const tokQs = (state.spaceCode !== 'PUBLIC' && tok) ? `&token=${encodeURIComponent(tok)}` : '';
    const inlineUrl = `${API_BASE}/api/hub/download/${encodeURIComponent(packId)}/${encodeURIComponent(fileId)}?inline=1${pinQs}${tokQs}`;
    hubPreviewTitle.textContent = filename;
    hubPreviewBody.innerHTML = '<div style="padding:20px;color:#6B7280;">Loading preview...</div>';
    openModal(hubPreviewModal);

    if (IMG_EXTS.has(ext)) {
      hubPreviewBody.innerHTML = `<img src="${escapeHtml(inlineUrl)}" alt="${escapeHtml(filename)}" style="max-width:100%;max-height:70vh;display:block;margin:0 auto;border-radius:8px;" />`;
    } else if (ext === 'pdf') {
      hubPreviewBody.innerHTML = `<iframe src="${escapeHtml(inlineUrl)}" style="width:100%;height:70vh;border:none;border-radius:8px;background:#fff;display:block;"></iframe>`;
    } else {
      try {
        const res = await fetch(inlineUrl, { headers: getAuthHeaders() });
        const text = await res.text();
        const pre = document.createElement('pre');
        pre.className = 'hub-code-box';
        pre.textContent = text;
        hubPreviewBody.innerHTML = '';
        hubPreviewBody.appendChild(pre);
      } catch (_) {
        hubPreviewBody.innerHTML = '<div style="color:#991B1B;">Could not load preview. Use Download instead.</div>';
      }
    }
  }

  // ---- Flagship: 1-Click Personalize & Remix Handlers ----
  if (btnRunRemix) {
    btnRunRemix.addEventListener('click', async () => {
      if (!state.currentRemixPack) return;
      btnRunRemix.disabled = true;
      btnRunRemix.textContent = 'Adapting with Gemini AI...';
      try {
        const res = await fetch(`${API_BASE}/api/hub/packs/${encodeURIComponent(state.currentRemixPack.id)}/remix`, {
          method: 'POST',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            studentName: $('#remixNameInput').value.trim(),
            rollNo: $('#remixRollInput').value.trim(),
            customContext: $('#remixContextInput').value.trim(),
            intensity: $('#remixIntensitySelect').value
          })
        });
        const data = await readJsonSafe(res);
        if (!res.ok) throw new Error(data.error || 'Remix failed');

        state.currentRemixedFiles = data.remixedFiles || [];
        state.activeRemixIdx = 0;
        renderRemixOutput();
        remixResultArea.style.display = 'flex';
        showToast('Personalized version ready!');
      } catch (err) {
        showToast(err.message);
      } finally {
        btnRunRemix.disabled = false;
        btnRunRemix.textContent = 'Generate Personalized Version';
      }
    });
  }

  function renderRemixOutput() {
    const files = state.currentRemixedFiles || [];
    if (files.length === 0) return;
    const current = files[state.activeRemixIdx] || files[0];
    remixFileTabs.innerHTML = files.map((f, idx) =>
      `<button type="button" class="hub-subject-pill${idx === state.activeRemixIdx ? ' active' : ''}" data-remix-idx="${idx}">${escapeHtml(f.name)}</button>`
    ).join('');
    remixCodePreview.textContent = current.remixedContent || '';
    const summaryText = (current.changesSummary || []).join(' · ');
    remixSummaryList.textContent = `${current.engineUsed || 'Remix Engine'}: ${summaryText}`;
  }

  remixFileTabs.addEventListener('click', (e) => {
    const tab = e.target.closest('[data-remix-idx]');
    if (!tab) return;
    state.activeRemixIdx = parseInt(tab.getAttribute('data-remix-idx'), 10) || 0;
    renderRemixOutput();
  });

  $('#btnRemixCopy').addEventListener('click', async () => {
    const cur = state.currentRemixedFiles[state.activeRemixIdx];
    if (!cur) return;
    try {
      await navigator.clipboard.writeText(cur.remixedContent);
      showToast(`Copied personalized ${cur.name}!`);
    } catch (_) {
      showToast('Copy not allowed here — use Save This File instead.');
    }
  });

  $('#btnRemixDownloadSingle').addEventListener('click', () => {
    const cur = state.currentRemixedFiles[state.activeRemixIdx];
    if (!cur) return;
    const blob = new Blob([cur.remixedContent], { type: 'text/plain;charset=utf-8' });
    openDownloadModal({ type: 'blob', blob, filename: cur.name }, $('#btnRemixDownloadSingle'));
  });

  $('#btnRemixDownloadZip').addEventListener('click', async () => {
    if (!state.currentRemixPack || !window.JSZip) return;
    const btn = $('#btnRemixDownloadZip');
    btn.disabled = true;
    try {
      const zip = new window.JSZip();
      const remixedMap = new Map(state.currentRemixedFiles.map(rf => [rf.name, rf.remixedContent]));
      for (const f of (state.currentRemixPack.files || [])) {
        if (remixedMap.has(f.originalName)) {
          zip.file(f.originalName, remixedMap.get(f.originalName));
        } else {
          const pinQs = (state.spaceCode !== 'PUBLIC' && state.spacePin) ? `&pin=${encodeURIComponent(state.spacePin)}` : '';
          const tok = getStoredToken();
          const tokQs = (state.spaceCode !== 'PUBLIC' && tok) ? `&token=${encodeURIComponent(tok)}` : '';
          const dlUrl = `${API_BASE}/api/hub/download/${encodeURIComponent(state.currentRemixPack.id)}/${encodeURIComponent(f.id)}${pinQs || tokQs ? '?' + (pinQs + tokQs).slice(1) : ''}`;
          const res = await fetch(dlUrl, { headers: getAuthHeaders() });
          if (res.ok) zip.file(f.originalName, await res.blob());
        }
      }
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const base = (state.currentRemixPack.title || 'LabDrop_Remixed').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
      openDownloadModal({ type: 'blob', blob: zipBlob, filename: `${base}_Remixed.zip` }, btn);
    } catch (err) {
      showToast('Could not build remixed ZIP.');
    } finally {
      btn.disabled = false;
    }
  });

  // ---- Direct vs Specific Location Download Modal (Consistent with Receiver UX) ----
  function canPickSaveLocation(source) {
    const appCanPick = source && source.type === 'url' && window.AndroidBridge &&
      typeof window.AndroidBridge.downloadAtLocation === 'function';
    return Boolean(appCanPick || typeof window.showSaveFilePicker === 'function');
  }

  // Where no folder picker exists, say so on the button instead of promising one
  function syncLocationButton(canPick) {
    const btn = $('#btnHubDlLocation');
    if (!btn) return;
    const title = btn.querySelector('.download-option-btn__title');
    const sub = btn.querySelector('.download-option-btn__sub');
    if (title) title.textContent = canPick ? 'Download at Specific Location' : 'Rename & Download';
    if (sub) sub.textContent = canPick ? 'Browse folders & choose exact save destination' : "Folder picking isn't available here";
  }

  function openDownloadModal(source, btnEl) {
    state.pendingDownload = { ...source, btnEl };
    if (hubDlFileLabel) {
      hubDlFileLabel.textContent = source.filename || 'LabDrop_File';
    }
    if (hubDlFallbackBox) hubDlFallbackBox.style.display = 'none';
    syncLocationButton(canPickSaveLocation(source));
    openModal(downloadModal);
  }

  function triggerBlobOrUrlDownload(urlOrBlob, filename) {
    let href = urlOrBlob;
    let revokeLater = false;
    if (urlOrBlob instanceof Blob) {
      href = URL.createObjectURL(urlOrBlob);
      revokeLater = true;
    }
    const a = document.createElement('a');
    a.href = href;
    a.setAttribute('download', filename || 'LabDrop_File');
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      if (a.parentNode) a.parentNode.removeChild(a);
      if (revokeLater) URL.revokeObjectURL(href);
    }, 1500);
    showToast(`Downloading ${filename || 'file'}...`);
  }

  // The Android app exposes its native downloader as window.AndroidBridge
  function getAppDownloadBridge(method) {
    const bridge = window.AndroidBridge;
    return bridge && typeof bridge[method] === 'function' ? bridge : null;
  }

  function absoluteDownloadUrl(url) {
    try { return new URL(url, window.location.href).href; } catch (_) { return url; }
  }

  function downloadMimeFor(filename) {
    return /\.zip$/i.test(filename || '') ? 'application/zip' : '';
  }

  $('#btnHubDlDirect').addEventListener('click', () => {
    const dl = state.pendingDownload;
    closeModal(downloadModal);
    if (!dl) return;
    const appBridge = dl.type === 'url' ? getAppDownloadBridge('downloadDirect') : null;
    if (appBridge) {
      const name = dl.filename || 'LabDrop_File';
      appBridge.downloadDirect(absoluteDownloadUrl(dl.url), name, downloadMimeFor(name), '');
      return;
    }
    triggerBlobOrUrlDownload(dl.type === 'blob' ? dl.blob : dl.url, dl.filename);
  });

  $('#btnHubDlLocation').addEventListener('click', async () => {
    const dl = state.pendingDownload;
    if (!dl) return;
    const appBridge = dl.type === 'url' ? getAppDownloadBridge('downloadAtLocation') : null;
    if (appBridge) {
      closeModal(downloadModal);
      const name = dl.filename || 'LabDrop_File';
      appBridge.downloadAtLocation(absoluteDownloadUrl(dl.url), name, downloadMimeFor(name), '');
      return;
    }
    if (typeof window.showSaveFilePicker === 'function') {
      closeModal(downloadModal);
      let handle = null;
      let writable = null;
      try {
        handle = await window.showSaveFilePicker({ suggestedName: dl.filename });
        writable = await handle.createWritable();
        if (dl.type === 'blob') {
          await writable.write(dl.blob);
          await writable.close();
        } else {
          const res = await fetch(dl.url, { headers: getAuthHeaders() });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          if (res.body && typeof res.body.pipeTo === 'function') {
            await res.body.pipeTo(writable);
          } else {
            await writable.write(await res.blob());
            await writable.close();
          }
        }
        writable = null;
        showToast(`Saved "${handle.name || dl.filename}" to selected location!`);
      } catch (err) {
        if (writable) { try { await writable.abort(); } catch (_) {} }
        if (err && err.name !== 'AbortError') showToast('Save failed: ' + err.message);
      }
      return;
    }

    if (hubDlFallbackBox && hubDlFallbackName) {
      const note = $('#hubDlFallbackNote');
      if (note) {
        const isPhone = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
        note.textContent = IS_ANDROID_APP
          ? 'Rename and save below.'
          : (isPhone ? "Phone browsers can't pick folders. Use the LabDrop app, or save to Downloads below." : "This browser can't pick folders. Rename and save to Downloads below.");
      }
      hubDlFallbackName.value = dl.filename;
      hubDlFallbackBox.style.display = 'block';
      hubDlFallbackName.focus();
    }
  });

  $('#btnHubDlFallbackConfirm').addEventListener('click', () => {
    const dl = state.pendingDownload;
    if (!dl) return;
    const customName = (hubDlFallbackName.value || '').trim() || dl.filename;
    closeModal(downloadModal);
    triggerBlobOrUrlDownload(dl.type === 'blob' ? dl.blob : dl.url, customName);
  });

  // Search listener (Filter + Sort dropdowns are wired in initDropdownsAndFilters)
  let searchDebounce = null;
  hubSearchInput.addEventListener('input', () => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      state.searchQuery = hubSearchInput.value.trim();
      loadHubData();
    }, 220);
  });

  // Initialize
  initDropdownsAndFilters();
  renderBoardContext();
  checkHubAuth().then(refreshAfterAuth);
  enterSpace(state.spaceCode, true);
})();
