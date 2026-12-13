# HTMX editor support and project skill adoption

Reviewed 2026-12-13. This note compares the htmx editor-support guide and the
supplied Django engineering skill with this repository's extension and
portable agent skill. The adopted recommendations are implemented in the
repository's [portable Django + HTMX skill](https://github.com/difegam/htmx-django-intellisense/blob/main/skills/htmx-django/SKILL.md),
with Skills CLI installation documented in the CLI README and reference page.

## What the editor-support guide says

The [htmx editor-support guide](https://four.htmx.org/docs/editor-support/) separates the underlying language from optional editor tooling: htmx attributes remain ordinary HTML attributes, while tooling adds completions, hover documentation, snippets, and reference links. It identifies JetBrains web-types as htmx's first-party editor integration, and presents the VS Code toolkit, LSP server, and AI skills as other projects or packages. The page lists four htmx 4 skills shipped by the `htmx.org` npm package: guidance, debugging, extension authoring, and migration from htmx 2.

The guide's skills are plain Markdown and can be copied into a coding agent's skill directory. This is a useful packaging precedent, not a requirement to duplicate those skills in this repository. The htmx 4 focus also means they should not replace this project's version-aware HTMX 2/4 and Django-specific guidance.

## What to adopt, and where

The portable `skills/htmx-django` skill is the deliverable for coding agents working on Django + HTMX applications. Adopt the supplied Django skill's inspection-first workflow, version boundary, preservation of local conventions, and verification/reporting pattern. Specialize those steps for Django template backends, HTMX runtime versions and request headers, partial rendering, CSRF/access control, and the bundled static checker.

The htmx guide's taxonomy confirms the value of distinct workflows for guidance, debugging, extension authoring, and upgrades. This repository's checker and product scope are narrower than upstream htmx, so the implementation keeps one combined Django + HTMX skill and includes focused request/response and checker details in its reference. Split it only if later capabilities or distribution needs justify additional skills.

The skill follows the open `SKILL.md` format and resides in the Skills CLI's standard `skills/<name>/SKILL.md` discovery path. The CLI can install it from a local checkout or the public GitHub repository; no separate registry metadata or runtime dependency is needed. Skill instructions guide behavior but do not grant capabilities. The skill is packaged alongside the CLI, while installation of the CLI executable remains a separate step.

Keep VS Code-specific extension implementation guidance separate. This portable skill serves downstream Django/HTMX projects; it teaches an agent to use the static CLI and verify Django/browser behavior without assuming access to live VS Code editor state.

The VS Code docs distinguish extension tools from the Language Model API: extension tools let agents invoke extension capabilities and can use VS Code APIs; the Language Model API is for an extension to request model output. VS Code also supports extension-contributed `chatSkills`, but this repo declares `engines.vscode` as `^1.90.0`; confirm the contribution point is supported at the minimum before using it as a distribution path. The current [Agent Skills reference](https://code.visualstudio.com/docs/agents/reference/agent-skills-reference) documents extension-contributed skills. See also the [AI extensibility overview](https://code.visualstudio.com/api/extension-guides/ai/ai-extensibility-overview), [Language Model Tool API](https://code.visualstudio.com/api/extension-guides/ai/tools), [Language Model API](https://code.visualstudio.com/api/extension-guides/ai/language-model), and [contribution points reference](https://code.visualstudio.com/api/references/contribution-points).

## Do not adopt without a separate product decision

- Do not copy all four upstream htmx 4 skills as-is: their scope and version assumptions do not match this skill's Django plus HTMX 2/4 audience.
- Do not add a generic LSP or JetBrains web-types layer just because the editor-support page lists those formats. The repo is a VS Code extension today; portability should be driven by a concrete editor requirement and a shared data contract.
- Do not make a contributed `chatSkills` entry the sole skill distribution route until its minimum VS Code version and target agent clients are tested. Keep standalone Markdown usable by supported external coding agents.

## Sources

- [htmx: Editor Support](https://four.htmx.org/docs/editor-support/) — editor integrations, supported features, and shipped htmx skills.
- [VS Code: AI extensibility overview](https://code.visualstudio.com/api/extension-guides/ai/ai-extensibility-overview) — choosing extension tools, MCP, plugins, and model APIs.
- [VS Code: Language Model Tool API](https://code.visualstudio.com/api/extension-guides/ai/tools) — extension-contributed agent capabilities.
- [VS Code: Language Model API](https://code.visualstudio.com/api/extension-guides/ai/language-model) — model requests initiated by extensions.
- [VS Code: Contribution Points](https://code.visualstudio.com/api/references/contribution-points) — manifest contribution points, including agent/skill-related entries.
- [VS Code: Agent Skills reference](https://code.visualstudio.com/docs/agents/reference/agent-skills-reference) — supported skill locations and extension skill contributions.
- [Vercel Skills CLI: creating skills](https://github.com/vercel-labs/skills/blob/main/docs/creating-skills.md) — frontmatter requirements and discovery locations.
- [Agent Skills specification](https://agentskills.io/specification) — cross-agent skill format.
- Supplied local reference: `/Users/dgamboa/dgamboa/skills/skills/engineering/django/SKILL.md` — inspection-first workflow, task-to-reference routing, version boundaries, and completion/reporting structure.
