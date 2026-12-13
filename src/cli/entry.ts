import { readFileSync } from "node:fs";
import path from "node:path";

import { loadCatalog } from "../catalog.js";
import { makeFailure } from "../capabilities/contracts.js";
import { isJsonRequested, runCli } from "./command.js";
import { renderJson } from "./render.js";

interface CliPackageManifest {
  version: string;
}

async function main(): Promise<number> {
  const packageRoot = path.resolve(__dirname, "..");
  const manifest = JSON.parse(
    readFileSync(path.join(packageRoot, "package.json"), "utf8"),
  ) as CliPackageManifest;
  const controller = new AbortController();
  let signalExit: 0 | 130 | 143 = 0;
  const interrupt = () => {
    signalExit = 130;
    controller.abort();
    process.stdin.destroy();
  };
  const terminate = () => {
    signalExit = 143;
    controller.abort();
    process.stdin.destroy();
  };
  process.once("SIGINT", interrupt);
  process.once("SIGTERM", terminate);
  try {
    const catalog = loadCatalog(path.join(packageRoot, "resources", "htmx.catalog.json"));
    const code = await runCli(
      process.argv.slice(2),
      {
        cwd: process.cwd(),
        stdin: process.stdin,
        stdout: (text) => process.stdout.write(text),
        stderr: (text) => process.stderr.write(text),
        signal: controller.signal,
      },
      catalog,
      manifest.version,
    );
    return signalExit || code;
  } catch {
    const json = isJsonRequested(process.argv.slice(2));
    const failure = makeFailure(
      "unknown",
      "CATALOG_UNAVAILABLE",
      "The bundled HTMX catalog could not be loaded.",
    );
    if (json) process.stdout.write(renderJson(failure).text);
    else process.stderr.write("Error [CATALOG_UNAVAILABLE]: The bundled HTMX catalog could not be loaded.\n");
    return 2;
  } finally {
    process.removeListener("SIGINT", interrupt);
    process.removeListener("SIGTERM", terminate);
  }
}

void main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch(() => {
    process.stderr.write("The CLI could not start.\n");
    process.exitCode = 2;
  });
