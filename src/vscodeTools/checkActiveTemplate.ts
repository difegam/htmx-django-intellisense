import * as vscode from "vscode";

import type { CatalogIndex, HtmxVersionMode } from "../catalog.js";
import { collectTemplateDiagnostics } from "../capabilities/templateDiagnostics.js";
import { exceedsCapabilityInputLimit } from "../capabilities/limits.js";
import { HtmxVersionModeSchema, makeFailure } from "../capabilities/contracts.js";
import { getScan } from "../scanCache.js";
import {
  CHECK_ACTIVE_TEMPLATE_INPUT,
  CHECK_ACTIVE_TEMPLATE_TOOL_ID,
  checkToolFailure,
  createCheckTemplateResponse,
  orderToolDiagnostics,
  serializeToolResult,
} from "./contracts.js";

const TEMPLATE_LANGUAGES = new Set(["html", "django-html"]);
const TRUST_FAILURE = "Trust this workspace to check its active template.";

export function createCheckActiveTemplateTool(
  catalog: CatalogIndex,
): vscode.LanguageModelTool<Record<string, never>> {
  return {
    prepareInvocation: () => ({
      invocationMessage: "Checking the active template",
      confirmationMessages: {
        title: "Check the active template?",
        message: new vscode.MarkdownString(
          "Read the active HTML or Django template, including unsaved edits, and return static findings to chat?",
        ),
      },
    }),

    invoke: async (options, token) => {
      if (token.isCancellationRequested) throw new vscode.CancellationError();
      if (!CHECK_ACTIVE_TEMPLATE_INPUT.safeParse(options.input).success) {
        return result(
          checkToolFailure("INVALID_INPUT", "The template check request must be an empty object."),
        );
      }
      if (!vscode.workspace.isTrusted) {
        return result(checkToolFailure("ACCESS_DENIED", TRUST_FAILURE));
      }

      const document = vscode.window.activeTextEditor?.document;
      if (
        document === undefined ||
        !TEMPLATE_LANGUAGES.has(document.languageId) ||
        (document.uri.scheme !== "file" && document.uri.scheme !== "vscode-remote") ||
        vscode.workspace.getWorkspaceFolder(document.uri) === undefined
      ) {
        return result(
          checkToolFailure(
            "INVALID_INPUT",
            "Open an HTML or Django template inside a trusted workspace, then invoke the check again.",
          ),
        );
      }

      const settings = vscode.workspace.getConfiguration("htmxDjango", document.uri);
      if (!settings.get<boolean>("enableValidation", true)) {
        return result(
          checkToolFailure(
            "ACCESS_DENIED",
            "Enable HTMX and same-file partial validation for this template.",
          ),
        );
      }
      const parsedMode = HtmxVersionModeSchema.safeParse(settings.get<string>("version", "compatible"));
      if (!parsedMode.success) {
        return result(
          checkToolFailure("INVALID_INPUT", "The configured HTMX compatibility mode is invalid."),
        );
      }

      // Capture all live editor metadata synchronously so the scan describes one buffer revision.
      const text = document.getText();
      const revision = {
        languageId: document.languageId as "html" | "django-html",
        version: document.version,
        dirty: document.isDirty,
      };
      const mode: HtmxVersionMode = parsedMode.data;
      if (exceedsCapabilityInputLimit(text)) {
        return result(checkToolFailure("INPUT_TOO_LARGE", "The active template exceeds the 2 MiB limit."));
      }
      if (token.isCancellationRequested) throw new vscode.CancellationError();

      try {
        const diagnostics = orderToolDiagnostics(
          collectTemplateDiagnostics(
            { text, languageId: revision.languageId, mode },
            catalog,
            getScan(document),
          ),
        );
        if (token.isCancellationRequested) throw new vscode.CancellationError();
        const response = createCheckTemplateResponse(revision, mode, catalog, diagnostics);
        return result(response);
      } catch (error) {
        if (error instanceof vscode.CancellationError) throw error;
        return result(makeFailure("check", "INTERNAL_ERROR", "The active template could not be checked."));
      }
    },
  };
}

export function registerCheckActiveTemplateTool(
  context: vscode.ExtensionContext,
  catalog: CatalogIndex,
): void {
  context.subscriptions.push(
    vscode.lm.registerTool(CHECK_ACTIVE_TEMPLATE_TOOL_ID, createCheckActiveTemplateTool(catalog)),
  );
}

function result(value: Parameters<typeof serializeToolResult>[0]): vscode.LanguageModelToolResult {
  return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(serializeToolResult(value))]);
}
