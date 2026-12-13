import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

import * as z from "zod";

import { loadCatalog } from "../catalog.js";
import type { CapabilityDiagnostic, Severity } from "../capabilities/contracts.js";
import {
  CHECK_ACTIVE_TEMPLATE_INPUT,
  CHECK_ACTIVE_TEMPLATE_TOOL_ID,
  createCheckTemplateResponse,
  MAX_TOOL_DIAGNOSTICS,
  MAX_TOOL_RESULT_BYTES,
  orderToolDiagnostics,
} from "../vscodeTools/contracts.js";

const catalog = loadCatalog(path.resolve(__dirname, "../../htmx.catalog.json"));

function finding(code: string, severity: Severity, line: number, message = code): CapabilityDiagnostic {
  return {
    code,
    severity,
    message,
    range: { start: { line, character: 0 }, end: { line, character: 1 } },
  };
}

function utf8Size(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value), "utf8");
}

test("declares a stable strict empty-object input contract", () => {
  const manifest = JSON.parse(readFileSync(path.resolve(__dirname, "../../package.json"), "utf8")) as {
    contributes: { languageModelTools?: Array<{ name: string; inputSchema: unknown }> };
  };
  const { $schema: _dialect, ...inputSchema } = z.toJSONSchema(CHECK_ACTIVE_TEMPLATE_INPUT);
  const [tool] = manifest.contributes.languageModelTools ?? [];
  assert.equal(CHECK_ACTIVE_TEMPLATE_TOOL_ID, "htmx-django-intellisense_checkActiveTemplate");
  assert.equal(tool?.name, CHECK_ACTIVE_TEMPLATE_TOOL_ID);
  assert.deepEqual(tool?.inputSchema, inputSchema);
  assert.deepEqual(inputSchema, { type: "object", properties: {}, additionalProperties: false });
});

test("caps results by finding count and UTF-8 bytes while retaining total count", () => {
  const findings = Array.from({ length: MAX_TOOL_DIAGNOSTICS + 10 }, (_, index) =>
    finding("unknown-attribute", "warning", index, `Unknown attribute ${index}`),
  );
  const result = createCheckTemplateResponse(
    { languageId: "html", version: 7, dirty: true },
    "2",
    catalog,
    findings,
  );

  assert.equal(result.totalDiagnostics, findings.length);
  assert.equal(result.diagnostics.length, MAX_TOOL_DIAGNOSTICS);
  assert.equal(result.truncated, true);
  assert.ok(utf8Size(result) <= MAX_TOOL_RESULT_BYTES);
});

test("keeps the longest prefix that fits the byte budget", () => {
  const findings = Array.from({ length: 40 }, (_, index) =>
    finding("padded", "warning", index, "é".repeat(400)),
  );
  const result = createCheckTemplateResponse(
    { languageId: "html", version: 1, dirty: false },
    "compatible",
    catalog,
    findings,
  );

  const kept = result.diagnostics.length;
  assert.ok(kept > 0 && kept < findings.length);
  assert.ok(utf8Size(result) <= MAX_TOOL_RESULT_BYTES);
  assert.ok(
    utf8Size({ ...result, diagnostics: findings.slice(0, kept + 1), truncated: false }) >
      MAX_TOOL_RESULT_BYTES,
  );
});

test("orders warnings before hints while preserving source order within each severity", () => {
  const findings = [
    finding("hint-first", "hint", 0),
    finding("warning-first", "warning", 1),
    finding("hint-second", "hint", 2),
    finding("warning-second", "warning", 3),
  ];
  assert.deepEqual(
    orderToolDiagnostics(findings).map(({ code }) => code),
    ["warning-first", "warning-second", "hint-first", "hint-second"],
  );
});

test("stops at the first finding that does not fit so results stay an ordered prefix", () => {
  const findings = [
    finding("large", "warning", 0, "😀".repeat(MAX_TOOL_RESULT_BYTES)),
    finding("small", "hint", 1, "Small diagnostic"),
  ];
  const result = createCheckTemplateResponse(
    { languageId: "html", version: 2, dirty: false },
    "compatible",
    catalog,
    findings,
  );

  assert.equal(result.diagnostics.length, 0);
  assert.equal(result.totalDiagnostics, 2);
  assert.equal(result.truncated, true);
  assert.ok(utf8Size(result) <= MAX_TOOL_RESULT_BYTES);
});
