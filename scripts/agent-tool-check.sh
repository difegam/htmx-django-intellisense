#!/usr/bin/env bash
# Install the freshly packaged VSIX into a throwaway VS Code profile, open a fixture
# template, and send an agent-mode prompt that should call the Language Model Tool.
# Manual parts: Copilot sign-in (once), trusting the folder, and approving the tool call.
# Requires VS Code with `code chat` on PATH (override with CODE_BIN).
set -euo pipefail

repo="$(cd "$(dirname "$0")/.." && pwd)"
profile="${PROFILE:-htmx-tool-check}"
code_bin="${CODE_BIN:-code}"
workspace="$(mktemp -d "${TMPDIR:-/tmp}/htmx-tool-check.XXXXXX")"

cd "$repo"
npm run package --silent
vsix="htmx-django-intellisense-$(node -p "require('./package.json').version").vsix"

mkdir -p "$workspace/templates"
printf '<form hx-methd="post">\n  <div hx-get="/items"></div>\n</form>\n' >"$workspace/templates/check.html"

echo "Opening $workspace with profile '$profile' (creates the profile if needed)..."
"$code_bin" --profile "$profile" --new-window "$workspace" "$workspace/templates/check.html"
sleep 8

echo "Installing $vsix into '$profile'..."
"$code_bin" --profile "$profile" --install-extension "$vsix" --force
sleep 4

echo "Sending the agent-mode prompt..."
"$code_bin" chat --profile "$profile" --reuse-window --mode agent \
  "Use #htmxCheckActiveTemplate to check the active template and list each finding with its code and line."

cat <<EOF

Now in the VS Code window:
  1. Trust the folder if asked; sign in to Copilot if asked.
  2. If the tool is missing, run "Developer: Reload Window" and resend the prompt.
  3. Expect a confirmation titled "Check the active template?" -> Allow.
  4. Expect an 'unknown-attribute' finding for hx-methd on line 1.
Fixture workspace: $workspace
EOF
