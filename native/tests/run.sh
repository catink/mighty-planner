#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
mkdir -p build
temp=$(mktemp -d "$PWD/build/.tests.XXXXXXXX")
pid=
finish() {
  if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  rm -r -- "$temp"
}
trap finish EXIT
swiftc -swift-version 6 native/PlanStore.swift native/Reminders.swift native/tests/StoreChecks.swift -o "$temp/store"
"$temp/store"
swiftc -swift-version 6 native/CloudSession.swift native/tests/CloudChecks.swift -o "$temp/cloud"
"$temp/cloud"
bash native/build.sh --bridge-test
mv build/BridgeTest.app "$temp/BridgeTest.app"
file="$temp/data/plans.json"
for expected in 1 2; do
  SHIXU_TEST_DIR="$temp/data" "$temp/BridgeTest.app/Contents/MacOS/ShixuPlanner" &
  pid=$!
  for ((i=0;i<150;i++)); do
    if [[ -f "$file" ]] && grep -q '"status":"pass"' "$file" && grep -q "\"count\":$expected" "$file"; then break; fi
    kill -0 "$pid" 2>/dev/null || break
    sleep 0.1
  done
  [[ -f "$file" ]] && cat "$file"
  echo
  grep -q '"status":"pass"' "$file" && grep -q "\"count\":$expected" "$file" || exit 1
  kill "$pid"
  wait "$pid" 2>/dev/null || true
  pid=
done
echo "PASS: isolated WKWebView app launch, native bridge promises, date/time/datetime-local, notification isolation, persistence across launches"
