import * as z from "zod";

import type { CatalogIndex, HtmxVersionMode } from "../catalog.js";
import {
  catalogVersions,
  makeFailure,
  type CapabilityDiagnostic,
  type CapabilityResult,
  type LanguageId,
} from "../capabilities/contracts.js";

export const CHECK_ACTIVE_TEMPLATE_TOOL_ID = "htmx-django-intellisense_checkActiveTemplate";
export const CHECK_ACTIVE_TEMPLATE_INPUT = z.strictObject({});

const generatedInputSchema = z.toJSONSchema(CHECK_ACTIVE_TEMPLATE_INPUT) as Record<string, unknown>;
delete generatedInputSchema.$schema;
export const CHECK_ACTIVE_TEMPLATE_INPUT_SCHEMA = generatedInputSchema;

export const MAX_TOOL_DIAGNOSTICS = 50;
export const MAX_TOOL_RESULT_BYTES = 16 * 1024;

export function orderToolDiagnostics(findings: readonly CapabilityDiagnostic[]): CapabilityDiagnostic[] {
  return findings
    .map((diagnostic, index) => ({ diagnostic, index }))
    .sort((left, right) => {
      const severityOrder =
        (left.diagnostic.severity === "warning" ? 0 : 1) - (right.diagnostic.severity === "warning" ? 0 : 1);
      return severityOrder || left.index - right.index;
    })
    .map(({ diagnostic }) => diagnostic);
}

export interface CheckedDocument {
  languageId: LanguageId;
  version: number;
  dirty: boolean;
}

export interface CheckTemplateResponse {
  schemaVersion: 1;
  operation: "check";
  ok: true;
  mode: HtmxVersionMode;
  catalogVersions: { htmx2: string; htmx4: string };
  document: CheckedDocument;
  diagnostics: CapabilityDiagnostic[];
  totalDiagnostics: number;
  truncated: boolean;
}

export function createCheckTemplateResponse(
  document: CheckedDocument,
  mode: HtmxVersionMode,
  catalog: CatalogIndex,
  findings: readonly CapabilityDiagnostic[],
): CheckTemplateResponse {
  const response: CheckTemplateResponse = {
    schemaVersion: 1,
    operation: "check",
    ok: true,
    mode,
    catalogVersions: catalogVersions(catalog),
    document,
    diagnostics: [],
    totalDiagnostics: findings.length,
    truncated: false,
  };

  // Keep an ordered prefix: stop at the first finding that does not fit so a later hint never
  // survives while an earlier warning is dropped.
  for (const finding of findings) {
    if (response.diagnostics.length >= MAX_TOOL_DIAGNOSTICS) break;
    response.diagnostics.push(finding);
    if (utf8Size(JSON.stringify(response)) > MAX_TOOL_RESULT_BYTES) {
      response.diagnostics.pop();
      break;
    }
  }
  response.truncated = response.diagnostics.length < findings.length;
  return response;
}

export function checkToolFailure(code: Parameters<typeof makeFailure>[1], message: string): CapabilityResult {
  return makeFailure("check", code, message);
}

export function serializeToolResult(result: CheckTemplateResponse | CapabilityResult): string {
  return JSON.stringify(result);
}

function utf8Size(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}
