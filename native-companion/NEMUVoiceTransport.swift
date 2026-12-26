import Foundation

/// Audio transport boundary for the NEMU TEST companion.
///
/// Implementations must use authenticated TLS, must not persist the ephemeral
/// Push-to-Talk token, and must surface server failures to the caller.
/// This protocol deliberately contains no fake/local-success implementation.
protocol NEMUVoiceTransport: Sendable {
    func openSession(channelID: UUID, ephemeralPushToken: Data) async throws
    func beginUserTurn() async throws
    func sendAudioFrame(_ frame: Data, sequence: UInt64) async throws
    func finishUserTurn() async throws
    func closeSession() async
}

enum NEMUVoiceTransportError: Error, LocalizedError {
    case backendNotConfigured
    case sessionNotOpen
    case invalidAudioFrame
    case authenticationRejected
    case serverUnavailable
    case invalidPushToken
    case invalidState(String)

    var errorDescription: String? {
        switch self {
        case .backendNotConfigured:
            return "NEMU音声サーバーが未設定です。"
        case .sessionNotOpen:
            return "音声セッションが開始されていません。"
        case .invalidAudioFrame:
            return "音声データの形式が不正です。"
        case .authenticationRejected:
            return "音声サーバーの認証に失敗しました。"
        case .serverUnavailable:
            return "NEMU音声サーバーに接続できません。"
        case .invalidPushToken:
            return "一時的なPTT認証トークンがありません。"
        case .invalidState(let message):
            return message
        }
    }
}

/// Negotiated audio format metadata. The transport must reject unsupported
/// formats instead of silently reinterpreting PCM bytes.
struct NEMUVoiceAudioFormat: Sendable, Equatable {
    enum Encoding: String, Sendable {
        case pcmS16LE
    }

    let sampleRateHz: Int
    let channelCount: Int
    let encoding: Encoding

    var isValid: Bool {
        sampleRateHz > 0 && (1...2).contains(channelCount)
    }
}
