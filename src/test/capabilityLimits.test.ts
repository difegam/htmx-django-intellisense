import assert from "node:assert/strict";
import test from "node:test";

import { exceedsCapabilityInputLimit, MAX_CAPABILITY_INPUT_BYTES } from "../capabilities/limits.js";

test("enforces the shared capability input limit by UTF-8 bytes", () => {
  const exactLimit = `${"a".repeat(MAX_CAPABILITY_INPUT_BYTES - 4)}😀`;
  assert.equal(new TextEncoder().encode(exactLimit).byteLength, MAX_CAPABILITY_INPUT_BYTES);
  assert.equal(exceedsCapabilityInputLimit(exactLimit), false);
  assert.equal(exceedsCapabilityInputLimit(`${exactLimit}a`), true);
});
