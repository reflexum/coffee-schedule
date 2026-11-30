#!/usr/bin/env bash
# Runs against a new, disposable database and a dynamically allocated HTTP port.
set -euo pipefail
cd "$(dirname "$0")/.."

compose=(docker compose --env-file /dev/null -f docker-compose.yml)
case "${1:-}" in
  "")      start=(--pull always) ;;
  --build) compose+=(-f docker-compose.build.yml); start=(--build) ;;
  *)       echo "Usage: $0 [--build]" >&2; exit 2 ;;
esac

export COMPOSE_PROJECT_NAME="coffee-smoke-$(openssl rand -hex 8)"
export WEB_PORT=0 WEB_BIND_ADDRESS=127.0.0.1
export POSTGRES_PASSWORD="$(openssl rand -hex 24)" JWT_SIGNING_KEY="$(openssl rand -hex 32)"
unset POSTGRES_CONNECTION_STRING API_UPSTREAM

error_file=$(mktemp)
cleanup() {
  if (( $? != 0 )); then "${compose[@]}" logs --tail 60 >&2; fi
  rm -f "$error_file"
  "${compose[@]}" down --volumes
}
trap cleanup EXIT

"${compose[@]}" up -d --wait --wait-timeout 120 "${start[@]}"
web="http://$("${compose[@]}" port frontend 8080)"
curl -fsS "$web/planner" | grep -q 'id="root"'
test "$(curl -fsS "$web/health/ready")" = Healthy

login='{"email":"smoke@example.test","password":"isolated-smoke-account"}'
manager=$(jq -c '. + {fullName:"Smoke Test", phone:"+70000000001"}' <<<"$login")
# Check that nginx passes through the API error, including its response body.
status=$(curl -sS --json "$login" -w '%{http_code}' -o "$error_file" "$web/api/v1/auth/login")
test "$status" = 401
jq -e '.status == 401' "$error_file" >/dev/null
curl -fsS --json "$manager" "$web/api/v1/auth/bootstrap" | jq -e '.position == "Manager"' >/dev/null

# Recreate all containers on the same volume, then authenticate through nginx.
"${compose[@]}" down
"${compose[@]}" up -d --wait --wait-timeout 120 --no-build --pull never
web="http://$("${compose[@]}" port frontend 8080)"
curl -fsS --json "$login" "$web/api/v1/auth/login" | jq -e '.accessToken | length > 0' >/dev/null
echo "OK: frontend, API, migrations and login after container recreation"
