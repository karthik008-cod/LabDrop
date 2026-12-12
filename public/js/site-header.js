/* Shared site header for every page except the home page.
 * The markup itself is copied from index.html by tools/sync_header.py, so all pages
 * show the exact same header. This script adds the behaviour:
 *   - phone menu (drawer) open/close
 *   - logged-in / logged-out state, kept in sync between header and drawer
 *   - default Login / Sign Up / Log Out actions for pages without their own login modal
 * The account dropdown itself is handled globally in dialogs.js.
 */
(function () {
  'use strict';
  const byId = (id) => document.getElementById(id);
  const path = window.location.pathname;
  if (path === '/' || path === '/index.html') return; // home wires its own header

  // ---------- Phone menu ----------
  const menuBtn = byId('mobileMenuBtn');
  const drawer = byId('siteDrawer');
  const overlay = byId('siteDrawerOverlay');
  const closeBtn = byId('mobileDrawerCloseBtn');

  function openDrawer() {
    if (!drawer) return;
    drawer.classList.add('site-drawer--open');
    if (overlay) overlay.classList.add('active');
    document.body.classList.add('site-drawer-open');
    if (menuBtn) menuBtn.setAttribute('aria-expanded', 'true');
  }
  function closeDrawer() {
    if (!drawer) return;
    drawer.classList.remove('site-drawer--open');
    if (overlay) overlay.classList.remove('active');
    document.body.classList.remove('site-drawer-open');
    if (menuBtn) menuBtn.setAttribute('aria-expanded', 'false');
  }

  if (menuBtn && drawer) {
    menuBtn.addEventListener('click', () => {
      if (drawer.classList.contains('site-drawer--open')) closeDrawer();
      else openDrawer();
    });
    if (overlay) overlay.addEventListener('click', closeDrawer);
    if (closeBtn) closeBtn.addEventListener('click', closeDrawer);
    drawer.querySelectorAll('a.drawer-nav-item').forEach((a) => a.addEventListener('click', closeDrawer));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });
    window.addEventListener('pageshow', closeDrawer);

    // Highlight the current page in the menu
    const here = path.replace(/\/index\.html$/, '/');
    drawer.querySelectorAll('a.drawer-nav-item[href]').forEach((a) => {
      const href = a.getAttribute('href').replace(/\/index\.html$/, '/');
      if (href !== '/' && (here === href || (href.endsWith('/') && here.startsWith(href)))) a.classList.add('active');
    });
  }

  // Drawer buttons reuse the header buttons, so each page's own login/logout logic applies.
  [['drawerNavLoginBtn', 'navLoginBtn'], ['drawerNavSignupBtn', 'navSignupBtn'], ['drawerNavLogoutBtn', 'navLogoutBtn']]
    .forEach(([drawerId, headerId]) => {
      const btn = byId(drawerId);
      if (!btn) return;
      btn.addEventListener('click', () => {
        closeDrawer();
        const target = byId(headerId);
        if (target) target.click();
      });
    });

  // ---------- Account state ----------
  const authLoggedOut = byId('authLoggedOut');
  const authLoggedIn = byId('authLoggedIn');
  const navUserEmail = byId('navUserEmail');

  function setEmail(email) {
    if (!email) return;
    ['navUserEmail', 'dropdownUserEmail', 'drawerUserEmail'].forEach((id) => {
      const el = byId(id);
      if (el) el.textContent = email;
    });
  }

  function showLoggedIn(isIn) {
    if (authLoggedOut) authLoggedOut.style.display = isIn ? 'none' : 'flex';
    if (authLoggedIn) authLoggedIn.style.display = isIn ? 'flex' : 'none';
  }

  // Mirror the header's state into the drawer (pages may log in/out without a reload).
  function syncDrawer() {
    const isIn = Boolean(authLoggedIn && authLoggedIn.style.display && authLoggedIn.style.display !== 'none');
    const dOut = byId('drawerAuthLoggedOut');
    const dIn = byId('drawerAuthLoggedIn');
    const saved = byId('drawerSavedTransfersLink');
    if (dOut) dOut.style.display = isIn ? 'none' : 'flex';
    if (dIn) dIn.style.display = isIn ? 'flex' : 'none';
    if (saved) saved.style.display = isIn ? 'flex' : 'none';
    const dEmail = byId('drawerUserEmail');
    if (dEmail && navUserEmail && navUserEmail.textContent && navUserEmail.textContent !== 'Account') {
      dEmail.textContent = navUserEmail.textContent;
    }
  }
  if (authLoggedIn && 'MutationObserver' in window) {
    const mo = new MutationObserver(syncDrawer);
    mo.observe(authLoggedIn, { attributes: true, attributeFilter: ['style'] });
    if (navUserEmail) mo.observe(navUserEmail, { childList: true, characterData: true, subtree: true });
  }

  function clearSession() {
    document.documentElement.classList.remove('has-cached-auth');
    if (window.LabAuthStorage) window.LabAuthStorage.clearSession();
    else {
      try { localStorage.removeItem('labdrop_token'); } catch (_) {}
      try { sessionStorage.removeItem('labdrop_token'); } catch (_) {}
    }
  }

  const token = window.LabAuthStorage
    ? window.LabAuthStorage.getToken()
    : (sessionStorage.getItem('labdrop_token') || (localStorage.getItem('labdrop_remember_device') === '1' ? localStorage.getItem('labdrop_token') : null));
  const cachedEmail = window.LabAuthStorage ? window.LabAuthStorage.getEmail() : (sessionStorage.getItem('labdrop_email') || '');

  const isLocalApkOrigin = (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') && window.location.port === '8080';
  const isAndroid = Boolean(window.AndroidBridge || (window.LABDROP_CONFIG && window.LABDROP_CONFIG.isAndroidApp) || isLocalApkOrigin);
  const apiBase = isAndroid
    ? ((isLocalApkOrigin && window.LABDROP_CONFIG && window.LABDROP_CONFIG.onlineProxyBase) || (window.LABDROP_CONFIG && window.LABDROP_CONFIG.onlineApiBase) || 'https://labdrop.online')
    : '';

  if (token) {
    showLoggedIn(true);
    setEmail(cachedEmail);
    fetch(`${apiBase}/api/me`, { headers: { Authorization: 'Bearer ' + token } })
      .then((res) => {
        if (res.status === 401 || res.status === 403) {
          const err = new Error('Unauthorized');
          err.isAuthError = true;
          throw err;
        }
        if (!res.ok) throw new Error('Server error');
        return res.json();
      })
      .then((data) => {
        if (data && data.user && data.user.email) {
          if (window.LabAuthStorage) window.LabAuthStorage.setSession(token, data.user.email);
          setEmail(data.user.email);
        }
      })
      .catch((err) => {
        if (err && err.isAuthError) {
          clearSession();
          showLoggedIn(false);
        }
      });
  } else {
    document.documentElement.classList.remove('has-cached-auth');
    showLoggedIn(false);
  }
  syncDrawer();

  // ---------- Default actions (pages with their own login modal handle these themselves) ----------
  const pageHasLoginModal = Boolean(document.querySelector('#authModal, #hubAuthModal, #classesAuthModal'));
  if (!pageHasLoginModal) {
    const login = byId('navLoginBtn');
    const signup = byId('navSignupBtn');
    if (login) login.addEventListener('click', (e) => { e.preventDefault(); window.location.href = '/?action=login'; });
    if (signup) signup.addEventListener('click', (e) => { e.preventDefault(); window.location.href = '/?action=signup'; });
  }
  const logout = byId('navLogoutBtn');
  if (logout) {
    logout.addEventListener('click', (e) => {
      e.preventDefault();
      clearSession();
      window.location.reload();
    });
  }
})();
