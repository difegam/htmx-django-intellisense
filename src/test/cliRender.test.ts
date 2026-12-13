import assert from "node:assert/strict";
import test from "node:test";

import { renderHuman, renderJson } from "../cli/render.js";
import { makeFailure } from "../capabilities/contracts.js";
import type { CapabilityResult } from "../capabilities/contracts.js";

const checkResult: CapabilityResult = {
  schemaVersion: 1,
  operation: "check",
  ok: true,
  mode: "compatible",
  catalogVersions: { htmx2: "2.0.11", htmx4: "4.0.2" },
  source: { kind: "stdin", identity: "stdin" },
  diagnostics: [
    {
      code: "unknown-attribute",
      severity: "warning",
      message: "Unknown attribute",
      range: { start: { line: 0, character: 2 }, end: { line: 0, character: 8 } },
    },
  ],
};

test("JSON output is a single versioned envelope with no decoration", () => {
  assert.equal(renderJson(checkResult), `${JSON.stringify(checkResult)}\n`);
});

test("human output uses one-based coordinates and escapes terminal control sequences", () => {
  const output = renderHuman(checkResult, `\u001b]0;owned\u0007<div hx-bad></div>`);
  assert.match(output, /1:3/);
  assert.match(output, /\\x1b\]0;owned/);
  assert.doesNotMatch(output, /\u001b/);
});

test("over-budget JSON output returns a small output error envelope", () => {
  const huge: CapabilityResult = {
    ...checkResult,
    diagnostics: Array.from({ length: 60_000 }, () => ({
      ...checkResult.diagnostics[0]!,
      message: "x".repeat(80),
    })),
  };
  const output = renderJson(huge);
  assert.ok(Buffer.byteLength(output) < 200);
  assert.equal(JSON.parse(output).error.code, "OUTPUT_TOO_LARGE");
});

test("over-budget human output returns a small output error envelope", () => {
  const huge: CapabilityResult = {
    ...checkResult,
    diagnostics: Array.from({ length: 60_000 }, () => ({
      ...checkResult.diagnostics[0]!,
      message: "x".repeat(80),
    })),
  };
  const output = renderHuman(huge, "x".repeat(1_000));
  assert.ok(Buffer.byteLength(output) < 200);
  assert.equal(JSON.parse(output).error.code, "OUTPUT_TOO_LARGE");
});

test("failure JSON omits internal details", () => {
  const failure = makeFailure("check", "INVALID_ARGUMENT", "Invalid option.");
  assert.deepEqual(JSON.parse(renderJson(failure)), failure);
});
