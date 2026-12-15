#!/usr/bin/env bash
# Launch the Yoink Docker SUT for verify-yoink (same stack as scripts/e2e-test.sh).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
cd "$ROOT"

COMPOSE_FILE="docker-compose.test.yml"
HEALTH_URL="http://localhost:3333/api/health"
MAX_RETRIES=45
RETRY_INTERVAL=2

export TEST_BASE_URL="${TEST_BASE_URL:-http://localhost:3333}"
export TEST_ADMIN_PASSWORD="${TEST_ADMIN_PASSWORD:-test-admin-password}"

if curl -sf "$HEALTH_URL" >/dev/null 2>&1; then
  echo "LAUNCH_OK (already healthy at $HEALTH_URL)"
  echo "TEST_BASE_URL=$TEST_BASE_URL"
  echo "TEST_ADMIN_PASSWORD=$TEST_ADMIN_PASSWORD"
  exit 0
fi

echo "==> Building / starting Docker SUT..."
if [ -n "${IMAGE:-}" ]; then
  docker compose -f "$COMPOSE_FILE" up -d
else
  docker compose -f "$COMPOSE_FILE" build
  docker compose -f "$COMPOSE_FILE" run --rm api node dist/migrate.js
  docker compose -f "$COMPOSE_FILE" up -d
fi

echo "==> Waiting for health..."
for i in $(seq 1 "$MAX_RETRIES"); do
  if curl -sf "$HEALTH_URL" >/dev/null 2>&1; then
    echo "LAUNCH_OK"
    curl -s "$HEALTH_URL" || true
    echo ""
    echo "TEST_BASE_URL=$TEST_BASE_URL"
    echo "TEST_ADMIN_PASSWORD=$TEST_ADMIN_PASSWORD"
    exit 0
  fi
  echo "    Attempt $i/$MAX_RETRIES..."
  sleep "$RETRY_INTERVAL"
done

echo "LAUNCH_FAILED: health check did not pass" >&2
docker compose -f "$COMPOSE_FILE" logs >&2 || true
exit 1
