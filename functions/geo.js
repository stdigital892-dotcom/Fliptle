"use strict";

// Server-side country detection for pricing.js. No new paid service: first
// checks the handful of geolocation headers a front end might add (App
// Engine, Cloudflare, or the generic x-country-code convention some CDNs
// use), then falls back to a free, keyless IP-to-country lookup
// (ipapi.co). Returns a country code or null; it never decides a default —
// createOrder (index.js) is what falls back to TIER2 pricing when this
// comes back null.

const COUNTRY_HEADERS = ["x-appengine-country", "x-country-code", "cf-ipcountry"];

/** Reads the request's geolocation headers, in order. null if none are present/valid. */
function countryFromHeaders(req) {
  if (!req) return null;
  for (const name of COUNTRY_HEADERS) {
    const value = typeof req.get === "function" ? req.get(name) : req.headers && req.headers[name];
    const cc = String(value || "").trim().toUpperCase();
    // App Engine sends "ZZ" for an unresolvable country — never usable.
    if (cc && cc !== "ZZ" && /^[A-Z]{2}$/.test(cc)) return cc;
  }
  return null;
}

/** The caller's IP: Express's own resolution first, else X-Forwarded-For. */
function clientIp(req) {
  if (!req) return null;
  if (req.ip) return req.ip;
  const xff = (req.headers && req.headers["x-forwarded-for"]) || "";
  const first = String(xff).split(",")[0].trim();
  return first || null;
}

/**
 * Free, keyless IP-to-country lookup. `fetchImpl` is injected so this is
 * unit-testable without a real network call. Never throws: returns null on
 * any failure, timeout, or unresolvable IP.
 */
async function countryFromIp(ip, fetchImpl, timeoutMs = 2000) {
  if (!ip || typeof fetchImpl !== "function") return null;
  const hasAbort = typeof AbortController !== "undefined";
  const controller = hasAbort ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetchImpl(`https://ipapi.co/${encodeURIComponent(ip)}/country/`, {
      signal: controller ? controller.signal : undefined,
    });
    if (!res || !res.ok) return null;
    const text = (await res.text()).trim().toUpperCase();
    return /^[A-Z]{2}$/.test(text) ? text : null;
  } catch (_) {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Headers first (free, no network), then the IP lookup. Never throws. */
async function detectCountry(req, fetchImpl) {
  const fromHeader = countryFromHeaders(req);
  if (fromHeader) return fromHeader;
  try {
    return await countryFromIp(clientIp(req), fetchImpl);
  } catch (_) {
    return null;
  }
}

/**
 * Last-resort pricing hint for when country detection fails outright AND
 * the user picked no region themselves: does the browser's Accept-Language
 * header carry an "-IN" region subtag (e.g. "en-IN", "hi-IN")? Used only to
 * decide whether to default to the IN price table instead of TIER2 — never
 * trusted over an actual detected country, and never overrides an explicit
 * region selection (see index.js).
 */
function acceptLanguageSuggestsIndia(req) {
  if (!req) return false;
  const value = typeof req.get === "function" ? req.get("accept-language") : req.headers && req.headers["accept-language"];
  return /-in\b/i.test(String(value || ""));
}

module.exports = {
  COUNTRY_HEADERS,
  countryFromHeaders,
  clientIp,
  countryFromIp,
  detectCountry,
  acceptLanguageSuggestsIndia,
};
