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
