import Foundation

struct NEMUVoiceMemorySnapshot: Codable, Equatable {
    struct Profile: Codable, Equatable {
        var name: String
        var nameReading: String
        var likes: [String]
        var hobbies: [String]
        var facts: [String]
        var goals: [String]
    }
    struct Persona: Codable, Equatable {
        var likes: [String]
        var hobbies: [String]
    }
    struct Turn: Codable, Equatable {
        var role: String
        var text: String
    }
    var schemaVersion: Int
    var updatedAt: Date
    var profile: Profile
    var persona: Persona
    var recentTurns: [Turn]
    var nativeRecentTurns: [Turn]?

    static func decode(messageBody: Any) throws -> NEMUVoiceMemorySnapshot {
        guard JSONSerialization.isValidJSONObject(messageBody) else { throw NEMUVoiceMemoryError.invalidPayload }
        let data = try JSONSerialization.data(withJSONObject: messageBody, options: [.fragmentsAllowed])
        guard data.count <= 64 * 1024 else { throw NEMUVoiceMemoryError.payloadTooLarge }
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        let decoded = try decoder.decode(NEMUVoiceMemorySnapshot.self, from: data)
        guard decoded.schemaVersion == 1 else { throw NEMUVoiceMemoryError.unsupportedVersion }
        return decoded.sanitized()
    }

    func sanitized() -> NEMUVoiceMemorySnapshot {
        func clean(_ value: String, limit: Int) -> String {
            String(value.replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
                .trimmingCharacters(in: .whitespacesAndNewlines).prefix(limit))
        }
        func cleanList(_ values: [String], count: Int, itemLimit: Int) -> [String] {
            Array(values.map { clean($0, limit: itemLimit) }.filter { !$0.isEmpty }.prefix(count))
        }
        return NEMUVoiceMemorySnapshot(
            schemaVersion: 1, updatedAt: updatedAt,
            profile: Profile(
                name: clean(profile.name, limit: 40),
                nameReading: clean(profile.nameReading, limit: 40),
                likes: cleanList(profile.likes, count: 8, itemLimit: 80),
                hobbies: cleanList(profile.hobbies, count: 8, itemLimit: 80),
                facts: cleanList(profile.facts, count: 8, itemLimit: 160),
                goals: cleanList(profile.goals, count: 6, itemLimit: 160)
            ),
            persona: Persona(
                likes: cleanList(persona.likes, count: 6, itemLimit: 80),
                hobbies: cleanList(persona.hobbies, count: 6, itemLimit: 80)
            ),
            recentTurns: Array(recentTurns.suffix(8).compactMap { turn in
                let role = turn.role == "user" ? "user" : "assistant"
                let text = clean(turn.text, limit: 320)
                return text.isEmpty ? nil : Turn(role: role, text: text)
            }),
            nativeRecentTurns: nativeRecentTurns.map { turns in
                Array(turns.suffix(8).compactMap { turn in
                    let role = turn.role == "user" ? "user" : "assistant"
                    let text = clean(turn.text, limit: 320)
                    return text.isEmpty ? nil : Turn(role: role, text: text)
                })
            }
        )
    }

    static func empty(now: Date = .now) -> NEMUVoiceMemorySnapshot {
        NEMUVoiceMemorySnapshot(
            schemaVersion: 1,
            updatedAt: now,
            profile: Profile(name: "", nameReading: "", likes: [], hobbies: [], facts: [], goals: []),
            persona: Persona(likes: [], hobbies: []),
            recentTurns: [],
            nativeRecentTurns: []
        )
    }

    func preservingNativeTurns(from previous: NEMUVoiceMemorySnapshot?) -> NEMUVoiceMemorySnapshot {
        var value = self
        value.nativeRecentTurns = previous?.nativeRecentTurns
        return value
    }

    func appendingNativeConversation(userText: String, reply: String, at date: Date = .now) -> NEMUVoiceMemorySnapshot {
        var value = sanitized()
        let additions = [
            Turn(role: "user", text: userText),
            Turn(role: "assistant", text: reply)
        ]
        value.nativeRecentTurns = Array(((value.nativeRecentTurns ?? []) + additions).suffix(8))
        value.updatedAt = date
        return value.sanitized()
    }

    func promptContext() -> String {
        let value = sanitized()
        var profileLines = ["【NEMUの端末内メモリー（参考情報）】"]
        if !value.profile.name.isEmpty {
            let reading = value.profile.nameReading.isEmpty ? "" : "（読み：\(value.profile.nameReading)）"
            profileLines.append("ユーザー名：\(value.profile.name)\(reading)")
        }
        if !value.profile.likes.isEmpty { profileLines.append("ユーザーの好み：\(value.profile.likes.joined(separator: "、"))") }
        if !value.profile.hobbies.isEmpty { profileLines.append("ユーザーの趣味：\(value.profile.hobbies.joined(separator: "、"))") }
        if !value.profile.facts.isEmpty { profileLines.append("ユーザーについて：\(value.profile.facts.joined(separator: "、"))") }
        if !value.profile.goals.isEmpty { profileLines.append("ユーザーの目標：\(value.profile.goals.joined(separator: "、"))") }
        if !value.persona.likes.isEmpty { profileLines.append("NEMUの好み：\(value.persona.likes.joined(separator: "、"))") }
        if !value.persona.hobbies.isEmpty { profileLines.append("NEMUの趣味：\(value.persona.hobbies.joined(separator: "、"))") }

        // Reserve space for both channels instead of truncating the entire prompt
        // from the end, which could silently discard the newest native voice turns.
        var lines = [String(profileLines.joined(separator: "\n").prefix(1_400))]
        let webTurns = value.recentTurns.suffix(4)
        if !webTurns.isEmpty {
            lines.append("Web版の直近の会話：")
            lines.append(contentsOf: webTurns.map {
                ($0.role == "user" ? "ユーザー：" : "NEMU：") + String($0.text.prefix(240))
            })
        }
        let nativeTurns = (value.nativeRecentTurns ?? []).suffix(4)
        if !nativeTurns.isEmpty {
            lines.append("ホーム画面音声会話の直近の記録：")
            lines.append(contentsOf: nativeTurns.map {
                ($0.role == "user" ? "ユーザー：" : "NEMU：") + String($0.text.prefix(240))
            })
        }
        return lines.joined(separator: "\n")
    }
}

