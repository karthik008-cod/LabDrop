// ============================================================
// LabDrop Guides — Goal-Based Feature Explorer, Animated Preview Loop,
// Searchable Cheat Sheet & Android-Only In-App Interactive Prompts
// ============================================================
(function () {
  'use strict';

  const IS_ANDROID_APP = Boolean(
    window.AndroidBridge ||
    (window.LABDROP_CONFIG && window.LABDROP_CONFIG.isAndroidApp) ||
    ((window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') && window.location.port === '8080')
  );

  const ICON_PATHS = {
    lock: '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path>',
    book: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path>',
    search: '<circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line>',
    hand: '<path d="M18 11V6a2 2 0 0 0-4 0v4"></path><path d="M14 10V4a2 2 0 0 0-4 0v6"></path><path d="M10 10.5V6a2 2 0 0 0-4 0v8"></path><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-5.9-2.4L3.3 16a2 2 0 0 1 2.8-2.8L8 15"></path>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line>',
    bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><polyline points="9 12 11 14 15 10"></polyline>',
    thumbsUp: '<path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3H14z"></path><path d="M7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"></path>',
    sparkles: '<path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"></path>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline>',
    cpu: '<rect x="4" y="4" width="16" height="16" rx="2"></rect><rect x="9" y="9" width="6" height="6"></rect><line x1="9" y1="1" x2="9" y2="4"></line><line x1="15" y1="1" x2="15" y2="4"></line><line x1="9" y1="20" x2="9" y2="23"></line><line x1="15" y1="20" x2="15" y2="23"></line><line x1="20" y1="9" x2="23" y2="9"></line><line x1="20" y1="14" x2="23" y2="14"></line><line x1="1" y1="9" x2="4" y2="9"></line><line x1="1" y1="14" x2="4" y2="14"></line>',
    printer: '<polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect>',
    help: '<circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line>',
    mic: '<path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path><path d="M19 10v2a7 7 0 0 1-14 0v-2"></path><line x1="12" y1="19" x2="12" y2="23"></line><line x1="8" y1="23" x2="16" y2="23"></line>',
    award: '<circle cx="12" cy="8" r="7"></circle><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"></polyline>',
    zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>',
    message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>',
    list: '<line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line>',
    wifi: '<path d="M5 12.55a11 11 0 0 1 14.08 0"></path><path d="M1.42 9a16 16 0 0 1 21.16 0"></path><path d="M8.53 16.11a6 6 0 0 1 6.95 0"></path><line x1="12" y1="20" x2="12.01" y2="20"></line>',
    folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>',
    send: '<line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>',
    camera: '<rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect>',
    package: '<line x1="16.5" y1="9.4" x2="7.5" y2="4.21"></line><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line>',
    smartphone: '<rect x="5" y="2" width="14" height="20" rx="2" ry="2"></rect><line x1="12" y1="18" x2="12.01" y2="18"></line>',
    share: '<circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>',
    pause: '<rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect>',
    play: '<polygon points="5 3 19 12 5 21 5 3"></polygon>'
  };

  function svgIcon(name, size = 20) {
    const p = ICON_PATHS[name] || ICON_PATHS.sparkles;
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  }

  const GOALS = {
    share: {
      id: 'share',
      steps: [
        { num: '1', title: 'Add from Multiple Sources', text: 'Drag folders, pick via Select Files, paste screenshots with Ctrl+V, or use Add Text.' },
        { num: '2', title: 'Set Mode & Optional PIN', text: 'Pick Quick Transfer (30m, zero login) or Save for Later (7d) with custom code + 6-digit PIN.' },
        { num: '3', title: 'Live Append Under 1 Code', text: 'Missed a file? Tap + Add Files mid-session—connected receivers update automatically.' }
      ],
      frames: [
        { type: 'image', label: '1. Workspace', badge: 'STEP 1 / 7', caption: 'Combine files from folders, clipboard screenshots (Ctrl+V), and Add Text snippets.', src: '/screenshots/HomePage.webp', alt: 'LabDrop home workspace upload zone' },
        { type: 'image', label: '2. Combined Queue', badge: 'STEP 2 / 7', caption: 'Review all staged files together, preview inline, organize folders, and create one transfer.', src: '/screenshots/AfterUploadingFiles.webp', alt: 'Combined Active Files queue ready to send' },
        { type: 'image', label: '3. Quick vs 7-Day', badge: 'STEP 3 / 7', caption: 'Pick 30-minute Quick Transfer (no login) or 7-day Save for Later with optional 6-digit PIN.', src: '/screenshots/SelectTransferType.webp', alt: 'Quick Transfer vs Save for Later wizard' },
        { type: 'image', label: '4. Instant QR & Code', badge: 'STEP 4 / 7', caption: 'Share QR, custom short code, WhatsApp link, or extend active countdown with +15m.', src: '/screenshots/TransferPage.webp', alt: 'Active transfer QR code and short code card' },
        { type: 'image', label: '5. Live Append', badge: 'STEP 5 / 7', caption: 'Push missing files straight into the active session using + Add Files without changing links.', src: '/screenshots/UploadFilesDuringTransfer.webp', alt: 'Mid-transfer file append progress bar' },
        { type: 'image', label: '6. Same Link Updated', badge: 'STEP 6 / 7', caption: 'The exact same QR and code automatically update with the newly appended items.', src: '/screenshots/TransferPageAfterAddingNewFile.webp', alt: 'Transfer updated live with new file count' },
        { type: 'image', label: '7. Zero-App Receive', badge: 'STEP 7 / 7', caption: 'Receivers scan or enter code in any browser for inline reading, 1-click ZIP, or AI study prep.', src: '/screenshots/TransferReceivePage.webp', alt: 'Receiver screen with ZIP download and inline AI tools' }
      ]
    },
    hub: {
      id: 'hub',
      steps: [
        { num: '1', title: 'Find a Lab', text: 'Search the board for your experiment and download it.' },
        { num: '2', title: 'Ask for a Lab', text: 'Missing? Ask for it and get a notification when someone uploads it.' },
        { num: '3', title: 'Private Classes', text: 'A separate board just for your section. Join with a code a classmate shares.' }
      ],
      frames: [
        {
          type: 'anim',
          label: '1. Private Spaces',
          badge: 'HUB FLOW 1 / 3',
          caption: 'Lock batch labs behind a Class Space PIN and reopen all joined classes in My Classes.',
          title: 'Private Friend & Batch Class Spaces',
          sub: 'Keep public batch solutions separate from your private friend workspace.',
          litIndex: 0,
          nodes: [
            { icon: 'lock', title: 'Create / Join Space', desc: 'Set custom code + PIN' },
            { icon: 'book', title: 'My Private Classes', desc: 'One-tap access once logged in' },
            { icon: 'search', title: 'Search & Sort', desc: 'Filter any class instantly' }
          ]
        },
        {
          type: 'anim',
          label: '2. Request & Push Alerts',
          badge: 'HUB FLOW 2 / 3',
          caption: 'Post missing experiments, vote Waiting, and receive push notifications the instant someone uploads.',
          title: 'Live Lab Requests + Instant Notifications',
          sub: 'No more WhatsApp spam—automatic notifications arrive even when LabDrop is closed.',
          litIndex: 1,
          nodes: [
            { icon: 'hand', title: 'Request / Wait', desc: 'Watch any missing lab' },
            { icon: 'upload', title: 'Synced Fulfillment', desc: 'Classmate uploads cleanly' },
            { icon: 'bell', title: 'Instant Alert', desc: 'FCM / Web Push pops right away' }
          ]
        },
        {
          type: 'anim',
          label: '3. Shield & Remix',
          badge: 'HUB FLOW 3 / 3',
          caption: 'Syntax/compiler Health Shield blocks broken drops; Gemini Remix customizes code cleanly for you.',
          title: 'Health Shield + 1-Click AI Remix',
          sub: 'Broken packs auto-quarantine if broken reports outnumber verified working votes.',
          litIndex: 2,
          nodes: [
            { icon: 'shield', title: 'Health Shield', desc: 'Rejects 0-byte & broken code' },
            { icon: 'thumbsUp', title: 'Vote & Unvote', desc: 'Auto-reopens if flagged broken' },
            { icon: 'sparkles', title: 'AI Remix', desc: 'Adapts variables & Roll No' }
          ]
        }
      ]
    },
    ai: {
      id: 'ai',
      steps: [
        { num: '1', title: 'Print-Ready Lab Records', text: 'Turn source files, PDFs, or screenshots into Aim, Algorithm, Complexity, Output & Viva PDFs.' },
        { num: '2', title: '5-Question Viva Drill', text: 'Practice oral viva questions with an interactive examiner that grades answers out of 10.' },
        { num: '3', title: 'Quick Summarize & Chat', text: 'Paste or open any file in LabDrop AI to inspect concepts, debug edge cases, or revise fast.' }
      ],
      frames: [
        {
          type: 'anim',
          label: '1. AI Lab Record',
          badge: 'AI STUDIO 1 / 3',
          caption: 'Generate formatted printable lab sheets directly from any staged or received code/PDF.',
          title: 'Automated Lab Record Sheet',
          sub: 'Add Name, Roll No & Experiment No once—export crisp print/PDF sheets in seconds.',
          litIndex: 0,
          nodes: [
            { icon: 'file', title: 'Drop Code / PDF', desc: 'Reads C, Python, Java, PDFs' },
            { icon: 'cpu', title: 'Generate Sections', desc: 'Aim, Algo, Complexity & Output' },
            { icon: 'printer', title: 'Print / Save PDF', desc: 'Clean university sheet layout' }
          ]
        },
        {
          type: 'anim',
          label: '2. Viva Drill',
          badge: 'AI STUDIO 2 / 3',
          caption: 'Test yourself on 5 viva questions tailored to your actual lab program before submission.',
          title: 'Interactive Viva Examiner Drill',
          sub: 'Scored answers with instant model explanations to catch weak spots early.',
          litIndex: 1,
          nodes: [
            { icon: 'help', title: '5 Custom Questions', desc: 'Tailored to your uploaded code' },
            { icon: 'mic', title: 'Submit Answer', desc: 'Graded 1–10 immediately' },
            { icon: 'award', title: 'Model Feedback', desc: 'Learn concise exam answers' }
          ]
        },
        {
          type: 'anim',
          label: '3. Summarize & Chat',
          badge: 'AI STUDIO 3 / 3',
          caption: 'Ask follow-up doubts inline across multi-file lab bundles right from the receiver or home orb.',
          title: 'Context-Aware Code & Note Tutor',
          sub: 'Turn long lab manuals into concise flashcards or line-by-line walkthroughs.',
          litIndex: 2,
          nodes: [
            { icon: 'zap', title: 'Exam Modes', desc: 'Viva, 20m Internal, 100m Sem' },
            { icon: 'message', title: 'Streaming Chat', desc: 'Real-time explanation & fixes' },
            { icon: 'list', title: 'Flashcards', desc: 'Rapid last-minute revision' }
          ]
        }
      ]
    },
    offline: {
      id: 'offline',
      steps: [
        { num: '1', title: 'Connect Same Hotspot / Wi-Fi', text: 'Turn on your phone hotspot (no mobile data needed) or join the same lab Wi-Fi.' },
        { num: '2', title: 'Choose Offline Direct Mode', text: 'In the LabDrop Android app, add files and select Offline Direct inside Create Transfer.' },
        { num: '3', title: 'Any Browser Downloads Instantly', text: 'Your laptop scans the local QR code—transfers run straight over LAN with zero internet.' }
      ],
      frames: [
        {
          type: 'anim',
          label: '1. Phone Server',
          badge: 'OFFLINE APK 1 / 3',
          caption: 'Android app spins up a fast local HTTP transfer server directly on port 8080.',
          title: 'Zero-Internet Local Server on Android',
          sub: 'Works in shielded basements, exam labs, and campuses with blocked Wi-Fi.',
          litIndex: 0,
          nodes: [
            { icon: 'wifi', title: 'Enable Hotspot', desc: 'No cellular data required' },
            { icon: 'folder', title: 'Stage Files / Share', desc: 'Also supports WhatsApp Share-to' },
            { icon: 'send', title: 'Offline Direct', desc: 'Generates local LAN QR code' }
          ]
        },
        {
          type: 'anim',
          label: '2. Scan from Laptop',
          badge: 'OFFLINE APK 2 / 3',
          caption: 'Receiving PCs and phones only need a browser—no APK installation required on receivers.',
          title: 'Zero-App Browser Receiver Over LAN',
          sub: 'Full live viewer + bundled ZIP download work identically over local hotspot.',
          litIndex: 1,
          nodes: [
            { icon: 'camera', title: 'Scan Screen QR', desc: 'Opens 192.168.x.x:8080/t/...' },
            { icon: 'lock', title: 'Optional PIN Lock', desc: 'Keeps lab transfers private' },
            { icon: 'package', title: 'Download / Copy', desc: 'LAN-speed ZIP or inline copy' }
          ]
        },
        {
          type: 'anim',
          label: '3. Native Push + Persistent Auth',
          badge: 'OFFLINE APK 3 / 3',
          caption: 'When online, the APK keeps you signed in and delivers instant Firebase alerts when requests fill.',
          title: 'Seamless Online Sync When Connected',
          sub: 'Offline transfers on campus; instant Lab Hub & FCM alerts when internet resumes.',
          litIndex: 2,
          nodes: [
            { icon: 'smartphone', title: 'Always Signed In', desc: 'No repetitive login in APK' },
            { icon: 'bell', title: 'Instant FCM Push', desc: 'Alerts even if app is closed' },
            { icon: 'share', title: 'Share Target', desc: 'Receive direct Android shares' }
          ]
        }
      ]
    }
  };

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function initInteractiveExplorer(shell) {
    if (!shell) return;
    const goalTabBtns = Array.from(shell.querySelectorAll('[data-goal-tab]'));
    const stepsEl = shell.querySelector('[data-explorer-steps]');
    const badgeEl = shell.querySelector('[data-story-badge]');
    const captionEl = shell.querySelector('[data-story-caption]');
    const viewportEl = shell.querySelector('[data-story-viewport]');
    const thumbsEl = shell.querySelector('[data-story-thumbs]');
    const progressEl = shell.querySelector('[data-story-progress]');
    const prevBtn = shell.querySelector('[data-story-prev]');
    const nextBtn = shell.querySelector('[data-story-next]');
    const toggleBtn = shell.querySelector('[data-story-toggle]');

    let activeGoal = 'share';
    let frameIdx = 0;
    let isPlaying = true;
    let tickTimer = null;
    let elapsedMs = 0;
    const DURATION_MS = 3800;
    const STEP_MS = 100;

    function getGoalData() {
      return GOALS[activeGoal] || GOALS.share;
    }

    function renderGoalSteps() {
      if (!stepsEl) return;
      const goal = getGoalData();
      stepsEl.innerHTML = goal.steps.map(s => `
        <div class="guide-mini-step">
          <div><span class="guide-mini-step-num">${escapeHtml(s.num)}</span><h3>${escapeHtml(s.title)}</h3></div>
          <p>${escapeHtml(s.text)}</p>
        </div>
      `).join('');
    }

    function renderFrame() {
      const goal = getGoalData();
      const frames = goal.frames || [];
      if (frames.length === 0) return;
      if (frameIdx >= frames.length || frameIdx < 0) frameIdx = 0;
      const frame = frames[frameIdx];

      if (badgeEl) badgeEl.textContent = frame.badge || `${frameIdx + 1} / ${frames.length}`;
      if (captionEl) captionEl.textContent = frame.caption || '';

      if (viewportEl) {
        if (frame.type === 'image') {
          viewportEl.innerHTML = `
            <div class="guide-story-frame">
              <img src="${escapeHtml(frame.src)}" alt="${escapeHtml(frame.alt)}" loading="eager" decoding="async" />
            </div>
          `;
        } else {
          const nodesHtml = (frame.nodes || []).map((n, idx) => `
            <div class="guide-anim-node${idx === frame.litIndex ? ' is-lit' : ''}">
              <div class="guide-anim-node-icon" aria-hidden="true">${svgIcon(n.icon, 20)}</div>
              <strong>${escapeHtml(n.title)}</strong>
              <span>${escapeHtml(n.desc)}</span>
            </div>
          `).join('');
          viewportEl.innerHTML = `
            <div class="guide-story-frame">
              <div class="guide-anim-scene">
                <div style="font-weight:700;font-size:1rem;color:#1F2937;">${escapeHtml(frame.title)}</div>
                <div style="font-size:0.84rem;color:#4B5563;margin-top:3px;">${escapeHtml(frame.sub)}</div>
                <div class="guide-anim-flow">${nodesHtml}</div>
              </div>
            </div>
          `;
        }
      }

      if (thumbsEl) {
        thumbsEl.innerHTML = frames.map((f, idx) => `
          <button type="button" class="guide-thumb-btn${idx === frameIdx ? ' active' : ''}" data-thumb-idx="${idx}">${escapeHtml(f.label)}</button>
        `).join('');
      }
      elapsedMs = 0;
      if (progressEl) progressEl.style.width = isPlaying ? '0%' : '100%';
    }

    function selectGoal(goalKey) {
      if (!GOALS[goalKey]) return;
      activeGoal = goalKey;
      frameIdx = 0;
      goalTabBtns.forEach(btn => {
        const active = btn.getAttribute('data-goal-tab') === goalKey;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      renderGoalSteps();
      renderFrame();
    }

    function stepFrame(delta) {
      const len = (getGoalData().frames || []).length;
      if (!len) return;
      frameIdx = (frameIdx + delta + len) % len;
      renderFrame();
    }

    function updateToggleUi() {
      if (!toggleBtn) return;
      toggleBtn.innerHTML = isPlaying
        ? `${svgIcon('pause', 12)} <span>Pause</span>`
        : `${svgIcon('play', 12)} <span>Play</span>`;
      toggleBtn.setAttribute('aria-pressed', isPlaying ? 'true' : 'false');
    }

    function startTicker() {
      if (tickTimer) clearInterval(tickTimer);
      tickTimer = setInterval(() => {
        if (!isPlaying || document.visibilityState === 'hidden') return;
        elapsedMs += STEP_MS;
        if (progressEl) {
          progressEl.style.width = `${Math.min(100, Math.round((elapsedMs / DURATION_MS) * 100))}%`;
        }
        if (elapsedMs >= DURATION_MS) {
          stepFrame(1);
        }
      }, STEP_MS);
    }

    goalTabBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        selectGoal(btn.getAttribute('data-goal-tab'));
      });
    });

    if (prevBtn) prevBtn.addEventListener('click', () => stepFrame(-1));
    if (nextBtn) nextBtn.addEventListener('click', () => stepFrame(1));
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        isPlaying = !isPlaying;
        updateToggleUi();
        if (!isPlaying && progressEl) progressEl.style.width = '100%';
      });
    }

    if (thumbsEl) {
      thumbsEl.addEventListener('click', (e) => {
        const b = e.target.closest('[data-thumb-idx]');
        if (!b) return;
        frameIdx = parseInt(b.getAttribute('data-thumb-idx'), 10) || 0;
        renderFrame();
      });
    }

    if (viewportEl) {
      let touchX = 0;
      viewportEl.addEventListener('touchstart', (e) => {
        touchX = (e.changedTouches && e.changedTouches[0]) ? e.changedTouches[0].clientX : 0;
      }, { passive: true });
      viewportEl.addEventListener('touchend', (e) => {
        const endX = (e.changedTouches && e.changedTouches[0]) ? e.changedTouches[0].clientX : 0;
        const diff = endX - touchX;
        if (Math.abs(diff) > 40) stepFrame(diff < 0 ? 1 : -1);
      }, { passive: true });
    }

    selectGoal('share');
    updateToggleUi();
    startTicker();
  }

  function initSearchableCheatSheet() {
    const searchInput = document.getElementById('cheatSearchInput');
    const chipBtns = Array.from(document.querySelectorAll('[data-cheat-cat]'));
    const countLabel = document.getElementById('cheatMatchCount');
    const expandAllBtn = document.getElementById('cheatExpandAllBtn');
    const emptyBox = document.getElementById('cheatEmptyState');
    const resetBtn = document.getElementById('cheatResetBtn');
    const items = Array.from(document.querySelectorAll('.accordion-container .accordion-item'));
    if (items.length === 0) return;

    let activeCat = 'all';

    function setItemOpen(item, open) {
      const content = item.querySelector('.accordion-content');
      item.classList.toggle('active', open);
      if (content) content.style.maxHeight = open ? `${content.scrollHeight}px` : '0px';
    }

    items.forEach(item => {
      const header = item.querySelector('.accordion-header');
      if (!header) return;
      header.addEventListener('click', () => {
        const willOpen = !item.classList.contains('active');
        items.forEach(other => {
          if (other !== item) setItemOpen(other, false);
        });
        setItemOpen(item, willOpen);
      });
    });

    function applyFilter() {
      const q = (searchInput ? searchInput.value : '').trim().toLowerCase();
      let visibleCount = 0;
      const visibleItems = [];

      items.forEach(item => {
        const cat = (item.getAttribute('data-cat') || 'sending').toLowerCase();
        const tags = (item.getAttribute('data-tags') || '').toLowerCase();
        const text = (item.innerText || '').toLowerCase();
        const matchesCat = activeCat === 'all' || cat === activeCat;
        const matchesQ = !q || text.includes(q) || tags.includes(q);
        const show = matchesCat && matchesQ;
        item.style.display = show ? '' : 'none';
        if (show) {
          visibleCount += 1;
          visibleItems.push(item);
        } else {
          setItemOpen(item, false);
        }
      });

      if (q && visibleItems.length > 0 && visibleItems.length <= 2) {
        visibleItems.forEach(it => setItemOpen(it, true));
      }

      if (countLabel) {
        countLabel.textContent = `Showing ${visibleCount} of ${items.length} quick answers`;
      }
      if (emptyBox) {
        emptyBox.style.display = visibleCount === 0 ? 'block' : 'none';
      }
    }

    if (searchInput) searchInput.addEventListener('input', applyFilter);
    chipBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        activeCat = (btn.getAttribute('data-cheat-cat') || 'all').toLowerCase();
        chipBtns.forEach(c => c.classList.toggle('active', c === btn));
        applyFilter();
      });
    });

    if (expandAllBtn) {
      let expanded = false;
      expandAllBtn.addEventListener('click', () => {
        expanded = !expanded;
        items.forEach(it => {
          if (it.style.display !== 'none') setItemOpen(it, expanded);
        });
        expandAllBtn.textContent = expanded ? 'Collapse Visible' : 'Expand Visible';
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        if (searchInput) searchInput.value = '';
        activeCat = 'all';
        chipBtns.forEach(c => c.classList.toggle('active', c.getAttribute('data-cheat-cat') === 'all'));
        applyFilter();
      });
    }

    applyFilter();
  }

  // Option 4: Interactive "Learn Inside the App" Quick Prompts — STRICTLY Android App Only!
  function initAndroidQuickPrompts() {
    if (!IS_ANDROID_APP || !document.documentElement.classList.contains('is-android-app')) return;
    const DISMISS_KEY = 'labdrop_app_coach_dismissed';

    function isDismissed() {
      try { return localStorage.getItem(DISMISS_KEY) === '1'; } catch (_) { return false; }
    }

    function setDismissed(val) {
      try {
        if (val) localStorage.setItem(DISMISS_KEY, '1');
        else localStorage.removeItem(DISMISS_KEY);
      } catch (_) {}
    }

    const drawerTipsBtn = document.getElementById('drawerShowAppTipsBtn');
    if (drawerTipsBtn) {
      drawerTipsBtn.addEventListener('click', () => {
        setDismissed(false);
        const bar = document.getElementById('appCoachBar');
        if (bar) bar.style.display = '';
        else mountHomeCoach();
      });
    }

    if (isDismissed()) return;
    // Let first-time users see the simple 3-step welcome card first; app tips come after it is dismissed.
    if (!isFirstRunDone('home')) return;

    function mountHomeCoach() {
      const selectSection = document.getElementById('selectSection');
      const dropzone = document.getElementById('dropzone');
      if (!selectSection || !dropzone || document.getElementById('appCoachBar')) return;

      const tips = [
        {
          icon: 'wifi',
          badge: 'App Tip 1/4 · No Internet Needed',
          html: '<strong>Offline Direct Mode:</strong> Add files, tap Create Transfer, and pick <strong>Offline Direct</strong> to share at Wi-Fi speed over your phone hotspot.',
          actionLabel: 'Try Sample C Lab',
          onAction: () => window.dispatchEvent(new CustomEvent('labdrop:add-sample-lab'))
        },
        {
          icon: 'cpu',
          badge: 'App Tip 2/4 · AI Study Tools',
          html: '<strong>1-Tap Lab Records &amp; Viva:</strong> Tap the bottom-right <strong>LabDrop AI</strong> button (or <strong>Try Sample C Lab</strong>) to generate printable lab sheets or a 5-question Viva Drill.',
          actionLabel: 'Open LabDrop AI',
          onAction: () => {
            const aiBtn = document.getElementById('aiFloatingBtn');
            if (aiBtn) aiBtn.click();
          }
        },
        {
          icon: 'bell',
          badge: 'App Tip 3/4 · Instant Push Alerts',
          html: '<strong>Never Miss a Lab File:</strong> Request a missing experiment or tap <strong>Waiting</strong> inside Lab Hub—Android alerts pop automatically the second someone uploads it.',
          actionLabel: 'Open Lab Hub →',
          href: '/community.html'
        },
        {
          icon: 'share',
          badge: 'App Tip 4/4 · Direct Share',
          html: '<strong>WhatsApp &amp; File Share:</strong> Use Android <strong>Share → LabDrop</strong> from any app to jump straight into a ready-to-send queue.',
          actionLabel: 'Try Sample C Lab',
          onAction: () => window.dispatchEvent(new CustomEvent('labdrop:add-sample-lab'))
        }
      ];

      let idx = 0;
      const box = document.createElement('aside');
      box.id = 'appCoachBar';
      box.className = 'app-only-prompt app-coach-card';
      box.setAttribute('aria-label', 'In-App Quick Prompt');

      function renderTip() {
        const tip = tips[idx];
        const actionHtml = tip.href
          ? `<a href="${tip.href}" class="app-coach-action-btn">${escapeHtml(tip.actionLabel)}</a>`
          : `<button type="button" class="app-coach-action-btn" data-coach-action>${escapeHtml(tip.actionLabel)}</button>`;

        box.innerHTML = `
          <div class="app-coach-top">
            <span class="app-coach-badge">${svgIcon(tip.icon, 12)} <span>${escapeHtml(tip.badge)}</span></span>
            <button type="button" class="app-coach-dismiss" data-coach-dismiss>Got it &times;</button>
          </div>
          <div class="app-coach-body">${tip.html}</div>
          <div class="app-coach-actions">
            ${actionHtml}
            <button type="button" class="app-coach-next-btn" data-coach-next>Next Tip &rarr;</button>
          </div>
        `;
        const actBtn = box.querySelector('[data-coach-action]');
        if (actBtn && typeof tip.onAction === 'function') actBtn.addEventListener('click', tip.onAction);
        const nextBtn = box.querySelector('[data-coach-next]');
        if (nextBtn) {
          nextBtn.addEventListener('click', () => {
            idx = (idx + 1) % tips.length;
            renderTip();
          });
        }
        const disBtn = box.querySelector('[data-coach-dismiss]');
        if (disBtn) {
          disBtn.addEventListener('click', () => {
            setDismissed(true);
            box.remove();
          });
        }
      }

      renderTip();
      selectSection.insertBefore(box, dropzone);
    }

    mountHomeCoach();
  }

  // ------------------------------------------------------------
  // Learn-by-using hints for everyone (web + app): short, one-time,
  // dismissible explainers that sit right where the action happens.
  // ------------------------------------------------------------
  const FIRST_RUN_KEY = 'labdrop_first_run_done_';

  function isFirstRunDone(name) {
    try { return localStorage.getItem(FIRST_RUN_KEY + name) === '1'; } catch (_) { return true; }
  }

  function markFirstRunDone(name) {
    try { localStorage.setItem(FIRST_RUN_KEY + name, '1'); } catch (_) {}
  }

  function initFirstRunHints() {
    // Home: 3-step "how sending works" card above the drop zone.
    const selectSection = document.getElementById('selectSection');
    const dropzone = document.getElementById('dropzone');
    if (selectSection && dropzone && !isFirstRunDone('home') && !document.getElementById('homeWelcomeSteps')) {
      const card = document.createElement('aside');
      card.id = 'homeWelcomeSteps';
      card.className = 'welcome-steps';
      card.setAttribute('aria-label', 'How LabDrop works');
      card.innerHTML = `
        <div class="welcome-steps__head">
          <strong>Send files to any phone or PC in 3 steps</strong>
          <button type="button" class="welcome-steps__close" data-welcome-close>Got it</button>
        </div>
        <ol class="welcome-steps__list">
          <li><span class="welcome-steps__num">1</span><span><b>Add files</b> &mdash; drop, select or paste them below</span></li>
          <li><span class="welcome-steps__num">2</span><span><b>Tap Create Transfer</b> &mdash; you get a QR code and a short code</span></li>
          <li><span class="welcome-steps__num">3</span><span><b>On the other device</b> &mdash; scan the QR, or type the code in <em>Receive Transfer</em></span></li>
        </ol>`;
      card.querySelector('[data-welcome-close]').addEventListener('click', () => {
        markFirstRunDone('home');
        card.remove();
      });
      selectSection.insertBefore(card, dropzone);
      // Using the app is the best tutorial: once files are added, the card has done its job.
      const fileInput = document.getElementById('fileInput');
      if (fileInput) fileInput.addEventListener('change', () => markFirstRunDone('home'), { once: true });
    }

    // Create-class forms: explain the selected visibility in one plain sentence.
    const VIS_HINTS = {
      class_pin: 'Shows up in Browse. Members need a free LabDrop account.',
      unlisted: "Won't show up anywhere. Share the code with people you want in.",
      public: 'Anyone can see the files, even without an account.'
    };
    document.querySelectorAll('select[data-visibility-hint]').forEach((sel) => {
      const hint = document.getElementById(sel.getAttribute('data-visibility-hint'));
      if (!hint) return;
      const update = () => { hint.textContent = VIS_HINTS[sel.value] || ''; };
      sel.addEventListener('change', update);
      update();
    });
  }

  function boot() {
    document.querySelectorAll('[data-lab-explorer]').forEach(initInteractiveExplorer);
    initSearchableCheatSheet();
    initFirstRunHints();
    initAndroidQuickPrompts();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
