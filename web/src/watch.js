(() => {
  const BQ = (globalThis.BQ = globalThis.BQ || {});
  const MIN = 80;
  const CAP = 500;
  const subs = [];
  let mo = null;
  let starting = false;
  let raf = 0;
  let timer = 0;
  let last = 0;
  let nodes = new Set();
  let full = true;

  function flush() {
    raf = 0;
    if (document.hidden) return;
    last = performance.now();
    const list = full ? null : Array.from(nodes).filter((n) => n.isConnected);
    nodes = new Set();
    full = false;
    for (const s of subs) {
      try {
        s(list);
      } catch {}
    }
  }

  function kick() {
    if (raf || timer) return;
    const wait = MIN - (performance.now() - last);
    if (wait > 6) {
      timer = setTimeout(() => {
        timer = 0;
        raf = requestAnimationFrame(flush);
      }, wait);
    } else {
      raf = requestAnimationFrame(flush);
    }
  }

  function onMut(recs) {
    if (!full) {
      for (const r of recs) {
        const a = r.addedNodes;
        for (let i = 0; i < a.length; i++) if (a[i].nodeType === 1) nodes.add(a[i]);
        if (r.removedNodes.length && r.target.nodeType === 1) nodes.add(r.target);
      }
      if (nodes.size > CAP) {
        nodes = new Set();
        full = true;
      }
    }
    kick();
  }

  function start() {
    if (mo || starting) return;
    starting = true;
    const go = () => {
      const d = document.documentElement;
      if (!d) return setTimeout(go, 10);
      mo = new MutationObserver(onMut);
      mo.observe(d, { childList: true, subtree: true });
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) {
          full = true;
          kick();
        }
      });
    };
    go();
  }

  BQ.watch = (fn) => {
    subs.push(fn);
    start();
    full = true;
    kick();
  };

  const fast = [];
  let fmo = null;
  const hot = (t) =>
    t.nodeType === 1 &&
    (t.classList.contains("message-input-container-area") ||
      t.classList.contains("message-input-column-footer") ||
      t.classList.contains("message-input-container") ||
      (t.parentElement && t.parentElement.classList.contains("message-input-container")));

  BQ.watchFast = (fn) => {
    fast.push(fn);
    if (fmo) return;
    const go = () => {
      const d = document.documentElement;
      if (!d) return setTimeout(go, 10);
      fmo = new MutationObserver((recs) => {
        let list = null;
        for (const r of recs) {
          if (!r.addedNodes.length || !hot(r.target)) continue;
          if (!list) list = [];
          for (const n of r.addedNodes) if (n.nodeType === 1) list.push(n);
        }
        if (!list || !list.length) return;
        for (const f of fast) {
          try {
            f(list);
          } catch {}
        }
      });
      fmo.observe(d, { childList: true, subtree: true });
    };
    go();
  };

  BQ.poke = (els) => {
    if (!full) els.forEach((e) => nodes.add(e));
    kick();
  };

  BQ.kick = () => {
    full = true;
    kick();
  };

  BQ.find = (list, sel) => {
    if (!list) return Array.from(document.querySelectorAll(sel));
    const out = new Set();
    for (const n of list) {
      if (n.matches(sel)) out.add(n);
      n.querySelectorAll(sel).forEach((x) => out.add(x));
    }
    return Array.from(out);
  };

  BQ.up = (list, sel) => {
    const out = new Set();
    if (!list) return out;
    for (const n of list) {
      const c = n.closest(sel);
      if (c) out.add(c);
    }
    return out;
  };
})();
