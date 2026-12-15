import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";

import { loadCatalog, type CatalogIndex } from "../catalog.js";
import { analyzeDocument } from "../diagnostics.js";
import { scanDocument } from "../scanner.js";
import { collectTemplateDiagnostics } from "../capabilities/templateDiagnostics.js";
import { checkExitCode, checkTemplate, lookupAttribute } from "../capabilities/operations.js";

const catalog = loadCatalog(path.resolve(__dirname, "../../htmx.catalog.json"));

function input(
  text: string,
  languageId: "html" | "django-html" = "html",
  mode: "compatible" | "2" | "4" = "compatible",
) {
  return { text, languageId, mode, source: { kind: "stdin" as const, identity: "stdin" as const } };
}

test("matches direct diagnostics and UTF-16 ranges for both languages and all modes", () => {
  const text = `<form hx-method="trace" hx-status="{{ status }}" hx-status=""></form>\r\n<div hx-methd="post">😀</div>\r{% partial missing %}{% partialdef card %}{% endpartialdef %}{% partialdef card %}{% endpartialdef %}`;
  for (const languageId of ["html", "django-html"] as const) {
    for (const mode of ["compatible", "2", "4"] as const) {
      const expected = analyzeDocument(text, languageId, catalog, mode);
      const result = checkTemplate(input(text, languageId, mode), catalog);
      assert.ok(result.ok && result.operation === "check");
      assert.deepEqual(
        result.diagnostics.map(({ code, message, severity }) => ({ code, message, severity })),
        expected.map(({ code, message, severity }) => ({ code, message, severity })),
      );
    }
  }
});

test("uses supplied text and maps emoji, CRLF and lone CR offsets", () => {
  const text = `😀\r\n<div hx-methd="post"></div>\r<div hx-unknown></div>`;
  const result = checkTemplate(input(text), catalog);
  assert.ok(result.ok && result.operation === "check");
  assert.deepEqual(
    result.diagnostics.map(({ range }) => range.start),
    [
      { line: 1, character: 5 },
      { line: 2, character: 5 },
    ],
  );
});

test("shares diagnostic records for cached and fresh scans with UTF-16 ranges", () => {
  const text = `😀\r\n<div hx-status=""></div>\r<div hx-methd="post"></div>`;
  const fromCachedScan = collectTemplateDiagnostics(
    { text, languageId: "html", mode: "2" },
    catalog,
    scanDocument(text),
  );
  const fromFreshScan = collectTemplateDiagnostics({ text, languageId: "html", mode: "2" }, catalog);

  assert.deepEqual(fromCachedScan, fromFreshScan);
  assert.deepEqual(
    fromCachedScan.map(({ code, severity, range }) => ({ code, severity, range })),
    [
      {
        code: "version-mismatch",
        severity: "hint",
        range: { start: { line: 1, character: 5 }, end: { line: 1, character: 14 } },
      },
      {
        code: "unknown-attribute",
        severity: "warning",
        range: { start: { line: 2, character: 5 }, end: { line: 2, character: 13 } },
      },
    ],
  );
});

test("warning threshold reports hints without failing", () => {
  const result = checkTemplate(input(`<div hx-status=""></div>`, "html", "2"), catalog);
  assert.equal(checkExitCode(result, "warning"), 0);
  assert.equal(checkExitCode(result, "hint"), 1);
});

test("lookup preserves aliases, dynamic metadata and version mismatch", () => {
  const alias = lookupAttribute({ query: "data-hx-get", mode: "compatible" }, catalog);
  assert.ok(alias.ok && alias.operation === "catalog");
  assert.equal(alias.entry.canonicalName, "hx-get");
  const dynamic = lookupAttribute({ query: "hx-status:422", mode: "2" }, catalog);
  assert.ok(dynamic.ok && dynamic.operation === "catalog");
  assert.equal(dynamic.entry.displayName, "hx-status:422");
  assert.equal(dynamic.supportedInMode, false);
  assert.ok(dynamic.entry.pattern);
});

test("unknown lookup returns ATTRIBUTE_NOT_FOUND", () => {
  const result = lookupAttribute({ query: "hx-no-such-thing", mode: "compatible" }, catalog);
  assert.ok(!result.ok);
  assert.equal(result.error.code, "ATTRIBUTE_NOT_FOUND");
});

test("unexpected analyzer failures report INTERNAL_ERROR without details", () => {
  const broken = {
    get data(): never {
      throw new Error("secret internal detail");
    },
  } as unknown as CatalogIndex;
  const result = checkTemplate(input(`<div hx-get="/x"></div>`), broken);
  assert.ok(!result.ok);
  assert.equal(result.error.code, "INTERNAL_ERROR");
  assert.doesNotMatch(result.error.message, /secret/);
});
