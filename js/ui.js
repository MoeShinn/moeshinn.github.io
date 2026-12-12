/* ui.js — cổng vào kiểu Genshin, hiệu ứng, nhạc nền, đồng hồ. Đọc cấu hình từ /site-ui.toml (js/toml-lite.js). */
(() => {
  "use strict";
  const html = document.documentElement;
  const C = {
    gate: { enabled: true, once: "session", mode: "doors", title: "", hint: "", orb_x: 50, orb_y: 58, orb_size: 150, duration: 1400 },
    music: { enabled: false, url: "", title: "", artist: "", volume: 0.5, loop: true, autoplay_after_gate: true },
    clock: { enabled: true, label: "VN", timezone: "Asia/Ho_Chi_Minh", hour12: false, show_date: true },
    effects: { ripple: true, tilt: true, particles: 30, particles_inner: 14, reveal: true },
    radial: { enabled: true },
    cards: { enabled: true, status_title: "Trạng thái", status_text: "Đang online", status_sub: "" },
    colors: { cyan: "#19c3e6", aqua: "#7fe9f2", ink: "#0b3a53" },
  };
  const merge = (a, b) => { for (const k in b) a[k] = b[k] && typeof b[k] === "object" ? merge(a[k] || {}, b[k]) : b[k]; return a; };
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const el = (tag, cls, inner) => { const e = document.createElement(tag); if (cls) e.className = cls; if (inner) e.innerHTML = inner; return e; };
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isHome = document.body.classList.contains("ds-home");
  let audio = null;

  async function loadConfig() {
    try {
      const r = await Promise.race([fetch("/site-ui.toml", { cache: "no-cache" }), new Promise((_, no) => setTimeout(no, 2500))]);
      if (r.ok && window.parseTOML) merge(C, window.parseTOML(await r.text()));
    } catch (e) { /* dùng giá trị mặc định */ }
    const s = html.style, c = C.colors;
    s.setProperty("--cy", c.cyan); s.setProperty("--aq", c.aqua); s.setProperty("--ink", c.ink);
  }

  /* ---------- Hiện dần ---------- */
  const revealTargets = () => [".page", ".avatar-wrap", ".display-name", ".site-tagline", ".link-list", ".site-footer", ".ds-player", ".ds-clock"].map((q) => document.querySelector(q)).filter(Boolean);
  const prepReveal = () => { if (C.effects.reveal && !still) revealTargets().forEach((e, i) => { e.style.setProperty("--i", i); e.classList.add("rv"); }); };
  const runReveal = () => requestAnimationFrame(() => requestAnimationFrame(() => revealTargets().forEach((e) => e.classList.add("in"))));

  /* ---------- Cổng ---------- */
  function gate() {
    const g = C.gate, root = el("div", "gate" + (g.mode === "fade" ? " fade" : ""),
      `<div class="gate-half gate-a"></div><div class="gate-half gate-b"></div><div class="gate-ui">` +
      (g.title ? `<h1 class="gate-title">${esc(g.title)}</h1>` : "") +
      `<button type="button" class="gate-orb" aria-label="${esc(g.hint || g.title || "Vào trang")}"><i class="w w1"></i><i class="w w2"></i><i class="w w3"></i><img src="/assets/gate/orb.webp" alt="" draggable="false"></button>` +
      `</div>`);
    root.style.cssText = `--ox:${g.orb_x}%;--oy:${g.orb_y}%;--os:${g.orb_size}px;--d:${g.duration}ms`;
    document.body.append(root);
    prepReveal();
    root.querySelector(".gate-orb").addEventListener("click", () => {
      if (root.classList.contains("go")) return;
      try { sessionStorage.setItem("gate_ok", "1"); } catch (e) {}
      if (C.music.autoplay_after_gate && audio) audio.play().catch(() => {});
      root.classList.add("go");
      html.classList.remove("gate-on"); // trang thật lộ ra phía sau khi cửa mở
      setTimeout(runReveal, g.duration * 0.45);
      setTimeout(() => root.remove(), g.duration + 600);
    }, { once: true });
  }

  /* ---------- Vòng sóng khi click ---------- */
  function ripple() {
    document.addEventListener("pointerdown", (e) => {
      const r = el("span", "rip"); r.style.left = e.clientX + "px"; r.style.top = e.clientY + "px";
      document.body.append(r); r.addEventListener("animationend", () => r.remove());
    }, { passive: true });
  }

  /* ---------- Thẻ nghiêng theo chuột (chỉ khi có chuột) ---------- */
  function tilt() {
    const card = document.querySelector(".page"); if (!card || !matchMedia("(hover:hover) and (pointer:fine)").matches) return;
    addEventListener("pointermove", (e) => {
      const x = (e.clientX / innerWidth - 0.5) * 2, y = (e.clientY / innerHeight - 0.5) * 2;
      card.style.transform = `perspective(1200px) rotateY(${x * 3}deg) rotateX(${-y * 2.5}deg)`;
    }, { passive: true });
  }

  /* ---------- Bong bóng + tia sáng ---------- */
  function particles(count) {
    const n = Math.max(0, Math.min(120, +count || 0)); if (!n || still) return;
    const cv = el("canvas", "ds-fx"), ctx = cv.getContext("2d"); document.body.prepend(cv);
    let W, H, dpr = Math.min(devicePixelRatio || 1, 2), off = false;
    const size = () => { W = cv.width = innerWidth * dpr; H = cv.height = innerHeight * dpr; };
    size(); addEventListener("resize", size);
    const mk = (init) => ({ x: Math.random() * W, y: init ? Math.random() * H : H + 40, r: (4 + Math.random() * 14) * dpr, v: (0.25 + Math.random() * 0.6) * dpr, ph: Math.random() * 6.28, star: Math.random() < 0.45 });
    const ps = Array.from({ length: n }, () => mk(true));
    document.addEventListener("visibilitychange", () => { off = document.hidden; if (!off) loop(); });
    (function loop() {
      if (off) return; ctx.clearRect(0, 0, W, H);
      ps.forEach((p, i) => {
        p.y -= p.v; p.ph += 0.02; p.x += Math.sin(p.ph) * 0.4 * dpr; if (p.y < -40) ps[i] = mk(false);
        ctx.globalAlpha = 0.45 + 0.3 * Math.sin(p.ph * 2);
        if (p.star) { const s = p.r * 0.8; ctx.fillStyle = "#fff"; ctx.strokeStyle = C.colors.aqua; ctx.lineWidth = dpr; ctx.beginPath(); ctx.moveTo(p.x, p.y - s); ctx.quadraticCurveTo(p.x, p.y, p.x + s, p.y); ctx.quadraticCurveTo(p.x, p.y, p.x, p.y + s); ctx.quadraticCurveTo(p.x, p.y, p.x - s, p.y); ctx.quadraticCurveTo(p.x, p.y, p.x, p.y - s); ctx.fill(); ctx.stroke(); }
        else { ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.fillStyle = "rgba(127,233,242,.18)"; ctx.lineWidth = 1.5 * dpr; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.28); ctx.fill(); ctx.stroke(); }
      });
      requestAnimationFrame(loop);
    })();
  }

  /* ---------- Đồng hồ ---------- */
  function clock() {
    const k = C.clock; if (!k.enabled) return;
    const box = el("div", "ds-clock"); document.body.append(box);
    let tf, df; try { tf = new Intl.DateTimeFormat("en-GB", { timeZone: k.timezone, hour: "2-digit", minute: "2-digit", hour12: !!k.hour12 }); df = new Intl.DateTimeFormat("vi-VN", { timeZone: k.timezone, day: "2-digit", month: "2-digit" }); } catch (e) { return box.remove(); }
    const tick = () => { const d = new Date(), t = tf.format(d).replace(":", '<span class="col">:</span>'); box.innerHTML = `${esc(k.label)} <b>${t}</b>` + (k.show_date ? ` <small>${df.format(d)}</small>` : ""); };
    tick(); setInterval(tick, 1000);
  }

  /* ---------- Trình phát nhạc ---------- */
  function player() {
    const m = C.music; if (!m.enabled || !m.url) return;
    audio = window.__dsAudio = new Audio(m.url); audio.loop = !!m.loop; audio.volume = Math.min(1, Math.max(0, +m.volume || 0)); audio.preload = "none";
    const box = el("div", "ds-player",
      `<div class="pl-row"><div class="pl-disc"></div><div class="pl-meta"><b>${esc(m.title || "Nhạc nền")}</b><span>${esc(m.artist)}</span></div><button type="button" class="pl-btn" aria-label="Phát / tạm dừng">▶</button></div>` +
      `<div class="pl-more"><div><div class="pl-in"><input class="pl-seek" type="range" min="0" max="1000" value="0" aria-label="Tua"><div class="pl-time"><span class="pl-cur">0:00</span><span class="pl-dur">--:--</span></div><label class="pl-vol">🔊<input class="pl-v" type="range" min="0" max="100" value="${Math.round(audio.volume * 100)}" aria-label="Âm lượng"></label></div></div></div>`);
    document.body.append(box);
    const $ = (q) => box.querySelector(q), btn = $(".pl-btn"), seek = $(".pl-seek"), fmt = (s) => (isFinite(s) ? Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0") : "--:--");
    btn.addEventListener("click", (e) => { e.stopPropagation(); audio.paused ? audio.play().catch(() => {}) : audio.pause(); });
    $(".pl-row").addEventListener("click", () => { audio.preload = "metadata"; box.classList.toggle("open"); });
    audio.addEventListener("play", () => { btn.textContent = "❚❚"; box.classList.add("playing"); });
    audio.addEventListener("pause", () => { btn.textContent = "▶"; box.classList.remove("playing"); });
    audio.addEventListener("timeupdate", () => { if (!seek.matches(":active")) seek.value = audio.duration ? (audio.currentTime / audio.duration) * 1000 : 0; $(".pl-cur").textContent = fmt(audio.currentTime); $(".pl-dur").textContent = fmt(audio.duration); });
    seek.addEventListener("input", () => { if (audio.duration) audio.currentTime = (seek.value / 1000) * audio.duration; });
    $(".pl-v").addEventListener("input", (e) => { audio.volume = e.target.value / 100; });
  }

  /* ---------- Menu xòe (lấy liên kết từ danh sách nút của trang chủ) ---------- */
  function radial() {
    if (!C.radial.enabled) return;
    const fab = el("button", "ds-fab", '<img src="/assets/gate/orb.webp" alt="" draggable="false">'), box = el("div", "ds-radial");
    fab.type = "button"; fab.setAttribute("aria-label", "Menu nhanh"); fab.setAttribute("aria-expanded", "false");
    document.body.append(box, fab);
    let built = false;
    const build = () => {
      const links = [...document.querySelectorAll(".link-list a.link-btn")]; if (!links.length) return;
      const rings = [[], []]; links.forEach((a, i) => rings[i < 6 ? 0 : 1].push(a));
      const arcs = document.createElementNS("http://www.w3.org/2000/svg", "svg"); arcs.setAttribute("class", "ds-arcs"); box.append(arcs);
      let k = 0;
      rings.forEach((ring, ri) => {
        if (!ring.length) return; const n = ring.length, a0 = n > 1 ? 8 : 45, a1 = n > 1 ? 82 : 45, step = n > 1 ? ((a1 - a0) / (n - 1)) * Math.PI / 180 : 1, R = Math.max(120, n > 1 ? Math.ceil(76 / (2 * Math.sin(step / 2))) + 8 : 120) + ri * 110;
        const pt = (deg) => [32 + R * Math.cos(deg * Math.PI / 180), 32 - R * Math.sin(deg * Math.PI / 180)];
        const [x0, y0] = pt(0), [x1, y1] = pt(90), p = document.createElementNS("http://www.w3.org/2000/svg", "path");
        p.setAttribute("d", `M${x0} ${y0} A${R} ${R} 0 0 0 ${x1} ${y1}`); arcs.append(p);
        ring.forEach((a, i) => {
          const deg = ring.length > 1 ? a0 + ((a1 - a0) * i) / (ring.length - 1) : a0, rad = deg * Math.PI / 180;
          const ic = a.querySelector(".link-icon"), label = (a.querySelector("span:last-child") || a).textContent.trim();
          const it = el("a", "ds-ri", `<span>${(ic && ic.innerHTML.trim()) || "✦"}</span><small>${esc(label)}</small>`);
          it.href = a.getAttribute("href"); if (a.target) { it.target = a.target; it.rel = a.rel || "noopener"; }
          it.style.cssText = `--x:${Math.round(R * Math.cos(rad))}px;--y:${Math.round(-R * Math.sin(rad))}px;--k:${k++}`; box.append(it);
        });
      });
      built = true;
    };
    fab.addEventListener("click", () => { if (!built) build(); const on = box.classList.toggle("open"); fab.classList.toggle("on", on); fab.setAttribute("aria-expanded", on); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") { box.classList.remove("open"); fab.classList.remove("on"); } });
  }

  /* ---------- Thẻ nổi nối đường kẻ với thẻ hồ sơ (màn hình rộng) ---------- */
  function cards() {
    const k = C.cards, page = document.querySelector(".page"); if (!k.enabled || !page) return;
    const wrap = el("div", "ds-cards"), svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), name = (document.querySelector(".display-name") || {}).textContent || "";
    const st = el("div", "ds-c2", `<b>${esc(k.status_title)}</b><strong><i></i>${esc(name.trim())}</strong><span>${esc(k.status_text)}${k.status_sub ? " · " + esc(k.status_sub) : ""}</span>`);
    const mu = el("div", "ds-c2 idle", `<b>Âm nhạc</b><strong class="mu-t">${esc(C.music.title || "Nhạc nền")}</strong><span class="mu-s">${esc(C.music.artist)} · tạm dừng</span>`);
    wrap.append(svg, st, mu); document.body.append(wrap);
    const paths = [document.createElementNS("http://www.w3.org/2000/svg", "path"), document.createElementNS("http://www.w3.org/2000/svg", "path")]; paths.forEach((p) => svg.append(p));
    const place = () => {
      const r = page.getBoundingClientRect(); if (innerWidth < 1100) return;
      const x = Math.min(innerWidth - 250, r.right + 90);
      [[st, r.top + 70, 0], [mu, r.top + 250, 1]].forEach(([c, y, i]) => {
        c.style.left = x + "px"; c.style.top = y + "px"; const sy = r.top + (i ? 190 : 110), ey = y + 30;
        paths[i].setAttribute("d", `M${r.right} ${sy} C ${r.right + 60} ${sy}, ${x - 60} ${ey}, ${x} ${ey}`);
      });
    };
    place(); addEventListener("resize", place); addEventListener("scroll", () => requestAnimationFrame(place), { passive: true }); setTimeout(place, 900);
    setInterval(() => { // trạng thái nhạc theo trình phát
      const a = window.__dsAudio, on = a && !a.paused; mu.classList.toggle("idle", !on);
      mu.querySelector(".mu-s").textContent = (C.music.artist || "") + (on ? " · đang phát" : " · tạm dừng");
    }, 600);
  }

  async function boot() {
    await loadConfig();
    if (C.effects.ripple) ripple();
    if (!isHome) { particles(C.effects.particles_inner); return; }
    player(); clock(); particles(C.effects.particles); radial(); cards(); if (C.effects.tilt) tilt();
    const g = C.gate, show = g.enabled && g.once !== "never" && html.classList.contains("gate-on");
    if (show) { if (g.once === "always") try { sessionStorage.removeItem("gate_ok"); } catch (e) {} gate(); }
    else { html.classList.remove("gate-on"); prepReveal(); runReveal(); }
  }
  boot();
})();
