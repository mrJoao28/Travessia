#!/bin/bash
set -euo pipefail

ROOT=${TRAVESSIA_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}
cd "$ROOT"

compose() {
  docker compose --project-directory "$ROOT" --env-file "$ROOT/.env.docker" "$@"
}

compose run --rm --no-deps -T --user node \
  -v "$ROOT/.env.docker:/run/travessia.env" \
  -v "$ROOT/scripts/sync-prod-smtp.mjs:/run/sync-prod-smtp.mjs:ro" \
  --entrypoint node api /run/sync-prod-smtp.mjs
