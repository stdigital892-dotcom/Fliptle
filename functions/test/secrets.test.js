"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { trimSecret } = require("../secrets");

test("trimSecret strips a trailing newline and space", () => {
  assert.equal(trimSecret("rzp_live_abc123\n "), "rzp_live_abc123");
});

test("trimSecret strips leading and trailing whitespace of any kind", () => {
  assert.equal(trimSecret("  whsec_abc \t\n"), "whsec_abc");
});

test("trimSecret leaves an already-clean value unchanged", () => {
  assert.equal(trimSecret("rzp_live_abc123"), "rzp_live_abc123");
});

test("trimSecret treats null/undefined/empty as an empty string", () => {
  assert.equal(trimSecret(null), "");
  assert.equal(trimSecret(undefined), "");
  assert.equal(trimSecret(""), "");
});
