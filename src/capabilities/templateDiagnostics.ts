import type { CatalogIndex, HtmxVersionMode } from "../catalog.js";
import { analyzeDocument } from "../diagnostics.js";
import { createLineIndex } from "../partialRename.js";
import type { ScanResult } from "../scanner.js";
import type { CapabilityDiagnostic, LanguageId } from "./contracts.js";

export interface TemplateDiagnosticsInput {
  text: string;
  languageId: LanguageId;
  mode: HtmxVersionMode;
}

/** Convert analyzer offsets into transport-independent UTF-16 line/character records. */
export function collectTemplateDiagnostics(
  input: TemplateDiagnosticsInput,
  catalog: CatalogIndex,
  scan?: ScanResult,
): CapabilityDiagnostic[] {
  const lineIndex = createLineIndex(input.text);
  return analyzeDocument(input.text, input.languageId, catalog, input.mode, scan).map((issue) => ({
    code: issue.code,
    severity: issue.severity,
    message: issue.message,
    range: { start: lineIndex(issue.start), end: lineIndex(issue.end) },
  }));
}
