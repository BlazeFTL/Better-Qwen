(() => {
  const SHEET = '.mode-selector-drawer.ant-drawer-open .ant-drawer-content-wrapper';
  const SCROLLERS = '.mode-selector-drawer-content, .mode-selector-drawer-list';
  const drawers = document.getElementsByClassName('mode-selector-drawer');
  const bound = new WeakSet();
  let wasOpen = false;
  let tapped = false;

  window.addEventListener('click', e => {
    if (e.target.closest?.('.mode-select-open')) tapped = e.isTrusted;
  }, true);

  const isExpanded = sheet => parseFloat(sheet.style.height) > 470;

  const close = () => document.querySelector('.mode-selector-drawer-close')
    ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));

  const collapse = () => {
    const plus = document.querySelector('.mode-select-open');
    if (!plus) return;
    close();
    plus.click();
  };

  const bind = drawer => {
    let start = null;
    const reset = () => { start = null; };

    drawer.addEventListener('touchstart', e => {
      start = null;
      const sheet = e.target.closest(SHEET);
      if (!sheet || e.touches.length !== 1) return;
      if ([...sheet.querySelectorAll(SCROLLERS)].some(el => el.scrollTop > 0)) return;
      start = { y: e.touches[0].clientY, sheet, done: false };
    }, { passive: true });

    drawer.addEventListener('touchmove', e => {
      if (!start) return;
      const dy = e.touches[0].clientY - start.y;
      if ((start.done || dy > 0) && e.cancelable) e.preventDefault();
      if (start.done || dy < 30) return;
      start.done = true;
      if (isExpanded(start.sheet)) collapse();
      else close();
    }, { passive: false });

    drawer.addEventListener('touchend', reset, { passive: true });
    drawer.addEventListener('touchcancel', reset, { passive: true });
  };

  const check = () => {
    const drawer = drawers[0];
    if (!drawer) {
      wasOpen = false;
      return;
    }

    if (!bound.has(drawer)) {
      bound.add(drawer);
      bind(drawer);
    }

    const sheet = drawer.classList.contains('ant-drawer-open')
      && drawer.querySelector('.ant-drawer-content-wrapper');
    const justOpened = !!sheet && !wasOpen;
    wasOpen = !!sheet;
    if (justOpened && tapped && isExpanded(sheet)) collapse();
  };

  const start = () => {
    const root = document.documentElement;
    if (!root) return setTimeout(start, 10);
    new MutationObserver(check).observe(root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class']
    });
  };

  start();
})();