enum NEMUVoiceMemoryError: LocalizedError {
    case invalidPayload, payloadTooLarge, unsupportedVersion, applicationSupportUnavailable
    var errorDescription: String? {
        switch self {
        case .invalidPayload: return "共有メモリーの形式が正しくありません。"
        case .payloadTooLarge: return "共有メモリーが上限サイズを超えています。"
        case .unsupportedVersion: return "共有メモリーのバージョンに対応していません。"
        case .applicationSupportUnavailable: return "NEMUの端末内保存領域を利用できません。"
        }
    }
}

final class NEMUVoiceMemoryStore {
    static let shared = NEMUVoiceMemoryStore()
    private let fileName = "nemu-voice-memory-v1.json"
    private let fileManager = FileManager.default
    private init() {}

    private var snapshotURL: URL? {
        guard let container = fileManager.urls(for: .applicationSupportDirectory, in: .userDomainMask).first else {
            return nil
        }
        return container.appendingPathComponent("NEMU", isDirectory: true)
            .appendingPathComponent(fileName, isDirectory: false)
    }

    func save(messageBody: Any) throws {
        let incoming = try NEMUVoiceMemorySnapshot.decode(messageBody: messageBody)
        try write(incoming.preservingNativeTurns(from: load()))
    }

    /// Persist the recognized user turn immediately, even if Web NEMU later
    /// fails to generate an answer. A failed AI handoff must never erase speech input.
    func appendNativeUserTurn(userText: String) {
        let normalized = String(userText.trimmingCharacters(in: .whitespacesAndNewlines).prefix(320))
        guard !normalized.isEmpty else { return }
        var current = load() ?? NEMUVoiceMemorySnapshot.empty()
        var turns = current.nativeRecentTurns ?? []
        turns.append(NEMUVoiceMemorySnapshot.Turn(role: "user", text: normalized))
        current.nativeRecentTurns = Array(turns.suffix(8))
        current.updatedAt = .now
        try? write(current.sanitized())
    }

    /// Persist the actual Web NEMU reply as a separate turn after it is generated.
    func appendNativeAssistantTurn(reply: String) {
        let normalized = String(reply.trimmingCharacters(in: .whitespacesAndNewlines).prefix(320))
        guard !normalized.isEmpty else { return }
        var current = load() ?? NEMUVoiceMemorySnapshot.empty()
        var turns = current.nativeRecentTurns ?? []
        turns.append(NEMUVoiceMemorySnapshot.Turn(role: "assistant", text: normalized))
        current.nativeRecentTurns = Array(turns.suffix(8))
        current.updatedAt = .now
        try? write(current.sanitized())
    }

    /// Backward-compatible helper for a fully completed user/assistant pair.
    func appendNativeConversation(userText: String, reply: String) {
        appendNativeUserTurn(userText: userText)
        appendNativeAssistantTurn(reply: reply)
    }

    private func write(_ snapshot: NEMUVoiceMemorySnapshot) throws {
        guard let url = snapshotURL else { throw NEMUVoiceMemoryError.applicationSupportUnavailable }
        try fileManager.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        encoder.outputFormatting = [.sortedKeys]
        let data = try encoder.encode(snapshot)
        guard data.count <= 64 * 1024 else { throw NEMUVoiceMemoryError.payloadTooLarge }
        try data.write(to: url, options: [.atomic, .completeFileProtectionUnlessOpen])
    }

    func load() -> NEMUVoiceMemorySnapshot? {
        guard let url = snapshotURL,
              let attributes = try? fileManager.attributesOfItem(atPath: url.path),
              let size = attributes[.size] as? NSNumber, size.intValue <= 64 * 1024,
              let data = try? Data(contentsOf: url) else { return nil }
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        guard let snapshot = try? decoder.decode(NEMUVoiceMemorySnapshot.self, from: data),
              snapshot.schemaVersion == 1,
              snapshot.updatedAt <= Date.now.addingTimeInterval(300) else { return nil }
        return snapshot.sanitized()
    }

    /// JSON-safe snapshot passed only into the trusted in-app Web NEMU page.
    /// This keeps native voice turns and the Web NEMU memory/history in one context.
    func bridgePayload() -> [String: Any]? {
        guard let snapshot = load() else { return nil }
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        guard let data = try? encoder.encode(snapshot),
              let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return nil
        }
        return object
    }

    func promptContext() -> String? {
        guard let snapshot = load() else { return nil }
        let context = snapshot.promptContext()
        return context.contains("：") ? context : nil
    }
}
