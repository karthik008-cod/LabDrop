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
    viewMode: 'all',
    availableClasses: [],
    listedSpaces: [],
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
    pendingDownload: null
  };

  // ---- Elements ----
  const hubActiveHeading = $('#hubActiveHeading');
  const hubActiveSub = $('#hubActiveSub');
  const statActivePacks = $('#statActivePacks');
  const statOpenRequests = $('#statOpenRequests');
  const statListedClasses = $('#statListedClasses');
  const statStorageUsed = $('#statStorageUsed');
  const browseClassesCount = $('#browseClassesCount');
  const quickClassCountChip = $('#quickClassCountChip');
  const quickClassSearchInput = $('#quickClassSearchInput');
  const quickClassStripList = $('#quickClassStripList');
  const hubClassesModal = $('#hubClassesModal');
  const dirClassSearchInput = $('#dirClassSearchInput');
  const dirClassFilterTabs = $('#dirClassFilterTabs');
  const dirClassesList = $('#dirClassesList');
  const hubViewTabs = $('#hubViewTabs');
  const hubTotalBoardChip = $('#hubTotalBoardChip');
  const requestsCountBadge = $('#requestsCountBadge');
  const filesCountBadge = $('#filesCountBadge');
  const requestsGroupChip = $('#requestsGroupChip');
  const hubRequestsPanel = $('#hubRequestsPanel');
  const hubPacksSectionWrap = $('#hubPacksSectionWrap');
  const hubUnifiedEmpty = $('#hubUnifiedEmpty');
  const hubRequestsContainer = $('#hubRequestsContainer');
  const hubFilterDropdown = $('#hubFilterDropdown');
  const hubFilterTrigger = $('#hubFilterTrigger');
  const hubFilterLabel = $('#hubFilterLabel');
  const hubFilterSearchInput = $('#hubFilterSearchInput');
  const hubFilterOptions = $('#hubFilterOptions');
  const hubFilterCreateBtn = $('#hubFilterCreateBtn');
  const hubSortDropdown = $('#hubSortDropdown');
  const hubSortTrigger = $('#hubSortTrigger');
  const hubSortLabel = $('#hubSortLabel');
  const hubSortOptions = $('#hubSortOptions');
  const hubSearchInput = $('#hubSearchInput');
  const hubClassDatalist = $('#hubClassDatalist');
  const hubPacksContainer = $('#hubPacksContainer');
  const hubQuarantineDetails = $('#hubQuarantineDetails');
  const hubQuarantineSummary = $('#hubQuarantineSummary');
  const hubQuarantineContainer = $('#hubQuarantineContainer');

  const tabPublicLibraryBtn = $('#tabPublicLibraryBtn');
  const tabCreateSpaceBtn = $('#tabCreateSpaceBtn');
  const joinSpaceForm = $('#joinSpaceForm');
  const joinSpaceCodeInput = $('#joinSpaceCodeInput');

  // Modals
  const hubSpaceModal = $('#hubSpaceModal');
  const hubCreateSpaceForm = $('#hubCreateSpaceForm');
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
  const scopeMyClassesCount = $('#scopeMyClassesCount');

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
    const matchedSpaces = (state.listedSpaces || []).filter(sp =>
      !q ||
      (sp.name || '').toLowerCase().includes(q) ||
      (sp.spaceCode || '').toLowerCase().includes(q) ||
      (sp.description || '').toLowerCase().includes(q)
    );

    const parts = [];
    if (!q || 'all classes'.includes(q)) {
      parts.push(`
        <button type="button" class="hub-dd-option${state.subjectFilter === 'All' ? ' active' : ''}" data-filter-type="all">
          <span>All Classes</span>
          <span class="hub-dd-check" aria-hidden="true">✓</span>
        </button>
      `);
    }

    if (matchedClasses.length > 0) {
      parts.push(`<div class="hub-dd-group-label">Classes / Subjects</div>`);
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

    if (matchedSpaces.length > 0) {
      parts.push(`<div class="hub-dd-group-label">Private / Listed Class Spaces</div>`);
      for (const sp of matchedSpaces) {
        const isCurrent = state.spaceCode === sp.spaceCode;
        const lock = sp.requirePin ? hubIconSvg('lock', 13) : hubIconSvg('unlock', 13);
        parts.push(`
          <button type="button" class="hub-dd-option${isCurrent ? ' active' : ''}" data-filter-type="space" data-space-code="${escapeHtml(sp.spaceCode)}">
            <span style="display:inline-flex;align-items:center;gap:6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${lock} ${escapeHtml(sp.name)} <small style="color:#6B7280;font-weight:500;">(${escapeHtml(sp.spaceCode)})</small></span>
            <span class="hub-dd-check" aria-hidden="true">→</span>
          </button>
        `);
      }
    }

    if (parts.length === 0) {
      parts.push(`<div class="hub-dd-empty">No classes match "${escapeHtml(hubFilterSearchInput.value.trim())}".</div>`);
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
          if (hubFilterLabel) hubFilterLabel.textContent = 'All Classes';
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

    if (hubFilterCreateBtn) {
      hubFilterCreateBtn.addEventListener('click', () => {
        closeAllDropdowns();
        openModal(hubSpaceModal);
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
      btn.textContent = 'Verify Health & Publish Pack';
    }

    if (claimedReqId) {
      await releaseRequestClaim(claimedReqId, false);
      showToast('Upload cancelled — request released back to open.');
      loadHubData();
    }
  }

  wireModalClose(hubSpaceModal, 'hubSpaceModalClose');
  wireModalClose(hubRequestModal, 'hubRequestModalClose');
  wireModalClose(hubPublishModal, 'hubPublishModalClose', () => { cancelPublishModal(); });
  wireModalClose(hubRemixModal, 'hubRemixModalClose');
  wireModalClose(hubPreviewModal, 'hubPreviewClose');
  wireModalClose(downloadModal, 'hubDlClose');
  wireModalClose(hubClassesModal, 'hubClassesModalClose');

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
    hubAuthTitle.textContent = hubAuthMode === 'login' ? 'Log In to Join Private Class' : 'Create Account to Join Private Class';
    hubAuthSubtitle.textContent = customMsg || 'Joining or creating private friend and batch classes requires a LabDrop account so all your joined classes stay listed in My Classes.';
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
  if ($('#hubNavLoginBtn')) {
    $('#hubNavLoginBtn').addEventListener('click', () => {
      pendingAfterAuth = () => loadOverview();
      openHubAuthModal('login', 'Log in to access all your joined private classes in My Classes.');
    });
  }
  if ($('#hubNavLogoutBtn')) {
    $('#hubNavLogoutBtn').addEventListener('click', () => {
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
      else loadOverview();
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
        else await loadOverview();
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
      if (hubFilterLabel) hubFilterLabel.textContent = 'All Classes';
    }
    state.spaceCode = nextCode;
    const spaceBadge = $('#tabCurrentSpaceBadge');
    if (state.spaceCode === 'PUBLIC') {
      state.spacePin = '';
      state.spaceMeta = null;
      tabPublicLibraryBtn.classList.add('active');
      if (spaceBadge) spaceBadge.style.display = 'none';
      hubActiveHeading.textContent = 'Public Lab Library';
      if (hubActiveSub) hubActiveSub.textContent = '';
      renderQuickClassesStrip();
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
          ? await window.LabDialog.prompt(`Enter PIN to join private class "${state.spaceCode}":`, '')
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
      tabPublicLibraryBtn.classList.remove('active');
      if (spaceBadge) {
        spaceBadge.textContent = `Space: ${data.space.spaceCode}`;
        spaceBadge.style.display = 'inline-flex';
      }
      hubActiveHeading.textContent = `${data.space.name} (${data.space.spaceCode})`;
      if (hubActiveSub) hubActiveSub.textContent = '';
      if (joinSpaceCodeInput) joinSpaceCodeInput.value = data.space.spaceCode;
      renderQuickClassesStrip();
      await loadHubData();
      connectHubSse();
    } catch (err) {
      showToast('Failed to open Space.');
    }
  }

  function renderQuickClassesStrip() {
    if (!quickClassStripList) return;
    const all = Array.isArray(state.listedSpaces) ? state.listedSpaces : [];
    const q = (state.classSearchQuery || '').trim().toLowerCase();
    const filtered = q
      ? all.filter(s =>
          (s.name || '').toLowerCase().includes(q) ||
          (s.spaceCode || '').toLowerCase().includes(q) ||
          (s.description || '').toLowerCase().includes(q)
        )
      : all;

    if (browseClassesCount) browseClassesCount.textContent = String(all.length);
    if (quickClassCountChip) quickClassCountChip.textContent = String(all.length);

    if (all.length === 0) {
      quickClassStripList.innerHTML = `<div style="font-size:0.8rem;color:#6B7280;padding:2px 0;">No public or listed private classes created yet. Click <strong>+ Create Space</strong> above to start one for your batch.</div>`;
      return;
    }
    if (filtered.length === 0) {
      quickClassStripList.innerHTML = `<div style="font-size:0.8rem;color:#6B7280;padding:2px 0;">No class spaces match "${escapeHtml(state.classSearchQuery)}".</div>`;
      return;
    }

    quickClassStripList.innerHTML = filtered.map(sp => {
      const isCurrent = state.spaceCode === sp.spaceCode;
      const lockIcon = sp.requirePin ? hubIconSvg('lock', 12) : hubIconSvg('unlock', 12);
      const pCount = sp.packCount || 0;
      return `
        <button type="button" class="hub-class-chip${isCurrent ? ' active' : ''}" data-join-space-code="${escapeHtml(sp.spaceCode)}" title="${sp.requirePin ? 'PIN-protected class space' : 'Open class space'}">
          <span>${lockIcon}</span>
          <strong>${escapeHtml(sp.name)}</strong>
          <span class="hub-class-chip-code">${escapeHtml(sp.spaceCode)}</span>
          <span class="hub-class-chip-meta">${pCount} pack${pCount === 1 ? '' : 's'}</span>
        </button>
      `;
    }).join('');
  }

  async function refreshClassesDirectory(useBackendSearch = false) {
    if (!dirClassesList) return;
    let spaces = state.listedSpaces || [];
    if (useBackendSearch) {
      try {
        const qs = new URLSearchParams({
          q: state.dirSearchQuery || '',
          filter: state.dirFilter || 'all'
        });
        const res = await fetch(`${API_BASE}/api/hub/spaces?${qs.toString()}`, { headers: getAuthHeaders() });
        if (res.ok) {
          const data = await readJsonSafe(res);
          spaces = data.spaces || [];
        }
      } catch (_) {}
    } else {
      const q = (state.dirSearchQuery || '').trim().toLowerCase();
      if (state.dirFilter === 'open') spaces = spaces.filter(s => !s.requirePin);
      else if (state.dirFilter === 'pin') spaces = spaces.filter(s => s.requirePin);
      if (q) {
        spaces = spaces.filter(s =>
          (s.name || '').toLowerCase().includes(q) ||
          (s.spaceCode || '').toLowerCase().includes(q) ||
          (s.description || '').toLowerCase().includes(q)
        );
      }
    }

    if (spaces.length === 0) {
      dirClassesList.innerHTML = `<div style="text-align:center;color:#6B7280;font-size:0.88rem;padding:24px 12px;">No listed class spaces found matching your search. Create a new Class Space or enter an unlisted code directly!</div>`;
      return;
    }

    dirClassesList.innerHTML = spaces.map(sp => {
      const isCurrent = state.spaceCode === sp.spaceCode;
      const badge = sp.requirePin
        ? `<span class="hub-badge hub-badge--warn">${hubIconSvg('lock', 11)} PIN Protected</span>`
        : `<span class="hub-badge hub-badge--ok">${hubIconSvg('unlock', 11)} Open Join</span>`;
      return `
        <article class="hub-dir-card${isCurrent ? ' active' : ''}">
          <div style="min-width:0;flex:1 1 240px;">
            <div class="hub-dir-card-title">
              <span>${escapeHtml(sp.name)}</span>
              <span class="hub-class-chip-code">${escapeHtml(sp.spaceCode)}</span>
              ${badge}
            </div>
            ${sp.description ? `<div style="font-size:0.8rem;color:#4B5563;margin-top:3px;">${escapeHtml(sp.description)}</div>` : ''}
            <div class="hub-dir-card-meta">${sp.packCount || 0} active pack(s) &bull; ${sp.openRequestCount || 0} open request(s)</div>
          </div>
          <button type="button" class="btn ${isCurrent ? 'btn--secondary' : 'btn--primary'} btn--sm hub-dir-join-btn" data-join-space-code="${escapeHtml(sp.spaceCode)}">
            ${isCurrent ? 'Active ✓' : (sp.requirePin ? 'Enter PIN & Join' : 'Join Class →')}
          </button>
        </article>
      `;
    }).join('');
  }

  async function loadOverview() {
    try {
      const res = await fetch(`${API_BASE}/api/hub/overview`, { headers: getAuthHeaders() });
      if (!res.ok) return;
      const d = await readJsonSafe(res);
      if (d._nonJson) return;
      state.listedSpaces = d.listedSpaces || [];
      mergeAvailableClasses(d.subjects || []);
      if (statActivePacks) statActivePacks.textContent = `Active Packs: ${d.activePackCount || 0}`;
      if (statOpenRequests) statOpenRequests.textContent = `Open Requests: ${d.openRequestCount || 0}`;
      if (statListedClasses) statListedClasses.textContent = `Classes: ${d.listedClassesCount ?? state.listedSpaces.length}`;
      if (scopeMyClassesCount) scopeMyClassesCount.textContent = String(d.myClassesCount || 0);
      if (statStorageUsed) {
        const mb = ((d.storageUsedBytes || 0) / (1024 * 1024)).toFixed(1);
        statStorageUsed.textContent = `Hub Storage: ${mb} MB / 8.5 GB`;
      }
      renderQuickClassesStrip();
      if (hubClassesModal && hubClassesModal.classList.contains('active')) {
        refreshClassesDirectory(false);
      }
    } catch (_) {}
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
              loadOverview();
              loadHubData();
              connectHubSse();
            });
          }
        }
        return;
      }
      if (discovered.length > 0) mergeAvailableClasses(discovered);
      renderBoardFeed();
      loadOverview();
    } catch (err) {
      showToast('Could not refresh Hub data.');
    }
  }

  function renderBoardFeed() {
    renderRequests();
    renderPacks();

    const reqLen = state.requests.length;
    const packLen = state.packs.length;
    if (filesCountBadge) filesCountBadge.textContent = String(packLen);
    if (hubTotalBoardChip) {
      const total = reqLen + packLen;
      hubTotalBoardChip.textContent = `${total} item${total === 1 ? '' : 's'}`;
    }

    const view = state.viewMode || 'all';
    const bothEmptyInAll = view === 'all' && reqLen === 0 && packLen === 0;

    if (bothEmptyInAll) {
      if (hubRequestsPanel) hubRequestsPanel.style.display = 'none';
      if (hubPacksSectionWrap) hubPacksSectionWrap.style.display = 'none';
      if (hubUnifiedEmpty) {
        hubUnifiedEmpty.style.display = 'block';
        hubUnifiedEmpty.innerHTML = `No matching requests or lab packs here yet. Click <strong>+ Add Lab Pack</strong> to upload a solution, or <strong>+ Request Lab</strong> if you need an experiment.`;
      }
      return;
    }

    if (hubUnifiedEmpty) hubUnifiedEmpty.style.display = 'none';

    if (hubRequestsPanel) {
      const showRequests = view === 'requests' || (view === 'all' && reqLen > 0);
      hubRequestsPanel.style.display = showRequests ? 'block' : 'none';
    }
    if (hubPacksSectionWrap) {
      const showPacks = view === 'files' || (view === 'all' && packLen > 0);
      hubPacksSectionWrap.style.display = showPacks ? 'block' : 'none';
    }
    if (hubQuarantineDetails) {
      const showQ = view !== 'requests' && state.quarantined.length > 0;
      hubQuarantineDetails.style.display = showQ ? 'block' : 'none';
    }
  }

  function renderRequests() {
    const openOrClaimed = state.requests.filter(r => r.status !== 'FULFILLED');
    if (requestsCountBadge) requestsCountBadge.textContent = String(state.requests.length);
    if (requestsGroupChip) requestsGroupChip.textContent = `${openOrClaimed.length} open · ${state.requests.length} total`;

    if (state.requests.length === 0) {
      hubRequestsContainer.innerHTML = `<div style="grid-column:1/-1;color:#6B7280;font-size:0.88rem;padding:12px 0;">No lab requests match your current filter. Click <strong>+ Request Lab</strong> so batchmates know what you need.</div>`;
      return;
    }

    hubRequestsContainer.innerHTML = state.requests.slice(0, 12).map(req => {
      const cardClass = req.status === 'CLAIMED'
        ? 'hub-request-card hub-request-card--claimed'
        : req.status === 'FULFILLED'
          ? 'hub-request-card hub-request-card--fulfilled'
          : 'hub-request-card';

      const statusBadge = req.status === 'CLAIMED'
        ? `<span class="hub-badge hub-badge--claimed">${hubIconSvg('clock', 12)} ${escapeHtml(req.claim?.claimLabel || 'Uploading now')}</span>`
        : req.status === 'FULFILLED'
          ? `<span class="hub-badge hub-badge--ok">${hubIconSvg('check', 12)} Available Now</span>`
          : `<span class="hub-badge hub-badge--warn">${req.reopenedFromBroken ? 'Open Now' : 'Open Request'}</span>`;

      const actionHtml = req.status === 'FULFILLED'
        ? `<button type="button" class="btn btn--secondary btn--sm hub-jump-pack-btn" data-pack-id="${escapeHtml(req.fulfilledPackId)}">Jump to Pack →</button>`
        : `
          <button type="button" class="btn btn--outline btn--sm hub-wait-btn" data-req-id="${escapeHtml(req.id)}">+1 Waiting (${req.waitingCount})</button>
          <button type="button" class="btn btn--primary btn--sm hub-claim-btn" data-req-id="${escapeHtml(req.id)}" ${req.status === 'CLAIMED' ? 'title="Already claimed — or upload yours too"' : ''}>
            ${req.status === 'CLAIMED' ? 'Upload / Fulfill' : 'I Have It — Claim'}
          </button>
        `;

      return `
        <article class="${cardClass}">
          <div class="hub-req-top-row">
            <div class="hub-req-badges">
              <span class="hub-badge hub-badge--subject">${escapeHtml(req.subject)}</span>
              <span class="hub-badge hub-badge--exp">${escapeHtml(req.experimentLabel)}</span>
            </div>
            ${statusBadge}
          </div>
          <div style="font-weight:700;font-size:0.95rem;color:#1F2937;">${escapeHtml(req.title)}</div>
          ${req.status === 'OPEN' && req.reopenedFromBroken ? `<div style="font-size:0.78rem;color:#991B1B;font-weight:600;">Previous upload flagged broken — claim &amp; upload a working replacement!</div>` : ''}
          ${req.notes ? `<div style="font-size:0.81rem;color:#4B5563;">${escapeHtml(req.notes)}</div>` : ''}
          <div class="hub-req-actions">
            ${actionHtml}
          </div>
        </article>
      `;
    }).join('');
  }

  function renderPackCardHtml(pack, isTopInGroup = false) {
    const hasWarn = (pack.files || []).some(f => f.healthStatus === 'syntax_warning' || f.healthStatus === 'syntax_error');
    const brokenOutweighs = (pack.flagsBroken || 0) > (pack.verifiesOk || 0);
    const healthBadge = brokenOutweighs
      ? `<span class="hub-badge hub-badge--broken">${hubIconSvg('x', 12)} Flagged Broken (${pack.flagsBroken})</span>`
      : hasWarn
        ? `<span class="hub-badge hub-badge--warn">${hubIconSvg('alert', 12)} Syntax Warning</span>`
        : `<span class="hub-badge hub-badge--ok">${hubIconSvg('shield', 12)} Health Shield OK</span>`;

    const filesHtml = (pack.files || []).map(f => {
      const fExt = (f.originalName || '').split('.').pop().toLowerCase();
      const canPreview = CODE_EXTS.has(fExt) || IMG_EXTS.has(fExt) || fExt === 'pdf';
      const pinQs = (state.spaceCode !== 'PUBLIC' && state.spacePin) ? `&pin=${encodeURIComponent(state.spacePin)}` : '';
      const tok = getStoredToken();
      const tokQs = (state.spaceCode !== 'PUBLIC' && tok) ? `&token=${encodeURIComponent(tok)}` : '';
      const dlUrl = `${API_BASE}/api/hub/download/${encodeURIComponent(pack.id)}/${encodeURIComponent(f.id)}?name=${encodeURIComponent(f.originalName)}${pinQs}${tokQs}`;
      return `
        <div class="hub-file-row">
          <div class="hub-file-row-left">
            <span class="hub-file-name" title="${escapeHtml(f.originalName)}">${escapeHtml(f.originalName)}</span>
            <span style="font-size:0.76rem;color:#6B7280;flex-shrink:0;">${formatBytes(f.size)}</span>
            ${f.healthStatus === 'syntax_warning'
              ? `<span class="hub-badge hub-badge--warn" title="${escapeHtml(f.healthReason)}">Syntax Alert</span>`
              : ''}
          </div>
          <div style="display:flex;gap:6px;flex-shrink:0;">
            ${canPreview ? `<button type="button" class="btn btn--outline btn--sm hub-preview-btn" data-pack-id="${escapeHtml(pack.id)}" data-file-id="${escapeHtml(f.id)}" data-filename="${escapeHtml(f.originalName)}">Preview</button>` : ''}
            <button type="button" class="btn btn--secondary btn--sm hub-file-dl-btn" data-url="${escapeHtml(dlUrl)}" data-filename="${escapeHtml(f.originalName)}">Download</button>
          </div>
        </div>
      `;
    }).join('');

    const pinZipQs = (state.spaceCode !== 'PUBLIC' && state.spacePin) ? `&pin=${encodeURIComponent(state.spacePin)}` : '';
    const tokZip = getStoredToken();
    const tokZipQs = (state.spaceCode !== 'PUBLIC' && tokZip) ? `&token=${encodeURIComponent(tokZip)}` : '';
    const zipUrl = `${API_BASE}/api/hub/download/${encodeURIComponent(pack.id)}/zip?name=${encodeURIComponent(pack.title)}${pinZipQs}${tokZipQs}`;
    const safeExtLink = (pack.externalLink && /^https?:\/\//i.test(pack.externalLink))
      ? `<a href="${escapeHtml(pack.externalLink)}" target="_blank" rel="noopener noreferrer" class="hub-badge hub-badge--exp" style="text-decoration:none;">External Resource ↗</a>`
      : '';

    const hasEditableText = (pack.files || []).some(f => f.isTextEditable);

    return `
      <article class="hub-pack-card${isTopInGroup ? ' hub-pack-card--top' : ''}" id="packCard_${escapeHtml(pack.id)}">
        <div class="hub-pack-header">
          <div>
            <div class="hub-req-badges">
              <span class="hub-badge hub-badge--subject">${escapeHtml(pack.subject)}</span>
              <span class="hub-badge hub-badge--exp">${escapeHtml(pack.experimentLabel)}</span>
              ${isTopInGroup && pack.verifiesOk > 0 ? `<span class="hub-badge hub-badge--crown">${hubIconSvg('star', 11)} Top Verified</span>` : ''}
              ${safeExtLink}
            </div>
            <h3 class="hub-pack-title">${escapeHtml(pack.title)}</h3>
            <div class="hub-pack-meta">
              <span>${pack.isAnonymous ? 'Anonymous: ' : ''}${escapeHtml(pack.displayAuthor)}</span>
              <span>&bull;</span>
              <span>${pack.files.length} file(s) (${formatBytes(pack.totalSize)})</span>
              <span>&bull;</span>
              <span>${pack.downloads || 0} downloads</span>
              <span>&bull;</span>
              <span>${formatDaysLeft(pack.expiresAt)}</span>
            </div>
          </div>
          <div>${healthBadge}</div>
        </div>

        ${pack.quarantineReason ? `<div style="margin-top:8px;font-size:0.82rem;color:#991B1B;font-weight:600;">Flagged reason: ${escapeHtml(pack.quarantineReason)}</div>` : ''}

        <div class="hub-files-box">${filesHtml}</div>

        <div class="hub-pack-footer">
          <div class="hub-footer-col">
            <span class="hub-micro-label" style="margin-bottom: 0;">Did it work?</span>
            <div class="hub-vote-bar">
              <button type="button" class="hub-vote-btn${pack.myVote === 'worked' ? ' active-worked' : ''}" data-vote="worked" data-pack-id="${escapeHtml(pack.id)}" aria-pressed="${pack.myVote === 'worked' ? 'true' : 'false'}" title="Click to vote Worked, or click again to unvote">
                ${hubIconSvg('check', 13)} Worked (${pack.verifiesOk || 0})
              </button>
              <button type="button" class="hub-vote-btn${pack.myVote === 'broken' ? ' active-broken' : ''}" data-vote="broken" data-pack-id="${escapeHtml(pack.id)}" aria-pressed="${pack.myVote === 'broken' ? 'true' : 'false'}" title="Click to flag Broken, or click again to unvote">
                ${hubIconSvg('x', 13)} Broken (${pack.flagsBroken || 0})
              </button>
            </div>
          </div>
          <div class="hub-footer-col">
            <span class="hub-micro-label" style="margin-bottom: 0;">Get your copy</span>
            <div class="hub-pack-cta">
              ${hasEditableText ? `<button type="button" class="hub-remix-btn" data-remix-pack-id="${escapeHtml(pack.id)}">${hubIconSvg('sparkles', 13)} Personalize &amp; Remix</button>` : ''}
              <button type="button" class="btn btn--primary btn--sm hub-zip-dl-btn" data-url="${escapeHtml(zipUrl)}" data-filename="${escapeHtml(pack.title.replace(/\s+/g, '_') + '.zip')}">Download ZIP</button>
            </div>
          </div>
        </div>
      </article>
    `;
  }

  function renderPacks() {
    if (state.packs.length === 0) {
      hubPacksContainer.innerHTML = `<div style="color:#6B7280;font-size:0.92rem;text-align:center;padding:24px 12px;">No active lab packs match your filter yet. Click <strong>+ Add Lab Pack</strong> above to share verified outputs!</div>`;
    } else if (state.sort === 'verified') {
      // Group cleanly by Subject + Experiment when prioritizing verified packs
      const groups = new Map();
      for (const p of state.packs) {
        const key = `${p.subject} · ${p.experimentLabel || 'General'}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(p);
      }

      let html = '';
      for (const [groupLabel, items] of groups.entries()) {
        html += `<div class="hub-group-bar"><span class="hub-group-title">${escapeHtml(groupLabel)}</span><span class="hub-count-chip">${items.length} pack${items.length === 1 ? '' : 's'}</span></div>`;
        html += items.map((p, idx) => renderPackCardHtml(p, idx === 0)).join('');
      }
      hubPacksContainer.innerHTML = html;
    } else {
      // Keep strict Date or Name sort order returned by the server
      hubPacksContainer.innerHTML = state.packs.map((p) => renderPackCardHtml(p, false)).join('');
    }

    if (state.quarantined.length > 0) {
      hubQuarantineDetails.style.display = 'block';
      hubQuarantineSummary.innerHTML = `${hubIconSvg('alert', 14)} Auto-Quarantined Broken / Outdated Packs Hidden from Main Feed (${state.quarantined.length})`;
      hubQuarantineContainer.innerHTML = state.quarantined.map(p => renderPackCardHtml(p, false)).join('');
    } else {
      hubQuarantineDetails.style.display = 'none';
      hubQuarantineContainer.innerHTML = '';
    }
  }

  // ---- Event Listeners: Spaces, Class Directory, Board Views, Requests, Voting, Preview, Remix, Download ----
  tabPublicLibraryBtn.addEventListener('click', () => enterSpace('PUBLIC'));
  tabCreateSpaceBtn.addEventListener('click', () => openModal(hubSpaceModal));
  $('#openRequestModalBtn').addEventListener('click', () => openModal(hubRequestModal));
  $('#inlineNewRequestBtn').addEventListener('click', () => openModal(hubRequestModal));

  function openPublishPackModal() {
    pubRequestIdInput.value = '';
    pubFulfillBanner.style.display = 'none';
    openModal(hubPublishModal);
  }
  $('#openPublishPackBtn').addEventListener('click', openPublishPackModal);
  if ($('#inlinePublishPackBtn')) {
    $('#inlinePublishPackBtn').addEventListener('click', openPublishPackModal);
  }

  if (hubViewTabs) {
    hubViewTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-view]');
      if (!btn) return;
      state.viewMode = btn.getAttribute('data-view') || 'all';
      hubViewTabs.querySelectorAll('.hub-tab-btn').forEach(b => b.classList.toggle('active', b === btn));
      renderBoardFeed();
    });
  }

  if (quickClassSearchInput) {
    quickClassSearchInput.addEventListener('input', () => {
      state.classSearchQuery = quickClassSearchInput.value.trim();
      renderQuickClassesStrip();
    });
  }

  if (quickClassStripList) {
    quickClassStripList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-join-space-code]');
      if (!btn) return;
      enterSpace(btn.getAttribute('data-join-space-code'), true);
    });
  }

  async function openClassesDirectory() {
    openModal(hubClassesModal);
    await refreshClassesDirectory(true);
  }
  if ($('#openClassesDirBtn')) $('#openClassesDirBtn').addEventListener('click', openClassesDirectory);
  if ($('#quickClassMoreBtn')) $('#quickClassMoreBtn').addEventListener('click', openClassesDirectory);
  if ($('#dirOpenCreateSpaceBtn')) {
    $('#dirOpenCreateSpaceBtn').addEventListener('click', () => {
      closeModal(hubClassesModal);
      openModal(hubSpaceModal);
    });
  }

  if (dirClassSearchInput) {
    let dirDebounce = null;
    dirClassSearchInput.addEventListener('input', () => {
      state.dirSearchQuery = dirClassSearchInput.value.trim();
      refreshClassesDirectory(false);
      clearTimeout(dirDebounce);
      dirDebounce = setTimeout(() => refreshClassesDirectory(true), 220);
    });
  }

  if (dirClassFilterTabs) {
    dirClassFilterTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-dir-filter]');
      if (!btn) return;
      state.dirFilter = btn.getAttribute('data-dir-filter') || 'all';
      dirClassFilterTabs.querySelectorAll('.hub-tab-btn').forEach(b => b.classList.toggle('active', b === btn));
      refreshClassesDirectory(true);
    });
  }

  if (dirClassesList) {
    dirClassesList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-join-space-code]');
      if (!btn) return;
      const code = btn.getAttribute('data-join-space-code');
      closeModal(hubClassesModal);
      if (code && code !== state.spaceCode) {
        enterSpace(code, true);
      }
    });
  }

  joinSpaceForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const code = (joinSpaceCodeInput.value || '').trim().toUpperCase();
    if (!code) return enterSpace('PUBLIC');
    enterSpace(code, true);
  });

  async function submitCreateSpace() {
    const btn = $('#btnSubmitCreateSpace');
    btn.disabled = true;
    try {
      const res = await fetch(`${API_BASE}/api/hub/spaces`, {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          name: $('#spaceNameInput').value.trim(),
          spaceCode: $('#spaceCodeInput').value.trim(),
          visibility: $('#spaceVisibilitySelect').value,
          pin: $('#spacePinInput').value.trim()
        })
      });
      const data = await readJsonSafe(res);
      if (res.status === 401 && data.requireAuth) {
        closeModal(hubSpaceModal);
        openHubAuthModal(
          'login',
          'Log in or sign up to create a private class space so it appears in your My Classes list.',
          () => submitCreateSpace()
        );
        return;
      }
      if (!res.ok) throw new Error(data.error || 'Could not create Space');
      state.spacePin = $('#spacePinInput').value.trim();
      closeModal(hubSpaceModal);
      hubCreateSpaceForm.reset();
      showToast(`Created Class Space: ${data.space.spaceCode}`);
      await enterSpace(data.space.spaceCode, false);
    } catch (err) {
      showToast(err.message);
    } finally {
      btn.disabled = false;
    }
  }

  hubCreateSpaceForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    await submitCreateSpace();
  });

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
      if (permRes && permRes.permission === 'granted' && !permRes.pushSubscribed && permRes.isPushServiceBlocked) {
        showToast('Request posted! Note: Enable Google Push Messaging in browser settings for closed-tab alerts.');
      } else if (permRes && permRes.permission === 'denied') {
        showToast('Request posted! Notifications are blocked in site settings — allow them to get upload alerts.');
      } else if (permRes && permRes.platform === 'web' && !permRes.pushSubscribed) {
        showToast('Request posted! Allow notifications when prompted to receive instant upload alerts.');
      } else {
        showToast('Request posted — you will be notified as soon as someone uploads it!');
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
        let permHint = '\n\nAllow notification permission if prompted so we can notify you automatically.';
        if (permResult.platform === 'android' && permResult.permission === 'granted') {
          permHint = '\n\nApp notifications are enabled — you will get an alert even when LabDrop is closed!';
        } else if (permResult.permission === 'granted' && permResult.pushSubscribed) {
          permHint = '\n\nBackground Web Push is active — your browser will notify you even if you close this tab!';
        } else if (permResult.permission === 'granted' && !permResult.pushSubscribed) {
          permHint = permResult.isPushServiceBlocked
            ? '\n\nSite notifications are allowed, but your browser disabled Background Push Service (in Brave: turn ON "Use Google services for push messaging" in brave://settings/privacy). Until enabled, alerts appear when LabDrop is open.'
            : `\n\nSite notifications are allowed, though background Web Push could not register (${permResult.pushError || 'check browser Push settings'}).`;
        } else if (permResult.permission === 'denied') {
          permHint = '\n\nNote: Notification permission is blocked in your site settings. Allow notifications near the URL bar to receive alerts.';
        }
        const msg = `You have successfully voted for waiting on "${reqTitle}". As soon as someone uploads the required resource, you'll be notified!${permHint}`;
        if (window.LabDialog && typeof window.LabDialog.alert === 'function') {
          window.LabDialog.alert(msg, 'Waiting Vote Confirmed');
        } else {
          showToast('Successfully voted for waiting — you will be notified when uploaded!');
        }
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

    const jumpBtn = e.target.closest('.hub-jump-pack-btn');
    if (jumpBtn) {
      const packId = jumpBtn.getAttribute('data-pack-id');
      const el = document.getElementById(`packCard_${packId}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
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
    btn.textContent = 'Running Health Shield & Publishing...';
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
      btn.textContent = 'Verify Health & Publish Pack';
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

  hubPacksContainer.addEventListener('click', handlePackActionsClick);
  hubQuarantineContainer.addEventListener('click', handlePackActionsClick);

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
      hubPreviewBody.innerHTML = `<iframe src="${escapeHtml(inlineUrl)}" style="width:100%;height:70vh;border:none;border-radius:8px;"></iframe>`;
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
  function openDownloadModal(source, btnEl) {
    state.pendingDownload = { ...source, btnEl };
    if (hubDlFileLabel) {
      hubDlFileLabel.textContent = source.filename || 'LabDrop_File';
    }
    if (hubDlFallbackBox) hubDlFallbackBox.style.display = 'none';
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

  $('#btnHubDlDirect').addEventListener('click', () => {
    const dl = state.pendingDownload;
    closeModal(downloadModal);
    if (!dl) return;
    if (dl.type === 'url' && window.AndroidDownloadBridge && typeof window.AndroidDownloadBridge.downloadDirect === 'function') {
      window.AndroidDownloadBridge.downloadDirect(dl.url, dl.filename || 'LabDrop_File', '', '');
      return;
    }
    triggerBlobOrUrlDownload(dl.type === 'blob' ? dl.blob : dl.url, dl.filename);
  });

  $('#btnHubDlLocation').addEventListener('click', async () => {
    const dl = state.pendingDownload;
    if (!dl) return;
    if (dl.type === 'url' && window.AndroidDownloadBridge && typeof window.AndroidDownloadBridge.downloadAtLocation === 'function') {
      closeModal(downloadModal);
      window.AndroidDownloadBridge.downloadAtLocation(dl.url, dl.filename || 'LabDrop_File', '', '');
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
      hubDlFallbackName.value = dl.filename;
      hubDlFallbackBox.style.display = 'block';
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
  checkHubAuth();
  if (state.spaceCode !== 'PUBLIC') loadOverview();
  enterSpace(state.spaceCode, true);
})();
