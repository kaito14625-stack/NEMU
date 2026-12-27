import Foundation

/// Explicit lifecycle for one voice turn. This state machine is deliberately
/// independent of AVFoundation so its transitions can be regression-tested on CI.
struct NEMUVoiceTurnState: Equatable {
    enum Phase: Equatable {
        case idle
        case listening
        case transcribing
        case thinking
        case speaking
        case stopped
        case failed
    }

    private(set) var phase: Phase = .idle

    mutating func beginListening() -> Bool {
        guard phase == .idle || phase == .speaking else { return false }
        phase = .listening
        return true
    }

    mutating func beginTranscribing() -> Bool {
        guard phase == .listening else { return false }
        phase = .transcribing
        return true
    }

    mutating func beginThinking() -> Bool {
        guard phase == .transcribing else { return false }
        phase = .thinking
        return true
    }

    mutating func beginSpeaking() -> Bool {
        guard phase == .thinking else { return false }
        phase = .speaking
        return true
    }

    mutating func fail() {
        guard phase != .stopped else { return }
        phase = .failed
    }

    mutating func stop() {
        phase = .stopped
    }

    mutating func reset() {
        phase = .idle
    }
}
