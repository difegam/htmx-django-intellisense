import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

import * as vscode from "vscode";
import { CatalogIndex, type CatalogData } from "../../catalog.js";
import { checkTemplate } from "../../capabilities/operations.js";
import { createCheckActiveTemplateTool } from "../../vscodeTools/checkActiveTemplate.js";
import { CHECK_ACTIVE_TEMPLATE_TOOL_ID } from "../../vscodeTools/contracts.js";

async function completions(
  document: vscode.TextDocument,
  position: vscode.Position,
): Promise<vscode.CompletionList> {
  return vscode.commands.executeCommand<vscode.CompletionList>(
    "vscode.executeCompletionItemProvider",
    document.uri,
    position,
    undefined,
    100,
  );
}

async function definitions(
  document: vscode.TextDocument,
  offset: number,
): Promise<(vscode.Location | vscode.LocationLink)[]> {
  return (
    (await vscode.commands.executeCommand<(vscode.Location | vscode.LocationLink)[]>(
      "vscode.executeDefinitionProvider",
      document.uri,
      document.positionAt(offset),
    )) ?? []
  );
}

async function codeActions(document: vscode.TextDocument): Promise<vscode.CodeAction[]> {
  const actions = await vscode.commands.executeCommand<(vscode.CodeAction | vscode.Command)[]>(
    "vscode.executeCodeActionProvider",
    document.uri,
    new vscode.Range(new vscode.Position(0, 0), document.positionAt(document.getText().length)),
    vscode.CodeActionKind.QuickFix.value,
  );
  return (actions ?? []).filter((action): action is vscode.CodeAction => "kind" in action);
}

function locationUri(location: vscode.Location | vscode.LocationLink): vscode.Uri {
  return location instanceof vscode.Location ? location.uri : location.targetUri;
}

function labelOf(item: vscode.CompletionItem): string {
  return typeof item.label === "string" ? item.label : item.label.label;
}

function markdownOf(value: unknown): string {
  return typeof value === "string"
    ? value
    : typeof value === "object" && value !== null && "value" in value && typeof value.value === "string"
      ? value.value
      : "";
}

function parseToolResult(result: vscode.LanguageModelToolResult): Record<string, unknown> {
  const text = result.content.find(
    (part): part is vscode.LanguageModelTextPart => part instanceof vscode.LanguageModelTextPart,
  );
  assert.ok(text, "tool returns JSON as a text part");
  return JSON.parse(text.value) as Record<string, unknown>;
}

