import Foundation
import UserNotifications

struct Reminder: Decodable {
    let id: String
    let title: String
    let at: Double

    private var date: Date { Date(timeIntervalSince1970: at / 1000) }

    static func upcoming(_ payload: Any, now: Date = .now) throws -> [Reminder] {
        let data = try JSONSerialization.data(withJSONObject: payload, options: [.fragmentsAllowed])
        let reminders = try JSONDecoder().decode([Reminder].self, from: data)
        guard Set(reminders.map(\.id)).count == reminders.count,
              reminders.allSatisfy({ !$0.id.isEmpty && $0.at.isFinite }) else {
            throw PlannerError("请检查提醒编号和时间。")
        }
        return reminders.filter { $0.date > now }.sorted { $0.at < $1.at }
    }

    var request: UNNotificationRequest {
        let content = UNMutableNotificationContent()
        content.title = "计划提醒"
        content.body = title
        content.sound = .default
        content.userInfo = ["at": at]
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 0)!
        let components = calendar.dateComponents([.timeZone, .year, .month, .day, .hour, .minute, .second], from: date)
        let trigger = UNCalendarNotificationTrigger(dateMatching: components, repeats: false)
        return UNNotificationRequest(identifier: id, content: content, trigger: trigger)
    }

    // A complete snapshot arrives after each edit. Call this serially so an
    // older batch can never overwrite newer edits after permission is granted.
    static func sync(_ list: [Reminder]) async throws -> String {
        let center = UNUserNotificationCenter.current()
        if list.isEmpty {
            center.removeAllPendingNotificationRequests()
            return "ok"
        }
        guard try await center.requestAuthorization(options: [.alert, .sound]) else {
            center.removeAllPendingNotificationRequests()
            return "denied"
        }
        let pending = await center.pendingNotificationRequests()
        let current = Dictionary(uniqueKeysWithValues: pending.map { ($0.identifier, $0.content) })
        let wanted = Set(list.map(\.id))
        let obsolete = current.keys.filter { !wanted.contains($0) }
        if !obsolete.isEmpty { center.removePendingNotificationRequests(withIdentifiers: obsolete) }
        for item in list where item.date > .now {
            if let old = current[item.id], old.body == item.title,
               old.userInfo["at"] as? Double == item.at { continue }
            try await center.add(item.request)
        }
        return "ok"
    }
}
