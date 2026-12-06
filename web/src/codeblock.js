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
