#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
node icon.mjs
cp ../dist/index.html app/index.html
cd app
go mod download
go mod verify
go run github.com/akavel/rsrc@v0.10.2 -arch amd64 -manifest app.manifest -ico ../planner.ico -o app_windows_amd64.syso
export GOOS=windows GOARCH=amd64 CGO_ENABLED=0
go vet ./...
go build -trimpath -buildvcs=false -ldflags="-H=windowsgui -s -w" -o ../MightyPlanner.exe .
{
 echo "Go standard library";cat "$(go env GOROOT)/LICENSE"*
 for mod in github.com/jchv/go-webview2 github.com/jchv/go-winloader golang.org/x/sys;do
   echo;go list -m "$mod";cat "$(go list -m -f '{{.Dir}}' "$mod")/LICENSE"*
 done
 echo;echo "Microsoft WebView2 Loader"
 cat "$(go list -m -f '{{.Dir}}' github.com/jchv/go-webview2)/webviewloader/sdk/LICENSE.txt"
} >../RUNTIME-NOTICES.txt
cd ..
makensis -INPUTCHARSET UTF8 installer.nsi
