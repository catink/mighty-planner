#!/bin/bash
# Run after npm run build. This only replaces a previously generated bundle.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p build
staging=$(mktemp -d "$PWD/build/.pack.XXXXXXXX")
trap 'rm -r -- "$staging"' EXIT
# Sign before adding the .app suffix. File Provider sometimes tags .app
# bundles under Documents with FinderInfo, which prevents strict signing.
bundle="$staging/product"
target="$PWD/build/无敌计划大王.app"
html="dist/index.html"
identifier=local.shixu.planner
options=(-O)
if [[ -n "${VITE_SHIXU_HOST:-}" ]]; then
  [[ "$VITE_SHIXU_HOST" =~ ^[a-z0-9-]+\.netlify\.app$ ]] || exit 1
  options+=(-D PERSONAL)
fi
if [[ "${1:-}" == --bridge-test ]]; then
  html=native/tests/bridge.html
  identifier=local.shixu.planner.test
  target="$PWD/build/BridgeTest.app"
  options=(-D BRIDGE_TEST)
fi
if [[ ! -f "$html" ]]; then echo "请先执行 npm run build" >&2; exit 1; fi
if [[ -e "$target" ]]; then
  existing=$(plutil -extract CFBundleIdentifier raw "$target/Contents/Info.plist" || true)
  if [[ "$existing" != "$identifier" ]]; then echo "输出路径已被其他文件占用，请检查 $target" >&2; exit 1; fi
fi
contents="$bundle/Contents"
mkdir -p "$contents/MacOS" "$contents/Resources"
cp -X THIRD_PARTY_NOTICES.txt "$contents/Resources/THIRD_PARTY_NOTICES.txt"
cp -X native/Info.plist "$contents/Info.plist"
plutil -replace CFBundleIdentifier -string "$identifier" "$contents/Info.plist"
if [[ -n "${VITE_SHIXU_HOST:-}" && "$identifier" == local.shixu.planner ]]; then
  plutil -insert ShixuHost -string "$VITE_SHIXU_HOST" "$contents/Info.plist"
  plutil -replace CFBundleShortVersionString -string "2.2.1" "$contents/Info.plist"
  plutil -replace CFBundleVersion -string "10" "$contents/Info.plist"
fi
if [[ "$identifier" == local.shixu.planner ]]; then
  node icon.mjs
fi
if [[ -f Icon.icns ]]; then
  cp -X Icon.icns "$contents/Resources/Icon.icns"
  plutil -insert CFBundleIconFile -string Icon.icns "$contents/Info.plist"
fi
node --input-type=module - "$html" "$contents/Resources/index.html" <<'JS'
import fs from "node:fs"
const [input, output] = process.argv.slice(2)
const html = fs.readFileSync(input, 'utf8')
if (!/<head>/i.test(html) || /<script\b[^>]*\ssrc=/i.test(html)) throw Error("Expected a single-file build")
const policy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data: blob:; base-uri 'none'; form-action 'none'">`
fs.writeFileSync(output, html.replace(/<meta\s+http-equiv="Content-Security-Policy"[^>]*>/ig, '').replace(/<head>/i, '<head>'+policy))
JS
swiftc -swift-version 6 -target "$(uname -m)-apple-macosx14.0" "${options[@]}" native/*.swift -o "$contents/MacOS/ShixuPlanner"
plutil -lint "$contents/Info.plist"
codesign --force --sign - --timestamp=none "$bundle"
codesign --verify --strict --verbose=1 "$bundle"
if [[ -e "$target" ]]; then mv "$target" "$staging/old.app"; fi
if ! mv "$bundle" "$target"; then
  if [[ -e "$staging/old.app" ]]; then mv "$staging/old.app" "$target"; fi
  exit 1
fi
codesign --verify --verbose=1 "$target"
echo "$target"
