import assert from "node:assert/strict";
import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { MAX_CAPABILITY_INPUT_BYTES } from "../capabilities/limits.js";
import { readFileInput, readStdinInput } from "../cli/input.js";

const controller = () => new AbortController().signal;

test("reads a canonical in-root file and allows an explicit root", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "htmx-cli-input-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = path.join(root, "template.html");
  await writeFile(file, "<div></div>");
  const result = await readFileInput("template.html", root, controller());
  assert.equal(result.text, "<div></div>");
  assert.equal(result.source.identity, new URL(`file://${await realpath(file)}`).href);
});

test("rejects traversal, symlink escapes, directories, missing and invalid UTF-8", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "htmx-cli-input-"));
  const outside = await mkdtemp(path.join(os.tmpdir(), "htmx-cli-outside-"));
  t.after(async () =>
    Promise.all([rm(root, { recursive: true, force: true }), rm(outside, { recursive: true, force: true })]),
  );
  await writeFile(path.join(outside, "secret.html"), "secret");
  await symlink(path.join(outside, "secret.html"), path.join(root, "escape.html"));
  await mkdir(path.join(root, "folder"));
  await writeFile(path.join(root, "invalid.html"), Buffer.from([0xc3, 0x28]));
  for (const file of ["../secret.html", "escape.html"]) {
    await assert.rejects(readFileInput(file, root, controller()), { code: "ACCESS_DENIED" });
  }
  await assert.rejects(readFileInput("folder", root, controller()), { code: "ACCESS_DENIED" });
  await assert.rejects(readFileInput("missing.html", root, controller()), { code: "FILE_NOT_FOUND" });
  await assert.rejects(readFileInput("invalid.html", root, controller()), { code: "INVALID_INPUT" });
});

test("rejects named pipes without blocking", async (t) => {
  if (process.platform === "win32") return t.skip("mkfifo is not available on Windows");
  const root = await mkdtemp(path.join(os.tmpdir(), "htmx-cli-input-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  execFileSync("mkfifo", [path.join(root, "template.html")]);
  await assert.rejects(readFileInput("template.html", root, controller()), { code: "ACCESS_DENIED" });
});

test("rejects an oversized file, empty file is valid, and pre-aborted reads cancel", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "htmx-cli-input-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, "empty.html"), "");
  await writeFile(path.join(root, "large.html"), Buffer.alloc(MAX_CAPABILITY_INPUT_BYTES + 1));
  assert.equal((await readFileInput("empty.html", root, controller())).text, "");
  await assert.rejects(readFileInput("large.html", root, controller()), { code: "INPUT_TOO_LARGE" });
  const aborted = new AbortController();
  aborted.abort();
  await assert.rejects(readFileInput("empty.html", root, aborted.signal), { code: "CANCELLED" });
});

test("bounds stdin by UTF-8 bytes across chunks and handles multibyte overflow", async () => {
  async function* chunks() {
    yield Buffer.alloc(MAX_CAPABILITY_INPUT_BYTES - 2, 0x61);
    yield Buffer.from([0xf0, 0x9f, 0x98, 0x80]);
  }
  await assert.rejects(readStdinInput(chunks(), controller()), { code: "INPUT_TOO_LARGE" });
  async function* invalid() {
    yield Buffer.from([0xc3, 0x28]);
  }
  await assert.rejects(readStdinInput(invalid(), controller()), { code: "INVALID_INPUT" });
  async function* empty() {}
  assert.deepEqual(await readStdinInput(empty(), controller()), {
    text: "",
    source: { kind: "stdin", identity: "stdin" },
  });
});
