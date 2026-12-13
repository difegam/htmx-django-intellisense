import { makeFailure, type CapabilityResult } from "../capabilities/contracts.js";

export const MAX_OUTPUT_BYTES = 4 * 1024 * 1024;

function safeJson(result: CapabilityResult): string {
  return `${JSON.stringify(result)}\n`;
}

export function renderJson(result: CapabilityResult): string {
  const output = safeJson(result);
  if (Buffer.byteLength(output, "utf8") <= MAX_OUTPUT_BYTES) return output;
  return safeJson(
    makeFailure(result.operation, "OUTPUT_TOO_LARGE", "Serialized output exceeds the 4 MiB limit."),
  );
}

function escapeTerminal(text: string): string {
  return text.replace(/[\u0000-\u001f\u007f-\u009f]/g, (character) => {
    const code = character.codePointAt(0) ?? 0;
    return `\\x${code.toString(16).padStart(2, "0")}`;
  });
}

function errorText(result: Extract<CapabilityResult, { ok: false }>): string {
  return `Error [${result.error.code}]: ${escapeTerminal(result.error.message)}\n`;
}

export function renderHuman(result: CapabilityResult, sourceText?: string): string {
  if (!result.ok) {
    const output = errorText(result);
    if (Buffer.byteLength(output, "utf8") <= MAX_OUTPUT_BYTES) return output;
    return safeJson(
      makeFailure(result.operation, "OUTPUT_TOO_LARGE", "Rendered output exceeds the 4 MiB limit."),
    );
  }
  if (result.operation === "catalog") {
    const output =
      [
        `${result.entry.displayName} (${result.entry.versions.join(", ")})`,
        result.entry.description,
        `Mode ${result.mode}: ${result.supportedInMode ? "supported" : "not supported"}`,
        ...Object.entries(result.entry.documentation).map(([version, url]) => `HTMX ${version}: ${url}`),
      ].join("\n") + "\n";
    if (Buffer.byteLength(output, "utf8") <= MAX_OUTPUT_BYTES) return output;
    return safeJson(makeFailure("catalog", "OUTPUT_TOO_LARGE", "Rendered output exceeds the 4 MiB limit."));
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
  if (!addLine(`Checked ${result.source.identity} (HTMX ${result.mode}).`)) {
    return safeJson(makeFailure("check", "OUTPUT_TOO_LARGE", "Rendered output exceeds the 4 MiB limit."));
  }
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
        return safeJson(makeFailure("check", "OUTPUT_TOO_LARGE", "Rendered output exceeds the 4 MiB limit."));
      }
      const sourceLine = sourceLines?.[line];
      if (sourceLine !== undefined) {
        const excerpt = sourceLine.slice(0, 200);
        if (!addLine(`  > ${excerpt}${sourceLine.length > excerpt.length ? "…" : ""}`)) {
          return safeJson(
            makeFailure("check", "OUTPUT_TOO_LARGE", "Rendered output exceeds the 4 MiB limit."),
          );
        }
      }
    }
  }
  return `${lines.join("\n")}\n`;
}
