#!/usr/bin/env node
/*
 * Copies the home page header (public/index.html) onto every other page, so the
 * whole site uses one identical header and phone menu.
 *
 *   node tools/sync-header.js            update public/ and the Android web copy
 *   node tools/sync-header.js --check    only report pages that are out of date
 *
 * Edit the header in index.html, then run this. Pages get the block between
 * <!-- SITE-HEADER:START --> and <!-- SITE-HEADER:END -->; don't edit it there.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PUB = path.join(ROOT, 'public');
const ANDROID = path.join(ROOT, 'labdrop-android', 'app', 'src', 'main', 'assets', 'web');
const SCRIPT_VERSION = '1';
const SKIP = new Set(['index.html', 'admin.html']);
const CHECK = process.argv.includes('--check');

const START = '<!-- SITE-HEADER:START -->';
const END = '<!-- SITE-HEADER:END -->';

function between(src, from, to, label) {
  const a = src.indexOf(from);
  if (a < 0) throw new Error(`index.html: missing ${label}`);
  const b = src.indexOf(to, a);
  if (b < 0) throw new Error(`index.html: unterminated ${label}`);
  return src.slice(a, b + to.length);
}

// Git on Windows checks files out with CRLF; work in LF and write back what the file had.
const toLf = (s) => s.replace(/\r\n/g, '\n');

function buildBlock() {
  const home = toLf(fs.readFileSync(path.join(PUB, 'index.html'), 'utf8'));
  const header = between(home, '<header class="header">', '</header>', 'header');

  // Phone menu: the home sidebar's drawer header + menu list.
  const drawerHeader = between(home, '<div class="drawer-header">', '</button>\n        </div>', 'drawer header');
  const navStart = home.indexOf('<div class="drawer-nav" id="drawerNav">');
  const hr = home.indexOf('<hr class="drawer-divider" />', navStart);
  const navEnd = home.indexOf('</div>', hr);
  if (navStart < 0 || hr < 0 || navEnd < 0) throw new Error('index.html: missing drawer menu');
  const drawerNav = home.slice(navStart, navEnd + '</div>'.length)
    .replace('class="drawer-nav-item active"', 'class="drawer-nav-item"');

  // Same early checks the home page runs in <head>: mark the Android app (hides website-only
  // header items such as What's New / Get App) and the "logged in" hint, so nothing flickers.
  const authHint = `<script>(function(){try{var r=document.documentElement,b=window.AndroidBridge,h=location.hostname,app=Boolean(b||((h==='127.0.0.1'||h==='localhost')&&location.port==='8080'));if(app)r.classList.add('is-android-app');var rem=localStorage.getItem('labdrop_remember_device')==='1',t=(app&&b&&b.getAuthToken&&b.getAuthToken())||sessionStorage.getItem('labdrop_token')||((app||rem)?localStorage.getItem('labdrop_token'):'');if(t)r.classList.add('has-cached-auth');}catch(e){}})();</script>`;

  return [
    START,
    authHint,
    header,
    '<div id="siteDrawerOverlay" class="site-drawer-overlay"></div>',
    '<aside id="siteDrawer" class="site-drawer" aria-label="Menu">',
    '        ' + drawerHeader,
    '',
    '        ' + drawerNav,
    '</aside>',
    END,
  ].join('\n');
}

function listPages() {
  const out = [];
  for (const f of fs.readdirSync(PUB)) {
    if (f.endsWith('.html') && !SKIP.has(f) && !/^google[0-9a-f]+\.html$/.test(f)) out.push(f);
  }
  const guides = path.join(PUB, 'guides');
  if (fs.existsSync(guides)) {
    for (const f of fs.readdirSync(guides)) if (f.endsWith('.html')) out.push('guides/' + f);
  }
  return out.sort();
}

function applyTo(html, block, rel) {
  let out;
  if (html.includes(START)) {
    const a = html.indexOf(START);
    const b = html.indexOf(END, a);
    out = html.slice(0, a) + block + html.slice(b + END.length);
  } else {
    const m = html.match(/<header\b[^>]*class="header"[^>]*>[\s\S]*?<\/header>/);
    if (!m) throw new Error(`${rel}: no <header class="header"> found`);
    out = html.replace(m[0], () => block);
  }

  const tag = `<script src="/js/site-header.js?v=${SCRIPT_VERSION}" defer></script>`;
  if (/\/js\/site-header\.js(\?v=[^"]*)?"/.test(out)) {
    out = out.replace(/<script src="\/js\/site-header\.js(\?v=[^"]*)?" defer><\/script>/, tag);
  } else {
    const dlg = out.match(/[ \t]*<script src="\/js\/dialogs\.js[^"]*"[^>]*><\/script>/);
    if (dlg) out = out.replace(dlg[0], (s) => `${s}\n  ${tag}`);
    else out = out.replace('</body>', `  ${tag}\n</body>`);
  }
  return out;
}

function main() {
  const block = buildBlock();
  const stale = [];
  for (const rel of listPages()) {
    const file = path.join(PUB, rel);
    const html = fs.readFileSync(file, 'utf8');
    const lf = applyTo(toLf(html), block, rel);
    const next = html.includes('\r\n') ? lf.replace(/\n/g, '\r\n') : lf;
    if (next === html) continue;
    stale.push(rel);
    if (CHECK) continue;
    fs.writeFileSync(file, next);
    const mirror = path.join(ANDROID, rel);
    if (fs.existsSync(mirror)) fs.copyFileSync(file, mirror);
  }
  if (CHECK) {
    if (stale.length) { console.log('Out of date:\n  ' + stale.join('\n  ')); process.exit(1); }
    console.log('All pages use the home header.');
  } else {
    console.log(stale.length ? `Updated ${stale.length} page(s):\n  ${stale.join('\n  ')}` : 'Nothing to update.');
  }
}

main();
