(function(){if(window.top!==window||window.__bqLoaded)return;window.__bqLoaded=1;
(() => {
  const TOKEN = "__BQ_TOKEN__";
  const CHAN = "__BQ_CHAN__";
  const nativeFetch = window.fetch.bind(window);
  const BQ = (globalThis.BQ = globalThis.BQ || {});

  const fake = new WeakMap();
  const nts = Function.prototype.toString;
  const tsp = new Proxy(nts, {
    apply: (t, th, a) => {
      const s = fake.get(th);
      return s !== undefined ? s : Reflect.apply(t, th, a);
    }
  });
  fake.set(tsp, nts.call(nts));
  Object.defineProperty(Function.prototype, "toString", { value: tsp, writable: true, configurable: true, enumerable: false });

  BQ.hook = (proto, name, fn) => {
    let o = proto;
    let d;
    while (o && !(d = Object.getOwnPropertyDescriptor(o, name))) o = Object.getPrototypeOf(o);
    if (!d || typeof d.value !== "function") return;
    const orig = d.value;
    const p = new Proxy(orig, { apply: (t, th, a) => fn(t, th, a) });
    fake.set(p, tsp.call(orig));
    Object.defineProperty(o, name, { ...d, value: p });
  };

  let NATIVE = null;
  const pend = new Map();
  let seq = 0;

  const chan = () => {
    if (NATIVE) return NATIVE;
    const n = window[CHAN];
    if (!n) return null;
    try {
      delete window[CHAN];
    } catch {}
    n.onmessage = (e) => {
      try {
        const m = JSON.parse(e.data);
        const r = pend.get(m.id);
        if (r) {
          pend.delete(m.id);
          r(m.v);
        }
      } catch {}
    };
    return (NATIVE = n);
  };
  chan();

  const call = (a, d) =>
    new Promise((res) => {
      const n = chan();
      if (!n) return res(null);
      const id = ++seq;
      pend.set(id, res);
      try {
        n.postMessage(JSON.stringify({ a, id, d }));
      } catch {
        pend.delete(id);
        res(null);
      }
    });

  function toB64(blob) {
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result).split(",")[1] || "");
      r.onerror = () => rej(r.error);
      r.readAsDataURL(blob);
    });
  }

  async function bqFetch(m) {
    const q = new URLSearchParams({
      u: m.url,
      max: String(m.maxBytes || 60e6),
      to: String(m.timeout || 60000)
    });
    try {
      const r = await nativeFetch("/__bq/fetch?" + q.toString(), {
        cache: "no-store",
        credentials: "omit",
        headers: { "X-BQ-T": TOKEN, "X-BQ-H": JSON.stringify(m.headers || {}) }
      });
      const err = r.headers.get("X-BQ-Error");
      if (err) return { ok: false, status: 0, error: decodeURIComponent(err) };
      const status = Number(r.headers.get("X-BQ-Status")) || 0;
      const blob = await r.blob();
      return {
        ok: status >= 200 && status < 300,
        status,
        url: decodeURIComponent(r.headers.get("X-BQ-Url") || m.url),
        type: r.headers.get("X-BQ-Type") || "",
        b64: await toB64(blob)
      };
    } catch (e) {
      return { ok: false, status: 0, error: String((e && e.message) || e) };
    }
  }

  const KEY = "bq:storage";
  const read = () => {
    try {
      return JSON.parse(localStorage.getItem(KEY) || "{}");
    } catch {
      return {};
    }
  };
  const write = (d) => {
    try {
      localStorage.setItem(KEY, JSON.stringify(d));
    } catch {}
  };

  globalThis.__bqApi = {
    runtime: {
      sendMessage: async (m) => (m && m.type === "bq-fetch" ? bqFetch(m) : undefined)
    },
    storage: {
      local: {
        get: async (keys) => {
          const d = read();
          if ("token" in d && chan()) {
            const t = d.token;
            delete d.token;
            write(d);
            if (t) await call("tokset", { v: String(t) });
          }
          const out = {};
          for (const k of Array.isArray(keys) ? keys : [keys]) {
            if (k === "token") out.token = (await call("tokget")) || "";
            else if (k in d) out[k] = d[k];
          }
          return out;
        },
        set: async (o) => {
          const { token, ...rest } = o;
          if (token !== undefined) await call("tokset", { v: String(token) });
          write(Object.assign(read(), rest));
        }
      }
    }
  };

  BQ.android = {
    async pickFolder(onStatus) {
      const info = await call("pick");
      if (!info) return null;
      const R = BQ.readers._;
      const sel = info.files.filter((f) => R.included(f.path) && f.size <= R.MAX_FILE);
      const out = new Array(sel.length);
      let next = 0;
      let done = 0;
      await Promise.all(
        Array.from({ length: Math.min(8, sel.length) }, async () => {
          while (next < sel.length) {
            const k = next++;
            const f = sel[k];
            try {
              const r = await nativeFetch("/__bq/file?id=" + f.id, { cache: "no-store", headers: { "X-BQ-T": TOKEN } });
              const file = new File([await r.blob()], f.path.split("/").pop());
              Object.defineProperty(file, "webkitRelativePath", { value: info.name + "/" + f.path });
              out[k] = file;
            } catch {}
            done++;
            if (onStatus && done % 20 === 0) onStatus("Reading " + done + "/" + sel.length);
          }
        })
      );
      return out.filter(Boolean);
    }
  };

  function saveUrl(href, name, type) {
    return nativeFetch(href)
      .then((r) => r.blob())
      .then(async (b) => call("save", { name: name || "download", mime: b.type || type || "application/octet-stream", b64: await toB64(b) }))
      .catch(() => {});
  }
  BQ.saveUrl = saveUrl;

  const blobLike = (h) => /^(blob:|data:)/.test(h || "");

  BQ.hook(HTMLElement.prototype, "click", (t, th, a) => {
    if (th instanceof HTMLAnchorElement && th.hasAttribute("download") && blobLike(th.href)) {
      saveUrl(th.href, th.getAttribute("download"));
      return;
    }
    return Reflect.apply(t, th, a);
  });

  document.addEventListener(
    "click",
    (e) => {
      const a = e.target && e.target.closest ? e.target.closest("a[download]") : null;
      if (a && blobLike(a.href)) {
        e.preventDefault();
        e.stopPropagation();
        saveUrl(a.href, a.getAttribute("download"));
      }
    },
    true
  );
})();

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

(() => {
  const BQ = (globalThis.BQ = globalThis.BQ || {});
  const td = new TextDecoder("utf-8");

  async function inflate(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  function list(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let e = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65558); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) {
        e = i;
        break;
      }
    }
    if (e < 0) throw new Error("Not a valid ZIP file.");
    const count = dv.getUint16(e + 10, true);
    let off = dv.getUint32(e + 16, true);
    const out = [];
    for (let n = 0; n < count; n++) {
      if (dv.getUint32(off, true) !== 0x02014b50) break;
      const flags = dv.getUint16(off + 8, true);
      const method = dv.getUint16(off + 10, true);
      const csize = dv.getUint32(off + 20, true);
      const usize = dv.getUint32(off + 24, true);
      const nl = dv.getUint16(off + 28, true);
      const xl = dv.getUint16(off + 30, true);
      const cl = dv.getUint16(off + 32, true);
      const lho = dv.getUint32(off + 42, true);
      const name = td.decode(u8.subarray(off + 46, off + 46 + nl));
      out.push({ name, method, csize, usize, lho, dir: name.endsWith("/"), enc: (flags & 1) === 1 });
      off += 46 + nl + xl + cl;
    }
    return out;
  }

  async function read(u8, ent) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const nl = dv.getUint16(ent.lho + 26, true);
    const xl = dv.getUint16(ent.lho + 28, true);
    const start = ent.lho + 30 + nl + xl;
    const raw = u8.subarray(start, start + ent.csize);
    if (ent.method === 0) return raw;
    if (ent.method === 8) return inflate(raw);
    throw new Error("Unsupported ZIP compression.");
  }

  BQ.zip = { list, read };
})();

(() => {
  const BQ = (globalThis.BQ = globalThis.BQ || {});

  const DROP = "script,style,noscript,template,svg,canvas,iframe,button,input,select,textarea,nav,footer,aside,dialog,[role=navigation],[role=banner],[role=contentinfo],[aria-hidden=true],[hidden]";
  const BLOCK = new Set(["div", "section", "article", "main", "header", "figure", "figcaption", "details", "summary", "dl", "dt", "dd", "address", "fieldset", "tr", "thead", "tbody", "tfoot", "center", "body", "html", "li"]);

  const abs = (u, base) => {
    try {
      return new URL(u, base).href;
    } catch {
      return u;
    }
  };
  const textLen = (n) => (n.textContent || "").replace(/\s+/g, " ").trim().length;

  function pickMain(doc) {
    const arts = [...doc.querySelectorAll("article,main,[role=main]")].sort((a, b) => textLen(b) - textLen(a));
    if (arts[0] && textLen(arts[0]) > 400) return arts[0];
    const m = new Map();
    for (const p of doc.querySelectorAll("p,pre")) {
      const l = textLen(p);
      if (l < 25) continue;
      const a = p.parentElement;
      if (!a) continue;
      m.set(a, (m.get(a) || 0) + l);
      const g = a.parentElement;
      if (g) m.set(g, (m.get(g) || 0) + l / 2);
    }
    let best = null;
    let bs = 0;
    for (const [k, v] of m) {
      if (v > bs) {
        bs = v;
        best = k;
      }
    }
    return best || doc.body;
  }

  function walk(n, base) {
    if (n.nodeType === 3) return n.nodeValue.replace(/\s+/g, " ");
    if (n.nodeType !== 1) return "";
    const t = n.tagName.toLowerCase();
    const kids = () => [...n.childNodes].map((c) => walk(c, base)).join("");
    switch (t) {
      case "h1":
      case "h2":
      case "h3":
      case "h4":
      case "h5":
      case "h6": {
        const s = kids().trim().replace(/\n+/g, " ");
        return s ? `\n\n${"#".repeat(Number(t[1]))} ${s}\n\n` : "";
      }
      case "p": {
        const s = kids().trim();
        return s ? `\n\n${s}\n\n` : "";
      }
      case "br":
        return "  \n";
      case "hr":
        return "\n\n---\n\n";
      case "strong":
      case "b": {
        const s = kids();
        return s.trim() ? `**${s.trim()}**` : s;
      }
      case "em":
      case "i": {
        const s = kids();
        return s.trim() ? `*${s.trim()}*` : s;
      }
      case "code": {
        const s = n.textContent;
        return s ? "`" + s.replace(/`/g, "\\`") + "`" : "";
      }
      case "pre": {
        const c = n.querySelector("code");
        const cls = ((c && c.className) || n.className || "").toString();
        const lang = (cls.match(/(?:language|lang)-([\w+#-]+)/) || [])[1] || "";
        const code = (c || n).textContent.replace(/\n+$/, "");
        return `\n\n\`\`\`${lang}\n${code}\n\`\`\`\n\n`;
      }
      case "a": {
        const s = kids().trim();
        const h = n.getAttribute("href");
        if (!s) return "";
        if (!h || h.startsWith("#") || /^javascript:/i.test(h)) return s;
        return `[${s}](${abs(h, base)})`;
      }
      case "img": {
        const src = n.getAttribute("src") || n.getAttribute("data-src");
        if (!src || src.startsWith("data:")) return "";
        return `![${n.getAttribute("alt") || ""}](${abs(src, base)})`;
      }
      case "ul":
      case "ol": {
        const items = [...n.children].filter((c) => c.tagName === "LI");
        let i = Number(n.getAttribute("start")) || 1;
        const lines = items.map((li) => {
          const prefix = t === "ol" ? `${i++}. ` : "- ";
          const body = [...li.childNodes].map((c) => walk(c, base)).join("").trim().replace(/\n{2,}/g, "\n");
          return prefix + body.replace(/\n/g, "\n" + " ".repeat(prefix.length));
        });
        return lines.length ? `\n\n${lines.join("\n")}\n\n` : "";
      }
      case "blockquote": {
        const s = kids().trim();
        return s ? "\n\n" + s.split("\n").map((l) => "> " + l).join("\n") + "\n\n" : "";
      }
      case "table": {
        const rows = [...n.querySelectorAll("tr")].map((tr) =>
          [...tr.children]
            .filter((c) => /^(td|th)$/i.test(c.tagName))
            .map((c) => walk(c, base).replace(/\s*\n\s*/g, " ").replace(/\|/g, "\\|").trim())
        );
        const w = Math.max(0, ...rows.map((r) => r.length));
        if (!w || !rows.length) return "";
        const pad = (r) => r.concat(Array(w - r.length).fill(""));
        const lines = [
          "| " + pad(rows[0]).join(" | ") + " |",
          "| " + Array(w).fill("---").join(" | ") + " |",
          ...rows.slice(1).map((r) => "| " + pad(r).join(" | ") + " |")
        ];
        return `\n\n${lines.join("\n")}\n\n`;
      }
      default: {
        if (BLOCK.has(t)) {
          const s = kids().trim();
          return s ? `\n\n${s}\n\n` : "";
        }
        return kids();
      }
    }
  }

  const clean = (s) =>
    s
      .replace(/\u00a0/g, " ")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

  function fromHtml(html, url) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const meta = (sel) => {
      const el = doc.querySelector(sel);
      return el ? (el.getAttribute("content") || "").trim() : "";
    };
    const title =
      meta('meta[property="og:title"]') ||
      (doc.title || "").trim() ||
      ((doc.querySelector("h1") || {}).textContent || "").trim();
    const author = meta('meta[name="author"]') || meta('meta[property="article:author"]');
    const site = meta('meta[property="og:site_name"]');
    const baseEl = doc.querySelector("base[href]");
    const base = baseEl ? abs(baseEl.getAttribute("href"), url) : url;
    doc.querySelectorAll(DROP).forEach((e) => e.remove());
    const root = pickMain(doc);
    return { title, author, site, markdown: clean(walk(root, base)) };
  }

  BQ.md = { fromHtml };
})();

