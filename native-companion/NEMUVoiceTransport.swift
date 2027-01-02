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

/// Text-turn contract for the shared Web NEMU brain.
/// This is intentionally separate from the lower-level PCM transport above:
/// speech recognition happens on device, while answer generation must happen
/// in the same Web NEMU engine used by the browser chat.
struct NEMUWebBrainTurnRequest: Codable, Sendable, Equatable {
    static let maximumTranscriptCharacters = 2_000

    let requestID: UUID
    let conversationID: String?
    let transcript: String

    init(requestID: UUID = UUID(), conversationID: String?, transcript: String) throws {
        let normalized = transcript.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !normalized.isEmpty,
              normalized.count <= Self.maximumTranscriptCharacters else {
            throw NEMUWebBrainContractError.invalidTranscript
        }
        if let conversationID,
           conversationID.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ||
           conversationID.count > 128 {
            throw NEMUWebBrainContractError.invalidConversationID
        }
        self.requestID = requestID
        self.conversationID = conversationID
        self.transcript = normalized
    }
}

struct NEMUWebBrainTurnResponse: Codable, Sendable, Equatable {
    static let requiredAnswerEngine = "web-nemu-shared"
    static let maximumReplyCharacters = 6_000

    let requestID: UUID
    let conversationID: String
    let answerEngine: String
    let reply: String

    func validate(for request: NEMUWebBrainTurnRequest) throws {
        let normalizedReply = reply.trimmingCharacters(in: .whitespacesAndNewlines)
        guard requestID == request.requestID else {
            throw NEMUWebBrainContractError.requestMismatch
        }
        guard !conversationID.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
              conversationID.count <= 128 else {
            throw NEMUWebBrainContractError.invalidConversationID
        }
        guard answerEngine == Self.requiredAnswerEngine else {
            throw NEMUWebBrainContractError.wrongAnswerEngine
        }
        guard !normalizedReply.isEmpty,
              normalizedReply.count <= Self.maximumReplyCharacters else {
            throw NEMUWebBrainContractError.invalidReply
        }
    }
}

/// An adapter must authenticate over HTTPS and call the shared Web NEMU
/// orchestration. It must never silently substitute a local or generic model.
protocol NEMUWebBrainTransport: Sendable {
    func generateTurn(_ request: NEMUWebBrainTurnRequest) async throws -> NEMUWebBrainTurnResponse
}

enum NEMUWebBrainContractError: Error, Equatable {
    case invalidTranscript
    case invalidConversationID
    case requestMismatch
    case wrongAnswerEngine
    case invalidReply
}

