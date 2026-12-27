import Foundation

@main
enum NEMUVoiceTurnStateChecks {
    static func main() throws {
        try testNormalTurnTransitions()
        try testSecondTurnCanListenAfterSpeech()
        try testOutOfOrderTransitionsAreRejected()
        try testStopIsTerminalUntilReset()
        try testFailureCanBeReset()
        print("NEMU voice turn state checks: 5 passed")
    }

    private static func expect(_ condition: @autoclosure () -> Bool, _ message: String) throws {
        guard condition() else { throw CheckFailure.failed(message) }
    }

    private static func testNormalTurnTransitions() throws {
        var state = NEMUVoiceTurnState()
        try expect(state.beginListening(), "idle should begin listening")
        try expect(state.beginTranscribing(), "listening should transcribe")
        try expect(state.beginThinking(), "transcribing should think")
        try expect(state.beginSpeaking(), "thinking should speak")
        try expect(state.phase == .speaking, "turn should finish in speaking")
    }

    private static func testSecondTurnCanListenAfterSpeech() throws {
        var state = NEMUVoiceTurnState()
        _ = state.beginListening()
        _ = state.beginTranscribing()
        _ = state.beginThinking()
        _ = state.beginSpeaking()
        try expect(state.beginListening(), "speaking should allow next listening turn")
        try expect(state.phase == .listening, "second turn should be listening")
    }

    private static func testOutOfOrderTransitionsAreRejected() throws {
        var state = NEMUVoiceTurnState()
        try expect(!state.beginThinking(), "idle must not jump to thinking")
        try expect(!state.beginSpeaking(), "idle must not jump to speaking")
        try expect(state.phase == .idle, "rejected transitions must preserve state")
    }

    private static func testStopIsTerminalUntilReset() throws {
        var state = NEMUVoiceTurnState()
        state.stop()
        try expect(!state.beginListening(), "stopped state must not restart implicitly")
        state.reset()
        try expect(state.beginListening(), "explicit reset should allow a new session")
    }

    private static func testFailureCanBeReset() throws {
        var state = NEMUVoiceTurnState()
        state.fail()
        try expect(state.phase == .failed, "failure state should be visible")
        state.reset()
        try expect(state.phase == .idle, "reset should clear failure state")
    }

    enum CheckFailure: Error { case failed(String) }
}
