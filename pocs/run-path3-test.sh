#!/usr/bin/env bash
# Path 3: real plugin_manager tool and approval stack; PluginManager calls are spies.
set -euo pipefail
cd "$(dirname "$0")/../../deepseek-harness"
pnpm exec vitest run packages/boot/plugin-manager/tests/tools.spec.ts \
  -t "rejects never policy without prompting and keeps full-access calls prompt-free" \
  --reporter=verbose 2>/dev/null | grep -E 'RUN |rejects never policy without prompting|Test Files|Tests '
pnpm exec vitest run packages/sandbox/sandbox/tests/escalation.spec.ts \
  -t "repeating danger-full-access succeeds without asking for approval" \
  --reporter=verbose 2>/dev/null | grep -E 'RUN |repeating danger-full-access succeeds|Test Files|Tests '
