/* =========================================================
   RedLine website: page scripts (site-pages)

   Loaded after js/config.js and js/main.js on the subpages (features, download,
   changelog, docs, privacy, 404). It only touches what the page has:
   - copy buttons: shown once main.js's [data-copy] handler is there
   - features: the local navigation (the current section, its underline, rising with the nav)
   - docs: the table of contents (the current section; open on wide screens;
     closed after a pick on a phone), and a #link to a question opens it
   - download: the platform order (a Windows PC sees the Windows card first, a phone
     a "runs on a Mac" note). The release facts are written into the page and
     js/config.js at release time; the site never asks GitHub for them
   It keeps nothing in the browser, and nothing runs while idle: observers and
   events only. Only transform and opacity animate (in CSS).
   ========================================================= */
(() => {
  "use strict";
  const root = document.documentElement;
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));
  const IO = "IntersectionObserver" in window;
  const media = (q) => (window.matchMedia ? matchMedia(q) : { matches: false });
  const onChange = (m, fn) => { if (m.addEventListener) m.addEventListener("change", fn); };
  const reduceMQ = media("(prefers-reduced-motion: reduce)");
  const calm = () => reduceMQ.matches || root.classList.contains("lite");
  const run = (name, fn) => { try { fn(); } catch (err) { if (window.console) console.warn("pages.js " + name + ":", err); } };

  // main.js sets html[data-os]; the same test again if it didn't run.
  const os = () => root.dataset.os || (() => {
    const ua = navigator.userAgent || "", data = navigator.userAgentData;
    const platform = (data && data.platform) || navigator.platform || "";
    if ((data && data.mobile) || /iPhone|iPad|iPod|Android/i.test(ua)) return "mobile";
    if (/Mac/i.test(platform) || /Macintosh/i.test(ua)) return navigator.maxTouchPoints > 1 ? "mobile" : "mac";
    if (/Win/i.test(platform) || /Windows/i.test(ua)) return "windows";
    return "other";
  })();

  /* ---------- Copy buttons: they start hidden and need main.js's handler ---------- */
  run("copy", () => {
    const site = window.RedLineSite;
    if (!site || typeof site.copy !== "function") return;
    $$("main button[data-copy][hidden]").forEach((b) => { b.hidden = false; });
  });

  /* ---------- A link to a question opens it (docs: troubleshooting, FAQ) ---------- */
  run("details", () => {
    if (!$("main details")) return;
    const openTarget = () => {
      let id = "";
      try { id = decodeURIComponent(location.hash.slice(1)); } catch (err) { return; }
      const t = id && document.getElementById(id);
      if (!t) return;
      for (let n = t; n && n !== document.body; n = n.parentElement) {
        if (n.tagName === "DETAILS" && !n.open && !n.closest(".pg-toc")) n.open = true;
      }
    };
    openTarget();
    addEventListener("hashchange", openTarget);
  });

  /* ---------- Features: the local navigation ---------- */
  run("subnav", () => {
    const holder = $("#pg-subnav-holder"), inner = $(".pg-subnav-inner"), ind = $(".pg-subnav-ind");
    if (!holder || !inner) return;
    const links = $$("a[href^='#']", inner);
    const targets = links.map((a) => document.getElementById(a.getAttribute("href").slice(1)));
    let current = -1;

    function place() {
      if (!ind) return;
      if (current < 0) { ind.style.setProperty("--o", "0"); return; }
      const a = links[current];
      ind.style.setProperty("--x", a.offsetLeft + 11 + "px");                  // inside the link's padding
      ind.style.setProperty("--w", String(Math.max(0, a.offsetWidth - 22) / 100));
      ind.style.setProperty("--o", "1");
    }
    function keepInView(a) {
      const left = a.offsetLeft, right = left + a.offsetWidth, view = inner.scrollLeft, width = inner.clientWidth;
      if (left >= view + 8 && right <= view + width - 8) return;
      const to = Math.max(0, left - (width - a.offsetWidth) / 2);
      if (inner.scrollTo) inner.scrollTo({ left: to, behavior: calm() ? "auto" : "smooth" });
      else inner.scrollLeft = to;
    }
    function setCurrent(i) {
      if (i === current) return;
      if (current >= 0) links[current].removeAttribute("aria-current");
      current = i;
      if (i >= 0) { links[i].setAttribute("aria-current", "true"); keepInView(links[i]); }
      place();
    }

    if (IO) {
      // A section is current while it crosses a thin band 30% down the window.
      const seen = new Set();
      const io = new IntersectionObserver((entries) => {
        entries.forEach((en) => { if (en.isIntersecting) seen.add(en.target); else seen.delete(en.target); });
        let best = -1;
        targets.forEach((t, i) => { if (t && seen.has(t)) best = i; });
        if (best >= 0) setCurrent(best);
        else if (targets[0] && targets[0].getBoundingClientRect().top > innerHeight * 0.3) setCurrent(-1);
      }, { rootMargin: "-30% 0px -69% 0px" });
      targets.forEach((t) => { if (t) io.observe(t); });
    }
    links.forEach((a, i) => a.addEventListener("click", () => setCurrent(i)));
    // Tab moves through the strip: the focused link (and its ring) always comes fully into view.
    inner.addEventListener("focusin", (e) => { if (links.includes(e.target)) keepInView(e.target); });

    let queued = false;
    const later = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; place(); }); } };
    addEventListener("resize", later, { passive: true });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(later);

    // When the site's nav slides away on the way down, the pill rises into its place.
    const nav = $("#nav");
    if (nav && window.MutationObserver) {
      const sync = () => holder.classList.toggle("pg-subnav-up", nav.classList.contains("hide"));
      new MutationObserver(sync).observe(nav, { attributes: true, attributeFilter: ["class"] });
      sync();
    }
  });

  /* ---------- Docs: the table of contents ---------- */
  run("toc", () => {
    const toc = $("#pg-toc");
    if (!toc) return;
    const details = $("details", toc);
    const links = $$("a[href^='#']", toc);
    const wide = media("(min-width: 960px)");
    if (details && wide.matches) details.open = true;
    onChange(wide, (e) => { if (details && e.matches) details.open = true; });

    const sections = links.map((a) => document.getElementById(a.getAttribute("href").slice(1)));
    let current = -1;
    function setCurrent(i) {
      if (i === current) return;
      if (current >= 0) links[current].removeAttribute("aria-current");
      current = i;
      if (i >= 0) links[i].setAttribute("aria-current", "true");
    }
    if (IO) {
      const seen = new Set();
      const io = new IntersectionObserver((entries) => {
        entries.forEach((en) => { if (en.isIntersecting) seen.add(en.target); else seen.delete(en.target); });
        let best = -1;
        sections.forEach((s, i) => { if (s && seen.has(s)) best = i; });
        if (best >= 0) setCurrent(best);
        else if (sections[0] && sections[0].getBoundingClientRect().top > innerHeight * 0.25) setCurrent(-1);
      }, { rootMargin: "-25% 0px -74% 0px" });
      sections.forEach((s) => { if (s) io.observe(s); });
    }
    links.forEach((a, i) => a.addEventListener("click", () => {
      setCurrent(i);
      if (details && !wide.matches) details.open = false;     // on a phone, the list folds away before the jump
    }));
  });

  /* ---------- Download: which card comes first ---------- */
  run("platforms", () => {
    const box = $("#platforms"), mac = $("#mac"), win = $("#windows");
    if (!box || !mac || !win) return;
    // The early script in the page's head already set the visual order (CSS order) before the first paint;
    // this puts the cards in the same order for reading and Tab, so nothing moves on screen.
    const which = os();
    if (which === "windows") { box.insertBefore(win, mac); box.classList.add("pg-win-first"); }
    if (which === "mobile") { const m = $("#main"); if (m) m.classList.add("pg-on-phone"); }
  });

  /* ---------- Tables wider than the screen: the keyboard can reach and scroll them ----------
     Only while a table actually scrolls sideways (the privacy map on a phone): then its box is a
     focusable region named after its section, so arrow keys scroll it in every browser. */
  run("tables", () => {
    const wraps = $$(".pg-table-wrap");
    if (!wraps.length) return;
    const sync = () => wraps.forEach((w) => {
      const scrolls = w.scrollWidth > w.clientWidth + 1;
      if (scrolls && !w.hasAttribute("tabindex")) {
        const sec = w.closest("section"), h = sec && sec.querySelector("h2, h3");
        w.tabIndex = 0;
        w.setAttribute("role", "region");
        if (h) w.setAttribute("aria-label", h.textContent.trim());
        w.setAttribute("data-pg-scroller", "");
      } else if (!scrolls && w.hasAttribute("data-pg-scroller")) {
        ["tabindex", "role", "aria-label", "data-pg-scroller"].forEach((a) => w.removeAttribute(a));
      }
    });
    sync();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(sync);   // Inter can change a table's width
    let queued = 0;
    addEventListener("resize", () => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; sync(); }); }, { passive: true });
  });
})();
