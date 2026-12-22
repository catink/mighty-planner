import Foundation
import UserNotifications

@main struct StoreChecks {
    static func requireFailure(_ action: () throws -> Void) {
        do { try action(); fatalError("A rejected write was expected") } catch {}
    }

    static func main() throws {
        let fm = FileManager.default
        let dir = fm.temporaryDirectory.appendingPathComponent("shixu-test-" + UUID().uuidString)
        defer { try? fm.removeItem(at: dir) }
        let store = PlanStore(folder: dir)
        requireFailure { try store.save("{}") }
        let empty = try store.load()
        precondition(empty == "")
        try store.save(#"{"name":"清晨 ☕️"}"#)
        requireFailure { try store.save("[]") }
        requireFailure { try store.save("abc") }
        let second = PlanStore(folder: dir)
        let loaded = try second.load()
        precondition(loaded == #"{"name":"清晨 ☕️"}"#)
        for n in 1...25 { try store.save("{\"n\":\(n)}") }
        requireFailure { try second.save("{}") }
        let backups = dir.appendingPathComponent("Backups")
        let files = try fm.contentsOfDirectory(atPath: backups.path).sorted()
        precondition(files.count == 20)
        let last = try String(contentsOf: backups.appendingPathComponent(files.last!), encoding: .utf8)
        precondition(last == #"{"n":24}"#)
        let intact = try store.load()
        precondition(intact == #"{"n":25}"#)
        try Data("bad-json".utf8).write(to: store.file, options: .atomic)
        requireFailure { _ = try store.load() }
        requireFailure { try store.save("{}") }
        let corrupt = try String(contentsOf: store.file, encoding: .utf8)
        precondition(corrupt == "bad-json")
        print("PASS: load/save, Unicode, invalid JSON, conflicting changes, 20 rotating versions, corruption guard")
        // Build notifications without touching the system notification center.
        let at = floor(Date.now.timeIntervalSince1970) + 3600
        let future: [String: Any] = ["id": "task-1", "title": "提醒", "at": at * 1000]
        let past: [String: Any] = ["id": "task-2", "title": "过期", "at": (at - 7200) * 1000]
        let list = try Reminder.upcoming([future, past])
        precondition(list.count == 1)
        let request = list[0].request
        precondition(request.identifier == "task-1" && request.content.body == "提醒")
        let date = (request.trigger as? UNCalendarNotificationTrigger)?.nextTriggerDate()
        precondition(date?.timeIntervalSince1970 == at)
        requireFailure { _ = try Reminder.upcoming([future, future]) }
        print("PASS: notification text, IDs, millisecond conversion, expired and duplicate reminder handling")
    }
}
