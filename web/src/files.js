(() => {
  let last = null;

  const fix = (i) => {
    try {
      if (i && i.tagName === "INPUT" && i.type === "file" && !i.webkitdirectory && !i.hasAttribute("capture")) {
        i.multiple = true;
        last = i;
      }
    } catch {}
  };

  const click = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () {
    fix(this);
    return click.apply(this, arguments);
  };
  document.addEventListener("click", (e) => fix(e.target), true);

  const note = (m) => {
    try {
      window.BQNative.notify(m);
    } catch {}
  };

  globalThis.__bqPicked = (list, token) => {
    const input = last && last.isConnected ? last : document.querySelector("input#filesUpload");
    if (!input || !Array.isArray(list) || !list.length) return false;
    (async () => {
      const files = [];
      let bad = 0;
      for (const m of list) {
        try {
          const r = await fetch("/__bq/file?t=" + token + "&id=" + m.id, { cache: "no-store" });
          if (!r.ok) throw new Error(String(r.status));
          files.push(new File([await r.blob()], m.name, { type: m.type || "" }));
        } catch {
          bad++;
        }
      }
      if (bad) note("Could not read " + bad + " of " + list.length + " files");
      if (!files.length) return;
      try {
        const dt = new DataTransfer();
        files.forEach((f) => dt.items.add(f));
        input.multiple = true;
        input.files = dt.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
      } catch (e) {
        note("Attach failed: " + ((e && e.message) || e));
      }
    })();
    return true;
  };
})();
