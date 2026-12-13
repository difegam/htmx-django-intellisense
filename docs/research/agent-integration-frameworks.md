# Agent integration: framework assessment and proposed roadmap

Checked 2026-12-13. This refines [the initial research](vscode-extensions-for-humans-and-agents.md). It is a proposal for discussion, not an approved implementation design. No dependencies were installed or runtime code changed. "Rich CLI output" means readable terminal output; a Python Rich dependency is not a requirement.

The [P1 follow-up](vscode-language-model-tool-adoption.md) records the agreed VS Code 1.99 minimum, the single active template tool, and how to compare it with Copilot's built-in Problems tool.

## Verdict

**Extend/wrap the existing TypeScript capabilities.** Use Commander for a standalone CLI, Zod 4 for shared request/result contracts, and the official MCP TypeScript SDK v2 when adding MCP. Keep native VS Code tools as thin adapters for editor integration and retain the existing Cyclopts build tooling.

Three approaches fit the problem:

- VS Code only: the least distribution work, but terminal agents cannot use it independently.
- MCP first: portable discovery immediately, but introduces client setup and protocol compatibility before proving the operations useful.
- Layered CLI and skills, then editor tools, then MCP: recommended. It delivers offline checking early and lets each adapter reuse established contracts.

The framework choices below are proposed defaults. The user's stated priorities are stable dependencies, simpler development, security, and maintenance. Popularity alone does not establish those properties.

## Prior art

### How established extensions implement agent access

