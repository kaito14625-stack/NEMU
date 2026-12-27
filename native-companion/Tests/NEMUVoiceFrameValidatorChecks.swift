import Foundation

@main
struct NEMUVoiceFrameValidatorChecks {
    static func main() throws {
        let mono16k = NEMUVoiceAudioFormat(sampleRateHz: 16_000, channelCount: 1, encoding: .pcmS16LE)
        let stereo48k = NEMUVoiceAudioFormat(sampleRateHz: 48_000, channelCount: 2, encoding: .pcmS16LE)

        var valid = NEMUVoiceFrameValidator()
        try valid.validate(Data(repeating: 0, count: 640), sequence: 0, format: mono16k)
        precondition(valid.nextSequence == 1, "A valid frame must advance the sequence.")

        try expectFailure("empty frame") {
            var validator = NEMUVoiceFrameValidator()
            try validator.validate(Data(), sequence: 0, format: mono16k)
        }
        try expectFailure("unsupported sample rate") {
            var validator = NEMUVoiceFrameValidator()
            let unsupported = NEMUVoiceAudioFormat(sampleRateHz: 44_100, channelCount: 1, encoding: .pcmS16LE)
            try validator.validate(Data(repeating: 0, count: 640), sequence: 0, format: unsupported)
        }
        try expectFailure("stereo sample-frame alignment") {
            var validator = NEMUVoiceFrameValidator()
            try validator.validate(Data(repeating: 0, count: 2), sequence: 0, format: stereo48k)
        }
        try expectFailure("maximum frame duration") {
            var validator = NEMUVoiceFrameValidator()
            try validator.validate(Data(repeating: 0, count: 3_202), sequence: 0, format: mono16k)
        }
        try expectFailure("sequence gap") {
            var validator = NEMUVoiceFrameValidator()
            try validator.validate(Data(repeating: 0, count: 640), sequence: 1, format: mono16k)
        }

        print("NEMU voice frame validator checks passed (6 cases).")
    }

    private static func expectFailure(
        _ name: String,
        operation: () throws -> Void
    ) throws {
        do {
            try operation()
            throw CheckFailure.expectedFailure(name)
        } catch CheckFailure.expectedFailure {
            throw CheckFailure.expectedFailure(name)
        } catch {
            print("PASS: rejected \(name)")
        }
    }
}

enum CheckFailure: Error {
    case expectedFailure(String)
}
