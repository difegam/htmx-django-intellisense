import type { CatalogIndex } from "../catalog.js";
import { collectTemplateDiagnostics } from "./templateDiagnostics.js";
import {
  CapabilityResultSchema,
  CheckInputSchema,
  LookupInputSchema,
  catalogVersions,
  makeFailure,
  versionApplies,
  type CapabilityResult,
  type CheckInput,
  type LookupInput,
  type Severity,
} from "./contracts.js";

export function checkTemplate(input: CheckInput, catalog: CatalogIndex): CapabilityResult {
  const parsed = CheckInputSchema.safeParse(input);
  if (!parsed.success) {
    return makeFailure("check", "INVALID_INPUT", "The check request is invalid.");
  }

  const request = parsed.data;
  try {
    const diagnostics = collectTemplateDiagnostics(request, catalog);
    return CapabilityResultSchema.parse({
      schemaVersion: 1,
      operation: "check",
      ok: true,
      mode: request.mode,
      catalogVersions: catalogVersions(catalog),
      source: request.source,
      diagnostics,
    });
  } catch {
    return makeFailure("check", "INTERNAL_ERROR", "The capability check could not be completed.");
  }
}

export function lookupAttribute(input: LookupInput, catalog: CatalogIndex): CapabilityResult {
  const parsed = LookupInputSchema.safeParse(input);
  if (!parsed.success) {
    return makeFailure("catalog", "INVALID_INPUT", "The catalog request is invalid.");
  }

  const request = parsed.data;
  const resolved = catalog.resolve(request.query.trim());
  if (resolved === undefined) {
    return makeFailure(
      "catalog",
      "ATTRIBUTE_NOT_FOUND",
      `No HTMX catalog entry matches '${request.query.trim()}'.`,
    );
  }
  try {
    return CapabilityResultSchema.parse({
      schemaVersion: 1,
      operation: "catalog",
      ok: true,
      mode: request.mode,
      catalogVersions: catalogVersions(catalog),
      query: request.query,
      supportedInMode: versionApplies(resolved.versions, request.mode),
      entry: resolved,
    });
  } catch {
    return makeFailure("catalog", "INTERNAL_ERROR", "The catalog entry could not be serialized safely.");
  }
}

export function checkExitCode(result: CapabilityResult, failOn: Severity): 0 | 1 | 2 {
  if (!result.ok) return 2;
  if (result.operation !== "check") return 0;
  const hasFinding = result.diagnostics.some(
    (diagnostic) => failOn === "hint" || diagnostic.severity === "warning",
  );
  return hasFinding ? 1 : 0;
}
