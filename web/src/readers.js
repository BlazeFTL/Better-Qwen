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
