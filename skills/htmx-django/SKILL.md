---
name: htmx-django
description: Use when building, debugging, reviewing, or migrating Django pages and templates that use HTMX, including partial responses, HTMX request behavior, or the htmx-django static checker.
---

# Django and HTMX

Use the application's installed versions and existing conventions to build the complete request-to-response behavior. A static template check is one part of validation; it does not prove that Django renders the response or that the browser swaps it correctly.

## Workflow

1. **Inspect the project.** Find the Django and HTMX versions from its environment, dependency files, or loaded static assets. Identify the configured template backend, any partial-template library, and any `django-htmx` integration. Read local instructions and nearby views, templates, forms, and tests. Use the official documentation for the installed versions; do not infer an application's version from this skill or from the checker's catalog.
1. **Trace the interaction.** Follow the triggering element or form through its URL and view to the response template, then to the target and swap behavior. Decide what ordinary navigation and HTMX requests should each receive. Use the request headers documented for the installed HTMX version; use `request.htmx` only when the project has the matching `django-htmx` integration installed and configured.
1. **Implement within the project's boundaries.** Keep input validation, authentication, authorization, and business rules in Django's server-side layers. Reuse the project's template and form patterns. Select a partial-rendering approach supported by both the installed Django version and configured template backend.
1. **Preserve HTTP and security behavior.** Keep unsafe requests protected by Django CSRF middleware and include the token in internal POST forms. Apply the same authentication and authorization checks to full-page and partial responses. Treat HTMX request headers as representation hints, never as proof of identity or authorization. If a response varies by request headers and can be cached, vary it on the relevant version-specific header.
1. **Test both sides of the contract.** Follow the project's test conventions. For response selection, test ordinary and HTMX requests, status and content, relevant form errors, and access control. Exercise CSRF checks for unsafe requests when appropriate. Render the template through Django; a clean static check is not a render test.
1. **Run the static checker on changed templates.** Use the exact HTMX mode when known; use `compatible` for mixed or unknown versions. Check saved files by path and unsaved buffers by passing their complete contents on stdin. Read each diagnostic, fix applicable findings, then rerun the same check and relevant Django tests.

```sh
htmx-django check path/to/template.html --htmx-version 2 --json
cat path/to/template.html | htmx-django check --stdin --language django-html --htmx-version compatible --json
htmx-django catalog hx-get --htmx-version 2 --json
```

For request-header and template-version details, checker limits and results, and Skills CLI installation commands, read [workflow reference](references/workflow.md).
