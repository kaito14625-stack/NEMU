import Foundation

@main
enum NEMUWidgetPresenceStateChecks {
    static func main() {
        let now = Date(timeIntervalSince1970: 10_000)
        func expect(_ phase: String, age: TimeInterval, expected: String, label: String) {
            let actual = NEMUWidgetPresenceState.resolve(
                phase: phase,
                updatedAt: now.addingTimeInterval(-age),
                now: now
            )
            precondition(actual == expected, "\(label): expected \(expected), got \(actual)")
        }

        expect("starting", age: 0, expected: "user", label: "starting")
        expect("listening", age: 0, expected: "user", label: "listening")
        expect("transcribing", age: 0, expected: "user", label: "transcribing")
        expect("thinking", age: 0, expected: "thinking", label: "thinking")
        expect("speaking", age: 0, expected: "speaking", label: "speaking")
        expect("error", age: 0, expected: "error", label: "error")
        expect("unknown", age: 0, expected: "idle", label: "unknown phase")
        expect("listening", age: 301, expected: "idle", label: "expired phase")
        expect("speaking", age: -1, expected: "idle", label: "future timestamp")
        expect("speaking", age: 300, expected: "speaking", label: "expiry boundary")

        let labels: [(String, String)] = [
            ("starting", "準備中"),
            ("listening", "聞き取り中"),
            ("transcribing", "文字に変換中"),
            ("thinking", "考え中…"),
            ("speaking", "返答中"),
            ("completed", "完了"),
            ("error", "エラー"),
            ("stopped", "停止"),
            ("unknown", "待機中")
        ]
        for (phase, expected) in labels {
            let actual = NEMUWidgetPresenceState.displayLabel(forPhase: phase)
            precondition(actual == expected, "label for \(phase): expected \(expected), got \(actual)")
        }

        print("NEMU widget presence checks passed: 10 state cases + 9 Japanese labels; bubble-free presentation.")
    }
}
