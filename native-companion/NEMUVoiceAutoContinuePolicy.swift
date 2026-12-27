import Foundation

/// Pure restart gate for hands-free voice turns.
/// A new listening turn is allowed only after a successful, non-cancelled reply.
enum NEMUVoiceAutoContinuePolicy {
    static func shouldRestart(
        shouldAutoContinue: Bool,
        hasError: Bool,
        isCancelled: Bool
    ) -> Bool {
        shouldAutoContinue && !hasError && !isCancelled
    }
}
