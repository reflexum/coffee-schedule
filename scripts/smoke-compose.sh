#!/usr/bin/env bash
# Runs against a new, disposable database and dynamically allocated HTTP ports.
set -euo pipefail
cd "$(dirname "$0")/.."

compose=(docker compose --env-file /dev/null -f docker-compose.yml)
case "${1:-}" in
  "")      start=(--pull always) ;;
  --build) compose+=(-f docker-compose.build.yml); start=(--build) ;;
  *)       echo "Usage: $0 [--build]" >&2; exit 2 ;;
esac

export COMPOSE_PROJECT_NAME="coffee-smoke-$(openssl rand -hex 8)"
export WEB_PORT=0 API_PORT=0 WEB_BIND_ADDRESS=127.0.0.1
export POSTGRES_PASSWORD="$(openssl rand -hex 24)" JWT_SIGNING_KEY="$(openssl rand -hex 32)"
unset POSTGRES_CONNECTION_STRING CORS_ALLOWED_ORIGINS VITE_API_ORIGIN

error_file=$(mktemp)
cleanup() {
  if (( $? != 0 )); then "${compose[@]}" logs --tail 60 >&2; fi
  rm -f "$error_file"
  "${compose[@]}" down --volumes
}
trap cleanup EXIT

"${compose[@]}" up -d --wait --wait-timeout 120 "${start[@]}"
web="http://$("${compose[@]}" port frontend 8080)"
api="http://$("${compose[@]}" port backend 8080)"
curl -fsS "$web/" | grep -q 'id="root"'
test "$(curl -sS -o /dev/null -w '%{http_code}' "$web/health/ready")" = 404
test "$(curl -fsS "$api/health/ready")" = Healthy

login='{"email":"smoke@example.test","password":"isolated-smoke-account"}'
manager=$(jq -c '. + {fullName:"Smoke Test", phone:"+70000000001"}' <<<"$login")
# Check that the API returns ProblemDetails for an invalid login.
status=$(curl -sS --json "$login" -w '%{http_code}' -o "$error_file" "$api/api/v1/auth/login")
test "$status" = 401
jq -e '.status == 401' "$error_file" >/dev/null
curl -fsS --json "$manager" "$api/api/v1/auth/bootstrap" | jq -e '.position == "Manager"' >/dev/null

# Recreate all containers on the same volume, then authenticate again.
"${compose[@]}" down
"${compose[@]}" up -d --wait --wait-timeout 120 --no-build --pull never
api="http://$("${compose[@]}" port backend 8080)"
curl -fsS --json "$login" "$api/api/v1/auth/login" | jq -e '.accessToken | length > 0' >/dev/null
echo "OK: frontend, API, migrations and login after container recreation"
