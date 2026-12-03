(() => {
  const BQ = (globalThis.BQ = globalThis.BQ || {});
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function waitFor(fn, ms, step = 50) {
    const t = Date.now();
    for (;;) {
      const v = fn();
      if (v) return v;
      if (Date.now() - t > ms) return null;
      await sleep(step);
    }
  }

  function area(scope) {
    if (scope && scope.isConnected) return scope;
    return document.querySelector(".message-input-container-area") || document;
  }

  function fileInput(scope) {
    const a = area(scope);
    return (
      a.querySelector("input[type=file]#filesUpload") ||
      a.querySelector("input[type=file]") ||
      document.querySelector("input#filesUpload")
    );
  }

  function uploadItem() {
    const drawer = [...document.querySelectorAll(".mode-selector-drawer-control-item")].filter((x) => !/disabled/.test(x.className));
    if (drawer.length) return drawer[drawer.length - 1];
    return [...document.querySelectorAll(".mode-select-common-item")].find((x) => /upload|attach/i.test(x.textContent || "")) || null;
  }

  function arm(input) {
    const s = { hit: false };
    const h = (e) => {
      s.hit = true;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    input.addEventListener("click", h, true);
    s.off = () => input.removeEventListener("click", h, true);
    return s;
  }

  async function trigger(scope, guard) {
    const btn = area(scope).querySelector(".mode-select-open");
    if (!btn) return false;
    btn.click();
    const found = await waitFor(() => (guard && guard.hit) || uploadItem(), 1800);
    if (found && found !== true) found.click();
    return true;
  }

  async function attach(files, scope) {
    const input = fileInput(scope);
    if (!input) throw new Error("Qwen upload input not found.");
    const g = arm(input);
    try {
      await trigger(scope, g);
      if (!g.hit) await waitFor(() => g.hit, 1200);
      const dt = new DataTransfer();
      files.forEach((f) => dt.items.add(f));
      input.files = dt.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await sleep(200);
    } finally {
      g.off();
    }
  }

  async function openPicker(scope) {
    const ok = await trigger(scope, null);
    if (!ok) {
      const i = fileInput(scope);
      if (i) i.click();
    }
  }

  function insertText(text, scope) {
    const a = area(scope);
    const ta = a.querySelector("textarea.message-input-textarea") || document.querySelector("textarea.message-input-textarea");
    if (!ta) throw new Error("Message box not found.");
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
    set.call(ta, ta.value ? ta.value + "\n\n" + text : text);
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    ta.focus();
  }

  BQ.qwen = { attach, openPicker, insertText };
})();
