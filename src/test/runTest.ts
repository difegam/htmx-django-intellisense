import path from "node:path";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

import {
  downloadAndUnzipVSCode,
  resolveCliArgsFromVSCodeExecutablePath,
  runTests,
} from "@vscode/test-electron";

async function main(): Promise<void> {
  const extensionDevelopmentPath = path.resolve(__dirname, "../..");
  const extensionTestsPath = path.resolve(__dirname, "suite/index");
  // Defaults to the declared engines.vscode minimum; CI also exercises stable.
  const vscodeExecutablePath = await downloadAndUnzipVSCode(process.env.VSCODE_TEST_VERSION ?? "1.99.0");
  const [cliPath, ...cliArgs] = resolveCliArgsFromVSCodeExecutablePath(vscodeExecutablePath);
  if (cliPath === undefined) {
    throw new Error("Unable to resolve the VS Code CLI path from the test runtime");
  }
  const install = spawnSync(
    cliPath,
    [...cliArgs, "--install-extension", "batisteo.vscode-django", "--force"],
    { stdio: "inherit" },
  );
  if (install.status !== 0) {
    throw new Error("Unable to install the Django extension into the VS Code test runtime");
  }
  const workspacePath = mkdtempSync(path.join(tmpdir(), "htmx-django-intellisense-test-"));
  const templateA = path.join(workspacePath, "apps/a/templates/shared");
  const templateB = path.join(workspacePath, "apps/b/templates/shared");
  mkdirSync(templateA, { recursive: true });
  mkdirSync(templateB, { recursive: true });
  writeFileSync(
    path.join(templateA, "cards.html"),
    "{% partialdef card inline %}<article>A</article>{% endpartialdef %}\n{% partialdef row %}A{% endpartialdef %}\n",
  );
  writeFileSync(
    path.join(templateB, "cards.html"),
    "{% partialdef card %}<article>B</article>{% endpartialdef %}\n",
  );
  writeFileSync(path.join(workspacePath, "include.html"), '{% include "shared/cards.html#card" %}\n');
  writeFileSync(path.join(workspacePath, "agent-check.html"), "<div></div>\n");
  writeFileSync(path.join(workspacePath, "agent-check-clean.html"), "<div></div>\n");
  writeFileSync(
    path.join(workspacePath, "views.py"),
    [
      'render(request, "shared/cards.html#card")',
      'django.shortcuts.render(request, template_name="shared/cards.html#card")',
      'render_to_string(template_name="shared/cards.html#card")',
      'get_template("shared/cards.html#card")',
      'select_template(["shared/cards.html#card"])',
      'TemplateResponse(request, template="shared/cards.html#card")',
      "",
    ].join("\n"),
  );
  const templateC = path.join(workspacePath, "apps/c/templates");
  mkdirSync(templateC, { recursive: true });
  writeFileSync(
    path.join(templateC, "results.html"),
    "{% partialdef result_card inline %}<li></li>{% endpartialdef %}\n{% partial result_card %}\n",
  );
  writeFileSync(path.join(workspacePath, "page.html"), '{% include "results.html#result_card" %}\n');
  writeFileSync(
    path.join(workspacePath, "results_views.py"),
    [
      "class ResultsView(TemplateView):",
      '    template_name = "results.html#result_card"',
      "",
      'def card(request):\n    return render(request, "results.html#result_card")',
      "",
    ].join("\n"),
  );
  try {
    await runTests({
      extensionDevelopmentPath,
      extensionTestsPath,
      vscodeExecutablePath,
      launchArgs: [workspacePath],
    });
  } finally {
    rmSync(workspacePath, { recursive: true, force: true });
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
