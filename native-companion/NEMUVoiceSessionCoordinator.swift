import Foundation

/// Serializes voice transport operations and rejects frames outside an active user turn.
/// This coordinator does not capture audio, persist tokens, or provide a backend.
actor NEMUVoiceSessionCoordinator {
    private enum State {
        case closed, opening, open, startingTurn, inTurn, sendingFrame, finishingTurn, closing
    }

    private let transport: any NEMUVoiceTransport
    private var state: State = .closed
    private var validator = NEMUVoiceFrameValidator()

    init(transport: any NEMUVoiceTransport) {
        self.transport = transport
    }

    func openSession(channelID: UUID, ephemeralPushToken: Data) async throws {
        guard case .closed = state else {
            throw NEMUVoiceTransportError.invalidState("セッションは既に開始中、または終了処理中です。")
        }
        guard !ephemeralPushToken.isEmpty else {
            throw NEMUVoiceTransportError.invalidPushToken
        }
        state = .opening
        do {
            try await transport.openSession(channelID: channelID, ephemeralPushToken: ephemeralPushToken)
            state = .open
        } catch {
            state = .closed
            throw error
        }
    }

    func beginUserTurn() async throws {
        guard case .open = state else {
            throw NEMUVoiceTransportError.invalidState("音声セッションが開いていません。")
        }
        state = .startingTurn
        do {
            try await transport.beginUserTurn()
            validator.reset()
            state = .inTurn
        } catch {
            state = .open
            throw error
        }
    }

    func sendAudioFrame(_ frame: Data, sequence: UInt64, format: NEMUVoiceAudioFormat) async throws {
        guard case .inTurn = state else {
            throw NEMUVoiceTransportError.invalidState("送話ターン中ではありません。")
        }
        var candidate = validator
        try candidate.validate(frame, sequence: sequence, format: format)
        state = .sendingFrame
        do {
            try await transport.sendAudioFrame(frame, sequence: sequence)
            validator = candidate
            state = .inTurn
        } catch {
            state = .inTurn
            throw error
        }
    }

    func finishUserTurn() async throws {
        guard case .inTurn = state else {
            throw NEMUVoiceTransportError.invalidState("終了できる送話ターンがありません。")
        }
        state = .finishingTurn
        do {
            try await transport.finishUserTurn()
            validator.reset()
            state = .open
        } catch {
            state = .inTurn
            throw error
        }
    }

    func closeSession() async throws {
        guard case .open = state else {
            throw NEMUVoiceTransportError.invalidState("送話ターンを終了してからセッションを閉じてください。")
        }
        state = .closing
        await transport.closeSession()
        validator.reset()
        state = .closed
    }
}
