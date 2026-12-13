import type { CatalogIndex } from "../catalog.js";
import {
  HtmxVersionModeSchema,
  LanguageIdSchema,
  SeveritySchema,
  makeFailure,
  type CapabilityResult,
  type ErrorCode,
  type Operation,
} from "../capabilities/contracts.js";
import { checkExitCode, checkTemplate, lookupAttribute } from "../capabilities/operations.js";
import { CliInputError, readFileInput, readStdinInput } from "./input.js";
import { renderHuman, renderJson } from "./render.js";

export interface CliIO {
  cwd: string;
  stdin: AsyncIterable<Uint8Array>;
  stdout(text: string): void;
  stderr(text: string): void;
  signal: AbortSignal;
}

function safeFailure(operation: Operation, code: ErrorCode, message: string): CapabilityResult {
  return makeFailure(operation, code, message);
}

export function isJsonRequested(argv: readonly string[]): boolean {
  const delimiter = argv.indexOf("--");
  return argv.slice(0, delimiter < 0 ? argv.length : delimiter).includes("--json");
}

function errorCode(error: unknown): ErrorCode {
  if (error instanceof CliInputError) return error.code;
  return "INTERNAL_ERROR";
}

export async function runCli(
  argv: readonly string[],
  io: CliIO,
  catalog: CatalogIndex,
  version: string,
): Promise<number> {
  const jsonRequested = isJsonRequested(argv);
  let resultCode = 0;
  let completed = false;
  let parserOutput = "";
  let parserError = "";
  let operation: Operation = "unknown";
  const emit = (result: CapabilityResult, sourceText?: string): void => {
    const json = jsonRequested;
    const rendered = json ? renderJson(result) : renderHuman(result, sourceText);
    if (rendered.overflow) resultCode = 2;
    // JSON mode keeps one envelope on stdout; human mode sends failures to stderr (https://clig.dev/#the-basics).
    const failed = rendered.overflow || !result.ok;
    if (json || !failed) io.stdout(rendered.text);
    else io.stderr(rendered.text);
  };

  const { Command, Option } = await import("commander");
  const htmxVersionOption = () =>
    new Option("--htmx-version <mode>", "HTMX version mode")
      .choices(HtmxVersionModeSchema.options)
      .default("compatible");
  const program = new Command();
  program
    .name("htmx-django")
    .description("Offline HTMX and Django template checks and catalog lookup")
    .version(version)
    .option("--json", "Write one versioned JSON result")
    .exitOverride()
    .configureOutput({
      writeOut: (text) => {
        parserOutput += text;
      },
      writeErr: (text) => {
        parserError += text;
      },
      outputError: (text) => {
        parserError += text;
      },
    });

  const check = program
    .command("check")
    .description("Check a template file or standard input")
    .argument("[file]")
    .option("--stdin", "Read template text from standard input")
    .option("--root <directory>", "Limit file reads to this root directory")
    .addOption(htmxVersionOption())
    .addOption(
      new Option(
        "--language <language>",
        "Template language (file default: django-html; required for stdin)",
      ).choices(LanguageIdSchema.options),
    )
    .addOption(
      new Option("--fail-on <severity>", "Lowest severity that fails the check")
        .choices(SeveritySchema.options)
        .default("warning"),
    );
  check.action(async (file: string | undefined, options: Record<string, unknown>) => {
    operation = "check";
    completed = true;
    const mode = HtmxVersionModeSchema.safeParse(options.htmxVersion);
    const failOn = SeveritySchema.safeParse(options.failOn);
    const useStdin = options.stdin === true;
    if (
      (file !== undefined && useStdin) ||
      (file === undefined && !useStdin) ||
      (options.root !== undefined && (file === undefined || useStdin))
    ) {
      const failure = safeFailure(
        "check",
        "INVALID_ARGUMENT",
        file === undefined && !useStdin
          ? "Provide one file or use --stdin."
          : "Use either one file or standard input; --root requires a file.",
      );
      resultCode = 2;
      emit(failure);
      return;
    }
    if (useStdin && options.language === undefined) {
      resultCode = 2;
      emit(safeFailure("check", "INVALID_ARGUMENT", "--language is required when reading from stdin."));
      return;
    }
    const language = LanguageIdSchema.safeParse(
      options.language ?? (file === undefined ? undefined : "django-html"),
    );
    if (!mode.success || !language.success || !failOn.success) {
      resultCode = 2;
      emit(safeFailure("check", "INVALID_ARGUMENT", "Invalid HTMX version, language, or fail-on severity."));
      return;
    }
    try {
      const source =
        file === undefined
          ? await readStdinInput(io.stdin, io.signal)
          : await readFileInput(
              file,
              typeof options.root === "string" ? options.root : io.cwd,
              language.data,
              io.signal,
            );
      const result = checkTemplate({ ...source, languageId: language.data, mode: mode.data }, catalog);
      resultCode = checkExitCode(result, failOn.data);
      emit(result, source.text);
    } catch (error) {
      resultCode = error instanceof CliInputError && error.code === "CANCELLED" ? 130 : 2;
      emit(
        safeFailure(
          "check",
          errorCode(error),
          error instanceof CliInputError ? error.message : "The template check failed.",
        ),
      );
    }
  });

  const catalogCommand = program
    .command("catalog")
    .description("Look up an HTMX attribute or modifier")
    .argument("<query>")
    .addOption(htmxVersionOption());
  catalogCommand.action((query: string, options: Record<string, unknown>) => {
    operation = "catalog";
    completed = true;
    const mode = HtmxVersionModeSchema.safeParse(options.htmxVersion);
    if (!mode.success) {
      resultCode = 2;
      emit(safeFailure("catalog", "INVALID_ARGUMENT", "Invalid HTMX version."));
      return;
    }
    const result = lookupAttribute({ query, mode: mode.data }, catalog);
    resultCode = result.ok ? 0 : 2;
    emit(result);
  });

  try {
    await program.parseAsync(["node", "htmx-django", ...argv]);
  } catch (error) {
    const exitCode =
      typeof error === "object" && error !== null && "exitCode" in error ? error.exitCode : undefined;
    if (exitCode === 0) {
      if (parserOutput !== "") io.stdout(parserOutput);
      return 0;
    }
    if (parserError !== "") {
      const message = parserError
        .replace(/\s+/g, " ")
        .trim()
        .replace(/^error:\s*/i, "");
      emit(safeFailure(operation, "INVALID_ARGUMENT", message || "Invalid command arguments."));
      return 2;
    }
    emit(safeFailure(operation, "INTERNAL_ERROR", "The CLI command could not be completed."));
    return 2;
  }
  if (!completed) {
    emit(safeFailure("unknown", "INVALID_ARGUMENT", "Choose a command: check or catalog."));
    return 2;
  }
  return resultCode;
}
