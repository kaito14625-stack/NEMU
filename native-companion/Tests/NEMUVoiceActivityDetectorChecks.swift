import Foundation

@main
enum NEMUVoiceActivityDetectorChecks {
    static func main() throws {
        try testInvalidFramesAreIgnored()
        try testSpeechStartIsReportedOnce()
        try testSilenceTimeoutIsSampleRateIndependent()
        try testSpeechResetsSilenceTimer()
        try testNoSpeechTimeout()
        try testRecognizedQuietSpeechPreventsNoSpeechTimeout()
        try testMaximumCaptureDuration()
        try testTerminalEventsAreLatched()
        print("NEMU voice activity detector checks: 8 passed")
    }

    private static func expect(_ condition: @autoclosure () -> Bool, _ message: String) throws {
        guard condition() else { throw CheckFailure.failed(message) }
    }

    private static func testInvalidFramesAreIgnored() throws {
        var detector = NEMUVoiceActivityDetector()
        try expect(detector.consume(level: 0, frameCount: 0, sampleRate: 16_000) == nil,
                   "empty frame must be ignored")
        try expect(detector.consume(level: .nan, frameCount: 160, sampleRate: 16_000) == nil,
                   "non-finite level must be ignored")
        try expect(detector.consume(level: 0, frameCount: 160, sampleRate: 0) == nil,
                   "invalid sample rate must be ignored")
        try expect(detector.consume(level: 0, frameCount: 160, sampleRate: .infinity) == nil,
                   "infinite sample rate must be ignored")
        try expect(detector.captureDuration == 0, "invalid frames must not advance elapsed time")
    }

    private static func testSpeechStartIsReportedOnce() throws {
        var detector = NEMUVoiceActivityDetector()
        try expect(detector.consume(level: 0.02, frameCount: 160, sampleRate: 16_000) == .speechStarted,
                   "first voiced frame must report speech start")
        try expect(detector.consume(level: 0.02, frameCount: 160, sampleRate: 16_000) == .continueCapture,
                   "subsequent voiced frames must continue")
    }

    private static func endOfSpeechElapsedTime(sampleRate: Double, frameCount: Int) throws -> TimeInterval {
        var detector = NEMUVoiceActivityDetector()
        _ = detector.consume(level: 0.02, frameCount: frameCount, sampleRate: sampleRate)
        for _ in 0..<1000 {
            if detector.consume(level: 0, frameCount: frameCount, sampleRate: sampleRate) == .endOfSpeech {
                return detector.captureDuration
            }
        }
        throw CheckFailure.failed("silence timeout did not fire at sample rate \\(sampleRate)")
    }

    private static func testSilenceTimeoutIsSampleRateIndependent() throws {
        let at16k = try endOfSpeechElapsedTime(sampleRate: 16_000, frameCount: 160)
        let at48k = try endOfSpeechElapsedTime(sampleRate: 48_000, frameCount: 480)
        try expect(abs(at16k - at48k) < 0.000_001,
                   "10ms frames at 16kHz and 48kHz must end at the same elapsed time")
        try expect(at16k >= 8.0 && at16k < 8.02,
                   "silence timeout should be close to 8 seconds (allowing frame-boundary rounding)")
    }

    private static func testSpeechResetsSilenceTimer() throws {
        var detector = NEMUVoiceActivityDetector()
        _ = detector.consume(level: 0.02, frameCount: 160, sampleRate: 16_000)
        for _ in 0..<50 {
            _ = detector.consume(level: 0, frameCount: 160, sampleRate: 16_000)
        }
        try expect(detector.silentDuration > 0.49 && detector.silentDuration < 0.51,
                   "silence timer should accumulate before renewed speech")
        try expect(detector.consume(level: 0.02, frameCount: 160, sampleRate: 16_000) == .continueCapture,
                   "renewed speech should continue the active turn")
        try expect(detector.silentDuration == 0, "renewed speech must reset the silence timer")
        for _ in 0..<50 {
            try expect(detector.consume(level: 0, frameCount: 160, sampleRate: 16_000) == .continueCapture,
                       "silence shorter than the threshold must not end the turn")
        }
    }

    private static func testNoSpeechTimeout() throws {
        var detector = NEMUVoiceActivityDetector()
        var event: NEMUVoiceActivityDetector.Event?
        for _ in 0..<1600 {
            event = detector.consume(level: 0, frameCount: 480, sampleRate: 48_000)
            if event == .noSpeechTimeout { break }
        }
        try expect(event == .noSpeechTimeout, "no-speech timeout must fire")
        try expect(detector.noSpeechDuration >= 15.0 && detector.noSpeechDuration < 15.01,
                   "no-speech timeout should be close to 15 seconds")
    }

