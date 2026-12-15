"use strict";

// Server-side country detection for pricing.js. No new paid service: first
// checks the handful of geolocation headers a front end might add (App
// Engine, Cloudflare, or the generic x-country-code convention some CDNs
// use), then falls back to a free, keyless IP-to-country lookup against
// several providers in order (ipapi.co, country.is, ipwho.is), stopping at
// the first valid result. Never throws, and never returns the full IP to a
// caller for logging — only a country code, a source, and (on failure) a
// reason/attempts list, so a caller can log what happened without ever
// logging the IP itself (see index.js).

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

/** RFC 1918 / loopback / link-local — never a usable signal for where the buyer is. */
function isPrivateIp(ip) {
  const v = String(ip || "").trim();
  if (!v) return true;
  if (v === "::1") return true;
  if (/^127\./.test(v)) return true;
  if (/^10\./.test(v)) return true;
  if (/^169\.254\./.test(v)) return true;
  return false;
}

/** 4 or 6, or null — never the IP itself; for logging only. */
function ipVersion(ip) {
  if (!ip) return null;
  return String(ip).includes(":") ? 6 : 4;
}

/**
 * Resolves the buyer's real IP, with the reason when it can't.
 *
 * On Cloud Run / Cloud Functions, `req.ip` is Google's own front-end
 * address, not the caller's — useless for geolocation. X-Forwarded-For's
 * EARLIER entries are whatever the client claimed (freely forgeable); the
 * RIGHTMOST entry is the one Google's front end itself appended, from the
 * actual TCP connection, so that's the one to trust. `req.ip` is only a
 * last-resort fallback if X-Forwarded-For is missing entirely.
 */
function resolveClientIp(req) {
  if (!req) return { ip: null, reason: "no_request" };
  const xff = (req.headers && req.headers["x-forwarded-for"]) || "";
  const parts = String(xff).split(",").map((s) => s.trim()).filter(Boolean);
  if (parts.length) {
    const rightmost = parts[parts.length - 1];
    if (!isPrivateIp(rightmost)) return { ip: rightmost, reason: null };
    // The rightmost X-Forwarded-For entry was private — don't fall back to
    // an earlier (forgeable) entry; try req.ip instead.
    if (req.ip && !isPrivateIp(req.ip)) return { ip: req.ip, reason: null };
    return { ip: null, reason: "private_ip" };
  }
  if (req.ip) {
    if (!isPrivateIp(req.ip)) return { ip: req.ip, reason: null };
    return { ip: null, reason: "private_ip" };
  }
  return { ip: null, reason: "no_ip" };
}

/** Back-compat convenience: just the IP, or null. */
function clientIp(req) {
  return resolveClientIp(req).ip;
}

// Free, keyless IP-to-country providers, tried in this order. Each has its
// own response shape.
const IP_COUNTRY_PROVIDERS = [
  {
    name: "ipapi.co",
    url: (ip) => `https://ipapi.co/${encodeURIComponent(ip)}/country/`,
    parse: async (res) => {
      const text = (await res.text()).trim().toUpperCase();
      return /^[A-Z]{2}$/.test(text) ? text : null;
    },
  },
  {
    name: "country.is",
    url: (ip) => `https://api.country.is/${encodeURIComponent(ip)}`,
    parse: async (res) => {
      const body = await res.json().catch(() => null);
      const cc = String((body && body.country) || "").trim().toUpperCase();
      return /^[A-Z]{2}$/.test(cc) ? cc : null;
    },
  },
  {
    name: "ipwho.is",
    url: (ip) => `https://ipwho.is/${encodeURIComponent(ip)}`,
    parse: async (res) => {
      const body = await res.json().catch(() => null);
      const cc = String((body && body.country_code) || "").trim().toUpperCase();
      return /^[A-Z]{2}$/.test(cc) ? cc : null;
    },
  },
];

/** One provider, one request, one 2s-default timeout. Never throws. */
async function tryProvider(provider, ip, fetchImpl, timeoutMs) {
  const hasAbort = typeof AbortController !== "undefined";
  const controller = hasAbort ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetchImpl(provider.url(ip), { signal: controller ? controller.signal : undefined });
    if (!res || !res.ok) return { country: null, outcome: res ? "http_" + res.status : "no_response" };
    const country = await provider.parse(res);
    return country ? { country, outcome: "ok" } : { country: null, outcome: "invalid_body" };
  } catch (e) {
    const timedOut = !!(controller && controller.signal && controller.signal.aborted);
    return { country: null, outcome: timedOut ? "timeout" : "error:" + (e && e.message) };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Tries each provider in order, 2s timeout each, stopping at the first
 * valid two-letter result. `fetchImpl` is injected so this is
 * unit-testable without a real network call. Never throws.
 *
 * Returns { country, source, attempts }. `source` is the winning
 * provider's name, or null if every provider failed. `attempts` is
 * [{ provider, outcome }] for every provider actually tried — logged by
 * the caller when nothing answers (see index.js); never includes the IP.
 */
async function countryFromIp(ip, fetchImpl, timeoutMs = 2000) {
  const attempts = [];
  if (!ip || typeof fetchImpl !== "function") {
    return { country: null, source: null, attempts };
  }
  for (const provider of IP_COUNTRY_PROVIDERS) {
    const result = await tryProvider(provider, ip, fetchImpl, timeoutMs);
    attempts.push({ provider: provider.name, outcome: result.outcome });
    if (result.country) return { country: result.country, source: provider.name, attempts };
  }
  return { country: null, source: null, attempts };
}

/**
 * Full detection: headers first (free, no network), then the IP lookup
 * across all providers. Never throws.
 *
 * Returns { country, source, attempts, reason }. `source` is "header", a
 * provider name, or null. `reason` is only set when `country` is null —
 * "no_ip" | "private_ip" | "all_providers_failed" (see `attempts` for why
 * each provider failed).
 */
async function detectCountry(req, fetchImpl) {
  const fromHeader = countryFromHeaders(req);
  if (fromHeader) return { country: fromHeader, source: "header", attempts: [], reason: null };

  const { ip, reason } = resolveClientIp(req);
  if (!ip) {
    return { country: null, source: null, attempts: [], reason: reason || "no_ip" };
  }
  try {
    const result = await countryFromIp(ip, fetchImpl);
    if (result.country) {
      return { country: result.country, source: result.source, attempts: result.attempts, reason: null };
    }
    return { country: null, source: null, attempts: result.attempts, reason: "all_providers_failed" };
  } catch (_) {
    return { country: null, source: null, attempts: [], reason: "error" };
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
  IP_COUNTRY_PROVIDERS,
  countryFromHeaders,
  isPrivateIp,
  ipVersion,
  resolveClientIp,
  clientIp,
  countryFromIp,
  detectCountry,
  acceptLanguageSuggestsIndia,
};
