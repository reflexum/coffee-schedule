#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if (( $# > 0 )) && [[ $# != 1 || $1 != --with-deps ]]; then
  echo 'Usage: e2e/run.sh [--with-deps]' >&2
  exit 2
fi

# Isolate concurrent runs in different worktrees, including the built image tags.
run_id=$(openssl rand -hex 8)
export COMPOSE_PROJECT_NAME="coffee-e2e-$run_id" IMAGE_TAG="e2e-$run_id"
export WEB_PORT=0 API_PORT=0 WEB_BIND_ADDRESS=127.0.0.1
export POSTGRES_PASSWORD="$(openssl rand -hex 24)" JWT_SIGNING_KEY="$(openssl rand -hex 32)"
unset POSTGRES_CONNECTION_STRING CORS_ALLOWED_ORIGINS
export COFFEE_E2E_ARTIFACTS="$PWD/e2e/artifacts/$run_id"
compose=(docker compose --env-file /dev/null -f docker-compose.yml -f docker-compose.build.yml)

cleanup() {
  result=$?
  trap - EXIT INT TERM
  if ((result != 0)); then
    mkdir -p "$COFFEE_E2E_ARTIFACTS"
    # Only container state and nginx response codes go into service diagnostics.
    # Raw logs can contain credentials, request bodies or database connection strings.
    "${compose[@]}" ps -a --format 'table {{.Service}}\t{{.State}}\t{{.Health}}' > "$COFFEE_E2E_ARTIFACTS/services.txt" || true
    "${compose[@]}" logs --no-log-prefix --no-color --tail=150 frontend 2>/dev/null |
      awk -F'"' '$2 ~ /^(GET|HEAD|POST|PATCH|PUT|DELETE) \/[[:alnum:]/?_.%&=:+-]+ HTTP\// {
        split($2, request, " "); split(request[2], url, "?"); sub(/^ +/, "", $3); split($3, result, " ");
        if (result[1] ~ /^[0-9][0-9][0-9]$/) print request[1], url[1], result[1]
      }' > "$COFFEE_E2E_ARTIFACTS/nginx.txt" || true
    echo "Диагностика: $COFFEE_E2E_ARTIFACTS" >&2
  fi
  "${compose[@]}" down --volumes --remove-orphans || result=1
  for image in coffee-schedule-frontend coffee-schedule-backend; do
    if docker image inspect "$image:$IMAGE_TAG" >/dev/null 2>&1; then docker image rm "$image:$IMAGE_TAG" >/dev/null || result=1; fi
  done
  exit "$result"
}

(cd e2e && npm ci && npx playwright install "$@" chromium && npm run test:steps)
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
"${compose[@]}" up --build -d --wait --wait-timeout 180 backend
export COFFEE_E2E_API_ORIGIN="http://$("${compose[@]}" port backend 8080)"
VITE_API_ORIGIN="$COFFEE_E2E_API_ORIGIN" "${compose[@]}" up --build -d --no-deps --wait --wait-timeout 180 frontend
COFFEE_E2E_ORIGIN="http://$("${compose[@]}" port frontend 8080)"
export COFFEE_E2E_ORIGIN
(cd e2e && npm test)
