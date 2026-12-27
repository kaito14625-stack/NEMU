import Foundation

@main
enum NEMUVoiceSessionCoordinatorChecks {
    static func main() async throws {
        try await testRejectsEmptyPushToken()
        try await testEnforcesSessionAndTurnOrder()
        try await testRejectedFrameDoesNotConsumeSequence()
        try await testTransportFailureCanBeRetried()
        try await testFrameAndFinishFailuresPreserveRetryState()
        print("NEMU voice session coordinator checks: 6 passed")
    }

    private static func testRejectsEmptyPushToken() async throws {
        let transport = RecordingTransport()
        let coordinator = NEMUVoiceSessionCoordinator(transport: transport)
        do {
            try await coordinator.openSession(channelID: UUID(), ephemeralPushToken: Data())
            throw CheckFailure.expectedRejection("empty push token")
        } catch NEMUVoiceTransportError.invalidPushToken {
            // Expected: do not call transport with an empty ephemeral token.
        }
        let opened = await transport.openCount
        try expect(opened == 0, "empty token must not reach transport")
    }

    private static func testEnforcesSessionAndTurnOrder() async throws {
        let transport = RecordingTransport()
        let coordinator = NEMUVoiceSessionCoordinator(transport: transport)
        let format = NEMUVoiceAudioFormat(sampleRateHz: 16_000, channelCount: 1, encoding: .pcmS16LE)
        let frame = Data(repeating: 0, count: 640)

        try await expectRejected("begin before open") {
            try await coordinator.beginUserTurn()
        }
        try await coordinator.openSession(channelID: UUID(), ephemeralPushToken: Data([1, 2, 3]))
        // Closing an open session with no active turn is a legal transition.
        try await coordinator.closeSession()
        // Reopen after the legal close, then exercise the full turn lifecycle.
        try await coordinator.openSession(channelID: UUID(), ephemeralPushToken: Data([4]))
        try await coordinator.beginUserTurn()
        try await expectRejected("close while turn is active") {
            try await coordinator.closeSession()
        }
        try await coordinator.sendAudioFrame(frame, sequence: 0, format: format)
        try await coordinator.finishUserTurn()
        try await coordinator.closeSession()

        let counts = await transport.counts
        try expect(counts.open == 2 && counts.begin == 1 && counts.frames == 1 &&
                   counts.finish == 1 && counts.close == 2,
                   "transport calls must follow the serialized lifecycle")
    }

    private static func testRejectedFrameDoesNotConsumeSequence() async throws {
        let transport = RecordingTransport()
        let coordinator = NEMUVoiceSessionCoordinator(transport: transport)
        let format = NEMUVoiceAudioFormat(sampleRateHz: 16_000, channelCount: 1, encoding: .pcmS16LE)
        try await coordinator.openSession(channelID: UUID(), ephemeralPushToken: Data([1]))
        try await coordinator.beginUserTurn()

        try await expectRejected("sequence gap") {
            try await coordinator.sendAudioFrame(Data(repeating: 0, count: 640),
                                                  sequence: 1, format: format)
        }
        try await coordinator.sendAudioFrame(Data(repeating: 0, count: 640),
                                              sequence: 0, format: format)
        let frames = await transport.frameSequences
        try expect(frames == [0], "invalid frame must not advance the sequence")
        try await coordinator.finishUserTurn()
        try await coordinator.closeSession()
    }

    private static func testTransportFailureCanBeRetried() async throws {
        let transport = RecordingTransport()
        let coordinator = NEMUVoiceSessionCoordinator(transport: transport)
        try await coordinator.openSession(channelID: UUID(), ephemeralPushToken: Data([9]))
        await transport.setFailNextBegin()

        do {
            try await coordinator.beginUserTurn()
            throw CheckFailure.expectedRejection("transport failure")
        } catch RecordingTransport.TransportFailure.expected {
            // Coordinator must return to .open after a failed begin.
        }
        try await coordinator.beginUserTurn()
        try await coordinator.finishUserTurn()
        try await coordinator.closeSession()
        let counts = await transport.counts
        try expect(counts.begin == 2 && counts.finish == 1,
                   "a failed begin must leave the session retryable")
    }

    private static func testFrameAndFinishFailuresPreserveRetryState() async throws {
        let transport = RecordingTransport()
        let coordinator = NEMUVoiceSessionCoordinator(transport: transport)
        let format = NEMUVoiceAudioFormat(sampleRateHz: 16_000, channelCount: 1, encoding: .pcmS16LE)
        let frame = Data(repeating: 0, count: 640)

        try await coordinator.openSession(channelID: UUID(), ephemeralPushToken: Data([7]))
        try await coordinator.beginUserTurn()

        await transport.setFailNextFrame()
        do {
            try await coordinator.sendAudioFrame(frame, sequence: 0, format: format)
            throw CheckFailure.expectedRejection("frame transport failure")
        } catch RecordingTransport.TransportFailure.expected {
            // Failed sends must not advance the validator sequence.
        }
        try await coordinator.sendAudioFrame(frame, sequence: 0, format: format)

        await transport.setFailNextFinish()
        do {
            try await coordinator.finishUserTurn()
            throw CheckFailure.expectedRejection("finish transport failure")
        } catch RecordingTransport.TransportFailure.expected {
            // Failed finish must leave the turn active for retry.
        }
        try await coordinator.finishUserTurn()
        try await coordinator.closeSession()

        let counts = await transport.counts
        try expect(counts.frames == 1 && counts.finish == 2 && counts.close == 1,
                   "frame and finish failures must preserve retryable state")
    }

    private static func expectRejected(
        _ name: String,
        operation: () async throws -> Void
    ) async throws {
        do {
            try await operation()
            throw CheckFailure.expectedRejection(name)
        } catch is CheckFailure {
            throw CheckFailure.failed("\(name) was unexpectedly accepted")
        } catch {
            // Any transport/state validation error is an expected rejection here.
        }
    }

    private static func expect(_ condition: @autoclosure () -> Bool, _ message: String) throws {
        guard condition() else { throw CheckFailure.failed(message) }
    }

    enum CheckFailure: Error {
        case failed(String)
        case expectedRejection(String)
    }
}

private actor RecordingTransport: NEMUVoiceTransport {
    enum TransportFailure: Error {
        case expected
    }

    private(set) var openCount = 0
    private(set) var beginCount = 0
    private(set) var frameSequences: [UInt64] = []
    private(set) var finishCount = 0
    private(set) var closeCount = 0
    private var failNextBegin = false
    private var failNextFrame = false
    private var failNextFinish = false

    func setFailNextBegin() {
        failNextBegin = true
    }

    func setFailNextFrame() {
        failNextFrame = true
    }

    func setFailNextFinish() {
        failNextFinish = true
    }

    var counts: (open: Int, begin: Int, frames: Int, finish: Int, close: Int) {
        (openCount, beginCount, frameSequences.count, finishCount, closeCount)
    }

    func openSession(channelID: UUID, ephemeralPushToken: Data) async throws {
        openCount += 1
    }

    func beginUserTurn() async throws {
        beginCount += 1
        if failNextBegin {
            failNextBegin = false
            throw TransportFailure.expected
        }
    }

    func sendAudioFrame(_ frame: Data, sequence: UInt64) async throws {
        if failNextFrame {
            failNextFrame = false
            throw TransportFailure.expected
        }
        frameSequences.append(sequence)
    }

    func finishUserTurn() async throws {
        finishCount += 1
        if failNextFinish {
            failNextFinish = false
            throw TransportFailure.expected
        }
    }

    func closeSession() async {
        closeCount += 1
    }
}
