import {
  makeFailure,
  type CapabilityDiagnostic,
  type CapabilityResult,
  type ErrorCode,
} from "../capabilities/contracts.js";

export const MAX_OUTPUT_BYTES = 4 * 1024 * 1024;

/** Rendered text plus whether the original result was replaced by an `OUTPUT_TOO_LARGE` failure. */
export interface RenderedOutput {
  text: string;
  overflow: boolean;
}

function withinBudget(text: string): boolean {
  return Buffer.byteLength(text, "utf8") <= MAX_OUTPUT_BYTES;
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

export function renderHuman(result: CapabilityResult, sourceText?: string): RenderedOutput {
  if (!result.ok) {
    const output = errorText(result.error.code, result.error.message);
    return withinBudget(output) ? { text: output, overflow: false } : HUMAN_OVERFLOW;
  }
  if (result.operation === "catalog") {
    const output =
      [
        `${result.entry.displayName} (${result.entry.versions.join(", ")})`,
        result.entry.description,
        `Mode ${result.mode}: ${result.supportedInMode ? "supported" : "not supported"}`,
        ...Object.entries(result.entry.documentation).map(([version, url]) => `HTMX ${version}: ${url}`),
      ].join("\n") + "\n";
    return withinBudget(output) ? { text: output, overflow: false } : HUMAN_OVERFLOW;
  }

  const lines: string[] = [];
  let outputBytes = 0;
  const addLine = (line: string): boolean => {
    const escaped = escapeTerminal(line);
    outputBytes += Buffer.byteLength(escaped, "utf8") + 1;
    if (outputBytes > MAX_OUTPUT_BYTES) return false;
    lines.push(escaped);
    return true;
  };
  if (!addLine(`Checked ${result.source.identity} (HTMX ${result.mode}).`)) return HUMAN_OVERFLOW;
  if (result.diagnostics.length === 0) {
    addLine("No HTMX issues found.");
  } else {
    const sourceLines = sourceText?.split(/\r\n|\r|\n/);
    for (const diagnostic of result.diagnostics) {
      const { line, character } = diagnostic.range.start;
      if (
        !addLine(
          `${line + 1}:${character + 1} ${diagnostic.severity} [${diagnostic.code}] ${diagnostic.message}`,
        )
      ) {
        return HUMAN_OVERFLOW;
      }
      const sourceLine = sourceLines?.[line];
      if (sourceLine !== undefined) {
        const excerpt = sourceLine.slice(0, 200);
        if (!addLine(`  > ${excerpt}${sourceLine.length > excerpt.length ? "…" : ""}`)) {
          return HUMAN_OVERFLOW;
        }
      }
    }
    if (!addLine(findingsSummary(result.diagnostics))) return HUMAN_OVERFLOW;
  }
  return { text: `${lines.join("\n")}\n`, overflow: false };
}
