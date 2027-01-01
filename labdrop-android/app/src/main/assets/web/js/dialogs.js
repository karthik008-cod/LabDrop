/**
 * LabDrop Custom Dialogs
 * Replaces native alert(), confirm(), and prompt() with theme-matching async modals.
 */

window.LabDialog = (function() {
    function createDialogDOM(title, message, type, defaultInputValue = '') {
        return new Promise((resolve) => {
            const overlay = document.createElement('div');
            overlay.className = 'ld-dialog-overlay';
            overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.4);z-index:999999;display:flex;align-items:center;justify-content:center;backdrop-filter:blur(2px);opacity:0;transition:opacity var(--transition-fast);';
            
            const card = document.createElement('div');
            card.style.cssText = 'background:var(--color-bg);padding:24px;border-radius:var(--radius-lg);width:90%;max-width:360px;box-shadow:var(--shadow-md);border:1px solid var(--color-border);transform:translateY(20px);transition:transform var(--transition-fast);display:flex;flex-direction:column;gap:16px;';
            
            // Header (Title & Logo)
            const header = document.createElement('div');
            header.style.display = 'flex';
            header.style.alignItems = 'center';
            header.style.gap = '8px';
            header.innerHTML = `
                <div style="width:24px;height:24px;background:var(--color-primary);border-radius:4px;display:flex;align-items:center;justify-content:center;font-size:0.75rem;font-weight:bold;color:#111827;">LD</div>
                <h3 style="margin:0;font-size:1rem;color:var(--color-text);font-weight:600;">${title}</h3>
            `;
            card.appendChild(header);

            // Message
            const msg = document.createElement('p');
            msg.innerText = message;
            msg.style.margin = '0';
            msg.style.color = 'var(--color-text-secondary)';
            msg.style.fontSize = '0.9rem';
            msg.style.lineHeight = '1.4';
            card.appendChild(msg);

            // Input (if prompt)
            let inputField = null;
            if (type === 'prompt') {
                inputField = document.createElement('input');
                inputField.type = 'text';
                inputField.value = defaultInputValue;
                inputField.className = 'form-input';
                inputField.style.width = '100%';
                inputField.style.boxSizing = 'border-box';
                card.appendChild(inputField);
            }

            // Buttons
            const btnContainer = document.createElement('div');
            btnContainer.style.display = 'flex';
            btnContainer.style.justifyContent = 'flex-end';
            btnContainer.style.gap = '8px';
            btnContainer.style.marginTop = '8px';

            const closeDialog = (result) => {
                overlay.style.opacity = '0';
                card.style.transform = 'translateY(20px)';
                setTimeout(() => {
                    if (document.body.contains(overlay)) {
                        document.body.removeChild(overlay);
                    }
                    resolve(result);
                }, 150);
            };

            if (type === 'confirm' || type === 'prompt') {
                const cancelBtn = document.createElement('button');
                cancelBtn.className = 'btn btn--outline btn--sm';
                cancelBtn.innerText = 'Cancel';
                cancelBtn.onclick = () => closeDialog(type === 'prompt' ? null : false);
                btnContainer.appendChild(cancelBtn);
            }

            const confirmBtn = document.createElement('button');
            confirmBtn.className = 'btn btn--primary btn--sm';
            confirmBtn.innerText = 'OK';
            confirmBtn.onclick = () => {
                if (type === 'prompt') {
                    closeDialog(inputField.value);
                } else if (type === 'confirm') {
                    closeDialog(true);
                } else {
                    closeDialog(true); // alert
                }
            };
            btnContainer.appendChild(confirmBtn);

            card.appendChild(btnContainer);
            overlay.appendChild(card);
            document.body.appendChild(overlay);

            // Trigger animation
            requestAnimationFrame(() => {
                overlay.style.opacity = '1';
                card.style.transform = 'translateY(0)';
                if (inputField) {
                    inputField.focus();
                    inputField.select();
                } else {
                    confirmBtn.focus();
                }
            });
            
            // Enter key support for prompt
            if (inputField) {
                inputField.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter') {
                        confirmBtn.click();
                    }
                });
            }
        });
    }

    return {
        alert: async function(message, title = 'LabDrop') {
            return await createDialogDOM(title, message, 'alert');
        },
        confirm: async function(message, title = 'Confirm') {
            return await createDialogDOM(title, message, 'confirm');
        },
        prompt: async function(message, defaultValue = '', title = 'Input Required') {
            return await createDialogDOM(title, message, 'prompt', defaultValue);
        }
    };
})();

// --- Real Visitor Analytics Beacon ---
(function() {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
    // Ignore headless or automated testing environments (Selenium, Puppeteer, bots, etc.)
    if (navigator.webdriver) return;
    // Ignore prerender/hidden states
    if (document.visibilityState === 'prerender') return;

    setTimeout(function() {
        try {
            if (sessionStorage.getItem('labdrop_v2_logged')) return;

            var visitorId = localStorage.getItem('labdrop_v2_id');
            if (!visitorId) {
                visitorId = 'v2_' + Math.random().toString(36).substring(2, 10) + Date.now().toString(36);
                localStorage.setItem('labdrop_v2_id', visitorId);
            }

            sessionStorage.setItem('labdrop_v2_logged', '1');

            fetch('/api/analytics/visit', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ deviceId: visitorId })
            }).catch(function() {});
        } catch (e) {}
    }, 1200);
})();

// --- Dynamic Footer Links (.env Support) ---
(function() {
    function applySiteConfig(cfg) {
        if (!cfg) return;
        if (cfg.contactEmail) {
            document.querySelectorAll('.footer-email-link').forEach(function(el) {
                el.href = 'mailto:' + cfg.contactEmail.trim();
            });
        }
        if (cfg.portfolioUrl && cfg.portfolioUrl.trim()) {
            var url = cfg.portfolioUrl.trim();
            if (!/^https?:\/\//i.test(url) && !url.startsWith('/')) {
                url = 'https://' + url;
            }
            document.querySelectorAll('.footer-portfolio-link').forEach(function(el) {
                el.href = url;
                el.style.display = 'inline-flex';
            });
        } else {
            document.querySelectorAll('.footer-portfolio-link').forEach(function(el) {
                el.style.display = 'none';
            });
        }
    }

    function initFooterConfig() {
        if (window.LABDROP_CONFIG) {
            applySiteConfig(window.LABDROP_CONFIG);
        } else {
            fetch('/api/config')
                .then(function(res) { return res.ok ? res.json() : null; })
                .then(function(cfg) {
                    if (cfg) {
                        window.LABDROP_CONFIG = cfg;
                        applySiteConfig(cfg);
                    }
                })
                .catch(function() {});
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initFooterConfig);
    } else {
        initFooterConfig();
    }
})();

