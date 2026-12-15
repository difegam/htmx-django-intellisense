# Django, HTMX, and CLI workflow reference

## Version and template boundaries

- Read the application's installed Django version, dependency lock, template backend, and existing partial-template setup before choosing template syntax. Django's built-in `{% partialdef %}` and `{% partial %}` tags are available from Django 6.0. Older projects may use `django-template-partials`; verify that package is installed and configured, and use its documentation for the installed version. Do not copy partial syntax from a newer Django project without checking compatibility.
- Identify the actual HTMX runtime version from the project's dependency or static asset. Use the `htmx-django` checker's matching `--htmx-version` (`2` or `4`) when known; use `compatible` when the project intentionally mixes versions or its version is unknown. The bundled catalog is offline and pinned to the versions reported by `htmx-django catalog` or `check` output; a passing check does not prove that the app's runtime version matches those pins or is current upstream.
- HTMX 2 uses the `HX-Request` request header to identify an HTMX request. HTMX 4 also sends `HX-Request-Type: full|partial` to distinguish a body-level request from a targeted partial request. Check the installed version's official reference before using request headers; do not treat them as a security boundary. If the response changes based on a header, configure `Vary` for that header so caches do not reuse the wrong representation.

## Django and HTMX behavior

For a feature that updates part of a page, trace the whole contract: the element or form and its request method, URL, trigger, target, and swap; the Django URL and view; the data validation and access checks; and the HTML returned for HTMX and ordinary navigation. Preserve the project's established full-page/partial response pattern. When an endpoint can serve both representations, test both with Django's test client and verify the resulting status and HTML.

For unsafe form requests, keep Django CSRF middleware enabled and include `{% csrf_token %}` in internal POST forms. Apply the same authentication and object-level authorization before rendering either a full page or a fragment. A header such as `HX-Request` can select a representation; it must not bypass validation, CSRF, authentication, or authorization.

Use the Django documentation matching the installed version for template syntax, view behavior, CSRF, and testing. Use HTMX 2 or HTMX 4 documentation matching the actual client for request attributes, headers, response HTML, and swapping behavior. If the project uses the `django-htmx` package or another helper, check its installed version and documentation before relying on helper properties or middleware.

For `django-template-partials`, the common template shape is:

```django
{% load partials %}

{% partialdef results %}
<table>
  <thead><tr><th scope="col">Name</th></tr></thead>
  <tbody>
    {% for row in rows %}
      <tr><td>{{ row.name }}</td></tr>
    {% empty %}
      <tr><td>No results.</td></tr>
    {% endfor %}
  </tbody>
</table>
{% endpartialdef %}
```

Render the named fragment with a template name such as `search.html#results` only when the installed package and template backend support that loader convention. The package can also be configured as a template builtin; inspect local settings before adding `{% load partials %}`. Django 6.0+ provides its own `partialdef` and `partial` tags, so use the documentation matching that framework version and check the package's migration guidance before mixing both implementations.

## Install this skill with Skills CLI

From a repository checkout, install the skill with the [Skills CLI](https://github.com/vercel-labs/skills):

```sh
npx skills add ./skills --skill htmx-django
```

After this repository's skill is available on its public default branch, users can install it by repository:

```sh
npx skills add difegam/htmx-django-intellisense --skill htmx-django
```

The Skills CLI discovers `skills/<name>/SKILL.md` directories and installs the selected skill for the chosen agent. This operation installs instructions, not the `htmx-django` executable; install the CLI separately using the package instructions. The skill is plain Markdown with no bundled scripts or install-time side effects.

## Official references

- [Agent Skills specification](https://agentskills.io/specification) and [Skills CLI skill authoring and discovery](https://github.com/vercel-labs/skills/blob/main/docs/creating-skills.md).
- [Django template language](https://docs.djangoproject.com/en/6.0/ref/templates/language/) and [Django CSRF protection](https://docs.djangoproject.com/en/6.0/howto/csrf/). Use the documentation version matching the installed Django release.
- [Django 6.0 release notes](https://docs.djangoproject.com/en/6.0/releases/6.0/) for the built-in template partial introduction; [django-template-partials](https://github.com/carltongibson/django-template-partials) for its versioned package behavior.
- [HTMX 2 documentation](https://htmx.org/docs/) and [HTMX 4 documentation](https://four.htmx.org/docs/), including the [HTMX 4 request type header](https://four.htmx.org/reference/headers/HX-Request-Type/).

## Commands

```sh
htmx-django check [file] [--stdin] [--root directory] [--language html|django-html]
[--htmx-version compatible|2|4] [--fail-on warning|hint] [--json]
htmx-django catalog <attribute-or-modifier> [--htmx-version compatible|2|4] [--json]
htmx-django --help
```

`check` needs exactly one file path or `--stdin`; it never reads standard input implicitly. `--stdin` also requires `--language html` or `--language django-html`, while file checks default to `django-html`. A file path and `--stdin` cannot be combined. `--root` changes the allowed root for file reads; the default is the current working directory. File paths and their symlink targets must remain inside that root. Only regular files are accepted.

## Result handling

- Exit `0`: no findings at or above the `--fail-on` severity, or a successful catalog lookup.
- Exit `1`: check found a warning, or a hint when `--fail-on hint` is selected.
- Exit `2`: invalid arguments, inaccessible input, missing catalog entries, or another operation error.
- Exit `130` or `143`: interrupted by SIGINT or SIGTERM.
- `--help` and `--version` print human-readable output and return `0`.

JSON mode writes one newline-terminated object to stdout without a banner or ANSI color, for failures too. Human mode writes results to stdout and `Error [CODE]: message` failures to stderr, and ends a check with a findings summary. `schemaVersion` is `1`. A check result includes `operation: "check"`, `ok`, `mode`, catalog source versions, source identity, and diagnostics. Diagnostic ranges use zero-based lines and UTF-16 code-unit columns; the end is exclusive. Human output uses one-based line and column numbers. `--json` is parsed as an option only before the `--` delimiter and is never inferred from a filename or template contents.

Failures use `ok: false` and an `error` with a stable `code` and safe `message`; they do not include stack traces. Check results include all warnings and hints regardless of `--fail-on`, which affects only the process exit code.

## Input and output limits

File and stdin input are limited to 2 MiB of UTF-8 bytes. Invalid UTF-8 is rejected. Serialized or rendered output is limited to 4 MiB; oversized output produces an `OUTPUT_TOO_LARGE` failure result. Empty input is allowed.

Input is read from disk at invocation time. It does not include unsaved editor buffers unless those exact bytes are passed through stdin. The CLI works offline, performs no template edits, and does not execute project configuration or shell commands. Like ordinary filesystem tools, it does not guarantee a consistent read if another process concurrently rewrites a file.

## Install and skill setup

The standalone package supports Node.js `>=22.12.0` and ships the catalog with the executable. Install from a package tarball or invoke the bundled executable directly. To expose this guidance to an agent, copy the `skills/htmx-django/` directory into the agent client's skills directory. The CLI does not modify agent configuration or install skills implicitly.
