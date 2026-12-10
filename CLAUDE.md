# Redline: project notes for Claude

Read this first. It carries over what was decided while building the website,
so work on another machine (Owen's Mac) can pick up where it left off.

## What Redline is
- A free performance HUD (an overlay) for Apple Silicon Macs, made by Owen Fasal in Spain.
- The app is free. Visitors can make optional donations through Stripe.
- **This repo is the website**, live at https://owenfasal.github.io/redline/ (GitHub Pages serves `main`).
  It must stay public (Pages, the app's update feed and the download link need it), so nothing secret goes
  in it. The app's code is the private repo `OwenFasal/redline-app`, cloned at `~/Documents/RedLine`; its
  CLAUDE.md says how to set up a new Mac.
- **The Mac app is a separate Xcode project**, planned at `~/Developer/redline-app`.
  When working there, read this file from `~/Developer/redline-website/CLAUDE.md`,
  or copy it into the app's folder.
- `README.md` covers the website's files, how to publish, and how donations are set up.

## Brand
- **Black and white only**: `#0a0a0a`, `#fafafa`, and grays. No colour accents anywhere.
- **Logo**: a gauge drawn in negative space.
  - A black rounded tile, with a white half-disc gauge and a black needle cut out of it.
  - Files are in `assets/` (`logo-icon.svg`, `favicon.svg`, the lockups and `banner.svg`).
  - Shapes on a 96 × 96 tile:
    - Tile: `rect` with `rx 22`, fill `#0a0a0a`.
    - Gauge: path `M14 66 A34 34 0 0 1 82 66 Z`, fill `#fafafa`.
    - Needle: line from 48,66 to 74,42, stroke 4.
- **Fonts**: Inter 200–500. Cormorant Garamond italic for the odd accent word.
- **Tone**: premium, calm and precise. Plain words, no hype.

## Website rules
- No build step and no libraries: plain HTML, CSS and JavaScript.
- Settings live in `js/config.js`: donation links and the electricity price.
- Motion was tuned and measured at 4× CPU throttling: idle 59–60 fps, scrolling 50–57 fps. Keep it that way:
  - Animate only `transform` and `opacity`. No animated blurs, and nothing running every frame while idle.
  - Off-screen parts pause, using IntersectionObserver.
  - Respect `prefers-reduced-motion` and the `html.lite` class (slow devices, data saver).
  - Never hijack native scrolling.
  - Easings: `--ease: cubic-bezier(.22,1,.36,1)` and `--ease-out: cubic-bezier(.16,1,.3,1)`.
  - Measure before and after any motion change. Don't assume it's fine.
- **Publishing** is `git push` to `main`. Ask Owen before pushing.

## The HUD spec (the app must match the website)
The HUD designs live in `js/main.js`: the templates `tplPill`, `tplBalanced`, `tplDetailed` and the `READINGS` map. Treat them as the app's spec.

- **FPS mode**: one capsule with the logo glyph, fps, CPU use %, GPU use % and the hitch count.
- **Balanced**:
  - **FPS**: avg, 1% low, frame time, hitches, and a 60-second graph with a dashed line at the refresh target.
    Shown at all times: it's the frame rate of the screen, so it reads in a game and on the desktop alike.
  - **GPU**: W, °C, % and GHz.
  - **CPU**: W, °C, % and a live meter for every core (Super and Performance cores).
  - **Power**: the Neural Engine, the whole chip, and a bar splitting the chip into CPU, GPU and Neural Engine.
  - **Energy cost**: € per hour.
  - **Memory**: %, physical, swap, and pressure with a graph.
  - **Fans**: rpm against the maximum.
  - **Battery**: temperature, a macOS-style battery icon and the charge.
- **Detailed**: everything in Balanced, plus:
  - **App**: the front app's memory and its share of the GPU and CPU.
  - **Thermal**: a headroom gauge.
  - **Storage**: free space, read and write speed.
  - **Energy cost**: three more rows (100 hours of play, this session's Wh and €, the rate).
  - **System**: resolution, refresh rate, Game Mode, macOS, chip and core counts.
- **Details that matter**:
  - Load bars have a "redline" notch at 88%.
  - A hitch is a frame that takes more than twice the target frame time.
  - The app updates 4 times a second and glides to each value in 0.08 s. It counts every frame drawn on
    screen, so it leaves its own glides out of the count (see the app's CLAUDE.md).
  - Columns keep their place as numbers change (tabular numbers).
- **Energy cost** = whole-chip watts ÷ 1000 × price per kWh. The price is 0.31 €/kWh: the PVPC average for December 2026, taxes included, the same across mainland Spain. In the app this should be a user setting.

## App plan
Built with Swift, SwiftUI and Xcode. Distributed as a direct download, not through the Mac App Store, because the sensors need the App Sandbox off.

1. **Overlay**: a floating, click-through panel above fullscreen games, plus a menu-bar item.
   - All three modes, with fake numbers at first.
   - It must look like the website.
2. **Simple stats**: CPU load, memory, storage and battery, using Apple's public APIs.
3. **Sensors**: power (IOReport), temperatures and fans (SMC).
   - Open-source tools such as `macmon` show the approach. Write our own code.
4. **FPS of other apps**: the hardest part, so it comes last. macOS doesn't hand one app another app's frame rate.

- Don't copy code from PerformanceHUD, the competitor. Being source-available doesn't make it free to copy.
- Apple's SF Symbols, such as the battery symbol, may be used inside the app itself.

## Releasing the app
- `#download-btn` links to `https://github.com/OwenFasal/redline/releases/latest/download/Redline.dmg`:
  the newest GitHub Release of this repo, asset named exactly `Redline.dmg`.
- The app repo's `Release/make-dmg.sh` builds the DMG (see the app's CLAUDE.md, "Releasing").
- Publishing a release also posts it to the Discord server's ⌈🚀⌋updates channel:
  `.github/workflows/discord-release.yml`, using the repo secret `DISCORD_WEBHOOK_URL` (see the app's
  CLAUDE.md, "Discord").
- Until there's a Developer ID, the app is signed ad hoc: the first launch needs System Settings →
  Privacy & Security → Open Anyway (the DMG window says so). To remove that step:
  1. Join the Apple Developer Program (about 99 € a year). Owen signs up and pays.
  2. Sign the app with the Developer ID and have Apple notarize it, then rebuild the DMG.

## Open tasks
- [ ] **Stripe live links**: Owen is activating the Stripe account. When it's active:
  - Create five live Payment Links: 3, 5, 10 and 25 €, plus a "customers choose what to pay" link for 1–10,000 € with the button label "Donate".
  - Each one redirects after payment to `https://owenfasal.github.io/redline/?thanks=1#donate`.
  - Put them in `js/config.js` in place of the `test_` links.
- [x] **Download button**: links the latest release's `Redline.dmg`.
- [ ] **Developer ID**: sign and notarize, so the first launch needs no Open Anyway.
- [ ] **Privacy and Terms pages**: the footer links are placeholders (`href="#"`).
- [ ] **Electricity price**: update `energy.pricePerKWh` in `js/config.js` when prices move.

## Working with Owen
- Owen enters bank details, ID numbers and passwords, and accepts terms on sites like Stripe and Apple. Claude never does.
- Explain things step by step, in plain words.
- Ask before publishing anything: a push, a release, or a change to a live payment link.
