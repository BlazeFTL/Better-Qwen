(function boot() {
  'use strict';
  if (!document.documentElement) return setTimeout(boot, 10);

  const ZOOM = 0.73;
  const THUMB = 88;
  const GAP = 8;
  const RADIUS = 12;

  const n = v => (v / ZOOM).toFixed(2);
  const INV = (1 / ZOOM).toFixed(4);

  const css = `
.chat-response-message-render-flow{zoom:${ZOOM}}
.chat-user-message-container{zoom:${ZOOM}}
.chat-response-message-render-flow pre.qwen-markdown-code,.chat-user-message-container pre.qwen-markdown-code{zoom:${INV}}
html.mobile .chat-user-message-container .chat-user-message,.chat-user-message-container .chat-user-message-wrapper .chat-user-message{max-width:none!important}
.chat-user-message-container .chat-user-message-wrapper>.md-text-select{max-width:85%}

.chat-user-message-container .chat-user-message-files{flex-direction:row!important;flex-wrap:wrap!important;justify-content:flex-end!important;align-items:flex-end!important;gap:${n(GAP)}px!important}
.chat-user-message-files [class*="file-message-image"]{flex:0 0 auto;box-sizing:border-box;width:${n(THUMB)}px!important;height:${n(THUMB)}px!important;min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important;border-radius:${n(RADIUS)}px;overflow:hidden}
.chat-user-message-files [class*="file-message-image"] .qwen-image,.chat-user-message-files [class*="file-message-image"] .qwen-image-content,.chat-user-message-files [class*="file-message-image"] .qwen-markdown-image,.chat-user-message-files [class*="file-message-image"] .qwen-markdown-image-content,.chat-user-message-files [class*="file-message-image"] .ant-image{width:100%!important;height:100%!important;max-width:none!important}
.chat-user-message-files [class*="file-message-image"] img{width:100%!important;height:100%!important;object-fit:cover}
.chat-user-message-files [class*="file-message-document"]{flex:0 0 100%;display:flex;justify-content:flex-end}
.chat-user-message-files [class*="file-message-document"] .fileitem-main{width:auto!important;max-width:100%}

.response-message-footer .qwen-chat-package-comp-new-action-control-icons{flex:1 1 auto;margin-left:-9px!important}
.response-message-footer .qwen-chat-package-comp-new-action-control-container{width:39px!important;height:36px!important}
.response-message-footer .qwen-chat-package-comp-new-action-control-icon{font-size:18px!important}
.response-message-footer .ftl-act-copy{order:1}
.response-message-footer .ftl-act-voice{order:2}
.response-message-footer .ftl-act-good{order:3}
.response-message-footer .ftl-act-bad{order:4}
.response-message-footer .qwen-chat-package-comp-new-action-control-container-share{order:5}
.response-message-footer .qwen-chat-package-comp-new-action-more-popover{order:6}
.response-message-footer .qwen-chat-package-comp-new-action-control-container-regenerate{order:7;margin-left:auto!important}
body[data-ftl-proxy] .qwen-chat-v2-dropdown-menu-popup{opacity:0!important;pointer-events:none!important;transition:none!important;animation:none!important}
`;

  const style = document.createElement('style');
  style.id = 'bq-chatui-style';
  style.textContent = css;
  const attach = () => (document.head || document.documentElement).appendChild(style);
  attach();
  new MutationObserver(() => {
    if (!style.isConnected) attach();
  }).observe(document.documentElement, { childList: true });

  const ACTS = [
    ['copy', 'Copy', 'appicon-copy', /^copy$/i],
    ['voice', 'Read aloud', 'appicon-soundOn', /^(read aloud|stop)/i],
    ['good', 'Good response', 'appicon-thumbsUp', /^good/i],
    ['bad', 'Bad response', 'appicon-thumbsDown', /^bad/i]
  ];

  const svg = id =>
    `<svg width="1em" height="1em" fill="currentColor" aria-hidden="true" focusable="false"><use href="#${id}" xlink:href="#${id}"></use></svg>`;

  const inject = () => {
    document
      .querySelectorAll('.response-message-footer .qwen-chat-package-comp-new-action-control-icons')
      .forEach(box => {
        ACTS.forEach(([key, label, icon]) => {
          if (box.querySelector(`.ftl-act-${key}`)) return;
          const d = document.createElement('div');
          d.setAttribute('role', 'button');
          d.setAttribute('aria-label', label);
          d.tabIndex = 0;
          d.className = `qwen-chat-package-comp-new-action-control-container ftl-act ftl-act-${key}`;
          d.innerHTML = `<span role="img" aria-hidden="true" class="anticon qwen-chat-package-comp-new-action-control-icon">${svg(icon)}</span>`;
          box.appendChild(d);
        });
      });
  };

  let busy = false;

  const run = (el, key) => {
    if (busy) return;
    const act = ACTS.find(a => a[0] === key);
    const scope = el.closest('.response-message-footer-actions') || el.closest('.response-message-footer');
    const more =
      scope &&
      (scope.querySelector('button[aria-label="More actions"]') ||
        scope.querySelector('.qwen-chat-package-comp-new-action-more-popover button'));
    if (!act || !more) return;
    busy = true;
    document.body.setAttribute('data-ftl-proxy', '1');
    const finish = () => {
      setTimeout(() => {
        document.body.removeAttribute('data-ftl-proxy');
        busy = false;
      }, 350);
    };
    more.click();
    const t0 = performance.now();
    const tick = () => {
      const items = document.querySelectorAll(
        '.qwen-chat-package-comp-new-action-more-menu .qwen-chat-package-comp-new-action-more-operation-items'
      );
      if (items.length) {
        const hit = Array.from(items).find(i => act[3].test((i.textContent || '').trim()));
        if (hit) hit.click();
        finish();
        return;
      }
      if (performance.now() - t0 < 1500) requestAnimationFrame(tick);
      else finish();
    };
    requestAnimationFrame(tick);
  };

  const keyOf = el => {
    const c = Array.from(el.classList).find(x => x.startsWith('ftl-act-'));
    return c ? c.slice(8) : '';
  };

  document.addEventListener(
    'click',
    e => {
      const el = e.target.closest && e.target.closest('.ftl-act');
      if (!el) return;
      e.preventDefault();
      e.stopPropagation();
      run(el, keyOf(el));
    },
    true
  );

  document.addEventListener(
    'keydown',
    e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const el = e.target.closest && e.target.closest('.ftl-act');
      if (!el) return;
      e.preventDefault();
      run(el, keyOf(el));
    },
    true
  );

  let raf = 0;
  new MutationObserver(() => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      inject();
    });
  }).observe(document.documentElement, { childList: true, subtree: true });

  inject();
})();
