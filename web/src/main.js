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
  function isMask(n) {
    if (!shown(n)) return false;
    if (n.closest(".sidebar-wrapper") || /sidebar/i.test(n.getAttribute("class") || "")) return false;
    const c = getComputedStyle(n);
    if (c.position !== "fixed" && c.position !== "absolute") return false;
    const r = n.getBoundingClientRect();
    if (r.width < innerWidth * 0.9 || r.height < innerHeight * 0.5) return false;
    const m = /rgba\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*([\d.]+)\s*\)/.exec(c.backgroundColor);
    const a = m ? parseFloat(m[1]) : 1;
    return a >= 0.05 && a < 1;
  }
  function layerTarget() {
    const ctl = document.querySelector(".mode-selector-drawer-control");
    if (ctl && shown(ctl)) {
      const r = ctl.getBoundingClientRect();
      if (r.top < innerHeight - 20 && r.bottom > 20) {
        let a = ctl;
        for (let i = 0; i < 8 && a.parentElement && a !== document.body; i++) {
          a = a.parentElement;
          const x = [...a.querySelectorAll('[class*="close" i], [aria-label*="close" i]')].find(
            (n) => shown(n) && !/closed|closing/i.test(n.getAttribute("class") || "")
          );
          if (x) return x;
          if (getComputedStyle(a).position === "fixed") {
            const m = [...a.querySelectorAll('[class*="mask" i]')].find(shown);
            if (m) return m;
            break;
          }
        }
        const t = document.elementFromPoint(innerWidth / 2, 40);
        if (t && isMask(t)) return t;
      }
    }
    return [...document.querySelectorAll('[class*="mask" i]')].find(isMask) || null;
  }
  const guard = { n: 0, t: 0 };
  function closeLayer() {
    const el = layerTarget();
    if (!el) {
      guard.n = 0;
      return false;
    }
    const now = Date.now();
    guard.n = now - guard.t < 1500 ? guard.n + 1 : 1;
    guard.t = now;
    if (guard.n > 2) return false;
    tapEl(el);
    return true;
  }
  BQ.closeLayer = closeLayer;
  globalThis.__bqBack = () => BQ.blocker.back() || BQ.ui.back() || (BQ.codeBack && BQ.codeBack()) || closeLayer() || closeSidebar();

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
