(() => {
  const BQ = (globalThis.BQ = globalThis.BQ || {});
  const KEY = "bq:eb:rules";
  const PAGE_EV = new Set(["pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick", "auxclick", "contextmenu"]);
  const GATE_EV = [...PAGE_EV, "touchstart", "touchend"];
  const st = { rules: [], all: true, picking: false, open: false, min: false, rules_view: false, prev: false, moved: false, el: null, drag: null, vars: [], near: [] };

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
  let lastPos = null;
  let raf = 0;
  let inited = false;
  let tap = null;

  const SVG = {
    target:
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="14" height="14" rx="3" stroke-dasharray="3 3"/><path d="M12 12l8 3-3.4 1.6L15 20z"/></svg>'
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

  function nearby(el) {
    const list = [];
    let p = el.parentElement;
    const up = [];
    while (p && p !== document.body && p !== document.documentElement && up.length < 7) {
      up.push(p);
      p = p.parentElement;
    }
    up.reverse().forEach((n) => list.push({ g: "Parents", n }));
    [...el.children].slice(0, 8).forEach((n) => list.push({ g: "Children", n }));
    const sib = [];
    let a = el.previousElementSibling;
    for (let i = 0; a && i < 3; i++, a = a.previousElementSibling) sib.unshift(a);
    a = el.nextElementSibling;
    for (let i = 0; a && i < 3; i++, a = a.nextElementSibling) sib.push(a);
    sib.forEach((n) => list.push({ g: "Siblings", n }));
    return list;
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
:host{all:initial;position:fixed;inset:0;z-index:2147483300;pointer-events:none;display:block;font:14px/1.35 system-ui,-apple-system,Roboto,sans-serif;color:#1d1d1f;--bg:#fff;--fg:#1d1d1f;--mut:rgba(6,10,38,.07);--line:rgba(6,10,38,.16);--acc:#615ced}
:host(.dk){color:#f2f2f2;--bg:#2b2b2e;--fg:#f2f2f2;--mut:rgba(255,255,255,.11);--line:rgba(255,255,255,.2)}
*{box-sizing:border-box}
button{font:inherit;color:inherit;border:0;background:var(--mut);border-radius:10px;padding:8px 12px;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
button:active{opacity:.6}
.fab{position:fixed;top:12px;right:60px;width:34px;height:34px;padding:0;border-radius:50%;display:flex;align-items:center;justify-content:center;pointer-events:auto;background:var(--bg);color:var(--fg);box-shadow:0 0 0 1px var(--line)}
.fab.on{background:var(--acc);color:#fff;box-shadow:none}
.layer{position:fixed;inset:0;pointer-events:none}
.hl{position:fixed;pointer-events:none;border:2px solid #e5484d;background:rgba(229,72,77,.16);border-radius:3px}
.hl.main{background:rgba(229,72,77,.34)}
.panel{position:fixed;left:8px;bottom:8px;width:min(440px,calc(100vw - 16px));max-height:64vh;display:flex;flex-direction:column;background:var(--bg);color:var(--fg);border-radius:14px;box-shadow:0 8px 30px rgba(0,0,0,.3),0 0 0 1px var(--line);pointer-events:auto;overflow:hidden}
.bar{display:flex;align-items:center;gap:4px;padding:5px 5px 5px 10px;touch-action:none;background:var(--mut);user-select:none;-webkit-user-select:none}
.bar .t{flex:1;font-weight:600;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bar button{padding:6px 10px;background:transparent;font-size:13px}
.body,.rules{display:flex;flex-direction:column;gap:8px;padding:10px;overflow:auto;overscroll-behavior:contain;min-height:0}
.panel.min .body,.panel.min .rules{display:none}
.rules[hidden],.body[hidden]{display:none}
.hint{font-size:12px;opacity:.75}
textarea{width:100%;min-height:56px;resize:vertical;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:transparent;color:inherit;font:13px/1.4 ui-monospace,Menlo,Consolas,monospace;outline:none}
textarea:focus{border-color:var(--acc)}
textarea.bad{border-color:#d93025}
.meta{font-size:12px;opacity:.7}
.meta.bad{color:#d93025;opacity:1}
.row{display:flex;gap:6px}
.row button{flex:1;padding:9px 6px}
.pri{background:var(--acc)!important;color:#fff!important}
.row button.on{outline:2px solid var(--acc)}
.sec{font-size:11px;text-transform:uppercase;letter-spacing:.05em;opacity:.55;margin-top:2px}
.li{display:flex;align-items:center;gap:8px;width:100%;text-align:left;padding:7px 8px;border-radius:8px;background:transparent;font:12px/1.3 ui-monospace,Menlo,Consolas,monospace}
.li.cur{background:var(--mut)}
.li .s{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.li .n{opacity:.55;font-size:11px;flex:none}
.rule{display:flex;align-items:center;gap:6px}
.rule .s{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;background:transparent;font:12px ui-monospace,Menlo,Consolas,monospace;padding:8px 6px}
.rule .tg{padding:6px 10px;font-size:12px}
.rule.off .s{opacity:.45;text-decoration:line-through}
.toast{position:fixed;left:50%;bottom:88px;max-width:calc(100vw - 32px);transform:translateX(-50%);padding:9px 14px;border-radius:12px;background:#1d1d1f;color:#fff;font-size:13px;opacity:0;transition:opacity .2s;pointer-events:none}
.toast.show{opacity:1}
.toast.err{background:#d93025}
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

  function place() {
    if (!fab) return;
    let top = 12;
    let right = 60;
    const hr = document.querySelector("header .header-right, .header-right");
    if (hr) {
      const r = hr.getBoundingClientRect();
      if (r.height > 0 && r.top < 140 && r.left > 80) lastPos = { top: r.top + (r.height - 34) / 2, right: innerWidth - r.left + 8 };
    }
    if (lastPos) {
      top = lastPos.top;
      right = lastPos.right;
    }
    top = Math.max(4, Math.min(top, innerHeight - 40));
    right = Math.max(8, Math.min(right, innerWidth - 48));
    fab.style.top = top + "px";
    fab.style.right = right + "px";
  }

  function buildPanel() {
    panel = document.createElement("div");
    panel.className = "panel";
    panel.innerHTML = `<div class="bar" data-drag><span class="t">Element blocker</span><button type="button" data-a="rules">Rules <span class="rc"></span></button><button type="button" data-a="min" aria-label="Minimize">&#8212;</button><button type="button" data-a="close" aria-label="Close">&#10005;</button></div>
<div class="body"><div class="hint"></div><textarea spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" rows="2" placeholder="CSS selector"></textarea><div class="meta"></div><div class="row"><button type="button" data-a="pick">Pick</button><button type="button" data-a="preview">Preview</button><button type="button" class="pri" data-a="create">Create</button></div><div class="row"><button type="button" data-a="up">Parent</button><button type="button" data-a="down">Child</button><button type="button" data-a="prevsib">Prev</button><button type="button" data-a="nextsib">Next</button></div><div class="list"></div></div>
<div class="rules" hidden></div>`;
    root.appendChild(panel);
    ta = panel.querySelector("textarea");
    ta.addEventListener("input", onInput);
  }

  const $ = (s) => panel && panel.querySelector(s);

  function hint() {
    const h = $(".hint");
    if (!h) return;
    h.textContent = st.picking ? "Tap an element on the page. Tap Pick again to use the page normally." : st.el ? "Edit the selector if needed, then Create." : "Tap Pick, or type a selector.";
    $('[data-a="pick"]').classList.toggle("on", st.picking);
    $('[data-a="preview"]').classList.toggle("on", st.prev);
    fab.classList.toggle("on", st.open);
  }

  function meta() {
    const sel = clean(ta.value);
    const m = $(".meta");
    const l = qsa(sel);
    ta.classList.toggle("bad", !!sel && !l);
    m.classList.toggle("bad", !!sel && !l);
    m.textContent = !sel ? "" : l ? l.length + (l.length === 1 ? " match" : " matches") : "Invalid selector";
  }

  function lists() {
    const el = st.el;
    const box = $(".list");
    if (!el) {
      box.innerHTML = "";
      return;
    }
    st.vars = variants(el);
    st.near = nearby(el);
    let h = '<div class="sec">Selectors</div>';
    st.vars.forEach((v, i) => {
      h += `<button type="button" class="li${clean(ta.value) === v.s ? " cur" : ""}" data-a="var" data-i="${i}"><span class="s">${esc(v.s)}</span><span class="n">${v.n < 0 ? "?" : v.n}</span></button>`;
    });
    let g = "";
    st.near.forEach((x, i) => {
      if (x.g !== g) {
        g = x.g;
        h += `<div class="sec">${g}</div>`;
      }
      h += `<button type="button" class="li" data-a="node" data-i="${i}"><span class="s">${esc(simple(x.n))}</span></button>`;
    });
    box.innerHTML = h;
  }

  function paint() {
    raf = 0;
    if (!layer) return;
    const boxes = [];
    if (st.open && !st.prev && !st.min) {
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
    panel.style.left = "8px";
    panel.style.right = "";
    if (low) {
      panel.style.top = "8px";
      panel.style.bottom = "auto";
    } else {
      panel.style.top = "auto";
      panel.style.bottom = "8px";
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
    const v = variants(el);
    const best = v.find((x) => x.n >= 1 && x.n <= 3) || v[v.length - 1];
    ta.value = best ? best.s : simple(el);
    if (st.prev) setPreview(check(clean(ta.value)).err ? "" : clean(ta.value));
    meta();
    lists();
    hint();
    schedule();
  }

  function onInput() {
    if (st.prev) setPreview(check(clean(ta.value)).err ? "" : clean(ta.value));
    meta();
    const l = qsa(clean(ta.value));
    if (l && l.length && !l.includes(st.el)) st.el = l[0];
    lists();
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
    st.picking = true;
    syncRulesCount();
    hint();
    schedule();
  }

  function closePanel() {
    st.open = false;
    st.picking = false;
    st.prev = false;
    st.el = null;
    setPreview("");
    if (panel) {
      panel.remove();
      panel = null;
      ta = null;
    }
    fab.classList.remove("on");
    schedule();
  }

  function syncRulesCount() {
    const c = $(".rc");
    if (c) c.textContent = st.rules.length ? "(" + st.rules.length + ")" : "";
  }

  function renderRules() {
    const box = $(".rules");
    let h = `<div class="row"><button type="button" data-a="all" class="${st.all ? "on" : ""}">Blocking: ${st.all ? "On" : "Off"}</button><button type="button" data-a="back">Back</button></div>`;
    if (!st.rules.length) h += '<div class="hint">No rules yet.</div>';
    st.rules.forEach((r, i) => {
      h += `<div class="rule${r.on === false ? " off" : ""}"><button type="button" class="tg" data-a="tog" data-i="${i}">${r.on === false ? "Off" : "On"}</button><button type="button" class="s" data-a="edit" data-i="${i}">${esc(r.s)}</button><button type="button" class="tg" data-a="del" data-i="${i}" aria-label="Delete">&#10005;</button></div>`;
    });
    box.innerHTML = h;
  }

  function showRules(on) {
    st.rules_view = on;
    st.picking = false;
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

  function step(kind) {
    const el = st.el;
    if (!el) return toast("Pick an element first.", true);
    let n = null;
    if (kind === "up") n = el.parentElement;
    else if (kind === "down") n = el.firstElementChild;
    else if (kind === "prevsib") n = el.previousElementSibling;
    else n = el.nextElementSibling;
    if (!n || n === document.body || n === document.documentElement) return toast("Nothing there.", true);
    select(n);
  }

  function act(a, node) {
    const i = Number(node.dataset.i);
    if (a === "fab") return st.open ? closePanel() : openPanel();
    if (!panel) return;
    if (a === "close") return closePanel();
    if (a === "min") {
      st.min = !st.min;
      panel.classList.toggle("min", st.min);
      return schedule();
    }
    if (a === "rules") return showRules(!st.rules_view);
    if (a === "back") return showRules(false);
    if (a === "pick") {
      st.picking = !st.picking;
      if (st.picking && st.prev) {
        st.prev = false;
        setPreview("");
      }
      return hint();
    }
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
    if (a === "up" || a === "down" || a === "prevsib" || a === "nextsib") return step(a);
    if (a === "var" && st.vars[i]) return setSel(st.vars[i].s);
    if (a === "node" && st.near[i]) return select(st.near[i].n);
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
        lists();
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
    if (!t || t === host || t === document.documentElement || t === document.body) return toast("Nothing to select there.", true);
    st.picking = false;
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
    if (!st.picking) return;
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
    setInterval(tick, 500);
    tick();
  }

  BQ.blocker = { init, tick };
})();
