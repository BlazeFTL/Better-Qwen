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
