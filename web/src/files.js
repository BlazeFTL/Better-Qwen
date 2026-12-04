(() => {
  const fix = (i) => {
    try {
      if (i && i.tagName === "INPUT" && i.type === "file" && !i.webkitdirectory && !i.hasAttribute("capture")) {
        i.multiple = true;
      }
    } catch {}
  };

  const click = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () {
    fix(this);
    return click.apply(this, arguments);
  };
  document.addEventListener("click", (e) => fix(e.target), true);
})();
