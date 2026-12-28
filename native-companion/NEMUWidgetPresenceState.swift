import Foundation

/// Pure mapping from the system-owned Live Activity phase to Home Screen presentation.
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

    /// Returns the short-lived speech bubble only while NEMU is speaking.
    static func speechBubbleMessage(forPhase phase: String, message: String, maximumLength: Int = 240) -> String? {
        guard phase == "speaking", maximumLength > 0 else { return nil }
        let normalized = message.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !normalized.isEmpty else { return nil }
        return String(normalized.prefix(maximumLength))
    }

    /// Converts internal phases to short Japanese labels; never expose raw phase keys.
    static func displayLabel(forPhase phase: String) -> String {
        switch phase {
        case "starting": return "準備中"
        case "listening": return "聞き取り中"
        case "transcribing": return "文字に変換中"
        case "thinking": return "考え中…"
        case "speaking": return "返答中"
        case "completed": return "完了"
        case "error": return "エラー"
        case "stopped": return "停止"
        default: return "待機中"
        }
    }
}
