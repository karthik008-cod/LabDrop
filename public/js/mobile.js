// ============================================================
// LabDrop — Mobile UI Logic (mobile.js)
// ============================================================

(function () {
  'use strict';

  // ---- DOM ----
  const $ = (sel) => document.querySelector(sel);
  const IS_ANDROID_APP = Boolean(
    window.AndroidBridge ||
    (window.LABDROP_CONFIG && window.LABDROP_CONFIG.isAndroidApp) ||
    ((window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') && window.location.port === '8080')
  );
  const isLocalApkOrigin = (
    (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') &&
    window.location.port === '8080'
  );
  const ONLINE_API_BASE = isLocalApkOrigin
    ? ((window.LABDROP_CONFIG && window.LABDROP_CONFIG.onlineProxyBase) || '/online-proxy')
    : ((window.LABDROP_CONFIG && window.LABDROP_CONFIG.onlineApiBase) || 'https://labdrop.online');
  let activeTransferApiBase = '';
  function getActiveTransferApiBase() {
    return (activeTransferData && activeTransferData._apiBase) || activeTransferApiBase || '';
  }
  const loadingState = $('#loadingState');
  const errorState = $('#errorState');
  const transferView = $('#transferView');
  const pinState = $('#pinState');
  const pinForm = $('#pinForm');
  const pinInput = $('#pinInput');
  const pinError = $('#pinError');

  const errorIcon = $('#errorIcon');
  const errorTitle = $('#errorTitle');
  const errorMessage = $('#errorMessage');
  const retryBtn = $('#retryBtn');

  const mHeaderTitle = $('#mHeaderTitle');
  const mHeaderSubtitle = $('#mHeaderSubtitle');
  const mStatFiles = $('#mStatFiles');
  const mStatSize = $('#mStatSize');
  const mStatExpiry = $('#mStatExpiry');
  const mTransferName = $('#mTransferName');
  const mStatCodeBadge = $('#mStatCodeBadge');
  const downloadAllBtn = $('#downloadAllBtn');
  const shareAllBtn = $('#shareAllBtn');
  const renameZipBtn = $('#renameZipBtn');
  const mFileList = $('#mFileList');
  const mLinkList = $('#mLinkList');
  
  const selectAllCheckbox = $('#selectAllCheckbox');
  const multiSelectActions = $('#multiSelectActions');
  const downloadSelectedBtn = $('#downloadSelectedBtn');
  const shareSelectedBtn = $('#shareSelectedBtn');
  
  const shareNameModal = $('#shareNameModal');
  const shareNameModalClose = $('#shareNameModalClose');
  const shareZipNameInput = $('#shareZipNameInput');
  const confirmShareZipBtn = $('#confirmShareZipBtn');

  // File Preview Modal Elements
  const filePreviewModal = $('#filePreviewModal');
  const filePreviewClose = $('#filePreviewClose');
  const previewModalFileName = $('#previewModalFileName');
  const previewBadge = $('#previewBadge');
  const previewFileSize = $('#previewFileSize');
  const previewLineCount = $('#previewLineCount');
  const previewCopyBtn = $('#previewCopyBtn');
  const previewCopyLabel = $('#previewCopyLabel');
  const previewDownloadBtn = $('#previewDownloadBtn');
  const previewLoader = $('#previewLoader');
  const previewLoaderText = $('#previewLoaderText');
  const previewCodeContainer = $('#previewCodeContainer');
  const codeLineNumbers = $('#codeLineNumbers');
  const codeText = $('#codeText');
  const previewImageContainer = $('#previewImageContainer');
  const previewImage = $('#previewImage');
  const previewFallbackContainer = $('#previewFallbackContainer');
  const previewFallbackMsg = $('#previewFallbackMsg');
  const previewPdfContainer = $('#previewPdfContainer');
  const previewPdfFrame = $('#previewPdfFrame');
  const previewOfficeContainer = $('#previewOfficeContainer');
  const previewOfficeIcon = $('#previewOfficeIcon');
  const previewOfficeName = $('#previewOfficeName');
  const previewOfficeDesc = $('#previewOfficeDesc');
  const previewOfficeOnlineBtn = $('#previewOfficeOnlineBtn');
  const previewOfficeDownloadBtn = $('#previewOfficeDownloadBtn');

  // Docx Preview DOM

  const previewDocxContainer = $('#previewDocxContainer');
  const docxPage = $('#docxPage');

  let currentPreviewCodeText = '';


  const CODE_EXTENSIONS = [
    'c', 'cpp', 'cc', 'cxx', 'h', 'hpp', 'java', 'py', 'js', 'mjs', 'cjs',
    'ts', 'tsx', 'jsx', 'html', 'htm', 'css', 'scss', 'json', 'xml', 'sql',
    'sh', 'bash', 'zsh', 'bat', 'cmd', 'ps1', 'txt', 'md', 'log', 'csv',
    'r', 'kt', 'kts', 'rs', 'go', 'php', 'cs', 'swift', 'yaml', 'yml',
    'ini', 'conf', 'asm', 's', 'toml', 'env'
  ];
  const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico'];
  const OFFICE_EXTENSIONS = ['doc', 'docx', 'odt'];

  function isPptFile(filename) {
    if (!filename || !filename.includes('.')) return false;
    const ext = filename.split('.').pop().toLowerCase();
    return ['ppt', 'pptx', 'odp', 'pps', 'ppsx', 'pot', 'potx'].includes(ext);
  }

  function getFileExt(filename) {
    if (!filename || !filename.includes('.')) return '';
    return filename.split('.').pop().toLowerCase();
  }

  function isCodeFile(filename) {
    const ext = getFileExt(filename);
    return CODE_EXTENSIONS.includes(ext);
  }

  function isImageFile(filename) {
    const ext = getFileExt(filename);
    return IMAGE_EXTENSIONS.includes(ext);
  }

  function isPdfFile(filename) {
    const ext = getFileExt(filename);
    return ext === 'pdf';
  }

  function isOfficeFile(filename) {
    const ext = getFileExt(filename);
    return OFFICE_EXTENSIONS.includes(ext);
  }

  function getLanguageBadge(filename) {
    const ext = getFileExt(filename);
    const map = {
      c: 'C',
      cpp: 'C++',
      cc: 'C++',
      cxx: 'C++',
      h: 'HEADER',
      hpp: 'C++ HEADER',
      java: 'JAVA',
      py: 'PYTHON',
      js: 'JAVASCRIPT',
      mjs: 'JAVASCRIPT',
      cjs: 'JAVASCRIPT',
      ts: 'TYPESCRIPT',
      tsx: 'REACT TS',
      jsx: 'REACT JSX',
      html: 'HTML',
      htm: 'HTML',
      css: 'CSS',
      scss: 'SCSS',
      json: 'JSON',
      xml: 'XML',
      sql: 'SQL',
      sh: 'SHELL',
      bash: 'BASH',
      zsh: 'ZSH',
      bat: 'BATCH',
      cmd: 'CMD',
      ps1: 'POWERSHELL',
      txt: 'TEXT',
      md: 'MARKDOWN',
      log: 'LOG',
      csv: 'CSV',
      r: 'R',
      kt: 'KOTLIN',
      kts: 'KOTLIN',
      rs: 'RUST',
      go: 'GO',
      php: 'PHP',
      cs: 'C#',
      swift: 'SWIFT',
      yaml: 'YAML',
      yml: 'YAML',
      ini: 'CONFIG',
      conf: 'CONFIG',
      asm: 'ASSEMBLY',
      s: 'ASSEMBLY',
      toml: 'TOML',
      png: 'PNG',
      jpg: 'JPEG',
      jpeg: 'JPEG',
      webp: 'WEBP',
      gif: 'GIF',
      svg: 'SVG',
      pdf: 'PDF',
      docx: 'WORD',
      doc: 'WORD',
      odt: 'DOC',
      pptx: 'PPT',
      ppt: 'PPT',
      odp: 'SLIDES',
      xlsx: 'EXCEL',
      xls: 'EXCEL',
      ods: 'SHEET'
    };
    return map[ext] || (isCodeFile(filename) ? 'CODE' : (isImageFile(filename) ? 'IMAGE' : (isPdfFile(filename) ? 'PDF' : 'DOC')));
  }

  let currentPin = '';
  let customZipName = '';
  let activeTransferData = null;
  let selectedFileIds = new Set();
  let pendingShareZipUrl = null;
  let liveEventSource = null;
  let liveFallbackPollTimer = null;
  let expiryCountdownTimer = null;
  let newlyAddedFileIds = new Set();
  let receiverCustomNames = new Map();

  function showToast(message, durationMs = 3500) {
    const container = document.getElementById('toastContainer');
    if (!container || !message) return;
    const toast = document.createElement('div');
    toast.className = 'toast toast--info';
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.classList.add('toast--leaving');
      setTimeout(() => {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 260);
    }, durationMs);
  }
  window.showToast = showToast;

  // ---- File icons ----
  const FILE_ICONS = {
    image: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>',
    code: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><polyline points="16 18 22 12 16 6"></polyline><polyline points="8 6 2 12 8 18"></polyline></svg>',
    document: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>',
    data: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><ellipse cx="12" cy="5" rx="9" ry="3"></ellipse><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"></path><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"></path></svg>',
    archive: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><path d="M21 8v13H3V8"></path><path d="M1 3h22v5H1z"></path><line x1="10" y1="12" x2="14" y2="12"></line></svg>',
    file: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>',
  };

  // ---- Utility: format bytes ----
  function formatBytes(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  }

  // ---- Utility: escape HTML ----
  function linkify(text) {
    const urlRegex = /(https?:\/\/[^\s]+|www\.[^\s]+)/g;
    return escapeHtml(text).replace(urlRegex, function(url) {
      let href = url;
      if (url.startsWith('www.')) href = 'http://' + url;
      return `<a href="${href}" target="_blank" style="color: var(--color-primary-dark); text-decoration: underline;" onclick="event.stopPropagation()">${url}</a>`;
    });
  }

  function escapeHtml(str) {
    const d = document.createElement('div');
    d.textContent = str;
    return d.innerHTML;
  }

  // ---- Show state ----
  function showState(state) {
    loadingState.style.display = state === 'loading' ? '' : 'none';
    errorState.classList.toggle('section--hidden', state !== 'error');
    transferView.classList.toggle('section--hidden', state !== 'transfer');
    pinState.classList.toggle('section--hidden', state !== 'pin');
  }

  // ---- Show error ----
  function showError(icon, title, message) {
    errorIcon.innerHTML = icon;
    errorTitle.textContent = title;
    errorMessage.textContent = message;
    showState('error');
  }

  let verifiedProximityLat = null;
  let verifiedProximityLon = null;

  function showProximityLockUI(errData, transferId) {
    const icon = `
      <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#10B981" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
        <circle cx="12" cy="10" r="3"></circle>
      </svg>
    `;
    const title = 'Lab Proximity Check';
    let msg = errData.error || `This transfer is locked to within ${errData.maxRadius || 25}m of the lab room.`;
    
    errorIcon.innerHTML = icon;
    errorTitle.textContent = title;
    
    errorMessage.innerHTML = `
      <p style="margin: 0 0 14px 0; color: var(--color-text-secondary); line-height: 1.5;">${escapeHtml(msg)}</p>
      <div style="display:flex; flex-direction:column; gap:8px; align-items:center;">
        <button type="button" class="btn btn--primary" id="btnVerifyProximityLocation" style="padding: 10px 20px; font-weight:700;">
          Verify My Location &amp; Unlock
        </button>
        <span style="font-size:0.75rem; color:var(--color-text-secondary);">(Or connect to the same lab Wi-Fi hotspot to auto-unlock)</span>
      </div>
    `;
    showState('error');

    setTimeout(() => {
      const btn = document.getElementById('btnVerifyProximityLocation');
      if (btn) {
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          btn.textContent = 'Checking location...';
          if (!navigator.geolocation) {
            alert('Geolocation is not supported by your browser.');
            btn.disabled = false;
            btn.textContent = 'Verify My Location & Unlock';
            return;
          }
          navigator.geolocation.getCurrentPosition(
            async (pos) => {
              verifiedProximityLat = pos.coords.latitude;
              verifiedProximityLon = pos.coords.longitude;
              btn.textContent = 'Verifying distance...';
              try {
                const vRes = await fetch(`${activeTransferApiBase}/api/transfer/${transferId}/verify-proximity`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ lat: verifiedProximityLat, lon: verifiedProximityLon })
                });
                const vData = await vRes.json();
                if (vData.success) {
                  loadTransfer(0);
                } else {
                  btn.disabled = false;
                  btn.textContent = 'Retry Verification';
                  alert(vData.error || 'Distance verification failed. You are outside the lab room.');
                }
              } catch (e) {
                btn.disabled = false;
                btn.textContent = 'Retry Verification';
                alert('Verification request failed.');
              }
            },
            (err) => {
              btn.disabled = false;
              btn.textContent = 'Retry Verification';
              alert('Could not access location: ' + err.message + '. Please allow location access or connect to the lab Wi-Fi.');
            },
            { timeout: 8000, enableHighAccuracy: true }
          );
        });
      }
    }, 50);
  }

  // ---- Extract transfer ID from URL ----
  function getTransferId() {
    // 1. URL format: /t/:id (case-insensitive for both 't' and 'T')
    const parts = window.location.pathname.split('/');
    const tIndex = parts.findIndex(p => p.toLowerCase() === 't');
    if (tIndex !== -1 && parts[tIndex + 1]) {
      return parts[tIndex + 1];
    }
    // 2. Query parameter format: ?code=... or ?t=... or ?id=...
    const params = new URLSearchParams(window.location.search);
    if (params.get('code')) return params.get('code');
    if (params.get('t')) return params.get('t');
    if (params.get('id')) return params.get('id');
    return null;
  }

  // ---- Fetch transfer data ----
  async function loadTransfer(retryCount = 0) {
    const transferId = getTransferId();

    if (!transferId) {
      showError('<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>', 'Invalid Link', 'This transfer link is malformed or incomplete.');
      return;
    }

    if (retryCount === 0) showState('loading');

    try {
      const headers = {};
      if (currentPin) headers['x-transfer-pin'] = currentPin;
      if (verifiedProximityLat !== null && verifiedProximityLon !== null) {
        headers['x-receiver-lat'] = String(verifiedProximityLat);
        headers['x-receiver-lon'] = String(verifiedProximityLon);
      }

      const isPeerLanOrigin = !isLocalApkOrigin && !/^(labdrop\.online|www\.labdrop\.online)$/i.test(window.location.hostname || '');
      let res;
      let resolvedApiBase = '';
      if (IS_ANDROID_APP && !isPeerLanOrigin) {
        try {
          const onlineRes = await fetch(`${ONLINE_API_BASE}/api/transfer/${transferId}`, { headers, cache: 'no-store' });
          if (onlineRes.ok || [401, 403, 410, 429].includes(onlineRes.status)) {
            res = onlineRes;
            resolvedApiBase = ONLINE_API_BASE;
          }
        } catch (_) {}
      }
      if (!res) {
        res = await fetch(`/api/transfer/${transferId}`, { headers, cache: 'no-store' });
        resolvedApiBase = '';
      }
      activeTransferApiBase = resolvedApiBase;

      if (res.status === 404) {
        if (retryCount < 3) {
          setTimeout(() => loadTransfer(retryCount + 1), 1000);
          return;
        }
        showError('<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>', 'Transfer Not Found', 'This transfer does not exist or is no longer available.');
        return;
      }

      if (res.status === 410) {
        showError('<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>', 'Transfer Expired', 'This transfer has expired. Ask the sender to create a new one.');
        return;
      }

      if (res.status === 401) {
        pinError.style.display = currentPin ? 'block' : 'none';
        pinError.textContent = 'Incorrect PIN. Please try again.';
        pinInput.value = '';
        showState('pin');
        return;
      }

      if (res.status === 403) {
        const errData = await res.json().catch(() => ({}));
        if (errData.proximityBlocked || errData.requiresGps) {
          showProximityLockUI(errData, transferId);
          return;
        }
      }
      
      if (res.status === 429) {
         showError('<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>', 'Locked', 'Too many incorrect PIN attempts. This transfer is locked.');
         return;
      }

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        showError('<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>', 'Something Went Wrong', errData.error || 'An unexpected error occurred.');
        return;
      }

      let data = await res.json();
      if (data && data.transfer && (!data.files || !data.fileCount)) {
        data = Object.assign({}, data.transfer, data);
      }
      data._apiBase = resolvedApiBase;
      activeTransferApiBase = resolvedApiBase;
      activeTransferData = data;
      renderTransfer();
      connectLiveTransferEvents();
    } catch (err) {
      if (retryCount < 2) {
        // Silent retry for spotty mobile networks
        setTimeout(() => loadTransfer(retryCount + 1), 1000);
      } else {
        showError('<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><path d="M5 12.55a11 11 0 0 1 14.08 0"></path><path d="M1.42 9a16 16 0 0 1 21.16 0"></path><path d="M8.53 16.11a6 6 0 0 1 6.95 0"></path><line x1="12" y1="20" x2="12.01" y2="20"></line></svg>', 'Network Error', 'Could not connect to the server. Make sure you are on the same Wi-Fi/LAN network as the lab computer.');
      }
    }
  }

  // ---- Render transfer ----
  function renderTransfer() {
    const data = activeTransferData;
    if (!data) return;

    showState('transfer');

    if (mHeaderTitle) {
      mHeaderTitle.textContent = data.transferName || 'LabDrop';
    }
    if (mHeaderSubtitle) {
      mHeaderSubtitle.textContent = 'Your lab files are ready';
    }

    mStatFiles.textContent = data.fileCount + (data.linkCount > 0 ? ` (+${data.linkCount})` : '');
    mStatSize.textContent = formatBytes(data.totalSize);
    
    if (mTransferName) mTransferName.textContent = data.transferName || 'Lab Files';
    if (mStatCodeBadge) {
      if (!data.shortCode) {
        mStatCodeBadge.textContent = 'Offline LAN';
        mStatCodeBadge.style.letterSpacing = '0.02em';
        mStatCodeBadge.style.fontFamily = 'inherit';
        mStatCodeBadge.style.background = '#ECFDF5';
        mStatCodeBadge.style.borderColor = '#A7F3D0';
        mStatCodeBadge.style.color = '#047857';
      } else {
        mStatCodeBadge.textContent = data.shortCode;
        mStatCodeBadge.style.letterSpacing = '2.5px';
        mStatCodeBadge.style.fontFamily = 'monospace';
        mStatCodeBadge.style.background = '#FEF3C7';
        mStatCodeBadge.style.borderColor = '#FCD34D';
        mStatCodeBadge.style.color = '#92400E';
      }
    }

    // Build URL query params
    const params = new URLSearchParams();
    if (currentPin) params.append('pin', currentPin);
    if (customZipName) params.append('name', customZipName);
    const qs = params.toString() ? `?${params.toString()}` : '';

    // Download All link
    const apiBase = getActiveTransferApiBase();
    const zipUrl = `${apiBase}/download/${data.id}/zip${qs}`;
    downloadAllBtn.href = zipUrl;
    downloadAllBtn.setAttribute('href', zipUrl);
    let defaultZipFilename = customZipName || data.transferName || (data.shortCode ? `LabDrop_${data.shortCode}` : 'LabDrop_Files');
    if (!defaultZipFilename.toLowerCase().endsWith('.zip')) {
      defaultZipFilename += '.zip';
    }
    downloadAllBtn.setAttribute('download', defaultZipFilename);

    if (!data.files || data.files.length === 0) {
      downloadAllBtn.style.display = 'none';
      if (renameZipBtn) renameZipBtn.style.display = 'none';
    } else {
      downloadAllBtn.style.display = 'inline-flex';
      if (renameZipBtn) renameZipBtn.style.display = 'inline-flex';
    }
    
    // Rename button state
    if (customZipName || data.transferName) {
       downloadAllBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg> Download';
       if(shareAllBtn) shareAllBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line></svg> Share';
    } else {
       downloadAllBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg> Download All';
       if(shareAllBtn) shareAllBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line></svg> Share All';
    }

    const validFileIdSet = new Set((data.files || []).map(f => f.id));
    Array.from(selectedFileIds).forEach(id => {
      if (!validFileIdSet.has(id)) selectedFileIds.delete(id);
    });
    if (typeof updateSelectionState === 'function') updateSelectionState();

    // Group files and links by folder
    const fs = data.folderStructure || {};
    const groups = {}; // folderName -> { files: [], links: [] }
    const rootFiles = [];
    const rootLinks = [];

    (data.files || []).forEach((f) => {
      const folder = fs[f.name];
      if (folder) {
        if (!groups[folder]) groups[folder] = { files: [], links: [] };
        groups[folder].files.push(f);
      } else {
        rootFiles.push(f);
      }
    });

    (data.links || []).forEach((link) => {
      const folder = fs['link:' + link];
      if (folder) {
        if (!groups[folder]) groups[folder] = { files: [], links: [] };
        groups[folder].links.push(link);
      } else {
        rootLinks.push(link);
      }
    });

    // File list rendering helper
    mFileList.innerHTML = '';
    
    function renderMobileFileItem(file) {
      const cat = file.category || 'file';
      const icon = FILE_ICONS[cat] || FILE_ICONS.file;
      const fileQs = currentPin ? `?pin=${currentPin}` : '';
      
      const customName = file.customName || receiverCustomNames.get(file.id) || file.name || file.originalName || 'File';
      const downloadQs = fileQs + (file.customName ? (fileQs ? '&' : '?') + 'name=' + encodeURIComponent(file.customName) : '');
      const downloadUrl = `${apiBase}/download/${data.id}/${file.id}${downloadQs}`;
      const isPreviewable = !isPptFile(customName) && (isCodeFile(customName) || isImageFile(customName) || isPdfFile(customName) || isOfficeFile(customName) || cat === 'code' || cat === 'image' || cat === 'pdf');
      const previewBtnHtml = isPreviewable ? `
        <button type="button" class="btn btn--outline btn--icon preview-file-btn" data-file-id="${file.id}" title="Preview ${escapeHtml(customName)}" aria-label="Preview" style="font-size: 0.85rem; padding: 6px 10px; display: inline-flex; align-items: center; justify-content: center; color: #0284c7; border-color: rgba(14, 165, 233, 0.35); background: rgba(14, 165, 233, 0.08);">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
        </button>
      ` : '';
      const isNewlyAdded = newlyAddedFileIds.has(file.id);
      const isSelected = selectedFileIds.has(file.id);

      const li = document.createElement('li');
      li.className = `file-item${isNewlyAdded ? ' file-item--newly-added' : ''}`;
      li.innerHTML = `
        <div class="file-card-top">
          <input type="checkbox" class="file-checkbox" data-file-id="${file.id}" ${isSelected ? 'checked' : ''} style="margin-right: 4px; transform: scale(1.1); flex-shrink: 0;" />
          <div class="file-item__icon file-item__icon--${cat}" ${isPreviewable ? `style="cursor: pointer;" title="Preview ${escapeHtml(customName)}"` : ''}>${icon}</div>
          <div class="file-item__details ${isPreviewable ? 'file-item__details--clickable' : ''}" ${isPreviewable ? `title="Tap to preview ${escapeHtml(customName)}"` : ''} data-file-id="${file.id}">
            <div class="file-item__name" title="${escapeHtml(customName)}">${escapeHtml(customName)}${isNewlyAdded ? ' <span class="file-new-badge">NEW</span>' : ''}</div>
            <div class="file-item__size">${formatBytes(file.size)}</div>
          </div>
        </div>
        <div class="file-item__actions" style="display:flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 8px;">
          ${previewBtnHtml}
          <button class="btn btn--outline btn--icon ai-file-btn" data-file-id="${file.id}" title="AI Viva &amp; Exam Prep (Beta) for ${escapeHtml(customName)}" style="font-size: 0.85rem; padding: 6px 10px; color: #B45309; border-color: rgba(245, 158, 11, 0.35); background: rgba(255, 209, 102, 0.15);">
            AI
          </button>
          <button class="btn btn--outline btn--icon rename-file-btn" data-file-id="${file.id}" title="Rename ${escapeHtml(customName)}" aria-label="Rename" style="font-size: 0.85rem; padding: 6px 10px; display: inline-flex; align-items: center; justify-content: center;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg></button>
          <a class="btn btn--secondary btn--icon download-file-btn" href="${downloadUrl}" data-filename="${escapeHtml(customName)}" title="Browse / Download ${escapeHtml(customName)}" aria-label="Download" style="font-size: 0.85rem; padding: 6px 12px; display: inline-flex; align-items: center; justify-content: center;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg></a>
          <button class="btn btn--secondary btn--icon share-file-btn" data-filename="${escapeHtml(customName)}" data-href="${downloadUrl}" title="Share ${escapeHtml(customName)}" aria-label="Share" style="font-size: 0.85rem; padding: 6px 12px; display: inline-flex; align-items: center; justify-content: center;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><circle cx="18" cy="5" r="3"></circle><circle cx="18" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line></svg></button>
        </div>
      `;
      return li;
    }

    function renderMobileLinkItem(link, listEl = mFileList) {
      const li = document.createElement('li');
      const isUrl = /^https?:\/\/[^\s]+$/.test(link.trim());
      const isMultiLine = link.includes('\n');
      const lineCount = link.split('\n').length;

      if (!isUrl) {
        li.className = 'file-item file-item--code';
        li.innerHTML = `
          <div class="file-item__icon file-item__icon--code">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block; vertical-align:middle;"><polyline points="16 18 22 12 16 6"></polyline><polyline points="8 6 2 12 8 18"></polyline></svg>
          </div>
          <div class="file-item__details">
            <div style="display: flex; justify-content: space-between; width: 100%; align-items: center;">
              <span class="file-item__size" style="font-weight: 600; font-size: 0.82rem; color: var(--color-primary-dark);">${isMultiLine ? `Code (${lineCount} lines)` : 'Text'}</span>
              <span style="font-size: 0.75rem; color: var(--color-text-secondary);">${link.length.toLocaleString()} chars</span>
            </div>
            <div class="file-item__name">${linkify(link)}</div>
          </div>
          <div class="file-item__actions">
            <button type="button" class="btn btn--secondary btn--sm copy-mobile-code-btn" style="white-space: nowrap; display: inline-flex; align-items: center; gap: 4px; padding: 6px 12px; font-weight: 600;">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"></rect><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"></path></svg>
              <span>Copy</span>
            </button>
          </div>
        `;
        const copyBtn = li.querySelector('.copy-mobile-code-btn');
        if (copyBtn) {
          copyBtn.addEventListener('click', () => {
            const doCopy = () => {
              const label = copyBtn.querySelector('span');
              if (label) label.textContent = 'Copied!';
              setTimeout(() => { if (label) label.textContent = 'Copy'; }, 2000);
            };
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(link).then(doCopy).catch(() => {
                const ta = document.createElement('textarea');
                ta.value = link;
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                ta.remove();
                doCopy();
              });
            } else {
              const ta = document.createElement('textarea');
              ta.value = link;
              document.body.appendChild(ta);
              ta.select();
              document.execCommand('copy');
              ta.remove();
              doCopy();
            }
          });
        }
      } else {
        li.className = 'file-item';
        li.innerHTML = `
          <div class="file-item__icon file-item__icon--data"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg></div>
          <div class="file-item__details">
            <div class="file-item__name" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${linkify(link)}</div>
            <div class="file-item__size">Link</div>
          </div>
          <div class="file-item__actions">
            <a class="btn btn--secondary btn--icon" href="${escapeHtml(link.trim())}" target="_blank" title="Open Link" style="font-size: 0.85rem; padding: 6px 12px;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg></a>
          </div>
        `;
      }
      listEl.appendChild(li);
    }

    // Render root files
    if (rootFiles.length > 0 && Object.keys(groups).length > 0) {
      const header = document.createElement('div');
      header.className = 'folder-group-header';
      header.innerHTML = '<span class="classic-icon" style="margin-right:6px;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"></polyline><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"></path></svg></span> Unorganized';
      mFileList.appendChild(header);
    }
    rootFiles.forEach(f => mFileList.appendChild(renderMobileFileItem(f)));

    // Render folder groups (files and links)
    Object.keys(groups).forEach(folderName => {
      const header = document.createElement('div');
      header.className = 'folder-group-header';
      header.innerHTML = `<span class="classic-icon" style="margin-right:6px;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg></span> ${escapeHtml(folderName)}`;
      mFileList.appendChild(header);
      groups[folderName].files.forEach(f => mFileList.appendChild(renderMobileFileItem(f)));
      groups[folderName].links.forEach(link => renderMobileLinkItem(link, mFileList));
    });

    // Root links
    mLinkList.innerHTML = '';
    if (rootLinks.length > 0) {
      mLinkList.style.display = 'block';
      rootLinks.forEach(link => renderMobileLinkItem(link, mLinkList));
    } else {
      mLinkList.style.display = 'none';
    }

    // Expiry countdown
    startExpiryCountdown(data.expiresAt);
  }

  // ---- Expiry countdown ----
  function startExpiryCountdown(expiresAt) {
    if (expiryCountdownTimer) {
      clearTimeout(expiryCountdownTimer);
      expiryCountdownTimer = null;
    }
    function tick() {
      const remaining = expiresAt - Date.now();
      if (remaining <= 0) {
        mStatExpiry.textContent = 'Expired';
        mStatExpiry.style.color = 'var(--color-error)';
        expiryCountdownTimer = null;
        return;
      }

      const totalSeconds = Math.floor(remaining / 1000);
      const minutes = Math.floor(totalSeconds / 60);
      const seconds = totalSeconds % 60;
      mStatExpiry.textContent = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

      if (totalSeconds <= 60) {
        mStatExpiry.style.color = 'var(--color-error)';
      } else if (totalSeconds <= 300) {
        mStatExpiry.style.color = 'var(--color-warning)';
      } else {
        mStatExpiry.style.color = '';
      }

      expiryCountdownTimer = setTimeout(tick, 1000);
    }
    tick();
  }

  // ---- Rename ZIP ----
  renameZipBtn.addEventListener('click', async () => {
    if (!activeTransferData) return;
    const defaultName = customZipName || activeTransferData.transferName || (activeTransferData.shortCode ? `LabDrop_${activeTransferData.shortCode}` : 'LabDrop_Offline_Files');
    const newName = await window.LabDialog.prompt('Enter a name for the ZIP file:', defaultName);
    if (newName !== null && newName.trim() !== '') {
      customZipName = newName.trim();
      renderTransfer();
    }
  });

  // ---- Direct vs Specific Location Download Prompt for ZIP ----
  downloadAllBtn.addEventListener('click', (e) => {
    const downloadUrl = downloadAllBtn.getAttribute('href') || downloadAllBtn.href;
    if (!downloadUrl || downloadUrl === '#' || downloadUrl.endsWith('#')) {
      e.preventDefault();
      return;
    }

    let filename = customZipName || activeTransferData?.transferName || (activeTransferData?.shortCode ? `LabDrop_${activeTransferData.shortCode}` : 'LabDrop_Transfer');
    if (!filename.toLowerCase().endsWith('.zip')) {
      filename += '.zip';
    }

    e.preventDefault();
    openDownloadModal(downloadUrl, filename, downloadAllBtn);
  });

  if (previewDownloadBtn) {
    previewDownloadBtn.addEventListener('click', (e) => {
      const downloadUrl = previewDownloadBtn.getAttribute('href') || previewDownloadBtn.href;
      if (!downloadUrl || downloadUrl === '#' || downloadUrl.endsWith('#')) {
        e.preventDefault();
        return;
      }
      e.preventDefault();
      const filename = previewDownloadBtn.getAttribute('download') || (previewModalFileName ? previewModalFileName.textContent.trim() : '') || 'LabDrop_File';
      openDownloadModal(downloadUrl, filename, previewDownloadBtn);
    });
  }

  function wrapDocxTables(rootEl) {
    if (!rootEl) return;
    rootEl.querySelectorAll('table').forEach((tbl) => {
      if (tbl.parentElement && tbl.parentElement.classList.contains('docx-table-wrap')) return;
      const wrap = document.createElement('div');
      wrap.className = 'docx-table-wrap';
      tbl.parentNode.insertBefore(wrap, tbl);
      wrap.appendChild(tbl);
    });
  }

  function mountPdfFrame(url) {
    if (!previewPdfContainer) return;
    previewPdfContainer.innerHTML = '';
    previewPdfContainer.style.display = 'flex';
    const frame = document.createElement('iframe');
    frame.className = 'preview-pdf-frame';
    frame.id = 'previewPdfFrame';
    frame.title = 'PDF Document Preview';
    previewPdfContainer.appendChild(frame);
    // Defer src assignment by one frame so Chromium initializes PDFium at full modal bounds instead of 0x0.
    requestAnimationFrame(() => {
      if (frame.isConnected) frame.src = url;
    });
  }

  function clearPdfFrame() {
    if (previewPdfContainer) {
      previewPdfContainer.innerHTML = '';
      previewPdfContainer.style.display = 'none';
    } else if (previewPdfFrame) {
      previewPdfFrame.src = 'about:blank';
    }
  }

  // ---- In-Browser File Preview Modal Logic ----
  async function openFilePreview(file) {
    if (!file || !activeTransferData) return;
    const customName = file.customName || file.name;
    if (isPptFile(customName)) return; // PPT files are downloaded and opened in native apps
    const cat = file.category || 'file';
    const isCode = isCodeFile(customName) || cat === 'code' || cat === 'data';
    const isImg = isImageFile(customName) || cat === 'image';
    const isPdf = isPdfFile(customName) || cat === 'pdf';
    const isOffice = isOfficeFile(customName);

    if (!isCode && !isImg && !isPdf && !isOffice) return;

    const fileQs = currentPin ? `?pin=${currentPin}` : '';
    const downloadQs = fileQs + (file.customName ? (fileQs ? '&' : '?') + 'name=' + encodeURIComponent(file.customName) : '');
    const inlineQs = (fileQs ? fileQs + '&inline=1' : '?inline=1') + (file.customName ? '&name=' + encodeURIComponent(file.customName) : '');
    const apiBase = getActiveTransferApiBase();
    const downloadUrl = `${apiBase}/download/${activeTransferData.id}/${file.id}${downloadQs}`;
    const inlineUrl = `${apiBase}/download/${activeTransferData.id}/${file.id}${inlineQs}`;

    // Populate header
    if (previewModalFileName) previewModalFileName.textContent = customName;
    if (previewBadge) previewBadge.textContent = getLanguageBadge(customName);
    if (previewFileSize) previewFileSize.textContent = formatBytes(file.size);
    if (previewDownloadBtn) {
      previewDownloadBtn.href = downloadUrl;
      previewDownloadBtn.setAttribute('download', customName);
      previewDownloadBtn.style.display = 'inline-flex';
    }

    // Reset views
    if (previewLoader) {
      previewLoader.style.display = 'flex';
      if (previewLoaderText) {
        if (isPdf) previewLoaderText.textContent = 'Rendering PDF document...';
        else if (isImg) previewLoaderText.textContent = 'Loading high-res image preview...';
        else if (isOffice) previewLoaderText.textContent = 'Preparing document options...';
        else previewLoaderText.textContent = 'Loading code preview...';
      }
    }
    if (previewCodeContainer) previewCodeContainer.style.display = 'none';
    if (previewImageContainer) previewImageContainer.style.display = 'none';
    if (previewPdfContainer) previewPdfContainer.style.display = 'none';
    if (previewDocxContainer) previewDocxContainer.style.display = 'none';
    if (previewOfficeContainer) previewOfficeContainer.style.display = 'none';
    if (previewFallbackContainer) previewFallbackContainer.style.display = 'none';
    if (previewCopyBtn) previewCopyBtn.style.display = 'none';
    if (previewLineCount) previewLineCount.style.display = 'none';
    currentPreviewCodeText = '';

    // Show modal
    if (filePreviewModal) filePreviewModal.classList.add('active');
    document.body.style.overflow = 'hidden';

    if (isPdf) {
      if (previewLoader) previewLoader.style.display = 'none';
      mountPdfFrame(inlineUrl);
    } else if (isOffice) {
      const ext = customName.split('.').pop().toLowerCase();

      // Check if DOCX
      if (ext === 'docx' && window.mammoth) {
        try {
          if (previewLoaderText) previewLoaderText.textContent = 'Formatting Word document...';
          const res = await fetch(inlineUrl);
          if (!res.ok) throw new Error('Failed to fetch document');
          const arrayBuf = await res.arrayBuffer();

          if (arrayBuf) {
            const mammothRes = await window.mammoth.convertToHtml({ arrayBuffer: arrayBuf });
            if (mammothRes && mammothRes.value && docxPage) {
              docxPage.innerHTML = mammothRes.value;
              wrapDocxTables(docxPage);
              if (previewLoader) previewLoader.style.display = 'none';
              if (previewDocxContainer) {
                previewDocxContainer.style.display = 'block';
                previewDocxContainer.scrollTop = 0;
                previewDocxContainer.scrollLeft = 0;
              }
              return;
            }
          }
        } catch (docxErr) {
          console.warn('[Mobile DOCX Parser] Render error:', docxErr);
        }
      }

      // Fallback Card
      if (previewOfficeName) previewOfficeName.textContent = customName;
      if (previewOfficeIcon) {
        if (['doc', 'docx', 'odt'].includes(ext)) {
          previewOfficeIcon.style.background = 'rgba(37, 99, 235, 0.15)';
          previewOfficeIcon.style.color = '#3b82f6';
          if (previewOfficeDesc) previewOfficeDesc.textContent = 'Microsoft Word document. View online with Google Docs Viewer or download to open directly.';
        } else if (['ppt', 'pptx', 'odp'].includes(ext)) {
          previewOfficeIcon.style.background = 'rgba(234, 88, 12, 0.15)';
          previewOfficeIcon.style.color = '#f97316';
          if (previewOfficeDesc) previewOfficeDesc.textContent = 'PowerPoint presentation. View slides online or download to open in PowerPoint.';
        } else {
          previewOfficeIcon.style.background = 'rgba(16, 185, 129, 0.15)';
          previewOfficeIcon.style.color = '#10b981';
          if (previewOfficeDesc) previewOfficeDesc.textContent = 'Spreadsheet workbook. View online or download to open in Excel.';
        }
      }

      if (previewOfficeDownloadBtn) {
        previewOfficeDownloadBtn.href = downloadUrl;
        previewOfficeDownloadBtn.setAttribute('download', customName);
      }

      if (previewOfficeOnlineBtn) {
        const publicUrl = /^https?:\/\//i.test(inlineUrl) ? inlineUrl : (window.location.origin + inlineUrl);
        previewOfficeOnlineBtn.href = `https://docs.google.com/viewer?url=${encodeURIComponent(publicUrl)}&embedded=true`;
      }

      if (previewLoader) previewLoader.style.display = 'none';
      if (previewOfficeContainer) previewOfficeContainer.style.display = 'flex';
    } else if (isImg && previewImage) {
      previewImage.classList.remove('zoomed');
      previewImage.onload = () => {
        if (previewLoader) previewLoader.style.display = 'none';
        if (previewImageContainer) {
          previewImageContainer.style.display = 'flex';
          previewImageContainer.scrollTop = 0;
          previewImageContainer.scrollLeft = 0;
        }
      };
      previewImage.onerror = () => {
        if (previewLoader) previewLoader.style.display = 'none';
        if (previewFallbackMsg) previewFallbackMsg.textContent = 'Could not load image preview. Please use the Download button.';
        if (previewFallbackContainer) previewFallbackContainer.style.display = 'flex';
      };
      previewImage.src = inlineUrl;
    } else if (isCode) {
      try {
        const res = await fetch(inlineUrl);
        if (!res.ok) throw new Error('Preview fetch failed');
        const text = await res.text();
        currentPreviewCodeText = text;

        const lines = text.replace(/\r\n/g, '\n').split('\n');
        if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
        if (previewLineCount) {
          previewLineCount.textContent = `${lines.length} lines`;
          previewLineCount.style.display = 'inline';
        }

        if (codeLineNumbers) {
          const numSpans = lines.map((_, idx) => `<span>${idx + 1}</span>`).join('');
          codeLineNumbers.innerHTML = numSpans;
        }
        if (codeText) codeText.textContent = text; // Safe against XSS

        if (previewLoader) previewLoader.style.display = 'none';
        if (previewCodeContainer) {
          previewCodeContainer.style.display = 'flex';
          previewCodeContainer.scrollTop = 0;
          previewCodeContainer.scrollLeft = 0;
        }
        if (previewCopyBtn) previewCopyBtn.style.display = 'inline-flex';
      } catch (err) {
        console.error('Code preview error:', err);
        if (previewLoader) previewLoader.style.display = 'none';
        if (previewFallbackMsg) previewFallbackMsg.textContent = 'Could not load text preview. Please use the Download button.';
        if (previewFallbackContainer) previewFallbackContainer.style.display = 'flex';
      }
    }
  }

  function closeFilePreview() {
    if (filePreviewModal) filePreviewModal.classList.remove('active');
    document.body.style.overflow = '';
    if (previewImage) previewImage.src = '';
    clearPdfFrame();
    if (docxPage) docxPage.innerHTML = '';

  }

  if (filePreviewClose) {
    filePreviewClose.addEventListener('click', closeFilePreview);
  }
  if (filePreviewModal) {
    filePreviewModal.addEventListener('click', (e) => {
      if (e.target === filePreviewModal) closeFilePreview();
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && filePreviewModal && filePreviewModal.classList.contains('active')) {
      closeFilePreview();
    }
  });

  if (previewCopyBtn) {
    previewCopyBtn.addEventListener('click', () => {
      if (!currentPreviewCodeText) return;
      const doSuccess = () => {
        previewCopyBtn.classList.add('copied');
        if (previewCopyLabel) previewCopyLabel.textContent = 'Copied!';
        setTimeout(() => {
          previewCopyBtn.classList.remove('copied');
          if (previewCopyLabel) previewCopyLabel.textContent = 'Copy Code';
        }, 2000);
      };

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(currentPreviewCodeText).then(doSuccess).catch(() => {
          const ta = document.createElement('textarea');
          ta.value = currentPreviewCodeText;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          ta.remove();
          doSuccess();
        });
      } else {
        const ta = document.createElement('textarea');
        ta.value = currentPreviewCodeText;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        doSuccess();
      }
    });
  }

  if (previewImage) {
    previewImage.addEventListener('click', () => {
      previewImage.classList.toggle('zoomed');
    });
  }

  // ---- Individual File Rename & Save As ----
  mFileList.addEventListener('click', async (e) => {
    // Preview File Button
    const prevBtn = e.target.closest('.preview-file-btn');
    if (prevBtn && activeTransferData) {
      const fileId = prevBtn.getAttribute('data-file-id');
      const file = (activeTransferData.files || []).find(f => f.id === fileId);
      if (file) openFilePreview(file);
      return;
    }

    // Tap on File Details / Clickable area
    const detailsEl = e.target.closest('.file-item__details--clickable');
    if (detailsEl && activeTransferData) {
      const fileId = detailsEl.getAttribute('data-file-id');
      const file = (activeTransferData.files || []).find(f => f.id === fileId);
      if (file) openFilePreview(file);
      return;
    }

    // Tap on File Icon if clickable
    const iconEl = e.target.closest('.file-item__icon');
    if (iconEl && iconEl.style.cursor === 'pointer' && activeTransferData) {
      const fileItem = iconEl.closest('.file-item');
      const chk = fileItem ? fileItem.querySelector('.file-checkbox') : null;
      const fileId = chk ? chk.getAttribute('data-file-id') : null;
      const file = (activeTransferData.files || []).find(f => f.id === fileId);
      if (file) openFilePreview(file);
      return;
    }

    // AI Assistant for Individual File
    const aiBtn = e.target.closest('.ai-file-btn');
    if (aiBtn) {
      const fileId = aiBtn.getAttribute('data-file-id');
      if (typeof openAiModal === 'function') {
        openAiModal('viva', fileId);
      }
      return;
    }

    // Rename File
    const renameBtn = e.target.closest('.rename-file-btn');
    if (renameBtn && activeTransferData) {
      const fileId = renameBtn.getAttribute('data-file-id');
      const file = (activeTransferData.files || []).find(f => f.id === fileId);
      if (file) {
        let ext = '';
        const extMatch = file.name.match(/\.[^.]+$/);
        if (extMatch) ext = extMatch[0];
        
        let baseName = file.customName || file.name;
        if (ext && baseName.endsWith(ext)) {
           baseName = baseName.slice(0, -ext.length);
        }

        const newBase = await window.LabDialog.prompt(`Enter a new name for this file (without ${ext}):`, baseName);
        if (newBase !== null && newBase.trim() !== '') {
          let finalName = newBase.trim();
          if (ext && !finalName.toLowerCase().endsWith(ext.toLowerCase())) {
             finalName += ext;
          }
          file.customName = finalName;
          receiverCustomNames.set(file.id, finalName);
          renderTransfer();
        }
      }
      return;
    }

    // Save As (Specific Location) vs Direct for Individual File
    const downloadBtn = e.target.closest('.download-file-btn');
    if (downloadBtn) {
      e.preventDefault();
      const filename = downloadBtn.getAttribute('data-filename') || 'LabDrop_File';
      const downloadUrl = downloadBtn.getAttribute('href');
      openDownloadModal(downloadUrl, filename, downloadBtn);
      return;
    }
    
    // Direct Share Individual File
    const shareBtn = e.target.closest('.share-file-btn');
    if (shareBtn) {
      const filename = shareBtn.getAttribute('data-filename');
      const downloadUrl = shareBtn.getAttribute('data-href');
      
      const prevHtml = shareBtn.innerHTML;
      shareBtn.innerHTML = '<span class="spinner"></span>';
      shareBtn.disabled = true;
      
      await shareItem(downloadUrl, filename);
      
      shareBtn.innerHTML = prevHtml;
      shareBtn.disabled = false;
      return;
    }
    
    // Checkbox Toggle
    if (e.target.classList.contains('file-checkbox')) {
      const fileId = e.target.getAttribute('data-file-id');
      if (e.target.checked) {
        selectedFileIds.add(fileId);
      } else {
        selectedFileIds.delete(fileId);
      }
      updateSelectionState();
    }
  });

  // ---- Multi-select logic ----
  function updateSelectionState() {
    if (!activeTransferData) return;
    const allFiles = activeTransferData.files || [];
    const allCheckboxes = document.querySelectorAll('.file-checkbox');
    
    if (selectedFileIds.size > 0) {
      multiSelectActions.style.display = 'flex';
      selectAllCheckbox.checked = selectedFileIds.size === allFiles.length;
    } else {
      multiSelectActions.style.display = 'none';
      selectAllCheckbox.checked = false;
    }
    
    allCheckboxes.forEach(cb => {
      cb.checked = selectedFileIds.has(cb.getAttribute('data-file-id'));
    });
  }

  if (selectAllCheckbox) {
    selectAllCheckbox.addEventListener('change', (e) => {
      const allFiles = activeTransferData.files || [];
      if (e.target.checked) {
        allFiles.forEach(f => selectedFileIds.add(f.id));
      } else {
        selectedFileIds.clear();
      }
      updateSelectionState();
    });
  }

  if (downloadSelectedBtn) {
    downloadSelectedBtn.addEventListener('click', () => {
      if (selectedFileIds.size === 0) return;
      const url = getZipDownloadUrl(Array.from(selectedFileIds));
      let filename = customZipName || activeTransferData?.transferName || 'LabDrop_Selected';
      if (!filename.toLowerCase().endsWith('.zip')) {
        filename += '.zip';
      }
      openDownloadModal(url, filename, downloadSelectedBtn);
    });
  }

  if (shareSelectedBtn) {
    shareSelectedBtn.addEventListener('click', () => {
      if (selectedFileIds.size === 0) return;
      const selectedFiles = (activeTransferData.files || []).filter(f => selectedFileIds.has(f.id));
      shareMultipleFiles(selectedFiles);
    });
  }

  function getZipDownloadUrl(fileIds = []) {
    const params = new URLSearchParams();
    if (currentPin) params.append('pin', currentPin);
    if (customZipName) params.append('name', customZipName);
    if (fileIds.length > 0) params.append('files', fileIds.join(','));
    const qs = params.toString() ? `?${params.toString()}` : '';
    return `${getActiveTransferApiBase()}/download/${activeTransferData.id}/zip${qs}`;
  }

  // ---- Share Logic ----
  if (shareAllBtn) {
    shareAllBtn.addEventListener('click', () => {
      shareMultipleFiles(activeTransferData.files || []);
    });
  }

  if (shareNameModalClose) shareNameModalClose.addEventListener('click', () => shareNameModal.classList.remove('active'));

  if (confirmShareZipBtn) {
    confirmShareZipBtn.addEventListener('click', async () => {
      // confirmShareZipBtn is now only used if needed, or we can just hide it
      shareNameModal.classList.remove('active');
    });
  }

  async function copyTextFallback(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (_) {
      return false;
    }
  }

  async function openFallbackShareSheet({ title, subtitle, shareText, shareUrl, downloadUrl }) {
    const copiedOnOpen = await copyTextFallback(shareUrl);

    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:999999;display:flex;align-items:center;justify-content:center;padding:16px;backdrop-filter:blur(2px);';

    const card = document.createElement('div');
    card.style.cssText = 'background:var(--color-bg,#FFFDF8);padding:20px;border-radius:14px;width:100%;max-width:360px;box-shadow:var(--shadow-md);border:1.5px solid var(--color-border,#E5DEC9);display:flex;flex-direction:column;gap:12px;';

    const header = document.createElement('div');
    header.style.cssText = 'display:flex;justify-content:space-between;align-items:center;';
    const heading = document.createElement('h3');
    heading.textContent = title || 'Share Files';
    heading.style.cssText = 'margin:0;font-size:1.05rem;font-weight:700;color:var(--color-text);';
    const closeIcon = document.createElement('button');
    closeIcon.type = 'button';
    closeIcon.innerHTML = '&times;';
    closeIcon.setAttribute('aria-label', 'Close');
    closeIcon.style.cssText = 'background:none;border:none;font-size:1.4rem;line-height:1;cursor:pointer;color:var(--color-text-secondary);padding:2px 6px;';
    header.appendChild(heading);
    header.appendChild(closeIcon);

    const desc = document.createElement('p');
    desc.textContent = subtitle || 'Share the direct download link or save the files directly:';
    desc.style.cssText = 'margin:0;font-size:0.86rem;line-height:1.45;color:var(--color-text-secondary);';

    const linkBox = document.createElement('input');
    linkBox.type = 'text';
    linkBox.readOnly = true;
    linkBox.value = shareUrl;
    linkBox.className = 'form-input';
    linkBox.style.cssText = 'width:100%;box-sizing:border-box;font-size:0.8rem;background:#fff;color:var(--color-text);';
    linkBox.addEventListener('click', () => linkBox.select());

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn btn--primary btn--md';
    copyBtn.style.width = '100%';
    copyBtn.textContent = copiedOnOpen ? 'Link Copied! Tap to Copy Again' : 'Copy Download Link';
    copyBtn.addEventListener('click', async () => {
      const ok = await copyTextFallback(shareUrl);
      copyBtn.textContent = ok ? 'Copied to Clipboard!' : 'Select & Copy Link Above';
    });

    const waBtn = document.createElement('a');
    const isMobileUA = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    const waText = encodeURIComponent(shareText || shareUrl);
    waBtn.href = isMobileUA ? `whatsapp://send?text=${waText}` : `https://api.whatsapp.com/send?text=${waText}`;
    if (!isMobileUA) {
      waBtn.target = '_blank';
      waBtn.rel = 'noopener noreferrer';
    }
    waBtn.className = 'btn btn--outline btn--md';
    waBtn.style.cssText = 'width:100%;text-align:center;text-decoration:none;border-color:#10B981;color:#047857;font-weight:600;';
    waBtn.textContent = 'Share via WhatsApp';

    const closeModal = () => {
      if (document.body.contains(overlay)) document.body.removeChild(overlay);
    };

    const dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.className = 'btn btn--secondary btn--md';
    dlBtn.style.width = '100%';
    dlBtn.textContent = 'Download Directly';
    dlBtn.addEventListener('click', () => {
      closeModal();
      window.location.href = downloadUrl || shareUrl;
    });

    closeIcon.addEventListener('click', closeModal);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeModal();
    });

    card.appendChild(header);
    card.appendChild(desc);
    card.appendChild(linkBox);
    card.appendChild(copyBtn);
    card.appendChild(waBtn);
    if (downloadUrl) card.appendChild(dlBtn);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
  }

  function inferMimeFromFilename(filename) {
    const ext = (filename || '').split('.').pop().toLowerCase();
    if (ext === 'pdf') return 'application/pdf';
    if (['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext)) return 'image/' + ext.replace('jpg', 'jpeg');
    if (ext === 'zip') return 'application/zip';
    if (['txt', 'md', 'csv', 'json', 'c', 'cpp', 'h', 'py', 'java', 'sql'].includes(ext)) return 'text/plain';
    return 'application/octet-stream';
  }

  async function shareMultipleFiles(filesArray) {
    if (!filesArray || filesArray.length === 0) return;

    const zipUrl = getZipDownloadUrl(filesArray.map(f => f.id));
    const absoluteZipUrl = new URL(zipUrl, window.location.origin).href;
    const singleFileDownloadUrl = filesArray.length === 1
      ? new URL(`${getActiveTransferApiBase()}/download/${activeTransferData.id}/${filesArray[0].id}${currentPin ? '?pin=' + encodeURIComponent(currentPin) : ''}`, window.location.origin).href
      : absoluteZipUrl;
    const isOnlineProxy = getActiveTransferApiBase() === '/online-proxy';
    const shareFallbackUrl = isOnlineProxy
      ? (activeTransferData.shortCode
          ? `https://labdrop.online/?code=${encodeURIComponent(activeTransferData.shortCode)}`
          : `https://labdrop.online/t/${encodeURIComponent(activeTransferData.id)}`)
      : singleFileDownloadUrl;

    // Path 1: Inside LabDrop Android APK — trigger true native Android Share Sheet with real files via FileProvider
    if (window.AndroidBridge && typeof window.AndroidBridge.shareFilesFromJson === 'function') {
      const payload = filesArray.map(f => {
        const originalName = f.customName || f.originalName || f.name || 'shared_file';
        const url = `${getActiveTransferApiBase()}/download/${activeTransferData.id}/${f.id}${currentPin ? '?pin=' + encodeURIComponent(currentPin) : ''}`;
        return {
          url: new URL(url, window.location.origin).href,
          name: originalName,
          mimetype: inferMimeFromFilename(originalName)
        };
      });
      window.AndroidBridge.shareFilesFromJson(JSON.stringify(payload), shareFallbackUrl);
      return;
    }

    // Path 2: Browser without navigator.share (e.g. HTTP local Wi-Fi transfer URLs in mobile Chrome)
    if (!navigator.share) {
      const transferLabel = activeTransferData?.transferName || 'LabDrop Files';
      await openFallbackShareSheet({
        title: `Share ${transferLabel}`,
        subtitle: `Direct browser share is restricted on local HTTP connections. Copy the link, send on WhatsApp, or download directly:`,
        shareText: activeTransferData?.shortCode
          ? `Download "${transferLabel}" (Code: ${activeTransferData.shortCode}) on LabDrop:\n${singleFileDownloadUrl}`
          : `Download "${transferLabel}" on LabDrop:\n${singleFileDownloadUrl}`,
        shareUrl: singleFileDownloadUrl,
        downloadUrl: singleFileDownloadUrl
      });
      return;
    }

    // Perform a pre-flight check using empty files to see if the OS accepts these file types natively
    const testFiles = filesArray.map(f => {
        const originalName = f.customName || f.originalName || f.name;
        const type = inferMimeFromFilename(originalName);
        return new File([''], originalName, { type });
    });

    if (!navigator.canShare || !navigator.canShare({ files: testFiles })) {
        // OS rejects sharing this combination of native files natively (common for PDFs on mobile).
        // Instantly fallback to sharing the link, which preserves the user gesture and works 100% of the time!
        try {
            await navigator.share({
                title: 'LabDrop Shared Files',
                text: 'Download LabDrop Shared Files',
                url: singleFileDownloadUrl
            });
        } catch(err) {
            if (err.name !== 'AbortError') {
                await openFallbackShareSheet({
                    title: 'Share LabDrop Files',
                    shareText: `Download LabDrop Files:\n${singleFileDownloadUrl}`,
                    shareUrl: singleFileDownloadUrl,
                    downloadUrl: singleFileDownloadUrl
                });
            }
        }
        return;
    }

    // OS accepted the pre-flight check! We can safely fetch and share natively.
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.4);z-index:99999;display:flex;align-items:center;justify-content:center;flex-direction:column;backdrop-filter:blur(2px);';
    
    const card = document.createElement('div');
    card.style.cssText = 'background:var(--color-bg);padding:24px;border-radius:12px;text-align:center;max-width:300px;width:90%;box-shadow:var(--shadow-md);border:1px solid var(--color-border);';
    
    const text = document.createElement('p');
    text.innerHTML = '<span class="spinner"></span> Fetching files... (0/' + filesArray.length + ')';
    text.style.marginBottom = '16px';
    text.style.color = 'var(--color-text)';
    text.style.fontWeight = '500';
    
    let isCancelled = false;
    const cancelBtn = document.createElement('button');
    cancelBtn.className = 'btn btn--outline btn--sm';
    cancelBtn.style.width = '100%';
    cancelBtn.innerText = 'Cancel';
    cancelBtn.onclick = () => {
        isCancelled = true;
        document.body.removeChild(overlay);
    };
    
    card.appendChild(text);
    card.appendChild(cancelBtn);
    overlay.appendChild(card);
    document.body.appendChild(overlay);

    const shareFiles = [];
    let completed = 0;
    
    try {
        for (const fileObj of filesArray) {
            if (isCancelled) return;
            const originalName = fileObj.customName || fileObj.originalName || fileObj.name;
            const url = `${getActiveTransferApiBase()}/download/${activeTransferData.id}/${fileObj.id}${currentPin ? '?pin=' + encodeURIComponent(currentPin) : ''}`;
            const res = await fetch(url);
            if (!res.ok) throw new Error("Failed to fetch");
            const blob = await res.blob();
            
            const inferred = inferMimeFromFilename(originalName);
            const type = inferred !== 'application/octet-stream' ? inferred : (blob.type || 'application/octet-stream');
            
            shareFiles.push(new File([blob], originalName, { type }));
            completed++;
            text.innerHTML = '<span class="spinner"></span> Fetching files... (' + completed + '/' + filesArray.length + ')';
        }
    } catch(e) {
        if (document.body.contains(overlay)) document.body.removeChild(overlay);
        await window.LabDialog.alert("Failed to fetch files for sharing. They might be too large.");
        return;
    }

    if (isCancelled) return;

    if (navigator.canShare && navigator.canShare({ files: shareFiles })) {
        text.innerHTML = 'Ready to share!';
        const shareBtn = document.createElement('button');
        shareBtn.className = 'btn btn--primary btn--lg';
        shareBtn.style.width = '100%';
        shareBtn.style.marginBottom = '8px';
        shareBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line></svg> Share Now';
        
        shareBtn.onclick = async () => {
            document.body.removeChild(overlay);
            try {
                // Construct a fallback URL just in case the target app (like WhatsApp on iOS) 
                // silently drops the files due to strict MIME type policies (like mixing PDFs and JPGs).
                // This ensures the app still receives text so it doesn't fail with "Empty message".
                await navigator.share({
                    title: 'LabDrop Files',
                    text: `LabDrop Files:\n${singleFileDownloadUrl}`,
                    files: shareFiles
                });
            } catch (err) {
                if (err.name !== 'AbortError') {
                    console.error("Share error:", err);
                    await openFallbackShareSheet({
                        title: 'Share LabDrop Files',
                        shareText: `Download LabDrop Files:\n${singleFileDownloadUrl}`,
                        shareUrl: singleFileDownloadUrl,
                        downloadUrl: singleFileDownloadUrl
                    });
                }
            }
        };
        card.insertBefore(shareBtn, cancelBtn);
    } else {
        // Fallback if final check fails despite pre-flight
        document.body.removeChild(overlay);
        try {
            await navigator.share({
                title: 'LabDrop Shared Files',
                text: 'Download LabDrop Shared Files',
                url: singleFileDownloadUrl
            });
        } catch(err) {
            if (err.name !== 'AbortError') {
                await openFallbackShareSheet({
                    title: 'Share LabDrop Files',
                    shareText: `Download LabDrop Files:\n${singleFileDownloadUrl}`,
                    shareUrl: singleFileDownloadUrl,
                    downloadUrl: singleFileDownloadUrl
                });
            }
        }
    }
  }

  async function shareItem(url, filename) {
      const fileIdMatch = url.match(/\/download\/[^\/]+\/([^\/?]+)/);
      if (fileIdMatch && fileIdMatch[1] !== 'zip') {
          const fileObj = (activeTransferData.files || []).find(f => f.id === fileIdMatch[1]);
          if (fileObj) {
              await shareMultipleFiles([fileObj]);
              return;
          }
      }
      
      const absoluteUrl = new URL(url, window.location.origin).href;
      if (window.AndroidBridge && typeof window.AndroidBridge.shareText === 'function') {
          window.AndroidBridge.shareText(filename || 'LabDrop File', `Download ${filename || 'file'}`, absoluteUrl);
          return;
      }
      if (!navigator.share) {
          await openFallbackShareSheet({
              title: `Share ${filename || 'File'}`,
              shareText: `Download ${filename || 'file'} from LabDrop:\n${absoluteUrl}`,
              shareUrl: absoluteUrl,
              downloadUrl: absoluteUrl
          });
          return;
      }
      try {
          await navigator.share({
              title: filename,
              text: `Download ${filename}`,
              url: absoluteUrl
          });
      } catch (err) {
          if (err?.name !== 'AbortError') {
              await openFallbackShareSheet({
                  title: `Share ${filename || 'File'}`,
                  shareText: `Download ${filename || 'file'} from LabDrop:\n${absoluteUrl}`,
                  shareUrl: absoluteUrl,
                  downloadUrl: absoluteUrl
              });
          }
      }
  }

  // ---- PIN form submit ----
  pinForm.addEventListener('submit', (e) => {
    e.preventDefault();
    currentPin = pinInput.value.trim();
    if (currentPin.length > 0) {
      loadTransfer();
    }
  });

  // ---- Retry button ----
  retryBtn.addEventListener('click', () => loadTransfer(0));

  // ---- Download Options Modal Logic ----
  const downloadModal = document.getElementById('downloadModal');
  const downloadModalClose = document.getElementById('downloadModalClose');
  const downloadModalFileName = document.getElementById('downloadModalFileName');
  const btnDownloadDefault = document.getElementById('btnDownloadDefault');
  const btnDownloadBrowse = document.getElementById('btnDownloadBrowse');
  const downloadLocationFallbackPanel = document.getElementById('downloadLocationFallbackPanel');
  const downloadLocationFallbackNote = document.getElementById('downloadLocationFallbackNote');
  const downloadFallbackNameInput = document.getElementById('downloadFallbackNameInput');
  const btnDownloadFallbackConfirm = document.getElementById('btnDownloadFallbackConfirm');

  let pendingDownload = null;
  let androidDownloadSeq = 0;
  const pendingAndroidDownloads = new Map();

  function resolveDownloadAbsoluteUrl(url) {
    try {
      return new URL(url, window.location.href).href;
    } catch (_) {
      return url;
    }
  }

  function inferDownloadMimeType(filename) {
    const ext = (filename || '').split('.').pop().toLowerCase();
    const mimeMap = {
      zip: 'application/zip',
      pdf: 'application/pdf',
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      webp: 'image/webp',
      gif: 'image/gif',
      svg: 'image/svg+xml',
      txt: 'text/plain',
      log: 'text/plain',
      md: 'text/markdown',
      csv: 'text/csv',
      json: 'application/json',
      html: 'text/html',
      htm: 'text/html',
      css: 'text/css',
      js: 'application/javascript',
      py: 'text/plain',
      java: 'text/plain',
      c: 'text/plain',
      cpp: 'text/plain',
      h: 'text/plain',
      cs: 'text/plain',
      kt: 'text/plain',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      doc: 'application/msword',
      xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      xls: 'application/vnd.ms-excel',
      pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      ppt: 'application/vnd.ms-powerpoint',
      mp4: 'video/mp4',
      mp3: 'audio/mpeg'
    };
    return mimeMap[ext] || 'application/octet-stream';
  }

  function buildPickerAcceptTypes(filename) {
    const parts = (filename || '').split('.');
    if (parts.length < 2) return undefined;
    const ext = parts.pop().toLowerCase();
    const pickerMap = {
      zip: { description: 'ZIP Archive', accept: { 'application/zip': ['.zip'] } },
      pdf: { description: 'PDF Document', accept: { 'application/pdf': ['.pdf'] } },
      png: { description: 'PNG Image', accept: { 'image/png': ['.png'] } },
      jpg: { description: 'JPEG Image', accept: { 'image/jpeg': ['.jpg', '.jpeg'] } },
      jpeg: { description: 'JPEG Image', accept: { 'image/jpeg': ['.jpg', '.jpeg'] } },
      webp: { description: 'WebP Image', accept: { 'image/webp': ['.webp'] } },
      gif: { description: 'GIF Image', accept: { 'image/gif': ['.gif'] } },
      txt: { description: 'Text File', accept: { 'text/plain': ['.txt'] } },
      csv: { description: 'CSV Spreadsheet', accept: { 'text/csv': ['.csv'] } },
      json: { description: 'JSON File', accept: { 'application/json': ['.json'] } },
      docx: { description: 'Word Document', accept: { 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'] } },
      xlsx: { description: 'Excel Spreadsheet', accept: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'] } },
      pptx: { description: 'PowerPoint Presentation', accept: { 'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['.pptx'] } },
      mp4: { description: 'MP4 Video', accept: { 'video/mp4': ['.mp4'] } },
      mp3: { description: 'MP3 Audio', accept: { 'audio/mpeg': ['.mp3'] } }
    };
    return pickerMap[ext] ? [pickerMap[ext]] : undefined;
  }

  function setButtonLoading(btnEl, isLoading) {
    if (!btnEl) return;
    btnEl.style.opacity = isLoading ? '0.55' : '1';
    btnEl.style.pointerEvents = isLoading ? 'none' : 'auto';
  }

  window.__onAndroidDownloadState = function (callbackId, status, filename, message) {
    const entry = pendingAndroidDownloads.get(callbackId);
    if (entry) {
      clearTimeout(entry.timer);
      pendingAndroidDownloads.delete(callbackId);
      setButtonLoading(entry.btnEl, false);
    }
    if (status === 'success') {
      showToast(message || `Saved ${filename || 'file'}`);
    } else if (status === 'cancelled') {
      showToast('Download cancelled');
    } else if (status === 'error') {
      showToast(`Download failed: ${message || 'Unknown error'}`);
    }
  };

  function registerAndroidDownloadCallback(btnEl) {
    const cbId = `dl_${Date.now()}_${++androidDownloadSeq}`;
    const timer = setTimeout(() => {
      const stale = pendingAndroidDownloads.get(cbId);
      if (stale) {
        pendingAndroidDownloads.delete(cbId);
        setButtonLoading(stale.btnEl, false);
      }
    }, 120000);
    pendingAndroidDownloads.set(cbId, { btnEl, timer });
    setButtonLoading(btnEl, true);
    return cbId;
  }

  function triggerBrowserDirectDownload(url, filename, btnEl) {
    const absUrl = resolveDownloadAbsoluteUrl(url);
    if (window.AndroidBridge && typeof window.AndroidBridge.downloadDirect === 'function') {
      const cbId = registerAndroidDownloadCallback(btnEl);
      window.AndroidBridge.downloadDirect(absUrl, filename || '', inferDownloadMimeType(filename), cbId);
      return;
    }

    const a = document.createElement('a');
    a.href = url;
    if (filename) a.setAttribute('download', filename);
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      if (a.parentNode) a.parentNode.removeChild(a);
    }, 1000);
    showToast(`Downloading ${filename || 'file'}...`);
  }

  function applyCustomNameToDownloadUrl(rawUrl, newFilename) {
    try {
      const parsed = new URL(rawUrl, window.location.href);
      if (newFilename) parsed.searchParams.set('name', newFilename);
      return parsed.origin === window.location.origin
        ? parsed.pathname + parsed.search
        : parsed.href;
    } catch (_) {
      return rawUrl;
    }
  }

  function canPickSaveLocation() {
    return Boolean(
      (window.AndroidBridge && typeof window.AndroidBridge.downloadAtLocation === 'function') ||
      typeof window.showSaveFilePicker === 'function'
    );
  }

  // Where no folder picker exists, say so on the button instead of promising one
  function syncLocationButton(canPick) {
    if (!btnDownloadBrowse) return;
    const title = btnDownloadBrowse.querySelector('.download-option-btn__title');
    const sub = btnDownloadBrowse.querySelector('.download-option-btn__sub');
    if (title) title.textContent = canPick ? 'Download at Specific Location' : 'Rename & Download';
    if (sub) sub.textContent = canPick ? 'Browse folders & choose exact save destination' : "Folder picking isn't available here";
  }

  function openDownloadModal(url, filename, btnEl) {
    if (!url || !downloadModal) return;
    const safeName = (filename || 'LabDrop_File').trim();
    pendingDownload = { url, filename: safeName, btnEl };
    syncLocationButton(canPickSaveLocation());

    if (downloadModalFileName) {
      downloadModalFileName.textContent = safeName;
      downloadModalFileName.style.display = 'inline-block';
    }
    if (downloadLocationFallbackPanel) {
      downloadLocationFallbackPanel.style.display = 'none';
    }
    downloadModal.classList.add('active');
  }

  function closeDownloadModal() {
    if (downloadModal) downloadModal.classList.remove('active');
    if (downloadLocationFallbackPanel) downloadLocationFallbackPanel.style.display = 'none';
    pendingDownload = null;
  }

  if (downloadModalClose) downloadModalClose.addEventListener('click', closeDownloadModal);
  if (downloadModal) {
    downloadModal.addEventListener('click', (e) => {
      if (e.target === downloadModal) closeDownloadModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && downloadModal.classList.contains('active')) {
        closeDownloadModal();
      }
    });
  }

  if (btnDownloadDefault) {
    btnDownloadDefault.addEventListener('click', () => {
      if (!pendingDownload || !pendingDownload.url) return;
      const { url, filename, btnEl } = pendingDownload;
      closeDownloadModal();
      triggerBrowserDirectDownload(url, filename, btnEl);
    });
  }

  if (btnDownloadBrowse) {
    btnDownloadBrowse.addEventListener('click', async () => {
      if (!pendingDownload || !pendingDownload.url) return;
      const { url, filename, btnEl } = pendingDownload;

      // 1. Native Android APK SAF location picker (works offline + online in any device folder)
      if (window.AndroidBridge && typeof window.AndroidBridge.downloadAtLocation === 'function') {
        closeDownloadModal();
        const cbId = registerAndroidDownloadCallback(btnEl);
        window.AndroidBridge.downloadAtLocation(
          resolveDownloadAbsoluteUrl(url),
          filename,
          inferDownloadMimeType(filename),
          cbId
        );
        return;
      }

      // 2. Desktop Chrome/Edge/Brave File System Access API
      if (typeof window.showSaveFilePicker === 'function') {
        closeDownloadModal();
        let fileHandle = null;
        let writable = null;
        try {
          const pickerOptions = { suggestedName: filename };
          const types = buildPickerAcceptTypes(filename);
          if (types) pickerOptions.types = types;

          fileHandle = await window.showSaveFilePicker(pickerOptions);
          setButtonLoading(btnEl, true);
          showToast(`Saving ${fileHandle.name || filename}...`);

          const res = await fetch(url, { credentials: 'same-origin' });
          if (!res.ok) throw new Error(`Server returned HTTP ${res.status}`);

          writable = await fileHandle.createWritable();
          if (res.body && typeof res.body.pipeTo === 'function') {
            await res.body.pipeTo(writable);
          } else {
            const blob = await res.blob();
            await writable.write(blob);
            await writable.close();
          }
          writable = null;
          showToast(`Saved "${fileHandle.name || filename}" to selected location!`, 4000);
        } catch (err) {
          if (writable) {
            try { await writable.abort(); } catch (_) {}
          }
          if (err && err.name !== 'AbortError') {
            if (fileHandle && typeof fileHandle.remove === 'function') {
              try { await fileHandle.remove(); } catch (_) {}
            }
            if (window.LabDialog && typeof window.LabDialog.alert === 'function') {
              await window.LabDialog.alert('Could not save to selected location: ' + err.message);
            } else {
              showToast('Save failed: ' + err.message);
            }
          }
        } finally {
          setButtonLoading(btnEl, false);
        }
        return;
      }

      // 3. Fallback for browsers without File System Access API (e.g., Firefox, Safari, Mobile browsers)
      if (downloadLocationFallbackPanel && downloadFallbackNameInput) {
        downloadFallbackNameInput.value = filename;
        if (downloadLocationFallbackNote) {
          const isMobileBrowser = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
          downloadLocationFallbackNote.textContent = isMobileBrowser
            ? "Phone browsers can't pick folders. Use the LabDrop app, or save to Downloads below."
            : "This browser can't pick folders. Rename and save to Downloads below.";
        }
        downloadLocationFallbackPanel.style.display = 'block';
        downloadFallbackNameInput.focus();
      } else {
        closeDownloadModal();
        triggerBrowserDirectDownload(url, filename, btnEl);
      }
    });
  }

  if (btnDownloadFallbackConfirm) {
    btnDownloadFallbackConfirm.addEventListener('click', () => {
      if (!pendingDownload || !pendingDownload.url) return;
      const { url, filename, btnEl } = pendingDownload;
      let chosenName = (downloadFallbackNameInput ? downloadFallbackNameInput.value : '').trim() || filename;
      const origExtMatch = filename.match(/\.[^.]+$/);
      if (origExtMatch && !chosenName.toLowerCase().endsWith(origExtMatch[0].toLowerCase())) {
        chosenName += origExtMatch[0];
      }
      const updatedUrl = applyCustomNameToDownloadUrl(url, chosenName);
      closeDownloadModal();
      triggerBrowserDirectDownload(updatedUrl, chosenName, btnEl);
    });
  }

  // ---- LabDrop AI Assistant Logic ----
  const aiModal = document.getElementById('aiModal');
  const aiModalClose = document.getElementById('aiModalClose');

  const aiFileSelect = document.getElementById('aiFileSelect');
  const aiDirectFileInput = document.getElementById('aiDirectFileInput');

  const aiExamType = document.getElementById('aiExamType');
  const aiSecondaryOption = document.getElementById('aiSecondaryOption');
  const aiSecondaryLabel = document.getElementById('aiSecondaryLabel');
  const aiCustomLines = document.getElementById('aiCustomLines');
  const aiDifficulty = aiSecondaryOption;
  const aiSummaryLength = aiSecondaryOption;

  const aiMediaWarningBanner = document.getElementById('aiMediaWarningBanner');
  const aiMediaWarningText = document.getElementById('aiMediaWarningText');
  const btnForceViva = document.getElementById('btnForceViva');

  const btnRunViva = document.getElementById('btnRunViva');
  const btnRegenViva = document.getElementById('btnRegenViva');
  const vivaResult = document.getElementById('vivaResult');
  const vivaOutput = document.getElementById('vivaOutput');
  const vivaBadge = document.getElementById('vivaBadge');
  const btnCopyViva = document.getElementById('btnCopyViva');

  const vivaChatMessages = document.getElementById('vivaChatMessages');
  const vivaChatForm = document.getElementById('vivaChatForm');
  const vivaChatInput = document.getElementById('vivaChatInput');
  if (vivaChatInput) {
    vivaChatInput.setAttribute('autocomplete', 'off');
    vivaChatInput.setAttribute('autocorrect', 'off');
    vivaChatInput.setAttribute('autocapitalize', 'off');
    vivaChatInput.setAttribute('spellcheck', 'false');
    vivaChatInput.setAttribute('data-lpignore', 'true');
  }
  const vivaChatSubmitBtn = document.getElementById('vivaChatSubmitBtn');

  const aiLoadingSpinner = document.getElementById('aiLoadingSpinner');
  const aiLoadingText = document.getElementById('aiLoadingText');

  // Collapsible Viva Setup Panel (Transfer Page)
  const vivaConfigPanelTransfer = document.getElementById('vivaConfigPanelTransfer');
  const vivaConfigHeaderTransfer = document.getElementById('vivaConfigHeaderTransfer');
  const vivaConfigToggleTextTransfer = document.getElementById('vivaConfigToggleTextTransfer');
  const btnToggleVivaConfigTransfer = document.getElementById('btnToggleVivaConfigTransfer');
  const btnRunVivaCompactTransfer = document.getElementById('btnRunVivaCompactTransfer');
  const vivaConfigBadgeTransfer = document.getElementById('vivaConfigBadgeTransfer');

  function setVivaConfigCollapsedTransfer(shouldCollapse) {
    if (!vivaConfigPanelTransfer) return;
    if (shouldCollapse) {
      vivaConfigPanelTransfer.classList.add('collapsed');
      if (vivaConfigToggleTextTransfer) vivaConfigToggleTextTransfer.textContent = 'Edit';
      if (btnRunVivaCompactTransfer) btnRunVivaCompactTransfer.style.display = 'inline-flex';
      const examVal = aiExamType ? aiExamType.value : 'viva';
      const secVal = aiSecondaryOption ? aiSecondaryOption.value : 'medium';
      if (vivaConfigBadgeTransfer) vivaConfigBadgeTransfer.textContent = `${(aiExamType && aiExamType.selectedOptions[0] ? aiExamType.selectedOptions[0].textContent.trim() : examVal)} · ${(aiSecondaryOption && aiSecondaryOption.selectedOptions[0] ? aiSecondaryOption.selectedOptions[0].textContent.trim() : secVal)}`;
    } else {
      vivaConfigPanelTransfer.classList.remove('collapsed');
      if (vivaConfigToggleTextTransfer) vivaConfigToggleTextTransfer.textContent = 'Hide';
      if (btnRunVivaCompactTransfer) btnRunVivaCompactTransfer.style.display = 'none';
    }
  }

  function toggleVivaConfigTransfer() {
    if (!vivaConfigPanelTransfer) return;
    const isCurrentlyCollapsed = vivaConfigPanelTransfer.classList.contains('collapsed');
    setVivaConfigCollapsedTransfer(!isCurrentlyCollapsed);
  }

  if (btnToggleVivaConfigTransfer) {
    btnToggleVivaConfigTransfer.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleVivaConfigTransfer();
    });
  }
  if (vivaConfigHeaderTransfer) {
    vivaConfigHeaderTransfer.addEventListener('click', () => {
      toggleVivaConfigTransfer();
    });
  }
  if (btnRunVivaCompactTransfer) {
    btnRunVivaCompactTransfer.addEventListener('click', (e) => {
      e.stopPropagation();
      runViva(false);
    });
  }

  let directUploadedFiles = []; // array of { name, content, size, isMedia }
  let lastGeneratedExamOutput = '';
  let vivaConversationHistory = [];

  // Dynamic Exam Mode vs Summary Length Switcher
  window.updateAiSecondaryDropdown = function(actionType) {
    const secSelect = document.getElementById('aiSecondaryOption');
    const secLabel = document.getElementById('aiSecondaryLabel');
    const customInput = document.getElementById('aiCustomLines');
    const runBtn = document.getElementById('btnRunViva');

    if (!secSelect) return;
    const isSummarize = actionType === 'summarize';

    if (secLabel) {
      secLabel.textContent = isSummarize ? 'Summary length' : 'Difficulty';
    }

    if (isSummarize) {
      secSelect.innerHTML = `
        <option value="short">Short (5 lines)</option>
        <option value="medium" selected>Medium (20 lines)</option>
        <option value="large">Large (50 lines)</option>
        <option value="custom">Custom (Let user fill this number)</option>
      `;
      if (runBtn) runBtn.textContent = 'Generate Summary';
      if (customInput) customInput.style.display = 'none';
    } else {
      secSelect.innerHTML = `
        <option value="easy">Easy (Fundamentals)</option>
        <option value="medium" selected>Medium (Lab Standard)</option>
        <option value="hard">Hard (Advanced Traps)</option>
        <option value="extreme">Extreme (Compiler & Internals)</option>
      `;
      if (runBtn) runBtn.textContent = 'Generate';
      if (customInput) customInput.style.display = 'none';
    }
  };

  window.handleAiSecondaryChange = function(val) {
    const customInput = document.getElementById('aiCustomLines');
    const examSelect = document.getElementById('aiExamType');
    const isSummarize = examSelect && examSelect.value === 'summarize';
    if (customInput) {
      const isCustom = isSummarize && val === 'custom';
      customInput.style.display = isCustom ? 'block' : 'none';
      if (isCustom) {
        customInput.focus();
      }
    }
  };

  if (aiExamType) {
    aiExamType.addEventListener('change', () => window.updateAiSecondaryDropdown(aiExamType.value));
  }

  if (aiSecondaryOption) {
    aiSecondaryOption.addEventListener('change', () => window.handleAiSecondaryChange(aiSecondaryOption.value));
  }

  function isMediaFilename(name = '') {
    return /\.(png|jpe?g|gif|webp|svg|bmp|ico|mp4|mov|avi|mkv|webm|mp3|wav|ogg|m4a|zip|tar|gz|rar|7z)$/i.test(name);
  }

  function populateAiFiles(preselectedFileId = null) {
    if (!activeTransferData) return;
    const allFiles = activeTransferData.files || [];

    if (aiFileSelect) {
      aiFileSelect.innerHTML = '';

      if (allFiles.length === 0 && directUploadedFiles.length === 0) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = 'No files uploaded in this transfer yet.';
        aiFileSelect.appendChild(opt);
        checkSelectedMediaWarning();
        return;
      }

      // If multiple files, provide "All Files in Transfer" option
      if (allFiles.length > 1) {
        const opt = document.createElement('option');
        opt.value = 'ALL';
        opt.textContent = `All Files in Transfer (${allFiles.length} files)`;
        aiFileSelect.appendChild(opt);
      }

      // Transfer files
      allFiles.forEach((f, idx) => {
        const displayName = f.customName || f.originalName || f.name || `File ${idx + 1}`;
        const opt = document.createElement('option');
        opt.value = f.id;
        opt.textContent = `${displayName} (${formatBytes(f.size)})`;
        aiFileSelect.appendChild(opt);
      });

      // Direct local files
      directUploadedFiles.forEach((df, idx) => {
        const opt = document.createElement('option');
        opt.value = `direct_${idx}`;
        opt.textContent = `[Local] ${df.name} (${formatBytes(df.size)})`;
        aiFileSelect.appendChild(opt);
      });

      if (preselectedFileId && Array.from(aiFileSelect.options).some(o => o.value === preselectedFileId)) {
        aiFileSelect.value = preselectedFileId;
      } else if (allFiles.length === 1) {
        aiFileSelect.value = allFiles[0].id;
      }
    }

    checkSelectedMediaWarning();
  }

  function getSelectedFiles() {
    if (!aiFileSelect) {
      return { transferFileIds: [], localFiles: [], allSelectedNames: [], count: 0, isMediaOnly: false };
    }

    const val = aiFileSelect.value;
    const allFiles = (activeTransferData && activeTransferData.files) || [];
    const transferFileIds = [];
    const localFiles = [];
    const allSelectedNames = [];
    let allSelectedAreMedia = true;

    if (val === 'ALL') {
      allFiles.forEach(f => {
        transferFileIds.push(f.id);
        const name = f.customName || f.originalName || f.name;
        allSelectedNames.push(name);
        if (!isMediaFilename(name) && f.category !== 'image' && f.category !== 'video' && f.category !== 'audio') {
          allSelectedAreMedia = false;
        }
      });
      directUploadedFiles.forEach(df => {
        localFiles.push(df);
        allSelectedNames.push(df.name);
        if (!isMediaFilename(df.name)) {
          allSelectedAreMedia = false;
        }
      });
    } else if (val && val.startsWith('direct_')) {
      const idx = parseInt(val.replace('direct_', ''), 10);
      const df = directUploadedFiles[idx];
      if (df) {
        localFiles.push(df);
        allSelectedNames.push(df.name);
        if (!isMediaFilename(df.name)) {
          allSelectedAreMedia = false;
        }
      }
    } else if (val) {
      const f = allFiles.find(x => x.id === val);
      if (f) {
        transferFileIds.push(f.id);
        const name = f.customName || f.originalName || f.name;
        allSelectedNames.push(name);
        if (!isMediaFilename(name) && f.category !== 'image' && f.category !== 'video' && f.category !== 'audio') {
          allSelectedAreMedia = false;
        }
      }
    }

    const totalCount = transferFileIds.length + localFiles.length;
    if (totalCount === 0) {
      allSelectedAreMedia = false;
    }

    return {
      transferFileIds,
      localFiles,
      allSelectedNames,
      count: totalCount,
      isMediaOnly: totalCount > 0 && allSelectedAreMedia
    };
  }

  function checkSelectedMediaWarning() {
    if (!aiMediaWarningBanner) return;
    const selection = getSelectedFiles();
    if (selection.isMediaOnly) {
      aiMediaWarningText.textContent = `Selected file(s) [${selection.allSelectedNames.join(', ')}] appear to be images, logos, or media assets that don't typically require viva questions.`;
      aiMediaWarningBanner.style.display = 'flex';
    } else {
      aiMediaWarningBanner.style.display = 'none';
    }
  }

  if (aiFileSelect) {
    aiFileSelect.addEventListener('change', checkSelectedMediaWarning);
  }

  // Local file upload directly into AI modal (supports text, PDF, and diagram images)
  if (aiDirectFileInput) {
    aiDirectFileInput.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      if (files.length === 0) return;

      for (const file of files) {
        const isPdf = file.name.toLowerCase().endsWith('.pdf');
        const isImg = /\.(png|jpe?g|webp)$/i.test(file.name);
        const isMedia = isMediaFilename(file.name) && !isImg;

        if (isPdf || isImg) {
          try {
            const dataUrl = await readFileAsDataURL(file);
            const base64 = dataUrl.split(',')[1] || '';
            directUploadedFiles.push({
              name: file.name,
              content: '',
              size: file.size,
              isPdf,
              pdfBase64: isPdf ? base64 : null,
              isImage: isImg,
              imageBase64: isImg ? base64 : null,
              mimeType: isPdf ? 'application/pdf' : file.type || 'image/png',
              isMedia: false
            });
          } catch (err) {
            console.error('Failed to read visual file:', err);
          }
        } else if (isMedia) {
          directUploadedFiles.push({
            name: file.name,
            content: '',
            size: file.size,
            isMedia: true
          });
        } else {
          try {
            const text = await readFileAsText(file);
            directUploadedFiles.push({
              name: file.name,
              content: text,
              size: file.size,
              isMedia: false
            });
          } catch (err) {
            console.error('Failed to read local file:', err);
          }
        }
      }

      aiDirectFileInput.value = '';
      populateAiFiles();
      if (directUploadedFiles.length > 0 && aiFileSelect) {
        aiFileSelect.value = `direct_${directUploadedFiles.length - 1}`;
        checkSelectedMediaWarning();
      }
    });
  }

  function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result || '');
      reader.onerror = () => reject(new Error('Failed to read file as DataURL'));
      reader.readAsDataURL(file);
    });
  }

  function readFileAsText(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result || '');
      reader.onerror = () => resolve('');
      reader.readAsText(file.slice(0, 50 * 1024));
    });
  }

  /**
   * Convert LaTeX math markup and raw ASCII symbol tokens into clean, authentic Unicode characters
   * (e.g. $\rightarrow$, \rightarrow, -> become →, \Rightarrow becomes ⇒, \leq becomes ≤, \mathcal{O}(N) becomes O(N))
   * Preserves code inside ```...``` code blocks and inline code `...`.
   */
  function convertLatexAndTextSymbolsToUnicode(text) {
    if (!text || typeof text !== 'string') return text || '';

    const parts = text.split(/(```[\s\S]*?```|`[^`\n]*`)/g);

    return parts.map((part, idx) => {
      if (idx % 2 === 1) return part;

      let s = part;

      // 1. Arrows (LaTeX and text)
      s = s.replace(/\$?\s*\\(?:rightarrow|to|longrightarrow)\s*\$?/g, '→');
      s = s.replace(/\$?\s*\\(?:leftarrow|gets|longleftarrow)\s*\$?/g, '←');
      s = s.replace(/\$?\s*\\(?:leftrightarrow|longleftrightarrow)\s*\$?/g, '↔');
      s = s.replace(/\$?\s*\\(?:Rightarrow|implies|Longrightarrow)\s*\$?/g, '⇒');
      s = s.replace(/\$?\s*\\(?:Leftarrow|Longleftarrow)\s*\$?/g, '⇐');
      s = s.replace(/\$?\s*\\(?:Leftrightarrow|iff|Longleftrightarrow)\s*\$?/g, '⇔');
      s = s.replace(/\$?\s*\\(?:uparrow)\s*\$?/g, '↑');
      s = s.replace(/\$?\s*\\(?:downarrow)\s*\$?/g, '↓');
      s = s.replace(/\$?\s*\\(?:updownarrow)\s*\$?/g, '↕');
      s = s.replace(/\$?\s*\\(?:mapsto)\s*\$?/g, '↦');
      s = s.replace(/\$?\s*\\(?:hookrightarrow)\s*\$?/g, '↪');
      s = s.replace(/\$?\s*\\(?:hookleftarrow)\s*\$?/g, '↩');
      s = s.replace(/\$?\s*\\(?:nearrow)\s*\$?/g, '↗');
      s = s.replace(/\$?\s*\\(?:searrow)\s*\$?/g, '↘');
      s = s.replace(/\$?\s*\\(?:swarrow)\s*\$?/g, '↙');
      s = s.replace(/\$?\s*\\(?:nwarrow)\s*\$?/g, '↖');

      // Text arrows with spacing (outside code blocks)
      s = s.replace(/(\s+)-->(\s+)/g, '$1→$2');
      s = s.replace(/(\s+)->(\s+)/g, '$1→$2');
      s = s.replace(/(\s+)<--(\s+)/g, '$1←$2');
      s = s.replace(/(\s+)<-(\s+)/g, '$1←$2');
      s = s.replace(/(\s+)<->(\s+)/g, '$1↔$2');
      s = s.replace(/(\s+)==>(\s+)/g, '$1⇒$2');
      s = s.replace(/(\s+)=>(\s+)/g, '$1⇒$2');
      s = s.replace(/(\s+)<=(\s+)/g, '$1⇐$2');
      s = s.replace(/(\s+)<=>(\s+)/g, '$1⇔$2');

      // 2. Comparisons & Relations
      s = s.replace(/\$?\s*\\(?:leq?|le)\s*\$?/g, '≤');
      s = s.replace(/\$?\s*\\(?:geq?|ge)\s*\$?/g, '≥');
      s = s.replace(/\$?\s*\\(?:neq?|ne)\s*\$?/g, '≠');
      s = s.replace(/\$?\s*\\(?:approx)\s*\$?/g, '≈');
      s = s.replace(/\$?\s*\\(?:equiv)\s*\$?/g, '≡');
      s = s.replace(/\$?\s*\\(?:sim)\s*\$?/g, '∼');
      s = s.replace(/\$?\s*\\(?:propto)\s*\$?/g, '∝');
      s = s.replace(/\$?\s*\\(?:ll)\s*\$?/g, '≪');
      s = s.replace(/\$?\s*\\(?:gg)\s*\$?/g, '≫');

      // 3. Arithmetic & Operations
      s = s.replace(/\$?\s*\\(?:times)\s*\$?/g, '×');
      s = s.replace(/\$?\s*\\(?:div)\s*\$?/g, '÷');
      s = s.replace(/\$?\s*\\(?:pm)\s*\$?/g, '±');
      s = s.replace(/\$?\s*\\(?:mp)\s*\$?/g, '∓');
      s = s.replace(/\$?\s*\\(?:cdot|bullet)\s*\$?/g, '•');
      s = s.replace(/\$?\s*\\(?:dots|cdots|ldots)\s*\$?/g, '…');
      s = s.replace(/\$?\s*\\(?:circ|degree)\s*\$?/g, '°');
      s = s.replace(/\$?\s*\\sqrt\{([^}]+)\}\s*\$?|\$?\s*\\sqrt\(([^)]+)\)\s*\$?/g, '√($1$2)');
      s = s.replace(/\$?\s*\\(?:sqrt)\s*\$?/g, '√');
      s = s.replace(/\$?\s*\\frac\{([^}]+)\}\{([^}]+)\}\s*\$?/g, '($1 / $2)');

      // 4. Sets & Logic
      s = s.replace(/\$?\s*\\(?:in)\s*\$?/g, '∈');
      s = s.replace(/\$?\s*\\(?:notin)\s*\$?/g, '∉');
      s = s.replace(/\$?\s*\\(?:subset)\s*\$?/g, '⊂');
      s = s.replace(/\$?\s*\\(?:subseteq)\s*\$?/g, '⊆');
      s = s.replace(/\$?\s*\\(?:supset)\s*\$?/g, '⊃');
      s = s.replace(/\$?\s*\\(?:supseteq)\s*\$?/g, '⊇');
      s = s.replace(/\$?\s*\\(?:cap)\s*\$?/g, '∩');
      s = s.replace(/\$?\s*\\(?:cup)\s*\$?/g, '∪');
      s = s.replace(/\$?\s*\\(?:forall)\s*\$?/g, '∀');
      s = s.replace(/\$?\s*\\(?:exists)\s*\$?/g, '∃');
      s = s.replace(/\$?\s*\\(?:nexists)\s*\$?/g, '∄');
      s = s.replace(/\$?\s*\\(?:emptyset|varnothing)\s*\$?/g, '∅');
      s = s.replace(/\$?\s*\\(?:infty)\s*\$?/g, '∞');
      s = s.replace(/\$?\s*\\(?:neg|lnot)\s*\$?/g, '¬');
      s = s.replace(/\$?\s*\\(?:land|wedge)\s*\$?/g, '∧');
      s = s.replace(/\$?\s*\\(?:lor|vee)\s*\$?/g, '∨');

      // 5. Complexity & Notation
      s = s.replace(/\$?\s*\\mathcal\{O\}\((.*?)\)\s*\$?|\$?\s*\\mathcal\{O\}\s*\$?|\$?\s*\\mathcal\s*O\s*\$?/g, (m, p1) => p1 ? `O(${p1})` : 'O');
      s = s.replace(/\$?\s*\\Omega\((.*?)\)\s*\$?|\$?\s*\\Omega\s*\$?/g, (m, p1) => p1 ? `Ω(${p1})` : 'Ω');
      s = s.replace(/\$?\s*\\Theta\((.*?)\)\s*\$?|\$?\s*\\Theta\s*\$?/g, (m, p1) => p1 ? `Θ(${p1})` : 'Θ');

      // 6. Greek Letters
      s = s.replace(/\$?\s*\\(?:alpha)\s*\$?/g, 'α');
      s = s.replace(/\$?\s*\\(?:beta)\s*\$?/g, 'β');
      s = s.replace(/\$?\s*\\(?:gamma)\s*\$?/g, 'γ');
      s = s.replace(/\$?\s*\\(?:Gamma)\s*\$?/g, 'Γ');
      s = s.replace(/\$?\s*\\(?:delta)\s*\$?/g, 'δ');
      s = s.replace(/\$?\s*\\(?:Delta)\s*\$?/g, 'Δ');
      s = s.replace(/\$?\s*\\(?:epsilon|varepsilon)\s*\$?/g, 'ε');
      s = s.replace(/\$?\s*\\(?:theta)\s*\$?/g, 'θ');
      s = s.replace(/\$?\s*\\(?:Theta)\s*\$?/g, 'Θ');
      s = s.replace(/\$?\s*\\(?:lambda)\s*\$?/g, 'λ');
      s = s.replace(/\$?\s*\\(?:Lambda)\s*\$?/g, 'Λ');
      s = s.replace(/\$?\s*\\(?:mu)\s*\$?/g, 'µ');
      s = s.replace(/\$?\s*\\(?:pi)\s*\$?/g, 'π');
      s = s.replace(/\$?\s*\\(?:Pi)\s*\$?/g, 'Π');
      s = s.replace(/\$?\s*\\(?:sigma)\s*\$?/g, 'σ');
      s = s.replace(/\$?\s*\\(?:Sigma|sum)\s*\$?/g, 'Σ');
      s = s.replace(/\$?\s*\\(?:prod)\s*\$?/g, '∏');
      s = s.replace(/\$?\s*\\(?:tau)\s*\$?/g, 'τ');
      s = s.replace(/\$?\s*\\(?:phi)\s*\$?/g, 'φ');
      s = s.replace(/\$?\s*\\(?:Phi)\s*\$?/g, 'Φ');
      s = s.replace(/\$?\s*\\(?:omega)\s*\$?/g, 'ω');
      s = s.replace(/\$?\s*\\(?:Omega)\s*\$?/g, 'Ω');

      // 7. Unwrap simple residual inline math: e.g. `$N$` -> `N`, `$E$` -> `E`, `$k = 1$` -> `k = 1`
      s = s.replace(/\$([^$\n]+)\$/g, '$1');

      return s;
    }).join('');
  }

  // Client-side ad, promotional text & emoji stripping safeguard with Unicode symbol translation
  function stripAiAdsClient(text, allowEmojis = false) {
    if (!text || typeof text !== 'string') return text || '';
    let cleaned = text
      .replace(/(?:---\s*)?(?:Support\s+Pollinations(?:\.AI)?|🌸\s*Ad\s*🌸|Powered by Pollinations(?:\.AI)?|Support our mission to keep AI accessible)[\s\S]*$/gi, '')
      .replace(/\n\s*(?:🌸\s*)?(?:Ad|Sponsored|Advertisement)[:\s][^\n]*/gi, '')
      .replace(/\n\s*Powered by [^\n]*/gi, '')
      .replace(/\n\s*Support [A-Za-z0-9_.-]+ AI[^\n]*/gi, '')
      .trim();

    if (!allowEmojis) {
      cleaned = cleaned.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '')
        // keep indentation inside fenced code blocks
        .split(/(```[\s\S]*?```)/g)
        .map((part, i) => (i % 2 === 1 ? part : part.replace(/[ \t]{2,}/g, ' ').replace(/\n[ \t]+/g, '\n')))
        .join('')
        .replace(/#+\s+(?=[#\n])/g, '')
        .trim();
    }

    return convertLatexAndTextSymbolsToUnicode(cleaned);
  }

  function openAiModal(tabOrFileId = null, maybeFileId = null) {
    if (!activeTransferData) return;
    const preselectedFileId = maybeFileId || (tabOrFileId !== 'viva' && tabOrFileId !== 'flowchart' ? tabOrFileId : null);
    populateAiFiles(preselectedFileId);
    if (aiExamType && typeof window.updateAiSecondaryDropdown === 'function') {
      window.updateAiSecondaryDropdown(aiExamType.value);
    }
    if (typeof renderVivaChips === 'function') {
      renderVivaChips(lastGeneratedExamOutput ? (aiExamType && aiExamType.value === 'summarize' ? 'summarize' : 'viva') : 'initial');
    }
    // Also populate lab record file select
    if (typeof populateLabRecordSourceSelect === 'function') {
      populateLabRecordSourceSelect();
    }
    aiModal.classList.add('active');
    document.body.classList.add('ai-sidepanel-open');
  }

  function closeAiModal() {
    aiModal.classList.remove('active');
    document.body.classList.remove('ai-sidepanel-open');
  }

  // Open / toggle modal from trigger buttons (Action bar circular button & Floating bot button)
  const openModalBtns = document.querySelectorAll('.open-ai-modal-btn');
  openModalBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      if (aiModal && aiModal.classList.contains('active')) {
        closeAiModal();
      } else {
        openAiModal();
      }
    });
  });

  if (aiModalClose) {
    aiModalClose.addEventListener('click', closeAiModal);
  }

  // Close sidepanel on Escape key
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && aiModal && aiModal.classList.contains('active')) {
      closeAiModal();
    }
  });

  // Desktop Side Panel Left-Edge Resize Handler
  (function initDesktopTransferSidepanelResize() {
    const dialog = document.getElementById('aiModalWindow');
    if (!dialog) return;
    const resizer = dialog.querySelector('.ai-sidepanel-resize-edge');
    if (!resizer) return;

    let isResizing = false;

    resizer.addEventListener('mousedown', (e) => {
      if (window.innerWidth < 1024) return;
      isResizing = true;
      resizer.classList.add('resizing');
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'col-resize';

      function onMouseMove(ev) {
        if (!isResizing) return;
        const newWidth = Math.max(380, Math.min(window.innerWidth * 0.65, window.innerWidth - ev.clientX));
        document.documentElement.style.setProperty('--ai-sidepanel-width', `${newWidth}px`);
      }

      function onMouseUp() {
        if (isResizing) {
          isResizing = false;
          resizer.classList.remove('resizing');
          document.body.style.userSelect = '';
          document.body.style.cursor = '';
          window.removeEventListener('mousemove', onMouseMove);
          window.removeEventListener('mouseup', onMouseUp);
        }
      }

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    });
  })();

  // ============================================================
  // Tab Switching Logic (Lab Record vs Viva & Exam Prep)
  // ============================================================
  const tabBtnLabRecord = document.getElementById('tabBtnLabRecord');
  const tabBtnViva = document.getElementById('tabBtnViva');
  const tabContentLabRecord = document.getElementById('tabContentLabRecord');
  const tabContentViva = document.getElementById('tabContentViva');

  function switchAiTab(tabName) {
    // Update buttons
    document.querySelectorAll('.ai-tab-bar .ai-tab-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    // Update content
    document.querySelectorAll('#aiModalBody > .ai-tab-content').forEach(panel => {
      panel.classList.remove('active');
    });
    if (tabName === 'labrecord' && tabContentLabRecord) {
      tabContentLabRecord.classList.add('active');
    } else if (tabContentViva) {
      tabContentViva.classList.add('active');
    }
  }

  if (tabBtnLabRecord) tabBtnLabRecord.addEventListener('click', () => switchAiTab('labrecord'));
  if (tabBtnViva) tabBtnViva.addEventListener('click', () => switchAiTab('viva'));

  // ============================================================
  // Lab Record Tab — Full Functionality (Transfer Page)
  // ============================================================
  const labRecordConfigView = document.getElementById('labRecordConfigViewTransfer');
  const labRecordLoadingState = document.getElementById('labRecordLoadingStateTransfer');
  const labRecordResultView = document.getElementById('labRecordResultViewTransfer');
  const labRecordOutput = document.getElementById('labRecordOutputTransfer');
  const labRecordAlert = document.getElementById('labRecordAlertTransfer');
  const labRecordAlertText = document.getElementById('labRecordAlertTextTransfer');
  const labRecordAlertClose = document.getElementById('labRecordAlertCloseTransfer');
  const labRecordSourceSelect = document.getElementById('labRecordSourceSelectTransfer');
  const labRecordUploadBtn = document.getElementById('labRecordUploadBtnTransfer');
  const labRecordFileInput = document.getElementById('labRecordFileInputTransfer');
  const btnRunLabRecordT = document.getElementById('btnRunLabRecordTransfer');
  const btnCopyLabRecordMdT = document.getElementById('btnCopyLabRecordMdTransfer');
  const btnCopyLabRecordRichT = document.getElementById('btnCopyLabRecordRichTransfer');
  const btnReconfigureLabRecordT = document.getElementById('btnReconfigureLabRecordTransfer');
  const labRecordChatMessages = document.getElementById('labRecordChatMessagesTransfer');
  const labRecordChatForm = document.getElementById('labRecordChatFormTransfer');
  const labRecordChatInput = document.getElementById('labRecordChatInputTransfer');
  if (labRecordChatInput) {
    labRecordChatInput.setAttribute('autocomplete', 'off');
    labRecordChatInput.setAttribute('autocorrect', 'off');
    labRecordChatInput.setAttribute('autocapitalize', 'off');
    labRecordChatInput.setAttribute('spellcheck', 'false');
    labRecordChatInput.setAttribute('data-lpignore', 'true');
  }
  const labRecordChatSubmitBtn = document.getElementById('labRecordChatSubmitBtnTransfer');
  const selectedSectionsCountT = document.getElementById('selectedSectionsCountTransfer');

  // Collapsible Lab Record Setup Panel (Transfer Page)
  const labRecordConfigHeaderTransfer = document.getElementById('labRecordConfigHeaderTransfer');
  const labRecordConfigToggleTextTransfer = document.getElementById('labRecordConfigToggleTextTransfer');
  const btnToggleLabRecordConfigTransfer = document.getElementById('btnToggleLabRecordConfigTransfer');
  const btnRunLabRecordCompactTransfer = document.getElementById('btnRunLabRecordCompactTransfer');
  const labRecordConfigBadgeTransfer = document.getElementById('labRecordConfigBadgeTransfer');

  function setLabRecordConfigCollapsedTransfer(shouldCollapse) {
    if (!labRecordConfigView) return;
    if (shouldCollapse) {
      labRecordConfigView.classList.add('collapsed');
      if (labRecordConfigToggleTextTransfer) labRecordConfigToggleTextTransfer.textContent = 'Edit';
      if (btnRunLabRecordCompactTransfer) btnRunLabRecordCompactTransfer.style.display = 'inline-flex';
      const checked = document.querySelectorAll('input[name="labSectionTransfer"]:checked');
      if (labRecordConfigBadgeTransfer) labRecordConfigBadgeTransfer.textContent = `${checked.length} / 12 Sections`;
    } else {
      labRecordConfigView.classList.remove('collapsed');
      if (labRecordConfigToggleTextTransfer) labRecordConfigToggleTextTransfer.textContent = 'Hide';
      if (btnRunLabRecordCompactTransfer) btnRunLabRecordCompactTransfer.style.display = 'none';
    }
  }

  function toggleLabRecordConfigTransfer() {
    if (!labRecordConfigView) return;
    const isCurrentlyCollapsed = labRecordConfigView.classList.contains('collapsed');
    setLabRecordConfigCollapsedTransfer(!isCurrentlyCollapsed);
  }

  if (btnToggleLabRecordConfigTransfer) {
    btnToggleLabRecordConfigTransfer.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleLabRecordConfigTransfer();
    });
  }
  if (labRecordConfigHeaderTransfer) {
    labRecordConfigHeaderTransfer.addEventListener('click', () => {
      toggleLabRecordConfigTransfer();
    });
  }
  if (btnRunLabRecordCompactTransfer) {
    btnRunLabRecordCompactTransfer.addEventListener('click', (e) => {
      e.stopPropagation();
      runLabRecordTransfer();
    });
  }

  let labRecordExternalFiles = [];
  let currentLabRecord = null;
  let currentLabRecordMarkdown = '';
  let labRecordConversationHistory = [];
  let labRecordLoadingTimer = null;

  const LAB_SECTION_PRESETS = {
    full: ['aim', 'requirements', 'apparatus', 'description', 'algorithm', 'flowchart', 'procedure', 'program', 'table', 'precautions', 'output', 'result'],
    observation: ['aim', 'algorithm', 'flowchart', 'program', 'output', 'result'],
    theory_code: ['aim', 'description', 'program', 'output'],
    flowchart_table: ['aim', 'algorithm', 'flowchart', 'table', 'output'],
    custom: []
  };

  function updateLabRecordSectionCount() {
    const checked = document.querySelectorAll('input[name="labSectionTransfer"]:checked');
    if (selectedSectionsCountT) selectedSectionsCountT.textContent = `${checked.length} / 12 selected`;
  }

  function applyLabRecordPreset(presetKey) {
    const checkboxes = document.querySelectorAll('input[name="labSectionTransfer"]');
    const targets = LAB_SECTION_PRESETS[presetKey] || [];
    if (presetKey !== 'custom') {
      checkboxes.forEach(cb => { cb.checked = targets.includes(cb.value); });
    }
    document.querySelectorAll('#presetContainerTransfer .preset-chip').forEach(chip => {
      chip.classList.toggle('active', chip.dataset.preset === presetKey);
    });
    updateLabRecordSectionCount();
  }

  // Preset chips
  document.querySelectorAll('#presetContainerTransfer .preset-chip').forEach(chip => {
    chip.addEventListener('click', () => applyLabRecordPreset(chip.dataset.preset));
  });

  // Checkbox change
  document.querySelectorAll('input[name="labSectionTransfer"]').forEach(cb => {
    cb.addEventListener('change', () => {
      document.querySelectorAll('#presetContainerTransfer .preset-chip').forEach(chip => {
        chip.classList.toggle('active', chip.dataset.preset === 'custom');
      });
      updateLabRecordSectionCount();
    });
  });

  // Populate source select from transfer files
  function populateLabRecordSourceSelect(preferredName) {
    if (!labRecordSourceSelect) return;
    labRecordSourceSelect.innerHTML = '';
    const allFiles = (activeTransferData.files || []).concat(labRecordExternalFiles.map(f => ({ originalName: f.name, id: '__local__' + f.name })));
    allFiles.forEach((f, i) => {
      const opt = document.createElement('option');
      opt.value = f.id || i;
      opt.textContent = f.originalName || f.name;
      opt.dataset.isLocal = f.id && f.id.startsWith('__local__') ? 'true' : 'false';
      if (preferredName && (f.originalName || f.name) === preferredName) opt.selected = true;
      labRecordSourceSelect.appendChild(opt);
    });
  }

  // Upload button
  if (labRecordUploadBtn && labRecordFileInput) {
    labRecordUploadBtn.addEventListener('click', () => labRecordFileInput.click());
    labRecordFileInput.addEventListener('change', (e) => {
      const files = Array.from(e.target.files || []);
      if (files.length > 0) {
        labRecordExternalFiles.push(files[0]);
        populateLabRecordSourceSelect(files[0].name);
      }
    });
  }

  // Show/hide alerts
  function showLabRecordAlert(msg) {
    if (labRecordAlert && labRecordAlertText) {
      labRecordAlertText.textContent = msg;
      labRecordAlert.style.display = 'flex';
    }
  }
  function clearLabRecordAlert() {
    if (labRecordAlert) labRecordAlert.style.display = 'none';
  }
  if (labRecordAlertClose) labRecordAlertClose.addEventListener('click', clearLabRecordAlert);

  // Read file content
  async function getLabRecordFilePayload() {
    if (!labRecordSourceSelect || labRecordSourceSelect.options.length === 0) {
      throw new Error('No source code file available. Please upload a code file.');
    }
    const selectedOpt = labRecordSourceSelect.options[labRecordSourceSelect.selectedIndex];
    const isLocal = selectedOpt.dataset.isLocal === 'true';
    const filename = selectedOpt.textContent;

    if (isLocal) {
      const localFile = labRecordExternalFiles.find(f => f.name === filename);
      if (!localFile) throw new Error('Uploaded file not found.');
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const isPdf = localFile.name.toLowerCase().endsWith('.pdf');
          const isImg = /\.(png|jpe?g|webp)$/i.test(localFile.name);
          const isDocx = /\.(docx|doc)$/i.test(localFile.name);
          if (isPdf || isImg || isDocx) {
            const base64 = btoa(new Uint8Array(reader.result).reduce((d, b) => d + String.fromCharCode(b), ''));
            if (isDocx) {
              resolve({ codeContent: `[Attached Word Document: ${localFile.name}]`, filename: localFile.name, docxBase64: base64, isDocx: true });
            } else if (isPdf) {
              resolve({ codeContent: '', filename: localFile.name, pdfBase64: base64 });
            } else {
              resolve({ codeContent: '', filename: localFile.name, imageBase64: base64, mimeType: localFile.type });
            }
          } else {
            resolve({ codeContent: reader.result, filename: localFile.name });
          }
        };
        reader.onerror = () => reject(new Error('Failed to read file.'));
        const isPdf = localFile.name.toLowerCase().endsWith('.pdf');
        const isImg = /\.(png|jpe?g|webp)$/i.test(localFile.name);
        const isDocx = /\.(docx|doc)$/i.test(localFile.name);
        if (isPdf || isImg || isDocx) reader.readAsArrayBuffer(localFile);
        else reader.readAsText(localFile);
      });
    } else {
      // Transfer file — fetch from server
      const fileId = selectedOpt.value;
      const tf = (activeTransferData.files || []).find(f => f.id === fileId);
      if (!tf) throw new Error('Transfer file not found.');

      const headers = {};
      if (currentPin) headers['x-transfer-pin'] = currentPin;
      
      const apiBase = getActiveTransferApiBase();
      const res = await fetch(`${apiBase}/download/${activeTransferData.id}/${tf.id}${currentPin ? '?pin=' + encodeURIComponent(currentPin) : ''}`, { headers });
      if (!res.ok) throw new Error('Failed to download file from transfer.');
      
      const blob = await res.blob();
      const isPdf = tf.originalName.toLowerCase().endsWith('.pdf');
      const isImg = /\.(png|jpe?g|webp)$/i.test(tf.originalName);
      const isDocx = /\.(docx|doc)$/i.test(tf.originalName);
      
      if (isPdf || isImg || isDocx) {
        const arrayBuf = await blob.arrayBuffer();
        const base64 = btoa(new Uint8Array(arrayBuf).reduce((d, b) => d + String.fromCharCode(b), ''));
        if (isDocx) return { codeContent: `[Attached Word Document: ${tf.originalName}]`, filename: tf.originalName, docxBase64: base64, isDocx: true };
        if (isPdf) return { codeContent: '', filename: tf.originalName, pdfBase64: base64 };
        return { codeContent: '', filename: tf.originalName, imageBase64: base64, mimeType: tf.mimeType || blob.type };
      } else {
        const text = await blob.text();
        return { codeContent: text, filename: tf.originalName };
      }
    }
  }

  // Loading messages
  const labRecordLoadingQuotes = [
    'You can share files <strong>without logging in</strong> or signing up',
    '<strong>Instant Transfer:</strong> Send files to your lab PC using a <strong>6-digit PIN</strong> or <strong>QR code</strong>',
    '<strong>Zero-Trace Privacy:</strong> Uploaded files are <strong>automatically deleted after 30 minutes</strong>',
    '<strong>1-Click Lab Records:</strong> Turn code or diagrams into full <strong>academic lab observation sheets</strong>',
    '<strong>Oral Viva Voce Prep:</strong> Get <strong>60-second elevator pitches</strong>, viva traps & model answers',
    '<strong>Auto Mermaid Flowcharts:</strong> Automatically draw <strong>interactive visual SVG diagrams</strong>',
    '<strong>Multi-Diagram Vision:</strong> PDF scanner detects & breaks down <strong>every diagram separately</strong>',
    '<strong>Custom Sizing:</strong> Generate <strong>Brief (1-page)</strong>, Standard, or Detailed academic reports',
    '<strong>Cross-Device Sync:</strong> Seamless transfer across your <strong>phone, tablet, and lab PC</strong>',
    '<strong>Word & Docs Ready:</strong> Copy formatted academic tables and code with <strong>1 single click</strong>',
    '<strong>Zero Setup:</strong> Native support for <strong>C, C++, Java, Python, SQL</strong> & multi-page PDFs',
    '<strong>University A4 Print:</strong> Pre-formatted with <strong>Aim, Algorithm, Tables & Precautions</strong>'
  ];

  function startLabRecordLoadingCycle() {
    stopLabRecordLoadingCycle();
    const msgEl = document.getElementById('labRecordLoadingMsgTransfer');
    if (!msgEl) return;
    let idx = 0;
    msgEl.innerHTML = labRecordLoadingQuotes[0];
    labRecordLoadingTimer = setInterval(() => {
      idx = (idx + 1) % labRecordLoadingQuotes.length;
      msgEl.style.opacity = '0.3';
      setTimeout(() => {
        msgEl.innerHTML = labRecordLoadingQuotes[idx];
        msgEl.style.opacity = '1';
      }, 200);
    }, 2600);
  }

  function stopLabRecordLoadingCycle() {
    if (labRecordLoadingTimer) { clearInterval(labRecordLoadingTimer); labRecordLoadingTimer = null; }
  }

  // Generate Lab Record
  async function runLabRecordTransfer() {
    clearLabRecordAlert();
    const checkedBoxes = Array.from(document.querySelectorAll('input[name="labSectionTransfer"]:checked')).map(cb => cb.value);
    if (checkedBoxes.length === 0) {
      showLabRecordAlert('Please select at least one section.');
      return;
    }

    let payloadData;
    try {
      payloadData = await getLabRecordFilePayload();
    } catch (err) {
      showLabRecordAlert(err.message);
      return;
    }

    // Show loading & auto-collapse setup panel
    setLabRecordConfigCollapsedTransfer(true);
    if (labRecordResultView) labRecordResultView.style.display = 'none';
    if (labRecordLoadingState) labRecordLoadingState.style.display = 'block';
    startLabRecordLoadingCycle();

    const onlineAiBase = IS_ANDROID_APP ? ONLINE_API_BASE : '';
    try {
      const res = await fetch(`${onlineAiBase}/api/ai/lab-record`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          codeContent: payloadData.codeContent || '',
          filename: payloadData.filename || 'program',
          selectedSections: checkedBoxes,
          studentDetails: { expNo: '1', subject: 'Practical Lab', studentName: '', rollNo: '', date: new Date().toLocaleDateString('en-GB') },
          engine: 'auto',
          pdfBase64: payloadData.pdfBase64 || null,
          imageBase64: payloadData.imageBase64 || null,
          docxBase64: payloadData.docxBase64 || null,
          mimeType: payloadData.mimeType || null
        })
      });

      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to generate Lab Record.');

      currentLabRecord = data;
      let rawMd = data.markdown || '';
      if (data.mermaidCode && !rawMd.includes(data.mermaidCode)) {
        rawMd += `\n\n## Visual Flowchart / Diagram\n\`\`\`mermaid\n${data.mermaidCode}\n\`\`\`\n`;
      }
      currentLabRecordMarkdown = stripAiAdsClient(rawMd, false);

      // Render result
      stopLabRecordLoadingCycle();
      if (labRecordLoadingState) labRecordLoadingState.style.display = 'none';
      if (labRecordResultView) labRecordResultView.style.display = 'block';
      if (labRecordOutput) {
        labRecordOutput.innerHTML = window.marked ? window.marked.parse(currentLabRecordMarkdown) : currentLabRecordMarkdown;
      }

      // Add generation notice to chat
      if (labRecordChatMessages) {
        labRecordChatMessages.style.display = 'flex';
        const notice = document.createElement('div');
        notice.className = 'ai-chat-bot-bubble';
        notice.innerHTML = '<strong>Lab Record generated!</strong> Ask me anything about this record — expand theory, simplify algorithm, add test cases, etc.';
        labRecordChatMessages.appendChild(notice);
        labRecordChatMessages.scrollTop = labRecordChatMessages.scrollHeight;
      }

      labRecordConversationHistory = [
        { role: 'model', content: currentLabRecordMarkdown }
      ];

    } catch (err) {
      stopLabRecordLoadingCycle();
      if (labRecordLoadingState) labRecordLoadingState.style.display = 'none';
      if (labRecordConfigView) labRecordConfigView.style.display = 'block';
      showLabRecordAlert(err.message);
    }
  }

  if (btnRunLabRecordT) btnRunLabRecordT.addEventListener('click', runLabRecordTransfer);

  // Reconfigure
  if (btnReconfigureLabRecordT) {
    btnReconfigureLabRecordT.addEventListener('click', () => {
      if (labRecordResultView) labRecordResultView.style.display = 'none';
      if (labRecordConfigView) labRecordConfigView.style.display = 'block';
      setLabRecordConfigCollapsedTransfer(false);
    });
  }

  // Copy Markdown
  if (btnCopyLabRecordMdT) {
    btnCopyLabRecordMdT.addEventListener('click', async () => {
      if (!currentLabRecordMarkdown) return;
      try {
        await navigator.clipboard.writeText(currentLabRecordMarkdown);
        const orig = btnCopyLabRecordMdT.textContent;
        btnCopyLabRecordMdT.textContent = 'Copied!';
        setTimeout(() => btnCopyLabRecordMdT.textContent = orig, 2000);
      } catch (e) {}
    });
  }

  // Copy for Word
  if (btnCopyLabRecordRichT) {
    btnCopyLabRecordRichT.addEventListener('click', async () => {
      if (!labRecordOutput) return;
      try {
        const html = labRecordOutput.innerHTML;
        const blob = new Blob([html], { type: 'text/html' });
        await navigator.clipboard.write([new ClipboardItem({ 'text/html': blob, 'text/plain': new Blob([labRecordOutput.innerText], { type: 'text/plain' }) })]);
        const orig = btnCopyLabRecordRichT.textContent;
        btnCopyLabRecordRichT.textContent = 'Copied!';
        setTimeout(() => btnCopyLabRecordRichT.textContent = orig, 2000);
      } catch (e) {}
    });
  }

  // Lab Record Chat
  async function sendLabRecordChatMessage(customPrompt = null) {
    const text = (customPrompt || (labRecordChatInput ? labRecordChatInput.value : '')).trim();
    if (!text) return;
    if (labRecordChatInput) labRecordChatInput.value = '';

    // Auto-collapse setup panel to provide maximum chat room
    setLabRecordConfigCollapsedTransfer(true);

    if (labRecordChatMessages) {
      labRecordChatMessages.style.display = 'flex';
    }

    // User bubble
    const userMsg = document.createElement('div');
    userMsg.className = 'ai-chat-user-bubble';
    userMsg.textContent = text;
    if (labRecordChatMessages) labRecordChatMessages.appendChild(userMsg);

    // Bot thinking bubble
    const botMsg = document.createElement('div');
    botMsg.className = 'ai-chat-bot-bubble';
    botMsg.innerHTML = '<span class="spinner" style="width: 14px; height: 14px; display: inline-block; vertical-align: middle; margin-right: 6px;"></span> Thinking...';
    if (labRecordChatMessages) {
      labRecordChatMessages.appendChild(botMsg);
      labRecordChatMessages.scrollTop = labRecordChatMessages.scrollHeight;
    }

    if (labRecordChatSubmitBtn) labRecordChatSubmitBtn.disabled = true;

    try {
      const selection = getSelectedFiles();
      let chatDirectFiles = selection.localFiles || [];
      let chatFileIds = selection.transferFileIds || [];

      if (chatFileIds.length === 0 && chatDirectFiles.length === 0) {
        try {
          const payload = await getLabRecordFilePayload();
          if (payload) {
            chatDirectFiles = [{
              name: payload.filename,
              content: payload.codeContent || '',
              pdfBase64: payload.pdfBase64 || null,
              imageBase64: payload.imageBase64 || null,
              mimeType: payload.mimeType || null
            }];
          }
        } catch (_) {}
      }

      const data = await callAiAnalyze({
        action: 'chat',
        prompt: text,
        fileIds: chatFileIds,
        directFiles: chatDirectFiles,
        conversationHistory: labRecordConversationHistory,
        previousOutput: currentLabRecordMarkdown
      });

      const isEmojiWanted = /emoji|emoticon|smileys|use emojis|with emojis|add emojis/i.test(text);
      const cleanedChat = stripAiAdsClient(data.result, isEmojiWanted);
      labRecordConversationHistory.push({ role: 'user', content: text });
      labRecordConversationHistory.push({ role: 'model', content: cleanedChat });

      botMsg.innerHTML = window.marked ? window.marked.parse(cleanedChat) : cleanedChat;
    } catch (err) {
      botMsg.innerHTML = `<span style="color: var(--color-danger);">Error: ${err.message}</span>`;
    } finally {
      if (labRecordChatSubmitBtn) labRecordChatSubmitBtn.disabled = false;
      if (labRecordChatMessages) labRecordChatMessages.scrollTop = labRecordChatMessages.scrollHeight;
    }
  }

  if (labRecordChatForm) {
    labRecordChatForm.addEventListener('submit', (e) => {
      e.preventDefault();
      sendLabRecordChatMessage();
    });
  }

  // Lab Record chat chips
  document.querySelectorAll('.lab-record-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      const prompt = btn.dataset.prompt;
      if (prompt && labRecordChatInput) {
        labRecordChatInput.value = prompt;
        sendLabRecordChatMessage(prompt);
      }
    });
  });

  // Helper to call backend AI endpoint with robust non-JSON response handling
  async function callAiAnalyze(payload) {
    const body = {
      transferId: activeTransferData.id,
      ...payload
    };
    const headers = { 'Content-Type': 'application/json' };
    if (currentPin) {
      headers['x-transfer-pin'] = currentPin;
    }

    const onlineAiBase = IS_ANDROID_APP ? ONLINE_API_BASE : '';
    const res = await fetch(`${onlineAiBase}/api/ai/analyze`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body)
    });

    let data;
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      data = await res.json();
    } else {
      const text = await res.text();
      let errorMsg = `Server error (${res.status})`;
      if (res.status === 413) {
        errorMsg = 'Uploaded files are too large to process. Please select smaller or fewer files.';
      } else if (text) {
        const cleanText = text.replace(/<[^>]*>/g, '').trim();
        if (cleanText) errorMsg += `: ${cleanText.slice(0, 160)}`;
      }
      throw new Error(errorMsg);
    }

    if (!res.ok || data.error) {
      throw new Error(data.error || 'AI processing request failed.');
    }
    return data;
  }

  // ---- Viva & Exam Prep & Summary Handler ----
  async function runViva(isForceful = false) {
    const selection = getSelectedFiles();
    if (selection.count === 0) {
      await window.LabDialog.alert('Please select at least one file from the checklist.');
      return;
    }

    // Media guardrail check
    if (selection.isMediaOnly && !isForceful) {
      checkSelectedMediaWarning();
      return;
    }

    if (vivaResult) vivaResult.style.display = 'none';
    const isSummarize = aiExamType && aiExamType.value === 'summarize';

    // Auto-collapse setup panel to provide maximum chat/result room
    setVivaConfigCollapsedTransfer(true);

    let aiLoadingTimer = null;
    const aiLoadingQuotes = [
      'You can share files <strong>without logging in</strong> or signing up',
      '<strong>Instant Transfer:</strong> Send files to your lab PC using a <strong>6-digit PIN</strong> or <strong>QR code</strong>',
      '<strong>Zero-Trace Privacy:</strong> Uploaded files are <strong>automatically deleted after 30 minutes</strong>',
      '<strong>1-Click Lab Records:</strong> Turn code or diagrams into full <strong>academic lab observation sheets</strong>',
      '<strong>Oral Viva Voce Prep:</strong> Get <strong>60-second elevator pitches</strong>, viva traps & model answers',
      '<strong>Auto Mermaid Flowcharts:</strong> Automatically draw <strong>interactive visual SVG diagrams</strong>',
      '<strong>Multi-Diagram Vision:</strong> PDF scanner detects & breaks down <strong>every diagram separately</strong>',
      '<strong>Custom Sizing:</strong> Generate <strong>Brief (1-page)</strong>, Standard, or Detailed academic reports',
      '<strong>Cross-Device Sync:</strong> Seamless transfer across your <strong>phone, tablet, and lab PC</strong>',
      '<strong>Word & Docs Ready:</strong> Copy formatted academic tables and code with <strong>1 single click</strong>',
      '<strong>Zero Setup:</strong> Native support for <strong>C, C++, Java, Python, SQL</strong> & multi-page PDFs',
      '<strong>University A4 Print:</strong> Pre-formatted with <strong>Aim, Algorithm, Tables & Precautions</strong>'
    ];

    function startAiLoadingCycle() {
      if (aiLoadingTimer) clearInterval(aiLoadingTimer);
      const dynamicEl = document.getElementById('aiLoadingDynamicMsg');
      const titleEl = document.getElementById('aiLoadingTitle');
      if (titleEl) {
        titleEl.textContent = isSummarize ? 'Summarizing your file...' : 'Preparing your questions...';
      }
      if (!dynamicEl) return;
      let qIdx = 0;
      dynamicEl.innerHTML = aiLoadingQuotes[0];
      aiLoadingTimer = setInterval(() => {
        qIdx = (qIdx + 1) % aiLoadingQuotes.length;
        if (dynamicEl) {
          dynamicEl.style.opacity = '0.3';
          setTimeout(() => {
            dynamicEl.innerHTML = aiLoadingQuotes[qIdx];
            dynamicEl.style.opacity = '1';
          }, 200);
        }
      }, 2600);
    }

    function stopAiLoadingCycle() {
      if (aiLoadingTimer) {
        clearInterval(aiLoadingTimer);
        aiLoadingTimer = null;
      }
    }

    if (aiLoadingText) {
      aiLoadingText.textContent = isForceful 
        ? 'Forcefully analyzing file & formulating technical questions...' 
        : (isSummarize ? 'Generating structured summary with Gemini AI...' : 'Consulting Gemini AI to prepare high-scoring Exam & Viva questions...');
    }
    aiLoadingSpinner.style.display = 'block';
    startAiLoadingCycle();
    aiLoadingSpinner.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    const examType = aiExamType ? aiExamType.value : 'viva';
    const secondaryVal = aiSecondaryOption ? aiSecondaryOption.value : 'medium';
    const difficulty = !isSummarize ? secondaryVal : 'medium';
    const lengthType = isSummarize ? secondaryVal : 'medium';
    const customLines = aiCustomLines ? (parseInt(aiCustomLines.value, 10) || 15) : 15;

    try {
      const data = await callAiAnalyze({
        action: 'exam_prep',
        fileIds: selection.transferFileIds,
        directFiles: selection.localFiles,
        examType,
        difficulty,
        lengthType,
        customLines,
        force: !!isForceful
      });

      stopAiLoadingCycle();
      aiLoadingSpinner.style.display = 'none';

      if (data.needsForce) {
        aiMediaWarningText.textContent = data.warning || 'This file appears to be a non-study document or media asset that does not typically require viva questions.';
        if (btnForceViva) {
          btnForceViva.textContent = data.isNonStudyOnly ? 'Formulate Viva Questions Anyway' : 'Create Viva Questions Forcefully';
        }
        aiMediaWarningBanner.style.display = 'flex';
        return;
      }

      aiMediaWarningBanner.style.display = 'none';
      const cleanedExam = stripAiAdsClient(data.result, false);
      lastGeneratedExamOutput = cleanedExam;
      vivaConversationHistory = [];

      // Update badge
      if (vivaBadge) {
        if (examType === 'summarize') {
          const lenLabels = {
            short: 'Short (5 lines)',
            medium: 'Medium (20 lines)',
            large: 'Large (50 lines)',
            custom: `Custom (${customLines} lines)`
          };
          vivaBadge.textContent = `Technical Summary · ${lenLabels[lengthType] || lengthType} · ${selection.count} file(s)`;
        } else {
          const typeLabels = {
            viva: 'Viva questions',
            internal_20: '20-mark internal test',
            semester_100: '100-mark semester paper',
            rapid_fire: 'Quick flashcards'
          };
          const diffLabels = {
            easy: 'Easy',
            medium: 'Medium',
            hard: 'Hard',
            extreme: 'Extreme'
          };
          vivaBadge.textContent = `${typeLabels[examType] || 'Exam Prep'} · ${diffLabels[difficulty] || difficulty} · ${selection.count} file(s)`;
        }
      }

      vivaResult.style.display = 'block';

      if (window.marked) {
        vivaOutput.innerHTML = window.marked.parse(cleanedExam);
      } else {
        vivaOutput.textContent = cleanedExam;
      }

      // Inform chat feed of the generated content without wiping user history
      if (vivaChatMessages) {
        const initialPlaceholder = vivaChatMessages.querySelector('.ai-chat-placeholder');
        if (initialPlaceholder) initialPlaceholder.remove();

        const genNotice = document.createElement('div');
        genNotice.style.cssText = 'color: #B45309; font-size: 0.82rem; text-align: center; padding: 8px 12px; background: rgba(245, 158, 11, 0.1); border-radius: var(--radius-sm); font-weight: 600; border: 1px dashed rgba(245, 158, 11, 0.3);';
        genNotice.innerHTML = `<strong>${isSummarize ? 'Summary generated above!' : 'Exam & Viva questions generated above!'}</strong> You can ask follow-up questions below.`;
        vivaChatMessages.appendChild(genNotice);
        vivaChatMessages.scrollTop = vivaChatMessages.scrollHeight;
      }

      if (typeof renderVivaChips === 'function') {
        renderVivaChips(isSummarize ? 'summarize' : 'viva');
      }

      // Scroll to result
      vivaResult.scrollIntoView({ behavior: 'smooth', block: 'start' });

    } catch (err) {
      stopAiLoadingCycle();
      aiLoadingSpinner.style.display = 'none';
      await window.LabDialog.alert((isSummarize ? 'Summary generation failed: ' : 'Exam Prep generation failed: ') + err.message);
    }
  }

  if (btnRunViva) btnRunViva.addEventListener('click', () => runViva(false));
  if (btnRegenViva) btnRegenViva.addEventListener('click', () => runViva(false));
  if (btnForceViva) btnForceViva.addEventListener('click', () => runViva(true));

  if (btnCopyViva) {
    btnCopyViva.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(vivaOutput.innerText);
        const originalText = btnCopyViva.textContent;
        btnCopyViva.textContent = 'Copied!';
        setTimeout(() => btnCopyViva.textContent = originalText, 2000);
      } catch (err) {
        window.LabDialog.alert('Failed to copy to clipboard.');
      }
    });
  }

  // ---- Slidable & Resizable Modal Window Implementation ----
  function initDraggableResizableModal() {
    const modalWindow = document.getElementById('aiModalWindow');
    const modalHeader = document.getElementById('aiModalHeader');
    const resetBtn = document.getElementById('aiModalResetPos');

    if (!modalWindow || !modalHeader) return;

    let isDragging = false;
    let dragStartX, dragStartY, initialLeft, initialTop;

    function resetModalPosition() {
      modalWindow.style.left = '';
      modalWindow.style.top = '';
      modalWindow.style.width = '';
      modalWindow.style.height = '';
      modalWindow.style.position = '';
      modalWindow.style.maxWidth = '';
      modalWindow.style.maxHeight = '';
      document.documentElement.style.setProperty('--ai-sidepanel-width', '480px');
    }

    if (resetBtn) {
      resetBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        resetModalPosition();
      });
    }

    // Mouse Dragging
    modalHeader.addEventListener('mousedown', (e) => {
      if (window.innerWidth >= 1024) return;
      if (e.target.closest('.modal__close') || e.target.tagName === 'BUTTON') return;
      isDragging = true;
      modalHeader.style.cursor = 'grabbing';

      const rect = modalWindow.getBoundingClientRect();
      modalWindow.style.position = 'fixed';
      modalWindow.style.left = `${rect.left}px`;
      modalWindow.style.top = `${rect.top}px`;
      modalWindow.style.margin = '0';

      dragStartX = e.clientX;
      dragStartY = e.clientY;
      initialLeft = rect.left;
      initialTop = rect.top;

      function onMouseMove(moveEvent) {
        if (!isDragging) return;
        const dx = moveEvent.clientX - dragStartX;
        const dy = moveEvent.clientY - dragStartY;

        let newLeft = initialLeft + dx;
        let newTop = initialTop + dy;

        const maxLeft = window.innerWidth - modalWindow.offsetWidth;
        const maxTop = window.innerHeight - modalWindow.offsetHeight;
        newLeft = Math.max(5, Math.min(maxLeft - 5, newLeft));
        newTop = Math.max(5, Math.min(maxTop - 5, newTop));

        modalWindow.style.left = `${newLeft}px`;
        modalWindow.style.top = `${newTop}px`;
      }

      function onMouseUp() {
        isDragging = false;
        modalHeader.style.cursor = 'move';
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
      }

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    });

    // Touch Dragging
    modalHeader.addEventListener('touchstart', (e) => {
      if (window.innerWidth >= 1024) return;
      if (e.target.closest('.modal__close') || e.target.tagName === 'BUTTON') return;
      const touch = e.touches[0];
      isDragging = true;

      const rect = modalWindow.getBoundingClientRect();
      modalWindow.style.position = 'fixed';
      modalWindow.style.left = `${rect.left}px`;
      modalWindow.style.top = `${rect.top}px`;
      modalWindow.style.margin = '0';

      dragStartX = touch.clientX;
      dragStartY = touch.clientY;
      initialLeft = rect.left;
      initialTop = rect.top;

      function onTouchMove(moveEvent) {
        if (!isDragging) return;
        const t = moveEvent.touches[0];
        const dx = t.clientX - dragStartX;
        const dy = t.clientY - dragStartY;

        let newLeft = initialLeft + dx;
        let newTop = initialTop + dy;

        const maxLeft = window.innerWidth - modalWindow.offsetWidth;
        const maxTop = window.innerHeight - modalWindow.offsetHeight;
        newLeft = Math.max(0, Math.min(maxLeft, newLeft));
        newTop = Math.max(0, Math.min(maxTop, newTop));

        modalWindow.style.left = `${newLeft}px`;
        modalWindow.style.top = `${newTop}px`;
      }

      function onTouchEnd() {
        isDragging = false;
        window.removeEventListener('touchmove', onTouchMove);
        window.removeEventListener('touchend', onTouchEnd);
      }

      window.addEventListener('touchmove', onTouchMove, { passive: false });
      window.addEventListener('touchend', onTouchEnd);
    }, { passive: true });

    // Multi-directional Resizing
    const resizers = modalWindow.querySelectorAll('.ai-resizer');
    resizers.forEach(resizer => {
      resizer.addEventListener('mousedown', (e) => {
        if (window.innerWidth >= 1024) return;
        e.preventDefault();
        e.stopPropagation();

        const dir = resizer.getAttribute('data-dir');
        const startX = e.clientX;
        const startY = e.clientY;
        const rect = modalWindow.getBoundingClientRect();

        modalWindow.style.position = 'fixed';
        modalWindow.style.left = `${rect.left}px`;
        modalWindow.style.top = `${rect.top}px`;
        modalWindow.style.margin = '0';

        const startWidth = rect.width;
        const startHeight = rect.height;
        const startLeft = rect.left;
        const startTop = rect.top;

        function onResize(moveEvent) {
          const dx = moveEvent.clientX - startX;
          const dy = moveEvent.clientY - startY;

          let newWidth = startWidth;
          let newHeight = startHeight;
          let newLeft = startLeft;
          let newTop = startTop;

          const minW = 320;
          const minH = 340;

          if (dir.includes('e')) {
            newWidth = Math.max(minW, startWidth + dx);
          }
          if (dir.includes('s')) {
            newHeight = Math.max(minH, startHeight + dy);
          }
          if (dir.includes('w')) {
            const possibleW = startWidth - dx;
            if (possibleW >= minW) {
              newWidth = possibleW;
              newLeft = startLeft + dx;
            }
          }
          if (dir.includes('n')) {
            const possibleH = startHeight - dy;
            if (possibleH >= minH) {
              newHeight = possibleH;
              newTop = startTop + dy;
            }
          }

          modalWindow.style.width = `${newWidth}px`;
          modalWindow.style.height = `${newHeight}px`;
          modalWindow.style.left = `${newLeft}px`;
          modalWindow.style.top = `${newTop}px`;
        }

        function stopResize() {
          window.removeEventListener('mousemove', onResize);
          window.removeEventListener('mouseup', stopResize);
        }

        window.addEventListener('mousemove', onResize);
        window.addEventListener('mouseup', stopResize);
      });
    });
  }

  initDraggableResizableModal();

  if (btnCopyViva) {
    btnCopyViva.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(vivaOutput.innerText);
        const originalText = btnCopyViva.textContent;
        btnCopyViva.textContent = 'Copied!';
        setTimeout(() => btnCopyViva.textContent = originalText, 2000);
      } catch (err) {
        window.LabDialog.alert('Failed to copy to clipboard.');
      }
    });
  }

  // ---- Follow-Up & Direct Chat in Viva Tab ----
  function renderVivaChips(type = 'initial') {
    // Quick prompt chips removed
  }

  // Initial binding for any static chips
  const vivaChips = document.querySelectorAll('.viva-chip');
  vivaChips.forEach(btn => {
    btn.addEventListener('click', () => {
      const prompt = btn.dataset.prompt;
      if (prompt && vivaChatInput) {
        vivaChatInput.value = prompt;
        sendVivaChatMessage(prompt);
      }
    });
  });

  async function sendVivaChatMessage(customPrompt = null) {
    const text = (customPrompt || (vivaChatInput ? vivaChatInput.value : '')).trim();
    if (!text) return;
    if (vivaChatInput) vivaChatInput.value = '';

    // Auto-collapse setup panel to provide maximum chat room
    setVivaConfigCollapsedTransfer(true);

    // Make messages container visible
    if (vivaChatMessages) {
      vivaChatMessages.style.display = 'flex';
      const initialPlaceholder = vivaChatMessages.querySelector('.ai-chat-placeholder');
      if (initialPlaceholder) {
        initialPlaceholder.remove();
      }
    }

    // Append user bubble
    const userMsg = document.createElement('div');
    userMsg.className = 'ai-chat-user-bubble';
    userMsg.textContent = text;
    if (vivaChatMessages) vivaChatMessages.appendChild(userMsg);

    // Append loading bot bubble
    const botMsg = document.createElement('div');
    botMsg.style.cssText = 'align-self: flex-start; background: var(--color-bg-secondary); border: 1px solid var(--color-border); padding: 10px 14px; border-radius: 12px 12px 12px 2px; font-size: 0.86rem; max-width: 90%; word-break: break-word; line-height: 1.5; text-align: left;';
    botMsg.innerHTML = '<span class="spinner" style="width: 14px; height: 14px; display: inline-block; vertical-align: middle; margin-right: 6px;"></span> Thinking...';
    if (vivaChatMessages) {
      vivaChatMessages.appendChild(botMsg);
      vivaChatMessages.scrollTop = vivaChatMessages.scrollHeight;
    }

    if (vivaChatSubmitBtn) vivaChatSubmitBtn.disabled = true;

    const selection = getSelectedFiles();

    try {
      const data = await callAiAnalyze({
        action: 'chat',
        prompt: text,
        fileIds: selection.transferFileIds,
        directFiles: selection.localFiles,
        conversationHistory: vivaConversationHistory,
        previousOutput: lastGeneratedExamOutput
      });

      const isEmojiWanted = /emoji|emoticon|smileys|use emojis|with emojis|add emojis/i.test(text);
      const cleanedVivaChat = stripAiAdsClient(data.result, isEmojiWanted);
      vivaConversationHistory.push({ role: 'user', content: text });
      vivaConversationHistory.push({ role: 'model', content: cleanedVivaChat });

      if (window.marked) {
        botMsg.innerHTML = window.marked.parse(cleanedVivaChat);
      } else {
        botMsg.textContent = cleanedVivaChat;
      }
    } catch (err) {
      botMsg.innerHTML = `<span style="color: var(--color-danger);">Error: ${escapeHtml(err.message)}</span>`;
    } finally {
      if (vivaChatSubmitBtn) vivaChatSubmitBtn.disabled = false;
      if (vivaChatMessages) vivaChatMessages.scrollTop = vivaChatMessages.scrollHeight;
      const scrollArea = document.getElementById('tabContentVivaScroll');
      if (scrollArea) scrollArea.scrollTop = scrollArea.scrollHeight;
    }
  }

  if (vivaChatForm) {
    vivaChatForm.addEventListener('submit', (e) => {
      e.preventDefault();
      sendVivaChatMessage();
    });
  }

  // ---- Auto-sync & Instant Live Updates for Appended Files ----
  let isRefreshing = false;

  function applyUpdatedTransferData(incomingData, notifyOnNew = true) {
    if (!incomingData) return;
    let data = incomingData;
    if (data.transfer && (!data.files || !data.fileCount)) {
      data = Object.assign({}, data.transfer, data);
    }

    if (!activeTransferData) {
      activeTransferData = data;
      renderTransfer();
      return;
    }

    // Re-apply receiver local file renames
    const mergedFiles = (data.files || []).map(f => {
      const savedCustom = receiverCustomNames.get(f.id);
      return savedCustom ? Object.assign({}, f, { customName: savedCustom }) : f;
    });
    data.files = mergedFiles;
    data._apiBase = data._apiBase !== undefined ? data._apiBase : activeTransferData._apiBase;

    const prevFiles = activeTransferData.files || [];
    const prevIds = prevFiles.map(f => f.id);
    const prevIdSet = new Set(prevIds);
    const newIds = mergedFiles.map(f => f.id);
    const addedFiles = mergedFiles.filter(f => !prevIdSet.has(f.id));

    const filesChanged =
      prevIds.length !== newIds.length ||
      prevIds.some((id, idx) => id !== newIds[idx]) ||
      (activeTransferData.totalSize || 0) !== (data.totalSize || 0) ||
      (activeTransferData.links || []).length !== (data.links || []).length;
    const expiryChanged = activeTransferData.expiresAt !== data.expiresAt;

    if (!filesChanged && !expiryChanged) return;

    if (addedFiles.length > 0) {
      addedFiles.forEach(f => newlyAddedFileIds.add(f.id));
      setTimeout(() => {
        let cleared = false;
        addedFiles.forEach(f => {
          if (newlyAddedFileIds.delete(f.id)) cleared = true;
        });
        if (cleared) {
          document.querySelectorAll('.file-item--newly-added').forEach(el => el.classList.remove('file-item--newly-added'));
          document.querySelectorAll('.file-new-badge').forEach(el => el.remove());
        }
      }, 8000);
    }

    activeTransferData = data;
    if (filesChanged) {
      renderTransfer();
    } else if (expiryChanged) {
      startExpiryCountdown(data.expiresAt);
    }

    window.dispatchEvent(new CustomEvent('labdrop:transfer-updated', { detail: activeTransferData }));

    if (notifyOnNew && addedFiles.length > 0) {
      const msg = addedFiles.length === 1
        ? `New file added: ${addedFiles[0].name || addedFiles[0].originalName || '1 file'}`
        : `${addedFiles.length} new files added by sender!`;
      showToast(msg, 4500);
    }
  }

  function closeLiveTransferEvents() {
    if (liveEventSource) {
      try { liveEventSource.close(); } catch (_) {}
      liveEventSource = null;
    }
  }

  function connectLiveTransferEvents() {
    closeLiveTransferEvents();
    if (!activeTransferData || typeof EventSource === 'undefined') return;
    const canonicalId = activeTransferData.id || getTransferId();
    if (!canonicalId) return;

    const apiBase = getActiveTransferApiBase();
    const qs = new URLSearchParams();
    if (currentPin) qs.set('pin', currentPin);
    if (verifiedProximityLat !== null && verifiedProximityLon !== null) {
      qs.set('lat', String(verifiedProximityLat));
      qs.set('lon', String(verifiedProximityLon));
    }
    const queryStr = qs.toString() ? `?${qs.toString()}` : '';
    const eventsUrl = `${apiBase}/api/transfer/${encodeURIComponent(canonicalId)}/events${queryStr}`;

    try {
      const es = new EventSource(eventsUrl);
      liveEventSource = es;

      const handleEventPayload = (ev, notifyOnNew) => {
        try {
          const parsed = JSON.parse(ev.data || '{}');
          const nextTransfer = parsed.transfer || (parsed.files ? parsed : null);
          if (nextTransfer) {
            nextTransfer._apiBase = apiBase;
            applyUpdatedTransferData(nextTransfer, notifyOnNew);
          } else {
            silentRefreshTransfer();
          }
        } catch (_) {
          silentRefreshTransfer();
        }
      };

      es.addEventListener('ready', (ev) => handleEventPayload(ev, false));
      es.addEventListener('files_added', (ev) => handleEventPayload(ev, true));
      es.addEventListener('extended', (ev) => handleEventPayload(ev, false));
      es.addEventListener('expired', () => {
        closeLiveTransferEvents();
        loadTransfer(0);
      });
    } catch (_) {
      // Fallback polling stays active below
    }
  }

  async function silentRefreshTransfer() {
    if (document.hidden || isRefreshing) return;
    const transferId = (activeTransferData && activeTransferData.id) || getTransferId();
    if (!transferId || !activeTransferData) return;
    try {
      isRefreshing = true;
      const headers = {};
      if (currentPin) headers['x-transfer-pin'] = currentPin;
      if (verifiedProximityLat !== null && verifiedProximityLon !== null) {
        headers['x-receiver-lat'] = String(verifiedProximityLat);
        headers['x-receiver-lon'] = String(verifiedProximityLon);
      }

      let res;
      const targetBase = getActiveTransferApiBase();
      if (targetBase) {
        res = await fetch(`${targetBase}/api/transfer/${transferId}`, { headers, cache: 'no-store' });
      } else if (IS_ANDROID_APP) {
        try {
          const onlineRes = await fetch(`${ONLINE_API_BASE}/api/transfer/${transferId}`, { headers, cache: 'no-store' });
          if (onlineRes.ok) {
            res = onlineRes;
          }
        } catch (_) {}
      }
      if (!res) {
        res = await fetch(`/api/transfer/${transferId}`, { headers, cache: 'no-store' });
      }
      if (!res.ok) return;

      const data = await res.json();
      if (!data) return;
      data._apiBase = targetBase || (res.url && res.url.startsWith(ONLINE_API_BASE) ? ONLINE_API_BASE : '');
      applyUpdatedTransferData(data, true);
    } catch (_) {
      // Ignore background network refresh hiccups
    } finally {
      isRefreshing = false;
    }
  }

  // Fast 2.5s poll when SSE isn't connected; lighter 8s verification heartbeat when SSE is open
  liveFallbackPollTimer = setInterval(() => {
    if (liveEventSource && liveEventSource.readyState === 1) return;
    silentRefreshTransfer();
  }, 2500);
  setInterval(() => {
    silentRefreshTransfer();
  }, 8000);

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      silentRefreshTransfer();
      if (activeTransferData && (!liveEventSource || liveEventSource.readyState === 2)) {
        connectLiveTransferEvents();
      }
    }
  });
  window.addEventListener('focus', () => {
    silentRefreshTransfer();
  });
  window.addEventListener('beforeunload', closeLiveTransferEvents);

  // ---- Initialize ----
  loadTransfer();
})();

  // ---- Auth Logic for Receiver Screen ----
  const authModal = document.getElementById('authModal');
  if (authModal) {
    const authModalClose = document.getElementById('authModalClose');
    const authForm = document.getElementById('authForm');
    const authEmail = document.getElementById('authEmail');
    const authPassword = document.getElementById('authPassword');
    const authSubmitBtn = document.getElementById('authSubmitBtn');
    const authError = document.getElementById('authError');
    const togglePasswordBtn = document.getElementById('togglePasswordBtn');
    const authModalTitle = document.getElementById('authModalTitle');
    const authToggleText = document.getElementById('authToggleText');
    const authToggleLink = document.getElementById('authToggleLink');
    
    const authLoggedOut = document.getElementById('authLoggedOut');
    const authLoggedIn = document.getElementById('authLoggedIn');
    const navLoginBtn = document.getElementById('navLoginBtn');
    const navSignupBtn = document.getElementById('navSignupBtn');
    const navLogoutBtn = document.getElementById('navLogoutBtn');
    const navUserEmail = document.getElementById('navUserEmail');

    let authToken = window.LabAuthStorage
      ? window.LabAuthStorage.getToken()
      : (sessionStorage.getItem('labdrop_token') || (localStorage.getItem('labdrop_remember_device') === '1' ? localStorage.getItem('labdrop_token') : null));
    let authMode = 'login';
    const isAndroidReceiver = Boolean(
      window.AndroidBridge ||
      (window.LABDROP_CONFIG && window.LABDROP_CONFIG.isAndroidApp) ||
      ((window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') && window.location.port === '8080')
    );
    const isLocalApkAuthOrigin = (
      (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') &&
      window.location.port === '8080'
    );
    const authApiBase = isLocalApkAuthOrigin
      ? ((window.LABDROP_CONFIG && window.LABDROP_CONFIG.onlineProxyBase) || '/online-proxy')
      : (isAndroidReceiver
        ? ((window.LABDROP_CONFIG && window.LABDROP_CONFIG.onlineApiBase) || 'https://labdrop.online')
        : '');

    function updateAuthUI() {
      if (authToken) {
        if (authLoggedOut) authLoggedOut.style.display = 'none';
        if (authLoggedIn) authLoggedIn.style.display = 'flex';
        const cachedEmail = window.LabAuthStorage ? window.LabAuthStorage.getEmail() : '';
        if (cachedEmail) {
          if (navUserEmail) navUserEmail.textContent = cachedEmail;
          const dropdownUserEmail = document.getElementById('dropdownUserEmail');
          if (dropdownUserEmail) dropdownUserEmail.textContent = cachedEmail;
        }
        fetch(`${authApiBase}/api/me`, { headers: { 'Authorization': 'Bearer ' + authToken } })
          .then(res => {
            if (res.status === 401 || res.status === 403) {
              const err = new Error('Unauthorized');
              err.isAuthError = true;
              throw err;
            }
            if (!res.ok) throw new Error('Server error');
            return res.json();
          })
          .then(data => {
            if (window.LabAuthStorage && data.user && data.user.email) {
              window.LabAuthStorage.setSession(authToken, data.user.email);
            }
            if (navUserEmail) navUserEmail.textContent = data.user.email;
            const dropdownUserEmail = document.getElementById('dropdownUserEmail');
            if (dropdownUserEmail) dropdownUserEmail.textContent = data.user.email;
          })
          .catch((err) => {
            if (err && err.isAuthError) {
              authToken = null;
              if (window.LabAuthStorage) window.LabAuthStorage.clearSession();
              else {
                try { localStorage.removeItem('labdrop_token'); } catch (_) {}
                try { sessionStorage.removeItem('labdrop_token'); } catch (_) {}
              }
              updateAuthUI();
            }
          });
      } else {
        if (authLoggedOut) authLoggedOut.style.display = 'flex';
        if (authLoggedIn) authLoggedIn.style.display = 'none';
      }
    }

    const EYE_SHOW_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`;
    const EYE_HIDE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>`;

    function setAuthPasswordVisibility(visible) {
      if (!authPassword || !togglePasswordBtn) return;
      authPassword.setAttribute('type', visible ? 'text' : 'password');
      togglePasswordBtn.innerHTML = visible ? EYE_HIDE_SVG : EYE_SHOW_SVG;
      togglePasswordBtn.title = visible ? 'Hide password' : 'Show password';
      togglePasswordBtn.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
      togglePasswordBtn.setAttribute('aria-pressed', visible ? 'true' : 'false');
    }

    if (togglePasswordBtn && authPassword) {
      togglePasswordBtn.addEventListener('click', () => {
        setAuthPasswordVisibility(authPassword.getAttribute('type') === 'password');
      });
    }

    function openAuthModal(mode) {
      authMode = mode;
      authError.style.display = 'none';
      authForm.reset();
      setAuthPasswordVisibility(false);
      if (authPassword) {
        authPassword.setAttribute('autocomplete', mode === 'login' ? 'current-password' : 'new-password');
      }
      const authForgotRow = document.getElementById('authForgotRow');
      if (authForgotRow) {
        authForgotRow.style.display = mode === 'login' ? 'flex' : 'none';
      }
      if (mode === 'login') {
        authModalTitle.textContent = 'Login';
        authSubmitBtn.textContent = 'Login';
        authToggleText.textContent = 'Don\'t have an account?';
        authToggleLink.textContent = 'Sign Up';
      } else {
        authModalTitle.textContent = 'Create Account';
        authSubmitBtn.textContent = 'Sign Up';
        authToggleText.textContent = 'Already have an account?';
        authToggleLink.textContent = 'Login';
      }
      authModal.classList.add('active');
    }

    const forgotPasswordBtn = document.getElementById('forgotPasswordBtn');
    if (forgotPasswordBtn) {
      forgotPasswordBtn.addEventListener('click', () => {
        if (!window.LabForgotPassword) return;
        const prefillEmail = authEmail ? authEmail.value.trim() : '';
        window.LabForgotPassword.open({
          apiBase: authApiBase,
          initialEmail: prefillEmail,
          onSuccess: (data) => {
            authToken = data.token;
            if (window.LabAuthStorage) window.LabAuthStorage.setSession(authToken, data.user && data.user.email);
            else {
              try { localStorage.setItem('labdrop_token', authToken); } catch (_) {}
              try { sessionStorage.setItem('labdrop_token', authToken); } catch (_) {}
            }
            updateAuthUI();
            closeAuthModal();
            if (typeof showToast === 'function') showToast('Password reset! Logged in.');
          }
        });
      });
    }

    function closeAuthModal() {
      authModal.classList.remove('active');
    }

    if (authToggleLink) {
      authToggleLink.addEventListener('click', (e) => {
        e.preventDefault();
        openAuthModal(authMode === 'login' ? 'register' : 'login');
      });
    }

    if (authModalClose) authModalClose.addEventListener('click', closeAuthModal);
    if (navLoginBtn) navLoginBtn.addEventListener('click', (e) => { e.preventDefault(); openAuthModal('login'); });
    if (navSignupBtn) navSignupBtn.addEventListener('click', (e) => { e.preventDefault(); openAuthModal('register'); });
    
    if (navLogoutBtn) {
      navLogoutBtn.addEventListener('click', (e) => {
        e.preventDefault();
        authToken = null;
        if (window.LabAuthStorage) window.LabAuthStorage.clearSession();
        else {
          try { localStorage.removeItem('labdrop_token'); } catch (_) {}
          try { sessionStorage.removeItem('labdrop_token'); } catch (_) {}
        }
        updateAuthUI();
      });
    }

    if (authForm) {
      authForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const endpoint = authMode === 'login' ? '/api/login' : '/api/register';
        const rememberChk = document.getElementById('authRememberCheck');
        const rememberDevice = isAndroidReceiver || Boolean(rememberChk && rememberChk.checked);
        authSubmitBtn.disabled = true;
        authError.style.display = 'none';

        try {
          const res = await fetch(`${authApiBase}${endpoint}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: authEmail.value, password: authPassword.value, rememberDevice })
          });
          const data = await res.json().catch(() => ({}));
          
          if (res.ok) {
            authToken = data.token;
            if (window.LabAuthStorage) window.LabAuthStorage.setSession(authToken, data.user && data.user.email, rememberDevice);
            else {
              try { sessionStorage.setItem('labdrop_token', authToken); } catch (_) {}
              if (rememberDevice) {
                try { localStorage.setItem('labdrop_remember_device', '1'); } catch (_) {}
                try { localStorage.setItem('labdrop_token', authToken); } catch (_) {}
              } else {
                try { localStorage.removeItem('labdrop_remember_device'); } catch (_) {}
                try { localStorage.removeItem('labdrop_token'); } catch (_) {}
              }
            }
            updateAuthUI();
            closeAuthModal();
          } else {
            authError.textContent = data.error || 'Authentication failed.';
            authError.style.display = 'block';
          }
        } catch (err) {
          authError.textContent = isAndroidReceiver
            ? 'Could not connect to labdrop.online. Please check your internet connection.'
            : 'Network error.';
          authError.style.display = 'block';
        } finally {
          authSubmitBtn.disabled = false;
        }
      });
    }

    updateAuthUI();
  }