async function checkActiveTemplateTool(): Promise<void> {
  const extension = vscode.extensions.getExtension("difegam3.htmx-django-intellisense");
  assert.ok(extension, "extension is discoverable");

  // This is the first operation in the fresh host: it verifies the generated tool
  // activation event without opening a document or activating the extension manually.
  const toolOptions = { input: {}, toolInvocationToken: undefined };
  const beforeOpen = parseToolResult(await vscode.lm.invokeTool(CHECK_ACTIVE_TEMPLATE_TOOL_ID, toolOptions));
  assert.deepEqual(beforeOpen.error, {
    code: "INVALID_INPUT",
    message: "Open an HTML or Django template inside a trusted workspace, then invoke the check again.",
  });
  assert.equal(extension.isActive, true);
  await extension.activate();
  const catalog = new CatalogIndex(
    JSON.parse(readFileSync(path.join(extension.extensionPath, "htmx.catalog.json"), "utf8")) as CatalogData,
  );
  const adapter = createCheckActiveTemplateTool(catalog);
  const inputError = await adapter.invoke(
    { input: { path: "ignored" } as unknown as Record<string, never>, toolInvocationToken: undefined },
    new vscode.CancellationTokenSource().token,
  );
  assert.ok(inputError);
  assert.deepEqual(parseToolResult(inputError).error, {
    code: "INVALID_INPUT",
    message: "The template check request must be an empty object.",
  });
  const cancellation = new vscode.CancellationTokenSource();
  cancellation.cancel();
  await assert.rejects(async () => {
    await adapter.invoke({ input: {}, toolInvocationToken: undefined }, cancellation.token);
  }, vscode.CancellationError);

  const workspace = vscode.workspace.workspaceFolders?.[0];
  assert.ok(workspace, "extension host test workspace is open");
  const ineligible = await vscode.workspace.openTextDocument({ language: "plaintext", content: "text" });
  await vscode.window.showTextDocument(ineligible);
  const ineligibleResult = parseToolResult(
    await vscode.lm.invokeTool(CHECK_ACTIVE_TEMPLATE_TOOL_ID, { input: {}, toolInvocationToken: undefined }),
  );
  assert.equal((ineligibleResult.error as { code: string }).code, "INVALID_INPUT");
  const templateUri = vscode.Uri.joinPath(workspace.uri, "agent-check.html");
  const cleanUri = vscode.Uri.joinPath(workspace.uri, "agent-check-clean.html");
  const savedContent = readFileSync(templateUri.fsPath, "utf8");
  const config = vscode.workspace.getConfiguration("htmxDjango");
  const previousMode = config.get<string>("version", "compatible");
  const previousValidation = config.get<boolean>("enableValidation", true);
  try {
    await config.update("version", "2", vscode.ConfigurationTarget.Global);
    await config.update("enableValidation", true, vscode.ConfigurationTarget.Global);
    const document = await vscode.workspace.openTextDocument(templateUri);
    const editor = await vscode.window.showTextDocument(document);
    await editor.edit((builder) =>
      builder.replace(
        new vscode.Range(document.positionAt(0), document.positionAt(document.getText().length)),
        '<div hx-status=""></div>\n',
      ),
    );

    const invoked = parseToolResult(await vscode.lm.invokeTool(CHECK_ACTIVE_TEMPLATE_TOOL_ID, toolOptions));
    assert.equal(invoked.ok, true);
    assert.equal(invoked.mode, "2");
    assert.deepEqual(invoked.document, {
      languageId: "html",
      version: document.version,
      dirty: true,
    });
    assert.deepEqual(invoked.diagnostics, [
      {
        code: "version-mismatch",
        severity: "hint",
        message: "'hx-status' is available in HTMX 4, not HTMX 2.",
        range: { start: { line: 0, character: 5 }, end: { line: 0, character: 14 } },
      },
    ]);
    assert.equal(readFileSync(templateUri.fsPath, "utf8"), savedContent, "tool does not save buffer edits");

    const cliResult = checkTemplate(
      {
        text: document.getText(),
        languageId: "html",
        mode: "2",
        source: { kind: "file", identity: document.uri.toString() },
      },
      catalog,
    );
    assert.equal(cliResult.ok, true);
    if (cliResult.ok && cliResult.operation === "check") {
      assert.deepEqual(invoked.diagnostics, cliResult.diagnostics);
    }

    const secondDocument = await vscode.workspace.openTextDocument(cleanUri);
    await vscode.window.showTextDocument(secondDocument);
    const secondResult = parseToolResult(
      await vscode.lm.invokeTool(CHECK_ACTIVE_TEMPLATE_TOOL_ID, toolOptions),
    );
    assert.deepEqual(secondResult.diagnostics, []);
    assert.deepEqual(secondResult.document, {
      languageId: "html",
      version: secondDocument.version,
      dirty: false,
    });

    await config.update("enableValidation", false, vscode.ConfigurationTarget.Global);
    const disabled = parseToolResult(await vscode.lm.invokeTool(CHECK_ACTIVE_TEMPLATE_TOOL_ID, toolOptions));
    assert.deepEqual(disabled.error, {
      code: "ACCESS_DENIED",
      message: "Enable HTMX and same-file partial validation for this template.",
    });
  } finally {
    await config.update("version", previousMode, vscode.ConfigurationTarget.Global);
    await config.update("enableValidation", previousValidation, vscode.ConfigurationTarget.Global);
  }
}

type RuntimeSnippet = {
  body: string[];
  description: string;
  prefix: string;
};

async function valuesAt(content: string, marker: string): Promise<vscode.CompletionItem[]> {
  const document = await vscode.workspace.openTextDocument({ language: "html", content });
  const offset = content.indexOf(marker) + marker.length;
  return (await completions(document, document.positionAt(offset))).items;
}

