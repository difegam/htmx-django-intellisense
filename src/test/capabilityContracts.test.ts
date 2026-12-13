import assert from "node:assert/strict";
import test from "node:test";

import { CapabilityResultSchema, CheckInputSchema, makeFailure } from "../capabilities/contracts.js";

test("rejects invalid mode and unknown request keys", () => {
  const base = {
    text: "",
    languageId: "html",
    mode: "compatible",
    source: { kind: "stdin", identity: "stdin" },
  };
  assert.equal(CheckInputSchema.safeParse({ ...base, mode: "3" }).success, false);
  assert.equal(CheckInputSchema.safeParse({ ...base, surprise: true }).success, false);
});

function checkResult(diagnostic: Record<string, unknown>) {
  return {
    schemaVersion: 1,
    operation: "check",
    ok: true,
    mode: "compatible",
    catalogVersions: { htmx2: "2.0.11", htmx4: "4.0.2" },
    source: { kind: "stdin", identity: "stdin" },
    diagnostics: [diagnostic],
  };
}

function diagnosticWithRange(start: [number, number], end: [number, number]) {
  return {
    code: "unknown-attribute",
    severity: "warning",
    message: "Unknown",
    range: {
      start: { line: start[0], character: start[1] },
      end: { line: end[0], character: end[1] },
    },
  };
}

test("accepts a warning diagnostic in a successful result", () => {
  const result = checkResult(diagnosticWithRange([0, 1], [0, 4]));
  assert.equal(CapabilityResultSchema.safeParse(result).success, true);
});

test("rejects negative ranges and failures contain no stack", () => {
  const negative = checkResult(diagnosticWithRange([-1, 0], [0, 0]));
  assert.equal(CapabilityResultSchema.safeParse(negative).success, false);
  const reversed = checkResult(diagnosticWithRange([1, 0], [0, 9]));
  assert.equal(CapabilityResultSchema.safeParse(reversed).success, false);
  const failure = makeFailure("unknown", "INVALID_ARGUMENT", "Bad input");
  assert.deepEqual(Object.keys(failure).sort(), ["error", "ok", "operation", "schemaVersion"]);
});
