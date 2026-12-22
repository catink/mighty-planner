// Build alongside native/PersonalSession.swift with -D PERSONAL.
// No request in this executable reaches any external host.
import Foundation
import Darwin

private final class Fixture: URLProtocol, @unchecked Sendable {
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func startLoading() {
        let response = HTTPURLResponse(url: request.url!, statusCode: 409,
                                       httpVersion: nil, headerFields: ["Content-Type":"application/json"])!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: Data(#"{"conflict":true,"rev":1}"#.utf8))
        client?.urlProtocolDidFinishLoading(self)
    }
    override func stopLoading() {}
}

@main @MainActor
struct PersonalChecks {
    static func reject(_ run: () throws -> String) {
        do { _ = try run(); fatalError("Expected request rejection") } catch {}
    }

    static func main() async throws {
        let temp = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: temp, withIntermediateDirectories: false)
        defer { try? FileManager.default.removeItem(at: temp) }
        setenv("SHIXU_TEST_DIR", temp.path, 1)
        let fakeKey = String(repeating: "0a", count: 32)
        let file = temp.appendingPathComponent("fixture.txt")
        func write(_ str: String, permissions: mode_t = 0o600) throws {
            try Data(str.utf8).write(to: file, options: .atomic)
            precondition(chmod(file.path, permissions) == 0)
        }
        for eol in ["","\n","\r\n"] {
            try write(fakeKey + eol, permissions: eol.isEmpty ? 0o400 : 0o600)
            let key = try PersonalSession.readKey(at: file)
            precondition(key == fakeKey)
        }
        try write(fakeKey, permissions: 0o644)
        reject { try PersonalSession.readKey(at: file) }
        for invalid in [fakeKey.uppercased(), fakeKey + " ", String(fakeKey.dropLast()), fakeKey + "\n\n"] {
            try write(invalid)
            reject { try PersonalSession.readKey(at: file) }
        }
        try write(fakeKey)
        let link = temp.appendingPathComponent("link")
        try FileManager.default.createSymbolicLink(at: link, withDestinationURL: file)
        reject { try PersonalSession.readKey(at: link) }

        let host = "test-local-fixture.netlify.app"
        guard let site = PersonalSession.site(host) else { fatalError("valid host rejected") }
        for invalid in ["https://" + host, host + ".", host + "/api/plan", host + ":443", host + "\n",
                        host + ".example.org", host + "@other.netlify.app", host + "?x=0", host + "#test",
                        "a.b.netlify.app", "a-.netlify.app", "-a.netlify.app", ".netlify.app",
                        "A.netlify.app", "netlify.app", String(repeating: "a", count: 64) + ".netlify.app"] {
            precondition(PersonalSession.site(invalid) == nil)
        }
        let config = PersonalSession.sessionConfiguration()
        precondition(config.urlCache == nil && !config.httpShouldSetCookies &&
                     config.httpCookieStorage == nil && config.urlCredentialStorage == nil)
        config.protocolClasses = [Fixture.self]
        let redirect = NoCloudRedirect()
        let mock = URLSession(configuration: config, delegate: redirect, delegateQueue: nil)
        defer { mock.invalidateAndCancel() }

        let payload = #"{"rev":-1}"#
        for operation in [PersonalSession.Operation.plan, .pair, .revoke] {
            let request = PersonalSession.makeRequest(site: site, key: fakeKey, operation: operation, payload: payload)
            precondition(request.url?.absoluteString == "https://" + host + "/api/" + operation.rawValue)
            precondition(request.httpMethod == "POST")
            precondition(request.value(forHTTPHeaderField: "Authorization") == "Bearer " + fakeKey)
            precondition(request.value(forHTTPHeaderField: "X-Shixu-Client") == "planner")
            precondition(request.value(forHTTPHeaderField: "Content-Type") == "application/json")
            precondition(request.httpBody == Data((operation == .plan ? payload : "{}").utf8))
            func decode(_ status: Int, _ raw: String, mime: String = "application/json", url: URL? = nil) throws -> String {
                let response = HTTPURLResponse(url: url ?? request.url!, statusCode: status, httpVersion: nil,
                                               headerFields: ["Content-Type":mime])!
                return try PersonalSession.decode(Data(raw.utf8), response: response, expected: request.url,
                                                  operation: operation, key: fakeKey)
            }
            reject { try decode(200, "{}", url: URL(string: "https://example.invalid/")) }
            reject { try decode(200, "{}", mime:"text/html") }
            reject { try decode(302, "{}") }
            reject { try decode(401, "{}") }
            reject { try decode(200, "{\"echo\":\"" + fakeKey + "\"}") }
            switch operation {
            case .plan:
                let (body, response) = try await mock.data(for: request)
                let result = try PersonalSession.decode(body, response: response, expected: request.url,
                                                        operation: .plan, key: fakeKey)
                precondition(result == #"{"conflict":true,"rev":1}"#)
                let success = try decode(200, payload)
                precondition(success == payload)
                let redirectResponse = HTTPURLResponse(url: request.url!, statusCode: 307,
                                                       httpVersion: nil, headerFields: nil)!
                let destination = await withCheckedContinuation { (continuation: CheckedContinuation<URLRequest?, Never>) in
                    redirect.urlSession(mock, task: mock.dataTask(with: request),
                                        willPerformHTTPRedirection: redirectResponse, newRequest: request) {
                        continuation.resume(returning: $0)
                    }
                }
                precondition(destination == nil)
            case .pair:
                let code = try decode(200, #"{"code":"A10000A00099"}"#)
                precondition(code == "A10000A00099")
                reject { try decode(200, #"{"code":"a10000A00099"}"#) }
                reject { try decode(200, #"{"code":"A10000A0009"}"#) }
                reject { try decode(200, #"{"code":"A10000A0009-"}"#) }
            case .revoke:
                let ok = try decode(200, #"{"ok":true}"#)
                precondition(ok == "ok")
                reject { try decode(200, #"{"ok":false}"#) }
                reject { try decode(200, #"{"ok":1}"#) }
            }
        }
        precondition(PersonalSession.home == nil)
        let transport = PersonalSession()
        let offline: PersonalSession.Reply = { value, error in
            precondition(value == nil && error == "OFFLINE")
        }
        transport.connect(show: true, reply: offline)
        transport.connect(show: false, reply: offline)
        transport.revoke(offline)
        transport.pair(offline)
        transport.fetch("{}", reply: offline)
        transport.disconnect { value, error in precondition(value as? String == "ok" && error == nil) }
        print("PASS: host, restricted key file, fixed endpoints, mock HTTP, redirect refusal, pairing, revoke, isolation")
    }
}
