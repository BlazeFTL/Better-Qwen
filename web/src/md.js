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
