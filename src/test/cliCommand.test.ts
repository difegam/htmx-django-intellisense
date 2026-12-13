import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { readFileSync } from "node:fs";
import test from "node:test";

import { CatalogIndex, type CatalogData } from "../catalog.js";
import { runCli } from "../cli/command.js";

const catalog = new CatalogIndex(
  JSON.parse(readFileSync(path.resolve(__dirname, "../../htmx.catalog.json"), "utf8")) as CatalogData,
);

async function invoke(argv: string[], cwd = process.cwd(), stdinText = "") {
  const stdout: string[] = [];
  const stderr: string[] = [];
  async function* stdin() {
    yield Buffer.from(stdinText);
  }
  const code = await runCli(
    argv,
    {
      cwd,
      stdin: stdin(),
      stdout: (text) => stdout.push(text),
      stderr: (text) => stderr.push(text),
      signal: new AbortController().signal,
    },
    catalog,
    "1.2.3",
  );
  return { code, stdout: stdout.join(""), stderr: stderr.join("") };
}

test("checks file and stdin and looks up catalog entries", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "htmx-cli-command-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, "template.html"), `<form hx-methd="post"></form>`);
  const file = await invoke(["check", "template.html", "--json"], root);
  assert.equal(file.code, 1);
  assert.equal(JSON.parse(file.stdout).diagnostics[0].code, "unknown-attribute");
  const stdin = await invoke(
    ["check", "--stdin", "--language", "html", "--json"],
    root,
    `<div hx-unknown></div>`,
  );
  assert.equal(stdin.code, 1);
  assert.equal(JSON.parse(stdin.stdout).source.identity, "stdin");
  const lookup = await invoke(["catalog", "hx-get", "--json"], root);
  assert.equal(lookup.code, 0);
  assert.equal(JSON.parse(lookup.stdout).entry.canonicalName, "hx-get");
});

test("defaults file checks to Django templates and requires a language for stdin", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "htmx-cli-language-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, "template.html"), `{% partial missing %}`);

  const file = await invoke(["check", "template.html", "--json"], root);
  assert.equal(file.code, 1);
  assert.equal(JSON.parse(file.stdout).diagnostics[0].code, "unknown-partial");

  const stdin = await invoke(["check", "--stdin", "--json"], root, `{% partial missing %}`);
  assert.equal(stdin.code, 2);
  assert.equal(JSON.parse(stdin.stdout).error.code, "INVALID_ARGUMENT");
});

test("invalid options, missing inputs and conflicting paths produce safe failures", async () => {
  for (const argv of [
    ["check", "--htmx-version", "3", "--json"],
    ["check", "--fail-on", "info", "--json"],
    ["check", "--json"],
    ["check", "missing.html", "--stdin", "--json"],
    ["check", "file.html", "--root", "somewhere", "--stdin", "--json"],
    ["check", "--not-an-option", "--json"],
    ["missing-command", "--json"],
    ["check", "x.html", "--language", "jinja", "--json"],
    ["catalog", "hx-get", "--mode", "2", "--json"],
  ]) {
    const result = await invoke(argv);
    assert.equal(result.code, 2, argv.join(" "));
    assert.equal(JSON.parse(result.stdout).ok, false, argv.join(" "));
    assert.equal(result.stderr, "", argv.join(" "));
  }
});

test("-- delimiter permits leading-dash paths and payload text does not select JSON mode", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "htmx-cli-command-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, "--json"), `<div></div>`);
  const result = await invoke(["check", "--", "--json"], root);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /No HTMX issues/);
  assert.doesNotMatch(result.stdout, /"schemaVersion"/);
});

test("--fail-on controls status; help and version stay human", async () => {
  const hint = `<div hx-status=""></div>`;
  assert.equal(
    (await invoke(["check", "--stdin", "--language", "html", "--htmx-version", "2"], process.cwd(), hint))
      .code,
    0,
  );
  assert.equal(
    (
      await invoke(
        ["check", "--stdin", "--language", "html", "--htmx-version", "2", "--fail-on", "hint"],
        process.cwd(),
        hint,
      )
    ).code,
    1,
  );
  const help = await invoke(["--help", "--json"]);
  assert.equal(help.code, 0);
  assert.match(help.stdout, /Usage:/);
  const version = await invoke(["--version", "--json"]);
  assert.deepEqual({ code: version.code, stdout: version.stdout }, { code: 0, stdout: "1.2.3\n" });
});

test("oversized rendered output returns an output failure with exit code 2", async () => {
  const input = "<i hx-bad>".repeat(60_000);
  const result = await invoke(["check", "--stdin", "--language", "html", "--json"], process.cwd(), input);
  assert.equal(result.code, 2);
  assert.equal(JSON.parse(result.stdout).error.code, "OUTPUT_TOO_LARGE");
});

test("human mode writes results to stdout and failures to stderr", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "htmx-cli-streams-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, "quoted.html"), `<div hx-bad='"code":"OUTPUT_TOO_LARGE"'></div>`);
  const quoted = await invoke(["check", "quoted.html", "--language", "html"], root);
  assert.equal(quoted.code, 1);
  assert.match(quoted.stdout, /OUTPUT_TOO_LARGE/);
  assert.equal(quoted.stderr, "");

  const missing = await invoke(["check", "missing.html"], root);
  assert.equal(missing.code, 2);
  assert.equal(missing.stdout, "");
  assert.match(missing.stderr, /^Error \[FILE_NOT_FOUND\]/);

  const huge = await invoke(["check", "--stdin", "--language", "html"], root, "<i hx-bad>".repeat(60_000));
  assert.equal(huge.code, 2);
  assert.equal(huge.stdout, "");
  assert.match(huge.stderr, /^Error \[OUTPUT_TOO_LARGE\]/);
});
