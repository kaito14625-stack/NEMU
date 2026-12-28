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
        let voiceTurn = snapshot.appendingNativeConversation(userText: "音声で質問", reply: "音声で回答")
        try expect(voiceTurn.nativeRecentTurns?.count == 2, "native turns must be retained separately")
        try expect(voiceTurn.promptContext().contains("音声で質問"), "native user turn must reach prompt")
        try expect(voiceTurn.promptContext().contains("音声で回答"), "native assistant turn must reach prompt")
        let refreshedWebSnapshot = try NEMUVoiceMemorySnapshot.decode(messageBody: payload)
        let merged = refreshedWebSnapshot.preservingNativeTurns(from: voiceTurn)
        try expect(merged.nativeRecentTurns?.count == 2, "WebView refresh must preserve native turns")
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
        let manyTurns = (0..<6).reduce(snapshot) { value, index in
            value.appendingNativeConversation(userText: "質問\\(index)", reply: "回答\\(index)")
        }
        try expect(manyTurns.nativeRecentTurns?.count == 8, "native history must cap at the latest eight entries")
        try expect(manyTurns.nativeRecentTurns?.suffix(2).first?.text == "質問5", "native history must retain newest turns in order")
        var oversized = payload
        oversized["recentTurns"] = [["role": "user", "text": String(repeating: "長", count: 70_000)]]
        do {
            _ = try NEMUVoiceMemorySnapshot.decode(messageBody: oversized)
            throw CheckFailure.failed("payloads above 64 KiB must fail")
        } catch NEMUVoiceMemoryError.payloadTooLarge {}
        let empty = NEMUVoiceMemorySnapshot.empty()
        try expect(empty.promptContext().contains("NEMU"), "empty snapshot should still produce a safe base context")
        var crowded = snapshot
        crowded.profile.facts = Array(repeating: String(repeating: "プロフィール", count: 12), count: 8)
        crowded.recentTurns = (0..<8).map { .init(role: "user", text: "Web質問\($0) " + String(repeating: "W", count: 300)) }
        crowded.nativeRecentTurns = (0..<8).map { .init(role: "assistant", text: "音声回答\($0) " + String(repeating: "V", count: 300)) }
        let balancedPrompt = crowded.promptContext()
        try expect(balancedPrompt.count <= 4_000, "combined memory prompt must stay within its character budget")
        try expect(balancedPrompt.contains("Web質問7"), "newest Web turns must survive prompt budgeting")
        try expect(balancedPrompt.contains("音声回答7"), "newest native voice turns must survive prompt budgeting")
        try expect(!balancedPrompt.contains("Web質問0"), "older Web turns must be trimmed before recent turns")
        print("NEMU voice memory snapshot checks: 18 passed")
    }
    private static func expect(_ condition: @autoclosure () -> Bool, _ message: String) throws {
        guard condition() else { throw CheckFailure.failed(message) }
    }
    enum CheckFailure: Error { case failed(String) }
}
