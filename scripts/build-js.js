const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, "web", p), "utf8");
const order = ["polyfill.js", "src/zip.js", "src/md.js", "src/readers.js", "src/qwen.js", "src/ui.js", "src/perf.js", "src/blocker.js", "src/main.js"];
const css = read("src/style.css");
const body = order.map(read).join("\n");
const style = `;(function(){var s=document.createElement("style");s.textContent=${JSON.stringify(css)};var add=function(){var t=document.head||document.documentElement;if(!t){setTimeout(add,10);return;}t.appendChild(s);};add();})();`;
const out = `(function(){if(window.top!==window||window.__bqLoaded)return;window.__bqLoaded=1;\n${body}\n${style}\n})();\n`;
const dir = path.join(root, "app/src/main/assets");
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, "bq.js"), out);
console.log("bq.js", out.length, "bytes");
