"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const pricing = require("../pricing");

test("tierForCountry: India is its own tier", () => {
  assert.equal(pricing.tierForCountry("IN"), "IN");
  assert.equal(pricing.tierForCountry("in"), "IN"); // case-insensitive
});

test("tierForCountry: TIER1 covers US/CA/GB/AU/NZ/SG/AE/CH and EU member states", () => {
  for (const cc of ["US", "CA", "GB", "AU", "NZ", "SG", "AE", "CH", "DE", "FR", "IE", "ES"]) {
    assert.equal(pricing.tierForCountry(cc), "TIER1", cc);
  }
});

test("tierForCountry: everything else, including an unknown/blank country, is TIER2", () => {
  for (const cc of ["BR", "ZA", "PK", "XX", "", null, undefined]) {
    assert.equal(pricing.tierForCountry(cc), "TIER2", String(cc));
  }
});

test("priceForTier: returns the exact minor-unit amounts from the price table", () => {
  assert.deepEqual(pricing.priceForTier("monthly", "IN"), { tier: "IN", currency: "INR", amount: 9900, planName: "Monthly" });
  assert.deepEqual(pricing.priceForTier("annual", "IN"), { tier: "IN", currency: "INR", amount: 79900, planName: "Annual" });
  assert.deepEqual(pricing.priceForTier("monthly", "TIER1"), { tier: "TIER1", currency: "USD", amount: 399, planName: "Monthly" });
  assert.deepEqual(pricing.priceForTier("annual", "TIER1"), { tier: "TIER1", currency: "USD", amount: 2999, planName: "Annual" });
  assert.deepEqual(pricing.priceForTier("monthly", "TIER2"), { tier: "TIER2", currency: "USD", amount: 199, planName: "Monthly" });
  assert.deepEqual(pricing.priceForTier("annual", "TIER2"), { tier: "TIER2", currency: "USD", amount: 1499, planName: "Annual" });
});

test("priceForTier: an unknown plan or tier returns null", () => {
  assert.equal(pricing.priceForTier("weekly", "IN"), null);
  assert.equal(pricing.priceForTier("monthly", "TIER3"), null);
  assert.equal(pricing.priceForTier("monthly", ""), null);
});

test("resolveTier: no override follows the detected country", () => {
  assert.equal(pricing.resolveTier("IN", ""), "IN");
  assert.equal(pricing.resolveTier("US", ""), "TIER1");
  assert.equal(pricing.resolveTier("BR", ""), "TIER2");
  assert.equal(pricing.resolveTier(null, ""), "TIER2");
});

test("resolveTier: the IN region override always forces the IN table", () => {
  assert.equal(pricing.resolveTier("US", "IN"), "IN");
  assert.equal(pricing.resolveTier(null, "IN"), "IN");
});

test("resolveTier: the ROW region override never lands on IN, even if the detected country is India", () => {
  assert.equal(pricing.resolveTier("IN", "ROW"), "TIER2");
  assert.equal(pricing.resolveTier("US", "ROW"), "TIER1");
  assert.equal(pricing.resolveTier("BR", "ROW"), "TIER2");
});

test("priceFor: a bogus plan id never prices, and an unrecognizable country string just falls back to TIER2", () => {
  assert.equal(pricing.priceFor("__proto__", "IN", ""), null);
  const price = pricing.priceFor("monthly", "NOT_A_COUNTRY", "");
  assert.equal(price.tier, "TIER2");
  assert.equal(price.currency, "USD");
  assert.equal(price.amount, 199);
});

test("priceFor: Indian buyers still price in INR regardless of region override noise", () => {
  const price = pricing.priceFor("monthly", "IN", "");
  assert.equal(price.currency, "INR");
  assert.equal(price.amount, 9900);
});
