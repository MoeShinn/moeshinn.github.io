/* Admin core: phiên đăng nhập, gọi admin-api, khung giao diện. Không chứa bí mật nào. */
(() => {
  const API = "https://admin-api.git-api.workers.dev";
  const KEY = "shinju_admin_session";
  const BYPASS = "shinju_bypass_until"; // localStorage: trình duyệt này đang đăng nhập admin → trang công khai bỏ qua màn hình bảo trì (hết hạn cùng phiên)
  const NAV = [
    ["dashboard", "Dashboard", "/admin/"],
    ["post", "Bài đăng", "/admin/post/"],
    ["product", "Sản phẩm", "/admin/product/"],
    ["tool", "Tool", "/admin/tool/"],
    ["buy", "Bán hàng", "/admin/buy/"],
    ["download", "Download", "/admin/download/"],
    ["channel", "Kênh", "/admin/channel/"],
    ["profile", "Hồ sơ Vtuber", "/admin/profile/"],
    ["donate", "Donate", "/admin/donate/"],
    ["donate-stats", "Số liệu donate", "/admin/donate/stats/"],
    ["links", "Link rút gọn", "/admin/links/"],
    ["images", "Kho ảnh", "/admin/images/"],
    ["linkpool", "Kho liên kết", "/admin/linkpool/"],
    ["stats", "Số liệu", "/admin/stats/"],
    ["status", "Trạng thái", "/admin/status/"],
    ["ui", "Giao diện", "/admin/ui/"], ["setting", "Cài đặt", "/admin/setting/"],
  ];
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const session = () => { try { const s = JSON.parse(sessionStorage.getItem(KEY)); return s && s.exp * 1000 > Date.now() ? s : null; } catch { return null; } };

  async function api(path, body) {
    const s = session();
    const res = await fetch(API + path, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json", ...(s ? { Authorization: "Bearer " + s.token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && path !== "/login") { sessionStorage.removeItem(KEY); location.reload(); }
    if (!res.ok) throw Object.assign(new Error(data.error || "Lỗi " + res.status), { status: res.status });
    return data;
  }
  // Tải file lớn lên Worker (thân yêu cầu là chính file, có thanh tiến trình). Dùng cho /admin/buy/.
  function upload(path, file, onProgress) {
    const s = session();
    return new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open("POST", API + path);
      if (s) x.setRequestHeader("Authorization", "Bearer " + s.token);
      x.setRequestHeader("Content-Type", "application/octet-stream");
      x.upload.onprogress = (e) => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
      x.onload = () => {
        let d = {}; try { d = JSON.parse(x.responseText); } catch {}
        if (x.status === 401) { sessionStorage.removeItem(KEY); location.reload(); return; }
        if (x.status >= 200 && x.status < 300) resolve(d); else reject(Object.assign(new Error(d.error || "Lỗi " + x.status), { status: x.status }));
      };
      x.onerror = () => reject(new Error("Mất kết nối khi tải lên (mạng ngắt, hoặc file vượt giới hạn của Cloudflare)."));
      x.send(file);
    });
  }
  async function readJson(path, fallback) {
    try { return JSON.parse((await api("/file?path=" + encodeURIComponent(path))).content); }
    catch (e) { if (e.status === 404 && fallback !== undefined) return fallback; throw e; }
  }
  // Ghi nhiều file JSON trong MỘT commit.
  const commitJson = (message, files) => api("/commit", { message, files: files.map((f) => ({ path: f.path, content: JSON.stringify(f.json, null, 2) + "\n" })) });

  const readText = async (path) => (await api("/file?path=" + encodeURIComponent(path))).content;
  const commitFiles = (message, files, deletes = []) => api("/commit", { message, files, deletes }); // files: [{path, content, encoding?}]

  // Hộp thoại sửa trực tiếp một file JSON (cho trường hợp giao diện không có ô tương ứng). Kiểm tra JSON trước khi commit.
  async function jsonEditor(path, note) {
    const ov = document.createElement("div"); ov.className = "modal";
    ov.innerHTML = `<div class="mbox je"><h3>${esc(path)}</h3><p class="hint">${esc(note || "")}</p><textarea id="je_t" spellcheck="false" disabled>Đang tải…</textarea><div class="err" id="je_e"></div>
      <div class="mact"><button class="ghost" id="je_f">Định dạng lại</button> <button id="je_s">Lưu lên GitHub</button> <button class="ghost" id="je_c">Đóng</button></div></div>`;
    document.body.appendChild(ov);
    const t = $("#je_t", ov), err = $("#je_e", ov);
    const ok = () => { try { JSON.parse(t.value); err.textContent = ""; return true; } catch (e) { err.textContent = "JSON chưa hợp lệ: " + e.message; return false; } };
    try { t.value = await readText(path); try { t.value = JSON.stringify(JSON.parse(t.value), null, 2) + "\n"; } catch (e) { /* giữ nguyên */ } } catch (e) { t.value = ""; err.textContent = e.message; }
    t.disabled = false;
    $("#je_f", ov).onclick = () => { if (ok()) t.value = JSON.stringify(JSON.parse(t.value), null, 2) + "\n"; };
    $("#je_c", ov).onclick = () => ov.remove();
    $("#je_s", ov).onclick = async () => {
      if (!ok()) return; const b = $("#je_s", ov); b.disabled = true;
      try { await commitFiles("Admin: sửa trực tiếp " + path, [{ path, content: JSON.stringify(JSON.parse(t.value), null, 2) + "\n" }]); toast("Đã lưu. Web cập nhật sau ~1 phút."); setTimeout(() => location.reload(), 1200); }
      catch (e) { err.textContent = e.message; b.disabled = false; }
    };
  }
  // Gắn mọi nút có data-json="đường/dẫn.json" trong vùng root
  const bindJson = (root, notes = {}) => root.querySelectorAll("[data-json]").forEach((b) => (b.onclick = () => jsonEditor(b.dataset.json, notes[b.dataset.json])));

  let tt;
  function toast(msg, bad, ms) {
    const t = $("#toast"); t.textContent = msg; t.className = bad ? "bad" : ""; t.style.display = "block";
    clearTimeout(tt); tt = setTimeout(() => (t.style.display = "none"), ms || 3500);
  }

  // ---- Gợi ý mô tả / từ khóa SEO bằng AI (gọi POST /ai/seo của admin-api, Gemini) ----
  // Chỉ gửi NỘI DUNG THUẦN mà người xem thấy: bỏ ảnh, video, màu và định dạng, mã §, link trần; cắt còn 5000 ký tự đầu (server cũng giới hạn).
  const AI_TEXT_MAX = 5000;
  // raw: markdown-lite của bài; render: hàm dựng HTML của trang (renderPostBody) để ra đúng cái người xem thấy. Không có render thì tự gỡ ký pháp markdown.
  function plainText(raw, render) {
    let s = String(raw ?? "");
    if (typeof render === "function") { try { s = render(s); } catch (e) { /* lỗi dựng → dùng bản thô bên dưới */ } }
    else s = s.replace(/!\[[^\]]*\]\([^)]*\)/g, " ").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
    const doc = new DOMParser().parseFromString("<body>" + s + "</body>", "text/html"); // DOMParser không chạy script, không tải ảnh
    doc.querySelectorAll("script,style,noscript,template,img,picture,source,svg,canvas,video,audio,iframe,object,embed,form,input,button,select,textarea,link,meta").forEach((n) => n.remove());
    doc.body.querySelectorAll("br,hr").forEach((n) => n.replaceWith("\n"));
    doc.body.querySelectorAll("p,div,h1,h2,h3,h4,h5,h6,li,tr,blockquote,pre,section,article,table,ul,ol,figcaption").forEach((n) => { n.prepend("\n"); n.append("\n"); });
    const t = (doc.body.textContent || "").replace(/§[0-9a-fk-or]/gi, "").replace(/https?:\/\/\S+/gi, " ").replace(/[\u200b-\u200f\ufeff]/g, "").replace(/\u00a0/g, " ")
      .replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    return [...t].slice(0, AI_TEXT_MAX).join("");
  }
  // Một nút "✨ AI gợi ý": đọc tiêu đề + mô tả + từ khóa người dùng đang nhập (để AI giữ ý và bổ sung), gửi kèm nội dung thuần, điền lại vào ô.
  // o = { btn, kind: post|product|category|download|page, title, descEl, kwEl, text, site, done: "đăng" | "lưu" | "bấm Lưu" }
  async function aiSeo(o) {
    const btn = o.btn, label = btn ? btn.textContent : "";
    if (btn) { btn.disabled = true; btn.textContent = "✨ AI đang viết…"; }
    try {
      const r = await api("/ai/seo", { kind: o.kind, title: o.title, description: o.descEl ? o.descEl.value : "", keywords: o.kwEl ? o.kwEl.value : "", text: o.text, site: o.site });
      const fill = (el, v) => { if (el && v) { el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); } }; // phát sự kiện input để trang cập nhật bản xem trước / bản nháp
      const kw = [].concat(r.keywords || []).join(", "), L = r.length || {}, lim = r.limits || {}, w = r.warnings || [];
      fill(o.descEl, r.description); fill(o.kwEl, kw);
      toast(`AI đã điền gợi ý: mô tả ${L.description || 0}/${lim.description || 155} ký tự${kw ? ", " + [].concat(r.keywords).length + " từ khóa" : ""}. Xem lại rồi ${o.done || "lưu"}.${w.length ? " ⚠ " + w.join(" ") : ""}`, false, w.length ? 9000 : 5000);
      return r;
    } catch (e) { toast(e.message, true, 8000); }
    finally { if (btn) { btn.disabled = false; btn.textContent = label; } }
  }

  function showLogin(root, done) {
    try { localStorage.removeItem(BYPASS); } catch {} // chưa/không còn đăng nhập → khách thường
    root.innerHTML = `<div class="login"><form id="lf"><h1>Quản trị · Shinn Koe</h1>
      <label>Mật khẩu<input id="pw" type="password" autocomplete="current-password" autofocus required></label>
      <div class="err" id="le"></div><button>Đăng nhập</button></form></div>`;
    $("#lf").onsubmit = async (e) => {
      e.preventDefault();
      const b = $("#lf button"); b.disabled = true; $("#le").textContent = "";
      try {
        const r = await api("/login", { password: $("#pw").value });
        sessionStorage.setItem(KEY, JSON.stringify(r)); done();
      } catch (err) { $("#le").textContent = err.message; b.disabled = false; }
    };
  }

  function boot({ id, title, render }) {
    document.title = title + " · Admin";
    const root = $("#app");
    if (!session()) return showLogin(root, () => boot({ id, title, render }));
    try { localStorage.setItem(BYPASS, String(session().exp * 1000)); } catch {}
    const nav = NAV.map(([k, label, url, soon]) =>
      soon ? `<span class="soon">${label}<small>sắp có</small></span>` : `<a href="${url}" class="${k === id ? "on" : ""}">${label}</a>`).join("");
    root.innerHTML = `<div class="layout"><nav class="side"><div class="brand">Shinn Koe Admin</div><div class="navlist" id="navlist">${nav}</div>
      <div class="foot"><span id="left"></span><button class="ghost" id="out">Đăng xuất</button></div></nav><main id="main"></main></div>`;
    const tick = () => { const s = session(); if (!s) return location.reload(); $("#left").textContent = "Phiên còn " + Math.max(1, Math.round((s.exp * 1000 - Date.now()) / 60000)) + " phút"; };
    tick(); setInterval(tick, 30000);
    const nl = $("#navlist"), on = nl && nl.querySelector("a.on"); // mục đang mở nằm ngoài tầm nhìn (danh sách dài) → tự cuộn tới giữa khung
    if (on) { if (nl.scrollHeight > nl.clientHeight) nl.scrollTop = on.offsetTop - nl.clientHeight / 2 + on.offsetHeight / 2; else nl.scrollLeft = on.offsetLeft - nl.clientWidth / 2 + on.offsetWidth / 2; }
    $("#out").onclick = () => { sessionStorage.removeItem(KEY); location.reload(); };
    render($("#main"));
  }

  // Nút Copy dùng chung: copy xong đổi chữ thành "Đã Copy ✓" (xanh lá, class .copied) đúng 1,5 giây rồi trả về chữ gốc của nút.
  // Bấm liên tiếp: xoá timer cũ trước khi đặt timer mới, chữ gốc chỉ ghi nhớ một lần → không bao giờ kẹt ở "Đã Copy ✓".
  const cpTimers = new WeakMap();
  async function copyText(text) {
    try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; } } catch (e) { /* thử cách dự phòng */ }
    const prev = document.activeElement; // fallback khi không có navigator.clipboard (http, trình duyệt cũ, bị chặn quyền)
    try {
      const t = document.createElement("textarea"); t.value = text; t.setAttribute("readonly", ""); t.style.cssText = "position:fixed;top:0;left:0;opacity:0";
      document.body.appendChild(t); t.select(); t.setSelectionRange(0, text.length);
      const ok = document.execCommand("copy"); t.remove(); if (prev && prev.focus) prev.focus(); return ok;
    } catch (e) { if (prev && prev.focus) prev.focus(); return false; }
  }
  function flashCopied(btn) {
    const old = cpTimers.get(btn);
    if (old) clearTimeout(old); else btn.dataset.cpTxt = btn.textContent;
    btn.textContent = "Đã Copy ✓"; btn.classList.add("copied");
    cpTimers.set(btn, setTimeout(() => { btn.textContent = btn.dataset.cpTxt; delete btn.dataset.cpTxt; btn.classList.remove("copied"); cpTimers.delete(btn); }, 1500));
  }
  // copy(text, nút?, { toast: "thông báo thêm" }) → true nếu copy được
  async function copy(text, btn, opts = {}) {
    const ok = await copyText(String(text));
    if (!ok) { prompt("Trình duyệt chặn copy, hãy sao chép thủ công:", String(text)); return false; }
    if (btn) flashCopied(btn);
    if (opts.toast) toast(opts.toast);
    return true;
  }

  window.Admin = { api, upload, API, readJson, readText, commitJson, commitFiles, jsonEditor, bindJson, toast, copy, boot, esc, $, plainText, aiSeo };
})();