    private static func testRecognizedQuietSpeechPreventsNoSpeechTimeout() throws {
        var detector = NEMUVoiceActivityDetector()
        // Simulate quiet PCM below the RMS threshold before Speech returns partial text.
        for _ in 0..<300 {
            _ = detector.consume(level: 0.004, frameCount: 480, sampleRate: 48_000)
        }
        try expect(detector.noSpeechDuration >= 2.9 && !detector.speechDetected,
                   "quiet frames should accumulate before recognized words arrive")

        detector.confirmSpeechDetected()
        try expect(detector.speechDetected && detector.noSpeechDuration == 0,
                   "recognized Japanese words must confirm speech and clear no-speech time")
        for _ in 0..<40 {
            _ = detector.consume(level: 0.004, frameCount: 480, sampleRate: 48_000)
        }
        detector.confirmSpeechDetected()
        try expect(detector.silentDuration == 0,
                   "a newly recognized phrase must reset the quiet-speech end timer")

        var event: NEMUVoiceActivityDetector.Event?
        for _ in 0..<1000 {
            event = detector.consume(level: 0.004, frameCount: 480, sampleRate: 48_000)
            if event == .endOfSpeech { break }
        }
        try expect(event == .endOfSpeech,
                   "quiet recognized speech must end through the silence path, not no-speech timeout")
    }

    private static func testMaximumCaptureDuration() throws {
        var detector = NEMUVoiceActivityDetector()
        var event: NEMUVoiceActivityDetector.Event?
        for _ in 0..<5_000 {
            event = detector.consume(level: 0.02, frameCount: 480, sampleRate: 48_000)
            if event == .maximumDuration { break }
        }
        try expect(event == .maximumDuration, "maximum capture duration must stop capture")
        try expect(detector.captureDuration >= 45 && detector.captureDuration < 45.01,
                   "maximum capture duration should be close to 45 seconds")
    }

    private static func testTerminalEventsAreLatched() throws {
        var silenceDetector = NEMUVoiceActivityDetector()
        _ = silenceDetector.consume(level: 0.02, frameCount: 160, sampleRate: 16_000)
        var silenceEvent: NEMUVoiceActivityDetector.Event?
        for _ in 0..<1000 {
            silenceEvent = silenceDetector.consume(level: 0, frameCount: 160, sampleRate: 16_000)
            if silenceEvent == .endOfSpeech { break }
        }
        try expect(silenceEvent == .endOfSpeech && silenceDetector.hasFinishedCapture,
                   "end-of-speech must latch capture as finished")
        let silenceDuration = silenceDetector.captureDuration
        try expect(silenceDetector.consume(level: 0.02, frameCount: 160, sampleRate: 16_000) == nil,
                   "queued speech frames must be ignored after end-of-speech")
        try expect(silenceDetector.captureDuration == silenceDuration,
                   "finished capture duration must remain frozen")

        var noSpeechDetector = NEMUVoiceActivityDetector()
        var noSpeechEvent: NEMUVoiceActivityDetector.Event?
        for _ in 0..<1100 {
            noSpeechEvent = noSpeechDetector.consume(level: 0, frameCount: 480, sampleRate: 48_000)
            if noSpeechEvent == .noSpeechTimeout { break }
        }
        try expect(noSpeechEvent == .noSpeechTimeout && noSpeechDetector.hasFinishedCapture,
                   "no-speech timeout must latch capture as finished")
        noSpeechDetector.confirmSpeechDetected()
        try expect(!noSpeechDetector.speechDetected && noSpeechDetector.hasFinishedCapture,
                   "late partial recognition must not revive a terminal capture")
        try expect(noSpeechDetector.consume(level: 0.02, frameCount: 480, sampleRate: 48_000) == nil,
                   "queued frames must be ignored after no-speech timeout")

        var maximumDetector = NEMUVoiceActivityDetector()
        var maximumEvent: NEMUVoiceActivityDetector.Event?
        for _ in 0..<5_000 {
            maximumEvent = maximumDetector.consume(level: 0.02, frameCount: 480, sampleRate: 48_000)
            if maximumEvent == .maximumDuration { break }
        }
        try expect(maximumEvent == .maximumDuration && maximumDetector.hasFinishedCapture,
                   "maximum duration must latch capture as finished")
        try expect(maximumDetector.consume(level: 0.02, frameCount: 480, sampleRate: 48_000) == nil,
                   "queued frames must be ignored after maximum duration")
    }

    enum CheckFailure: Error { case failed(String) }
}
