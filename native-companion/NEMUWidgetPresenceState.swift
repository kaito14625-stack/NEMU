import Foundation

/// Pure mapping from the system-owned Live Activity phase to the Home Screen widget state.
enum NEMUWidgetPresenceState {
    static func resolve(
        phase: String,
        updatedAt: Date,
        now: Date,
        maximumAge: TimeInterval = 5 * 60
    ) -> String {
        let age = now.timeIntervalSince(updatedAt)
        guard age >= 0, age <= maximumAge else { return "idle" }

        switch phase {
        case "starting", "listening", "transcribing":
            return "user"
        case "thinking":
            return "thinking"
        case "speaking":
            return "speaking"
        case "error":
            return "error"
        default:
            return "idle"
        }
    }
}
