// ============================================================
// LabDrop — Desktop UI Logic (main.js)
// ============================================================

(function () {
  'use strict';
  
  // Prevent browser from restoring scroll position on refresh
  if ('scrollRestoration' in history) {
    history.scrollRestoration = 'manual';
  }
  window.scrollTo(0, 0);

  // ---- DOM elements ----
  const $ = (sel) => document.querySelector(sel);
  const IS_ANDROID_APP = Boolean(
    window.AndroidBridge ||
    (window.LABDROP_CONFIG && window.LABDROP_CONFIG.isAndroidApp) ||
    ((window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') && window.location.port === '8080')
  );
  const IS_OFFLINE_CAPABLE = IS_ANDROID_APP;
  const ONLINE_PUBLIC_ORIGIN = (window.LABDROP_CONFIG && window.LABDROP_CONFIG.onlineApiBase) || 'https://labdrop.online';
  const IS_LOCAL_APK_ORIGIN = (
    (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') &&
    window.location.port === '8080'
  );
  const ONLINE_API_BASE = IS_LOCAL_APK_ORIGIN
    ? ((window.LABDROP_CONFIG && window.LABDROP_CONFIG.onlineProxyBase) || '/online-proxy')
    : ONLINE_PUBLIC_ORIGIN;
  function getApiBase(forOffline = false) {
    if (forOffline) return '';
    return IS_ANDROID_APP ? ONLINE_API_BASE : '';
  }
  function getCurrentTransferApiBase() {
    if (currentTransfer && typeof currentTransfer._apiBase === 'string') {
      return currentTransfer._apiBase;
    }
    const isOffline = Boolean(
      currentTransfer &&
      (currentTransfer.isOffline || currentTransfer._isOffline || (currentTransfer.transfer && currentTransfer.transfer.isOffline))
    );
    return getApiBase(isOffline);
  }
  const alertArea = $('#alertArea');
  const selectSection = $('#selectSection');
  const uploadSection = $('#uploadSection');
  const qrSection = $('#qrSection');

  const dropzone = $('#dropzone');
  const fileInput = $('#fileInput');
  const fileList = $('#fileList');
  const linkList = $('#linkList');
  const fileListWrapper = $('#fileListWrapper');
  const fileSummary = $('#fileSummary');
  const clearFilesBtn = $('#clearFilesBtn');
  const linkInput = $('#linkInput');
  const addLinkBtn = $('#addLinkBtn');
  const createTransferBtn = $('#createTransferBtn');
  const transferOptions = $('#transferOptions');
  const transferNameInput = $('#transferName');
  const requirePinCheck = $('#requirePin');
  const customPinContainer = $('#customPinContainer');
  const customPinInput = $('#customPin');
  const workbenchCustomCode = $('#workbenchCustomCode');

  // Custom Transfer Code & Options Modal elements
  const customCodeModal = $('#customCodeModal');
  const customCodeModalClose = $('#customCodeModalClose');
  const customCodeModalItemsCount = $('#customCodeModalItemsCount');
  const modalModeQuick = $('#modalModeQuick');
  const modalModeSave = $('#modalModeSave');
  const modalTransferName = $('#modalTransferName');
  const modalCustomCodeInput = $('#modalCustomCodeInput');
  const modalClearCustomCodeBtn = $('#modalClearCustomCodeBtn');
  const modalCodeStatus = $('#modalCodeStatus');
  const modalRequirePin = $('#modalRequirePin');
  const modalCustomPinContainer = $('#modalCustomPinContainer');
  const modalCustomPin = $('#modalCustomPin');
  const modalPinError = $('#modalPinError');
  const modalConfirmTransferBtn = $('#modalConfirmTransferBtn');
  const modalConfirmTransferBtnText = $('#modalConfirmTransferBtnText');
  const modalConfirmTransferBtnIcon = $('#modalConfirmTransferBtnIcon');
  const modalCancelTransferBtn = $('#modalCancelTransferBtn');

  // Multi-stage Transfer Wizard elements
  const wizardViewport = $('#wizardViewport');
  const wizardTrack = $('#wizardTrack');
  const wizardBackBtn = $('#wizardBackBtn');
  const wizardStepIndicator = $('#wizardStepIndicator');
  const wizardTypeQuickBtn = $('#wizardTypeQuickBtn');
  const wizardTypeSaveBtn = $('#wizardTypeSaveBtn');
  const wizardTypeOfflineBtn = $('#wizardTypeOfflineBtn');
  const wizardOfflineAppBanner = $('#wizardOfflineAppBanner');

  if (wizardTypeOfflineBtn) {
    wizardTypeOfflineBtn.style.display = IS_OFFLINE_CAPABLE ? '' : 'none';
  }
  if (wizardOfflineAppBanner) {
    wizardOfflineAppBanner.style.display = IS_OFFLINE_CAPABLE ? 'none' : 'block';
  }
  const wizardAuthEmail = $('#wizardAuthEmail');
  const wizardAuthPassword = $('#wizardAuthPassword');
  const toggleWizardPasswordBtn = $('#toggleWizardPasswordBtn');
  const wizardAuthSubmitBtn = $('#wizardAuthSubmitBtn');
  const wizardAuthError = $('#wizardAuthError');
  const wizardAuthToggleLink = $('#wizardAuthToggleLink');
  const wizardAuthToggleText = $('#wizardAuthToggleText');
  const wizardAuthTitle = $('#wizardAuthTitle');
  const wizardAuthFallbackQuickBtn = $('#wizardAuthFallbackQuickBtn');
  const wizardSelectedModeChip = $('#wizardSelectedModeChip');
  const wizardBtnWithPin = $('#wizardBtnWithPin');
  const wizardBtnNoPin = $('#wizardBtnNoPin');
  const wizardFinalPinTransferBtn = $('#wizardFinalPinTransferBtn');

  if (requirePinCheck) {
    requirePinCheck.addEventListener('change', () => {
      const isChecked = requirePinCheck.checked;
      if (customPinContainer) {
        if (isChecked) {
          customPinContainer.style.maxHeight = '60px';
          customPinContainer.style.opacity = '1';
        } else {
          customPinContainer.style.maxHeight = '0';
          customPinContainer.style.opacity = '0';
          if (customPinInput) customPinInput.value = '';
        }
      }
      if (modalRequirePin) {
        modalRequirePin.checked = isChecked;
        if (modalCustomPinContainer) {
          modalCustomPinContainer.style.display = isChecked ? 'block' : 'none';
        }
        if (!isChecked && modalCustomPin) modalCustomPin.value = '';
      }
    });
  }

  if (customPinInput) {
    customPinInput.addEventListener('input', () => {
      customPinInput.value = customPinInput.value.replace(/\D/g, '').slice(0, 6);
      if (modalCustomPin) modalCustomPin.value = customPinInput.value;
    });
  }

  const progressBarFill = $('#progressBarFill');
  const progressText = $('#progressText');
  const paperJetGlider = $('#paperJetGlider');

  const qrImage = $('#qrImage');
  const transferCode = $('#transferCode');
  const transferUrl = $('#transferUrl');
  const copyUrlBtn = $('#copyUrlBtn');
  const pinDisplayContainer = $('#pinDisplayContainer');
  const pinDisplayCode = $('#pinDisplayCode');
  const togglePinVisBtn = $('#togglePinVisBtn');
  const eyeIcon = $('#eyeIcon');
  const eyeOffIcon = $('#eyeOffIcon');
  const timerEl = $('#timer');
  const timerText = $('#timerText');
  const extendTimerBtn = $('#extendTimerBtn');
  const statFiles = $('#statFiles');
  const statSize = $('#statSize');
  const qrFileList = $('#qrFileList');
  const qrLinkList = $('#qrLinkList');
  const qrAddMoreBtn = $('#qrAddMoreBtn');
  const qrAddFileInput = $('#qrAddFileInput');
  const qrAppendProgress = $('#qrAppendProgress');
  const qrAppendProgressText = $('#qrAppendProgressText');
  const qrAppendProgressPercent = $('#qrAppendProgressPercent');
  const qrAppendProgressBar = $('#qrAppendProgressBar');

  const receiveForm = $('#receiveForm');
  const receiveCodeInput = $('#receiveCodeInput');
  const receiveError = $('#receiveError');

  const shareWhatsAppBtn = $('#shareWhatsAppBtn');
  const shareNativeBtn = $('#shareNativeBtn');

  const cancelTransferBtn = $('#cancelTransferBtn');
  const newTransferBtn = $('#newTransferBtn');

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
  let activeBlobUrl = null;


  // ---- Auth & Mode DOM ----
  const authLoggedOut = $('#authLoggedOut');
  const authLoggedIn = $('#authLoggedIn');
  const navLoginBtn = $('#navLoginBtn');
  const navSignupBtn = $('#navSignupBtn');
  const navLogoutBtn = $('#navLogoutBtn');
  const navUserEmail = $('#navUserEmail');

  const authModal = $('#authModal');
  const authModalClose = $('#authModalClose');
  const authModalTitle = $('#authModalTitle');
  const authModalWelcomeSubtitle = $('#authModalWelcomeSubtitle');
  const authSkipWelcomeBtn = $('#authSkipWelcomeBtn');
  const authForm = $('#authForm');
  const authEmail = $('#authEmail');
  const authPassword = $('#authPassword');
  const togglePasswordBtn = $('#togglePasswordBtn');
  const authError = $('#authError');
  const authSubmitBtn = $('#authSubmitBtn');
  const authToggleText = $('#authToggleText');
  const authToggleLink = $('#authToggleLink');

  const EYE_SHOW_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`;
  const EYE_HIDE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>`;

  function setPasswordVisibility(inputEl, btnEl, visible) {
    if (!inputEl || !btnEl) return;
    inputEl.type = visible ? 'text' : 'password';
    btnEl.innerHTML = visible ? EYE_HIDE_SVG : EYE_SHOW_SVG;
    btnEl.title = visible ? 'Hide password' : 'Show password';
    btnEl.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
    btnEl.setAttribute('aria-pressed', visible ? 'true' : 'false');
  }

  function bindPasswordToggle(inputEl, btnEl) {
    if (!inputEl || !btnEl) return;
    btnEl.addEventListener('click', () => {
      setPasswordVisibility(inputEl, btnEl, inputEl.type === 'password');
    });
  }

  // ---- Password Toggle ----
  bindPasswordToggle(authPassword, togglePasswordBtn);
  bindPasswordToggle(wizardAuthPassword, toggleWizardPasswordBtn);

  const modeQuick = $('#modeQuick');
  const modeSave = $('#modeSave');

  // ---- Folder DOM ----
  const folderPanel = $('#folderPanel');
  const folderListEl = $('#folderList');
  const newFolderBtn = $('#newFolderBtn');
  const newFolderRow = $('#newFolderRow');
  const newFolderInput = $('#newFolderInput');
  const confirmNewFolderBtn = $('#confirmNewFolderBtn');
  const cancelNewFolderBtn = $('#cancelNewFolderBtn');
  const toastContainer = $('#toastContainer');

  // ---- Mobile Menu & Drawer DOM ----
  const mobileMenuBtn = $('#mobileMenuBtn');
  const mobileDrawerCloseBtn = $('#mobileDrawerCloseBtn');
  const sidebarOverlay = $('#sidebarOverlay');
  const sidebar = $('.sidebar');

  function openMobileSidebar() {
    if (sidebar) sidebar.classList.add('sidebar--open');
    if (sidebarOverlay) sidebarOverlay.classList.add('active');
    document.body.classList.add('drawer-open');
  }

  function closeMobileSidebar() {
    if (sidebar) sidebar.classList.remove('sidebar--open');
    if (sidebarOverlay) sidebarOverlay.classList.remove('active');
    document.body.classList.remove('drawer-open');
  }

  const usesSiteDrawer = Boolean(document.getElementById('siteDrawer'));
  if (mobileMenuBtn && sidebarOverlay && sidebar && !usesSiteDrawer) {
    mobileMenuBtn.addEventListener('click', () => {
      const isOpen = sidebar.classList.contains('sidebar--open');
      if (isOpen) {
        closeMobileSidebar();
      } else {
        openMobileSidebar();
      }
    });

    sidebarOverlay.addEventListener('click', closeMobileSidebar);
    if (mobileDrawerCloseBtn) {
      mobileDrawerCloseBtn.addEventListener('click', closeMobileSidebar);
    }

    document.querySelectorAll('.drawer-nav a.drawer-nav-item').forEach((link) => {
      link.addEventListener('click', () => {
        closeMobileSidebar();
      });
    });

    window.addEventListener('pageshow', () => {
      if (sidebar.classList.contains('sidebar--open')) {
        closeMobileSidebar();
      }
    });
  }

  // Drawer Auth elements
  const drawerNavLoginBtn = $('#drawerNavLoginBtn');
  const drawerNavSignupBtn = $('#drawerNavSignupBtn');
  const drawerNavLogoutBtn = $('#drawerNavLogoutBtn');
  const drawerAuthLoggedOut = $('#drawerAuthLoggedOut');
  const drawerAuthLoggedIn = $('#drawerAuthLoggedIn');
  const drawerUserEmail = $('#drawerUserEmail');

  if (drawerNavLoginBtn && !usesSiteDrawer) {
    drawerNavLoginBtn.addEventListener('click', () => {
      closeMobileSidebar();
      openAuthModal('login');
    });
  }
  if (drawerNavSignupBtn && !usesSiteDrawer) {
    drawerNavSignupBtn.addEventListener('click', () => {
      closeMobileSidebar();
      openAuthModal('signup');
    });
  }
  if (drawerNavLogoutBtn && !usesSiteDrawer) {
    drawerNavLogoutBtn.addEventListener('click', () => {
      closeMobileSidebar();
      if (navLogoutBtn) navLogoutBtn.click();
    });
  }

  // ---- State ----
  let selectedFiles = []; // Root / Unorganized files (Array of File objects)
  let selectedLinks = []; // Root / Unorganized links (Array of string URLs)
  let folders = [];       // Array of { id, name, files: [], links: [] }
  let activeFolderId = null; // null = root/unorganized
  let currentTransfer = null;
  let currentTransferPin = null;
  let isPinVisible = false;
  let timerInterval = null;
  let authToken = window.LabAuthStorage
    ? window.LabAuthStorage.getToken()
    : (sessionStorage.getItem('labdrop_token') || (localStorage.getItem('labdrop_remember_device') === '1' ? localStorage.getItem('labdrop_token') : null));
  let authUser = null;
  let authMode = 'login';
  let isWelcomeAuthModal = false;
  let transferMode = 'quick';
  let screenshotCounter = 0;

  // ---- File icons by category ----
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

  // ---- Utility: get file category (mirrors server logic) ----
  function getFileCategory(filename) {
    const ext = filename.split('.').pop().toLowerCase();
    const map = {
      image: ['png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp', 'svg', 'ico', 'tiff'],
      code: ['c', 'cpp', 'h', 'hpp', 'java', 'py', 'js', 'ts', 'rb', 'go', 'rs', 'cs', 'php', 'html', 'css', 'sql', 'sh', 'bash', 'r', 'm', 'swift', 'kt'],
      document: ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'odt', 'odp', 'ods', 'txt', 'rtf', 'md'],
      data: ['csv', 'json', 'xml', 'yaml', 'yml', 'ini', 'cfg', 'log'],
      archive: ['zip', 'rar', '7z', 'tar', 'gz', 'bz2'],
    };
    for (const [cat, exts] of Object.entries(map)) {
      if (exts.includes(ext)) return cat;
    }
    return 'file';
  }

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

  function isCodeFile(filename) {
    if (!filename || !filename.includes('.')) return false;
    const ext = filename.split('.').pop().toLowerCase();
    return CODE_EXTENSIONS.includes(ext);
  }

  function isImageFile(filename) {
    if (!filename || !filename.includes('.')) return false;
    const ext = filename.split('.').pop().toLowerCase();
    return IMAGE_EXTENSIONS.includes(ext);
  }

  function isPdfFile(filename) {
    if (!filename || !filename.includes('.')) return false;
    return filename.split('.').pop().toLowerCase() === 'pdf';
  }

  function isOfficeFile(filename) {
    if (!filename || !filename.includes('.')) return false;
    const ext = filename.split('.').pop().toLowerCase();
    return OFFICE_EXTENSIONS.includes(ext);
  }

  function getLanguageBadge(filename) {
    if (!filename || !filename.includes('.')) return 'FILE';
    const ext = filename.split('.').pop().toLowerCase();
    const map = {
      c: 'C', cpp: 'C++', cc: 'C++', cxx: 'C++', h: 'HEADER', hpp: 'C++ HEADER',
      java: 'JAVA', py: 'PYTHON', js: 'JAVASCRIPT', mjs: 'JAVASCRIPT', cjs: 'JAVASCRIPT',
      ts: 'TYPESCRIPT', tsx: 'REACT TS', jsx: 'REACT JSX', html: 'HTML', htm: 'HTML',
      css: 'CSS', scss: 'SCSS', json: 'JSON', xml: 'XML', sql: 'SQL',
      sh: 'SHELL', bash: 'BASH', zsh: 'ZSH', bat: 'BATCH', cmd: 'CMD', ps1: 'POWERSHELL',
      txt: 'TEXT', md: 'MARKDOWN', log: 'LOG', csv: 'CSV', r: 'R', kt: 'KOTLIN',
      kts: 'KOTLIN', rs: 'RUST', go: 'GO', php: 'PHP', cs: 'C#', swift: 'SWIFT',
      yaml: 'YAML', yml: 'YAML', ini: 'CONFIG', conf: 'CONFIG', asm: 'ASSEMBLY',
      s: 'ASSEMBLY', toml: 'TOML', png: 'PNG', jpg: 'JPEG', jpeg: 'JPEG', webp: 'WEBP',
      gif: 'GIF', svg: 'SVG', pdf: 'PDF',
      docx: 'WORD', doc: 'WORD', odt: 'DOC',
      pptx: 'PPT', ppt: 'PPT', odp: 'SLIDES',
      xlsx: 'EXCEL', xls: 'EXCEL', ods: 'SHEET'
    };
    return map[ext] || (isCodeFile(filename) ? 'CODE' : (isImageFile(filename) ? 'IMAGE' : (isPdfFile(filename) ? 'PDF' : 'DOC')));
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

  function closeDesktopFilePreview() {
    if (filePreviewModal) filePreviewModal.classList.remove('active');
    document.body.style.overflow = '';
    if (previewImage) previewImage.src = '';
    clearPdfFrame();
    if (docxPage) docxPage.innerHTML = '';
    if (activeBlobUrl) {
      URL.revokeObjectURL(activeBlobUrl);
      activeBlobUrl = null;
    }

  }

  async function openDesktopFilePreview(fileOrMeta, isLocalFile = false) {
    if (!fileOrMeta) return;
    const filename = fileOrMeta.name || fileOrMeta.customName || '';
    if (isPptFile(filename)) return; // PPT files are downloaded and opened in native apps
    const cat = getFileCategory(filename);
    const isCode = isCodeFile(filename) || cat === 'code' || cat === 'data';
    const isImg = isImageFile(filename) || cat === 'image';
    const isPdf = isPdfFile(filename) || cat === 'pdf';
    const isOffice = isOfficeFile(filename);

    if (!isCode && !isImg && !isPdf && !isOffice) return;

    if (previewModalFileName) previewModalFileName.textContent = filename;
    if (previewBadge) previewBadge.textContent = getLanguageBadge(filename);
    if (previewFileSize) previewFileSize.textContent = formatBytes(fileOrMeta.size || 0);

    const transferId = currentTransfer ? (currentTransfer.transferId || currentTransfer.id) : null;
    const pinQs = currentTransferPin ? `?pin=${currentTransferPin}` : '';
    const previewApiBase = getCurrentTransferApiBase();
    const downloadUrl = transferId ? `${previewApiBase}/download/${transferId}/${fileOrMeta.id}${pinQs}` : '#';
    const inlineUrl = transferId ? `${previewApiBase}/download/${transferId}/${fileOrMeta.id}?inline=1${currentTransferPin ? '&pin=' + currentTransferPin : ''}` : '#';

    if (previewDownloadBtn) {
      if (isLocalFile || !currentTransfer) {
        previewDownloadBtn.style.display = 'none';
      } else {
        previewDownloadBtn.href = downloadUrl;
        previewDownloadBtn.setAttribute('download', filename);
        previewDownloadBtn.style.display = 'inline-flex';
      }
    }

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

    if (activeBlobUrl) {
      URL.revokeObjectURL(activeBlobUrl);
      activeBlobUrl = null;
    }
    if (filePreviewModal) filePreviewModal.classList.add('active');
    document.body.style.overflow = 'hidden';

    if (isPdf) {
      if (previewLoader) previewLoader.style.display = 'none';
      if (isLocalFile && fileOrMeta instanceof Blob) {
        const pdfBlob = fileOrMeta.type === 'application/pdf'
          ? fileOrMeta
          : new Blob([fileOrMeta], { type: 'application/pdf' });
        activeBlobUrl = URL.createObjectURL(pdfBlob);
        mountPdfFrame(activeBlobUrl);
      } else if (currentTransfer) {
        mountPdfFrame(inlineUrl);
      }
    } else if (isOffice) {
      const ext = filename.split('.').pop().toLowerCase();

      // Check if DOCX
      if (ext === 'docx' && window.mammoth) {
        try {
          if (previewLoaderText) previewLoaderText.textContent = 'Formatting Word document...';
          let arrayBuf = null;
          if (isLocalFile && typeof fileOrMeta.arrayBuffer === 'function') {
            arrayBuf = await fileOrMeta.arrayBuffer();
          } else if (currentTransfer) {
            const res = await fetch(inlineUrl);
            if (!res.ok) throw new Error('Failed to fetch document');
            arrayBuf = await res.arrayBuffer();
          }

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
          console.warn('[DOCX Parser] In-browser render error:', docxErr);
        }
      }

      // Fallback Card (for binary .ppt, .doc, or if parsing unsupported)
      if (previewOfficeName) previewOfficeName.textContent = filename;
      if (previewOfficeIcon) {
        if (['doc', 'docx', 'odt'].includes(ext)) {
          previewOfficeIcon.style.background = 'rgba(37, 99, 235, 0.15)';
          previewOfficeIcon.style.color = '#3b82f6';
          if (previewOfficeDesc) previewOfficeDesc.textContent = isLocalFile ? 'Microsoft Word document ready to transfer. You can open and view it in Microsoft Word on your machine.' : 'Microsoft Word document. You can open and view it online or download directly.';
        } else if (['ppt', 'pptx', 'odp'].includes(ext)) {
          previewOfficeIcon.style.background = 'rgba(234, 88, 12, 0.15)';
          previewOfficeIcon.style.color = '#f97316';
          if (previewOfficeDesc) previewOfficeDesc.textContent = isLocalFile ? 'PowerPoint presentation ready to transfer. Open with PowerPoint or Google Slides on your machine.' : 'PowerPoint presentation. You can view slides online or download directly.';
        } else {
          previewOfficeIcon.style.background = 'rgba(16, 185, 129, 0.15)';
          previewOfficeIcon.style.color = '#10b981';
          if (previewOfficeDesc) previewOfficeDesc.textContent = isLocalFile ? 'Spreadsheet ready to transfer. Open in Excel on your machine.' : 'Spreadsheet workbook. You can view online or download directly.';
        }
      }

      if (previewOfficeDownloadBtn) {
        if (isLocalFile) {
          previewOfficeDownloadBtn.style.display = 'none';
        } else {
          previewOfficeDownloadBtn.href = downloadUrl;
          previewOfficeDownloadBtn.setAttribute('download', filename);
          previewOfficeDownloadBtn.style.display = 'inline-flex';
        }
      }

      if (previewOfficeOnlineBtn) {
        if (isLocalFile || !currentTransfer) {
          previewOfficeOnlineBtn.style.display = 'none';
        } else {
          const publicUrl = /^https?:\/\//i.test(inlineUrl) ? inlineUrl : (window.location.origin + inlineUrl);
          previewOfficeOnlineBtn.href = `https://docs.google.com/viewer?url=${encodeURIComponent(publicUrl)}&embedded=true`;
          previewOfficeOnlineBtn.style.display = 'inline-flex';
        }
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
        if (previewFallbackMsg) previewFallbackMsg.textContent = 'Could not load image preview.';
        if (previewFallbackContainer) previewFallbackContainer.style.display = 'flex';
      };

      if (isLocalFile && fileOrMeta instanceof Blob) {
        activeBlobUrl = URL.createObjectURL(fileOrMeta);
        previewImage.src = activeBlobUrl;
      } else if (currentTransfer) {
        previewImage.src = inlineUrl;
      }
    } else if (isCode) {
      try {
        let text = '';
        if (isLocalFile && typeof fileOrMeta.text === 'function') {
          text = await fileOrMeta.text();
        } else if (currentTransfer) {
          const res = await fetch(inlineUrl);
          if (!res.ok) throw new Error('Failed to fetch code');
          text = await res.text();
        }

        currentPreviewCodeText = text;
        const lines = text.replace(/\r\n/g, '\n').split('\n');
        if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
        if (previewLineCount) {
          previewLineCount.textContent = `${lines.length} lines`;
          previewLineCount.style.display = 'inline';
        }

        if (codeLineNumbers) {
          codeLineNumbers.innerHTML = lines.map((_, idx) => `<span>${idx + 1}</span>`).join('');
        }
        if (codeText) codeText.textContent = text;

        if (previewLoader) previewLoader.style.display = 'none';
        if (previewCodeContainer) {
          previewCodeContainer.style.display = 'flex';
          previewCodeContainer.scrollTop = 0;
          previewCodeContainer.scrollLeft = 0;
        }
        if (previewCopyBtn) previewCopyBtn.style.display = 'inline-flex';
      } catch (err) {
        console.error('Desktop preview error:', err);
        if (previewLoader) previewLoader.style.display = 'none';
        if (previewFallbackMsg) previewFallbackMsg.textContent = 'Could not load text preview.';
        if (previewFallbackContainer) previewFallbackContainer.style.display = 'flex';
      }
    }
  }

  // ---- Utility: show alert ----
  function showAlert(message, type = 'error') {
    const div = document.createElement('div');
    div.className = `alert alert--${type}`;
    div.innerHTML = `<span style="display:inline-flex;align-items:center;margin-right:6px;">${type === 'error' ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>' : type === 'success' ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>' : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>'}</span> ${escapeHtml(message)}`;
    alertArea.prepend(div);
    setTimeout(() => div.remove(), 6000);
  }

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

  // ---- Toast notifications ----
  function showToast(message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `toast toast--${type}`;
    toast.innerHTML = message;
    toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.classList.add('toast--leaving');
      setTimeout(() => toast.remove(), 260);
    }, 3000);
  }

  // ---- Folder helpers ----
  function getActiveFolder() {
    if (!activeFolderId) return null;
    return folders.find(f => f.id === activeFolderId) || null;
  }

  function getActiveName() {
    const f = getActiveFolder();
    return f ? f.name : 'Unorganized';
  }

  function getAllFiles() {
    let all = [...selectedFiles];
    folders.forEach(f => { all = all.concat(f.files); });
    return all;
  }

  function getAllLinks() {
    let all = [...selectedLinks];
    folders.forEach(f => { all = all.concat(f.links); });
    return all;
  }

  function getTotalFileCount() {
    return selectedFiles.length + folders.reduce((sum, f) => sum + f.files.length, 0);
  }

  function getTotalLinkCount() {
    return selectedLinks.length + folders.reduce((sum, f) => sum + f.links.length, 0);
  }

  function hasAnyContent() {
    return getTotalFileCount() > 0 || getTotalLinkCount() > 0;
  }

  // ---- Section visibility ----
  function showSection(section) {
    [selectSection, uploadSection, qrSection].forEach((s) => {
      s.classList.toggle('section--hidden', s !== section);
    });
  }

  // ---- Auth Logic ----
  async function checkAuth() {
    if (!authToken) {
      authUser = null;
      updateAuthUI();
      return;
    }

    const cachedEmail = window.LabAuthStorage ? window.LabAuthStorage.getEmail() : '';
    if (cachedEmail) {
      authUser = { email: cachedEmail };
      updateAuthUI();
    }

    try {
      const res = await fetch(`${getApiBase(false)}/api/me`, { headers: { 'Authorization': `Bearer ${authToken}` }});
      if (res.ok) {
        const data = await res.json();
        authUser = data.user;
        if (window.LabAuthStorage && data.user && data.user.email) {
          window.LabAuthStorage.setSession(authToken, data.user.email);
        }
      } else if (res.status === 401 || res.status === 403) {
        authToken = null;
        authUser = null;
        if (window.LabAuthStorage) window.LabAuthStorage.clearSession();
        else {
          try { localStorage.removeItem('labdrop_token'); } catch (_) {}
          try { sessionStorage.removeItem('labdrop_token'); } catch (_) {}
        }
      }
    } catch (e) {
      // Offline / transient network error: keep persisted user logged in optimistically
    }
    updateAuthUI();
  }

  function updateAuthUI() {
    if (authUser) {
      document.documentElement.classList.add('has-cached-auth');
      authLoggedOut.style.display = 'none';
      authLoggedIn.style.display = 'flex';
      if (navUserEmail) navUserEmail.textContent = authUser.email;
      const dropdownUserEmail = $('#dropdownUserEmail');
      if (dropdownUserEmail) dropdownUserEmail.textContent = authUser.email;
      const drawerSavedTransfersLink = $('#drawerSavedTransfersLink');
      if (drawerSavedTransfersLink) drawerSavedTransfersLink.style.display = 'flex';
      if (drawerAuthLoggedOut) drawerAuthLoggedOut.style.display = 'none';
      if (drawerAuthLoggedIn) {
        drawerAuthLoggedIn.style.display = 'flex';
        if (drawerUserEmail) drawerUserEmail.textContent = authUser.email;
      }
    } else {
      document.documentElement.classList.remove('has-cached-auth');
      authLoggedOut.style.display = 'flex';
      authLoggedIn.style.display = 'none';
      const drawerSavedTransfersLink = $('#drawerSavedTransfersLink');
      if (drawerSavedTransfersLink) drawerSavedTransfersLink.style.display = 'none';
      if (drawerAuthLoggedOut) drawerAuthLoggedOut.style.display = 'flex';
      if (drawerAuthLoggedIn) drawerAuthLoggedIn.style.display = 'none';
      const userProfileDropdown = $('#userProfileDropdown');
      if (userProfileDropdown) userProfileDropdown.classList.remove('open');
      const userMenuTrigger = $('#userMenuTrigger');
      if (userMenuTrigger) {
        userMenuTrigger.classList.remove('active');
        userMenuTrigger.setAttribute('aria-expanded', 'false');
      }
      // If they were on "Save for Later" but logged out, switch to Quick
      if (transferMode === 'save') {
        setTransferMode('quick');
      }
    }
    refreshHomeMyClassesCount();
  }

  let _lastClassesCountToken = null;
  async function refreshHomeMyClassesCount() {
    const chip = document.getElementById('homeMyClassesChip');
    const drawerChip = document.getElementById('drawerMyClassesChip');
    if (!chip && !drawerChip) return;
    const targetRef = chip || drawerChip;
    if (!authToken) {
      _lastClassesCountToken = null;
      if (chip) chip.style.display = 'none';
      if (drawerChip) drawerChip.style.display = 'none';
      return;
    }
    if (_lastClassesCountToken === authToken && targetRef.dataset.loaded === '1') return;
    try {
      const res = await fetch(`${getApiBase(false)}/api/hub/my-classes-count`, {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      if (!res.ok) return;
      const d = await res.json();
      _lastClassesCountToken = authToken;
      if (chip) chip.dataset.loaded = '1';
      if (drawerChip) drawerChip.dataset.loaded = '1';
      const cnt = typeof d.count === 'number' ? d.count : 0;
      [chip, drawerChip].forEach(el => {
        if (!el) return;
        if (cnt > 0) {
          el.textContent = String(cnt);
          el.style.display = 'inline-flex';
        } else {
          el.style.display = 'none';
        }
      });
    } catch (_) {}
  }

  function applyAuthSession(token, user, rememberDevice) {
    authToken = token;
    authUser = user;
    const shouldPersist = IS_ANDROID_APP || Boolean(rememberDevice);
    if (window.LabAuthStorage) {
      window.LabAuthStorage.setSession(authToken, user && user.email, shouldPersist);
    } else {
      try { sessionStorage.setItem('labdrop_token', authToken); } catch (_) {}
      if (shouldPersist) {
        try { localStorage.setItem('labdrop_remember_device', '1'); } catch (_) {}
        try { localStorage.setItem('labdrop_token', authToken); } catch (_) {}
      } else {
        try { localStorage.removeItem('labdrop_remember_device'); } catch (_) {}
        try { localStorage.removeItem('labdrop_token'); } catch (_) {}
      }
    }
    updateAuthUI();
  }

  function openAuthModal(mode, options = {}) {
    authMode = mode;
    if (typeof options.isFirstLaunchWelcome === 'boolean') {
      isWelcomeAuthModal = options.isFirstLaunchWelcome;
    } else if (!authModal.classList.contains('active')) {
      isWelcomeAuthModal = false;
    }
    authError.style.display = 'none';
    authForm.reset();
    const rememberChk = document.getElementById('authRememberCheck');
    if (rememberChk) rememberChk.checked = false;
    setPasswordVisibility(authPassword, togglePasswordBtn, false);
    if (authPassword) {
      authPassword.setAttribute('autocomplete', mode === 'login' ? 'current-password' : 'new-password');
    }
    const authForgotRow = document.getElementById('authForgotRow');
    if (authForgotRow) {
      authForgotRow.style.display = mode === 'login' ? 'flex' : 'none';
    }
    if (authModalWelcomeSubtitle) {
      authModalWelcomeSubtitle.style.display = isWelcomeAuthModal ? 'block' : 'none';
    }
    if (authSkipWelcomeBtn) {
      authSkipWelcomeBtn.style.display = isWelcomeAuthModal ? 'block' : 'none';
    }
    
    if (mode === 'login') {
      authModalTitle.textContent = isWelcomeAuthModal ? 'Welcome to LabDrop' : 'Login';
      authSubmitBtn.textContent = 'Login';
      authToggleText.textContent = "Don't have an account?";
      authToggleLink.textContent = 'Sign Up';
    } else {
      authModalTitle.textContent = isWelcomeAuthModal ? 'Create LabDrop Account' : 'Sign Up';
      authSubmitBtn.textContent = 'Sign Up';
      authToggleText.textContent = "Already have an account?";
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
        apiBase: getApiBase(false),
        initialEmail: prefillEmail,
        onSuccess: (data) => {
          const rememberChk = document.getElementById('authRememberCheck');
          const rememberDevice = IS_ANDROID_APP || Boolean(rememberChk && rememberChk.checked);
          applyAuthSession(data.token, data.user, rememberDevice);
          closeAuthModal();
          showAlert('Password reset! Logged in successfully.', 'success');
          if (transferMode === 'save') {
            setTransferMode('save');
          }
        }
      });
    });
  }

  function closeAuthModal() {
    if (isWelcomeAuthModal && window.LabAuthStorage) {
      window.LabAuthStorage.markFirstLaunchDone();
    }
    isWelcomeAuthModal = false;
    authModal.classList.remove('active');
  }

  if (authSkipWelcomeBtn) {
    authSkipWelcomeBtn.addEventListener('click', () => {
      if (window.LabAuthStorage) window.LabAuthStorage.markFirstLaunchDone();
      closeAuthModal();
    });
  }

  authToggleLink.addEventListener('click', (e) => {
    e.preventDefault();
    openAuthModal(authMode === 'login' ? 'register' : 'login');
  });

  authModalClose.addEventListener('click', closeAuthModal);
  navLoginBtn.addEventListener('click', (e) => { e.preventDefault(); openAuthModal('login'); });
  navSignupBtn.addEventListener('click', (e) => { e.preventDefault(); openAuthModal('register'); });
  
  navLogoutBtn.addEventListener('click', (e) => {
    e.preventDefault();
    authToken = null;
    authUser = null;
    if (window.LabAuthStorage) window.LabAuthStorage.clearSession();
    else {
      try { localStorage.removeItem('labdrop_token'); } catch (_) {}
      try { sessionStorage.removeItem('labdrop_token'); } catch (_) {}
    }
    updateAuthUI();
    showAlert('Logged out successfully.', 'info');
  });

  // "Log in with phone" (qr-login.js) finished: update in place so queued files stay
  window.addEventListener('labdrop:qr-login', (e) => {
    const detail = e.detail || {};
    if (!detail.token) return;
    e.preventDefault();
    applyAuthSession(detail.token, detail.user, false);
    closeAuthModal();
    showAlert('Logged in with your phone.', 'success');
    if (transferMode === 'save') {
      setTransferMode('save');
    }
  });

  authForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const endpoint = authMode === 'login' ? '/api/login' : '/api/register';
    const apiBase = getApiBase(false);
    const rememberChk = document.getElementById('authRememberCheck');
    const rememberDevice = IS_ANDROID_APP || Boolean(rememberChk && rememberChk.checked);
    authSubmitBtn.disabled = true;
    authError.style.display = 'none';

    try {
      const res = await fetch(`${apiBase}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: authEmail.value, password: authPassword.value, rememberDevice })
      });
      const data = await res.json().catch(() => ({}));
      
      if (res.ok && data.token) {
        applyAuthSession(data.token, data.user, rememberDevice);
        closeAuthModal();
        showAlert(authMode === 'login' ? 'Logged in successfully.' : 'Registered successfully.', 'success');
        
        // If they clicked "Save for Later" before, activate it now
        if (transferMode === 'save') {
           setTransferMode('save');
        }
      } else {
        authError.textContent = data.error || `Authentication failed (${res.status}).`;
        authError.style.display = 'block';
      }
    } catch (err) {
      authError.textContent = IS_ANDROID_APP
        ? 'Could not connect to labdrop.online. Please check your internet connection.'
        : 'Network error.';
      authError.style.display = 'block';
    } finally {
      authSubmitBtn.disabled = false;
    }
  });

  // ---- Mode Selector ----
  function setTransferMode(mode) {
    if (mode === 'save' && !authUser) {
      transferMode = 'save'; // remember intent
      openAuthModal('login');
      return;
    }
    transferMode = mode;
    if (modeQuick) modeQuick.classList.toggle('active', mode === 'quick');
    if (modeSave) modeSave.classList.toggle('active', mode === 'save');
    if (modalModeQuick) modalModeQuick.classList.toggle('active', mode === 'quick');
    if (modalModeSave) modalModeSave.classList.toggle('active', mode === 'save');
  }

  if (modeQuick) modeQuick.addEventListener('click', () => setTransferMode('quick'));
  if (modeSave) modeSave.addEventListener('click', () => setTransferMode('save'));
  if (modalModeQuick) modalModeQuick.addEventListener('click', () => setTransferMode('quick'));
  if (modalModeSave) modalModeSave.addEventListener('click', () => setTransferMode('save'));

  // ---- Render selected file list ----
  function renderFileList() {
    // Determine which files/links to show based on active folder
    const activeFolder = getActiveFolder();
    const currentFiles = activeFolder ? activeFolder.files : selectedFiles;
    const currentLinks = activeFolder ? activeFolder.links : selectedLinks;

    // --- Render files ---
    fileList.innerHTML = '';
    let totalSize = 0;

    currentFiles.forEach((file, index) => {
      totalSize += file.size;
      const cat = getFileCategory(file.name);
      const icon = FILE_ICONS[cat] || FILE_ICONS.file;
      const isEligibleRecord = cat === 'code' || cat === 'pdf' || cat === 'document' || cat === 'image';
      const isPreviewable = !isPptFile(file.name) && (isCodeFile(file.name) || isImageFile(file.name) || isPdfFile(file.name) || isOfficeFile(file.name) || cat === 'code' || cat === 'image' || cat === 'pdf');
      const recordBtnHtml = isEligibleRecord ? `<button type="button" class="file-item__record" data-index="${index}" title="Generate Lab Record with AI" style="font-size: 0.8rem; padding: 0.2rem 0.5rem; margin-right: 0.2rem; background: rgba(255, 209, 102, 0.2); border: 1px solid rgba(217, 119, 6, 0.4); border-radius: var(--radius-sm); color: #B45309; font-weight: 700; cursor: pointer;">AI Record</button>` : '';
      const previewBtnHtml = isPreviewable ? `<button type="button" class="file-item__preview" data-index="${index}" title="Preview ${escapeHtml(file.name)}" style="font-size: 0.8rem; padding: 0.2rem 0.5rem; margin-right: 0.2rem; background: rgba(14, 165, 233, 0.08); border: 1px solid rgba(14, 165, 233, 0.35); border-radius: var(--radius-sm); color: #0284c7; font-weight: 600; cursor: pointer;">Preview</button>` : '';

      const li = document.createElement('li');
      li.className = 'file-item';
      li.innerHTML = `
        <div class="file-card-top">
          <div class="file-item__icon file-item__icon--${cat}" ${isPreviewable ? `style="cursor: pointer;" title="Preview ${escapeHtml(file.name)}"` : ''}>${icon}</div>
          <div class="file-item__details ${isPreviewable ? 'file-item__details--clickable' : ''}" ${isPreviewable ? `title="Click to preview ${escapeHtml(file.name)}"` : ''} data-index="${index}">
            <div class="file-item__name" title="${escapeHtml(file.name)}">${escapeHtml(file.name)}</div>
            <div class="file-item__size">${formatBytes(file.size)}</div>
          </div>
          <button class="file-item__remove" data-index="${index}" title="Remove file" aria-label="Remove"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
        </div>
        <div class="file-item__actions">
          ${previewBtnHtml}
          ${recordBtnHtml}
          <button type="button" class="file-item__move" data-index="${index}" data-type="file" title="Move to folder" style="font-size: 0.8rem; padding: 0.2rem 0.5rem; background: var(--color-surface); border: 1px solid var(--color-border); border-radius: var(--radius-sm); color: var(--color-text-secondary); cursor: pointer;">Move</button>
        </div>
      `;
      fileList.appendChild(li);
    });

    // Bind file preview buttons and clickable details
    fileList.querySelectorAll('.file-item__preview').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.index, 10);
        if (currentFiles[idx]) openDesktopFilePreview(currentFiles[idx], true);
      });
    });
    fileList.querySelectorAll('.file-item__details--clickable').forEach((el) => {
      el.addEventListener('click', () => {
        const idx = parseInt(el.dataset.index, 10);
        if (currentFiles[idx]) openDesktopFilePreview(currentFiles[idx], true);
      });
    });

    // Bind file record buttons
    fileList.querySelectorAll('.file-item__record').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.index, 10);
        openLabRecordModal(currentFiles[idx]);
      });
    });

    // Bind file remove buttons
    fileList.querySelectorAll('.file-item__remove').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.index, 10);
        currentFiles.splice(idx, 1);
        renderFileList();
        saveWorkbenchDraft();
      });
    });

    // --- Render links & code snippets ---
    linkList.innerHTML = '';
    currentLinks.forEach((link, idx) => {
      const li = document.createElement('li');
      const isMultiLine = link.includes('\n');
      const isUrl = /^https?:\/\/[^\s]+$/.test(link.trim());
      const lineCount = link.split('\n').length;
      const typeLabel = isUrl ? 'Link' : isMultiLine ? `Code (${lineCount} lines)` : 'Text';
      
      if (!isUrl) {
        li.className = 'file-item file-item--code';
        li.innerHTML = `
          <div class="file-card-top">
            <div class="file-item__icon file-item__icon--code">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block; vertical-align:middle;"><polyline points="16 18 22 12 16 6"></polyline><polyline points="8 6 2 12 8 18"></polyline></svg>
            </div>
            <div class="file-item__details">
              <div style="display: flex; justify-content: space-between; width: 100%; align-items: center;">
                <span class="file-item__size" style="font-weight: 600; font-size: 0.82rem; color: var(--color-primary-dark);">${typeLabel}</span>
                <span style="font-size: 0.75rem; color: var(--color-text-secondary);">${link.length.toLocaleString()} chars</span>
              </div>
            </div>
            <button type="button" class="file-item__remove" data-index="${idx}" title="Remove" aria-label="Remove"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
          </div>
          <div class="file-item__name" style="margin-top: 6px; word-break: break-all;">${linkify(link)}</div>
          <div class="file-item__actions">
            <button type="button" class="file-item__move" data-index="${idx}" data-type="link" title="Move to folder" style="font-size: 0.8rem; padding: 0.2rem 0.5rem; background: var(--color-surface); border: 1px solid var(--color-border); border-radius: var(--radius-sm); color: var(--color-text-secondary); cursor: pointer;">Move</button>
          </div>
        `;
      } else {
        li.className = 'file-item';
        li.innerHTML = `
          <div class="file-card-top">
            <div class="file-item__icon file-item__icon--data"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg></div>
            <div class="file-item__details">
              <div class="file-item__name" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${linkify(link)}</div>
              <div class="file-item__size">Link</div>
            </div>
            <button type="button" class="file-item__remove" data-index="${idx}" title="Remove" aria-label="Remove"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
          </div>
          <div class="file-item__actions">
            <button type="button" class="file-item__move" data-index="${idx}" data-type="link" title="Move to folder" style="font-size: 0.8rem; padding: 0.2rem 0.5rem; background: var(--color-surface); border: 1px solid var(--color-border); border-radius: var(--radius-sm); color: var(--color-text-secondary); cursor: pointer;">Move</button>
          </div>
        `;
      }
      linkList.appendChild(li);
    });

    linkList.querySelectorAll('.file-item__remove').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const idx = parseInt(e.currentTarget.getAttribute('data-index'), 10);
        currentLinks.splice(idx, 1);
        renderFileList();
        saveWorkbenchDraft();
      });
    });

    // Bind move buttons
    document.querySelectorAll('.file-item__move').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const type = e.currentTarget.getAttribute('data-type');
        const idx = parseInt(e.currentTarget.getAttribute('data-index'), 10);
        openMoveModal(false, type, idx);
      });
    });

    // --- Summary ---
    const totalFiles = getTotalFileCount();
    const totalLinks = getTotalLinkCount();
    const allFilesTotalSize = getAllFiles().reduce((s, f) => s + f.size, 0);
    let summaryParts = [];
    if (totalFiles > 0) summaryParts.push(`${totalFiles} file(s)`);
    if (totalLinks > 0) summaryParts.push(`${totalLinks} link(s)`);
    fileSummary.textContent = summaryParts.join(', ') + (totalFiles > 0 ? ` · ${formatBytes(allFilesTotalSize)}` : '');
    if (activeFolder) {
      fileSummary.textContent = `${activeFolder.name}: ${currentFiles.length} file(s)` +
        (currentLinks.length > 0 ? `, ${currentLinks.length} link(s)` : '') +
        ` · ${formatBytes(totalSize)}`;
    }

    // --- Visibility ---
    if (hasAnyContent()) {
      fileListWrapper.classList.remove('section--hidden');
      transferOptions.classList.remove('section--hidden');
      createTransferBtn.disabled = false;
    } else {
      fileListWrapper.classList.add('section--hidden');
      transferOptions.classList.add('section--hidden');
      createTransferBtn.disabled = true;
    }

    // --- Render folder panel ---
    renderFolderPanel();

    // --- Update code detection banner & AI modal dropdowns ---
    updateCodeDetectionBanner();
    if (typeof populateHomeAiFileSelect === 'function') {
      populateHomeAiFileSelect();
    }
    if (typeof populateRecordSourceSelect === 'function') {
      populateRecordSourceSelect();
    }
  }

  // ---- Render folder panel ----
  function renderFolderPanel() {
    folderPanel.classList.remove('section--hidden');

    folderListEl.innerHTML = '';

    // Unorganized item
    const unorgItem = document.createElement('div');
    unorgItem.className = `folder-item${activeFolderId === null ? ' folder-item--active' : ''}`;
    const unorgFileCount = selectedFiles.length;
    const unorgLinkCount = selectedLinks.length;
    let unorgMeta = '';
    if (unorgFileCount > 0 || unorgLinkCount > 0) {
      const parts = [];
      if (unorgFileCount > 0) parts.push(`${unorgFileCount} file(s)`);
      if (unorgLinkCount > 0) parts.push(`${unorgLinkCount} link(s)`);
      unorgMeta = parts.join(', ');
    }
    unorgItem.innerHTML = `
      <div class="folder-item__icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"></polyline><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"></path></svg></div>
      <div class="folder-item__info">
        <div class="folder-item__name">Unorganized</div>
        ${unorgMeta ? `<div class="folder-item__meta">${unorgMeta}</div>` : ''}
      </div>
      <div class="folder-item__active-dot"></div>
    `;
    unorgItem.addEventListener('click', () => {
      activeFolderId = null;
      renderFileList();
    });
    folderListEl.appendChild(unorgItem);

    // Folder items
    folders.forEach(folder => {
      const item = document.createElement('div');
      item.className = `folder-item${folder.id === activeFolderId ? ' folder-item--active' : ''}`;
      const fc = folder.files.length;
      const lc = folder.links.length;
      let meta = '';
      if (fc > 0 || lc > 0) {
        const parts = [];
        if (fc > 0) parts.push(`${fc} file(s)`);
        if (lc > 0) parts.push(`${lc} link(s)`);
        meta = parts.join(', ');
      }
      item.innerHTML = `
        <div class="folder-item__icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg></div>
        <div class="folder-item__info">
          <div class="folder-item__name">${escapeHtml(folder.name)}</div>
          ${meta ? `<div class="folder-item__meta">${meta}</div>` : ''}
        </div>
        <div class="folder-item__active-dot"></div>
        <div class="folder-item__actions">
          <button class="folder-item__action-btn" data-action="rename" title="Rename" aria-label="Rename"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg></button>
          <button class="folder-item__action-btn folder-item__action-btn--danger" data-action="delete" title="Delete" aria-label="Delete"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg></button>
        </div>
      `;

      // Click to activate (but not on action buttons)
      item.addEventListener('click', (e) => {
        if (e.target.closest('.folder-item__actions')) return;
        activeFolderId = folder.id;
        renderFileList();
      });

      // Rename
      item.querySelector('[data-action="rename"]').addEventListener('click', async (e) => {
        e.stopPropagation();
        const newName = await window.LabDialog.prompt('Rename folder:', folder.name);
        if (newName && newName.trim()) {
          folder.name = newName.trim().substring(0, 40);
          renderFileList();
        }
      });

      // Delete
      item.querySelector('[data-action="delete"]').addEventListener('click', async (e) => {
        e.stopPropagation();
        const totalItems = folder.files.length + folder.links.length;
        const msg = totalItems > 0
          ? `Delete "${folder.name}" and its ${totalItems} item(s)?`
          : `Delete empty folder "${folder.name}"?`;
        if (await window.LabDialog.confirm(msg)) {
          folders = folders.filter(f => f.id !== folder.id);
          if (activeFolderId === folder.id) {
            activeFolderId = folders.length > 0 ? folders[0].id : null;
          }
          renderFileList();
        }
      });

      folderListEl.appendChild(item);
    });
  }

  // ---- Add files (folder-aware, with deduplication) ----
  function addFiles(newFiles) {
    const activeFolder = getActiveFolder();
    const targetFiles = activeFolder ? activeFolder.files : selectedFiles;

    let availableSlots = 30 - targetFiles.length;
    if (availableSlots <= 0) {
      showAlert('Maximum 30 files allowed per folder.');
      return;
    }

    if (newFiles.length > availableSlots) {
      showAlert(`Can only add ${availableSlots} more file(s). Ignored the rest.`, 'error');
      newFiles = newFiles.slice(0, availableSlots);
    }

    const existingNames = new Set(targetFiles.map((f) => f.name + '_' + f.size));
    let addedCount = 0;
    for (const file of newFiles) {
      const key = file.name + '_' + file.size;
      if (!existingNames.has(key)) {
        targetFiles.push(file);
        existingNames.add(key);
        addedCount++;
      }
    }

    if (addedCount > 0 && folders.length > 0) {
      const dest = activeFolder ? activeFolder.name : 'Unorganized';
      showToast(`${addedCount} file(s) added to <strong>${escapeHtml(dest)}</strong>`);
    }

    renderFileList();
    saveWorkbenchDraft();
  }

  window.addEventListener('labdrop:add-sample-lab', () => {
    const sampleCode = '// Sample LabDrop Program — Binary Search (C)\n#include <stdio.h>\n\nint binarySearch(const int arr[], int n, int target) {\n  int low = 0, high = n - 1;\n  while (low <= high) {\n    int mid = low + (high - low) / 2;\n    if (arr[mid] == target) return mid;\n    if (arr[mid] < target) low = mid + 1;\n    else high = mid - 1;\n  }\n  return -1;\n}\n\nint main(void) {\n  int nums[] = {2, 5, 8, 12, 16, 23};\n  printf("Index: %d\\n", binarySearch(nums, 6, 16));\n  return 0;\n}\n';
    const sampleFile = new File([sampleCode], 'sample_binary_search.c', { type: 'text/plain' });
    addFiles([sampleFile]);
    if (typeof showToast === 'function') showToast('Sample C lab added — try Create Transfer or AI Record!');
  });

  // ---- Clipboard Paste (Ctrl+V) ----
  document.addEventListener('paste', (e) => {
    // Only handle paste when we're on the select section
    if (selectSection.classList.contains('section--hidden')) return;
    // Don't intercept paste inside input/textarea
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea') return;

    const items = e.clipboardData && e.clipboardData.items;
    if (!items) return;

    const imageFiles = [];
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const blob = item.getAsFile();
        if (blob) {
          screenshotCounter++;
          const now = new Date();
          const ts = now.getFullYear() +
            String(now.getMonth() + 1).padStart(2, '0') +
            String(now.getDate()).padStart(2, '0') + '-' +
            String(now.getHours()).padStart(2, '0') +
            String(now.getMinutes()).padStart(2, '0') +
            String(now.getSeconds()).padStart(2, '0');
          const ext = blob.type.split('/')[1] || 'png';
          const fileName = `Screenshot-${ts}${screenshotCounter > 1 ? `-${screenshotCounter}` : ''}.${ext}`;
          const file = new File([blob], fileName, { type: blob.type });
          imageFiles.push(file);
        }
      }
    }

    if (imageFiles.length > 0) {
      e.preventDefault();
      addFiles(imageFiles);

      // Visual feedback on dropzone
      dropzone.classList.add('dropzone--pasting');
      setTimeout(() => dropzone.classList.remove('dropzone--pasting'), 600);
    }
  });

  // ---- Drag & Drop ----
  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dropzone--active');
  });

  dropzone.addEventListener('dragleave', () => {
    dropzone.classList.remove('dropzone--active');
  });

  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dropzone--active');
    if (e.dataTransfer.files.length > 0) {
      addFiles(Array.from(e.dataTransfer.files));
    }
  });

  // ---- File input change ----
  fileInput.addEventListener('change', () => {
    if (fileInput.files.length > 0) {
      addFiles(Array.from(fileInput.files));
      fileInput.value = '';
    }
  });

  // ---- Clear files (active folder only or all) ----
  clearFilesBtn.addEventListener('click', () => {
    const activeFolder = getActiveFolder();
    if (activeFolder) {
      activeFolder.files = [];
      activeFolder.links = [];
    } else {
      selectedFiles = [];
      selectedLinks = [];
    }
    renderFileList();
  });

  // ---- Move Files Logic ----
  const moveModal = document.getElementById('moveModal');
  const moveModalClose = document.getElementById('moveModalClose');
  const moveModalCancel = document.getElementById('moveModalCancel');
  const moveFolderList = document.getElementById('moveFolderList');
  const moveAllBtn = document.getElementById('moveAllBtn');
  
  let currentMoveState = {
    isMoveAll: false,
    itemType: null, // 'file' or 'link'
    itemIndex: -1
  };

  moveModalClose.addEventListener('click', () => moveModal.classList.remove('active'));
  moveModalCancel.addEventListener('click', () => moveModal.classList.remove('active'));

  moveAllBtn.addEventListener('click', () => {
    const activeFolder = getActiveFolder();
    const sourceFiles = activeFolder ? activeFolder.files : selectedFiles;
    const sourceLinks = activeFolder ? activeFolder.links : selectedLinks;
    if (sourceFiles.length === 0 && sourceLinks.length === 0) {
      showAlert('No items to move.');
      return;
    }
    openMoveModal(true);
  });

  function openMoveModal(isMoveAll, itemType = null, itemIndex = -1) {
    currentMoveState = { isMoveAll, itemType, itemIndex };
    moveFolderList.innerHTML = '';
    
    // Add "Unorganized" as a destination (if we are currently in a folder)
    if (activeFolderId !== null) {
      const btn = document.createElement('button');
      btn.className = 'btn btn--ghost btn--block';
      btn.style.textAlign = 'left';
      btn.innerHTML = '<span class="classic-icon" style="margin-right:6px;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"></polyline><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"></path></svg></span> Unorganized';
      btn.addEventListener('click', () => executeMove(null));
      moveFolderList.appendChild(btn);
    }
    
    // Add folders as destinations (excluding the current one)
    folders.forEach(folder => {
      if (folder.id === activeFolderId) return;
      const btn = document.createElement('button');
      btn.className = 'btn btn--ghost btn--block';
      btn.style.textAlign = 'left';
      btn.innerHTML = `<span class="classic-icon" style="margin-right:6px;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg></span> ${escapeHtml(folder.name)}`;
      btn.addEventListener('click', () => executeMove(folder.id));
      moveFolderList.appendChild(btn);
    });

    if (moveFolderList.children.length === 0) {
      showAlert('No other folders available to move to. Create a new folder first.');
      return;
    }

    moveModal.classList.add('active');
  }

  function executeMove(targetFolderId) {
    const sourceFiles = activeFolderId ? getActiveFolder().files : selectedFiles;
    const sourceLinks = activeFolderId ? getActiveFolder().links : selectedLinks;
    const targetFiles = targetFolderId ? folders.find(f => f.id === targetFolderId).files : selectedFiles;
    const targetLinks = targetFolderId ? folders.find(f => f.id === targetFolderId).links : selectedLinks;
    
    const targetName = targetFolderId ? folders.find(f => f.id === targetFolderId).name : 'Unorganized';

    if (currentMoveState.isMoveAll) {
      targetFiles.push(...sourceFiles);
      targetLinks.push(...sourceLinks);
      if (activeFolderId) {
        getActiveFolder().files = [];
        getActiveFolder().links = [];
      } else {
        selectedFiles.length = 0;
        selectedLinks.length = 0;
      }
      showToast(`Moved all items to <strong>${escapeHtml(targetName)}</strong>`);
    } else {
      if (currentMoveState.itemType === 'file') {
        const item = sourceFiles.splice(currentMoveState.itemIndex, 1)[0];
        targetFiles.push(item);
        showToast(`Moved file to <strong>${escapeHtml(targetName)}</strong>`);
      } else if (currentMoveState.itemType === 'link') {
        const item = sourceLinks.splice(currentMoveState.itemIndex, 1)[0];
        targetLinks.push(item);
        showToast(`Moved link to <strong>${escapeHtml(targetName)}</strong>`);
      }
    }
    
    moveModal.classList.remove('active');
    renderFileList();
  }

  // ---- Add link / code snippet (folder-aware) ----
  addLinkBtn.addEventListener('click', () => {
    let text = linkInput.value;
    if (!text.trim()) return;
    const activeFolder = getActiveFolder();
    const targetLinks = activeFolder ? activeFolder.links : selectedLinks;
    if (targetLinks.length >= 50) {
      showAlert('Maximum 50 items allowed per folder.');
      return;
    }
    // Push the raw content directly, preserving all leading indentation, tabs, and newlines
    targetLinks.push(text);
    linkInput.value = '';

    const isCode = text.includes('\n');
    const label = isCode ? 'Code snippet' : 'Text';
    if (folders.length > 0) {
      const dest = activeFolder ? activeFolder.name : 'Unorganized';
      showToast(`${label} added to <strong>${escapeHtml(dest)}</strong>`);
    } else {
      showToast(`${label} added`);
    }

    renderFileList();
  });

  // Support Tab key indentation (4 spaces) and Ctrl+Enter to submit
  linkInput.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const start = linkInput.selectionStart;
      const end = linkInput.selectionEnd;
      const val = linkInput.value;
      // Insert 4 spaces at cursor position
      linkInput.value = val.substring(0, start) + '    ' + val.substring(end);
      linkInput.selectionStart = linkInput.selectionEnd = start + 4;
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      addLinkBtn.click();
    }
  });

  // ---- Folder CRUD ----
  newFolderBtn.addEventListener('click', () => {
    newFolderRow.style.display = 'flex';
    newFolderInput.value = '';
    newFolderInput.focus();
  });

  cancelNewFolderBtn.addEventListener('click', () => {
    newFolderRow.style.display = 'none';
  });

  confirmNewFolderBtn.addEventListener('click', () => {
    createFolder();
  });

  newFolderInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      createFolder();
    }
  });

  function createFolder() {
    const name = newFolderInput.value.trim();
    if (!name) return;
    const id = 'folder_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
    const folder = { id, name: name.substring(0, 40), files: [], links: [] };
    folders.push(folder);
    activeFolderId = id; // Auto-activate newly created folder
    newFolderRow.style.display = 'none';
    newFolderInput.value = '';
    showToast(`Folder <strong>${escapeHtml(name)}</strong> created and activated`);
    renderFileList();
  }

  // ---- Show folder panel button even when no folders exist (inside hero card) ----
  // The "+ New Folder" button is always visible inside the folder panel.
  // But we also need a way to create the FIRST folder. Add it to the dropzone hint.
  dropzone.addEventListener('click', (e) => {
    if (e.target !== fileInput && e.target.tagName !== 'BUTTON') {
      fileInput.click();
    }
  });

  // ---- Multi-Stage Transfer Creation Wizard Logic ----
  let checkCodeDebounceTimer = null;
  let currentCodeCheckState = { code: '', available: false, checking: false };
  let currentWizardSlide = 0;
  let wizardSlideHistory = [0];
  let wizardAuthMode = 'login'; // 'login' or 'register'

  function updateStepDots(slideIdx) {
    const dots = document.querySelectorAll('.wizard-step-dot');
    let activeStep = 1;
    if (slideIdx === 2) activeStep = 2;
    else if (slideIdx === 3) activeStep = 3;
    else activeStep = 1;

    dots.forEach((dot, idx) => {
      const step = parseInt(dot.getAttribute('data-step') || (idx + 1), 10);
      dot.classList.toggle('active', step <= activeStep);
    });
  }

  function updateSelectedModeChip() {
    const customCodeGroup = document.getElementById('wizardCustomCodeGroup');
    if (customCodeGroup) {
      customCodeGroup.style.display = (transferMode === 'offline') ? 'none' : '';
    }
    if (!wizardSelectedModeChip) return;
    if (transferMode === 'offline') {
      wizardSelectedModeChip.innerHTML = `
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M5 12.55a11 11 0 0 1 14.08 0"></path><line x1="12" y1="20" x2="12.01" y2="20"></line></svg>
        <span>Offline LAN</span>
      `;
      wizardSelectedModeChip.className = 'wizard-mode-pill-tag wizard-mode-pill-tag--offline';
    } else if (transferMode === 'save') {
      wizardSelectedModeChip.innerHTML = `
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline></svg>
        <span>7-Day Saved</span>
      `;
      wizardSelectedModeChip.className = 'wizard-mode-pill-tag wizard-mode-pill-tag--save';
    } else {
      wizardSelectedModeChip.innerHTML = `
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
        <span>30-Min Quick</span>
      `;
      wizardSelectedModeChip.className = 'wizard-mode-pill-tag wizard-mode-pill-tag--quick';
    }
  }

  function goToWizardSlide(targetIdx, pushHistory = true) {
    currentWizardSlide = targetIdx;
    if (pushHistory) {
      wizardSlideHistory.push(targetIdx);
    }

    if (wizardViewport) {
      wizardViewport.scrollLeft = 0;
    }

    if (wizardTrack) {
      wizardTrack.style.transform = `translateX(-${targetIdx * 100}%)`;
    }

    if (wizardBackBtn) {
      wizardBackBtn.style.visibility = (wizardSlideHistory.length > 1) ? 'visible' : 'hidden';
    }

    updateStepDots(targetIdx);
    updateSelectedModeChip();

    // Auto-focus relevant field after slide transition without triggering container scroll
    setTimeout(() => {
      if (wizardViewport) wizardViewport.scrollLeft = 0;
      if (targetIdx === 1 && wizardAuthEmail) {
        wizardAuthEmail.focus({ preventScroll: true });
      } else if (targetIdx === 2) {
        if (transferMode === 'offline' && modalTransferName) {
          modalTransferName.focus({ preventScroll: true });
        } else if (modalCustomCodeInput) {
          modalCustomCodeInput.focus({ preventScroll: true });
        }
      } else if (targetIdx === 3 && modalCustomPin) {
        modalCustomPin.focus({ preventScroll: true });
      }
    }, 180);
  }

  function goBackWizardSlide() {
    if (wizardSlideHistory.length > 1) {
      wizardSlideHistory.pop();
      const prevIdx = wizardSlideHistory[wizardSlideHistory.length - 1];
      goToWizardSlide(prevIdx, false);
    }
  }

  function openCustomCodeModal() {
    if (!customCodeModal) {
      executeTransferUpload(workbenchCustomCode ? workbenchCustomCode.value.trim().toUpperCase() : null);
      return;
    }

    const allFiles = getAllFiles();
    const allLinks = getAllLinks();

    if (customCodeModalItemsCount) {
      const parts = [];
      if (allFiles.length > 0) parts.push(`${allFiles.length} file${allFiles.length !== 1 ? 's' : ''}`);
      if (allLinks.length > 0) parts.push(`${allLinks.length} note/link${allLinks.length !== 1 ? 's' : ''}`);
      customCodeModalItemsCount.textContent = parts.join(' · ') || '1 item';
    }

    // Reset wizard to initial stage 1
    wizardSlideHistory = [0];
    goToWizardSlide(0, false);
    updateSelectedModeChip();

    // Sync Transfer Name from workbench
    if (modalTransferName && transferNameInput) {
      modalTransferName.value = transferNameInput.value.trim();
    }

    // Sync Custom Code from workbench
    const codeToSet = workbenchCustomCode ? workbenchCustomCode.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
    if (modalCustomCodeInput) {
      modalCustomCodeInput.value = codeToSet;
    }
    updateModalCodeUI(codeToSet);

    // Reset PIN inputs
    if (modalCustomPin) modalCustomPin.value = '';
    if (modalPinError) modalPinError.style.display = 'none';

    customCodeModal.classList.add('active');
  }

  function closeCustomCodeModal() {
    if (customCodeModal) customCodeModal.classList.remove('active');
    if (checkCodeDebounceTimer) clearTimeout(checkCodeDebounceTimer);
  }

  function updateModalCodeUI(val) {
    if (checkCodeDebounceTimer) clearTimeout(checkCodeDebounceTimer);

    if (modalClearCustomCodeBtn) {
      modalClearCustomCodeBtn.style.display = val.length > 0 ? 'flex' : 'none';
    }

    if (modalCustomCodeInput) {
      modalCustomCodeInput.classList.remove('is-valid', 'is-invalid');
    }

    if (!val) {
      currentCodeCheckState = { code: '', available: true, checking: false };
      if (modalCodeStatus) {
        modalCodeStatus.innerHTML = `
          <div class="code-status-default">
            <svg class="code-status-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="12" y1="16" x2="12" y2="12"></line>
              <line x1="12" y1="8" x2="12.01" y2="8"></line>
            </svg>
            <span class="code-status-text">Leave blank to auto-generate code.</span>
          </div>
        `;
      }
      return;
    }

    if (val.length < 4) {
      currentCodeCheckState = { code: val, available: false, checking: false };
      if (modalCustomCodeInput) modalCustomCodeInput.classList.add('is-invalid');
      if (modalCodeStatus) {
        modalCodeStatus.innerHTML = `
          <div class="code-status-checking">
            <svg class="code-status-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="12" y1="8" x2="12" y2="12"></line>
              <line x1="12" y1="16" x2="12.01" y2="16"></line>
            </svg>
            <span class="code-status-text">Code must be at least 4 alphanumeric characters (${val.length}/4).</span>
          </div>
        `;
      }
      return;
    }

    // Length >= 4
    currentCodeCheckState = { code: val, available: false, checking: true };
    if (modalCodeStatus) {
      modalCodeStatus.innerHTML = `
        <div class="code-status-checking">
          <svg class="code-status-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="10"></circle>
            <path d="M12 6v6l4 2"></path>
          </svg>
          <span class="code-status-text">Checking availability for "<strong>${escapeHtml(val)}</strong>"…</span>
        </div>
      `;
    }

    checkCodeDebounceTimer = setTimeout(async () => {
      const isOfflineChoice = (transferMode === 'offline');
      const apiBase = getApiBase(isOfflineChoice);
      try {
        const res = await fetch(`${apiBase}/api/transfer/check-code/${encodeURIComponent(val)}`);
        const data = await res.json().catch(() => ({}));
        
        if (modalCustomCodeInput && modalCustomCodeInput.value.trim() !== val) return;

        if (res.ok && data.available) {
          currentCodeCheckState = { code: val, available: true, checking: false };
          if (modalCustomCodeInput) {
            modalCustomCodeInput.classList.add('is-valid');
            modalCustomCodeInput.classList.remove('is-invalid');
          }
          if (modalCodeStatus) {
            modalCodeStatus.innerHTML = `
              <div class="code-status-available">
                <svg class="code-status-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="20 6 9 17 4 12"></polyline>
                </svg>
                <span class="code-status-text">"<strong>${escapeHtml(val)}</strong>" is available!</span>
              </div>
            `;
          }
        } else {
          currentCodeCheckState = { code: val, available: false, checking: false };
          if (modalCustomCodeInput) {
            modalCustomCodeInput.classList.add('is-invalid');
            modalCustomCodeInput.classList.remove('is-valid');
          }
          if (modalCodeStatus) {
            modalCodeStatus.innerHTML = `
              <div class="code-status-error">
                <svg class="code-status-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="12" cy="12" r="10"></circle>
                  <line x1="15" y1="9" x2="9" y2="15"></line>
                  <line x1="9" y1="9" x2="15" y2="15"></line>
                </svg>
                <span class="code-status-text">${escapeHtml(data.error || 'This code is already taken.')}</span>
              </div>
            `;
          }
        }
      } catch (err) {
        if (modalCustomCodeInput && modalCustomCodeInput.value.trim() !== val) return;
        currentCodeCheckState = { code: val, available: false, checking: false };
        if (modalCodeStatus) {
          const netMsg = (!isOfflineChoice && IS_ANDROID_APP)
            ? 'Could not reach labdrop.online to check code. Check internet or use Offline Direct Transfer.'
            : 'Network error checking code. Try another code or auto-generate.';
          modalCodeStatus.innerHTML = `
            <div class="code-status-error">
              <svg class="code-status-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="12" y1="8" x2="12" y2="12"></line>
                <line x1="12" y1="16" x2="12.01" y2="16"></line>
              </svg>
              <span class="code-status-text">${escapeHtml(netMsg)}</span>
            </div>
          `;
        }
      }
    }, 280);
  }

  async function validateCustomCodeInput() {
    const val = modalCustomCodeInput ? modalCustomCodeInput.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
    if (!val) return ''; // blank is allowed (auto-generate)

    if (val.length < 4) {
      if (modalCustomCodeInput) {
        modalCustomCodeInput.classList.add('shake');
        modalCustomCodeInput.focus();
        setTimeout(() => modalCustomCodeInput.classList.remove('shake'), 350);
      }
      return null;
    }

    if (currentCodeCheckState.checking) {
      for (let i = 0; i < 10; i++) {
        await new Promise(r => setTimeout(r, 100));
        if (!currentCodeCheckState.checking) break;
      }
    }

    if (!currentCodeCheckState.available) {
      if (modalCustomCodeInput) {
        modalCustomCodeInput.classList.add('shake');
        modalCustomCodeInput.focus();
        setTimeout(() => modalCustomCodeInput.classList.remove('shake'), 350);
      }
      return null;
    }

    return val;
  }

  // --- Stage 1 Button Listeners ---
  if (wizardTypeQuickBtn) {
    wizardTypeQuickBtn.addEventListener('click', () => {
      setTransferMode('quick');
      updateSelectedModeChip();
      if (modalCustomCodeInput && modalCustomCodeInput.value.trim()) {
        updateModalCodeUI(modalCustomCodeInput.value.trim());
      }
      goToWizardSlide(2);
    });
  }

  if (wizardTypeSaveBtn) {
    wizardTypeSaveBtn.addEventListener('click', () => {
      if (authUser) {
        setTransferMode('save');
        updateSelectedModeChip();
        if (modalCustomCodeInput && modalCustomCodeInput.value.trim()) {
          updateModalCodeUI(modalCustomCodeInput.value.trim());
        }
        goToWizardSlide(2);
      } else {
        setPasswordVisibility(wizardAuthPassword, toggleWizardPasswordBtn, false);
        goToWizardSlide(1); // Prompt login in-modal
      }
    });
  }

  if (wizardTypeOfflineBtn) {
    wizardTypeOfflineBtn.addEventListener('click', () => {
      if (!IS_OFFLINE_CAPABLE) return;
      if (window.AndroidBridge && typeof window.AndroidBridge.requestLocalNetworkAccess === 'function') {
        try { window.AndroidBridge.requestLocalNetworkAccess(); } catch (_) {}
      }
      setTransferMode('offline');
      updateSelectedModeChip();
      if (modalCustomCodeInput && modalCustomCodeInput.value.trim()) {
        updateModalCodeUI(modalCustomCodeInput.value.trim());
      }
      goToWizardSlide(2);
    });
  }

  // --- In-Wizard Auth Form Listeners ---
  if (wizardAuthToggleLink) {
    wizardAuthToggleLink.addEventListener('click', (e) => {
      e.preventDefault();
      wizardAuthMode = (wizardAuthMode === 'login') ? 'register' : 'login';
      if (wizardAuthTitle) {
        wizardAuthTitle.textContent = (wizardAuthMode === 'login') ? 'Log In to Save for 7 Days' : 'Create Account to Save for 7 Days';
      }
      if (wizardAuthSubmitBtn) {
        wizardAuthSubmitBtn.textContent = (wizardAuthMode === 'login') ? 'Log In & Continue →' : 'Sign Up & Continue →';
      }
      if (wizardAuthToggleText) {
        wizardAuthToggleText.textContent = (wizardAuthMode === 'login') ? "Don't have an account?" : 'Already have an account?';
      }
      wizardAuthToggleLink.textContent = (wizardAuthMode === 'login') ? 'Sign Up' : 'Log In';
      setPasswordVisibility(wizardAuthPassword, toggleWizardPasswordBtn, false);
      if (wizardAuthPassword) {
        wizardAuthPassword.setAttribute('autocomplete', wizardAuthMode === 'login' ? 'current-password' : 'new-password');
      }
      const wizardAuthForgotRow = document.getElementById('wizardAuthForgotRow');
      if (wizardAuthForgotRow) {
        wizardAuthForgotRow.style.display = wizardAuthMode === 'login' ? 'flex' : 'none';
      }
      if (wizardAuthError) wizardAuthError.style.display = 'none';
    });
  }

  const wizardForgotPasswordBtn = document.getElementById('wizardForgotPasswordBtn');
  if (wizardForgotPasswordBtn) {
    wizardForgotPasswordBtn.addEventListener('click', () => {
      if (!window.LabForgotPassword) return;
      const prefillEmail = wizardAuthEmail ? wizardAuthEmail.value.trim() : '';
      window.LabForgotPassword.open({
        apiBase: getApiBase(false),
        initialEmail: prefillEmail,
        onSuccess: (data) => {
          const rememberChk = document.getElementById('wizardRememberCheck');
          const rememberDevice = IS_ANDROID_APP || Boolean(rememberChk && rememberChk.checked);
          applyAuthSession(data.token, data.user, rememberDevice);
          setTransferMode('save');
          updateSelectedModeChip();
          if (modalCustomCodeInput && modalCustomCodeInput.value.trim()) {
            updateModalCodeUI(modalCustomCodeInput.value.trim());
          }
          showAlert('Password reset! Logged in successfully.', 'success');
          goToWizardSlide(2);
        }
      });
    });
  }

  if (wizardAuthSubmitBtn) {
    wizardAuthSubmitBtn.addEventListener('click', async () => {
      const email = wizardAuthEmail ? wizardAuthEmail.value.trim() : '';
      const password = wizardAuthPassword ? wizardAuthPassword.value : '';

      if (!email || !password) {
        if (wizardAuthError) {
          wizardAuthError.textContent = 'Please enter both email and password.';
          wizardAuthError.style.display = 'block';
        }
        return;
      }

      wizardAuthSubmitBtn.disabled = true;
      wizardAuthSubmitBtn.textContent = 'Connecting…';
      if (wizardAuthError) wizardAuthError.style.display = 'none';

      try {
        const endpoint = wizardAuthMode === 'register' ? '/api/register' : '/api/login';
        const apiBase = getApiBase(false);
        const rememberChk = document.getElementById('wizardRememberCheck');
        const rememberDevice = IS_ANDROID_APP || Boolean(rememberChk && rememberChk.checked);
        const res = await fetch(`${apiBase}${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password, rememberDevice })
        });
        const data = await res.json().catch(() => ({}));

        if (res.ok && data.token) {
          applyAuthSession(data.token, data.user, rememberDevice);
          setTransferMode('save');
          updateSelectedModeChip();
          if (modalCustomCodeInput && modalCustomCodeInput.value.trim()) {
            updateModalCodeUI(modalCustomCodeInput.value.trim());
          }
          goToWizardSlide(2);
        } else {
          if (wizardAuthError) {
            wizardAuthError.textContent = data.error || 'Authentication failed. Please check credentials.';
            wizardAuthError.style.display = 'block';
          }
        }
      } catch (err) {
        if (wizardAuthError) {
          wizardAuthError.textContent = IS_ANDROID_APP
            ? 'Could not connect to labdrop.online. Please check your internet connection.'
            : 'Network error. Please try again.';
          wizardAuthError.style.display = 'block';
        }
      } finally {
        wizardAuthSubmitBtn.disabled = false;
        wizardAuthSubmitBtn.textContent = (wizardAuthMode === 'login') ? 'Log In & Continue →' : 'Sign Up & Continue →';
      }
    });
  }

  if (wizardAuthFallbackQuickBtn) {
    wizardAuthFallbackQuickBtn.addEventListener('click', () => {
      setTransferMode('quick');
      updateSelectedModeChip();
      goToWizardSlide(2);
    });
  }

  // --- Stage 2 Two Buttons (With PIN vs Without PIN) ---
  if (wizardBtnWithPin) {
    wizardBtnWithPin.addEventListener('click', async () => {
      const validCode = (transferMode === 'offline') ? '' : await validateCustomCodeInput();
      if (validCode === null) return;

      if (modalTransferName && transferNameInput) {
        transferNameInput.value = modalTransferName.value.trim();
      }
      if (workbenchCustomCode) {
        workbenchCustomCode.value = validCode;
      }

      // Slide to PIN step
      goToWizardSlide(3);
    });
  }

  if (wizardBtnNoPin) {
    wizardBtnNoPin.addEventListener('click', async () => {
      const validCode = (transferMode === 'offline') ? '' : await validateCustomCodeInput();
      if (validCode === null) return;

      if (modalTransferName && transferNameInput) {
        transferNameInput.value = modalTransferName.value.trim();
      }
      if (workbenchCustomCode) {
        workbenchCustomCode.value = validCode;
      }

      // Create transfer without PIN
      if (requirePinCheck) requirePinCheck.checked = false;
      if (customPinInput) customPinInput.value = '';
      if (modalCustomPin) modalCustomPin.value = '';

      closeCustomCodeModal();
      executeTransferUpload(validCode || null);
    });
  }

  // --- Stage 3 Final PIN Submit ---
  function handleFinalPinTransfer() {
    const pinVal = modalCustomPin ? modalCustomPin.value.trim() : '';
    if (!pinVal || pinVal.length !== 6 || !/^\d{6}$/.test(pinVal)) {
      if (modalPinError) modalPinError.style.display = 'block';
      if (modalCustomPin) {
        modalCustomPin.classList.add('shake');
        modalCustomPin.focus();
        setTimeout(() => modalCustomPin.classList.remove('shake'), 350);
      }
      return;
    }

    if (requirePinCheck) requirePinCheck.checked = true;
    if (customPinInput) customPinInput.value = pinVal;

    const finalCode = (transferMode === 'offline')
      ? ''
      : ((modalCustomCodeInput && modalCustomCodeInput.value.trim().toUpperCase()) ||
         (workbenchCustomCode && workbenchCustomCode.value.trim().toUpperCase()) || '');

    closeCustomCodeModal();
    executeTransferUpload(finalCode || null);
  }

  if (wizardFinalPinTransferBtn) {
    wizardFinalPinTransferBtn.addEventListener('click', handleFinalPinTransfer);
  }

  // --- Modal Navigation & Input Event Listeners ---
  if (wizardViewport) {
    wizardViewport.addEventListener('scroll', () => {
      if (wizardViewport.scrollLeft !== 0) wizardViewport.scrollLeft = 0;
    });
  }
  if (wizardBackBtn) {
    wizardBackBtn.addEventListener('click', goBackWizardSlide);
  }
  if (customCodeModalClose) {
    customCodeModalClose.addEventListener('click', closeCustomCodeModal);
  }
  if (modalCancelTransferBtn) {
    modalCancelTransferBtn.addEventListener('click', closeCustomCodeModal);
  }
  if (customCodeModal) {
    customCodeModal.addEventListener('click', (e) => {
      if (e.target === customCodeModal) closeCustomCodeModal();
    });
  }

  if (modalClearCustomCodeBtn) {
    modalClearCustomCodeBtn.addEventListener('click', () => {
      if (modalCustomCodeInput) {
        modalCustomCodeInput.value = '';
        if (workbenchCustomCode) workbenchCustomCode.value = '';
        updateModalCodeUI('');
        modalCustomCodeInput.focus();
      }
    });
  }
  if (modalCustomCodeInput) {
    modalCustomCodeInput.addEventListener('input', () => {
      const cleaned = modalCustomCodeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
      modalCustomCodeInput.value = cleaned;
      if (workbenchCustomCode) workbenchCustomCode.value = cleaned;
      updateModalCodeUI(cleaned);
    });
    modalCustomCodeInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (wizardBtnNoPin) wizardBtnNoPin.click();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeCustomCodeModal();
      }
    });
  }
  if (modalTransferName) {
    modalTransferName.addEventListener('input', () => {
      if (transferNameInput) transferNameInput.value = modalTransferName.value;
    });
    modalTransferName.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (modalCustomCodeInput) modalCustomCodeInput.focus();
      }
    });
  }
  if (modalCustomPin) {
    modalCustomPin.addEventListener('input', () => {
      modalCustomPin.value = modalCustomPin.value.replace(/\D/g, '').slice(0, 6);
      if (customPinInput) customPinInput.value = modalCustomPin.value;
      if (modalPinError) modalPinError.style.display = 'none';
    });
    modalCustomPin.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleFinalPinTransfer();
      }
    });
  }
  if (wizardAuthEmail) {
    wizardAuthEmail.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (wizardAuthPassword) wizardAuthPassword.focus();
      }
    });
  }
  if (wizardAuthPassword) {
    wizardAuthPassword.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (wizardAuthSubmitBtn) wizardAuthSubmitBtn.click();
      }
    });
  }
  if (workbenchCustomCode) {
    workbenchCustomCode.addEventListener('input', () => {
      const cleaned = workbenchCustomCode.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
      workbenchCustomCode.value = cleaned;
      if (modalCustomCodeInput) modalCustomCodeInput.value = cleaned;
    });
  }
  if (transferNameInput) {
    transferNameInput.addEventListener('input', () => {
      if (modalTransferName) modalTransferName.value = transferNameInput.value;
    });
  }

  // ---- Create Transfer ----
  createTransferBtn.addEventListener('click', async () => {
    if (!hasAnyContent()) {
      showAlert('Please select at least one file or link.');
      return;
    }

    // Gather ALL files from root + all folders
    const allFiles = getAllFiles();
    
    const MAX_FILE_SIZE = 250 * 1024 * 1024; // 250 MB
    const MAX_TOTAL_SIZE = 1024 * 1024 * 1024; // 1 GB (1,024 MB)
    const MAX_FILES = 30;

    if (allFiles.length > MAX_FILES) {
      showAlert(`Maximum ${MAX_FILES} files allowed per transfer.`);
      return;
    }

    const oversizedFile = allFiles.find(f => f.size > MAX_FILE_SIZE);
    if (oversizedFile) {
      showAlert(`File too large: "${oversizedFile.name}" exceeds the 250MB limit.`);
      return;
    }

    const totalSize = allFiles.reduce((sum, f) => sum + (f.size || 0), 0);
    if (totalSize > MAX_TOTAL_SIZE) {
      showAlert('Total transfer size exceeds the 1GB (1,024MB) limit.');
      return;
    }

    // Always pop up the transfer options dialogue box
    openCustomCodeModal();
  });

  // ---- Execute Transfer Upload (Direct S3 or Relayed Fallback) ----
  async function executeTransferUpload(customCode) {
    const allFiles = getAllFiles();
    const allLinks = getAllLinks();

    if (paperJetGlider) paperJetGlider.style.left = '0%';
    if (progressBarFill) progressBarFill.style.width = '0%';
    showSection(uploadSection);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    // Build folder structure map: { filename -> folderName }
    const folderStructure = {};
    folders.forEach(folder => {
      folder.files.forEach(file => {
        folderStructure[file.name] = folder.name;
      });
      // Also map links to folders
      folder.links.forEach(link => {
        folderStructure['link:' + link] = folder.name;
      });
    });

    function updateUploadProgress(loaded, total) {
      const pct = total > 0 ? Math.min(99, Math.round((loaded / total) * 100)) : 0;
      if (progressBarFill) progressBarFill.style.width = pct + '%';
      if (paperJetGlider) paperJetGlider.style.left = pct + '%';
      if (progressText) progressText.textContent = `Uploading… ${pct}%`;
    }

    const isOfflineChoice = (transferMode === 'offline');
    const isAndroidApp = IS_ANDROID_APP;
    const apiBase = getApiBase(isOfflineChoice);

    try {
      let response = null;

      const resolvedName = (modalTransferName && modalTransferName.value.trim()) || (transferNameInput && transferNameInput.value.trim()) || undefined;
      const resolvedPinVal = (modalCustomPin && modalCustomPin.value.trim()) || (customPinInput && customPinInput.value.trim()) || '';
      // The PIN checkboxes are no longer on the page; a valid 6-digit PIN (cleared by "Transfer Without PIN") means protect it.
      const resolvedRequirePin = Boolean((modalRequirePin && modalRequirePin.checked) || (requirePinCheck && requirePinCheck.checked) || /^\d{6}$/.test(resolvedPinVal));

      // ---- Method 1: High-Capacity Direct-to-S3 Presigned Upload ----
      let pendingDirectTransferId = null;
      try {
        const filesMeta = allFiles.map((f) => ({
          name: f.name,
          size: f.size,
          type: f.type || 'application/octet-stream'
        }));

        const initPayload = {
          files: filesMeta,
          links: allLinks,
          folderStructure,
          transferName: resolvedName,
          customCode: customCode || undefined,
          requirePin: resolvedRequirePin,
          saveForLater: transferMode === 'save',
          isOffline: isOfflineChoice,
          proximityLock: false,
          senderLat: null,
          senderLon: null
        };

        if (resolvedRequirePin && resolvedPinVal.length === 6 && /^\d+$/.test(resolvedPinVal)) {
          initPayload.customPin = resolvedPinVal;
        }

        const initRes = await fetch(`${apiBase}/api/upload/initiate`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {})
          },
          body: JSON.stringify(initPayload)
        }).catch(err => {
          if (!isOfflineChoice && isAndroidApp) {
            const netErr = new Error('Could not connect to labdrop.online. Please check your internet connection, or choose "Offline Direct Transfer" to share without internet.');
            netErr.noFallback = true;
            throw netErr;
          }
          throw err;
        });

        if (!initRes.ok) {
          const errData = await initRes.json().catch(() => ({}));
          if (initRes.status === 503 && !isOfflineChoice && isAndroidApp) {
            const offlineErr = new Error(
              'Could not connect to labdrop.online. Please check your internet connection, or choose "Offline Direct Transfer" to share without internet.'
            );
            offlineErr.noFallback = true;
            throw offlineErr;
          }
          const httpErr = new Error(errData.error || `Upload initiate failed (${initRes.status}).`);
          if (initRes.status >= 400 && initRes.status < 500) {
            httpErr.noFallback = true;
          }
          throw httpErr;
        }

        const initData = await initRes.json();
        if (!initData.isComplete && initData.transferId) pendingDirectTransferId = initData.transferId;

        if (initData.isComplete) {
          // Links only, no files to upload
          if (progressBarFill) progressBarFill.style.width = '100%';
          if (paperJetGlider) paperJetGlider.style.left = '100%';
          response = initData;
        } else {
          // Upload each file directly to S3 with aggregate progress tracking
          const loadedPerFile = new Array(allFiles.length).fill(0);
          const totalBytes = allFiles.reduce((sum, f) => sum + (f.size || 0), 0) || 1;

          const presignedList = initData.files || initData.uploadUrls || [];
          const uploadPromises = allFiles.map((file, idx) => {
            const presigned = presignedList[idx];
            if (!presigned || !presigned.uploadUrl) {
              return Promise.reject(new Error(`Missing upload URL for "${file.name}".`));
            }

            return new Promise((resolve, reject) => {
              const putXhr = new XMLHttpRequest();
              putXhr.open('PUT', presigned.uploadUrl);
              putXhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');

              putXhr.upload.addEventListener('progress', (e) => {
                if (e.lengthComputable) {
                  loadedPerFile[idx] = e.loaded;
                  const totalLoaded = loadedPerFile.reduce((sum, v) => sum + v, 0);
                  updateUploadProgress(totalLoaded, totalBytes);
                }
              });

              putXhr.onload = () => {
                if (putXhr.status >= 200 && putXhr.status < 300) {
                  loadedPerFile[idx] = file.size;
                  resolve();
                } else {
                  reject(new Error(`Direct S3 upload failed for "${file.name}" (HTTP ${putXhr.status}).`));
                }
              };

              putXhr.onerror = () => reject(new Error(`Direct S3 network error for "${file.name}".`));
              putXhr.send(file);
            });
          });

          await Promise.all(uploadPromises);

          if (progressBarFill) progressBarFill.style.width = '100%';
          if (paperJetGlider) paperJetGlider.style.left = '100%';
          if (progressText) progressText.textContent = 'Finalizing transfer…';

          // Complete the transfer
          const compRes = await fetch(`${apiBase}/api/upload/complete`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {})
            },
            body: JSON.stringify({
              transferId: initData.transferId,
              pin: initData.pin
            })
          });

          if (!compRes.ok) {
            const errData = await compRes.json().catch(() => ({}));
            throw new Error(errData.error || `Finalizing transfer failed (${compRes.status}).`);
          }

          response = await compRes.json();
        }
      } catch (directErr) {
        if (directErr && directErr.noFallback) {
          throw directErr;
        }
        console.warn('[Direct S3 Upload] Falling back to server-relayed upload:', directErr.message);

        // Remove the half-created transfer so it does not linger in My Files or hold the custom code.
        if (pendingDirectTransferId) {
          await fetch(`${apiBase}/api/transfer/${pendingDirectTransferId}`, {
            method: 'DELETE',
            headers: authToken ? { 'Authorization': `Bearer ${authToken}` } : {}
          }).catch(() => {});
          pendingDirectTransferId = null;
        }

        // ---- Method 2: Fallback to Server-Relayed Upload ----
        const formData = new FormData();
        allFiles.forEach((file) => formData.append('files', file));
        if (allLinks.length > 0) {
          formData.append('links', JSON.stringify(allLinks));
        }
        if (Object.keys(folderStructure).length > 0) {
          formData.append('folderStructure', JSON.stringify(folderStructure));
        }
        const fallbackName = (modalTransferName && modalTransferName.value.trim()) || (transferNameInput && transferNameInput.value.trim()) || '';
        const fallbackPinVal = (modalCustomPin && modalCustomPin.value.trim()) || (customPinInput && customPinInput.value.trim()) || '';
        const fallbackRequirePin = Boolean((modalRequirePin && modalRequirePin.checked) || (requirePinCheck && requirePinCheck.checked) || /^\d{6}$/.test(fallbackPinVal));

        if (fallbackName) {
          formData.append('transferName', fallbackName);
        }
        if (customCode) {
          formData.append('customCode', customCode);
        }
        formData.append('requirePin', fallbackRequirePin ? 'true' : 'false');
        if (fallbackRequirePin && fallbackPinVal.length === 6 && /^\d+$/.test(fallbackPinVal)) {
          formData.append('customPin', fallbackPinVal);
        }
        if (transferMode === 'save') {
          formData.append('saveForLater', 'true');
        }

        const xhr = new XMLHttpRequest();
        xhr.upload.addEventListener('progress', (e) => {
          if (e.lengthComputable) {
            const pct = Math.round((e.loaded / e.total) * 100);
            if (progressBarFill) progressBarFill.style.width = pct + '%';
            if (paperJetGlider) paperJetGlider.style.left = pct + '%';
            if (progressText) progressText.textContent = `Uploading… ${pct}%`;
          }
        });

        response = await new Promise((resolve, reject) => {
          xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) {
              try {
                resolve(JSON.parse(xhr.responseText));
              } catch {
                reject(new Error('Invalid server response.'));
              }
              } else if (xhr.status === 503 && !isOfflineChoice && isAndroidApp) {
                reject(new Error('Could not connect to labdrop.online. Please check your internet connection, or choose "Offline Direct Transfer" to share without internet.'));
              } else {
                try {
                  const err = JSON.parse(xhr.responseText);
                  reject(new Error(err.error || 'Upload failed.'));
                } catch {
                  reject(new Error('Upload failed (HTTP ' + xhr.status + ').'));
                }
              }
            };
            xhr.onerror = () => {
              if (!isOfflineChoice && isAndroidApp) {
                reject(new Error('Could not connect to LabDrop online. Please check your internet connection, or choose "Offline LAN" to share without internet.'));
              } else {
                reject(new Error('Network error. Make sure the server is running.'));
              }
            };
          xhr.open('POST', `${apiBase}/api/upload`);
          if (authToken) {
            xhr.setRequestHeader('Authorization', `Bearer ${authToken}`);
          }
          xhr.send(formData);
        });
      }

      if (response) {
        response._isOffline = isOfflineChoice;
        response._apiBase = apiBase;
      }
      currentTransfer = response;
      showTransferView(response);
    } catch (err) {
      showSection(selectSection);
      showAlert(err.message);
    }
  }

  function getShareableTransferUrl(transfer) {
    if (!transfer) return window.location.href;
    const isOffline = transfer.isOffline || (transfer.transfer && transfer.transfer.isOffline) || (transferMode === 'offline');
    const code = transfer.shortCode || transfer.code || (transfer.transfer && (transfer.transfer.shortCode || transfer.transfer.code));

    // 1. For 30-Min Quick or 7-Day Saved transfers: use active online Hub origin (labdrop.online or local server)
    if (!isOffline && code) {
      return `${ONLINE_PUBLIC_ORIGIN}/?code=${code}`;
    }

    // 2. For Offline LAN transfers: Prioritize real LAN IP (Wi-Fi / Hotspot IP)
    const candidate = transfer.directUrl || transfer.url || (transfer.transfer && (transfer.transfer.directUrl || transfer.transfer.url));
    if (candidate && !candidate.includes('127.0.0.1') && !candidate.includes('localhost')) {
      return candidate;
    }

    // 3. Fallback:
    return candidate || window.location.href;
  }

  // ---- Show QR / Transfer View ----
  function showTransferView(data) {
    if (data && data.transfer && (!data.shortCode || !data.qrCode)) {
      data = Object.assign({}, data.transfer, data);
    }
    const resolvedCode = data.shortCode || data.code || (data.transfer && data.transfer.shortCode) || '';
    const isOffline = data.isOffline || (data.transfer && data.transfer.isOffline) || (transferMode === 'offline');
    const resolvedUrl = getShareableTransferUrl(data);
    let resolvedQr = data.qrCode || (data.transfer && data.transfer.qrCode) || '';

    let resolvedRootUrl = '';
    let resolvedHostOnly = '';
    try {
      const u = new URL(resolvedUrl);
      resolvedRootUrl = u.origin;
      resolvedHostOnly = u.host;
    } catch (_) {}

    const offlineGuideBox = document.getElementById('offlineHowToReceiveBox');
    const offlineGuideDetails = document.getElementById('offlineHowToReceiveDetails');
    const offlineGuideRootUrl = document.getElementById('offlineGuideRootUrl');
    if (offlineGuideBox) {
      offlineGuideBox.style.display = isOffline ? 'block' : 'none';
      if (offlineGuideDetails) offlineGuideDetails.open = false;
      if (offlineGuideRootUrl) offlineGuideRootUrl.textContent = resolvedHostOnly || resolvedRootUrl || resolvedUrl;
    }

    showSection(qrSection);
    clearWorkbenchDraft();

    qrImage.src = resolvedQr;
    if (!isOffline && resolvedCode && typeof QRCode !== 'undefined' && QRCode.toDataURL) {
      QRCode.toDataURL(resolvedUrl, { width: 400, margin: 1 }, (err, url) => {
        if (!err && url) {
          qrImage.src = url;
        }
      });
    }

    const transferCodeBlock = document.getElementById('transferCodeBlock');
    if (transferCodeBlock) {
      transferCodeBlock.style.display = isOffline ? 'none' : '';
    }
    transferCode.textContent = isOffline ? '' : resolvedCode;
    transferUrl.textContent = resolvedUrl;

    const directLinkWrap = document.getElementById('transferDirectLinkWrap');
    const directLinkEl = document.getElementById('transferDirectLink');
    if (directLinkWrap && directLinkEl) {
      const link = resolvedUrl;
      directLinkWrap.style.display = isOffline ? 'none' : 'flex';
      directLinkEl.href = link;
      try {
        const u = new URL(link);
        directLinkEl.textContent = u.host + (u.pathname && u.pathname !== '/' ? u.pathname : '') + (u.search || '');
      } catch (e) {
        directLinkEl.textContent = resolvedUrl;
      }
    }

    const offlineLaptopLinksBox = document.getElementById('offlineLaptopLinksBox');
    const offlineRootIpText = document.getElementById('offlineRootIpText');
    const offlineCopyRootIpBtn = document.getElementById('offlineCopyRootIpBtn');
    if (offlineLaptopLinksBox) {
      offlineLaptopLinksBox.style.display = isOffline ? 'block' : 'none';
      const displayRoot = resolvedHostOnly || '192.168.43.1:8080';
      const fullRoot = resolvedRootUrl || `http://${displayRoot}`;
      if (offlineRootIpText) offlineRootIpText.textContent = displayRoot;
      const bindOfflinePillCopy = (btn, copyVal) => {
        if (!btn) return;
        btn.onclick = () => {
          const badge = btn.querySelector('.offline-laptop-pill__badge');
          const markCopied = () => {
            if (badge) {
              badge.textContent = 'Copied';
              setTimeout(() => { badge.textContent = 'Copy'; }, 1800);
            }
          };
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(copyVal).then(markCopied).catch(() => fallbackCopyText(copyVal, markCopied));
          } else {
            fallbackCopyText(copyVal, markCopied);
          }
        };
      };
      bindOfflinePillCopy(offlineCopyRootIpBtn, fullRoot);
    }
    statFiles.textContent = data.fileCount + (data.linkCount > 0 ? ` (+${data.linkCount} links)` : '');
    statSize.textContent = formatBytes(data.totalSize);

    if (data.pin) {
      currentTransferPin = data.pin;
      isPinVisible = false;
      pinDisplayCode.textContent = '******';
      if (eyeIcon && eyeOffIcon) {
        eyeIcon.style.display = 'none';
        eyeOffIcon.style.display = 'block';
      }
      pinDisplayContainer.classList.remove('section--hidden');
    } else {
      currentTransferPin = null;
      pinDisplayContainer.classList.add('section--hidden');
    }

    // Group files and links by folder
    const fs = data.folderStructure || {};
    const groups = {}; // folderName -> { files: [], links: [] }
    const rootFiles = [];
    const rootLinks = [];

    (data.files || []).forEach((f) => {
      const fileName = f.name || f.originalName || 'File';
      f.name = fileName;
      const folder = fs[fileName];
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

    // Render file list in QR view
    qrFileList.innerHTML = '';

    function renderFileItem(f) {
      const fileName = f.name || f.originalName || 'File';
      const cat = f.category || (typeof getFileCategory === 'function' ? getFileCategory(fileName) : 'file');
      const icon = FILE_ICONS[cat] || FILE_ICONS.file;
      const isPreviewable = !isPptFile(fileName) && (isCodeFile(fileName) || isImageFile(fileName) || isPdfFile(fileName) || isOfficeFile(fileName) || cat === 'code' || cat === 'image' || cat === 'pdf');
      const fileId = f.id || f.storageName || '';
      const li = document.createElement('li');
      li.className = 'file-item';
      li.innerHTML = `
        <div class="file-card-top">
          <div class="file-item__icon file-item__icon--${cat}" ${isPreviewable ? `style="cursor: pointer;" title="Preview ${escapeHtml(fileName)}"` : ''}>${icon}</div>
          <div class="file-item__details ${isPreviewable ? 'file-item__details--clickable' : ''}" ${isPreviewable ? `title="Click to preview ${escapeHtml(fileName)}"` : ''} data-file-id="${fileId}">
            <div class="file-item__name" title="${escapeHtml(fileName)}">${escapeHtml(fileName)}</div>
            <div class="file-item__size">${formatBytes(f.size || 0)}</div>
          </div>
          ${isPreviewable ? `
          <button type="button" class="btn btn--outline btn--icon qr-preview-btn" data-file-id="${fileId}" title="Preview ${escapeHtml(fileName)}" style="font-size: 0.85rem; padding: 4px 8px; color: #0284c7; border-color: rgba(14, 165, 233, 0.35); background: rgba(14, 165, 233, 0.08); display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
          </button>` : ''}
        </div>
      `;
      return li;
    }

    function renderLinkItem(link) {
      const li = document.createElement('li');
      const isUrl = /^https?:\/\/[^\s]+$/.test(link.trim());
      const isMultiLine = link.includes('\n');
      const lineCount = link.split('\n').length;
      
      if (!isUrl) {
        li.className = 'file-item file-item--code';
        li.innerHTML = `
          <div class="file-card-top">
            <div class="file-item__icon file-item__icon--code">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block; vertical-align:middle;"><polyline points="16 18 22 12 16 6"></polyline><polyline points="8 6 2 12 8 18"></polyline></svg>
            </div>
            <div class="file-item__details">
              <div style="display: flex; justify-content: space-between; width: 100%; align-items: center;">
                <span class="file-item__size" style="font-weight: 600; font-size: 0.82rem; color: var(--color-primary-dark);">${isMultiLine ? `Code (${lineCount} lines)` : 'Text'}</span>
                <span style="font-size: 0.75rem; color: var(--color-text-secondary);">${link.length.toLocaleString()} chars</span>
              </div>
            </div>
            <button type="button" class="btn btn--outline btn--sm copy-code-btn" style="white-space: nowrap; display: inline-flex; align-items: center; gap: 4px; padding: 4px 10px; font-weight: 600; flex-shrink: 0;">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"></rect><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"></path></svg>
              <span>Copy</span>
            </button>
          </div>
          <div class="file-item__name" style="margin-top: 6px; word-break: break-all;">${linkify(link)}</div>
        `;
        const copyBtn = li.querySelector('.copy-code-btn');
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
          <div class="file-card-top">
            <div class="file-item__icon file-item__icon--data"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg></div>
            <div class="file-item__details">
              <div class="file-item__name" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${linkify(link)}</div>
              <div class="file-item__size">Link</div>
            </div>
            <a href="${escapeHtml(link.trim())}" target="_blank" class="btn btn--outline btn--sm" style="flex-shrink: 0;">Open</a>
          </div>
        `;
      }
      return li;
    }

    // Render root files first
    if (rootFiles.length > 0 && Object.keys(groups).length > 0) {
      const header = document.createElement('div');
      header.className = 'folder-group-header';
      header.innerHTML = '<span class="classic-icon" style="margin-right:6px;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"></polyline><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"></path></svg></span> Unorganized';
      qrFileList.appendChild(header);
    }
    rootFiles.forEach(f => qrFileList.appendChild(renderFileItem(f)));

    // Render folder groups
    Object.keys(groups).forEach(folderName => {
      const header = document.createElement('div');
      header.className = 'folder-group-header';
      header.innerHTML = `<span class="classic-icon" style="margin-right:6px;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg></span> ${escapeHtml(folderName)}`;
      qrFileList.appendChild(header);
      groups[folderName].files.forEach(f => qrFileList.appendChild(renderFileItem(f)));
      groups[folderName].links.forEach(link => qrFileList.appendChild(renderLinkItem(link)));
    });

    // Root links
    qrLinkList.innerHTML = '';
    if (rootLinks.length > 0) {
      qrLinkList.style.display = 'block';
      rootLinks.forEach(link => qrLinkList.appendChild(renderLinkItem(link)));
    } else {
      qrLinkList.style.display = 'none';
    }

    // Start countdown timer
    startTimer(data.expiresAt);
  }

  // ---- Timer ----
  function startTimer(expiresAt) {
    if (timerInterval) clearInterval(timerInterval);

    function tick() {
      const remaining = expiresAt - Date.now();
      if (remaining <= 0) {
        clearInterval(timerInterval);
        timerText.textContent = 'Expired';
        timerEl.className = 'timer timer--danger';
        showAlert('This transfer has expired. Create a new one.', 'info');
        return;
      }

      const totalSeconds = Math.floor(remaining / 1000);
      const minutes = Math.floor(totalSeconds / 60);
      const seconds = totalSeconds % 60;
      timerText.textContent = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

      // Color warnings
      if (totalSeconds <= 60) {
        timerEl.className = 'timer timer--danger';
      } else if (totalSeconds <= 300) {
        timerEl.className = 'timer timer--warning';
      } else {
        timerEl.className = 'timer';
      }
    }

    tick();
    timerInterval = setInterval(tick, 1000);
  }

  // ---- Extend Timer ----
  extendTimerBtn.addEventListener('click', async () => {
    if (!currentTransfer) return;
    extendTimerBtn.disabled = true;
    try {
      const res = await fetch(`${getCurrentTransferApiBase()}/api/transfer/${currentTransfer.transferId || currentTransfer.id}/extend`, { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        startTimer(data.expiresAt);
        showAlert('Added 15 minutes to transfer.', 'success');
      } else {
        showAlert(data.error || 'Failed to extend.');
      }
    } catch (err) {
      showAlert('Network error extending transfer.');
    } finally {
      extendTimerBtn.disabled = false;
    }
  });

  // ---- Toggle PIN Visibility ----
  if (togglePinVisBtn) {
    togglePinVisBtn.addEventListener('click', () => {
      if (!currentTransferPin) return;
      isPinVisible = !isPinVisible;
      if (isPinVisible) {
        pinDisplayCode.textContent = currentTransferPin;
        eyeIcon.style.display = 'block';
        eyeOffIcon.style.display = 'none';
      } else {
        pinDisplayCode.textContent = '******';
        eyeIcon.style.display = 'none';
        eyeOffIcon.style.display = 'block';
      }
    });
  }

  // ---- Cancel Transfer ----
  cancelTransferBtn.addEventListener('click', async () => {
    if (!currentTransfer) return;

    try {
      await fetch(`${getCurrentTransferApiBase()}/api/transfer/${currentTransfer.transferId || currentTransfer.id}`, { method: 'DELETE' });
    } catch {
      // Ignore errors on cancel
    }

    resetToStart();
    showAlert('Transfer cancelled.', 'info');
  });

  // ---- New Transfer ----
  newTransferBtn.addEventListener('click', () => {
    resetToStart();
  });

  // ---- Copy URL ----
  copyUrlBtn.addEventListener('click', () => {
    if (!currentTransfer) return;
    const linkToCopy = getShareableTransferUrl(currentTransfer);
    const handleSuccess = () => {
      copyUrlBtn.textContent = 'Copied!';
      setTimeout(() => (copyUrlBtn.textContent = 'Copy Link'), 2000);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(linkToCopy).then(handleSuccess).catch(() => {
        fallbackCopyText(linkToCopy, handleSuccess);
      });
    } else {
      fallbackCopyText(linkToCopy, handleSuccess);
    }
  });

  function fallbackCopyText(text, cb) {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    try {
      document.execCommand('copy');
      if (cb) cb();
    } catch (e) {}
    document.body.removeChild(textarea);
  }

  // ---- Share via WhatsApp ----
  shareWhatsAppBtn.addEventListener('click', () => {
    if (!currentTransfer) return;
    const name = currentTransfer.transferName || 'Lab Files';
    const link = getShareableTransferUrl(currentTransfer);
    const hasOnlineCode = currentTransfer.shortCode && !currentTransfer.isOffline && transferMode !== 'offline';
    const msg = hasOnlineCode
      ? `*${name}* — Download from LabDrop:\n${link}\n\nTransfer Code: *${currentTransfer.shortCode}*`
      : `*${name}* — Download from LabDrop:\n${link}`;
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isMobile) {
      window.location.href = `whatsapp://send?text=${encodeURIComponent(msg)}`;
    } else {
      window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`, '_blank');
    }
  });

  // ---- Native Share API ----
  const hasNativeTextShare = Boolean(
    navigator.share ||
    (window.AndroidBridge && typeof window.AndroidBridge.shareText === 'function')
  );
  if (hasNativeTextShare && shareNativeBtn) {
    shareNativeBtn.style.display = 'inline-flex';
    shareNativeBtn.addEventListener('click', () => {
      if (!currentTransfer) return;
      const name = currentTransfer.transferName || 'Lab Files';
      const link = getShareableTransferUrl(currentTransfer);
      const title = `LabDrop: ${name}`;
      const hasOnlineCode = currentTransfer.shortCode && !currentTransfer.isOffline && transferMode !== 'offline';
      const text = hasOnlineCode
        ? `Download "${name}" from LabDrop. Code: ${currentTransfer.shortCode}`
        : `Download "${name}" from LabDrop.`;
      if (navigator.share) {
        navigator.share({ title, text, url: link }).catch(() => {});
      } else if (window.AndroidBridge && typeof window.AndroidBridge.shareText === 'function') {
        window.AndroidBridge.shareText(title, text, link);
      }
    });
  }

  // ---- Desktop File Preview Modal Bindings ----
  if (qrFileList) {
    qrFileList.addEventListener('click', (e) => {
      const prevBtn = e.target.closest('.qr-preview-btn');
      const detailsEl = e.target.closest('.file-item__details--clickable');
      const iconEl = e.target.closest('.file-item__icon');

      let fileId = null;
      if (prevBtn) fileId = prevBtn.getAttribute('data-file-id');
      else if (detailsEl) fileId = detailsEl.getAttribute('data-file-id');
      else if (iconEl && iconEl.style.cursor === 'pointer') {
        const item = iconEl.closest('.file-item');
        const d = item ? item.querySelector('.file-item__details--clickable') : null;
        if (d) fileId = d.getAttribute('data-file-id');
      }

      if (fileId && currentTransfer) {
        const file = (currentTransfer.files || []).find(f => f.id === fileId);
        if (file) openDesktopFilePreview(file, false);
      }
    });
  }

  if (filePreviewClose) {
    filePreviewClose.addEventListener('click', closeDesktopFilePreview);
  }
  if (filePreviewModal) {
    filePreviewModal.addEventListener('click', (e) => {
      if (e.target === filePreviewModal) closeDesktopFilePreview();
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && filePreviewModal && filePreviewModal.classList.contains('active')) {
      closeDesktopFilePreview();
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

  // ---- Append More Files to Active Transfer ----
  if (qrAddMoreBtn && qrAddFileInput) {
    qrAddMoreBtn.addEventListener('click', () => {
      qrAddFileInput.click();
    });

    qrAddFileInput.addEventListener('change', async (e) => {
      const filesToAdd = Array.from(e.target.files || []);
      if (!filesToAdd.length || !currentTransfer) return;
      const activeTransferId = currentTransfer.transferId || currentTransfer.id;
      if (!activeTransferId) return;

      // Validate total file count & dangerous types & size limits
      const currentCount = (currentTransfer.files || []).length;
      if (currentCount + filesToAdd.length > 30) {
        showAlert(`Cannot add ${filesToAdd.length} files. Maximum is 30 files per transfer (${currentCount} already included).`, 'error');
        qrAddFileInput.value = '';
        return;
      }

      const APPEND_BLOCKED_EXTS = ['.exe', '.bat', '.cmd', '.com', '.msi', '.scr', '.pif', '.vbs', '.vbe', '.js', '.jse', '.wsf', '.wsh', '.ps1'];
      const MAX_SINGLE_BYTES = 250 * 1024 * 1024;
      const MAX_BATCH_TOTAL_BYTES = 1024 * 1024 * 1024;
      let addedBytes = 0;
      for (const f of filesToAdd) {
        const dotIdx = f.name.lastIndexOf('.');
        const ext = dotIdx !== -1 ? f.name.slice(dotIdx).toLowerCase() : '';
        if (APPEND_BLOCKED_EXTS.includes(ext)) {
          showAlert(`File type "${ext}" is not allowed for security reasons.`, 'error');
          qrAddFileInput.value = '';
          return;
        }
        if ((f.size || 0) > MAX_SINGLE_BYTES) {
          showAlert(`File "${f.name}" is too large. Maximum size is 250MB per file.`, 'error');
          qrAddFileInput.value = '';
          return;
        }
        addedBytes += (f.size || 0);
      }
      if ((currentTransfer.totalSize || 0) + addedBytes > MAX_BATCH_TOTAL_BYTES) {
        showAlert('Total transfer size cannot exceed 1GB.', 'error');
        qrAddFileInput.value = '';
        return;
      }

      // Show append progress UI
      if (qrAppendProgress) qrAppendProgress.classList.remove('section--hidden');
      if (qrAppendProgressBar) qrAppendProgressBar.style.width = '0%';
      if (qrAppendProgressPercent) qrAppendProgressPercent.textContent = '0%';
      if (qrAppendProgressText) qrAppendProgressText.textContent = `Uploading ${filesToAdd.length} additional file(s)...`;
      if (qrAddMoreBtn) qrAddMoreBtn.disabled = true;

      try {
        const rawFiles = filesToAdd.map(f => ({
          name: f.name,
          size: f.size,
          type: f.type || 'application/octet-stream'
        }));

        let appendCompleteResult = null;
        const appendApiBase = getCurrentTransferApiBase();
        const isOfflineTransfer = Boolean(
          currentTransfer.isOffline || currentTransfer._isOffline || (currentTransfer.transfer && currentTransfer.transfer.isOffline)
        );

        try {
          // Direct S3 or Offline Local PUT Upload flow
          const initRes = await fetch(`${appendApiBase}/api/transfer/${activeTransferId}/append/initiate`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {})
            },
            body: JSON.stringify({
              files: rawFiles,
              pin: currentTransferPin
            })
          }).catch(netErr => {
            if (!isOfflineTransfer && IS_ANDROID_APP) {
              const androidErr = new Error('Could not connect to labdrop.online. Please check your internet connection.');
              androidErr.noFallback = true;
              throw androidErr;
            }
            throw netErr;
          });

          if (!initRes.ok) {
            const errData = await initRes.json().catch(() => ({}));
            if (initRes.status === 503 && !isOfflineTransfer && IS_ANDROID_APP) {
              const androidOfflineErr = new Error('Could not connect to labdrop.online. Please check your internet connection.');
              androidOfflineErr.noFallback = true;
              throw androidOfflineErr;
            }
            const err = new Error(errData.error || `Failed to initiate append (${initRes.status}).`);
            if (initRes.status >= 400 && initRes.status < 500) {
              err.noFallback = true;
            }
            throw err;
          }

          const initData = await initRes.json();
          const loadedPerFile = new Array(filesToAdd.length).fill(0);
          const totalBytes = filesToAdd.reduce((sum, f) => sum + (f.size || 0), 0) || 1;

          const uploadPromises = filesToAdd.map((file, idx) => {
            const presigned = initData.files[idx];
            if (!presigned || !presigned.uploadUrl) {
              return Promise.reject(new Error(`Missing upload URL for "${file.name}".`));
            }

            const putUrl = presigned.uploadUrl.startsWith('/')
              ? `${appendApiBase}${presigned.uploadUrl}`
              : presigned.uploadUrl;

            return new Promise((resolve, reject) => {
              const putXhr = new XMLHttpRequest();
              putXhr.open('PUT', putUrl);
              putXhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');

              putXhr.upload.addEventListener('progress', (ev) => {
                if (ev.lengthComputable) {
                  loadedPerFile[idx] = ev.loaded;
                  const totalLoaded = loadedPerFile.reduce((sum, v) => sum + v, 0);
                  const pct = Math.min(Math.round((totalLoaded / totalBytes) * 100), 100);
                  if (qrAppendProgressBar) qrAppendProgressBar.style.width = `${pct}%`;
                  if (qrAppendProgressPercent) qrAppendProgressPercent.textContent = `${pct}%`;
                }
              });

              putXhr.onload = () => {
                if (putXhr.status >= 200 && putXhr.status < 300) {
                  loadedPerFile[idx] = file.size;
                  resolve();
                } else {
                  reject(new Error(`Direct upload failed for "${file.name}" (HTTP ${putXhr.status}).`));
                }
              };

              putXhr.onerror = () => reject(new Error(`Direct upload network error for "${file.name}".`));
              putXhr.send(file);
            });
          });

          await Promise.all(uploadPromises);

          if (qrAppendProgressBar) qrAppendProgressBar.style.width = '100%';
          if (qrAppendProgressPercent) qrAppendProgressPercent.textContent = '100%';
          if (qrAppendProgressText) qrAppendProgressText.textContent = 'Updating transfer...';

          const compRes = await fetch(`${appendApiBase}/api/transfer/${activeTransferId}/append/complete`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {})
            },
            body: JSON.stringify({
              pin: currentTransferPin,
              batchId: initData.batchId,
              fileIds: (initData.files || []).map(f => f.id)
            })
          });

          if (!compRes.ok) {
            const compErr = await compRes.json().catch(() => ({}));
            const err = new Error(compErr.error || `Finalizing append failed (${compRes.status}).`);
            if (compRes.status >= 400 && compRes.status < 500) {
              err.noFallback = true;
            }
            throw err;
          }

          appendCompleteResult = await compRes.json();
        } catch (directErr) {
          if (directErr && directErr.noFallback) {
            throw directErr;
          }
          console.warn('[Append Direct] Falling back to server-relayed append:', directErr.message);

          // Relay fallback
          const formData = new FormData();
          filesToAdd.forEach(f => formData.append('files', f));

          appendCompleteResult = await new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.upload.addEventListener('progress', (ev) => {
              if (ev.lengthComputable) {
                const pct = Math.min(Math.round((ev.loaded / ev.total) * 100), 100);
                if (qrAppendProgressBar) qrAppendProgressBar.style.width = `${pct}%`;
                if (qrAppendProgressPercent) qrAppendProgressPercent.textContent = `${pct}%`;
              }
            });

            xhr.onload = () => {
              if (qrAppendProgressBar) qrAppendProgressBar.style.width = '100%';
              if (qrAppendProgressPercent) qrAppendProgressPercent.textContent = '100%';
              if (qrAppendProgressText) qrAppendProgressText.textContent = 'Updating transfer...';
              try {
                const resData = JSON.parse(xhr.responseText);
                if (xhr.status >= 200 && xhr.status < 300) {
                  resolve(resData);
                } else {
                  reject(new Error(resData.error || `Server returned status ${xhr.status}.`));
                }
              } catch (_) {
                reject(new Error(`Server returned unexpected response (${xhr.status}).`));
              }
            };

            xhr.onerror = () => reject(new Error('Network error during file append.'));
            xhr.open('POST', `${appendApiBase}/api/transfer/${activeTransferId}/append`);
            if (authToken) xhr.setRequestHeader('Authorization', `Bearer ${authToken}`);
            if (currentTransferPin) xhr.setRequestHeader('x-transfer-pin', currentTransferPin);
            xhr.send(formData);
          });
        }

        // Successfully appended!
        currentTransfer.files = appendCompleteResult.files || [];
        currentTransfer.fileCount = appendCompleteResult.fileCount || currentTransfer.files.length;
        currentTransfer.totalSize = appendCompleteResult.totalSize || 0;
        if (appendCompleteResult.expiresAt) {
          currentTransfer.expiresAt = appendCompleteResult.expiresAt;
        }
        if (currentTransfer.transfer) {
          currentTransfer.transfer.files = currentTransfer.files;
          currentTransfer.transfer.fileCount = currentTransfer.fileCount;
          currentTransfer.transfer.totalSize = currentTransfer.totalSize;
          if (appendCompleteResult.expiresAt) {
            currentTransfer.transfer.expiresAt = appendCompleteResult.expiresAt;
          }
        }

        showTransferView(currentTransfer);
        showAlert(`Added ${filesToAdd.length} file(s) to transfer!`, 'success');
      } catch (err) {
        console.error('[Append Error]', err);
        showAlert(err.message || 'Failed to add files to transfer.', 'error');
      } finally {
        if (qrAppendProgress) qrAppendProgress.classList.add('section--hidden');
        if (qrAddMoreBtn) qrAddMoreBtn.disabled = false;
        qrAddFileInput.value = '';
      }
    });
  }

  // ---- Reset to start state ----
  function resetToStart() {
    if (window.AndroidBridge && window.AndroidBridge.hideOfflineBanner) {
      try {
        window.AndroidBridge.hideOfflineBanner();
      } catch (err) {}
    }
    if (timerInterval) clearInterval(timerInterval);
    currentTransfer = null;
    selectedFiles = [];
    selectedLinks = [];
    folders = [];
    activeFolderId = null;
    clearWorkbenchDraft();
    if (transferNameInput) transferNameInput.value = '';
    if (requirePinCheck) requirePinCheck.checked = false;
    if (customPinInput) customPinInput.value = '';
    if (customPinContainer) {
      customPinContainer.style.maxHeight = '0';
      customPinContainer.style.opacity = '0';
    }
    if (workbenchCustomCode) workbenchCustomCode.value = '';
    if (modalTransferName) modalTransferName.value = '';
    if (modalRequirePin) modalRequirePin.checked = false;
    if (modalCustomPin) modalCustomPin.value = '';
    if (modalCustomPinContainer) modalCustomPinContainer.style.display = 'none';
    if (modalCustomCodeInput) modalCustomCodeInput.value = '';
    renderFileList();
    progressBarFill.style.width = '0%';
    if (paperJetGlider) paperJetGlider.style.left = '0%';
    progressText.textContent = 'Preparing upload…';
    showSection(selectSection);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ---- Receive Form Logic ----
  const homeScanQrBtn = document.getElementById('homeScanQrBtn');

  if (receiveCodeInput) {
    receiveCodeInput.addEventListener('input', () => {
      receiveCodeInput.value = receiveCodeInput.value.toUpperCase();
    });
  }

  receiveForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    let raw = receiveCodeInput.value.trim();
    if (!raw) return;

    // Handle full URL pasted (e.g. https://labdrop.online/t/uuid)
    if (raw.includes('/t/')) {
      const match = raw.match(/\/t\/([a-zA-Z0-9_-]+)/);
      if (match && match[1]) {
        window.location.href = `/t/${match[1]}`;
        return;
      }
    }

    // Handle code= or /c/ pasted
    if (raw.includes('code=')) {
      const match = raw.match(/code=([a-zA-Z0-9]+)/i);
      if (match && match[1]) raw = match[1];
    } else if (raw.includes('/c/')) {
      const match = raw.match(/\/c\/([a-zA-Z0-9]+)/i);
      if (match && match[1]) raw = match[1];
    }

    // Handle UUID directly
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw)) {
      window.location.href = `/t/${raw}`;
      return;
    }

    const code = raw.toUpperCase();
    if (code.length < 3) {
      receiveError.textContent = 'Please enter a valid transfer code.';
      receiveError.style.display = 'block';
      return;
    }
    
    receiveError.style.display = 'none';
    const submitBtn = receiveForm.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;
    
    try {
      const result = await performCodeLookup(code);
      if (result.ok && result.targetUrl) {
        window.location.href = result.targetUrl;
      } else {
        receiveError.textContent = result.error || 'Transfer not found or has expired.';
        receiveError.style.display = 'block';
      }
    } catch(err) {
      receiveError.textContent = 'Network error. Please try again.';
      receiveError.style.display = 'block';
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  async function performCodeLookup(inputCode) {
    const cleanCode = encodeURIComponent(inputCode.trim().toUpperCase());
    if (IS_ANDROID_APP) {
      if (window.AndroidBridge && typeof window.AndroidBridge.requestLocalNetworkAccess === 'function') {
        try { window.AndroidBridge.requestLocalNetworkAccess(); } catch (_) {}
      }
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 3500);
        try {
          const onRes = await fetch(`${ONLINE_API_BASE}/api/transfer/code/${cleanCode}`, { signal: ctrl.signal });
          if (onRes.ok) {
            const onData = await onRes.json().catch(() => ({}));
            if (onData && onData.id) {
              const localPath = `/t/${onData.id}`;
              return {
                ok: true,
                targetUrl: IS_LOCAL_APK_ORIGIN ? localPath : `${ONLINE_PUBLIC_ORIGIN}${localPath}`
              };
            }
          }
        } finally {
          clearTimeout(t);
        }
      } catch (_) {}
      try {
        const locRes = await fetch(`/api/transfer/code/${cleanCode}`);
        const locData = await locRes.json().catch(() => ({}));
        if (locRes.ok && locData && locData.id) {
          return { ok: true, targetUrl: `/t/${locData.id}` };
        }
        if (IS_LOCAL_APK_ORIGIN) {
          try {
            const discRes = await fetch(`/api/offline/discover?code=${cleanCode}`, { cache: 'no-store' });
            const discData = await discRes.json().catch(() => ({}));
            if (discRes.ok && discData && discData.found && discData.url) {
              return { ok: true, targetUrl: discData.url };
            }
          } catch (_) {}
        }
        return { ok: false, error: locData.error || 'Transfer not found on online server or nearby Wi-Fi/hotspot.' };
      } catch (e) {
        return { ok: false, error: 'Could not connect to server. Please check your network.' };
      }
    }

    const res = await fetch(`/api/transfer/code/${cleanCode}`);
    const data = await res.json().catch(() => ({}));
    if (res.ok && data && data.id) {
      return { ok: true, targetUrl: `/t/${data.id}` };
    }
    return { ok: false, error: data.error || 'Transfer not found or has expired.' };
  }

  // ---- Nearby Wi-Fi / Hotspot Offline Transfer Discovery ----
  const homeNearbyOfflineBtn = document.getElementById('homeNearbyOfflineBtn');
  const nearbyOfflineResults = document.getElementById('nearbyOfflineResults');

  async function scanNearbyOfflineTransfers() {
    if (!nearbyOfflineResults) return;
    if (receiveError) receiveError.style.display = 'none';
    if (window.AndroidBridge && typeof window.AndroidBridge.requestLocalNetworkAccess === 'function') {
      try { window.AndroidBridge.requestLocalNetworkAccess(); } catch (_) {}
    }

    nearbyOfflineResults.style.display = 'block';
    nearbyOfflineResults.innerHTML = `
      <div class="nearby-offline-header">
        <span>Scanning Wi-Fi &amp; Hotspot for nearby transfers...</span>
      </div>
    `;
    if (homeNearbyOfflineBtn) homeNearbyOfflineBtn.disabled = true;

    try {
      const res = await fetch('/api/offline/nearby', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      const list = Array.isArray(data.transfers) ? data.transfers : [];

      if (list.length === 0) {
        nearbyOfflineResults.innerHTML = `
          <div class="nearby-offline-header">
            <span>No nearby offline transfers found on this Wi-Fi or Hotspot.</span>
            <button type="button" class="nearby-offline-refresh" id="nearbyOfflineRefreshBtn">Scan Again</button>
          </div>
        `;
      } else {
        const esc = (s) => String(s || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
        const rowsHtml = list.map((item) => {
          const filesLabel = item.fileCount === 1 ? '1 file' : `${item.fileCount || 0} files`;
          const sizeLabel = item.totalSize ? formatBytes(item.totalSize) : '';
          const metaParts = [filesLabel, sizeLabel, item.hostIp || ''].filter(Boolean).join(' • ');
          const pinBadge = item.requirePin
            ? '<span class="nearby-offline-pin">PIN</span>'
            : '';
          return `
            <a href="${esc(item.url)}" class="nearby-offline-item">
              <div class="nearby-offline-item__info">
                <div class="nearby-offline-item__title">${esc(item.transferName || 'Offline Lab Transfer')} ${pinBadge}</div>
                <div class="nearby-offline-item__meta">${esc(metaParts)}</div>
              </div>
              <span class="nearby-offline-open">Open &rarr;</span>
            </a>
          `;
        }).join('');

        nearbyOfflineResults.innerHTML = `
          <div class="nearby-offline-header">
            <span>Nearby Transfers (${list.length})</span>
            <button type="button" class="nearby-offline-refresh" id="nearbyOfflineRefreshBtn">Refresh</button>
          </div>
          <div class="nearby-offline-list">${rowsHtml}</div>
        `;
      }

      const refreshBtn = document.getElementById('nearbyOfflineRefreshBtn');
      if (refreshBtn) {
        refreshBtn.addEventListener('click', scanNearbyOfflineTransfers);
      }
    } catch (_) {
      nearbyOfflineResults.innerHTML = `
        <div class="nearby-offline-header">
          <span>Could not scan local network. Ensure Wi-Fi or Hotspot is connected.</span>
          <button type="button" class="nearby-offline-refresh" id="nearbyOfflineRefreshBtn">Retry</button>
        </div>
      `;
      const refreshBtn = document.getElementById('nearbyOfflineRefreshBtn');
      if (refreshBtn) {
        refreshBtn.addEventListener('click', scanNearbyOfflineTransfers);
      }
    } finally {
      if (homeNearbyOfflineBtn) homeNearbyOfflineBtn.disabled = false;
    }
  }

  if (homeNearbyOfflineBtn) {
    homeNearbyOfflineBtn.addEventListener('click', scanNearbyOfflineTransfers);
  }

  // ---- Initialize ----
  showSection(selectSection);

  // Auto-detect URL Direct Code (?code=1111 or ?c=1111 or ?error=...)
  (function handleDirectCodeUrl() {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const directCode = (urlParams.get('code') || urlParams.get('CODE') || urlParams.get('c') || urlParams.get('C') || '').trim();
      const errParam = urlParams.get('error');

      if (directCode) {
        if (receiveCodeInput) receiveCodeInput.value = directCode.toUpperCase();
        if (receiveError) receiveError.style.display = 'none';

        performCodeLookup(directCode.toUpperCase()).then(result => {
          if (result.ok && result.targetUrl) {
            window.location.href = result.targetUrl;
          } else if (receiveError) {
            receiveError.textContent = result.error || `Transfer code "${directCode}" not found or has expired.`;
            receiveError.style.display = 'block';
            const receiveCard = document.querySelector('.quick-receive-card') || document.querySelector('.receive-card');
            if (receiveCard) receiveCard.scrollIntoView({ behavior: 'smooth' });
          }
        });
      } else if (errParam && receiveError) {
        const errCode = (urlParams.get('code') || '').trim();
        if (errParam === 'expired') {
          receiveError.textContent = errCode ? `Transfer code "${errCode}" has expired.` : 'This transfer has expired.';
        } else if (errParam === 'not_found') {
          receiveError.textContent = errCode ? `Transfer code "${errCode}" not found.` : 'Transfer not found.';
        } else if (errParam === 'invalid_code') {
          receiveError.textContent = 'Invalid transfer code provided.';
        }
        receiveError.style.display = 'block';
      }
    } catch (e) {
      console.warn('Direct code handling exception:', e);
    }
  })();

  // ---- PWA, Desktop File Handling & Web Share Target Logic ----
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).then(reg => {
        if (reg && reg.update) {
          reg.update();
        }
      }).catch(err => {
        console.error('ServiceWorker registration failed: ', err);
      });
    });

    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data && event.data.type === 'LABDROP_SHARED_FILES_READY') {
        wasLaunchedFromShare = true;
        checkSharedFiles(0);
      }
    });
  }

  // Desktop PWA File Handling API (Windows File Explorer "Open with" -> LabDrop / launchQueue)
  if ('launchQueue' in window && 'files' in LaunchParams.prototype) {
    window.launchQueue.setConsumer(async (launchParams) => {
      if (!launchParams.files || !launchParams.files.length) return;
      try {
        const filePromises = launchParams.files.map(handle => handle.getFile());
        const files = await Promise.all(filePromises);
        if (files && files.length > 0) {
          addFiles(files);
          showAlert(`Added ${files.length} file(s) opened with LabDrop!`, 'success');
        }
      } catch (err) {
        console.error('Error handling files from launchQueue:', err);
      }
    });
  }

  function b64toBlob(b64Data, contentType = '') {
    const byteCharacters = atob(b64Data);
    const byteNumbers = new Uint8Array(byteCharacters.length);
    for (let i = 0; i < byteCharacters.length; i++) {
      byteNumbers[i] = byteCharacters.charCodeAt(i);
    }
    return new Blob([byteNumbers], { type: contentType });
  }


  // ---- Persistent Workbench Draft (Enables accumulating files across WhatsApp, Gmail, Drive, etc.) ----
  function openSharedDB() {
    return new Promise((resolve) => {
      if (!window.indexedDB) return resolve(null);
      try {
        const request = indexedDB.open('LabDropSharedFiles', 3);
        request.onupgradeneeded = (event) => {
          const db = event.target.result;
          if (!db.objectStoreNames.contains('files')) {
            db.createObjectStore('files', { autoIncrement: true });
          }
          if (!db.objectStoreNames.contains('meta')) {
            db.createObjectStore('meta', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('workbench')) {
            db.createObjectStore('workbench', { keyPath: 'id' });
          }
        };
        request.onsuccess = (event) => resolve(event.target.result);
        request.onerror = () => resolve(null);
        request.onblocked = () => resolve(null);
      } catch (_) {
        resolve(null);
      }
    });
  }

  let isSavingDraft = false;
  let pendingSaveDraft = false;

  async function saveWorkbenchDraft() {
    if (isSavingDraft) {
      pendingSaveDraft = true;
      return;
    }
    isSavingDraft = true;
    try {
      if (!window.indexedDB) return;
      if (!hasAnyContent()) {
        await clearWorkbenchDraft();
        return;
      }
      const db = await openSharedDB();
      if (!db || !db.objectStoreNames.contains('workbench')) return;

      const serializedRootFiles = selectedFiles.map(f => ({
        name: f.name,
        type: f.type || 'application/octet-stream',
        size: f.size,
        lastModified: f.lastModified || Date.now(),
        blob: f
      }));

      const serializedFolders = folders.map(folder => ({
        id: folder.id,
        name: folder.name,
        links: Array.isArray(folder.links) ? [...folder.links] : [],
        files: (folder.files || []).map(f => ({
          name: f.name,
          type: f.type || 'application/octet-stream',
          size: f.size,
          lastModified: f.lastModified || Date.now(),
          blob: f
        }))
      }));

      const draftPayload = {
        id: 'current_staging',
        files: serializedRootFiles,
        links: [...selectedLinks],
        folders: serializedFolders,
        activeFolderId: activeFolderId,
        updatedAt: Date.now()
      };

      await new Promise((resolve) => {
        try {
          const tx = db.transaction(['workbench'], 'readwrite');
          const store = tx.objectStore('workbench');
          store.put(draftPayload);
          tx.oncomplete = () => { try { db.close(); } catch (_) {} resolve(); };
          tx.onerror = () => { try { db.close(); } catch (_) {} resolve(); };
          tx.onabort = () => { try { db.close(); } catch (_) {} resolve(); };
        } catch (_) {
          try { db.close(); } catch (_) {}
          resolve();
        }
      });
    } catch (err) {
      console.warn('[WorkbenchDraft] Save error:', err);
    } finally {
      isSavingDraft = false;
      if (pendingSaveDraft) {
        pendingSaveDraft = false;
        saveWorkbenchDraft();
      }
    }
  }

  let isRestoringDraft = false;

  async function restoreWorkbenchDraft() {
    if (isRestoringDraft) return;
    isRestoringDraft = true;
    try {
      if (!window.indexedDB) return;
      const db = await openSharedDB();
      if (!db || !db.objectStoreNames.contains('workbench')) return;

      const draftData = await new Promise((resolve) => {
        try {
          const tx = db.transaction(['workbench'], 'readonly');
          const store = tx.objectStore('workbench');
          const req = store.get('current_staging');
          req.onsuccess = () => { try { db.close(); } catch (_) {} resolve(req.result); };
          req.onerror = () => { try { db.close(); } catch (_) {} resolve(null); };
        } catch (_) {
          try { db.close(); } catch (_) {}
          resolve(null);
        }
      });

      if (!draftData) return;

      // Draft auto-expires after 2 hours of inactivity
      const DRAFT_MAX_AGE = 2 * 60 * 60 * 1000;
      if (Date.now() - (draftData.updatedAt || 0) > DRAFT_MAX_AGE) {
        await clearWorkbenchDraft();
        return;
      }

      function reconstructFile(item) {
        if (!item) return null;
        const rawBlob = item.blob || item;
        if (rawBlob instanceof File) return rawBlob;
        try {
          return new File([rawBlob], item.name || rawBlob.name || 'staged_file', {
            type: item.type || rawBlob.type || 'application/octet-stream',
            lastModified: item.lastModified || rawBlob.lastModified || Date.now()
          });
        } catch (_) {
          rawBlob.name = item.name || 'staged_file';
          return rawBlob;
        }
      }

      if (Array.isArray(draftData.files) && draftData.files.length > 0) {
        selectedFiles = draftData.files.map(reconstructFile).filter(Boolean);
      }
      if (Array.isArray(draftData.links) && draftData.links.length > 0) {
        selectedLinks = [...draftData.links];
      }
      if (Array.isArray(draftData.folders) && draftData.folders.length > 0) {
        folders = draftData.folders.map(fld => ({
          id: fld.id,
          name: fld.name,
          links: Array.isArray(fld.links) ? [...fld.links] : [],
          files: (fld.files || []).map(reconstructFile).filter(Boolean)
        }));
      }
      if (draftData.activeFolderId !== undefined) {
        activeFolderId = draftData.activeFolderId;
      }

      if (hasAnyContent()) {
        renderFileList();
      }
    } catch (err) {
      console.warn('[WorkbenchDraft] Restore error:', err);
    } finally {
      isRestoringDraft = false;
    }
  }

  async function clearWorkbenchDraft() {
    try {
      if (!window.indexedDB) return;
      const db = await openSharedDB();
      if (!db || !db.objectStoreNames.contains('workbench')) return;
      await new Promise((resolve) => {
        try {
          const tx = db.transaction(['workbench'], 'readwrite');
          const store = tx.objectStore('workbench');
          store.delete('current_staging');
          tx.oncomplete = () => { try { db.close(); } catch (_) {} resolve(); };
          tx.onerror = () => { try { db.close(); } catch (_) {} resolve(); };
          tx.onabort = () => { try { db.close(); } catch (_) {} resolve(); };
        } catch (_) {
          try { db.close(); } catch (_) {}
          resolve();
        }
      });
    } catch (err) {
      console.warn('[WorkbenchDraft] Clear error:', err);
    }
  }

  let isCheckingSharedFiles = false;
  let hasPendingSharedCheck = false;
  let draftRestorePromise = null;
  const processedShareSessions = new Set();
  const MAX_SHARED_RETRIES = 15; // 15 * 200ms = 3.0s window for background DB write

  // Check if initial page URL had shared marker
  const initialUrlParams = new URLSearchParams(window.location.search);
  let wasLaunchedFromShare = initialUrlParams.has('shared') || 
                             initialUrlParams.has('shared_session') || 
                             window.location.search.includes('shared');

  // Check if we arrived via Web Share Target (Server fallback session or IndexedDB PWA)
  async function checkSharedFiles(retryCount = 0) {
    if (isCheckingSharedFiles) {
      hasPendingSharedCheck = true;
      return;
    }
    isCheckingSharedFiles = true;

    try {
      // Wait for IndexedDB draft restoration BEFORE merging incoming shared files so drafts never overwrite shares
      if (draftRestorePromise) {
        try { await draftRestorePromise; } catch (_) {}
      }

      const currentUrlParams = new URLSearchParams(window.location.search);
      
      if (currentUrlParams.has('share_error')) {
        window.history.replaceState({}, document.title, window.location.pathname);
        showAlert('Failed to process shared files. They might be unsupported or restricted by the OS.', 'error');
        return;
      }

      const bridgeSessionId = (window.AndroidBridge && typeof window.AndroidBridge.peekPendingShareSession === 'function')
        ? window.AndroidBridge.peekPendingShareSession()
        : '';
      const sharedSessionId = currentUrlParams.get('shared_session') || bridgeSessionId || '';

      // Dual-Path 1: Server-side fallback session (used by Android Share Sheet & PWA server share target)
      if (sharedSessionId && !processedShareSessions.has(sharedSessionId)) {
        try {
          let res = null;
          for (let attempt = 0; attempt < 3; attempt++) {
            res = await fetch(`/api/share-session/${encodeURIComponent(sharedSessionId)}`);
            if (res.ok || attempt === 2) break;
            await new Promise(r => setTimeout(r, 200));
          }
          if (res && res.ok) {
            processedShareSessions.add(sharedSessionId);
            if (window.AndroidBridge && typeof window.AndroidBridge.clearPendingShareSession === 'function') {
              window.AndroidBridge.clearPendingShareSession(sharedSessionId);
            }
            const data = await res.json();
            const incomingFiles = [];
            if (data.files && Array.isArray(data.files)) {
              for (const f of data.files) {
                if (f.fileUrl) {
                  try {
                    const fileRes = await fetch(f.fileUrl);
                    if (fileRes.ok) {
                      const fileBlob = await fileRes.blob();
                      const fileObj = new File([fileBlob], f.name || 'shared_file', {
                        type: f.mimetype || fileBlob.type || 'application/octet-stream',
                        lastModified: Date.now()
                      });
                      incomingFiles.push(fileObj);
                    }
                  } catch (fetchErr) {
                    console.warn('[ShareTarget] Failed to fetch shared file from server:', fetchErr);
                  }
                } else if (f.base64) {
                  const blob = b64toBlob(f.base64, f.mimetype || 'application/octet-stream');
                  const fileObj = new File([blob], f.name || 'shared_file', {
                    type: f.mimetype || 'application/octet-stream',
                    lastModified: Date.now()
                  });
                  incomingFiles.push(fileObj);
                }
              }
            }

            let hasAdded = false;
            if (incomingFiles.length > 0) {
              showSection(selectSection);
              closeMobileSidebar();
              const prevCount = getTotalFileCount();
              addFiles(incomingFiles);
              const totalCount = getTotalFileCount();
              if (prevCount > 0) {
                showAlert(`Added ${incomingFiles.length} file(s) to transfer! (${totalCount} files total from different apps).`, 'success');
              } else {
                showAlert(`Received ${incomingFiles.length} file(s) from Share! Ready to transfer.`, 'success');
              }
              hasAdded = true;
            }

            const shareUrl = data.url || (data.text && /^https?:\/\//i.test(data.text.trim()) ? data.text.trim() : null);
            if (shareUrl) {
              const activeFolder = getActiveFolder();
              const targetLinks = activeFolder ? activeFolder.links : selectedLinks;
              if (targetLinks.length < 20) {
                targetLinks.push(shareUrl);
                renderFileList();
                saveWorkbenchDraft();
                showAlert(`Received shared link from WhatsApp / Share!`, 'success');
                hasAdded = true;
              }
            } else if (data.text && data.text.trim() && incomingFiles.length === 0) {
              const isDroppedMedia = data.title && /^(document|photo|video|audio|file)\s+from\s+/i.test(data.title.trim());
              const looksLikeFilename = data.text.trim().length < 260 && !data.text.includes('\n') && /\.(pdf|docx?|pptx?|xlsx?|zip|rar|7z|png|jpe?g|mp4|mp3)$/i.test(data.text.trim());
              if (isDroppedMedia || looksLikeFilename) {
                showAlert(`Notice: Android did not grant permission to read "${data.text.trim()}" via share. Please tap "+ Select Files" to pick it directly.`, 'warning');
                hasAdded = true;
              } else {
                const blob = new Blob([data.text], { type: 'text/plain;charset=utf-8' });
                const textFile = new File([blob], 'shared-note.txt', { type: 'text/plain;charset=utf-8' });
                showSection(selectSection);
                closeMobileSidebar();
                addFiles([textFile]);
                showAlert(`Received shared text! Ready to transfer.`, 'success');
                hasAdded = true;
              }
            } else if (Array.isArray(data.errors) && data.errors.length > 0 && incomingFiles.length === 0) {
              showAlert(data.errors[0], 'warning');
              hasAdded = true;
            }

            if (hasAdded) {
              window.history.replaceState({}, document.title, window.location.pathname);
              wasLaunchedFromShare = false;
              if (fileListWrapper) {
                fileListWrapper.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
              }
              return;
            }
          } else if (res && !res.ok) {
            console.warn('[ShareTarget] Server share session lookup failed:', res.status);
          }
        } catch (err) {
          console.warn('[ShareTarget] Error retrieving server share session:', err);
        }
      }

      // Dual-Path 2: Service Worker IndexedDB PWA Web Share Target
      if (!window.indexedDB) return;

      await new Promise(async (resolve) => {
        let dbRef = await openSharedDB();
        if (!dbRef || !dbRef.objectStoreNames.contains('files')) {
          if (dbRef) { try { dbRef.close(); } catch (_) {} }
          resolve();
          return;
        }

        const storeNames = Array.from(dbRef.objectStoreNames);
        let transaction;
        try {
          transaction = dbRef.transaction(storeNames, 'readwrite');
        } catch (tErr) {
          try { dbRef.close(); } catch (_) {}
          resolve();
          return;
        }

        const store = transaction.objectStore('files');
        const getAllRequest = store.getAll();

          getAllRequest.onsuccess = () => {
            const rawItems = getAllRequest.result || [];
            const normalizedFiles = [];

            rawItems.forEach(item => {
              if (!item) return;
              let blobContent = null;
              if (item instanceof Blob || item instanceof File) {
                blobContent = item;
              } else if (item.blob && (item.blob instanceof Blob || typeof item.blob.slice === 'function')) {
                blobContent = item.blob;
              } else if (item.file && (item.file instanceof Blob || typeof item.file.slice === 'function')) {
                blobContent = item.file;
              } else if (item.buffer || item.arrayBuffer) {
                blobContent = new Blob([item.buffer || item.arrayBuffer], { type: item.type || 'application/octet-stream' });
              }

              if (blobContent) {
                let fileObj;
                try {
                  fileObj = new File([blobContent], item.name || blobContent.name || 'shared_file', {
                    type: item.type || blobContent.type || 'application/octet-stream',
                    lastModified: item.lastModified || blobContent.lastModified || Date.now()
                  });
                } catch (_) {
                  blobContent.name = item.name || 'shared_file';
                  blobContent.lastModified = item.lastModified || Date.now();
                  fileObj = blobContent;
                }
                normalizedFiles.push(fileObj);
              }
            });

            // Check meta store for any shared link, text, or dropped file notices
            let sharedLink = null;
            let sharedText = null;
            let shareMeta = null;
            if (storeNames.includes('meta')) {
              const metaStore = transaction.objectStore('meta');
              const getMetaReq = metaStore.get('share_meta');
              getMetaReq.onsuccess = () => {
                if (getMetaReq.result) {
                  shareMeta = getMetaReq.result;
                  if (getMetaReq.result.url) sharedLink = getMetaReq.result.url;
                  if (getMetaReq.result.text) sharedText = getMetaReq.result.text;
                }
              };
            }

            // Only clear IndexedDB once we actually have items to consume
            if (normalizedFiles.length > 0 || sharedLink || sharedText || (shareMeta && shareMeta.shareError)) {
              store.clear();
              if (storeNames.includes('meta')) {
                const metaStore = transaction.objectStore('meta');
                metaStore.clear();
              }
            }

            transaction.oncomplete = () => {
              try { dbRef.close(); } catch (_) {}

              let hasAddedAnything = false;
              if (normalizedFiles.length > 0) {
                showSection(selectSection);
                closeMobileSidebar();
                const prevCount = getTotalFileCount();
                addFiles(normalizedFiles);
                const totalCount = getTotalFileCount();
                if (prevCount > 0) {
                  showAlert(`Added ${normalizedFiles.length} file(s) to transfer! (${totalCount} files total from different apps).`, 'success');
                } else {
                  showAlert(`Received ${normalizedFiles.length} file(s) from Share! Ready to transfer.`, 'success');
                }
                hasAddedAnything = true;
              }

              if (shareMeta && shareMeta.shareError === 'file_stream_missing') {
                const missingName = shareMeta.missingFileName || 'Document';
                showAlert(`Notice: Android did not pass the file data for "${missingName}". Please tap "+ Select Files" to pick it directly from storage.`, 'warning');
                hasAddedAnything = true;
              } else if (sharedLink) {
                const activeFolder = getActiveFolder();
                const targetLinks = activeFolder ? activeFolder.links : selectedLinks;
                if (targetLinks.length < 20) {
                  targetLinks.push(sharedLink);
                  renderFileList();
                  showAlert(`Received shared link from WhatsApp / Share!`, 'success');
                  hasAddedAnything = true;
                }
              } else if (sharedText && sharedText.trim() && normalizedFiles.length === 0) {
                const blob = new Blob([sharedText], { type: 'text/plain;charset=utf-8' });
                const textFile = new File([blob], 'shared-note.txt', { type: 'text/plain;charset=utf-8' });
                showSection(selectSection);
                closeMobileSidebar();
                addFiles([textFile]);
                showAlert(`Received shared text from WhatsApp! Ready to transfer.`, 'success');
                hasAddedAnything = true;
              }

              if (hasAddedAnything) {
                window.history.replaceState({}, document.title, window.location.pathname);
                wasLaunchedFromShare = false;
                if (fileListWrapper) {
                  fileListWrapper.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }
              } else if (wasLaunchedFromShare && retryCount < MAX_SHARED_RETRIES) {
                // If files haven't landed yet, schedule next retry polling
                setTimeout(() => checkSharedFiles(retryCount + 1), 250);
              } else if (retryCount >= MAX_SHARED_RETRIES) {
                // Exhausted retries, clean URL
                window.history.replaceState({}, document.title, window.location.pathname);
                wasLaunchedFromShare = false;
              }

              resolve();
            };

            transaction.onerror = () => {
              try { dbRef.close(); } catch (_) {}
              resolve();
            };

            transaction.onabort = () => {
              try { dbRef.close(); } catch (_) {}
              resolve();
            };
          };

          getAllRequest.onerror = () => {
            try { dbRef.close(); } catch (_) {}
            resolve();
          };
      });

    } catch (err) {
      console.error('[ShareTarget] checkSharedFiles unexpected error:', err);
    } finally {
      isCheckingSharedFiles = false;
      if (hasPendingSharedCheck) {
        hasPendingSharedCheck = false;
        setTimeout(() => checkSharedFiles(0), 100);
      }
    }
  }

  // Re-check when user switches back to LabDrop app window
  window.addEventListener('focus', () => checkSharedFiles());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkSharedFiles();
  });

  // Run on load (wait for workbench draft restoration before importing shared files)
  checkAuth();
  draftRestorePromise = restoreWorkbenchDraft();
  draftRestorePromise.then(() => {
    checkSharedFiles();
  });
  
  const urlParams = new URLSearchParams(window.location.search);
  const action = urlParams.get('action');
  const hasDirectCodeParam = Boolean(urlParams.get('code') || urlParams.get('CODE') || urlParams.get('c') || urlParams.get('C'));
  if (action === 'login') {
    openAuthModal('login');
    window.history.replaceState({}, document.title, window.location.pathname);
  } else if (action === 'signup') {
    openAuthModal('register');
    window.history.replaceState({}, document.title, window.location.pathname);
  } else if (action === 'scan') {
    window.history.replaceState({}, document.title, window.location.pathname);
    setTimeout(() => {
      const scanBtn = document.getElementById('homeScanQrBtn');
      if (scanBtn) scanBtn.click();
    }, 90);
  } else if (
    IS_ANDROID_APP &&
    !authToken &&
    !hasDirectCodeParam &&
    !wasLaunchedFromShare &&
    !(window.LabAuthStorage && window.LabAuthStorage.isFirstLaunchDone())
  ) {
    openAuthModal('login', { isFirstLaunchWelcome: true });
  }

  // Reflect active Pair Phone connection badge in sidebar if paired session is still live
  (function checkPairedIndicator() {
    const chip = document.getElementById('homePairStatusChip');
    if (!chip) return;
    let raw = null;
    try { raw = localStorage.getItem('labdrop_pair') || sessionStorage.getItem('labdrop_pair'); } catch (_) {}
    if (!raw) return;
    let saved = null;
    try { saved = JSON.parse(raw); } catch (_) {}
    if (!saved || !saved.roomId || !saved.key) return;
    fetch(`${getApiBase(false)}/api/pair/${encodeURIComponent(saved.roomId)}/state?key=${encodeURIComponent(saved.key)}`, { cache: 'no-store' })
      .then((res) => {
        if (res.status === 404) {
          try { localStorage.removeItem('labdrop_pair'); sessionStorage.removeItem('labdrop_pair'); } catch (_) {}
          return null;
        }
        return res.ok ? res.json() : null;
      })
      .then((state) => {
        if (state && state.status === 'paired') {
          chip.style.display = 'inline-flex';
        }
      })
      .catch(() => {});
  })();

  // ============================================================
  // LabDrop — Instant AI Lab Record & Observation Generator
  // ============================================================
  const navLabRecordBtn = $('#navLabRecordBtn');
  const navLabRecordBtnLoggedIn = $('#navLabRecordBtnLoggedIn');
  const mobileRecordBtn = $('#mobileRecordBtn');
  const codeDetectionBanner = $('#codeDetectionBanner');
  const detectedCodeFilename = $('#detectedCodeFilename');
  const btnTriggerLabRecord = $('#btnTriggerLabRecord');

  const labRecordModal = $('#labRecordModal');
  const labRecordModalClose = $('#labRecordModalClose');
  const recordConfigView = $('#recordConfigView');
  const recordResultView = $('#recordResultView');
  const recordLoadingState = $('#recordLoadingState');
  const recordLoadingSub = $('#recordLoadingSub');

  const recordSourceSelect = $('#recordSourceSelect');
  const recordUploadBtn = $('#recordUploadBtn');
  const recordFileInput = $('#recordFileInput');
  const selectedSectionsCount = $('#selectedSectionsCount');

  const recExpNo = $('#recExpNo');
  const recSubject = $('#recSubject');
  const recStudentName = $('#recStudentName');
  const recRollNo = $('#recRollNo');

  const btnRunLabRecord = $('#btnRunLabRecord');
  const btnPrintRecord = $('#btnPrintRecord');
  const btnCopyRecordMd = $('#btnCopyRecordMd');
  const btnCopyRecordRich = $('#btnCopyRecordRich');
  const btnDownloadRecordMd = $('#btnDownloadRecordMd');
  const btnReconfigureRecord = $('#btnReconfigureRecord');

  const labRecordSheet = $('#labRecordSheet');
  const labRecordHeaderInfo = $('#labRecordHeaderInfo');
  const labRecordContent = $('#labRecordContent');
  const labRecordMermaidArea = $('#labRecordMermaidArea');
  const labRecordMermaidSvg = $('#labRecordMermaidSvg');

  // External files uploaded directly via the Lab Record modal
  let externalRecordFiles = [];
  let currentGeneratedRecord = null;

  // Unified AI Session File Cache (Persists across tab switching & follow-on chat questions)
  let aiSessionFiles = [];

  function getAiFileIcon(fileName) {
    if (!fileName) return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>';
    const cat = typeof getFileCategory === 'function' ? getFileCategory(fileName) : 'other';
    if (cat === 'code') return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><polyline points="16 18 22 12 16 6"></polyline><polyline points="8 6 2 12 8 18"></polyline></svg>';
    if (cat === 'pdf') return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>';
    if (cat === 'image') return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>';
    if (cat === 'document') return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>';
    return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="classic-icon"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>';
  }

  // Pre-reads and caches complete file payload so it is immediately available throughout the session
  // Pre-reads and caches complete file payload so it is immediately available throughout the session
  async function cacheAiFilePayload(file) {
    if (!file) return null;
    if (file.docxBase64 || file.pdfBase64 || file.imageBase64 || (file.content !== undefined && typeof file.slice !== 'function')) {
      file.codeContent = file.codeContent || file.content || '';
      file.content = file.content || file.codeContent || '';
      file.filename = file.filename || file.name || 'file';
      file.name = file.name || file.filename || 'file';
      return file;
    }

    const fileName = file.name || '';
    const isPdf = fileName.toLowerCase().endsWith('.pdf');
    const isImg = /\.(png|jpe?g|webp|gif|svg)$/i.test(fileName);
    const isDocx = /\.(docx|doc)$/i.test(fileName);

    if (isPdf || isImg || isDocx) {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const base64 = (typeof dataUrl === 'string' && dataUrl.includes(',')) ? dataUrl.split(',')[1] : dataUrl;
      const mimeType = isPdf ? 'application/pdf' : (isDocx ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : (file.type || 'image/png'));
      const placeholder = isDocx ? `[Attached Word Document: ${fileName}]` : (isPdf ? `[Attached Document/Diagram File: ${fileName}]` : `[Attached Diagram Image: ${fileName}]`);

      return {
        fileRef: file,
        name: fileName,
        filename: fileName,
        size: file.size,
        type: file.type,
        isPdf,
        isImage: isImg,
        isDocx,
        pdfBase64: isPdf ? base64 : undefined,
        imageBase64: isImg ? base64 : undefined,
        docxBase64: isDocx ? base64 : undefined,
        mimeType,
        content: placeholder,
        codeContent: placeholder
      };
    } else {
      const textContent = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result || '');
        reader.onerror = reject;
        reader.readAsText(file.slice(0, 100 * 1024));
      });
      return {
        fileRef: file,
        name: fileName,
        filename: fileName,
        size: file.size,
        type: file.type,
        isPdf: false,
        isImage: false,
        isDocx: false,
        content: textContent,
        codeContent: textContent
      };
    }
  }

  function addUnifiedAiSessionFile(cachedFile) {
    if (!cachedFile || !cachedFile.name) return;
    const existingIdx = aiSessionFiles.findIndex(f => f.name === cachedFile.name);
    if (existingIdx >= 0) {
      aiSessionFiles[existingIdx] = cachedFile;
    } else {
      aiSessionFiles.push(cachedFile);
    }
    const originalFile = cachedFile.fileRef || cachedFile;
    if (!externalRecordFiles.some(f => f.name === cachedFile.name)) {
      externalRecordFiles.push(originalFile);
    }
    if (typeof homeDirectVivaFiles !== 'undefined' && !homeDirectVivaFiles.some(f => f.name === cachedFile.name)) {
      homeDirectVivaFiles.push(originalFile);
    }
  }

  function getUnifiedAiFiles() {
    const list = [];
    const seen = new Set();

    // 1. Session uploaded files first (highest priority)
    aiSessionFiles.forEach(f => {
      if (!seen.has(f.name)) {
        seen.add(f.name);
        list.push(f);
      }
    });

    // 2. Direct viva files
    if (typeof homeDirectVivaFiles !== 'undefined' && Array.isArray(homeDirectVivaFiles)) {
      homeDirectVivaFiles.forEach(f => {
        if (!seen.has(f.name)) {
          seen.add(f.name);
          list.push(f);
        }
      });
    }

    // 3. External record files
    externalRecordFiles.forEach(f => {
      if (!seen.has(f.name)) {
        seen.add(f.name);
        list.push(f);
      }
    });

    // 4. All workspace / dropped files
    const all = typeof getAllFiles === 'function' ? getAllFiles() : [];
    all.forEach(f => {
      if (f && f.name && !seen.has(f.name)) {
        seen.add(f.name);
        list.push(f);
      }
    });

    return list;
  }

  // Find all eligible files (code, pdfs, documents, diagrams) from workspace or upload
  function findCodeFiles() {
    return getUnifiedAiFiles();
  }

  function updateCodeDetectionBanner() {
    if (!codeDetectionBanner) return;
    const files = findCodeFiles();
    if (files.length > 0) {
      const f = files[0];
      const cat = getFileCategory(f.name);
      const typeLabel = cat === 'code' ? 'Code File' : (cat === 'pdf' ? 'PDF / Diagram File' : 'Document File');
      const titleEl = codeDetectionBanner.querySelector('.code-detected-banner__title');
      if (titleEl) {
        titleEl.innerHTML = `${typeLabel} Detected: <strong id="detectedCodeFilename">${escapeHtml(f.name + (files.length > 1 ? ` (+${files.length - 1} more)` : ''))}</strong>`;
      }
      codeDetectionBanner.style.display = 'flex';
    } else {
      codeDetectionBanner.style.display = 'none';
    }
  }

  // Populate source code dropdown
  function populateRecordSourceSelect(preferredName) {
    if (!recordSourceSelect) return;
    recordSourceSelect.innerHTML = '';
    const allFiles = getUnifiedAiFiles();

    allFiles.forEach(f => {
      const opt = document.createElement('option');
      opt.value = f.name;
      opt.textContent = `${f.name} (${formatBytes(f.size || 0)})`;
      if (preferredName && f.name === preferredName) opt.selected = true;
      recordSourceSelect.appendChild(opt);
    });

    // Also offer link text if user entered snippet
    const links = typeof getAllLinks === 'function' ? getAllLinks() : [];
    links.forEach((link, idx) => {
      const opt = document.createElement('option');
      opt.value = `__link_${idx}`;
      opt.textContent = `Snippet / Text #${idx + 1} (${link.slice(0, 30)}...)`;
      recordSourceSelect.appendChild(opt);
    });

    if (recordSourceSelect.options.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'No file selected. Click Browse to upload';
      recordSourceSelect.appendChild(opt);
    }
  }

  const recordModalAlert = $('#recordModalAlert');
  const recordModalAlertText = $('#recordModalAlertText');
  const recordModalAlertClose = $('#recordModalAlertClose');

  function showRecordModalError(message) {
    if (recordModalAlert && recordModalAlertText) {
      recordModalAlertText.textContent = message;
      recordModalAlert.style.display = 'flex';
      recordModalAlert.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  function clearRecordModalError() {
    if (recordModalAlert) {
      recordModalAlert.style.display = 'none';
      if (recordModalAlertText) recordModalAlertText.textContent = '';
    }
  }

  if (recordModalAlertClose) {
    recordModalAlertClose.addEventListener('click', clearRecordModalError);
  }

  // Open modal / side panel
  function openLabRecordModal(preferredFile, targetTab = 'labrecord') {
    clearRecordModalError();
    const prefName = typeof preferredFile === 'string' ? preferredFile : (preferredFile ? preferredFile.name : null);
    populateRecordSourceSelect(prefName);
    if (typeof populateHomeAiFileSelect === 'function') {
      populateHomeAiFileSelect(prefName);
    }
    if (typeof switchHomeAiTab === 'function') {
      switchHomeAiTab(targetTab);
    }
    
    labRecordModal.classList.add('active');
    document.body.classList.add('ai-sidepanel-open');
  }

  function closeLabRecordModal() {
    clearRecordModalError();
    labRecordModal.classList.remove('active');
    document.body.classList.remove('ai-sidepanel-open');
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

  // Section Checkbox Presets
  const SECTION_PRESETS = {
    full: ['aim', 'requirements', 'apparatus', 'description', 'algorithm', 'flowchart', 'procedure', 'program', 'table', 'precautions', 'output', 'result'],
    observation: ['aim', 'algorithm', 'flowchart', 'program', 'output', 'result'],
    theory_code: ['aim', 'description', 'program', 'output'],
    flowchart_table: ['aim', 'algorithm', 'flowchart', 'table', 'output'],
    custom: []
  };

  function updateSelectedCount() {
    const checked = document.querySelectorAll('input[name="labSection"]:checked');
    if (selectedSectionsCount) {
      selectedSectionsCount.textContent = `${checked.length} / 12 selected`;
    }
  }

  let selectedEngine = 'auto';
  let activeSectionSizes = {};
  let lastCodePayload = null;

  function applySectionPreset(presetKey) {
    const checkboxes = document.querySelectorAll('input[name="labSection"]');
    const targetSections = SECTION_PRESETS[presetKey] || [];
    
    if (presetKey !== 'custom') {
      checkboxes.forEach(cb => {
        cb.checked = targetSections.includes(cb.value);
      });
    }

    document.querySelectorAll('#presetContainer .preset-chip').forEach(chip => {
      chip.classList.toggle('active', chip.dataset.preset === presetKey);
    });

    updateSelectedCount();
  }

  // Bind preset chips
  document.querySelectorAll('#presetContainer .preset-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      applySectionPreset(chip.dataset.preset);
    });
  });

  // Checkbox change listener
  document.querySelectorAll('input[name="labSection"]').forEach(cb => {
    cb.addEventListener('change', () => {
      document.querySelectorAll('#presetContainer .preset-chip').forEach(chip => {
        chip.classList.toggle('active', chip.dataset.preset === 'custom');
      });
      updateSelectedCount();
    });
  });

  // Select All and Clear buttons
  const btnSelectAllSections = document.getElementById('btnSelectAllSections');
  const btnClearSections = document.getElementById('btnClearSections');
  if (btnSelectAllSections) {
    btnSelectAllSections.addEventListener('click', () => {
      applySectionPreset('full');
    });
  }
  if (btnClearSections) {
    btnClearSections.addEventListener('click', () => {
      document.querySelectorAll('input[name="labSection"]').forEach(cb => { cb.checked = false; });
      document.querySelectorAll('#presetContainer .preset-chip').forEach(chip => {
        chip.classList.toggle('active', chip.dataset.preset === 'custom');
      });
      updateSelectedCount();
    });
  }

  // Browse Other Code File button
  if (recordUploadBtn && recordFileInput) {
    recordUploadBtn.addEventListener('click', () => {
      recordFileInput.value = '';
      recordFileInput.click();
    });
    recordFileInput.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      if (files.length > 0) {
        let lastCached = null;
        for (const file of files) {
          lastCached = await cacheAiFilePayload(file);
          addUnifiedAiSessionFile(lastCached);
        }
        const file = files[files.length - 1];
        lastCodePayload = lastCached;
        lastHomeVivaDirectFilePayload = lastCached;
        populateRecordSourceSelect(file.name);
        populateHomeAiFileSelect(file.name);
        showToast(`Loaded "${escapeHtml(file.name)}" into AI Assistant.`);
      }
    });
  }

  // Collapsible Lab Record Setup Panel Logic
  const btnToggleRecordConfig = document.getElementById('btnToggleRecordConfig');
  const recordConfigToggleHeader = document.getElementById('recordConfigToggleHeader');
  const recordConfigToggleText = document.getElementById('recordConfigToggleText');
  const btnRunLabRecordCompact = document.getElementById('btnRunLabRecordCompact');
  const recordConfigStatusBadge = document.getElementById('recordConfigStatusBadge');

  function setRecordConfigCollapsed(shouldCollapse) {
    if (!recordConfigView) return;
    if (shouldCollapse) {
      recordConfigView.classList.add('collapsed');
      if (recordConfigToggleText) recordConfigToggleText.textContent = 'Edit';
      if (btnRunLabRecordCompact) btnRunLabRecordCompact.style.display = 'inline-flex';
      const checked = document.querySelectorAll('input[name="labSection"]:checked');
      if (recordConfigStatusBadge) recordConfigStatusBadge.textContent = `${checked.length} / 12 Sections`;
    } else {
      recordConfigView.classList.remove('collapsed');
      if (recordConfigToggleText) recordConfigToggleText.textContent = 'Hide';
      if (btnRunLabRecordCompact) btnRunLabRecordCompact.style.display = 'none';
    }
  }

  function toggleRecordConfig() {
    if (!recordConfigView) return;
    const isCurrentlyCollapsed = recordConfigView.classList.contains('collapsed');
    setRecordConfigCollapsed(!isCurrentlyCollapsed);
  }

  if (btnToggleRecordConfig) {
    btnToggleRecordConfig.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleRecordConfig();
    });
  }
  if (recordConfigToggleHeader) {
    recordConfigToggleHeader.addEventListener('click', () => {
      toggleRecordConfig();
    });
  }
  if (btnRunLabRecordCompact) {
    btnRunLabRecordCompact.addEventListener('click', (e) => {
      e.stopPropagation();
      runLabRecord();
    });
  }

  // Read code content from File object, cache, or link
  async function getSelectedCodePayload() {
    const selectedVal = recordSourceSelect.value;
    if (!selectedVal) {
      throw new Error('Please select or upload a code file.');
    }

    if (selectedVal.startsWith('__link_')) {
      const idx = parseInt(selectedVal.replace('__link_', ''), 10);
      const links = getAllLinks();
      return {
        codeContent: links[idx] || '',
        content: links[idx] || '',
        filename: 'snippet.txt',
        name: 'snippet.txt'
      };
    }

    const all = [...getUnifiedAiFiles(), ...getAllFiles(), ...externalRecordFiles];
    const fileObj = all.find(f => f && (f.name === selectedVal || f.filename === selectedVal));
    if (!fileObj) {
      throw new Error(`Could not locate file "${selectedVal}".`);
    }

    // If it's already an active cached payload with base64 / content
    if (fileObj.docxBase64 || fileObj.pdfBase64 || fileObj.imageBase64 || (fileObj.content && typeof fileObj.slice !== 'function')) {
      return {
        codeContent: fileObj.codeContent || fileObj.content || '',
        content: fileObj.content || fileObj.codeContent || '',
        filename: fileObj.filename || fileObj.name || selectedVal,
        name: fileObj.name || fileObj.filename || selectedVal,
        pdfBase64: fileObj.pdfBase64 || null,
        imageBase64: fileObj.imageBase64 || null,
        docxBase64: fileObj.docxBase64 || null,
        isDocx: !!fileObj.isDocx,
        mimeType: fileObj.mimeType || null
      };
    }

    const rawFile = fileObj.fileRef || fileObj;
    const fileName = rawFile.name || selectedVal;
    const isPdf = fileName.toLowerCase().endsWith('.pdf');
    const isImg = /\.(png|jpe?g|webp)$/i.test(fileName);
    const isDocx = /\.(docx|doc)$/i.test(fileName);

    return new Promise((resolve, reject) => {
      if (isPdf || isImg || isDocx) {
        const reader = new FileReader();
        reader.onload = () => {
          const res = reader.result || '';
          const base64 = (typeof res === 'string' && res.includes(',')) ? res.split(',')[1] : res;
          const mimeType = isPdf ? 'application/pdf' : (isDocx ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : (rawFile.type || 'image/png'));
          const placeholder = isDocx ? `[Attached Word Document: ${fileName}]` : (isPdf ? `[Attached Document/Diagram File: ${fileName}]` : `[Attached Diagram Image: ${fileName}]`);
          resolve({
            codeContent: placeholder,
            content: placeholder,
            filename: fileName,
            name: fileName,
            pdfBase64: isPdf ? base64 : null,
            imageBase64: isImg ? base64 : null,
            docxBase64: isDocx ? base64 : null,
            isDocx,
            mimeType
          });
        };
        reader.onerror = () => reject(new Error(`Failed to read file "${fileName}".`));
        reader.readAsDataURL(rawFile);
      } else {
        const reader = new FileReader();
        reader.onload = () => resolve({
          codeContent: reader.result || '',
          content: reader.result || '',
          filename: fileName,
          name: fileName
        });
        reader.onerror = () => reject(new Error(`Failed to read file "${fileName}".`));
        reader.readAsText(rawFile);
      }
    });
  }

  function renderLabRecordReport() {
    if (!labRecordContent || !currentGeneratedRecord) return;
    const data = currentGeneratedRecord;
    const variants = data.sectionVariants || {};
    const titles = data.sectionTitles || {
      aim: 'Aim / Objective',
      requirements: 'HW & SW Requirements',
      apparatus: 'Apparatus & Libraries',
      description: 'Theory & Description',
      theory: 'Theory & Description',
      algorithm: 'Step-by-Step Algorithm',
      flowchart: 'Visual Flowchart',
      procedure: 'Procedure & Commands',
      program: 'Source Code (Program)',
      table: 'Observation Table',
      precautions: 'Precautions & Boundary',
      output: 'Sample Console Output',
      result: 'Result Statement'
    };

    // If variants not present, parse sections from raw markdown so dropdowns are always present
    if (Object.keys(variants).length === 0) {
      const rawMd = data.markdown || '';
      const sectionRegex = /^##\s+([^\n\r]+)/gm;
      let match;
      const matches = [];
      while ((match = sectionRegex.exec(rawMd)) !== null) {
        matches.push({
          title: match[1].trim(),
          startIndex: match.index,
          headerLength: match[0].length
        });
      }

      if (matches.length > 0) {
        let parsedHtml = '';
        for (let i = 0; i < matches.length; i++) {
          const m = matches[i];
          const nextStart = (i + 1 < matches.length) ? matches[i + 1].startIndex : rawMd.length;
          const bodyMd = rawMd.slice(m.startIndex + m.headerLength, nextStart).trim();
          const secKey = `sec_${i}`;
          const currentSize = activeSectionSizes[secKey] || 'standard';

          parsedHtml += `
            <div class="record-section-block" data-section="${secKey}">
              <div class="record-section-header">
                <h2 class="record-section-title">${escapeHtml(m.title)}</h2>
                <div class="section-size-dropdown-wrap no-print">
                  <label class="section-size-label" for="sec_size_${secKey}">Size:</label>
                  <select class="section-size-select" id="sec_size_${secKey}" data-section="${secKey}" aria-label="${escapeHtml(m.title)} size">
                    <option value="brief" ${currentSize === 'brief' ? 'selected' : ''}>Brief</option>
                    <option value="standard" ${currentSize === 'standard' ? 'selected' : ''}>Standard</option>
                    <option value="detailed" ${currentSize === 'detailed' ? 'selected' : ''}>Detailed</option>
                  </select>
                </div>
              </div>
              <div class="record-section-body" id="sec_body_${secKey}">
                ${window.marked ? window.marked.parse(bodyMd) : escapeHtml(bodyMd)}
              </div>
            </div>
          `;
        }
        labRecordContent.innerHTML = parsedHtml;
        return;
      }

      if (window.marked) {
        labRecordContent.innerHTML = window.marked.parse(data.markdown);
      } else {
        labRecordContent.textContent = data.markdown;
      }
      return;
    }

    const sections = (data.selectedSections && data.selectedSections.length > 0)
      ? data.selectedSections
      : Object.keys(variants);

    let html = '';
    sections.forEach(secKey => {
      if (secKey === 'flowchart') return; // Handled in dedicated SVG flowchart box
      const title = titles[secKey] || secKey.toUpperCase();
      const currentSize = activeSectionSizes[secKey] || 'standard';
      activeSectionSizes[secKey] = currentSize;

      const secMd = (variants[secKey] && variants[secKey][currentSize])
        ? variants[secKey][currentSize]
        : (variants[secKey]?.standard || '');
      const parsed = window.marked ? window.marked.parse(secMd) : escapeHtml(secMd);

      html += `
        <div class="record-section-block" data-section="${escapeHtml(secKey)}">
          <div class="record-section-header">
            <h2 class="record-section-title">${title}</h2>
            <div class="section-size-dropdown-wrap no-print">
              <label class="section-size-label" for="sec_size_${escapeHtml(secKey)}">Size:</label>
              <select class="section-size-select" id="sec_size_${escapeHtml(secKey)}" data-section="${escapeHtml(secKey)}" aria-label="${escapeHtml(title)} size">
                <option value="brief" ${currentSize === 'brief' ? 'selected' : ''}>Brief</option>
                <option value="standard" ${currentSize === 'standard' ? 'selected' : ''}>Standard</option>
                <option value="detailed" ${currentSize === 'detailed' ? 'selected' : ''}>Detailed</option>
              </select>
            </div>
          </div>
          <div class="record-section-body" id="sec_body_${escapeHtml(secKey)}">
            ${parsed}
          </div>
        </div>
      `;
    });

    labRecordContent.innerHTML = html;

    // Attach change listener for each section size dropdown
    labRecordContent.querySelectorAll('.section-size-select').forEach(sel => {
      sel.addEventListener('change', (e) => {
        const sec = e.target.dataset.section;
        const newSize = e.target.value;
        activeSectionSizes[sec] = newSize;

        const newMd = variants[sec]?.[newSize] || variants[sec]?.standard || '';
        const bodyEl = document.getElementById(`sec_body_${sec}`);
        if (bodyEl) {
          bodyEl.innerHTML = window.marked ? window.marked.parse(newMd) : escapeHtml(newMd);
        }
      });
    });
  }

  function getCurrentRecordMarkdown() {
    if (!currentGeneratedRecord) return '';
    const data = currentGeneratedRecord;
    const variants = data.sectionVariants;
    if (!variants || Object.keys(variants).length === 0) {
      let md = data.markdown || '';
      if (data.mermaidCode && !md.includes(data.mermaidCode)) {
        md += `\n\n## Visual Flowchart / Diagram\n\`\`\`mermaid\n${data.mermaidCode}\n\`\`\`\n`;
      }
      return md;
    }

    const titles = data.sectionTitles || {};
    const sections = (data.selectedSections && data.selectedSections.length > 0)
      ? data.selectedSections
      : Object.keys(variants);

    const parts = [];
    parts.push(`# LABORATORY OBSERVATION & RECORD`);
    if (data.filename) parts.push(`**Source Code File:** ${data.filename}\n`);

    sections.forEach(secKey => {
      const title = titles[secKey] || secKey.toUpperCase();
      const sz = activeSectionSizes[secKey] || 'standard';
      const secMd = variants[secKey]?.[sz] || variants[secKey]?.standard || '';
      parts.push(`## ${title}\n${secMd}\n`);
    });

    // Ensure Mermaid diagram / flowchart code is explicitly included for AI chat analysis
    if (data.mermaidCode && !parts.some(p => p.includes(data.mermaidCode))) {
      parts.push(`## Visual Flowchart / Architecture Diagram\n\`\`\`mermaid\n${data.mermaidCode}\n\`\`\`\n`);
    }

    return parts.join('\n');
  }

  async function runLabRecord(isReRun = false) {
    const isRealReRun = typeof isReRun === 'boolean' && isReRun;
    clearRecordModalError();
    const checkedBoxes = Array.from(document.querySelectorAll('input[name="labSection"]:checked')).map(cb => cb.value);
    if (checkedBoxes.length === 0) {
      showRecordModalError('Please select at least one section to include in your Lab Record.');
      return;
    }

    let payloadData;
    if (isRealReRun && lastCodePayload) {
      payloadData = lastCodePayload;
    } else {
      try {
        payloadData = await getSelectedCodePayload();
        lastCodePayload = payloadData;
      } catch (err) {
        showRecordModalError(err.message || 'Please select or upload a code file.');
        if (recordSourceSelect) {
          recordSourceSelect.focus();
          recordSourceSelect.style.borderColor = '#ef4444';
          setTimeout(() => { if (recordSourceSelect) recordSourceSelect.style.borderColor = ''; }, 2000);
        }
        return;
      }
    }

    const studentDetails = {
      expNo: (recExpNo ? recExpNo.value.trim() : '') || '1',
      subject: (recSubject ? recSubject.value.trim() : '') || 'Practical Lab',
      studentName: (recStudentName ? recStudentName.value.trim() : '') || '',
      rollNo: (recRollNo ? recRollNo.value.trim() : '') || '',
      date: new Date().toLocaleDateString('en-GB')
    };

    let recordLoadingTimer = null;
    const loadingStatusMessages = [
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

    function startRecordLoadingMessages() {
      stopRecordLoadingMessages();
      const dynamicMsgEl = document.getElementById('loadingDynamicMsg');
      if (!dynamicMsgEl) return;
      let idx = 0;
      dynamicMsgEl.innerHTML = loadingStatusMessages[0];
      recordLoadingTimer = setInterval(() => {
        idx = (idx + 1) % loadingStatusMessages.length;
        if (dynamicMsgEl) {
          dynamicMsgEl.style.opacity = '0.3';
          setTimeout(() => {
            dynamicMsgEl.innerHTML = loadingStatusMessages[idx];
            dynamicMsgEl.style.opacity = '1';
          }, 200);
        }
      }, 2600);
    }

    function stopRecordLoadingMessages() {
      if (recordLoadingTimer) {
        clearInterval(recordLoadingTimer);
        recordLoadingTimer = null;
      }
    }

    if (isRealReRun) {
      if (labRecordContent) labRecordContent.style.opacity = '0.5';
    } else {
      recordConfigView.style.display = 'none';
      recordResultView.style.display = 'none';
      recordLoadingState.style.display = 'block';
      startRecordLoadingMessages();
    }

    try {
      const res = await fetch(`${getApiBase(false)}/api/ai/lab-record`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          codeContent: payloadData.codeContent || payloadData.content || '',
          filename: payloadData.filename || payloadData.name || 'program',
          selectedSections: checkedBoxes,
          studentDetails,
          engine: selectedEngine,
          pdfBase64: payloadData.pdfBase64 || null,
          imageBase64: payloadData.imageBase64 || null,
          docxBase64: payloadData.docxBase64 || null,
          mimeType: payloadData.mimeType || null
        })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to generate Lab Record.');
      }

      currentGeneratedRecord = data;

      // Populate student header on the print sheet
      if (labRecordHeaderInfo) {
        let metaHtml = `
          <div class="lab-sheet-header__grid">
            <div class="lab-sheet-header__item"><strong>EXPERIMENT NO:</strong> ${escapeHtml(studentDetails.expNo)}</div>
            <div class="lab-sheet-header__item"><strong>SUBJECT / LAB:</strong> ${escapeHtml(studentDetails.subject)}</div>
            <div class="lab-sheet-header__item"><strong>DATE:</strong> ${escapeHtml(studentDetails.date)}</div>
            <div class="lab-sheet-header__item"><strong>SOURCE FILE:</strong> ${escapeHtml(payloadData.filename)}</div>
        `;
        if (studentDetails.studentName || studentDetails.rollNo) {
          metaHtml += `
            <div class="lab-sheet-header__item"><strong>STUDENT NAME:</strong> ${escapeHtml(studentDetails.studentName || '—')}</div>
            <div class="lab-sheet-header__item"><strong>ROLL / REG NO:</strong> ${escapeHtml(studentDetails.rollNo || '—')}</div>
          `;
        }
        metaHtml += `</div>`;
        labRecordHeaderInfo.innerHTML = metaHtml;
      }

      // Render Markdown sections with per-section size dropdowns
      renderLabRecordReport();
      if (labRecordContent) labRecordContent.style.opacity = '1';

      // Render Flowchart SVG if available (Lazy-load Mermaid on demand to keep initial load lightweight)
      if (data.mermaidCode && labRecordMermaidSvg) {
        try {
          if (!window.mermaid) {
            await new Promise((resolve, reject) => {
              const script = document.createElement('script');
              script.src = 'https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js';
              script.onload = () => resolve();
              script.onerror = reject;
              document.head.appendChild(script);
            });
          }
          window.mermaid.initialize({ startOnLoad: false, theme: 'default' });
          const graphId = 'recordMermaid_' + Date.now();
          const renderResult = await window.mermaid.render(graphId, data.mermaidCode);
          labRecordMermaidSvg.innerHTML = renderResult.svg;
          labRecordMermaidArea.style.display = 'block';
        } catch (mermaidErr) {
          console.warn('[LabDrop] Mermaid render error:', mermaidErr);
          labRecordMermaidArea.style.display = 'none';
        }
      } else {
        labRecordMermaidArea.style.display = 'none';
      }

      stopRecordLoadingMessages();
      recordLoadingState.style.display = 'none';
      recordResultView.style.display = 'block';
      if (!isReRun) {
        recordResultView.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }

      // Initialize chatbot with context from generated record
      const chatMsgContainer = document.getElementById('labRecordChatMessages');
      if (chatMsgContainer) {
        chatMsgContainer.style.display = 'flex';
        // Clear previous messages
        chatMsgContainer.innerHTML = '';
        const notice = document.createElement('div');
        notice.className = 'ai-chat-bot-bubble';
        notice.innerHTML = '<strong>Lab Record generated!</strong> Ask me anything — expand theory, simplify algorithm, add test cases, or explain any section.';
        chatMsgContainer.appendChild(notice);
      }
      labRecordConversationHistory = [
        { role: 'model', content: getCurrentRecordMarkdown() }
      ];

    } catch (err) {
      stopRecordLoadingMessages();
      if (labRecordContent) labRecordContent.style.opacity = '1';
      recordLoadingState.style.display = 'none';
      if (!isReRun) {
        recordConfigView.style.display = 'block';
      }
      showRecordModalError(err.message || 'Lab Record generation failed.');
    }
  }

  if (btnRunLabRecord) btnRunLabRecord.addEventListener('click', () => runLabRecord(false));

  // Trigger buttons
  if (btnTriggerLabRecord) btnTriggerLabRecord.addEventListener('click', () => openLabRecordModal());
  if (navLabRecordBtn) navLabRecordBtn.addEventListener('click', () => openLabRecordModal());
  if (navLabRecordBtnLoggedIn) navLabRecordBtnLoggedIn.addEventListener('click', () => openLabRecordModal());
  if (mobileRecordBtn) mobileRecordBtn.addEventListener('click', () => openLabRecordModal());
  const aiFloatingBtn = document.getElementById('aiFloatingBtn');
  if (aiFloatingBtn) {
    aiFloatingBtn.addEventListener('click', () => {
      if (labRecordModal.classList.contains('active')) {
        closeLabRecordModal();
      } else {
        openLabRecordModal();
      }
    });
  }
  if (labRecordModalClose) labRecordModalClose.addEventListener('click', closeLabRecordModal);

  // Close sidepanel on Escape key
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && labRecordModal.classList.contains('active')) {
      closeLabRecordModal();
    }
  });

  // Desktop Side Panel Left-Edge Resize Handler
  (function initDesktopSidepanelResize() {
    const dialog = document.getElementById('labRecordModalDialog');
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

  // Print / Save as PDF
  if (btnPrintRecord) {
    btnPrintRecord.addEventListener('click', () => {
      window.print();
    });
  }

  // Copy Markdown
  if (btnCopyRecordMd) {
    btnCopyRecordMd.addEventListener('click', async () => {
      if (!currentGeneratedRecord) return;
      try {
        const md = getCurrentRecordMarkdown();
        await navigator.clipboard.writeText(md);
        const originalText = btnCopyRecordMd.textContent;
        btnCopyRecordMd.textContent = 'Copied!';
        setTimeout(() => btnCopyRecordMd.textContent = originalText, 2000);
      } catch (e) {
        showRecordModalError('Could not copy to clipboard.');
      }
    });
  }

  // Copy Rich Text (for Microsoft Word & Google Docs)
  if (btnCopyRecordRich) {
    btnCopyRecordRich.addEventListener('click', async () => {
      if (!labRecordSheet) return;
      try {
        const html = labRecordSheet.innerHTML;
        const text = labRecordSheet.innerText;
        if (navigator.clipboard && window.ClipboardItem) {
          const blobHtml = new Blob([html], { type: 'text/html' });
          const blobText = new Blob([text], { type: 'text/plain' });
          await navigator.clipboard.write([
            new ClipboardItem({
              'text/html': blobHtml,
              'text/plain': blobText
            })
          ]);
          const originalText = btnCopyRecordRich.textContent;
          btnCopyRecordRich.textContent = 'Copied for Word!';
          setTimeout(() => btnCopyRecordRich.textContent = originalText, 2000);
        } else {
          await navigator.clipboard.writeText(text);
          showToast('Copied as plain text.');
        }
      } catch (e) {
        showRecordModalError('Could not copy rich text.');
      }
    });
  }

  // Download Markdown file
  if (btnDownloadRecordMd) {
    btnDownloadRecordMd.addEventListener('click', () => {
      if (!currentGeneratedRecord) return;
      const baseName = (currentGeneratedRecord.filename || 'program').replace(/\.[^/.]+$/, '');
      const md = getCurrentRecordMarkdown();
      const blob = new Blob([md], { type: 'text/markdown;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${baseName}_Lab_Record.md`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    });
  }

  // Re-adjust sections
  if (btnReconfigureRecord) {
    btnReconfigureRecord.addEventListener('click', () => {
      recordResultView.style.display = 'none';
      recordConfigView.style.display = 'block';
      setRecordConfigCollapsed(false);
    });
  }

  // Report Sizing & Customization Controls
  let currentReportScale = 1.0;
  let currentChartScale = '80%';
  let currentTableDensity = 'normal';
  let isEditingReport = false;

  const btnScaleDown = $('#btnScaleDown');
  const btnScaleUp = $('#btnScaleUp');
  const scaleValueDisplay = $('#scaleValueDisplay');
  const btnToggleEditSheet = $('#btnToggleEditSheet');

  function applyReportScale(scale) {
    currentReportScale = Math.min(1.35, Math.max(0.70, Math.round(scale * 100) / 100));
    if (labRecordSheet) {
      labRecordSheet.style.setProperty('--sheet-scale', currentReportScale);
    }
    if (scaleValueDisplay) {
      scaleValueDisplay.textContent = `${Math.round(currentReportScale * 100)}%`;
    }
    document.querySelectorAll('.size-preset-btn').forEach(btn => {
      const btnScale = parseFloat(btn.dataset.scale);
      btn.classList.toggle('active', Math.abs(btnScale - currentReportScale) < 0.03);
    });
  }

  function applyChartScale(widthStr) {
    currentChartScale = widthStr;
    if (labRecordSheet) {
      labRecordSheet.style.setProperty('--flowchart-width', widthStr);
    }
    document.querySelectorAll('.chart-size-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.chartSize === widthStr);
    });
  }

  function applyTableDensity(density) {
    currentTableDensity = density;
    if (labRecordSheet) {
      if (density === 'compact') {
        labRecordSheet.style.setProperty('--table-padding', '4px 8px');
        labRecordSheet.style.setProperty('--table-font-size', '0.82rem');
      } else {
        labRecordSheet.style.setProperty('--table-padding', '8px 12px');
        labRecordSheet.style.setProperty('--table-font-size', '0.88rem');
      }
    }
    document.querySelectorAll('.table-density-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.density === density);
    });
  }

  function toggleEditSheet() {
    isEditingReport = !isEditingReport;
    if (labRecordContent) {
      labRecordContent.contentEditable = isEditingReport ? 'true' : 'false';
    }
    if (labRecordHeaderInfo) {
      labRecordHeaderInfo.contentEditable = isEditingReport ? 'true' : 'false';
    }
    if (labRecordSheet) {
      labRecordSheet.classList.toggle('is-editing', isEditingReport);
    }
    if (btnToggleEditSheet) {
      btnToggleEditSheet.textContent = isEditingReport ? 'Finish Editing' : 'Edit Content';
      btnToggleEditSheet.classList.toggle('active', isEditingReport);
    }
    if (isEditingReport) {
      showToast('Click anywhere on the report to type, edit, or adjust text.');
    }
  }

  if (btnScaleDown) {
    btnScaleDown.addEventListener('click', () => applyReportScale(currentReportScale - 0.05));
  }
  if (btnScaleUp) {
    btnScaleUp.addEventListener('click', () => applyReportScale(currentReportScale + 0.05));
  }

  document.querySelectorAll('.size-preset-btn').forEach(btn => {
    btn.addEventListener('click', () => applyReportScale(parseFloat(btn.dataset.scale)));
  });

  document.querySelectorAll('.chart-size-btn').forEach(btn => {
    btn.addEventListener('click', () => applyChartScale(btn.dataset.chartSize));
  });

  document.querySelectorAll('.table-density-btn').forEach(btn => {
    btn.addEventListener('click', () => applyTableDensity(btn.dataset.density));
  });

  if (btnToggleEditSheet) {
    btnToggleEditSheet.addEventListener('click', toggleEditSheet);
  }

  // Pre-configuration scale group
  document.querySelectorAll('#configScaleGroup button').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#configScaleGroup button').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      applyReportScale(parseFloat(btn.dataset.configScale));
    });
  });


  // ============================================================
  // Lab Record Chatbot (Homepage Modal)
  // ============================================================
  const labRecordChatMessages = document.getElementById('labRecordChatMessages');
  const labRecordChatForm = document.getElementById('labRecordChatForm');
  const labRecordChatInput = document.getElementById('labRecordChatInput');
  if (labRecordChatInput) {
    labRecordChatInput.setAttribute('autocomplete', 'off');
    labRecordChatInput.setAttribute('autocorrect', 'off');
    labRecordChatInput.setAttribute('autocapitalize', 'off');
    labRecordChatInput.setAttribute('spellcheck', 'false');
    labRecordChatInput.setAttribute('data-lpignore', 'true');
  }
  const labRecordChatSubmitBtn = document.getElementById('labRecordChatSubmitBtn');
  let labRecordConversationHistory = [];

  async function sendLabRecordChatMessage(customPrompt = null) {
    const text = (customPrompt || (labRecordChatInput ? labRecordChatInput.value : '')).trim();
    if (!text) return;
    if (labRecordChatInput) labRecordChatInput.value = '';

    // Auto-collapse setup panel to provide maximum chat room
    setRecordConfigCollapsed(true);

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
      if (!lastCodePayload && recordSourceSelect && recordSourceSelect.value) {
        try {
          lastCodePayload = await getSelectedCodePayload();
        } catch (_) {}
      }

      const currentMarkdown = currentGeneratedRecord ? getCurrentRecordMarkdown() : '';

      const directFilesPayload = lastCodePayload ? [{
        name: lastCodePayload.filename || lastCodePayload.name || 'file',
        content: lastCodePayload.codeContent || lastCodePayload.content || '',
        pdfBase64: lastCodePayload.pdfBase64 || null,
        imageBase64: lastCodePayload.imageBase64 || null,
        docxBase64: lastCodePayload.docxBase64 || null,
        isDocx: !!lastCodePayload.isDocx,
        mimeType: lastCodePayload.mimeType || null
      }] : [];

      // SSE Streaming chat
      let fullText = '';
      let streamStarted = false;
      const isEmojiWanted = /emoji|emoticon|smileys|use emojis|with emojis|add emojis/i.test(text);

      await streamAiChat({
        prompt: text,
        conversationHistory: labRecordConversationHistory,
        previousOutput: currentMarkdown,
        directFiles: directFilesPayload
      }, {
        onChunk: (chunk) => {
          fullText += chunk;
          if (!streamStarted) {
            botMsg.innerHTML = '';
            streamStarted = true;
          }
          // Live plain text display during streaming
          botMsg.textContent = fullText;
          if (labRecordChatMessages) labRecordChatMessages.scrollTop = labRecordChatMessages.scrollHeight;
        },
        onDone: (cleanedFull) => {
          const finalText = cleanedFull || stripAiAdsClient(fullText, isEmojiWanted);
          labRecordConversationHistory.push({ role: 'user', content: text });
          labRecordConversationHistory.push({ role: 'model', content: finalText });
          if (window.marked) {
            botMsg.innerHTML = window.marked.parse(finalText);
          } else {
            botMsg.textContent = finalText;
          }
          if (labRecordChatMessages) labRecordChatMessages.scrollTop = labRecordChatMessages.scrollHeight;
          if (labRecordChatSubmitBtn) labRecordChatSubmitBtn.disabled = false;
        },
        onError: (errMsg) => {
          botMsg.innerHTML = `<span style="color: #ef4444;">Error: ${escapeHtml(errMsg)}</span>`;
          if (labRecordChatSubmitBtn) labRecordChatSubmitBtn.disabled = false;
          if (labRecordChatMessages) labRecordChatMessages.scrollTop = labRecordChatMessages.scrollHeight;
        }
      });
      return; // onDone/onError handle re-enabling button
    } catch (err) {
      botMsg.innerHTML = `<span style="color: #ef4444;">Error: ${escapeHtml(err.message)}</span>`;
    } finally {
      // only re-enable if not already handled by stream callbacks
      if (labRecordChatSubmitBtn && labRecordChatSubmitBtn.disabled && !fullText) {
        labRecordChatSubmitBtn.disabled = false;
      }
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
  document.querySelectorAll('.lab-record-chip-home').forEach(btn => {
    btn.addEventListener('click', () => {
      const prompt = btn.dataset.prompt;
      if (prompt) {
        if (labRecordChatInput) labRecordChatInput.value = prompt;
        sendLabRecordChatMessage(prompt);
      }
    });
  });

  // ============================================================
  // Tab Switching Logic (Homepage AI Modal)
  // ============================================================
  const homeTabBtnLabRecord = document.getElementById('homeTabBtnLabRecord');
  const homeTabBtnViva = document.getElementById('homeTabBtnViva');
  const homeTabBtnDrill = document.getElementById('homeTabBtnDrill');
  const homeTabContentLabRecord = document.getElementById('homeTabContentLabRecord');
  const homeTabContentViva = document.getElementById('homeTabContentViva');
  const homeTabContentDrill = document.getElementById('homeTabContentDrill');

  function switchHomeAiTab(tabName) {
    [homeTabBtnLabRecord, homeTabBtnViva, homeTabBtnDrill].forEach(btn => {
      if (btn) btn.classList.remove('active');
    });
    [homeTabContentLabRecord, homeTabContentViva, homeTabContentDrill].forEach(content => {
      if (content) content.classList.remove('active');
    });

    if (tabName === 'labrecord') {
      if (homeTabBtnLabRecord) homeTabBtnLabRecord.classList.add('active');
      if (homeTabContentLabRecord) homeTabContentLabRecord.classList.add('active');
      const activeName = lastHomeVivaDirectFilePayload ? lastHomeVivaDirectFilePayload.name : null;
      populateRecordSourceSelect(activeName);
    } else if (tabName === 'drill') {
      if (homeTabBtnDrill) homeTabBtnDrill.classList.add('active');
      if (homeTabContentDrill) homeTabContentDrill.classList.add('active');
      if (window._syncDrillTopic) window._syncDrillTopic();
    } else {
      if (homeTabBtnViva) homeTabBtnViva.classList.add('active');
      if (homeTabContentViva) homeTabContentViva.classList.add('active');
      const activeName = (recordSourceSelect && recordSourceSelect.value && !recordSourceSelect.value.startsWith('__link_'))
        ? recordSourceSelect.value
        : (lastCodePayload ? (lastCodePayload.name || lastCodePayload.filename) : null);
      populateHomeAiFileSelect(activeName);
    }
  }

  if (homeTabBtnLabRecord) homeTabBtnLabRecord.addEventListener('click', () => switchHomeAiTab('labrecord'));
  if (homeTabBtnViva) homeTabBtnViva.addEventListener('click', () => switchHomeAiTab('viva'));
  if (homeTabBtnDrill) homeTabBtnDrill.addEventListener('click', () => switchHomeAiTab('drill'));

  // ============================================================
  // Homepage AI Modal: Viva & Exam Prep Tab
  // ============================================================
  const homeAiFileSelect = document.getElementById('homeAiFileSelect');
  const homeAiDirectFileInput = document.getElementById('homeAiDirectFileInput');
  const homeAiExamType = document.getElementById('homeAiExamType');
  const homeAiSecondaryLabel = document.getElementById('homeAiSecondaryLabel');
  const homeAiSecondaryOption = document.getElementById('homeAiSecondaryOption');
  const homeAiCustomLines = document.getElementById('homeAiCustomLines');
  const homeBtnRunViva = document.getElementById('homeBtnRunViva');
  const homeAiLoadingSpinner = document.getElementById('homeAiLoadingSpinner');
  const homeAiLoadingTitle = document.getElementById('homeAiLoadingTitle');
  const homeAiLoadingDynamicMsg = document.getElementById('homeAiLoadingDynamicMsg');
  const homeVivaResult = document.getElementById('homeVivaResult');
  const homeVivaBadge = document.getElementById('homeVivaBadge');
  const homeBtnRegenViva = document.getElementById('homeBtnRegenViva');
  const homeBtnCopyViva = document.getElementById('homeBtnCopyViva');
  const homeVivaOutput = document.getElementById('homeVivaOutput');
  const homeVivaChatMessages = document.getElementById('homeVivaChatMessages');
  const homeVivaChatForm = document.getElementById('homeVivaChatForm');
  const homeVivaChatInput = document.getElementById('homeVivaChatInput');
  if (homeVivaChatInput) {
    homeVivaChatInput.setAttribute('autocomplete', 'off');
    homeVivaChatInput.setAttribute('autocorrect', 'off');
    homeVivaChatInput.setAttribute('autocapitalize', 'off');
    homeVivaChatInput.setAttribute('spellcheck', 'false');
    homeVivaChatInput.setAttribute('data-lpignore', 'true');
  }
  const homeVivaChatSubmitBtn = document.getElementById('homeVivaChatSubmitBtn');
  let lastHomeVivaDirectFilePayload = null;
  // Share the active AI file with ai-upgrades.js (Viva Drill). These are closure variables,
  // so without this the drill never saw the selected file and fell back to a generic topic.
  try {
    Object.defineProperty(window, 'lastHomeVivaDirectFilePayload', { configurable: true, get: () => lastHomeVivaDirectFilePayload });
    Object.defineProperty(window, 'lastCodePayload', { configurable: true, get: () => lastCodePayload });
  } catch (_) {}

  // Collapsible Viva Config Panel Logic
  const homeVivaConfigPanel = document.getElementById('homeVivaConfigPanel');
  const homeVivaConfigHeader = document.getElementById('homeVivaConfigHeader');
  const homeVivaConfigToggleText = document.getElementById('homeVivaConfigToggleText');
  const btnToggleVivaConfig = document.getElementById('btnToggleVivaConfig');
  const btnRunVivaCompact = document.getElementById('btnRunVivaCompact');
  const homeVivaConfigBadge = document.getElementById('homeVivaConfigBadge');

  function setHomeVivaConfigCollapsed(shouldCollapse) {
    if (!homeVivaConfigPanel) return;
    if (shouldCollapse) {
      homeVivaConfigPanel.classList.add('collapsed');
      if (homeVivaConfigToggleText) homeVivaConfigToggleText.textContent = 'Edit';
      if (btnRunVivaCompact) btnRunVivaCompact.style.display = 'inline-flex';
      const examVal = homeAiExamType ? homeAiExamType.value : 'viva';
      const secVal = homeAiSecondaryOption ? homeAiSecondaryOption.value : 'medium';
      if (homeVivaConfigBadge) homeVivaConfigBadge.textContent = `${(homeAiExamType && homeAiExamType.selectedOptions[0] ? homeAiExamType.selectedOptions[0].textContent.trim() : examVal)} · ${(homeAiSecondaryOption && homeAiSecondaryOption.selectedOptions[0] ? homeAiSecondaryOption.selectedOptions[0].textContent.trim() : secVal)}`;
    } else {
      homeVivaConfigPanel.classList.remove('collapsed');
      if (homeVivaConfigToggleText) homeVivaConfigToggleText.textContent = 'Hide';
      if (btnRunVivaCompact) btnRunVivaCompact.style.display = 'none';
    }
  }

  function toggleHomeVivaConfig() {
    if (!homeVivaConfigPanel) return;
    const isCurrentlyCollapsed = homeVivaConfigPanel.classList.contains('collapsed');
    setHomeVivaConfigCollapsed(!isCurrentlyCollapsed);
  }

  if (btnToggleVivaConfig) {
    btnToggleVivaConfig.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleHomeVivaConfig();
    });
  }
  if (homeVivaConfigHeader) {
    homeVivaConfigHeader.addEventListener('click', () => {
      toggleHomeVivaConfig();
    });
  }
  if (btnRunVivaCompact) {
    btnRunVivaCompact.addEventListener('click', (e) => {
      e.stopPropagation();
      runHomeViva();
    });
  }

  let homeDirectVivaFiles = [];
  let lastGeneratedHomeVivaOutput = null;
  let homeVivaConversationHistory = [];
  let homeAiLoadingTimer = null;

  const homeAiLoadingQuotes = [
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

  function startHomeAiLoadingMessages(isSummarize = false) {
    stopHomeAiLoadingMessages();
    if (homeAiLoadingTitle) {
      homeAiLoadingTitle.textContent = isSummarize ? 'Summarizing your file...' : 'Preparing your questions...';
    }
    if (!homeAiLoadingDynamicMsg) return;
    let idx = 0;
    homeAiLoadingDynamicMsg.innerHTML = homeAiLoadingQuotes[0];
    homeAiLoadingTimer = setInterval(() => {
      idx = (idx + 1) % homeAiLoadingQuotes.length;
      if (homeAiLoadingDynamicMsg) {
        homeAiLoadingDynamicMsg.style.opacity = '0.3';
        setTimeout(() => {
          homeAiLoadingDynamicMsg.innerHTML = homeAiLoadingQuotes[idx];
          homeAiLoadingDynamicMsg.style.opacity = '1';
        }, 200);
      }
    }, 2600);
  }

  function stopHomeAiLoadingMessages() {
    if (homeAiLoadingTimer) {
      clearInterval(homeAiLoadingTimer);
      homeAiLoadingTimer = null;
    }
  }

  const btnHomeAiUpload = document.getElementById('btnHomeAiUpload');
  if (btnHomeAiUpload && homeAiDirectFileInput) {
    btnHomeAiUpload.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      homeAiDirectFileInput.value = '';
      homeAiDirectFileInput.click();
    });
  }

  function populateHomeAiFileSelect(preferredName = null) {
    if (!homeAiFileSelect) return;
    const previousVal = homeAiFileSelect.value;
    homeAiFileSelect.innerHTML = '';

    const allFiles = getUnifiedAiFiles();
    if (allFiles.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'No file selected. Click Browse to upload';
      homeAiFileSelect.appendChild(opt);
      return;
    }

    let selectedIndex = -1;
    allFiles.forEach((file, index) => {
      const opt = document.createElement('option');
      opt.value = index;
      opt.textContent = `${file.name} (${formatBytes(file.size || 0)})`;
      if (preferredName && file.name === preferredName) {
        opt.selected = true;
        selectedIndex = index;
      }
      homeAiFileSelect.appendChild(opt);
    });

    if (selectedIndex === -1) {
      const prevIdx = parseInt(previousVal, 10);
      if (!isNaN(prevIdx) && prevIdx >= 0 && prevIdx < allFiles.length) {
        homeAiFileSelect.selectedIndex = prevIdx;
        selectedIndex = prevIdx;
      } else {
        homeAiFileSelect.selectedIndex = 0;
        selectedIndex = 0;
      }
    }

    const currentTarget = allFiles[selectedIndex];
    if (currentTarget) {
      cacheAiFilePayload(currentTarget.fileRef || currentTarget).then(p => {
        lastHomeVivaDirectFilePayload = p;
        lastCodePayload = p;
      }).catch(() => {});
    }
  }

  if (homeAiFileSelect) {
    homeAiFileSelect.addEventListener('change', async () => {
      const allFiles = getUnifiedAiFiles();
      const selectedIdx = parseInt(homeAiFileSelect.value, 10);
      const target = allFiles[selectedIdx];
      if (target) {
        const payload = await cacheAiFilePayload(target.fileRef || target);
        lastHomeVivaDirectFilePayload = payload;
        lastCodePayload = payload;
      }
    });
  }

  if (homeAiDirectFileInput) {
    homeAiDirectFileInput.addEventListener('click', () => {
      homeAiDirectFileInput.value = '';
    });

    homeAiDirectFileInput.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      if (files.length > 0) {
        let lastCached = null;
        for (const file of files) {
          lastCached = await cacheAiFilePayload(file);
          addUnifiedAiSessionFile(lastCached);
        }
        const file = files[files.length - 1];
        lastHomeVivaDirectFilePayload = lastCached;
        lastCodePayload = lastCached;
        populateHomeAiFileSelect(file.name);
        populateRecordSourceSelect(file.name);
        showToast(`Loaded "${escapeHtml(file.name)}" into AI Assistant.`);
      }
    });
  }

  function updateHomeAiSecondaryDropdown(action) {
    if (!homeAiSecondaryOption || !homeAiSecondaryLabel) return;
    if (action === 'summarize') {
      homeAiSecondaryLabel.textContent = 'Summary length';
      homeAiSecondaryOption.innerHTML = `
        <option value="brief">Brief (8 Lines - Fast Review)</option>
        <option value="standard" selected>Standard (25 Lines - Balanced)</option>
        <option value="detailed">Detailed (60 Lines - In-Depth)</option>
        <option value="custom">Custom Exact Lines</option>
      `;
      if (homeAiCustomLines) homeAiCustomLines.style.display = 'none';
    } else {
      homeAiSecondaryLabel.textContent = 'Difficulty';
      homeAiSecondaryOption.innerHTML = `
        <option value="easy">Easy (Fundamentals)</option>
        <option value="medium" selected>Medium (Lab Standard)</option>
        <option value="hard">Hard (Advanced Traps)</option>
        <option value="extreme">Extreme (Compiler & Internals)</option>
      `;
      if (homeAiCustomLines) homeAiCustomLines.style.display = 'none';
    }
  }

  if (homeAiExamType) {
    homeAiExamType.addEventListener('change', () => {
      updateHomeAiSecondaryDropdown(homeAiExamType.value);
    });
  }

  if (homeAiSecondaryOption) {
    homeAiSecondaryOption.addEventListener('change', () => {
      if (homeAiExamType && homeAiExamType.value === 'summarize' && homeAiSecondaryOption.value === 'custom') {
        if (homeAiCustomLines) homeAiCustomLines.style.display = 'inline-block';
      } else {
        if (homeAiCustomLines) homeAiCustomLines.style.display = 'none';
      }
    });
  }

  async function runHomeViva() {
    const allFiles = getUnifiedAiFiles();
    const selectedIdx = homeAiFileSelect ? parseInt(homeAiFileSelect.value, 10) : 0;
    const targetFile = allFiles[selectedIdx] || allFiles[0];

    if (!targetFile) {
      alert('Please upload or select a file to prepare for viva or exam questions.');
      return;
    }

    const examType = homeAiExamType ? homeAiExamType.value : 'viva';
    const isSummarize = examType === 'summarize';
    const secondaryVal = homeAiSecondaryOption ? homeAiSecondaryOption.value : 'medium';
    const customLinesVal = homeAiCustomLines ? parseInt(homeAiCustomLines.value, 10) : 15;

    // Use or build cached payload
    let directFilePayload = lastHomeVivaDirectFilePayload;
    if (!directFilePayload || directFilePayload.name !== targetFile.name) {
      try {
        directFilePayload = await cacheAiFilePayload(targetFile.fileRef || targetFile);
      } catch (err) {
        alert('Could not read the selected file: ' + err.message);
        return;
      }
    }

    lastHomeVivaDirectFilePayload = directFilePayload;
    lastCodePayload = directFilePayload;

    // Show loading
    if (homeAiLoadingSpinner) homeAiLoadingSpinner.style.display = 'block';
    if (homeVivaResult) homeVivaResult.style.display = 'none';
    if (homeBtnRunViva) homeBtnRunViva.disabled = true;
    startHomeAiLoadingMessages(isSummarize);

    try {
      const res = await fetch(`${getApiBase(false)}/api/ai/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'viva',
          examType: examType,
          difficulty: !isSummarize ? secondaryVal : 'medium',
          lengthType: isSummarize ? secondaryVal : 'medium',
          customLines: customLinesVal,
          directFiles: [directFilePayload]
        })
      });

      const data = await res.json();
      if (!res.ok || data.error) throw new Error(data.error || 'Failed to generate prep.');

      const cleanedViva = stripAiAdsClient(data.result, false);
      lastGeneratedHomeVivaOutput = cleanedViva;

      if (homeVivaOutput) {
        if (window.marked) {
          homeVivaOutput.innerHTML = window.marked.parse(cleanedViva);
        } else {
          homeVivaOutput.textContent = cleanedViva;
        }
      }

      if (homeVivaBadge) {
        const modeLabels = {
          viva: 'Viva questions',
          internal_20: '20-mark internal test',
          semester_100: '100-mark semester paper',
          rapid_fire: 'Quick flashcards',
          summarize: 'Summary'
        };
        homeVivaBadge.textContent = `${modeLabels[examType] || 'Exam Prep'} · ${(homeAiSecondaryOption && homeAiSecondaryOption.selectedOptions[0] ? homeAiSecondaryOption.selectedOptions[0].textContent.trim() : secondaryVal)}`;
      }

      if (homeVivaResult) {
        homeVivaResult.style.display = 'block';
        homeVivaResult.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }

      // Initialize chat context
      homeVivaConversationHistory = [
        { role: 'user', content: `Please analyze ${targetFile.name} and provide ${examType} preparation.` },
        { role: 'model', content: data.result }
      ];

      if (homeVivaChatMessages) {
        homeVivaChatMessages.style.display = 'flex';
        homeVivaChatMessages.innerHTML = '';
        const botNotice = document.createElement('div');
        botNotice.className = 'ai-chat-bot-bubble';
        botNotice.innerHTML = `<strong>Exam & Viva Prep Generated!</strong><br/>You can now chat with LabDrop AI to ask follow-up questions, request deeper explanations, or prepare customized answers.`;
        homeVivaChatMessages.appendChild(botNotice);
      }

    } catch (err) {
      if (homeVivaResult && homeVivaOutput) {
        homeVivaOutput.innerHTML = `<span style="color: #ef4444; font-weight: 600;">Error: ${escapeHtml(err.message)}</span>`;
        homeVivaResult.style.display = 'block';
      } else {
        alert(err.message || 'Generation failed.');
      }
    } finally {
      stopHomeAiLoadingMessages();
      if (homeAiLoadingSpinner) homeAiLoadingSpinner.style.display = 'none';
      if (homeBtnRunViva) homeBtnRunViva.disabled = false;
    }
  }

  if (homeBtnRunViva) homeBtnRunViva.addEventListener('click', runHomeViva);
  if (homeBtnRegenViva) homeBtnRegenViva.addEventListener('click', runHomeViva);

  if (homeBtnCopyViva) {
    homeBtnCopyViva.addEventListener('click', async () => {
      if (!lastGeneratedHomeVivaOutput) return;
      try {
        await navigator.clipboard.writeText(lastGeneratedHomeVivaOutput);
        const originalText = homeBtnCopyViva.textContent;
        homeBtnCopyViva.textContent = 'Copied!';
        setTimeout(() => homeBtnCopyViva.textContent = originalText, 2000);
      } catch (e) {
        alert('Could not copy to clipboard.');
      }
    });
  }

  // Viva Chatbot
  async function sendHomeVivaChatMessage(customPrompt = null) {
    const text = (customPrompt || (homeVivaChatInput ? homeVivaChatInput.value : '')).trim();
    if (!text) return;
    if (homeVivaChatInput) homeVivaChatInput.value = '';

    // Auto-collapse setup panel to provide maximum chat room
    setHomeVivaConfigCollapsed(true);

    if (homeVivaChatMessages) {
      homeVivaChatMessages.style.display = 'flex';
    }

    // User bubble
    const userMsg = document.createElement('div');
    userMsg.className = 'ai-chat-user-bubble';
    userMsg.textContent = text;
    if (homeVivaChatMessages) homeVivaChatMessages.appendChild(userMsg);

    // Bot thinking bubble
    const botMsg = document.createElement('div');
    botMsg.className = 'ai-chat-bot-bubble';
    botMsg.innerHTML = '<span class="spinner" style="width: 14px; height: 14px; display: inline-block; vertical-align: middle; margin-right: 6px;"></span> Thinking...';
    if (homeVivaChatMessages) {
      homeVivaChatMessages.appendChild(botMsg);
      homeVivaChatMessages.scrollTop = homeVivaChatMessages.scrollHeight;
    }

    if (homeVivaChatSubmitBtn) homeVivaChatSubmitBtn.disabled = true;

    try {
      let vivaDirectFilePayload = lastHomeVivaDirectFilePayload;
      if (!vivaDirectFilePayload) {
        const allFiles = getUnifiedAiFiles();
        const selectedIdx = homeAiFileSelect ? parseInt(homeAiFileSelect.value, 10) : 0;
        const targetFile = allFiles[selectedIdx] || allFiles[0];
        if (targetFile) {
          try {
            vivaDirectFilePayload = await cacheAiFilePayload(targetFile.fileRef || targetFile);
            lastHomeVivaDirectFilePayload = vivaDirectFilePayload;
            lastCodePayload = vivaDirectFilePayload;
          } catch (_) {}
        }
      }

      let fullText = '';
      let streamStarted = false;
      const isEmojiWanted = /emoji|emoticon|smileys|use emojis|with emojis|add emojis/i.test(text);

      await streamAiChat({
        prompt: text,
        conversationHistory: homeVivaConversationHistory,
        previousOutput: lastGeneratedHomeVivaOutput || '',
        directFiles: vivaDirectFilePayload ? [vivaDirectFilePayload] : []
      }, {
        onChunk: (chunk) => {
          fullText += chunk;
          if (!streamStarted) {
            botMsg.innerHTML = '';
            streamStarted = true;
          }
          botMsg.textContent = fullText;
          if (homeVivaChatMessages) homeVivaChatMessages.scrollTop = homeVivaChatMessages.scrollHeight;
        },
        onDone: (cleanedFull) => {
          const finalText = cleanedFull || stripAiAdsClient(fullText, isEmojiWanted);
          homeVivaConversationHistory.push({ role: 'user', content: text });
          homeVivaConversationHistory.push({ role: 'model', content: finalText });
          if (window.marked) {
            botMsg.innerHTML = window.marked.parse(finalText);
          } else {
            botMsg.textContent = finalText;
          }
          if (homeVivaChatMessages) homeVivaChatMessages.scrollTop = homeVivaChatMessages.scrollHeight;
          if (homeVivaChatSubmitBtn) homeVivaChatSubmitBtn.disabled = false;
        },
        onError: (errMsg) => {
          botMsg.innerHTML = `<span style="color: #ef4444;">Error: ${escapeHtml(errMsg)}</span>`;
          if (homeVivaChatSubmitBtn) homeVivaChatSubmitBtn.disabled = false;
          if (homeVivaChatMessages) homeVivaChatMessages.scrollTop = homeVivaChatMessages.scrollHeight;
        }
      });
      return;
    } catch (err) {
      botMsg.innerHTML = `<span style="color: #ef4444;">Error: ${escapeHtml(err.message)}</span>`;
    } finally {
      if (homeVivaChatMessages) homeVivaChatMessages.scrollTop = homeVivaChatMessages.scrollHeight;
    }
  }

  if (homeVivaChatForm) {
    homeVivaChatForm.addEventListener('submit', (e) => {
      e.preventDefault();
      sendHomeVivaChatMessage();
    });
  }

  // Viva Prompt Chips
  document.querySelectorAll('.viva-chip-home').forEach(btn => {
    btn.addEventListener('click', () => {
      const prompt = btn.dataset.prompt;
      if (prompt) {
        if (homeVivaChatInput) homeVivaChatInput.value = prompt;
        sendHomeVivaChatMessage(prompt);
      }
    });
  });

  // ============================================================
  // SSE Streaming AI Chat Helper
  // ============================================================

  /**
   * Stream AI chat using the /api/ai/chat/stream SSE endpoint.
   * Falls back to regular fetch if streaming is unavailable.
   */
  async function streamAiChat(payload, { onChunk, onDone, onError }) {
    try {
      const response = await fetch(`${getApiBase(false)}/api/ai/chat/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({ error: 'Stream request failed.' }));
        onError(err.error || 'Stream request failed.');
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop(); // keep incomplete line

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const jsonStr = line.slice(6).trim();
            if (!jsonStr) continue;
            try {
              const event = JSON.parse(jsonStr);
              if (event.type === 'chunk' && event.text) {
                onChunk(event.text);
              } else if (event.type === 'done') {
                onDone(event.fullText || '');
                return;
              } else if (event.type === 'error') {
                onError(event.error || 'Unknown stream error');
                return;
              }
            } catch (_) {}
          }
        }
      }
      onDone('');
    } catch (err) {
      // Network error or SSE not supported — fall back to batch fetch
      console.warn('[LabDrop AI] SSE stream failed, falling back to batch:', err.message);
      try {
        const res = await fetch(`${getApiBase(false)}/api/ai/analyze`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'chat', ...payload })
        });
        const data = await res.json();
        if (!res.ok || data.error) {
          onError(data.error || 'Chat failed.');
          return;
        }
        onChunk(data.result || '');
        onDone(data.result || '');
      } catch (fallbackErr) {
        onError(fallbackErr.message || 'Chat failed.');
      }
    }
  }

  // Expose globally for the Viva Drill module
  window._labDropStreamAiChat = streamAiChat;

  // ============================================================
  // Offline-Capable QR Scanner (Native BarcodeDetector + Local jsQR + Photo Fallback)
  // ============================================================
  (function initQrScanner() {
    const qrScannerModalOverlay = document.getElementById('qrScannerModalOverlay');
    const closeQrScannerBtn = document.getElementById('closeQrScannerBtn');
    const flipQrCameraBtn = document.getElementById('flipQrCameraBtn');
    const qrVideo = document.getElementById('qrVideo');
    const qrCameraStatus = document.getElementById('qrCameraStatus');
    const qrCameraFallback = document.getElementById('qrCameraFallback');
    const qrFallbackTitle = document.getElementById('qrFallbackTitle');
    const qrFallbackMsg = document.getElementById('qrFallbackMsg');
    const qrFallbackPhotoBtn = document.getElementById('qrFallbackPhotoBtn');
    const qrRetryCameraBtn = document.getElementById('qrRetryCameraBtn');
    const scanQrImageBtn = document.getElementById('scanQrImageBtn');
    const qrImageInput = document.getElementById('qrImageInput');

    const scanTriggerButtons = [
      document.getElementById('mobileScanBtn'),
      document.getElementById('homeScanQrBtn')
    ].filter(Boolean);

    if (scanTriggerButtons.length === 0 || !qrScannerModalOverlay || !qrVideo) return;

    qrScannerModalOverlay.style.display = 'none';

    let activeStream = null;
    let scanRafId = null;
    let isScannerOpen = false;
    let isHandlingScan = false;
    let currentFacingMode = 'environment';
    let lastDecodeTime = 0;
    let frameCounter = 0;
    let noScanHintTimer = null;
    let detectorInstance = null;
    let detectorChecked = false;
    let barcodeDetectorDisabled = false;
    let jsQrLoadPromise = null;
    const qrHintEl = qrScannerModalOverlay.querySelector('.qr-scanner-hint');
    const DEFAULT_QR_HINT = 'Align QR code within the square frame';

    const offscreenCanvas = document.createElement('canvas');
    const offscreenCtx = offscreenCanvas.getContext('2d', { willReadFrequently: true });

    function getBarcodeDetector() {
      if (!detectorChecked) {
        detectorChecked = true;
        if ('BarcodeDetector' in window) {
          try {
            detectorInstance = new window.BarcodeDetector({ formats: ['qr_code'] });
          } catch (_) {
            detectorInstance = null;
          }
        }
      }
      return detectorInstance;
    }

    function ensureJsQrLoaded() {
      if (typeof window.jsQR === 'function') return Promise.resolve(window.jsQR);
      if (jsQrLoadPromise) return jsQrLoadPromise;
      jsQrLoadPromise = new Promise((resolve) => {
        const script = document.createElement('script');
        script.src = '/js/jsqr.js';
        script.async = true;
        script.onload = () => resolve(typeof window.jsQR === 'function' ? window.jsQR : null);
        script.onerror = () => resolve(null);
        document.head.appendChild(script);
      });
      return jsQrLoadPromise;
    }

    function stopCameraStream() {
      if (noScanHintTimer) {
        clearTimeout(noScanHintTimer);
        noScanHintTimer = null;
      }
      if (scanRafId) {
        cancelAnimationFrame(scanRafId);
        scanRafId = null;
      }
      if (activeStream) {
        try {
          activeStream.getTracks().forEach(track => {
            try { track.stop(); } catch (_) {}
          });
        } catch (_) {}
        activeStream = null;
      }
      if (qrVideo) {
        qrVideo.classList.remove('is-ready');
        try {
          qrVideo.pause();
          qrVideo.srcObject = null;
        } catch (_) {}
      }
    }

    function closeScannerModal() {
      isScannerOpen = false;
      stopCameraStream();
      qrScannerModalOverlay.style.display = 'none';
      qrScannerModalOverlay.classList.remove('active');
      if (qrCameraFallback) qrCameraFallback.style.display = 'none';
      if (qrCameraStatus) qrCameraStatus.style.display = 'none';
    }

    function showFallbackCard(title, message, options = {}) {
      const showRetry = typeof options === 'boolean' ? options : (options.showRetry !== false);
      const retryLabel = typeof options === 'object' && options.retryLabel ? options.retryLabel : 'Retry Live Camera';
      const primaryLabel = typeof options === 'object' && options.primaryLabel ? options.primaryLabel : 'Open Camera / Pick QR Photo';
      const showPrimary = typeof options === 'object' && options.showPrimary !== undefined ? options.showPrimary : true;
      const onPrimary = typeof options === 'object' && options.onPrimary ? options.onPrimary : triggerPhotoInput;
      const onRetry = typeof options === 'object' && options.onRetry ? options.onRetry : () => {
        isHandlingScan = false;
        startLiveCamera();
      };

      if (qrCameraStatus) qrCameraStatus.style.display = 'none';
      if (qrFallbackTitle) qrFallbackTitle.textContent = title;
      if (qrFallbackMsg) qrFallbackMsg.textContent = message;
      if (qrFallbackPhotoBtn) {
        qrFallbackPhotoBtn.textContent = primaryLabel;
        qrFallbackPhotoBtn.style.display = showPrimary ? 'block' : 'none';
        qrFallbackPhotoBtn.onclick = onPrimary;
      }
      if (qrRetryCameraBtn) {
        qrRetryCameraBtn.textContent = retryLabel;
        qrRetryCameraBtn.style.display = showRetry ? 'block' : 'none';
        qrRetryCameraBtn.onclick = onRetry;
      }
      if (qrCameraFallback) qrCameraFallback.style.display = 'flex';
    }

    function hideFallbackCard() {
      if (qrCameraFallback) qrCameraFallback.style.display = 'none';
    }

    async function verifyAndOpenQrUrl(targetUrl, extractedCode = null) {
      stopCameraStream();
      hideFallbackCard();

      let parsed = null;
      try {
        parsed = new URL(targetUrl, window.location.origin);
      } catch (_) {
        showFallbackCard('Invalid QR Link', 'The scanned QR link is malformed. Try scanning again.', {
          showPrimary: false,
          retryLabel: 'Scan Another QR'
        });
        return;
      }

      if (qrCameraStatus) {
        qrCameraStatus.textContent = `Connecting to ${parsed.host}…`;
        qrCameraStatus.style.display = 'block';
      }

      // If running on an https:// page scanning an http:// LAN URL, browser blocks mixed fetch pre-check -> navigate directly
      if (window.location.protocol === 'https:' && parsed.protocol === 'http:') {
        closeScannerModal();
        window.location.href = parsed.href;
        return;
      }

      const isRemoteLabDropHost = (parsed.hostname === 'labdrop.online' || parsed.hostname === 'www.labdrop.online');
      const useLocalProxyForQr = IS_LOCAL_APK_ORIGIN && isRemoteLabDropHost;
      const probeBase = useLocalProxyForQr ? ONLINE_API_BASE : parsed.origin;
      if (!useLocalProxyForQr && window.AndroidBridge && typeof window.AndroidBridge.requestLocalNetworkAccess === 'function') {
        try { window.AndroidBridge.requestLocalNetworkAccess(); } catch (_) {}
      }

      let probeUrl = `${probeBase}/api/config`;
      const tMatch = parsed.pathname.match(/\/(?:t|r)\/([^/?#]+)/i);
      if (tMatch && tMatch[1]) {
        probeUrl = `${probeBase}/api/transfer/${encodeURIComponent(tMatch[1])}`;
      } else if (extractedCode) {
        probeUrl = `${probeBase}/api/transfer/code/${encodeURIComponent(extractedCode)}`;
      }

      const resolveQrTargetUrl = (probeData = null) => {
        if (useLocalProxyForQr) {
          if (tMatch && tMatch[1]) {
            return `/t/${encodeURIComponent(tMatch[1])}${parsed.search || ''}`;
          }
          if (probeData && probeData.id) {
            return `/t/${encodeURIComponent(probeData.id)}`;
          }
          if (extractedCode) {
            return `/?code=${encodeURIComponent(extractedCode)}`;
          }
          return `${parsed.pathname || '/'}${parsed.search || ''}${parsed.hash || ''}`;
        }
        return parsed.href;
      };

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4500);

      try {
        const res = await fetch(probeUrl, { mode: 'cors', cache: 'no-store', signal: controller.signal });
        clearTimeout(timeoutId);

        if (res.status === 200 || res.status === 401 || res.status === 403) {
          let probeData = null;
          if (useLocalProxyForQr && res.status === 200) {
            try { probeData = await res.clone().json(); } catch (_) {}
          }
          closeScannerModal();
          window.location.href = resolveQrTargetUrl(probeData);
          return;
        }
        if (res.status === 404) {
          showFallbackCard(
            'Transfer Not Found',
            `QR scanned (${parsed.host}), but this transfer does not exist or has already been removed.`,
            { showPrimary: false, retryLabel: 'Scan Another QR' }
          );
          return;
        }
        if (res.status === 410) {
          showFallbackCard(
            'Transfer Expired',
            'This LabDrop transfer has expired. Ask the sender to create a new transfer.',
            { showPrimary: false, retryLabel: 'Scan Another QR' }
          );
          return;
        }
        showFallbackCard(
          `Server Error (${res.status})`,
          `${parsed.host} returned an error while checking this transfer.`,
          {
            primaryLabel: 'Retry Connection',
            onPrimary: () => verifyAndOpenQrUrl(targetUrl, extractedCode),
            retryLabel: 'Scan Another QR'
          }
        );
        return;
      } catch (probeErr) {
        clearTimeout(timeoutId);
        // If running inside LabDrop Android APK, verify LAN reachability via native Kotlin socket probe (immune to WebView LNA/CORS quirks)
        if (IS_LOCAL_APK_ORIGIN && !useLocalProxyForQr && parsed.protocol === 'http:') {
          try {
            const nativeProbe = await fetch(`/api/offline/probe?url=${encodeURIComponent(probeUrl)}`, { cache: 'no-store' });
            const probeJson = await nativeProbe.json().catch(() => ({}));
            if (nativeProbe.ok && probeJson && probeJson.reachable) {
              closeScannerModal();
              window.location.href = parsed.href;
              return;
            }
          } catch (_) {}
        }
        // If aborted by timeout, skip no-cors probe and report unreachable immediately
        if (!controller.signal.aborted && !useLocalProxyForQr) {
          const pingController = new AbortController();
          const pingTimer = setTimeout(() => pingController.abort(), 3500);
          try {
            await fetch(`${parsed.origin}/favicon.ico`, {
              mode: 'no-cors',
              cache: 'no-store',
              signal: pingController.signal
            });
            clearTimeout(pingTimer);
            // Server responded (CORS headers absent on remote/older build) -> proceed cleanly
            closeScannerModal();
            window.location.href = parsed.href;
            return;
          } catch (_) {
            clearTimeout(pingTimer);
          }
        }

        const isLanHost = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(parsed.hostname);
        const portLabel = parsed.port || (parsed.protocol === 'https:' ? '443' : '80');
        const msg = isLanHost
          ? `Could not connect to ${parsed.host}. Make sure both devices are on the same Hotspot/Wi-Fi, and that Nearby Devices / Local Network permission is enabled in App Settings (port ${portLabel}).`
          : `Could not reach ${parsed.host}. Please check your internet connection and try again.`;
        showFallbackCard(
          `Cannot Reach ${parsed.host}`,
          msg,
          {
            primaryLabel: 'Retry Connection',
            onPrimary: () => verifyAndOpenQrUrl(targetUrl, extractedCode),
            retryLabel: 'Scan Another QR'
          }
        );
      }
    }

    async function handleDecodedQrText(rawText) {
      if (isHandlingScan) return;
      const trimmed = String(rawText || '').trim();
      if (!trimmed) return;
      isHandlingScan = true;

      if (qrCameraStatus) {
        qrCameraStatus.textContent = 'QR detected! Verifying…';
        qrCameraStatus.style.display = 'block';
      }
      if (navigator.vibrate) {
        try { navigator.vibrate(50); } catch (_) {}
      }

      try {
        // 0. "Log in with phone" and "Pair devices" codes open their own page here
        const phoneLink = trimmed.match(/^https?:\/\/[^/\s]+\/(link|pair)(?:\.html)?#([A-Za-z0-9_-]{8,40}\.[A-Za-z0-9_-]{16,64})$/);
        if (phoneLink) {
          stopCameraStream();
          closeScannerModal();
          window.location.href = `/${phoneLink[1]}.html#${phoneLink[2]}`;
          return;
        }

        // 1. Direct LabDrop transfer link (/t/<id>, /r/<id>)
        if (trimmed.includes('/t/') || trimmed.includes('/r/')) {
          await verifyAndOpenQrUrl(trimmed);
          return;
        }

        // 2. Link containing code= or /c/ or bare transfer code
        let extractedCode = null;
        if (trimmed.includes('code=')) {
          const match = trimmed.match(/code=([a-zA-Z0-9]+)/i);
          if (match && match[1]) extractedCode = match[1];
        } else if (trimmed.includes('/c/')) {
          const match = trimmed.match(/\/c\/([a-zA-Z0-9]+)/i);
          if (match && match[1]) extractedCode = match[1];
        } else if (/^[a-zA-Z0-9]{4,12}$/.test(trimmed)) {
          extractedCode = trimmed;
        }

        if (extractedCode) {
          if (/^https?:\/\//i.test(trimmed)) {
            await verifyAndOpenQrUrl(trimmed, extractedCode);
            return;
          }

          stopCameraStream();
          if (qrCameraStatus) {
            qrCameraStatus.textContent = `Checking code ${extractedCode.toUpperCase()}…`;
            qrCameraStatus.style.display = 'block';
          }
          const lookup = await performCodeLookup(extractedCode);
          if (lookup && lookup.ok && lookup.targetUrl) {
            await verifyAndOpenQrUrl(lookup.targetUrl, extractedCode);
            return;
          }
          showFallbackCard(
            'Transfer Not Found',
            (lookup && lookup.error) || `Transfer code "${extractedCode}" not found or has expired.`,
            { showPrimary: false, retryLabel: 'Scan Another QR' }
          );
          return;
        }

        stopCameraStream();
        const previewText = trimmed.length > 60 ? trimmed.slice(0, 57) + '…' : trimmed;
        showFallbackCard(
          'Not a LabDrop QR Code',
          `Scanned "${previewText}", which is not a LabDrop transfer link or code.`,
          { showPrimary: false, retryLabel: 'Scan Another QR' }
        );
      } catch (err) {
        console.warn('[QR] Handle result failed:', err);
        stopCameraStream();
        showFallbackCard(
          'QR Scan Failed',
          'Could not open this QR code. Please try scanning again.',
          { showPrimary: false, retryLabel: 'Scan Another QR' }
        );
      }
    }

    async function detectCanvasWithTimeout(canvasEl, timeoutMs) {
      if (barcodeDetectorDisabled) return null;
      const detector = getBarcodeDetector();
      if (!detector) return null;
      let timer = null;
      try {
        const results = await Promise.race([
          detector.detect(canvasEl),
          new Promise((resolve) => {
            timer = setTimeout(() => resolve('__TIMEOUT__'), timeoutMs);
          })
        ]);
        if (results === '__TIMEOUT__') {
          barcodeDetectorDisabled = true;
          return null;
        }
        if (Array.isArray(results) && results.length > 0 && results[0].rawValue) {
          return results[0].rawValue;
        }
      } catch (_) {
        barcodeDetectorDisabled = true;
      } finally {
        if (timer) clearTimeout(timer);
      }
      return null;
    }

    async function decodeFrameWithAvailableEngines(sourceEl, srcWidth, srcHeight, isStaticImage = false) {
      if (!srcWidth || !srcHeight || !offscreenCtx) return null;

      const jsQrFn = await ensureJsQrLoaded();

      if (!isStaticImage) {
        frameCounter++;

        // 1. Primary pass: 1:1 native-resolution center square crop aligned with viewfinder reticle
        const minSide = Math.min(srcWidth, srcHeight);
        const cropSize = Math.max(120, Math.floor(minSide * 0.80));
        const sx = Math.max(0, Math.floor((srcWidth - cropSize) / 2));
        const sy = Math.max(0, Math.floor((srcHeight - cropSize) / 2));
        const cropScale = Math.min(1, 640 / cropSize);
        const cw = Math.max(1, Math.round(cropSize * cropScale));
        const ch = cw;

        if (offscreenCanvas.width !== cw || offscreenCanvas.height !== ch) {
          offscreenCanvas.width = cw;
          offscreenCanvas.height = ch;
        }
        offscreenCtx.drawImage(sourceEl, sx, sy, cropSize, cropSize, 0, 0, cw, ch);

        if (typeof jsQrFn === 'function') {
          const centerData = offscreenCtx.getImageData(0, 0, cw, ch);
          const centerHit = jsQrFn(centerData.data, cw, ch, { inversionAttempts: 'attemptBoth' });
          if (centerHit && centerHit.data) return centerHit.data;
        }

        // Try BarcodeDetector on canvas (never raw HTMLVideoElement) with 140ms timeout guard
        if (frameCounter % 2 === 0) {
          const bdHit = await detectCanvasWithTimeout(offscreenCanvas, 140);
          if (bdHit) return bdHit;
        }

        // 2. Every 3rd frame: full-frame scan in case QR is very close or slightly off-center
        if (frameCounter % 3 === 0 && typeof jsQrFn === 'function') {
          const fullScale = Math.min(1, 760 / Math.max(srcWidth, srcHeight));
          const fw = Math.max(1, Math.round(srcWidth * fullScale));
          const fh = Math.max(1, Math.round(srcHeight * fullScale));
          if (offscreenCanvas.width !== fw || offscreenCanvas.height !== fh) {
            offscreenCanvas.width = fw;
            offscreenCanvas.height = fh;
          }
          offscreenCtx.drawImage(sourceEl, 0, 0, fw, fh);
          const fullData = offscreenCtx.getImageData(0, 0, fw, fh);
          const fullHit = jsQrFn(fullData.data, fw, fh, { inversionAttempts: 'dontInvert' });
          if (fullHit && fullHit.data) return fullHit.data;
        }

        return null;
      }

      // Static image decoding (photo capture / gallery upload)
      const scale = Math.min(1, 1400 / Math.max(srcWidth, srcHeight));
      const w = Math.max(1, Math.round(srcWidth * scale));
      const h = Math.max(1, Math.round(srcHeight * scale));
      if (offscreenCanvas.width !== w || offscreenCanvas.height !== h) {
        offscreenCanvas.width = w;
        offscreenCanvas.height = h;
      }
      offscreenCtx.drawImage(sourceEl, 0, 0, w, h);

      if (typeof jsQrFn === 'function') {
        const imageData = offscreenCtx.getImageData(0, 0, w, h);
        const decoded = jsQrFn(imageData.data, w, h, { inversionAttempts: 'attemptBoth' });
        if (decoded && decoded.data) return decoded.data;
      }

      return await detectCanvasWithTimeout(offscreenCanvas, 500);
    }

    function scheduleNextFrame() {
      if (!isScannerOpen || isHandlingScan) return;
      scanRafId = requestAnimationFrame(async (ts) => {
        if (!isScannerOpen || isHandlingScan) return;
        if (qrVideo.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && qrVideo.videoWidth > 0 && qrVideo.videoHeight > 0) {
          if (!qrVideo.classList.contains('is-ready')) {
            qrVideo.classList.add('is-ready');
            if (qrCameraStatus) qrCameraStatus.style.display = 'none';
          }
          if (ts - lastDecodeTime >= 75) {
            lastDecodeTime = ts;
            const decodedText = await decodeFrameWithAvailableEngines(qrVideo, qrVideo.videoWidth, qrVideo.videoHeight, false);
            if (decodedText) {
              await handleDecodedQrText(decodedText);
              return;
            }
          }
        }
        scheduleNextFrame();
      });
    }

    async function startLiveCamera() {
      stopCameraStream();
      hideFallbackCard();
      frameCounter = 0;
      if (qrHintEl) qrHintEl.textContent = DEFAULT_QR_HINT;
      if (qrCameraStatus) {
        qrCameraStatus.textContent = 'Starting camera…';
        qrCameraStatus.style.display = 'block';
      }

      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
        const isInsecureHttp = !window.isSecureContext && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1';
        showFallbackCard(
          isInsecureHttp ? 'HTTPS Needed for Live Camera' : 'Live Camera Unavailable',
          isInsecureHttp
            ? 'Mobile browsers block live camera access over plain local HTTP links. Tap below to take a photo of the QR code with your phone camera or pick a QR screenshot:'
            : 'Camera streaming is not supported in this browser. Tap below to snap or choose a QR image:',
          false
        );
        return;
      }

      // Trigger jsQR preload immediately in parallel without delaying getUserMedia user gesture
      ensureJsQrLoaded();

      try {
        let stream = null;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: currentFacingMode },
              width: { ideal: 1280 },
              height: { ideal: 720 }
            },
            audio: false
          });
        } catch (constraintErr) {
          if (constraintErr && ['OverconstrainedError', 'NotFoundError', 'DevicesNotFoundError', 'AbortError'].includes(constraintErr.name)) {
            stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          } else {
            throw constraintErr;
          }
        }

        if (!isScannerOpen) {
          stream.getTracks().forEach(t => t.stop());
          return;
        }

        activeStream = stream;
        const [videoTrack] = stream.getVideoTracks();
        if (videoTrack && typeof videoTrack.getCapabilities === 'function' && typeof videoTrack.applyConstraints === 'function') {
          try {
            const caps = videoTrack.getCapabilities();
            if (caps && Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
              videoTrack.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
            }
          } catch (_) {}
        }

        qrVideo.srcObject = stream;
        qrVideo.muted = true;
        qrVideo.playsInline = true;

        const revealVideo = () => {
          if (!isScannerOpen) return;
          if (qrVideo.videoWidth > 0) {
            qrVideo.classList.add('is-ready');
            if (qrCameraStatus) qrCameraStatus.style.display = 'none';
          }
        };
        qrVideo.addEventListener('playing', revealVideo, { once: true });
        qrVideo.addEventListener('loadeddata', revealVideo, { once: true });

        await qrVideo.play();
        revealVideo();

        if (flipQrCameraBtn && navigator.mediaDevices.enumerateDevices) {
          navigator.mediaDevices.enumerateDevices().then(devs => {
            const videoCams = devs.filter(d => d.kind === 'videoinput');
            flipQrCameraBtn.style.display = videoCams.length > 1 ? 'inline-flex' : 'none';
          }).catch(() => {});
        }

        scheduleNextFrame();
        noScanHintTimer = setTimeout(() => {
          if (isScannerOpen && !isHandlingScan && qrHintEl) {
            qrHintEl.textContent = "Still scanning… Hold ~20cm away or tap 'Scan QR Photo' below";
          }
        }, 8000);
      } catch (err) {
        console.warn('[QR] Camera start error:', err);
        const errName = err && err.name ? err.name : '';
        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError' || errName === 'SecurityError') {
          showFallbackCard(
            'Camera Permission Needed',
            'Please allow Camera access in your browser/app prompt or settings to scan live, or tap below to snap a QR photo:',
            true
          );
        } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
          showFallbackCard(
            'Camera Busy',
            'Your camera is in use by another app or tab. Close it and tap Retry, or scan a QR photo below:',
            true
          );
        } else {
          showFallbackCard(
            'Camera Unavailable',
            'Could not open live camera preview. Tap below to take a QR photo or select a QR screenshot:',
            true
          );
        }
      }
    }

    function openScanner() {
      if (window.AndroidBridge && typeof window.AndroidBridge.requestLocalNetworkAccess === 'function') {
        try { window.AndroidBridge.requestLocalNetworkAccess(); } catch (_) {}
      }
      isScannerOpen = true;
      isHandlingScan = false;
      qrScannerModalOverlay.style.display = 'flex';
      qrScannerModalOverlay.classList.add('active');
      startLiveCamera();
    }

    scanTriggerButtons.forEach(btn => btn.addEventListener('click', openScanner));

    if (new URLSearchParams(window.location.search).get('action') === 'scan') {
      window.history.replaceState({}, document.title, window.location.pathname);
      setTimeout(openScanner, 300);
    }

    if (closeQrScannerBtn) {
      closeQrScannerBtn.addEventListener('click', closeScannerModal);
    }

    if (flipQrCameraBtn) {
      flipQrCameraBtn.addEventListener('click', () => {
        currentFacingMode = currentFacingMode === 'environment' ? 'user' : 'environment';
        startLiveCamera();
      });
    }

    const triggerPhotoInput = () => {
      if (qrImageInput) {
        qrImageInput.value = '';
        qrImageInput.click();
      }
    };

    if (scanQrImageBtn) scanQrImageBtn.addEventListener('click', triggerPhotoInput);

    if (qrImageInput) {
      qrImageInput.addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;

        if (qrCameraStatus) {
          qrCameraStatus.textContent = 'Reading QR from image…';
          qrCameraStatus.style.display = 'block';
        }

        try {
          let decoded = null;
          if (typeof createImageBitmap === 'function') {
            const bitmap = await createImageBitmap(file);
            try {
              decoded = await decodeFrameWithAvailableEngines(bitmap, bitmap.width, bitmap.height, true);
            } finally {
              if (bitmap.close) bitmap.close();
            }
          } else {
            const imgUrl = URL.createObjectURL(file);
            try {
              const imgEl = await new Promise((resolve, reject) => {
                const img = new Image();
                img.onload = () => resolve(img);
                img.onerror = reject;
                img.src = imgUrl;
              });
              decoded = await decodeFrameWithAvailableEngines(imgEl, imgEl.naturalWidth || imgEl.width, imgEl.naturalHeight || imgEl.height, true);
            } finally {
              URL.revokeObjectURL(imgUrl);
            }
          }

          if (qrCameraStatus) qrCameraStatus.style.display = 'none';

          if (decoded) {
            await handleDecodedQrText(decoded);
          } else {
            await window.LabDialog.alert('No QR code found in that image. Please make sure the QR code is clear and well-lit.');
          }
        } catch (imgErr) {
          console.warn('[QR] Image decode error:', imgErr);
          if (qrCameraStatus) qrCameraStatus.style.display = 'none';
          await window.LabDialog.alert('Could not read that image. Please try another photo.');
        }
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isScannerOpen) closeScannerModal();
    });
    window.addEventListener('pagehide', () => {
      if (isScannerOpen) closeScannerModal();
    });
  })();

})();

(function() {

  // ---- Quick Guide Collapsible State Handling ----
  const guideAccordion = document.getElementById('guideAccordion');
  if (guideAccordion) {
    const guideToggleLabel = guideAccordion.querySelector('.guide-toggle-label');
    const updateGuideLabel = () => {
      if (guideToggleLabel) {
        guideToggleLabel.textContent = guideAccordion.open ? 'Hide Steps' : 'Instructions';
      }
    };
    guideAccordion.addEventListener('toggle', () => {
      updateGuideLabel();
      try {
        localStorage.setItem('labdrop_guide_open', guideAccordion.open ? 'true' : 'false');
      } catch (e) {}
    });
    try {
      if (localStorage.getItem('labdrop_guide_open') === 'true') {
        guideAccordion.open = true;
        updateGuideLabel();
      }
    } catch (e) {}
  }

})();


