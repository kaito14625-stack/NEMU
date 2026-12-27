import Foundation

@main
enum NEMUVoiceAutoContinuePolicyChecks {
    static func main() throws {
        try expect(NEMUVoiceAutoContinuePolicy.shouldRestart(
            shouldAutoContinue: true, hasError: false, isCancelled: false
        ), "successful active session should continue")
        try expect(!NEMUVoiceAutoContinuePolicy.shouldRestart(
            shouldAutoContinue: false, hasError: false, isCancelled: false
        ), "explicit stop must not continue")
        try expect(!NEMUVoiceAutoContinuePolicy.shouldRestart(
            shouldAutoContinue: true, hasError: true, isCancelled: false
        ), "failed turn must not continue")
        try expect(!NEMUVoiceAutoContinuePolicy.shouldRestart(
            shouldAutoContinue: true, hasError: false, isCancelled: true
        ), "cancelled turn must not continue")
        print("NEMU auto-continue policy checks: 4 passed")
    }

    private static func expect(_ condition: @autoclosure () -> Bool, _ message: String) throws {
        guard condition() else { throw CheckFailure.failed(message) }
    }

    enum CheckFailure: Error { case failed(String) }
}
