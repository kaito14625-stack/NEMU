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
        try testRoutesMechanicalEngineeringRequests()
        try testRoutesLiveInformationWithoutInventingResults()
        try testRoutesExplicitCalculations()
        try testKeepsOrdinaryConversationNatural()
        print("NEMU voice turn state and intent checks: 10 passed")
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

    private static func testRoutesMechanicalEngineeringRequests() throws {
        let intent = NEMUVoiceIntentRouter.intent(for: "シーブ軸の曲げ応力を計算して")
        try expect(intent == .mechanicalEngineering, "mechanical design request should route to engineering guidance")
        let instructions = NEMUVoiceIntentRouter.instructions(for: "シーブ軸の曲げ応力を計算して")
        try expect(instructions.contains("単位換算") && instructions.contains("最小限"), "engineering guidance should require unit checks and minimum missing inputs")
    }

    private static func testRoutesLiveInformationWithoutInventingResults() throws {
        let intent = NEMUVoiceIntentRouter.intent(for: "明日の大阪の天気を教えて")
        try expect(intent == .currentInformation, "weather request should route to live-information limitation")
        let instructions = NEMUVoiceIntentRouter.instructions(for: "明日の大阪の天気を教えて")
        try expect(instructions.contains("ライブ検索") && instructions.contains("知っているふりをせず"), "live information must not be fabricated without a connected skill")
    }

    private static func testRoutesExplicitCalculations() throws {
        try expect(
            NEMUVoiceIntentRouter.intent(for: "100 + 200 を計算して") == .calculation,
            "explicit arithmetic requests should route to calculation guidance"
        )
        let instructions = NEMUVoiceIntentRouter.instructions(for: "100 + 200 を計算して")
        try expect(
            instructions.contains("代入") && instructions.contains("次元整合"),
            "calculation guidance should require a traceable substitution and dimensional check"
        )
    }

    private static func testKeepsOrdinaryConversationNatural() throws {
        let intent = NEMUVoiceIntentRouter.intent(for: "今日は少し疲れたよ")
        try expect(intent == .generalConversation, "ordinary conversation should not be forced into a specialist route")
        try expect(NEMUVoiceIntentRouter.instructions(for: "今日は少し疲れたよ").contains("親しみやすく"), "ordinary conversation should remain natural and friendly")
        try expect(NEMUVoiceIntentRouter.intent(for: "今の気分は少し落ち着いているよ") == .generalConversation, "personal feelings must not be routed as live information")
        try expect(NEMUVoiceIntentRouter.intent(for: "今何してる？") == .generalConversation, "casual present-tense questions must remain ordinary conversation")
    }

    enum CheckFailure: Error { case failed(String) }
}