(() => {
  const BQ = (globalThis.BQ = globalThis.BQ || {});

  const MAX_FILE = 1500000;
  const MAX_TOTAL = 6000000;
  const MAX_ARCHIVE = 80000000;

  const SKIP_DIRS = new Set(["node_modules", ".git", ".idea", ".vscode", ".vs", "dist", "build", "out", "target", "bin", "obj", "__pycache__", ".next", ".nuxt", ".gradle", ".venv", "venv", "vendor", "Pods", ".cache", "coverage", ".dart_tool"]);
  const SKIP_FILES = new Set(["package-lock.json", "yarn.lock", "pnpm-lock.yaml", "composer.lock", "Gemfile.lock", "Cargo.lock", "poetry.lock", "go.sum", "gradlew", "gradlew.bat", ".DS_Store", "Thumbs.db"]);
  const BIN = new Set(
    "png jpg jpeg gif bmp ico webp avif heic mp3 mp4 avi mov mkv flv wav ogg webm m4a exe dll so dylib o a lib apk aab dex zip tar gz bz2 7z rar xz jar class woff woff2 ttf otf eot pdf doc docx xls xlsx ppt pptx pyc db sqlite sqlite3 safetensors bin pt pth ckpt onnx gguf h5 npz npy parquet arrow tflite pb msgpack mo icns psd ai".split(" ")
  );

  const ext = (n) => {
    const i = n.lastIndexOf(".");
    return i < 0 ? "" : n.slice(i + 1).toLowerCase();
  };

  function included(path) {
    const seg = path.split("/");
    const name = seg[seg.length - 1];
    for (let i = 0; i < seg.length - 1; i++) if (SKIP_DIRS.has(seg[i])) return false;
    if (SKIP_FILES.has(name)) return false;
    if (/\.min\.(js|css)$|\.map$|\.lock$/i.test(name)) return false;
    return !BIN.has(ext(name));
  }

  function isText(u8) {
    const n = Math.min(u8.length, 8000);
    for (let i = 0; i < n; i++) if (u8[i] === 0) return false;
    return true;
  }

  const dec = (u8) => new TextDecoder("utf-8").decode(u8).replace(/^\uFEFF/, "");

  function fromB64(b) {
    const s = atob(b);
    const u = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    return u;
  }

  async function bg(url, opts = {}) {
    const api = globalThis.__bqApi ?? globalThis.browser ?? globalThis.chrome;
    const r = await api.runtime.sendMessage({ type: "bq-fetch", url, ...opts });
    if (!r) throw new Error("No response from extension background.");
    return r;
  }

  function httpError(r, hint) {
    if (r.error) return new Error(r.error);
    if (r.status === 404) return new Error(hint || "Not found (HTTP 404).");
    if (r.status === 401 || r.status === 403 || r.status === 429) {
      return new Error(`Access denied or rate limited (HTTP ${r.status}).` + (hint ? ` ${hint}` : ""));
    }
    return new Error(`Request failed (HTTP ${r.status}).`);
  }

  async function download(url, headers, hint) {
    const r = await bg(url, { headers, maxBytes: MAX_ARCHIVE, timeout: 120000 });
    if (!r.ok) throw httpError(r, hint);
    return fromB64(r.b64);
  }

  async function json(url, hint, headers = {}) {
    const r = await bg(url, { headers: { Accept: "application/json", ...headers }, maxBytes: 20e6 });
    if (!r.ok) throw httpError(r, hint);
    return JSON.parse(dec(fromB64(r.b64)));
  }

  async function mapLimit(items, limit, fn) {
    const out = new Array(items.length);
    let i = 0;
    await Promise.all(
      Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (i < items.length) {
          const k = i++;
          out[k] = await fn(items[k], k);
        }
      })
    );
    return out;
  }

  function tree(paths) {
    const root = {};
    for (const p of paths) {
      let n = root;
      for (const s of p.split("/")) n = n[s] = n[s] || {};
    }
    const lines = [];
    (function walk(n, pre) {
      const keys = Object.keys(n).sort((a, b) => {
        const da = Object.keys(n[a]).length > 0;
        const db = Object.keys(n[b]).length > 0;
        return da !== db ? (da ? -1 : 1) : a.localeCompare(b);
      });
      keys.forEach((k, i) => {
        const last = i === keys.length - 1;
        const dir = Object.keys(n[k]).length > 0;
        lines.push(pre + (last ? "└── " : "├── ") + k + (dir ? "/" : ""));
        if (dir) walk(n[k], pre + (last ? "    " : "│   "));
      });
    })(root, "");
    return lines.slice(0, 2000).join("\n") + (lines.length > 2000 ? "\n…" : "");
  }

  function render(entries, meta) {
    const rank = (p) => (/^readme/i.test(p) ? 0 : 1);
    entries.sort((a, b) => rank(a.path) - rank(b.path) || a.path.localeCompare(b.path));
    let out =
      `Source: ${meta.source}\n` +
      (meta.ref ? `Ref: ${meta.ref}\n` : "") +
      (meta.sub ? `Path: ${meta.sub}\n` : "") +
      `Files: ${entries.length}\n\nDirectory structure:\n${tree(entries.map((e) => e.path))}\n`;
    let used = 0;
    const omitted = [];
    for (const e of entries) {
      const block = `\n================================================\nFILE: ${e.path}\n================================================\n${e.text}\n`;
      if (used + block.length > MAX_TOTAL) {
        omitted.push(e.path);
        continue;
      }
      used += block.length;
      out += block;
    }
    if (omitted.length) {
      out += `\n[Omitted ${omitted.length} file(s) over the size budget]\n` + omitted.slice(0, 200).join("\n") + "\n";
    }
    return out;
  }

  async function fromZip(u8, { sub = "", onStatus } = {}) {
    const list = BQ.zip.list(u8).filter((e) => !e.dir && !e.enc && (e.method === 0 || e.method === 8));
    const tops = new Set(list.map((e) => e.name.split("/")[0]));
    const strip = tops.size === 1 && list.every((e) => e.name.includes("/")) ? [...tops][0] + "/" : "";
    const sp = sub ? sub.replace(/^\/+|\/+$/g, "") + "/" : "";
    const cand = list
      .map((e) => ({ e, rel: e.name.slice(strip.length) }))
      .filter(({ e, rel }) => rel.startsWith(sp) && included(rel) && e.usize <= MAX_FILE);
    const out = [];
    let done = 0;
    await mapLimit(cand, 8, async ({ e, rel }) => {
      const b = await BQ.zip.read(u8, e);
      if (isText(b)) out.push({ path: rel.slice(sp.length), text: dec(b) });
      done++;
      if (onStatus && done % 40 === 0) onStatus(`Reading files ${done}/${cand.length}`);
    });
    return out;
  }

  const safeName = (s) => s.replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "files";

  function parseGithub(input) {
    const s = input.trim().replace(/[?#].*$/, "").replace(/\.git$/, "");
    let m = s.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/\s]+)\/([^/\s]+)(?:\/(?:tree|blob)\/([^/\s]+)(?:\/(.*))?)?\/?$/i);
    if (m) return { owner: m[1], repo: m[2].replace(/\.git$/, ""), ref: m[3] || "", sub: (m[4] || "").replace(/\/+$/, "") };
    m = s.match(/^([\w.-]+)\/([\w.-]+)$/);
    if (m) return { owner: m[1], repo: m[2], ref: "", sub: "" };
    return null;
  }

  async function github(input, { token = "", commits = 0, onStatus = () => {} } = {}) {
    const p = parseGithub(input);
    if (!p) throw new Error("Invalid URL. Use https://github.com/owner/repo or owner/repo");
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    onStatus("Downloading archive…");
    const url = token
      ? `https://api.github.com/repos/${p.owner}/${p.repo}/zipball${p.ref ? "/" + encodeURIComponent(p.ref) : ""}`
      : `https://codeload.github.com/${p.owner}/${p.repo}/zip/${p.ref ? encodeURIComponent(p.ref) : "HEAD"}`;
    const u8 = await download(url, headers, "Repository not found. Private repos need a GitHub token.");
    onStatus("Reading files…");
    const entries = await fromZip(u8, { sub: p.sub, onStatus });
    if (!entries.length) throw new Error("No text files found.");
    let text = render(entries, { source: `https://github.com/${p.owner}/${p.repo}`, ref: p.ref || "default branch", sub: p.sub });
    if (commits > 0) {
      onStatus("Fetching commit history…");
      try {
        const list = await json(
          `https://api.github.com/repos/${p.owner}/${p.repo}/commits?per_page=${commits}${p.ref ? "&sha=" + encodeURIComponent(p.ref) : ""}`,
          "Could not fetch commits.",
          headers
        );
        text +=
          "\n================================================\nCOMMIT HISTORY\n================================================\n" +
          list
            .map((c) => `${c.sha.slice(0, 7)} ${String(c.commit.author.date).slice(0, 10)} ${c.commit.author.name}: ${c.commit.message.split("\n")[0]}`)
            .join("\n") +
          "\n";
      } catch (e) {
        text += `\n[Commit history unavailable: ${e.message}]\n`;
      }
    }
    return { name: `${safeName(p.owner + "-" + p.repo)}.txt`, text, count: entries.length };
  }

  function parseGitlab(input) {
    let s = input.trim().replace(/[?#].*$/, "").replace(/\/+$/, "").replace(/\.git$/, "");
    s = s.replace(/^(?:https?:\/\/)?(?:www\.)?gitlab\.com\//i, "");
    if (!s || /^https?:/i.test(s)) return null;
    const [path, rest] = s.split("/-/");
    let ref = "";
    let sub = "";
    if (rest) {
      const m = rest.match(/^(?:tree|blob)\/([^/]+)(?:\/(.*))?$/);
      if (m) {
        ref = m[1];
        sub = m[2] || "";
      }
    }
    if (path.split("/").length < 2) return null;
    return { path, ref, sub };
  }

  async function gitlab(input, { onStatus = () => {} } = {}) {
    const p = parseGitlab(input);
    if (!p) throw new Error("Invalid URL. Use https://gitlab.com/group/project or group/project");
    const enc = encodeURIComponent(p.path);
    let ref = p.ref;
    if (!ref) {
      onStatus("Resolving repository…");
      const j = await json(`https://gitlab.com/api/v4/projects/${enc}`, "GitLab repository not found or private.");
      ref = j.default_branch || "HEAD";
    }
    onStatus("Downloading archive…");
    const u8 = await download(`https://gitlab.com/api/v4/projects/${enc}/repository/archive.zip?sha=${encodeURIComponent(ref)}`, {}, "Archive not found or repository is private.");
    onStatus("Reading files…");
    const entries = await fromZip(u8, { sub: p.sub, onStatus });
    if (!entries.length) throw new Error("No text files found.");
    return {
      name: `${safeName(p.path)}.txt`,
      text: render(entries, { source: `https://gitlab.com/${p.path}`, ref, sub: p.sub }),
      count: entries.length
    };
  }

  function parseCodeberg(input) {
    const s = input.trim().replace(/[?#].*$/, "").replace(/\/+$/, "").replace(/\.git$/, "").replace(/^(?:https?:\/\/)?(?:www\.)?codeberg\.org\//i, "");
    if (!s || /^https?:/i.test(s)) return null;
    const parts = s.split("/");
    if (parts.length < 2) return null;
    let ref = "";
    let sub = "";
    if (parts[2] === "src" && ["branch", "tag", "commit"].includes(parts[3])) {
      ref = parts[4] || "";
      sub = parts.slice(5).join("/");
    }
    return { owner: parts[0], repo: parts[1], ref, sub };
  }

  async function codeberg(input, { onStatus = () => {} } = {}) {
    const p = parseCodeberg(input);
    if (!p) throw new Error("Invalid URL. Use https://codeberg.org/owner/repo or owner/repo");
    const api = `https://codeberg.org/api/v1/repos/${p.owner}/${p.repo}`;
    let ref = p.ref;
    if (!ref) {
      onStatus("Resolving repository…");
      const j = await json(api, "Codeberg repository not found or private.");
      ref = j.default_branch || "main";
    }
    onStatus("Downloading archive…");
    const u8 = await download(`${api}/archive/${encodeURIComponent(ref)}.zip`, {}, "Archive not found or repository is private.");
    onStatus("Reading files…");
    const entries = await fromZip(u8, { sub: p.sub, onStatus });
    if (!entries.length) throw new Error("No text files found.");
    return {
      name: `${safeName(p.owner + "-" + p.repo)}.txt`,
      text: render(entries, { source: `https://codeberg.org/${p.owner}/${p.repo}`, ref, sub: p.sub }),
      count: entries.length
    };
  }

  function parseHf(input) {
    let s = input.trim().replace(/[?#].*$/, "").replace(/\/+$/, "").replace(/^(?:https?:\/\/)?(?:www\.)?huggingface\.co\//i, "");
    let kind = "models";
    let pre = "";
    const m = s.match(/^(datasets|spaces)\/(.+)$/i);
    if (m) {
      kind = m[1].toLowerCase();
      pre = kind + "/";
      s = m[2];
    }
    const parts = s.split("/");
    if (parts.length < 2 || /^https?:/i.test(s)) return null;
    let ref = "main";
    let sub = "";
    if (parts[2] === "tree" || parts[2] === "blob") {
      ref = parts[3] || "main";
      sub = parts.slice(4).join("/");
    }
    return { kind, pre, id: parts[0] + "/" + parts[1], ref, sub };
  }

  async function huggingface(input, { onStatus = () => {} } = {}) {
    const p = parseHf(input);
    if (!p) throw new Error("Invalid URL. Use https://huggingface.co/owner/name or owner/name");
    onStatus("Listing files…");
    const meta = await json(`https://huggingface.co/api/${p.kind}/${p.id}?blobs=true`, "HuggingFace repo not found or gated.");
    const sp = p.sub ? p.sub.replace(/^\/+|\/+$/g, "") + "/" : "";
    const files = (meta.siblings || [])
      .filter((f) => f.rfilename.startsWith(sp) && included(f.rfilename) && (f.size == null || f.size <= MAX_FILE))
      .slice(0, 150);
    const entries = [];
    let done = 0;
    await mapLimit(files, 6, async (f) => {
      const path = f.rfilename.split("/").map(encodeURIComponent).join("/");
      const r = await bg(`https://huggingface.co/${p.pre}${p.id}/resolve/${encodeURIComponent(p.ref)}/${path}`, { maxBytes: MAX_FILE + 1000 });
      if (r.ok) {
        const b = fromB64(r.b64);
        if (isText(b)) entries.push({ path: f.rfilename.slice(sp.length), text: dec(b) });
      }
      onStatus(`Reading files ${++done}/${files.length}`);
    });
    if (!entries.length) throw new Error("No text files found.");
    return {
      name: `${safeName(p.id)}.txt`,
      text: render(entries, { source: `https://huggingface.co/${p.pre}${p.id}`, ref: p.ref, sub: p.sub }),
      count: entries.length
    };
  }

  function decodeBody(u8, type) {
    let cs = (type.match(/charset=["']?([\w-]+)/i) || [])[1];
    if (!cs) {
      const head = new TextDecoder("latin1").decode(u8.subarray(0, 4096));
      cs = (head.match(/<meta[^>]+charset=["']?([\w-]+)/i) || [])[1];
    }
    try {
      return new TextDecoder(cs || "utf-8").decode(u8);
    } catch {
      return dec(u8);
    }
  }

  async function web(input, { onStatus = () => {} } = {}) {
    let url = input.trim();
    if (!/^https?:\/\//i.test(url)) url = "https://" + url;
    try {
      new URL(url);
    } catch {
      throw new Error("Enter a valid URL.");
    }
    onStatus("Fetching page…");
    const r = await bg(url, {
      headers: { Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8" },
      maxBytes: 15e6
    });
    if (!r.ok) throw httpError(r, "Page not found.");
    const type = r.type || "";
    const body = decodeBody(fromB64(r.b64), type);
    let title = "";
    let markdown;
    let author = "";
    let site = "";
    if (/html|xml/i.test(type) || /^\s*<(!doctype|html)/i.test(body)) {
      onStatus("Extracting content…");
      const m = BQ.md.fromHtml(body, r.url);
      ({ title, markdown, author, site } = m);
      if (markdown.length < 80) throw new Error("Page has little readable text (it may need JavaScript to render).");
    } else {
      markdown = body;
    }
    const host = new URL(r.url).hostname;
    const head = [`Title: ${title || host}`, `URL: ${r.url}`, author && `Author: ${author}`, site && `Site: ${site}`].filter(Boolean).join("\n");
    return {
      name: `${safeName(title || host).slice(0, 60)}.md`,
      text: `${head}\n\n${"=".repeat(64)}\n\n${markdown}\n`,
      count: 1
    };
  }

  async function folder(files, { onStatus = () => {} } = {}) {
    const entries = [];
    const roots = new Set();
    let zipName = "";
    let i = 0;
    for (const f of files) {
      onStatus(`Reading ${++i}/${files.length}`);
      const rp = f.webkitRelativePath || "";
      if (rp) roots.add(rp.split("/")[0]);
      if (/\.zip$/i.test(f.name)) {
        try {
          const z = await fromZip(new Uint8Array(await f.arrayBuffer()), { onStatus });
          const base = files.length > 1 ? f.name.replace(/\.zip$/i, "") + "/" : "";
          z.forEach((e) => entries.push({ path: base + e.path, text: e.text }));
          if (!zipName) zipName = f.name.replace(/\.zip$/i, "");
        } catch {}
        continue;
      }
      const path = rp ? rp.split("/").slice(1).join("/") || f.name : f.name;
      if (!included(path) || f.size > MAX_FILE) continue;
      const b = new Uint8Array(await f.arrayBuffer());
      if (!isText(b)) continue;
      entries.push({ path, text: dec(b) });
    }
    if (!entries.length) throw new Error("No supported text files found.");
    const root = [...roots][0] || zipName || "files";
    return { name: `${safeName(root)}.txt`, text: render(entries, { source: root }), count: entries.length };
  }

  BQ.readers = {
    github,
    gitlab,
    codeberg,
    huggingface,
    web,
    folder,
    _: { MAX_FILE, included, isText, render, tree, fromZip, parseGithub, parseGitlab, parseCodeberg, parseHf }
  };
})();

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

  globalThis.BQ.hook(HTMLElement.prototype, "click", (t, th, a) => {
    if (th instanceof HTMLInputElement) {
      fix(th);
      if (th.type === "file") conceal();
    }
    return Reflect.apply(t, th, a);
  });
  document.addEventListener("click", (e) => fix(e.target), true);
})();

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

(function boot() {
  'use strict';
  if (!document.documentElement) return setTimeout(boot, 10);

  const BQ = (globalThis.BQ = globalThis.BQ || {});
  const ZOOM = 0.73;
  const ROOT = 0.706;
  const THUMB = 88;
  const GAP = 8;
  const RADIUS = 12;

  const n = v => (v / ZOOM).toFixed(2);
  const INV = (1 / ZOOM).toFixed(4);

  const css = `
.chat-response-message-render-flow{zoom:${ZOOM}}
.chat-user-message-container{zoom:${ZOOM}}
.chat-response-message-render-flow pre.qwen-markdown-code,.chat-user-message-container pre.qwen-markdown-code{zoom:${INV}}
html.mobile .chat-user-message-container .chat-user-message,.chat-user-message-container .chat-user-message-wrapper .chat-user-message{max-width:none!important}
.chat-user-message-container .chat-user-message-wrapper>.md-text-select{max-width:85%}

.chat-user-message-container .chat-user-message-files{flex-direction:row!important;flex-wrap:wrap!important;justify-content:flex-end!important;align-items:flex-end!important;gap:${n(GAP)}px!important}
.chat-user-message-files [class*="file-message-image"]{flex:0 0 auto;box-sizing:border-box;width:${n(THUMB)}px!important;height:${n(THUMB)}px!important;min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important;border-radius:${n(RADIUS)}px;overflow:hidden}
.chat-user-message-files [class*="file-message-image"] .qwen-image,.chat-user-message-files [class*="file-message-image"] .qwen-image-content,.chat-user-message-files [class*="file-message-image"] .qwen-markdown-image,.chat-user-message-files [class*="file-message-image"] .qwen-markdown-image-content,.chat-user-message-files [class*="file-message-image"] .ant-image{width:100%!important;height:100%!important;max-width:none!important}
.chat-user-message-files [class*="file-message-image"] img{width:100%!important;height:100%!important;object-fit:cover}
.chat-user-message-files [class*="file-message-document"]{flex:0 0 100%;display:flex;justify-content:flex-end}
.chat-user-message-files [class*="file-message-document"] .fileitem-main{width:auto!important;max-width:100%}

.response-message-footer .qwen-chat-package-comp-new-action-control-icons{flex:1 1 auto;margin-left:-9px!important}
.response-message-footer .qwen-chat-package-comp-new-action-control-container{width:39px!important;height:36px!important}
.response-message-footer .qwen-chat-package-comp-new-action-control-icon{font-size:18px!important}
.response-message-footer .ftl-act-copy{order:1}
.response-message-footer .ftl-act-voice{order:2}
.response-message-footer .ftl-act-good{order:3}
.response-message-footer .ftl-act-bad{order:4}
.response-message-footer .qwen-chat-package-comp-new-action-control-container-share{order:5}
.response-message-footer .qwen-chat-package-comp-new-action-more-popover{order:6}
.response-message-footer .qwen-chat-package-comp-new-action-control-container-regenerate{order:7;margin-left:auto!important}
body[data-ftl-proxy] .qwen-chat-v2-dropdown-menu-popup{opacity:0!important;pointer-events:none!important;transition:none!important;animation:none!important}

#chat-message-container>.qwen-chat-message-select-turn:not(:nth-last-child(-n+3)){content-visibility:auto;contain-intrinsic-size:auto 420px}

html.mobile .message-input-wrapper,html.mobile .message-input-wrapper.message-input-wrapper-expand{padding:0 13px!important;margin:6px 0 10px!important}
html.mobile .message-input-wrapper .message-input-container,html.mobile .message-input-wrapper .message-input-container.message-input-container-separation{box-sizing:content-box;border-radius:22px!important;padding:15px 16px 12px!important}
html.mobile .message-input-wrapper .message-input-container{transition:box-shadow .2s ease-in-out!important}
html.mobile .message-input-wrapper .message-input-container-area{display:flex!important;flex-wrap:wrap!important;align-items:center!important;gap:0!important;row-gap:19px!important}
html.mobile .message-input-wrapper .message-input-container-area>.message-input-editor{order:-1;flex:1 0 100%!important;width:100%!important;min-width:0}
html.mobile .message-input-wrapper .message-input-container-area>.mode-select{order:1}
html.mobile .message-input-wrapper .message-input-container-area>.bq-think{order:2}
html.mobile .message-input-wrapper .message-input-container-area>.message-input-right-button{order:3;margin-left:auto}
html.mobile .message-input-wrapper .message-input-container-area:has(>.message-input-editor:only-child){row-gap:0!important}
html.mobile .message-input-wrapper .message-input-column-footer{display:flex!important;align-items:center!important;justify-content:flex-start!important;margin-top:19px!important}
html.mobile .message-input-wrapper .message-input-column-footer>.message-input-right-button{margin-left:auto}
html.mobile .message-input-wrapper .message-input-column-file{margin-bottom:10px!important}
html.mobile .message-input-textarea,html.mobile .message-input-highlight,html.mobile .message-input-textarea.message-input-textarea-separation,html.mobile .message-input-highlight.message-input-textarea-separation{font-size:16px!important;line-height:22px!important;min-height:22px!important;max-height:132px!important;padding:0!important}
html.mobile .message-input-wrapper{--bq-btn:30px;--bq-ic:17px}
html.mobile .message-input-wrapper .message-input-right-button{gap:14px!important;align-items:center!important}
html.mobile .message-input-wrapper .mode-select.mode-select-with-subconfig{flex:0 1 auto!important}
html.mobile .message-input-wrapper .mode-select .mode-select-open{width:var(--bq-btn)!important;height:var(--bq-btn)!important;font-size:19px!important}
html.mobile .message-input-wrapper .record-btn,html.mobile .message-input-wrapper .record-btn-container{width:var(--bq-btn)!important;height:var(--bq-btn)!important}
html.mobile .message-input-wrapper .record-btn .microphone-icon,html.mobile .message-input-wrapper .record-btn-container .microphone-icon{font-size:var(--bq-ic)!important}
html.mobile .message-input-wrapper .message-input-right-button .message-input-right-button-send,html.mobile .message-input-wrapper .chat-prompt-send-button .send-button,html.mobile .message-input-wrapper .chat-prompt-send-button .stop-button{width:var(--bq-btn)!important;height:var(--bq-btn)!important;min-width:var(--bq-btn)!important}
html.mobile .message-input-wrapper .chat-prompt-send-button .send-button .icon-send,html.mobile .message-input-wrapper .chat-prompt-send-button .stop-button .icon-stop,html.mobile .message-input-wrapper .omb__icon{font-size:16px!important}
html.mobile .message-input-wrapper .message-input-right-button-video-credits{height:var(--bq-btn)!important}
.chat-message-input-fixed .scroll-down-button{padding:4px!important}
.chat-message-input-fixed .scroll-down-button .scroll-down-button-icon{font-size:18px!important}

html.mobile .qwen-chat-mobile-chat-status-card:not(.chat-response-message-render-flow *){zoom:${ROOT}}
html.mobile .qwen-chat-thinking-tool-status-card-wraper:not(.chat-response-message-render-flow *),html.mobile .qwen-chat-tool-status-card-wraper:not(.chat-response-message-render-flow *){zoom:${ROOT}}

html.mobile .smrm-tip{zoom:${ROOT}}
html.mobile .smrm-card__header,html.mobile .smrm-card__footer,html.mobile .smrm-card__scroll-up,html.mobile .smrm-card__scroll-down{zoom:${ROOT}}
html.mobile:not(.is-tablet) .smrm-card__content{padding:0 1rem 3.6rem!important}
html.mobile:not(.is-tablet) .smrm-card__header{height:3rem!important;padding:0 1.5rem!important}
html.mobile .smrm-pagination{margin-top:4px}

.response-message-footer .qwen-chat-package-comp-new-action-control-edited-container,.response-message-footer .qwen-chat-package-comp-new-action-control-siblings-wrapper{height:36px!important}
.response-message-footer .qwen-chat-ui-packages-siblings{letter-spacing:0!important}
.response-message-footer .qwen-chat-ui-packages-siblings .qwen-chat-ui-packages-siblings-active-icon{width:16px!important;height:16px!important;font-size:16px!important}
.response-message-footer .qwen-chat-ui-packages-siblings .qwen-chat-ui-packages-siblings-text{margin:0 2px!important;font-size:13px!important;line-height:20px!important;letter-spacing:0!important}
.response-message-footer .qwen-chat-package-comp-new-action-control-siblings-container .qwen-chat-package-comp-new-action-control-siblings-text{font-size:13px!important;line-height:20px!important}
`;

  const style = document.createElement('style');
  style.id = 'bq-chatui-style';
  style.textContent = css;
  const attach = () => (document.head || document.documentElement).appendChild(style);
  attach();
  new MutationObserver(() => {
    if (!style.isConnected) attach();
  }).observe(document.documentElement, { childList: true });

  const ACTS = [
    ['copy', 'Copy', 'appicon-copy', /^copy$/i],
    ['voice', 'Read aloud', 'appicon-soundOn', /^(read aloud|stop)/i],
    ['good', 'Good response', 'appicon-thumbsUp', /^good/i],
    ['bad', 'Bad response', 'appicon-thumbsDown', /^bad/i]
  ];

  const svg = id =>
    `<svg width="1em" height="1em" fill="currentColor" aria-hidden="true" focusable="false"><use href="#${id}" xlink:href="#${id}"></use></svg>`;

  const BOX = '.response-message-footer .qwen-chat-package-comp-new-action-control-icons';

  const nativeHas = (foot, a) => {
    const href = '#' + a[2];
    for (const u of foot.querySelectorAll('use')) {
      if (u.closest('.ftl-act')) continue;
      if ((u.getAttribute('href') || u.getAttribute('xlink:href')) === href) return true;
    }
    for (const e of foot.querySelectorAll('[aria-label]')) {
      if (e.closest('.ftl-act')) continue;
      if (a[3].test((e.getAttribute('aria-label') || '').trim())) return true;
    }
    return false;
  };

  const inject = list => {
    const set = new Set(BQ.find(list, BOX));
    BQ.up(list, BOX).forEach(b => set.add(b));
    set.forEach(box => {
      const foot = box.closest('.response-message-footer') || box;
      ACTS.forEach(a => {
        const [key, label, icon] = a;
        const cur = box.querySelector(`:scope > .ftl-act-${key}`);
        if (nativeHas(foot, a)) {
          if (cur) cur.remove();
          return;
        }
        if (cur) return;
        const d = document.createElement('div');
        d.setAttribute('role', 'button');
        d.setAttribute('aria-label', label);
        d.tabIndex = 0;
        d.className = `qwen-chat-package-comp-new-action-control-container ftl-act ftl-act-${key}`;
        d.innerHTML = `<span role="img" aria-hidden="true" class="anticon qwen-chat-package-comp-new-action-control-icon">${svg(icon)}</span>`;
        const copy =
          key === 'voice' &&
          Array.from(box.children).find(
            c =>
              !c.classList.contains('ftl-act') &&
              (c.querySelector('use[href="#appicon-copy"]') || /^copy$/i.test(c.getAttribute('aria-label') || ''))
          );
        if (copy) copy.after(d);
        else box.appendChild(d);
      });
    });
  };

  let busy = false;

  const run = (el, key) => {
    if (busy) return;
    const act = ACTS.find(a => a[0] === key);
    const scope = el.closest('.response-message-footer-actions') || el.closest('.response-message-footer');
    const more =
      scope &&
      (scope.querySelector('button[aria-label="More actions"]') ||
        scope.querySelector('.qwen-chat-package-comp-new-action-more-popover button'));
    if (!act || !more) return;
    busy = true;
    document.body.setAttribute('data-ftl-proxy', '1');
    const finish = () => {
      setTimeout(() => {
        document.body.removeAttribute('data-ftl-proxy');
        busy = false;
      }, 350);
    };
    more.click();
    const t0 = performance.now();
    const tick = () => {
      const items = document.querySelectorAll(
        '.qwen-chat-package-comp-new-action-more-menu .qwen-chat-package-comp-new-action-more-operation-items'
      );
      if (items.length) {
        const hit = Array.from(items).find(i => act[3].test((i.textContent || '').trim()));
        if (hit) hit.click();
        finish();
        return;
      }
      if (performance.now() - t0 < 1500) requestAnimationFrame(tick);
      else finish();
    };
    requestAnimationFrame(tick);
  };

  const keyOf = el => {
    const c = Array.from(el.classList).find(x => x.startsWith('ftl-act-'));
    return c ? c.slice(8) : '';
  };

  document.addEventListener(
    'click',
    e => {
      const el = e.target.closest && e.target.closest('.ftl-act');
      if (!el) return;
      e.preventDefault();
      e.stopPropagation();
      run(el, keyOf(el));
    },
    true
  );

  document.addEventListener(
    'keydown',
    e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const el = e.target.closest && e.target.closest('.ftl-act');
      if (!el) return;
      e.preventDefault();
      run(el, keyOf(el));
    },
    true
  );

  document.addEventListener(
    'input',
    e => {
      const t = e.target;
      if (!t || t.tagName !== 'TEXTAREA' || !t.classList.contains('message-input-textarea')) return;
      const lh = parseFloat(getComputedStyle(t).lineHeight);
      if (!lh) return;
      t.style.height = 'auto';
      const max = lh * (document.documentElement.classList.contains('mobile') ? 4.9 : 8.5);
      let h = Math.max(t.scrollHeight, lh);
      if (h > max) {
        h = max;
        t.style.overflowY = 'auto';
      } else t.style.overflowY = 'hidden';
      t.style.height = h + 'px';
    },
    true
  );

  const SEND = ".chat-prompt-send-button,.message-input-right-button-send,.send-button,.stop-button";
  const SEND_LIVE =
    ".message-input-wrapper .chat-prompt-send-button .send-button,.message-input-wrapper .chat-prompt-send-button .stop-button";
  let tap = null;

  const sendHit = e => {
    const t = e.target;
    return t && t.closest && t.closest(".message-input-wrapper") && t.closest(SEND) ? t : null;
  };

  document.addEventListener(
    "pointerdown",
    e => {
      if (e.pointerType === "mouse") return;
      const t = sendHit(e);
      tap = t ? { t, x: e.clientX, y: e.clientY, at: Date.now(), hit: false } : null;
    },
    true
  );

  document.addEventListener(
    "mousedown",
    e => {
      if (sendHit(e)) e.preventDefault();
    },
    true
  );

  document.addEventListener(
    "click",
    e => {
      if (!sendHit(e)) return;
      if (tap) tap.hit = true;
      const ta = document.activeElement;
      if (ta && ta.classList && ta.classList.contains("message-input-textarea")) setTimeout(() => ta.blur(), 80);
    },
    true
  );

  document.addEventListener(
    "pointerup",
    e => {
      const s = tap;
      if (!s || e.pointerType === "mouse") return;
      if (Math.abs(e.clientX - s.x) > 12 || Math.abs(e.clientY - s.y) > 12 || Date.now() - s.at > 700) {
        tap = null;
        return;
      }
      setTimeout(() => {
        if (tap !== s) return;
        tap = null;
        if (s.hit) return;
        const b = s.t.isConnected ? s.t : document.querySelector(SEND_LIVE);
        if (b) b.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
      }, 120);
    },
    true
  );

  document.addEventListener(
    "pointercancel",
    () => {
      tap = null;
    },
    true
  );

  BQ.watch(inject);
})();

(function boot() {
  'use strict';
  if (!document.documentElement) return setTimeout(boot, 10);

  const BQ = (globalThis.BQ = globalThis.BQ || {});
  const KEY = 'bq:think';

  let label = 'Auto';
  try {
    label = localStorage.getItem(KEY) || 'Auto';
  } catch {}

  const css = `
.bq-think{display:inline-flex;align-items:center;gap:5px;height:30px;margin:0 0 0 10px;padding:0 9px;border:0;border-radius:15px;background:transparent;color:var(--text-primary,#1d1d1f);font-family:inherit;font-size:14px;font-weight:500;line-height:1;cursor:pointer;flex:0 0 auto;-webkit-tap-highlight-color:transparent}
.bq-think:active{background:rgba(6,10,38,.07)}
.bq-think i{display:block;width:0;height:0;border-left:4px solid transparent;border-right:4px solid transparent;border-top:5px solid currentColor;opacity:.65}
.bq-think[data-na]{opacity:.45}
html:not(.mobile) .bq-think{display:none}
html.bq-think-run .mode-selector-drawer{opacity:0!important}
html.bq-think-run .mode-selector-drawer,html.bq-think-run .mode-selector-drawer *{pointer-events:none!important;transition:none!important;animation:none!important}
#bq-think-shield{position:fixed;inset:0;z-index:2147483000;background:transparent;touch-action:none}
html.bq-think-run .qwen-chat-v2-dropdown-menu-popup{transition:none!important;animation:none!important}
html.bq-think-run .qwen-chat-v2-dropdown-menu-popup:not([data-bq-pos]){visibility:hidden!important}
`;

  const style = document.createElement('style');
  style.id = 'bq-think-style';
  style.textContent = css;
  const attach = () => (document.head || document.documentElement).appendChild(style);
  attach();
  new MutationObserver(() => {
    if (!style.isConnected) attach();
  }).observe(document.documentElement, { childList: true });

  const sleep = ms => new Promise(r => setTimeout(r, ms));

  const waitFor = async (fn, ms, step = 40) => {
    const t = performance.now();
    for (;;) {
      const v = fn();
      if (v) return v;
      if (performance.now() - t > ms) return null;
      await sleep(step);
    }
  };

  const trigger = () => document.getElementsByClassName('mode-selector-drawer-item-select')[0] || null;

  const clickable = t =>
    t.matches('button,[role="button"]') ? t : t.querySelector('.qwen-chat-v2-dropdown-menu-trigger,button,[role="button"]') || t;

  const readLabel = () => {
    const t = trigger();
    return t ? (t.textContent || '').trim() : '';
  };

  const popupOpen = () =>
    Array.from(document.querySelectorAll('.qwen-chat-v2-dropdown-menu-popup')).some(n => {
      const r = n.getBoundingClientRect();
      return r.width > 2 && r.height > 2 && getComputedStyle(n).display !== 'none';
    });

  const livePopup = () =>
    Array.from(document.querySelectorAll('.qwen-chat-v2-dropdown-menu-popup')).find(n => {
      if (n.parentElement && n.parentElement.closest('.qwen-chat-v2-dropdown-menu-popup')) return false;
      const r = n.getBoundingClientRect();
      return r.width > 2 && r.height > 2 && getComputedStyle(n).display !== 'none';
    }) || null;

  const frame = () => new Promise(r => requestAnimationFrame(r));

  const anchor = (pop, pill) => {
    const r = pill.getBoundingClientRect();
    const w = pop.offsetWidth;
    const h = pop.offsetHeight;
    const vw = document.documentElement.clientWidth || innerWidth;
    const left = Math.max(8, Math.min(r.left, vw - w - 8));
    let top = r.top - h - 8;
    if (top < 8) top = Math.max(8, Math.min(r.bottom + 8, innerHeight - h - 8));
    const st = pop.style;
    st.setProperty('position', 'fixed', 'important');
    st.setProperty('left', left + 'px', 'important');
    st.setProperty('top', top + 'px', 'important');
    st.setProperty('right', 'auto', 'important');
    st.setProperty('bottom', 'auto', 'important');
    st.setProperty('margin', '0', 'important');
    st.setProperty('transform', 'none', 'important');
    st.setProperty('z-index', '2147483001', 'important');
    const b = pop.getBoundingClientRect();
    const dx = left - b.left;
    const dy = top - b.top;
    if (Math.abs(dx) > 0.5) st.setProperty('left', left + dx + 'px', 'important');
    if (Math.abs(dy) > 0.5) st.setProperty('top', top + dy + 'px', 'important');
    if (!pop.hasAttribute('data-bq-pos')) pop.setAttribute('data-bq-pos', '1');
  };

  const track = async pill => {
    const t0 = performance.now();
    for (;;) {
      const pop = livePopup();
      if (!pop) break;
      const p = pill.isConnected ? pill : document.querySelector('.bq-think');
      if (p) anchor(pop, p);
      if (performance.now() - t0 > 30000) break;
      await frame();
    }
    document.querySelectorAll('[data-bq-pos]').forEach(n => n.removeAttribute('data-bq-pos'));
  };

  let shield = null;

  const raise = () => {
    if (shield) return;
    shield = document.createElement('div');
    shield.id = 'bq-think-shield';
    shield.addEventListener('click', () => {
      setTimeout(() => {
        if (!livePopup()) return;
        const t = trigger();
        if (t) clickable(t).click();
      }, 60);
    });
    (document.body || document.documentElement).appendChild(shield);
  };

  const drop = () => {
    if (shield) shield.remove();
    shield = null;
  };

  const setLabel = l => {
    if (!l || l === label) return;
    label = l;
    try {
      localStorage.setItem(KEY, l);
    } catch {}
    document.querySelectorAll('.bq-think span').forEach(s => {
      s.textContent = l;
    });
  };

  const closeDrawer = () => {
    const x = document.querySelector('.mode-selector-drawer .mode-selector-drawer-close');
    if (x) x.click();
    else if (BQ.closeLayer) BQ.closeLayer();
  };

  let busy = false;

  const open = async pill => {
    if (busy) return;
    const scope = pill.closest('.message-input-container') || document;
    const plus = scope.querySelector('.mode-select-open');
    if (!plus) return;
    busy = true;
    const root = document.documentElement;
    let keep = false;
    root.classList.add('bq-think-run');
    try {
      plus.click();
      const t = await waitFor(trigger, 1800);
      if (!t) {
        pill.setAttribute('data-na', '1');
        return;
      }
      pill.removeAttribute('data-na');
      setLabel(readLabel());
      clickable(t).click();
      const opened = await waitFor(popupOpen, 1000);
      if (!opened) {
        keep = true;
        return;
      }
      raise();
      await track(pill);
      await sleep(80);
      setLabel(readLabel());
    } finally {
      if (keep) {
        root.classList.remove('bq-think-run');
        drop();
      } else {
        closeDrawer();
        await sleep(300);
        root.classList.remove('bq-think-run');
        drop();
      }
      busy = false;
    }
  };

  const makePill = () => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'bq-think';
    b.setAttribute('aria-label', 'Thinking mode');
    b.innerHTML = `<span></span><i></i>`;
    b.firstChild.textContent = label;
    b.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      open(b);
    });
    return b;
  };

  const place = list => {
    document.querySelectorAll('.bq-think').forEach(p => {
      const prev = p.previousElementSibling;
      if (!prev || !prev.classList.contains('mode-select')) p.remove();
    });
    BQ.find(list, '.message-input-container .mode-select').forEach(ms => {
      const next = ms.nextElementSibling;
      if (next && next.classList.contains('bq-think')) return;
      ms.after(makePill());
    });
    if (!busy) setLabel(readLabel());
  };

  BQ.watch(place);
  BQ.watchFast(place);
})();

(function boot() {
  'use strict';
  if (!document.documentElement) return setTimeout(boot, 10);

  const BQ = (globalThis.BQ = globalThis.BQ || {});

  const CODE = new Set(
    'js mjs cjs jsx ts tsx kt kts java py rb go rs c h cc cpp hpp cs php swift sh bash zsh bat cmd ps1 lua dart sql json jsonc xml yaml yml toml ini html htm css scss sass less vue svelte gradle properties smali pro'.split(' ')
  );

  const GLYPH =
    'url("data:image/svg+xml,' +
    encodeURIComponent(
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'><path d='M6 7l6 5-6 5'/><path d='M13.5 18H19'/></svg>"
    ) +
    '")';

  const H = '3.2rem';
  const BLUE = '#2f6bff';

  const css = `
.message-input-column-file .file-card-list{display:flex!important;flex-wrap:nowrap!important;align-items:center!important;gap:8px!important;margin:0!important;padding:2px 2px 2px 0!important;overflow-x:auto!important;overflow-y:hidden!important;scrollbar-width:none;overscroll-behavior-x:contain;-webkit-overflow-scrolling:touch}
.message-input-column-file .file-card-list::-webkit-scrollbar{display:none}
.message-input-column-file .file-card-list>*{flex:none!important}

.message-input-column-file .file-card-list .fileitem-btn{display:grid!important;grid-template-columns:auto minmax(0,1fr)!important;grid-template-areas:"nm nm" "ic sz"!important;column-gap:6px!important;row-gap:.25rem!important;align-content:center!important;align-items:center!important;box-sizing:border-box!important;width:auto!important;min-width:9rem!important;max-width:13.5rem!important;height:auto!important;min-height:${H}!important;padding:.5rem 1.7rem .5rem .7rem!important;border-radius:.85rem!important;background:var(--background-primary,#fff)!important;border:1px solid var(--line-border,rgba(15,23,42,.12))!important}
.message-input-column-file .fileitem-btn .file-content-info{display:contents!important}
.message-input-column-file .fileitem-btn .fileitem-file-name{grid-area:nm!important;display:flex!important;min-width:0!important;font-size:.66rem!important;font-weight:600!important;line-height:1rem!important;color:var(--text-primary)!important}
.message-input-column-file .fileitem-btn .fileitem-file-name-text{display:block!important;flex:0 1 auto!important;min-width:0!important;overflow:hidden!important;text-overflow:ellipsis!important;white-space:nowrap!important;-webkit-line-clamp:unset!important}
.message-input-column-file .fileitem-btn .fileitem-file-name-ext{flex:none!important}
.message-input-column-file .fileitem-btn .file-content-icon{grid-area:ic!important;width:.75rem!important;min-width:.75rem!important;height:.75rem!important;border-radius:.24rem!important}
.message-input-column-file .fileitem-btn .fileitem-icon-wrapper,.message-input-column-file .fileitem-btn .fileitem-error-icon-wrapper{width:100%!important;height:100%!important}
.message-input-column-file .fileitem-btn .fileitem-icon{font-size:.46rem!important}
.message-input-column-file .fileitem-btn .fileitem-error-icon{font-size:.5rem!important}
.message-input-column-file .fileitem-btn .fileitem-error-icon-wrapper::after{content:"";position:absolute;inset:-10px}
.message-input-column-file .fileitem-btn .fileitem-loading-icon{width:.6rem!important;height:.6rem!important;font-size:.6rem!important}
.message-input-column-file .fileitem-btn .fileitem-file-size{grid-area:sz!important;min-width:0!important;font-size:.54rem!important;line-height:.85rem!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important;gap:4px!important}
.message-input-column-file .fileitem-btn .fileitem-file-size[data-bq-ext]:not([data-bq-ext=""])::before{content:attr(data-bq-ext) " \\00B7";flex:none}
.message-input-column-file .fileitem-btn .file-content-icon[style*="63, 63, 71"],.message-input-column-file .fileitem-btn .file-content-icon[style*="#3f3f47" i]{background-color:${BLUE}!important}
.message-input-column-file .fileitem-btn[data-bq-k="code"] .file-content-icon{background-color:${BLUE}!important}
.message-input-column-file .fileitem-btn[data-bq-k="code"] .fileitem-icon{display:none!important}
.message-input-column-file .fileitem-btn[data-bq-k="code"] .fileitem-icon-wrapper::before{content:"";position:absolute;inset:0;background:${GLYPH} center/74% no-repeat}

.message-input-column-file .file-card-list .vision-item-container{box-sizing:border-box!important;width:auto!important;min-width:${H}!important;height:${H}!important;border-radius:.85rem!important;overflow:hidden!important;background:var(--background-primary,#fff)!important;border:1px solid var(--line-border,rgba(15,23,42,.12))!important}
.message-input-column-file .vision-item-container .media{width:auto!important;height:100%!important}
.message-input-column-file .vision-item-container .vision-item-content{position:relative!important;width:auto!important;min-width:calc(${H} - 2px)!important;height:100%!important}
.message-input-column-file .vision-item-container .vision-item-image,.message-input-column-file .vision-item-container .vision-item-video{display:block!important;width:auto!important;min-width:calc(${H} - 2px)!important;max-width:9rem!important;height:100%!important;object-fit:cover!important}

.message-input-column-file .fileitem-btn .close-button,.message-input-column-file .vision-item-container .close-button{width:.8rem!important;height:.8rem!important;padding:0!important;right:.45rem!important;top:.45rem!important;background:#8e8e93!important}
.message-input-column-file .fileitem-btn .close-button .icon-close,.message-input-column-file .vision-item-container .close-button .icon-close{font-size:.5rem!important;color:#fff!important}
.message-input-column-file .fileitem-btn .close-button::after,.message-input-column-file .vision-item-container .close-button::after{content:"";position:absolute;inset:-8px}
`;

  const style = document.createElement('style');
  style.id = 'bq-attach-style';
  style.textContent = css;
  const attach = () => (document.head || document.documentElement).appendChild(style);
  attach();
  new MutationObserver(() => {
    if (!style.isConnected) attach();
  }).observe(document.documentElement, { childList: true });

  const tag = list => {
    BQ.find(list, '.message-input-column-file .fileitem-btn').forEach(b => {
      const e = b.querySelector('.fileitem-file-name-ext');
      const x = (e ? e.textContent : '').replace(/^\./, '').trim().toLowerCase();
      const s = b.querySelector('.fileitem-file-size');
      if (s && s.getAttribute('data-bq-ext') !== x) s.setAttribute('data-bq-ext', x);
      if (CODE.has(x)) {
        if (b.getAttribute('data-bq-k') !== 'code') b.setAttribute('data-bq-k', 'code');
      } else if (b.hasAttribute('data-bq-k')) b.removeAttribute('data-bq-k');
    });
  };

  BQ.watch(tag);
})();

(function boot() {
  'use strict';
  if (!document.documentElement) return setTimeout(boot, 10);

  const BQ = (globalThis.BQ = globalThis.BQ || {});

  const LINES = 12;
  const PAD = 10;
  const HEAD = 56;

  const EXP = '<path d="M14 4h6v6"/><path d="M10 20H4v-6"/><path d="M20 4l-7 7"/><path d="M4 20l7-7"/>';
  const BACK = '<path d="M15 18l-6-6 6-6"/>';
  const SANS = 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';

  const P = 'pre.qwen-markdown-code[data-ftl="1"]';
  const F = `${P}[data-ftl-full="1"]`;
  const N = `${P}:not([data-ftl-full="1"])`;
  const LONG = 'pre.qwen-markdown-code[data-ftl-long="1"]';

  const css = `
${P}{--ftl-line:var(--line-border,#e6e6e8);position:relative;box-sizing:border-box;width:100%;margin:12px 0!important;border:1px solid var(--ftl-line);border-radius:12px;overflow:hidden;background:var(--background-primary,#fff)}
${P} .qwen-markdown-code-header-wrapper{position:static!important;top:auto!important;padding:0!important;margin:0!important;background:transparent!important}
${P} .qwen-markdown-code-header-wrapper+.qwen-markdown-code-body{margin-top:0!important}
${P} .qwen-markdown-code-header{height:48px!important;box-sizing:border-box;padding:0 16px!important;border:0!important;border-bottom:1px solid var(--ftl-line)!important;border-radius:0!important;font:400 14px/20px ${SANS}!important;letter-spacing:normal;color:var(--text-primary,#1a1a1a)!important;background:var(--background-option,#f7f7f8)!important}
${P} .qwen-markdown-code-header-actions{gap:20px!important;align-items:center}
${P} .qwen-markdown-code-header-actions .anticon{font-size:20px!important}
${P} .qwen-markdown-code-header-action-item{width:20px!important;height:20px!important;min-width:0!important;padding:0!important;color:var(--text-secondary,#595959)!important}
${P} .qwen-markdown-code-collapse-btn{display:none!important}
${P} .qwen-markdown-code-body{box-sizing:border-box;border:0!important;border-radius:0!important;padding:${PAD}px 12px ${PAD}px 0!important;background:var(--background-primary,#fff)!important}
${P} .qwen-markdown-code-body-streaming code{padding-left:14px}
${P}[data-ftl-live="1"] .ftl-more{display:none!important}
${P}[data-ftl-live="1"] .qwen-markdown-code-body::after{display:none!important}
${N} .qwen-markdown-code-body{position:relative;max-height:var(--ftl-h,250px)!important;overflow:hidden!important}
${N} .qwen-markdown-code-horizontal-scroll-proxy{display:none!important}
${LONG}:not([data-ftl-full="1"]) .qwen-markdown-code-body::after{content:"";position:absolute;left:0;right:0;bottom:0;height:56px;background:linear-gradient(to bottom,transparent,var(--background-primary,#fff));pointer-events:none;z-index:5}
.ftl-btn,.ftl-back{display:none;padding:0;margin:0;border:0;background:none;cursor:pointer;align-items:center;justify-content:center;-webkit-tap-highlight-color:transparent}
.ftl-btn{width:20px;height:20px;color:var(--text-secondary,#595959)}
.ftl-btn svg{display:block;width:20px;height:20px}
.ftl-back{width:44px;height:44px;justify-self:start;color:var(--text-primary,#1a1a1a)}
.ftl-back svg{display:block;width:26px;height:26px}
${LONG} .ftl-btn{display:inline-flex}
.ftl-more{display:none;height:44px;box-sizing:border-box;text-align:center;font:400 14px/44px ${SANS};letter-spacing:normal;white-space:normal;color:var(--text-secondary,#595959);background:var(--background-primary,#fff);cursor:pointer;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ftl-more::before{content:"View all"}
${LONG} .ftl-more{display:block}
${F} .ftl-btn,${F} .ftl-more{display:none!important}
${F} .ftl-back{display:inline-flex}
${F} .qwen-markdown-code-header-wrapper{position:fixed!important;inset:0 0 auto 0!important;width:auto!important;height:${HEAD}px!important;max-height:none!important;overflow:visible!important;border:0!important;z-index:10002;background:var(--background-primary,#fff)!important}
${F} .qwen-markdown-code-header{display:grid!important;grid-template-columns:52px 1fr 52px;align-items:center;height:${HEAD}px!important;padding:0 4px!important;font:600 17px/24px ${SANS}!important;background:var(--background-primary,#fff)!important}
${F} .qwen-markdown-code-header>div:not(.qwen-markdown-code-header-actions){text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
${F} .qwen-markdown-code-header-actions{justify-self:end;gap:0!important}
${F} .qwen-markdown-code-header-action-item{width:44px!important;height:44px!important}
${F} .qwen-markdown-code-header-actions .anticon{font-size:22px!important}
${F}>.qwen-markdown-code-body{position:fixed!important;inset:${HEAD}px 0 0 0!important;width:auto!important;height:auto!important;max-height:none!important;margin:0!important;padding:8px 12px 28px 0!important;overflow:auto!important;overscroll-behavior:contain;z-index:10001;background:var(--background-primary,#fff)!important}
${F} .qwen-markdown-code-horizontal-scroll-proxy{position:fixed!important;left:0!important;right:0!important;bottom:0!important;width:auto!important;z-index:10003}
`;

  const style = document.createElement('style');
  style.id = 'bq-codeblock-style';
  style.textContent = css;
  const attach = () => (document.head || document.documentElement).appendChild(style);
  attach();
  new MutationObserver(() => {
    if (!style.isConnected) attach();
  }).observe(document.documentElement, { childList: true });

  const icon = d =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

  const makeBtn = () => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ftl-btn';
    b.setAttribute('data-ftl-toggle', '');
    b.setAttribute('aria-label', 'Expand code');
    b.innerHTML = icon(EXP);
    return b;
  };

  const makeBack = () => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ftl-back';
    b.setAttribute('data-ftl-back', '');
    b.setAttribute('aria-label', 'Back');
    b.innerHTML = icon(BACK);
    return b;
  };

  const makeMore = () => {
    const d = document.createElement('div');
    d.className = 'ftl-more';
    d.setAttribute('data-ftl-toggle', '');
    d.setAttribute('role', 'button');
    d.setAttribute('aria-label', 'View all');
    return d;
  };

  const lineHeight = body => {
    const ln = body.querySelector('.view-line');
    if (ln) {
      const h = ln.getBoundingClientRect().height;
      if (h > 8) return h;
    }
    const code = body.querySelector('code');
    if (code) {
      const v = parseFloat(getComputedStyle(code).lineHeight);
      if (v > 8) return v;
    }
    return 20;
  };

  let cur = null;

  const IDLE = 1200;
  let genAt = 0;
  let genVal = false;
  const gen = () => {
    const n = performance.now();
    if (n - genAt > 150) {
      genVal = !!document.querySelector('.stop-button,.icon-stop');
      genAt = n;
    }
    return genVal;
  };
  const S = new WeakMap();
  const bodyOf = pre => pre.querySelector(':scope > .qwen-markdown-code-body');
  const streaming = pre => !!pre.querySelector('.qwen-markdown-code-body-streaming');

  const tail = (pre, body, s) => {
    if (pre.dataset.ftlFull === '1' && body.scrollTop < s.top - 6) return;
    body.scrollTop = body.scrollHeight;
    s.top = body.scrollTop;
  };

  const upd = pre => {
    const body = bodyOf(pre);
    if (!body || !pre.isConnected) return;
    let s = S.get(pre);
    if (!s) {
      s = { h: body.scrollHeight, t: -1e9, top: 0, timer: 0, raf: 0 };
      S.set(pre, s);
      new MutationObserver(() => {
        if (s.raf) return;
        s.raf = requestAnimationFrame(() => {
          s.raf = 0;
          upd(pre);
        });
      }).observe(pre, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class'] });
    }
    const now = performance.now();
    const h = body.scrollHeight;
    if (s.h > 0 && h > s.h + 2) s.t = now;
    s.h = h;
    clearTimeout(s.timer);
    if (gen() && (streaming(pre) || now - s.t < IDLE)) {
      if (pre.dataset.ftlLive !== '1') pre.dataset.ftlLive = '1';
      tail(pre, body, s);
      s.timer = setTimeout(() => upd(pre), 500);
    } else if (pre.dataset.ftlLive === '1') {
      delete pre.dataset.ftlLive;
      if (pre.dataset.ftlFull !== '1') body.scrollTop = 0;
      s.top = body.scrollTop;
    }
  };

  const pop = pre => {
    const layers = [
      pre.querySelector(':scope > .qwen-markdown-code-body'),
      pre.querySelector(':scope > .qwen-markdown-code-header-wrapper')
    ];
    layers.forEach(el => {
      if (!el || el.hasAttribute('popover') || !el.showPopover) return;
      try {
        el.setAttribute('popover', 'manual');
        el.showPopover();
      } catch (_) {
        el.removeAttribute('popover');
      }
    });
  };

  const unpop = pre => {
    pre.querySelectorAll(':scope > [popover]').forEach(el => {
      try {
        el.hidePopover();
      } catch (_) {}
      el.removeAttribute('popover');
    });
  };

  const open = pre => {
    if (cur) return;
    pre.style.height = `${pre.offsetHeight}px`;
    pre.dataset.ftlFull = '1';
    cur = pre;
    pop(pre);
    if (pre.dataset.ftlLive === '1')
      requestAnimationFrame(() => {
        const b = bodyOf(pre);
        const s = S.get(pre);
        if (!b || !s) return;
        b.scrollTop = b.scrollHeight;
        s.top = b.scrollTop;
      });
    try {
      const s = history.state;
      history.pushState({ ...(s && typeof s === 'object' ? s : {}), ftlFull: 1 }, '');
    } catch (_) {}
  };

  const close = viaPop => {
    const pre = cur;
    if (!pre) return;
    cur = null;
    unpop(pre);
    delete pre.dataset.ftlFull;
    pre.style.height = '';
    const b = bodyOf(pre);
    const s = S.get(pre);
    if (b) {
      b.scrollTop = pre.dataset.ftlLive === '1' ? b.scrollHeight : 0;
      if (s) s.top = b.scrollTop;
    }
    if (!viaPop) {
      try {
        if (history.state && history.state.ftlFull) history.back();
      } catch (_) {}
    }
  };

  BQ.codeBack = () => {
    if (!cur) return false;
    close(false);
    return true;
  };

  const PRE = 'pre.qwen-markdown-code';

  const io =
    typeof IntersectionObserver === 'function'
      ? new IntersectionObserver(
          es => {
            const hit = [];
            es.forEach(e => {
              if (e.isIntersecting) {
                io.unobserve(e.target);
                hit.push(e.target);
              }
            });
            if (hit.length) BQ.poke(hit);
          },
          { rootMargin: '100% 0px' }
        )
      : null;

  const scan = list => {
    if (cur && !cur.isConnected) cur = null;
    const set = new Set(BQ.find(list, PRE));
    BQ.up(list, PRE).forEach(p => set.add(p));
    const todo = [];
    set.forEach(pre => {
      const body = pre.querySelector(':scope > .qwen-markdown-code-body');
      const header = pre.querySelector('.qwen-markdown-code-header');
      const actions = pre.querySelector('.qwen-markdown-code-header-actions');
      if (!body || !header || !actions) return;
      if (body.classList.contains('mermaid')) return;
      if (pre.closest('.artifact-content, .code-interpreter')) return;

      if (pre.dataset.ftl !== '1') pre.dataset.ftl = '1';
      if (!header.querySelector('.ftl-back')) header.insertBefore(makeBack(), header.firstChild);
      if (!actions.querySelector('.ftl-btn')) actions.appendChild(makeBtn());
      if (!pre.querySelector(':scope > .ftl-more')) pre.appendChild(makeMore());
      upd(pre);
      if (pre.dataset.ftlFull === '1' || pre.dataset.ftlLong === '1') return;
      todo.push([pre, body]);
    });

    if (todo.length) {
      const hidden = [];
      const live = todo.filter(([pre, body]) => {
        if (body.clientHeight > 0) return true;
        hidden.push(pre);
        return false;
      });
      if (io) hidden.forEach(pre => io.observe(pre));
      const lhs = live.map(([, body]) => lineHeight(body));
      live.forEach(([pre], i) => pre.style.setProperty('--ftl-h', `${Math.round(PAD + (LINES - 0.4) * lhs[i])}px`));
      const long = live.filter(([, body]) => body.scrollHeight - body.clientHeight > 4);
      long.forEach(([pre]) => {
        pre.dataset.ftlLong = '1';
      });
    }
    if (cur) pop(cur);
  };

  document.addEventListener(
    'click',
    e => {
      const el = e.target.closest && e.target.closest('[data-ftl-toggle],[data-ftl-back]');
      if (!el) return;
      const pre = el.closest('pre.qwen-markdown-code');
      if (!pre) return;
      e.preventDefault();
      e.stopPropagation();
      if (el.hasAttribute('data-ftl-back')) close(false);
      else open(pre);
    },
    true
  );

  window.addEventListener('popstate', () => close(true));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && cur) close(false);
  });

  BQ.watch(scan);
})();

(() => {
  const BQ = (globalThis.BQ = globalThis.BQ || {});
  const KEY = "bq:eb:rules";
  const PAGE_EV = new Set(["pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick", "auxclick", "contextmenu"]);
  const GATE_EV = [...PAGE_EV, "touchstart", "touchend"];
  const st = { rules: [], all: true, open: false, min: false, rules_view: false, prev: false, moved: false, el: null, drag: null, vars: [], tab: "tree", exp: new WeakSet(), tree: [] };

  let host = null;
  let root = null;
  let fab = null;
  let panel = null;
  let ta = null;
  let layer = null;
  let toastEl = null;
  let toastT = 0;
  let styleEl = null;
  let prevEl = null;
  let raf = 0;
  let inited = false;
  let tap = null;

  const ico = (d, n = 16, w = 2) => `<svg viewBox="0 0 24 24" width="${n}" height="${n}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const SVG = {
    target: ico('<rect x="3.5" y="3.5" width="14" height="14" rx="3" stroke-dasharray="3 3"/><path d="M12 12l8 3-3.4 1.6L15 20z"/>', 22, 2),
    minus: ico('<path d="M5 12h14"/>'),
    expand: ico('<path d="M6 15l6-6 6 6"/>'),
    close: ico('<path d="M6 6l12 12M18 6L6 18"/>'),
    eye: ico('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', 17, 1.9),
    check: ico('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 17, 2.2),
    caret: ico('<path d="M9 6l6 6-6 6"/>', 14, 2.4)
  };

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const cssEsc = (s) => (globalThis.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/[^\w-]/g, "\\$&"));

  function load() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY) || "{}");
      st.all = d.all !== false;
      st.rules = Array.isArray(d.list) ? d.list.filter((r) => r && typeof r.s === "string") : [];
    } catch {}
  }

  function store() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ all: st.all, list: st.rules }));
    } catch {}
  }

  function applyRules() {
    const p = document.documentElement;
    if (!p) return;
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = "bq-eb-style";
    }
    const css = st.all ? st.rules.filter((r) => r.on !== false).map((r) => r.s + "{display:none!important}").join("\n") : "";
    if (styleEl.textContent !== css) styleEl.textContent = css;
    if (styleEl.parentNode !== p) p.appendChild(styleEl);
  }

  function setPreview(sel) {
    const p = document.documentElement;
    if (!sel) {
      if (prevEl) prevEl.remove();
      prevEl = null;
      return;
    }
    if (!prevEl) {
      prevEl = document.createElement("style");
      prevEl.id = "bq-eb-prev";
    }
    prevEl.textContent = sel + "{display:none!important}";
    if (p && prevEl.parentNode !== p) p.appendChild(prevEl);
  }

  const BAD_CLASS = /^(active|open|opened|show|shown|hidden|visible|selected|checked|focus|focused|hover|hovered|disabled|loading|dark|light|mobile|desktop|fade|in|out|enter|exit|leave|appear|ant-motion|is-)/i;
  function okClass(c) {
    return !!c && c.length < 48 && !BAD_CLASS.test(c) && !/[:[\]/\\.]/.test(c) && !/\d{3,}/.test(c) && !/^(css|sc|jsx|emotion)-[\w-]*$/.test(c) && !/^_/.test(c) && !/^bq-/.test(c);
  }
  const okId = (id) => !!id && id.length < 48 && !/\d{3,}/.test(id) && !/[:\s]/.test(id) && !/^bq-/.test(id);

  function qsa(sel) {
    if (!sel) return null;
    try {
      return [...document.querySelectorAll(sel)].filter((n) => n !== host);
    } catch {
      return null;
    }
  }
  const count = (sel) => {
    const l = qsa(sel);
    return l ? l.length : -1;
  };

  function attrSel(el) {
    const tag = el.localName;
    for (const a of ["data-testid", "data-test", "aria-label", "title", "alt", "placeholder", "name", "role", "type"]) {
      const v = el.getAttribute(a);
      if (v && v.length < 60 && !/\d{4,}/.test(v)) return tag + "[" + a + '="' + v.replace(/(["\\])/g, "\\$1") + '"]';
    }
    return "";
  }

  function simple(el) {
    if (okId(el.id)) return "#" + cssEsc(el.id);
    const tag = el.localName;
    const cl = [...el.classList].filter(okClass).slice(0, 3);
    if (cl.length) return (tag === "div" || tag === "span" ? "" : tag) + cl.map((c) => "." + cssEsc(c)).join("");
    return attrSel(el) || tag;
  }

  function nth(el) {
    const p = el.parentElement;
    if (!p) return "";
    const same = [...p.children].filter((c) => c.localName === el.localName);
    return same.length > 1 ? ":nth-of-type(" + (same.indexOf(el) + 1) + ")" : "";
  }

  function unique(el) {
    const base = simple(el);
    if (count(base) === 1) return base;
    const parts = [];
    for (let cur = el, i = 0; cur && cur !== document.documentElement && i < 8; cur = cur.parentElement, i++) {
      if (cur === document.body) {
        parts.unshift("body");
        break;
      }
      const anchored = okId(cur.id);
      parts.unshift(simple(cur) + (anchored ? "" : nth(cur)));
      if (anchored || count(parts.join(" > ")) === 1) break;
    }
    return parts.join(" > ");
  }

  function variants(el) {
    const out = [];
    const add = (s) => {
      if (s && !out.includes(s)) out.push(s);
    };
    add(simple(el));
    [...el.classList].filter(okClass).slice(0, 4).forEach((c) => add("." + cssEsc(c)));
    add(attrSel(el));
    const p = el.parentElement;
    if (p && p !== document.body) add(simple(p) + " > " + simple(el));
    add(unique(el));
    return out.map((s) => ({ s, n: count(s) }));
  }

  const SKIP = new Set(["script", "style", "link", "meta", "noscript", "template", "head", "title", "base", "bq-eb-host"]);
  const HTML_NS = "http://www.w3.org/1999/xhtml";
  const CAP = 120;

  function kids(n) {
    if (n.namespaceURI !== HTML_NS) return [];
    return [...n.children].filter((c) => !SKIP.has(c.localName) && c !== host);
  }

  function expandTo(el) {
    for (let p = el && el.parentElement; p; p = p.parentElement) st.exp.add(p);
  }

  function treeRow(n, d, i, kc, open, cur, hit) {
    const id = n.id && n.id.length < 40 ? `<i class="ti">#${esc(n.id)}</i>` : "";
    let cl = n.classList && n.classList.length ? "." + [...n.classList].join(".") : "";
    if (cl.length > 56) cl = cl.slice(0, 55) + "\u2026";
    let tx = "";
    if (!kc) {
      tx = (n.textContent || "").trim().replace(/\s+/g, " ");
      if (!tx) tx = n.getAttribute("aria-label") || n.getAttribute("placeholder") || n.getAttribute("alt") || n.getAttribute("title") || "";
      if (tx.length > 30) tx = tx.slice(0, 29) + "\u2026";
    }
    const caret = kc
      ? `<button type="button" class="tg${open ? " o" : ""}" data-a="ttog" data-i="${i}" aria-label="Expand or collapse">${SVG.caret}</button>`
      : '<span class="tg"></span>';
    return `<div class="tr${cur ? " cur" : ""}${hit && !cur ? " hit" : ""}${n === document.body ? " root" : ""}" data-a="tnode" data-i="${i}" style="padding-left:${4 + d * 10}px">${caret}<span class="tn">${esc(n.localName)}</span>${id}${cl ? `<span class="tcl">${esc(cl)}</span>` : ""}${kc ? `<span class="tk">${kc}</span>` : ""}${tx ? `<span class="tx">${esc(tx)}</span>` : ""}</div>`;
  }

  function renderTree(reveal) {
    const box = $(".tree");
    if (!box || st.min || !ta) return;
    const sl = box.scrollTop;
    const sx = box.scrollLeft;
    const cur = st.el && st.el.isConnected ? st.el : null;
    const path = new Set();
    for (let p = cur; p; p = p.parentElement) path.add(p);
    const hits = new Set(qsa(clean(ta.value)) || []);
    const rows = [];
    st.tree = [];
    const walk = (n, d) => {
      const ks = kids(n);
      const open = ks.length > 0 && st.exp.has(n);
      rows.push(treeRow(n, d, st.tree.push(n) - 1, ks.length, open, n === cur, hits.has(n)));
      if (!open) return;
      ks.slice(0, CAP).forEach((k) => walk(k, d + 1));
      if (ks.length > CAP) {
        rows.push(`<div class="more" style="padding-left:${34 + (d + 1) * 10}px">\u2026 ${ks.length - CAP} more</div>`);
        const must = ks.slice(CAP).find((k) => path.has(k));
        if (must) walk(must, d + 1);
      }
    };
    walk(document.body, 0);
    box.innerHTML = `<div class="tin">${rows.join("")}</div>`;
    const row = reveal ? box.querySelector(".tr.cur") : null;
    if (row) {
      box.scrollTop = Math.max(0, row.offsetTop - (box.clientHeight - row.offsetHeight) / 2);
      box.scrollLeft = Math.max(0, (parseInt(row.style.paddingLeft, 10) || 0) - 110);
    } else if (reveal) {
      box.scrollTop = 0;
      box.scrollLeft = 0;
    } else {
      box.scrollTop = sl;
      box.scrollLeft = sx;
    }
  }

  function look(el) {
    try {
      let r = el.getBoundingClientRect();
      if (r.width < 1 && r.height < 1) return;
      if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) {
        el.scrollIntoView({ block: "center", inline: "nearest" });
        r = el.getBoundingClientRect();
      }
      if (!st.moved && panel) {
        const pr = panel.getBoundingClientRect();
        if (r.bottom > pr.top && r.top < pr.bottom && r.right > pr.left && r.left < pr.right) dock(el);
      }
    } catch {}
  }

  const clean = (s) => String(s || "").trim().replace(/^#{2}/, "").trim();

  function check(sel) {
    if (!sel) return { err: "Enter a selector." };
    let list;
    try {
      list = [...document.querySelectorAll(sel)];
    } catch {
      return { err: "Invalid selector." };
    }
    if (list.includes(host)) return { err: "Selector matches the blocker UI." };
    if (list.some((n) => n === document.documentElement || n === document.body)) return { err: "Selector is too broad." };
    const comp = document.querySelector("textarea.message-input-textarea");
    if (comp && list.some((n) => n.contains(comp))) return { err: "Selector would hide the message box." };
    return { n: list.length };
  }

  const CSS_UI = `
:host{all:initial;position:fixed;inset:0;z-index:2147483300;pointer-events:none;display:block;font:14px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#0f172a;--bg:#fff;--fg:#0f172a;--sub:#64748b;--sur:#f1f5f9;--sur2:#dfe5ee;--line:rgba(15,23,42,.09);--acc:#615ced;--acc-s:rgba(97,92,237,.12);--ok:#16a34a;--warn:#d97706;--bad:#dc2626;--ic:#1d1d1f}
:host(.dk){color:#f1f5f9;--bg:#1f2024;--fg:#f1f5f9;--sub:#9aa4b2;--sur:rgba(255,255,255,.07);--sur2:rgba(255,255,255,.16);--line:rgba(255,255,255,.1);--acc-s:rgba(139,134,255,.22)}
*{box-sizing:border-box}
button{font:inherit;color:inherit;border:0;background:none;padding:0;margin:0;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
button:active{opacity:.65}
.fab{position:fixed;top:12px;right:60px;width:32px;height:32px;border-radius:10px;display:flex;align-items:center;justify-content:center;pointer-events:auto;color:var(--ic)}
.fab.on{background:var(--acc-s);color:var(--acc)}
.fab.hide{display:none}
.layer{position:fixed;inset:0;pointer-events:none}
.hl{position:fixed;pointer-events:none;border:2px solid #ef4444;background:rgba(239,68,68,.13);border-radius:4px}
.hl.main{background:rgba(239,68,68,.3)}
.panel{position:fixed;left:12px;bottom:12px;width:min(420px,calc(100vw - 24px));max-height:68vh;display:flex;flex-direction:column;background:var(--bg);color:var(--fg);border-radius:20px;box-shadow:0 18px 50px rgba(15,23,42,.22),0 0 0 1px var(--line);pointer-events:auto;overflow:hidden}
.bar{display:flex;align-items:center;gap:6px;padding:10px 10px 10px 16px;touch-action:none;user-select:none;-webkit-user-select:none}
.bar .t{flex:1;display:flex;align-items:center;gap:8px;min-width:0;font-weight:650;font-size:15px;white-space:nowrap}
.bar .t i{display:flex;color:var(--acc)}
.pill{height:30px;padding:0 13px;border-radius:999px;background:var(--sur);font-size:13px;font-weight:550;white-space:nowrap}
.ib{width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:var(--sub)}
.ib:active{background:var(--sur)}
.body,.rules{display:flex;flex-direction:column;gap:10px;padding:2px 16px 16px;overflow:auto;overscroll-behavior:contain;min-height:0}
.panel.min .body,.panel.min .rules{display:none}
.rules[hidden],.body[hidden]{display:none}
.hint{font-size:12.5px;color:var(--sub)}
textarea{width:100%;min-height:48px;resize:none;padding:10px 12px;border:1px solid var(--line);border-radius:14px;background:var(--sur);color:inherit;font:13px/1.45 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;outline:none}
textarea:focus{border-color:var(--acc);background:var(--bg);box-shadow:0 0 0 3px var(--acc-s)}
textarea.bad{border-color:var(--bad)}
.meta{display:flex;align-items:center;gap:7px;min-height:18px;font-size:12.5px;color:var(--sub)}
.meta:empty{visibility:hidden}
.meta::before{content:"";width:7px;height:7px;border-radius:50%;background:var(--ok)}
.meta.zero::before{background:var(--warn)}
.meta.bad{color:var(--bad)}
.meta.bad::before{background:var(--bad)}
.row{display:flex;gap:8px}
.btn{flex:1;height:42px;display:flex;align-items:center;justify-content:center;gap:7px;border-radius:13px;background:var(--sur);font-size:14px;font-weight:600}
.btn.on{background:var(--acc-s);color:var(--acc)}
.btn.pri{background:var(--acc);color:#fff}
.sec{margin-top:4px;font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--sub)}
.sels{display:flex;flex-direction:column;gap:2px}
.li{display:flex;align-items:center;gap:8px;width:100%;padding:8px 10px;border-radius:11px;text-align:left;font:12px/1.3 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.li.cur{background:var(--acc-s);color:var(--acc)}
.li .s{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.li .n{flex:none;padding:1px 8px;border-radius:999px;background:var(--sur);color:var(--sub);font-size:11px}
.tabs[hidden],.pane[hidden]{display:none}
.tabs{display:flex;gap:4px;padding:3px;border-radius:12px;background:var(--sur)}
.tabs button{flex:1;height:30px;border-radius:9px;font-size:12.5px;font-weight:600;color:var(--sub)}
.tabs button.on{background:var(--bg);color:var(--fg);box-shadow:0 1px 3px rgba(15,23,42,.14)}
.tree{position:relative;max-height:min(200px,26vh);overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;border:1px solid var(--line);border-radius:14px;background:var(--bg)}
.tin{display:inline-block;min-width:100%;padding:4px 0}
.tr{display:flex;align-items:center;gap:6px;min-height:30px;padding-right:12px;white-space:nowrap;font:11.5px/1.2 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;cursor:pointer}
.tr:active{background:var(--sur)}
.tr.cur{background:var(--acc-s)}
.tr.hit{background:rgba(239,68,68,.09);box-shadow:inset 3px 0 0 #ef4444}
.tr.root .tn{color:var(--sub)}
.tg{flex:none;width:22px;height:26px;display:flex;align-items:center;justify-content:center;color:var(--sub)}
.tg svg{transition:transform .12s}
.tg.o svg{transform:rotate(90deg)}
.tn{font-weight:700;color:var(--acc)}
.ti{font-style:normal;color:#b45309}
:host(.dk) .ti{color:#fbbf24}
.tcl{color:var(--sub)}
.tk{flex:none;padding:0 6px;border-radius:999px;background:var(--sur);color:var(--sub);font-size:10.5px;line-height:16px}
.tx{color:var(--sub);font:italic 11.5px/1.2 system-ui,sans-serif}
.more{padding:6px 12px;font-size:11.5px;color:var(--sub)}
.rhead{display:flex;align-items:center;gap:10px}
.rhead .lbl{flex:1;font-weight:600}
.sw{flex:none;position:relative;width:44px;height:26px;border-radius:999px;background:var(--sur2)}
.sw::after{content:"";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.28);transition:transform .15s}
.sw.on{background:var(--acc)}
.sw.on::after{transform:translateX(18px)}
.sw.sm{width:38px;height:22px}
.sw.sm::after{top:3px;left:3px;width:16px;height:16px}
.sw.sm.on::after{transform:translateX(16px)}
.empty{padding:18px 0;text-align:center;font-size:13px;color:var(--sub)}
.rule{display:flex;align-items:center;gap:8px;padding:2px 4px 2px 12px;border-radius:13px;background:var(--sur)}
.rule .s{flex:1;min-width:0;padding:10px 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;font:12px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.rule.off .s{opacity:.45;text-decoration:line-through}
.toast{position:fixed;left:50%;bottom:88px;max-width:calc(100vw - 32px);transform:translateX(-50%);padding:10px 16px;border-radius:999px;background:#0f172a;color:#fff;font-size:13px;opacity:0;transition:opacity .2s;pointer-events:none;text-align:center}
.toast.show{opacity:1}
.toast.err{background:#dc2626}
`;

  function toast(msg, err) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.className = "toast show" + (err ? " err" : "");
    clearTimeout(toastT);
    toastT = setTimeout(() => toastEl.classList.remove("show"), 2200);
  }

  function mount() {
    const p = document.documentElement;
    if (!p) return false;
    if (host && host.isConnected) return true;
    if (!host) {
      host = document.createElement("bq-eb-host");
      host.id = "bq-eb-host";
      root = host.attachShadow({ mode: "open" });
      root.innerHTML = `<style>${CSS_UI}</style><div class="layer"></div><button type="button" class="fab" data-a="fab" aria-label="Element blocker">${SVG.target}</button><div class="toast"></div>`;
      layer = root.querySelector(".layer");
      fab = root.querySelector(".fab");
      toastEl = root.querySelector(".toast");
      ["keydown", "keyup", "keypress", "input", "beforeinput", "wheel"].forEach((t) => root.addEventListener(t, (e) => e.stopPropagation()));
    }
    p.appendChild(host);
    return true;
  }

  function covered(x, y, hr) {
    const top = document.elementsFromPoint(x, y).find((n) => n !== host);
    if (!top || top === document.documentElement || top === document.body) return false;
    if (hr.contains(top) || top.contains(hr)) return false;
    if (top.closest(".sidebar-wrapper, [class*='mode-selector']")) return false;
    if (/mask|backdrop|overlay/i.test(top.getAttribute("class") || "")) return false;
    for (let n = top; n && n !== document.documentElement; n = n.parentElement) {
      if (n.contains(hr)) break;
      if (getComputedStyle(n).position === "fixed") return true;
    }
    return false;
  }

  function place() {
    if (!fab) return;
    let show = false;
    const hr = document.querySelector("header .header-right, .header-right");
    if (hr) {
      const r = hr.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.top < 140 && r.bottom > 0 && r.left > 80) {
        const size = 32;
        const top = Math.max(4, Math.min(r.top + (r.height - size) / 2, innerHeight - 40));
        const right = Math.max(8, Math.min(innerWidth - r.left + 6, innerWidth - 48));
        fab.style.top = top + "px";
        fab.style.right = right + "px";
        show = !covered(innerWidth - right - size / 2, top + size / 2, hr);
        const ic = hr.querySelector("svg, i, [class*='icon']") || hr;
        const c = getComputedStyle(ic).color;
        if (c && c !== "transparent" && !/,\s*0\)$/.test(c)) host.style.setProperty("--ic", c);
      }
    }
    fab.classList.toggle("hide", !show);
  }

  function buildPanel() {
    panel = document.createElement("div");
    panel.className = "panel";
    panel.innerHTML = `<div class="bar" data-drag><span class="t"><i>${SVG.target}</i>Element blocker</span><button type="button" class="pill" data-a="rules">Rules <span class="rc"></span></button><button type="button" class="ib" data-a="min" aria-label="Minimize">${SVG.minus}</button><button type="button" class="ib" data-a="close" aria-label="Close">${SVG.close}</button></div>
<div class="body"><div class="hint"></div><textarea spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" rows="2" placeholder="CSS selector"></textarea><div class="meta"></div><div class="row"><button type="button" class="btn" data-a="preview">${SVG.eye}Preview</button><button type="button" class="btn pri" data-a="create">${SVG.check}Create</button></div><div class="tabs"><button type="button" data-a="tab" data-t="tree">Tree</button><button type="button" data-a="tab" data-t="sel">Selectors</button></div><div class="pane pane-tree"><div class="tree"></div></div><div class="pane pane-sel" hidden></div></div>
<div class="rules" hidden></div>`;
    root.appendChild(panel);
    ta = panel.querySelector("textarea");
    ta.addEventListener("input", onInput);
  }

  const $ = (s) => panel && panel.querySelector(s);

  function hint() {
    const h = $(".hint");
    if (!h) return;
    h.textContent = st.el ? "Tap the page or the tree to change the selection." : "Tap any element on the page to select it.";
    $('[data-a="preview"]').classList.toggle("on", st.prev);
    fab.classList.toggle("on", st.open);
  }

  function meta() {
    const sel = clean(ta.value);
    const m = $(".meta");
    const l = qsa(sel);
    ta.classList.toggle("bad", !!sel && !l);
    m.className = "meta" + (!sel ? "" : !l ? " bad" : l.length ? "" : " zero");
    m.textContent = !sel ? "" : l ? (l.length ? l.length + (l.length === 1 ? " match" : " matches") : "No match") : "Invalid selector";
  }

  function tabs() {
    if (!panel) return;
    const has = !!st.el;
    panel.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.t === st.tab));
    $(".tabs").hidden = !has;
    $(".pane-tree").hidden = !has || st.tab !== "tree";
    $(".pane-sel").hidden = !has || st.tab !== "sel";
  }

  function lists(reveal) {
    if (!panel) return;
    tabs();
    if (!st.el || !st.tab) return;
    if (st.tab === "tree") return renderTree(reveal);
    const el = st.el;
    const box = $(".pane-sel");
    st.vars = variants(el);
    let h = '<div class="sels">';
    st.vars.forEach((v, i) => {
      h += `<button type="button" class="li${clean(ta.value) === v.s ? " cur" : ""}" data-a="var" data-i="${i}"><span class="s">${esc(v.s)}</span><span class="n">${v.n < 0 ? "?" : v.n}</span></button>`;
    });
    box.innerHTML = h + "</div>";
  }

  function paint() {
    raf = 0;
    if (!layer) return;
    const boxes = [];
    if (st.open && !st.prev) {
      const l = qsa(clean(ta.value)) || [];
      const vw = innerWidth;
      const vh = innerHeight;
      for (const n of l.slice(0, 60)) {
        const r = n.getBoundingClientRect();
        if (r.width < 1 || r.height < 1 || r.bottom < 0 || r.right < 0 || r.top > vh || r.left > vw) continue;
        boxes.push([r, n === st.el]);
      }
      if (st.el && !l.includes(st.el) && st.el.isConnected) {
        const r = st.el.getBoundingClientRect();
        if (r.width >= 1 && r.height >= 1) boxes.push([r, true]);
      }
    }
    while (layer.children.length > boxes.length) layer.lastChild.remove();
    while (layer.children.length < boxes.length) {
      const d = document.createElement("div");
      layer.appendChild(d);
    }
    boxes.forEach(([r, main], i) => {
      const d = layer.children[i];
      d.className = main ? "hl main" : "hl";
      d.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
    });
  }

  function schedule() {
    if (!raf) raf = requestAnimationFrame(paint);
  }

  function dock(el) {
    if (st.moved || !panel || !el) return;
    const r = el.getBoundingClientRect();
    const low = r.top + r.height / 2 > innerHeight / 2;
    panel.style.left = "12px";
    panel.style.right = "";
    if (low) {
      panel.style.top = "12px";
      panel.style.bottom = "auto";
    } else {
      panel.style.top = "auto";
      panel.style.bottom = "12px";
    }
  }

  function setSel(s) {
    ta.value = s;
    if (st.prev) setPreview(check(clean(s)).err ? "" : clean(s));
    meta();
    lists();
    schedule();
  }

  function select(el) {
    st.el = el;
    expandTo(el);
    if (kids(el).length) st.exp.add(el);
    const v = variants(el);
    const best = v.find((x) => x.n >= 1 && x.n <= 3) || v[v.length - 1];
    ta.value = best ? best.s : simple(el);
    if (st.prev) setPreview(check(clean(ta.value)).err ? "" : clean(ta.value));
    meta();
    lists(true);
    hint();
    schedule();
  }

  function onInput() {
    if (st.prev) setPreview(check(clean(ta.value)).err ? "" : clean(ta.value));
    meta();
    const l = qsa(clean(ta.value));
    let moved = false;
    if (l && l.length && !l.includes(st.el)) {
      st.el = l[0];
      expandTo(st.el);
      moved = true;
    }
    lists(moved);
    schedule();
  }

  function openPanel() {
    if (!panel) buildPanel();
    st.open = true;
    st.min = false;
    st.rules_view = false;
    panel.classList.remove("min");
    $(".body").hidden = false;
    $(".rules").hidden = true;
    st.exp.add(document.body);
    syncRulesCount();
    tabs();
    lists(true);
    hint();
    schedule();
  }

  function closePanel() {
    st.open = false;
    st.prev = false;
    st.el = null;
    st.min = false;
    st.exp = new WeakSet();
    st.tree = [];
    setPreview("");
    if (panel) {
      panel.remove();
      panel = null;
      ta = null;
    }
    fab.classList.remove("on");
    schedule();
  }

  function back() {
    if (!st.open) return false;
    if (st.rules_view) showRules(false);
    else closePanel();
    return true;
  }

  function syncRulesCount() {
    const c = $(".rc");
    if (c) c.textContent = st.rules.length ? "(" + st.rules.length + ")" : "";
  }

  function renderRules() {
    const box = $(".rules");
    let h = `<div class="rhead"><button type="button" class="pill" data-a="back">Back</button><span class="lbl">Blocking</span><button type="button" class="sw${st.all ? " on" : ""}" data-a="all" aria-label="Toggle blocking"></button></div>`;
    if (!st.rules.length) h += '<div class="empty">No rules yet.</div>';
    st.rules.forEach((r, i) => {
      h += `<div class="rule${r.on === false ? " off" : ""}"><button type="button" class="s" data-a="edit" data-i="${i}">${esc(r.s)}</button><button type="button" class="sw sm${r.on === false ? "" : " on"}" data-a="tog" data-i="${i}" aria-label="Toggle rule"></button><button type="button" class="ib" data-a="del" data-i="${i}" aria-label="Delete">${SVG.close}</button></div>`;
    });
    box.innerHTML = h;
  }

  function showRules(on) {
    st.rules_view = on;
    $(".body").hidden = on;
    $(".rules").hidden = !on;
    if (on) renderRules();
    hint();
  }

  function create() {
    const sel = clean(ta.value);
    const c = check(sel);
    if (c.err) return toast(c.err, true);
    if (!st.rules.some((r) => r.s === sel)) st.rules.push({ s: sel, on: true });
    st.all = true;
    store();
    applyRules();
    closePanel();
    toast(c.n ? "Hidden (" + c.n + ")" : "Saved (no current match)");
  }

  function act(a, node) {
    const i = Number(node.dataset.i);
    if (a === "fab") return st.open ? closePanel() : openPanel();
    if (!panel) return;
    if (a === "close") return closePanel();
    if (a === "min") {
      st.min = !st.min;
      panel.classList.toggle("min", st.min);
      node.innerHTML = st.min ? SVG.expand : SVG.minus;
      if (!st.min) lists(true);
      return schedule();
    }
    if (a === "rules") return showRules(!st.rules_view);
    if (a === "back") return showRules(false);
    if (a === "preview") {
      const sel = clean(ta.value);
      const c = check(sel);
      if (!st.prev && c.err) return toast(c.err, true);
      st.prev = !st.prev;
      setPreview(st.prev ? sel : "");
      hint();
      return schedule();
    }
    if (a === "create") return create();
    if (a === "var" && st.vars[i]) return setSel(st.vars[i].s);
    if (a === "tab") {
      const t = node.dataset.t === "sel" ? "sel" : "tree";
      st.tab = st.tab === t ? "" : t;
      tabs();
      return lists(true);
    }
    if (a === "ttog" && st.tree[i]) {
      const n = st.tree[i];
      if (st.exp.has(n)) st.exp.delete(n);
      else st.exp.add(n);
      return renderTree(false);
    }
    if (a === "tnode" && st.tree[i]) {
      const n = st.tree[i];
      if (n === document.body) return toast("Nothing to select there.", true);
      if (st.prev) {
        st.prev = false;
        setPreview("");
      }
      select(n);
      return look(n);
    }
    if (a === "all") {
      st.all = !st.all;
      store();
      applyRules();
      return renderRules();
    }
    if (a === "tog" && st.rules[i]) {
      st.rules[i].on = st.rules[i].on === false;
      store();
      applyRules();
      return renderRules();
    }
    if (a === "del" && st.rules[i]) {
      st.rules.splice(i, 1);
      store();
      applyRules();
      syncRulesCount();
      return renderRules();
    }
    if (a === "edit" && st.rules[i]) {
      showRules(false);
      st.el = null;
      setSel(st.rules[i].s);
      const l = qsa(st.rules[i].s);
      if (l && l[0]) {
        st.el = l[0];
        expandTo(st.el);
        lists(true);
      }
    }
  }

  function uiClick(e) {
    const n = e.composedPath().find((x) => x.dataset && x.dataset.a);
    if (n) act(n.dataset.a, n);
  }

  function onMove(e) {
    const d = st.drag;
    if (!d || e.pointerId !== d.id || !panel) return;
    const w = panel.offsetWidth;
    const x = Math.max(0, Math.min(innerWidth - w, e.clientX - d.dx));
    const y = Math.max(0, Math.min(innerHeight - 44, e.clientY - d.dy));
    panel.style.left = x + "px";
    panel.style.top = y + "px";
  }

  function endDrag() {
    st.drag = null;
    window.removeEventListener("pointermove", onMove, true);
    window.removeEventListener("pointercancel", endDrag, true);
  }

  function uiDown(e) {
    if (!panel) return;
    const path = e.composedPath();
    const bar = path.find((n) => n.dataset && n.dataset.drag !== undefined);
    if (!bar || path.some((n) => n.localName === "button")) return;
    const r = panel.getBoundingClientRect();
    st.drag = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top };
    st.moved = true;
    panel.style.left = r.left + "px";
    panel.style.top = r.top + "px";
    panel.style.bottom = "auto";
    try {
      bar.setPointerCapture(e.pointerId);
    } catch {}
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointercancel", endDrag, true);
  }

  function pick(e) {
    let t = e.target;
    if (t && t.nodeType !== 1) t = t.parentElement;
    if (!t || t === document.documentElement || t === document.body) return toast("Nothing to select there.", true);
    if (st.rules_view) showRules(false);
    if (st.prev) {
      st.prev = false;
      setPreview("");
    }
    dock(t);
    select(t);
  }

  function gate(e) {
    const t = e.type;
    const ui = host && e.composedPath().includes(host);
    if (t === "pointerup" && st.drag) endDrag();
    if (ui) {
      if (t === "click") uiClick(e);
      else if (t === "pointerdown") uiDown(e);
      e.stopImmediatePropagation();
      return;
    }
    if (!st.open) return;
    if (t === "touchstart") {
      const c = e.touches[0];
      tap = c ? { x: c.clientX, y: c.clientY, t: Date.now() } : null;
      return;
    }
    if (t === "touchend") {
      const c = e.changedTouches[0];
      if (tap && c && Math.abs(c.clientX - tap.x) < 10 && Math.abs(c.clientY - tap.y) < 10 && Date.now() - tap.t < 700) e.stopImmediatePropagation();
      tap = null;
      return;
    }
    if (!PAGE_EV.has(t)) return;
    e.stopImmediatePropagation();
    if (t === "click") {
      e.preventDefault();
      pick(e);
    } else if (t === "mousedown" || t === "contextmenu" || t === "auxclick") e.preventDefault();
  }

  function tick() {
    if (!mount()) return;
    applyRules();
    place();
    host.classList.toggle("dk", document.documentElement.classList.contains("dark"));
    if (panel && st.moved) {
      const r = panel.getBoundingClientRect();
      if (r.top > innerHeight - 44) panel.style.top = Math.max(0, innerHeight - 44) + "px";
      if (r.left > innerWidth - 40) panel.style.left = Math.max(0, innerWidth - panel.offsetWidth) + "px";
    }
    if (st.open) schedule();
  }

  function init() {
    if (inited) return;
    if (!document.documentElement) return setTimeout(init, 10);
    inited = true;
    load();
    applyRules();
    mount();
    GATE_EV.forEach((t) => window.addEventListener(t, gate, true));
    window.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("resize", () => {
      place();
      schedule();
    });
    const loop = () =>
      setTimeout(() => {
        if (!document.hidden) tick();
        loop();
      }, st.open ? 400 : 900);
    loop();
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) tick();
    });
    BQ.watch((list) => {
      if (!list) tick();
    });
    tick();
  }

  BQ.blocker = { init, tick, back };
})();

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

  function inject(list) {
    BQ.find(list, ".message-input-right-button").forEach((c) => {
      if (c.querySelector(".bq-plus")) return;
      const scope = c.closest(".message-input-container-area") || c.closest(".message-input-container") || c.parentElement;
      c.insertBefore(BQ.ui.makeButton(scope), c.firstChild);
    });
  }
  function start() {
    if (!document.documentElement) return setTimeout(start, 10);
    BQ.blocker.init();
    BQ.watch(inject);
    BQ.watchFast(inject);
  }
  start();
})();

