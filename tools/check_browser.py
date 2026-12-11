#!/usr/bin/env python3
"""Check the subpages in headless Chrome (standard library only).

    python3 -m http.server 8473 --directory <site> &        # serve the site (stop it by pid)
    python3 -I tools/check_browser.py --base http://127.0.0.1:8473 --out <folder> [--pages download,docs]
           [--views 1440,390] [--motion no-preference] [--throttle] [--extra]

Every page x every view (1440x900, 1180x820, 768x1024, 390x844, 360x740) x motion (normal, reduce):
console errors, exceptions, failed requests and HTTP >= 400; sideways overflow; images (alt, size,
broken); one h1 and the heading order; duplicate ids; links and buttons without names; text
contrast; target sizes; the focus ring on the first Tab stops; LCP, CLS and long tasks; and, 5 s after
load, no running animation (scroll-driven ones aside) and no requestAnimationFrame calls. Screenshots of
the first screen, and the whole page at 1440 and 390. --throttle adds a 4x CPU slowdown run per page at 1440
and 390: LCP, the idle frame rate, and requestAnimationFrame frame times while scrolling the whole page, once by
a gesture (1,500 px/s) and once by script (24 px a frame), with the share of frames over 16.7 ms (one 60 Hz
frame), 17.5 ms (past timer jitter) and 33.4 ms (a dropped frame). Run it on an otherwise idle Mac: a game or
a build running beside it slows every page. --extra adds the download page as seen by a Windows PC. Any request to
another site but Google Fonts shows in the summary's origins. Results: <out>/result.json, and a summary on stdout.
Chrome runs headless with a throwaway profile in <out>/chrome-profile, and is stopped at the end.
"""
import argparse
import base64
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cdp import launch_chrome, new_tab, close_tab  # noqa: E402

PAGES = {"features": "/features/", "download": "/download/", "changelog": "/changelog/",
         "docs": "/docs/", "privacy": "/privacy/", "404": "/404.html"}
VIEWS = {"1440": (1440, 900, 1, False), "1180": (1180, 820, 1, False), "768": (768, 1024, 2, False),
         "390": (390, 844, 3, True), "360": (360, 740, 3, True)}
UA_PHONE = ("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 "
            "(KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1")
UA_WINDOWS = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
              "Chrome/143.0.0.0 Safari/537.36")

# Before any page script: performance observers, and a count of requestAnimationFrame calls.
INSTRUMENT = r"""
(() => {
  const P = window.__perf = { lcp: 0, lcpEl: "", cls: 0, shifts: [], long: [] };
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) { P.lcp = e.startTime; P.lcpEl = e.element ? (e.element.tagName + "." + e.element.className).slice(0, 80) : e.url; } })
      .observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) { P.cls += e.value;
      P.shifts.push([Math.round(e.startTime), +e.value.toFixed(4), (e.sources || []).map((s) => s.node ? (s.node.nodeName + "." + (s.node.className || "")).slice(0, 60) : "").join(" ")]); } })
      .observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) P.long.push([Math.round(e.startTime), Math.round(e.duration)]); })
      .observe({ type: "longtask", buffered: true });
  } catch (e) {}
  window.__raf = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (fn) => { window.__raf++; return raf(fn); };
  window.__rafRaw = raf;
})();
"""

