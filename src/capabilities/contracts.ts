import * as z from "zod";

import type { CatalogIndex, HtmxVersionMode } from "../catalog.js";

export const HtmxVersionModeSchema = z.enum(["compatible", "2", "4"]);
export const LanguageIdSchema = z.enum(["html", "django-html"]);
export const SeveritySchema = z.enum(["warning", "hint"]);
export const OperationSchema = z.enum(["check", "catalog", "unknown"]);
export type LanguageId = z.infer<typeof LanguageIdSchema>;
export type Severity = z.infer<typeof SeveritySchema>;
export type Operation = z.infer<typeof OperationSchema>;
export const SourceSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("file"), identity: z.string().url() }),
  z.strictObject({ kind: z.literal("stdin"), identity: z.literal("stdin") }),
]);

export const CheckInputSchema = z.strictObject({
  text: z.string(),
  languageId: LanguageIdSchema,
  mode: HtmxVersionModeSchema,
  source: SourceSchema,
});

export const LookupInputSchema = z.strictObject({
  query: z.string().min(1),
  mode: HtmxVersionModeSchema,
});

const CatalogVersionsSchema = z.strictObject({ htmx2: z.string(), htmx4: z.string() });
const RangePositionSchema = z.strictObject({
  line: z.number().int().nonnegative(),
  character: z.number().int().nonnegative(),
});
const DiagnosticSchema = z.strictObject({
  code: z.string(),
  severity: SeveritySchema,
  message: z.string(),
  range: z
    .strictObject({ start: RangePositionSchema, end: RangePositionSchema })
    .superRefine((range, context) => {
      if (
        range.start.line > range.end.line ||
        (range.start.line === range.end.line && range.start.character > range.end.character)
      ) {
        context.addIssue({ code: "custom", message: "Range end must not precede range start." });
      }
    }),
});
export type CapabilityDiagnostic = z.infer<typeof DiagnosticSchema>;

const AttributeValueSchema = z.strictObject({
  name: z.string(),
  description: z.string(),
  insertText: z.string().optional(),
  versions: z.array(z.enum(["2", "4"])).optional(),
  kind: z.string().optional(),
  documentation: z.string().optional(),
});

const AttributeSchema = z.strictObject({
  name: z.string(),
  description: z.string(),
  versions: z.array(z.enum(["2", "4"])),
  documentation: z.record(z.string(), z.string()),
  categories: z.record(z.string(), z.string()),
  values: z.array(AttributeValueSchema).optional(),
  strictValues: z.boolean().optional(),
  modifiers: z.array(z.string()).optional(),
  deprecated: z.string().optional(),
  examples: z.record(z.string(), z.string()).optional(),
});

const ResolvedEntrySchema = z.strictObject({
  canonicalName: z.string(),
  displayName: z.string(),
  versions: z.array(z.enum(["2", "4"])),
  description: z.string(),
  documentation: z.record(z.string(), z.string()),
  categories: z.record(z.string(), z.string()).optional(),
  examples: z.record(z.string(), z.string()).optional(),
  attribute: AttributeSchema.optional(),
  modifier: z.string().optional(),
  pattern: z
    .strictObject({
      name: z.string(),
      pattern: z.string(),
      description: z.string(),
      versions: z.array(z.enum(["2", "4"])),
      documentation: z.record(z.string(), z.string()),
      categories: z.record(z.string(), z.string()).optional(),
      examples: z.record(z.string(), z.string()).optional(),
    })
    .optional(),
});

const CheckSuccessSchema = z.strictObject({
  schemaVersion: z.literal(1),
  operation: z.literal("check"),
  ok: z.literal(true),
  mode: HtmxVersionModeSchema,
  catalogVersions: CatalogVersionsSchema,
  source: SourceSchema,
  diagnostics: z.array(DiagnosticSchema),
});
const LookupSuccessSchema = z.strictObject({
  schemaVersion: z.literal(1),
  operation: z.literal("catalog"),
  ok: z.literal(true),
  mode: HtmxVersionModeSchema,
  catalogVersions: CatalogVersionsSchema,
  query: z.string(),
  supportedInMode: z.boolean(),
  entry: ResolvedEntrySchema,
});

export const ErrorCodeSchema = z.enum([
  "INVALID_ARGUMENT",
  "INVALID_INPUT",
  "ACCESS_DENIED",
  "FILE_NOT_FOUND",
  "INPUT_TOO_LARGE",
  "OUTPUT_TOO_LARGE",
  "ATTRIBUTE_NOT_FOUND",
  "CATALOG_UNAVAILABLE",
  "CANCELLED",
  "INTERNAL_ERROR",
]);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

const FailureSchema = z.strictObject({
  schemaVersion: z.literal(1),
  operation: OperationSchema,
  ok: z.literal(false),
  error: z.strictObject({ code: ErrorCodeSchema, message: z.string() }),
});
// `ok` alone is not a unique discriminator because both success variants use `true`.
export const CapabilityResultSchema = z.union([CheckSuccessSchema, LookupSuccessSchema, FailureSchema]);

export type CheckInput = z.infer<typeof CheckInputSchema>;
export type LookupInput = z.infer<typeof LookupInputSchema>;
export type CapabilityResult = z.infer<typeof CapabilityResultSchema>;

export function makeFailure(operation: Operation, code: ErrorCode, message: string): CapabilityResult {
  return { schemaVersion: 1, operation, ok: false, error: { code, message } };
}

export function catalogVersions(catalog: CatalogIndex): { htmx2: string; htmx4: string } {
  return { htmx2: catalog.data.generatedFrom.htmx2, htmx4: catalog.data.generatedFrom.htmx4 };
}

export function versionApplies(versions: readonly string[], mode: HtmxVersionMode): boolean {
  return mode === "compatible" || versions.includes(mode);
}