// --- User Profile Dropdown Menu Controller (Global for all pages) ---
(function() {
    function initUserProfileMenu() {
        document.addEventListener('click', function(e) {
            var trigger = e.target.closest('#userMenuTrigger');
            var dropdown = document.getElementById('userProfileDropdown');
            var wrapper = document.getElementById('userMenuWrapper');

            if (trigger) {
                e.preventDefault();
                e.stopPropagation();
                if (dropdown) {
                    var isOpen = dropdown.classList.toggle('open');
                    trigger.classList.toggle('active', isOpen);
                    trigger.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
                }
                return;
            }

            if (dropdown && dropdown.classList.contains('open')) {
                if (!wrapper || !wrapper.contains(e.target)) {
                    dropdown.classList.remove('open');
                    var t = document.getElementById('userMenuTrigger');
                    if (t) {
                        t.classList.remove('active');
                        t.setAttribute('aria-expanded', 'false');
                    }
                }
            }
        });

        document.addEventListener('keydown', function(e) {
            if (e.key === 'Escape') {
                var dropdown = document.getElementById('userProfileDropdown');
                if (dropdown && dropdown.classList.contains('open')) {
                    dropdown.classList.remove('open');
                    var t = document.getElementById('userMenuTrigger');
                    if (t) {
                        t.classList.remove('active');
                        t.setAttribute('aria-expanded', 'false');
                        t.focus();
                    }
                }
            }
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initUserProfileMenu);
    } else {
        initUserProfileMenu();
    }
})();

/* Auto-hide website app download links & promo banners when running inside LabDrop Android APK */
(function() {
    function isRunningInAndroidApp() {
        return Boolean(
            window.AndroidBridge ||
            (window.LABDROP_CONFIG && window.LABDROP_CONFIG.isAndroidApp) ||
            ((window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') && window.location.port === '8080')
        );
    }

    function hideAndroidAppPromos() {
        if (!isRunningInAndroidApp()) return;
        document.querySelectorAll('.nav-get-app-link').forEach(function(el) {
            el.style.setProperty('display', 'none', 'important');
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', hideAndroidAppPromos);
    } else {
        hideAndroidAppPromos();
    }
})();

/* Persistent Auth Session Storage (Survives app restarts via localStorage + Android SharedPreferences) */
window.LabAuthStorage = (function() {
    const TOKEN_KEY = 'labdrop_token';
    const EMAIL_KEY = 'labdrop_user_email';
    const FIRST_LAUNCH_KEY = 'labdrop_first_launch_done';
    const REMEMBER_KEY = 'labdrop_remember_device';

    function isAndroidAppEnv() {
        return Boolean(
            window.AndroidBridge ||
            (window.LABDROP_CONFIG && window.LABDROP_CONFIG.isAndroidApp) ||
            ((window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') && window.location.port === '8080')
        );
    }

    function isRememberedDevice() {
        if (isAndroidAppEnv()) return true;
        try {
            return localStorage.getItem(REMEMBER_KEY) === '1';
        } catch (_) {
            return false;
        }
    }

    function decodeEmailFromToken(token) {
        if (!token || typeof token !== 'string') return '';
        try {
            const parts = token.split('.');
            if (parts.length < 2) return '';
            const payloadB64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
            const padded = payloadB64 + '='.repeat((4 - (payloadB64.length % 4)) % 4);
            const decoded = JSON.parse(atob(padded));
            return (decoded && decoded.email) ? String(decoded.email) : '';
        } catch (_) {
            return '';
        }
    }

    function getToken() {
        let token = '';
        if (isAndroidAppEnv()) {
            try {
                if (window.AndroidBridge && typeof window.AndroidBridge.getAuthToken === 'function') {
                    token = window.AndroidBridge.getAuthToken() || '';
                }
            } catch (_) {}
            if (!token) {
                try { token = localStorage.getItem(TOKEN_KEY) || ''; } catch (_) {}
            }
            if (!token) {
                try { token = sessionStorage.getItem(TOKEN_KEY) || ''; } catch (_) {}
            }
            return token || null;
        }

        // Web browser: keep session per-tab unless user explicitly checked "Don't ask login again on this device"
        try { token = sessionStorage.getItem(TOKEN_KEY) || ''; } catch (_) {}
        if (!token && isRememberedDevice()) {
            try { token = localStorage.getItem(TOKEN_KEY) || ''; } catch (_) {}
            if (token) {
                try { sessionStorage.setItem(TOKEN_KEY, token); } catch (_) {}
            }
        }
        if (!isRememberedDevice()) {
            try {
                if (localStorage.getItem(TOKEN_KEY)) localStorage.removeItem(TOKEN_KEY);
                if (localStorage.getItem(EMAIL_KEY)) localStorage.removeItem(EMAIL_KEY);
            } catch (_) {}
        }
        return token || null;
    }

    function getEmail() {
        let email = '';
        if (isAndroidAppEnv()) {
            try {
                if (window.AndroidBridge && typeof window.AndroidBridge.getAuthEmail === 'function') {
                    email = window.AndroidBridge.getAuthEmail() || '';
                }
            } catch (_) {}
            if (!email) {
                try { email = localStorage.getItem(EMAIL_KEY) || ''; } catch (_) {}
            }
        } else {
            try { email = sessionStorage.getItem(EMAIL_KEY) || ''; } catch (_) {}
            if (!email && isRememberedDevice()) {
                try { email = localStorage.getItem(EMAIL_KEY) || ''; } catch (_) {}
            }
        }
        if (!email) {
            email = decodeEmailFromToken(getToken());
        }
        return email || '';
    }

    function setSession(token, email, rememberDevice) {
        if (!token) return;
        const resolvedEmail = email || decodeEmailFromToken(token) || '';
        const shouldRemember = isAndroidAppEnv()
            ? true
            : (typeof rememberDevice === 'boolean' ? rememberDevice : isRememberedDevice());

        try { sessionStorage.setItem(TOKEN_KEY, token); } catch (_) {}
        if (resolvedEmail) {
            try { sessionStorage.setItem(EMAIL_KEY, resolvedEmail); } catch (_) {}
        }

        if (shouldRemember) {
            try { localStorage.setItem(REMEMBER_KEY, '1'); } catch (_) {}
            try { localStorage.setItem(TOKEN_KEY, token); } catch (_) {}
            if (resolvedEmail) {
                try { localStorage.setItem(EMAIL_KEY, resolvedEmail); } catch (_) {}
            }
        } else {
            try { localStorage.removeItem(REMEMBER_KEY); } catch (_) {}
            try { localStorage.removeItem(TOKEN_KEY); } catch (_) {}
            try { localStorage.removeItem(EMAIL_KEY); } catch (_) {}
        }

        try {
            if (window.AndroidBridge && typeof window.AndroidBridge.saveAuthSession === 'function') {
                window.AndroidBridge.saveAuthSession(token, resolvedEmail);
            }
        } catch (_) {}
        markFirstLaunchDone();
        try {
            window.dispatchEvent(new CustomEvent('labdrop:auth-changed', { detail: { loggedIn: true } }));
        } catch (_) {}
    }

    function clearSession() {
        try { localStorage.removeItem(REMEMBER_KEY); } catch (_) {}
        try { localStorage.removeItem(TOKEN_KEY); } catch (_) {}
        try { localStorage.removeItem(EMAIL_KEY); } catch (_) {}
        try { sessionStorage.removeItem(TOKEN_KEY); } catch (_) {}
        try { sessionStorage.removeItem(EMAIL_KEY); } catch (_) {}
        try {
            if (window.AndroidBridge && typeof window.AndroidBridge.clearAuthSession === 'function') {
                window.AndroidBridge.clearAuthSession();
            }
        } catch (_) {}
        try {
            window.dispatchEvent(new CustomEvent('labdrop:auth-changed', { detail: { loggedIn: false } }));
        } catch (_) {}
    }

    function isFirstLaunchDone() {
        try {
            if (window.AndroidBridge && typeof window.AndroidBridge.isFirstLaunchPromptDone === 'function') {
                if (window.AndroidBridge.isFirstLaunchPromptDone()) return true;
            }
        } catch (_) {}
        try {
            return localStorage.getItem(FIRST_LAUNCH_KEY) === '1';
        } catch (_) {
            return false;
        }
    }

    function markFirstLaunchDone() {
        try { localStorage.setItem(FIRST_LAUNCH_KEY, '1'); } catch (_) {}
        try {
            if (window.AndroidBridge && typeof window.AndroidBridge.markFirstLaunchPromptDone === 'function') {
                window.AndroidBridge.markFirstLaunchPromptDone();
            }
        } catch (_) {}
    }

    return {
        getToken,
        getEmail,
        setSession,
        clearSession,
        isRememberedDevice,
        isFirstLaunchDone,
        markFirstLaunchDone
    };
})();

/* Shared Forgot Password (Brevo Email OTP) Modal Controller */
window.LabForgotPassword = (function() {
    const EYE_SHOW_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
    const EYE_HIDE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>';

    function bindEyeButton(inputEl, btnEl) {
        if (!inputEl || !btnEl) return;
        let visible = false;
        btnEl.addEventListener('click', function() {
            visible = !visible;
            inputEl.setAttribute('type', visible ? 'text' : 'password');
            btnEl.innerHTML = visible ? EYE_HIDE_SVG : EYE_SHOW_SVG;
            btnEl.title = visible ? 'Hide password' : 'Show password';
            btnEl.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
            btnEl.setAttribute('aria-pressed', visible ? 'true' : 'false');
        });
    }

    function open(options = {}) {
        const apiBase = options.apiBase || '';
        const onSuccess = typeof options.onSuccess === 'function' ? options.onSuccess : null;
        const isAndroid = Boolean(
            window.AndroidBridge ||
            (window.LABDROP_CONFIG && window.LABDROP_CONFIG.isAndroidApp) ||
            ((window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') && window.location.port === '8080')
        );

        let step = 'request'; // 'request' | 'verify' | 'reset'
        let targetEmail = String(options.initialEmail || '').trim();
        let resetToken = '';
        let cooldownTimer = null;
        let cooldownSeconds = 0;

        const overlay = document.createElement('div');
        overlay.className = 'modal-overlay active';
        overlay.style.zIndex = '10020';

        const modal = document.createElement('div');
        modal.className = 'modal';
        modal.style.maxWidth = '400px';

        const header = document.createElement('div');
        header.className = 'modal__header';
        const titleEl = document.createElement('div');
        titleEl.className = 'modal__title';
        titleEl.textContent = 'Reset Password';
        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'modal__close';
        closeBtn.setAttribute('aria-label', 'Close password reset');
        closeBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
        header.appendChild(titleEl);
        header.appendChild(closeBtn);

        const bodyWrap = document.createElement('div');
        modal.appendChild(header);
        modal.appendChild(bodyWrap);
        overlay.appendChild(modal);
        document.body.appendChild(overlay);

        function cleanup() {
            if (cooldownTimer) {
                clearInterval(cooldownTimer);
                cooldownTimer = null;
            }
            document.removeEventListener('keydown', onKeyDown);
            if (document.body.contains(overlay)) {
                document.body.removeChild(overlay);
            }
        }

        function onKeyDown(e) {
            if (e.key === 'Escape') cleanup();
        }
        document.addEventListener('keydown', onKeyDown);
        closeBtn.addEventListener('click', cleanup);
        overlay.addEventListener('click', function(e) {
            if (e.target === overlay) cleanup();
        });

        function formatNetError(err, fallbackMsg) {
            if (isAndroid && (!err || err.name === 'TypeError')) {
                return 'Could not connect to labdrop.online. Please check your internet connection.';
            }
            return (err && err.message) ? err.message : fallbackMsg;
        }

        function startCooldown(seconds, btnEl) {
            if (cooldownTimer) clearInterval(cooldownTimer);
            cooldownSeconds = Math.max(0, Number(seconds) || 0);
            function syncLabel() {
                if (!btnEl) return;
                if (cooldownSeconds > 0) {
                    btnEl.disabled = true;
                    btnEl.textContent = 'Resend OTP (' + cooldownSeconds + 's)';
                } else {
                    btnEl.disabled = false;
                    btnEl.textContent = 'Resend OTP';
                }
            }
            syncLabel();
            if (cooldownSeconds <= 0) return;
            cooldownTimer = setInterval(function() {
                cooldownSeconds--;
                syncLabel();
                if (cooldownSeconds <= 0) {
                    clearInterval(cooldownTimer);
                    cooldownTimer = null;
                }
            }, 1000);
        }

        function makeErrorBox() {
            const box = document.createElement('div');
            box.style.cssText = 'color: var(--color-danger, #dc2626); font-size: 0.82rem; font-weight: 600; margin-bottom: 12px; display: none; line-height: 1.4;';
            return box;
        }

        function renderStep() {
            bodyWrap.innerHTML = '';

            if (step === 'request') {
                titleEl.textContent = 'Forgot Password';
                const subtitle = document.createElement('p');
                subtitle.style.cssText = 'margin: -4px 0 14px 0; font-size: 0.85rem; line-height: 1.45; color: var(--color-text-secondary);';
                subtitle.textContent = 'Enter your registered email address and we will send a 6-digit verification code.';

                const form = document.createElement('form');
                const group = document.createElement('div');
                group.className = 'form-group';
                const label = document.createElement('label');
                label.className = 'form-label';
                label.textContent = 'Registered Email';
                const emailInput = document.createElement('input');
                emailInput.type = 'email';
                emailInput.className = 'form-input';
                emailInput.required = true;
                emailInput.autocomplete = 'email';
                emailInput.placeholder = 'you@college.edu';
                emailInput.value = targetEmail;
                group.appendChild(label);
                group.appendChild(emailInput);

                const errBox = makeErrorBox();
                const submitBtn = document.createElement('button');
                submitBtn.type = 'submit';
                submitBtn.className = 'btn btn--primary btn--block';
                submitBtn.textContent = 'Send OTP';

                form.appendChild(group);
                form.appendChild(errBox);
                form.appendChild(submitBtn);
                bodyWrap.appendChild(subtitle);
                bodyWrap.appendChild(form);

                requestAnimationFrame(() => emailInput.focus());

                form.addEventListener('submit', async function(e) {
                    e.preventDefault();
                    const email = emailInput.value.trim();
                    if (!email) return;
                    errBox.style.display = 'none';
                    submitBtn.disabled = true;
                    submitBtn.textContent = 'Sending OTP…';
                    try {
                        const res = await fetch(`${apiBase}/api/forgot-password/request-otp`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ email })
                        });
                        const data = await res.json().catch(() => ({}));
                        if (res.ok && data.success) {
                            targetEmail = email;
                            step = 'verify';
                            cooldownSeconds = data.cooldownSeconds || 60;
                            renderStep();
                            return;
                        }
                        if (res.status === 429 && data.retryAfterSeconds) {
                            targetEmail = email;
                            step = 'verify';
                            cooldownSeconds = data.retryAfterSeconds;
                            renderStep();
                            return;
                        }
                        errBox.textContent = data.error || 'Could not send verification code.';
                        errBox.style.display = 'block';
                    } catch (err) {
                        errBox.textContent = formatNetError(err, 'Network error while sending OTP.');
                        errBox.style.display = 'block';
                    } finally {
                        if (submitBtn.isConnected) {
                            submitBtn.disabled = false;
                            submitBtn.textContent = 'Send OTP';
                        }
                    }
                });
                return;
            }

            if (step === 'verify') {
                titleEl.textContent = 'Enter Verification Code';
                const subtitle = document.createElement('p');
                subtitle.style.cssText = 'margin: -4px 0 14px 0; font-size: 0.85rem; line-height: 1.45; color: var(--color-text-secondary);';
                subtitle.textContent = 'Enter the 6-digit OTP sent to ' + targetEmail + ' (valid for 10 min; check Spam if not visible).';

                const form = document.createElement('form');
                const group = document.createElement('div');
                group.className = 'form-group';
                const label = document.createElement('label');
                label.className = 'form-label';
                label.textContent = '6-Digit Code';
                const otpInput = document.createElement('input');
                otpInput.type = 'text';
                otpInput.inputMode = 'numeric';
                otpInput.maxLength = 6;
                otpInput.autocomplete = 'one-time-code';
                otpInput.required = true;
                otpInput.placeholder = '000000';
                otpInput.className = 'form-input fp-otp-input';
                otpInput.addEventListener('input', function() {
                    otpInput.value = otpInput.value.replace(/\D/g, '').slice(0, 6);
                });
                group.appendChild(label);
                group.appendChild(otpInput);

                const errBox = makeErrorBox();
                const verifyBtn = document.createElement('button');
                verifyBtn.type = 'submit';
                verifyBtn.className = 'btn btn--primary btn--block';
                verifyBtn.textContent = 'Verify OTP';

                const actionsRow = document.createElement('div');
                actionsRow.style.cssText = 'display: flex; align-items: center; justify-content: space-between; margin-top: 12px; gap: 8px;';
                const resendBtn = document.createElement('button');
                resendBtn.type = 'button';
                resendBtn.className = 'btn btn--ghost btn--sm';
                resendBtn.style.paddingLeft = '0';
                resendBtn.textContent = 'Resend OTP';

                const changeEmailBtn = document.createElement('button');
                changeEmailBtn.type = 'button';
                changeEmailBtn.className = 'auth-forgot-link';
                changeEmailBtn.textContent = 'Change email';

                actionsRow.appendChild(resendBtn);
                actionsRow.appendChild(changeEmailBtn);

                form.appendChild(group);
                form.appendChild(errBox);
                form.appendChild(verifyBtn);
                bodyWrap.appendChild(subtitle);
                bodyWrap.appendChild(form);
                bodyWrap.appendChild(actionsRow);

                startCooldown(cooldownSeconds || 60, resendBtn);
                requestAnimationFrame(() => otpInput.focus());

                changeEmailBtn.addEventListener('click', function() {
                    if (cooldownTimer) {
                        clearInterval(cooldownTimer);
                        cooldownTimer = null;
                    }
                    step = 'request';
                    renderStep();
                });

                resendBtn.addEventListener('click', async function() {
                    errBox.style.display = 'none';
                    resendBtn.disabled = true;
                    resendBtn.textContent = 'Sending…';
                    try {
                        const res = await fetch(`${apiBase}/api/forgot-password/request-otp`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ email: targetEmail })
                        });
                        const data = await res.json().catch(() => ({}));
                        if (res.ok && data.success) {
                            startCooldown(data.cooldownSeconds || 60, resendBtn);
                        } else if (res.status === 429 && data.retryAfterSeconds) {
                            errBox.textContent = data.error || 'Please wait before resending.';
                            errBox.style.display = 'block';
                            startCooldown(data.retryAfterSeconds, resendBtn);
                        } else {
                            errBox.textContent = data.error || 'Could not resend code.';
                            errBox.style.display = 'block';
                            resendBtn.disabled = false;
                            resendBtn.textContent = 'Resend OTP';
                        }
                    } catch (err) {
                        errBox.textContent = formatNetError(err, 'Network error while resending code.');
                        errBox.style.display = 'block';
                        resendBtn.disabled = false;
                        resendBtn.textContent = 'Resend OTP';
                    }
                });

                form.addEventListener('submit', async function(e) {
                    e.preventDefault();
                    const otp = otpInput.value.trim();
                    if (!/^\d{6}$/.test(otp)) {
                        errBox.textContent = 'Please enter the 6-digit verification code.';
                        errBox.style.display = 'block';
                        return;
                    }
                    errBox.style.display = 'none';
                    verifyBtn.disabled = true;
                    verifyBtn.textContent = 'Verifying…';
                    try {
                        const res = await fetch(`${apiBase}/api/forgot-password/verify-otp`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ email: targetEmail, otp })
                        });
                        const data = await res.json().catch(() => ({}));
                        if (res.ok && data.resetToken) {
                            if (cooldownTimer) {
                                clearInterval(cooldownTimer);
                                cooldownTimer = null;
                            }
                            resetToken = data.resetToken;
                            step = 'reset';
                            renderStep();
                            return;
                        }
                        errBox.textContent = data.error || 'Incorrect or expired verification code.';
                        errBox.style.display = 'block';
                    } catch (err) {
                        errBox.textContent = formatNetError(err, 'Network error while verifying code.');
                        errBox.style.display = 'block';
                    } finally {
                        if (verifyBtn.isConnected) {
                            verifyBtn.disabled = false;
                            verifyBtn.textContent = 'Verify OTP';
                        }
                    }
                });
                return;
            }

            if (step === 'reset') {
                titleEl.textContent = 'Set New Password';
                const subtitle = document.createElement('p');
                subtitle.style.cssText = 'margin: -4px 0 14px 0; font-size: 0.85rem; line-height: 1.45; color: var(--color-text-secondary);';
                subtitle.textContent = 'Choose a new password (at least 6 characters) for ' + targetEmail + '.';

                const form = document.createElement('form');

                function makePasswordField(labelText, autoCompleteMode) {
                    const grp = document.createElement('div');
                    grp.className = 'form-group';
                    const lbl = document.createElement('label');
                    lbl.className = 'form-label';
                    lbl.textContent = labelText;
                    const wrap = document.createElement('div');
                    wrap.style.position = 'relative';
                    const inp = document.createElement('input');
                    inp.type = 'password';
                    inp.className = 'form-input';
                    inp.required = true;
                    inp.minLength = 6;
                    inp.placeholder = 'Min. 6 characters';
                    inp.autocomplete = autoCompleteMode;
                    inp.style.paddingRight = '2.6rem';
                    const eyeBtn = document.createElement('button');
                    eyeBtn.type = 'button';
                    eyeBtn.className = 'password-toggle-btn';
                    eyeBtn.title = 'Show password';
                    eyeBtn.setAttribute('aria-label', 'Show password');
                    eyeBtn.setAttribute('aria-pressed', 'false');
                    eyeBtn.innerHTML = EYE_SHOW_SVG;
                    bindEyeButton(inp, eyeBtn);
                    wrap.appendChild(inp);
                    wrap.appendChild(eyeBtn);
                    grp.appendChild(lbl);
                    grp.appendChild(wrap);
                    return { grp, inp };
                }

                const pass1 = makePasswordField('New Password', 'new-password');
                const pass2 = makePasswordField('Confirm Password', 'new-password');
                const errBox = makeErrorBox();
                const saveBtn = document.createElement('button');
                saveBtn.type = 'submit';
                saveBtn.className = 'btn btn--primary btn--block';
                saveBtn.textContent = 'Reset Password & Login';

                form.appendChild(pass1.grp);
                form.appendChild(pass2.grp);
                form.appendChild(errBox);
                form.appendChild(saveBtn);
                bodyWrap.appendChild(subtitle);
                bodyWrap.appendChild(form);

                requestAnimationFrame(() => pass1.inp.focus());

                form.addEventListener('submit', async function(e) {
                    e.preventDefault();
                    const p1 = pass1.inp.value;
                    const p2 = pass2.inp.value;
                    if (!p1 || p1.length < 6) {
                        errBox.textContent = 'Password must be at least 6 characters long.';
                        errBox.style.display = 'block';
                        return;
                    }
                    if (p1 !== p2) {
                        errBox.textContent = 'Passwords do not match.';
                        errBox.style.display = 'block';
                        return;
                    }
                    errBox.style.display = 'none';
                    saveBtn.disabled = true;
                    saveBtn.textContent = 'Updating Password…';
                    try {
                        const res = await fetch(`${apiBase}/api/forgot-password/reset`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                email: targetEmail,
                                resetToken,
                                newPassword: p1
                            })
                        });
                        const data = await res.json().catch(() => ({}));
                        if (res.ok && data.token) {
                            cleanup();
                            if (onSuccess) onSuccess(data);
                            return;
                        }
                        errBox.textContent = data.error || 'Could not reset password.';
                        errBox.style.display = 'block';
                    } catch (err) {
                        errBox.textContent = formatNetError(err, 'Network error while updating password.');
                        errBox.style.display = 'block';
                    } finally {
                        if (saveBtn.isConnected) {
                            saveBtn.disabled = false;
                            saveBtn.textContent = 'Reset Password & Login';
                        }
                    }
                });
            }
        }

        renderStep();
    }

    return { open };
})();

