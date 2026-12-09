"use strict";

// Normalizes a Firebase Secret Manager value. A secret pasted or piped into
// `firebase functions:secrets:set` can pick up a trailing newline or space;
// left untrimmed, that silently breaks every check downstream that compares
// it byte-for-byte — the rzp_live_ prefix check, the Razorpay Basic Auth
// header, and the webhook HMAC signature all fail against a value Razorpay
// itself never sees with that whitespace attached.
function trimSecret(value) {
  return String(value == null ? "" : value).trim();
}

module.exports = { trimSecret };
