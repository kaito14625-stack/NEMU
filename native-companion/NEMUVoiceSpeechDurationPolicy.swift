import Foundation

/// Bounds the speech watchdog using the reply length so long Japanese replies are not
/// cut off by the previous fixed 45-second ceiling.
enum NEMUVoiceSpeechDurationPolicy {
    static func timeout(forCharacterCount count: Int) -> TimeInterval {
        let safeCount = max(0, count)
        let estimated = 15.0 + (Double(safeCount) / 5.0)
        return min(180.0, max(45.0, estimated))
    }
}
