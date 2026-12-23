//go:build windows

// Mighty Planner standalone Windows host. The executable owns the window and
// WebView2 profile. There is no HTTP listener, external browser or JS bridge.
package main

import (
	"bytes"
	_ "embed"
	"errors"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"syscall"
	"unsafe"

	webview "github.com/jchv/go-webview2"
	"github.com/jchv/go-webview2/webviewloader"
	"golang.org/x/sys/windows"
)

//go:embed index.html
var ui []byte

const title = "无敌计划大王（单机版）"

var user32 = windows.NewLazySystemDLL("user32.dll")

func message(text string) {
	windows.MessageBox(0, windows.StringToUTF16Ptr(text), windows.StringToUTF16Ptr(title), windows.MB_OK|windows.MB_ICONINFORMATION)
}
func previous() {
	caption := windows.StringToUTF16Ptr(title)
	hwnd, _, _ := user32.NewProc("FindWindowW").Call(0, uintptr(unsafe.Pointer(caption)))
	if hwnd == 0 {
		message("应用正在启动，请稍候。")
		return
	}
	user32.NewProc("ShowWindow").Call(hwnd, 9)
	user32.NewProc("SetForegroundWindow").Call(hwnd)
}
func writeUI(path string) error {
	if old, e := os.ReadFile(path); e == nil && bytes.Equal(old, ui) {
		return nil
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), "update-*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	_, err = tmp.Write(ui)
	closeErr := tmp.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(tmp.Name(), path)
}
func main() {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	handle, err := windows.CreateMutex(nil, false, windows.StringToUTF16Ptr("Local\\Catink.MightyPlanner.Offline"))
	if handle != 0 {
		defer windows.CloseHandle(handle)
	}
	if errors.Is(err, syscall.ERROR_ALREADY_EXISTS) {
		previous()
		return
	}
	if err != nil {
		message("无法初始化应用，请重新登录 Windows 后再试。")
		return
	}
	version, err := webviewloader.GetInstalledVersion()
	if err != nil || version == "" {
		message("需要 Microsoft Edge WebView2 运行时。请从微软官网下载 Evergreen Runtime，安装后重新打开。\nhttps://developer.microsoft.com/microsoft-edge/webview2/")
		return
	}
	base, err := os.UserCacheDir()
	if err != nil {
		message("无法定位当前用户的本地数据目录。")
		return
	}
	root := filepath.Join(base, "MightyPlanner")
	path := filepath.Join(root, "index.html")
	if os.MkdirAll(root, 0700) != nil || writeUI(path) != nil {
		message("无法准备应用界面，请检查本地应用数据目录的权限和可用空间。")
		return
	}
	metrics := user32.NewProc("GetSystemMetrics")
	width, _, _ := metrics.Call(0)
	height, _, _ := metrics.Call(1)
	view := webview.NewWithOptions(webview.WebViewOptions{
		DataPath: filepath.Join(root, "WebView2"), AutoFocus: true,
		WindowOptions: webview.WindowOptions{Title: title, IconId: 2, Width: min(1300, uint(width)*9/10), Height: min(880, uint(height)*87/100), Center: true},
	})
	if view == nil {
		message("无法创建应用窗口，请检查 WebView2 运行时。")
		return
	}
	defer view.Destroy()
	view.SetSize(760, 520, webview.HintMin)
	page := url.URL{Scheme: "file", Path: "/" + filepath.ToSlash(path)}
	view.Navigate(page.String())
	view.Run()
}
