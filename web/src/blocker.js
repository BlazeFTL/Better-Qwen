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
