(() => {
  const root = document.documentElement;
  let poll = 0;
  let guard = 0;

  const drawerOpen = () => {
    const c = document.querySelector(".mode-selector-drawer-control");
    if (!c) return false;
    const r = c.getBoundingClientRect();
    return r.width > 2 && r.height > 2 && r.top < innerHeight - 20;
  };

  const reveal = () => {
    clearInterval(poll);
    clearTimeout(guard);
    poll = 0;
    guard = 0;
    root.classList.remove("bq-pick");
  };

  const conceal = () => {
    try {
      if (!drawerOpen()) return;
      clearInterval(poll);
      clearTimeout(guard);
      poll = 0;
      root.classList.add("bq-pick");
      guard = setTimeout(() => {
        if (document.visibilityState === "visible") reveal();
      }, 2500);
    } catch {}
  };

  globalThis.__bqPickEnd = (ok) => {
    if (!root.classList.contains("bq-pick")) return;
    if (!ok) return reveal();
    clearInterval(poll);
    clearTimeout(guard);
    const t = Date.now();
    poll = setInterval(() => {
      if (!drawerOpen()) {
        clearInterval(poll);
        poll = 0;
        setTimeout(reveal, 500);
      } else if (Date.now() - t > 8000) {
        reveal();
      }
    }, 80);
  };

  const fix = (i) => {
    try {
      if (i && i.tagName === "INPUT" && i.type === "file" && !i.webkitdirectory && !i.hasAttribute("capture")) {
        i.multiple = true;
      }
    } catch {}
  };

  const click = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () {
    fix(this);
    if (this.type === "file") conceal();
    return click.apply(this, arguments);
  };
  document.addEventListener("click", (e) => fix(e.target), true);
})();
