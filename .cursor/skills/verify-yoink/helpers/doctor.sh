#!/usr/bin/env bash
# Read-only: is this Yoink instance worth driving?
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
cd "$ROOT"

COMPOSE_FILE="docker-compose.test.yml"
HEALTH_URL="${TEST_BASE_URL:-http://localhost:3333}/api/health"
BASE="${TEST_BASE_URL:-http://localhost:3333}"
ADMIN="${TEST_ADMIN_PASSWORD:-test-admin-password}"
ok=1

echo "==> doctor (verify-yoink)"

if ! docker compose -f "$COMPOSE_FILE" ps --status running 2>/dev/null | grep -q api; then
  echo "STALE: compose api container not running"
  ok=0
else
  echo "OK: compose api running"
fi

if ! curl -sf "$HEALTH_URL" >/dev/null 2>&1; then
  echo "STALE: $HEALTH_URL not healthy"
  ok=0
else
  echo "OK: health $HEALTH_URL"
  curl -s "$HEALTH_URL" || true
  echo ""
fi

if [ "$BASE" != "http://localhost:3333" ] && [ "$BASE" != "http://127.0.0.1:3333" ]; then
  echo "WARN: TEST_BASE_URL=$BASE (expected localhost:3333 for local compose)"
fi

if [ "$ADMIN" != "test-admin-password" ]; then
  echo "WARN: TEST_ADMIN_PASSWORD does not match docker-compose.test.yml default"
fi

if [ "$ok" -ne 1 ]; then
  echo "DOCTOR_FAILED"
  exit 1
fi

echo "DOCTOR_OK"
exit 0
