import AppKit
import WebKit

/// An unprivileged, dedicated sign-in view. Only the packaged file has a
/// script-message handler. Session credentials stay inside this WebKit store.
@MainActor
final class CloudSession: NSObject, WKNavigationDelegate, NSWindowDelegate {
    typealias Reply = @MainActor @Sendable (Any?, String?) -> Void
    static let home = URL(string: "https://unused.invalid")!
    static let desktop = home.appendingPathComponent("desktop")
    static func isDesktop(_ url: URL?) -> Bool {
        guard let url, url.scheme == "https", url.host == home.host,
              url.user == nil, url.password == nil, (url.port ?? 443) == 443 else { return false }
        return url.path(percentEncoded: true) == desktop.path
    }

    private let dataStore: WKWebsiteDataStore
    private var window: NSWindow?
    private var web: WKWebView?
    private var login: Reply?
    private var timeout: Task<Void, Never>?
    private var disconnecting = false
    private var interactive = false
    private var ready = false

    override init() {
        // Keep this profile independent from Safari and the planner's local content.
        dataStore = WKWebsiteDataStore(forIdentifier: UUID(uuidString: "97D512A9-0334-4362-80A1-E351740A747B")!)
        super.init()
    }

    private func reset(_ reason: String) {
        let pending = login
        login = nil
        timeout?.cancel()
        timeout = nil
        ready = false
        web?.navigationDelegate = nil
        web?.stopLoading()
        window?.delegate = nil
        window?.orderOut(nil)
        window?.contentView = nil
        window = nil
        web = nil
        pending?(nil, reason)
    }

