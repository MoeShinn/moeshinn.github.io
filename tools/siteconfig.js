/* tools/siteconfig.js — đọc site-config.json và tự đồng bộ URL trong toàn bộ repo.

   Cách dùng: KHÔNG cần chạy riêng. tools/prerender.js gọi apply() ngay đầu mỗi lần chạy.

   Cách hoạt động:
     • site-config.json      = NƠI DUY NHẤT bạn sửa URL (domain web, API Worker, GitHub, dịch vụ ngoài…).
     • site-config.lock.json = bản ghi các URL đã được áp dụng lần trước (tự sinh, đừng sửa tay, nhớ commit).
     • Mỗi lần chạy: so config với lock → URL nào khác thì thay "giá trị cũ → giá trị mới" trong mọi file văn bản
       của repo (html, js, json, md, xml, txt, CNAME, webmanifest, yml…), rồi cập nhật lock.
       Không có gì đổi thì không đụng file nào (chạy bao nhiêu lần cũng được).

   Chi tiết:
     • Khi đổi site.url, domain trần (không có https://) cũng được thay theo — ví dụ file CNAME.
     • Thay một lượt duy nhất bằng một regex chung → hai URL đổi chỗ cho nhau cũng không bị thay chồng.
     • Có ranh giới an toàn: "https://a.com" không ăn nhầm vào "https://a.com.vn" hay "https://a.com-x".
     • Lần đầu chưa có lock: coi như repo đang khớp với config (không thay gì), rồi tạo lock.
     • --check (từ prerender): chỉ báo file nào sẽ đổi, không ghi gì. */
"use strict";
const fs = require("fs");
const path = require("path");

const CONFIG_FILE = "site-config.json";
const LOCK_FILE = "site-config.lock.json";

// Không đụng vào: thư mục hệ thống, file nhị phân, chính file config/lock.
const SKIP_DIRS = new Set([".git", "node_modules"]);
const SKIP_FILES = new Set([CONFIG_FILE, LOCK_FILE]);
const BINARY_EXT = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif", ".ico", ".bmp", ".svgz",
  ".woff", ".woff2", ".ttf", ".otf", ".eot",
  ".zip", ".gz", ".tar", ".7z", ".rar", ".exe", ".jar", ".pdf",
  ".mp3", ".ogg", ".wav", ".mp4", ".webm", ".mov",
]);

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/* Làm phẳng config thành { "site.url": "https://…", "api.admin": "https://…", … }. Bỏ khóa bắt đầu bằng "_" (ghi chú). */
function flatten(obj, prefix, out) {
  out = out || {};
  Object.keys(obj || {}).forEach((k) => {
    if (k.startsWith("_")) return;
    const key = prefix ? prefix + "." + k : k, v = obj[k];
    if (v && typeof v === "object" && !Array.isArray(v)) flatten(v, key, out);
    else out[key] = v;
  });
  return out;
}

/* Chuẩn hóa + kiểm tra: phải là URL http(s) hợp lệ, bỏ dấu "/" cuối. Sai → ném lỗi rõ ràng, không đụng file nào. */
function normalize(flat) {
  const out = {};
  Object.keys(flat).forEach((k) => {
    const raw = flat[k];
    if (typeof raw !== "string" || !raw.trim()) throw new Error(`${CONFIG_FILE}: "${k}" phải là một chuỗi URL, không được để trống.`);
    const v = raw.trim().replace(/\/+$/, "");
    let u;
    try { u = new URL(v); } catch (e) { throw new Error(`${CONFIG_FILE}: "${k}" không phải URL hợp lệ: ${raw}`); }
    if (!/^https?:$/.test(u.protocol)) throw new Error(`${CONFIG_FILE}: "${k}" phải bắt đầu bằng http:// hoặc https://: ${raw}`);
    out[k] = v;
  });
  return out;
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { return null; }
}

function listTextFiles(root) {
  const out = [];
  (function walk(dir) {
    fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(full); return; }
      if (!e.isFile() || (SKIP_FILES.has(e.name) && dir === root)) return;
      if (BINARY_EXT.has(path.extname(e.name).toLowerCase())) return;
      out.push(full);
    });
  })(root);
  return out;
}

/* Tạo danh sách thay thế { from, to, key } từ cặp (lock → config). site.url kéo theo cả domain trần. */
function buildReplacements(lockVals, curVals) {
  const reps = [];
  Object.keys(curVals).forEach((k) => {
    const from = lockVals[k], to = curVals[k];
    if (from === undefined || from === to) return; // khóa mới hoặc không đổi → không có gì để thay
    reps.push({ key: k, from, to });
    if (k === "site.url") {
      const hf = new URL(from).host, ht = new URL(to).host;
      if (hf !== ht) reps.push({ key: k + " (domain)", from: hf, to: ht });
    }
  });
  return reps;
}

