import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

import { CatalogIndex, type CatalogData } from "../catalog.js";
import {
  CHECK_ACTIVE_TEMPLATE_INPUT_SCHEMA,
  CHECK_ACTIVE_TEMPLATE_TOOL_ID,
  createCheckTemplateResponse,
  MAX_TOOL_DIAGNOSTICS,
  MAX_TOOL_RESULT_BYTES,
  orderToolDiagnostics,
} from "../vscodeTools/contracts.js";

const catalog = new CatalogIndex(
  JSON.parse(readFileSync(path.resolve(__dirname, "../../htmx.catalog.json"), "utf8")) as CatalogData,
);

test("declares a stable strict empty-object input contract", () => {
  const manifest = JSON.parse(readFileSync(path.resolve(__dirname, "../../package.json"), "utf8")) as {
    contributes: { languageModelTools?: Array<{ name: string; inputSchema: unknown }> };
  };
  const [tool] = manifest.contributes.languageModelTools ?? [];
  assert.equal(CHECK_ACTIVE_TEMPLATE_TOOL_ID, "htmx-django-intellisense_checkActiveTemplate");
  assert.equal(tool?.name, CHECK_ACTIVE_TEMPLATE_TOOL_ID);
  assert.deepEqual(tool?.inputSchema, CHECK_ACTIVE_TEMPLATE_INPUT_SCHEMA);
  assert.deepEqual(CHECK_ACTIVE_TEMPLATE_INPUT_SCHEMA, {
    type: "object",
    properties: {},
    additionalProperties: false,
  });
});

test("caps results by finding count and UTF-8 bytes while retaining total count", () => {
  const findings = Array.from({ length: MAX_TOOL_DIAGNOSTICS + 10 }, (_, index) => ({
    code: "unknown-attribute",
    severity: "warning" as const,
    message: `Unknown attribute ${index}`,
    range: { start: { line: index, character: 0 }, end: { line: index, character: 2 } },
  }));
  const result = createCheckTemplateResponse(
    { languageId: "html", version: 7, dirty: true },
    "2",
    catalog,
    findings,
  );

  assert.equal(result.totalDiagnostics, findings.length);
  assert.equal(result.diagnostics.length, MAX_TOOL_DIAGNOSTICS);
  assert.equal(result.truncated, true);
  assert.ok(Buffer.byteLength(JSON.stringify(result), "utf8") <= MAX_TOOL_RESULT_BYTES);
});

test("orders warnings before hints while preserving source order within each severity", () => {
  const findings = [
    {
      code: "hint-first",
      severity: "hint" as const,
      message: "h1",
      range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } },
    },
    {
      code: "warning-first",
      severity: "warning" as const,
      message: "w1",
      range: { start: { line: 1, character: 0 }, end: { line: 1, character: 1 } },
    },
    {
      code: "hint-second",
      severity: "hint" as const,
      message: "h2",
      range: { start: { line: 2, character: 0 }, end: { line: 2, character: 1 } },
    },
    {
      code: "warning-second",
      severity: "warning" as const,
      message: "w2",
      range: { start: { line: 3, character: 0 }, end: { line: 3, character: 1 } },
    },
  ];
  assert.deepEqual(
    orderToolDiagnostics(findings).map(({ code }) => code),
    ["warning-first", "warning-second", "hint-first", "hint-second"],
  );
});

test("omits an oversized finding and continues selecting findings that fit", () => {
  const findings = [
    {
      code: "large",
      severity: "warning" as const,
      message: "😀".repeat(MAX_TOOL_RESULT_BYTES),
      range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } },
    },
    {
      code: "small",
      severity: "hint" as const,
      message: "Small diagnostic",
      range: { start: { line: 1, character: 0 }, end: { line: 1, character: 1 } },
    },
  ];
  const result = createCheckTemplateResponse(
    { languageId: "html", version: 2, dirty: false },
    "compatible",
    catalog,
    findings,
  );

  assert.equal(result.diagnostics.length, 1);
  assert.equal(result.diagnostics[0]?.code, "small");
  assert.equal(result.totalDiagnostics, 2);
  assert.equal(result.truncated, true);
  assert.ok(Buffer.byteLength(JSON.stringify(result), "utf8") <= MAX_TOOL_RESULT_BYTES);
});
