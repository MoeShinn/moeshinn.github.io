/* ui.js — cổng vào kiểu Genshin, trang chủ kiểu "thẻ hồ sơ + menu xòe", hiệu ứng, nhạc, đồng hồ.
   Cấu hình ở /site-ui.toml (đọc bằng js/toml-lite.js). */
(() => {
  "use strict";
  const html = document.documentElement;
  const C = {
    gate: { enabled: true, once: "session", mode: "doors", title: "", hint: "", orb_x: 50, orb_y: 58, orb_size: 190, duration: 1700 },
    profile: { status_text: "Đang online" },
    menu: {},
    channels: { enabled: true, source: "/channel/data.json" },
    music: { enabled: false, url: "", title: "", artist: "", volume: 0.5, loop: true, autoplay_after_gate: true },
    clock: { enabled: true, label: "VN", timezone: "Asia/Ho_Chi_Minh", hour12: false, show_date: true },
    effects: { respect_reduced_motion: true, click: "feather", click_count: 9, particles: 24, particles_inner: 14, reveal: true },
    colors: { cyan: "#19c3e6", aqua: "#7fe9f2", ink: "#0b3a53" },
  };
  const merge = (a, b) => { for (const k in b) a[k] = b[k] && typeof b[k] === "object" ? merge(a[k] || {}, b[k]) : b[k]; return a; };
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const el = (tag, cls, inner) => { const e = document.createElement(tag); if (cls) e.className = cls; if (inner) e.innerHTML = inner; return e; };
  const NS = "http://www.w3.org/2000/svg", svgEl = (t, cls) => { const e = document.createElementNS(NS, t); if (cls) e.setAttribute("class", cls); return e; };
  const $ = (q, r = document) => r.querySelector(q);
  const reduceMQ = matchMedia("(prefers-reduced-motion: reduce)");
  let still = reduceMQ.matches;
  const isHome = document.body.classList.contains("ds-home");
  const mobile = () => innerWidth <= 640;
  let audio = null;

  async function loadConfig() {
    try {
      const r = await Promise.race([fetch("/site-ui.toml", { cache: "no-cache" }), new Promise((_, no) => setTimeout(no, 2500))]);
      if (r.ok && window.parseTOML) merge(C, window.parseTOML(await r.text()));
    } catch (e) { /* dùng giá trị mặc định */ }
    if (C.effects.respect_reduced_motion === false) { still = false; html.classList.add("ds-force"); } else still = reduceMQ.matches;
    const s = html.style, c = C.colors; s.setProperty("--cy", c.cyan); s.setProperty("--aq", c.aqua); s.setProperty("--ink", c.ink);
  }

  /* ---------- Tia sáng bung ra (khi bấm huy hiệu / mở menu) ---------- */
  function burst(x, y, n) {
    if (still) return;
    for (let i = 0; i < (n || 12); i++) {
      const s = el("span", "ds-sp"); s.style.left = x + "px"; s.style.top = y + "px"; document.body.append(s);
      const a = Math.random() * 6.283, d = 40 + Math.random() * 100;
      s.animate([{ transform: "translate(-50%,-50%) scale(1)", opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(a) * d}px),calc(-50% + ${Math.sin(a) * d}px)) scale(.2)`, opacity: 0 }], { duration: 650 + Math.random() * 450, easing: "cubic-bezier(.2,.7,.3,1)" }).onfinish = () => s.remove();
    }
  }

  /* ---------- Hiện dần ---------- */
  const revealTargets = () => [".ds-me", ".ds-player", ".ds-clock"].map((q) => $(q)).filter(Boolean);
  const prepReveal = () => { if (C.effects.reveal && !still) revealTargets().forEach((e, i) => { e.style.setProperty("--i", i); e.classList.add("rv"); }); };
  const runReveal = () => requestAnimationFrame(() => requestAnimationFrame(() => revealTargets().forEach((e) => e.classList.add("in"))));

  /* ---------- Hình nền (có hiệu ứng zoom nhẹ khi cửa mở) ---------- */
  const wall = () => { const w = el("div", "ds-wall"); document.body.prepend(w); return w; };

  /* ---------- Cổng ---------- */
  function gate(w) {
    const g = C.gate, root = el("div", "gate" + (g.mode === "fade" ? " fade" : ""),
      `<div class="gate-light"></div><div class="gate-half gate-a"></div><div class="gate-half gate-b"></div><div class="gate-ui">` +
      (g.title ? `<h1 class="gate-title">${esc(g.title)}</h1>` : "") +
      `<button type="button" class="gate-orb" aria-label="${esc(g.hint || g.title || "Vào trang")}"><img src="/assets/gate/orb.webp" alt="" draggable="false"></button>` +
      (g.hint ? `<p class="gate-hint">${esc(g.hint)}</p>` : "") + `</div>`);
    root.style.cssText = `--ox:${g.orb_x}%;--oy:${g.orb_y}%;--os:${g.orb_size}px;--d:${g.duration}ms`;
    document.body.append(root); w.classList.add("pre"); prepReveal();
    const orb = $(".gate-orb", root);
    orb.addEventListener("click", () => {
      if (root.classList.contains("go")) return;
      if (g.once !== "always") try { sessionStorage.setItem("gate_ok", "1"); } catch (e) {}
      if (C.music.autoplay_after_gate && audio) audio.play().catch(() => {});
      const r = orb.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, 18);
      root.classList.add("go"); html.classList.remove("gate-on"); w.classList.remove("pre");
      setTimeout(runReveal, g.duration * 0.55);
      setTimeout(() => root.remove(), g.duration + 900);
    }, { once: true });
  }

  /* ---------- Hiệu ứng click: lông vũ bung ra rồi rơi nhẹ (hoặc "ring" = vòng sóng cũ, "none" = tắt) ---------- */
  function clickFx() {
    const mode = C.effects.ripple === false ? "none" : C.effects.click;
    if (mode === "none" || still) return;
    if (mode === "ring") {
      document.addEventListener("pointerdown", (e) => { const r = el("span", "rip"); r.style.left = e.clientX + "px"; r.style.top = e.clientY + "px"; document.body.append(r); r.addEventListener("animationend", () => r.remove()); }, { passive: true });
      return;
    }
    const srcs = Array.from({ length: 7 }, (_, i) => `/assets/fx/feather-${i + 1}.webp`); srcs.forEach((s) => { new Image().src = s; });
    let live = 0;
    document.addEventListener("pointerdown", (e) => {
      const n = Math.max(3, Math.min(16, +C.effects.click_count || 9)), base = mobile() ? 30 : 42;
      for (let i = 0; i < n && live < 80; i++) {
        const f = new Image(); f.src = srcs[(Math.random() * srcs.length) | 0]; f.className = "ds-ft"; f.alt = ""; f.draggable = false;
        f.style.cssText = `width:${Math.round(base * (0.7 + Math.random() * 0.7))}px;left:${e.clientX}px;top:${e.clientY}px`; document.body.append(f); live++;
        const ang = Math.random() * 6.283, dist = 45 + Math.random() * 95, dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist - 20;
        const fall = 70 + Math.random() * 130, sway = (Math.random() - 0.5) * 70, r0 = (Math.random() - 0.5) * 120, r1 = r0 + (Math.random() - 0.5) * 220, r2 = r1 + (Math.random() - 0.5) * 160;
        const at = (x, y, r, s, o, t) => ({ offset: t, transform: `translate(-50%,-50%) translate(${x}px,${y}px) rotate(${r}deg) scale(${s})`, opacity: o });
        f.animate([at(0, 0, r0, 0.3, 0, 0), at(dx * 0.6, dy * 0.6, (r0 + r1) / 2, 1, 1, 0.14), at(dx, dy, r1, 1, 1, 0.45), at(dx * 1.1 + sway, dy + fall, r2, 0.95, 0, 1)], { duration: 1500 + Math.random() * 900, easing: "cubic-bezier(.22,.6,.3,1)" }).onfinish = () => { f.remove(); live--; };
      }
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
    let running = false;
    const frame = () => {
      if (off) { running = false; return; } ctx.clearRect(0, 0, W, H);
      ps.forEach((p, i) => {
        p.y -= p.v; p.ph += 0.02; p.x += Math.sin(p.ph) * 0.4 * dpr; if (p.y < -40) ps[i] = mk(false);
        ctx.globalAlpha = 0.45 + 0.3 * Math.sin(p.ph * 2);
        if (p.star) { const s = p.r * 0.8; ctx.fillStyle = "#fff"; ctx.strokeStyle = C.colors.aqua; ctx.lineWidth = dpr; ctx.beginPath(); ctx.moveTo(p.x, p.y - s); ctx.quadraticCurveTo(p.x, p.y, p.x + s, p.y); ctx.quadraticCurveTo(p.x, p.y, p.x, p.y + s); ctx.quadraticCurveTo(p.x, p.y, p.x - s, p.y); ctx.quadraticCurveTo(p.x, p.y, p.x, p.y - s); ctx.fill(); ctx.stroke(); }
        else { ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.fillStyle = "rgba(127,233,242,.18)"; ctx.lineWidth = 1.5 * dpr; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.28); ctx.fill(); ctx.stroke(); }
      });
      requestAnimationFrame(frame);
    };
    const start = () => { if (!running) { running = true; frame(); } };
    document.addEventListener("visibilitychange", () => { off = document.hidden; if (!off) start(); });
    start();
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
      `<div class="pl-row"><div class="pl-disc"></div><div class="pl-meta"><b>${esc(m.title || "Nhạc nền")}</b><span>${esc(m.artist)}</span></div><span class="pl-eq"><i></i><i></i><i></i></span><button type="button" class="pl-btn" aria-label="Phát / tạm dừng">▶</button></div>` +
      `<div class="pl-more"><div><div class="pl-in"><input class="pl-seek" type="range" min="0" max="1000" value="0" aria-label="Tua"><div class="pl-time"><span class="pl-cur">0:00</span><span class="pl-dur">--:--</span></div><label class="pl-vol">🔊<input class="pl-v" type="range" min="0" max="100" value="${Math.round(audio.volume * 100)}" aria-label="Âm lượng"></label></div></div></div>`);
    document.body.append(box);
    const q = (s) => $(s, box), btn = q(".pl-btn"), seek = q(".pl-seek"), fmt = (s) => (isFinite(s) ? Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0") : "--:--");
    btn.addEventListener("click", (e) => { e.stopPropagation(); audio.paused ? audio.play().catch(() => {}) : audio.pause(); });
    q(".pl-row").addEventListener("click", () => { audio.preload = "metadata"; box.classList.toggle("open"); });
    audio.addEventListener("play", () => { btn.textContent = "❚❚"; box.classList.add("playing"); });
    audio.addEventListener("pause", () => { btn.textContent = "▶"; box.classList.remove("playing"); });
    audio.addEventListener("timeupdate", () => { if (!seek.matches(":active")) seek.value = audio.duration ? (audio.currentTime / audio.duration) * 1000 : 0; q(".pl-cur").textContent = fmt(audio.currentTime); q(".pl-dur").textContent = fmt(audio.duration); });
    seek.addEventListener("input", () => { if (audio.duration) audio.currentTime = (seek.value / 1000) * audio.duration; });
    q(".pl-v").addEventListener("input", (e) => { audio.volume = e.target.value / 100; });
  }

  /* ---------- Thẻ hồ sơ nhỏ (góc trái) — bấm để xòe menu ---------- */
  function profileCard() {
    const av = $("[data-avatar]"), card = el("div", "ds-me hint",
      `<span class="me-av"><img alt="" draggable="false"><i class="me-dot"></i></span><span class="me-txt"><b class="me-name"></b><span class="me-st"><i></i><em></em></span></span>`);
    card.setAttribute("role", "button"); card.tabIndex = 0; card.setAttribute("aria-expanded", "false"); card.setAttribute("aria-label", "Mở menu");
    document.body.append(card);
    const sync = () => {
      const img = $(".me-av img", card), src = av && (av.currentSrc || av.src); if (src && img.getAttribute("src") !== src) img.src = src;
      $(".me-name", card).textContent = (($(".display-name") || {}).textContent || "").trim();
      $(".me-st em", card).textContent = C.profile.status_text;
      const dot = $("[data-status-dot]"), col = dot && getComputedStyle(dot).getPropertyValue("--dot").trim(); if (col) card.style.setProperty("--dot", col);
    };
    sync(); setTimeout(sync, 800); setTimeout(sync, 2200);
    return card;
  }

  /* ---------- Menu xòe 2 vòng: trong = danh mục (site-ui.toml), ngoài = kênh (channel/data.json) ---------- */
  function radial(card) {
    const root = el("div", "ds-rad"), arcs = svgEl("svg", "ds-arcs"), tip = el("div", "ds-tip");
    root.append(arcs); document.body.append(root, tip);
    let built = false, isOpen = false, items = [], tipT = 0;

    const showTip = (txt, x, y) => { tip.textContent = txt; tip.style.left = x + "px"; tip.style.top = y + "px"; tip.classList.add("on"); };
    root.addEventListener("pointermove", (e) => { const t = e.target.closest("[data-tip]"); if (t && e.pointerType !== "touch") showTip(t.dataset.tip, e.clientX + 14, e.clientY - 40); else if (e.pointerType !== "touch") tip.classList.remove("on"); });
    root.addEventListener("pointerleave", () => tip.classList.remove("on"));
    root.addEventListener("pointerdown", (e) => { const t = e.target.closest("[data-tip]"); if (t && e.pointerType === "touch") { const r = t.getBoundingClientRect(); showTip(t.dataset.tip, Math.min(r.right + 4, innerWidth - 120), r.top - 34); clearTimeout(tipT); tipT = setTimeout(() => tip.classList.remove("on"), 1100); } });

    async function build() {
      built = true;
      const inner = Object.values(C.menu || {}).filter((m) => m && typeof m === "object" && m.href);
      inner.forEach((m) => { const a = el("a", "ds-ri in", (m.img ? `<img src="${esc(m.img)}" alt="" draggable="false">` : `<span class="lt">${esc(String(m.label || "?").trim().charAt(0))}</span>`)); a.href = m.href; a.dataset.tip = m.label || ""; a.setAttribute("aria-label", m.label || ""); items.push({ a, ring: 0 }); });
      if (C.channels.enabled) {
        try {
          const d = window.siteJSON ? await window.siteJSON(C.channels.source) : await (await fetch(C.channels.source)).json(), icons = window.MEDIA_ICONS || {};
          ((d && d.links) || []).filter((l) => l.visible !== false && l.url && icons[l.icon || l.id]).forEach((l) => {
            const label = String(l.label || "").replace(/[\p{Extended_Pictographic}\p{Regional_Indicator}\uFE0F\u200D]/gu, "").trim(), a = el("a", "ds-ri out", `<span class="ico">${icons[l.icon || l.id].svg}</span><small>${esc(label)}</small>`);
            a.href = l.url; if (!/^mailto:/i.test(l.url)) { a.target = "_blank"; a.rel = "noopener noreferrer"; } a.dataset.tip = label; items.push({ a, ring: 1 });
          });
        } catch (e) { /* không có kênh thì chỉ hiện vòng trong */ }
      }
      items.forEach((it) => root.append(it.a));
    }

    function layout() {
      const r = $(".me-av", card).getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, m = mobile(), size = m ? 42 : 54;
      root.style.left = cx + "px"; root.style.top = cy + "px"; root.style.setProperty("--s", size + "px");
      const a0 = m ? 20 : 26, a1 = 88; arcs.innerHTML = ""; let R = 0, k = 0;
      [0, 1].forEach((ri) => {
        const ring = items.filter((i) => i.ring === ri), n = ring.length; if (!n) return;
        const step = n > 1 ? ((a1 - a0) / (n - 1)) * Math.PI / 180 : 1, need = n > 1 ? Math.ceil((size + (ri ? 30 : 16)) / (2 * Math.sin(step / 2))) : 0;
        R = Math.max(ri ? R + (m ? 78 : 100) : (m ? 118 : 170), need);
        const pt = (deg) => [R * Math.cos(deg * Math.PI / 180), R * Math.sin(deg * Math.PI / 180)], [x0, y0] = pt(a0), [x1, y1] = pt(a1), p = svgEl("path");
        p.setAttribute("d", `M${x0} ${y0} A${R} ${R} 0 0 1 ${x1} ${y1}`); p.setAttribute("pathLength", "1"); arcs.append(p);
        ring.forEach((it, i) => { const deg = n > 1 ? a0 + ((a1 - a0) * i) / (n - 1) : (a0 + a1) / 2, [x, y] = pt(deg); it.a.style.cssText = `--x:${Math.round(x)}px;--y:${Math.round(y)}px;--k:${k++}`; });
      });
    }

    async function toggle(on) {
      on = on === undefined ? !isOpen : on; if (on === isOpen) return;
      if (on && !built) await build(); if (on) layout();
      isOpen = on; root.classList.toggle("open", on); card.classList.toggle("open", on); card.classList.remove("hint"); card.setAttribute("aria-expanded", on);
      if (on) { const r = $(".me-av", card).getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, 14); } else tip.classList.remove("on");
    }
    card.addEventListener("click", () => toggle());
    card.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") toggle(false); });
    document.addEventListener("pointerdown", (e) => { if (isOpen && !e.target.closest(".ds-rad,.ds-me")) toggle(false); });
    addEventListener("resize", () => { if (isOpen) layout(); });
  }

  async function boot() {
    await loadConfig();
    clickFx();
    if (!isHome) { particles(C.effects.particles_inner); return; }
    const w = wall(); player(); clock(); particles(C.effects.particles);
    const card = profileCard(); radial(card); html.classList.add("ds-ready");
    const g = C.gate, always = g.once === "always";
    try { if (always) localStorage.setItem("ds_gate_always", "1"); else localStorage.removeItem("ds_gate_always"); } catch (e) {}
    const force = /[?&]gate(=|&|$)/.test(location.search), want = force || (g.enabled && g.once !== "never");
    const show = want && (html.classList.contains("gate-on") || ((always || force) && html.hasAttribute("data-human")));
    if (show) { html.classList.add("gate-on"); gate(w); }
    else { html.classList.remove("gate-on"); prepReveal(); runReveal(); }
  }
  boot();
})();
