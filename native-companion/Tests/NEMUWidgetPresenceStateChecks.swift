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

        print("NEMU widget presence state checks passed (10 cases).")
    }
}
