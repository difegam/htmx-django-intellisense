import assert from "node:assert/strict";
import * as vscode from "vscode";

import { CHECK_ACTIVE_TEMPLATE_TOOL_ID } from "../../vscodeTools/contracts.js";

function toolText(result: vscode.LanguageModelToolResult, message: string): string {
  const text = result.content.find(
    (part): part is vscode.LanguageModelTextPart => part instanceof vscode.LanguageModelTextPart,
  );
  assert.ok(text, message);
  return text.value;
}

function labelOf(item: vscode.CompletionItem): string {
  return typeof item.label === "string" ? item.label : item.label.label;
}

/**
 * Smoke test for the installed VSIX: the extension must be discoverable, activate
 * cleanly, and serve at least one HTMX completion from its bundled catalog.
 */
export async function run(): Promise<void> {
  const extension = vscode.extensions.getExtension("difegam3.htmx-django-intellisense");
  assert.ok(extension, "packaged extension is installed and discoverable");
  const toolOptions = { input: {}, toolInvocationToken: undefined };
  const initialText = toolText(
    await vscode.lm.invokeTool(CHECK_ACTIVE_TEMPLATE_TOOL_ID, toolOptions),
    "packaged tool returns a text result",
  );
  assert.equal((JSON.parse(initialText) as { ok: boolean }).ok, false);
  assert.equal(extension.isActive, true, "direct invocation activates the packaged extension");

  const workspace = vscode.workspace.workspaceFolders?.[0];
  assert.ok(workspace, "smoke test opens a workspace folder");
  const template = await vscode.workspace.openTextDocument(
    vscode.Uri.joinPath(workspace.uri, "agent-check.html"),
  );
  await vscode.window.showTextDocument(template);
  await vscode.workspace
    .getConfiguration("htmxDjango")
    .update("version", "2", vscode.ConfigurationTarget.Global);
  const checkText = toolText(
    await vscode.lm.invokeTool(CHECK_ACTIVE_TEMPLATE_TOOL_ID, toolOptions),
    "packaged tool returns a text result for an active template",
  );
  const check = JSON.parse(checkText) as {
    ok: boolean;
    diagnostics: Array<{ code: string; severity: string }>;
    document: { dirty: boolean };
  };
  assert.equal(check.ok, true);
  assert.equal(check.document.dirty, false);
  assert.deepEqual(
    check.diagnostics.map(({ code, severity }) => ({ code, severity })),
    [{ code: "version-mismatch", severity: "hint" }],
  );

  const document = await vscode.workspace.openTextDocument({ language: "html", content: "<div hx" });
  const completions = await vscode.commands.executeCommand<vscode.CompletionList>(
    "vscode.executeCompletionItemProvider",
    document.uri,
    new vscode.Position(0, 7),
  );
  assert.ok(completions, "completion provider returned a result");
  assert.ok(
    completions.items.some((item) => labelOf(item) === "hx-get"),
    "packaged extension provides the hx-get completion",
  );
}