/* Cross-Platform Lab Hub Resource Notification Manager (Website + Web Push + Android Bridge) */
window.LabNotify = (function() {
    const WATCHED_KEY = 'labdrop_watched_requests';
    const NOTIFIED_IDS_KEY = 'labdrop_notified_hub_ids';
    const DEVICE_KEY = 'labdrop_hub_device';
    let pollTimer = null;
    let isChecking = false;
    let authListenerBound = false;

    function isAndroidApp() {
        return Boolean(
            window.AndroidBridge ||
            (window.LABDROP_CONFIG && window.LABDROP_CONFIG.isAndroidApp) ||
            ((window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') && window.location.port === '8080')
        );
    }

    function resolveApiBase() {
        if (!isAndroidApp()) return '';
        const isLocalApkOrigin = (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') && window.location.port === '8080';
        return (isLocalApkOrigin && window.LABDROP_CONFIG && window.LABDROP_CONFIG.onlineProxyBase) ||
            (window.LABDROP_CONFIG && window.LABDROP_CONFIG.onlineApiBase) ||
            'https://labdrop.online';
    }

    function getDeviceKey() {
        let key = '';
        try { key = localStorage.getItem(DEVICE_KEY) || ''; } catch (_) {}
        if (!key) {
            key = 'hd_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
            try { localStorage.setItem(DEVICE_KEY, key); } catch (_) {}
        }
        return key;
    }

    function getAuthHeaders(extra = {}) {
        const headers = { ...extra, 'X-LabDrop-Device': getDeviceKey() };
        const token = window.LabAuthStorage && typeof window.LabAuthStorage.getToken === 'function'
            ? window.LabAuthStorage.getToken()
            : '';
        if (token) headers.Authorization = `Bearer ${token}`;
        return headers;
    }

    function readJsonArray(storageKey) {
        try {
            const parsed = JSON.parse(localStorage.getItem(storageKey) || '[]');
            return Array.isArray(parsed) ? parsed : [];
        } catch (_) {
            return [];
        }
    }

    function writeJsonArray(storageKey, arr, cap = 60) {
        try {
            localStorage.setItem(storageKey, JSON.stringify((arr || []).slice(0, cap)));
        } catch (_) {}
    }

    function getWatchedRequests() {
        return readJsonArray(WATCHED_KEY);
    }

    function syncAndroidWatchConfig() {
        try {
            if (window.AndroidBridge && typeof window.AndroidBridge.syncHubWatchConfig === 'function') {
                window.AndroidBridge.syncHubWatchConfig(getDeviceKey(), getWatchedRequests().length > 0);
            }
        } catch (_) {}
    }

    function markWatched(requestId) {
        if (!requestId) return;
        const clean = String(requestId).trim();
        if (!clean) return;
        const current = getWatchedRequests().filter(id => id !== clean);
        current.unshift(clean);
        writeJsonArray(WATCHED_KEY, current, 60);
        syncAndroidWatchConfig();
    }

    function removeWatched(requestId) {
        if (!requestId) return;
        const clean = String(requestId).trim();
        const next = getWatchedRequests().filter(id => id !== clean);
        writeJsonArray(WATCHED_KEY, next, 60);
        syncAndroidWatchConfig();
    }

    function urlBase64ToUint8Array(base64String) {
        const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
        const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
        const rawData = atob(base64);
        const outputArray = new Uint8Array(rawData.length);
        for (let i = 0; i < rawData.length; ++i) {
            outputArray[i] = rawData.charCodeAt(i);
        }
        return outputArray;
    }

    function uint8ArraysEqual(a, b) {
        if (!a || !b || a.length !== b.length) return false;
        for (let i = 0; i < a.length; i += 1) {
            if (a[i] !== b[i]) return false;
        }
        return true;
    }

    let lastPushResult = { ok: false, reason: 'uninitialized', errorMessage: '' };
    let swListenerBound = false;

    async function ensureServiceWorkerReady() {
        if (isAndroidApp() || !('serviceWorker' in navigator)) return null;
        const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
        try {
            if (reg && typeof reg.update === 'function') reg.update().catch(() => {});
        } catch (_) {}
        if (reg && reg.active) return reg;
        const readyReg = await Promise.race([
            navigator.serviceWorker.ready,
            new Promise(resolve => setTimeout(() => resolve(reg), 4500))
        ]);
        return readyReg || reg;
    }

    async function subscribeWebPushDetailed() {
        if (isAndroidApp()) {
            return { ok: false, reason: 'android_native', errorMessage: 'Handled by Android native service.' };
        }
        if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
            lastPushResult = { ok: false, reason: 'unsupported', errorMessage: 'Service Worker or PushManager unsupported.' };
            return lastPushResult;
        }
        if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
            lastPushResult = { ok: false, reason: 'permission_not_granted', errorMessage: `Permission is ${Notification.permission}.` };
            return lastPushResult;
        }
        try {
            const activeReg = await ensureServiceWorkerReady();
            if (!activeReg || !activeReg.pushManager) {
                lastPushResult = { ok: false, reason: 'sw_unavailable', errorMessage: 'Service Worker PushManager is unavailable.' };
                return lastPushResult;
            }
            const vapidRes = await fetch(`${resolveApiBase()}/api/hub/push/vapid-public-key`);
            if (!vapidRes.ok) {
                lastPushResult = { ok: false, reason: 'vapid_fetch_failed', errorMessage: `HTTP ${vapidRes.status}` };
                return lastPushResult;
            }
            const vapid = await vapidRes.json();
            if (!vapid || !vapid.enabled || !vapid.publicKey) {
                lastPushResult = { ok: false, reason: 'vapid_disabled', errorMessage: 'Server Web Push keys are not enabled.' };
                return lastPushResult;
            }

            const expectedKeyBytes = urlBase64ToUint8Array(vapid.publicKey);
            let sub = await activeReg.pushManager.getSubscription();
            if (sub) {
                const existingKeyBuf = sub.options && sub.options.applicationServerKey;
                const matchesVapid = existingKeyBuf && uint8ArraysEqual(new Uint8Array(existingKeyBuf), expectedKeyBytes);
                if (!matchesVapid) {
                    try { await sub.unsubscribe(); } catch (_) {}
                    sub = null;
                }
            }
            if (!sub) {
                sub = await activeReg.pushManager.subscribe({
                    userVisibleOnly: true,
                    applicationServerKey: expectedKeyBytes
                });
            }
            if (!sub) {
                lastPushResult = { ok: false, reason: 'subscribe_empty', errorMessage: 'Browser returned an empty push subscription.' };
                return lastPushResult;
            }

            const saveRes = await fetch(`${resolveApiBase()}/api/hub/push/subscribe`, {
                method: 'POST',
                headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify({ subscription: sub.toJSON ? sub.toJSON() : sub, deviceKey: getDeviceKey() })
            });
            if (!saveRes.ok) {
                lastPushResult = { ok: false, reason: 'server_save_failed', errorMessage: `Server returned HTTP ${saveRes.status}` };
                return lastPushResult;
            }
            lastPushResult = { ok: true, reason: 'subscribed', errorMessage: '', endpoint: sub.endpoint };
            return lastPushResult;
        } catch (err) {
            const msg = (err && err.message) ? String(err.message) : 'Push subscription failed';
            const name = (err && err.name) ? String(err.name) : '';
            const isBlockedPushSvc = name === 'AbortError' || /push service|registration failed/i.test(msg);
            const reason = name === 'NotAllowedError'
                ? 'permission_denied'
                : (isBlockedPushSvc ? 'push_service_blocked' : 'subscribe_error');
            lastPushResult = { ok: false, reason, errorMessage: msg };
            return lastPushResult;
        }
    }

    async function subscribeWebPush() {
        const res = await subscribeWebPushDetailed();
        return Boolean(res && res.ok);
    }

    async function requestPermissionAndSubscribe() {
        // Native Android APK permission check + prompt
        if (window.AndroidBridge && typeof window.AndroidBridge.requestNotificationPermission === 'function') {
            try {
                const alreadyGranted = typeof window.AndroidBridge.hasNotificationPermission === 'function'
                    ? Boolean(window.AndroidBridge.hasNotificationPermission())
                    : false;
                if (alreadyGranted) {
                    syncAndroidWatchConfig();
                    return { platform: 'android', permission: 'granted', pushSubscribed: true };
                }
                const grantedNow = Boolean(window.AndroidBridge.requestNotificationPermission());
                syncAndroidWatchConfig();
                return { platform: 'android', permission: grantedNow ? 'granted' : 'prompted', pushSubscribed: grantedNow };
            } catch (_) {
                return { platform: 'android', permission: 'prompted', pushSubscribed: false };
            }
        }

        // Website browser Notification API permission + Web Push subscription
        if (typeof Notification === 'undefined') {
            return { platform: 'web', permission: 'unsupported', pushSubscribed: false, pushReason: 'unsupported' };
        }

        let permission = Notification.permission;
        if (permission === 'default') {
            try {
                permission = await Notification.requestPermission();
            } catch (_) {
                permission = Notification.permission || 'default';
            }
        }

        let pushResult = { ok: false, reason: permission === 'denied' ? 'permission_denied' : 'not_granted', errorMessage: '' };
        if (permission === 'granted') {
            pushResult = await subscribeWebPushDetailed();
        }
        return {
            platform: 'web',
            permission,
            pushSubscribed: Boolean(pushResult && pushResult.ok),
            pushReason: pushResult ? pushResult.reason : '',
            pushError: pushResult ? (pushResult.errorMessage || '') : '',
            isPushServiceBlocked: Boolean(pushResult && pushResult.reason === 'push_service_blocked')
        };
    }

    function showInPageNotificationBanner(notif) {
        if (!document.body) return;
        let stack = document.getElementById('labHubNotifStack');
        if (!stack) {
            stack = document.createElement('div');
            stack.id = 'labHubNotifStack';
            stack.style.cssText = 'position:fixed;bottom:18px;right:18px;z-index:999990;display:flex;flex-direction:column;gap:10px;max-width:340px;width:calc(100vw - 32px);pointer-events:none;';
            document.body.appendChild(stack);
        }

        const card = document.createElement('div');
        card.className = 'lab-hub-notif-banner';
        card.style.cssText = 'pointer-events:auto;background:#FFFDF8;border:1.5px solid #D97706;border-left:5px solid #10B981;border-radius:12px;padding:12px 14px;box-shadow:0 12px 28px rgba(17,24,39,0.18);display:flex;flex-direction:column;gap:6px;font-family:inherit;';

        const topRow = document.createElement('div');
        topRow.style.cssText = 'display:flex;align-items:flex-start;justify-content:space-between;gap:8px;';

        const titleWrap = document.createElement('div');
        titleWrap.style.cssText = 'display:flex;align-items:center;gap:6px;min-width:0;';

        const bellWrap = document.createElement('span');
        bellWrap.style.cssText = 'display:inline-flex;color:#D97706;flex-shrink:0;';
        bellWrap.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>';

        const titleEl = document.createElement('strong');
        titleEl.style.cssText = 'font-size:0.88rem;color:#111827;line-height:1.3;';
        titleEl.textContent = notif.title || 'Requested Resource Uploaded';

        titleWrap.appendChild(bellWrap);
        titleWrap.appendChild(titleEl);

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.textContent = '×';
        closeBtn.setAttribute('aria-label', 'Dismiss notification');
        closeBtn.style.cssText = 'background:transparent;border:none;color:#6B7280;font-size:1.15rem;line-height:1;cursor:pointer;padding:0 2px;';
        closeBtn.onclick = () => card.remove();

        topRow.appendChild(titleWrap);
        topRow.appendChild(closeBtn);

        const bodyEl = document.createElement('div');
        bodyEl.style.cssText = 'font-size:0.82rem;color:#374151;line-height:1.4;';
        bodyEl.textContent = notif.message || 'Someone uploaded the lab resource you were waiting for!';

        const actionRow = document.createElement('div');
        actionRow.style.cssText = 'display:flex;align-items:center;justify-content:flex-end;gap:8px;margin-top:2px;';

        const openLink = document.createElement('a');
        openLink.href = notif.url || '/community.html';
        openLink.className = 'btn btn--primary btn--sm';
        openLink.style.textDecoration = 'none';
        openLink.textContent = /request/.test(notif.kind || '') && notif.kind !== 'request_fulfilled' ? 'View Request →' : 'View Upload →';
        openLink.onclick = () => card.remove();

        actionRow.appendChild(openLink);
        card.appendChild(topRow);
        card.appendChild(bodyEl);
        card.appendChild(actionRow);
        stack.appendChild(card);

        setTimeout(() => { if (card.isConnected) card.remove(); }, 15000);
    }

    async function dispatchSystemNotification(notif) {
        // 1. Native Android Notification if inside Android APK
        if (window.AndroidBridge && typeof window.AndroidBridge.showHubNotification === 'function') {
            try {
                window.AndroidBridge.showHubNotification(
                    notif.title || 'LabDrop Hub: Resource Uploaded',
                    notif.message || 'Someone uploaded a requested lab resource!',
                    notif.url || '/community.html'
                );
            } catch (_) {}
        } else if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && !notif._suppressOsPopup) {
            // 2. Website Browser / Service Worker OS Notification
            const title = notif.title || 'LabDrop Hub: Resource Uploaded';
            const opts = {
                body: notif.message || 'Someone uploaded a requested lab resource!',
                icon: '/labdroplogo.png',
                badge: '/labdroplogo.png',
                tag: notif.requestId ? `labdrop-req-${notif.requestId}` : `labdrop-hub-${notif.id}`,
                renotify: true,
                data: { url: notif.url || '/community.html' }
            };
            let shownViaSw = false;
            try {
                if ('serviceWorker' in navigator) {
                    const reg = await navigator.serviceWorker.getRegistration('/') || await navigator.serviceWorker.getRegistration();
                    if (reg && typeof reg.showNotification === 'function') {
                        await reg.showNotification(title, opts);
                        shownViaSw = true;
                    }
                }
            } catch (_) {}
            if (!shownViaSw) {
                try {
                    const n = new Notification(title, opts);
                    n.onclick = () => {
                        window.focus();
                        if (notif.url) window.location.href = notif.url;
                        n.close();
                    };
                } catch (_) {}
            }
        }

        // 3. Visible in-page toast/card + DOM event
        showInPageNotificationBanner(notif);
        try {
            window.dispatchEvent(new CustomEvent('labdrop:hub-notification', { detail: notif }));
        } catch (_) {}
    }

    function markIdsAckedLocally(notif) {
        if (!notif) return;
        const seenIds = new Set(readJsonArray(NOTIFIED_IDS_KEY));
        const ackIds = [];
        if (notif.id) {
            seenIds.add(notif.id);
            ackIds.push(notif.id);
        }
        if (Array.isArray(notif.ackIds)) {
            notif.ackIds.forEach(aid => {
                if (aid) {
                    seenIds.add(aid);
                    if (!ackIds.includes(aid)) ackIds.push(aid);
                }
            });
        }
        writeJsonArray(NOTIFIED_IDS_KEY, Array.from(seenIds).slice(-120), 120);
        if (notif.requestId) removeWatched(notif.requestId);
        if (ackIds.length > 0) {
            fetch(`${resolveApiBase()}/api/hub/notifications/ack`, {
                method: 'POST',
                headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify({ ids: ackIds, deviceKey: getDeviceKey() })
            }).catch(() => {});
        }
    }

    async function checkNotifications(opts = {}) {
        if (isChecking) return [];
        const hasToken = Boolean(window.LabAuthStorage && window.LabAuthStorage.getToken && window.LabAuthStorage.getToken());
        const watched = getWatchedRequests();
        if (!opts.force && !hasToken && watched.length === 0) return [];

        isChecking = true;
        try {
            const devKey = getDeviceKey();
            const res = await fetch(`${resolveApiBase()}/api/hub/notifications?unreadOnly=1&deviceKey=${encodeURIComponent(devKey)}`, {
                headers: getAuthHeaders()
            });
            if (!res.ok) return [];
            const data = await res.json();
            const list = Array.isArray(data.notifications) ? data.notifications : [];
            if (list.length === 0) return [];

            const seenIds = new Set(readJsonArray(NOTIFIED_IDS_KEY));
            const fresh = list.filter(n => n && n.id && !seenIds.has(n.id));
            if (fresh.length === 0) return [];

            const ackIds = [];
            fresh.forEach(n => {
                seenIds.add(n.id);
                if (Array.isArray(n.ackIds)) ackIds.push(...n.ackIds);
                else ackIds.push(n.id);
                if (n.requestId) removeWatched(n.requestId);
            });
            writeJsonArray(NOTIFIED_IDS_KEY, Array.from(seenIds).slice(-120), 120);

            fetch(`${resolveApiBase()}/api/hub/notifications/ack`, {
                method: 'POST',
                headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify({ ids: ackIds, deviceKey: devKey })
            }).catch(() => {});

            for (const notif of fresh) {
                await dispatchSystemNotification(notif);
            }
            return fresh;
        } catch (_) {
            return [];
        } finally {
            isChecking = false;
        }
    }

    async function getPushStatus() {
        if (isAndroidApp()) {
            let hasNativePerm = false;
            try {
                if (window.AndroidBridge && typeof window.AndroidBridge.hasNotificationPermission === 'function') {
                    hasNativePerm = Boolean(window.AndroidBridge.hasNotificationPermission());
                }
            } catch (_) {}
            const hasToken = Boolean(window.LabAuthStorage && window.LabAuthStorage.getToken && window.LabAuthStorage.getToken());
            const watchedCount = getWatchedRequests().length;
            return {
                platform: 'android',
                permission: hasNativePerm ? 'granted' : 'prompt',
                swActive: true,
                localSubscribed: hasNativePerm,
                endpointPrefix: 'android-native',
                serverSubscribed: hasNativePerm && (watchedCount > 0 || hasToken),
                serverSubscriptionCount: watchedCount,
                watchedCount,
                hasAuth: hasToken,
                nativeSyncActive: hasNativePerm,
                vapidEnabled: true,
                lastPushResult: {
                    ok: hasNativePerm,
                    reason: hasNativePerm ? 'android_native_active' : 'permission_not_granted',
                    errorMessage: hasNativePerm ? '' : 'Allow Android notification permission for LabDrop.'
                }
            };
        }

        const perm = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
        let localSubscribed = false;
        let swActive = false;
        let endpointPrefix = '';
        if ('serviceWorker' in navigator && 'PushManager' in window) {
            try {
                const reg = await navigator.serviceWorker.getRegistration('/') || await navigator.serviceWorker.getRegistration();
                swActive = Boolean(reg && reg.active);
                if (reg && reg.pushManager) {
                    const sub = await reg.pushManager.getSubscription();
                    if (sub && sub.endpoint) {
                        localSubscribed = true;
                        endpointPrefix = String(sub.endpoint).slice(0, 64);
                    }
                }
            } catch (_) {}
        }
        let serverStatus = { vapidEnabled: false, subscriptionCount: 0, endpoints: [] };
        try {
            const devKey = getDeviceKey();
            const res = await fetch(`${resolveApiBase()}/api/hub/push/status?deviceKey=${encodeURIComponent(devKey)}`, {
                headers: getAuthHeaders()
            });
            if (res.ok) {
                serverStatus = await res.json();
            }
        } catch (_) {}
        return {
            platform: 'web',
            permission: perm,
            swActive,
            localSubscribed,
            endpointPrefix,
            serverSubscribed: Boolean(serverStatus && serverStatus.subscriptionCount > 0),
            serverSubscriptionCount: Number(serverStatus && serverStatus.subscriptionCount || 0),
            vapidEnabled: Boolean(serverStatus && serverStatus.vapidEnabled),
            lastPushResult
        };
    }

    async function sendTestPush(delayMs = 0) {
        if (isAndroidApp()) {
            const hasPerm = Boolean(window.AndroidBridge && window.AndroidBridge.hasNotificationPermission && window.AndroidBridge.hasNotificationPermission());
            if (!hasPerm) {
                if (window.AndroidBridge && typeof window.AndroidBridge.requestNotificationPermission === 'function') {
                    window.AndroidBridge.requestNotificationPermission();
                }
                return {
                    success: false,
                    platform: 'android',
                    error: 'Allow Android notification permission first, then tap Test Background Alert again.'
                };
            }
            syncAndroidWatchConfig();
            const safeDelay = Number(delayMs) || 5000;
            if (window.AndroidBridge && typeof window.AndroidBridge.scheduleTestNotification === 'function') {
                const scheduled = Boolean(window.AndroidBridge.scheduleTestNotification(safeDelay));
                return {
                    success: scheduled,
                    scheduled,
                    delayMs: safeDelay,
                    platform: 'android',
                    error: scheduled ? '' : 'Could not schedule Android test notification.'
                };
            }
            if (window.AndroidBridge && typeof window.AndroidBridge.showHubNotification === 'function') {
                setTimeout(() => {
                    window.AndroidBridge.showHubNotification(
                        'LabDrop Background Alert Works!',
                        'Native Android alerts will arrive when requested labs are uploaded!',
                        '/community.html'
                    );
                }, safeDelay);
                return { success: true, scheduled: true, delayMs: safeDelay, platform: 'android' };
            }
            return { success: false, platform: 'android', error: 'Android notification bridge unavailable.' };
        }

        const subRes = await subscribeWebPushDetailed();
        if (!subRes || !subRes.ok) {
            return {
                success: false,
                error: (subRes && subRes.errorMessage) || 'Web Push subscription is not active in this browser.',
                reason: subRes ? subRes.reason : 'not_subscribed',
                isPushServiceBlocked: Boolean(subRes && subRes.reason === 'push_service_blocked')
            };
        }
        const res = await fetch(`${resolveApiBase()}/api/hub/push/test`, {
            method: 'POST',
            headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ delayMs: Number(delayMs) || 0, deviceKey: getDeviceKey() })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            return { success: false, error: data.error || `HTTP ${res.status}`, ...data };
        }
        return data;
    }

    function initWatcher() {
        syncAndroidWatchConfig();
        if (!authListenerBound) {
            authListenerBound = true;
            window.addEventListener('labdrop:auth-changed', (ev) => {
                syncAndroidWatchConfig();
                if (!isAndroidApp() && ev && ev.detail && ev.detail.loggedIn && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                    subscribeWebPushDetailed();
                }
            });
        }
        if (!isAndroidApp() && 'serviceWorker' in navigator) {
            ensureServiceWorkerReady().catch(() => {});
            if (!swListenerBound) {
                swListenerBound = true;
                navigator.serviceWorker.addEventListener('message', (event) => {
                    if (event.data && event.data.type === 'LABDROP_PUSH_RECEIVED' && event.data.notification) {
                        const n = event.data.notification;
                        markIdsAckedLocally(n);
                        if (document.visibilityState === 'visible' && !n.isTest) {
                            showInPageNotificationBanner(n);
                            try {
                                window.dispatchEvent(new CustomEvent('labdrop:hub-notification', { detail: n }));
                            } catch (_) {}
                        }
                    }
                });
            }
            if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                subscribeWebPushDetailed();
            }
        }
        setTimeout(() => checkNotifications(), 900);
        if (!pollTimer) {
            pollTimer = setInterval(() => {
                if (document.visibilityState === 'visible') checkNotifications();
            }, 12000);
        }
        window.addEventListener('focus', () => checkNotifications());
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') checkNotifications();
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initWatcher);
    } else {
        initWatcher();
    }

    return {
        markWatched,
        removeWatched,
        getWatchedRequests,
        requestPermissionAndSubscribe,
        subscribeWebPush,
        subscribeWebPushDetailed,
        checkNotifications,
        getPushStatus,
        sendTestPush
    };
})();

