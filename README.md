# Redline website

The website for Redline, the free performance HUD for Mac. It's plain HTML, CSS and JavaScript, with no build step and nothing to install.

## Open it in VS Code

1. In VS Code, choose **File → Open Folder…** and pick this `redline-website` folder.
2. Install the **Live Server** extension (by Ritwick Dey) from the Extensions panel.
3. Right-click `index.html` and choose **Open with Live Server**. The site opens in your browser and reloads every time you save.

You can also double-click `index.html`, but some effects work best through Live Server.

## What's inside

```
redline-website/
├── index.html          The whole page: nav and mobile menu, hero, marquee, modes, features,
│                       thermal gauge, download and donate, FAQ, made by, footer
├── css/styles.css      All styling and the animation system. Colours, easing curves and
│                       durations are at the top under :root
├── js/main.js          Live HUD demo, hover highlights, pointer effects, accordion, donations
└── assets/             Logo, banner, favicon (SVG) and the black-and-white photo (WebP)
```

No libraries and no build step: the only outside requests are the Google Fonts.

## Motion and performance

The motion system lives at the top of `styles.css`: two easing curves (`--ease`, `--ease-out`) and a few durations. Everything reuses them:

- **Entrance**: the nav slides in and the headline rises word by word, as soon as the fonts are ready (never more than 0.45 s).
- **Scroll reveals**: add `class="reveal"` to any element to make it fade up when it scrolls into view. Stagger with `style="--d:120ms"`. Headlines with `data-split` rise word by word.
- **Pointer effects**: add `data-spotlight` to any card for the soft light that follows the mouse. Buttons lean slightly toward the cursor.
- **Scrolling**: native browser scrolling, never taken over. Anchor links glide with CSS, and the scroll progress line and hero parallax run on the browser's compositor where supported.
- **Modes section**: three HUD views (FPS, Balanced, Detailed) on a stage with a macOS-style menu bar of pinned readings and a legend for the HUD's markings. Point at any stat and it lights up together with its description, and the other way round. In FPS mode each part of the capsule has a labelled callout. The readings, their units and descriptions live in `READINGS` and `MODES` in `js/main.js`.
- **Also**: the live HUD (bars, graphs and gauges glide on the GPU), the sliding mode switch, a smooth FAQ accordion, the mobile menu, a sliding underline for the current section in the nav, and a curtain reveal on the photo.

How it stays smooth:

- Only `transform` and `opacity` are animated. There are no animated blurs and no width or height animations, except the FAQ opening.
- Nothing runs every frame unless something is moving. Off-screen parts pause, and so does everything when the tab is hidden.
- Slower devices, data-saver mode and **Reduce motion** get a lighter version (`html.lite`): no mouse effects, no film grain and no glass blur. With Reduce motion on, the site is completely still and fully readable.

## Before you publish

Search the code for `TODO` to find these:

- **Donations**: follow "Turn on donations" below. Until you do, the Donate button shows "Donations open soon".
- **Download button**: in `index.html` it points to `#`. Link it to your `.dmg` file.
- **Privacy and Terms**: the footer links point to `#`. Add the real pages.
- **HUD numbers**: the live HUD on the page is a simulation, not real data.
- **FAQ answers**: check they match what the finished app actually does.
- **Share image**: social networks usually need a PNG or JPG. Export `assets/banner.svg` to `banner.png` and update the `og:image` line in `index.html`.

## Turn on donations

The site never handles money or card details itself. The Donate button opens your payment provider's own secure checkout page. You only edit one file: `js/config.js`.

Pick one provider:

| | Stripe | PayPal | Ko-fi |
|---|---|---|---|
| Visitors pay with | Card, Apple Pay, Google Pay | PayPal account or card | Card or PayPal |
| Your amount buttons | Each opens its own checkout with that amount | Amount and currency filled in | Visitor picks the amount on Ko-fi |
| Setup effort | Most (one link per amount) | Least | Little |

Fees and rules change, so check each provider's current pricing page, and confirm they allow donations to an individual developer in Spain before you start. Money you receive may count as income in Spain; a *gestor* can tell you what to declare.

### Stripe (best checkout)

1. Create an account at stripe.com and finish the activation steps (your details, ID check and bank account). Stripe asks for these on its own site; never put them in this project.
2. Turn on **Test mode** in the Stripe Dashboard first, so you can try everything without real money.
3. Go to **Payment Links → New**. Create one link per amount in `amounts` in `js/config.js` (by default 3, 5, 10 and 25), each a one-off price in your currency, named for example "Donation to Redline".
4. Create one more link and choose **Customers choose what to pay**. This one is used when someone types an amount in Other.
5. In each link, open **After payment** and choose to redirect customers to your website: `https://your-site.com/?thanks=1#donate`. The site then shows a thank-you message.
6. In `js/config.js` set `provider: "stripe"` and paste each link next to its amount, and the extra link at `other`.
7. Test it: in Test mode, pay with Stripe's test card `4242 4242 4242 4242`, any future date and any CVC.
8. When it works, switch the Dashboard to live mode, make the same links there, and paste the live links (they don't contain `test_`).

### PayPal (quickest)

1. Make sure your PayPal account has a PayPal.me link (paypal.com/paypalme).
2. In `js/config.js` set `provider: "paypal"` and `paypal: "your-name"`.

The button opens `paypal.me/your-name/5EUR` with the chosen amount filled in. PayPal can't send people back to your site, so there's no thank-you message.

### Ko-fi (simple, made for creators)

1. Create a page at ko-fi.com and connect PayPal or Stripe there to get paid.
2. In `js/config.js` set `provider: "kofi"` and `kofi: "your-name"`.

Visitors choose the amount on Ko-fi, and the site tells them which amount they picked.

### Currency and amounts

Set `currency` in `js/config.js` (for example `"EUR"` or `"USD"`) to the currency your checkout charges in. Every price on the site follows it. Change `amounts` to change the buttons; with Stripe, make a link for each.

## Hosting

The site is live on GitHub Pages at **https://owenfasal.github.io/redline/**, published from the `main` branch of https://github.com/OwenFasal/redline.

To publish a change, save your files, then in VS Code's terminal (inside this folder) run:

```
git add -A
git commit -m "Describe your change"
git push
```

GitHub rebuilds the site in about a minute.

Stripe's payment links send donors back to `https://owenfasal.github.io/redline/?thanks=1#donate`, which shows the thank-you message. If the address ever changes (for example a custom domain), update the "After payment" redirect on each payment link in Stripe.