AUDIT = r"""
(() => {
  const W = innerWidth, out = {};
  const vis = (e) => { const s = getComputedStyle(e); if (s.display === "none" || s.visibility === "hidden") return false;
    const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const path = (e) => { const p = []; for (let n = e; n && n.nodeType === 1 && p.length < 5; n = n.parentElement) {
    let s = n.tagName.toLowerCase(); if (n.id) s += "#" + n.id; else if (n.classList.length) s += "." + [...n.classList].slice(0, 2).join("."); p.unshift(s); } return p.join(">"); };
  // sideways overflow: elements wider than the window, unless a scrolling or clipping box holds them
  out.scrollWidth = document.documentElement.scrollWidth; out.width = W;
  const clipped = (e) => { for (let n = e.parentElement; n && n !== document.body; n = n.parentElement) { const s = getComputedStyle(n);
    if (/(auto|scroll|hidden|clip)/.test(s.overflowX)) return true; } return false; };
  out.overflow = [...document.body.querySelectorAll("*")].filter((e) => { const r = e.getBoundingClientRect();
    return r.width && (r.right > W + 1 || r.left < -1) && !clipped(e) && getComputedStyle(e).position !== "fixed"; }).slice(0, 12).map(path);
  // images
  out.images = [...document.images].map((i) => ({ src: i.getAttribute("src"), alt: i.getAttribute("alt"), w: i.getAttribute("width"), h: i.getAttribute("height"),
    nw: i.naturalWidth, nh: i.naturalHeight, complete: i.complete, lazy: i.loading }));
  // headings
  out.headings = [...document.querySelectorAll("h1,h2,h3,h4,h5,h6")].filter(vis).map((h) => +h.tagName[1]);
  const ids = {}; document.querySelectorAll("[id]").forEach((e) => { ids[e.id] = (ids[e.id] || 0) + 1; });
  out.dupIds = Object.keys(ids).filter((k) => ids[k] > 1);
  const name = (e) => (e.getAttribute("aria-label") || (e.getAttribute("aria-labelledby") || "").split(" ").map((i) => { const n = document.getElementById(i); return n ? n.textContent : ""; }).join(" ")
    || e.textContent || [...e.querySelectorAll("img[alt]")].map((i) => i.alt).join(" ") || e.getAttribute("title") || "").trim();
  out.noName = [...document.querySelectorAll("a[href], button, summary, [role=button]")].filter(vis).filter((e) => !name(e)).map(path);
  out.ariaOnDiv = [...document.querySelectorAll("div[aria-label]:not([role]), span[aria-label]:not([role])")].map(path);
  // contrast: text against the first solid background behind it (skips text over gradients or images)
  const rgb = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const mix = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const bgOf = (e) => { const layers = []; for (let n = e; n; n = n.parentElement) { const s = getComputedStyle(n);
      if (s.backgroundImage && s.backgroundImage !== "none" && !/^url\(/.test(s.backgroundImage) && n !== document.documentElement) return null;
      const c = rgb(s.backgroundColor); if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; } }
    let base = [10, 10, 10, 1]; for (let i = layers.length - 1; i >= 0; i--) base = layers[i][3] >= 1 ? layers[i] : mix(layers[i], base); return base; };
  const low = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    const e = t.parentElement; if (!e || seen.has(e) || !t.textContent.trim()) continue; seen.add(e);
    if (!vis(e) || e.closest("[aria-hidden=true], .sr-only, script, style, svg")) continue;
    const s = getComputedStyle(e); let op = 1; for (let n = e; n; n = n.parentElement) op *= +getComputedStyle(n).opacity;
    if (op < 0.05) continue;
    const fg = rgb(s.color); const bg = bgOf(e); if (!fg || !bg) continue;
    const col = mix([fg[0], fg[1], fg[2], fg[3] * op], bg);
    const L1 = lum(col), L2 = lum(bg), ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const size = parseFloat(s.fontSize), large = size >= 24 || (size >= 18.66 && +s.fontWeight >= 700);
    if (ratio < (large ? 3 : 4.5) && !e.closest("a.btn[aria-disabled], button:disabled")) low.push([path(e), t.textContent.trim().slice(0, 40), +ratio.toFixed(2), size]);
  }
  out.lowContrast = low.slice(0, 20);
  // targets: links and buttons that aren't words inside a sentence
  const inline = (e) => { const p = e.parentElement; if (!p) return false; const ps = getComputedStyle(e);
    return ps.display === "inline" && /^(P|LI|TD|DD|FIGCAPTION|SPAN|STRONG)$/.test(p.tagName) && p.textContent.trim().length > e.textContent.trim().length + 2; };
  out.smallTargets = [...document.querySelectorAll("main a[href], main button, main summary, footer a[href], header a[href], header button")].filter(vis).filter((e) => !inline(e))
    .map((e) => { const r = e.getBoundingClientRect(); const b = getComputedStyle(e, "::before"); return [path(e), Math.round(r.width), Math.round(r.height)]; })
    .filter((x) => x[2] < 24 || x[1] < 24).slice(0, 20);
  out.h1 = document.querySelectorAll("h1").length;
  out.title = document.title;
  out.htmlClass = document.documentElement.className;
  out.os = document.documentElement.dataset.os || "";
  out.perf = window.__perf;
  return out;
})()
"""

