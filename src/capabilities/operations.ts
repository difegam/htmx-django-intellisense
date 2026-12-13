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
  type ErrorCode,
  type LookupInput,
  type Operation,
  type Severity,
} from "./contracts.js";

function invalid(
  code: ErrorCode,
  message: string,
  operation: Exclude<Operation, "unknown">,
): CapabilityResult {
  return makeFailure(operation, code, message);
}

export function checkTemplate(input: CheckInput, catalog: CatalogIndex): CapabilityResult {
  const parsed = CheckInputSchema.safeParse(input);
  if (!parsed.success) {
    return invalid("INVALID_INPUT", "The check request is invalid.", "check");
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
    return invalid("INTERNAL_ERROR", "The capability check could not be completed.", "check");
  }
}

export function lookupAttribute(input: LookupInput, catalog: CatalogIndex): CapabilityResult {
  const parsed = LookupInputSchema.safeParse(input);
  if (!parsed.success) {
    return invalid("INVALID_INPUT", "The catalog request is invalid.", "catalog");
  }

  const request = parsed.data;
  const resolved = catalog.resolve(request.query.trim());
  if (resolved === undefined) {
    return invalid(
      "ATTRIBUTE_NOT_FOUND",
      `No HTMX catalog entry matches '${request.query.trim()}'.`,
      "catalog",
    );
  }
  const entry = {
    canonicalName: resolved.canonicalName,
    displayName: resolved.displayName,
    versions: resolved.versions,
    description: resolved.description,
    documentation: resolved.documentation,
    ...(resolved.categories === undefined ? {} : { categories: resolved.categories }),
    ...(resolved.examples === undefined ? {} : { examples: resolved.examples }),
    ...(resolved.attribute === undefined ? {} : { attribute: resolved.attribute }),
    ...(resolved.modifier === undefined ? {} : { modifier: resolved.modifier }),
    ...(resolved.pattern === undefined ? {} : { pattern: resolved.pattern }),
  };
  try {
    return CapabilityResultSchema.parse({
      schemaVersion: 1,
      operation: "catalog",
      ok: true,
      mode: request.mode,
      catalogVersions: catalogVersions(catalog),
      query: request.query,
      supportedInMode: versionApplies(resolved.versions, request.mode),
      entry,
    });
  } catch {
    return invalid("INTERNAL_ERROR", "The catalog entry could not be serialized safely.", "catalog");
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
