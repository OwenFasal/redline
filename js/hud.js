/* =========================================================
   RedLine website: the HUD

   The HUD shown on the page: its templates, the simulated readings
   that drive it, what each reading means (the Modes section's list)
   and the demo loop. js/main.js places it on the page through
   window.RedLineHUD. Load order: config.js, hud.js, main.js.
   Its styles are in css/hud.css.

   The templates are the spec the app copies (RedLine 2.0:
   HUDViews.swift, HUDParts.swift). Sizes are CSS px = the app's points.

   Timing is the app's: a reading every 250 ms (2 s with reduced
   motion, each update bringing in the readings in between); bars and
   the power split glide for 80 ms, core meters and the needle step
   (css/hud.css); a graph slides one step per new point, at a constant
   speed.

   Performance rules:
   - The loop runs only while the tab is visible and a HUD is on
     screen: every container handed to bind() or watch() is observed.
     Otherwise no timer runs at all.
   - Each reading writes only the text that changed; bars, meters and
     the power split move with transforms; a graph is drawn only when
     it has a new point, then slid sideways by the GPU.
   ========================================================= */

(() => {
  "use strict";

  const strip = (s) => String(s).replace(/[<>&"]/g, "").trim();

  /* ---------- Settings live in js/config.js ---------- */
  const ENERGY = (window.REDLINE_CONFIG && window.REDLINE_CONFIG.energy) || {};
  const KWH = Number(ENERGY.pricePerKWh) > 0 ? Number(ENERGY.pricePerKWh) : 0.31;   // per kWh (0.31: the app's default)
  const PLACE = strip(ENERGY.place || "");                                          // the app shows it only when set
  const MONEY = (() => {                                                            // "EUR" -> "€", as the app shows it
    const c = strip(ENERGY.currency || "EUR");
    if (!/^[A-Za-z]{3}$/.test(c)) return c || "€";
    try {
      const part = new Intl.NumberFormat("en", { style: "currency", currency: c.toUpperCase(), currencyDisplay: "narrowSymbol" })
        .formatToParts(0).find((p) => p.type === "currency");
      return part ? part.value : c;
    } catch (e) { return c.toUpperCase(); }
  })();

  /* ---------- Environment ---------- */
  const TICK = 250;          // ms between readings, as the app (Readings.tick)
  const SLOW_TICK = 2000;    // ms between readings with reduced motion
  const DT = TICK / 1000;    // seconds each reading stands for
  const STEP = Math.sqrt(TICK / 700);   // the random walks were tuned at 0.7 s a reading
  const TARGET = 120;        // the display's refresh rate (Hz): the FPS target
  const HISTORY = 240;       // readings in the FPS graph: 60 s (Readings.history)
  const MEM_POINTS = 31;     // the pressure graph: 30 s, one point a second

  const mqReduce = matchMedia("(prefers-reduced-motion: reduce)");
  let reduce = mqReduce.matches;

  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const drift = (v, s, a, b) => clamp(v + rand(-s, s) * STEP, a, b);
  const f1 = (n) => n.toFixed(1);

  /* =========================================================
     1. Simulated readings (demo numbers, not real data).
        The Mac: MacBook Pro (14-inch, 2026), M5 Pro with a 15-core
        CPU (5 Super + 10 Performance) and 16-core GPU, 24 GB, two
        fans, on its adapter with charging held at 80%.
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
    rest: 8.4,                                                      // whole Mac minus the chip (display, memory, storage…)
    used: 16.5, memTotal: 24, swap: 0.82,
    memHist: Array.from({ length: MEM_POINTS }, () => rand(40, 55)),   // memory pressure, 0–100
    disk: { free: 612, total: 1000, read: 12.4, write: 1.8 },
    fans: [2700, 2800], fanMax: 6000,
    battery: { temp: 31, charge: 80 },
    hottest: 68,                                                    // °C, the hottest sensor
    thermal: 50.7,                                                  // where `hottest` sits between 30 and 105 °C, 0–100 (the needle)
    appMem: 6.4,
    session: { sec: 5040, wh: 28.4 },                               // RedLine running 1 h 24 m so far
    // What the templates draw (HUDViews.swift: fanless Macs, Macs without a battery, on battery)
    mac: { fans: 2, battery: true, adapter: true, adapterW: 0 }     // adapterW 0: not known, so not shown
  };

  let framesVer = 0, memVer = 0, memClock = 0, secClock = 1;

  function tick() {
    const hitch = Math.random() < 0.035 * TICK / 700;               // about one every 20 s
    const f = hitch ? rand(58, 84) : rand(115.5, 120);
    S.frames.push({ f, h: hitch });
    S.frames.shift();
    framesVer++;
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
    S.rest = drift(S.rest, .3, 7, 10);
    S.used = drift(S.used, .08, 15.8, 17.4);
    S.swap = drift(S.swap, .01, .6, 1.0);
    S.disk.read = drift(S.disk.read, 2, 2, 30);
    S.disk.write = drift(S.disk.write, .5, .2, 6);
    S.fans = S.fans.map((r) => Math.round(drift(r, 40, 2500, 3100) / 10) * 10);
    S.battery.temp = drift(S.battery.temp, .2, 29.5, 33);
    // The hottest single sensor runs a few degrees above the CPU and GPU averages
    S.hottest = clamp(drift(S.hottest, .8, 62, 78), Math.max(S.cpu.t, S.gpu.t) + 3, 105);
    S.thermal = clamp((S.hottest - 30) / 75 * 100, 0, 100);         // Readings.heatPercent
    S.appMem = drift(S.appMem, .03, 6.1, 6.7);
    S.session.sec += DT;
    S.session.wh += soc() * DT / 3600;                              // W × hours = Wh
    if ((memClock += DT) >= 1) {                                    // one pressure point a second
      memClock -= 1;
      S.memHist.push(clamp(S.memHist[S.memHist.length - 1] + rand(-3.6, 3.6), 35, 65));
      S.memHist.shift();
      memVer++;
    }
  }

  function onePercentLow() {
    const sorted = S.frames.map((s) => s.f).sort((a, b) => a - b);
    return Math.round(sorted[Math.floor(sorted.length * 0.01)]);
  }
  const soc = () => S.gpu.w + S.cpu.w + S.ane;                      // the whole chip: CPU + GPU + Neural Engine
  const cost = (wh) => (wh / 1000) * KWH;                           // Wh -> money at the price per kWh
  const two = (n) => String(n).padStart(2, "0");
  const hm = (s) => { const m = Math.floor(s / 60); return `${Math.floor(m / 60)} h ${two(m % 60)} m`; };
  // macOS decides the real state (ProcessInfo.thermalState); the simulated Mac stays Nominal
  const thermalState = () => "Nominal";

  // The menu bar's readings, as the app writes them (RedLineApp.swift, MenuBarReadings): numbers padded
  // with figure spaces so the width never changes, two spaces between groups. Remade once a second.
  const pad = (n, digits) => " ".repeat(Math.max(0, digits - String(n).length)) + n;
  let slow = {};
  function slowValues() {
    slow = {
      menuBar: `${pad(S.fps, 3)} fps  CPU ${pad(S.cpu.l, 3)}% ${pad(S.cpu.t, 2)}°C`,
      clock: new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    };
  }

  function battery() {
    const m = S.mac;
    if (m.adapter) return { flow: "0.0", status: `held at ${S.battery.charge}%` };
    const w = soc() + S.rest;                                       // on battery, the Mac runs from it
    return { flow: `−${f1(w)}`, status: "on battery" };
  }

  function values() {
    let sum = 0;
    for (const s of S.frames) sum += s.f;
    const p = S.memHist[S.memHist.length - 1];
    const chip = soc(), b = battery();
    return {
      fps: S.fps, avg: f1(sum / S.frames.length), low: onePercentLow(), frame: f1(1000 / S.fps), hitches: S.hitches, target: TARGET,
      gpuW: f1(S.gpu.w), gpuT: S.gpu.t, gpuL: S.gpu.l, gpuClock: S.gpu.clock.toFixed(2),
      cpuW: f1(S.cpu.w), cpuT: S.cpu.t, cpuL: S.cpu.l,
      superGhz: f1(S.cpu.superGhz), perfGhz: f1(S.cpu.perfGhz),
      ane: f1(S.ane), soc: f1(chip), mac: f1(chip + S.rest),
      costH: cost(chip).toFixed(4), cost100: cost(chip * 100).toFixed(2), kwh: KWH.toFixed(2),
      sessionTime: hm(S.session.sec), sessionWh: f1(S.session.wh), sessionCost: cost(S.session.wh).toFixed(4),
      mem: Math.round((S.used / S.memTotal) * 100), used: f1(S.used), memTotal: S.memTotal, swap: S.swap.toFixed(2),
      pressure: Math.round(p), pressureState: p < 70 ? "Normal" : p < 85 ? "Warning" : "Critical",
      fans: S.fans.join(" · "), fan1: S.fans[0], fan2: S.fans[1],
      battT: Math.round(S.battery.temp), charge: S.battery.charge, flow: b.flow, battStatus: b.status,
      hottest: Math.round(S.hottest), thermalState: thermalState(S.hottest),
      appGpu: Math.max(0, S.gpu.l - 3), appCpu: Math.round(S.cpu.l * .6), appMem: S.appMem.toFixed(2),
      diskFree: S.disk.free, read: f1(S.disk.read), write: f1(S.disk.write),
      menuBar: slow.menuBar, clock: slow.clock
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
  const row = (key, value) => `<div class="r"><span class="k">${key}</span><span>${value}</span></div>`;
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

  // One row per kind of core, fastest first, as macOS names them
  const cpuBlock = (detailed) => `${detailed ? head("PROCESSOR") : ""}${cpuRow()}
    <div class="core-row"><span class="k">Super</span><span>${k("superGhz")}${u("GHz")}</span>${cores("super", 5)}</div>
    <div class="core-row"><span class="k">Performance</span><span>${k("perfGhz")}${u("GHz")}</span>${cores("perf", 10)}</div>`;

  const powerBlock = (detailed) => `${detailed ? head("POWER") : ""}
    ${row("Neural Engine", `${k("ane")}${u("W")}`)}
    ${row("Whole chip", `${k("soc")}${u("W")}`)}
    ${row("Whole Mac", `${k("mac")}${u("W")}`)}
    <div class="stack" data-stack="soc"><i></i><i></i><i></i></div>
    <div class="stack-legend"><span><i class="sw1"></i>CPU</span><span><i class="sw2"></i>GPU</span><span><i class="sw3"></i>Neural Engine</span></div>`;

  // What the whole chip's draw costs at the electricity price
  const costBlock = (detailed) => detailed
    ? `${head("ENERGY COST")}
      ${row("Right now", `${k("costH")}${u(`${MONEY}/h`)}`)}
      ${row("100 hours of play", `${k("cost100")}${u(MONEY)}`)}
      <div class="r"><span class="k">This session <span class="m">${k("sessionTime")}</span></span><span>${k("sessionWh")}${u("Wh")} <span class="m">·</span> ${k("sessionCost")}${u(MONEY)}</span></div>
      ${row("Electricity", `${k("kwh")}${u(`${MONEY}/kWh`)}${PLACE ? ` <span class="m">· ${PLACE}</span>` : ""}`)}`
    : row("Energy cost", `${k("costH")}${u(`${MONEY}/h`)} <span class="m">· ${k("kwh")} ${MONEY}/kWh</span>`);

  const memBlock = (detailed) => `${detailed ? head("MEMORY") : ""}
    ${row("Memory", `${k("mem")}${u("%")}`)}${bar("mem")}
    ${row("Physical", `${k("used")} <span class="m">/ ${k("memTotal")}</span>${u("GB")}`)}
    ${row("Swap", `${k("swap")}${u("GB")}`)}
    ${row("Pressure", `<span class="state">${k("pressureState")}</span> ${k("pressure")}${u("%")}`)}
    ${graph("mem")}`;

  const storageBlock = () => `${head("STORAGE")}
    ${row("Macintosh HD", `${k("diskFree")}${u("GB free")}`)}${bar("disk")}
    <div class="io"><span><span class="k">Read</span> ${k("read")}${u("MB/s")}</span><span><span class="k">Write</span> ${k("write")}${u("MB/s")}</span></div>`;

  // A Mac without fans (MacBook Air) says so instead
  const fansBlock = (detailed) => `${detailed ? head("FANS") : ""}${S.mac.fans
    ? `
    <div class="fan"><span class="fan-id">1</span>${bar("fan1")}<span>${k("fan1")}${u("rpm")}</span></div>
    <div class="fan"><span class="fan-id">2</span>${bar("fan2")}<span>${k("fan2")}${u("rpm")}</span></div>`
    : row("Cooling", `Passive <span class="m">· no fans</span>`)}`;

  // Battery drawn like the one in the macOS menu bar: a soft outline, a slim
  // rounded nub, and a solid level inset from the case on every side.
  const BATT_FULL = 20.5;                                           // level width at 100%
  const battLevel = () => (BATT_FULL * clamp(S.battery.charge, 0, 100) / 100).toFixed(2);
  const battIcon = () => `<svg class="batt" viewBox="0 0 27 13" aria-hidden="true" focusable="false">` +
    `<rect class="batt-case" x=".5" y=".5" width="23.5" height="12" rx="3.8"/>` +
    `<path class="batt-nub" d="M25.5 4.6c.75.2 1.25.95 1.25 1.9s-.5 1.7-1.25 1.9z"/>` +
    `<rect class="batt-lvl" data-batt x="2" y="2" width="${battLevel()}" height="9" rx="2.2"/></svg>`;
  const charge = () => `<span class="batt-row">${k("battT")}${u("°C")}${battIcon()}${k("charge")}${u("%")}</span>`;
  const batteryBlock = (detailed) => {
    const m = S.mac;
    if (!m.battery) return `${detailed ? head("POWER") : ""}${row("Source", "Mains power")}`;   // a desktop Mac
    const source = m.adapter ? "Adapter" : "Battery";
    return detailed
      ? `${head("BATTERY")}
      ${row("Source", m.adapter && m.adapterW ? `Adapter <span class="m">· ${m.adapterW} W</span>` : source)}
      ${row("Flow", `${k("flow")}${u("W")} <span class="m">· ${k("battStatus")}</span>`)}
      <div class="r"><span class="k">Charge</span>${charge()}</div>`
      : `<div class="r"><span class="k">Source · ${source}</span>${charge()}</div>`;
  };

  // The gauge: the hottest sensor between 30 and 105 °C, beside macOS's thermal state
  const thermalBlock = () => `${head("THERMAL")}
    <div class="thermal-row">
      <svg data-gauge viewBox="14 32 68 34" style="width:64px;height:34px;flex:none" aria-hidden="true">
        <path d="M14 66 A34 34 0 0 1 82 66 Z" fill="#fafafa"/>
        <line class="needle" x1="48" y1="66" x2="48" y2="40" stroke="#0b0b0c" stroke-width="4" stroke-linecap="round"/>
        <circle cx="48" cy="66" r="5" fill="#0b0b0c"/></svg>
      <div><div class="k">Hottest sensor</div><div class="th-val">${k("hottest")}${u("°C")} <span class="state">${k("thermalState")}</span></div></div>
    </div>`;

  const appBlock = () => `
    <div class="r"><span><span class="app-name">Game</span> <span class="m">front app</span></span><span>${k("appMem")}${u("GB")}</span></div>
    ${row("Its share", `GPU ${k("appGpu")}${u("%")} <span class="m">·</span> CPU ${k("appCpu")}${u("%")}`)}`;

  // The display the HUD is on (its "looks like" size), then the Mac
  const sysBlock = () => `${head("SYSTEM")}
    <div class="kv">
      <span class="k">Resolution</span><span>1512 × 982</span>
      <span class="k">Refresh rate</span><span>24–120${u("Hz")}</span>
      <span class="k">Thermal</span><span>${k("thermalState")}</span>
      <span class="k">macOS</span><span>27.2.1</span>
      <span class="k">Chip</span><span>M5 Pro</span>
      <span class="k">CPU cores</span><span>5 Super + 10 Perf.</span>
      <span class="k">GPU cores</span><span>16</span>
      <span class="k">Memory</span><span>${k("memTotal")}${u("GB")}</span>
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

  // Hero: a compact Balanced view that fits the stage (site only, not part of the spec)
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
      ${sec("mem", `${row("Memory", `${k("mem")}${u("%")}`)}${bar("mem")}
        <div class="r"><span class="k">Swap <span class="v">${k("swap")}${u("GB")}</span></span><span class="k">Used <span class="v">${k("used")}${u("GB")}</span></span></div>`)}
      ${sec("fans", S.mac.fans ? row("Fans", `${k("fans")}${u("rpm")}`) : fansBlock(false))}
      ${sec("battery", batteryBlock(false))}
    </div>`;

  // Balanced and Detailed: the mode's sections in order (MODES[mode].list, the app's HUDMode.sections)
  const SECTIONS = {
    app: () => sec("app", appBlock()),
    fps: (d) => fpsSection(d),
    gpu: (d) => sec("gpu", gpuBlock(d)),
    cpu: (d) => sec("cpu", cpuBlock(d)),
    power: (d) => sec("power", powerBlock(d)),
    cost: (d) => sec("cost", costBlock(d)),
    thermal: () => sec("thermal", thermalBlock()),
    mem: (d) => sec("mem", memBlock(d)),
    storage: () => sec("storage", storageBlock()),
    fans: (d) => sec("fans", fansBlock(d)),
    battery: (d) => sec("battery", batteryBlock(d)),
    sys: () => sec("sys", sysBlock())
  };
  /* opts.groups (optional): the sections cut into columns, e.g. from horizontalGroups().
     One group, or none, is the usual vertical card. */
  function panel(mode, opts) {
    const d = mode === "detailed";
    const one = (id) => SECTIONS[id](d);
    const groups = opts && Array.isArray(opts.groups) ? opts.groups.filter((g) => g.length) : [];
    if (groups.length < 2) return `<div class="hud">${MODES[mode].list.map(one).join("")}</div>`;
    return `<div class="hud hud-h">${groups.map((g) => `<div class="hud-col">${g.map(one).join("")}</div>`).join("")}</div>`;
  }
  const tplBalanced = (opts) => panel("balanced", opts);
  const tplDetailed = (opts) => panel("detailed", opts);

  /* ---------- The horizontal layout (HUDLayout in HUDViews.swift) ----------
     Columns of 312 px with 8 + hairline + 8 between them. The sections keep
     their order and are cut into as many columns as fit maxWidth (CSS px at
     100%), so the tallest column is as short as it can be; a column more
     must make it at least 4 px shorter. */
  const layoutWidth = (columns) => columns * 312 + Math.max(0, columns - 1) * 17 + 18;

  // Each section's height as the app measures it: on its own, as a column's first section.
  // Call it on a vertical card of the mode; heights don't change with the numbers.
  const sectionHeights = (root) => $$(".sec", root).map((s) => {
    const cs = getComputedStyle(s), h = parseFloat(cs.height);   // unscaled, unlike getBoundingClientRect
    return (cs.boxSizing === "border-box" ? h : h + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + parseFloat(cs.borderTopWidth)) - 4;
  });

  // Cuts 0..n-1 into k runs in order, keeping the largest run's total as small as possible
  function partition(heights, k) {
    const n = heights.length;
    k = Math.max(1, Math.min(k, n));
    const pre = [0];
    heights.forEach((h, i) => pre.push(pre[i] + h));
    const cost = Array.from({ length: k + 1 }, () => new Array(n + 1).fill(Infinity));
    const cut = Array.from({ length: k + 1 }, () => new Array(n + 1).fill(0));
    cost[0][0] = 0;
    for (let j = 1; j <= k; j++)
      for (let i = j; i <= n; i++)
        for (let s = j - 1; s < i; s++) {
          const v = Math.max(cost[j - 1][s], pre[i] - pre[s]);
          if (v < cost[j][i]) { cost[j][i] = v; cut[j][i] = s; }
        }
    const runs = [];
    for (let j = k, end = n; j >= 1; j--) {
      const s = cut[j][end];
      runs.unshift(Array.from({ length: end - s }, (_, i) => s + i));
      end = s;
    }
    return runs;
  }

  function horizontalGroups(mode, heights, maxWidth) {
    const ids = MODES[mode].list;
    let fit = 1;
    while (fit < ids.length && layoutWidth(fit + 1) <= maxWidth) fit++;
    if (fit < 2 || heights.length !== ids.length) return [ids];
    let best = null;
    for (let n = 2; n <= fit; n++) {
      const runs = partition(heights, n);
      const tallest = Math.max(...runs.map((r) => r.reduce((a, i) => a + heights[i], 0)));
      if (!best || tallest < best.h - 4) best = { h: tallest, runs };
    }
    return best.runs.map((r) => r.map((i) => ids[i]));
  }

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
        type: w.dataset.graph, w: 0, h: 0, anim: null, drawn: ""
      }))
    };
    measureGraphs(b);
    bindings.set(hudRoot, b);
    watch(hudRoot);
    return b;
  }
  function measureGraphs(b) { b.graphs.forEach((g) => { g.w = g.wrap.clientWidth; g.h = g.wrap.clientHeight; }); }

  // Values are worked out once per reading and shared by every HUD on the page
  let cache = null;
  const freshValues = () => { cache = { v: values(), bv: barValues() }; return cache; };

  function update(hudRoot) {
    const b = bindings.get(hudRoot);
    if (!b) return;
    if (!slow.clock) slowValues();
    const { v, bv } = cache || freshValues();
    for (const [n, key] of b.keys) {
      if (!(key in v)) continue;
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
      // The needle is drawn pointing up (the middle of the scale) and turned about the hub
      const turn = `rotate(${(S.thermal * 1.8 - 90).toFixed(1)}deg)`;
      b.needles.forEach((n) => { n.style.transform = turn; });
    }
    if (b.batts.length) {
      const w = battLevel();                                        // width, so the rounded ends never stretch
      b.batts.forEach((r) => { if (r.getAttribute("width") !== w) r.setAttribute("width", w); });
    }
    b.graphs.forEach(drawGraph);
  }

  /* ---------- Graphs: drawn once per new point, then glide on the GPU ----------
     The SVG is one step wider than its window. When a point arrives the
     graph is redrawn and slid left by exactly one step until the next
     point is due (FPS: every reading; memory pressure: every second),
     so the line moves at a constant speed with no seams. */
  function drawGraph(g) {
    if (!g.w || !g.h) return;
    const fps = g.type === "fps";
    const stamp = `${fps ? framesVer : memVer} ${g.w} ${g.h}`;
    if (g.drawn === stamp) return;                                  // nothing new: leave the slide running
    g.drawn = stamp;
    let data, val, y;
    if (fps) {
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
    if (g.anim) { g.anim.cancel(); g.anim = null; }
    const end = `translate3d(${-step.toFixed(2)}px, 0, 0)`;
    if (reduce) {
      g.svg.style.transform = end;
    } else {
      g.anim = g.svg.animate([{ transform: "translate3d(0, 0, 0)" }, { transform: end }],
        { duration: fps ? TICK : 1000, easing: "linear", fill: "forwards" });   // constant speed is right for a live graph
    }
  }

  /* =========================================================
     3. What each reading means (listed beside the HUD in Modes)
     ========================================================= */
  const price = `${PLACE ? `${PLACE}, at ` : ""}${KWH.toFixed(2)} ${MONEY}/kWh`;   // as the HUD's Electricity row shows it
  // id: [title, units shown, what it means]
  const READINGS = {
    rate: ["Frame rate", ["fps"], "Frames your Mac draws to the screen each second, shown at all times. In a game, that's the game's frame rate, up to your display's refresh rate."],
    cpuUse: ["CPU use", ["%"], "How busy the processor is right now, across all its cores."],
    gpuUse: ["GPU use", ["%"], "How busy the graphics chip is right now."],
    hitch: ["Hitches", [], "Frames that took more than twice as long as the target, counted since the app in front changed: since the game started."],
    fps: ["FPS", ["fps", "ms"], "Frame rate, shown at all times, with its average, 1% low (your slowest 1% of frames, the stutter you actually feel), frame time and hitches, over a 60-second history scaled to your display. The dashed line is the refresh target."],
    app: ["App", ["GB", "%"], "The app in front, helpers included: its memory, and its own share of GPU and CPU."],
    gpu: ["GPU", ["W", "°C", "%", "GHz"], "Power, temperature and load, plus clock speed. The notch on each bar is the red line at 88%. Columns keep their place as numbers change."],
    cpu: ["CPU", ["W", "°C", "%", "GHz"], "Power, temperature and load, a live meter for every core, and each kind of core's clock, averaged over the time spent at each speed."],
    power: ["Power", ["W"], "The Neural Engine, the whole chip and the whole Mac, and a bar splitting the chip's draw into CPU, GPU and Neural Engine. On macOS 27 the Neural Engine's figure is an average over a few minutes: there's no live reading for it."],
    cost: ["Energy cost", [`${MONEY}/h`, `${MONEY}/kWh`], `What the whole chip's draw costs per hour at your electricity price, with presets for 46 countries. Here: ${price}.`],
    thermal: ["Thermal", ["°C"], "The hottest sensor in your Mac and macOS's own thermal state: Nominal, Fair, Serious or Critical. The needle runs from 30 to 105 °C, near where Apple silicon slows down."],
    mem: ["Memory", ["%", "GB"], "Memory in use, physical and swap, and memory pressure with a 30-second graph on a fixed 0–100 scale."],
    storage: ["Storage", ["GB", "MB/s"], "Your drive's free space, and live read and write speed."],
    fans: ["Fans", ["rpm"], "Each fan's speed against its maximum. A Mac without fans says Passive."],
    battery: ["Battery", ["°C", "%"], "The power source, and the battery's temperature and charge. A Mac without a battery shows mains power."],
    sys: ["System", ["Hz", "GB"], "The display's resolution and refresh rate, thermal state, macOS, chip, cores and memory."]
  };
  const DETAILED_TITLES = { gpu: "Graphics", cpu: "Processor" };
  // Readings that show more in Detailed get their own explanation there
  const DETAILED_READINGS = {
    cost: ["Energy cost", [`${MONEY}/h`, MONEY, "Wh", `${MONEY}/kWh`], `What the whole chip's draw costs: per hour right now, for 100 hours of play at this rate, and the energy and money used since RedLine started. At your electricity price, with presets for 46 countries. Here: ${price}.`],
    battery: ["Battery", ["W", "°C", "%"], "The power source, the flow into or out of the battery with its state (full, held at 80%, time to full or time left), its temperature and charge."]
  };
  const MODES = {
    fps: {
      name: "FPS", tpl: () => tplPill(false), legend: [],
      blurb: "One small capsule with the numbers that matter most while you play. Point at any part to see what it shows.",
      list: ["rate", "cpuUse", "gpuUse", "hitch"]
    },
    balanced: {
      name: "Balanced", tpl: tplBalanced, legend: ["target", "redline", "core"],
      blurb: "The essentials while you play: frames, the CPU and GPU with their clocks, cores and heat, power, what it costs to run, memory, fans and battery.",
      list: ["fps", "gpu", "cpu", "power", "cost", "mem", "fans", "battery"]
    },
    detailed: {
      name: "Detailed", tpl: tplDetailed, legend: ["target", "redline", "core"],
      blurb: "Everything in Balanced, plus the app in front, the hottest sensor, storage and the system.",
      list: ["app", "fps", "gpu", "cpu", "power", "cost", "thermal", "mem", "storage", "fans", "battery", "sys"]
    }
  };
  const LEGEND = {
    target: `<span><i class="lg lg-dash"></i>Refresh target</span>`,
    redline: `<span><i class="lg lg-notch"></i>Red line (88%)</span>`,
    core: `<span><i class="lg lg-core"></i>Core load</span>`
  };

  /* =========================================================
     4. The demo loop: a new simulated reading every TICK ms
        (SLOW_TICK with reduced motion). It runs only while the tab
        is visible and something it drives is on screen: every root
        handed to bind(), plus anything passed to watch() (a gauge
        that follows S.thermal, say). onReading redraws what the
        page shows.
     ========================================================= */
  const watched = new Set(), onScreen = new Set();
  let io = null, loop = null, idle = false;

  function watch(el) {
    if (!el || watched.has(el)) return;
    watched.add(el);
    if (!("IntersectionObserver" in window)) { onScreen.add(el); schedule(); return; }
    io = io || new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) onScreen.add(en.target); else onScreen.delete(en.target); });
      schedule();
    });
    io.observe(el);
  }

  function reading() {
    if (document.hidden) return;
    // Each tick stands for TICK ms; with reduced motion one update brings in every
    // reading since the last, so the graphs' 60 s and the session clock stay true
    for (let n = reduce ? SLOW_TICK / TICK : 1; n > 0; n--) tick();
    if ((secClock += reduce ? SLOW_TICK / 1000 : DT) >= 1) { secClock = 0; slowValues(); }
    freshValues();
    loop.onReading();
  }

  function schedule() {
    if (!loop) return;
    const run = !document.hidden && !idle && (onScreen.size > 0 || watched.size === 0);
    if (run === !!loop.timer) return;
    if (run) loop.timer = setInterval(reading, reduce ? SLOW_TICK : TICK);
    else { clearInterval(loop.timer); loop.timer = 0; }
  }

  // main.js pauses the demo when the visitor has stopped (no input for a while), so a
  // page left open doesn't tick forever; the next pointer, key, touch or scroll resumes it.
  function setIdle(v) { idle = !!v; schedule(); }

  function startDemo(onReading) {
    if (loop) return;
    loop = { onReading, timer: 0 };
    document.addEventListener("visibilitychange", schedule);
    schedule();
  }

  mqReduce.addEventListener?.("change", (e) => {
    reduce = e.matches;
    if (loop && loop.timer) { clearInterval(loop.timer); loop.timer = 0; schedule(); }
  });

  window.RedLineHUD = Object.freeze({
    S, bindings, bind, update, measureGraphs, drawGraph,
    tplHero, tplPill, tplBalanced, tplDetailed, glyph,
    READINGS, DETAILED_TITLES, DETAILED_READINGS, MODES, LEGEND,
    startDemo, setIdle,
    // Added in 2.0
    watch, TICK, layoutWidth, sectionHeights, partition, horizontalGroups
  });
})();
