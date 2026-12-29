(() => {
  if (window.__ftl) return;
  window.__ftl = 1;
  const parse = JSON.parse, KEY = 'xdt_api__v1__feed__timeline__connection';
  const media = new Map();
  const isAd = n => n && (n.ad || n.media?.injected || n.media?.ad_id);
  const clean = o => {
    if (!o || typeof o !== 'object') return;
    for (const k in o) {
      const v = o[k];
      if (k.startsWith(KEY) && v?.edges) v.edges = v.edges.filter(e => !isAd(e?.node));
      else clean(v);
    }
  };
  const nodes = m => m.carousel_media?.length ? m.carousel_media : [m];
  const best = l => l?.length ? l.reduce((a, b) => b.width * b.height > a.width * a.height ? b : a) : null;
  const isVid = n => n.media_type === 2 || !!n.video_versions?.length;
  const urlOf = n => (isVid(n) ? best(n.video_versions) : best(n.ftlFull || n.image_versions2?.candidates))?.url;
  const smallOf = n => {
    const l = n.image_versions2?.candidates || [];
    return (l.filter(c => c.width >= 320).sort((a, b) => a.width - b.width)[0] || l[0])?.url || '';
  };
  const usable = m => nodes(m).every(urlOf);
  const GRID = /user_timeline_graphql|clips__user|discover__web__explore/;
  const slim = o => {
    if (!o || typeof o !== 'object') return;
    const c = o.image_versions2?.candidates;
    if (c) {
      const fit = c.filter(i => i.width <= 750);
      if (fit.some(i => i.width >= 480)) { o.ftlFull = c; o.image_versions2 = { ...o.image_versions2, candidates: fit }; }
    }
    for (const k in o) slim(o[k]);
  };
  const thin = o => {
    if (!o || typeof o !== 'object') return;
    for (const k in o) GRID.test(k) ? slim(o[k]) : thin(o[k]);
  };
  const collect = o => {
    if (!o || typeof o !== 'object') return;
    if (typeof o.code === 'string' && (o.image_versions2 || o.video_versions || o.carousel_media)) {
      if (!media.get(o.code)?.ftlApi && (!media.has(o.code) || usable(o))) media.set(o.code, o);
      if (media.size > 400) media.delete(media.keys().next().value);
    }
    for (const k in o) collect(o[k]);
  };
  JSON.parse = function (t, r) {
    const o = parse.call(this, t, r);
    if (typeof t === 'string') {
      if (t.includes(KEY)) clean(o);
      if (t.includes('"image_versions2"')) {
        collect(o);
        if (GRID.test(t)) thin(o);
      }
    }
    return o;
  };
  const blocked = /\/ajax\/(bz|qm)|logging_client_events/;
  const beacon = navigator.sendBeacon.bind(navigator);
  navigator.sendBeacon = (u, d) => blocked.test(u) || beacon(u, d);
  try { localStorage.setItem('ig_uta_b', 'true'); } catch {}

  const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const codeOf = h => h?.match(/\/(?:p|reels?|tv)\/(?!audio\/)([\w-]{5,})/)?.[1];
  const toId = c => [...(c.length > 28 ? c.slice(0, -28) : c)].reduce((n, ch) => n * 64n + BigInt(ABC.indexOf(ch)), 0n).toString();
  const toCode = id => { let n = BigInt(id), s = ''; while (n) { s = ABC[Number(n % 64n)] + s; n /= 64n; } return s; };
  const api = async (url, body, extra) => {
    const r = await fetch(url, { method: body === undefined ? 'GET' : 'POST', body, credentials: 'include', headers: {
      'X-IG-App-ID': '936619743392459',
      'X-Requested-With': 'XMLHttpRequest',
      'X-CSRFToken': document.cookie.match(/csrftoken=([^;]+)/)?.[1] || '',
      ...extra
    } });
    if (!r.ok) throw Error(`HTTP ${r.status}`);
    const t = (await r.text()).replace(/^for \(;;\);/, '');
    return parse(t.replace(/"(pk|id|comment_id|audio_cluster_id|audio_asset_id|audio_id)":\s*(\d{16,})/g, '"$1":"$2"'));
  };
  const token = key => {
    try { const t = window.require(key).token; if (t) return t; } catch {}
    for (const x of document.scripts) {
      const m = x.textContent.match(new RegExp(`"${key}",\\[\\],\\{"token":"([^"]+)"`));
      if (m) return m[1];
    }
    return '';
  };
  const gql = async (name, id, variables) => {
    try { id = window.require(`${name}_instagramRelayOperation`); } catch {}
    const dtsg = token('DTSGInitialData'), lsd = token('LSD');
    const j = await api('/api/graphql', new URLSearchParams({
      fb_dtsg: dtsg, jazoest: '2' + [...dtsg].reduce((n, c) => n + c.charCodeAt(0), 0), lsd,
      fb_api_caller_class: 'RelayModern', fb_api_req_friendly_name: name, server_timestamps: true,
      variables: JSON.stringify(variables), doc_id: id
    }), { 'X-FB-Friendly-Name': name, 'X-FB-LSD': lsd });
    if (j.errors || j.error || !j.data) throw Error(j.errors?.[0]?.message || j.errorSummary || 'Request rejected');
    return j.data;
  };
  const get = async code => {
    const m = media.get(code);
    if (m?.ftlApi) return m;
    try {
      const full = (await api(`/api/v1/media/${toId(code)}/info/`)).items[0];
      full.ftlApi = 1;
      media.set(code, full);
      return full;
    } catch (x) {
      if (m && usable(m) && m.user) return m;
      throw x;
    }
  };

  const save = (m, list) => {
    const all = nodes(m), user = (m.user || m.owner)?.username || 'instagram';
    const d = new Date();
    const date = `${String(d.getDate()).padStart(2, '0')}${d.toLocaleString('en', { month: 'short' })}-${d.getFullYear()}`;
    for (const i of list) {
      const n = all[i], url = urlOf(n), vid = isVid(n);
      if (!url) continue;
      const type = vid ? (m.product_type === 'clips' ? 'Reel' : 'Video') : 'Photo';
      const ext = url.split('?')[0].match(/\.(\w{3,4})$/)?.[1] || (vid ? 'mp4' : 'jpg');
      const name = `${user}_${type}_${date}_${m.code}${all.length > 1 ? `_${i + 1}` : ''}.${ext}`;
      window.ftlSave?.postMessage(JSON.stringify({ url, user, name }));
    }
  };

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  };
  let sheet, view;
  const close = () => { sheet?.remove(); sheet = null; };
  const PICK_CSS = `
:host{all:initial}
*{box-sizing:border-box;margin:0;font-family:system-ui,-apple-system,Roboto,sans-serif;-webkit-tap-highlight-color:transparent}
.o{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:22px;background:rgba(15,23,42,.45);touch-action:none;animation:f .15s}
.c{width:100%;max-width:380px;max-height:76vh;display:flex;flex-direction:column;background:#fff;color:#0f172a;border-radius:24px;box-shadow:0 24px 60px -12px rgba(15,23,42,.45);overflow:hidden;animation:u .2s cubic-bezier(.2,.8,.2,1)}
@keyframes f{from{opacity:0}}
@keyframes u{from{transform:translateY(16px) scale(.96)}}
button{border:0;cursor:pointer}
.h{display:flex;align-items:center;padding:16px 16px 0 18px}
.h div{flex:1}
h2{font-size:17px}
small{font-size:12.5px;color:#64748b}
.x{width:32px;height:32px;border-radius:50%;background:#f1f5f9;color:#475569;font-size:20px}
.b{display:flex;align-items:center;gap:8px;padding:12px 18px}
.b button{padding:8px 13px;border-radius:99px;background:#eef2ff;color:#4f46e5;font-size:13px;font-weight:600}
.b small{margin-left:auto}
.g{min-height:0;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;display:grid;grid-template-columns:repeat(3,1fr);gap:8px;padding:2px 18px}
.g.two{grid-template-columns:repeat(2,1fr)}
.t{position:relative;aspect-ratio:1;border-radius:14px;overflow:hidden;background:#e2e8f0;cursor:pointer}
.t img{display:block;width:100%;height:100%;object-fit:cover;opacity:.4;transition:opacity .15s}
.t.on img{opacity:1}
.t.on::after{content:"";position:absolute;inset:0;border-radius:14px;box-shadow:inset 0 0 0 3px #6366f1}
.k{position:absolute;top:6px;right:6px;z-index:1;width:22px;height:22px;border-radius:50%;border:2px solid #fff;background:rgba(15,23,42,.3);color:#fff;font-size:13px;font-weight:700;line-height:18px;text-align:center}
.on .k{background:#6366f1}
.l{position:absolute;left:6px;bottom:6px;z-index:1;padding:3px 7px;border-radius:99px;background:rgba(15,23,42,.72);color:#fff;font-size:10.5px;font-weight:700}
.v{position:absolute;left:6px;top:6px;z-index:1;display:flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:50%;background:rgba(15,23,42,.72)}
.go{flex:none;margin:12px 18px 18px;height:48px;border-radius:16px;background:linear-gradient(135deg,#6366f1,#8b5cf6);color:#fff;font-size:15px;font-weight:700}
.go:disabled{background:#e2e8f0;color:#94a3b8}`;
  const pick = m => {
    close();
    const all = nodes(m), sel = new Set(all.keys());
    const videos = all.filter(isVid).length;
    const count = (n, w) => n ? `${n} ${w}${n > 1 ? 's' : ''}` : '';
    sheet = el('div');
    const root = sheet.attachShadow({ mode: 'open' });
    const o = el('div', 'o'), c = el('div', 'c'), g = el('div', all.length === 2 || all.length === 4 ? 'g two' : 'g');
    const head = el('div', 'h'), title = el('div'), x = el('button', 'x', '×');
    title.append(el('h2', '', 'Download'), el('small', '', [count(all.length - videos, 'photo'), count(videos, 'video')].filter(Boolean).join(' · ')));
    head.append(title, x);
    const tools = el('div', 'b'), every = el('button', '', 'Select all'), none = el('button', '', 'Clear'), info = el('small');
    tools.append(every, none, info);
    const go = el('button', 'go');
    const draw = () => {
      tiles.forEach((t, i) => {
        const on = sel.has(i);
        t.classList.toggle('on', on);
        t.querySelector('.k').textContent = on ? '✓' : '';
      });
      info.textContent = `${sel.size} of ${all.length} selected`;
      go.disabled = !sel.size;
      go.textContent = sel.size ? `Download ${sel.size}` : 'Select media';
    };
    const tiles = all.map((n, i) => {
      const t = el('div', 't'), img = el('img'), vid = isVid(n);
      img.src = smallOf(n);
      const tag = el('span', vid ? 'v' : 'l', vid ? '' : `Photo ${i + 1}`);
      if (vid) tag.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="#fff"><rect x="2" y="6" width="13" height="12" rx="3"/><path d="m16 10.5 6-3.5v10l-6-3.5z"/></svg>';
      t.append(img, el('span', 'k'), tag);
      t.onclick = () => { sel.has(i) ? sel.delete(i) : sel.add(i); draw(); };
      return t;
    });
    g.append(...tiles);
    x.onclick = close;
    every.onclick = () => { all.forEach((n, i) => sel.add(i)); draw(); };
    none.onclick = () => { sel.clear(); draw(); };
    go.onclick = () => { save(m, [...sel].sort((a, b) => a - b)); close(); };
    o.onclick = e => { if (e.target === o) close(); };
    o.addEventListener('touchmove', e => {
      if (g.scrollHeight <= g.clientHeight || !e.composedPath().includes(g)) e.preventDefault();
    }, { passive: false });
    c.append(head, tools, g, go);
    o.append(c);
    root.append(el('style', '', PICK_CSS), o);
    draw();
    document.documentElement.appendChild(sheet);
  };
  const download = m => nodes(m).length > 1 ? pick(m) : save(m, [0]);

  const postCode = start => {
    const id = start.closest('[id^="clipsoverlay"]')?.id.match(/\d+/)?.[0];
    if (id) return toCode(id);
    const path = codeOf(location.pathname);
    for (let n = start.parentElement, i = 0; n && n !== document.body && i < 14; n = n.parentElement, i++) {
      const found = [...n.querySelectorAll('a[href]')].map(a => codeOf(a.getAttribute('href'))).filter(Boolean);
      if (found.length) return found.includes(path) ? path : found[0];
    }
    return path;
  };

  ['pointerdown', 'mousedown', 'touchstart', 'pointerup', 'mouseup', 'touchend'].forEach(t =>
    addEventListener(t, e => { if (e.target.closest?.('.ftl-dl,.ftl-on')) e.stopPropagation(); }, { capture: true, passive: true }));

  addEventListener('click', e => {
    const on = e.target.closest?.('.ftl-on');
    if (on) {
      e.preventDefault();
      e.stopPropagation();
      const code = postCode(on), post = location.pathname.match(/^\/(?:([\w.]+)\/)?(?:p|reel|tv)\/[\w-]{5,}\/?$/);
      setOff(false);
      document.querySelectorAll('.ftl-on').forEach(x => x.remove());
      if (code) openView(code, post ? post[1] || '' : undefined);
      return;
    }
    const b = e.target.closest?.('.ftl-dl');
    if (b) {
      e.preventDefault();
      e.stopPropagation();
      get(postCode(b)).then(download).catch(x => alert(`Download failed: ${x.message}`));
      return;
    }
    const song = e.target.closest?.('a[href*="/reels/audio/"]');
    if (song && !off() && audioPage(song)) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const a = e.target.closest?.('main a[href]');
    if (!a || off() || a.closest('article') || !codeOf(a.getAttribute('href'))) return;
    e.preventDefault();
    e.stopPropagation();
    openView(codeOf(a.getAttribute('href')));
  }, true);

  if (window.__ftlNext) {
    let n = 0;
    const timer = setInterval(() => {
      const img = [...document.querySelectorAll('article img')].find(i => i.offsetWidth > 200);
      if (!img?.complete && ++n < 200) return;
      clearInterval(timer);
      if (img) window.ftlSave?.postMessage('{"ready":1}');
    }, 50);
  }

  {
    const PAGE = /^\/(?!(reels|explore|direct|accounts|stories)\/?$)([\w.]+\/?)?$/;
    let x0, y0 = null, dy = 0, dot;
    const end = () => { y0 = null; dot?.remove(); dot = null; };
    const busy = t => {
      for (; t && t !== document.body; t = t.parentElement)
        if (t.scrollTop > 0 || t.getAttribute('role') === 'dialog' || getComputedStyle(t).position === 'fixed') return true;
      return scrollY > 0;
    };
    addEventListener('touchstart', e => {
      end();
      dy = 0;
      if (e.touches.length === 1 && !sheet && !view && PAGE.test(location.pathname) && !busy(e.target)) ({ clientX: x0, clientY: y0 } = e.touches[0]);
    }, { capture: true, passive: true });
    addEventListener('touchmove', e => {
      if (y0 === null) return;
      const t = e.touches[0];
      dy = t.clientY - y0;
      if (e.touches.length > 1 || dy < -8 || Math.abs(t.clientX - x0) > Math.max(24, dy)) return end();
      if (dy < 24) return;
      if (!dot) {
        dot = el('div', '', '↻');
        dot.style.cssText = 'position:fixed;left:50%;top:0;z-index:2147483647;width:40px;height:40px;margin-left:-20px;border-radius:50%;background:#fff;box-shadow:0 2px 10px #0004;font:24px/40px system-ui;text-align:center;pointer-events:none';
        document.documentElement.appendChild(dot);
      }
      dot.style.transform = `translateY(${Math.min(dy / 2, 90)}px) rotate(${dy * 2}deg)`;
      dot.style.color = dy > 130 ? '#4f46e5' : '#94a3b8';
    }, { capture: true, passive: true });
    addEventListener('touchend', () => {
      if (y0 === null || dy <= 130 || !dot) return end();
      y0 = null;
      dot.animate([{ rotate: '0deg' }, { rotate: '360deg' }], { duration: 700, iterations: Infinity });
      location.reload();
    }, { capture: true, passive: true });
    addEventListener('touchcancel', end, { capture: true, passive: true });
  }

  const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  const HEART = 'M12 20.500C7 17 3 13.500 3 8.800 3 6 5 4 7.600 4c1.900 0 3.500 1 4.400 2.700C12.900 5 14.500 4 16.400 4 19 4 21 6 21 8.800c0 4.700-4 8.200-9 11.700Z';
  const CHAT = 'M20.500 17A9.500 9.500 0 1 0 17 20.500l4 .5Z', SHARE = 'M22 3 9.500 10.500M22 3l-7 18-3.500-10.500L2 7Z';
  const SAVE = 'M12 3v12m-5-5 5 5 5-5M4 20h16', BACK = 'M20 12H4m7-7-7 7 7 7';
  const NOTE = 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm11-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z';
  const VIEW_CSS = `
:host{all:initial}
*{box-sizing:border-box;margin:0;padding:0;font-family:system-ui,Roboto,sans-serif;-webkit-tap-highlight-color:transparent}
.v{position:fixed;inset:0;z-index:2147483646;background:#000;color:#fff;font-size:14px}
button{background:none;border:0;color:inherit;font:inherit}
svg{width:28px;height:28px;display:block}
.top{position:absolute;left:0;right:0;top:0;height:52px;display:flex;align-items:center;gap:16px;padding:0 12px;font-size:19px;font-weight:700;text-shadow:0 1px 3px #000}
.s,.m{height:100%;scrollbar-width:none}
.s{overflow-y:auto;scroll-snap-type:y mandatory;overscroll-behavior:contain}
.p{position:relative;height:100%;overflow:hidden;scroll-snap-align:start;scroll-snap-stop:always}
.m{display:flex;overflow-x:auto;overflow-y:hidden;overscroll-behavior-x:contain;scroll-snap-type:x mandatory}
.m>*,.th{flex:0 0 100%;width:100%;height:100%;object-fit:contain;scroll-snap-align:start;scroll-snap-stop:always}
.n{position:absolute;right:10px;top:max(60px,calc(50% - var(--h,50%) + 12px));padding:5px 10px;border-radius:99px;background:#0008}
.a{position:absolute;right:8px;bottom:20px;display:flex;flex-direction:column;gap:18px;filter:drop-shadow(0 1px 3px #000a)}
.a button{display:flex;flex-direction:column;align-items:center;gap:4px;font-size:12px}
.liked svg{fill:#ff3040;color:#ff3040}
.i{position:absolute;left:12px;right:60px;bottom:24px;text-shadow:0 1px 3px #000}
.u{display:flex;align-items:center;gap:8px;font-weight:700}
.u img{width:36px;height:36px;border-radius:50%}
.c{margin-top:8px;white-space:pre-wrap;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:1;overflow:hidden}
.c.open{-webkit-line-clamp:unset;max-height:40vh;overflow:auto;background:#000a}
.sub{margin-top:6px;font-size:12px}
.sng{display:flex;align-items:center;gap:7px;width:fit-content;max-width:100%;margin-top:10px;padding:5px 10px;border-radius:99px;background:#ffffff14;font-size:12px}
.sng svg{flex:none;width:12px;height:12px}
.sng span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sk{position:absolute;left:0;right:0;bottom:0;height:20px;touch-action:none}
.sk::before,.bar{content:"";position:absolute;left:0;bottom:0;height:3px;background:#fff}
.sk::before{right:0;opacity:.25}
.bar{width:0}
.sk.drag::before,.sk.drag .bar{height:7px}
.au{width:28px;height:28px;border:2px solid #fff;border-radius:8px;object-fit:cover;background:#444}
.dots svg{stroke-width:3.5}
.ds{position:absolute;left:0;right:0;top:min(calc(50% + var(--h,62vw) + 10px),calc(100% - 130px));display:flex;justify-content:center;align-items:center;gap:5px;pointer-events:none}
.ds i{width:6px;height:6px;border-radius:50%;background:#fff5}
.ds .on{background:#fff}
.ds .sm{width:3px;height:3px}
.cmt .ds{display:none}
.ap{position:absolute;inset:0;z-index:1;overflow:auto;overscroll-behavior:contain;background:#000}
.ah{display:flex;align-items:center;gap:16px;padding:12px;font-size:18px;font-weight:700}
.am{display:flex;gap:14px;padding:6px 14px}
.am img{width:96px;height:96px;border-radius:12px;object-fit:cover;background:#222}
.apb{display:block;width:calc(100% - 28px);margin:10px 14px;padding:11px;border-radius:10px;background:#262629;font-weight:700}
.ag{display:grid;grid-template-columns:repeat(3,1fr);gap:2px}
.ag img{display:block;width:100%;aspect-ratio:9/16;object-fit:cover;background:#111}
.mn{position:absolute;inset:0;z-index:2;display:flex;align-items:flex-end;background:#0008}
.mn>div{width:100%;padding:10px 0 14px;background:#262629;border-radius:20px 20px 0 0}
.mn button{display:block;width:100%;padding:14px 22px;text-align:left;font-size:15px}
.to{position:absolute;left:50%;bottom:90px;z-index:3;transform:translateX(-50%);padding:9px 16px;border-radius:99px;background:#333;white-space:nowrap}
.sh{position:absolute;left:0;right:0;bottom:0;height:68%;display:flex;flex-direction:column;background:#262629;border-radius:20px 20px 0 0}
.grip{flex:none;height:28px;display:flex;align-items:center;justify-content:center;touch-action:none}
.grip::after{content:"";width:42px;height:4px;border-radius:4px;background:#57585c}
.l{flex:1;overflow:auto;padding:6px 12px;overscroll-behavior:contain}
.th0{margin-bottom:20px}
.cm{display:flex;gap:12px}
.cm>img{width:33px;height:33px;border-radius:50%;object-fit:cover}
.kids{margin-left:45px}
.kids .cm{margin-top:14px}
.tx{flex:1;min-width:0;line-height:1.4}
.ago{color:#a8a8a8;margin-left:6px;font-size:13px}
.txt{white-space:pre-wrap;overflow-wrap:anywhere}
.at{color:#b9c2cf}
.ver{display:inline-block;width:13px;height:13px;margin-left:4px;vertical-align:-2px}
.gif{display:block;height:110px;border-radius:12px;margin-top:4px}
.rep{display:block;margin-top:5px;color:#a8a8a8;font-size:12.5px;font-weight:600}
.more{display:flex;align-items:center;gap:12px;margin-top:14px;color:#8e8e8e;font-size:12px;font-weight:600}
.more::before{content:"";width:32px;height:1px;background:#66676b}
.lk{display:flex;flex-direction:column;align-items:center;align-self:flex-start;gap:3px;min-width:28px;padding-top:8px;color:#a8a8a8;font-size:12px}
.lk svg{width:17px;height:17px}
.ft{background:#343538}
.emo{display:flex;justify-content:space-between;padding:10px 12px}
.emo button{font-size:25px}
.f{display:flex;align-items:center;gap:10px;padding:4px 12px 10px}
.f img{width:32px;height:32px;border-radius:50%;background:#555}
.f input{flex:1;min-width:0;background:none;border:0;outline:0;padding:8px 0;color:#fff;font-size:14px}
.f button{color:#6b8cff;font-weight:700}
.cmt .top,.cmt .a,.cmt .i,.cmt .sk{display:none}
.cmt .s{overflow:hidden}
.cmt .m{height:calc(36% - 16px);margin-top:8px}
.cmt .n{top:16px}
[hidden]{display:none!important}
.pop{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none}
.pop svg{width:110px;height:110px;fill:#ff3040;color:#ff3040}`;
  const short = n => n > 0 ? new Intl.NumberFormat('en', { notation: 'compact' }).format(n) : '';
  const shot = n => {
    const r = n.original_height / n.original_width, l = n.ftlFull || n.image_versions2?.candidates || [];
    return l.filter(c => c.width >= 1000 && !(Math.abs(c.height / c.width - r) > 0.02)).sort((a, b) => a.width - b.width)[0]?.url || best(l)?.url || '';
  };
  const closeView = () => {
    if (!view) return;
    if (view.route === undefined && !view.prev) scrollTo(0, view.y);
    view.stop();
    view.audio?.tune?.pause();
    view.host.remove();
    const { done } = view;
    view = view.prev;
    view?.play();
    done?.();
  };
  const closeComments = () => {
    view.sheet?.remove();
    view.root.querySelector('.v').classList.remove('cmt');
    view.sheet = null;
  };
  const ago = t => {
    const s = Date.now() / 1000 - t;
    const [d, u] = [[604800, 'w'], [86400, 'd'], [3600, 'h'], [60, 'm']].find(x => s >= x[0]) || [1, 's'];
    return `${Math.max(0, Math.floor(s / d))}${u}`;
  };
  let myPic;
  const mine = () => myPic ||= api(`/api/v1/users/${document.cookie.match(/ds_user_id=(\d+)/)?.[1]}/info/`).then(j => j.user.profile_pic_url).catch(() => '');
  const profile = name => location.assign(`/${name}/`);

  const comments = async pk => {
    if (view.sheet) return;
    const box = el('div', 'sh'), grip = el('div', 'grip'), list = el('div', 'l', 'Loading…'), foot = el('div', 'ft'), emo = el('div', 'emo');
    const form = el('form', 'f'), me = el('img'), input = el('input'), send = el('button', '', 'Post');
    let reply;
    input.placeholder = 'Add a comment…';
    send.hidden = true;
    input.oninput = () => { send.hidden = !input.value.trim(); };
    for (const c of ['❤️', '🙌', '🔥', '👏', '😢', '😍', '😮', '😂']) {
      const b = el('button', '', c);
      b.type = 'button';
      b.onclick = () => { input.value += c; input.oninput(); };
      emo.append(b);
    }
    mine().then(u => { me.src = u; });
    form.append(me, input, send);
    foot.append(emo, form);
    box.append(grip, list, foot);
    let y;
    grip.ontouchstart = e => { y = e.touches[0].clientY; };
    grip.ontouchmove = e => { box.style.transform = `translateY(${Math.max(0, e.touches[0].clientY - y)}px)`; };
    grip.ontouchend = e => { if (e.changedTouches[0].clientY - y > 80) closeComments(); else box.style.transform = ''; };
    const wrap = view.root.querySelector('.v');
    wrap.append(box);
    wrap.classList.add('cmt');
    view.sheet = box;

    const row = (c, top) => {
      const r = el('div', 'cm'), pic = el('img'), body = el('div', 'tx'), head = el('div'), name = el('b', '', c.user?.username || '');
      const rep = el('button', 'rep', 'Reply'), like = el('button', 'lk'), n = el('span');
      let on = !!c.has_liked_comment, total = c.comment_like_count || 0;
      pic.src = c.user?.profile_pic_url || '';
      pic.onclick = name.onclick = () => profile(c.user.username);
      head.append(name);
      if (c.user?.is_verified) head.insertAdjacentHTML('beforeend', '<svg class="ver" viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="#4a5df9"/><path d="m6.5 12.5 3.5 3.5 7.5-7.5" fill="none" stroke="#fff" stroke-width="3"/></svg>');
      head.append(el('span', 'ago', ago(c.created_at)));
      const text = el('div', 'txt');
      text.append(...(c.text || '').split(/(@[\w.]+)/).map((s, i) => {
        if (!(i % 2)) return s;
        const a = el('span', 'at', s);
        a.onclick = () => profile(s.slice(1).replace(/\.+$/, ''));
        return a;
      }));
      body.append(head, text);
      const gif = c.giphy_media_info?.first_party_cdn_proxied_images?.fixed_height?.url || c.giphy_media_info?.images?.fixed_height?.url;
      if (gif) {
        const g = el('img', 'gif');
        g.src = gif;
        body.append(g);
      }
      body.append(rep);
      rep.onclick = () => {
        reply = { name: c.user.username, thread: top || r.parentElement };
        reply.id = String(reply.thread.pk);
        input.value = `@${reply.name} `;
        input.oninput();
        input.focus();
      };
      const paint = () => { like.classList.toggle('liked', on); n.textContent = short(total); };
      const flip = () => { on = !on; total += on ? 1 : -1; paint(); };
      like.innerHTML = svg(HEART);
      like.append(n);
      like.onclick = async () => {
        flip();
        try {
          await gql(on ? 'usePolarisCommentLikeMutation' : 'usePolarisCommentUnlikeMutation',
            on ? '25746541371686622' : '26466515576331833', { input: { comment_id: String(c.pk) } });
        } catch (x) { flip(); alert(`Like failed: ${x.message}`); }
      };
      paint();
      r.append(pic, body, like);
      return r;
    };
    const thread = c => {
      const t = el('div', 'th0'), kids = el('div', 'kids'), more = el('button', 'more'), seen = new Set();
      let cursor = '', done = false;
      t.pk = c.pk;
      const add = l => (l || []).forEach(k => {
        if (seen.has(String(k.pk))) return;
        seen.add(String(k.pk));
        kids.append(row(k, t));
      });
      const label = () => {
        const left = (c.child_comment_count || 0) - seen.size;
        more.hidden = done || left <= 0;
        more.textContent = `View ${left} more ${left > 1 ? 'replies' : 'reply'}`;
      };
      more.onclick = async () => {
        try {
          const j = await api(`/api/v1/media/${pk}/comments/${c.pk}/child_comments/${cursor}`);
          add(j.child_comments);
          cursor = j.next_min_child_cursor ? `?min_id=${encodeURIComponent(j.next_min_child_cursor)}` : j.next_max_child_cursor ? `?max_id=${encodeURIComponent(j.next_max_child_cursor)}` : '';
          done = !cursor;
          label();
        } catch (x) { more.textContent = x.message; }
      };
      t.kids = kids;
      t.append(row(c, t), kids, more);
      add(c.preview_child_comments);
      label();
      return t;
    };
    const load = async (cursor = '') => {
      try {
        const j = await api(`/api/v1/media/${pk}/comments/?can_support_threading=true&permalink_enabled=false${cursor}`);
        if (!cursor) list.replaceChildren();
        list.append(...(j.comments || []).map(thread));
        const next = j.next_min_id ? `&min_id=${encodeURIComponent(j.next_min_id)}` : j.next_max_id ? `&max_id=${encodeURIComponent(j.next_max_id)}` : '';
        if (next) {
          const b = el('button', 'more', 'Load more comments');
          b.onclick = () => { b.remove(); load(next); };
          list.append(b);
        }
      } catch (x) { list.textContent = x.message; }
    };
    form.onsubmit = async e => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text || send.disabled) return;
      const to = reply && text.startsWith(`@${reply.name}`) ? reply : null;
      send.disabled = true;
      try {
        const d = await gql('usePolarisCommentCreateMutation', '39617891021192323',
          { data: { comment_text: text, media_id: pk, replied_to_comment_fbid: to?.id }, root_connections: [] });
        const made = d.xig_comment_create?.comment;
        if (!made) throw Error('Request rejected');
        const c = { pk: made.pk || made.id, text, created_at: Date.now() / 1000, user: { username: made.user?.username || 'You', profile_pic_url: me.src } };
        if (to) to.thread.kids.append(row(c, to.thread)); else list.prepend(thread(c));
        input.value = '';
        input.oninput();
        reply = null;
      } catch (x) { alert(`Comment failed: ${x.message}`); }
      send.disabled = false;
    };
    load();
  };

  const off = () => { try { return localStorage.ftlViewerOff === '1'; } catch { return false; } };
  const setOff = v => { try { localStorage.ftlViewerOff = v ? '1' : '0'; } catch {} };
  const audio = m => {
    const c = m.clips_metadata, mm = m.music_metadata, mi = c?.music_info || mm?.music_info, a = mi?.music_asset_info, o = c?.original_sound_info || mm?.original_sound_info;
    const id = a?.audio_cluster_id || a?.audio_id || o?.audio_asset_id || o?.audio_id;
    const dash = (a?.dash_manifest || o?.dash_manifest)?.match(/<BaseURL>([^<]+)/)?.[1].replace(/&amp;/g, '&');
    const full = a?.progressive_download_url || o?.progressive_download_url || dash;
    const use = mi?.music_consumption_info;
    return id && {
      id, url: `/reels/audio/${id}/`, src: full || a?.web_30s_preview_download_url,
      start: full ? (use?.audio_asset_start_time_in_ms || 0) / 1000 : 0, len: (use?.overlap_duration_in_ms || 30000) / 1000,
      img: a?.cover_artwork_thumbnail_uri || a?.cover_artwork_uri || o?.ig_artist?.profile_pic_url,
      title: a?.title || o?.original_audio_title, artist: a?.display_artist || o?.ig_artist?.username
    };
  };
  const closeAudio = () => {
    view.audio.tune?.pause();
    view.audio.box.remove();
    view.audio = null;
    if (view.shell) closeView();
    else view.play();
  };
  const openAudio = a => {
    if (view.audio) return;
    const box = el('div', 'ap'), head = el('div', 'ah'), back = el('button'), meta = el('div', 'am'), art = el('img');
    const text = el('div'), title = el('h3'), artist = el('div'), count = el('small'), btn = el('button', 'apb', 'Play'), grid = el('div', 'ag');
    let tune;
    const paint = s => {
      title.textContent = s.title || 'Original audio';
      artist.textContent = s.artist || '';
      if (s.img) art.src = s.img;
      if (tune || !s.src) return;
      tune = view.audio.tune = new Audio(s.src);
      tune.currentTime = s.start;
      tune.onplay = tune.onpause = () => { btn.textContent = tune.paused ? 'Play' : 'Pause'; };
      btn.hidden = false;
    };
    btn.hidden = true;
    btn.onclick = () => tune.paused ? tune.play() : tune.pause();
    back.innerHTML = svg(BACK);
    back.onclick = closeAudio;
    head.append(back, 'Audio');
    text.append(title, artist, count);
    meta.append(art, text);
    box.append(head, meta, btn, grid);
    view.root.querySelector('.v').append(box);
    view.audio = { box };
    paint(a);
    view.play();
    const list = [];
    let max = '', busy = false;
    const load = async () => {
      if (busy || max === null) return;
      busy = true;
      try {
        const j = await api('/api/v1/clips/music/', new URLSearchParams({ audio_cluster_id: a.id, original_sound_audio_asset_id: a.id, max_id: max }));
        for (const { media: m } of j.items || []) {
          const item = { code: m.code, thumb: smallOf(nodes(m)[0]) }, img = el('img');
          list.push(item);
          img.src = item.thumb;
          img.onclick = () => { tune?.pause(); openView(item.code, undefined, list); };
          grid.append(img);
        }
        max = j.paging_info?.more_available ? j.paging_info.max_id : null;
        const info = view?.audio?.box === box && audio({ clips_metadata: j.metadata });
        if (info && (!a.src || !a.title)) paint(info);
        const n = j.metadata?.media_count?.clips_count;
        if (n) count.textContent = `${short(n)} reels`;
      } catch (x) {
        max = null;
        const open = el('button', 'apb', `${x.message}: open on Instagram`);
        open.onclick = () => location.assign(a.url);
        box.append(open);
      }
      busy = false;
    };
    box.onscroll = () => { if (box.scrollTop + box.clientHeight > box.scrollHeight - 600) load(); };
    load();
  };
  const audioPage = link => {
    const id = link.getAttribute('href').match(/\/reels\/audio\/(\d+)/)?.[1];
    if (!id || view) return false;
    let song;
    for (const m of media.values()) {
      const s = audio(m);
      if (s && String(s.id) === id) { song = s; break; }
    }
    if (!song) {
      const parts = (link.querySelector('span')?.textContent || '').split(' · ');
      song = { id, url: `/reels/audio/${id}/`, img: link.querySelector('img[src]')?.src, artist: parts.length > 1 ? parts.shift() : '', title: parts.join(' · ') };
    }
    const playing = [...document.querySelectorAll('video')].filter(v => !v.paused);
    playing.forEach(v => v.pause());
    const host = el('div'), root = host.attachShadow({ mode: 'open' });
    root.append(el('style', '', VIEW_CSS), el('div', 'v'));
    document.documentElement.append(host);
    view = { host, root, shell: true, y: scrollY, play: () => {}, stop: () => {}, done: () => playing.forEach(v => v.play().catch(() => {})) };
    openAudio(song);
    return true;
  };
  const closeMenu = () => { view.menu?.remove(); view.menu = null; };
  const toast = text => {
    const t = el('div', 'to', text);
    view?.root.querySelector('.v').append(t);
    setTimeout(() => t.remove(), 1800);
  };
  const menu = (m, code, pk) => {
    closeMenu();
    const back = el('div', 'mn'), list = el('div');
    const item = (label, fn) => {
      const b = el('button', '', label);
      b.onclick = () => { closeMenu(); fn(); };
      list.append(b);
    };
    item(m.has_viewer_saved ? 'Remove from saved' : 'Save post', async () => {
      const on = !m.has_viewer_saved;
      try {
        await gql(on ? 'PolarisAPISavePostMutation' : 'usePolarisSaveMediaUnsaveMutation',
          on ? '27326721586982367' : '27371251859134880', { input: { media_id: pk } });
        m.has_viewer_saved = on;
        toast(on ? 'Saved' : 'Removed');
      } catch (x) { alert(`Save failed: ${x.message}`); }
    });
    item('Copy link', () => navigator.clipboard.writeText(`https://www.instagram.com/p/${code}/`).then(() => toast('Link copied')));
    const a = audio(m);
    if (a) item('Go to audio', () => openAudio(a));
    item('Turn off this viewer', () => {
      setOff(true);
      const here = view.route !== undefined && location.pathname.includes(code);
      closeView();
      if (!here) location.assign(`/p/${code}/`);
    });
    back.onclick = e => { if (e.target === back) closeMenu(); };
    back.append(list);
    view.root.querySelector('.v').append(back);
    view.menu = back;
  };

  const fill = async (page, code, thumb, play) => {
    if (page.dataset.on) return;
    const token = page.dataset.on = String(Math.random());
    if (thumb) { const t = el('img', 'th'); t.src = thumb; page.replaceChildren(t); }
    let m;
    try { m = await get(code); } catch (x) { delete page.dataset.on; page.append(el('div', 'n', x.message)); return; }
    if (page.dataset.on !== token) return;
    const all = nodes(m), user = m.user || m.owner || {}, pk = toId(code);
    const track = el('div', 'm'), bar = el('div', 'bar'), count = el('div', 'n', `1/${all.length}`);
    for (const n of all) {
      const node = el(isVid(n) ? 'video' : 'img');
      if (isVid(n)) {
        Object.assign(node, { src: urlOf(n), poster: shot(n), loop: true, playsInline: true, preload: 'metadata' });
        node.ontimeupdate = () => { bar.style.width = `${node.currentTime / node.duration * 100}%`; };
      } else node.src = shot(n);
      track.append(node);
    }
    const sk = el('div', 'sk');
    sk.append(bar);
    sk.hidden = !isVid(all[0]);
    const video = () => {
      const n = track.children[Math.round(track.scrollLeft / track.clientWidth) || 0];
      return n?.tagName === 'VIDEO' ? n : null;
    };
    const seek = e => {
      const v = video();
      if (!v?.duration) return;
      const f = Math.min(1, Math.max(0, e.clientX / sk.clientWidth));
      v.currentTime = f * v.duration;
      bar.style.width = `${f * 100}%`;
    };
    sk.onpointerdown = e => { sk.setPointerCapture(e.pointerId); sk.classList.add('drag'); seek(e); };
    sk.onpointermove = e => { if (sk.classList.contains('drag')) seek(e); };
    sk.onpointerup = sk.onpointercancel = () => sk.classList.remove('drag');
    const ds = el('div', 'ds');
    const mark = () => {
      const i = Math.round(track.scrollLeft / track.clientWidth) || 0, n = all.length, from = Math.max(0, Math.min(i - 3, n - 7));
      ds.replaceChildren(...Array.from({ length: Math.min(n, 7) }, (_, k) =>
        el('i', `${from + k === i ? 'on' : ''}${(k === 0 && from > 0) || (k === 6 && from + 7 < n) ? ' sm' : ''}`)));
    };
    mark();
    track.onscroll = () => { mark(); sk.hidden = !video(); count.textContent = `${Math.round(track.scrollLeft / track.clientWidth) + 1}/${all.length}`; play(); };
    const act = (icon, label, fn) => {
      const b = el('button'), t = el('span', '', label);
      b.innerHTML = svg(icon);
      b.append(t);
      b.onclick = () => fn(b, t);
      return b;
    };
    const actions = el('div', 'a');
    const like = act(HEART, short(m.like_count), async (b, t) => {
      const on = !m.has_liked;
      const flip = v => { m.has_liked = v; m.like_count += v ? 1 : -1; b.classList.toggle('liked', v); t.textContent = short(m.like_count); };
      flip(on);
      try {
        if (on) await gql('PolarisAPILikePostMutation', '28051398997871885', { input: { media_id: pk } });
        else await gql('usePolarisLikeMediaXIGUnlikeMutation', '29985658267787028',
          { input: { media_id: pk, tracking_token: m.organic_tracking_token }, include_hidden_likes_string_variant: false });
      } catch (x) { flip(!on); alert(`Like failed: ${x.message}`); }
    });
    like.classList.toggle('liked', !!m.has_liked);
    actions.append(like,
      act(CHAT, short(m.comment_count), () => comments(pk)),
      act(SHARE, '', () => window.ftlSave?.postMessage(JSON.stringify({ share: `https://www.instagram.com/p/${code}/` }))),
      act(SAVE, '', () => download(m)));
    const dots = act('M12 4.500v.1M12 12v.1M12 19.500v.1', '', () => menu(m, code, pk)), song = audio(m);
    dots.className = 'dots';
    actions.append(dots);
    if (song) {
      const b = el('button'), art = el('img', 'au');
      art.src = song.img || user.profile_pic_url || '';
      b.append(art);
      b.onclick = () => openAudio(song);
      actions.append(b);
    }
    let last = 0, timer;
    track.onclick = e => {
      const now = Date.now(), v = e.target;
      clearTimeout(timer);
      if (view.sheet) return closeComments();
      if (now - last < 300) {
        const pop = el('div', 'pop');
        pop.innerHTML = svg(HEART);
        page.append(pop);
        pop.animate([{ opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1.2 }, { opacity: 0, scale: 1 }], 700).onfinish = () => pop.remove();
        if (!m.has_liked) like.click();
      } else if (v.tagName === 'VIDEO') timer = setTimeout(() => v.paused ? v.play() : v.pause(), 300);
      else if (page.song) timer = setTimeout(() => { page.paused = !page.paused; view?.play(); toast(page.paused ? 'Music paused' : 'Music on'); }, 300);
      last = now;
    };
    const info = el('div', 'i'), who = el('div', 'u'), pic = el('img'), cap = el('div', 'c', m.caption?.text || '');
    pic.src = user.profile_pic_url || '';
    who.append(pic, el('span', '', `${user.username || ''}${user.is_verified ? ' ✓' : ''}`));
    who.onclick = () => location.pathname === `/${user.username}/` ? closeView() : location.assign(`/${user.username}/`);
    cap.onclick = () => cap.classList.toggle('open');
    info.append(who, cap);
    if (song) {
      const line = el('button', 'sng');
      line.innerHTML = svg(NOTE);
      line.append(el('span', '', [song.artist, song.title || 'Original audio'].filter(Boolean).join(' · ')));
      line.onclick = () => openAudio(song);
      info.append(line);
    } else if (m.location?.name) info.append(el('div', 'sub', m.location.name));
    page.style.setProperty('--h', `${50 * (all[0].original_height / all[0].original_width || 1.25)}vw`);
    page.song?.pause();
    page.song = null;
    if (song?.src && !all.every(isVid)) {
      const tune = new Audio(song.src);
      tune.currentTime = song.start;
      tune.ontimeupdate = () => { if (tune.currentTime >= song.start + song.len) tune.currentTime = song.start; };
      tune.onended = () => { tune.currentTime = song.start; tune.play(); };
      page.song = tune;
    }
    page.replaceChildren(track, actions, info, sk, ...(all.length > 1 ? [ds] : []), ...(all.length > 1 ? [count] : []));
    play();
  };

  const openView = (code, route, list) => {
    const prev = list ? view : null;
    if (prev) prev.stop();
    else while (view) closeView();
    document.querySelectorAll('video').forEach(v => v.pause());
    const host = el('div'), root = host.attachShadow({ mode: 'open' }), box = el('div', 'v'), scroller = el('div', 's');
    const top = el('div', 'top'), back = el('button');
    back.innerHTML = svg(BACK);
    back.onclick = () => {
      if (route === undefined) closeView();
      else if (history.length > 1) history.back();
      else location.assign('/');
    };
    top.append(back, 'Posts');
    const items = [], pages = [];
    const add = (list, front) => {
      const fresh = list.filter(i => i.code && !items.some(x => x.code === i.code));
      const els = fresh.map(() => el('div', 'p'));
      items[front ? 'unshift' : 'push'](...fresh);
      pages[front ? 'unshift' : 'push'](...els);
      scroller[front ? 'prepend' : 'append'](...els);
      return fresh.length;
    };
    const grid = () => [...document.querySelectorAll('main a[href]')].filter(x => !x.closest('article'))
      .map(x => ({ code: codeOf(x.getAttribute('href')), thumb: x.querySelector('img')?.src }));
    if (list) add(list);
    else if (route === undefined) add(grid());
    const solo = !list && route !== undefined || !list && !items.length;
    const owner = !solo ? location.pathname.match(/^\/(?!(?:explore|reels|direct)\/)([\w.]+)\/?$/)?.[1] : route || '';
    if (!items.some(i => i.code === code)) add([{ code }], true);
    box.append(scroller, top);
    root.append(el('style', '', VIEW_CSS), box);
    document.documentElement.append(host);
    view = { host, root, sheet: null, y: scrollY, route: route === undefined ? undefined : route };
    let cur, uid, cursor = '', busy = false, done = !!list;
    const alive = () => view?.host === host;
    const play = () => pages.forEach((p, i) => {
      const on = i === cur && view?.host === host && !view.audio && !document.hidden;
      p.querySelectorAll('video').forEach(v => {
        const t = v.parentElement;
        if (on && Math.round(t.scrollLeft / t.clientWidth) === [...t.children].indexOf(v)) v.play().catch(() => {});
        else v.pause();
      });
      if (!p.song) return;
      const t = p.querySelector('.m');
      if (on && !p.paused && t?.children[Math.round(t.scrollLeft / t.clientWidth) || 0]?.tagName === 'IMG') p.song.play().catch(() => {});
      else p.song.pause();
    });
    const stop = () => pages.forEach(p => { p.song?.pause(); p.querySelectorAll('video').forEach(v => v.pause()); });
    Object.assign(view, { prev, play, stop });
    const feed = async max => {
      const j = await api(`/api/v1/feed/user/${uid}/?count=12${max ? `&max_id=${max}` : ''}`);
      const list = (j.items || []).map(m => {
        m.ftlApi = 1;
        media.set(m.code, m);
        return { code: m.code, thumb: smallOf(nodes(m)[0]) };
      });
      return { list, next: j.more_available ? j.next_max_id : null };
    };
    const userId = async name => {
      try { return (await api(`/api/v1/users/web_profile_info/?username=${name}`)).data.user.id; }
      catch { const u = (await get(code)).user; return u.pk || u.id; }
    };
    const more = async () => {
      if (busy || done) return;
      busy = true;
      try {
        let n;
        if (owner !== undefined) {
          if (!uid) {
            uid = await userId(owner);
            cursor = `${toId(items[items.length - 1].code)}_${uid}`;
          }
          const r = await feed(cursor);
          if (!alive()) return;
          cursor = r.next;
          done = !cursor;
          n = add(r.list);
        } else {
          scrollTo(0, document.documentElement.scrollHeight);
          await new Promise(f => setTimeout(f, 1500));
          if (!alive()) return;
          n = add(grid());
        }
        if (n) show(cur);
      } catch { done = true; }
      finally { busy = false; }
    };
    const show = i => {
      cur = i;
      pages.forEach((p, j) => {
        if (Math.abs(j - i) <= 1) fill(p, items[j].code, items[j].thumb, play);
        else if (Math.abs(j - i) > 2 && p.dataset.on) { delete p.dataset.on; p.song?.pause(); p.song = null; p.replaceChildren(); }
      });
      play();
      if (i >= items.length - 3) more();
    };
    const around = async () => {
      busy = true;
      try {
        const u = (await get(code)).user;
        uid = route ? await userId(route) : u.pk || u.id;
        const all = [];
        let next = '';
        for (let i = 0; i < 3 && next !== null && alive(); i++) {
          const r = await feed(next);
          all.push(...r.list);
          next = r.next;
          const k = all.findIndex(x => x.code === code);
          if (k < 0) continue;
          if (!alive()) return;
          const before = add(all.slice(0, k), true);
          add(all.slice(k + 1));
          cursor = next;
          done = !next;
          cur += before;
          scroller.scrollTop = cur * scroller.clientHeight;
          busy = false;
          show(cur);
          return;
        }
        cursor = `${toId(code)}_${uid}`;
      } catch { done = true; }
      finally { busy = false; }
      if (alive()) more();
    };
    scroller.onscroll = () => { const i = Math.round(scroller.scrollTop / scroller.clientHeight); if (i !== cur && pages[i]) show(i); };
    const at = items.findIndex(i => i.code === code);
    scroller.scrollTop = at * scroller.clientHeight;
    if (solo) busy = true;
    show(at);
    if (solo) around();
  };

  let path;
  const route = () => {
    if (!document.body || location.pathname === path) return;
    path = location.pathname;
    const r = path.match(/^\/(?:([\w.]+)\/)?(?:p|reel|tv)\/([\w-]{5,})\/?$/);
    if (view?.route !== undefined) closeView();
    if (r && !view && !off() && document.cookie.includes('ds_user_id=')) openView(r[2], r[1] || '');
  };
  addEventListener('visibilitychange', () => view?.play());
  addEventListener('popstate', () => setTimeout(route));
  addEventListener('DOMContentLoaded', route);
  addEventListener('play', e => { if (view) e.target.pause?.(); }, true);

  const ICON = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.5V16M6.5 10.5 12 16l5.5-5.5M2.5 16v2.5a3 3 0 0 0 3 3h13a3 3 0 0 0 3-3V16"/></svg>';
  const OTHER = 'svg[aria-label="Like"],svg[aria-label="Unlike"],svg[aria-label="Comment"],svg[aria-label="Share"],svg[aria-label="Repost"]';
  const button = () => {
    const b = el('button', 'ftl-dl');
    b.type = 'button';
    b.innerHTML = ICON;
    return b;
  };
  const mountReel = svg => {
    let like = svg;
    for (let i = 0; i < 10 && like.parentElement && like.parentElement !== document.body; i++, like = like.parentElement) {
      const col = like.parentElement;
      if (!col.querySelector('svg[aria-label="Comment"]')) continue;
      const cs = getComputedStyle(col);
      if (cs.flexDirection !== 'column' || !cs.display.includes('flex') || col.querySelector(':scope > .ftl-reel')) return;
      const wrap = el('div', `${like.getAttribute('class') || ''} ftl-reel`);
      wrap.append(button());
      col.insertBefore(wrap, like);
      return;
    }
  };
  const mount = svg => {
    const bound = svg.closest('article,main,[role="dialog"]');
    let host = svg.closest('[role="button"]') || svg.parentElement;
    if (!bound || !host || host === bound) return;
    for (let n = svg.parentElement; n && n !== bound; n = n.parentElement) if (n.querySelector(':scope > .ftl-dl')) return;
    for (let i = 0; i < 6 && host.parentElement !== bound && !host.parentElement.querySelector(OTHER) && host.parentElement.querySelectorAll('svg').length < 3; i++) host = host.parentElement;
    if (host.querySelector(':scope > .ftl-dl') || host.parentElement.querySelector(':scope > .ftl-reel')) return;
    host.style.display = 'flex';
    host.style.flexDirection = 'row';
    host.style.alignItems = 'center';
    host.prepend(button());
  };

  const tall = () => {
    for (const v of document.querySelectorAll('article video')) {
      const a = v.closest('article'), box = v.closest('[style*="padding-bottom"]');
      if (!box || !a.contains(box) || !box.style.paddingBottom.endsWith('%') || v.closest('ul')) continue;
      const m = media.get(codeOf(location.pathname) || codeOf(a.querySelector('a[href*="/p/"],a[href*="/reel/"]')?.getAttribute('href')));
      const r = m?.original_height / m?.original_width || v.videoHeight / v.videoWidth;
      if (r > parseFloat(box.style.paddingBottom) / 100 + 0.01) box.style.paddingBottom = `${r * 100}%`;
    }
  };

  window.__ftlSheet = () => {
    if (sheet) { close(); return -1; }
    if (view) {
      if (view.menu) closeMenu();
      else if (view.sheet) closeComments();
      else if (view.audio) closeAudio();
      else if (view.route !== undefined) return 0;
      else closeView();
      return -1;
    }
    for (let e = document.elementFromPoint(innerWidth / 2, innerHeight - 5); e && e !== document.body; e = e.parentElement) {
      const r = e.getBoundingClientRect();
      if (r.top > 24 && r.height > innerHeight * 0.3 && r.width > innerWidth * 0.95 && parseFloat(getComputedStyle(e).borderTopLeftRadius) > 0)
        return r.top / innerHeight;
    }
    const d = [...document.querySelectorAll('[role="dialog"]')].filter(e => e.getClientRects().length).pop();
    const top = d ? d.getBoundingClientRect().top : 0;
    return top > 24 ? top / innerHeight : 0;
  };

  const style = el('style');
  const css = () => {
    const base = Math.min(470, innerWidth || 470);
    const z = Math.max(1, Math.min((innerWidth || base) / base, screen.height * 0.85 / (base * 1.25))).toFixed(4);
    style.textContent = `
*{-webkit-tap-highlight-color:transparent}
article div[style*="min(470px"]:not(div[style*="min(470px"] *){zoom:${z}!important;margin-left:auto!important;margin-right:auto!important}
.ftl-dl,.ftl-on{display:flex;align-items:center;justify-content:center;flex:none;width:40px;height:40px;padding:0;border:0;background:none;color:inherit}
.ftl-reel{display:flex;flex-direction:column;align-items:center;margin-bottom:32px!important}
.ftl-reel .ftl-dl{margin:-8px;color:#fff}
.ftl-reel .ftl-on{margin:-8px -8px 24px;color:#fff}`;
    if (!style.isConnected) document.documentElement?.appendChild(style);
  };
  css();
  addEventListener('resize', css);
  addEventListener('DOMContentLoaded', css);
  addEventListener('loadedmetadata', tall, true);

  const onButton = () => {
    const b = el('button', 'ftl-on');
    b.type = 'button';
    b.title = 'Turn on viewer';
    b.innerHTML = svg('M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5M10 9l5 3-5 3z');
    b.firstChild.setAttribute('width', 24);
    b.firstChild.setAttribute('height', 24);
    return b;
  };
  let userMuted = false, tried = 0;
  addEventListener('click', e => {
    if (!e.isTrusted) return;
    const b = e.target.closest?.('button,[role="button"],[aria-label="Toggle audio"]');
    const icon = b?.offsetWidth < 80 && b.querySelector('svg[aria-label^="Audio is"]');
    if (icon) userMuted = icon.getAttribute('aria-label') === 'Audio is playing';
  }, true);
  const unmute = () => {
    if (userMuted || view || Date.now() - tried < 1000) return;
    const icon = document.querySelector('svg[aria-label="Audio is muted"]');
    if (!icon) return;
    tried = Date.now();
    (icon.closest('button,[role="button"]') || icon.parentElement).click?.();
  };

  let pending = 0;
  new MutationObserver(() => {
    pending ||= requestAnimationFrame(() => {
      pending = 0;
      route();
      tall();
      document.querySelectorAll('svg[aria-label="Like"][height="24"],svg[aria-label="Unlike"][height="24"]').forEach(mountReel);
      document.querySelectorAll('svg[aria-label="Save"],svg[aria-label="Remove"]').forEach(mount);
      if (off()) for (const d of document.querySelectorAll('button.ftl-dl'))
        if (!d.previousElementSibling?.classList.contains('ftl-on')) d.before(onButton());
      unmute();
    });
  }).observe(document, { childList: true, subtree: true });
})();
