#!/usr/bin/env bash
# Prove the capture feature end to end (UI path + screenshot + a11y snapshot).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
cd "$ROOT"

HELPERS="$(cd "$(dirname "$0")" && pwd)"
EVIDENCE_DIR="$ROOT/docs/pr-artifacts/verify-capture"

"$HELPERS/launch.sh"
"$HELPERS/doctor.sh"

export TEST_BASE_URL="${TEST_BASE_URL:-http://localhost:3333}"
export TEST_ADMIN_PASSWORD="${TEST_ADMIN_PASSWORD:-test-admin-password}"
export YOINK_ACCEPTANCE_DRIVERS=playwright

echo "==> Running capture UI proof..."
pnpm --filter @yoink/acceptance-tests exec vitest run \
  src/use-cases/verify-capture-proof.test.ts

echo "==> Evidence check..."
ls -la "$EVIDENCE_DIR"
test -f "$EVIDENCE_DIR/desktop_inbox_with_note.png"
test -f "$EVIDENCE_DIR/desktop_inbox_with_note.aria.yml"
echo "PROVE_CAPTURE_OK"
echo "Evidence kept under docs/pr-artifacts/verify-capture/"
echo "Run helpers/cleanup.sh when finished driving (evidence survives)."
