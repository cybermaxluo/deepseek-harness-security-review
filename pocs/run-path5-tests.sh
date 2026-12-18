#!/usr/bin/env bash
# Path 5: real ApplicationAccess and macOS CUA provider lifecycle; native requests are mocked.
set -euo pipefail
cd "$(dirname "$0")/../../deepseek-harness"
pnpm exec vitest run packages/computer-use/cua/tests/application-access.spec.ts \
  -t "keeps active sessions running after revoke|keeps handles active across revoke" \
  --reporter=verbose 2>/dev/null | grep -E 'RUN |keeps active sessions running|keeps handles active across revoke|Test Files|Tests '
pnpm exec vitest run packages/computer-use/cua-macos/tests/provider-lifecycle.spec.ts \
  -t "reports the key or text of a keyboard operation" \
  --reporter=verbose 2>/dev/null | grep -E 'RUN |reports the key or text|Test Files|Tests '
