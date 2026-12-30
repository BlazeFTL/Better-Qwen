(function boot() {
  'use strict';
  if (!document.documentElement) return setTimeout(boot, 10);

  const BQ = (globalThis.BQ = globalThis.BQ || {});
  const ZOOM = 0.73;
  const ROOT = 0.706;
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

#chat-message-container>.qwen-chat-message-select-turn:not(:nth-last-child(-n+3)){content-visibility:auto;contain-intrinsic-size:auto 420px}

html.mobile .message-input-wrapper,html.mobile .message-input-wrapper.message-input-wrapper-expand{padding:0 13px!important;margin:6px 0 10px!important}
html.mobile .message-input-wrapper .message-input-container,html.mobile .message-input-wrapper .message-input-container.message-input-container-separation{box-sizing:content-box;border-radius:22px!important;padding:15px 16px 12px!important}
html.mobile .message-input-wrapper .message-input-container{transition:box-shadow .2s ease-in-out!important}
html.mobile .message-input-wrapper .message-input-container-area{display:flex!important;flex-wrap:wrap!important;align-items:center!important;gap:0!important;row-gap:19px!important}
html.mobile .message-input-wrapper .message-input-container-area>.message-input-editor{order:-1;flex:1 0 100%!important;width:100%!important;min-width:0}
html.mobile .message-input-wrapper .message-input-container-area>.mode-select{order:1}
html.mobile .message-input-wrapper .message-input-container-area>.bq-think{order:2}
html.mobile .message-input-wrapper .message-input-container-area>.message-input-right-button{order:3;margin-left:auto}
html.mobile .message-input-wrapper .message-input-container-area:has(>.message-input-editor:only-child){row-gap:0!important}
html.mobile .message-input-wrapper .message-input-column-footer{display:flex!important;align-items:center!important;justify-content:flex-start!important;margin-top:19px!important}
html.mobile .message-input-wrapper .message-input-column-footer>.message-input-right-button{margin-left:auto}
html.mobile .message-input-wrapper .message-input-column-file{margin-bottom:10px!important}
html.mobile .message-input-textarea,html.mobile .message-input-highlight,html.mobile .message-input-textarea.message-input-textarea-separation,html.mobile .message-input-highlight.message-input-textarea-separation{font-size:16px!important;line-height:22px!important;min-height:22px!important;max-height:132px!important;padding:0!important}
html.mobile .message-input-wrapper{--bq-btn:30px;--bq-ic:17px}
html.mobile .message-input-wrapper .message-input-right-button{gap:14px!important;align-items:center!important}
html.mobile .message-input-wrapper .mode-select.mode-select-with-subconfig{flex:0 1 auto!important}
html.mobile .message-input-wrapper .mode-select .mode-select-open{width:var(--bq-btn)!important;height:var(--bq-btn)!important;font-size:19px!important}
html.mobile .message-input-wrapper .record-btn,html.mobile .message-input-wrapper .record-btn-container{width:var(--bq-btn)!important;height:var(--bq-btn)!important}
html.mobile .message-input-wrapper .record-btn .microphone-icon,html.mobile .message-input-wrapper .record-btn-container .microphone-icon{font-size:var(--bq-ic)!important}
html.mobile .message-input-wrapper .message-input-right-button .message-input-right-button-send,html.mobile .message-input-wrapper .chat-prompt-send-button .send-button,html.mobile .message-input-wrapper .chat-prompt-send-button .stop-button{width:var(--bq-btn)!important;height:var(--bq-btn)!important;min-width:var(--bq-btn)!important}
html.mobile .message-input-wrapper .chat-prompt-send-button .send-button .icon-send,html.mobile .message-input-wrapper .chat-prompt-send-button .stop-button .icon-stop,html.mobile .message-input-wrapper .omb__icon{font-size:16px!important}
html.mobile .message-input-wrapper .message-input-right-button-video-credits{height:var(--bq-btn)!important}
html.mobile .message-input-wrapper .bq-plus{position:relative;width:24px;height:24px;min-width:24px;box-shadow:inset 0 0 0 1.4px currentColor}
html.mobile .message-input-wrapper .bq-plus::after{content:"";position:absolute;inset:-4px}
html.mobile .message-input-wrapper .bq-plus svg{width:14px;height:14px}
html.mobile .message-input-wrapper .mms-trigger,html.mobile .message-input-wrapper .mms-trigger__name{font-size:14px!important;font-weight:500!important;line-height:20px!important}
html.mobile .message-input-wrapper .mms-trigger__icon{font-size:12px!important}
.chat-message-input-fixed .scroll-down-button{padding:4px!important}
.chat-message-input-fixed .scroll-down-button .scroll-down-button-icon{font-size:18px!important}

html.mobile .qwen-chat-mobile-chat-status-card:not(.chat-response-message-render-flow *){zoom:${ROOT}}
html.mobile .qwen-chat-thinking-tool-status-card-wraper:not(.chat-response-message-render-flow *),html.mobile .qwen-chat-tool-status-card-wraper:not(.chat-response-message-render-flow *){zoom:${ROOT}}

html.mobile .smrm-tip{zoom:${ROOT}}
html.mobile .smrm-card__header,html.mobile .smrm-card__footer,html.mobile .smrm-card__scroll-up,html.mobile .smrm-card__scroll-down{zoom:${ROOT}}
html.mobile:not(.is-tablet) .smrm-card__content{padding:0 1rem 3.6rem!important}
html.mobile:not(.is-tablet) .smrm-card__header{height:3rem!important;padding:0 1.5rem!important}
html.mobile .smrm-pagination{margin-top:4px}

.response-message-footer .qwen-chat-package-comp-new-action-control-edited-container,.response-message-footer .qwen-chat-package-comp-new-action-control-siblings-wrapper{height:36px!important}
.response-message-footer .qwen-chat-ui-packages-siblings{letter-spacing:0!important}
.response-message-footer .qwen-chat-ui-packages-siblings .qwen-chat-ui-packages-siblings-active-icon{width:16px!important;height:16px!important;font-size:16px!important}
.response-message-footer .qwen-chat-ui-packages-siblings .qwen-chat-ui-packages-siblings-text{margin:0 2px!important;font-size:13px!important;line-height:20px!important;letter-spacing:0!important}
.response-message-footer .qwen-chat-package-comp-new-action-control-siblings-container .qwen-chat-package-comp-new-action-control-siblings-text{font-size:13px!important;line-height:20px!important}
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

  const BOX = '.response-message-footer .qwen-chat-package-comp-new-action-control-icons';

  const nativeHas = (foot, a) => {
    const href = '#' + a[2];
    for (const u of foot.querySelectorAll('use')) {
      if (u.closest('.ftl-act')) continue;
      if ((u.getAttribute('href') || u.getAttribute('xlink:href')) === href) return true;
    }
    for (const e of foot.querySelectorAll('[aria-label]')) {
      if (e.closest('.ftl-act')) continue;
      if (a[3].test((e.getAttribute('aria-label') || '').trim())) return true;
    }
    return false;
  };

  const inject = list => {
    const set = new Set(BQ.find(list, BOX));
    BQ.up(list, BOX).forEach(b => set.add(b));
    set.forEach(box => {
      const foot = box.closest('.response-message-footer') || box;
      ACTS.forEach(a => {
        const [key, label, icon] = a;
        const cur = box.querySelector(`:scope > .ftl-act-${key}`);
        if (nativeHas(foot, a)) {
          if (cur) cur.remove();
          return;
        }
        if (cur) return;
        const d = document.createElement('div');
        d.setAttribute('role', 'button');
        d.setAttribute('aria-label', label);
        d.tabIndex = 0;
        d.className = `qwen-chat-package-comp-new-action-control-container ftl-act ftl-act-${key}`;
        d.innerHTML = `<span role="img" aria-hidden="true" class="anticon qwen-chat-package-comp-new-action-control-icon">${svg(icon)}</span>`;
        const copy =
          key === 'voice' &&
          Array.from(box.children).find(
            c =>
              !c.classList.contains('ftl-act') &&
              (c.querySelector('use[href="#appicon-copy"]') || /^copy$/i.test(c.getAttribute('aria-label') || ''))
          );
        if (copy) copy.after(d);
        else box.appendChild(d);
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

  document.addEventListener(
    'input',
    e => {
      const t = e.target;
      if (!t || t.tagName !== 'TEXTAREA' || !t.classList.contains('message-input-textarea')) return;
      const lh = parseFloat(getComputedStyle(t).lineHeight);
      if (!lh) return;
      t.style.height = 'auto';
      const max = lh * (document.documentElement.classList.contains('mobile') ? 4.9 : 8.5);
      let h = Math.max(t.scrollHeight, lh);
      if (h > max) {
        h = max;
        t.style.overflowY = 'auto';
      } else t.style.overflowY = 'hidden';
      t.style.height = h + 'px';
    },
    true
  );

  const SEND = ".chat-prompt-send-button,.message-input-right-button-send,.send-button,.stop-button";
  const SEND_LIVE =
    ".message-input-wrapper .chat-prompt-send-button .send-button,.message-input-wrapper .chat-prompt-send-button .stop-button";
  let tap = null;

  const sendHit = e => {
    const t = e.target;
    return t && t.closest && t.closest(".message-input-wrapper") && t.closest(SEND) ? t : null;
  };

  document.addEventListener(
    "pointerdown",
    e => {
      if (e.pointerType === "mouse") return;
      const t = sendHit(e);
      tap = t ? { t, x: e.clientX, y: e.clientY, at: Date.now(), hit: false } : null;
    },
    true
  );

  document.addEventListener(
    "mousedown",
    e => {
      if (sendHit(e)) e.preventDefault();
    },
    true
  );

  document.addEventListener(
    "click",
    e => {
      if (!sendHit(e)) return;
      if (tap) tap.hit = true;
      const ta = document.activeElement;
      if (ta && ta.classList && ta.classList.contains("message-input-textarea")) setTimeout(() => ta.blur(), 80);
    },
    true
  );

  document.addEventListener(
    "pointerup",
    e => {
      const s = tap;
      if (!s || e.pointerType === "mouse") return;
      if (Math.abs(e.clientX - s.x) > 12 || Math.abs(e.clientY - s.y) > 12 || Date.now() - s.at > 700) {
        tap = null;
        return;
      }
      setTimeout(() => {
        if (tap !== s) return;
        tap = null;
        if (s.hit) return;
        const b = s.t.isConnected ? s.t : document.querySelector(SEND_LIVE);
        if (b) b.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
      }, 120);
    },
    true
  );

  document.addEventListener(
    "pointercancel",
    () => {
      tap = null;
    },
    true
  );

  BQ.watch(inject);
})();
