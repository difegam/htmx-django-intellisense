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

test("accepts a warning diagnostic in a successful result", () => {
  const result = {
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
        message: "Unknown",
        range: { start: { line: 0, character: 1 }, end: { line: 0, character: 4 } },
      },
    ],
  };
  assert.equal(CapabilityResultSchema.safeParse(result).success, true);
});

test("rejects negative ranges and failures contain no stack", () => {
  const result = {
    schemaVersion: 1,
    operation: "check",
    ok: true,
    mode: "compatible",
    catalogVersions: { htmx2: "2", htmx4: "4" },
    source: { kind: "stdin", identity: "stdin" },
    diagnostics: [
      {
        code: "x",
        severity: "hint",
        message: "x",
        range: { start: { line: -1, character: 0 }, end: { line: 0, character: 0 } },
      },
    ],
  };
  assert.equal(CapabilityResultSchema.safeParse(result).success, false);
  const reversed = {
    schemaVersion: 1,
    operation: "check",
    ok: true,
    mode: "compatible",
    catalogVersions: { htmx2: "2", htmx4: "4" },
    source: { kind: "stdin", identity: "stdin" },
    diagnostics: [
      {
        code: "x",
        severity: "hint",
        message: "x",
        range: { start: { line: 1, character: 0 }, end: { line: 0, character: 9 } },
      },
    ],
  };
  assert.equal(CapabilityResultSchema.safeParse(reversed).success, false);
  const failure = makeFailure("unknown", "INVALID_ARGUMENT", "Bad input");
  assert.deepEqual(Object.keys(failure).sort(), ["error", "ok", "operation", "schemaVersion"]);
});
