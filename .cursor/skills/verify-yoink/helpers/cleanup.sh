#!/usr/bin/env bash
# Tear down the verify-yoink Docker SUT. Does not delete docs/pr-artifacts evidence.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
cd "$ROOT"

COMPOSE_FILE="docker-compose.test.yml"
echo "==> cleanup (verify-yoink) — keeping docs/pr-artifacts/"
docker compose -f "$COMPOSE_FILE" down --volumes --remove-orphans 2>/dev/null || true
echo "CLEANUP_OK"
