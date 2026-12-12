// LabDrop AI panel helpers (shared by home and transfer pages)
// A) Scroll guard: scrolling inside the AI panel never scrolls the page behind it.
// B) Code highlight: make code stand out inside AI chat answers.
// 1) Inline `code` and code blocks are styled by CSS (.ai-chat-bot-bubble code / pre).
// 2) The AI often starts a paragraph with a raw code line ("int main(){" then the explanation on the next line).
//    That first line is wrapped in <code> so it is easy to spot.
(function () {
  const CODE_HINT = /[;{}()\[\]#=<>]|^\s*(?:int|float|double|char|void|long|def|class|for|while|if|else|return|print|printf|scanf|cout|cin|import|from|public|private|static|const|let|var|function|struct|using|namespace)\b/;

  function looksLikeCode(line) {
    const t = line.trim();
    if (!t || t.length > 140) return false;
    if (!CODE_HINT.test(t)) return false;
    // Plain sentences ("The variable n is set to 5.") are not code
    const words = t.split(/\s+/);
    if (words.length > 12) return false;
    if (/^[A-Z][a-z]+(?:\s+[a-z]+){3,}[.,]?$/.test(t)) return false;
    return true;
  }

  function enhance(bubble) {
    bubble.querySelectorAll('p, li').forEach(el => {
      if (el.dataset.codeChecked) return;
      const first = el.firstChild;
      if (!first) return;

      // Case A: "<strong>int main(){</strong> explanation" written as bold instead of code
      if (first.nodeType === 1 && first.tagName === 'STRONG' && !first.querySelector('code') && looksLikeCode(first.textContent) && /[;{}()#=<>]/.test(first.textContent)) {
        const code = document.createElement('code');
        code.textContent = first.textContent.replace(/:\s*$/, '');
        first.replaceWith(code);
        el.dataset.codeChecked = '1';
        return;
      }

      // Case B: raw first line followed by a line break, then the explanation
      if (first.nodeType !== 3) return;
      const text = first.nodeValue;
      const nl = text.indexOf('\n');
      if (nl <= 0) return;
      const line = text.slice(0, nl);
      if (!looksLikeCode(line)) return;
      const code = document.createElement('code');
      code.className = 'ai-code-line';
      code.textContent = line.trim();
      first.nodeValue = text.slice(nl + 1);
      el.insertBefore(code, first);
      el.dataset.codeChecked = '1';
    });
  }

  // Re-run after each change (streaming replaces the bubble's HTML several times); debounced per frame.
  let pending = false;
  const run = () => {
    pending = false;
    document.querySelectorAll('.ai-chat-bot-bubble').forEach(enhance);
  };
  const observer = new MutationObserver(() => {
    if (!pending) { pending = true; requestAnimationFrame(run); }
  });
  function start() {
    document.querySelectorAll('.ai-chat-messages-container').forEach(c => observer.observe(c, { childList: true, subtree: true }));
    run();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();

// ---- A) Scroll guard ----
(function () {
  const PANEL = '#labRecordModalDialog, #aiModalWindow';

  // Can this element scroll further in the wheel's direction?
  function canScroll(el, dx, dy) {
    const cs = getComputedStyle(el);
    if (dy && /(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1) {
      if (dy < 0 && el.scrollTop > 0) return true;
      if (dy > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 1) return true;
    }
    if (dx && /(auto|scroll)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1) {
      if (dx < 0 && el.scrollLeft > 0) return true;
      if (dx > 0 && el.scrollLeft + el.clientWidth < el.scrollWidth - 1) return true;
    }
    return false;
  }

  // Desktop: the side panel sits beside the page, so wheel events would fall through to the page.
  document.addEventListener('wheel', function (e) {
    if (e.ctrlKey) return; // pinch-zoom
    const panel = e.target.closest && e.target.closest(PANEL);
    if (!panel) return;
    const horizontal = Math.abs(e.deltaX) > Math.abs(e.deltaY);
    const dx = horizontal ? e.deltaX : 0;
    const dy = horizontal ? 0 : e.deltaY;
    for (let el = e.target; el && el.nodeType === 1; el = el.parentElement) {
      if (canScroll(el, dx, dy)) return; // let that inner area scroll
      if (el === panel) break;
    }
    e.preventDefault(); // nothing inside can scroll: stop the page from scrolling instead
  }, { passive: false });

  // Phones/tablets: the panel is a popup, so lock the page while it is open.
  function syncLock() {
    const open = !!document.querySelector('#labRecordModal.active, #aiModal.active');
    const lock = open && window.matchMedia('(max-width: 1023px)').matches;
    document.documentElement.classList.toggle('ai-scroll-lock', lock);
  }
  function watch() {
    document.querySelectorAll('#labRecordModal, #aiModal').forEach(o =>
      new MutationObserver(syncLock).observe(o, { attributes: true, attributeFilter: ['class', 'style'] }));
    window.addEventListener('resize', syncLock);
    syncLock();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch);
  else watch();
})();