;(function(){var css=".bq-plus{width:var(--bq-btn,30px);height:var(--bq-btn,30px);min-width:var(--bq-btn,30px);border-radius:50%;border:0;padding:0;margin:0;display:inline-flex;align-items:center;justify-content:center;background:transparent;box-shadow:inset 0 0 0 1.5px currentColor;color:inherit;cursor:pointer;flex:0 0 auto}\n.bq-plus svg{width:var(--bq-ic,17px);height:var(--bq-ic,17px)}\n.bq-plus:active{opacity:.65}\n#bq-menu{position:fixed;z-index:2147483000;width:252px;max-width:calc(100vw - 16px);max-height:calc(100vh - 96px);overflow:auto;padding:6px;border-radius:16px;background:#fff;color:#1d1d1f;box-shadow:0 8px 30px rgba(0,0,0,.18),0 0 0 1px rgba(0,0,0,.06);font-size:14px;line-height:1.3;font-family:inherit}\nhtml.dark #bq-menu{background:#2b2b2e;color:#f2f2f2;box-shadow:0 8px 30px rgba(0,0,0,.5),0 0 0 1px rgba(255,255,255,.08)}\n#bq-menu .bq-item{display:flex;align-items:center;gap:12px;width:100%;padding:11px 12px;border:0;border-radius:10px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}\n#bq-menu .bq-item:active,#bq-menu .bq-item:hover{background:rgba(6,10,38,.06)}\nhtml.dark #bq-menu .bq-item:active,html.dark #bq-menu .bq-item:hover{background:rgba(255,255,255,.1)}\n#bq-menu .bq-item span{flex:1}\n#bq-menu .bq-chev{flex:0 0 auto;width:16px;height:16px;opacity:.6;transition:transform .15s}\n#bq-menu .bq-item.open .bq-chev{transform:rotate(90deg)}\n#bq-menu .bq-sub{margin-left:30px}\n#bq-menu .bq-sub[hidden]{display:none}\n#bq-menu .bq-sep{height:1px;margin:6px 8px;background:rgba(6,10,38,.1)}\nhtml.dark #bq-menu .bq-sep{background:rgba(255,255,255,.12)}\n#bq-menu .bq-mode{display:flex;align-items:center;justify-content:space-between;padding:6px 12px 8px;font-size:13px;opacity:.9}\n#bq-menu .bq-mode div{display:flex;gap:4px;padding:2px;border-radius:999px;background:rgba(6,10,38,.06)}\nhtml.dark #bq-menu .bq-mode div{background:rgba(255,255,255,.1)}\n#bq-menu .bq-mode button{border:0;border-radius:999px;padding:5px 12px;background:transparent;color:inherit;font:inherit;cursor:pointer}\n#bq-menu .bq-mode button.on{background:#615ced;color:#fff}\n#bq-overlay{position:fixed;inset:0;z-index:2147483100;display:flex;align-items:flex-start;justify-content:center;padding:12vh 16px 16px;background:rgba(0,0,0,.4);font-family:inherit}\n.bq-card{width:100%;max-width:440px;padding:18px;border-radius:18px;background:#fff;color:#1d1d1f;box-shadow:0 12px 40px rgba(0,0,0,.25);font-size:14px}\nhtml.dark .bq-card{background:#2b2b2e;color:#f2f2f2}\n.bq-title{margin-bottom:12px;font-size:16px;font-weight:600}\n.bq-input{display:block;box-sizing:border-box;width:100%;margin-bottom:10px;padding:11px 12px;border:1px solid rgba(6,10,38,.18);border-radius:10px;background:transparent;color:inherit;font:inherit;outline:none}\n.bq-input:focus{border-color:#615ced}\nhtml.dark .bq-input{border-color:rgba(255,255,255,.2)}\n.bq-check{display:flex;align-items:center;gap:8px;margin-bottom:10px}\n.bq-check input[type=checkbox]{width:16px;height:16px}\n.bq-check span{flex:1}\n.bq-num{width:64px;padding:6px 8px;border:1px solid rgba(6,10,38,.18);border-radius:8px;background:transparent;color:inherit;font:inherit}\nhtml.dark .bq-num{border-color:rgba(255,255,255,.2)}\n.bq-status{min-height:18px;margin-bottom:10px;font-size:13px;opacity:.75;word-break:break-word}\n.bq-status.bq-err{color:#d93025;opacity:1}\n.bq-actions{display:flex;justify-content:flex-end;gap:8px}\n.bq-btn{padding:9px 16px;border:0;border-radius:10px;background:rgba(6,10,38,.07);color:inherit;font:inherit;cursor:pointer}\nhtml.dark .bq-btn{background:rgba(255,255,255,.12)}\n.bq-btn.bq-primary{background:#615ced;color:#fff}\n.bq-btn:disabled{opacity:.5}\n#bq-toast{position:fixed;left:50%;bottom:96px;z-index:2147483200;max-width:calc(100vw - 32px);padding:10px 16px;border-radius:12px;background:#1d1d1f;color:#fff;font-size:13px;transform:translateX(-50%);opacity:0;pointer-events:none;transition:opacity .2s;word-break:break-word}\n#bq-toast.show{opacity:1}\n#bq-toast.bq-err{background:#d93025}\n.share-logo-content{display:none!important}\nhtml{overscroll-behavior-y:none;-webkit-tap-highlight-color:transparent}\nbody{touch-action:manipulation}\n*,*::before,*::after{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}\nhtml.mobile .sidebar-wrapper .sidebar:not(.sidebar--collapsed),\nhtml.mobile .sidebar-wrapper .sidebar__body {\n  width: 14rem !important;\n  max-width: 14rem !important;\n}\nhtml.mobile .sidebar-wrapper .sidebar,\nhtml.mobile .sidebar-wrapper .sidebar__body,\nhtml.mobile .sidebar-user {\n  background: var(--background-primary) !important;\n}\nhtml.mobile .sidebar-wrapper .sidebar__body {\n  display: flex !important;\n  flex-direction: column !important;\n}\nhtml.mobile .sidebar-wrapper .sidebar__list {\n  scrollbar-width: none !important;\n  scrollbar-gutter: auto !important;\n}\nhtml.mobile .sidebar-wrapper .sidebar__list::-webkit-scrollbar {\n  display: none !important;\n}\nhtml.mobile .sidebar-entry-fixed-list {\n  display: contents !important;\n}\nhtml.mobile .sidebar-temporary {\n  order: -3 !important;\n  flex: none !important;\n  height: 2.6rem !important;\n  margin: 0 !important;\n  padding: 0 .95rem !important;\n  justify-content: flex-end !important;\n  background: transparent !important;\n}\nhtml.mobile .sidebar-temporary .search-container,\nhtml.mobile .sidebar-temporary .chat-search {\n  position: static !important;\n  width: auto !important;\n}\nhtml.mobile .sidebar-temporary .chat-search-mobile {\n  height: 2.6rem !important;\n  padding: 0 !important;\n  gap: 0 !important;\n  background: transparent !important;\n}\nhtml.mobile .sidebar-temporary .chat-search-icon-other {\n  font-size: 1rem !important;\n}\nhtml.mobile .sidebar-temporary .chat-search-input {\n  position: absolute !important;\n  top: 0 !important;\n  bottom: 0 !important;\n  right: .4rem !important;\n  left: auto !important;\n  width: 3rem !important;\n  opacity: 0 !important;\n  visibility: visible !important;\n}\nhtml.mobile .sidebar-temporary:focus-within,\nhtml.mobile .sidebar-temporary.sidebar-temporary-focus,\nhtml.mobile .sidebar-temporary:has(.chat-search-input:not(:placeholder-shown)) {\n  justify-content: stretch !important;\n  padding: 0 .6rem !important;\n}\nhtml.mobile .sidebar-temporary:focus-within .search-container,\nhtml.mobile .sidebar-temporary.sidebar-temporary-focus .search-container,\nhtml.mobile .sidebar-temporary:has(.chat-search-input:not(:placeholder-shown)) .search-container,\nhtml.mobile .sidebar-temporary:focus-within .chat-search,\nhtml.mobile .sidebar-temporary.sidebar-temporary-focus .chat-search,\nhtml.mobile .sidebar-temporary:has(.chat-search-input:not(:placeholder-shown)) .chat-search {\n  width: 100% !important;\n}\nhtml.mobile .sidebar-temporary:focus-within .chat-search-mobile,\nhtml.mobile .sidebar-temporary.sidebar-temporary-focus .chat-search-mobile,\nhtml.mobile .sidebar-temporary:has(.chat-search-input:not(:placeholder-shown)) .chat-search-mobile {\n  height: 2.1rem !important;\n  padding: 0 .625rem !important;\n  gap: .5rem !important;\n  border-radius: .6rem !important;\n  background: var(--background-capsule) !important;\n}\nhtml.mobile .sidebar-temporary:focus-within .chat-search-input,\nhtml.mobile .sidebar-temporary.sidebar-temporary-focus .chat-search-input,\nhtml.mobile .sidebar-temporary:has(.chat-search-input:not(:placeholder-shown)) .chat-search-input {\n  position: static !important;\n  width: 100% !important;\n  opacity: 1 !important;\n  font-size: .7rem !important;\n}\nhtml.mobile .sidebar-entry-fixed-list__item,\nhtml.mobile .sidebar-entry-list__item {\n  height: 2.2rem !important;\n  max-height: 2.2rem !important;\n  margin: 0 .4rem !important;\n  padding: 0 .55rem !important;\n  gap: .55rem !important;\n  border-radius: .45rem !important;\n}\nhtml.mobile .sidebar-entry-list {\n  padding: 0 !important;\n}\nhtml.mobile .sidebar-entry-fixed-list__icon,\nhtml.mobile .sidebar-entry-list__icon {\n  font-size: .85rem !important;\n}\nhtml.mobile .sidebar-entry-fixed-list__text,\nhtml.mobile .sidebar-entry-list__text {\n  font-size: .7rem !important;\n  font-weight: 500 !important;\n  line-height: 1.3 !important;\n}\nhtml.mobile .sidebar-entry-fixed-list__item[aria-label=\"New Chat\"] {\n  height: 2.25rem !important;\n  max-height: 2.25rem !important;\n  margin: .1rem .45rem .35rem !important;\n  justify-content: center !important;\n  gap: .4rem !important;\n  border-radius: .75rem !important;\n  background: color-mix(in srgb, var(--text-primary) 6%, transparent) !important;\n}\nhtml.mobile .sidebar-entry-fixed-list__item[aria-label=\"New Chat\"] .sidebar-entry-fixed-list__text {\n  flex: none !important;\n  font-size: .75rem !important;\n}\nhtml.mobile .sidebar-entry-fixed-list__item[aria-label=\"My Library\"]::after {\n  content: \"\";\n  flex: none;\n  width: .38rem;\n  height: .38rem;\n  margin-right: .3rem;\n  border-top: .09rem solid currentColor;\n  border-right: .09rem solid currentColor;\n  transform: rotate(45deg);\n  opacity: .45;\n}\nhtml.mobile .sidebar-nav__section {\n  margin-top: .25rem !important;\n}\nhtml.mobile .project-container .project-list-title {\n  height: 2rem !important;\n  margin: 0 .4rem !important;\n  padding: 0 .55rem !important;\n}\nhtml.mobile .project-container .project-list-title .project-list-title-text {\n  font-size: .66rem !important;\n  color: var(--text-caption) !important;\n}\nhtml.mobile .project-container .project-list-title .project-title-right-icon {\n  font-size: .8rem !important;\n  padding: 0 !important;\n}\nhtml.mobile .project-container .project-list .project-item .project-item-header-mobile {\n  width: auto !important;\n  height: 2.2rem !important;\n  margin: 0 .4rem !important;\n  padding: 0 .55rem !important;\n  border-radius: .45rem !important;\n}\nhtml.mobile .project-container .project-list .project-item .project-item-header .project-item-left {\n  gap: .55rem !important;\n}\nhtml.mobile .project-container .project-list .project-item .project-item-icon-content {\n  width: .85rem !important;\n  height: .85rem !important;\n}\nhtml.mobile .project-container .project-list .project-item .project-item-icon,\nhtml.mobile .project-container .project-list .project-item .project-item-icon-emoji {\n  font-size: .85rem !important;\n}\nhtml.mobile .project-container .project-list .project-item .project-item-text {\n  font-size: .7rem !important;\n  font-weight: 500 !important;\n}\nhtml.mobile .sidebar-nav {\n  padding: 0 !important;\n}\nhtml.mobile .folder-button {\n  width: calc(100% - .8rem) !important;\n  height: 2rem !important;\n  margin: 0 .4rem !important;\n  padding: 0 .55rem !important;\n}\nhtml.mobile .folder-name {\n  font-size: .66rem !important;\n}\nhtml.mobile .folder-button-icon-container-icon {\n  font-size: .8rem !important;\n  padding: 0 !important;\n}\nhtml.mobile .sidebar-nav__chats,\nhtml.mobile .sidebar-nav__pinned {\n  gap: 0 !important;\n  padding: 0 !important;\n}\nhtml.mobile .sidebar-nav__time {\n  margin: .35rem 0 .1rem !important;\n  padding: 0 .95rem !important;\n  font-size: .56rem !important;\n}\nhtml.mobile .chat-item-drag {\n  box-sizing: border-box !important;\n  padding: 0 .4rem !important;\n}\nhtml.mobile .chat-item-drag .chat-item-drag-link-mobile {\n  display: flex !important;\n  align-items: center !important;\n  height: 2.2rem !important;\n  padding: 0 2rem 0 .55rem !important;\n  border-radius: .45rem !important;\n}\nhtml.mobile .chat-item-drag .chat-item-drag-link-mobile .chat-item-drag-link-content-tip-text {\n  max-width: 100% !important;\n  font-size: .68rem !important;\n  line-height: 1.3 !important;\n  font-weight: 500 !important;\n}\nhtml.mobile .chat-item-drag .chat-item-drag-web {\n  right: .75rem !important;\n}\nhtml.mobile .chat-item-drag .chat-item-drag-web .chat-item-drag-web-default-btn {\n  color: var(--text-caption) !important;\n}\nhtml.mobile .sidebar-user {\n  order: 99 !important;\n  flex: none !important;\n  height: auto !important;\n  padding: 0 0 env(safe-area-inset-bottom, 0px) !important;\n}\nhtml.mobile .sidebar-user .user-content .user-menu-btn-mobile {\n  height: 3.5rem !important;\n  padding: 0 .95rem !important;\n  background: transparent !important;\n}\nhtml.mobile .sidebar-user .user-content .user-menu-btn-mobile .user-menu-btn-content-left {\n  margin-right: .6rem !important;\n}\nhtml.mobile .sidebar-user .user-content .user-menu-btn-mobile .user-img {\n  width: 1.8rem !important;\n  height: 1.8rem !important;\n}\nhtml.mobile .sidebar-user .user-content .user-menu-btn-mobile .user-menu-btn-text-pad {\n  font-size: .78rem !important;\n  font-weight: 600 !important;\n}\nhtml.mobile .sidebar-user .user-content .user-menu-btn-mobile .user-menu-btn-icon {\n  display: none !important;\n}\n.mode-selector-drawer .mode-selector-drawer-control {\n  gap: .45rem !important;\n}\n.mode-selector-drawer .mode-selector-drawer-control .mode-selector-drawer-control-item {\n  height: 3.4rem !important;\n  padding: .4rem !important;\n  gap: .2rem !important;\n  border-radius: .5rem !important;\n  background: color-mix(in srgb, var(--text-primary) 7%, var(--background-light-gray)) !important;\n}\n.mode-selector-drawer .mode-selector-drawer-control .mode-selector-drawer-control-item .mode-selector-drawer-control-item-icon {\n  font-size: 1.1rem !important;\n}\n.mode-selector-drawer .mode-selector-drawer-control .mode-selector-drawer-control-item::after {\n  font-size: .56rem;\n  font-weight: 500;\n  line-height: 1;\n  color: var(--character-primary-text);\n}\n.mode-selector-drawer .mode-selector-drawer-control .mode-selector-drawer-control-item-disabled::after {\n  color: var(--character-quaternary-text);\n}\n.mode-selector-drawer .mode-selector-drawer-control .mode-selector-drawer-control-item:nth-child(1)::after { content: \"Camera\"; }\n.mode-selector-drawer .mode-selector-drawer-control .mode-selector-drawer-control-item:nth-child(2)::after { content: \"Photos\"; }\n.mode-selector-drawer .mode-selector-drawer-control .mode-selector-drawer-control-item:nth-child(3)::after { content: \"Video\"; }\n.mode-selector-drawer .mode-selector-drawer-control .mode-selector-drawer-control-item:nth-child(4)::after { content: \"Files\"; }\n.sidebar-wrapper,\n.sidebar-wrapper *,\n.sidebar-wrapper *::before,\n.sidebar-wrapper *::after,\n.sidebar-wrapper__mask,\n.sidebar-header-wrapper,\n.sidebar-header-wrapper * {\n  transition-duration: 1ms !important;\n  transition-delay: 0s !important;\n  animation-duration: 1ms !important;\n  animation-delay: 0s !important;\n}\n.sidebar-wrapper .sidebar {\n  contain: layout paint style;\n}\n[class*=\"qwen-chat-v2-\"][class*=\"-enter\"],\n[class*=\"qwen-chat-v2-\"][class*=\"-leave\"],\n[class*=\"qwen-chat-v2-\"][class*=\"-appear\"],\n[class*=\"qwen-chat-v2-\"][class*=\"-motion\"],\n.qwen-chat-v2-dropdown-menu-popup,\n.qwen-chat-v2-dropdown-menu-popup *,\n.qwen-chat-v2-popover,\n.qwen-chat-v2-popover *,\n.qwen-chat-v2-drawer,\n.qwen-chat-v2-drawer *,\n.qwen-chat-v2-modal,\n.qwen-chat-v2-modal *,\n.ant-modal-mask,\n.ant-drawer-mask {\n  transition-duration: 1ms !important;\n  transition-delay: 0s !important;\n  animation-duration: 1ms !important;\n  animation-delay: 0s !important;\n}\n.message-input-wrapper,\n.message-input-wrapper *,\n.message-input-container-area,\n.message-input-container-area * {\n  transition-duration: 1ms !important;\n  transition-delay: 0s !important;\n}\nbutton,\n[role=\"button\"],\n[role=\"option\"],\n.sidebar-toggle-button,\n.sidebar-toggle-icon,\n.sidebar-entry-list__item,\n.sidebar-entry-fixed-list__item,\n.message-input-container-area * {\n  touch-action: manipulation;\n  -webkit-tap-highlight-color: transparent;\n}\n\nhtml.bq-pick .mode-selector-drawer {\n  opacity: 0 !important;\n  pointer-events: none !important;\n}\nhtml.bq-pick .mode-selector-drawer,\nhtml.bq-pick .mode-selector-drawer * {\n  visibility: hidden !important;\n  transition: none !important;\n  animation: none !important;\n}\n";var add=function(){var t=document.head||document.documentElement;if(!t){setTimeout(add,10);return;}if(document.getElementById("bq-style"))return;var s=document.createElement("style");s.id="bq-style";s.textContent=css;t.appendChild(s);};var go=function(){var d=document.documentElement;if(!d){setTimeout(go,10);return;}add();new MutationObserver(add).observe(d,{childList:true});};go();})();
;["BQ","__bqApi","__bqLoaded","__bqBack","__bqPickEnd"].forEach(function(k){try{var d=Object.getOwnPropertyDescriptor(window,k);if(d&&d.configurable&&"value" in d)Object.defineProperty(window,k,{value:d.value,writable:true,configurable:true,enumerable:false});}catch(e){}});
})();
