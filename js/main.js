/* =========================================================
   Redline — website script

   Performance rules:
   - Nothing runs every frame unless something is actually moving.
     Pointer effects start on movement and stop once they settle.
   - The live HUD is drawn once per reading (every 0.7 s). Graphs are
     then slid sideways by the GPU, and bars, core meters and needles
     glide with CSS transitions on transform.
   - Scroll work is batched to one requestAnimationFrame from passive
     listeners. Where the browser supports scroll-driven CSS, the
     progress bar and hero parallax run without any JavaScript.
   - Element sizes are measured once and reused, never read inside
     pointermove.
   - Off-screen parts pause (IntersectionObserver), and so does
     everything when the tab is hidden.
   ========================================================= */

(() => {
  "use strict";
  window.__redline = true;

  /* ---------- Settings live in js/config.js ---------- */
  const DONATIONS = (window.REDLINE_CONFIG && window.REDLINE_CONFIG.donations) || {};
  const ENERGY = (window.REDLINE_CONFIG && window.REDLINE_CONFIG.energy) || {};
  const KWH = Number(ENERGY.pricePerKWh) > 0 ? Number(ENERGY.pricePerKWh) : 0.31;   // € per kWh, taxes included
  const PLACE = String(ENERGY.place || "Seville").replace(/[<>&"]/g, "");

  /* ---------- Environment ---------- */
  const TICK = 700;          // ms between simulated readings
  const TARGET = 120;        // display refresh target (Hz)
  const HISTORY = 60;        // samples in the FPS graph
  const EASE = "cubic-bezier(.22, 1, .36, 1)";
  const EASE_OUT = "cubic-bezier(.16, 1, .3, 1)";
  const EASE_IN = "cubic-bezier(.4, 0, 1, 1)";

  const root = document.documentElement;
  const mqReduce = matchMedia("(prefers-reduced-motion: reduce)");
  let reduce = mqReduce.matches;
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const conn = navigator.connection || {};
  const lite = reduce || conn.saveData === true ||
    (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4) ||
    (navigator.deviceMemory > 0 && navigator.deviceMemory <= 4);
  const pointerFx = finePointer && !lite;          // mouse effects only where they're cheap and useful
  const scrollTimeline = !!(window.CSS && CSS.supports("animation-timeline: scroll()"));
  root.classList.toggle("lite", lite);
  root.classList.toggle("motion", !reduce);
  mqReduce.addEventListener?.("change", (e) => { reduce = e.matches; root.classList.toggle("motion", !reduce); });

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const drift = (v, s, a, b) => clamp(v + rand(-s, s), a, b);
  const lerp = (a, b, t) => a + (b - a) * t;
  const f1 = (n) => n.toFixed(1);

  /** Run fn at most once per animation frame, with the latest argument. */
  const perFrame = (fn) => {
    let queued = false, last;
    return (arg) => {
      last = arg;
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; fn(last); });
    };
  };

  // Bumped on every scroll so cached rectangles know they're stale.
  let scrollGen = 0;

  /* =========================================================
     1. Simulated readings (demo numbers, not real data)
     ========================================================= */
  const S = {
    fps: 118,
    frames: Array.from({ length: HISTORY }, () => ({ f: rand(116, 120), h: false })),
    hitches: 2,
    gpu: { w: 15.2, t: 61, l: 91, clock: 1.30 },
    cpu: { w: 4.6, t: 60, l: 35, superGhz: 3.9, perfGhz: 2.8 },
    superCores: [.95, .88, .6, .32, .15],
    perfCores: [.5, .36, .26, .2, .15, .12, .12, .1, .1, .08],
    ane: 0.0,
    used: 16.5, memTotal: 24, swap: 0.82,
    memHist: Array.from({ length: 31 }, () => rand(40, 55)),     // memory pressure, 0–100
    disk: { free: 612, total: 1000, read: 12.4, write: 1.8 },
    fans: [2700, 2800], fanMax: 6000,
    battery: { temp: 31, charge: 80 },
    thermal: 35,                                                    // % of the way to throttling
    appMem: 6.4,
    session: { sec: 5040, wh: 28.4 }                                // game running 1 h 24 m so far
  };

  function tick() {
    const hitch = Math.random() < 0.035;
    const f = hitch ? rand(58, 84) : rand(115.5, 120);
    S.frames.push({ f, h: hitch });
    S.frames.shift();
    if (hitch) S.hitches++;
    S.fps = Math.round(f);

    S.gpu.l = Math.round(drift(S.gpu.l, 3, 80, 97));
    S.gpu.w = drift(S.gpu.w, .6, 13, 18);
    S.gpu.t = Math.round(drift(S.gpu.t, .6, 58, 68));
    S.gpu.clock = drift(S.gpu.clock, .02, 1.18, 1.42);
    S.cpu.l = Math.round(drift(S.cpu.l, 4, 22, 52));
    S.cpu.w = drift(S.cpu.w, .4, 3.2, 6.8);
    S.cpu.t = Math.round(drift(S.cpu.t, .6, 56, 66));
    S.cpu.superGhz = drift(S.cpu.superGhz, .08, 3.4, 4.1);
    S.cpu.perfGhz = drift(S.cpu.perfGhz, .06, 2.4, 3.0);
    S.superCores = S.superCores.map((o, i) => clamp(drift(o, .22, .08, 1), i < 2 ? .55 : .08, 1));
    S.perfCores = S.perfCores.map((o) => drift(o, .14, .04, .7));
    S.ane = drift(S.ane, .05, 0, .35);
    S.used = drift(S.used, .08, 15.8, 17.4);
    S.swap = drift(S.swap, .01, .6, 1.0);
    S.memHist.push(drift(S.memHist[S.memHist.length - 1], 3, 35, 65));
    S.memHist.shift();
    S.disk.read = drift(S.disk.read, 2, 2, 30);
    S.disk.write = drift(S.disk.write, .5, .2, 6);
    S.fans = S.fans.map((r) => Math.round(drift(r, 40, 2500, 3100) / 10) * 10);
    S.battery.temp = drift(S.battery.temp, .2, 29.5, 33);
    S.thermal = drift(S.thermal, 2, 25, 55);
    S.appMem = drift(S.appMem, .03, 6.1, 6.7);
    S.session.sec += TICK / 1000;
    S.session.wh += soc() * TICK / 3.6e6;                           // W × hours = Wh
  }

  function onePercentLow() {
    const sorted = S.frames.map((s) => s.f).sort((a, b) => a - b);
    return Math.round(sorted[Math.floor(sorted.length * 0.01)]);
  }
  const soc = () => S.gpu.w + S.cpu.w + S.ane;
  const clockText = () => new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const euros = (wh) => (wh / 1000) * KWH;                          // Wh → € at the local price
  const hm = (s) => { const m = Math.floor(s / 60); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} m`; };

  function values() {
    const avg = S.frames.reduce((a, s) => a + s.f, 0) / S.frames.length;
    const p = S.memHist[S.memHist.length - 1];
    return {
      fps: S.fps, avg: Math.round(avg), low: onePercentLow(), frame: f1(1000 / S.fps), hitches: S.hitches, target: TARGET,
      gpuW: f1(S.gpu.w), gpuT: S.gpu.t, gpuL: S.gpu.l, gpuClock: S.gpu.clock.toFixed(2),
      cpuW: f1(S.cpu.w), cpuT: S.cpu.t, cpuL: S.cpu.l,
      superGhz: f1(S.cpu.superGhz), perfGhz: f1(S.cpu.perfGhz),
      ane: f1(S.ane), soc: f1(soc()),
      costH: euros(soc()).toFixed(4), cost100: euros(soc() * 100).toFixed(2), kwh: KWH.toFixed(2),
      sessionTime: hm(S.session.sec), sessionWh: f1(S.session.wh), sessionCost: euros(S.session.wh).toFixed(4),
      mem: Math.round((S.used / S.memTotal) * 100), used: f1(S.used), memTotal: S.memTotal, swap: S.swap.toFixed(2),
      pressure: Math.round(p), pressureState: p < 70 ? "Normal" : p < 85 ? "Warning" : "Critical",
      fans: S.fans.join(" · "), fan1: S.fans[0], fan2: S.fans[1],
      battT: Math.round(S.battery.temp), charge: S.battery.charge,
      thermalLeft: Math.round(100 - S.thermal), thermalState: S.thermal < 60 ? "Nominal" : S.thermal < 80 ? "Fair" : "Serious",
      appGpu: Math.max(0, S.gpu.l - 3), appCpu: Math.round(S.cpu.l * .6), appMem: S.appMem.toFixed(2),
      diskFree: S.disk.free, read: f1(S.disk.read), write: f1(S.disk.write),
      clock: clockText()
    };
  }
  const barValues = () => ({
    gpu: S.gpu.l, cpu: S.cpu.l, mem: (S.used / S.memTotal) * 100,
    fan1: (S.fans[0] / S.fanMax) * 100, fan2: (S.fans[1] / S.fanMax) * 100,
    disk: ((S.disk.total - S.disk.free) / S.disk.total) * 100
  });

  /* =========================================================
     2. HUD templates (structure only; values are filled in place)
     ========================================================= */
  const k = (key) => `<span data-k="${key}"></span>`;
  const u = (unit) => `<i class="u">${unit}</i>`;
  const bar = (key) => `<div class="bar" data-bar="${key}"><i></i><b></b></div>`;
  const cores = (key, n) => `<span class="cores" data-cores="${key}">${"<i><b></b></i>".repeat(n)}</span>`;
  const sec = (id, inner) => `<div class="sec" data-sec="${id}">${inner}</div>`;
  const head = (t) => `<div class="h">${t}</div>`;
  const graph = (type) =>
    `<div class="gwrap" data-graph="${type}"><svg aria-hidden="true" focusable="false">` +
    `<polyline class="ln" fill="none" stroke="#fafafa" stroke-width="1.2" stroke-linejoin="round"/></svg></div>`;
  const glyph = (w) => `<svg viewBox="14 32 68 34" style="width:${w}px;height:${w / 2}px" aria-hidden="true"><path d="M14 66 A34 34 0 0 1 82 66 Z" fill="#fafafa"/><line x1="48" y1="66" x2="74" y2="42" stroke="#0b0b0c" stroke-width="5" stroke-linecap="round"/></svg>`;

  // FPS graph with a scale: 120 (refresh target), 60 (half) and a time axis
  const fpsGraph = () => `
    <div class="graph">${graph("fps")}<span class="ax" style="top:2px">${TARGET}</span><span class="ax" style="top:22px">${TARGET / 2}</span></div>
    <div class="axis-x"><span>60 s</span><span>30 s</span><span>now</span></div>`;

  const fpsSection = (detailed) => sec("fps", `${detailed ? head("FRAMES") : ""}
    <div class="r"><span class="k">FPS</span><span class="m">${k("target")} Hz target</span></div>
    <div class="fps-head">
      <span class="big">${k("fps")}</span>
      <div class="stats">
        <span><span class="k">avg</span> ${k("avg")}</span><span><span class="k">1% low</span> ${k("low")}</span>
        <span><span class="k">frame</span> ${k("frame")}${u("ms")}</span><span><span class="k">hitches</span> ${k("hitches")}</span>
      </div>
    </div>
    ${fpsGraph()}`);

  const gpuRow = () => `<div class="g"><span>GPU</span><span>${k("gpuW")}${u("W")}</span><span>${k("gpuT")}${u("°C")}</span><span>${k("gpuL")}${u("%")}</span></div>${bar("gpu")}`;
  const cpuRow = () => `<div class="g"><span>CPU</span><span>${k("cpuW")}${u("W")}</span><span>${k("cpuT")}${u("°C")}</span><span>${k("cpuL")}${u("%")}</span></div>${bar("cpu")}`;

  const gpuBlock = (detailed) => `${detailed ? head("GRAPHICS") : ""}${gpuRow()}
    <div class="r small"><span class="k">Clock</span><span>${k("gpuClock")}${u("GHz")}${detailed ? ` <span class="m">· 16 cores</span>` : ""}</span></div>`;

  const cpuBlock = (detailed) => `${detailed ? head("PROCESSOR") : ""}${cpuRow()}
    <div class="core-row"><span class="k">Super</span><span>${k("superGhz")}${u("GHz")}</span>${cores("super", 5)}</div>
    <div class="core-row"><span class="k">Performance</span><span>${k("perfGhz")}${u("GHz")}</span>${cores("perf", 10)}</div>`;

  const powerBlock = (detailed) => `${detailed ? head("POWER") : ""}
    <div class="r"><span class="k">Neural Engine</span><span>${k("ane")}${u("W")}</span></div>
    <div class="r"><span class="k">Whole chip</span><span>${k("soc")}${u("W")}</span></div>
    <div class="stack" data-stack="soc"><i></i><i></i><i></i></div>
    <div class="stack-legend"><span><i class="sw1"></i>CPU</span><span><i class="sw2"></i>GPU</span><span><i class="sw3"></i>Neural Engine</span></div>`;

  // What the whole chip's draw costs at the local electricity price
  const costBlock = (detailed) => detailed
    ? `${head("ENERGY COST")}
      <div class="r"><span class="k">Right now</span><span>${k("costH")}${u("€/h")}</span></div>
      <div class="r"><span class="k">100 hours of play</span><span>${k("cost100")}${u("€")}</span></div>
      <div class="r"><span class="k">This session <span class="m">${k("sessionTime")}</span></span><span>${k("sessionWh")}${u("Wh")} <span class="m">·</span> ${k("sessionCost")}${u("€")}</span></div>
      <div class="r"><span class="k">Electricity</span><span>${k("kwh")}${u("€/kWh")} <span class="m">· ${PLACE}</span></span></div>`
    : `<div class="r"><span class="k">Energy cost</span><span>${k("costH")}${u("€/h")} <span class="m">· ${k("kwh")} €/kWh</span></span></div>`;

  const memBlock = (detailed) => `${detailed ? head("MEMORY") : ""}
    <div class="r"><span class="k">Memory</span><span>${k("mem")}${u("%")}</span></div>${bar("mem")}
    <div class="r"><span class="k">Physical</span><span>${k("used")} <span class="m">/ ${k("memTotal")}</span>${u("GB")}</span></div>
    <div class="r"><span class="k">Swap</span><span>${k("swap")}${u("GB")}</span></div>
    <div class="r"><span class="k">Pressure</span><span><span class="state">${k("pressureState")}</span> ${k("pressure")}${u("%")}</span></div>
    ${graph("mem")}`;

  const storageBlock = () => `${head("STORAGE")}
    <div class="r"><span class="k">Macintosh HD</span><span>${k("diskFree")}${u("GB free")}</span></div>${bar("disk")}
    <div class="io"><span><span class="k">Read</span> ${k("read")}${u("MB/s")}</span><span><span class="k">Write</span> ${k("write")}${u("MB/s")}</span></div>`;

  const fansBlock = (detailed) => `${detailed ? head("FANS") : ""}
    <div class="fan"><span class="fan-id">1</span>${bar("fan1")}<span>${k("fan1")}${u("rpm")}</span></div>
    <div class="fan"><span class="fan-id">2</span>${bar("fan2")}<span>${k("fan2")}${u("rpm")}</span></div>`;

  // Battery drawn like the one in the macOS menu bar: a soft outline, a slim
  // rounded nub, and a solid level inset from the case on every side.
  const BATT_FULL = 20.5;                                           // level width at 100%
  const battLevel = () => (BATT_FULL * clamp(S.battery.charge, 0, 100) / 100).toFixed(2);
  const battIcon = () => `<svg class="batt" viewBox="0 0 27 13" aria-hidden="true" focusable="false">` +
    `<rect class="batt-case" x=".5" y=".5" width="23.5" height="12" rx="3.8"/>` +
    `<path class="batt-nub" d="M25.5 4.6c.75.2 1.25.95 1.25 1.9s-.5 1.7-1.25 1.9z"/>` +
    `<rect class="batt-lvl" data-batt x="2" y="2" width="${battLevel()}" height="9" rx="2.2"/></svg>`;
  const battery = () => `<span class="batt-row">${k("battT")}${u("°C")}${battIcon()}${k("charge")}${u("%")}</span>`;
  const batteryBlock = (detailed) => detailed
    ? `${head("BATTERY")}
      <div class="r"><span class="k">Source</span><span>Adapter</span></div>
      <div class="r"><span class="k">Flow</span><span>0.0${u("W")} <span class="m">· held at 80%</span></span></div>
      <div class="r"><span class="k">Charge</span>${battery()}</div>`
    : `<div class="r"><span class="k">Source · Adapter</span>${battery()}</div>`;

  const thermalBlock = () => `${head("THERMAL")}
    <div class="thermal-row">
      <svg data-gauge viewBox="14 32 68 34" style="width:64px;height:34px;flex:none" aria-hidden="true">
        <path d="M14 66 A34 34 0 0 1 82 66 Z" fill="#fafafa"/>
        <line class="needle" x1="48" y1="66" x2="48" y2="40" stroke="#0b0b0c" stroke-width="4" stroke-linecap="round"/>
        <circle cx="48" cy="66" r="5" fill="#0b0b0c"/></svg>
      <div><div class="k">Headroom</div><div class="th-val">${k("thermalLeft")}${u("%")} <span class="state">${k("thermalState")}</span></div></div>
    </div>`;

  const appBlock = () => `
    <div class="r"><span><span class="app-name">Game</span> <span class="m">front app</span></span><span>${k("appMem")}${u("GB")}</span></div>
    <div class="r"><span class="k">Its share</span><span>GPU ${k("appGpu")}${u("%")} <span class="m">·</span> CPU ${k("appCpu")}${u("%")}</span></div>`;

  const sysBlock = () => `${head("SYSTEM")}
    <div class="kv">
      <span class="k">Resolution</span><span>2560 × 1440</span>
      <span class="k">Refresh rate</span><span>10–120${u("Hz")}</span>
      <span class="k">Game Mode</span><span>On</span>
      <span class="k">Thermal</span><span>${k("thermalState")}</span>
      <span class="k">macOS</span><span>27.2.1</span>
      <span class="k">Chip</span><span>M5 Pro</span>
      <span class="k">CPU cores</span><span>5 Super + 10 Perf.</span>
      <span class="k">GPU cores</span><span>16</span>
    </div>`;

  // FPS mode: one capsule, every part can be pointed at
  const tplPill = (compact) => `<div class="hud hud-pill${compact ? " compact" : ""}">
      ${glyph(22)}
      <span class="pp" data-sec="rate"><span class="big">${k("fps")}</span><span class="k">fps</span></span>
      <span class="div"></span>
      <span class="pp" data-sec="cpuUse"><span class="k">CPU</span><span>${k("cpuL")}${u("%")}</span></span>
      <span class="pp" data-sec="gpuUse"><span class="k">GPU</span><span>${k("gpuL")}${u("%")}</span></span>
      ${compact ? "" : `<span class="pp" data-sec="hitch"><span class="hitch-badge">${k("hitches")}</span></span>`}
    </div>`;

  // Hero: a compact Balanced view that fits the stage
  const tplHero = () => `<div class="hud">
      ${sec("fps", `
        <div class="r"><span class="k">FPS</span><span class="m">${k("target")} Hz target</span></div>
        <div class="fps-head">
          <span class="big">${k("fps")}</span>
          <div class="stats one">
            <span><span class="k">1% low</span> ${k("low")}</span>
            <span><span class="k">frame</span> ${k("frame")}${u("ms")}</span>
            <span><span class="k">hitches</span> ${k("hitches")}</span>
          </div>
        </div>
        ${fpsGraph()}`)}
      ${sec("gpu", gpuRow())}
      ${sec("cpu", `${cpuRow()}
        <div class="core-row"><span class="k">Super</span><span></span>${cores("super", 5)}</div>
        <div class="core-row"><span class="k">Performance</span><span></span>${cores("perf", 10)}</div>`)}
      ${sec("mem", `<div class="r"><span class="k">Memory</span><span>${k("mem")}${u("%")}</span></div>${bar("mem")}
        <div class="r"><span class="k">Swap <span class="v">${k("swap")}${u("GB")}</span></span><span class="k">Used <span class="v">${k("used")}${u("GB")}</span></span></div>`)}
      ${sec("fans", `<div class="r"><span class="k">Fans</span><span>${k("fans")}${u("rpm")}</span></div>`)}
      ${sec("battery", batteryBlock(false))}
    </div>`;

  const tplBalanced = () => `<div class="hud">
      ${fpsSection(false)}
      ${sec("gpu", gpuBlock(false))}
      ${sec("cpu", cpuBlock(false))}
      ${sec("power", powerBlock(false))}
      ${sec("cost", costBlock(false))}
      ${sec("mem", memBlock(false))}
      ${sec("fans", fansBlock(false))}
      ${sec("battery", batteryBlock(false))}
    </div>`;

  const tplDetailed = () => `<div class="hud">
      ${sec("app", appBlock())}
      ${fpsSection(true)}
      ${sec("gpu", gpuBlock(true))}
      ${sec("cpu", cpuBlock(true))}
      ${sec("power", powerBlock(true))}
      ${sec("cost", costBlock(true))}
      ${sec("thermal", thermalBlock())}
      ${sec("mem", memBlock(true))}
      ${sec("storage", storageBlock())}
      ${sec("fans", fansBlock(true))}
      ${sec("battery", batteryBlock(true))}
      ${sec("sys", sysBlock())}
    </div>`;

  /* ---------- Bindings: find every live node once per render ---------- */
  const bindings = new WeakMap();

  function bind(hudRoot) {
    const b = {
      keys: $$("[data-k]", hudRoot).map((n) => [n, n.dataset.k]),
      bars: $$("[data-bar]", hudRoot).map((n) => [n.firstElementChild, n.dataset.bar]),
      cores: $$("[data-cores]", hudRoot).map((n) => [[...n.children].map((c) => c.firstElementChild), n.dataset.cores]),
      stacks: $$("[data-stack]", hudRoot).map((n) => [...n.children]),
      needles: $$("[data-gauge] .needle", hudRoot),
      batts: $$("[data-batt]", hudRoot),
      graphs: $$(".gwrap", hudRoot).map((w) => ({
        wrap: w, svg: w.firstElementChild, ln: w.querySelector(".ln"),
        type: w.dataset.graph, w: 0, h: 0, anim: null
      }))
    };
    measureGraphs(b);
    bindings.set(hudRoot, b);
    return b;
  }
  function measureGraphs(b) { b.graphs.forEach((g) => { g.w = g.wrap.clientWidth; g.h = g.wrap.clientHeight; }); }

  // Values are worked out once per reading and shared by every HUD on the page
  let cache = null;
  const freshValues = () => { cache = { v: values(), bv: barValues() }; return cache; };

  function update(hudRoot) {
    const b = bindings.get(hudRoot);
    if (!b) return;
    const { v, bv } = cache || freshValues();
    for (const [n, key] of b.keys) {
      const t = String(v[key]);
      if (n.textContent !== t) n.textContent = t;
    }
    for (const [fill, key] of b.bars) fill.style.transform = `scaleX(${(clamp(bv[key], 0, 100) / 100).toFixed(3)})`;
    for (const [fills, key] of b.cores) {
      const arr = key === "super" ? S.superCores : S.perfCores;
      fills.forEach((c, i) => { c.style.transform = `scaleY(${arr[i].toFixed(3)})`; });
    }
    if (b.stacks.length) {
      // CPU, GPU and Neural Engine shares of the whole chip, laid end to end
      const total = soc() || 1;
      const parts = [S.cpu.w / total, S.gpu.w / total, S.ane / total];
      b.stacks.forEach((segs) => {
        let start = 0;
        segs.forEach((seg, i) => {
          seg.style.transform = `translateX(${(start * 100).toFixed(2)}%) scaleX(${parts[i].toFixed(4)})`;
          start += parts[i];
        });
      });
    }
    if (b.needles.length) {
      const a = Math.PI - (S.thermal / 100) * Math.PI;
      const x2 = f1(48 + 26 * Math.cos(a)), y2 = f1(66 - 26 * Math.sin(a));
      b.needles.forEach((n) => { n.setAttribute("x2", x2); n.setAttribute("y2", y2); });
    }
    if (b.batts.length) {
      const w = battLevel();                                        // width, so the rounded ends never stretch
      b.batts.forEach((r) => { if (r.getAttribute("width") !== w) r.setAttribute("width", w); });
    }
    b.graphs.forEach(drawGraph);
  }

  /* ---------- Graphs: draw once per reading, then glide on the GPU ----------
     The SVG is one step wider than its window. After each reading we
     redraw it and slide it left by exactly one step over the next
     0.7 s. When the next reading arrives the slide resets and the data
     shifts by one point, so the motion is seamless. */
  function drawGraph(g) {
    if (!g.w || !g.h) return;
    let data, val, y;
    if (g.type === "fps") {
      data = S.frames; val = (d) => d.f;
      y = (f) => (g.h - 4) - (clamp(f, 0, TARGET) / TARGET) * (g.h - 12);
    } else {
      data = S.memHist; val = (d) => d;
      y = (m) => g.h - 2 - (m / 100) * (g.h - 4);
    }
    const step = g.w / (data.length - 2);
    const width = g.w + step;
    g.svg.setAttribute("width", f1(width));
    g.svg.setAttribute("height", g.h);
    g.svg.setAttribute("viewBox", `0 0 ${f1(width)} ${g.h}`);
    g.ln.setAttribute("points", data.map((d, i) => `${f1(i * step)},${f1(y(val(d)))}`).join(" "));
    if (g.anim) g.anim.cancel();
    if (reduce) {
      g.svg.style.transform = `translate3d(${-step.toFixed(2)}px, 0, 0)`;
    } else {
      g.anim = g.svg.animate(
        [{ transform: "translate3d(0, 0, 0)" }, { transform: `translate3d(${-step.toFixed(2)}px, 0, 0)` }],
        { duration: TICK, easing: "linear", fill: "forwards" });   // constant speed is correct for a live graph
    }
  }

  /* =========================================================
     3. Elements
     ========================================================= */
  const el = {
    nav: $("#nav"), navToggle: $("#nav-toggle"), menu: $("#menu"),
    navLinks: $$(".nav-links a"), navInd: $(".nav-ind"),
    progress: $(".progress"),
    heroStage: $("#hero-stage"), stageScroll: $(".stage-scroll"), stageGlow: $(".stage-glow"),
    heroHud: $("#hero-hud"), heroPill: $("#hero-pill"),
    modesHud: $("#modes-hud"), modesStage: $("#modes-stage"), menubar: $("#menubar"), legend: $("#legend"),
    side: $("#modes-side"), modeHead: $("#mode-head"), readings: $("#readings"),
    tabs: $$(".segmented button"), segInd: $(".seg-ind"),
    gaugeBox: $("#gauge-box"), needle: $("#gauge-needle"), gaugeValue: $("#gauge-value"),
    marquee: $(".marquee"),
    photo: $(".maker-photo img"), photoCover: $(".photo-cover")
  };

  /* =========================================================
     4. Modes: switcher, explanations and two-way highlights
     ========================================================= */
  // id: [title, units shown, what it means]
  const READINGS = {
    rate: ["Frame rate", ["fps"], "Frames your Mac draws to the screen each second, shown at all times. In a game, that's the game's frame rate, up to your display's refresh rate."],
    cpuUse: ["CPU use", ["%"], "How busy the processor is right now, across all its cores."],
    gpuUse: ["GPU use", ["%"], "How busy the graphics chip is right now."],
    hitch: ["Hitches", [], "How many frames took more than twice as long as the target since the game started."],
    fps: ["FPS", ["fps", "ms"], "Frame rate with its average, 1% low (your slowest 1% of frames, the stutter you actually feel), frame time and hitches, over a 60-second history scaled to your display. The dashed line is the refresh target."],
    app: ["App", ["GB", "%"], "The app in front, its memory, and its own share of GPU and CPU."],
    gpu: ["GPU", ["W", "°C", "%", "GHz"], "Power, temperature and load, plus clock speed. The notch on the bar is the redline at 88%. Columns keep their place as numbers change."],
    cpu: ["CPU", ["W", "°C", "%", "GHz"], "Power, temperature and load, plus a live meter for every core. A core type's GHz is weighted by how busy its cores are."],
    power: ["Power", ["W"], "Neural Engine power, and the whole chip's draw split into CPU, GPU and Neural Engine."],
    cost: ["Energy cost", ["€/h", "€/kWh"], `What the whole chip's draw costs you per hour, at ${PLACE}'s electricity price with taxes included (${KWH.toFixed(2)} €/kWh). It moves with the wattage above.`],
    thermal: ["Thermal headroom", ["%"], "How much room your Mac has before heat starts to slow it down, with macOS's thermal state."],
    mem: ["Memory", ["%", "GB"], "Memory in use, physical and swap, and memory pressure with a 30-second graph on a fixed 0–100 scale."],
    storage: ["Storage", ["GB", "MB/s"], "Your drive's free space, and live read and write speed."],
    fans: ["Fans", ["rpm"], "Each fan's speed against its maximum."],
    battery: ["Battery", ["W", "°C", "%"], "Power source and flow, battery temperature and charge."],
    sys: ["System", ["Hz"], "Game resolution, refresh rate, Game Mode, thermal state, macOS, chip and core counts. With no game drawing, resolution shows a dash."]
  };
  const DETAILED_TITLES = { gpu: "Graphics", cpu: "Processor" };
  // Readings that show more in Detailed get their own explanation there
  const DETAILED_READINGS = {
    cost: ["Energy cost", ["€/h", "€", "Wh", "€/kWh"], `What the whole chip's draw costs you: per hour right now, for 100 hours of play at this rate, and the energy and money this session has used so far. Priced at ${PLACE}'s electricity rate with taxes included (${KWH.toFixed(2)} €/kWh).`]
  };
  const MODES = {
    fps: {
      name: "FPS", tpl: () => tplPill(false), legend: [],
      blurb: "One small capsule with the numbers that matter most while you play. Point at any part to see what it shows.",
      list: ["rate", "cpuUse", "gpuUse", "hitch"]
    },
    balanced: {
      name: "Balanced", tpl: tplBalanced, legend: ["target", "redline", "core"],
      blurb: "The essentials while you play: frames, the chip's power and heat, what it costs to run, memory, fans and battery.",
      list: ["fps", "gpu", "cpu", "power", "cost", "mem", "fans", "battery"]
    },
    detailed: {
      name: "Detailed", tpl: tplDetailed, legend: ["target", "redline", "core"],
      blurb: "Everything Redline can read, grouped like an instrument panel. For tuning settings and tracking down stutter.",
      list: ["app", "fps", "gpu", "cpu", "power", "cost", "thermal", "mem", "storage", "fans", "battery", "sys"]
    }
  };
  const LEGEND = {
    target: `<span><i class="lg lg-dash"></i>Refresh target</span>`,
    redline: `<span><i class="lg lg-notch"></i>Redline (88%)</span>`,
    core: `<span><i class="lg lg-core"></i>Core load</span>`
  };

  let mode = "balanced";
  let hl = null;
  let switchToken = 0;
  let segPrev = null;

  const info = (id) => {
    const [title, tags, text] = (mode === "detailed" && DETAILED_READINGS[id]) || READINGS[id];
    return [mode === "detailed" && DETAILED_TITLES[id] ? DETAILED_TITLES[id] : title, tags, text];
  };

  function renderReadings() {
    const m = MODES[mode];
    el.modeHead.innerHTML = `<div class="mh-top"><h3>${m.name}</h3><span class="count">${m.list.length} readings</span></div><p>${m.blurb}</p>`;
    el.readings.innerHTML = m.list.map((id) => {
      const [t, tags, p] = info(id);
      const chips = tags.length ? `<span class="tags">${tags.map((x) => `<span>${x}</span>`).join("")}</span>` : "";
      return `<li data-sec="${id}"><h3><span>${t}</span>${chips}</h3><p>${p}</p></li>`;
    }).join("");
    el.legend.innerHTML = m.legend.map((x) => LEGEND[x]).join("");
  }

  /* Sliding switch indicator, animated with FLIP so only transform moves */
  function moveIndicator(animate) {
    const active = el.tabs.find((b) => b.dataset.mode === mode);
    if (!active) return;
    const x = active.offsetLeft, w = active.offsetWidth;
    const ind = el.segInd;
    const to = `translate3d(${x}px, 0, 0)`;
    ind.style.transition = "none";
    ind.style.width = `${w}px`;
    if (animate && segPrev && !reduce) {
      // start where the old tab was (scaled to its width), then glide
      ind.style.transform = `translate3d(${segPrev.x}px, 0, 0) scaleX(${(segPrev.w / w).toFixed(4)})`;
      void ind.offsetWidth;
      ind.style.transition = "";
      ind.style.transform = to;
    } else {
      ind.style.transform = to;
      void ind.offsetWidth;
      ind.style.transition = "";
    }
    segPrev = { x, w };
  }

  function setHighlight(id) {
    if (hl === id) return;
    hl = id;
    el.modesHud.classList.toggle("has-hl", !!id);
    $$("[data-sec]", el.modesHud).forEach((s) => s.classList.toggle("hl", s.dataset.sec === id));
    el.readings.classList.toggle("has-hl", !!id);
    $$("li", el.readings).forEach((li) => li.classList.toggle("active", li.dataset.sec === id));
  }

  /* FPS mode: the capsule is wider than the stage on smaller screens, so it shrinks to fit
     (CSS zoom, callouts included; set on render and resize, never animated). Above phone size
     it can also be shown larger: whichever size reads bigger once it fits wins. */
  function fitPill(pill) {
    const hud = el.modesHud;
    const cs = getComputedStyle(el.modesStage);
    const room = el.modesStage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 8;   // 8 px for a wider number
    hud.style.setProperty("--pill-fit", "1");
    const size = (large) => {
      hud.classList.toggle("pill-large", large);
      const scale = Math.min(1, room / pill.offsetWidth);
      return { large, scale, text: scale * parseFloat(getComputedStyle(pill).fontSize) };
    };
    const sizes = matchMedia("(min-width: 621px)").matches ? [size(true), size(false)] : [size(false)];
    const best = sizes.reduce((a, b) => (b.text > a.text ? b : a));
    hud.classList.toggle("pill-large", best.large);
    hud.style.setProperty("--pill-fit", best.scale.toFixed(3));
  }

  /* FPS mode: label each part of the capsule with a callout line.
     Uses layout offsets (not transformed rects), measured once per render. */
  function placeCallouts() {
    const pill = $(".hud-pill", el.modesHud);
    if (!pill) return;
    fitPill(pill);
    let box = $(".callouts", el.modesHud);
    if (!box) { box = document.createElement("div"); box.className = "callouts"; box.setAttribute("aria-hidden", "true"); el.modesHud.appendChild(box); }
    box.style.top = `${pill.offsetTop + pill.offsetHeight}px`;
    box.innerHTML = $$(".pp", pill).map((p, i) => {
      const x = p.offsetLeft + p.offsetWidth / 2;
      return `<div class="callout d${i % 2 ? 2 : 1}" data-sec="${p.dataset.sec}" style="left:${x.toFixed(1)}px"><i></i><span>${READINGS[p.dataset.sec][0]}</span></div>`;
    }).join("");
  }

  function renderModeHud() {
    el.modesHud.innerHTML = MODES[mode].tpl();
    el.modesHud.classList.toggle("is-pill", mode === "fps");
    el.modesStage.classList.toggle("pill-mode", mode === "fps");
    bind(el.modesHud);
    update(el.modesHud);
    if (mode === "fps") placeCallouts();
    renderReadings();
  }

  async function setMode(next, animate = true) {
    const token = ++switchToken;
    mode = next;
    setHighlight(null);
    el.tabs.forEach((b) => b.setAttribute("aria-selected", String(b.dataset.mode === mode)));
    moveIndicator(animate);

    const canAnimate = animate && !reduce;
    if (canAnimate) {
      await Promise.all([
        el.modesHud.animate(
          [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translate3d(0, 12px, 0) scale(.98)" }],
          { duration: 220, easing: EASE_IN, fill: "forwards" }).finished,
        el.side.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: EASE_IN, fill: "forwards" }).finished
      ]).catch(() => {});
      if (token !== switchToken) return;
    }

    renderModeHud();

    if (canAnimate) {
      el.modesHud.getAnimations().forEach((a) => a.cancel());
      el.side.getAnimations().forEach((a) => a.cancel());
      el.modesHud.animate(
        [{ opacity: 0, transform: "translate3d(0, -8px, 0) scale(.985)" }, { opacity: 1, transform: "none" }],
        { duration: 700, easing: EASE_OUT });
      $$(".sec, .pp, .callout", el.modesHud).forEach((s, i) => s.animate(
        [{ opacity: 0, transform: "translate3d(0, 8px, 0)" }, { opacity: 1, transform: "none" }],
        { duration: 600, delay: 60 + i * 40, easing: EASE_OUT, fill: "backwards" }));
      [el.modeHead, ...$$("li", el.readings)].forEach((n, i) => n.animate(
        [{ opacity: 0, transform: "translate3d(0, 14px, 0)" }, { opacity: 1, transform: "none" }],
        { duration: 650, delay: i * 45, easing: EASE_OUT, fill: "backwards" }));
    }
  }

  el.tabs.forEach((b) => b.addEventListener("click", () => { if (b.dataset.mode !== mode) setMode(b.dataset.mode); }));

  // Point at a stat in the HUD -> it lights up and its description is highlighted
  el.modesHud.addEventListener("pointerover", (e) => {
    const s = e.target.closest("[data-sec]");
    if (s) setHighlight(s.dataset.sec);
  }, { passive: true });
  el.modesHud.addEventListener("pointerleave", () => setHighlight(null), { passive: true });
  el.modesHud.addEventListener("click", (e) => {      // touch screens: tap to toggle
    const s = e.target.closest("[data-sec]");
    if (s && !finePointer) setHighlight(hl === s.dataset.sec ? null : s.dataset.sec);
  });
  // Point at a description -> its stat lights up
  el.readings.addEventListener("pointerover", (e) => {
    const li = e.target.closest("li");
    if (li) setHighlight(li.dataset.sec);
  }, { passive: true });
  el.readings.addEventListener("pointerleave", () => setHighlight(null), { passive: true });
  el.readings.addEventListener("click", (e) => {
    const li = e.target.closest("li");
    if (li) setHighlight(hl === li.dataset.sec ? null : li.dataset.sec);
  });

  /* =========================================================
     5. Navigation: hide on scroll, active section, mobile menu
     ========================================================= */
  let menuOpen = false;

  function setMenu(open) {
    menuOpen = open;
    root.classList.toggle("menu-open", open);
    el.menu.classList.toggle("open", open);
    el.navToggle.setAttribute("aria-expanded", String(open));
    el.navToggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    el.menu.setAttribute("aria-hidden", String(!open));
    el.menu.toggleAttribute("inert", !open);
    if (open) el.nav.classList.remove("hide");
  }
  el.navToggle.addEventListener("click", () => setMenu(!menuOpen));
  $$("a", el.menu).forEach((a, i) => { a.style.setProperty("--i", i); a.addEventListener("click", () => setMenu(false)); });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && menuOpen) { setMenu(false); el.navToggle.focus(); } });
  matchMedia("(min-width: 981px)").addEventListener?.("change", (e) => { if (e.matches && menuOpen) setMenu(false); });

  // Active-section indicator under the nav links
  let activeLink = null;
  function placeNavInd() {
    el.navLinks.forEach((a) => a.classList.toggle("active", a === activeLink));
    if (!activeLink || !activeLink.offsetWidth) { el.navInd.classList.remove("on"); return; }
    el.navInd.style.transform = `translate3d(${activeLink.offsetLeft}px, 0, 0) scaleX(${(activeLink.offsetWidth / 100).toFixed(3)})`;
    el.navInd.classList.add("on");
  }
  const navTargets = el.navLinks.map((a) => $(a.getAttribute("href"))).filter(Boolean);
  const sectionIO = new IntersectionObserver((entries) => {
    entries.sort((a, b) => a.isIntersecting - b.isIntersecting).forEach((en) => {
      const link = el.navLinks.find((a) => a.getAttribute("href") === `#${en.target.id}`);
      if (en.isIntersecting) activeLink = link;
      else if (activeLink === link) activeLink = null;
    });
    placeNavInd();
  }, { rootMargin: "-45% 0px -50% 0px" });
  navTargets.forEach((s) => sectionIO.observe(s));

  // Anchor links scroll natively (smooth via CSS). Placeholder links ("#") do nothing,
  // and the nav stays put while the page glides to a section you picked.
  let keepNavUntil = 0;
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    if (a.getAttribute("href") === "#") { e.preventDefault(); return; }
    keepNavUntil = performance.now() + 1400;
    el.nav.classList.remove("hide");
  });

  /* =========================================================
     6. Scroll: one batched handler, no hijacking
     ========================================================= */
  let lastY = scrollY;
  let maxScroll = 1;
  const measureDoc = () => { maxScroll = Math.max(1, root.scrollHeight - innerHeight); };

  const visible = { hero: true, modes: false, gauge: false, marquee: false };

  const onScroll = perFrame(() => {
    const y = scrollY;
    const dy = y - lastY;
    el.nav.classList.toggle("scrolled", y > 30);
    // Hide on scroll down, show on scroll up. Ignore big jumps (restored position, keyboard End)
    // and scrolling caused by a link you just clicked.
    if (!menuOpen && Math.abs(dy) > 4 && Math.abs(dy) < innerHeight && performance.now() > keepNavUntil) {
      el.nav.classList.toggle("hide", dy > 0 && y > 500);
    }

    if (!scrollTimeline || reduce) el.progress.style.transform = `scaleX(${(y / maxScroll).toFixed(4)})`;
    if (!scrollTimeline && !reduce && y < innerHeight * 1.2) {
      el.stageScroll.style.transform = `translate3d(0, ${(y * 0.06).toFixed(1)}px, 0)`;
    }
    lastY = y;
  });
  addEventListener("scroll", () => { scrollGen++; onScroll(); }, { passive: true });

  /* =========================================================
     7. Pointer effects (fine pointers on capable devices only)
     ========================================================= */
  function spotlight(card) {
    const spot = document.createElement("span");
    spot.className = "spot";
    card.prepend(spot);
    let rect = null, gen = -1;
    const move = perFrame((e) => {
      if (!rect || gen !== scrollGen) { rect = card.getBoundingClientRect(); gen = scrollGen; }
      spot.style.transform = `translate3d(${(e.clientX - rect.left).toFixed(1)}px, ${(e.clientY - rect.top).toFixed(1)}px, 0)`;
    });
    card.addEventListener("pointerenter", (e) => { rect = null; card.classList.add("lit"); move(e); }, { passive: true });
    card.addEventListener("pointermove", move, { passive: true });
    card.addEventListener("pointerleave", () => card.classList.remove("lit"), { passive: true });
  }

  function magnetic(btn) {
    let rect = null, gen = -1;
    const move = perFrame((e) => {
      if (!rect || gen !== scrollGen) { rect = btn.getBoundingClientRect(); gen = scrollGen; }
      const dx = e.clientX - (rect.left + rect.width / 2), dy = e.clientY - (rect.top + rect.height / 2);
      btn.style.translate = `${(dx * 0.18).toFixed(1)}px ${(dy * 0.28).toFixed(1)}px`;
    });
    btn.addEventListener("pointerenter", () => { rect = null; }, { passive: true });
    btn.addEventListener("pointermove", move, { passive: true });
    btn.addEventListener("pointerleave", () => { btn.style.translate = ""; }, { passive: true });
  }

  function heroParallax() {
    const hero = $(".hero");
    const depthEls = $$("[data-depth]", el.heroStage).map((n) => [n, +n.dataset.depth]);
    const target = { x: 0, y: 0, gx: 420, gy: 120 };
    const cur = { x: 0, y: 0, gx: 420, gy: 120 };
    let rect = null, gen = -1, running = false;

    function step() {
      cur.x = lerp(cur.x, target.x, 0.07);
      cur.y = lerp(cur.y, target.y, 0.07);
      cur.gx = lerp(cur.gx, target.gx, 0.12);
      cur.gy = lerp(cur.gy, target.gy, 0.12);
      for (const [n, d] of depthEls) n.style.transform = `translate3d(${(cur.x * d).toFixed(2)}px, ${(cur.y * d).toFixed(2)}px, 0)`;
      el.heroStage.style.transform = `rotateX(${(-cur.y * 3).toFixed(3)}deg) rotateY(${(cur.x * 4).toFixed(3)}deg)`;
      el.stageGlow.style.transform = `translate3d(${cur.gx.toFixed(1)}px, ${cur.gy.toFixed(1)}px, 0)`;
      const settled = Math.abs(cur.x - target.x) < 0.0005 && Math.abs(cur.y - target.y) < 0.0005 &&
        Math.abs(cur.gx - target.gx) < 0.3 && Math.abs(cur.gy - target.gy) < 0.3;
      if (settled || !visible.hero) running = false; else requestAnimationFrame(step);
    }
    const start = () => { if (!running) { running = true; requestAnimationFrame(step); } };

    hero.addEventListener("pointermove", (e) => {
      target.x = (e.clientX / innerWidth) * 2 - 1;
      target.y = (e.clientY / innerHeight) * 2 - 1;
      if (!rect || gen !== scrollGen) { rect = el.heroStage.getBoundingClientRect(); gen = scrollGen; }
      target.gx = e.clientX - rect.left;
      target.gy = e.clientY - rect.top;
      start();
    }, { passive: true });
    hero.addEventListener("pointerleave", () => { target.x = 0; target.y = 0; start(); }, { passive: true });
  }

  if (pointerFx && !reduce) {
    heroParallax();
    $$("[data-spotlight]").forEach(spotlight);
    $$(".btn:not(.btn-block)").forEach(magnetic);
  }

  /* =========================================================
     8. Reveals, headline words, counters
     ========================================================= */
  function splitWords(node, counter) {
    [...node.childNodes].forEach((child) => {
      if (child.nodeType === 3) {
        const frag = document.createDocumentFragment();
        child.textContent.split(/(\s+)/).forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(" ")); return; }
          const w = document.createElement("span");
          w.className = "w";
          const inner = document.createElement("span");
          inner.textContent = part;
          inner.style.setProperty("--i", counter.i++);
          w.appendChild(inner);
          frag.appendChild(w);
        });
        child.replaceWith(frag);
      } else if (child.nodeType === 1 && child.tagName !== "BR") {
        splitWords(child, counter);
      }
    });
  }
  $$("[data-split]").forEach((h) => splitWords(h, { i: 0 }));
  $$(".feature").forEach((f, i) => f.style.setProperty("--d", `${(i % 3) * 100}ms`));

  function countUp(node) {
    const to = +node.dataset.count;
    if (reduce) { node.textContent = to; return; }
    const start = performance.now(), dur = 1500;
    node.textContent = "0";
    const stepFn = (now) => {
      const t = clamp((now - start) / dur, 0, 1);
      node.textContent = Math.round(to * (t === 1 ? 1 : 1 - Math.pow(2, -10 * t)));
      if (t < 1) requestAnimationFrame(stepFn);
    };
    requestAnimationFrame(stepFn);
  }

  function startReveals() {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        en.target.classList.add("in");
        $$("[data-count]", en.target).forEach(countUp);
        io.unobserve(en.target);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
    $$(".reveal, [data-split]").forEach((n) => io.observe(n));
  }

  /* =========================================================
     9. Thermal gauge (HTML needle, rotated on the GPU)
     ========================================================= */
  let gaugeShown = 0, gaugeTween = 0;
  function setGauge(t) {
    el.needle.style.transform = `rotate(${(-90 + t * 1.8).toFixed(1)}deg)`;
    const from = gaugeShown, to = t;
    gaugeShown = t;
    cancelAnimationFrame(gaugeTween);
    if (reduce || Math.abs(to - from) < 8) { el.gaugeValue.textContent = `${Math.round(100 - to)}%`; return; }
    const start = performance.now(), dur = 1400;          // count along with a big sweep
    const stepFn = (now) => {
      const p = clamp((now - start) / dur, 0, 1), e = 1 - Math.pow(1 - p, 4);
      el.gaugeValue.textContent = `${Math.round(100 - lerp(from, to, e))}%`;
      if (p < 1) gaugeTween = requestAnimationFrame(stepFn);
    };
    gaugeTween = requestAnimationFrame(stepFn);
  }

  /* =========================================================
     10. Accordion (FAQ)
     ========================================================= */
  $$(".faq details").forEach((d) => {
    const summary = $("summary", d), body = $(".faq-body", d);
    let anim = null, closing = false;
    summary.addEventListener("click", (e) => {
      if (reduce) return;                       // native, instant
      e.preventDefault();
      if (anim) anim.cancel();
      if (!d.open || closing) {
        closing = false;
        d.classList.remove("closing");
        d.open = true;
        const h = body.offsetHeight;
        anim = body.animate([{ height: "0px", opacity: 0 }, { height: `${h}px`, opacity: 1 }], { duration: 520, easing: EASE });
        anim.onfinish = () => { anim = null; };
      } else {
        closing = true;
        d.classList.add("closing");
        const h = body.offsetHeight;
        anim = body.animate([{ height: `${h}px`, opacity: 1 }, { height: "0px", opacity: 0 }], { duration: 380, easing: "cubic-bezier(.65, 0, .35, 1)" });
        anim.onfinish = () => { d.open = false; d.classList.remove("closing"); closing = false; anim = null; };
      }
    });
  });

  /* =========================================================
     11. Donations
     The money never touches this site: the button opens the payment
     provider's own secure checkout (Stripe, PayPal or Ko-fi), set up
     in js/config.js.
     ========================================================= */
  const CURRENCY = String(DONATIONS.currency || "USD").toUpperCase();
  const MIN_AMOUNT = 1, MAX_AMOUNT = 10000;
  const money = (n) => {
    try { return new Intl.NumberFormat("en", { style: "currency", currency: CURRENCY, maximumFractionDigits: 0, minimumFractionDigits: 0 }).format(n); }
    catch (e) { return `${n} ${CURRENCY}`; }
  };
  const SYMBOL = (() => {
    try { return new Intl.NumberFormat("en", { style: "currency", currency: CURRENCY }).formatToParts(0).find((p) => p.type === "currency").value; }
    catch (e) { return CURRENCY; }
  })();
  $$(".cur").forEach((n) => { n.textContent = SYMBOL; });

  const AMOUNTS = (Array.isArray(DONATIONS.amounts) ? DONATIONS.amounts : [3, 5, 10, 25])
    .map(Number).filter((n) => n >= MIN_AMOUNT && n <= MAX_AMOUNT);
  if (!AMOUNTS.length) AMOUNTS.push(3, 5, 10, 25);

  const chipBox = $(".chips");
  const other = $("#donate-other");
  const otherWrap = $(".chip-other");
  const donateBtn = $("#donate-btn");
  const donateMsg = $("#donate-msg");
  const donateNeedle = $(".donate-needle");
  const DEFAULT_MSG = donateMsg.textContent;

  // Build the amount buttons from the settings
  $$(".chip", chipBox).forEach((c) => c.remove());
  AMOUNTS.forEach((a) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "chip"; b.dataset.amount = a;
    b.setAttribute("role", "radio"); b.setAttribute("aria-checked", "false");
    b.textContent = money(a);
    chipBox.insertBefore(b, otherWrap);
  });
  const chips = $$(".chip", chipBox);
  let amount = AMOUNTS[Math.min(1, AMOUNTS.length - 1)];

  function setMsg(text, isError) {
    if (donateMsg.textContent === text && donateMsg.classList.contains("err") === !!isError) return;
    donateMsg.textContent = text;
    donateMsg.classList.toggle("err", !!isError);
    if (!reduce) donateMsg.animate([{ opacity: 0, transform: "translate3d(0, 4px, 0)" }, { opacity: 1, transform: "none" }], { duration: 350, easing: EASE });
  }
  function setAmount(n) {
    amount = n;
    donateBtn.textContent = n >= MIN_AMOUNT ? `Donate ${money(n)}` : "Donate";
    otherWrap.classList.remove("invalid");
    setMsg(DEFAULT_MSG, false);
    donateNeedle.style.transform = `rotate(${(-137 + clamp(n / 50, 0, 1) * 137).toFixed(1)}deg)`;  // watermark needle climbs with the amount
  }
  function selectChip(c) {
    chips.forEach((x) => { x.classList.toggle("on", x === c); x.setAttribute("aria-checked", String(x === c)); });
  }
  chips.forEach((c) => c.addEventListener("click", () => {
    selectChip(c);
    otherWrap.classList.remove("on");
    other.value = "";
    setAmount(+c.dataset.amount);
  }));
  other.addEventListener("input", () => {
    selectChip(null);
    otherWrap.classList.add("on");
    setAmount(Math.floor(parseFloat(other.value) || 0));
  });

  // Where the button should send the visitor, or null if donations aren't set up yet
  const isLink = (u) => typeof u === "string" && /^https:\/\/\S+$/.test(u.trim());
  const handle = (s) => String(s || "").trim().replace(/^@/, "").replace(/^https?:\/\/[^/]+\//i, "").replace(/^paypalme\//i, "").split(/[/?#]/)[0];
  function checkout() {
    const provider = String(DONATIONS.provider || "").toLowerCase();
    if (provider === "stripe") {
      const links = DONATIONS.stripe || {};
      const fixed = links[amount];
      if (isLink(fixed)) return { url: fixed.trim(), note: "Opening secure checkout…" };
      if (isLink(links.other)) return { url: links.other.trim(), note: `Opening secure checkout. Enter ${money(amount)} there.` };
      return null;
    }
    if (provider === "paypal" && handle(DONATIONS.paypal)) {
      return { url: `https://paypal.me/${encodeURIComponent(handle(DONATIONS.paypal))}/${amount}${CURRENCY}`, note: "Opening PayPal…" };
    }
    if (provider === "kofi" && handle(DONATIONS.kofi)) {
      return { url: `https://ko-fi.com/${encodeURIComponent(handle(DONATIONS.kofi))}`, note: `Opening Ko-fi. Choose ${money(amount)} there.` };
    }
    return null;
  }

  donateBtn.addEventListener("click", () => {
    if (!(amount >= MIN_AMOUNT) || amount > MAX_AMOUNT) {
      otherWrap.classList.remove("invalid");
      void otherWrap.offsetWidth;                 // restart the nudge
      otherWrap.classList.add("invalid");
      setMsg(`Enter an amount from ${money(MIN_AMOUNT)} to ${money(MAX_AMOUNT)}.`, true);
      other.focus();
      return;
    }
    const c = checkout();
    if (!c) { setMsg("Donations open soon. Thank you for wanting to help.", false); return; }
    setMsg(c.note, false);
    const win = window.open(c.url, "_blank");
    if (win) win.opener = null;                   // the checkout page can't reach back into this one
    else location.href = c.url;                   // pop-up blocked: go there in this tab
  });

  // Start on the second amount (or the only one)
  selectChip(chips[Math.min(1, chips.length - 1)]);
  setAmount(amount);

  /* After paying, Stripe can send people back to  your-site/?thanks=1#donate
     and we say thank you with a small toast. */
  function thankYou() {
    const params = new URLSearchParams(location.search);
    if (!params.has("thanks")) return;
    params.delete("thanks");
    const q = params.toString();
    history.replaceState(null, "", location.pathname + (q ? `?${q}` : "") + location.hash);
    const t = document.createElement("div");
    t.className = "toast";
    t.setAttribute("role", "status");
    t.innerHTML = `${glyph(28)}<div class="toast-text"><strong>Thank you for supporting Redline.</strong><span>Your donation keeps the needle moving.</span></div>` +
      `<button class="toast-x" type="button" aria-label="Close"><span></span><span></span></button>`;
    document.body.appendChild(t);
    requestAnimationFrame(() => requestAnimationFrame(() => t.classList.add("show")));
    let timer = 0;
    const close = () => { clearTimeout(timer); t.classList.remove("show"); setTimeout(() => t.remove(), 800); };
    t.querySelector(".toast-x").addEventListener("click", close);
    timer = setTimeout(close, 9000);
  }

  /* =========================================================
     12. Photo reveal
     ========================================================= */
  if (el.photo) {
    const done = () => { el.photo.classList.add("loaded"); el.photoCover.classList.add("done"); };
    if (el.photo.complete && el.photo.naturalWidth) done();
    else { el.photo.addEventListener("load", done, { once: true }); el.photo.addEventListener("error", done, { once: true }); }
  }

  /* =========================================================
     13. Visibility, readings loop, resize
     ========================================================= */
  const visIO = new IntersectionObserver((entries) => entries.forEach((en) => {
    const key = en.target.dataset.vis;
    const was = visible[key];
    visible[key] = en.isIntersecting;
    if (key === "marquee") el.marquee.classList.toggle("paused", !en.isIntersecting);
    if (key === "gauge") setGauge(en.isIntersecting ? S.thermal : 0);
    if (en.isIntersecting && !was) {
      if (key === "hero") { update(el.heroHud); update(el.heroPill); }
      if (key === "modes") { update(el.modesHud); update(el.menubar); }
    }
  }));
  [[el.heroStage, "hero"], [el.modesStage, "modes"], [el.gaugeBox, "gauge"], [el.marquee, "marquee"]]
    .forEach(([n, key]) => { if (n) { n.dataset.vis = key; visIO.observe(n); } });

  function readingsTick() {
    if (document.hidden) return;
    tick();
    freshValues();
    if (visible.hero) { update(el.heroHud); update(el.heroPill); }
    if (visible.modes) { update(el.modesHud); update(el.menubar); }
    if (visible.gauge) setGauge(S.thermal);
  }

  const onResize = perFrame(() => {
    measureDoc();
    [el.heroHud, el.heroPill, el.modesHud].forEach((r) => {
      const b = bindings.get(r);
      if (b) { measureGraphs(b); b.graphs.forEach(drawGraph); }
    });
    moveIndicator(false);
    placeNavInd();
    if (mode === "fps") placeCallouts();
  });
  addEventListener("resize", onResize, { passive: true });
  if ("ResizeObserver" in window) new ResizeObserver(measureDoc).observe(document.body);

  /* =========================================================
     14. Start
     ========================================================= */
  $("#year").textContent = new Date().getFullYear();
  el.heroHud.innerHTML = tplHero();
  el.heroPill.innerHTML = tplPill(true);
  bind(el.heroHud); bind(el.heroPill); bind(el.menubar);
  update(el.menubar);
  update(el.heroHud); update(el.heroPill);
  setMode("balanced", false);
  measureDoc();
  onScroll();
  setInterval(readingsTick, reduce ? 2000 : TICK);

  // Entrance: wait briefly for fonts so text doesn't jump, never longer than 450 ms
  let started = false;
  const ready = () => {
    if (started) return;
    started = true;
    root.classList.add("ready");
    requestAnimationFrame(startReveals);
    setTimeout(thankYou, reduce ? 0 : 600);
    moveIndicator(false);
    placeNavInd();
  };
  if (document.fonts && document.fonts.ready) {
    Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 450))]).then(ready);
  } else ready();
})();
