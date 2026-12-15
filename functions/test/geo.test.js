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

// ---- isPrivateIp / ipVersion ------------------------------------------------

test("isPrivateIp: catches loopback, RFC1918 10.x, and link-local 169.254.x", () => {
  for (const ip of ["127.0.0.1", "10.0.0.5", "10.255.255.255", "169.254.1.1", "::1", "", null, undefined]) {
    assert.equal(geo.isPrivateIp(ip), true, String(ip));
  }
});

test("isPrivateIp: a normal public address is not private", () => {
  for (const ip of ["8.8.8.8", "203.0.113.5", "2001:4860:4860::8888"]) {
    assert.equal(geo.isPrivateIp(ip), false, ip);
  }
});

test("ipVersion: 4 for dotted-quad, 6 for anything with a colon, null for nothing", () => {
  assert.equal(geo.ipVersion("8.8.8.8"), 4);
  assert.equal(geo.ipVersion("2001:4860:4860::8888"), 6);
  assert.equal(geo.ipVersion(null), null);
  assert.equal(geo.ipVersion(""), null);
});

// ---- resolveClientIp / clientIp ---------------------------------------------

test("resolveClientIp: uses the RIGHTMOST X-Forwarded-For entry (Google's own hop), not a forgeable earlier one", () => {
  const req = { headers: { "x-forwarded-for": "1.2.3.4, 203.0.113.9" }, ip: "169.254.1.1" };
  // 1.2.3.4 is attacker-claimed and forgeable; 203.0.113.9 is what Google's
  // front end actually appended from the real TCP connection.
  assert.deepEqual(geo.resolveClientIp(req), { ip: "203.0.113.9", reason: null });
  assert.equal(geo.clientIp(req), "203.0.113.9");
});

test("resolveClientIp: a private rightmost XFF entry is never used; falls back to a public req.ip", () => {
  const req = { headers: { "x-forwarded-for": "203.0.113.9, 10.0.0.1" }, ip: "8.8.8.8" };
  assert.deepEqual(geo.resolveClientIp(req), { ip: "8.8.8.8", reason: null });
});

test("resolveClientIp: private rightmost XFF entry AND a private req.ip -> no usable IP, reason private_ip", () => {
  const req = { headers: { "x-forwarded-for": "203.0.113.9, 10.0.0.1" }, ip: "127.0.0.1" };
  assert.deepEqual(geo.resolveClientIp(req), { ip: null, reason: "private_ip" });
});

test("resolveClientIp: no X-Forwarded-For at all falls back to req.ip", () => {
  assert.deepEqual(geo.resolveClientIp({ headers: {}, ip: "8.8.8.8" }), { ip: "8.8.8.8", reason: null });
});

test("resolveClientIp: nothing usable anywhere -> reason no_ip; no request at all -> no_request", () => {
  assert.deepEqual(geo.resolveClientIp({ headers: {} }), { ip: null, reason: "no_ip" });
  assert.deepEqual(geo.resolveClientIp(null), { ip: null, reason: "no_request" });
});

// ---- countryFromIp: multi-provider fallback ---------------------------------

function textRes(body, ok = true) {
  return { ok, text: async () => body };
}
function jsonRes(body, ok = true) {
  return { ok, json: async () => body };
}

test("countryFromIp: the first provider (ipapi.co) answering wins", async () => {
  const fetchImpl = async () => textRes("FR\n");
  const result = await geo.countryFromIp("8.8.8.8", fetchImpl);
  assert.equal(result.country, "FR");
  assert.equal(result.source, "ipapi.co");
  assert.deepEqual(result.attempts, [{ provider: "ipapi.co", outcome: "ok" }]);
});

test("countryFromIp: provider 1 fails, provider 2 (country.is) succeeds", async () => {
  let call = 0;
  const fetchImpl = async (url) => {
    call++;
    if (url.includes("ipapi.co")) return textRes("", false); // http failure
    if (url.includes("country.is")) return jsonRes({ country: "DE" });
    throw new Error("should not reach provider 3");
  };
  const result = await geo.countryFromIp("8.8.8.8", fetchImpl);
  assert.equal(result.country, "DE");
  assert.equal(result.source, "country.is");
  assert.equal(call, 2);
  assert.equal(result.attempts.length, 2);
  assert.equal(result.attempts[0].provider, "ipapi.co");
  assert.match(result.attempts[0].outcome, /^http_/);
  assert.equal(result.attempts[1].provider, "country.is");
  assert.equal(result.attempts[1].outcome, "ok");
});

