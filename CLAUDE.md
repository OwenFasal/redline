# RedLine website: project notes for Claude

Read this first. It carries over what was decided while building the website, so work on another Mac can pick up
where it left off. `README.md` is the version for Owen: the files, previewing, publishing and donations.

## What RedLine is
- A free performance HUD (an overlay) for Macs with Apple silicon, made by Owen Fasal in Spain. Its window adds live
  readings, fan control, benchmarks, a careful cleaner (Clean), menu-bar readings and an optional account.
- The latest release is **RedLine 2.0** (version 2.0.0, build 11), published 2026-12-11 at 13:47 UTC as release
  `v2.0.0`. A Windows version is planned (Owen's decision D16: no download, no date).
- **This repo is the website**, live at https://owenfasal.github.io/redline/ (GitHub Pages serves `main`). It must
  stay public: Pages (free plan), the app's update check (it reads this repo's releases without signing in) and the
  download link need it. Nothing secret goes in it: no keys, passwords or webhook URLs.
- **The app** is the private repo `OwenFasal/redline-app`, cloned at `~/Documents/RedLine` (read its `CLAUDE.md`:
  every feature, decision and measured number, and how to set up a new Mac). Its `Release/release-notes-*.md` are
  the published notes, `docs/privacy-data-map.md` the data map, `Design/out/tokens.css` the design tokens.
- **Spelling: RedLine.** The old spelling "Redline" never appears in anything a visitor reads (text, `alt`,
  `aria-label`, titles, metadata, SVG text). Exceptions: the release asset keeps the name `Redline.dmg` (only inside
  `href`s: installed copies and the Discord post depend on it), and the app's on-disk names that keep the old
  spelling are described, not printed. `tools/check_site.py` enforces it.

## Brand
- **Black and white only**: `#0a0a0a`, `#fafafa`, and grays. No colour accents anywhere.
- **Logo**: a gauge drawn in negative space.
  - A black rounded tile, with a white half-disc gauge and a black needle cut out of it.
  - Files are in `assets/` (`logo-icon.svg`, `favicon.svg`, `logo-glyph-white.svg`, the lockups, `banner.svg`).
  - Shapes on a 96 × 96 tile:
    - Tile: `rect` with `rx 22`, fill `#0a0a0a`.
    - Gauge: path `M14 66 A34 34 0 0 1 82 66 Z`, fill `#fafafa`.
    - Needle: line from 48,66 to 74,42, stroke 4.
  - `logo-glyph-white.svg` (viewBox `14 32 68 34`) is the gauge alone; Home uses it for three small icons.
