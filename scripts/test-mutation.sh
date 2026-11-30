#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
case "${1:-}" in
  backend)
    cd "$root/backend/tests/CoffeeSchedule.Tests"
    output="$root/backend/reports/mutation"
    json="$output/reports/mutation-report.json"
    html="$output/reports/mutation-report.html"
    source='Entities/Shift.cs'
    dotnet tool restore
    command=(dotnet stryker --config-file ../../stryker-config.json --output "$output")
    ;;
  frontend)
    cd "$root/frontend"
    json='reports/mutation/mutation.json'
    html='reports/mutation/index.html'
    source='src/features/shift-editor/model/shift-time.ts'
    command=(./node_modules/.bin/stryker run)
    ;;
  *)
    echo "Usage: $0 backend|frontend" >&2
    exit 2
    ;;
esac

# A successful run must produce fresh reports and prove an assertion caught a mutation.
rm -f "$json" "$html"
"${command[@]}"
test -s "$html"
if ! jq -e --arg source "$source" '
  any(.files | to_entries[] | select(.key | endswith($source)) | .value.mutants[];
    .status == "Killed" and (.killedBy | length) > 0)
' "$json" >/dev/null; then
  echo "No mutant in $source was killed by a test in this run." >&2
  exit 1
fi
