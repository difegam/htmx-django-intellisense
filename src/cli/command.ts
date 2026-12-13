import type { CatalogIndex } from "../catalog.js";
import {
  HtmxVersionModeSchema,
  LanguageIdSchema,
  SeveritySchema,
  makeFailure,
  type CapabilityResult,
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

export function isJsonRequested(argv: readonly string[]): boolean {
  const delimiter = argv.indexOf("--");
  return argv.slice(0, delimiter < 0 ? argv.length : delimiter).includes("--json");
}

export async function runCli(
  argv: readonly string[],
  io: CliIO,
  catalog: CatalogIndex,
  version: string,
): Promise<number> {
  const jsonRequested = isJsonRequested(argv);
  let resultCode = 0;
  let parserOutput = "";
  let parserError = "";
  let operation: Operation = "unknown";
  /** Writes one result; any failure or overflow exits 2 unless a more specific code was already set. */
  const emit = (result: CapabilityResult, sourceText?: string): void => {
    const rendered = jsonRequested ? renderJson(result) : renderHuman(result, sourceText);
    const failed = rendered.overflow || !result.ok;
    if (failed && resultCode < 2) resultCode = 2;
    // JSON mode keeps one envelope on stdout; human mode sends failures to stderr (https://clig.dev/#the-basics).
    if (jsonRequested || !failed) io.stdout(rendered.text);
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
  // Commander's `.choices()` rejects invalid option values before an action runs, so the schemas only narrow types.
  check.action(async (file: string | undefined, options: Record<string, unknown>) => {
    operation = "check";
    const useStdin = options.stdin === true;
    const invalidArgument = (message: string) => emit(makeFailure("check", "INVALID_ARGUMENT", message));
    if (file === undefined && !useStdin) return invalidArgument("Provide one file or use --stdin.");
    if (file !== undefined && useStdin) return invalidArgument("Use either one file or standard input.");
    if (options.root !== undefined && useStdin) return invalidArgument("--root requires a file.");
    if (useStdin && options.language === undefined) {
      return invalidArgument("--language is required when reading from stdin.");
    }
    const mode = HtmxVersionModeSchema.parse(options.htmxVersion);
    const failOn = SeveritySchema.parse(options.failOn);
    const languageId = LanguageIdSchema.parse(options.language ?? "django-html");
    try {
      const source =
        file === undefined
          ? await readStdinInput(io.stdin, io.signal)
          : await readFileInput(file, typeof options.root === "string" ? options.root : io.cwd, io.signal);
      const result = checkTemplate({ ...source, languageId, mode }, catalog);
      resultCode = checkExitCode(result, failOn);
      emit(result, source.text);
    } catch (error) {
      const inputError = error instanceof CliInputError ? error : undefined;
      if (inputError?.code === "CANCELLED") resultCode = 130;
      emit(
        makeFailure(
          "check",
          inputError?.code ?? "INTERNAL_ERROR",
          inputError?.message ?? "The template check failed.",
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
    emit(lookupAttribute({ query, mode: HtmxVersionModeSchema.parse(options.htmxVersion) }, catalog));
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
      emit(makeFailure(operation, "INVALID_ARGUMENT", message || "Invalid command arguments."));
      return 2;
    }
    emit(makeFailure(operation, "INTERNAL_ERROR", "The CLI command could not be completed."));
    return 2;
  }
  if (operation === "unknown") {
    emit(makeFailure("unknown", "INVALID_ARGUMENT", "Choose a command: check or catalog."));
    return 2;
  }
  return resultCode;
}