- **Fonts**: Inter 200–500, and Cormorant Garamond italic for one accent word per headline (`<em>`). Both are served from
  `assets/fonts` (Google Fonts' own woff2 files and subsets, with their OFL licences; since 2026-12-11). `styles.css` defines metric-matched local fallbacks ("Inter Fallback" = Arial at 104%, "Cormorant
  Fallback" = Georgia italic at 78%), so the swap doesn't move text, and points the tokens' `--rl-font-sans` and
  `--rl-font-accent` at the same stacks, so `pages.css` and `hud.css` get the fallbacks too.
- **Tone**: premium, calm and precise. Plain words, no hype.

## Facts on the site (the rules every change follows)
- Every feature shown exists in the released app (2.0) or carries a visible **Planned** label. Anything taken from
  the app's `V2_ROADMAP.md` or `V2_ARCHITECTURE.md` is planned, never "available", and "Plans can change" is nearby.
- **Windows is Planned**: no download link, no installer name, no date, and never "in development", "coming soon",
  "beta" or "early access". Never say anything ran or was tested on Windows. Its planned points appear only under
  "Planned · Plans can change".
- **Delete Account** works since 2026-12-11: the `delete-account` function was deployed at 20:28 CET, after 2.0.0
  shipped, and 2.0.0 uses it with no update. Describe it as the app does: Account page → Delete Account…, the
  password again, the account with its email, name and picture deleted for good, then a guest with settings and
  history kept. Never call it "not available yet" (`check_site.py`'s delete check). The pages' text was checked
  against the app's code and the function's answers. No account had been deleted through it when it went up: Owen
  chose to update the site first, and T-MAC-45 (a real deletion with a test account) is still to run.
- **No invented numbers.** Every figure has a source: the app's `CLAUDE.md`, the release notes, GitHub's release
  data, or the benchmark reference data with attribution (Geekbench 7 averages from the Geekbench Browser;
  "Geekbench is a trademark of Primate Labs Inc."). The live HUD demo is labelled **Simulated readings**; a
  screenshot with made-up data is labelled **Sample data**; a 1.x measurement says 1.x (the HUD's "about 11% of one
  core" was 1.x on a MacBook Air M4). Never claim an effect, or no effect, on games' frame rates: it hasn't been
  measured.
- Badges (`styles.css`): `.badge-planned` "Planned", `.badge-na` "Not available yet", `.badge-sim` "Simulated
  readings", `.badge-sample` "Sample data", `.badge-new` "New in 2.0". The wording is fixed and always visible text.
- Privacy: nothing personal beyond what the site already publishes (Owen's name, "made in Spain", the About photo,
  the contact email, Seville as the demo's electricity place). Screenshots show only the build Mac's real readings or
  the app's own made-up snapshot data; look at every image before it goes in.

## Website rules
- No build step and no libraries: plain HTML, CSS and JavaScript. No new third-party requests, CDNs or analytics;
  nothing loads from outside, fonts included. The site never asks GitHub's API for anything: release facts are
  pasted in at release time (the roadmap's D11; a client-side look-up was tried and removed in 2.0).
- Settings live in `js/config.js` (below).
- Motion (one system for every page; measured at 4× CPU throttling, see "Measured"):
  - Animate only `transform` and `opacity`. No animated blurs, filters, box-shadows or sizes. Card shadows are
    pseudo-elements whose opacity changes.
  - Only the two easings: `--rl-ease-standard` `cubic-bezier(.22,1,.36,1)` and `--rl-ease-emphasized`
    `cubic-bezier(.16,1,.3,1)` (`styles.css` maps `--ease` and `--ease-out` to them). The one exception is the HUD's
    value glide, the app's own `--rl-motion-hud-curve` `cubic-bezier(0,0,.58,1)`.
  - Nothing runs every frame while idle; off-screen parts pause (IntersectionObserver), and so does everything
    while the tab is hidden, and on Home after 60 s without input.
  - Respect `prefers-reduced-motion` and `html.lite`; never hijack native scrolling.
  - Measure before and after any motion change, at 4× CPU throttling. Don't assume it's fine.
- **Publishing** is `git push` to `main`. Ask Owen before pushing. When he says "push it up" that means push and
  publish, without asking again (his standing rule in the app's notes).

## The site's structure (2.0)
Seven pages, relative links only, so the same files work under `/redline/` on Pages and at the root of a local
server:

| File | Page | What's on it |
|---|---|---|
| `index.html` | Home | Hero (the Live page screenshot with the HUD and the FPS capsule on top, proof points), Modes (`#modes`: the live HUD with FPS / Balanced / Detailed tabs, a menu-bar menu, the readings list, the legend), How it works (`#how`), Features (`#features`: seven tiles and five more), the thermal gauge (`#gauge`), Platforms (`#platforms`: the macOS card holds `#download`, Windows is Planned), What's new (`#whats-new`), FAQ (`#faq`), Support (`#support`), About (`#maker`, with Donate `#donate` and the last call to action) |
| `features/` | Features | Every 2.0 feature by area with real screenshots: `#hud #fps #readings #energy #fans #benchmarks #clean #window #menu-bar #shortcuts #account #updates #more` (`#diagnostics #accessibility #languages #discord`), `#planned` |
| `download/` | Download | `#mac` (version, date, size, requirements, SHA-256 with Copy, the DMG), `#windows` (Planned), `#install` (Open Anyway), `#check`, `#updates`, `#upgrade` (from 1.0/1.1), `#uninstall`, `#requirements` |
| `changelog/` | What's new | `#v2-0-0` (the release notes), `#planned`, `#history` (1.0–1.9, dates in UTC) |
| `docs/` | Docs | `#start #hud #menu-bar #shortcuts #how-it-measures #fans #benchmarks #clean #energy #account #updates #language #diagnostics #troubleshooting #faq #support` |
| `privacy/` | Privacy | The data map in plain words: `#website #app #account #on-your-mac #discord #choices #contact` (a draft for Owen's review) |
| `404.html` | Not found | GitHub Pages serves it at any missing address; an inline script sets `<base href>` (`/redline/` on github.io, `/` elsewhere) before anything loads. Its CSS and JS are written by `document.write` after that (with a `<noscript>` copy of the CSS) and `sync_shared.py` makes its nav and footer images lazy, so the browser's look-ahead never fetches them from the missing address's folder (that gave 7 failed requests and console errors two folders down). `noindex`, no canonical. Without JavaScript its `<noscript>` CSS is asked for at `/redline/css/`, so a deep 404 on github.io is styled (its images and links still point into the missing folder; locally, without JavaScript, it's unstyled) |

- **Kept addresses**: Home's `#top`, `#modes`, `#features`, `#download`, `#donate`, `#faq`, `#maker`; Stripe's
  `?thanks=1#donate` (the thank-you toast); `assets/discord/*.png` at their paths (the Discord bot loads them from
  the live site); the Pages URL (Supabase's Site URL).
- **Shared pieces**: the nav (`<!-- nav:start -->`…`<!-- nav:end -->`), the footer (`<!-- footer:start -->`…) and
  the head script (`<!-- head:script -->`) are written once in `index.html`. `python3 -I tools/sync_shared.py`
  copies them into every other page (prefix `./` → `../`, `aria-current="page"` on the page's own nav and menu
  links); `--check` reports any difference. Edit them in `index.html` only, then sync.
- **The head** of every page: title, description, canonical and `og:*` (absolute URLs; the share image is
  `assets/og/redline-og.png`, 1200 × 630), `twitter:card`, icons, the manifest, the preload of `assets/fonts/inter-latin.woff2`, then the site's CSS.
  Home and the download page also carry JSON-LD (`SoftwareApplication`, version 2.0.0).
- **CSS**, in this order on every page: `css/tokens.css` (a byte-for-byte copy of the app's
  `Design/out/tokens.css`: never edit it, re-copy it), `css/styles.css` (shared: base, type, buttons, badges, nav,
  menu, footer, reveals, page transitions, Home), then `css/hud.css` (Home only) or `css/pages.css` (every other
  page; only `pg-` classes, element rules only under `main.pg`).
- **JS**, at the end of `<body>`: `js/config.js`, `js/hud.js` (Home only), `js/main.js` (every page), `js/pages.js`
  (every page except Home). `main.js` sets `window.__redline` (the head script shows plain content after 2.5 s if it
  never runs), runs the nav, menu, reveals, release facts, copy buttons, OS-aware download buttons, the year and the
  toast, and on Home the HUD demo, the modes, the gauge and donations. It exposes
  `window.RedLineSite = { reveal, copy, release }` for `pages.js` (the features sub-navigation, which keeps the
  focused link in view; the docs table of contents; the download page's card order; and tables wider than the
  screen, which become a focusable, named region only while they scroll sideways, so the keyboard can scroll them;
  today that's only the privacy map below 600 px: the shortcut tables let their keys wrap on phones and fit at 360).
- **Cache busting**: every page asks for its CSS and JS with `?v=<date>` (now `?v=20261211b`). Bump it on every page
  at each publish of the site (one search and replace); `tools/check_site.py` fails if pages disagree.

### The motion system
- **Head script** (every page, inline): adds `html.js`; adds `html.lite` for Reduce Motion, Save-Data, or a device
  with ≤ 4 cores or ≤ 4 GB; removes `js` after 2.5 s if `main.js` never ran; skips view transitions under lite.
- **Reveals**: an element with `data-reveal` gets `.in` when 12% of it is visible (one IntersectionObserver), rising
  28 px (`--rl-motion-marketing-reveal-offset`) and fading in; elements that arrive together are staggered 60 ms
  apart (`main.js` sets `--i`, at most 6). Hidden only
  under `html.js`; under lite a 200 ms fade. Never on the first screen (hero, page headers, nav, download button).
- **Hero**: text is visible at first paint (no entrance that delays LCP). The ambient light (`edge`, `drift`) runs
  only while the hero is on screen and the tab visible (`main.js` toggles `.live`); none under lite.
- **Idle pause** (Home): 60 s without a pointer, key, touch or scroll pauses the hero's light and the HUD demo
  (`RedLineHUD.setIdle`); the next input resumes them. One `setTimeout` at most, re-armed only by input, so an
  idle page runs nothing at all (measured: 0 animations, 0 timers, 0 rAF at 63 s; back on one pointer move).
- **Page transitions**: cross-document View Transitions (`@view-transition`), a fade plus a 22 px rise; Chrome only,
  others just navigate.
- **Parallax**: CSS scroll-driven animations only (`animation-timeline`), small, decorative layers, inside
  `@supports` and `prefers-reduced-motion: no-preference`. The scroll progress bar is a `ScrollTimeline` too: it
  shows as "running" in `document.getAnimations()` but does no work until you scroll.
- **HUD demo**: below. It is the only thing that runs on a timer, and only while a HUD is on screen and the visitor
  isn't idle.

## The HUD spec (the website matches the app, RedLine 2.0)
The templates live in `js/hud.js` (`tplHero`, `tplPill`, `tplBalanced`, `tplDetailed`, the `READINGS` texts) and
`css/hud.css`, copied from the app's `HUDViews.swift` and `HUDParts.swift`. CSS px = the app's points; the card is
330 wide. Measured 2026-12-11 against the app's `--snapshot` renders: Balanced 330 × 780.25 (app 780), Detailed
330 × 1494.5 (app 1494), row for row. (The app's `CLAUDE.md` still says 758 / 1472, the 1.x heights.)

- **FPS mode**: one capsule with the logo glyph, fps, CPU use %, GPU use % and the hitch count. It keeps room for
  "000" fps and "100%", as the app's PillHUD does, so it never changes width.
- **Balanced**:
  - **FPS**: avg, 1% low, frame time, hitches, and a 60-second graph with a dashed line at the refresh target. Shown
    at all times: it's the frame rate of the HUD's screen, so it reads in a game and on the desktop alike.
  - **GPU**: W, °C, % and GHz. **CPU**: W, °C, % and a meter for every core, grouped by kind (Super and
    Performance on the M5 Pro the demo shows).
  - **Power**: the Neural Engine, the whole chip, the whole Mac (SMC `PSTR`, new in 2.0), and a bar splitting the
    chip into CPU, GPU and Neural Engine.
  - **Energy cost**: per hour. **Memory**: %, physical, swap, and pressure with a 30-second graph.
  - **Fans**: rpm against the maximum; a Mac without fans shows "Passive · no fans".
  - **Battery**: temperature, a macOS-style battery icon and the charge; a Mac without a battery shows mains power.
- **Detailed**: everything in Balanced, plus:
  - **App**: the front app's memory and its share of the GPU and CPU (helpers inside its bundle included).
  - **Thermal**: the hottest sensor and macOS's thermal state (Nominal, Fair, Serious, Critical); the needle maps
    30–105 °C. (1.x showed "headroom"; gone.)
  - **Storage**: free space, read and write speed.
  - **Energy cost**: three more rows (100 hours of play, this session's Wh and cost, the rate).
  - **Battery**: Source (Adapter · W), Flow (W and a state such as "held at 80%"), Charge.
  - **System**: Resolution, Refresh rate, Thermal, macOS, Chip, CPU cores, GPU cores, Memory. (No Game Mode.)
- **Horizontal layout** (the app's since 1.5): `horizontalGroups`, `partition`, `sectionHeights` and `layoutWidth`
  follow the app's `HUDLayout`: 312-wide columns, 8 + hairline + 8 between, an exact split, one more column only when
  it's at least 4 pt shorter. They reproduce the app's four horizontal renders. No toggle on the page yet.
- **Details that matter**: load bars have a "redline" notch at 88%. A hitch is a frame longer than twice the target
  frame time, counted only at 20 fps or more; hitches restart when the app in front changes. The 1% low is the
  slowest 1% of frames over 60 s. Columns keep their place as numbers change (tabular numbers).
- **Timing** (the app's): a reading every 250 ms; bars and the power split glide for 80 ms; core meters and the
  needle step; a graph slides one step per new point. Reduced motion: one update every 2 s, no glide or slide. The
  loop runs only while a HUD it drives is on screen, the tab is visible and the visitor isn't idle (60 s); otherwise
  no timer runs.
- **Energy cost** = whole-chip watts ÷ 1000 × price per kWh. The demo's price comes from `config.js` (`energy`):
  0.2509 €/kWh for Seville, the app's own Spain preset (Eurostat nrg_pc_204, 2026-S1, households, band DC, all
  taxes). The app's default without a preset is 0.31 €/kWh, also `hud.js`'s fallback.
- The demo Mac is a MacBook Pro (14-inch, 2026) with M5 Pro (15-core CPU, 16-core GPU), a real configuration in the
  app's benchmark reference. Its readings are simulated and labelled so.
- `window.RedLineHUD` exports (frozen names, used by `main.js`): `S`, `bindings`, `bind`, `update`, `measureGraphs`,
  `drawGraph`, `tplHero`, `tplPill`, `tplBalanced`, `tplDetailed({groups})`, `glyph`, `READINGS`,
  `DETAILED_TITLES`, `DETAILED_READINGS`, `MODES`, `LEGEND`, `startDemo`; added in 2.0: `setIdle`, `watch`, `TICK`,
  `layoutWidth`, `sectionHeights`, `partition`, `horizontalGroups`.

## `js/config.js` (the one place for settings)
`window.REDLINE_CONFIG` (a technical name, never shown):
- `release.mac`: `status` "available", `version` "2.0.0", `build` 11, `tag` "v2.0.0", `date` "2026-12-11"
  (shown "11 December 2026"), `size` 3647165 (shown "3.6 MB", decimal), `sha256`, `url` (exactly the DMG address
  below), `notes` (the tag's release page), `checksums` (the tag's `SHA256SUMS`, never through `latest/`), `requires`
  "macOS 14 or later · Apple silicon".
- `release.windows`: `status` "planned", `label` "Planned", `version`, `date` and `url` null until a checked release.
- `release.all`: the releases page. `links`: Discord invite, GitHub repo.
- `donations`: `provider` "" (the card says donations open soon), `currency`, `amounts`, and the `stripe`, `paypal`,
  `kofi` settings. The Stripe links in it are **test** links: never switch the provider to "stripe" with them.
- `energy`: `pricePerKWh`, `place`, `currency` for the demo HUD's energy cost.
- Pages carry the same release facts as text, marked `data-release="mac.version"` (and `mac.date`, `mac.size`,
  `mac.sha256`, `mac.requires`) and `data-release-href="mac.url"` (`mac.notes`, `mac.checksums`): they read right
  without JavaScript, and `main.js` replaces them only when config differs. `tools/check_release.py` keeps them in
  step.

## Downloads (the contract)
- macOS: `https://github.com/OwenFasal/redline/releases/latest/download/Redline.dmg`, exactly, everywhere (8 links).
  Installed copies, the Discord post and this site depend on the asset name `Redline.dmg`. The general buttons
  (Home's hero and closing call, the Features page's header and closing call: `data-os-download`) download it
  directly on a Mac and become "Download options" → `download/` on anything else; the macOS cards (Home's `#download`,
  the download page, the changelog's latest release) always link the DMG; the nav's Download goes to the download
  page.
- Checked 2026-12-11: the address answers 302 → `releases/download/v2.0.0/Redline.dmg` → 200, 3,647,165 bytes, and
  `SHA256SUMS` lists `f85ea68e…68e8`.
- Windows: no download link and no installer name anywhere until a checked release exists (D11, D12, D15, D16). Then
  `release.windows` gets its facts, and the download page, Home's Platforms card and the docs change with it.
- Install help: the app is signed ad hoc, so the first launch needs System Settings → Privacy & Security → Open
  Anyway (`download/#install`). A Developer ID and notarization remove that step.

## At each release of the app
1. `python3 -I tools/release_info.py --save /tmp/r.json` (one request to GitHub's API, run by hand) prints the tag,
   date, size and digest. Paste them into `js/config.js`.
2. Update the copies written into the pages: the download page's facts and JSON-LD, Home's JSON-LD and version
   line, a new `#vX-Y-Z` entry on the changelog (the release notes' `## What's new`), the features header.
3. `python3 -I tools/check_release.py --github /tmp/r.json` and `python3 -I tools/check_site.py` must pass.
4. Bump `?v=` on every page, `sitemap.xml`'s `lastmod`, and re-render the share image if the app's window changed
   (`python3 -I tools/og/render.py`; screenshots: `zsh tools/app-screenshots.sh <tag> <scratch>`).
5. Run the browser checks (below), look at the screenshots, then ask Owen before pushing.

## Tools (`tools/`, standard library only; GitHub Pages publishes them as static files, nothing secret)
- `check_site.py`: static checks of every page (shared nav and footer, every link and anchor, origins, the old
  spelling, Windows wording, Delete Account wording, the DMG address, images, head tags, JSON-LD, sitemap, no
  storage, unique ids, `?v=`). `check_release.py`: release facts. `sync_shared.py`: the shared blocks.
- `check_browser.py`: the subpages in headless Chrome (messages, overflow, images, headings, names, contrast,
  targets, focus, LCP/CLS, idle animations; `--throttle` adds 4× CPU runs at 1440 and 390: LCP, idle fps, and the
  share of frames over 16.7 / 17.5 / 33.4 ms while scrolling the whole page by gesture and by script; only on an
  idle Mac). `cdp.py`: its DevTools client
  (`launch_chrome` always uses a throwaway profile). `sitecheck.py`: shared helpers.
- `release_info.py` (above), `og/render.py` (the share image from `og/og.html`), `app-screenshots.sh` and
  `screenshots/*.swift` (the app screenshots from a tagged build, following the app's testing rules),
  `brand/brandkit.swift` (logo files). `fixtures/release-v2.0.0.json`: a saved GitHub answer.
- Checking by hand: serve with `python3 -m http.server <port> --directory .` (stop it by pid), and use headless
  Chrome only, with a throwaway `--user-data-dir`: never Owen's profile, never a window on his screen. No node.

## Measured (2026-12-11, integration: headless Chrome 159 on the M5 Pro, local `http.server`)
Every page (and a missing address two folders down, served as GitHub Pages does) at 1440 × 900, 768 × 1024,
390 × 844 (3×, an iPhone's user agent) and 360 × 780 (3×, Android's), each normal, with Reduce Motion and without
JavaScript: 96 runs. Re-measure after any change to layout, motion or loading.
- **Console and network**: 0 errors, 0 failed requests (a missing address shows only its own 404 status; without
  JavaScript, one two folders down on github.io gets its CSS from `/redline/css/`). No sideways overflow. No
  third-party requests. Crawler: every local link, asset and #anchor answers.
- **LCP** 32–96 ms (budget 600); cold cache 64–188 ms; 4× CPU slowdown 140–184 ms (budget 1,000). **CLS** 0.000
  in every run (cold: ≤ 0.002). No long tasks at load.
- **Weight** (cold; text gzipped as Pages serves it; fonts apart, 70 KB from Google): first load Home 98 KB at
  1440 (166 KB at 3×), Features 291 KB (budget 400), the others 45–54 KB. Scrolled to the end: Home 306 KB (694 KB
  at 3×), Features 570 KB (1.2 MB at 3×: its 13 screenshots at @2x, the plan's image limit). Home's HTML 29.8 KB raw
  (budget 30), CSS 20.5 KB gz (28), JS 26.3 KB gz (30).
- **Smoothness at 4× CPU slowdown** (rAF frame times while scrolling the whole page, by a touch-style gesture
  at 1,500 px/s and by script at 24 px a frame): Home at all four sizes and Features at 1440, 768 and 390 ran at
  60.0 fps both ways, idle 60 fps; 0.0% of frames over 17.5 ms, none over 33.4 ms, the slowest 16.8 ms. (3–5% of
  frames read 16.7–16.8 ms: timer jitter, counted as "over 16.7".) These are the two heaviest pages (the live HUD,
  the screenshots, the sticky navigation). The other pages weren't measured on a quiet Mac: a game started on it
  part way through, and the runs after that (idle 33 fps on a page that runs nothing) were thrown out; a control
  run of Home at 390 under the same load fell to 10–15 fps as well, so it was the load, not the pages. Re-run
  them on an idle Mac (`check_browser.py --throttle`).
- **Motion**: at the bottom of every page nothing runs (0 animations, timers or rAF). Subpages run nothing at the
  top either. Home's top runs the hero's light and the HUD demo (4 updates a second) while they're on screen,
  until 60 s without input.
- **Accessibility**: one h1 a page, no skipped heading levels, no duplicate ids, every control named. Text
  contrast: 27 colour pairs outside decorations, all ≥ 4.5:1 (lowest `#6b6b6e` on `#f4f4f2`, 4.82:1); the HUD
  demo's `#5e5e62` units (3.0:1) sit in `aria-hidden` demos, as in the app. Keyboard: 20–73 Tab stops a page in
  reading order, each with a visible ring (≥ 14.7:1 against its surroundings), none under the nav or off screen;
  the phone menu keeps focus inside and Esc returns it to the menu button. Targets ≥ 24 px.
- Not covered: Safari and Firefox (only headless Chrome is available to agents), real phones, screen readers.

## Releasing the app (the website's side)
- The app repo's `Release/make-dmg.sh` builds the DMG (see the app's `CLAUDE.md`, "Releasing").
- Publishing a release also posts it to the Discord server's ⌈🚀⌋updates channel:
  `.github/workflows/discord-release.yml`, using the repo secret `DISCORD_WEBHOOK_URL` (never copy its value). 2.0
  respells its texts to RedLine ("RedLine 2.0.0 is here", "RedLine Updates"); the asset path, triggers and parsing
  are unchanged, and nothing about Windows goes in until the joint release. Pushing `.github/workflows` needs the
  `workflow` permission: Owen runs `gh auth refresh -s workflow` first.
- `assets/discord/welcome.png` and `goodbye.png` are the app's v2.0.0 cards (RedLine spelling), copied 2026-12-11;
  they go live when the website is published.

## Open tasks
- [ ] **Stripe live links**: when Owen's Stripe account is active, five live Payment Links (3, 5, 10, 25 € and a
  "customers choose what to pay" link for 1–10,000 € with the button label "Donate"), each redirecting to
  `https://owenfasal.github.io/redline/?thanks=1#donate`. Put them in `js/config.js` in place of the test links, then
  set `provider: "stripe"`. Owen creates them; Claude never touches Stripe.
- [x] **Self-hosted fonts** (2026-12-11): Google Fonts' own woff2 files in `assets/fonts` (12: Inter, one variable file
  per script for 200–500, and Cormorant Garamond italic), with the same unicode ranges, so nothing renders differently
  and no subsetting tool was needed. The privacy page's Google Fonts row is gone. `tools/og/og.html` (the share-image
  renderer, not a page) still loads Google Fonts.
- [ ] **Legal notice**: an aviso legal with Owen's details (and Terms), with a gestor (the roadmap's N6). No Terms
  link until it exists.
- [ ] **Developer ID**: sign and notarize (about 99 € a year, Owen signs up), so the first launch needs no Open
  Anyway; then change `download/#install`, the docs and the FAQ.
- [x] **Delete Account**: the function was deployed on 2026-12-11; Features, Docs, Privacy and Download describe it
  as working since that evening.
- [ ] **Privacy page**: a draft of facts for Owen's review.
- [ ] Optional: a Vertical/Horizontal toggle in Home's Modes stage (`hud.js` is ready for it); Safari, Firefox and
  real phones; submitting `sitemap.xml` in Search Console (Owen's call).
- [ ] **Electricity price**: update `energy` in `js/config.js` when the app's price data changes.
- [ ] **4× smoothness of the lighter pages** (download, What's new, docs, privacy, 404): measure on an idle Mac
  (see "Measured").
- [ ] Optional: WebP or AVIF screenshots would roughly halve Features' 1.2 MB at 3×; that needs an image encoder
  Owen hasn't approved (only JPEG and PNG for now).

## Working with Owen
- Owen enters bank details, ID numbers and passwords, and accepts terms on sites like Stripe and Apple. Claude never does.
- Explain things step by step, in plain words.
- Ask before publishing anything: a push, a release, or a change to a live payment link.
