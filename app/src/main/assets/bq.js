(function(){if(window.top!==window||window.__bqLoaded)return;window.__bqLoaded=1;
(() => {
  const TOKEN = "__BQ_TOKEN__";
  const nativeFetch = window.fetch.bind(window);
  const BQ = (globalThis.BQ = globalThis.BQ || {});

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
      t: TOKEN,
      u: m.url,
      h: JSON.stringify(m.headers || {}),
      max: String(m.maxBytes || 60e6),
      to: String(m.timeout || 60000)
    });
    try {
      const r = await nativeFetch("/__bq/fetch?" + q.toString(), { cache: "no-store", credentials: "omit" });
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

  globalThis.__bqApi = {
    runtime: {
      sendMessage: async (m) => (m && m.type === "bq-fetch" ? bqFetch(m) : undefined)
    },
    storage: {
      local: {
        get: async (keys) => {
          const d = read();
          const out = {};
          (Array.isArray(keys) ? keys : [keys]).forEach((k) => {
            if (k in d) out[k] = d[k];
          });
          return out;
        },
        set: async (o) => {
          const d = Object.assign(read(), o);
          try {
            localStorage.setItem(KEY, JSON.stringify(d));
          } catch {}
        }
      }
    }
  };

  BQ.android = {
    async pickFolder(onStatus) {
      const info = await new Promise((res) => {
        window.__bqFolder = res;
        window.BQNative.pickFolder();
      });
      delete window.__bqFolder;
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
              const r = await nativeFetch("/__bq/file?t=" + TOKEN + "&id=" + f.id, { cache: "no-store" });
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

  function saveUrl(href, name) {
    nativeFetch(href)
      .then((r) => r.blob())
      .then(async (b) => window.BQNative.saveFile(name || "download", b.type || "application/octet-stream", await toB64(b)))
      .catch(() => {});
  }

  const blobLike = (h) => /^(blob:|data:)/.test(h || "");

  const origClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.hasAttribute("download") && blobLike(this.href)) {
      saveUrl(this.href, this.getAttribute("download"));
      return;
    }
    return origClick.apply(this, arguments);
  };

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
    let raf = 0;
    new MutationObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(inject);
    }).observe(document.documentElement, { childList: true, subtree: true });
    inject();
  }
  start();
})();

;(function(){var s=document.createElement("style");s.textContent=".bq-plus{width:32px;height:32px;min-width:32px;border-radius:50%;border:0;padding:0;margin-right:4px;display:inline-flex;align-items:center;justify-content:center;background:rgba(6,10,38,.06);color:inherit;cursor:pointer;flex:0 0 auto}\n.bq-plus:active{opacity:.65}\nhtml.dark .bq-plus{background:rgba(255,255,255,.12)}\n#bq-menu{position:fixed;z-index:2147483000;width:252px;max-width:calc(100vw - 16px);max-height:calc(100vh - 96px);overflow:auto;padding:6px;border-radius:16px;background:#fff;color:#1d1d1f;box-shadow:0 8px 30px rgba(0,0,0,.18),0 0 0 1px rgba(0,0,0,.06);font-size:14px;line-height:1.3;font-family:inherit}\nhtml.dark #bq-menu{background:#2b2b2e;color:#f2f2f2;box-shadow:0 8px 30px rgba(0,0,0,.5),0 0 0 1px rgba(255,255,255,.08)}\n#bq-menu .bq-item{display:flex;align-items:center;gap:12px;width:100%;padding:11px 12px;border:0;border-radius:10px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}\n#bq-menu .bq-item:active,#bq-menu .bq-item:hover{background:rgba(6,10,38,.06)}\nhtml.dark #bq-menu .bq-item:active,html.dark #bq-menu .bq-item:hover{background:rgba(255,255,255,.1)}\n#bq-menu .bq-item span{flex:1}\n#bq-menu .bq-chev{flex:0 0 auto;width:16px;height:16px;opacity:.6;transition:transform .15s}\n#bq-menu .bq-item.open .bq-chev{transform:rotate(90deg)}\n#bq-menu .bq-sub{margin-left:30px}\n#bq-menu .bq-sub[hidden]{display:none}\n#bq-menu .bq-sep{height:1px;margin:6px 8px;background:rgba(6,10,38,.1)}\nhtml.dark #bq-menu .bq-sep{background:rgba(255,255,255,.12)}\n#bq-menu .bq-mode{display:flex;align-items:center;justify-content:space-between;padding:6px 12px 8px;font-size:13px;opacity:.9}\n#bq-menu .bq-mode div{display:flex;gap:4px;padding:2px;border-radius:999px;background:rgba(6,10,38,.06)}\nhtml.dark #bq-menu .bq-mode div{background:rgba(255,255,255,.1)}\n#bq-menu .bq-mode button{border:0;border-radius:999px;padding:5px 12px;background:transparent;color:inherit;font:inherit;cursor:pointer}\n#bq-menu .bq-mode button.on{background:#615ced;color:#fff}\n#bq-overlay{position:fixed;inset:0;z-index:2147483100;display:flex;align-items:flex-start;justify-content:center;padding:12vh 16px 16px;background:rgba(0,0,0,.4);font-family:inherit}\n.bq-card{width:100%;max-width:440px;padding:18px;border-radius:18px;background:#fff;color:#1d1d1f;box-shadow:0 12px 40px rgba(0,0,0,.25);font-size:14px}\nhtml.dark .bq-card{background:#2b2b2e;color:#f2f2f2}\n.bq-title{margin-bottom:12px;font-size:16px;font-weight:600}\n.bq-input{display:block;box-sizing:border-box;width:100%;margin-bottom:10px;padding:11px 12px;border:1px solid rgba(6,10,38,.18);border-radius:10px;background:transparent;color:inherit;font:inherit;outline:none}\n.bq-input:focus{border-color:#615ced}\nhtml.dark .bq-input{border-color:rgba(255,255,255,.2)}\n.bq-check{display:flex;align-items:center;gap:8px;margin-bottom:10px}\n.bq-check input[type=checkbox]{width:16px;height:16px}\n.bq-check span{flex:1}\n.bq-num{width:64px;padding:6px 8px;border:1px solid rgba(6,10,38,.18);border-radius:8px;background:transparent;color:inherit;font:inherit}\nhtml.dark .bq-num{border-color:rgba(255,255,255,.2)}\n.bq-status{min-height:18px;margin-bottom:10px;font-size:13px;opacity:.75;word-break:break-word}\n.bq-status.bq-err{color:#d93025;opacity:1}\n.bq-actions{display:flex;justify-content:flex-end;gap:8px}\n.bq-btn{padding:9px 16px;border:0;border-radius:10px;background:rgba(6,10,38,.07);color:inherit;font:inherit;cursor:pointer}\nhtml.dark .bq-btn{background:rgba(255,255,255,.12)}\n.bq-btn.bq-primary{background:#615ced;color:#fff}\n.bq-btn:disabled{opacity:.5}\n#bq-toast{position:fixed;left:50%;bottom:96px;z-index:2147483200;max-width:calc(100vw - 32px);padding:10px 16px;border-radius:12px;background:#1d1d1f;color:#fff;font-size:13px;transform:translateX(-50%);opacity:0;pointer-events:none;transition:opacity .2s;word-break:break-word}\n#bq-toast.show{opacity:1}\n#bq-toast.bq-err{background:#d93025}\n";var add=function(){var t=document.head||document.documentElement;if(!t){setTimeout(add,10);return;}t.appendChild(s);};add();})();
})();
