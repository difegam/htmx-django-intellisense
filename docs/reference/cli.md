# Agent and terminal CLI

The standalone `htmx-django` CLI checks one saved template or stdin and looks up HTMX catalog entries. It shares the extension's existing offline catalog and deterministic diagnostics, but it does not depend on VS Code or the Python catalog builder.

```sh
htmx-django check templates/card.html --htmx-version 4
cat templates/card.html | htmx-django check --stdin --language django-html --json
htmx-django catalog hx-get --json
```

Build the local package with `npm run build:cli`, then install its tarball as described in the [CLI package README](https://github.com/difegam/htmx-django-intellisense/blob/main/packages/cli/README.md). The package requires Node.js `>=22.12.0` and works offline after installation. Install the portable Django + HTMX skill separately with the [Skills CLI](https://github.com/vercel-labs/skills): `npx skills add difegam/htmx-django-intellisense --skill htmx-django`. From a checkout, run `npx skills add ./skills --skill htmx-django` at the repository root. Installing the skill does not install the CLI executable; installing the CLI does not modify agent configuration.

## Commands

| Command           | Purpose                                                                                                                                         |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `check [file]`    | Check one file inside the current working directory (or `--root`). File checks default to `django-html`; pass `--language html` for plain HTML. |
| `catalog <query>` | Look up an attribute, alias, dynamic pattern, or modifier.                                                                                      |

Use `check --stdin --language html|django-html` to read standard input; stdin requires an explicit language. `check` also supports `--root <directory>`, `--htmx-version compatible|2|4`, `--fail-on warning|hint`, and `--json`. `catalog` supports `--htmx-version` and `--json`. `--help` and `--version` print human-readable output.

File access is read-only. File paths and resolved symlinks must stay within the selected root, and only regular files are accepted. Input is limited to 2 MiB of UTF-8 bytes; output is limited to 4 MiB. The checker reads disk state at command time. Pass the exact unsaved editor buffer through stdin when it should be checked.

## Exit status and result contract

| Code          | Meaning                                                                               |
| ------------- | ------------------------------------------------------------------------------------- |
| `0`           | No check findings at or above the `--fail-on` severity, or successful catalog lookup. |
| `1`           | At least one finding at or above the `--fail-on` severity.                            |
| `2`           | Invalid arguments, input or lookup failure.                                           |
| `130` / `143` | Interrupted by SIGINT / SIGTERM.                                                      |

All findings appear in the result; `--fail-on` only changes status. The default is `warning`, so hints are reported without failing. `--htmx-version` defaults to `compatible`.

`--json` writes one newline-terminated JSON object to stdout, for failures too. Without `--json`, results go to stdout, ending with a findings summary, and `Error [CODE]: message` failures go to stderr. Result `schemaVersion` is `1`; failures contain a stable error code and safe message without stack details. Diagnostic ranges use zero-based lines and UTF-16 code-unit columns with an exclusive end; human output uses one-based positions. Help/version output is always human-readable. `--json` is an option only before the `--` delimiter.

The portable [htmx-django agent skill](https://github.com/difegam/htmx-django-intellisense/blob/main/skills/htmx-django/SKILL.md)
guides Django + HTMX request/response work, version-aware partial templates,
CSRF and access-control checks, and use of the CLI as a static checker. It
distinguishes CLI diagnostics from Django rendering and browser behavior. In VS
Code 1.99 or later, the extension also offers a [Language Model Tool](vscode-tools.md)
for checking the active editor buffer. For the API distinctions, see the
official [AI extensibility overview](https://code.visualstudio.com/api/extension-guides/ai/ai-extensibility-overview),
[Language Model Tool API](https://code.visualstudio.com/api/extension-guides/ai/tools),
and [MCP guide](https://code.visualstudio.com/api/extension-guides/ai/mcp).
