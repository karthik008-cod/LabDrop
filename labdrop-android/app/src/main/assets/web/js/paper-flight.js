// ============================================================
// LabDrop paper jet loaders (sending and receiving share one scene).
//
// Sending  <div class="origami-runway-corridor" data-send-flight></div>
//   The jet flies left-to-right from your device to the cloud, following the
//   card's .labdrop-progress-fill width (set by the upload code).
//
// Receiving <div class="origami-runway-corridor" data-receive-flight></div>
//   The jet loops right-to-left from the cloud to your device and fills the
//   card's [data-receive-flight-fill] bar in step with it.
//
// Driven from script so it keeps moving while the page is still loading.
// ============================================================
(function () {
  'use strict';

  var EDGE = 10;            // gap between the runway ends and the badges
  var BADGE = 32;
  var JET_NOSE_LEFT = 14;   // nose x inside the jet graphic when facing left
  var JET_NOSE_RIGHT = 104; // nose x inside the jet graphic when facing right

  // Receiving loop
  var FLIGHT_MS = 2300;     // cloud to device
  var HOLD_MS = 450;        // bar stays full while the device pulses
  var FADE_MS = 300;        // bar fades before the next jet
  var CYCLE_MS = FLIGHT_MS + HOLD_MS + FADE_MS;
  var RECEIVE_STILL_MS = FLIGHT_MS * 0.45;

  // Sending
  var CHASE_MS = 220;       // how quickly the jet catches up with the upload %
  var PREPARE_PULSE_MS = 1400;
  var DELIVER_PULSE_MS = 1100;

  var DOWNLOAD_ICON =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>' +
    '</svg>';

  var UPLOAD_ICON =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>' +
    '</svg>';

  var CLOUD_ICON =
    '<svg width="30" height="30" viewBox="0 0 24 24" fill="#FFFDF8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>' +
    '</svg>';

  // The origami paper jet. Its trail always streams out behind the tail.
  function jetSvg(facingLeft) {
    var place = facingLeft ? 'translate(90 0) scale(-1 1)' : 'translate(28 0)';
    return '<svg width="118" height="42" viewBox="0 0 118 42" aria-hidden="true" focusable="false" style="display:block;overflow:visible">' +
      '<g transform="' + place + '">' +
        '<g fill="none" stroke-linecap="round">' +
          '<path d="M 14 8 C 4 9, -8 11, -22 13" stroke="#FFD166" stroke-width="2" stroke-dasharray="5 4">' +
            '<animate attributeName="stroke-dashoffset" from="0" to="-18" dur="0.8s" repeatCount="indefinite"/>' +
          '</path>' +
          '<path d="M 18 23 C 8 24, -4 26, -18 29" stroke="#E5BB5A" stroke-width="1.6" stroke-dasharray="4 3">' +
            '<animate attributeName="stroke-dashoffset" from="0" to="-18" dur="0.65s" repeatCount="indefinite"/>' +
          '</path>' +
        '</g>' +
        '<circle cx="-6" cy="10" r="1.5" fill="#F59E0B">' +
          '<animate attributeName="opacity" values="0.3;1;0.3" dur="1.2s" repeatCount="indefinite"/>' +
        '</circle>' +
        '<circle cx="-16" cy="13" r="1.2" fill="#FFD166">' +
          '<animate attributeName="opacity" values="0.3;1;0.3" dur="1.2s" begin="0.3s" repeatCount="indefinite"/>' +
        '</circle>' +
        '<polygon points="76,21 24,6 36,21" fill="#EAE6DE" stroke="#2C2C2C" stroke-width="1.1" stroke-linejoin="round"/>' +
        '<polygon points="76,21 18,25 30,30" fill="#D8D3C8" stroke="#2C2C2C" stroke-width="1.1" stroke-linejoin="round"/>' +
        '<polygon points="76,21 30,30 20,23" fill="#C9C3B6" stroke="#2C2C2C" stroke-width="0.9" stroke-linejoin="round"/>' +
        '<polygon points="76,21 14,8 34,21" fill="#FDFBF7" stroke="#2C2C2C" stroke-width="1.2" stroke-linejoin="round"/>' +
        '<polygon points="14,8 24,10.5 34,21" fill="#FFD166" stroke="#2C2C2C" stroke-width="1" stroke-linejoin="round" opacity="0.95"/>' +
        '<line x1="76" y1="21" x2="20" y2="21" stroke="#2C2C2C" stroke-width="1.3" stroke-linecap="round"/>' +
        '<polygon points="76,21 64,18 64,24" fill="#E5BB5A" stroke="#2C2C2C" stroke-width="1" stroke-linejoin="round"/>' +
      '</g>' +
    '</svg>';
  }

  function twinkle(x, y, r, delay) {
    return '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="#F59E0B" opacity="0.25">' +
      '<animate attributeName="opacity" values="0.15;0.75;0.15" dur="1.8s" begin="' + delay + 's" repeatCount="indefinite"/>' +
      '</circle>';
  }

  function ringMarkup(name) {
    return '<span data-pf-' + name + '-ring style="position:absolute;inset:-2px;border-radius:50%;border:2px solid #F59E0B;opacity:0;pointer-events:none"></span>';
  }

  function buildScene(corridor, sending) {
    var nose = sending ? JET_NOSE_RIGHT : JET_NOSE_LEFT;
    corridor.innerHTML =
      // Runway: dashes drift the way the files travel
      '<svg width="100%" height="100%" aria-hidden="true" focusable="false" style="position:absolute;inset:0;pointer-events:none">' +
        '<line x1="' + (EDGE + BADGE) + '" y1="50%" x2="92%" y2="50%" stroke="#E5BB5A" stroke-opacity="0.55" stroke-width="1.5" stroke-dasharray="6 6">' +
          '<animate attributeName="stroke-dashoffset" from="0" to="' + (sending ? -12 : 12) + '" dur="0.9s" repeatCount="indefinite"/>' +
        '</line>' +
        twinkle('22%', '26%', 1.3, 0) + twinkle('41%', '76%', 1.1, 0.6) +
        twinkle('63%', '24%', 1.4, 1.1) + twinkle('80%', '74%', 1.1, 0.3) +
      '</svg>' +
      // Your device
      '<div data-pf-device style="position:absolute;left:' + EDGE + 'px;top:50%;width:' + BADGE + 'px;height:' + BADGE + 'px;margin-top:-' + (BADGE / 2) + 'px;' +
        'border-radius:50%;background:#FFF9E6;border:1.5px solid #E5BB5A;color:#B45309;display:flex;align-items:center;justify-content:center;' +
        'box-shadow:0 2px 8px rgba(229,187,90,0.28);z-index:3">' +
        ringMarkup('device') + (sending ? UPLOAD_ICON : DOWNLOAD_ICON) +
      '</div>' +
      // The paper jet
      '<div data-pf-jet style="position:absolute;left:0;top:50%;width:118px;height:42px;margin-top:-21px;transform-origin:' + nose + 'px 21px;' +
        'will-change:transform,opacity;filter:drop-shadow(0 4px 8px rgba(0,0,0,0.1));z-index:2;pointer-events:none">' +
        jetSvg(!sending) +
      '</div>' +
      // The cloud (your secure transfer)
      '<div data-pf-cloud style="position:absolute;right:' + (EDGE - 2) + 'px;top:50%;width:34px;height:34px;margin-top:-17px;' +
        'display:flex;align-items:center;justify-content:center;color:#D9A43A;border-radius:50%;z-index:3;pointer-events:none">' +
        ringMarkup('cloud') + CLOUD_ICON +
      '</div>';
  }

  // Ring burst + small bounce on a badge. k runs 0..1, or anything else for rest.
  function setPulse(el, ring, k, restColor) {
    if (k >= 0 && k <= 1) {
      ring.style.opacity = (0.75 * (1 - k)).toFixed(3);
      ring.style.transform = 'scale(' + (1 + 0.85 * k).toFixed(3) + ')';
      el.style.transform = 'scale(' + (1 + 0.14 * Math.sin(Math.PI * Math.min(1, k * 2))).toFixed(3) + ')';
      el.style.color = '#F59E0B';
    } else {
      ring.style.opacity = '0';
      el.style.transform = 'scale(1)';
      el.style.color = restColor;
    }
  }

  function easeInOutSine(t) {
    return -(Math.cos(Math.PI * t) - 1) / 2;
  }

  // Receiving glide: a soft climb and settle, with a small flutter
  function altitude(u) {
    return -5 * Math.sin(Math.PI * u) + 1.3 * Math.sin(3 * Math.PI * u);
  }

  function altitudeSlope(u) {
    return -5 * Math.PI * Math.cos(Math.PI * u) + 3.9 * Math.PI * Math.cos(3 * Math.PI * u);
  }

  function createFlight(corridor, sending) {
    buildScene(corridor, sending);

    var card = corridor.closest('.labdrop-upload-workbench') || corridor.parentNode;
    var fill = card ? card.querySelector(sending ? '.labdrop-progress-fill' : '[data-receive-flight-fill]') : null;
    var jet = corridor.querySelector('[data-pf-jet]');
    var device = corridor.querySelector('[data-pf-device]');
    var deviceRing = corridor.querySelector('[data-pf-device-ring]');
    var cloud = corridor.querySelector('[data-pf-cloud]');
    var cloudRing = corridor.querySelector('[data-pf-cloud-ring]');
    var rafId = 0;
    var startTime = 0;
    var lastNow = 0;
    var shown = 0;          // sending: progress the jet is drawn at (0..1)
    var arrivedAt = -1;     // sending: when the jet reached the cloud

    if (!sending && fill) {
      fill.style.cssText += ';position:absolute;top:0;right:0;left:auto;height:100%;transition:none;animation:none;transform:none;' +
        'background:linear-gradient(270deg,#FFD166 0%,#F59E0B 100%)';
    }

    function placeJet(noseX, offsetY, rot, scale, opacity, noseInJet) {
      jet.style.transform = 'translate(' + (noseX - noseInJet).toFixed(1) + 'px,' + offsetY.toFixed(2) + 'px) rotate(' + rot.toFixed(2) + 'deg) scale(' + scale.toFixed(3) + ')';
      jet.style.opacity = opacity.toFixed(3);
    }

    function renderReceive(elapsed) {
      var width = corridor.clientWidth || 320;
      var t = elapsed % CYCLE_MS;
      var startX = width - EDGE - 20;          // nose leaves the cloud
      var endX = EDGE + BADGE / 2 + 4;         // nose slips into the device badge
      var u = 1;
      var opacity = 0;
      var scale = 1;
      var barWidth = 1;
      var barOpacity = 1;

      if (t < FLIGHT_MS) {
        var p = t / FLIGHT_MS;
        u = easeInOutSine(p);
        barWidth = u;
        opacity = 1;
        if (p < 0.12) {
          opacity = p / 0.12;
          scale = 0.6 + 0.4 * (p / 0.12);
        } else if (p > 0.86) {
          var k = (p - 0.86) / 0.14;
          opacity = 1 - k;
          scale = 1 - 0.45 * k;
        }
      } else if (t >= FLIGHT_MS + HOLD_MS) {
        barOpacity = 1 - (t - FLIGHT_MS - HOLD_MS) / FADE_MS;
      }

      var pitch = -Math.atan2(altitudeSlope(u), Math.abs(endX - startX)) * 180 / Math.PI;
      var rot = Math.max(-12, Math.min(12, pitch * 3 + 1.6 * Math.sin(elapsed / 170)));
      placeJet(startX + (endX - startX) * u, altitude(u), rot, scale, opacity, JET_NOSE_LEFT);

      if (fill) {
        fill.style.width = (barWidth * 100).toFixed(2) + '%';
        fill.style.opacity = barOpacity.toFixed(3);
      }
      setPulse(device, deviceRing, (t - FLIGHT_MS * 0.9) / 650, '#B45309');
    }

    function renderSend(now, dt) {
      var width = corridor.clientWidth || 320;
      var target = fill ? parseFloat(fill.style.width) / 100 : 0;
      if (!(target >= 0)) target = 0;
      if (target > 1) target = 1;

      // Chase the real upload %, but jump straight back when a new upload starts
      if (target < shown - 0.02) shown = target;
      else shown += (target - shown) * (1 - Math.exp(-dt / CHASE_MS));

      var startX = EDGE + BADGE + 34;          // tail tucked behind your device
      var endX = width - EDGE - 12;            // nose inside the cloud
      var arrive = Math.max(0, Math.min(1, (shown - 0.94) / 0.06));
      var bob = 2.2 * Math.sin(now / 330) + 0.7 * Math.sin(now / 120);
      var rot = -2.6 * Math.cos(now / 330) + 1.2 * Math.sin(now / 170);
      placeJet(startX + (endX - startX) * shown, bob, rot, 1 - 0.4 * arrive, 1 - arrive, JET_NOSE_RIGHT);

      // Preparing: your device pulses. Done: the cloud pulses while it finalizes.
      var delivered = target >= 0.999 && shown > 0.97;
      if (delivered && arrivedAt < 0) arrivedAt = now;
      if (!delivered) arrivedAt = -1;
      setPulse(device, deviceRing, target <= 0.001 ? (now % PREPARE_PULSE_MS) / 650 : -1, '#B45309');
      setPulse(cloud, cloudRing, delivered ? ((now - arrivedAt) % DELIVER_PULSE_MS) / 650 : -1, '#D9A43A');
    }

    function frame(now) {
      if (!startTime) {
        startTime = now - (sending ? 0 : RECEIVE_STILL_MS);
        lastNow = now;
      }
      if (sending) renderSend(now, Math.min(100, now - lastNow));
      else renderReceive(now - startTime);
      lastNow = now;
      rafId = requestAnimationFrame(frame);
    }

    function start() {
      if (rafId) return;
      startTime = 0;
      rafId = requestAnimationFrame(frame);
    }

    function stop() {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
    }

    // First paint shows a finished pose, even before animation starts
    if (sending) {
      shown = fill ? (parseFloat(fill.style.width) / 100 || 0) : 0;
      renderSend(0, 0);
    } else {
      renderReceive(RECEIVE_STILL_MS);
    }

    if (typeof window.IntersectionObserver === 'function') {
      new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) start();
          else stop();
        });
      }).observe(corridor);
    } else {
      start();
    }

    // Draws one still frame (used to check the animation's poses).
    // Sending takes the progress (0..1) to draw the jet at.
    corridor.renderFlightFrame = function (ms, progress) {
      stop();
      if (sending) {
        shown = progress || 0;
        arrivedAt = -1;
        renderSend(ms, 0);
      } else {
        renderReceive(ms);
      }
    };
  }

  function init() {
    var corridors = document.querySelectorAll('[data-send-flight], [data-receive-flight]');
    for (var i = 0; i < corridors.length; i++) {
      var corridor = corridors[i];
      if (corridor.hasAttribute('data-pf-ready')) continue;
      corridor.setAttribute('data-pf-ready', '');
      createFlight(corridor, corridor.hasAttribute('data-send-flight'));
    }
  }

  // Runs right after the loader markup, so it starts before the page finishes loading
  init();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  }
})();
