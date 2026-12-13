const esbuild = require("esbuild");
const { copyFile, mkdir, readFile, rm, writeFile } = require("node:fs/promises");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const packageRoot = path.join(root, "packages", "cli");
const resources = path.join(packageRoot, "resources");

async function main() {
  await rm(path.join(packageRoot, "dist"), { recursive: true, force: true });
  await mkdir(resources, { recursive: true });
  await esbuild.build({
    entryPoints: [path.join(root, "src", "cli", "entry.ts")],
    bundle: true,
    format: "cjs",
    platform: "node",
    target: "node22.12",
    outfile: path.join(packageRoot, "dist", "cli.cjs"),
    banner: { js: "#!/usr/bin/env node" },
    sourcemap: false,
    minify: false,
    legalComments: "none",
  });
  await copyFile(path.join(root, "htmx.catalog.json"), path.join(resources, "htmx.catalog.json"));
  await copyFile(path.join(root, "LICENSE.txt"), path.join(packageRoot, "LICENSE.txt"));
  const [commanderLicense, zodLicense] = await Promise.all([
    readFile(path.join(root, "node_modules", "commander", "LICENSE"), "utf8"),
    readFile(path.join(root, "node_modules", "zod", "LICENSE"), "utf8"),
  ]);
  await writeFile(
    path.join(packageRoot, "THIRD_PARTY_NOTICES.md"),
    `# Third-party notices\n\n## commander 15.1.0 (MIT)\n\n${commanderLicense.trim()}\n\n## zod 4.6.7 (MIT)\n\n${zodLicense.trim()}\n`,
  );
  await mkdir(path.join(packageRoot, "skills", "htmx-django", "references"), { recursive: true });
  await copyFile(
    path.join(root, "skills", "htmx-django", "SKILL.md"),
    path.join(packageRoot, "skills", "htmx-django", "SKILL.md"),
  );
  await copyFile(
    path.join(root, "skills", "htmx-django", "references", "workflow.md"),
    path.join(packageRoot, "skills", "htmx-django", "references", "workflow.md"),
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