/* Một regex chung cho mọi cặp, ưu tiên chuỗi dài trước. Ranh giới: không dính vào ký tự đứng sát trước/sau. */
function buildMatcher(reps) {
  const sorted = [...reps].sort((a, b) => b.from.length - a.from.length);
  const map = new Map(sorted.map((r) => [r.from, r.to]));
  const re = new RegExp("(?<![A-Za-z0-9_.-])(?:" + sorted.map((r) => escRe(r.from)).join("|") + ")(?![A-Za-z0-9_-]|\\.[A-Za-z0-9])", "g");
  return (text) => text.replace(re, (m) => map.get(m));
}

/* Điểm vào. Trả về null nếu repo chưa có site-config.json (prerender chạy như cũ); ngược lại { cfg, values, site, changed, notes }. */
function apply(root, opts) {
  const check = !!(opts && opts.check);
  const cfgPath = path.join(root, CONFIG_FILE), lockPath = path.join(root, LOCK_FILE);
  if (!fs.existsSync(cfgPath)) return null;

  const cfg = readJson(cfgPath);
  if (!cfg) throw new Error(`${CONFIG_FILE} không phải JSON hợp lệ — kiểm tra dấu phẩy, ngoặc kép.`);
  const cur = normalize(flatten(cfg));
  if (!cur["site.url"]) throw new Error(`${CONFIG_FILE}: thiếu "site.url" (địa chỉ website chính).`);

  const lockRaw = readJson(lockPath);
  const lockVals = lockRaw && lockRaw.values && typeof lockRaw.values === "object" ? lockRaw.values : null;
  const notes = [], changed = [];

  let reps = [];
  if (!lockVals) notes.push(`Chưa có ${LOCK_FILE}: coi như repo đang khớp với ${CONFIG_FILE}, chỉ tạo lock (không thay URL nào).`);
  else reps = buildReplacements(lockVals, cur);

  if (reps.length) {
    const sub = buildMatcher(reps);
    const seen = new Set();
    listTextFiles(root).forEach((file) => {
      const buf = fs.readFileSync(file);
      if (buf.subarray(0, 8000).includes(0)) return; // có byte NUL → nhị phân, bỏ qua
      const text = buf.toString("utf8"), next = sub(text);
      if (next === text) return;
      reps.forEach((r) => { if (text.includes(r.from)) seen.add(r.key); });
      changed.push(path.relative(root, file).split(path.sep).join("/"));
      if (!check) fs.writeFileSync(file, next);
    });
    reps.forEach((r) => {
      notes.push(seen.has(r.key) ? `${r.key}: ${r.from} → ${r.to}` : `${r.key}: đổi ${r.from} → ${r.to} nhưng không thấy giá trị cũ ở file nào (đã đúng sẵn, hoặc đã sửa tay trước đó).`);
    });
  }

  // site-settings.json → seo.siteUrl luôn bám theo config (admin có ô nhập siteUrl; config mới là nguồn chính).
  const ssPath = path.join(root, "site-settings.json"), ss = readJson(ssPath);
  if (ss && ss.seo && ss.seo.siteUrl !== cur["site.url"]) {
    ss.seo.siteUrl = cur["site.url"];
    changed.push("site-settings.json");
    if (!check) fs.writeFileSync(ssPath, JSON.stringify(ss, null, 2) + "\n");
  }

  // Cập nhật lock (chỉ khi thật sự khác).
  const lockOut = JSON.stringify({ _note: "Tự sinh bởi tools/siteconfig.js — các URL đã áp dụng lần trước. Đừng sửa tay, hãy sửa site-config.json.", values: Object.fromEntries(Object.keys(cur).sort().map((k) => [k, cur[k]])) }, null, 2) + "\n";
  const lockCur = fs.existsSync(lockPath) ? fs.readFileSync(lockPath, "utf8") : null;
  if (lockCur !== lockOut) {
    changed.push(LOCK_FILE);
    if (!check) fs.writeFileSync(lockPath, lockOut);
  }

  return { cfg, values: cur, site: cur["site.url"], changed, notes };
}

module.exports = { apply, flatten, normalize, buildReplacements, buildMatcher, CONFIG_FILE, LOCK_FILE };
