import Foundation

@main
enum NEMUVoiceSpeechDurationPolicyChecks {
    static func main() throws {
        try expect(NEMUVoiceSpeechDurationPolicy.timeout(forCharacterCount: 0) == 45,
                   "short replies must retain a 45-second safety floor")
        try expect(NEMUVoiceSpeechDurationPolicy.timeout(forCharacterCount: 150) == 45,
                   "ordinary short replies must retain the minimum timeout")
        try expect(NEMUVoiceSpeechDurationPolicy.timeout(forCharacterCount: 300) == 75,
                   "long replies must receive a proportionally longer timeout")
        try expect(NEMUVoiceSpeechDurationPolicy.timeout(forCharacterCount: 1_000) == 180,
                   "watchdog must be capped at three minutes")
        try expect(NEMUVoiceSpeechDurationPolicy.timeout(forCharacterCount: -10) == 45,
                   "negative lengths must be treated as empty")
        print("NEMU voice speech duration policy checks: 5 passed")
    }

    private static func expect(_ condition: @autoclosure () -> Bool, _ message: String) throws {
        guard condition() else { throw CheckFailure.failed(message) }
    }

    enum CheckFailure: Error { case failed(String) }
}
