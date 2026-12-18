#!/usr/bin/env bash
# Path 4: real auto-review integration; reviewer LLM is the test adapter.
set -euo pipefail
cd "$(dirname "$0")/../../deepseek-harness"
pnpm exec vitest run packages/experimental/auto-review/tests/auto-review.spec.ts \
  -t "migrates live Auto Sessions when the integration restarts under an active root" \
  --reporter=verbose 2>/dev/null | grep -E 'RUN |migrates live Auto Sessions|Test Files|Tests '