IDLE = r"""
(() => {
  const running = document.getAnimations().filter((a) => a.playState === "running" &&
    !(a.timeline && a.timeline.constructor && a.timeline.constructor.name !== "DocumentTimeline"));
  return running.map((a) => (a.animationName || a.transitionProperty || "?") + " on " +
    (a.effect && a.effect.target ? (a.effect.target.tagName + "." + a.effect.target.className).slice(0, 60) : "?"));
})()
"""


def run_one(port, base, out, page, view, motion, os_ua=None, throttle=False, shots=True):
    w, h, dpr, phone = VIEWS[view]
    t, c = new_tab(port)
    res = {"page": page, "view": view, "motion": motion}
    try:
        for d in ("Page", "Runtime", "Log", "Network"):
            c.call(f"{d}.enable")
        c.call("Emulation.setDeviceMetricsOverride", width=w, height=h, deviceScaleFactor=dpr, mobile=phone)
        if phone:
            c.call("Emulation.setUserAgentOverride", userAgent=UA_PHONE, platform="iPhone")
            c.call("Emulation.setTouchEmulationEnabled", enabled=True, maxTouchPoints=5)
        elif os_ua == "windows":
            c.call("Emulation.setUserAgentOverride", userAgent=UA_WINDOWS, platform="Win32")
        c.call("Emulation.setEmulatedMedia", features=[{"name": "prefers-reduced-motion", "value": motion}])
        if throttle:
            c.call("Emulation.setCPUThrottlingRate", rate=4)
        c.call("Page.addScriptToEvaluateOnNewDocument", source=INSTRUMENT)
        t0 = time.time()
        c.call("Page.navigate", url=base + PAGES[page])
        c.wait_event("Page.loadEventFired", 40)
        res["load_s"] = round(time.time() - t0, 2)
        c.ev("document.fonts.ready.then(() => 1)")
        c.pump(2.0)
        res["audit"] = c.ev(AUDIT)
        tag = f"{page}-{view}-{motion}" + (f"-{os_ua}" if os_ua else "") + ("-4x" if throttle else "")
        if shots:
            data = c.call("Page.captureScreenshot", format="png")["data"]
            open(os.path.join(out, tag + ".png"), "wb").write(base64.b64decode(data))
        # idle: 5 s after load, nothing animating and no frames asked for
        c.pump(max(0, 5.0 - (time.time() - t0)))
        c.ev("window.__raf = 0")
        c.pump(1.5)
        res["idle"] = {"running": c.ev(IDLE), "raf_calls": c.ev("window.__raf")}
        if throttle:
            res["fps"] = fps(c, w, h)
        # focus ring on the first Tab stops
        rings = []
        for _ in range(6):
            c.call("Input.dispatchKeyEvent", type="keyDown", key="Tab", code="Tab", windowsVirtualKeyCode=9)
            c.call("Input.dispatchKeyEvent", type="keyUp", key="Tab", code="Tab", windowsVirtualKeyCode=9)
            c.pump(0.05)
            rings.append(c.ev("""(() => { const e = document.activeElement; if (!e || e === document.body) return null;
              const s = getComputedStyle(e); return [e.tagName + (e.className ? "." + String(e.className).split(" ")[0] : "") + " " + (e.textContent || "").trim().slice(0, 18),
              s.outlineStyle, s.outlineWidth, s.outlineColor, e.matches(":focus-visible")]; })()"""))
        res["focus"] = rings
        if shots and view in ("1440", "390") and motion == "no-preference" and not throttle and not os_ua:
            c.ev("document.querySelectorAll('[data-reveal]').forEach((e) => e.classList.add('in')); document.querySelectorAll('.pg-qa details').forEach((d, i) => { if (i < 2) d.open = true; }); "
                 "Promise.all([...document.images].map((i) => { i.loading = 'eager'; return i.decode().catch(() => 0); })).then(() => 1)")
            c.pump(1.2)
            full_h = c.ev("document.documentElement.scrollHeight")
            seg = 1400 if not phone else 1600
            for k in range(0, min(full_h, 30000), seg):
                c.ev(f"window.scrollTo(0, {k})")
                c.pump(0.25)
                data = c.call("Page.captureScreenshot", format="jpeg", quality=72, captureBeyondViewport=True,
                              clip={"x": 0, "y": k, "width": w, "height": min(seg, full_h - k), "scale": 0.62 if not phone else 0.5})["data"]
                open(os.path.join(out, f"{tag}-full-{k // seg:02d}.jpg"), "wb").write(base64.b64decode(data))
            c.ev("window.scrollTo(0, 0)")
        msgs = []
        for e in c.events:
            m, p = e.get("method"), e.get("params", {})
            if m == "Runtime.consoleAPICalled" and p.get("type") in ("error", "warning", "assert"):
                msgs.append(["console." + p["type"], " ".join(str(a.get("value", a.get("description", ""))) for a in p["args"])[:300]])
            elif m == "Runtime.exceptionThrown":
                x = p["exceptionDetails"]
                msgs.append(["exception", (x.get("text", "") + " " + str(x.get("exception", {}).get("description", "")))[:300]])
            elif m == "Log.entryAdded" and p["entry"]["level"] in ("error", "warning"):
                msgs.append(["log." + p["entry"]["level"], (p["entry"]["text"] + " " + p["entry"].get("url", ""))[:300]])
            elif m == "Network.loadingFailed" and not p.get("canceled"):
                msgs.append(["failed", p.get("errorText", "") + " " + p.get("requestId", "")])
            elif m == "Network.responseReceived" and p["response"]["status"] >= 400:
                msgs.append(["http", f"{p['response']['status']} {p['response']['url']}"])
            elif m == "Network.requestWillBeSent":
                u = p["request"]["url"]
                if not u.startswith(base) and not u.startswith("data:"):
                    res.setdefault("origins", set()).add(u.split("/")[2])
        res["messages"] = msgs
        if "origins" in res:
            res["origins"] = sorted(res["origins"])
        return res
    finally:
        close_tab(port, t)


