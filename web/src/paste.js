(() => {
  "use strict";

  const MIN_CHARS = 1000;
  const SEL = '[class*="message-input"]';
  let busy = false;

  const findManager = (el) => {
    const key = Object.keys(el).find((k) => k.startsWith("__reactFiber$"));
    let fiber = key ? el[key] : null;
    while (fiber) {
      const props = fiber.memoizedProps;
      if (props && typeof props === "object") {
        const direct = props.filesManager;
        if (direct && typeof direct.addFile === "function") return direct;
        for (const v of Object.values(props)) {
          if (v && typeof v === "object" && typeof v.addFile === "function") return v;
        }
      }
      fiber = fiber.return;
    }
    return null;
  };

  const insertText = (el, text) => {
    el.focus();
    if (document.execCommand("insertText", false, text)) return;
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
    const s = el.selectionStart;
    const e = el.selectionEnd;
    set.call(el, el.value.slice(0, s) + text + el.value.slice(e));
    el.selectionStart = el.selectionEnd = s + text.length;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  };

  const present = (name) => (document.body ? document.body.textContent : "").includes(name);

  const viaPaste = (target, file) => {
    const dt = new DataTransfer();
    dt.items.add(file);
    const ev = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true });
    if (!ev.clipboardData) Object.defineProperty(ev, "clipboardData", { value: dt });
    busy = true;
    try {
      target.dispatchEvent(ev);
    } finally {
      busy = false;
    }
    setTimeout(() => {
      if (!present(file.name)) insertText(target, file.__text);
    }, 600);
  };

  document.addEventListener(
    "paste",
    (e) => {
      if (busy || !e.isTrusted) return;
      const target = e.target;
      if (!target || !target.closest || !target.closest(SEL)) return;
      const cd = e.clipboardData;
      if (!cd) return;
      if (Array.from(cd.items || []).some((i) => i.kind === "file")) return;
      const text = cd.getData("text/plain");
      if (!text || text.length < MIN_CHARS) return;

      e.preventDefault();
      e.stopImmediatePropagation();

      const file = new File([text], `Pasted_Text_${Date.now()}.txt`, { type: "text/plain" });
      const manager = findManager(target);

      if (manager) {
        let result;
        try {
          result = Promise.resolve(manager.addFile(file, "default"));
        } catch (err) {
          result = Promise.reject(err);
        }
        result
          .then((ok) => {
            if (ok === false && !present(file.name)) insertText(target, text);
          })
          .catch(() => {
            if (!present(file.name)) insertText(target, text);
          });
        return;
      }

      file.__text = text;
      try {
        viaPaste(target, file);
      } catch (err) {
        insertText(target, text);
      }
    },
    true
  );
})();
