import Foundation

/// Pure, sample-rate-independent voice activity detector for PCM frame timing.
struct NEMUVoiceActivityDetector {
    enum Event: Equatable {
        case speechStarted
        case continueCapture
        case endOfSpeech
        case noSpeechTimeout
        case maximumDuration
    }

    private let rmsThreshold: Float
    private let silenceLimit: TimeInterval
    private let noSpeechLimit: TimeInterval
    private let maximumDuration: TimeInterval
    private(set) var speechDetected = false
    private(set) var silentDuration: TimeInterval = 0
    private(set) var noSpeechDuration: TimeInterval = 0
    private(set) var captureDuration: TimeInterval = 0
    private(set) var hasFinishedCapture = false

    init(
        rmsThreshold: Float = 0.005,
        silenceLimit: TimeInterval = 4.0,
        noSpeechLimit: TimeInterval = 15.0,
        maximumDuration: TimeInterval = 45.0
    ) {
        self.rmsThreshold = rmsThreshold
        self.silenceLimit = silenceLimit
        self.noSpeechLimit = noSpeechLimit
        self.maximumDuration = maximumDuration
    }

    /// A 4-second pause window tolerates normal Japanese phrase breaks without
    /// making every short greeting wait eight seconds before finalization.
    /// The 45-second cap still bounds microphone and Speech resource usage.
    /// Speech framework partial text is stronger evidence than an amplitude threshold.
    /// Promote the turn to speech-detected when Japanese words are recognized, even if
    /// quiet microphone frames remain below the RMS threshold.
    mutating func confirmSpeechDetected() {
        guard !hasFinishedCapture else { return }
        speechDetected = true
        noSpeechDuration = 0
        silentDuration = 0
    }

    mutating func consume(level: Float, frameCount: Int, sampleRate: Double) -> Event? {
        // Audio tap callbacks can already be queued when stop() begins. Once a
        // terminal event is emitted, ignore every later frame until a new detector
        // is created for the next listening turn.
        guard !hasFinishedCapture else { return nil }
        guard level.isFinite, frameCount > 0, sampleRate.isFinite, sampleRate > 0 else {
            return nil
        }

        let duration = Double(frameCount) / sampleRate
        captureDuration += duration

        if level >= rmsThreshold {
            let isFirstSpeechFrame = !speechDetected
            speechDetected = true
            silentDuration = 0
            noSpeechDuration = 0
            if isFirstSpeechFrame { return .speechStarted }
        } else if speechDetected {
            silentDuration += duration
        } else {
            noSpeechDuration += duration
        }

        if speechDetected && silentDuration >= silenceLimit {
            hasFinishedCapture = true
            return .endOfSpeech
        }
        if !speechDetected && noSpeechDuration >= noSpeechLimit {
            hasFinishedCapture = true
            return .noSpeechTimeout
        }
        if captureDuration >= maximumDuration {
            hasFinishedCapture = true
            return .maximumDuration
        }
        return .continueCapture
    }
}
