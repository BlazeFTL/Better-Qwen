(() => {
  const BQ = globalThis.BQ;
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
