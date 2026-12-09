// ============================================================
// LabDrop — Website Opening Launch Animation (LabDrop-Launch-Bezel-HD)
// Plays once per browser tab session before revealing the website.
// Skipped automatically inside the Android APK (which runs native splash)
// and when prefers-reduced-motion is enabled.
// ============================================================
(function () {
  'use strict';

  var root = document.documentElement;
  if (!root.classList.contains('web-intro-active')) return;

  var INTRO_STORAGE_KEY = 'labdrop_intro_played';
  var PLAY_DURATION_MS = 2100;
  var FAILSAFE_TIMEOUT_MS = 3800;

  var isFinished = false;
  var playTimer = null;
  var failTimer = null;
  var overlayEl = null;

  try {
    sessionStorage.setItem(INTRO_STORAGE_KEY, '1');
  } catch (_) {}

  function finishSplash() {
    if (isFinished) return;
    isFinished = true;
    if (playTimer) {
      clearTimeout(playTimer);
      playTimer = null;
    }
    if (failTimer) {
      clearTimeout(failTimer);
      failTimer = null;
    }
    document.removeEventListener('keydown', onKeySkip);

    root.classList.remove('web-intro-active');
    if (overlayEl) {
      overlayEl.style.opacity = '0';
      overlayEl.style.pointerEvents = 'none';
      setTimeout(function () {
        if (overlayEl && overlayEl.parentNode) {
          overlayEl.parentNode.removeChild(overlayEl);
        }
        overlayEl = null;
      }, 260);
    }
  }

  function onKeySkip(e) {
    if (e && e.key === 'Escape') {
      finishSplash();
    }
  }

  function mountSplash() {
    if (isFinished || !document.body) return;

    overlayEl = document.createElement('div');
    overlayEl.id = 'labdropWebSplash';
    overlayEl.setAttribute('aria-hidden', 'true');
    overlayEl.style.cssText =
      'position:fixed;inset:0;z-index:2147483000;background:#ffffff;' +
      'display:flex;align-items:center;justify-content:center;padding:16px;' +
      'opacity:1;transition:opacity 240ms ease;cursor:pointer;';

    var stage = document.createElement('div');
    stage.style.cssText =
      'position:relative;width:min(94vw,680px);aspect-ratio:1280 / 512;max-height:76vh;';

    var posterImg = document.createElement('img');
    posterImg.src = '/LabDrop-Launch-Bezel-Poster.webp';
    posterImg.alt = '';
    posterImg.decoding = 'sync';
    posterImg.style.cssText =
      'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;' +
      'opacity:1;transition:opacity 60ms ease;user-select:none;-webkit-user-drag:none;';

    var animImg = document.createElement('img');
    animImg.alt = 'LabDrop Launch Animation';
    animImg.decoding = 'async';
    animImg.style.cssText =
      'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;' +
      'opacity:0;user-select:none;-webkit-user-drag:none;';

    stage.appendChild(posterImg);
    stage.appendChild(animImg);
    overlayEl.appendChild(stage);
    overlayEl.addEventListener('click', finishSplash);
    document.addEventListener('keydown', onKeySkip);

    document.body.appendChild(overlayEl);

    var started = false;
    function beginCountdown() {
      if (started || isFinished) return;
      started = true;
      animImg.style.opacity = '1';
      posterImg.style.opacity = '0';
      playTimer = setTimeout(finishSplash, PLAY_DURATION_MS);
    }

    animImg.addEventListener('load', function () {
      if (typeof animImg.decode === 'function') {
        animImg.decode().then(beginCountdown).catch(beginCountdown);
      } else {
        beginCountdown();
      }
    }, { once: true });
    animImg.addEventListener('error', finishSplash, { once: true });

    animImg.src = '/LabDrop-Launch-Bezel-HD.webp';
    if (animImg.complete && animImg.naturalWidth > 0) {
      beginCountdown();
    }

    failTimer = setTimeout(finishSplash, FAILSAFE_TIMEOUT_MS);
  }

  if (document.body) {
    mountSplash();
  } else if (typeof MutationObserver === 'function') {
    var bodyObserver = new MutationObserver(function () {
      if (document.body) {
        bodyObserver.disconnect();
        mountSplash();
      }
    });
    bodyObserver.observe(root, { childList: true });
    document.addEventListener('DOMContentLoaded', function () {
      try { bodyObserver.disconnect(); } catch (_) {}
      mountSplash();
    }, { once: true });
  } else {
    document.addEventListener('DOMContentLoaded', mountSplash, { once: true });
  }
})();