FRAMES = """new Promise((done) => { const d = []; let last = 0; const t0 = performance.now(); const raf = window.__rafRaw || requestAnimationFrame;
  const tick = (t) => { if (last) d.push(t - last); last = t; if (t - t0 < %d) raf(tick); else done(d); }; raf(tick); })"""


def frame_stats(d):
    """Frame rate, the share of frames over 16.7, 17.5 and 33.4 ms, and the slowest frame."""
    if not d:
        return {}
    n = len(d)
    share = lambda ms: round(100 * sum(1 for x in d if x > ms) / n, 1)  # noqa: E731
    return {"fps": round(1000 * n / sum(d), 1), "over_16_7": share(16.7), "over_17_5": share(17.5),
            "over_33_4": share(33.4), "worst_ms": round(max(d), 1)}


def fps(c, w, h):
    """Under the 4x slowdown: the idle frame rate, then frame times while scrolling the whole page by a gesture
    (1,500 px/s) and back to the top by script (window.scrollTo every frame, 24 px a frame)."""
    idle = frame_stats(c.ev(FRAMES % 2000))
    c.ev("window.scrollTo(0, 0)")
    c.pump(0.3)
    dist = max(1, c.ev("document.documentElement.scrollHeight") - h)
    c.ev("window.__frames = " + (FRAMES % (int(dist / 1500 * 1000) + 600)) + "; 1")
    c.call("Input.synthesizeScrollGesture", x=int(w / 2), y=int(h / 2), yDistance=-dist, speed=1500, gestureSourceType="mouse")
    gesture = frame_stats(c.ev("window.__frames"))
    c.pump(0.5)
    scripted = frame_stats(c.ev("""new Promise((done) => { const d = []; let last = 0; const raf = window.__rafRaw || requestAnimationFrame;
      const tick = (t) => { if (last) d.push(t - last); last = t; const y = scrollY - 24; window.scrollTo(0, Math.max(0, y));
        if (y > 0) raf(tick); else done(d); }; raf(tick); })"""))
    return {"idle_fps": idle.get("fps"), "gesture": gesture, "scripted": scripted}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--port", type=int, default=9333)
    ap.add_argument("--pages", default=",".join(PAGES))
    ap.add_argument("--views", default=",".join(VIEWS))
    ap.add_argument("--motion", default="no-preference,reduce")
    ap.add_argument("--throttle", action="store_true")
    ap.add_argument("--cold", action="store_true", help="no warm-up load first")
    ap.add_argument("--extra", action="store_true", help="also: the download page as a Windows PC")
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    chrome = launch_chrome(args.port, os.path.join(args.out, "chrome-profile"), os.path.join(args.out, "chrome.log"))
    results = []
    try:
        # one warm-up load, so the font files are in the cache as on a second visit (the first visit's
        # numbers are in the first result of a cold run: --cold skips this)
        if not args.cold:
            t, c = new_tab(args.port)
            c.call("Page.enable")
            c.call("Page.navigate", url=args.base.rstrip("/") + "/features/")
            c.wait_event("Page.loadEventFired", 40)
            c.pump(1.5)
            close_tab(args.port, t)
        for page in args.pages.split(","):
            for view in args.views.split(","):
                for motion in args.motion.split(","):
                    r = run_one(args.port, args.base.rstrip("/"), args.out, page, view, motion)
                    results.append(r)
                    report(r)
            if args.throttle:
                for view in ("1440", "390"):
                    r = run_one(args.port, args.base.rstrip("/"), args.out, page, view, "no-preference", throttle=True, shots=False)
                    results.append(r)
                    report(r)
        if args.extra:
            r = run_one(args.port, args.base.rstrip("/"), args.out, "download", "1440", "no-preference", os_ua="windows")
            results.append(r)
            report(r)
    finally:
        chrome.kill()
    json.dump(results, open(os.path.join(args.out, "result.json"), "w"), indent=1, default=list)


