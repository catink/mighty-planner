import AppKit
import WebKit
import UserNotifications
import UniformTypeIdentifiers

@main
@MainActor
final class PlannerApp: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate,
                        WKScriptMessageHandlerWithReply, UNUserNotificationCenterDelegate {
    private static let appName = "无敌计划大王"
    private let testDirectory = ProcessInfo.processInfo.environment["SHIXU_TEST_DIR"]
    private lazy var store: PlanStore = {
        let root: URL
        if let testDirectory {
            root = URL(fileURLWithPath: testDirectory, isDirectory: true)
        } else {
            root = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
                .appendingPathComponent("PlannerKitData/" + (Bundle.main.object(forInfoDictionaryKey: "ShixuHost") as? String ?? "offline"), isDirectory: true)
        }
        return PlanStore(folder: root)
    }()
    private let storageQueue = DispatchQueue(label: "ShixuPlanner.storage", qos: .userInitiated)
    #if PERSONAL
    private lazy var cloud = PersonalSession()
    #else
    private lazy var cloud = CloudSession()
    #endif
    private var remindersTask: Task<Void, Never>?
    private var window: NSWindow!
    private var web: WKWebView!
    private var index: URL!
    private var retry = false

    static func main() {
        let app = NSApplication.shared
        let delegate = PlannerApp()
        app.delegate = delegate
        #if BRIDGE_TEST
        precondition(delegate.testDirectory != nil)
        app.setActivationPolicy(.prohibited)
        #else
        app.setActivationPolicy(.regular)
        #endif
        withExtendedLifetime(delegate) { app.run() }
    }

    func applicationWillFinishLaunching(_ notification: Notification) {
        if testDirectory == nil { UNUserNotificationCenter.current().delegate = self }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        installMenus()
        let screen = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let size = NSSize(width: min(1340, screen.width - 36), height: min(870, screen.height - 72))
        window = NSWindow(contentRect: NSRect(origin: .zero, size: size),
                          styleMask: [.titled, .closable, .resizable, .miniaturizable],
                          backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        window.title = Self.appName
        window.tabbingMode = .disallowed
        window.contentMinSize = NSSize(width: min(1000, size.width), height: min(680, size.height))
        window.center()
        if testDirectory == nil { window.setFrameAutosaveName("ShixuPlanner.Main") }
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "native")
        web = WKWebView(frame: NSRect(origin: .zero, size: size), configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsLinkPreview = false
        window.contentView = web
        window.makeFirstResponder(web)
        #if !BRIDGE_TEST
        showWindow()
        #endif
        guard let file = Bundle.main.url(forResource: "index", withExtension: "html") else {
            reportFailure("应用文件不完整，请重新打包。")
            return
        }
        index = file
        web.loadFileURL(file, allowingReadAccessTo: file)
    }

    func applicationWillTerminate(_ notification: Notification) {
        storageQueue.sync {} // Drain accepted writes before exiting.
    }

    @objc private func showWindow() {
        window?.deminiaturize(nil)
        window?.makeKeyAndOrderFront(nil)
        NSApp.activate()
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
        showWindow()
        return true
    }

    private func installMenus() {
        let main = NSMenu()
        func menu(_ title: String) -> NSMenu {
            let item = NSMenuItem()
            main.addItem(item)
            let sub = NSMenu(title: title)
            item.submenu = sub
            return sub
        }
        let app = menu(Self.appName)
        app.addItem(withTitle: "关于无敌计划大王", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        app.addItem(.separator())
        app.addItem(withTitle: "隐藏无敌计划大王", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        app.addItem(withTitle: "隐藏其他", action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h").keyEquivalentModifierMask = [.command, .option]
        app.addItem(withTitle: "全部显示", action: #selector(NSApplication.unhideAllApplications(_:)), keyEquivalent: "")
        app.addItem(.separator())
        app.addItem(withTitle: "退出无敌计划大王", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let edit = menu("编辑")
        edit.addItem(withTitle: "撤销", action: Selector(("undo:")), keyEquivalent: "z")
        edit.addItem(withTitle: "重做", action: Selector(("redo:")), keyEquivalent: "Z")
        edit.addItem(.separator())
        edit.addItem(withTitle: "剪切", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        edit.addItem(withTitle: "复制", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        edit.addItem(withTitle: "粘贴", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        edit.addItem(withTitle: "全选", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        let win = menu("窗口")
        win.addItem(withTitle: "显示计划", action: #selector(showWindow), keyEquivalent: "0").target = self
        win.addItem(withTitle: "最小化", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        win.addItem(withTitle: "缩放", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        win.addItem(withTitle: "切换全屏", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f").keyEquivalentModifierMask = [.command, .control]
        win.addItem(withTitle: "关闭窗口", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        NSApp.windowsMenu = win
        NSApp.mainMenu = main
    }

    private func isLocal(_ url: URL?) -> Bool {
        guard let url, url.isFileURL, let index else { return false }
        return url.standardizedFileURL.path == index.standardizedFileURL.path
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.targetFrame?.isMainFrame == true && isLocal(action.request.url) ? .allow : .cancel)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        guard !retry else { reportFailure("界面已停止响应，请重新打开无敌计划大王。"); return }
        retry = true
        webView.loadFileURL(index, allowingReadAccessTo: index)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { reportFailure(error.localizedDescription) }
    }

    private func reportFailure(_ reason: String) {
        #if BRIDGE_TEST
        print(reason)
        exit(1)
        #else
        let alert = NSAlert()
        alert.messageText = "无法打开无敌计划大王"
        alert.informativeText = reason
        alert.runModal()
        NSApp.terminate(nil)
        #endif
    }

    typealias Reply = @MainActor @Sendable (Any?, String?) -> Void

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler reply: @escaping Reply) {
        guard message.frameInfo.isMainFrame, isLocal(message.frameInfo.request.url),
              let body = message.body as? [String: Any], let action = body["action"] as? String else {
            reply(nil, "无效的请求。")
            return
        }
        let payload = body["payload"]
        do {
            switch action {
            #if PERSONAL
            case "copyInvite":
                guard let text = payload as? String, let site = PersonalSession.home,
                      let code = text.components(separatedBy: "#join=").last,
                      code.range(of: #"\A[A-Z2-9]{20}\z"#, options: .regularExpression) != nil,
                      (text == code || text == site.absoluteString + "#join=" + code) else {
                    throw PlannerError("邀请格式不正确。")
                }
                NSPasteboard.general.clearContents()
                guard NSPasteboard.general.setString(text, forType: .string) else { throw PlannerError("未能复制邀请。") }
                reply("ok",nil)
            #endif
            case "load", "save", "cloudStateGet", "cloudStateSet":
                let disk = store
                let text = payload as? String
                storageQueue.async {
                    do {
                        let result: String
                        if action == "load" { result = try disk.load() }
                        else if action == "cloudStateGet" { result = try disk.loadSyncState() }
                        else if let text {
                            if action == "cloudStateSet" { try disk.saveSyncState(text) }
                            else { try disk.save(text) }
                            result = "ok"
                        }
                        else { throw PlannerError("计划数据格式有误。") }
                        DispatchQueue.main.async { reply(result, nil) }
                    } catch {
                        DispatchQueue.main.async { reply(nil, error.localizedDescription) }
                    }
                }
            case "cloudLogin", "cloudCheck", "cloudFetch", "cloudDisconnect", "cloudOpen", "cloudPair", "cloudRevoke":
                guard testDirectory == nil else {
                    if action == "cloudDisconnect" { reply("ok", nil) }
                    else { reply(nil, "OFFLINE") }
                    return
                }
                switch action {
                case "cloudLogin", "cloudCheck":
                    cloud.connect(show: action == "cloudLogin", reply: reply)
                case "cloudFetch":
                    guard let body = payload as? String,
                          (try? JSONSerialization.jsonObject(with: Data(body.utf8))) is [String: Any]
                    else { throw PlannerError("同步请求格式不正确。") }
                    cloud.fetch(body, reply: reply)
                case "cloudDisconnect":
                    cloud.disconnect(reply)
                #if PERSONAL
                case "cloudPair":
                    cloud.pair(reply)
                case "cloudRevoke":
                    cloud.revoke(reply)
                #endif
                case "cloudOpen":
                    #if PERSONAL
                    guard let site = PersonalSession.home else { throw PlannerError("云端地址配置无效。") }
                    #else
                    let site = CloudSession.home
                    #endif
                    guard NSWorkspace.shared.open(site) else {
                        throw PlannerError("未能打开无敌计划大王网页版。")
                    }
                    reply("ok", nil)
                default:
                    throw PlannerError("当前版本无法进行设备配对。")
                }
            case "reminders":
                let list = try Reminder.upcoming(payload ?? NSNull())
                guard testDirectory == nil else { reply(list.isEmpty ? "ok" : "denied", nil); return }
                let previous = remindersTask
                remindersTask = Task {
                    await previous?.value
                    do { reply(try await Reminder.sync(list), nil) }
                    catch { reply(nil, error.localizedDescription) }
                }
            case "export":
                guard let file = payload as? [String: String], let name = file["name"],
                      let text = file["text"] else { throw PlannerError("导出内容格式有误。") }
                export(name: name, bytes: Data(text.utf8), reply: reply)
            case "exportMovie":
                guard let file = payload as? [String: String], let name = file["name"],
                      ["mp4", "webm"].contains((name as NSString).pathExtension),
                      let raw = file["raw"], raw.utf8.count < 48_000_000,
                      let bytes = Data(base64Encoded: raw), !bytes.isEmpty else {
                    throw PlannerError("视频格式或大小不受支持。")
                }
                export(name: name, bytes: bytes, reply: reply)
            case "import":
                let panel = NSOpenPanel()
                panel.allowedContentTypes = [.json]
                panel.allowsMultipleSelection = false
                panel.canChooseDirectories = false
                panel.prompt = "选择备份"
                panel.beginSheetModal(for: window) { response in
                    guard response == .OK, let url = panel.url else { reply("", nil); return }
                    do { reply(try String(contentsOf: url, encoding: .utf8), nil) }
                    catch { reply(nil, error.localizedDescription) }
                }
            case "reveal":
                try store.prepare()
                guard NSWorkspace.shared.open(store.folder) else { throw PlannerError("无法打开计划文件夹。") }
                reply("ok", nil)
            default: throw PlannerError("无法识别该操作。")
            }
        } catch { reply(nil, error.localizedDescription) }
    }

    private func export(name: String, bytes: Data, reply: @escaping Reply) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = (name as NSString).lastPathComponent
        panel.canCreateDirectories = true
        panel.prompt = "导出"
        let file = store.file.resolvingSymlinksInPath()
        panel.beginSheetModal(for: window) { response in
            guard response == .OK, let url = panel.url else { reply("", nil); return }
            guard url.resolvingSymlinksInPath().path != file.path else {
                reply(nil, "请选择另一个导出文件，避免覆盖计划数据。")
                return
            }
            do { try bytes.write(to: url, options: .atomic); reply("ok", nil) }
            catch { reply(nil, error.localizedDescription) }
        }
    }

    private func dialog(_ message: String, cancel: Bool) -> NSAlert {
        let alert = NSAlert()
        alert.messageText = Self.appName
        alert.informativeText = message
        alert.addButton(withTitle: "确定")
        if cancel { alert.addButton(withTitle: "取消").keyEquivalent = "\u{1b}" }
        return alert
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable () -> Void) {
        dialog(message, cancel: false).beginSheetModal(for: window) { _ in completionHandler() }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable (Bool) -> Void) {
        dialog(message, cancel: true).beginSheetModal(for: window) { completionHandler($0 == .alertFirstButtonReturn) }
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String,
                 defaultText: String?, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping @MainActor @Sendable (String?) -> Void) {
        let alert = dialog(prompt, cancel: true)
        let input = NSTextField(frame: NSRect(x: 0, y: 0, width: 280, height: 25))
        input.stringValue = defaultText ?? ""
        alert.accessoryView = input
        alert.window.initialFirstResponder = input
        alert.beginSheetModal(for: window) { response in
            completionHandler(response == .alertFirstButtonReturn ? input.stringValue : nil)
        }
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter,
                                            willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        [.banner, .list, .sound]
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter,
                                            didReceive response: UNNotificationResponse) async {
        await showWindow()
    }
}
