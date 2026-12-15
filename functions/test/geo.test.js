"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const geo = require("../geo");

function reqWithHeaders(headers) {
  return { headers, get: (n) => headers[String(n).toLowerCase()] };
}

test("countryFromHeaders: reads x-appengine-country first", () => {
  const req = reqWithHeaders({ "x-appengine-country": "US" });
  assert.equal(geo.countryFromHeaders(req), "US");
});

test("countryFromHeaders: falls through to x-country-code, then cf-ipcountry", () => {
  assert.equal(geo.countryFromHeaders(reqWithHeaders({ "x-country-code": "gb" })), "GB");
  assert.equal(geo.countryFromHeaders(reqWithHeaders({ "cf-ipcountry": "de" })), "DE");
});

test("countryFromHeaders: App Engine's ZZ (unresolvable) is treated as absent", () => {
  assert.equal(geo.countryFromHeaders(reqWithHeaders({ "x-appengine-country": "ZZ" })), null);
});

test("countryFromHeaders: no usable header at all returns null", () => {
  assert.equal(geo.countryFromHeaders(reqWithHeaders({})), null);
  assert.equal(geo.countryFromHeaders(null), null);
});

test("clientIp: prefers req.ip, falls back to the first X-Forwarded-For entry", () => {
  assert.equal(geo.clientIp({ ip: "1.2.3.4", headers: {} }), "1.2.3.4");
  assert.equal(geo.clientIp({ headers: { "x-forwarded-for": "5.6.7.8, 9.9.9.9" } }), "5.6.7.8");
  assert.equal(geo.clientIp({ headers: {} }), null);
});

test("countryFromIp: parses a clean two-letter response", async () => {
  const fetchImpl = async () => ({ ok: true, text: async () => "FR\n" });
  assert.equal(await geo.countryFromIp("1.2.3.4", fetchImpl), "FR");
});

test("countryFromIp: a failed response, bad body, or thrown error all resolve to null, never throw", async () => {
  assert.equal(await geo.countryFromIp("1.2.3.4", async () => ({ ok: false })), null);
  assert.equal(await geo.countryFromIp("1.2.3.4", async () => ({ ok: true, text: async () => "Not found" })), null);
  assert.equal(await geo.countryFromIp("1.2.3.4", async () => { throw new Error("network down"); }), null);
  assert.equal(await geo.countryFromIp(null, async () => ({ ok: true, text: async () => "FR" })), null);
  assert.equal(await geo.countryFromIp("1.2.3.4", null), null);
});

test("detectCountry: prefers a header hit over any IP lookup", async () => {
  const req = reqWithHeaders({ "cf-ipcountry": "SE" });
  const fetchImpl = async () => { throw new Error("should not be called"); };
  assert.equal(await geo.detectCountry(req, fetchImpl), "SE");
});

test("detectCountry: falls back to the IP lookup when no header is present", async () => {
  const req = { headers: {}, ip: "1.2.3.4" };
  const fetchImpl = async () => ({ ok: true, text: async () => "NZ" });
  assert.equal(await geo.detectCountry(req, fetchImpl), "NZ");
});

test("detectCountry: never throws even if everything fails", async () => {
  const req = { headers: {} };
  await assert.doesNotReject(geo.detectCountry(req, async () => { throw new Error("down"); }));
});

test("acceptLanguageSuggestsIndia: true for an -IN region subtag, case-insensitively", () => {
  assert.equal(geo.acceptLanguageSuggestsIndia(reqWithHeaders({ "accept-language": "en-IN,en;q=0.9" })), true);
  assert.equal(geo.acceptLanguageSuggestsIndia(reqWithHeaders({ "accept-language": "hi-in" })), true);
});

test("acceptLanguageSuggestsIndia: false for anything else, including no header at all", () => {
  assert.equal(geo.acceptLanguageSuggestsIndia(reqWithHeaders({ "accept-language": "en-US,en;q=0.9" })), false);
  assert.equal(geo.acceptLanguageSuggestsIndia(reqWithHeaders({})), false);
  assert.equal(geo.acceptLanguageSuggestsIndia(null), false);
});
