# VS Code extensions for humans and coding agents

Research checked on 2026-12-13. This is a research note and recommendation, not an implemented feature.

See [the framework assessment and proposed roadmap](agent-integration-frameworks.md) for refined dependency choices, output contracts, security requirements, and staged acceptance criteria.

One capability can support editor UI, agent tools, and terminal automation. Keep domain logic independent of editor UI, then add adapters for the clients that need it. An agent does not need a model-powered extension to benefit from deterministic analysis, lookup, and refactoring functions.

## Available interfaces

| Interface                                    | Suitable use                                             | Boundary                                                                    |
| -------------------------------------------- | -------------------------------------------------------- | --------------------------------------------------------------------------- |
| VS Code language providers                   | Completions, diagnostics, hover, references, rename      | Agents need an integration that queries these providers.                    |
| Commands and exported extension API          | Reuse by another extension, including an agent extension | Requires the extension host; does not provide external discovery.           |
| Language Model tools                         | Agent operations that need live editor state             | The agent client must consume VS Code extension tools.                      |
| CLI with JSON output                         | Terminal agents, scripts, CI, batch analysis             | Reads disk unless given document contents or connected to an editor bridge. |
| MCP server                                   | Discoverable operations across compatible clients        | Separate runtime; no direct access to VS Code APIs.                         |
| Skills, instructions, prompts, custom agents | Teach domain workflows and tool selection                | Instructions cannot grant capabilities the client lacks.                    |

VS Code documents programmatic provider invocation through commands such as `vscode.executeCompletionItemProvider`, `vscode.executeHoverProvider`, `vscode.executeReferenceProvider`, and `vscode.executeDocumentRenameProvider`. Another extension can also call commands or obtain an extension's exported API. These are useful integration points, but agents do not automatically discover every installed provider or command. Sources: [built-in commands](https://code.visualstudio.com/api/references/commands), [command guide](https://code.visualstudio.com/api/extension-guides/command), [extension API](https://code.visualstudio.com/api/references/vscode-api#Extension).

## Corrections to the supplied proposal

