/* =========================================================
   RedLine: site settings

   The one place for the website's settings: release facts (read by
   every page), links, donations and the demo HUD's electricity price.
   Step-by-step donation setup: README.md, "Turn on donations".

   Everything here is public (it ships with the website), so only put
   links and usernames here. Never put a secret key in this file.

   Release facts: the pages also carry the same values as plain text
   (marked data-release="mac.version" and so on), so they read right
   without JavaScript. js/main.js fills those elements from here; keep
   the two in step at every release. The site never asks GitHub for
   anything: the facts below are pasted in at release time.
   ========================================================= */
window.REDLINE_CONFIG = {
  release: {
    mac: {
      status: "available",
      version: "2.0.0",                   // shown "2.0" where a short form reads better ("Version 2.0")
      build: 11,
      tag: "v2.0.0",
      date: "2026-12-11",                 // GitHub published_at 2026-12-11T13:47:01Z, shown "11 December 2026"
      size: 3647165,                      // bytes, shown "3.6 MB" (decimal)
      // A fallback for people checking by hand; GitHub's own digest for the asset is the authority.
      sha256: "f85ea68edcfabac88ce344186504df42fb3e2408a1fa036763ec2f9d1fd068e8",
      // Exactly this: installed copies, the website's buttons and the Discord post depend on the name.
      url: "https://github.com/OwenFasal/redline/releases/latest/download/Redline.dmg",
      notes: "https://github.com/OwenFasal/redline/releases/tag/v2.0.0",
      // The tag's own URL, never through latest/: a later release may not carry this file.
      checksums: "https://github.com/OwenFasal/redline/releases/download/v2.0.0/SHA256SUMS",
      requires: "macOS 14 or later · Apple silicon"
    },
    windows: {
      status: "planned",                  // "available" only after a Windows build has passed its release checks
      label: "Planned",
      version: null,
      date: null,                         // no date until a release exists
      url: null                           // never set before then; no installer name anywhere
    },
    all: "https://github.com/OwenFasal/redline/releases"
  },

  links: {
    discord: "https://discord.gg/5ampB8UPJC",
    github: "https://github.com/OwenFasal/redline"
  },

  donations: {
    // Which service takes the money: "stripe", "paypal" or "kofi".
    // Leave it as "" until your account is ready; the card then says
    // "Donations open soon". (The Stripe links below are still TEST
    // links, so donations stay off until live ones replace them.)
    provider: "",

    // The currency your donation page charges in, for example "EUR" or "USD".
    // Every price on the site (the amount buttons) follows it.
    currency: "EUR",

    // The amount buttons. With Stripe, make one Payment Link per amount below.
    amounts: [3, 5, 10, 25],

    // Stripe: one Payment Link per amount, plus one link with
    // "Customers choose what to pay" for the Other field.
    // They look like https://buy.stripe.com/...
    // These are TEST links (they contain "test_"): no real money moves.
    // Swap in your live links when you switch Stripe to live mode.
    stripe: {
      3: "https://buy.stripe.com/test_eVqaEX3B92Rsddr6eQa3u00",
      5: "https://buy.stripe.com/test_28EcN54Fd9fQ8Xbav6a3u01",
      10: "https://buy.stripe.com/test_9B69AT7RpfEeb5jcDea3u02",
      25: "https://buy.stripe.com/test_fZu8wPgnVfEeb5jfPqa3u03",
      other: "https://donate.stripe.com/test_9B600j5Jh4ZAc9n8mYa3u04"
    },

    // PayPal: your PayPal.me name (paypal.me/<name>). The amount and
    // currency are filled in for the visitor.
    paypal: "",

    // Ko-fi: your Ko-fi name (ko-fi.com/<name>). Visitors choose the
    // amount on Ko-fi itself.
    kofi: ""
  },

  // Electricity price for the demo HUD's "Energy cost" reading (Balanced
  // and Detailed modes): per kWh, taxes included, in `currency`.
  // The app's own preset for Spain → Seville: Eurostat nrg_pc_204, 2026-S1,
  // households, band DC (2,500-4,999 kWh), all taxes included: 0.2509 €/kWh
  // (RedLine/ElectricityPriceData.swift). Change it with the app's data.
  energy: {
    pricePerKWh: 0.2509,
    place: "Seville",
    currency: "EUR"
  }
};
