import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdtemp, readFile, rename, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const root = path.resolve(__dirname, "../../..");
const readVersion = (manifest: string): string =>
  (JSON.parse(readFileSync(path.join(root, manifest), "utf8")) as { version: string }).version;
const version = readVersion("packages/cli/package.json");

test("CLI version stays in lockstep with the extension release", () => {
  assert.equal(version, readVersion("package.json"));
});

test("packed CLI runs outside the checkout with only packaged resources", async (t) => {
  const temp = await mkdtemp(path.join(os.tmpdir(), "htmx-cli-package-"));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const npmEnv = { ...process.env, npm_config_cache: path.join(temp, "npm-cache") };
  const packOutput = execFileSync(
    "npm",
    ["pack", "--json", "--pack-destination", temp, path.join(root, "packages", "cli")],
    { cwd: temp, encoding: "utf8", env: npmEnv },
  );
  const packed = JSON.parse(packOutput) as { filename: string; files: Array<{ path: string }> }[];
  const archive = path.join(temp, packed[0]!.filename);
  const paths = new Set(packed[0]!.files.map(({ path: file }) => file));
  for (const required of [
    "dist/cli.cjs",
    "resources/htmx.catalog.json",
    "README.md",
    "LICENSE.txt",
    "THIRD_PARTY_NOTICES.md",
    "skills/htmx-django/SKILL.md",
    "skills/htmx-django/references/workflow.md",
  ])
    assert.ok(paths.has(required), `missing tarball file: ${required}`);
  assert.ok(
    ![...paths].some((file) => /(^|\/)(src|tools|node_modules|\.git)\//.test(file)),
    [...paths].join("\n"),
  );

  const install = path.join(temp, "install");
  execFileSync(
    "npm",
    ["install", "--prefix", install, "--ignore-scripts", "--no-audit", "--no-fund", "--offline", archive],
    { cwd: temp, stdio: "pipe", env: npmEnv },
  );
  const executable = path.join(install, "node_modules", "htmx-django-cli", "dist", "cli.cjs");
  const invoke = (args: string[], input?: string) =>
    spawnSync(process.execPath, [executable, ...args], { cwd: temp, input, encoding: "utf8" });
  assert.equal(invoke(["--version"]).stdout, `${version}\n`);
  // Lock the public command surface so adding or renaming a command is a deliberate change.
  const commands = [...invoke(["--help"]).stdout.matchAll(/^ {2}(\w+) /gm)].map(([, name]) => name);
  assert.deepEqual(commands, ["check", "catalog", "help"]);
  const clean = invoke(["check", "--stdin", "--language", "html", "--json"], "<div></div>");
  assert.equal(clean.status, 0);
  assert.equal(JSON.parse(clean.stdout).ok, true);
  const invalid = invoke(
    ["check", "--stdin", "--language", "html", "--json"],
    "<form hx-methd='post'></form>",
  );
  assert.equal(invalid.status, 1);
  assert.equal(JSON.parse(invalid.stdout).diagnostics[0].code, "unknown-attribute");
  const lookup = invoke(["catalog", "hx-get", "--json"]);
  assert.equal(lookup.status, 0);
  assert.equal(JSON.parse(lookup.stdout).entry.canonicalName, "hx-get");
  const badArguments = invoke(["check", "--bad", "--json"]);
  assert.equal(badArguments.status, 2);
  assert.equal(JSON.parse(badArguments.stdout).error.code, "INVALID_ARGUMENT");
  assert.equal(badArguments.stdout.trim().split("\n").length, 1, "JSON mode writes one envelope");

  const packageRoot = path.dirname(path.dirname(executable));
  const catalogFile = path.join(packageRoot, "resources", "htmx.catalog.json");
  const unavailableCatalog = path.join(packageRoot, "resources", "htmx.catalog.json.disabled");
  await rename(catalogFile, unavailableCatalog);
  try {
    const catalogError = invoke(["check", "--stdin", "--language", "html", "--json"]);
    assert.equal(catalogError.status, 2);
    assert.equal(JSON.parse(catalogError.stdout).error.code, "CATALOG_UNAVAILABLE");
    const delimiter = invoke(["check", "--", "--json"]);
    assert.match(delimiter.stderr, /The bundled HTMX catalog could not be loaded/);
    assert.equal(delimiter.stdout, "");
  } finally {
    await rename(unavailableCatalog, catalogFile);
  }

  for (const [signal, status] of [
    ["SIGINT", 130],
    ["SIGTERM", 143],
  ] as const) {
    const child = spawn(process.execPath, [executable, "check", "--stdin", "--language", "html", "--json"], {
      cwd: temp,
      stdio: ["pipe", "pipe", "pipe"],
    });
    const stdout: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
    await new Promise<void>((resolve, reject) => {
      child.once("spawn", resolve);
      child.once("error", reject);
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    child.kill(signal);
    const exit = await new Promise<number | null>((resolve, reject) => {
      child.once("error", reject);
      child.once("close", (code) => resolve(code));
    });
    assert.equal(exit, status);
    const output = Buffer.concat(stdout).toString("utf8");
    assert.doesNotThrow(() => JSON.parse(output), `${signal} produced partial JSON: ${output}`);
  }

  const skillRoot = path.join(install, "node_modules", "htmx-django-cli", "skills", "htmx-django");
  for (const reference of ["SKILL.md", "references/workflow.md"]) {
    const referencePath = path.join(skillRoot, reference);
    const source = await readFile(referencePath, "utf8");
    for (const match of source.matchAll(/\]\(([^)]+)\)/g)) {
      if (match[1]!.startsWith("https://")) continue;
      const linked = path.resolve(path.dirname(referencePath), match[1]!);
      assert.ok(linked.startsWith(path.join(install, "node_modules", "htmx-django-cli")));
    }
  }
});
