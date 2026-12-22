#if PERSONAL
import Foundation
import Darwin

/// Never forward an authenticated request, even to another path at the same host.
final class NoCloudRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

/// The WebView can select an operation, but cannot supply a domain, path,
/// HTTP header, signing key or arbitrary network destination.
@MainActor
final class PersonalSession {
    typealias Reply = @MainActor @Sendable (Any?, String?) -> Void
    enum Operation: String { case plan, pair, revoke }
    enum Failure: String, Error {
        case offline = "OFFLINE"
        case auth = "AUTH_REQUIRED"
        case invalid = "INVALID_DATA"
        case unavailable = "UNAVAILABLE"
        case tooLarge = "TOO_LARGE"
    }

    private var transport: URLSession?
    private var connected = false
    private var generation = 0
    private static var isolated: Bool {
        ProcessInfo.processInfo.environment["SHIXU_TEST_DIR"] != nil
    }

    static func site(_ host: String) -> URL? {
        guard host.range(of: #"\A[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.netlify\.app\z"#,
                         options: .regularExpression) != nil,
              let url = URL(string: "https://" + host + "/"), url.host == host else { return nil }
        return url
    }

    static var home: URL? {
        guard !isolated, let host = Bundle.main.object(forInfoDictionaryKey: "ShixuHost") as? String else { return nil }
        return site(host)
    }

    // Use one descriptor for permission checks and the read. Neither a
    // symlink nor a mode granting group or other access is accepted.
    static func readKey(at file: URL) throws -> String {
        let descriptor = Darwin.open(file.path, O_RDONLY | O_CLOEXEC | O_NOFOLLOW | O_NONBLOCK)
        guard descriptor >= 0 else { throw Failure.auth }
        defer { Darwin.close(descriptor) }
        var st = stat()
        guard fstat(descriptor, &st) == 0, st.st_uid == geteuid(), st.st_nlink == 1,
              st.st_mode & S_IFMT == S_IFREG, [0o400, 0o600].contains(st.st_mode & 0o7777),
              (64...66).contains(st.st_size) else { throw Failure.auth }
        var bytes = [UInt8](repeating: 0, count: 67)
        let count = Darwin.read(descriptor, &bytes, bytes.count)
        guard count == st.st_size else { throw Failure.auth }
        let suffix = Array(bytes[64..<count])
        guard suffix.isEmpty || suffix == [10] || suffix == [13, 10],
              bytes.prefix(64).allSatisfy({ (48...57).contains($0) || (97...102).contains($0) })
        else { throw Failure.auth }
        return String(decoding: bytes.prefix(64), as: UTF8.self)
    }

    private static func configuration() throws -> (site: URL, key: String) {
        guard !isolated else { throw Failure.offline }
        guard let site = home,
              let directory = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
        else { throw Failure.unavailable }
        let file = directory.appendingPathComponent("PlannerKit/\(site.host!)/owner.key")
        return (site, try readKey(at: file))
    }

    static func sessionConfiguration() -> URLSessionConfiguration {
        let config = URLSessionConfiguration.ephemeral
        config.httpCookieStorage = nil
        config.httpShouldSetCookies = false
        config.urlCredentialStorage = nil
        config.urlCache = nil
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.timeoutIntervalForRequest = 18
        config.timeoutIntervalForResource = 25
        return config
    }

    static func makeRequest(site: URL, key: String, operation: Operation, payload: String) -> URLRequest {
        let endpoint = site.appendingPathComponent("api").appendingPathComponent(operation.rawValue)
        var request = URLRequest(url: endpoint)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("planner", forHTTPHeaderField: "X-Shixu-Client")
        request.setValue("no-store", forHTTPHeaderField: "Cache-Control")
        request.setValue("Bearer " + key, forHTTPHeaderField: "Authorization")
        request.httpBody = Data((operation == .plan ? payload : "{}").utf8)
        return request
    }

    static func decode(_ bytes: Data, response: URLResponse, expected: URL?, operation: Operation,
                       key: String) throws -> String {
        guard let http = response as? HTTPURLResponse, let expected, http.url == expected else { throw Failure.auth }
        let status = http.statusCode
        if (300...399).contains(status) || status == 401 { throw Failure.auth }
        if status == 413 { throw Failure.tooLarge }
        if status == 429 || status >= 500 { throw Failure.unavailable }
        guard http.mimeType?.lowercased() == "application/json",
              let value = (try? JSONSerialization.jsonObject(with: bytes)) as? [String: Any] else {
            throw Failure.auth
        }
        if status == 403 && !["ACCOUNT_CHANGED", "FORBIDDEN"].contains(value["error"] as? String ?? "") {
            throw Failure.auth
        }
        switch operation {
        case .plan:
            // Preserve version conflict responses, but do not pass through a
            // credential echoed by an upstream error page, even if JSON-escaped.
            let json = try JSONSerialization.data(withJSONObject: value, options: [.withoutEscapingSlashes])
            guard !String(decoding: json, as: UTF8.self).contains(key),
                  let text = String(data: bytes, encoding: .utf8), !text.contains(key) else { throw Failure.invalid }
            // Preserve object key order, including the plan's nested fields.
            return text
        case .pair:
            guard (200...299).contains(status), let code = value["code"] as? String, code.utf8.count == 12,
                  code.utf8.allSatisfy({ (65...90).contains($0) || (48...57).contains($0) }) else {
                throw Failure.invalid
            }
            return code
        case .revoke:
            struct Result: Decodable { let ok: Bool }
            guard (200...299).contains(status),
                  (try? JSONDecoder().decode(Result.self, from: bytes))?.ok == true else { throw Failure.invalid }
            return "ok"
        }
    }

    func connect(show: Bool, reply: @escaping Reply) {
        do {
            _ = try Self.configuration()
            connected = true
            reply("ok", nil)
        } catch {
            connected = false
            reply(nil, (error as? Failure)?.rawValue ?? Failure.auth.rawValue)
        }
    }

    func disconnect(_ reply: @escaping Reply) {
        connected = false
        generation &+= 1
        transport?.invalidateAndCancel()
        transport = nil
        reply("ok", nil)
    }

    func fetch(_ payload: String, reply: @escaping Reply) {
        post(.plan, payload: payload, reply: reply)
    }

    func pair(_ reply: @escaping Reply) { post(.pair, reply: reply) }
    func revoke(_ reply: @escaping Reply) { post(.revoke, reply: reply) }

    private func post(_ operation: Operation, payload: String = "{}", reply: @escaping Reply) {
        guard !Self.isolated else { reply(nil, Failure.offline.rawValue); return }
        guard operation != .plan || connected else { reply(nil, Failure.auth.rawValue); return }
        let current = generation
        Task {
            do {
                guard current == generation else { throw Failure.offline }
                let (site, key) = try Self.configuration()
                let request = Self.makeRequest(site: site, key: key, operation: operation, payload: payload)
                let session = transport ?? URLSession(configuration: Self.sessionConfiguration(),
                                                      delegate: NoCloudRedirect(), delegateQueue: nil)
                transport = session
                let (bytes, response) = try await session.data(for: request)
                guard current == generation else { throw Failure.offline }
                let result = try Self.decode(bytes, response: response, expected: request.url,
                                             operation: operation, key: key)
                reply(result, nil)
            } catch {
                // Do not send URLSession error details or request headers across the bridge.
                reply(nil, (error as? Failure)?.rawValue ?? Failure.offline.rawValue)
            }
        }
    }
}
#endif