    func disconnect(_ reply: @escaping Reply) {
        guard !disconnecting else { reply(nil, "正在断开连接。"); return }
        disconnecting = true
        reset("已取消登录")
        dataStore.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast) {
            self.disconnecting = false
            reply("ok", nil)
        }
    }

    func connect(show: Bool, reply: @escaping Reply) {
        guard !disconnecting else { reply(nil, "正在断开连接。"); return }
        if !show && ready && Self.isDesktop(web?.url) { reply("ok", nil); return }
        if login != nil && (!show || interactive) {
            if show { window?.makeKeyAndOrderFront(nil) }
            reply(nil, "正在验证云端登录，请稍候。")
            return
        }
        reset("已取消登录")
        login = reply
        interactive = show
        let config = WKWebViewConfiguration()
        config.websiteDataStore = dataStore
        config.preferences.inactiveSchedulingPolicy = .throttle
        let bounds = NSScreen.main?.visibleFrame.size ?? NSSize(width: 1280, height: 800)
        let frame = NSRect(x: 0, y: 0, width: min(610, bounds.width - 20), height: min(800, bounds.height - 60))
        let view = WKWebView(frame: frame, configuration: config)
        web = view
        view.navigationDelegate = self
        view.allowsLinkPreview = false
        if show {
            let panel = NSWindow(contentRect: frame, styleMask: [.titled, .closable, .resizable],
                                 backing: .buffered, defer: false)
            panel.title = "登录无敌计划大王"
            panel.isReleasedWhenClosed = false
            panel.tabbingMode = .disallowed
            panel.delegate = self
            panel.contentView = view
            panel.center()
            panel.makeKeyAndOrderFront(nil)
            panel.makeFirstResponder(view)
            NSApp.activate()
            window = panel
        }
        timeout = Task { [weak self, weak view] in
            do { try await Task.sleep(for: .seconds(show ? 600 : 20)) } catch { return }
            guard let self, let view, view === self.web, self.login != nil else { return }
            self.reset(show ? "登录已超时，请重试。" : "OFFLINE")
        }
        view.load(URLRequest(url: Self.desktop, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20))
    }

    func windowWillClose(_ notification: Notification) {
        if notification.object as? NSWindow === window { reset("已取消登录") }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
        guard webView === web, login != nil, let url = action.request.url, url.scheme == "https",
              url.user == nil, url.password == nil else {
            decisionHandler(.cancel)
            return
        }
        if !interactive && !Self.isDesktop(url) {
            decisionHandler(.cancel)
            if action.targetFrame?.isMainFrame == true { reset("AUTH_REQUIRED") }
            return
        }
        // Keep user-activated new-window links inside the same unprivileged login view.
        if action.targetFrame == nil {
            decisionHandler(.cancel)
            if interactive && action.navigationType == .linkActivated { webView.load(action.request) }
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping @MainActor @Sendable (WKNavigationResponsePolicy) -> Void) {
        guard webView === web, let url = response.response.url, url.scheme == "https" else {
            decisionHandler(.cancel)
            return
        }
        if response.isForMainFrame {
            if !interactive && !Self.isDesktop(url) {
                decisionHandler(.cancel)
                reset("AUTH_REQUIRED")
                return
            }
            if Self.isDesktop(url), let status = (response.response as? HTTPURLResponse)?.statusCode,
               status >= 400 {
                decisionHandler(.cancel)
                reset(status == 401 || status == 403 ? "AUTH_REQUIRED" : "云端登录暂不可用（HTTP \(status)）。")
                return
            }
            window?.title = "登录无敌计划大王 · " + (url.host ?? "")
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard webView === web, login != nil else { return }
        guard Self.isDesktop(webView.url) else {
            if !interactive { reset("AUTH_REQUIRED") }
            return
        }
        Task {
            let valid = try? await webView.callAsyncJavaScript(Self.checkPage, arguments: ["origin": Self.home.absoluteString],
                                                             in: nil, contentWorld: .defaultClient)
            guard webView === web, !webView.isLoading, Self.isDesktop(webView.url), let pending = login else { return }
            guard valid as? Bool == true else {
                if !interactive { reset("AUTH_REQUIRED") }
                return
            }
            timeout?.cancel()
            timeout = nil
            login = nil
            ready = true
            interactive = false
            window?.orderOut(nil)
            pending("ok", nil)
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
                 withError error: Error) {
        if webView === web && (error as NSError).code != NSURLErrorCancelled { reset("OFFLINE") }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if webView === web && (error as NSError).code != NSURLErrorCancelled { reset("OFFLINE") }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if webView === web { reset("OFFLINE") }
    }

    // Validate location again inside the isolated world, before exposing any
    // request body to fetch. No script source is ever constructed from user data.
    static let checkPage = """
        return location.origin === origin && location.pathname === '/desktop'
          && !!document.querySelector('meta[name="shixu-desktop"][content="1"]')
        """
    static let post = """
        if (location.origin !== origin || location.pathname !== '/desktop')
            return {error: 'AUTH_REQUIRED'}
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 18000)
        try {
            const response = await fetch(origin + '/api/plan', {
                method: 'POST', mode: 'same-origin', credentials: 'same-origin',
                redirect: 'manual', cache: 'no-store', signal: controller.signal,
                headers: {'Content-Type': 'application/json', 'X-Shixu-Client': 'planner'},
                body
            })
            if (response.type === 'opaqueredirect' || response.redirected ||
                response.status === 401 ||
                !response.headers.get('content-type')?.toLowerCase().includes('application/json'))
                return {error: 'AUTH_REQUIRED'}
            const text = await response.text()
            try {
                const result = JSON.parse(text)
                // Keep explicit account/authorization errors for the sync UI.
                if (response.status === 403 && !['ACCOUNT_CHANGED', 'FORBIDDEN'].includes(result?.error))
                    return {error: 'AUTH_REQUIRED'}
            } catch { return {error: 'AUTH_REQUIRED'} }
            return {text}
        } catch {
            return {error: 'OFFLINE'}
        } finally {
            clearTimeout(timer)
        }
        """

    func fetch(_ payload: String, reply: @escaping Reply) {
        guard ready, let view = web, Self.isDesktop(view.url) else { reply(nil, "AUTH_REQUIRED"); return }
        Task {
            do {
                let result = try await view.callAsyncJavaScript(Self.post,
                    arguments: ["origin": Self.home.absoluteString, "body": payload],
                    in: nil, contentWorld: .defaultClient)
                guard ready, web === view, Self.isDesktop(view.url) else { reply(nil, "OFFLINE"); return }
                guard let response = result as? [String: String] else { reply(nil, "OFFLINE"); return }
                if let text = response["text"] {
                    reply(text, nil)
                } else {
                    if response["error"] == "AUTH_REQUIRED" { reset("AUTH_REQUIRED") }
                    reply(nil, response["error"] ?? "OFFLINE")
                }
            } catch {
                reply(nil, "OFFLINE")
            }
        }
    }
}
