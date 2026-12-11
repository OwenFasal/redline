# RedLine website

The website for RedLine, the free performance HUD for Macs with Apple silicon: https://owenfasal.github.io/redline/.
It's plain HTML, CSS and JavaScript, with no build step and nothing to install. `CLAUDE.md` has the full notes
(the rules for facts on the site, the HUD spec, the download contract).

## Preview it

Either:

- **VS Code**: File → Open Folder… and pick this `redline-website` folder. Install the **Live Server** extension
  (by Ritwick Dey), right-click `index.html` and choose **Open with Live Server**. It reloads every time you save.
- **Terminal**: in this folder run `python3 -m http.server 8000`, then open http://localhost:8000. Press Ctrl-C to
  stop it.

Open the pages through a server rather than by double-clicking: the pages link to each other as folders
(`features/`, `docs/`…), which needs one.

## What's inside

```
redline-website/
├── index.html            Home: hero, the three modes with the live HUD, how it works, features, the thermal
│                         gauge, platforms and download, what's new, FAQ, support, about and donations
├── features/index.html   Everything RedLine 2.0 does, with screenshots; what's planned
├── download/index.html   RedLine for macOS (download, SHA-256, install, updates, uninstall); Windows: planned
├── changelog/index.html  What's new in 2.0, what's planned, every version since 1.0
├── docs/index.html       The user guide: shortcuts, how RedLine measures, troubleshooting, FAQ, support
├── privacy/index.html    What the site and the app send, where and why
├── 404.html              "Page not found" (GitHub Pages shows it for any missing address)
├── css/tokens.css        The design tokens, copied from the app (Design/out/tokens.css). Never edit it
├── css/styles.css        Shared styles: type, buttons, badges, nav, menu, footer, animations, and Home
├── css/hud.css           The HUD's styles (Home)
├── css/pages.css         The other pages' styles
├── js/config.js          Settings: release facts, links, donations, the demo's electricity price
├── js/hud.js             The HUD: its designs, the simulated readings, what each reading means
├── js/main.js            Shared script: nav, menu, animations, release facts, download buttons, Home's demo,
│                         donations
├── js/pages.js           The other pages' scripts (docs contents, features navigation, download page order,
│                         wide tables)
├── assets/               Logo files, icons, the share image (og/), app screenshots (screens/), the photo,
│                         and the Discord bot's cards (discord/: keep their names, the bot loads them)
├── sitemap.xml, site.webmanifest
└── tools/                Checks and helpers (Python, nothing to install). See below
```

The site loads nothing from other sites: even its two fonts are served from here. No analytics, no cookies, nothing stored in the browser.

## Motion and performance

One animation system for every page, tuned and measured with the CPU slowed 4×:

- **Only `transform` and `opacity` animate**, with two easing curves from the app's design tokens.
- **Scroll reveals**: add `data-reveal` to an element and it fades up when it scrolls into view; elements that come
  into view together rise one after another, 60 ms apart. Never used on the first screen, so the headline shows at
  once.
- **The live HUD** on Home reads four times a second like the app, and stops completely when it's off screen or the
  tab is hidden. The hero's soft light runs only while the hero is on screen. After a minute with no pointer, key,
  touch or scroll, both pause; the next input brings them back.
- **Page changes** fade and rise slightly in browsers that support view transitions; others just navigate.
- **Reduce Motion**, Save-Data and smaller devices get a lighter version (`html.lite`): no light effects or
  parallax, quicker fades, and the HUD updates every 2 seconds.
- Native scrolling is never taken over. Without JavaScript every page still shows all its content.

## Before you publish

- **Check the site**: run the tools below; they must report no failures.
- **Cache busting**: every page loads its CSS and JS with `?v=20261211`. Change that date on every page when you
  publish changes to CSS or JS (search and replace across the folder), so visitors don't mix old and new files.
- **New app release**: see "At each release of the app" in `CLAUDE.md` (the release facts live in `js/config.js`
  and, as plain text, in the pages).
- **Donations**: off for now ("Donations open soon"). See below.

## The tools

Run them from this folder:

