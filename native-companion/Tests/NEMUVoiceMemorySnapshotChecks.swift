import Foundation

@main
enum NEMUVoiceMemorySnapshotChecks {
    static func main() throws {
        let payload: [String: Any] = [
            "schemaVersion": 1,
            "updatedAt": ISO8601DateFormatter().string(from: Date.now),
            "profile": ["name": "海翔", "nameReading": "かいと", "likes": ["設計", "NEMU"],
                        "hobbies": ["ドライブ"], "facts": ["端末内処理を優先"],
                        "goals": ["iPhoneのホーム画面でNEMUと会話"]],
            "persona": ["likes": ["おしゃべり"], "hobbies": ["想像すること"]],
            "recentTurns": [["role": "user", "text": "前回の続きは？"],
                            ["role": "bot", "text": "続きから進めるよ。"]]
        ]
        let snapshot = try NEMUVoiceMemorySnapshot.decode(messageBody: payload)
        try expect(snapshot.profile.name == "海翔", "profile must decode")
        try expect(snapshot.recentTurns.last?.role == "assistant", "bot role must normalize")
        try expect(snapshot.promptContext().contains("ホーム画面でNEMUと会話"), "goals must reach prompt")
        try expect(snapshot.promptContext().contains("前回の続きは？"), "recent turns must reach prompt")
        var unsupported = payload
        unsupported["schemaVersion"] = 2
        do {
            _ = try NEMUVoiceMemorySnapshot.decode(messageBody: unsupported)
            throw CheckFailure.failed("unsupported versions must fail")
        } catch NEMUVoiceMemoryError.unsupportedVersion {}
        var bounded = payload
        bounded["recentTurns"] = [["role": "user", "text": String(repeating: "x", count: 2_000)]]
        let safe = try NEMUVoiceMemorySnapshot.decode(messageBody: bounded)
        try expect(safe.recentTurns[0].text.count == 320, "turn text must be bounded")
        print("NEMU voice memory snapshot checks: 6 passed")
    }
    private static func expect(_ condition: @autoclosure () -> Bool, _ message: String) throws {
        guard condition() else { throw CheckFailure.failed(message) }
    }
    enum CheckFailure: Error { case failed(String) }
}
