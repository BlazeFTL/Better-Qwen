(() => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
          for (const f of files) {
            try {
              const dt = new DataTransfer();
              dt.items.add(f);
              i.files = dt.files;
              i.dispatchEvent(new Event("change", { bubbles: true }));
            } catch {}
            await sleep(800);
          }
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
