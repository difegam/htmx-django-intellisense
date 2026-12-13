# VS Code agent tool

The extension contributes `htmx-django-intellisense_checkActiveTemplate` to VS
Code Chat's agent tools. In agent mode, select **Check Active Template** from
the tool picker or reference it as `#htmxCheckActiveTemplate`.

Open the HTML or Django template you want checked before invoking the tool. It
reads the active editor buffer, including unsaved edits, and uses that
document's `htmxDjango.version` and `htmxDjango.enableValidation` settings. It
returns static HTMX attribute/value and same-file Django partial diagnostics
with ranges. It does not save or edit files, run Django, inspect server
responses, or check browser behavior.

The operation requires a trusted workspace and an active `html` or
`django-html` file inside a workspace folder. It only reads the editor buffer
and resource-scoped settings. Output is bounded to 50 findings and 16 KiB; the
response includes the full finding count and a truncation flag. Findings are
ordered warnings first, and a truncated response keeps the leading findings in
that order. Use the
[`htmx-django` CLI](cli.md) to check a saved file or pass unsaved content
through stdin from another agent client.

This is the **Language Model Tools API**: it makes an existing extension
capability callable by an agent. The separate **Language Model API** lets an
extension request model output; this checker does not call a model. MCP is the
cross-client server interface, while agent skills describe reusable workflows
around tools such as this one and the CLI.

The extension requires **VS Code 1.99 or later**. Extension tools were
finalized in 1.95 and became automatically available in agent mode in 1.99.
[VS Code 1.99 release notes](https://code.visualstudio.com/updates/v1_99) ·
[Language Model Tool API](https://code.visualstudio.com/api/extension-guides/ai/tools) ·
[Use tools with agents](https://code.visualstudio.com/docs/agents/run/tools) ·
[Workspace Trust](https://code.visualstudio.com/api/extension-guides/workspace-trust).
