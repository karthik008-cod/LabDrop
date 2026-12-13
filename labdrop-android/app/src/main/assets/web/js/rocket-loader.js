// ============================================================
// LabDrop AI loader — the logo rocket rests beside the earth, launches,
// circles behind the earth and lands back at its starting spot.
// Usage: <div class="orbit-wrapper" data-rocket-orbit></div>
// ============================================================
(function () {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var CX = 90;
  var CY = 90;
  var ORBIT_RX = 74;
  var ORBIT_RY = 28;
  var TILT = -28 * Math.PI / 180;
  var START_ANGLE = 0.9;      // logo pose: right of the earth, nose up-right
  var HOLD_MS = 900;          // rest at the logo pose before each launch
  var FLIGHT_MS = 3000;       // one lap: in front, behind the earth, back home
  var CYCLE_MS = HOLD_MS + FLIGHT_MS;
  var BASE_SCALE = 1.25;
  var PUFF_EVERY_MS = 38;
  var PUFF_LIFE_MS = 520;
  var COS_T = Math.cos(TILT);
  var SIN_T = Math.sin(TILT);
  var instanceCount = 0;

  // Point on the tilted orbit. depth > 0 is the near side (in front of the earth).
  function orbitPoint(angle) {
    var ex = ORBIT_RX * Math.cos(angle);
    var ey = ORBIT_RY * Math.sin(angle);
    return {
      x: CX + ex * COS_T - ey * SIN_T,
      y: CY + ex * SIN_T + ey * COS_T,
      depth: Math.sin(angle)
    };
  }

  // Heading while travelling with decreasing angle (counter-clockwise on screen).
  function headingDeg(angle) {
    var dx = ORBIT_RX * Math.sin(angle);
    var dy = -ORBIT_RY * Math.cos(angle);
    var vx = dx * COS_T - dy * SIN_T;
    var vy = dx * SIN_T + dy * COS_T;
    return Math.atan2(vy, vx) * 180 / Math.PI + 90; // rocket art points up
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(2 - 2 * t, 3) / 2;
  }

  // Speed of easeInOutCubic, scaled to 0..1
  function easeSpeed(t) {
    return (t < 0.5 ? 12 * t * t : 3 * Math.pow(2 - 2 * t, 2)) / 3;
  }

  function ringPath(from, to) {
    var steps = 48;
    var d = '';
    for (var i = 0; i <= steps; i++) {
      var p = orbitPoint(from + (to - from) * i / steps);
      d += (i ? ' L ' : 'M ') + p.x.toFixed(2) + ' ' + p.y.toFixed(2);
    }
    return d;
  }

  function star(x, y, r, delay) {
    return '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="#EAB308" opacity="0.3">' +
      '<animate attributeName="opacity" values="0.25;0.9;0.25" dur="2.4s" begin="' + delay + 's" repeatCount="indefinite"/>' +
      '</circle>';
  }

  function buildMarkup(id) {
    var backRing = ringPath(-Math.PI, 0);
    var frontRing = ringPath(0, Math.PI);
    var ringFlow = '<animate attributeName="stroke-dashoffset" from="0" to="22" dur="1.4s" repeatCount="indefinite"/>';

    return '' +
      '<svg class="orbit-svg rocket-orbit" viewBox="0 0 180 180" xmlns="' + SVG_NS + '" aria-hidden="true" focusable="false">' +
        '<defs>' +
          '<radialGradient id="' + id + 'Earth" cx="42%" cy="38%" r="62%">' +
            '<stop offset="0%" stop-color="#FAF8F2"/>' +
            '<stop offset="65%" stop-color="#E2DDD2"/>' +
            '<stop offset="100%" stop-color="#CBC4B4"/>' +
          '</radialGradient>' +
          '<linearGradient id="' + id + 'Flame" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0%" stop-color="#FEF3C7"/>' +
            '<stop offset="35%" stop-color="#FBBF24"/>' +
            '<stop offset="75%" stop-color="#F59E0B" stop-opacity="0.85"/>' +
            '<stop offset="100%" stop-color="#EA580C" stop-opacity="0"/>' +
          '</linearGradient>' +
          '<filter id="' + id + 'Glow" x="-60%" y="-60%" width="220%" height="220%">' +
            '<feGaussianBlur stdDeviation="2.2"/>' +
          '</filter>' +
        '</defs>' +

        star(28, 42, 1.4, 0.2) + star(152, 30, 1.2, 1.1) + star(160, 150, 1.6, 0.7) +
        star(22, 138, 1.2, 1.6) + star(132, 168, 1.1, 0.4) +

        // Far half of the orbit, drawn behind the earth
        '<path d="' + backRing + '" fill="none" stroke="#E6AA38" stroke-width="1.8" stroke-linecap="round" opacity="0.35"/>' +
        '<path d="' + backRing + '" fill="none" stroke="#FBBF24" stroke-width="0.9" stroke-dasharray="6 5" opacity="0.45">' + ringFlow + '</path>' +
        '<g class="rl-back"><g class="rl-puffs"></g></g>' +

        // Earth (same art as the logo loader)
        '<g class="earth-globe">' +
          '<circle cx="90" cy="90" r="38" fill="url(#' + id + 'Earth)" stroke="#748366" stroke-width="2"/>' +
          '<g fill="#88987E" stroke="#728267" stroke-width="0.5" stroke-linejoin="round">' +
            '<path d="M 66 66 C 69 61, 76 59, 82 61 C 86 63, 89 67, 86 72 C 84 75, 80 72, 77 76 C 75 79, 79 84, 77 87 C 75 90, 70 91, 67 87 C 65 84, 63 78, 66 73 Z"/>' +
            '<path d="M 85 54 C 87 53, 91 55, 90 58 C 87 60, 85 59, 84 56 Z"/>' +
            '<path d="M 75 92 C 78 91, 84 93, 86 97 C 87 103, 85 110, 81 114 C 78 118, 74 118, 71 112 C 69 106, 71 98, 75 92 Z"/>' +
            '<circle cx="88" cy="84" r="1.2"/>' +
            '<circle cx="93" cy="87" r="1.1"/>' +
          '</g>' +
          '<path d="M 90 52 A 38 38 0 0 1 123 109 A 38 38 0 0 1 90 128 A 38 38 0 0 0 90 52 Z" fill="#556048" opacity="0.1"/>' +
        '</g>' +

        // Near half of the orbit, drawn over the earth
        '<path d="' + frontRing + '" fill="none" stroke="#E6AA38" stroke-width="2.2" stroke-linecap="round" opacity="0.9"/>' +
        '<path d="' + frontRing + '" fill="none" stroke="#FBBF24" stroke-width="1" stroke-dasharray="6 5" opacity="0.9">' + ringFlow + '</path>' +

        // Beacon dot from the logo
        '<circle cx="92" cy="30" r="5" fill="#F59E0B" opacity="0.55" filter="url(#' + id + 'Glow)">' +
          '<animate attributeName="r" values="4;6.5;4" dur="2s" repeatCount="indefinite"/>' +
        '</circle>' +
        '<circle cx="92" cy="30" r="3" fill="#F59E0B" stroke="#FDE68A" stroke-width="1"/>' +

        '<g class="rl-front"><g class="rl-puffs"></g>' +
          '<g class="rl-rocket">' +
            '<g class="rl-flame">' +
              '<path d="M -4.6 0 C -6.2 8, -3.4 18, 0 27 C 3.4 18, 6.2 8, 4.6 0 Z" fill="url(#' + id + 'Flame)"/>' +
              '<path d="M -2.6 0 C -3.4 6, -1.6 12, 0 17 C 1.6 12, 3.4 6, 2.6 0 Z" fill="#FDE047" opacity="0.95"/>' +
            '</g>' +
            '<path d="M -7 1 C -11 4, -14 10, -11 13 C -9 12, -6 8, -4 4 Z" fill="#1C2227"/>' +
            '<path d="M 7 1 C 11 4, 14 10, 11 13 C 9 12, 6 8, 4 4 Z" fill="#1C2227"/>' +
            '<path d="M 0 -15 C 4 -10, 7 -3, 7 6 C 7 10, 4 12, 0 12 C -4 12, -7 10, -7 6 C -7 -3, -4 -10, 0 -15 Z" fill="#22282D" stroke="#121619" stroke-width="1.2"/>' +
            '<path d="M -1.5 -12 C -3.8 -8, -5.2 -2, -5.2 5" fill="none" stroke="#4B5563" stroke-width="1" stroke-linecap="round" opacity="0.8"/>' +
            '<rect x="-4" y="-5" width="8" height="10" rx="1.2" fill="#FDFBF7" stroke="#374151" stroke-width="0.7"/>' +
            '<line x1="-2.2" y1="-2.5" x2="2.2" y2="-2.5" stroke="#2C2C2C" stroke-width="1" stroke-linecap="round"/>' +
            '<line x1="-2.2" y1="0" x2="2.2" y2="0" stroke="#2C2C2C" stroke-width="1" stroke-linecap="round"/>' +
            '<line x1="-2.2" y1="2.5" x2="1" y2="2.5" stroke="#2C2C2C" stroke-width="1" stroke-linecap="round"/>' +
          '</g>' +
        '</g>' +
      '</svg>';
  }

  function createLoader(wrapper) {
    var id = 'rocketOrbit' + (++instanceCount);
    wrapper.innerHTML = buildMarkup(id);

    var svg = wrapper.querySelector('svg');
    var backLayer = svg.querySelector('.rl-back');
    var frontLayer = svg.querySelector('.rl-front');
    var backPuffs = backLayer.querySelector('.rl-puffs');
    var frontPuffs = frontLayer.querySelector('.rl-puffs');
    var rocket = svg.querySelector('.rl-rocket');
    var flame = svg.querySelector('.rl-flame');

    var puffs = [];
    var rafId = 0;
    var startTime = 0;
    var lastPuff = 0;
    var inFront = true;

    function clearPuffs() {
      puffs.forEach(function (p) {
        if (p.el.parentNode) p.el.parentNode.removeChild(p.el);
      });
      puffs = [];
    }

    function spawnPuff(x, y, heading, scale, front, now) {
      var rad = heading * Math.PI / 180;
      var tail = 13 * scale;
      var dirX = -Math.sin(rad);
      var dirY = Math.cos(rad);
      var el = document.createElementNS(SVG_NS, 'circle');
      el.setAttribute('fill', puffs.length % 2 ? '#FDE68A' : '#FBBF24');
      (front ? frontPuffs : backPuffs).appendChild(el);
      puffs.push({
        el: el,
        born: now,
        x: x + dirX * tail,
        y: y + dirY * tail,
        vx: dirX * 0.012 + (Math.random() - 0.5) * 0.01,
        vy: dirY * 0.012 + (Math.random() - 0.5) * 0.01,
        size: scale
      });
    }

    function updatePuffs(now) {
      puffs = puffs.filter(function (p) {
        var age = now - p.born;
        if (age >= PUFF_LIFE_MS) {
          if (p.el.parentNode) p.el.parentNode.removeChild(p.el);
          return false;
        }
        var k = age / PUFF_LIFE_MS;
        p.el.setAttribute('cx', (p.x + p.vx * age).toFixed(2));
        p.el.setAttribute('cy', (p.y + p.vy * age).toFixed(2));
        p.el.setAttribute('r', ((1.4 + 2.2 * k) * p.size).toFixed(2));
        p.el.setAttribute('opacity', (0.7 * (1 - k)).toFixed(2));
        return true;
      });
    }

    function render(elapsed, now, withPuffs) {
      var t = elapsed % CYCLE_MS;
      var angle = START_ANGLE;
      var speed = 0;
      var bob = 0;
      var ignite = 0;

      if (t < HOLD_MS) {
        var h = t / HOLD_MS;
        bob = Math.sin(h * Math.PI * 4) * 1.1 * (1 - h);
        ignite = Math.max(0, (h - 0.7) / 0.3);
      } else {
        var f = (t - HOLD_MS) / FLIGHT_MS;
        angle = START_ANGLE - 2 * Math.PI * easeInOutCubic(f);
        speed = easeSpeed(f);
      }

      var p = orbitPoint(angle);
      var near = (p.depth + 1) / 2;
      var scale = BASE_SCALE * (0.72 + 0.28 * near);
      var heading = headingDeg(angle);
      var front = p.depth >= 0;

      // Swap layers at the orbit's far left/right ends, clear of the earth
      if (front !== inFront) {
        (front ? frontLayer : backLayer).appendChild(rocket);
        inFront = front;
      }

      var y = p.y + bob;
      rocket.setAttribute('transform',
        'translate(' + p.x.toFixed(2) + ' ' + y.toFixed(2) + ') rotate(' + heading.toFixed(2) + ') scale(' + scale.toFixed(3) + ')');
      rocket.setAttribute('opacity', (0.82 + 0.18 * near).toFixed(2));

      var flicker = 0.07 * Math.sin(now * 0.05) + 0.05 * Math.sin(now * 0.13);
      var flameLen = 0.5 + 0.25 * ignite + 0.75 * speed + flicker;
      var flameWide = 0.85 + 0.1 * ignite + 0.2 * speed;
      flame.setAttribute('transform', 'translate(0 11) scale(' + flameWide.toFixed(3) + ' ' + flameLen.toFixed(3) + ')');

      if (withPuffs) {
        if (speed > 0.2 && now - lastPuff >= PUFF_EVERY_MS) {
          lastPuff = now;
          spawnPuff(p.x, y, heading, scale, front, now);
        }
        updatePuffs(now);
      }
    }

    function frame(now) {
      if (!startTime) startTime = now;
      render(now - startTime, now, true);
      rafId = requestAnimationFrame(frame);
    }

    function start() {
      if (rafId) return;
      startTime = 0;
      lastPuff = 0;
      clearPuffs();
      rafId = requestAnimationFrame(frame);
    }

    function stop() {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
    }

    render(0, 0, false);

    // Only animate while the loader is on screen
    if (typeof window.IntersectionObserver === 'function') {
      new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) start();
          else stop();
        });
      }).observe(wrapper);
    } else {
      start();
    }

    // Draws one still frame (used to check the animation's poses)
    wrapper.renderRocketFrame = function (ms) {
      stop();
      clearPuffs();
      render(ms, ms, false);
    };
  }

  function init() {
    var wrappers = document.querySelectorAll('[data-rocket-orbit]');
    for (var i = 0; i < wrappers.length; i++) {
      if (!wrappers[i].hasAttribute('data-rocket-ready')) {
        wrappers[i].setAttribute('data-rocket-ready', '');
        createLoader(wrappers[i]);
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
