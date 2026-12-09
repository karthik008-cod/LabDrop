// ============================================================
// LabDrop — Background Decorative Items Generator
// Uses Mitchell's Best-Candidate Algorithm for optimal,
// non-overlapping, beautifully scattered distribution.
// ============================================================

function distributeBackgroundDecorations(force) {
  const container = document.querySelector('.decorations');
  if (force !== true && container && container.classList.contains('decorations--ready')) {
    return;
  }
  const items = document.querySelectorAll('.dec-item');
  if (!items.length) return;

  const width = window.innerWidth;
  const height = window.innerHeight;
  const marginX = Math.max(30, width * 0.06);
  const marginY = Math.max(30, height * 0.06);

  const points = [];
  const numCandidates = 120; // High number of candidates ensures optimal non-overlapping spacing

  items.forEach((item) => {
    let bestPoint = null;
    let maxMinDist = -1;

    // Generate multiple random candidate points
    for (let i = 0; i < numCandidates; i++) {
      const candidate = {
        x: marginX + Math.random() * (width - 2 * marginX),
        y: marginY + Math.random() * (height - 2 * marginY)
      };

      // Find the distance to the closest existing point
      let minDist = Infinity;
      for (const p of points) {
        const dx = candidate.x - p.x;
        const dy = candidate.y - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist < minDist) {
          minDist = dist;
        }
      }

      // If this is the first point, any distance is fine
      if (points.length === 0) {
        bestPoint = candidate;
        break;
      }

      // Pick the candidate that is furthest away from its closest neighbor
      if (minDist > maxMinDist) {
        maxMinDist = minDist;
        bestPoint = candidate;
      }
    }

    points.push(bestPoint);

    // Random rotation for a scattered drafting table look
    const rot = Math.floor(Math.random() * 360);

    // Apply inline styles for exact non-overlapping placement
    item.style.position = 'absolute';
    item.style.left = `${(bestPoint.x / width) * 100}%`;
    item.style.top = `${(bestPoint.y / height) * 100}%`;
    item.style.bottom = 'auto';
    item.style.right = 'auto';
    item.style.transform = `translate(-50%, -50%) rotate(${rot}deg)`;
  });

  if (container) {
    container.classList.add('decorations--ready');
  }
}

window.distributeBackgroundDecorations = distributeBackgroundDecorations;

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', distributeBackgroundDecorations);
} else {
  distributeBackgroundDecorations();
}

let bgResizeTimeout = null;
window.addEventListener('resize', () => {
  clearTimeout(bgResizeTimeout);
  bgResizeTimeout = setTimeout(() => distributeBackgroundDecorations(true), 250);
});

// Handle Auth UI for non-index pages
const navLoginBtn = document.getElementById('navLoginBtn');
const navSignupBtn = document.getElementById('navSignupBtn');
const navLogoutBtn = document.getElementById('navLogoutBtn');
const authLoggedOut = document.getElementById('authLoggedOut');
const authLoggedIn = document.getElementById('authLoggedIn');
const navUserEmail = document.getElementById('navUserEmail');

if (window.location.pathname !== '/' && window.location.pathname !== '/index.html') {
  const token = window.LabAuthStorage
    ? window.LabAuthStorage.getToken()
    : (sessionStorage.getItem('labdrop_token') || (localStorage.getItem('labdrop_remember_device') === '1' ? localStorage.getItem('labdrop_token') : null));
  const cachedEmail = window.LabAuthStorage ? window.LabAuthStorage.getEmail() : '';
  const isAndroidBg = Boolean(
    window.AndroidBridge ||
    (window.LABDROP_CONFIG && window.LABDROP_CONFIG.isAndroidApp) ||
    ((window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') && window.location.port === '8080')
  );
  const isLocalApkOrigin = (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') && window.location.port === '8080';
  const bgApiBase = isAndroidBg
    ? ((isLocalApkOrigin && window.LABDROP_CONFIG && window.LABDROP_CONFIG.onlineProxyBase) || (window.LABDROP_CONFIG && window.LABDROP_CONFIG.onlineApiBase) || 'https://labdrop.online')
    : '';
  
  if (token && authLoggedOut && authLoggedIn) {
    authLoggedOut.style.display = 'none';
    authLoggedIn.style.display = 'flex';
    if (cachedEmail) {
      if (navUserEmail) navUserEmail.textContent = cachedEmail;
      const dropdownUserEmail = document.getElementById('dropdownUserEmail');
      if (dropdownUserEmail) dropdownUserEmail.textContent = cachedEmail;
    }
    
    fetch(`${bgApiBase}/api/me`, { headers: { 'Authorization': 'Bearer ' + token } })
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
          window.LabAuthStorage.setSession(token, data.user.email);
        }
        if (navUserEmail) navUserEmail.textContent = data.user.email;
        const dropdownUserEmail = document.getElementById('dropdownUserEmail');
        if (dropdownUserEmail) dropdownUserEmail.textContent = data.user.email;
      })
      .catch((err) => {
        if (err && err.isAuthError) {
          document.documentElement.classList.remove('has-cached-auth');
          if (window.LabAuthStorage) window.LabAuthStorage.clearSession();
          else {
            try { localStorage.removeItem('labdrop_token'); } catch (_) {}
            try { sessionStorage.removeItem('labdrop_token'); } catch (_) {}
          }
          authLoggedOut.style.display = 'flex';
          authLoggedIn.style.display = 'none';
        }
      });
  }

  const hasModal = !!document.getElementById('authModal');
  if (navLoginBtn && !hasModal) {
    navLoginBtn.addEventListener('click', (e) => {
      e.preventDefault();
      window.location.href = '/?action=login';
    });
  }
  
  if (navSignupBtn && !hasModal) {
    navSignupBtn.addEventListener('click', (e) => {
      e.preventDefault();
      window.location.href = '/?action=signup';
    });
  }

  if (navLogoutBtn) {
    navLogoutBtn.addEventListener('click', (e) => {
      e.preventDefault();
      document.documentElement.classList.remove('has-cached-auth');
      if (window.LabAuthStorage) window.LabAuthStorage.clearSession();
      else {
        try { localStorage.removeItem('labdrop_token'); } catch (_) {}
        try { sessionStorage.removeItem('labdrop_token'); } catch (_) {}
      }
      window.location.reload();
    });
  }
}
