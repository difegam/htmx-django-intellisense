# HTMX Django CLI

Offline HTMX 2/4 catalog lookup and static HTML/Django template diagnostics, packaged separately from the VS Code extension.

## Build and install locally

From the repository root, run `npm run build:cli`, then create and install a local tarball:

```sh
npm pack ./packages/cli
npm install --global ./htmx-django-cli-0.3.0.tgz
htmx-django --help
```

The package requires Node.js 22.12 or newer. It includes the catalog and bundled runtime; it has no Python, VS Code, network, or install-time build dependency. The package name is reserved for local packaging pending publication and naming review.

## Install the Django + HTMX agent skill

The portable `htmx-django` skill is a separate install from the CLI executable. From a repository checkout, use the [Skills CLI](https://github.com/vercel-labs/skills):

```sh
npx skills add ./skills --skill htmx-django
```

Once this repository's skill is available on its public default branch, install it with:

```sh
npx skills add difegam/htmx-django-intellisense --skill htmx-django
```

The skill guides Django/HTMX implementation and use of the checker. It does not install the CLI binary or modify the project's runtime dependencies.

For all options, JSON schema, and exit codes, see the bundled [agent skill](skills/htmx-django/SKILL.md).
