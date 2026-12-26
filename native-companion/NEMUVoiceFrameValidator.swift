import Foundation

/// Bounds and validates PCM frames before they are handed to a future network transport.
/// This does not capture microphone audio or send data.
struct NEMUVoiceFrameValidator: Sendable {
    enum ValidationError: Error, Equatable {
        case unsupportedFormat
        case emptyFrame
        case oversizedFrame
        case misalignedPCM
        case unexpectedSequence(expected: UInt64, received: UInt64)
        case sequenceExhausted
    }

    private(set) var nextSequence: UInt64 = 0
    private let maximumFrameDurationMilliseconds = 100

    mutating func validate(_ frame: Data, sequence: UInt64, format: NEMUVoiceAudioFormat) throws {
        guard format.isValid,
              [16_000, 24_000, 48_000].contains(format.sampleRateHz),
              format.encoding == .pcmS16LE else {
            throw ValidationError.unsupportedFormat
        }
        guard !frame.isEmpty else { throw ValidationError.emptyFrame }
        // A PCM frame must contain complete Int16 samples for every channel.
        // Checking only even byte counts would still admit half a stereo sample frame.
        let bytesPerSampleFrame = format.channelCount * MemoryLayout<Int16>.size
        guard frame.count.isMultiple(of: bytesPerSampleFrame) else {
            throw ValidationError.misalignedPCM
        }

        let bytesPerSecond = format.sampleRateHz * bytesPerSampleFrame
        let maximumBytes = bytesPerSecond * maximumFrameDurationMilliseconds / 1_000
        guard frame.count <= maximumBytes else { throw ValidationError.oversizedFrame }

        guard sequence == nextSequence else {
            throw ValidationError.unexpectedSequence(expected: nextSequence, received: sequence)
        }
        guard nextSequence < UInt64.max else { throw ValidationError.sequenceExhausted }
        nextSequence += 1
    }

    mutating func reset() {
        nextSequence = 0
    }
}
