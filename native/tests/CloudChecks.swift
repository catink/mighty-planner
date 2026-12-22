import AppKit
import WebKit

// Offline fixtures only: WebKit supplies a synthetic page. Its isolated
// world is given a fake fetch before executing any request code.
@main @MainActor
struct CloudChecks {
    static func main() {
        let app = NSApplication.shared
        app.setActivationPolicy(.prohibited)
        Task {
            do {
                try await run()
                print("PASS: exact cloud destination, isolated WebKit context, 409, auth expiry and offline responses")
                exit(0)
            } catch {
                print("Cloud bridge check failed: \(error)")
                exit(1)
            }
        }
        app.run()
    }

    static func run() async throws {
        let home = CloudSession.home.absoluteString
        precondition(CloudSession.isDesktop(CloudSession.desktop))
        precondition(!CloudSession.isDesktop(URL(string: home + "/desktop2")))
        precondition(!CloudSession.isDesktop(URL(string: home + "/desktop/")))
        precondition(!CloudSession.isDesktop(URL(string: home + ":444/desktop")))
        precondition(!CloudSession.isDesktop(URL(string: home + ".example.org/desktop")))
        precondition(!CloudSession.isDesktop(URL(string: home.replacingOccurrences(of: "https:", with: "http:") + "/desktop")))

        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.preferences.inactiveSchedulingPolicy = .throttle
        let view = WKWebView(frame: .zero, configuration: config)
        view.loadSimulatedRequest(URLRequest(url: CloudSession.desktop), responseHTML: """
            <!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'">
            <meta name="shixu-desktop" content="1"><script>window.onlyOnPage = true</script>
            """)
        for _ in 0..<100 {
            try await Task.sleep(for: .milliseconds(40))
            if !view.isLoading && view.url != nil { break }
        }
        let marker = try await view.callAsyncJavaScript(CloudSession.checkPage,
            arguments: ["origin": home], in: nil, contentWorld: .defaultClient)
        precondition(marker as? Bool == true)
        let clean = try await view.callAsyncJavaScript("return !globalThis.onlyOnPage && !globalThis.webkit?.messageHandlers?.native",
            arguments: [:], in: nil, contentWorld: .defaultClient)
        precondition(clean as? Bool == true)
        let page = try await view.callAsyncJavaScript("return !!globalThis.onlyOnPage && !globalThis.webkit?.messageHandlers?.native",
            arguments: [:], in: nil, contentWorld: .page)
        precondition(page as? Bool == true)

        let payload = #"{"notes":"中文 and 'quotes'"}"#
        let fake = """
            const fetch = async (url, opts) => {
                if (url !== location.origin + '/api/plan' || opts.credentials !== 'same-origin' ||
                    opts.method !== 'POST' || opts.headers['Content-Type'] !== 'application/json' ||
                    opts.headers['X-Shixu-Client'] !== 'planner' || opts.cache !== 'no-store' ||
                    opts.redirect !== 'manual' || opts.body !== expected || opts.mode !== 'same-origin')
                    return new Response('{"badRequest":true}', {headers: {'Content-Type': 'application/json'}})
                if (scenario === 'account')
                    return new Response('{"error":"ACCOUNT_CHANGED"}', {status:403,headers:{'Content-Type':'application/json'}})
                if (scenario === 'offline') throw new Error('offline')
                if (scenario === 'redirect') return {type: 'opaqueredirect'}
                if (scenario === 'html') return new Response('<html></html>', {headers:{'Content-Type':'text/html'}})
                return new Response(expected, {
                    status: Number(scenario), headers:{'Content-Type':'application/json; charset=utf-8'}
                })
            }
            """
        for test in ["200", "409", "401", "403", "html", "redirect", "offline", "account", "wrongOrigin"] {
            let args: [String: Any] = [
                "origin": test == "wrongOrigin" ? "https://example.invalid" : home,
                "body": payload, "expected": payload, "scenario": test
            ]
            let value = try await view.callAsyncJavaScript(fake + "\n" + CloudSession.post,
                arguments: args, in: nil, contentWorld: .defaultClient)
            let result = value as? [String: String]
            switch test {
            case "200", "409": precondition(result?["text"] == payload)
            case "account": precondition(result?["text"] == #"{"error":"ACCOUNT_CHANGED"}"#)
            case "offline": precondition(result?["error"] == "OFFLINE")
            default: precondition(result?["error"] == "AUTH_REQUIRED")
            }
        }
    }
}
