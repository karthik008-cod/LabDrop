(function () {
  'use strict';

  const form = document.getElementById('deleteAccountForm');
  const emailGroup = document.getElementById('deleteEmailGroup');
  const emailInput = document.getElementById('deleteEmailInput');
  const passwordInput = document.getElementById('deletePasswordInput');
  const confirmCheck = document.getElementById('deleteConfirmCheck');
  const submitBtn = document.getElementById('deleteAccountSubmitBtn');
  const statusEl = document.getElementById('deleteStatus');
  const signedInPill = document.getElementById('deleteSignedInPill');
  const signedInEmail = document.getElementById('deleteSignedInEmail');

  if (!form) return;

  const isLocalApkOrigin = (location.hostname === '127.0.0.1' || location.hostname === 'localhost') && location.port === '8080';
  const isAndroid = Boolean(window.AndroidBridge || (window.LABDROP_CONFIG && window.LABDROP_CONFIG.isAndroidApp) || isLocalApkOrigin);
  const apiBase = isAndroid
    ? ((isLocalApkOrigin && window.LABDROP_CONFIG && window.LABDROP_CONFIG.onlineProxyBase) || (window.LABDROP_CONFIG && window.LABDROP_CONFIG.onlineApiBase) || 'https://labdrop.online')
    : '';

  function getAuthToken() {
    if (window.LabAuthStorage && typeof window.LabAuthStorage.getToken === 'function') {
      return window.LabAuthStorage.getToken() || '';
    }
    try {
      return (window.AndroidBridge && window.AndroidBridge.getAuthToken && window.AndroidBridge.getAuthToken()) ||
        sessionStorage.getItem('labdrop_token') ||
        (localStorage.getItem('labdrop_remember_device') === '1' ? localStorage.getItem('labdrop_token') : '') ||
        '';
    } catch (_) {
      return '';
    }
  }

  function getAuthEmail() {
    if (window.LabAuthStorage && typeof window.LabAuthStorage.getEmail === 'function') {
      return window.LabAuthStorage.getEmail() || '';
    }
    try {
      return sessionStorage.getItem('labdrop_email') || localStorage.getItem('labdrop_user_email') || '';
    } catch (_) {
      return '';
    }
  }

  function clearClientSession() {
    document.documentElement.classList.remove('has-cached-auth');
    if (window.LabAuthStorage && typeof window.LabAuthStorage.clearSession === 'function') {
      window.LabAuthStorage.clearSession();
      return;
    }
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.clearAuthToken === 'function') {
        window.AndroidBridge.clearAuthToken();
      }
      sessionStorage.removeItem('labdrop_token');
      sessionStorage.removeItem('labdrop_email');
      localStorage.removeItem('labdrop_token');
      localStorage.removeItem('labdrop_user_email');
    } catch (_) {}
  }

  function showStatus(msg, kind) {
    statusEl.textContent = msg;
    statusEl.className = 'del-status ' + (kind === 'success' ? 'is-success' : 'is-error');
  }

  let activeToken = getAuthToken();
  let activeEmail = getAuthEmail();

  function applySessionUi() {
    if (activeToken && activeEmail) {
      signedInEmail.textContent = activeEmail;
      signedInPill.style.display = 'flex';
      emailGroup.style.display = 'none';
      emailInput.required = false;
    } else {
      signedInPill.style.display = 'none';
      emailGroup.style.display = 'block';
      emailInput.required = true;
    }
  }

  applySessionUi();

  if (activeToken && !activeEmail) {
    fetch(`${apiBase}/api/me`, { headers: { Authorization: `Bearer ${activeToken}` } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && data.user && data.user.email) {
          activeEmail = data.user.email;
          applySessionUi();
        } else {
          activeToken = '';
          applySessionUi();
        }
      })
      .catch(() => {});
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    statusEl.className = 'del-status';

    const email = (emailInput.value || '').trim();
    const password = passwordInput.value || '';
    const confirm = Boolean(confirmCheck.checked);

    if (!activeToken && !email) {
      showStatus('Please enter your registered email address.', 'error');
      return;
    }
    if (!password) {
      showStatus('Please enter your password to confirm deletion.', 'error');
      return;
    }
    if (!confirm) {
      showStatus('Please tick the confirmation checkbox before deleting your account.', 'error');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Deleting Account...';

    try {
      const headers = { 'Content-Type': 'application/json' };
      if (activeToken) headers.Authorization = `Bearer ${activeToken}`;

      const payload = { password, confirm: true };
      if (!activeToken) payload.email = email;

      const res = await fetch(`${apiBase}/api/account/delete`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showStatus(data.error || 'Could not delete account. Please check your credentials and try again.', 'error');
        submitBtn.disabled = false;
        submitBtn.textContent = 'Permanently Delete Account';
        return;
      }

      clearClientSession();
      activeToken = '';
      activeEmail = '';
      form.style.display = 'none';
      const deletedCount = Number(data.deletedTransfers || 0);
      const extra = deletedCount > 0 ? ` (${deletedCount} saved transfer${deletedCount === 1 ? '' : 's'} removed)` : '';
      showStatus(`Your LabDrop account and associated data have been permanently deleted${extra}.`, 'success');
    } catch (_) {
      showStatus('Network error while deleting account. Please check your connection and try again.', 'error');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Permanently Delete Account';
    }
  });
})();
