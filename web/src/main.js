(() => {
  const BQ = globalThis.BQ;
  function shown(n) {
    if (!n) return false;
    const r = n.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const c = getComputedStyle(n);
    return c.display !== "none" && c.visibility !== "hidden" && parseFloat(c.opacity) > 0.01;
  }
  function sidebar() {
    return document.querySelector(".sidebar-wrapper .sidebar");
  }
  function sidebarOpen() {
    const s = sidebar();
    if (!s || s.classList.contains("sidebar--collapsed") || !shown(s)) return false;
    const r = s.getBoundingClientRect();
    return r.right > 24 && r.left < innerWidth - 24;
  }
  function tapEl(el) {
    const o = { bubbles: true, cancelable: true, composed: true, view: window };
    try {
      ["pointerdown", "mousedown", "pointerup", "mouseup"].forEach((t) => {
        const C = t.startsWith("pointer") ? PointerEvent : MouseEvent;
        el.dispatchEvent(new C(t, o));
      });
    } catch {}
    el.click();
  }
  function closeSidebar() {
    if (!sidebarOpen()) return false;
    const mask = [...document.querySelectorAll(".sidebar-wrapper__mask")].find(shown);
    if (mask) {
      tapEl(mask);
      return true;
    }
    const r = sidebar().getBoundingClientRect();
    if (r.right < innerWidth - 8) {
      const t = document.elementFromPoint((r.right + innerWidth) / 2, innerHeight / 2);
      if (t && !sidebar().contains(t)) {
        tapEl(t);
        return true;
      }
    }
    const tg = document.querySelector(".sidebar-toggle-button");
    if (tg) {
      tapEl(tg);
      return true;
    }
    return false;
  }
  globalThis.__bqBack = () => BQ.blocker.back() || BQ.ui.back() || (BQ.codeBack && BQ.codeBack()) || closeSidebar();

  function inject() {
    document.querySelectorAll(".message-input-right-button").forEach((c) => {
      if (c.querySelector(".bq-plus")) return;
      const scope = c.closest(".message-input-container-area") || c.parentElement;
      c.insertBefore(BQ.ui.makeButton(scope), c.firstChild);
    });
  }
  function start() {
    if (!document.documentElement) return setTimeout(start, 10);
    BQ.blocker.init();
    let raf = 0;
    new MutationObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(inject);
    }).observe(document.documentElement, { childList: true, subtree: true });
    inject();
  }
  start();
})();
