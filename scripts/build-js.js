const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, "web", p), "utf8");
const order = ["polyfill.js", "src/watch.js", "src/zip.js", "src/md.js", "src/readers.js", "src/files.js", "src/qwen.js", "src/plusmenu.js", "src/ui.js", "src/paste.js", "src/chatui.js", "src/think.js", "src/attach.js", "src/codeblock.js", "src/blocker.js", "src/main.js"];
const css = read("src/style.css");
const body = order.map(read).join("\n");
const style = `;(function(){var css=${JSON.stringify(css)};var add=function(){var t=document.head||document.documentElement;if(!t){setTimeout(add,10);return;}if(document.getElementById("bq-style"))return;var s=document.createElement("style");s.id="bq-style";s.textContent=css;t.appendChild(s);};var go=function(){var d=document.documentElement;if(!d){setTimeout(go,10);return;}add();new MutationObserver(add).observe(d,{childList:true});};go();})();`;
const out = `(function(){if(window.top!==window||window.__bqLoaded)return;window.__bqLoaded=1;\n${body}\n${style}\n})();\n`;
const dir = path.join(root, "app/src/main/assets");
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, "bq.js"), out);
console.log("bq.js", out.length, "bytes");
