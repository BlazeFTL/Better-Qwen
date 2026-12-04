(() => {
  const BQ = (globalThis.BQ = globalThis.BQ || {});
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const fiberOf = (el) => {
    const k = Object.keys(el).find((x) => x.startsWith("__reactFiber$"));
    return k ? el[k] : null;
  };

  const managerFrom = (el) => {
    let f = el ? fiberOf(el) : null;
    while (f) {
      const p = f.memoizedProps;
      if (p && typeof p === "object") {
        if (p.filesManager && typeof p.filesManager.addFile === "function") return p.filesManager;
        for (const v of Object.values(p)) {
          if (v && typeof v === "object" && typeof v.addFile === "function") return v;
        }
      }
      f = f.return;
    }
    return null;
  };

  const findManager = (i) =>
    managerFrom(i) ||
    managerFrom(document.querySelector("textarea.message-input-textarea")) ||
    managerFrom(document.querySelector(".message-input-container-area")) ||
    null;

  const drawerOpen = () => {
    const c = document.querySelector(".mode-selector-drawer-control");
    if (!c) return false;
    const r = c.getBoundingClientRect();
    return r.width > 2 && r.height > 2 && r.top < innerHeight - 20;
  };

  const closeDrawer = () => {
    try {
      if (drawerOpen() && BQ.closeLayer) BQ.closeLayer();
    } catch {}
  };

  const viaManager = async (m, files) => {
    let ok = 0;
    let closed = false;
    const done = () => {
      if (closed) return;
      closed = true;
      closeDrawer();
    };
    setTimeout(done, 500);
    for (const f of files) {
      try {
        if ((await m.addFile(f, "default")) !== false) ok++;
      } catch {}
      done();
    }
    return ok > 0;
  };

  const viaEvents = async (i, files) => {
    for (const f of files) {
      try {
        const dt = new DataTransfer();
        dt.items.add(f);
        i.files = dt.files;
        i.dispatchEvent(new Event("change", { bubbles: true }));
      } catch {}
      await sleep(800);
    }
  };

  const hook = (i) => {
    if (i.__bqm) return;
    i.__bqm = 1;
    i.addEventListener(
      "change",
      (e) => {
        if (!e.isTrusted || !i.files || i.files.length < 2) return;
        e.stopImmediatePropagation();
        const files = Array.from(i.files);
        (async () => {
          const m = findManager(i);
          if (m && (await viaManager(m, files))) return;
          await viaEvents(i, files);
        })();
      },
      true
    );
  };

  const fix = (i) => {
    try {
      if (i && i.tagName === "INPUT" && i.type === "file" && !i.webkitdirectory && !i.hasAttribute("capture")) {
        i.multiple = true;
        hook(i);
      }
    } catch {}
  };

  const click = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () {
    fix(this);
    return click.apply(this, arguments);
  };
  document.addEventListener("click", (e) => fix(e.target), true);
})();
