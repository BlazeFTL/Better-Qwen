(() => {
  const BQ = (globalThis.BQ = globalThis.BQ || {});
  const api = globalThis.__bqApi ?? globalThis.browser ?? globalThis.chrome;
  const S = { mode: "file", token: "" };

  try {
    Promise.resolve(api.storage.local.get(["mode", "token"])).then((r) => {
      S.mode = r.mode === "text" ? "text" : "file";
      S.token = r.token || "";
    });
  } catch {}

  const save = () => {
    try {
      api.storage.local.set({ mode: S.mode, token: S.token });
    } catch {}
  };

  const html = (h) => {
    const t = document.createElement("template");
    t.innerHTML = h.trim();
    return t.content.firstElementChild;
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const kb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");

  const svg = (d, extra = "") =>
    `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
  const ICON = {
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    file: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M12 12v6M9 15h6"/>'),
    folder: svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 11v5M9.5 13.5h5"/>'),
    git: svg('<circle cx="6" cy="6" r="2.2"/><circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="8" r="2.2"/><path d="M6 8.2v7.6M18 10.2c0 4-6 3-11 6"/>'),
    globe: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),
    more: svg('<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>'),
    chev: svg('<path d="M9 6l6 6-6 6"/>', 'class="bq-chev"')
  };

  const FORGES = {
    github: { title: "GitHub Repo", ph: "https://github.com/owner/repo or owner/repo" },
    gitlab: { title: "GitLab Repo", ph: "https://gitlab.com/group/project or group/project" },
    codeberg: { title: "Codeberg Repo", ph: "https://codeberg.org/owner/repo or owner/repo" },
    huggingface: { title: "HuggingFace Repo", ph: "https://huggingface.co/owner/model or owner/model" },
    web: { title: "Fetch Web Page", ph: "https://example.com/article" }
  };

  let toastEl = null;
  let toastT = 0;
  function toast(msg, ms = 2800, err = false) {
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.id = "bq-toast";
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.className = (err ? "bq-err " : "") + "show";
    clearTimeout(toastT);
    if (ms) toastT = setTimeout(() => toastEl.classList.remove("show"), ms);
  }

  let menu = null;
  let scope = null;

  async function deliver(res) {
    if (S.mode === "text") {
      BQ.qwen.insertText(res.text, scope);
      toast(`Inserted ${kb(res.text.length)} into message`);
      return;
    }
    const f = new File([res.text], res.name, { type: /\.md$/.test(res.name) ? "text/markdown" : "text/plain" });
    await BQ.qwen.attach([f], scope);
    toast(`Attached ${res.name} (${kb(f.size)})`);
  }

  async function runPick(fn) {
    try {
      const res = await fn((t) => toast(t, 0));
      if (res) await deliver(res);
      else if (toastEl) toastEl.classList.remove("show");
    } catch (e) {
      toast((e && e.message) || String(e), 4500, true);
    }
  }

  function pickFiles(dir) {
    const i = document.createElement("input");
    i.type = "file";
    i.multiple = true;
    if (dir) i.webkitdirectory = true;
    i.hidden = true;
    document.body.appendChild(i);
    i.addEventListener("cancel", () => i.remove());
    i.addEventListener("change", () => {
      const files = [...i.files];
      i.remove();
      if (!files.length) return;
      runPick((onStatus) => {
        onStatus("Reading files…");
        return BQ.readers.folder(files, { onStatus });
      });
    });
    i.click();
  }

  function pickFolder() {
    if (!BQ.android) return pickFiles(true);
    runPick(async (onStatus) => {
      const files = await BQ.android.pickFolder(onStatus);
      if (!files) return null;
      if (!files.length) throw new Error("No supported text files found.");
      return BQ.readers.folder(files, { onStatus });
    });
  }

  function dialog(kind) {
    const cfg = FORGES[kind];
    const gh =
      kind === "github"
        ? `<input class="bq-input" id="bq-token" type="password" autocomplete="off" placeholder="GitHub token (optional, for private repos)" value="${esc(S.token)}"><label class="bq-check"><input type="checkbox" id="bq-commits"><span>Include commit history</span><input class="bq-num" id="bq-ncommits" type="number" min="1" max="100" value="30"></label>`
        : "";
    const ov = html(
      `<div id="bq-overlay"><div class="bq-card" role="dialog" aria-modal="true"><div class="bq-title">${esc(cfg.title)}</div><input class="bq-input" id="bq-url" type="url" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="${esc(cfg.ph)}">${gh}<div class="bq-status" id="bq-status"></div><div class="bq-actions"><button type="button" class="bq-btn" data-x="close">Close</button><button type="button" class="bq-btn bq-primary" data-x="go">Fetch</button></div></div></div>`
    );
    document.body.appendChild(ov);
    const $ = (s) => ov.querySelector(s);
    const status = $("#bq-status");
    const goBtn = $('[data-x="go"]');
    const setStatus = (t, err) => {
      status.textContent = t;
      status.className = "bq-status" + (err ? " bq-err" : "");
    };
    const close = () => ov.remove();
    let busy = false;

    async function go() {
      if (busy) return;
      const val = $("#bq-url").value.trim();
      if (!val) return setStatus("Enter a URL.", true);
      busy = true;
      goBtn.disabled = true;
      setStatus("Starting…");
      try {
        const opts = { onStatus: (t) => setStatus(t) };
        if (kind === "github") {
          const tk = $("#bq-token").value.trim();
          if (tk !== S.token) {
            S.token = tk;
            save();
          }
          opts.token = tk;
          opts.commits = $("#bq-commits").checked ? Math.min(100, Math.max(1, Number($("#bq-ncommits").value) || 30)) : 0;
        }
        const res = await BQ.readers[kind](val, opts);
        setStatus("Attaching…");
        await deliver(res);
        close();
      } catch (e) {
        setStatus((e && e.message) || String(e), true);
      } finally {
        busy = false;
        goBtn.disabled = false;
      }
    }

    ov.addEventListener(
      "keydown",
      (e) => {
        e.stopPropagation();
        if (e.key === "Enter") {
          e.preventDefault();
          go();
        } else if (e.key === "Escape") close();
      },
      true
    );
    ov.addEventListener("click", (e) => {
      if (e.target === ov || e.target.dataset.x === "close") close();
      else if (e.target.dataset.x === "go") go();
    });
    setTimeout(() => $("#bq-url").focus(), 30);
  }

  function closeMenu() {
    if (menu) menu.remove();
    menu = null;
    document.removeEventListener("pointerdown", outside, true);
    document.removeEventListener("keydown", onKey, true);
  }
  function outside(e) {
    if (menu && !menu.contains(e.target) && !e.target.closest(".bq-plus")) closeMenu();
  }
  function onKey(e) {
    if (e.key === "Escape") closeMenu();
  }

  function openMenu(btn, sc) {
    closeMenu();
    scope = sc;
    const m = html(
      `<div id="bq-menu" role="menu">
<button type="button" class="bq-item" data-act="file">${ICON.file}<span>Upload File</span></button>
<button type="button" class="bq-item" data-act="folder">${ICON.folder}<span>Upload Folder</span></button>
<div class="bq-sep"></div>
<button type="button" class="bq-item" data-act="github">${ICON.git}<span>GitHub Repo</span></button>
<button type="button" class="bq-item" data-act="web">${ICON.globe}<span>Fetch Web Page</span></button>
<button type="button" class="bq-item" data-act="other">${ICON.more}<span>Other</span>${ICON.chev}</button>
<div class="bq-sub" hidden>
<button type="button" class="bq-item" data-act="zip"><span>ZIP / Multiple Files</span></button>
<button type="button" class="bq-item" data-act="gitlab"><span>GitLab Repo</span></button>
<button type="button" class="bq-item" data-act="codeberg"><span>Codeberg Repo</span></button>
<button type="button" class="bq-item" data-act="huggingface"><span>HuggingFace Repo</span></button>
</div>
<div class="bq-sep"></div>
<div class="bq-mode"><span>Attach as</span><div><button type="button" data-mode="file">File</button><button type="button" data-mode="text">Text</button></div></div>
</div>`
    );
    const sub = m.querySelector(".bq-sub");
    const paint = () => m.querySelectorAll("[data-mode]").forEach((b) => b.classList.toggle("on", b.dataset.mode === S.mode));
    paint();
    m.addEventListener("click", (e) => {
      const mb = e.target.closest("[data-mode]");
      if (mb) {
        S.mode = mb.dataset.mode;
        save();
        paint();
        return;
      }
      const it = e.target.closest("[data-act]");
      if (!it) return;
      const act = it.dataset.act;
      if (act === "other") {
        sub.hidden = !sub.hidden;
        it.classList.toggle("open", !sub.hidden);
        return;
      }
      closeMenu();
      if (act === "file") BQ.qwen.openPicker(scope).catch((err) => toast(err.message, 3500, true));
      else if (act === "folder") pickFolder();
      else if (act === "zip") pickFiles(false);
      else dialog(act);
    });
    document.body.appendChild(m);
    menu = m;
    const r = btn.getBoundingClientRect();
    const w = m.offsetWidth;
    m.style.left = Math.min(Math.max(8, r.right - w), innerWidth - w - 8) + "px";
    if (m.offsetHeight + 16 > r.top && innerHeight - r.bottom > r.top) {
      m.style.top = r.bottom + 8 + "px";
      m.style.maxHeight = innerHeight - r.bottom - 16 + "px";
    } else {
      m.style.bottom = innerHeight - r.top + 8 + "px";
      m.style.maxHeight = r.top - 16 + "px";
    }
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", onKey, true);
  }

  BQ.ui = {
    back() {
      if (menu) {
        closeMenu();
        return true;
      }
      const ov = document.getElementById("bq-overlay");
      if (ov) {
        ov.remove();
        return true;
      }
      return false;
    },
    makeButton(sc) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "bq-plus";
      b.setAttribute("aria-label", "Better Qwen");
      b.innerHTML = ICON.plus;
      b.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        menu ? closeMenu() : openMenu(b, sc);
      });
      return b;
    }
  };
})();
