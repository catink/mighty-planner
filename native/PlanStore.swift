import Foundation
import Darwin

struct PlannerError: LocalizedError {
    let message: String
    init(_ message: String) { self.message = message }
    var errorDescription: String? { message }
}

/// Access only on the app's serial storage queue. Never replace an unreadable
/// document, or a different version saved by another instance of the app.
final class PlanStore: @unchecked Sendable {
    let folder: URL
    var file: URL { folder.appendingPathComponent("plans.json") }
    private let fm = FileManager.default
    private var loaded = false
    private var snapshot: Data?

    init(folder: URL) { self.folder = folder }

    func prepare() throws {
        try fm.createDirectory(at: folder, withIntermediateDirectories: true,
                               attributes: [.posixPermissions: 0o700])
    }

    // The last confirmed cloud revision is local bookkeeping. It never
    // replaces a pending local edit or counts as a plan backup.
    private var syncFile: URL { folder.appendingPathComponent("sync.json") }

    func loadSyncState() throws -> String {
        let data: Data
        do { data = try Data(contentsOf: syncFile) }
        catch CocoaError.fileReadNoSuchFile { return "" }
        try validate(data)
        guard let text = String(data: data, encoding: .utf8) else {
            throw PlannerError("无法读取云端同步状态。")
        }
        return text
    }

    func saveSyncState(_ text: String) throws {
        try prepare()
        if text.isEmpty {
            do { try fm.removeItem(at: syncFile) }
            catch CocoaError.fileNoSuchFile { return }
            return
        }
        let data = Data(text.utf8)
        try validate(data)
        try data.write(to: syncFile, options: .atomic)
    }

    private func read() throws -> Data? {
        do { return try Data(contentsOf: file) }
        catch CocoaError.fileReadNoSuchFile { return nil }
    }

    private func validate(_ data: Data) throws {
        guard (try? JSONSerialization.jsonObject(with: data)) is [String: Any] else {
            throw PlannerError("计划文件格式有误。请检查原文件或从 Backups 文件夹恢复。")
        }
    }

    func load() throws -> String {
        loaded = false
        try prepare()
        let data = try read()
        if let data { try validate(data) }
        guard let text = String(data: data ?? Data(), encoding: .utf8) else {
            throw PlannerError("请使用 UTF-8 编码的计划文件。")
        }
        snapshot = data
        loaded = true
        return text
    }

    func save(_ text: String) throws {
        guard loaded else { throw PlannerError("尚未成功读取计划，已保留原文件。") }
        let data = Data(text.utf8)
        try validate(data)
        let fd = open(folder.path, O_RDONLY | O_DIRECTORY)
        guard fd >= 0 else { throw PlannerError("无法访问计划文件夹。") }
        defer { close(fd) }
        guard flock(fd, LOCK_EX | LOCK_NB) == 0 else {
            throw PlannerError("其他窗口正在保存计划，请稍后再试。")
        }
        guard try read() == snapshot else {
            throw PlannerError("磁盘上的计划已发生变化。请先导出当前内容，再重新打开应用。")
        }
        guard data != snapshot else { return }
        if let snapshot { try backup(snapshot) }
        try data.write(to: file, options: .atomic)
        snapshot = data
    }

    // Save the previous version before replacing it. Only prune our own
    // automatically generated files, never manually added exports.
    private func backup(_ data: Data) throws {
        let dir = folder.appendingPathComponent("Backups", isDirectory: true)
        try fm.createDirectory(at: dir, withIntermediateDirectories: true,
                               attributes: [.posixPermissions: 0o700])
        let time = Int64(Date().timeIntervalSince1970 * 1_000_000)
        let name = "plans-\(time)-\(UUID().uuidString).json"
        try data.write(to: dir.appendingPathComponent(name), options: .atomic)
        let names = try fm.contentsOfDirectory(atPath: dir.path).filter {
            $0.range(of: #"^plans-\d{16}-[A-F0-9-]{36}\.json$"#, options: .regularExpression) != nil
        }
        for old in names.sorted(by: >).dropFirst(20) {
            if old != name { try? fm.removeItem(at: dir.appendingPathComponent(old)) }
        }
    }
}
