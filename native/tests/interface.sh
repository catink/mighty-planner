#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
temp=$(mktemp -d "$PWD/build/.ui.XXXXXXXX")
pid=
finish() {
 if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
 rm -r -- "$temp"
}
trap finish EXIT
ditto --norsrc --noextattr 'build/无敌计划大王.app' "$temp/product"
html="$temp/product/Contents/Resources/index.html"
node --input-type=module - "$html" <<'JS'
import fs from 'node:fs'
const path=process.argv[2]
fs.appendFileSync(path,'<script type="module">'+fs.readFileSync('native/tests/interface.js','utf-8')+'</script>')
JS
plutil -replace CFBundleIdentifier -string local.shixu.planner.uitest "$temp/product/Contents/Info.plist"
codesign --force --sign - --timestamp=none "$temp/product"
mv "$temp/product" "$temp/UITest.app"
for attempt in 1 2; do
 SHIXU_TEST_DIR="$temp/test" "$temp/UITest.app/Contents/MacOS/ShixuPlanner" &
 pid=$!
 file="$temp/test/plans.json"
 for ((n=0;n<110;n++)); do
   if [[ -f "$file" ]] && grep -Eq '"error":|保存并重启验证 · 通过' "$file"; then
    if [[ "$attempt" == 1 ]] || grep -Eq '"done":[1-9]' "$file"; then break; fi
   fi
   kill -0 "$pid" 2>/dev/null || break
   sleep 0.1
 done
 [[ -f "$file" ]] || exit 1
 cat "$file"
 echo
 grep -q '保存并重启验证 · 通过' "$file"
 grep -q '"time":"15:30"' "$file"
 if [[ "$attempt" == 2 ]]; then grep -Eq '"done":[1-9]' "$file"; fi
 kill "$pid";wait "$pid" 2>/dev/null || true;pid=
done
echo "PASS native planner UI saved, navigated, reopened, toggled and persisted"
