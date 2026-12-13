# Changelog

All notable changes to the HTMX Django IntelliSense extension are documented here.
The project follows [Keep a Changelog](https://keepachangelog.com/) conventions and adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.3.0] - 2026-12-13

### Added

- Ctrl/Cmd+click and Go to Definition on the template path in `template.html#partial` references (Django `include` tags and Python) open the template file.
- Find All References and Rename Symbol (F2) for Django partials now work across the workspace and from Python `#partial` strings, not only within one template. Rename refuses duplicate definitions, ambiguous matches across templates, name collisions, and oversized workspaces.
- `template_name = "…#…"` class attributes and `as_view(template_name="…#…")` are recognised as partial references.
- Quick fix "Rename duplicate to 'name_2'" for the `duplicate-partial` warning.

### Changed

- Template cache invalidation is now scoped to the affected cache: content edits clear only the resolved-partial cache, file create/delete events clear the template list cache, and Find References and Rename skip the by-name template search when the source file already covers the definition.
- Removed the Marketplace Preview badge for the official stable release.
- Bumped the pinned HTMX 4 version from `4.0.0` to `4.0.2` in the offline catalog.
- Updated dependencies, including security fixes in the packaging toolchain.

### Fixed

- Excluded agent development skills and their lockfile from the packaged extension.

## [0.2.0] - 2026-10-09

### Added

- Eight Django-first HTMX pattern snippets: `htmx-pagination`, `htmx-load-more`, `htmx-filter-sort`, `htmx-autosave`, `htmx-toggle`, `htmx-soft-delete-undo`, `htmx-field-check`, and `htmx-autocomplete`. All use explicit HTMX 2/4 attributes, CSRF-safe forms, and server-rendered fragments.

- Snippet documentation metadata in generated reference: HTMX versions, Django versions, request kind, context variables, response contract, security notes, accessibility notes, and related snippets.

- `docs/explanation/hypermedia-patterns.md` describing server-rendered boundaries, security, and portability rules for the shared recipe catalog.

- `docs/how-to/django-fragment-patterns.md` covering query-driven views, server-authoritative mutations, validation, and partials conventions for Django 4.2+.

### Changed

- Snippet body authoring now uses external `.html` template files in `snippets/bodies/` with `body_file` metadata, replacing inline `body` arrays in `snippets/django-htmx.source.json`. The generator resolves templates at build time.

- `htmx-search` snippet improved with `hx-sync="this:replace"` to prevent stale responses from overwriting current results during rapid input.

- Bumped pinned HTMX 2 version from `2.0.10` to `2.0.11` in the offline catalog.

## [0.1.1] - 2026-09-13

### Fixed

- Corrected stale `difegam` publisher slug to `difegam3` in the README install links and installation guide, and removed outdated "not yet published" language now that the extension is live.

## [0.1.0] - 2026-09-12

Initial public release.

### Added

- Stable HTMX 4 catalog, including `hx-query`, `hx-action`, and morph-skip controls.

- HTMX 4 config and status value completions, `outerSync`, scroll targets, `focusScroll`, and event modifiers.

- HTMX 4 validation-response, morph-refresh, and multi-target response snippets.

- Offline HTMX catalog covering both HTMX `2.0.10` and `4.0.0`, with `compatible` default mode accepting their union.

- Per-version diagnostic hints when an attribute or value is exclusive to HTMX 2 or 4.

- `DocumentCompletionItemProvider` with deferred documentation resolution via `resolveCompletionItem`.

- Value completions for `hx-swap`, `hx-trigger`, `hx-target`, `hx-ext`, `hx-sync`, `hx-params`, `hx-disinherit`, and `hx-swap-oob` aware of their syntactic segments.

- Django 6 partial IntelliSense: same-file and cross-template completion, Go-to-Definition, hover, Find References, Rename, duplicate/unknown diagnostics, and quick fixes.

- Cross-template partial scanning from `{% include "name.html#partial" %}` and common Python view calls (`render`, `render_to_string`, `get_template`, `select_template`, `TemplateResponse`).

- Quick-fix suggestions for unknown attributes, invalid values, deprecated attributes, and unknown partials.

- Django HTMX snippet library covering GET, POST, DELETE, search, infinite scroll, dependent dropdown, bulk actions, file upload, out-of-band swaps, accessible toasts, and partial definitions.

- Offline-by-design: packaged catalog with no runtime network requests.

- Prettier for TypeScript/JavaScript/JSON formatting (`npm run format` / `format:check`), a pre-commit hook, and a CI `format:check` gate.

- Knip dead-code analysis (`npm run knip`, config in `knip.json`) wired into CI and `just verify`.

- Unit-test coverage reporting via Node's built-in runner (`npm run test:coverage`, `--experimental-test-coverage`).

- Type-aware ESLint rules (`no-floating-promises`, `no-misused-promises`, `await-thenable`, `switch-exhaustiveness-check`).

- Stricter TypeScript compiler options (`noUncheckedIndexedAccess`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `useUnknownInCatchVariables`).

- Packaged-VSIX smoke test (`npm run test:smoke`) that installs the built `.vsix` into a clean profile and asserts activation.

- Extension-host CI matrix over the `1.90.2` minimum and `stable` VS Code (`VSCODE_TEST_VERSION`).

- GitHub-native security automation: Dependabot, CodeQL, and Dependency Review workflows.

- HTMX pin staleness guard in CI (`uv run --project tools htmx-tools check-pins`) that fails when the pinned upstream tags drift from the latest `bigskysoftware/htmx` git tags.

- `extensionKind: ["workspace"]` so the extension can access workspace files under SSH/remote/Dev Containers.

- `.vscode/launch.json` "Run Extension" config for F5-attach debugging.

### Changed

- HTMX 4 inline event snippets use colon-separated lifecycle names; HTMX 2 retains its original syntax.

- HTMX 4 modifiers are excluded from HTMX 2 completions and correctly produce version hints.

- Editing snippets put target and swap attributes on request controls so they work without implicit inheritance.

- Catalog generation supports the stable release documentation layout; hover explains the changed meaning of `hx-disable`.

- Renamed the VS Code settings and command namespace from `htmxTags` to `htmxDjango`; migrate existing `htmxTags.*` settings before upgrading.

- HTMX 4 pin bumped from `4.0.0-beta6` to `4.0.0`; catalog regenerated.

- Catalog attribute and `hx-disinherit` completion lists are memoized per version mode, reducing per-keystroke allocation.

- `vscode.workspace.findFiles` now caps at 2000 matches to avoid runaway completion latency on large monorepos.

- TypeScript compile is incremental (`tsBuildInfoFile` under `out/`); iterative `npm run test:unit` rebuilds faster.

- `preview: true` declared in `package.json` Marketplace metadata pending the 1.0 cut.

### Notes

- This project started from [otovo/htmx-tags](https://github.com/otovo/htmx-tags) (plain HTMX tag completion for HTML) and diverged into an independent, Django-focused toolchain: a dual-version (HTMX 2/4) offline catalog with diagnostics and quick fixes, and IntelliSense for Django 6.0's built-in `{% partialdef %}`/`{% partial %}` template partials.