```
python3 -I tools/check_site.py        # every page: links, wording, images, head tags, release facts…
python3 -I tools/check_release.py     # the release facts on the pages match js/config.js
python3 -I tools/sync_shared.py       # copy the nav, footer and head script from index.html to every page
```

Edit the nav, the footer and the little script in `<head>` only in `index.html`, then run `sync_shared.py`.
`tools/check_browser.py` checks the pages in headless Chrome (it needs Google Chrome installed),
`tools/release_info.py` prints a GitHub release's facts, `tools/og/render.py` remakes the share image and
`tools/app-screenshots.sh` remakes the app screenshots from a release.

## Turn on donations

The site never handles money or card details itself. The Donate button opens your payment provider's own secure
checkout page. You only edit one file: `js/config.js`. Until `provider` is set, the Donate card says "Donations open
soon".

Pick one provider:

| | Stripe | PayPal | Ko-fi |
|---|---|---|---|
| Visitors pay with | Card, Apple Pay, Google Pay | PayPal account or card | Card or PayPal |
| Your amount buttons | Each opens its own checkout with that amount | Amount and currency filled in | Visitor picks the amount on Ko-fi |
| Setup effort | Most (one link per amount) | Least | Little |

Fees and rules change, so check each provider's current pricing page, and confirm they allow donations to an
individual developer in Spain before you start. Money you receive may count as income in Spain; a *gestor* can tell
you what to declare.

### Stripe (best checkout)

1. Create an account at stripe.com and finish the activation steps (your details, ID check and bank account). Stripe
   asks for these on its own site; never put them in this project.
2. Turn on **Test mode** in the Stripe Dashboard first, so you can try everything without real money.
3. Go to **Payment Links → New**. Create one link per amount in `amounts` in `js/config.js` (by default 3, 5, 10 and
   25), each a one-off price in your currency, named for example "Donation to RedLine".
4. Create one more link and choose **Customers choose what to pay**. This one is used when someone types an amount
   in Other.
5. In each link, open **After payment** and choose to redirect customers to
   `https://owenfasal.github.io/redline/?thanks=1#donate`. The site then shows a thank-you message.
6. Test it in Test mode with Stripe's test card `4242 4242 4242 4242`, any future date and any CVC.
7. When it works, switch the Dashboard to live mode, make the same links there, and paste the live links (they don't
   contain `test_`) into `js/config.js` next to each amount, and the extra link at `other`.
8. Only then set `provider: "stripe"`. The links in the file today are **test** links, so leave `provider` empty
   until the live ones are in.

### PayPal (quickest)

1. Make sure your PayPal account has a PayPal.me link (paypal.com/paypalme).
2. In `js/config.js` set `provider: "paypal"` and `paypal: "your-name"`.

The button opens `paypal.me/your-name/5EUR` with the chosen amount filled in. PayPal can't send people back to the
site, so there's no thank-you message.

### Ko-fi (simple, made for creators)

1. Create a page at ko-fi.com and connect PayPal or Stripe there to get paid.
2. In `js/config.js` set `provider: "kofi"` and `kofi: "your-name"`.

Visitors choose the amount on Ko-fi, and the site tells them which amount they picked.

### Currency and amounts

Set `currency` in `js/config.js` (for example `"EUR"` or `"USD"`) to the currency your checkout charges in. Every
price on the site follows it. Change `amounts` to change the buttons; with Stripe, make a link for each.

## Hosting

The site is live on GitHub Pages at **https://owenfasal.github.io/redline/**, published from the `main` branch of
https://github.com/OwenFasal/redline. The repository must stay public: Pages, the app's update check and the
download link all need it.

To publish a change, save your files, then in VS Code's terminal (inside this folder) run:

```
git add -A
git commit -m "Describe your change"
git push
```

GitHub rebuilds the site in about a minute. Pages caches files for about 10 minutes, hence the `?v=` above.

If `.github/workflows/discord-release.yml` changed, GitHub refuses the push until this Mac's sign-in may change
workflows: run `gh auth refresh -s workflow` once first.

Stripe's payment links send donors back to `https://owenfasal.github.io/redline/?thanks=1#donate`, which shows the
thank-you message. If the address ever changes (for example a custom domain), update the "After payment" redirect on
each payment link in Stripe, and Supabase's Site URL.