| Extension            | Implementation evidence                                                                                                                                                                                                                                                                                                                                         | Pattern worth adopting                                                                                            |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Python               | Its [manifest](https://github.com/microsoft/vscode-python/blob/main/package.json) contributes native tools for environment inspection, executable details, package installation, and configuration.                                                                                                                                                             | Expose specific tasks with descriptive inputs; distinguish inspection from mutation.                              |
| GitHub Pull Requests | [Tool registration](https://github.com/microsoft/vscode-pull-request-github/blob/main/src/lm/tools/tools.ts) registers implementations and disposables. [ActivePullRequestTool](https://github.com/microsoft/vscode-pull-request-github/blob/main/src/lm/tools/activePullRequestTool.ts) reuses repository managers and implements invocation and confirmation. | Wrap existing services, rather than reproduce UI interactions.                                                    |
| GitLens              | The [manifest](https://raw.githubusercontent.com/eamodio/vscode-gitlens/main/package.json) contributes an MCP definition provider. The [GitKraken server](https://github.com/gitkraken/mcp/) runs through a separate CLI with `gk mcp` over stdio.                                                                                                              | An extension can discover/distribute a portable process without making that process depend on the extension host. |
| Pylance              | The [workflow guide](https://github.com/microsoft/pylance-release/blob/main/docs/howto/copilot-pylance-workflow.md) exposes semantic tools and refactoring outputs. Its public release repository does not expose the proprietary implementation.                                                                                                               | Return useful diagnostics and proposed edits; treat documentation as behavior evidence, not source verification.  |
| Playwright ecosystem | Its [MCP guidance](https://github.com/microsoft/playwright-mcp#playwright-mcp-vs-playwright-cli) compares CLI plus skills with MCP; the [editor extension](https://github.com/microsoft/playwright-vscode) provides human test workflows.                                                                                                                       | Different packages can reuse domain capabilities while serving different clients.                                 |

These are established first-party or vendor-maintained products, selected for inspectable integration patterns. This research does not claim an installation ranking or that every example has the same architecture.

### CLI libraries

Versions and rounded GitHub star counts below are observations from upstream release pages and repositories on the check date. Stars measure interest, not support guarantees. Source links also identify maintenance and license evidence.

| Alternative                                                                              | Type                 | Maturity                                                                            | Adoption evidence                   | Maintenance                                 | License            | Coverage                                                                       |
| ---------------------------------------------------------------------------------------- | -------------------- | ----------------------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------- | ------------------ | ------------------------------------------------------------------------------ |
| [Commander](https://github.com/tj/commander.js)                                          | TS/JS parser         | [15.1.0 release](https://github.com/tj/commander.js/releases)                       | About 28.5k stars                   | Recent releases; no production dependencies | MIT                | Recommended for commands, help, parsing. Output contracts remain ours.         |
| [oclif](https://oclif.io/)                                                               | CLI framework        | [Core 5.1.17](https://github.com/oclif/core/releases); exclude test prereleases     | Heroku and Salesforce adopters      | Salesforce ecosystem                        | MIT                | Built-in JSON mode and plugins; too much machinery for the initial commands.   |
| [yargs](https://github.com/yargs/yargs)                                                  | TS/JS parser         | [18.2.1 release](https://github.com/yargs/yargs/releases); exclude 19 alpha         | About 11.5k stars                   | Recent releases                             | MIT                | Credible alternative for complex option relationships and completion.          |
| [citty](https://github.com/unjs/citty)                                                   | Compact TS parser    | Main manifest 0.2.2, pre-1.0                                                        | About 1.5k stars                    | UnJS project                                | MIT                | Small, but weaker fit for an explicit stability preference.                    |
| [Node parseArgs](https://nodejs.org/api/util.html#utilparseargsconfig)                   | Core parser          | Stable since Node 20                                                                | Part of Node                        | Node release process                        | Node license       | No npm dependency; routing and help would become our code.                     |
| [Cyclopts](https://github.com/BrianPugh/cyclopts)                                        | Python CLI framework | Existing repo 4.x; [upstream 5.7.5](https://github.com/BrianPugh/cyclopts/releases) | Already used here; about 1.3k stars | Recent releases                             | Apache-2.0         | Retain for catalog/snippet build tooling; no upgrade needed for this proposal. |
| [Typer](https://github.com/fastapi/typer) with [Click](https://github.com/pallets/click) | Python CLI framework | Typer 0.29.3; Click 8.5.1 on release pages                                          | Typer about 20.6k stars             | FastAPI and Pallets ecosystems              | MIT / BSD-3-Clause | Credible Python option, but migrating Cyclopts offers insufficient benefit.    |

Commander 15 requires Node 22.12 or newer according to its [manifest](https://github.com/tj/commander.js/blob/master/package.json). The repository currently permits Node 20, which is now EOL in the [Node release table](https://nodejs.org/en/about/previous-releases). Propose a separate CLI engine requirement of Node 22.12+, tested on maintained LTS lines. Keep Commander out of the extension bundle; a VS Code extension runs on the editor's runtime, not the user's terminal Node installation.

### Validation and output libraries

Recommend Zod 4, using JSON-compatible schemas and its stable JSON Schema export. Generate VS Code input schemas from the same contracts used by CLI and MCP adapters. Avoid transforms or custom refinements in exported schemas unless their semantics also survive conversion; keep filesystem authorization as an explicit runtime check. The reverse JSON Schema importer is experimental and unnecessary here. Source: [Zod JSON Schema documentation](https://zod.dev/json-schema).

Valibot is a credible alternative when measured bundle size is decisive. Its official [JSON Schema converter](https://valibot.dev/guides/json-schema/) is a separate package. The current [MCP SDK schema guide](https://ts.sdk.modelcontextprotocol.io/v2/advanced/schema-libraries.html) supports Zod and Valibot, the latter through a wrapper. Therefore Zod is a convenience recommendation, not an MCP requirement. Use one validation library, not both. Both projects use MIT licenses in their upstream repositories.

Rich is a Python presentation library, not a command parser. The existing Cyclopts stack can supply human help formatting without bringing Python into the extension. Source: [Rich console documentation](https://rich.readthedocs.io/en/latest/console.html), [Cyclopts documentation](https://cyclopts.readthedocs.io/en/latest/).

For the new TypeScript CLI, begin with grouped diagnostics, source excerpts, summaries, and conventional help. Add a color dependency only if needed. No interactive terminal UI framework is justified. The [Commander output hooks](https://github.com/tj/commander.js#override-exit-and-output-handling) support controlling output and exits. [oclif JSON mode](https://oclif.io/docs/json/) is useful, but cannot prevent arbitrary application logging from corrupting stdout.

### MCP frameworks

| Alternative                                                                       | Type                                    | Maturity                                                                                          | Adoption evidence | Maintenance                                                   | License                                                                           | Coverage                                                                                             |
| --------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------- | ----------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| [Official TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) | Protocol SDK with high-level server API | [2.5.0 stable](https://github.com/modelcontextprotocol/typescript-sdk/releases/tag/v2.5.0), Dec 8 | About 13.9k stars | Protocol upstream; published advisories                       | Apache-2.0 for new contributions; existing MIT code retained per upstream license | Recommended. Tools, schemas, stdio, HTTP and compatibility support without a second framework.       |
| [FastMCP TypeScript](https://github.com/punkpeye/fastmcp)                         | Higher-level TS framework               | [4.30.24](https://github.com/punkpeye/fastmcp/releases)                                           | About 3.3k stars  | Active releases, but README targets legacy protocol revisions | MIT                                                                               | Convenient abstractions, but current README excludes the 2026 stateless protocol.                    |
| [mcp-framework](https://github.com/QuantGeekDev/mcp-framework)                    | Opinionated TS framework                | [0.2.22](https://github.com/QuantGeekDev/mcp-framework/releases)                                  | About 1k stars    | Smaller project; source depends on v1 SDK and Zod 3           | MIT                                                                               | Discovery/base classes add more structure than this adapter needs.                                   |
| [FastMCP Python](https://github.com/PrefectHQ/fastmcp)                            | Python framework                        | [4.2.9](https://github.com/PrefectHQ/fastmcp/releases), Dec 12                                    | About 29k stars   | Prefect project; recent security fixes                        | Apache-2.0                                                                        | Strong Python option, but incompatible with our runtime boundary. Different project from TS FastMCP. |

The official SDK now identifies v2 as stable, with separate server and client packages. Old advice that v2 is prerelease is obsolete. Use the high-level server API and stdio transport for a local offline tool. Its current [stdio entry point](https://ts.sdk.modelcontextprotocol.io/v2/serving/stdio.html) serves legacy clients by default; still test the actual supported hosts. [Upstream advisories](https://github.com/modelcontextprotocol/typescript-sdk/security/advisories) show why an official SDK still needs patch review. No framework authorizes workspace reads on our behalf.

## Wedge

There is no reason to invent a CLI framework, MCP protocol layer, skills installer, or agent framework. The project's useful contribution is deterministic offline HTMX 2/4 knowledge and Django partial analysis, exposed consistently to editor users, terminal users, and agents.

Refine the four interface statements as follows:

| Interface            | Precise role for this project                                                                                                                                                                |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Language Model tools | Contribute discoverable operations to supporting VS Code agent integrations. They may use editor APIs but can also call pure functions. Live-buffer analysis is our main reason to add them. |
| MCP                  | Expose the same operations through a client-neutral protocol. Availability still depends on host capabilities and configuration. It does not directly provide VS Code API access.            |
| Agent plugins        | Package workflow guidance, skills, and integrations such as MCP. They are distinct from a VSIX and are not universally portable without client testing.                                      |
| Language Model API   | Let an extension request model output. Unnecessary for deterministic checking, lookup, and reference analysis.                                                                               |

Sources: [AI extensibility overview](https://code.visualstudio.com/api/extension-guides/ai/ai-extensibility-overview), [tool guide](https://code.visualstudio.com/api/extension-guides/ai/tools), [agent plugins](https://code.visualstudio.com/docs/agent-customization/agent-plugins), [model API](https://code.visualstudio.com/api/extension-guides/ai/language-model).

An initial project-owned skill should describe when to check templates, select the HTMX version mode, interpret diagnostics, and recheck fixes. Reuse existing pattern documentation rather than copy it. Skills provide instructions, not new permissions. Publish a portable skill folder with the CLI and optionally contribute it through VS Code's [chatSkills mechanism](https://code.visualstudio.com/docs/agents/reference/agent-skills-reference). Packaging must include any referenced resources; `.agents/` and `docs/` are currently excluded from the VSIX.

## Technical challenge

The riskiest assumption is that all adapters can analyze the same document snapshot. A CLI reads disk; an editor tool sees unsaved buffers and per-resource settings; an external MCP process does not automatically see either. Sharing functions alone does not solve this difference.

Propose these rules:

- Core operations take text, language ID, catalog, and explicit version mode. Workspace operations take a bounded file snapshot supplied by an adapter. No core UI calls or process exits.
- Include source kind, document identity, catalog version, and effective settings in results. Use the current `compatible` default unless the caller or editor setting selects 2 or 4.
- Represent JSON ranges as zero-based UTF-16 line/character positions with exclusive ends. Human output uses one-based positions. Test Unicode and CRLF conversion.
- Generate manifest schema fragments and check drift in CI. Do not silently rewrite the manifest during activation.
- Keep CLI and MCP bundles separate from extension activation. Build them from the existing modules, with no need for a separately published core package initially.

Suggested first commands use the working executable name `htmx-django`; npm name availability is not checked:

```text
htmx-django check templates/card.html --htmx-version 4
htmx-django check templates/card.html --htmx-version 4 --json
htmx-django check --stdin --language django-html --htmx-version 4 --json
htmx-django catalog hx-swap --htmx-version 4 --json
```

Human output should show file, location, severity, code, message, and a summary. JSON stdout contains exactly one versioned result envelope without color, banners, or progress. Stderr carries operational diagnostics. Propose exit 0 for successful checks without findings at the selected severity, 1 for diagnostic findings, and 2 for invalid input or operational failure. Document the default severity threshold. Help/version behavior must remain conventional.

The eventual MCP entry point can be a separately bundled executable or a lazy `mcp` subcommand. Never import a human renderer that writes to stdout into the server entry point. The SDK reserves stdout for protocol messages. Source: [stdio logging guide](https://ts.sdk.modelcontextprotocol.io/v2/serving/stdio.html).

Security and maintenance requirements for our implementation:

- Start read-only. Parse templates without executing Django, Python, workspace scripts, or arbitrary shell commands.
- Authorize filesystem access against explicit workspace roots; reject path traversal and symlink escapes. A protocol roots list or read-only annotation is not an authorization boundary.
- Preserve existing exclusions and bounded scans. Current editor limits include 2 MiB per file, 2,000 source candidates, and bounded concurrency. Report skipped files and truncation rather than implying a complete scan.
- Limit input and response sizes, handle cancellation, and sanitize terminal control characters in displayed source text.
- Use stdio initially. Defer HTTP, OAuth, background daemons, and editor bridges until an actual requirement justifies them.
- Pin reviewed releases through lockfiles, retain license notices, and check advisories at implementation time. Do not assume a framework provides safe policy defaults for our domain.

For editor tools, support Restricted Mode according to the actual operations, and gate any later trust-sensitive actions in handlers. A `when` clause only controls presentation. Source: [Workspace Trust guide](https://code.visualstudio.com/api/extension-guides/workspace-trust). Remote workspaces require files and processes on the appropriate host; local loopback is not a universal editor bridge. Source: [remote development guide](https://code.visualstudio.com/api/advanced-topics/remote-extensions).

## Scope challenge

Proposed sequence, subject to design agreement:

| Priority | Deliverable                                                        | Observable acceptance                                                                                                                                                                                                                                                    |
| -------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P0       | Shared contracts, Commander CLI, one agent skill, packaged catalog | CLI and editor analysis return equivalent findings for identical fixtures and settings; stdin works; JSON parses for success and failures; no prompts; invalid paths and oversized inputs fail predictably; packed CLI works without the repository, VS Code, or Python. |
| P1       | Native tools for template checking and catalog lookup              | Discovery and invocation work in a declared VS Code/client matrix; unsaved buffers are analyzed; cancellation works; disabling tools is respected; manifest contract tests stay aligned.                                                                                 |
| P2       | Official SDK stdio MCP adapter and optional agent plugin           | Two named clients can list and invoke tools against the installed package; legacy negotiation is exercised where needed; results match CLI operations; stdout remains protocol-only; shutdown leaves no child process.                                                   |

Partial-reference queries follow once shared workspace snapshot policy is proven. Rename and quick-fix application come later, with previewable edits, conflicts, and stale-document protection. An LSP rewrite, custom chat participant, model calls, TUI, hosted service, and broad agent orchestration are unnecessary for these milestones.

The initial CLI rollout retained the VS Code 1.90 baseline. The follow-up
decision raises the minimum to 1.99 for native Language Model Tools; see the
[implementation plan](../superpowers/plans/2026-12-13-vscode-language-model-tool.md).
Before packaging skills or MCP providers in the VSIX, verify each contribution
point's version support. Do not treat newer TypeScript typings as proof the old
runtime supports an API.

The standalone CLI can use a separate package manifest, bundled JS, and a catalog copy under `packages/cli/`. Root packaging currently serves the VSIX and excludes `node_modules`, Python, and source. Test both artifacts independently and ensure CLI-only dependencies do not inflate extension activation. Keep npm and the existing esbuild toolchain unless evidence requires a change.

Implementation verification should run narrow contract/packaging checks after each adapter, `npm test` for both TS and Python contracts, and the full `just verify` before release or push. No new UI is proposed.

## Change-course threshold

Measure the first release candidate before expanding scope:

- Require diagnostic parity across all existing applicable fixtures, including non-ASCII text and HTMX version modes. Any mismatch blocks release.
- Record baseline extension bundle size and activation timing. If schema dependencies grow the bundle by more than 100 KiB minified or add more than 10% median activation time in repeated local measurements, investigate adapter isolation or smaller schema imports before release. These are proposed project budgets, not measured regressions.
- Keep P2 deferred until two named target clients and their setup requirements are selected. If clients can satisfy the workflow through the CLI and skill, MCP can remain optional.
- If two independent consumers require unsaved editor state through MCP, reconsider a narrow authenticated editor bridge. Until then, document disk-only behavior.

## Caveats

Context7 checked VS Code APIs, Commander and CLI alternatives, Zod/Valibot, and MCP frameworks. DeepWiki helped navigate the Python extension; current primary sources took precedence over its index. Release pages, manifests, documentation, and source establish the comparison. No framework was installed, benchmarked, or smoke-tested here; compatibility tests above are acceptance work for an approved implementation, not completed validation.

Upstream releases and npm publication tags can drift. Recheck exact versions, Node engines, security advisories, licenses, and client protocol support when implementing. GitHub stars are rounded observations, not installation counts. Avoid automatic major upgrades to the existing Cyclopts tooling as part of this work.