test("countryFromIp: providers 1 and 2 fail, provider 3 (ipwho.is) succeeds", async () => {
  const fetchImpl = async (url) => {
    if (url.includes("ipapi.co")) return textRes("not a country", true); // bad body
    if (url.includes("country.is")) throw new Error("timeout-ish");
    if (url.includes("ipwho.is")) return jsonRes({ country_code: "NZ" });
    throw new Error("unexpected provider");
  };
  const result = await geo.countryFromIp("8.8.8.8", fetchImpl);
  assert.equal(result.country, "NZ");
  assert.equal(result.source, "ipwho.is");
  assert.equal(result.attempts.length, 3);
  assert.equal(result.attempts[0].outcome, "invalid_body");
  assert.match(result.attempts[1].outcome, /^error:/);
  assert.equal(result.attempts[2].outcome, "ok");
});

test("countryFromIp: all three providers fail -> null country, source null, three attempts logged", async () => {
  const fetchImpl = async () => textRes("", false);
  const result = await geo.countryFromIp("8.8.8.8", fetchImpl);
  assert.equal(result.country, null);
  assert.equal(result.source, null);
  assert.equal(result.attempts.length, 3);
  assert.ok(result.attempts.every((a) => a.outcome.startsWith("http_")));
});

test("countryFromIp: no IP or no fetchImpl returns null with zero attempts, never throws", async () => {
  assert.deepEqual(await geo.countryFromIp(null, async () => textRes("FR")), { country: null, source: null, attempts: [] });
  assert.deepEqual(await geo.countryFromIp("8.8.8.8", null), { country: null, source: null, attempts: [] });
});

test("countryFromIp: a thrown error from fetch is recorded as an error outcome, never thrown onward", async () => {
  const fetchImpl = async () => { throw new Error("network down"); };
  const result = await geo.countryFromIp("8.8.8.8", fetchImpl);
  assert.equal(result.country, null);
  assert.equal(result.attempts.length, 3);
  for (const a of result.attempts) assert.equal(a.outcome, "error:network down");
});

// ---- detectCountry: end to end ----------------------------------------------

test("detectCountry: prefers a header hit over any IP lookup", async () => {
  const req = reqWithHeaders({ "cf-ipcountry": "SE" });
  const fetchImpl = async () => { throw new Error("should not be called"); };
  const result = await geo.detectCountry(req, fetchImpl);
  assert.deepEqual(result, { country: "SE", source: "header", attempts: [], reason: null });
});

test("detectCountry: falls back to the IP lookup when no header is present", async () => {
  const req = { headers: {}, ip: "8.8.8.8" };
  const fetchImpl = async () => textRes("NZ");
  const result = await geo.detectCountry(req, fetchImpl);
  assert.equal(result.country, "NZ");
  assert.equal(result.source, "ipapi.co");
});

test("detectCountry: no usable IP at all -> country null, reason explains why (never throws)", async () => {
  const req = { headers: {} };
  const result = await geo.detectCountry(req, async () => { throw new Error("should not be called"); });
  assert.deepEqual(result, { country: null, source: null, attempts: [], reason: "no_ip" });
});

test("detectCountry: a private IP (e.g. VPN exit behind an internal proxy hop) is never sent to a provider", async () => {
  const req = { headers: { "x-forwarded-for": "10.0.0.1" }, ip: "127.0.0.1" };
  const result = await geo.detectCountry(req, async () => { throw new Error("should not be called"); });
  assert.deepEqual(result, { country: null, source: null, attempts: [], reason: "private_ip" });
});

test("detectCountry: all providers fail -> country null, reason all_providers_failed, attempts populated", async () => {
  const req = { headers: {}, ip: "8.8.8.8" };
  const result = await geo.detectCountry(req, async () => textRes("", false));
  assert.equal(result.country, null);
  assert.equal(result.reason, "all_providers_failed");
  assert.equal(result.attempts.length, 3);
});

test("detectCountry: never throws even if everything fails", async () => {
  const req = { headers: {}, ip: "8.8.8.8" };
  await assert.doesNotReject(geo.detectCountry(req, async () => { throw new Error("down"); }));
});

// ---- acceptLanguageSuggestsIndia ---------------------------------------------

test("acceptLanguageSuggestsIndia: true for an -IN region subtag, case-insensitively", () => {
  assert.equal(geo.acceptLanguageSuggestsIndia(reqWithHeaders({ "accept-language": "en-IN,en;q=0.9" })), true);
  assert.equal(geo.acceptLanguageSuggestsIndia(reqWithHeaders({ "accept-language": "hi-in" })), true);
});

test("acceptLanguageSuggestsIndia: false for anything else, including no header at all", () => {
  assert.equal(geo.acceptLanguageSuggestsIndia(reqWithHeaders({ "accept-language": "en-US,en;q=0.9" })), false);
  assert.equal(geo.acceptLanguageSuggestsIndia(reqWithHeaders({})), false);
  assert.equal(geo.acceptLanguageSuggestsIndia(null), false);
});
