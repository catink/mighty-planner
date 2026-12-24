#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p build
temp=$(mktemp -d "$PWD/build/desktop.XXXXXXXX")
bundle="$temp/Mighty"
root="$bundle/Contents"
mkdir -p "$root/MacOS" "$root/Resources"
cp -X native/Info.plist "$root/Info.plist"
for key in CFBundleName CFBundleDisplayName; do
  plutil -replace "$key" -string '无敌计划大王（单机版）' "$root/Info.plist"
done
plutil -replace CFBundleIdentifier -string 'io.github.catink.mightyplanner.offline' "$root/Info.plist"
plutil -replace CFBundleShortVersionString -string "2.2.1" "$root/Info.plist"
plutil -replace CFBundleVersion -string '11' "$root/Info.plist"
plutil -insert CFBundleIconFile -string Icon.icns "$root/Info.plist"
cp -X Icon.icns LICENSE THIRD_PARTY_NOTICES.txt "$root/Resources/"
node --input-type=module - "$root/Resources/index.html" <<'JS'
import fs from 'node:fs'
const html = fs.readFileSync('dist/index.html','utf8')
if(!html.includes('单机版自动保留') || /<script\b[^>]*\ssrc=/i.test(html))throw Error('Use desktop/build.mjs first')
const policy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data: blob:; base-uri 'none'; form-action 'none'">`
fs.writeFileSync(process.argv[2],html.replace(/<meta\s+http-equiv="Content-Security-Policy"[^>]*>/ig,'').replace(/<head>/i,'<head>'+policy))
JS
if [[ "${REUSE_LOCAL_SLICES:-}" != 1 ]];then
 for cpu in arm64 x86_64;do
   swiftc -swift-version 6 -target "$cpu-apple-macosx14.0" -O native/*.swift -o "build/$cpu"
 done
fi
lipo -create build/arm64 build/x86_64 -output "$root/MacOS/ShixuPlanner"
lipo -archs "$root/MacOS/ShixuPlanner" | grep -E "arm64.*x86_64|x86_64.*arm64"
codesign --force --sign - --timestamp=none "$bundle"
target='build/无敌计划大王（单机版）.app'
test ! -e "$target"
mv "$bundle" "$target"
rmdir "$temp"
codesign --verify --deep --strict --verbose=2 "$target"