export async function run(): Promise<void> {
  await checkActiveTemplateTool();
  const extension = vscode.extensions.getExtension("difegam3.htmx-django-intellisense");
  assert.ok(extension, "extension is discoverable");
  await extension.activate();
  await vscode.workspace
    .getConfiguration("htmxDjango")
    .update("version", "compatible", vscode.ConfigurationTarget.Global);

  const html = await vscode.workspace.openTextDocument({ language: "html", content: "<div hx" });
  const hxItems = await completions(html, new vscode.Position(0, 7));
  const hxGet = hxItems.items.find((item) => labelOf(item) === "hx-get");
  const hxTarget = hxItems.items.find((item) => labelOf(item) === "hx-target");
  assert.ok(hxGet);
  assert.equal(typeof hxGet.label, "object");
  assert.match(
    typeof hxGet.label === "string" ? "" : (hxGet.label.detail ?? ""),
    /HTMX 2: Core · HTMX 4: Requests/,
  );
  assert.ok((hxGet.sortText ?? "") < (hxTarget?.sortText ?? ""));
  assert.match(markdownOf(hxGet.documentation), /```html/);
  assert.match(markdownOf(hxGet.documentation), /HTMX 2: Core Attribute · HTMX 4: Requests Attribute/);
  assert.match(markdownOf(hxGet.documentation), /htmxDjango\.copyExample/);
  assert.equal((hxGet.insertText as vscode.SnippetString).value, 'hx-get="$0"');
  assert.equal(
    hxItems.items.some((item) => labelOf(item) === "data-hx-get"),
    false,
  );
  assert.ok(
    hxItems.items
      .find((item) => labelOf(item) === "hx-vars")
      ?.tags?.includes(vscode.CompletionItemTag.Deprecated),
  );
  assert.ok(hxItems.items.some((item) => labelOf(item) === "hx-on:<event>"));
  assert.equal(
    (hxItems.items.find((item) => labelOf(item) === "hx-on::<event>")?.insertText as vscode.SnippetString)
      .value,
    'hx-on::${1:event}="$0"',
  );
  assert.ok(hxItems.items.some((item) => labelOf(item) === "hx-target-<status>"));
  assert.ok(hxItems.items.some((item) => labelOf(item) === "hx-status:<status>"));

  const assignedHtml = await vscode.workspace.openTextDocument({
    language: "html",
    content: '<div hx-g=""></div>',
  });
  const assignedItems = await completions(assignedHtml, new vscode.Position(0, 9));
  assert.equal(assignedItems.items.find((item) => labelOf(item) === "hx-get")?.insertText, "hx-get");

  const dataHtml = await vscode.workspace.openTextDocument({ language: "html", content: "<div data-hx" });
  const dataItems = await completions(dataHtml, new vscode.Position(0, 12));
  assert.ok(dataItems.items.some((item) => labelOf(item) === "data-hx-get"));

  const swapStrategies = await valuesAt('<section hx-swap=""></section>', 'hx-swap="');
  assert.ok(swapStrategies.some((item) => labelOf(item) === "innerHTML"));
  assert.match(
    markdownOf(swapStrategies.find((item) => labelOf(item) === "innerHTML")?.documentation),
    /HTMX 2: Core Attribute · HTMX 4: Request Control Attribute/,
  );
  const innerMorphDocumentation = markdownOf(
    swapStrategies.find((item) => labelOf(item) === "innerMorph")?.documentation,
  );
  assert.match(innerMorphDocumentation, /HTMX 4: Request Control Attribute/);
  assert.doesNotMatch(innerMorphDocumentation, /HTMX 2: Core Attribute/);
  assert.equal(
    swapStrategies.some((item) => labelOf(item) === "swap:"),
    false,
  );
  const swapModifiers = await valuesAt('<section hx-swap="innerHTML "></section>', 'hx-swap="innerHTML ');
  assert.ok(swapModifiers.some((item) => labelOf(item) === "swap:"));
  assert.equal(
    swapModifiers.some((item) => labelOf(item) === "innerHTML"),
    false,
  );

  const triggerEvents = await valuesAt('<input hx-trigger="">', 'hx-trigger="');
  assert.ok(triggerEvents.some((item) => labelOf(item) === "keyup"));
  const triggerModifiers = await valuesAt('<input hx-trigger="keyup ">', 'hx-trigger="keyup ');
  assert.ok(triggerModifiers.some((item) => labelOf(item) === "delay:"));
  assert.equal(
    triggerModifiers.some((item) => labelOf(item) === "keyup"),
    false,
  );

  const targetValues = await valuesAt('<div hx-target=""></div>', 'hx-target="');
  assert.equal(
    (targetValues.find((item) => labelOf(item) === "closest")?.insertText as vscode.SnippetString)?.value,
    "closest ${1:selector}",
  );
  const extValues = await valuesAt('<main hx-ext="preload,"></main>', 'hx-ext="preload,');
  assert.equal(
    extValues.some((item) => labelOf(item) === "preload"),
    false,
  );
  assert.ok(extValues.some((item) => labelOf(item) === "response-targets"));
  assert.ok(
    (await valuesAt('<input hx-sync="">', 'hx-sync="')).some((item) => labelOf(item) === "this:replace"),
  );
  assert.ok((await valuesAt('<button hx-params="">', 'hx-params="')).some((item) => labelOf(item) === "not"));
  assert.ok(
    (await valuesAt('<section hx-disinherit="">', 'hx-disinherit="')).some(
      (item) => labelOf(item) === "hx-target",
    ),
  );
  const oobValues = await valuesAt('<aside hx-swap-oob="">', 'hx-swap-oob="');
  assert.equal(
    (oobValues.find((item) => labelOf(item) === "beforeend")?.insertText as vscode.SnippetString)?.value,
    "beforeend${1::selector}",
  );

  await vscode.workspace
    .getConfiguration("htmxDjango")
    .update("version", "2", vscode.ConfigurationTarget.Global);
  assert.equal(
    (await valuesAt('<div hx-swap="">', 'hx-swap="')).some((item) => labelOf(item) === "innerMorph"),
    false,
  );
  const v2Items = await completions(html, new vscode.Position(0, 7));
  assert.equal(
    v2Items.items.some((item) => labelOf(item).endsWith(":inherited")),
    false,
  );
  assert.equal(
    (v2Items.items.find((item) => labelOf(item) === "hx-on::<event>")?.insertText as vscode.SnippetString)
      .value,
    'hx-on::${1:before-request}="$0"',
  );
  const v2Get = v2Items.items.find((item) => labelOf(item) === "hx-get");
  assert.match(
    typeof v2Get?.label === "string" ? "" : (v2Get?.label.detail ?? ""),
    /Core Attribute · HTMX 2/,
  );
  await vscode.workspace
    .getConfiguration("htmxDjango")
    .update("version", "4", vscode.ConfigurationTarget.Global);
  assert.ok((await valuesAt('<div hx-swap="">', 'hx-swap="')).some((item) => labelOf(item) === "innerMorph"));
  const v4Items = await completions(html, new vscode.Position(0, 7));
  assert.equal(
    (v4Items.items.find((item) => labelOf(item) === "hx-on::<event>")?.insertText as vscode.SnippetString)
      .value,
    'hx-on::${1:before:request}="$0"',
  );
  assert.ok((await valuesAt('<form hx-method="">', 'hx-method="')).some((item) => labelOf(item) === "query"));
  assert.ok(
    (await valuesAt('<form hx-status:422="">', 'hx-status:422="')).some((item) => labelOf(item) === "swap:"),
  );
  const statusValues = await valuesAt('<form hx-status:422="target:#errors ">', "target:#errors ");
  assert.ok(statusValues.some((item) => labelOf(item) === "swap:"));
  assert.equal(
    statusValues.some((item) => labelOf(item) === "target:"),
    false,
  );
  assert.ok(
    (await valuesAt('<div hx-config:append="">', 'hx-config:append="')).some(
      (item) => labelOf(item) === "timeout:",
    ),
  );
  const inheritedSwap = await valuesAt('<div hx-swap:inherited="innerHTML ">', "innerHTML ");
  assert.ok(inheritedSwap.some((item) => labelOf(item) === "focusScroll:"));
  assert.equal(
    inheritedSwap.some((item) => labelOf(item) === "focus-scroll:"),
    false,
  );
  assert.equal(
    inheritedSwap.some((item) => labelOf(item) === "outerHTML"),
    false,
  );
  const v4Get = v4Items.items.find((item) => labelOf(item) === "hx-get");
  const v4Status = v4Items.items.find((item) => labelOf(item) === "hx-status:<status>");
  assert.match(
    typeof v4Get?.label === "string" ? "" : (v4Get?.label.detail ?? ""),
    /Requests Attribute · HTMX 4/,
  );
  assert.match(
    typeof v4Status?.label === "string" ? "" : (v4Status?.label.detail ?? ""),
    /Advanced Attribute · HTMX 4/,
  );
  await vscode.workspace
    .getConfiguration("htmxDjango")
    .update("version", "compatible", vscode.ConfigurationTarget.Global);

  const hoverDocument = await vscode.workspace.openTextDocument({
    language: "html",
    content: '<div class="card" hx-get="/items"></div>',
  });
  const hxHovers = await vscode.commands.executeCommand<vscode.Hover[]>(
    "vscode.executeHoverProvider",
    hoverDocument.uri,
    new vscode.Position(0, 20),
  );
  assert.ok(hxHovers.length > 0);
  const hoverMarkdown = hxHovers
    .flatMap((hover) => hover.contents)
    .map(markdownOf)
    .join("\n");
  assert.match(hoverMarkdown, /### `hx-get`/);
  assert.match(hoverMarkdown, /HTMX 2: Core Attribute · HTMX 4: Requests Attribute/);
  assert.match(hoverMarkdown, /```html/);
  assert.match(hoverMarkdown, /HTMX 2 docs/);
  assert.match(hoverMarkdown, /HTMX 4 docs/);
  assert.match(hoverMarkdown, /command:htmxDjango\.copyExample/);
  assert.match(hoverMarkdown, /command:htmxDjango\.openSettings/);

  const commands = await vscode.commands.getCommands(true);
  assert.ok(commands.includes("htmxDjango.copyExample"));
  assert.ok(commands.includes("htmxDjango.openSettings"));
  await vscode.commands.executeCommand("htmxDjango.copyExample", { text: '<div hx-get="/items"></div>' });
  assert.equal(await vscode.env.clipboard.readText(), '<div hx-get="/items"></div>');
  await vscode.commands.executeCommand("htmxDjango.copyExample", { text: "" });
  assert.equal(await vscode.env.clipboard.readText(), '<div hx-get="/items"></div>');

  const django = await vscode.workspace.openTextDocument({
    language: "django-html",
    content: "{% partialdef card inline %}<article></article>{% endpartialdef %}\n{% partial ca",
  });
  const partialItems = await completions(django, new vscode.Position(1, 13));
  assert.ok(partialItems.items.some((item) => labelOf(item) === "card"));

  const tagDocument = await vscode.workspace.openTextDocument({ language: "django-html", content: "{% par" });
  const tagItems = await completions(tagDocument, tagDocument.positionAt(tagDocument.getText().length));
  assert.ok(tagItems.items.some((item) => labelOf(item) === "partialdef"));
  assert.ok(tagItems.items.some((item) => labelOf(item) === "partialdef … inline"));
  assert.ok(tagItems.items.some((item) => labelOf(item) === "partial"));
  assert.ok(tagItems.items.some((item) => labelOf(item) === "endpartialdef"));
  assert.equal(
    tagItems.items.some((item) => labelOf(item) === "endpartial"),
    false,
  );

  const localDefinitionDocument = await vscode.workspace.openTextDocument({
    language: "django-html",
    content: "{% partialdef card inline %}Card{% endpartialdef %}\n{% partial card %}",
  });
  const localUse = localDefinitionDocument.getText().lastIndexOf("card");
  const localDefinitions = await definitions(localDefinitionDocument, localUse);
  assert.ok(
    localDefinitions.some(
      (location) => locationUri(location).toString() === localDefinitionDocument.uri.toString(),
    ),
  );
  const partialHovers = await vscode.commands.executeCommand<vscode.Hover[]>(
    "vscode.executeHoverProvider",
    localDefinitionDocument.uri,
    localDefinitionDocument.positionAt(localUse),
  );
  assert.match(
    (partialHovers ?? [])
      .flatMap((hover) => hover.contents)
      .map(markdownOf)
      .join("\n"),
    /Django partial `card`/,
  );
  const partialReferences = await vscode.commands.executeCommand<vscode.Location[]>(
    "vscode.executeReferenceProvider",
    localDefinitionDocument.uri,
    localDefinitionDocument.positionAt(localUse),
  );
  assert.equal(partialReferences?.length, 2);
  const rename = await vscode.commands.executeCommand<vscode.WorkspaceEdit>(
    "vscode.executeDocumentRenameProvider",
    localDefinitionDocument.uri,
    localDefinitionDocument.positionAt(localUse),
    "renamed-card",
  );
  assert.equal(rename?.entries().flatMap(([, edits]) => edits).length, 2);
  assert.ok(
    rename
      ?.entries()
      .flatMap(([, edits]) => edits)
      .every((edit) => edit.newText === "renamed-card"),
  );

  const workspace = vscode.workspace.workspaceFolders?.[0];
  assert.ok(workspace, "test workspace is open");
  let includeDocument = await vscode.workspace.openTextDocument(
    vscode.Uri.joinPath(workspace.uri, "include.html"),
  );
  if (includeDocument.languageId !== "django-html") {
    includeDocument = await vscode.languages.setTextDocumentLanguage(includeDocument, "django-html");
  }
  const includePartial = includeDocument.getText().indexOf("#card") + 1;
  const includeCompletions = await completions(
    includeDocument,
    includeDocument.positionAt(includePartial + 2),
  );
  assert.ok(includeCompletions.items.some((item) => labelOf(item) === "card"));
  assert.ok(includeCompletions.items.some((item) => labelOf(item) === "row"));
  const includeDefinitions = await definitions(includeDocument, includePartial);
  assert.equal(new Set(includeDefinitions.map((location) => locationUri(location).toString())).size, 2);

  const pythonDocument = await vscode.workspace.openTextDocument(
    vscode.Uri.joinPath(workspace.uri, "views.py"),
  );
  const pythonText = pythonDocument.getText();
  for (
    let pythonPartial = pythonText.indexOf("#card");
    pythonPartial >= 0;
    pythonPartial = pythonText.indexOf("#card", pythonPartial + 1)
  ) {
    const nameOffset = pythonPartial + 1;
    const pythonCompletions = await completions(pythonDocument, pythonDocument.positionAt(nameOffset + 2));
    assert.ok(pythonCompletions.items.some((item) => labelOf(item) === "card"));
    const pythonDefinitions = await definitions(pythonDocument, nameOffset);
    assert.equal(new Set(pythonDefinitions.map((location) => locationUri(location).toString())).size, 2);
  }

  for (const linked of [includeDocument, pythonDocument]) {
    const linkText = linked.getText();
    const templateOffset = linkText.indexOf("cards.html#") + 1;
    const fileTargets = await definitions(linked, templateOffset);
    assert.equal(new Set(fileTargets.map((location) => locationUri(location).toString())).size, 2);
    assert.ok(fileTargets.every((location) => locationUri(location).path.endsWith("/shared/cards.html")));
    const links = await vscode.commands.executeCommand<vscode.DocumentLink[]>(
      "vscode.executeLinkProvider",
      linked.uri,
      100,
    );
    const link = links.find((candidate) => candidate.range.contains(linked.positionAt(templateOffset)));
    assert.ok(link?.target?.path.endsWith("/shared/cards.html"), "template name links to the file");
  }

  const resultsViews = await vscode.workspace.openTextDocument(
    vscode.Uri.joinPath(workspace.uri, "results_views.py"),
  );
  const renameFrom = async (
    document: vscode.TextDocument,
    offset: number,
    newName: string,
  ): Promise<vscode.WorkspaceEdit> =>
    vscode.commands.executeCommand<vscode.WorkspaceEdit>(
      "vscode.executeDocumentRenameProvider",
      document.uri,
      document.positionAt(offset),
      newName,
    );
  const viewOffset = resultsViews.getText().indexOf("#result_card") + 2;
  const crossFileRename = await renameFrom(resultsViews, viewOffset, "item_card");
  const renamedFiles = new Set(crossFileRename.entries().map(([uri]) => uri.path.split("/").at(-1)));
  assert.deepEqual([...renamedFiles].sort(), ["page.html", "results.html", "results_views.py"]);
  assert.equal(crossFileRename.entries().flatMap(([, edits]) => edits).length, 5);

  let pageDocument = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(workspace.uri, "page.html"));
  if (pageDocument.languageId !== "django-html") {
    pageDocument = await vscode.languages.setTextDocumentLanguage(pageDocument, "django-html");
  }
  const fromInclude = await renameFrom(
    pageDocument,
    pageDocument.getText().indexOf("#result_card") + 2,
    "item_card",
  );
  assert.equal(fromInclude.entries().flatMap(([, edits]) => edits).length, 5);

  const references = await vscode.commands.executeCommand<vscode.Location[]>(
    "vscode.executeReferenceProvider",
    resultsViews.uri,
    resultsViews.positionAt(viewOffset),
  );
  assert.equal(references.length, 5);

  await assert.rejects(
    renameFrom(includeDocument, includePartial + 1, "other_card"),
    /more than one template/,
    "a partial defined in several matching templates refuses to rename",
  );

  const cardsUri = vscode.Uri.joinPath(workspace.uri, "apps/a/templates/shared/cards.html");
  const cardsDocument = await vscode.workspace.openTextDocument(cardsUri);
  const cardsEditor = await vscode.window.showTextDocument(cardsDocument);
  const cardsEnd = cardsDocument.positionAt(cardsDocument.getText().length);
  assert.ok(
    await cardsEditor.edit((edit) =>
      edit.insert(cardsEnd, "{% partialdef fresh %}Fresh{% endpartialdef %}\n"),
    ),
  );
  assert.ok(await cardsDocument.save());
  await new Promise((resolve) => setTimeout(resolve, 200));
  const refreshedCompletions = await completions(
    includeDocument,
    includeDocument.positionAt(includePartial + 2),
  );
  assert.ok(refreshedCompletions.items.some((item) => labelOf(item) === "fresh"));

  const missingDocument = await vscode.workspace.openTextDocument({
    language: "python",
    content: 'render(request, "missing.html#card")',
  });
  assert.equal(
    (await definitions(missingDocument, missingDocument.getText().indexOf("#card") + 1)).length,
    0,
  );

  await vscode.workspace
    .getConfiguration("htmxDjango")
    .update("version", "2", vscode.ConfigurationTarget.Global);
  const invalid = await vscode.workspace.openTextDocument({
    language: "django-html",
    content:
      '{% partialdef card %}{% endpartialdef %}{% partial car %}\n<form hx-methd="post" data-hx-methd="post" hx-vars="a:1" hx-method="trace"></form>',
  });
  await new Promise((resolve) => setTimeout(resolve, 200));
  const invalidDiagnostics = vscode.languages
    .getDiagnostics(invalid.uri)
    .filter((diagnostic) => diagnostic.source === "htmx-django-intellisense");
  assert.ok(invalidDiagnostics.length >= 5);
  const actionTitles = (await codeActions(invalid)).map((action) => action.title);
  assert.ok(actionTitles.includes("Replace with 'hx-method'"));
  assert.ok(actionTitles.includes("Replace with 'data-hx-method'"));
  assert.ok(actionTitles.includes("Replace with 'hx-vals'"));
  assert.ok(actionTitles.includes("Replace with 'card'"));
  assert.ok(actionTitles.some((title) => title.startsWith("Create '{% partialdef car %}'")));
  await vscode.workspace
    .getConfiguration("htmxDjango")
    .update("version", "compatible", vscode.ConfigurationTarget.Global);

  const expressionDocument = await vscode.workspace.openTextDocument({
    language: "django-html",
    content: '<form hx-method="{{ request_method }}"></form>',
  });
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.equal(
    vscode.languages
      .getDiagnostics(expressionDocument.uri)
      .some((diagnostic) => diagnostic.source === "htmx-django-intellisense"),
    false,
  );

  await vscode.workspace
    .getConfiguration("htmxDjango")
    .update("enableCompletion", false, vscode.ConfigurationTarget.Global);
  assert.equal(
    (await completions(html, new vscode.Position(0, 7))).items.some((item) => labelOf(item) === "hx-get"),
    false,
  );
  await vscode.workspace
    .getConfiguration("htmxDjango")
    .update("enableCompletion", true, vscode.ConfigurationTarget.Global);
  await vscode.workspace
    .getConfiguration("htmxDjango")
    .update("enableHover", false, vscode.ConfigurationTarget.Global);
  const disabledHovers = await vscode.commands.executeCommand<vscode.Hover[]>(
    "vscode.executeHoverProvider",
    hoverDocument.uri,
    new vscode.Position(0, 20),
  );
  assert.doesNotMatch(
    (disabledHovers ?? [])
      .flatMap((hover) => hover.contents)
      .map(markdownOf)
      .join("\n"),
    /HTMX 2 docs/,
  );
  await vscode.workspace
    .getConfiguration("htmxDjango")
    .update("enableHover", true, vscode.ConfigurationTarget.Global);
  await vscode.workspace
    .getConfiguration("htmxDjango")
    .update("enableValidation", false, vscode.ConfigurationTarget.Global);
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(
    vscode.languages
      .getDiagnostics(invalid.uri)
      .some((diagnostic) => diagnostic.source === "htmx-django-intellisense"),
    false,
  );
  await vscode.workspace
    .getConfiguration("htmxDjango")
    .update("enableValidation", true, vscode.ConfigurationTarget.Global);
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.ok(
    vscode.languages
      .getDiagnostics(invalid.uri)
      .some((diagnostic) => diagnostic.source === "htmx-django-intellisense"),
  );

  const snippetBytes = await vscode.workspace.fs.readFile(
    vscode.Uri.joinPath(vscode.Uri.file(extension.extensionPath), "snippets", "django-htmx.json"),
  );
  const snippets = JSON.parse(new TextDecoder().decode(snippetBytes)) as Record<string, RuntimeSnippet>;
  assert.equal(Object.keys(snippets).length, 34);
  const snippetsByPrefix = new Map(Object.values(snippets).map((snippet) => [snippet.prefix, snippet]));
  assert.match(snippetsByPrefix.get("htmx-post")?.body.join("\n") ?? "", /\{% csrf_token %\}/);
  assert.match(snippetsByPrefix.get("partialdef")?.body.join("\n") ?? "", /\{% partialdef /);
  assert.match(snippetsByPrefix.get("htmx-autosave")?.body.join("\n") ?? "", /hx-sync="this:replace"/);
  assert.match(snippetsByPrefix.get("htmx-soft-delete-undo")?.body.join("\n") ?? "", /\{% csrf_token %\}/);
  const snippetDocument = await vscode.workspace.openTextDocument({ language: "django-html", content: "" });
  const snippetEditor = await vscode.window.showTextDocument(snippetDocument);
  for (const [name, snippet] of Object.entries(snippets)) {
    const end = snippetDocument.positionAt(snippetDocument.getText().length);
    assert.ok(
      await snippetEditor.edit((edit) => edit.delete(new vscode.Range(new vscode.Position(0, 0), end))),
    );
    snippetEditor.selection = new vscode.Selection(0, 0, 0, 0);
    assert.ok(await snippetEditor.insertSnippet(new vscode.SnippetString(snippet.body.join("\n"))));
    assert.doesNotMatch(
      snippetDocument.getText(),
      /\$\{|\$\d+/,
      `${name} left an unresolved snippet placeholder`,
    );
  }
}
