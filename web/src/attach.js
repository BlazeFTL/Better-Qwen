(function boot() {
  'use strict';
  if (!document.documentElement) return setTimeout(boot, 10);

  const CODE = new Set(
    'js mjs cjs jsx ts tsx kt kts java py rb go rs c h cc cpp hpp cs php swift sh bash zsh bat cmd ps1 lua dart sql json jsonc xml yaml yml toml ini html htm css scss sass less vue svelte gradle properties smali pro'.split(' ')
  );

  const GLYPH =
    'url("data:image/svg+xml,' +
    encodeURIComponent(
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'><path d='M6 7l6 5-6 5'/><path d='M13.5 18H19'/></svg>"
    ) +
    '")';

  const H = '3.2rem';
  const BLUE = '#2f6bff';

  const css = `
.message-input-column-file .file-card-list{display:flex!important;flex-wrap:nowrap!important;align-items:center!important;gap:8px!important;margin:0!important;padding:2px 2px 2px 0!important;overflow-x:auto!important;overflow-y:hidden!important;scrollbar-width:none;overscroll-behavior-x:contain;-webkit-overflow-scrolling:touch}
.message-input-column-file .file-card-list::-webkit-scrollbar{display:none}
.message-input-column-file .file-card-list>*{flex:none!important}

.message-input-column-file .file-card-list .fileitem-btn{display:grid!important;grid-template-columns:auto minmax(0,1fr)!important;grid-template-areas:"nm nm" "ic sz"!important;column-gap:6px!important;row-gap:.25rem!important;align-content:center!important;align-items:center!important;box-sizing:border-box!important;width:auto!important;min-width:9rem!important;max-width:13.5rem!important;height:auto!important;min-height:${H}!important;padding:.5rem 1.7rem .5rem .7rem!important;border-radius:.85rem!important;background:var(--background-primary,#fff)!important;border:1px solid var(--line-border,rgba(15,23,42,.12))!important}
.message-input-column-file .fileitem-btn .file-content-info{display:contents!important}
.message-input-column-file .fileitem-btn .fileitem-file-name{grid-area:nm!important;display:flex!important;min-width:0!important;font-size:.66rem!important;font-weight:600!important;line-height:1rem!important;color:var(--text-primary)!important}
.message-input-column-file .fileitem-btn .fileitem-file-name-text{display:block!important;flex:0 1 auto!important;min-width:0!important;overflow:hidden!important;text-overflow:ellipsis!important;white-space:nowrap!important;-webkit-line-clamp:unset!important}
.message-input-column-file .fileitem-btn .fileitem-file-name-ext{flex:none!important}
.message-input-column-file .fileitem-btn .file-content-icon{grid-area:ic!important;width:.75rem!important;min-width:.75rem!important;height:.75rem!important;border-radius:.24rem!important}
.message-input-column-file .fileitem-btn .fileitem-icon-wrapper,.message-input-column-file .fileitem-btn .fileitem-error-icon-wrapper{width:100%!important;height:100%!important}
.message-input-column-file .fileitem-btn .fileitem-icon{font-size:.46rem!important}
.message-input-column-file .fileitem-btn .fileitem-error-icon{font-size:.5rem!important}
.message-input-column-file .fileitem-btn .fileitem-error-icon-wrapper::after{content:"";position:absolute;inset:-10px}
.message-input-column-file .fileitem-btn .fileitem-loading-icon{width:.6rem!important;height:.6rem!important;font-size:.6rem!important}
.message-input-column-file .fileitem-btn .fileitem-file-size{grid-area:sz!important;min-width:0!important;font-size:.54rem!important;line-height:.85rem!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important;gap:4px!important}
.message-input-column-file .fileitem-btn .fileitem-file-size[data-bq-ext]:not([data-bq-ext=""])::before{content:attr(data-bq-ext) " \\00B7";flex:none}
.message-input-column-file .fileitem-btn .file-content-icon[style*="63, 63, 71"],.message-input-column-file .fileitem-btn .file-content-icon[style*="#3f3f47" i]{background-color:${BLUE}!important}
.message-input-column-file .fileitem-btn[data-bq-k="code"] .file-content-icon{background-color:${BLUE}!important}
.message-input-column-file .fileitem-btn[data-bq-k="code"] .fileitem-icon{display:none!important}
.message-input-column-file .fileitem-btn[data-bq-k="code"] .fileitem-icon-wrapper::before{content:"";position:absolute;inset:0;background:${GLYPH} center/74% no-repeat}

.message-input-column-file .file-card-list .vision-item-container{box-sizing:border-box!important;width:auto!important;min-width:${H}!important;height:${H}!important;border-radius:.85rem!important;overflow:hidden!important;background:var(--background-primary,#fff)!important;border:1px solid var(--line-border,rgba(15,23,42,.12))!important}
.message-input-column-file .vision-item-container .media{width:auto!important;height:100%!important}
.message-input-column-file .vision-item-container .vision-item-content{position:relative!important;width:auto!important;min-width:calc(${H} - 2px)!important;height:100%!important}
.message-input-column-file .vision-item-container .vision-item-image,.message-input-column-file .vision-item-container .vision-item-video{display:block!important;width:auto!important;min-width:calc(${H} - 2px)!important;max-width:9rem!important;height:100%!important;object-fit:cover!important}

.message-input-column-file .fileitem-btn .close-button,.message-input-column-file .vision-item-container .close-button{width:.8rem!important;height:.8rem!important;padding:0!important;right:.45rem!important;top:.45rem!important;background:#8e8e93!important}
.message-input-column-file .fileitem-btn .close-button .icon-close,.message-input-column-file .vision-item-container .close-button .icon-close{font-size:.5rem!important;color:#fff!important}
.message-input-column-file .fileitem-btn .close-button::after,.message-input-column-file .vision-item-container .close-button::after{content:"";position:absolute;inset:-8px}
`;

  const style = document.createElement('style');
  style.id = 'bq-attach-style';
  style.textContent = css;
  const attach = () => (document.head || document.documentElement).appendChild(style);
  attach();
  new MutationObserver(() => {
    if (!style.isConnected) attach();
  }).observe(document.documentElement, { childList: true });

  const tag = () => {
    document.querySelectorAll('.message-input-column-file .fileitem-btn').forEach(b => {
      const e = b.querySelector('.fileitem-file-name-ext');
      const x = (e ? e.textContent : '').replace(/^\./, '').trim().toLowerCase();
      const s = b.querySelector('.fileitem-file-size');
      if (s && s.getAttribute('data-bq-ext') !== x) s.setAttribute('data-bq-ext', x);
      if (CODE.has(x)) {
        if (b.getAttribute('data-bq-k') !== 'code') b.setAttribute('data-bq-k', 'code');
      } else if (b.hasAttribute('data-bq-k')) b.removeAttribute('data-bq-k');
    });
  };

  let raf = 0;
  new MutationObserver(() => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      tag();
    });
  }).observe(document.documentElement, { childList: true, subtree: true });

  tag();
})();