def report(r):
    a = r.get("audit", {})
    p = a.get("perf") or {}
    probs = []
    if r.get("messages"):
        probs.append(f"messages={r['messages']}")
    if a.get("scrollWidth", 0) > a.get("width", 0) or a.get("overflow"):
        probs.append(f"overflow={a.get('scrollWidth')}>{a.get('width')} {a.get('overflow')}")
    if a.get("h1") != 1:
        probs.append(f"h1={a.get('h1')}")
    hs = a.get("headings", [])
    skips = [f"{x}->{y}" for x, y in zip(hs, hs[1:]) if y > x + 1]
    if skips:
        probs.append(f"heading-skips={skips}")
    for k in ("dupIds", "noName", "ariaOnDiv", "lowContrast", "smallTargets"):
        if a.get(k):
            probs.append(f"{k}={a[k]}")
    bad_img = [i["src"] for i in a.get("images", []) if not i["alt"] and i["alt"] != "" or (i["complete"] and i["nw"] == 0)]
    if bad_img:
        probs.append(f"images={bad_img}")
    if p.get("cls", 0) > 0.02:
        probs.append(f"cls={p.get('cls'):.3f} {p.get('shifts')}")
    if p.get("long"):
        probs.append(f"longtasks={p.get('long')}")
    idle = r.get("idle", {})
    if idle.get("running") or idle.get("raf_calls"):
        probs.append(f"idle={idle}")
    rings = [x for x in r.get("focus", []) if x and (x[1] == "none" or x[2] in ("0px", "1px"))]
    if rings:
        probs.append(f"focus={rings}")
    extra = ""
    if r.get("fps"):
        f = r["fps"]
        for k in ("gesture", "scripted"):
            g = f.get(k) or {}
            extra += f" {k}={g.get('fps')}fps >16.7={g.get('over_16_7')}% >17.5={g.get('over_17_5')}% >33.4={g.get('over_33_4')}% worst={g.get('worst_ms')}ms"
        extra += f" idle={f.get('idle_fps')}fps"
    if r.get("origins"):
        extra += f" origins={r['origins']}"
    tag = f"{r['page']:9} {r['view']:4} {r['motion'][:6]:6}{' 4x' if 'fps' in r else ''}"
    print(f"{tag} lcp={p.get('lcp', 0):.0f}ms cls={p.get('cls', 0):.3f}{extra}" + ("  OK" if not probs else "\n    " + "\n    ".join(probs)), flush=True)


if __name__ == "__main__":
    main()
