(() => {
  try {
    navigator.sendBeacon = () => true;
  } catch {}
})();
