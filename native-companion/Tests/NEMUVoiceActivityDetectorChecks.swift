import Foundation

@main
enum NEMUVoiceActivityDetectorChecks {
    static func main() throws {
        try testInvalidFramesAreIgnored()
        try testSpeechStartIsReportedOnce()
        try testSilenceTimeoutIsSampleRateIndependent()
        try testSpeechResetsSilenceTimer()
        try testNoSpeechTimeout()
        try testMaximumCaptureDuration()
        print("NEMU voice activity detector checks: 6 passed")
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
        for _ in 0..<120 {
            if detector.consume(level: 0, frameCount: frameCount, sampleRate: sampleRate) == .endOfSpeech {
                return detector.captureDuration
            }
        }
        throw CheckFailure.failed("silence timeout did not fire at sample rate \(sampleRate)")
    }

    private static func testSilenceTimeoutIsSampleRateIndependent() throws {
        let at16k = try endOfSpeechElapsedTime(sampleRate: 16_000, frameCount: 160)
        let at48k = try endOfSpeechElapsedTime(sampleRate: 48_000, frameCount: 480)
        try expect(abs(at16k - at48k) < 0.000_001,
                   "10ms frames at 16kHz and 48kHz must end at the same elapsed time")
        try expect(at16k >= 0.9 && at16k < 0.92,
                   "silence timeout should be close to 0.9 seconds")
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
        for _ in 0..<800 {
            event = detector.consume(level: 0, frameCount: 480, sampleRate: 48_000)
            if event == .noSpeechTimeout { break }
        }
        try expect(event == .noSpeechTimeout, "no-speech timeout must fire")
        try expect(detector.noSpeechDuration >= 7.5 && detector.noSpeechDuration < 7.51,
                   "no-speech timeout should be close to 7.5 seconds")
    }

    private static func testMaximumCaptureDuration() throws {
        var detector = NEMUVoiceActivityDetector()
        var event: NEMUVoiceActivityDetector.Event?
        for _ in 0..<3_200 {
            event = detector.consume(level: 0.02, frameCount: 480, sampleRate: 48_000)
            if event == .maximumDuration { break }
        }
        try expect(event == .maximumDuration, "maximum capture duration must stop capture")
        try expect(detector.captureDuration >= 30 && detector.captureDuration < 30.01,
                   "maximum capture duration should be close to 30 seconds")
    }

    enum CheckFailure: Error { case failed(String) }
}
