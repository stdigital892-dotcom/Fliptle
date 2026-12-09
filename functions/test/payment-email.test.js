"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const paymentEmail = require("../payment-email");

test("copy rule: never says Buy or Purchase, always says Open the Rescue app to continue", () => {
  const params = { planName: "Monthly", amountRupees: 99, currency: "INR", expiresAtMs: Date.now() };
  const html = paymentEmail.buildHtml(params);
  const text = paymentEmail.buildText(params);
  for (const forbidden of ["Buy", "buy now", "Purchase", "purchase"]) {
    assert.equal(html.includes(forbidden), false, `html must not contain "${forbidden}"`);
    assert.equal(text.includes(forbidden), false, `text must not contain "${forbidden}"`);
  }
  assert.match(html, /Open the Rescue app to continue/);
  assert.match(text, /Open the Rescue app to continue/);
});

test("includes the plan name, the amount, and the active-until date", () => {
  const expiresAtMs = Date.UTC(2026, 9, 5, 5, 0, 0);
  const html = paymentEmail.buildHtml({ planName: "Annual", amountRupees: 799, currency: "INR", expiresAtMs });
  assert.match(html, /Annual/);
  assert.match(html, /₹799/);
  assert.match(html, /5 Oct 2026/);
});

test("formatAmount: INR renders with the rupee sign, other currencies fall back to a code prefix", () => {
  assert.equal(paymentEmail.formatAmount(99, "INR"), "₹99");
  assert.equal(paymentEmail.formatAmount(79.5, "INR"), "₹79.50");
  assert.equal(paymentEmail.formatAmount(10, "USD"), "USD 10");
});

test("formatIstDate renders a short human date", () => {
  assert.equal(paymentEmail.formatIstDate(Date.UTC(2026, 9, 5, 5, 0, 0)), "5 Oct 2026");
});

test("omits the 'until' clause gracefully when there is no expiry date", () => {
  const html = paymentEmail.buildHtml({ planName: "Monthly", amountRupees: 99, currency: "INR", expiresAtMs: NaN });
  assert.match(html, /is active\./);
  assert.equal(html.includes("until "), false);
});
