/* toml-lite.js — đọc TOML rút gọn cho site-ui.toml: [mục], khóa = "chữ" | số | true/false, ghi chú bắt đầu bằng #. */
window.parseTOML = function (text) {
  const out = {}; let sec = out;
  String(text).split(/\r?\n/).forEach((raw) => {
    const l = raw.trim(); if (!l || l[0] === "#") return;
    let m = l.match(/^\[([\w.-]+)\]/);
    if (m) { sec = out; m[1].split(".").forEach((k) => { sec = sec[k] = sec[k] || {}; }); return; }
    m = l.match(/^([\w-]+)\s*=\s*(.+)$/); if (!m) return;
    let v = m[2].trim();
    if (v[0] === '"') { const e = v.match(/^"((?:[^"\\]|\\.)*)"/); v = e ? e[1].replace(/\\(.)/g, "$1") : v; }
    else { v = v.replace(/\s+#.*$/, ""); v = v === "true" ? true : v === "false" ? false : v !== "" && !isNaN(+v) ? +v : v; }
    sec[m[1]] = v;
  });
  return out;
};