// ===== ANDROID IN-APP APK AUTO-UPDATER =====
window.LabAppUpdater = (function() {
    const DISMISS_KEY = 'labdrop_dismissed_apk_update';
    const CACHE_KEY = 'labdrop_app_update_cache';
    const CACHE_TTL_MS = 2 * 60 * 1000;
    const DISMISS_TTL_MS = 24 * 60 * 60 * 1000;
    let latestRelease = null;
    let checkInFlight = false;
    let bannerState = 'idle';
    let drawerHooked = false;
    let focusBound = false;

    function isSelfUpdateDisabled() {
        if (window.AndroidBridge && typeof window.AndroidBridge.isPlayStoreBuild === 'function') {
            try {
                if (window.AndroidBridge.isPlayStoreBuild()) return true;
            } catch (_) {}
        }
        const cfg = window.LABDROP_CONFIG || {};
        if (cfg.isPlayStoreBuild === true || cfg.selfUpdateEnabled === false) return true;
        const inst = getInstalledVersion();
        return Boolean(inst && (inst.isPlayStoreBuild === true || inst.selfUpdateEnabled === false));
    }

    function isAndroidApp() {
        return Boolean(
            window.AndroidBridge ||
            (window.LABDROP_CONFIG && window.LABDROP_CONFIG.isAndroidApp) ||
            ((window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') && window.location.port === '8080')
        );
    }

    function resolveApiBase() {
        if (!isAndroidApp()) return '';
        const isLocalApkOrigin = (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') && window.location.port === '8080';
        return (isLocalApkOrigin && window.LABDROP_CONFIG && window.LABDROP_CONFIG.onlineProxyBase) ||
            (window.LABDROP_CONFIG && window.LABDROP_CONFIG.onlineApiBase) ||
            'https://labdrop.online';
    }

    function getInstalledVersion() {
        if (window.AndroidBridge && typeof window.AndroidBridge.getAppVersionInfo === 'function') {
            try {
                const parsed = JSON.parse(window.AndroidBridge.getAppVersionInfo() || '{}');
                if (parsed && (parsed.versionName || parsed.versionCode)) {
                    return {
                        versionName: String(parsed.versionName || '').trim(),
                        versionCode: Number(parsed.versionCode || 0) || 0,
                        isPlayStoreBuild: parsed.isPlayStoreBuild === true,
                        selfUpdateEnabled: typeof parsed.selfUpdateEnabled === 'boolean' ? parsed.selfUpdateEnabled : true
                    };
                }
            } catch (_) {}
        }
        const cfg = window.LABDROP_CONFIG || {};
        return {
            versionName: String(cfg.appVersion || '').trim(),
            versionCode: Number(cfg.appVersionCode || 0) || 0
        };
    }

    function compareSemver(a, b) {
        const pa = String(a || '').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
        const pb = String(b || '').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
        const len = Math.max(pa.length, pb.length, 3);
        for (let i = 0; i < len; i++) {
            const va = pa[i] || 0;
            const vb = pb[i] || 0;
            if (va > vb) return 1;
            if (va < vb) return -1;
        }
        return 0;
    }

    function isNewerRelease(installed, latest) {
        if (!latest || !latest.available) return false;
        const instCode = Number(installed && installed.versionCode) || 0;
        const srvCode = Number(latest.versionCode) || 0;
        if (instCode > 0 && srvCode > 0) {
            return srvCode > instCode;
        }
        if (installed && installed.versionName && latest.version) {
            return compareSemver(latest.version, installed.versionName) > 0;
        }
        return false;
    }

    function getReleaseTag(info) {
        return `${String((info && info.version) || '').trim()}:${Number(info && info.versionCode) || 0}`;
    }

    function isDismissed(tag) {
        try {
            const saved = JSON.parse(localStorage.getItem(DISMISS_KEY) || 'null');
            return Boolean(saved && saved.tag === tag && Number(saved.until) > Date.now());
        } catch (_) {
            return false;
        }
    }

    function dismissVersion(info) {
        const target = info || latestRelease;
        if (target) {
            try {
                localStorage.setItem(DISMISS_KEY, JSON.stringify({
                    tag: getReleaseTag(target),
                    until: Date.now() + DISMISS_TTL_MS
                }));
            } catch (_) {}
        }
        const el = document.getElementById('labAppUpdateBanner');
        if (el) el.remove();
    }

    function openFallbackPage(info) {
        if (window.AndroidBridge && typeof window.AndroidBridge.openAppDownloadPage === 'function') {
            window.AndroidBridge.openAppDownloadPage();
            return;
        }
        const dlOrigin = (window.LABDROP_CONFIG && window.LABDROP_CONFIG.onlineApiBase) || 'https://labdrop.online';
        const url = (info && info.downloadUrl)
            ? (info.downloadUrl.startsWith('http') ? info.downloadUrl : `${dlOrigin}/app.html`)
            : `${dlOrigin}/app.html`;
        window.open(url, '_blank', 'noopener');
    }

    function setProgressUi(status, percent, message) {
        bannerState = status;
        const banner = document.getElementById('labAppUpdateBanner');
        if (!banner) return;
        const barWrap = banner.querySelector('.lab-app-update-progress');
        const barFill = banner.querySelector('.lab-app-update-progress-fill');
        const msgEl = banner.querySelector('.lab-app-update-status');
        const primaryBtn = banner.querySelector('#labAppUpdateInstallBtn');
        const laterBtn = banner.querySelector('#labAppUpdateLaterBtn');

        if (barWrap && barFill) {
            if (status === 'downloading' || status === 'installing' || status === 'permission_needed') {
                barWrap.style.display = 'block';
                const pct = Math.max(4, Math.min(100, Number(percent) || 0));
                barFill.style.width = `${pct}%`;
            } else if (status === 'error') {
                barWrap.style.display = 'none';
            }
        }
        if (msgEl && message) {
            msgEl.textContent = message;
            msgEl.style.display = 'block';
        }
        if (primaryBtn) {
            if (status === 'downloading') {
                primaryBtn.disabled = true;
                primaryBtn.textContent = percent > 0 ? `Downloading ${percent}%` : 'Downloading...';
            } else if (status === 'installing') {
                primaryBtn.disabled = true;
                primaryBtn.textContent = 'Opening Installer...';
                setTimeout(() => {
                    const b = document.getElementById('labAppUpdateBanner');
                    if (b && bannerState === 'installing') b.remove();
                }, 9000);
            } else if (status === 'permission_needed' || status === 'permission_denied') {
                primaryBtn.disabled = false;
                primaryBtn.textContent = 'Allow & Install';
            } else if (status === 'error') {
                primaryBtn.disabled = false;
                primaryBtn.textContent = 'Retry Update';
            }
        }
        if (laterBtn) {
            laterBtn.disabled = (status === 'downloading');
        }
    }

    window.__onAndroidAppUpdateState = function(status, percent, message) {
        setProgressUi(status, percent, message);
    };

    function renderUpdateBanner(info) {
        if (!isAndroidApp() || !info) return;
        if (document.getElementById('labAppUpdateBanner')) return;
        document.documentElement.classList.add('is-android-app');

        const sizeMb = info.sizeBytes ? `${(Number(info.sizeBytes) / (1024 * 1024)).toFixed(1)} MB` : '';
        const verLabel = info.version ? `v${info.version}` : 'New Build';

        const banner = document.createElement('div');
        banner.id = 'labAppUpdateBanner';
        banner.className = 'lab-app-update-banner app-only-prompt';
        banner.setAttribute('role', 'region');
        banner.setAttribute('aria-label', 'LabDrop App Update Available');

        banner.innerHTML = `
          <div class="lab-app-update-top">
            <div class="lab-app-update-title-wrap">
              <span class="lab-app-update-icon" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
              </span>
              <span class="lab-app-update-title">App Update Available</span>
              <span class="lab-app-update-pill">${verLabel}${sizeMb ? ` &bull; ${sizeMb}` : ''}</span>
            </div>
            <button type="button" class="lab-app-update-close" id="labAppUpdateCloseBtn" aria-label="Dismiss update banner">&times;</button>
          </div>
          <p class="lab-app-update-notes"></p>
          <div class="lab-app-update-progress" style="display:none;"><div class="lab-app-update-progress-fill"></div></div>
          <div class="lab-app-update-status" style="display:none;"></div>
          <div class="lab-app-update-actions">
            <button type="button" class="btn btn--primary btn--sm" id="labAppUpdateInstallBtn">Update Now</button>
            <button type="button" class="btn btn--outline btn--sm" id="labAppUpdatePageBtn">Open Page</button>
            <button type="button" class="lab-app-update-later" id="labAppUpdateLaterBtn">Later</button>
          </div>
        `;

        const notesEl = banner.querySelector('.lab-app-update-notes');
        if (notesEl) {
            notesEl.textContent = (info.releaseNotes && String(info.releaseNotes).trim()) ||
                'A newer version of LabDrop for Android is ready with latest fixes and features.';
        }

        const closeBtn = banner.querySelector('#labAppUpdateCloseBtn');
        const laterBtn = banner.querySelector('#labAppUpdateLaterBtn');
        const pageBtn = banner.querySelector('#labAppUpdatePageBtn');
        const installBtn = banner.querySelector('#labAppUpdateInstallBtn');

        if (closeBtn) closeBtn.onclick = () => dismissVersion(info);
        if (laterBtn) laterBtn.onclick = () => dismissVersion(info);
        if (pageBtn) pageBtn.onclick = () => openFallbackPage(info);
        if (installBtn) {
            installBtn.onclick = () => {
                if ((bannerState === 'permission_needed' || bannerState === 'permission_denied') &&
                    window.AndroidBridge && typeof window.AndroidBridge.retryPendingAppUpdateInstall === 'function') {
                    window.AndroidBridge.retryPendingAppUpdateInstall();
                    return;
                }
                if (window.AndroidBridge && typeof window.AndroidBridge.startAppUpdateInstall === 'function') {
                    setProgressUi('downloading', 4, 'Starting update download...');
                    window.AndroidBridge.startAppUpdateInstall(info.downloadUrl || '/download/LabDrop.apk', info.sha256 || '');
                } else {
                    openFallbackPage(info);
                }
            };
        }

        document.body.appendChild(banner);
    }

    function hasNativeUpdateDialog() {
        return Boolean(window.AndroidBridge && typeof window.AndroidBridge.checkForAppUpdates === 'function');
    }

    function ensureDrawerUpdateMenuItem(info) {
        if (!isAndroidApp() || isSelfUpdateDisabled() || typeof document.getElementById !== 'function') return;
        const drawerNav = document.getElementById('drawerNav');
        if (!drawerNav) return;

        let item = document.getElementById('labAppCheckUpdateItem');
        const installed = getInstalledVersion();
        const verStr = (installed && installed.versionName) ? `v${installed.versionName}` : '';
        if (!item) {
            item = document.createElement('button');
            item.type = 'button';
            item.id = 'labAppCheckUpdateItem';
            item.className = 'drawer-nav-item lab-app-drawer-update app-only-prompt';
            item.style.cssText = 'width:100%;background:transparent;border:none;text-align:left;cursor:pointer;font-family:inherit;';
            item.innerHTML = `
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
              <span class="lab-app-drawer-update-label">Check App Updates</span>
              <span class="lab-app-drawer-update-pill">${verStr || 'Latest'}</span>
            `;
            item.addEventListener('click', () => {
                const closeBtn = document.getElementById('mobileDrawerCloseBtn');
                if (closeBtn) closeBtn.click();
                if (hasNativeUpdateDialog()) {
                    window.AndroidBridge.checkForAppUpdates(true);
                } else {
                    try { localStorage.removeItem(DISMISS_KEY); } catch (_) {}
                    checkNow(true);
                }
            });
            const whatsNew = drawerNav.querySelector('.drawer-nav-item--whats-new');
            if (whatsNew && whatsNew.nextSibling) {
                drawerNav.insertBefore(item, whatsNew.nextSibling);
            } else {
                drawerNav.appendChild(item);
            }
        }

        const pill = item.querySelector('.lab-app-drawer-update-pill');
        const label = item.querySelector('.lab-app-drawer-update-label');
        if (info && isNewerRelease(installed, info)) {
            if (label) label.textContent = `Update to v${info.version}`;
            if (pill) {
                pill.textContent = 'Update';
                pill.classList.add('is-update-ready');
            }
        } else {
            if (label) label.textContent = 'Check App Updates';
            if (pill) {
                pill.textContent = verStr || 'Check';
                pill.classList.remove('is-update-ready');
            }
        }
        drawerHooked = true;
    }

    function renderHeaderUpdateBadge(info) {
        if (!isAndroidApp() || isSelfUpdateDisabled() || !info || typeof document.querySelector !== 'function') return;
        document.documentElement.classList.add('is-android-app');
        ensureDrawerUpdateMenuItem(info);

        const mobActions = document.querySelector('.mobile-header-actions');
        const mobVisible = Boolean(
            mobActions &&
            typeof window.getComputedStyle === 'function' &&
            window.getComputedStyle(mobActions).display !== 'none'
        );
        const headerContainer = document.querySelector('.header__container');
        const targetHost = mobVisible
            ? mobActions
            : (headerContainer || mobActions);
        if (!targetHost) return;

        let badge = document.getElementById('labAppUpdateBadge');
        if (!badge) {
            badge = document.createElement('button');
            badge.type = 'button';
            badge.id = 'labAppUpdateBadge';
            badge.className = 'lab-app-update-badge app-only-prompt';
            badge.setAttribute('aria-label', 'Update LabDrop App');
            badge.innerHTML = `
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
              <span class="lab-app-update-badge-text"></span>
            `;
            badge.addEventListener('click', () => {
                if (hasNativeUpdateDialog()) {
                    window.AndroidBridge.checkForAppUpdates(true);
                } else {
                    renderUpdateBanner(latestRelease || info);
                }
            });
        }
        const menuBtn = targetHost.querySelector('#mobileMenuBtn');
        if (menuBtn && menuBtn.parentNode === targetHost) {
            if (badge.parentNode !== targetHost || badge.nextSibling !== menuBtn) {
                targetHost.insertBefore(badge, menuBtn);
            }
        } else if (mobActions && mobActions.parentNode === targetHost) {
            if (badge.parentNode !== targetHost) targetHost.insertBefore(badge, mobActions);
        } else if (badge.parentNode !== targetHost) {
            targetHost.appendChild(badge);
        }
        const txt = badge.querySelector('.lab-app-update-badge-text');
        if (txt) txt.textContent = info.version ? `v${info.version}` : 'Update';
    }

    window.__onNativeAppUpdateInfo = function(rawInfo) {
        try {
            if (isSelfUpdateDisabled()) return;
            const parsed = typeof rawInfo === 'string' ? JSON.parse(rawInfo) : rawInfo;
            if (!parsed || !parsed.available) return;
            const installed = getInstalledVersion();
            if (!isNewerRelease(installed, parsed)) return;
            latestRelease = parsed;
            renderHeaderUpdateBadge(parsed);
        } catch (_) {}
    };

    async function fetchAppInfo(force = false) {
        if (!force) {
            try {
                const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
                if (cached && cached.data && (Date.now() - Number(cached.ts || 0)) < CACHE_TTL_MS) {
                    return cached.data;
                }
            } catch (_) {}
        }
        const apiBase = resolveApiBase();
        const bust = `t=${Date.now()}`;
        const endpoints = [`${apiBase}/version.json?${bust}`, `${apiBase}/api/app-info?${bust}`];
        let data = null;
        for (const ep of endpoints) {
            try {
                const res = await fetch(ep, { cache: 'no-store' });
                if (!res.ok) continue;
                const json = await res.json().catch(() => null);
                if (json && json.available) {
                    data = json;
                    break;
                }
            } catch (_) {}
        }
        if (data && data.available) {
            try {
                sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
            } catch (_) {}
        }
        return data;
    }

    async function checkNow(force = false) {
        if (!isAndroidApp()) return { available: false, reason: 'not_android_app' };
        if (isSelfUpdateDisabled()) return { available: false, reason: 'play_store_managed' };
        const installed = getInstalledVersion();
        if (!installed || (!installed.versionCode && !installed.versionName)) {
            return { available: false, reason: 'no_installed_version' };
        }
        if (checkInFlight) return { available: false, reason: 'in_flight' };
        checkInFlight = true;
        try {
            if (!drawerHooked) ensureDrawerUpdateMenuItem(latestRelease);
            const info = await fetchAppInfo(force);
            if (!info || !info.available) return { available: false, reason: 'unavailable' };
            latestRelease = info;
            if (!isNewerRelease(installed, info)) {
                ensureDrawerUpdateMenuItem(null);
                return { available: false, reason: 'up_to_date', installed, latest: info };
            }
            renderHeaderUpdateBadge(info);
            // If native v1.3.0+ Update Screen handles the modal prompt, don't duplicate a second web modal
            if (hasNativeUpdateDialog()) {
                return { available: true, shown: false, badgeShown: true, nativeDialog: true, installed, latest: info };
            }
            const tag = getReleaseTag(info);
            if (!force && isDismissed(tag)) {
                return { available: true, shown: false, badgeShown: true, reason: 'dismissed', installed, latest: info };
            }
            renderUpdateBanner(info);
            return { available: true, shown: true, badgeShown: true, installed, latest: info };
        } catch (err) {
            return { available: false, reason: 'network_error', error: err && err.message };
        } finally {
            checkInFlight = false;
        }
    }

    function initUpdater() {
        if (!isAndroidApp()) return;
        document.documentElement.classList.add('is-android-app');
        if (isSelfUpdateDisabled()) return;
        ensureDrawerUpdateMenuItem(null);
        if (window.AndroidBridge && typeof window.AndroidBridge.getAvailableAppUpdate === 'function') {
            try {
                const rawNative = window.AndroidBridge.getAvailableAppUpdate();
                if (rawNative) window.__onNativeAppUpdateInfo(rawNative);
            } catch (_) {}
        }
        setTimeout(() => { checkNow(false); }, 1100);
        if (!focusBound && typeof window.addEventListener === 'function') {
            focusBound = true;
            window.addEventListener('focus', () => { checkNow(false); });
            if (typeof document.addEventListener === 'function') {
                document.addEventListener('visibilitychange', () => {
                    if (document.visibilityState === 'visible') checkNow(false);
                });
            }
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initUpdater);
    } else {
        initUpdater();
    }

    return {
        checkNow,
        isNewerRelease,
        compareSemver,
        getInstalledVersion,
        getLatestInfo: () => latestRelease,
        dismissVersion
    };
})();


// ============================================================
// Android app only: one back behaviour for every page.
//  - Back (phone button or the on-screen one) first closes whatever is open
//    on top (popup, menu, AI panel), then goes to the previous page.
//  - Pull-to-refresh is blocked while something is open or an inner list is scrolled.
//  - Scroll position is restored when coming back to a page.
// ============================================================
(function () {
  'use strict';
  var bridge = window.AndroidBridge;
  var isApp = !!bridge || !!(window.LABDROP_CONFIG && window.LABDROP_CONFIG.isAndroidApp);
  if (!isApp) return;

  var path = location.pathname;
  var isHome = path === '/' || path === '/index.html';

  // ---------- What is open on top? ----------
  var LAYERS = '.modal-overlay, .ld-dialog-overlay, .site-drawer--open, .sidebar--open, #userProfileDropdown.open';

  function isShown(el) {
    if (!el || !el.isConnected) return false;
    // Popups use .active; one that lost it is closing (still fading out), so it no longer counts.
    if (el.classList.contains('ld-dialog-overlay')) return true; // removed from the page when closed
    if (el.classList.contains('modal-overlay')) {
      return el.classList.contains('active') && getComputedStyle(el).display !== 'none'; // counts even while it animates open
    }
    var cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    if (parseFloat(cs.opacity) < 0.05 && !el.classList.contains('active')) return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function topLayer() {
    var best = null, bestZ = -Infinity;
    document.querySelectorAll(LAYERS).forEach(function (el) {
      if (!isShown(el)) return;
      var z = parseInt(getComputedStyle(el).zIndex, 10);
      if (isNaN(z)) z = 0;
      if (z >= bestZ) { best = el; bestZ = z; } // later in the page wins ties
    });
    return best;
  }

  function closeLayer(el) {
    if (el.id === 'userProfileDropdown') { el.classList.remove('open'); return; }
    if (el.classList.contains('ld-dialog-overlay')) {
      var cancel = el.querySelector('.btn--outline') || el.querySelector('button:last-of-type');
      if (cancel) cancel.click();
      return;
    }
    if (el.classList.contains('sidebar--open')) {
      var so = document.getElementById('sidebarOverlay');
      if (so) { so.click(); if (!el.classList.contains('sidebar--open')) return; }
    }
    if (el.classList.contains('site-drawer--open')) {
      var dov = document.getElementById('siteDrawerOverlay');
      if (dov) { dov.click(); return; }
    }
    var btns = el.querySelectorAll('[id$="Close"], [id$="CloseBtn"], [id^="close"], .modal__close, .modal-close, [data-close], [aria-label="Close"]');
    for (var i = 0; i < btns.length; i++) {
      if (isShown(btns[i])) { btns[i].click(); return; }
    }
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    if (isShown(el) && el.classList.contains('modal-overlay')) {
      el.dispatchEvent(new MouseEvent('click', { bubbles: true })); // backdrop click
    }
  }

  // Called by the app when the phone's back button is pressed.
  // Returns true when it closed something, so the app stays on this page.
  window.LabDropAppBack = function () {
    var layer = topLayer();
    if (!layer) return false;
    try { closeLayer(layer); } catch (_) {}
    syncRefresh();
    setTimeout(syncRefresh, 400); // after closing animations finish
    return true;
  };

  // ---------- On-screen back button (every page except home) ----------
  function goBack() {
    if (bridge && typeof bridge.goBack === 'function') { bridge.goBack(); return; }
    if (history.length > 1) history.back();
    else location.href = '/';
  }

  function addBackButton() {
    if (isHome || document.getElementById('appBackBar')) return;
    var header = document.querySelector('header.header');
    if (!header) return;
    var bar = document.createElement('div');
    bar.id = 'appBackBar';
    bar.className = 'app-back-bar';
    bar.innerHTML = '<button type="button" class="app-back-btn" aria-label="Go back">' +
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>' +
      '<span>Back</span></button>';
    header.insertAdjacentElement('afterend', bar);
    bar.firstChild.addEventListener('click', goBack);
    if (!document.getElementById('appBackStyle')) {
      var st = document.createElement('style');
      st.id = 'appBackStyle';
      st.textContent =
        '.app-back-bar{display:flex;padding:10px 16px 0;max-width:1200px;margin:0 auto;width:100%;box-sizing:border-box}' +
        '.app-back-btn{display:inline-flex;align-items:center;gap:4px;padding:6px 14px 6px 8px;border-radius:999px;' +
        'border:1px solid rgba(217,119,6,.35);background:#FFFBEB;color:#92400E;font:600 14px/1.2 inherit;cursor:pointer;' +
        'box-shadow:0 1px 2px rgba(0,0,0,.05);-webkit-tap-highlight-color:transparent}' +
        '.app-back-btn:active{transform:scale(.96);background:#FEF3C7}';
      document.head.appendChild(st);
    }
  }

  // ---------- Pull-to-refresh guard ----------
  var lastBlocked = null;
  function setBlocked(v) {
    if (v === lastBlocked) return;
    lastBlocked = v;
    try { if (bridge && typeof bridge.setRefreshBlocked === 'function') bridge.setRefreshBlocked(v); } catch (_) {}
  }
  function pageLocked() {
    var de = document.documentElement;
    return de.classList.contains('ai-scroll-lock') ||
      document.body.classList.contains('drawer-open') ||
      document.body.classList.contains('site-drawer-open') ||
      getComputedStyle(document.body).overflow === 'hidden';
  }
  function syncRefresh() { setBlocked(!!topLayer() || pageLocked()); }

  var queued = false;
  function queueSync() {
    if (queued) return;
    queued = true;
    setTimeout(function () { queued = false; syncRefresh(); }, 50);
  }

  // A finger on an inner list that is scrolled down must scroll that list, not refresh.
  document.addEventListener('touchstart', function (e) {
    if (topLayer() || pageLocked()) { setBlocked(true); return; }
    for (var el = e.target; el && el.nodeType === 1 && el !== document.body; el = el.parentElement) {
      if (el.scrollTop > 0) {
        var oy = getComputedStyle(el).overflowY;
        if (oy === 'auto' || oy === 'scroll') { setBlocked(true); return; }
      }
    }
    setBlocked(false);
  }, { passive: true, capture: true });
  document.addEventListener('touchend', queueSync, { passive: true, capture: true });

  // ---------- Remember scroll position for when we come back ----------
  var SCROLL_KEY = 'labdrop_scroll:' + location.pathname + location.search;
  window.addEventListener('pagehide', function () {
    try { sessionStorage.setItem(SCROLL_KEY, String(window.scrollY || 0)); } catch (_) {}
  });
  function restoreScroll() {
    var nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
    if (!nav || nav.type !== 'back_forward') return;
    var y = parseInt(sessionStorage.getItem(SCROLL_KEY) || '0', 10);
    if (!y) return;
    var tries = 0;
    (function again() { // content may still be loading, so try for a short while
      window.scrollTo(0, y);
      if (Math.abs(window.scrollY - y) > 4 && ++tries < 20) setTimeout(again, 100);
    })();
  }

  function init() {
    addBackButton();
    new MutationObserver(queueSync).observe(document.body, { attributes: true, attributeFilter: ['class', 'style'], subtree: true, childList: true });
    new MutationObserver(queueSync).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    syncRefresh();
    restoreScroll();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
