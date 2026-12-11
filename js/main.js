/* =========================================================
   RedLine website: shared script (site-home)

   Loaded on every page after js/config.js (and js/hud.js on Home). It runs once, sets
   window.__redline (the head script shows plain content if this never runs), and only
   touches what the page has:
   - every page: nav (hide on scroll, mobile menu, indicator), reveals, release facts from
     config.js ([data-release], [data-release-href]), [data-copy], OS-aware download buttons,
     the progress bar's fallback, the year, the ?thanks=1 toast
   - Home: the hero's light and pointer depth, the HUD demo (hero, Modes with its menu-bar
     menu, the gauge, the bento), donations
   Pages use window.RedLineSite = { reveal, copy, release }.
   Only transform and opacity animate; nothing runs while idle (off screen, a hidden tab,
   or 60 s without input on Home).
   ========================================================= */
(() => {
  "use strict";
  window.__redline = true;

  const root = document.documentElement;
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));
  const media = (q) => (window.matchMedia ? matchMedia(q) : { matches: false });
  const onChange = (m, fn) => { if (m.addEventListener) m.addEventListener("change", fn); };
  const reduceMQ = media("(prefers-reduced-motion: reduce)");
  let reduce = reduceMQ.matches;
  onChange(reduceMQ, (e) => { reduce = e.matches; });
  const lite = () => root.classList.contains("lite");
  const finePointer = media("(hover: hover) and (pointer: fine)").matches;
  const EASE = "cubic-bezier(.22, 1, .36, 1)", EASE_OUT = "cubic-bezier(.16, 1, .3, 1)";   // the two easings (tokens.css)
  const CONFIG = window.REDLINE_CONFIG || {};
  const RELEASE = CONFIG.release || {};
  const IO = "IntersectionObserver" in window;
  const GLYPH = '<svg viewBox="14 32 68 34" aria-hidden="true"><path d="M14 66 A34 34 0 0 1 82 66 Z" fill="#fafafa"/><line x1="48" y1="66" x2="74" y2="42" stroke="#0b0b0c" stroke-width="5" stroke-linecap="round"/></svg>';

  /* ---------- A polite live region for "Copied" and the like ---------- */
  let liveRegion = null;
  function announce(text) {
    if (!liveRegion) {
      liveRegion = document.createElement("div");
      liveRegion.className = "sr-only";
      liveRegion.setAttribute("aria-live", "polite");
      document.body.appendChild(liveRegion);
    }
    liveRegion.textContent = "";
    setTimeout(() => { liveRegion.textContent = text; }, 60);
  }

  /* =========================================================
     1. Release facts from config.js
        data-release="mac.version"  2.0.0       mac.versionShort  2.0
                     mac.date       11 December 2026 (from 2026-12-11)
                     mac.size       3.6 MB (decimal, as Finder shows it)
                     anything else  the value as written (mac.sha256, mac.requires, mac.build,
                                    mac.tag, windows.label…)
        data-release-href="mac.url" (mac.notes, mac.checksums, all): https values only.
        The page's own text is the fallback; it's replaced only when the value differs.
     ========================================================= */
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const pick = (obj, path) => String(path).split(".").reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), obj);
  function releaseValue(path) {
    const [platform, key] = String(path).split(".");
    const r = RELEASE[platform] || {};
    if (key === "versionShort") {
      const m = String(r.version || "").match(/^(\d+)\.(\d+)(?:\.(\d+))?/);
      return m ? (m[3] && m[3] !== "0" ? `${m[1]}.${m[2]}.${m[3]}` : `${m[1]}.${m[2]}`) : null;
    }
    if (key === "date") {
      const m = String(r.date || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
      return m && +m[2] >= 1 && +m[2] <= 12 ? `${+m[3]} ${MONTHS[+m[2] - 1]} ${m[1]}` : null;
    }
    if (key === "size") return typeof r.size === "number" && r.size > 0 ? `${(r.size / 1e6).toFixed(1)} MB` : null;
    const v = pick(RELEASE, path);
    return v === undefined || v === null || typeof v === "object" ? null : String(v);
  }
  function fillRelease(scope = document) {
    $$("[data-release]", scope).forEach((n) => {
      const v = releaseValue(n.getAttribute("data-release"));
      if (v && n.textContent !== v) n.textContent = v;
    });
    $$("[data-release-href]", scope).forEach((a) => {
      const v = pick(RELEASE, a.getAttribute("data-release-href"));
      if (typeof v === "string" && /^https:\/\/\S+$/.test(v) && a.getAttribute("href") !== v) a.setAttribute("href", v);
    });
  }
  fillRelease();

  /* ---------- 2. Which computer: html[data-os], and the download buttons ----------
     Only a Mac gets the disk image; everyone else goes to the download page. */
  const OS = (() => {
    const ua = navigator.userAgent || "";
    const data = navigator.userAgentData;
    const platform = (data && data.platform) || navigator.platform || "";
    if ((data && data.mobile) || /iPhone|iPad|iPod|Android/i.test(ua)) return "mobile";
    if (/Mac/i.test(platform) || /Macintosh/i.test(ua)) return navigator.maxTouchPoints > 1 ? "mobile" : "mac";   // an iPad says Macintosh
    if (/Win/i.test(platform) || /Windows/i.test(ua)) return "windows";
    return "other";
  })();
  root.dataset.os = OS;
  if (OS !== "mac") {
    $$("[data-os-download]").forEach((a) => {
      const href = a.getAttribute("data-os-alt-href"), label = a.getAttribute("data-os-alt-label");
      if (href) a.setAttribute("href", href);
      if (label) a.textContent = label;
    });
  }
  const year = $("#year");
  if (year) year.textContent = String(new Date().getFullYear());

  /* =========================================================
     3. Navigation: hides when scrolling down, comes back when scrolling up
     ========================================================= */
  const nav = $("#nav");
  const toggle = $("#nav-toggle");
  const menu = $("#menu");
  const progress = $(".progress");
  const progressByScript = !!progress && !(window.CSS && CSS.supports && CSS.supports("animation-timeline: scroll()"));
  let menuOpen = false, navLock = 0, lastY = Math.max(0, window.scrollY), scrollQueued = false;

  function onScrollFrame() {
    scrollQueued = false;
    const y = Math.max(0, window.scrollY);
    if (nav) {
      nav.classList.toggle("scrolled", y > 8);
      if (!menuOpen && Date.now() > navLock && !nav.contains(document.activeElement)) {
        if (y > lastY + 6 && y > 160) nav.classList.add("hide");
        else if (y < lastY - 6 || y <= 160) nav.classList.remove("hide");
      }
    }
    if (progressByScript) {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      progress.style.transform = `scaleX(${max > 0 ? Math.min(1, y / max).toFixed(4) : 0})`;
    }
    lastY = y;
  }
  addEventListener("scroll", () => { if (!scrollQueued) { scrollQueued = true; requestAnimationFrame(onScrollFrame); } }, { passive: true });
  onScrollFrame();
  if (nav) nav.addEventListener("focusin", () => nav.classList.remove("hide"));

  // A link to a place on this page keeps the nav in view while the page scrolls there
  document.addEventListener("click", (e) => {
    const a = e.target.closest && e.target.closest("a[href*='#']");
    if (!a || !nav) return;
    let url;
    try { url = new URL(a.href, location.href); } catch (err) { return; }
    if (url.pathname === location.pathname && url.hash) { navLock = Date.now() + 1200; nav.classList.remove("hide"); }
  });

  /* ---------- The mobile menu: focus moves in, Tab stays inside, Esc closes ---------- */
  const outside = () => [$("#main"), $(".footer"), $(".skip-link"), $(".nav-brand"), ...$$(".nav-actions > :not(.nav-toggle)")].filter(Boolean);
  function setMenu(open, refocus = true) {
    if (!menu || !toggle || open === menuOpen) return;
    menuOpen = open;
    root.classList.toggle("menu-open", open);
    menu.classList.toggle("open", open);
    menu.toggleAttribute("inert", !open);
    menu.setAttribute("aria-hidden", String(!open));
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    outside().forEach((n) => n.toggleAttribute("inert", open));
    document.body.style.overflow = open ? "hidden" : "";
    if (open) {
      nav.classList.remove("hide");
      const first = $("a", menu);
      if (first) first.focus({ preventScroll: true });
    } else if (refocus) toggle.focus({ preventScroll: true });
  }
  if (toggle && menu) {
    toggle.addEventListener("click", () => setMenu(!menuOpen));
    menu.addEventListener("click", (e) => { if (e.target.closest("a")) setMenu(false, false); });
    document.addEventListener("keydown", (e) => {
      if (!menuOpen) return;
      if (e.key === "Escape") { e.preventDefault(); setMenu(false); return; }
      if (e.key !== "Tab") return;
      const ring = [toggle, ...$$("a[href], button", menu)];
      const i = ring.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); ring[ring.length - 1].focus(); }
      else if (!e.shiftKey && (i === ring.length - 1 || i < 0)) { e.preventDefault(); ring[0].focus(); }
    });
    onChange(media("(min-width: 981px)"), (e) => { if (e.matches) setMenu(false, false); });
  }

  /* ---------- The indicator under the nav links ----------
     Placed under the current page's link without animation; on hover or focus it glides
     to that link and back on leave. On Home (no current link) it fades in on hover only. */
  const ind = $(".nav-ind");
  const navLinks = $$(".nav-links a");
  const navBox = $(".nav-links");
  const current = navLinks.find((a) => a.hasAttribute("aria-current"));
  let indOn = false;
  function placeInd(a, glide) {
    if (!ind) return;
    if (!a || !a.offsetWidth) { ind.style.opacity = "0"; indOn = false; return; }
    const t = `translate3d(${a.offsetLeft + 14}px, 0, 0) scaleX(${((a.offsetWidth - 28) / 100).toFixed(3)})`;
    if (glide && indOn) ind.style.transform = t;
    else {
      ind.style.transition = "opacity var(--rl-duration-fade-in) var(--rl-ease-standard)";
      ind.style.transform = t;
      void ind.offsetWidth;
      ind.style.transition = "";
    }
    ind.style.opacity = "1";
    indOn = true;
  }
  const indRest = () => { if (current) placeInd(current, true); else if (ind) { ind.style.opacity = "0"; indOn = false; } };
  if (ind && navBox) {
    navLinks.forEach((a) => {
      const go = () => placeInd(a, true);
      a.addEventListener("pointerenter", go);
      a.addEventListener("focus", go);
    });
    navBox.addEventListener("pointerleave", indRest);
    navBox.addEventListener("focusout", (e) => { if (!navBox.contains(e.relatedTarget)) indRest(); });
    if (current) {
      placeInd(current, false);
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => placeInd(current, false));
    }
  }

  /* =========================================================
     4. Reveals: [data-reveal] gets .in when 12% of it shows. Elements that come into view
        together rise one after another (60 ms apart, at most 6 steps).
     ========================================================= */
  let revealIO = null;
  function reveal(scope = document) {
    const items = $$("[data-reveal]:not(.in)", scope);
    if (!root.classList.contains("js") || !IO) { items.forEach((n) => n.classList.add("in")); return; }
    revealIO = revealIO || new IntersectionObserver((entries) => {
      let i = 0;
      entries.filter((en) => en.isIntersecting).forEach((en) => {
        en.target.style.setProperty("--i", String(Math.min(i++, 6)));
        en.target.classList.add("in");
        revealIO.unobserve(en.target);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -8% 0px" });
    items.forEach((n) => revealIO.observe(n));
  }
  reveal();

  /* ---------- 5. Copy buttons: data-copy="#id" | "url" | "release:mac.sha256" | text ---------- */
  async function copy(text, button) {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; }
    catch (err) {
      try {
        const t = document.createElement("textarea");
        t.value = text; t.setAttribute("readonly", ""); t.style.cssText = "position:fixed;top:0;left:0;opacity:0";
        document.body.appendChild(t); t.select(); ok = document.execCommand("copy"); t.remove();
      } catch (err2) { ok = false; }
    }
    if (button) {
      const label = $("[data-copy-label]", button) || button;
      if (!button.dataset.copyRest) button.dataset.copyRest = label.textContent;
      label.textContent = ok ? "Copied" : "Couldn't copy";
      clearTimeout(button._copyTimer);
      button._copyTimer = setTimeout(() => { label.textContent = button.dataset.copyRest; }, 1600);
    }
    announce(ok ? "Copied" : "Couldn't copy");
    return ok;
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("[data-copy]");
    if (!b) return;
    const v = b.getAttribute("data-copy") || "";
    let text = v;
    if (v.charAt(0) === "#") { const n = document.getElementById(v.slice(1)); text = n ? n.textContent.trim() : ""; }
    else if (v === "url") text = location.origin + location.pathname;
    else if (v.indexOf("release:") === 0) text = releaseValue(v.slice(8)) || "";
    if (text) { e.preventDefault(); copy(text, b); }
  });

  /* ---------- 6. After a donation: ?thanks=1 ---------- */
  (function thankYou() {
    let q;
    try { q = new URLSearchParams(location.search); } catch (err) { return; }
    if (q.get("thanks") !== "1") return;
    q.delete("thanks");
    const rest = q.toString();
    history.replaceState(history.state, "", location.pathname + (rest ? `?${rest}` : "") + location.hash);
    const t = document.createElement("div");
    t.className = "toast";
    t.setAttribute("role", "status");
    t.innerHTML = `${GLYPH}<div class="toast-text"><strong>Thank you for supporting RedLine.</strong><span>Your donation keeps the needle moving.</span></div>` +
      '<button class="toast-x" type="button" aria-label="Close"><span></span><span></span></button>';
    document.body.appendChild(t);
    requestAnimationFrame(() => requestAnimationFrame(() => t.classList.add("show")));
    const close = () => { t.classList.remove("show"); setTimeout(() => t.remove(), 900); };
    $(".toast-x", t).addEventListener("click", close);
    setTimeout(close, 9000);
  })();

  /* =========================================================
     7. Home: the hero's light and pointer depth
     ========================================================= */
  const hero = $(".hero");
  // A visitor who has stopped (no pointer, key, touch or scroll for 60 s) sees everything
  // stop: the hero's light and the HUD demo pause, and the next input brings them back.
  // One timer at most, re-armed only by input, so nothing runs while idle.
  const IDLE_MS = 60000, idleSubs = [];
  let idle = false, lastInput = 0, idleTimer = 0;
  if (hero || window.RedLineHUD) {
    const now = () => (window.performance ? performance.now() : Date.now());
    const check = () => {
      const left = IDLE_MS - (now() - lastInput);
      if (left > 100) { idleTimer = setTimeout(check, left); return; }
      idleTimer = 0; idle = true; idleSubs.forEach((fn) => fn());
    };
    const wake = () => {
      lastInput = now();
      if (idle) { idle = false; idleSubs.forEach((fn) => fn()); }
      if (!idleTimer) idleTimer = setTimeout(check, IDLE_MS);
    };
    ["pointermove", "pointerdown", "keydown", "wheel", "touchstart", "scroll"].forEach((t) => addEventListener(t, wake, { capture: true, passive: true }));
    document.addEventListener("visibilitychange", () => { if (!document.hidden) wake(); });
    wake();
  }
  if (hero && IO && !lite()) {
    let seen = false;
    const sync = () => hero.classList.toggle("live", seen && !document.hidden && !idle);
    new IntersectionObserver(([en]) => { seen = en.isIntersecting; sync(); }).observe(hero);
    document.addEventListener("visibilitychange", sync);
    idleSubs.push(sync);
  }
  const heroStage = $("#hero-stage");
  if (heroStage && finePointer && !lite() && !reduce) {
    const layers = $$("[data-depth]", heroStage).map((n) => [n, parseFloat(n.getAttribute("data-depth")) || 0]);
    let px = 0, py = 0, frame = 0;
    const apply = () => {
      frame = 0;
      layers.forEach(([n, d]) => { n.style.transform = px || py ? `translate3d(${(px * d).toFixed(1)}px, ${(py * d).toFixed(1)}px, 0)` : ""; });
    };
    heroStage.addEventListener("pointermove", (e) => {
      const r = heroStage.getBoundingClientRect();
      px = (e.clientX - r.left) / r.width - 0.5;
      py = (e.clientY - r.top) / r.height - 0.5;
      if (!frame) frame = requestAnimationFrame(apply);
    }, { passive: true });
    heroStage.addEventListener("pointerleave", () => { px = py = 0; if (!frame) frame = requestAnimationFrame(apply); });
  }

  /* =========================================================
     8. Home: the HUD demo (js/hud.js). Every reading updates only the HUDs on screen.
     ========================================================= */
  const HUD = window.RedLineHUD;
  let onResizeHome = null;
  if (HUD && $("#modes-hud")) onResizeHome = homeHUD(HUD);
  // Web fonts arriving change the capsules' widths: fit them again
  if (onResizeHome && document.fonts) {
    document.fonts.addEventListener("loadingdone", () => onResizeHome());
    if (document.fonts.ready) document.fonts.ready.then(() => onResizeHome());
  }

  function homeHUD(H) {
    const { bind, update, bindings, measureGraphs, MODES, READINGS, DETAILED_READINGS, DETAILED_TITLES, LEGEND } = H;
    const shown = new Set();
    const seenIO = IO ? new IntersectionObserver((entries) => entries.forEach((en) => {
      if (en.isIntersecting) shown.add(en.target); else shown.delete(en.target);
    })) : null;
    const track = (n) => {
      if (!n) return;
      bind(n);
      update(n);
      if (seenIO) seenIO.observe(n); else shown.add(n);
    };

    const heroHud = $("#hero-hud"), heroPill = $("#hero-pill"), tilePill = $("#tile-pill");
    // A capsule wider than the box it sits in shrinks to fit (CSS zoom, set on render, resize and
    // once the web fonts are in). It never wraps (white-space in styles.css), so it's measured whole.
    const fitWidth = (holder) => {
      if (!holder || !holder.firstElementChild) return;
      holder.style.zoom = "";
      const room = holder.parentElement.clientWidth, need = holder.firstElementChild.getBoundingClientRect().width;
      if (room > 0 && need > room) holder.style.zoom = String(Math.floor((room / need) * 1000) / 1000);
    };
    if (heroHud) { heroHud.innerHTML = H.tplHero(); track(heroHud); }
    if (heroPill) { heroPill.innerHTML = H.tplPill(false); track(heroPill); fitWidth(heroPill); }
    if (tilePill) { tilePill.innerHTML = H.tplPill(false); track(tilePill); fitWidth(tilePill); }
    track($("#tile-mb"));
    track($("#gauge"));

    /* ---------- Modes: tabs, the HUD, its readings, and the two-way highlight ---------- */
    const tablist = $(".tabs"), tabs = $$('.tabs [role="tab"]'), panel = $("#modes-panel");
    const stage = $("#modes-stage"), hud = $("#modes-hud"), legend = $("#legend");
    const side = $("#modes-side"), head = $("#mode-head"), list = $("#readings");
    const menubar = $("#menubar"), mbItem = $("#mb-item");
    let mode = "balanced", hl = null, pinned = null, hudOn = true, switching = 0, offNote = null;

    const info = (id) => {
      const [title, tags, text] = (mode === "detailed" && DETAILED_READINGS[id]) || READINGS[id];
      return [mode === "detailed" && DETAILED_TITLES[id] ? DETAILED_TITLES[id] : title, tags, text];
    };
    function renderReadings() {
      const m = MODES[mode];
      head.innerHTML = `<div class="mh-top"><h3>${m.name}</h3><span class="count">${m.list.length} readings</span></div><p>${m.blurb}</p>`;
      list.innerHTML = m.list.map((id) => {
        const [t, tags, p] = info(id);
        const chips = tags.length ? `<span class="tags" aria-hidden="true">${tags.map((x) => `<span>${x}</span>`).join("")}</span>` : "";
        return `<li data-sec="${id}"><button class="r-btn" type="button" aria-pressed="false" aria-describedby="rd-${id}"><span>${t}</span>${chips}</button><p id="rd-${id}">${p}</p></li>`;
      }).join("");
      legend.innerHTML = hudOn ? m.legend.map((x) => LEGEND[x]).join("") : "";
    }

    /* FPS mode: the capsule shrinks to fit the stage (CSS zoom, set on render and resize, never
       animated); above phone size it may show larger, whichever reads bigger once it fits. */
    function fitPill(pill) {
      const cs = getComputedStyle(stage);
      const room = stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 8;
      hud.style.setProperty("--pill-fit", "1");
      const size = (large) => {
        hud.classList.toggle("pill-large", large);
        const scale = Math.min(1, room / pill.offsetWidth);
        return { large, scale, text: scale * parseFloat(getComputedStyle(pill).fontSize) };
      };
      const sizes = media("(min-width: 621px)").matches ? [size(true), size(false)] : [size(false)];
      const best = sizes.reduce((a, b) => (b.text > a.text ? b : a));
      hud.classList.toggle("pill-large", best.large);
      hud.style.setProperty("--pill-fit", best.scale.toFixed(3));
    }
    function placeCallouts() {
      const pill = $(".hud-pill", hud);
      if (!pill) return;
      fitPill(pill);
      let box = $(".callouts", hud);
      if (!box) { box = document.createElement("div"); box.className = "callouts"; hud.appendChild(box); }
      box.style.top = `${pill.offsetTop + pill.offsetHeight}px`;
      box.innerHTML = $$(".pp", pill).map((p, i) => {
        const x = p.offsetLeft + p.offsetWidth / 2;
        return `<div class="callout d${i % 2 ? 2 : 1}" data-sec="${p.dataset.sec}" style="left:${x.toFixed(1)}px"><i></i><span>${READINGS[p.dataset.sec][0]}</span></div>`;
      }).join("");
    }
    /* Detailed: in two columns when the stage has room, as the app splits it when it's taller
       than the screen (hud.js cuts the sections like HUDLayout), scaled down to fit if needed */
    const room = () => { const cs = getComputedStyle(stage); return stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); };
    const colsFit = () => mode === "detailed" && room() >= 560;
    let detailedGroups = null;
    function fitCols() {
      hud.style.setProperty("--pill-fit", "1");
      hud.style.setProperty("--pill-fit", Math.min(1, room() / hud.firstElementChild.offsetWidth).toFixed(3));
    }
    function renderHud() {
      let html = MODES[mode].tpl(), cols = false;
      hud.classList.remove("is-pill", "is-cols");
      if (colsFit()) {
        if (!detailedGroups) {
          hud.innerHTML = html;                                  // measured once, as a vertical card
          detailedGroups = H.horizontalGroups("detailed", H.sectionHeights(hud), H.layoutWidth(2));
        }
        if (detailedGroups.length > 1) { html = H.tplDetailed({ groups: detailedGroups }); cols = true; }
      }
      hud.innerHTML = html;
      hud.classList.toggle("is-pill", mode === "fps");
      hud.classList.toggle("is-cols", cols);
      stage.classList.toggle("pill-mode", mode === "fps");
      bind(hud);
      update(hud);
      if (mode === "fps") placeCallouts();
      else if (cols) fitCols();
      renderReadings();
    }

    function setHighlight(id) {
      if (hl === id) return;
      hl = id;
      hud.classList.toggle("has-hl", !!id);
      $$("[data-sec]", hud).forEach((s) => s.classList.toggle("hl", s.dataset.sec === id));
      list.classList.toggle("has-hl", !!id);
      $$("li", list).forEach((li) => li.classList.toggle("active", li.dataset.sec === id));
    }
    function pin(id) {
      pinned = id;
      $$(".r-btn", list).forEach((b) => b.setAttribute("aria-pressed", String(b.parentNode.dataset.sec === id)));
      setHighlight(id);
    }
    const rest = () => setHighlight(pinned);
    hud.addEventListener("pointerover", (e) => {
      const s = e.target.closest("[data-sec]");
      if (s && e.pointerType === "mouse") setHighlight(s.dataset.sec);
    });
    hud.addEventListener("pointerleave", rest);
    hud.addEventListener("click", (e) => {
      const s = e.target.closest("[data-sec]");
      if (s) pin(pinned === s.dataset.sec ? null : s.dataset.sec);
    });
    list.addEventListener("pointerover", (e) => {
      const li = e.target.closest("li");
      if (li && e.pointerType === "mouse") setHighlight(li.dataset.sec);
    });
    list.addEventListener("pointerleave", rest);
    list.addEventListener("click", (e) => {
      const li = e.target.closest("li");
      if (li) pin(pinned === li.dataset.sec ? null : li.dataset.sec);
    });
    list.addEventListener("focusin", (e) => { const li = e.target.closest("li"); if (li) setHighlight(li.dataset.sec); });
    list.addEventListener("focusout", (e) => { if (!list.contains(e.relatedTarget)) rest(); });

    async function setMode(next) {
      const token = ++switching;
      mode = next;
      pinned = null;
      setHighlight(null);
      const animate = !lite() && !reduce && typeof hud.animate === "function";
      if (animate) {
        await Promise.all([
          hud.animate([{ opacity: 1 }, { opacity: 0, transform: "translate3d(0, 10px, 0) scale(.985)" }], { duration: 160, easing: EASE, fill: "forwards" }).finished,
          side.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: EASE, fill: "forwards" }).finished
        ]).catch(() => {});
        if (token !== switching) return;
      }
      renderHud();
      if (animate) {
        hud.getAnimations().forEach((a) => a.cancel());
        side.getAnimations().forEach((a) => a.cancel());
        hud.animate([{ opacity: 0, transform: "translate3d(0, -6px, 0) scale(.99)" }, { opacity: 1, transform: "none" }], { duration: 520, easing: EASE_OUT });
        side.animate([{ opacity: 0, transform: "translate3d(0, 10px, 0)" }, { opacity: 1, transform: "none" }], { duration: 520, easing: EASE_OUT });
      }
    }
    function selectTab(next, focus) {
      const i = tabs.findIndex((t) => t.dataset.mode === next);
      if (i < 0) return;
      if (focus) tabs[i].focus();
      if (next === mode) return;
      tabs.forEach((t, j) => { t.setAttribute("aria-selected", String(j === i)); t.tabIndex = j === i ? 0 : -1; });
      tablist.style.setProperty("--tab-i", String(i));
      panel.setAttribute("aria-labelledby", tabs[i].id);
      syncMenu(next);
      setMode(next);
    }
    tabs.forEach((t) => t.addEventListener("click", () => selectTab(t.dataset.mode)));
    tablist.addEventListener("keydown", (e) => {
      const i = tabs.indexOf(document.activeElement);
      if (i < 0) return;
      const j = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 }[e.key];
      if (j === undefined) return;
      e.preventDefault();
      selectTab(tabs[j].dataset.mode, true);
    });

    /* ---------- RedLine's menu-bar menu, in the app's order (RedLineApp.swift) ---------- */
    const ROWS = [
      ["Open RedLine", "⌘O"], "-", ["Show HUD", "⇧⌘H", "hud"], "-",
      ["FPS", "⌘1", "fps"], ["Balanced", "⌘2", "balanced"], ["Detailed", "⌘3", "detailed"], "-",
      ["Layout · Vertical", "", "", "sub"], ["Show In · Every App", "", "", "sub"], ["Position · Top Right", "", "", "sub"], ["Size · 100%", "", "", "sub"], "-",
      ["Fans · Automatic", "", "", "sub"], "-", ["M5 Pro · 24 GB", "", "", "dim"], "-",
      ["Check for Updates…"], ["Quit RedLine", "⌘Q"]
    ];
    const mbMenu = document.createElement("div");
    mbMenu.className = "mb-menu";
    mbMenu.id = "mb-menu";
    mbMenu.hidden = true;
    mbMenu.innerHTML = ROWS.map((r) => {
      if (r === "-") return "<hr>";
      const [label, keys, act, kind] = r;
      const kbd = keys ? `<kbd>${keys}</kbd>` : "";
      if (act === "hud") return `<button class="mm-row" type="button" data-mm="hud" aria-pressed="true">${label}${kbd}</button>`;
      if (act) return `<button class="mm-row" type="button" data-mm-mode="${act}" aria-pressed="${act === mode}">${label}${kbd}</button>`;
      return `<div class="mm-row${kind ? ` ${kind}` : ""}">${label}${kbd}</div>`;
    }).join("");
    menubar.appendChild(mbMenu);
    mbItem.setAttribute("aria-expanded", "false");
    mbItem.setAttribute("aria-controls", "mb-menu");
    mbItem.disabled = false; // off in the HTML, so it never shows as a dead button without scripts
    track(menubar);

    function syncMenu(m) { $$("[data-mm-mode]", mbMenu).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mmMode === m))); }
    function openMenu(open, refocus) {
      if (open === !mbMenu.hidden) return;
      mbMenu.hidden = !open;
      mbItem.setAttribute("aria-expanded", String(open));
      if (open) { const b = $("button", mbMenu); if (b) b.focus({ preventScroll: true }); }
      else if (refocus) mbItem.focus({ preventScroll: true });
    }
    mbItem.addEventListener("click", () => openMenu(mbMenu.hidden, false));
    mbMenu.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.mm === "hud") {
        hudOn = !hudOn;
        b.setAttribute("aria-pressed", String(hudOn));
        hud.classList.toggle("is-off", !hudOn);
        legend.innerHTML = hudOn ? MODES[mode].legend.map((x) => LEGEND[x]).join("") : "";
        if (!hudOn && !offNote) {
          offNote = document.createElement("p");
          offNote.className = "hud-off-note";
          offNote.textContent = "HUD hidden. Choose Show HUD in the menu to bring it back.";
          stage.appendChild(offNote);
        }
        if (offNote) offNote.hidden = hudOn;
      } else if (b.dataset.mmMode) {
        selectTab(b.dataset.mmMode);
      }
      openMenu(false, true);
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !mbMenu.hidden) { e.preventDefault(); openMenu(false, true); } });
    document.addEventListener("pointerdown", (e) => { if (!mbMenu.hidden && !menubar.contains(e.target)) openMenu(false, false); });
    menubar.addEventListener("focusout", (e) => { if (!mbMenu.hidden && e.relatedTarget && !menubar.contains(e.relatedTarget)) openMenu(false, false); });

    renderHud();
    track(hud);

    // One simulated reading every hud.js tick (2 s with Reduce Motion), only while a HUD shows
    H.startDemo(() => { shown.forEach((n) => { if (n !== hud || hudOn) update(n); }); });
    if (H.setIdle) { idleSubs.push(() => H.setIdle(idle)); H.setIdle(idle); }

    return () => {
      fitWidth(heroPill);
      fitWidth(tilePill);
      if (mode === "fps") placeCallouts();
      else if (mode === "detailed") { if (colsFit() !== hud.classList.contains("is-cols")) renderHud(); else if (colsFit()) fitCols(); }
      [hud, heroHud].forEach((n) => { const b = n && bindings.get(n); if (b) measureGraphs(b); });
    };
  }

  /* =========================================================
     9. Donations. Off (the card says donations open soon) until config.js names a provider
        with a link that can take money. Stripe TEST links never count. The money never
        touches this site: the button opens the provider's own checkout.
     ========================================================= */
  (function donations() {
    const card = $("#donate"), msg = $("#donate-msg");
    if (!card || !msg) return;
    const D = CONFIG.donations || {};
    const provider = String(D.provider || "").toLowerCase();
    const CURRENCY = /^[A-Za-z]{3}$/.test(String(D.currency || "")) ? String(D.currency).toUpperCase() : "EUR";
    const MIN = 1, MAX = 10000;
    const money = (n) => {
      try { return new Intl.NumberFormat("en", { style: "currency", currency: CURRENCY, maximumFractionDigits: 0 }).format(n); }
      catch (err) { return `${n} ${CURRENCY}`; }
    };
    const isLink = (u) => typeof u === "string" && /^https:\/\/\S+$/.test(u.trim()) && !/\/test_/i.test(u);
    const handle = (s) => String(s || "").trim().replace(/^@/, "").replace(/^https?:\/\/[^/]+\//i, "").replace(/^paypalme\//i, "").split(/[/?#]/)[0];
    const checkout = (amount, custom) => {
      if (provider === "stripe") {
        const links = D.stripe || {};
        if (!custom && isLink(links[amount])) return { url: links[amount].trim(), note: "Opening secure checkout…" };
        if (isLink(links.other)) return { url: links.other.trim(), note: `Opening secure checkout. Enter ${money(amount)} there.` };
        return null;
      }
      if (provider === "paypal" && handle(D.paypal)) return { url: `https://paypal.me/${encodeURIComponent(handle(D.paypal))}/${amount}${CURRENCY}`, note: "Opening PayPal…" };
      if (provider === "kofi" && handle(D.kofi)) return { url: `https://ko-fi.com/${encodeURIComponent(handle(D.kofi))}`, note: `Opening Ko-fi. Choose ${money(amount)} there.` };
      return null;
    };
    const AMOUNTS = (Array.isArray(D.amounts) ? D.amounts : [3, 5, 10, 25]).map(Number).filter((n) => Number.isInteger(n) && n >= MIN && n <= MAX);
    if (!AMOUNTS.length || !AMOUNTS.some((a) => checkout(a, false))) return;

    const symbol = (() => {
      try { return new Intl.NumberFormat("en", { style: "currency", currency: CURRENCY }).formatToParts(0).find((p) => p.type === "currency").value; }
      catch (err) { return CURRENCY; }
    })();
    const start = Math.min(1, AMOUNTS.length - 1);
    const form = document.createElement("form");
    form.className = "donate-form";
    form.noValidate = true;
    form.innerHTML = `<fieldset class="chips"><legend class="sr-only">Donation amount</legend>${AMOUNTS.map((a, i) =>
      `<label class="chip"><input type="radio" name="amount" value="${a}"${i === start ? " checked" : ""}><span>${money(a)}</span></label>`).join("")}` +
      `<label class="chip-other"><span aria-hidden="true">${symbol}</span><input type="number" name="other" min="${MIN}" max="${MAX}" step="1" inputmode="numeric" placeholder="Other" aria-label="Other amount"></label></fieldset>` +
      `<button class="btn btn-light btn-block" type="submit">Donate ${money(AMOUNTS[start])}</button>`;
    msg.before(form);
    const restMsg = "Payments go through the provider's own secure page.";
    msg.textContent = restMsg;
    const other = $('input[name="other"]', form), otherWrap = $(".chip-other", form), button = $('button[type="submit"]', form);
    let amount = AMOUNTS[start], custom = false;
    const say = (text, bad) => { msg.textContent = text; msg.classList.toggle("err", !!bad); };
    form.addEventListener("change", (e) => {
      if (e.target.name !== "amount") return;
      amount = +e.target.value; custom = false;
      other.value = ""; otherWrap.classList.remove("on", "invalid");
      button.textContent = `Donate ${money(amount)}`; say(restMsg);
    });
    other.addEventListener("input", () => {
      $$('input[name="amount"]', form).forEach((r) => { r.checked = false; });
      amount = Math.floor(parseFloat(other.value) || 0); custom = true;
      otherWrap.classList.add("on"); otherWrap.classList.remove("invalid");
      button.textContent = amount >= MIN ? `Donate ${money(amount)}` : "Donate"; say(restMsg);
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!(amount >= MIN && amount <= MAX)) {
        otherWrap.classList.add("invalid");
        say(`Enter an amount from ${money(MIN)} to ${money(MAX)}.`, true);
        other.focus();
        return;
      }
      const c = checkout(amount, custom);
      if (!c) { say("Donations open soon. Thank you for wanting to help."); return; }
      say(c.note);
      const win = window.open(c.url, "_blank");
      if (win) win.opener = null;                   // the checkout page can't reach back into this one
      else location.href = c.url;                   // pop-up blocked: go there in this tab
    });
  })();

  /* ---------- Resizing: the nav indicator, the capsule's fit, graph widths ---------- */
  let resizeQueued = false;
  addEventListener("resize", () => {
    if (resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(() => {
      resizeQueued = false;
      if (current) placeInd(current, false);
      if (onResizeHome) onResizeHome();
    });
  }, { passive: true });

  window.RedLineSite = Object.freeze({ reveal, copy, release: releaseValue });
})();
