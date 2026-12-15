"use strict";

// Country-based pricing. One table, server-side only — createOrder is the
// only thing that ever turns a (plan, country/region) pair into an amount;
// the client never gets to send a price (see index.js). verifyPayment and
// razorpayWebhook both recompute the expected price from the `tier` that
// createOrder itself stamped into the Razorpay order's notes, and reject if
// what Razorpay actually captured doesn't match.
//
// Amounts are minor units (paise for INR, cents for USD) — same shape as
// the old fixed PAID_PLANS table this replaces.

const PLAN_NAMES = Object.freeze({ monthly: "Monthly", annual: "Annual" });
const VALID_PLANS = Object.keys(PLAN_NAMES);

const PRICE_TABLE = Object.freeze({
  IN:    Object.freeze({ currency: "INR", monthly: 9900, annual: 79900 }), // ₹99 / ₹799
  TIER1: Object.freeze({ currency: "USD", monthly: 399,  annual: 2999 }),  // $3.99 / $29.99
  TIER2: Object.freeze({ currency: "USD", monthly: 199,  annual: 1499 }),  // $1.99 / $14.99
});

// US, CA, GB, AU, NZ, SG, AE, CH, plus every EU member state.
const TIER1_COUNTRIES = new Set([
  "US", "CA", "GB", "AU", "NZ", "SG", "AE", "CH",
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR",
  "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK",
  "SI", "ES", "SE",
]);

/** ISO-3166 alpha-2 country code -> pricing tier key. Unknown -> TIER2. */
function tierForCountry(countryCode) {
  const cc = String(countryCode || "").trim().toUpperCase();
  if (cc === "IN") return "IN";
  if (TIER1_COUNTRIES.has(cc)) return "TIER1";
  return "TIER2";
}

/** True for a well-formed two-letter code — i.e. detection actually resolved one. */
function isKnownCountry(countryCode) {
  return /^[A-Za-z]{2}$/.test(String(countryCode || "").trim());
}

/**
 * The offer.html "Pricing region" selector only ever picks between the IN
 * table and the non-IN tables — it can never itself select TIER1 vs TIER2,
 * which stays purely server-detected from the country. `regionOverride` is
 * "IN" | "ROW" | "" (unset).
 *
 * Closing a pricing loophole: "IN" is only honoured when the server
 * actually detected India, or detection failed outright (no country code
 * at all) — never when it positively detected a DIFFERENT real country.
 * Without this, anyone outside India could send region="IN" and buy at
 * the INR price regardless of where they actually are. "ROW" has no such
 * restriction — it only ever steers a result away from the IN table,
 * which is always safe to honour regardless of what was detected.
 */
function resolveTier(countryCode, regionOverride) {
  const detectionFailed = !isKnownCountry(countryCode);
  if (regionOverride === "IN") {
    if (detectionFailed) return "IN";
    return tierForCountry(countryCode); // "IN" honoured only if that's what was actually detected
  }
  if (regionOverride === "ROW") {
    if (detectionFailed) return "TIER2";
    const detected = tierForCountry(countryCode);
    return detected === "IN" ? "TIER2" : detected; // a non-India override never lands on the IN table
  }
  return detectionFailed ? "TIER2" : tierForCountry(countryCode);
}

/** The price row for an already-resolved tier key. null for an unknown plan/tier. */
function priceForTier(planId, tierKey) {
  if (!VALID_PLANS.includes(planId)) return null;
  const row = PRICE_TABLE[tierKey];
  if (!row) return null;
  const amount = row[planId];
  if (typeof amount !== "number") return null;
  return { tier: tierKey, currency: row.currency, amount, planName: PLAN_NAMES[planId] };
}

/** Resolves a tier from country + region override, then prices it. */
function priceFor(planId, countryCode, regionOverride) {
  return priceForTier(planId, resolveTier(countryCode, regionOverride));
}

module.exports = {
  PLAN_NAMES,
  VALID_PLANS,
  PRICE_TABLE,
  TIER1_COUNTRIES,
  tierForCountry,
  isKnownCountry,
  resolveTier,
  priceForTier,
  priceFor,
};