The Language Model tool manifest uses `modelDescription`, not the generic `description` in the supplied example. Include `canBeReferencedInPrompt: true` and a `toolReferenceName` for agent use and explicit `#` references. Register the matching name with `vscode.lm.registerTool` and dispose the registration through the extension context. The tool can delegate to ordinary TypeScript functions. Source: [Language Model Tool guide](https://code.visualstudio.com/api/extension-guides/ai/tools).

For example, the following is an illustrative contribution, not a change to this repository's manifest:

```json
{
  "contributes": {
    "languageModelTools": [
      {
        "name": "htmxDjango_lookup_attribute",
        "displayName": "Look up HTMX attribute",
        "modelDescription": "Return offline HTMX attribute documentation, examples, and supported versions. Use for exact attribute lookup; this does not validate a document.",
        "canBeReferencedInPrompt": true,
        "toolReferenceName": "htmxAttribute",
        "inputSchema": {
          "type": "object",
          "properties": {
            "name": {
              "type": "string"
            }
          },
          "required": [
            "name"
          ],
          "additionalProperties": false
        }
      }
    ]
  }
}
```

An extension can contribute `mcpServerDefinitionProviders` and register definitions with `vscode.lm.registerMcpServerDefinitionProvider`. This supplies server configuration; it does not turn an extension-host function into an external MCP endpoint. An actual server implementation and transport are still needed. Eligible editor definitions can be forwarded to connected Copilot sessions, but a standalone client cannot load the VS Code extension. Source: [MCP integration guide](https://code.visualstudio.com/api/extension-guides/ai/mcp).

## How the ecosystem is evolving

Current VS Code guidance recommends agent plugins to distribute expertise and workflows with MCP integrations. It retains extension tools for operations that depend on editor APIs or live state. Chat participants are deprecated in the current guidance. Agent plugins are a different distribution format from Marketplace extensions. Sources: [AI extensibility overview](https://code.visualstudio.com/api/extension-guides/ai/ai-extensibility-overview), [agent plugins](https://code.visualstudio.com/docs/agent-customization/agent-plugins).

Extensions can also bundle `chatSkills`, `chatInstructions`, `chatPromptFiles`, and `chatAgents`. The current `chatSkills` reference uses a path to `SKILL.md`, with its frontmatter name matching the parent directory. Older release examples show a directory path instead, so use the current reference and validate against the target VS Code version. Source: [contribution points](https://code.visualstudio.com/api/references/contribution-points#contributes.chatSkills).

Concrete examples:

- Microsoft's [Python extension manifest](https://github.com/microsoft/vscode-python/blob/main/package.json) contributes native language model tools for environment inspection and configuration. It exposes explicit operations alongside its human commands.
- Microsoft's [Pylance workflow guide](https://github.com/microsoft/pylance-release/blob/main/docs/howto/copilot-pylance-workflow.md) documents MCP tools for language intelligence and refactoring. Refactoring can return edits, rewritten text, or apply an update. This illustrates previewable semantic operations.
- [GitKraken's MCP installation guide](https://help.gitkraken.com/mcp/MCP-getting-started/) documents MCP bundled with GitLens 17.5+ and automatic setup in VS Code 1.101+. Installing the editor product can also deliver agent integration.
- The [Playwright MCP repository](https://github.com/microsoft/playwright-mcp#playwright-mcp-vs-playwright-cli) recommends considering CLI plus skills for coding agents, citing context efficiency. It describes MCP as useful for persistent browser state and introspection. Its [VS Code extension](https://github.com/microsoft/playwright-vscode) supplies the human testing experience. These are separate packages in a product family.

The evidence supports choosing an interface for the operation and client. It does not support requiring MCP for every extension.

## Review against official VS Code documentation

The official guides confirm the interface distinctions above. Their recommendation is to use extension tools for editor integration and plugins with MCP for portable chat workflows. The CLI-first sequence below is a recommendation for this repository, based on its reusable analysis modules and terminal-agent use case. It is not a VS Code requirement. Source: [official decision guide](https://code.visualstudio.com/api/extension-guides/ai/ai-extensibility-overview#decide-which-option-to-use).

Installing a VSIX does not make its tools or contributed skills available to every coding agent. The client must support the relevant VS Code integration. For independent clients, distribute the CLI, MCP server, or compatible skill package separately. Contributing an agent tool also does not require calling a model yourself; the Language Model API is a separate choice for an extension that needs to make model requests. Source: [official AI extensibility overview](https://code.visualstudio.com/api/extension-guides/ai/ai-extensibility-overview).

Current MCP guidance distinguishes native Copilot configuration from the deprecated Local configuration flow. For new native configurations, it documents `mcpServers` in workspace `.mcp.json` or the Copilot user configuration. It also warns that MCP resources do not automatically appear in the native resource browser and that the editor's MCP prompt picker is not exposed in Copilot sessions. Return essential context in tool results and use skills for reusable workflows. These details depend on the target client and runtime. Source: [official MCP compatibility guide](https://code.visualstudio.com/api/extension-guides/ai/mcp).

## Application to this repository

Local source inspection found reusable modules already in place:

- `src/scanner.ts` parses template text without importing `vscode`.
- `src/diagnostics.ts` exports `analyzeDocument` and returns issue descriptors.
- `src/quickfixes.ts` exports `computeQuickFixes` and returns edit descriptors.
- `src/partialRename.ts` plans partial usages independently of editor UI.
- `src/catalog.ts` resolves catalog entries; its file loader currently uses Node filesystem APIs.
- `src/intellisense.ts` and `src/extension.ts` contain editor-specific integration.

Keep these boundaries. A directory move to `core/` is optional. Separate filesystem loading from catalog operations if a web-compatible core becomes necessary. The Python tooling generates offline assets and should remain outside the extension runtime.

Recommended initial operations, all proposed:

| Operation               | Inputs                                                        | Outputs                                              |
| ----------------------- | ------------------------------------------------------------- | ---------------------------------------------------- |
| Check template          | Document text or file, language ID, HTMX version mode         | Diagnostic codes, severity, messages, ranges         |
| Look up attribute       | Attribute name, version mode                                  | Documentation, examples, version support             |
| Find partial references | Workspace, template, partial name                             | Definition and reference locations, scan limitations |
| Plan fixes or rename    | Document identity/version, diagnostic or partial, replacement | Proposed edits and conflicts                         |

Start with a TypeScript CLI for disk-based checks and catalog queries, with JSON output and documented exit codes. Add a skill explaining Django/HTMX conventions and how to run those commands. Add native Language Model tools for in-editor users who need unsaved buffers and workspace settings. Add MCP when specific target clients need tool discovery or persistent queries. A CLI and an MCP server can import the same modules directly.

There is a compatibility decision first. `package.json` declares VS Code `^1.90.0`, and tests include 1.90.2. Language Model tools were finalized in [1.95](https://code.visualstudio.com/updates/v1_95); agent-mode discovery followed in [1.99](https://code.visualstudio.com/updates/v1_99); MCP extension APIs arrived in [1.101](https://code.visualstudio.com/updates/v1_101). Preserve older human functionality through a tested compatibility strategy or raise the minimum explicitly. Check newer skill contributions separately.

## Contracts and validation

For each adapter, validate inputs at runtime and return structured results. Specify coordinate conventions, version mode, document identity, and whether the operation used editor buffers or disk. Bound workspace scans and report truncation. Honor cancellation where available. Return proposed edits before adding mutation, and reject stale edit plans. Keep diagnostics and operational errors distinct.

For MCP, test an actual invocation in each intended client; protocol support does not guarantee every optional capability works. Approval policies belong to the host, and annotations do not grant permission. Source: [MCP compatibility and approval guidance](https://code.visualstudio.com/api/extension-guides/ai/mcp).

A local HTTP bridge is justified when external clients need live editor state. It adds authentication, process lifetime, remote-host routing, and document synchronization responsibilities. Prefer a CLI or stdio server when they meet the requirement.

Implementation acceptance should include parity between editor and CLI diagnostics, unsaved-buffer behavior, cancellation, stale-edit handling, workspace exclusions, and discovery in the supported client/version matrix.

## Research method and limitations

Context7 supplied VS Code documentation and contribution examples. DeepWiki's [language model tools](https://deepwiki.com/microsoft/vscode-extension-samples/3.5-language-model-tools) and [tool-calling architecture](https://deepwiki.com/microsoft/vscode-extension-samples/3.3-tool-calling-architecture) pages helped trace Microsoft's samples. The index reported January 2026, so current official references took precedence for API status and deprecation claims. Web search and primary-source pages verified release history and implementation examples.

The DeepWiki terminal wrapper did not return in this environment; the DeepWiki pages were read through the web tool instead. No external example was installed or exercised, and no agent integration was implemented here.
