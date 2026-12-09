/* =========================================================
   Redline — site settings

   This is the only file you need to edit to turn on donations.
   Step-by-step setup: README.md → "Turn on donations".

   Everything here is public (it ships with the website), so only
   put links and usernames here. Never put a secret key in this file.
   ========================================================= */
window.REDLINE_CONFIG = {
  donations: {
    // Which service takes the money: "stripe", "paypal" or "kofi".
    // Leave it as "" until your account is ready; the button then says
    // "Donations open soon".
    provider: "stripe",

    // The currency your donation page charges in, for example "EUR" or "USD".
    // Every price on the site (buttons, "€0 forever") follows it.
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

  // Electricity price for the HUD's "Energy cost" reading (Balanced and
  // Detailed modes): euros per kWh, taxes included.
  // All of mainland Spain pays the same regulated price (PVPC), so Seville's
  // price is the national one. December 2026 average: about 0.31 €/kWh
  // with IVA (21%) and the electricity tax. Update it when prices move.
  energy: {
    pricePerKWh: 0.31,
    place: "Seville"
  }
};
