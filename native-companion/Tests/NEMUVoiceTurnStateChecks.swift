import Foundation

@main
enum NEMUVoiceTurnStateChecks {
    static func main() throws {
        try testNormalTurnTransitions()
        try testSecondTurnCanListenAfterSpeech()
        try testOutOfOrderTransitionsAreRejected()
        try testStopIsTerminalUntilReset()
        try testFailureIsTerminalUntilReset()
        try testFailureCannotOverrideStop()
        print("NEMU voice turn state checks: 7 passed")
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
        try expect(!state.beginTranscribing(), "idle must not jump to transcription")
        try expect(state.phase == .idle, "rejected transitions must preserve state")
    }

    private static func testStopIsTerminalUntilReset() throws {
        var state = NEMUVoiceTurnState()
        state.stop()
        try expect(!state.beginListening(), "stopped state must not restart implicitly")
        try expect(!state.beginTranscribing(), "stopped state must reject transcription")
        try expect(!state.beginThinking(), "stopped state must reject thinking")
        try expect(!state.beginSpeaking(), "stopped state must reject speech")
        state.reset()
        try expect(state.beginListening(), "explicit reset should allow a new session")
    }

    private static func testFailureIsTerminalUntilReset() throws {
        var state = NEMUVoiceTurnState()
        try expect(state.beginListening(), "test setup should listen")
        state.fail()
        try expect(state.phase == .failed, "failure state should be visible")
        try expect(!state.beginListening(), "failed state must not restart implicitly")
        try expect(!state.beginThinking(), "failed state must reject late AI callbacks")
        try expect(!state.beginSpeaking(), "failed state must reject late speech callbacks")
        state.reset()
        try expect(state.phase == .idle, "reset should clear failure state")
        try expect(state.beginListening(), "reset should allow a new session")
    }

    private static func testFailureCannotOverrideStop() throws {
        var state = NEMUVoiceTurnState()
        state.stop()
        state.fail()
        try expect(state.phase == .stopped, "late failure must not overwrite explicit stop")
    }

    enum CheckFailure: Error { case failed(String) }
}
