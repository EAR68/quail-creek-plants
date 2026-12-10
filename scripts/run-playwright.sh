#!/usr/bin/env bash
# Runs every Playwright map file in its own process with a wall-clock cap, so a
# stuck browser can't hold the run (vc51 QA: mapPan sat >10 min). mapPan runs in
# two groups: the quick pan/cluster checks and the slow framing passes.
# Usage: scripts/run-playwright.sh [log-dir]
set -u
cd "$(dirname "$0")/.."
LOG_DIR=${1:-/tmp/qcw-playwright}
mkdir -p "$LOG_DIR"
FRAMING='frames |keeps every plant'
status=0
run() {
  local name=$1 cap=$2 file=$3; shift 3
  local log="$LOG_DIR/$name.log"
  local started=$SECONDS
  timeout --kill-after=20 "$cap" npx vitest run "$file" "$@" >"$log" 2>&1
  local code=$?
  local line
  line=$(grep -E '^ +Tests ' "$log" | tail -1 | sed 's/^ *//')
  [ "$code" = 124 ] || [ "$code" = 137 ] && line="TIMED OUT after ${cap}s"
  printf '%-22s %-48s %4ss exit=%s\n' "$name" "${line:-no result}" "$((SECONDS - started))" "$code"
  [ "$code" = 0 ] || status=1
}
run addPlantPin      300  src/components/addPlantPin.real.playwright.test.ts
run centerGap        600  src/components/centerGap.playwright.test.ts
run fieldMoveLayout  300  src/components/fieldMoveLayout.playwright.test.ts
run pinGroupTap      400  src/components/pinGroupTap.playwright.test.ts
run tileStall        600  src/components/tileStall.playwright.test.ts
run vc55Recovery     600  src/components/vc55Recovery.playwright.test.ts
run vc56Paint        400  src/components/vc56Paint.playwright.test.ts
run vc56MovePanel    600  src/components/vc56MovePanel.playwright.test.ts
run mapRound15       400  src/components/mapRound15.playwright.test.ts
run mapRound16       600  src/components/mapRound16.playwright.test.ts
run mapPan-pans      600  src/components/mapPan.playwright.test.ts -t "^(?!.*(${FRAMING})).*$"
run mapPan-framing   1500 src/components/mapPan.playwright.test.ts -t "${FRAMING}"
exit $status
