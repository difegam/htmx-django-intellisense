# Agent CLI first milestone

Status: implementation scope for review. Branch: `feat/agent-capabilities`.

This narrows [the framework assessment](../../research/agent-integration-frameworks.md) to P0. The P1 editor tool landed on the same branch through [its own plan](../plans/2026-12-13-vscode-language-model-tool.md); P2 MCP remains a later milestone. No product implementation is authorized by this document alone.

## Intent and approach

Expose the existing offline HTMX analysis to terminal users and coding agents. Reuse TypeScript scanner, diagnostics, and catalog behavior so editor and terminal results agree for identical text and version mode.

Considered VS Code-only integration, MCP first, and layered CLI/skills followed by editor tools and MCP. The layered approach produces independently useful checks. The CLI itself does not depend on VS Code; the P1 editor tool raised the extension minimum from 1.90 to 1.99. The Language Model Tool API was finalized in [VS Code 1.95](https://code.visualstudio.com/updates/v1_95), but extension tools reach Copilot agent mode only from [VS Code 1.99](https://code.visualstudio.com/updates/v1_99), and only when they set `toolReferenceName` and `canBeReferencedInPrompt`.

Use Commander 15 for CLI parsing and Zod 4 for request/result validation. Both are bundled into the standalone CLI, not imported by extension activation. Preserve the existing Python Cyclopts tooling. Sources: [Commander manifest](https://github.com/tj/commander.js/blob/master/package.json), [Zod JSON Schema](https://zod.dev/json-schema).

## Commands

```text
htmx-django check <file> [--root <directory>] [--language html|django-html]
  [--htmx-version compatible|2|4] [--fail-on warning|hint] [--json]
htmx-django check --stdin --language html|django-html
  [--htmx-version compatible|2|4] [--fail-on warning|hint] [--json]
htmx-django catalog <attribute> [--htmx-version compatible|2|4] [--json]
```

`htmx-django` is a working executable name. Package name availability and publishing are separate work. Default version mode is `compatible`; default failure threshold is `warning`. Report hints even when they do not fail a check. `--fail-on hint` includes warnings and hints.

`check` requires exactly one file or `--stdin`. Stdin requires an explicit language and cannot combine with file/root options. File input defaults to `django-html`; allow explicit `html`. Accept a regular UTF-8 text file regardless of suffix. Reject directories, special files, and invalid UTF-8. Default root is cwd; resolve relative files beneath the selected root, and require the canonical file path to remain beneath the canonical root. Reject symlink escapes. A caller can explicitly choose another root.

Catalog lookup resolves aliases and dynamic names with `CatalogIndex.resolve`. Return the resolved metadata, supported versions and `supportedInMode` without discarding entries unavailable in a selected mode. Unknown attributes return `ATTRIBUTE_NOT_FOUND` with exit 2. This is lookup, not fuzzy search.

## Result contracts

Every operation returns a discriminated JSON envelope with `schemaVersion: 1`, `operation`, and `ok`.

- Successful check adds `mode`, `catalogVersions: {htmx2, htmx4}`, `source: {kind: 'file'|'stdin', identity}`, and `diagnostics`.
- Successful lookup adds `mode`, `catalogVersions`, `query`, `supportedInMode`, and `entry`, a JSON-safe descriptor of `ResolvedAttribute` with explicit fields and no class internals.
- Failure adds `error: {code, message}` and uses operation `check`, `catalog`, or `unknown` when parsing cannot identify a command. Do not include raw exception stacks.

Diagnostics contain `code`, `severity: 'warning'|'hint'`, `message`, and `range: {start, end}`. Positions are zero-based UTF-16 line/character pairs; ends are exclusive. File identities are canonical file URLs; stdin identity is `stdin`. Empty input is valid. `ok: true` means analysis completed, even if findings produce exit 1.

Proposed stable error codes: `INVALID_ARGUMENT`, `INVALID_INPUT`, `ACCESS_DENIED`, `FILE_NOT_FOUND`, `INPUT_TOO_LARGE`, `OUTPUT_TOO_LARGE`, `ATTRIBUTE_NOT_FOUND`, `CATALOG_UNAVAILABLE`, `CANCELLED`, `INTERNAL_ERROR`.

Exit 0 means successful lookup or a completed check with no findings at the chosen threshold. Exit 1 means a completed check with threshold findings. Exit 2 means invalid input or operational failure. SIGINT/SIGTERM use conventional 130/143 exits, with no incomplete JSON written. The ordinary `--help` and `--version` commands print human text and exit 0 even with `--json`; document that exception.

## Safety and output

Only read explicitly requested input. Do not scan directories, load executable workspace configuration, execute Django/Python, spawn shell commands, modify templates, or access the network.

Cap input at 2 MiB of UTF-8 bytes and serialized output at 4 MiB. Check file size before bounded reads, and enforce the cap while reading to cover growth races. Bound stdin streaming. Serialize and size-check before writing once to stdout. Validate operation inputs/results with JSON-compatible schemas, and keep path authorization separate from structural validation.

JSON mode prints one envelope and newline to stdout, with no color or banners, including for failures. Human mode writes failures to stderr and results to stdout ([clig.dev](https://clig.dev/#the-basics)). Human mode prints filename/position, severity/code, sanitized message and source excerpt, then a summary. Use one-based human positions and escape terminal control characters in input-derived display text. JSON preserves the data through normal JSON escaping. No spinners, prompts, ANSI color dependency, or TUI in P0.

## Distribution and verification

Keep the root npm lockfile and esbuild toolchain. Put CLI source under `src/cli/`, shared operation adapters under `src/capabilities/`, and a separate distribution manifest under `packages/cli/`. Bundle into ignored generated `packages/cli/dist/`; package the catalog, one skill folder, README, license and bundled dependency notices alongside it. No npm workspace or published core package is needed.

Standalone CLI requires Node >=22.12.0. Test the latest patches of maintained Node 22, 24 and 26 lines. Keep Commander out of the existing CommonJS extension code path; its ESM distribution requires a compatible import boundary in CLI source. Source: [Commander package](https://github.com/tj/commander.js/blob/master/package.json).

The portable skill lives at `skills/htmx-django/SKILL.md`, references only packaged resources, explains HTMX modes and diagnostic limitations, and teaches checking and rechecking. It is not automatically installed into agent settings. Preserve the VSIX contents by excluding CLI and portable-skill package files.

Accept P0 only after direct-core/CLI diagnostic parity, Unicode/line-ending positions, file/stdin limits, root confinement, JSON/exit behavior, clean-package installation, and existing VSIX smoke tests pass. Run `npm test` and `just verify` before release or push. No new UI is involved.
