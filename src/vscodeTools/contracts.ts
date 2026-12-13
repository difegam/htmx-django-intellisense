import * as z from "zod";

import type { CatalogData, CatalogIndex, HtmxVersionMode } from "../catalog.js";
import { catalogVersions, type CapabilityDiagnostic, type LanguageId } from "../capabilities/contracts.js";
import { utf8ByteLength } from "../capabilities/limits.js";

export const CHECK_ACTIVE_TEMPLATE_TOOL_ID = "htmx-django-intellisense_checkActiveTemplate";
export const CHECK_ACTIVE_TEMPLATE_INPUT = z.strictObject({});

export const MAX_TOOL_DIAGNOSTICS = 50;
export const MAX_TOOL_RESULT_BYTES = 16 * 1024;

const severityRank = (diagnostic: CapabilityDiagnostic): number =>
  diagnostic.severity === "warning" ? 0 : 1;

/** Warnings first; `Array.prototype.sort` is stable, so source order is kept within a severity. */
export function orderToolDiagnostics(findings: readonly CapabilityDiagnostic[]): CapabilityDiagnostic[] {
  return [...findings].sort((left, right) => severityRank(left) - severityRank(right));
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
  catalogVersions: CatalogData["generatedFrom"];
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
    // `false` serializes one byte longer than `true`, so sizing the envelope with it is conservative.
    truncated: false,
  };

  // Keep an ordered prefix: stop at the first finding that does not fit so a later hint never
  // survives while an earlier warning is dropped. Each finding adds its JSON plus a separating comma.
  let size = utf8ByteLength(JSON.stringify(response));
  for (const finding of findings) {
    if (response.diagnostics.length >= MAX_TOOL_DIAGNOSTICS) break;
    size += utf8ByteLength(JSON.stringify(finding)) + (response.diagnostics.length > 0 ? 1 : 0);
    if (size > MAX_TOOL_RESULT_BYTES) break;
    response.diagnostics.push(finding);
  }
  response.truncated = response.diagnostics.length < findings.length;
  return response;
}
