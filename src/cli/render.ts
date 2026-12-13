import {
  makeFailure,
  type CapabilityDiagnostic,
  type CapabilityResult,
  type ErrorCode,
} from "../capabilities/contracts.js";
import { utf8ByteLength } from "../capabilities/limits.js";

const MAX_OUTPUT_BYTES = 4 * 1024 * 1024;

/** Rendered text plus whether the original result was replaced by an `OUTPUT_TOO_LARGE` failure. */
export interface RenderedOutput {
  text: string;
  overflow: boolean;
}

function withinBudget(text: string): boolean {
  return utf8ByteLength(text) <= MAX_OUTPUT_BYTES;
}

const OVERFLOW_MESSAGE = "Output exceeds the 4 MiB limit.";

function safeJson(result: CapabilityResult): string {
  return `${JSON.stringify(result)}\n`;
}

export function renderJson(result: CapabilityResult): RenderedOutput {
  const output = safeJson(result);
  if (withinBudget(output)) return { text: output, overflow: false };
  return {
    text: safeJson(makeFailure(result.operation, "OUTPUT_TOO_LARGE", OVERFLOW_MESSAGE)),
    overflow: true,
  };
}

function escapeTerminal(text: string): string {
  return text.replace(/[\u0000-\u001f\u007f-\u009f]/g, (character) => {
    const code = character.codePointAt(0) ?? 0;
    return `\\x${code.toString(16).padStart(2, "0")}`;
  });
}

function errorText(code: ErrorCode, message: string): string {
  return `Error [${code}]: ${escapeTerminal(message)}\n`;
}

const HUMAN_OVERFLOW: RenderedOutput = {
  text: errorText("OUTPUT_TOO_LARGE", OVERFLOW_MESSAGE),
  overflow: true,
};

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function findingsSummary(diagnostics: readonly CapabilityDiagnostic[]): string {
  const warnings = diagnostics.filter((diagnostic) => diagnostic.severity === "warning").length;
  const hints = diagnostics.length - warnings;
  return `${plural(diagnostics.length, "finding")} (${plural(warnings, "warning")}, ${plural(hints, "hint")}).`;
}

function humanText(result: CapabilityResult, sourceText?: string): string {
  if (!result.ok) return errorText(result.error.code, result.error.message);
  if (result.operation === "catalog") {
    return (
      [
        `${result.entry.displayName} (${result.entry.versions.join(", ")})`,
        result.entry.description,
        `Mode ${result.mode}: ${result.supportedInMode ? "supported" : "not supported"}`,
        ...Object.entries(result.entry.documentation).map(([version, url]) => `HTMX ${version}: ${url}`),
      ].join("\n") + "\n"
    );
  }

  const lines = [`Checked ${result.source.identity} (HTMX ${result.mode}).`];
  if (result.diagnostics.length === 0) {
    lines.push("No HTMX issues found.");
  } else {
    const sourceLines = sourceText?.split(/\r\n|\r|\n/);
    for (const diagnostic of result.diagnostics) {
      const { line, character } = diagnostic.range.start;
      lines.push(
        `${line + 1}:${character + 1} ${diagnostic.severity} [${diagnostic.code}] ${diagnostic.message}`,
      );
      const sourceLine = sourceLines?.[line];
      if (sourceLine !== undefined) {
        const excerpt = sourceLine.slice(0, 200);
        lines.push(`  > ${excerpt}${sourceLine.length > excerpt.length ? "…" : ""}`);
      }
    }
    lines.push(findingsSummary(result.diagnostics));
  }
  return `${lines.map(escapeTerminal).join("\n")}\n`;
}

export function renderHuman(result: CapabilityResult, sourceText?: string): RenderedOutput {
  const output = humanText(result, sourceText);
  return withinBudget(output) ? { text: output, overflow: false } : HUMAN_OVERFLOW;
}
