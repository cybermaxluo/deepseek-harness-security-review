#!/usr/bin/env bash
# Run the dynamic harnesses for paths 3-5 against the d87fa15e source tree.
# Paths 1 and 2 use the standalone PoCs in this directory and an isolated DSH_HOME.
set -euo pipefail

repo="$(cd "$(dirname "$0")/../../deepseek-harness" && pwd)"
cd "$repo"

pnpm exec vitest run packages/boot/plugin-manager/tests/tools.spec.ts \
  -t "rejects never policy without prompting and keeps full-access calls prompt-free" \
  --reporter=verbose
pnpm exec vitest run packages/sandbox/sandbox/tests/escalation.spec.ts \
  -t "repeating danger-full-access succeeds without asking for approval" \
  --reporter=verbose
pnpm exec vitest run packages/experimental/auto-review/tests/auto-review.spec.ts \
  -t "migrates live Auto Sessions when the integration restarts under an active root" \
  --reporter=verbose
pnpm exec vitest run packages/computer-use/cua/tests/application-access.spec.ts \
  -t "keeps active sessions running after revoke|keeps handles active across revoke" \
  --reporter=verbose
pnpm exec vitest run packages/computer-use/cua-macos/tests/provider-lifecycle.spec.ts \
  -t "reports the key or text of a keyboard operation" \
  --reporter=verbose
