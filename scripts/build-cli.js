const esbuild = require("esbuild");
const { copyFile, mkdir, readFile, rm, writeFile } = require("node:fs/promises");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const packageRoot = path.join(root, "packages", "cli");
const resources = path.join(packageRoot, "resources");
/** npm packages allowed in the bundle; each gets a notice built from its installed manifest. */
const BUNDLED_PACKAGES = ["commander", "zod"];

function bundledPackages(metafile) {
  const names = new Set();
  for (const input of Object.keys(metafile.inputs)) {
    const match = /(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(input);
    if (match) names.add(match[1]);
  }
  return [...names].sort();
}

async function thirdPartyNotices(names) {
  const sections = await Promise.all(
    names.map(async (name) => {
      const directory = path.join(root, "node_modules", name);
      const manifest = JSON.parse(await readFile(path.join(directory, "package.json"), "utf8"));
      const license = await readFile(path.join(directory, "LICENSE"), "utf8");
      return `## ${manifest.name} ${manifest.version} (${manifest.license})\n\n${license.trim()}\n`;
    }),
  );
  return `# Third-party notices\n\n${sections.join("\n")}`;
}

async function main() {
  await rm(path.join(packageRoot, "dist"), { recursive: true, force: true });
  await mkdir(resources, { recursive: true });
  const { metafile } = await esbuild.build({
    absWorkingDir: root,
    metafile: true,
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
  // Fail when the bundle gains or drops an npm package so the notices cannot silently go stale.
  const bundled = bundledPackages(metafile);
  const expected = [...BUNDLED_PACKAGES].sort();
  if (bundled.join() !== expected.join()) {
    throw new Error(
      `Bundled packages [${bundled.join(", ")}] differ from BUNDLED_PACKAGES [${expected.join(", ")}].`,
    );
  }
  await writeFile(path.join(packageRoot, "THIRD_PARTY_NOTICES.md"), await thirdPartyNotices(expected));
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
