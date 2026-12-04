(function boot() {
  'use strict';
  if (!document.documentElement) return setTimeout(boot, 10);

  const LINES = 12;
  const PAD = 10;

  const EXP = '<path d="M14 4h6v6"/><path d="M10 20H4v-6"/><path d="M20 4l-7 7"/><path d="M4 20l7-7"/>';
  const COL = '<path d="M20 10h-6V4"/><path d="M4 14h6v6"/><path d="M14 10l7-7"/><path d="M3 21l7-7"/>';
  const SANS = 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';

  const css = `
pre.qwen-markdown-code[data-ftl="1"]{--ftl-line:var(--line-border,#e6e6e8);position:relative;width:100%;margin:12px 0!important;border:1px solid var(--ftl-line);border-radius:12px;overflow:hidden;background:var(--background-primary,#fff);scroll-margin-top:72px}
pre.qwen-markdown-code[data-ftl="1"] .qwen-markdown-code-header-wrapper{position:static!important;top:auto!important;padding:0!important;margin:0!important;background:transparent!important}
pre.qwen-markdown-code[data-ftl="1"] .qwen-markdown-code-header-wrapper+.qwen-markdown-code-body{margin-top:0!important}
pre.qwen-markdown-code[data-ftl="1"] .qwen-markdown-code-header{height:48px!important;box-sizing:border-box;padding:0 16px!important;border:0!important;border-bottom:1px solid var(--ftl-line)!important;border-radius:0!important;font:400 14px/20px ${SANS}!important;letter-spacing:normal;color:var(--text-primary,#1a1a1a)!important;background:var(--background-option,#f7f7f8)!important}
pre.qwen-markdown-code[data-ftl="1"] .qwen-markdown-code-header-actions{gap:20px!important;align-items:center}
pre.qwen-markdown-code[data-ftl="1"] .qwen-markdown-code-header-actions .anticon{font-size:20px!important}
pre.qwen-markdown-code[data-ftl="1"] .qwen-markdown-code-header-action-item{width:20px!important;height:20px!important;min-width:0!important;padding:0!important;color:var(--text-secondary,#595959)!important}
pre.qwen-markdown-code[data-ftl="1"] .qwen-markdown-code-collapse-btn{display:none!important}
pre.qwen-markdown-code[data-ftl="1"] .qwen-markdown-code-body{box-sizing:border-box;border:0!important;border-radius:0!important;padding:${PAD}px 12px ${PAD}px 0!important;background:var(--background-primary,#fff)!important}
pre.qwen-markdown-code[data-ftl="1"] .qwen-markdown-code-body-streaming code{padding-left:14px}
pre.qwen-markdown-code[data-ftl="1"]:not([data-ftl-open="1"]) .qwen-markdown-code-body{position:relative;max-height:var(--ftl-h,250px)!important;overflow:hidden!important}
pre.qwen-markdown-code[data-ftl="1"]:not([data-ftl-open="1"]) .qwen-markdown-code-horizontal-scroll-proxy{display:none!important}
pre.qwen-markdown-code[data-ftl-long="1"]:not([data-ftl-open="1"]) .qwen-markdown-code-body::after{content:"";position:absolute;left:0;right:0;bottom:0;height:56px;background:linear-gradient(to bottom,transparent,var(--background-primary,#fff));pointer-events:none;z-index:5}
.ftl-btn{display:none;width:20px;height:20px;padding:0;margin:0;border:0;background:none;color:var(--text-secondary,#595959);cursor:pointer;align-items:center;justify-content:center;-webkit-tap-highlight-color:transparent}
.ftl-btn svg{display:block;width:20px;height:20px}
.ftl-btn span{display:flex;line-height:0}
.ftl-btn .ftl-i2{display:none}
pre.qwen-markdown-code[data-ftl-long="1"] .ftl-btn{display:inline-flex}
pre.qwen-markdown-code[data-ftl-open="1"] .ftl-btn .ftl-i1{display:none}
pre.qwen-markdown-code[data-ftl-open="1"] .ftl-btn .ftl-i2{display:flex}
.ftl-more{display:none;height:44px;box-sizing:border-box;text-align:center;font:400 14px/44px ${SANS};letter-spacing:normal;white-space:normal;color:var(--text-secondary,#595959);background:var(--background-primary,#fff);cursor:pointer;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ftl-more::before{content:"View all"}
pre.qwen-markdown-code[data-ftl-open="1"] .ftl-more{border-top:1px solid var(--ftl-line)}
pre.qwen-markdown-code[data-ftl-open="1"] .ftl-more::before{content:"Show less"}
pre.qwen-markdown-code[data-ftl-long="1"] .ftl-more{display:block}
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
    b.innerHTML = `<span class="ftl-i1">${icon(EXP)}</span><span class="ftl-i2">${icon(COL)}</span>`;
    return b;
  };

  const makeMore = () => {
    const d = document.createElement('div');
    d.className = 'ftl-more';
    d.setAttribute('data-ftl-toggle', '');
    d.setAttribute('role', 'button');
    d.setAttribute('aria-label', 'Toggle code');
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

  const scan = () => {
    document.querySelectorAll('pre.qwen-markdown-code').forEach(pre => {
      const body = pre.querySelector(':scope > .qwen-markdown-code-body');
      const actions = pre.querySelector('.qwen-markdown-code-header-actions');
      if (!body || !actions) return;
      if (body.classList.contains('mermaid')) return;
      if (pre.closest('.artifact-content, .code-interpreter')) return;

      if (pre.dataset.ftl !== '1') pre.dataset.ftl = '1';
      if (!actions.querySelector('.ftl-btn')) actions.appendChild(makeBtn());
      if (!pre.querySelector(':scope > .ftl-more')) pre.appendChild(makeMore());
      if (pre.dataset.ftlOpen === '1' || pre.dataset.ftlLong === '1') return;

      const lh = lineHeight(body);
      pre.style.setProperty('--ftl-h', `${Math.round(PAD + (LINES - 0.4) * lh)}px`);
      if (body.scrollHeight - body.clientHeight > 4) pre.dataset.ftlLong = '1';
    });
  };

  let raf = 0;
  const schedule = () => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      scan();
    });
  };

  document.addEventListener(
    'click',
    e => {
      const t = e.target.closest && e.target.closest('[data-ftl-toggle]');
      if (!t) return;
      const pre = t.closest('pre.qwen-markdown-code');
      if (!pre) return;
      e.preventDefault();
      e.stopPropagation();
      const open = pre.dataset.ftlOpen === '1';
      pre.dataset.ftlOpen = open ? '0' : '1';
      pre.querySelectorAll('.ftl-btn').forEach(b => b.setAttribute('aria-label', open ? 'Expand code' : 'Collapse code'));
      if (open) {
        requestAnimationFrame(() => {
          if (pre.getBoundingClientRect().top < 0) pre.scrollIntoView({ block: 'start' });
        });
      }
    },
    true
  );

  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
  scan();
})();
