import Foundation

@main
struct NEMUWebBrainContractChecks {
    static func main() throws {
        let requestID = UUID()
        let request = try NEMUWebBrainTurnRequest(
            requestID: requestID,
            conversationID: "conversation-123",
            transcript: "  エレベーターの設計について教えて  "
        )
        precondition(request.transcript == "エレベーターの設計について教えて")
        precondition(request.conversationID == "conversation-123")

        let valid = NEMUWebBrainTurnResponse(
            requestID: requestID,
            conversationID: "conversation-123",
            answerEngine: NEMUWebBrainTurnResponse.requiredAnswerEngine,
            reply: "設計条件を確認しましょう。"
        )
        try valid.validate(for: request)

        let wrongEngine = NEMUWebBrainTurnResponse(
            requestID: requestID,
            conversationID: "conversation-123",
            answerEngine: "apple-foundation-models",
            reply: "別エンジンの回答"
        )
        do {
            try wrongEngine.validate(for: request)
            fatalError("A local model response must not pass as the shared Web NEMU answer.")
        } catch NEMUWebBrainContractError.wrongAnswerEngine {
            print("PASS: rejects a non-Web-NEMU answer engine")
        }

        let mismatched = NEMUWebBrainTurnResponse(
            requestID: UUID(),
            conversationID: "conversation-123",
            answerEngine: NEMUWebBrainTurnResponse.requiredAnswerEngine,
            reply: "回答"
        )
        do {
            try mismatched.validate(for: request)
            fatalError("A stale or unrelated response must be rejected.")
        } catch NEMUWebBrainContractError.requestMismatch {
            print("PASS: rejects mismatched request IDs")
        }

        do {
            _ = try NEMUWebBrainTurnRequest(conversationID: nil, transcript: " \n ")
            fatalError("An empty transcript must be rejected.")
        } catch NEMUWebBrainContractError.invalidTranscript {
            print("PASS: rejects empty transcripts")
        }

        do {
            _ = try NEMUWebBrainTurnRequest(
                conversationID: nil,
                transcript: String(repeating: "あ", count: 2_001)
            )
            fatalError("An oversized transcript must be rejected.")
        } catch NEMUWebBrainContractError.invalidTranscript {
            print("PASS: rejects oversized transcripts")
        }

        do {
            _ = try NEMUURLSessionWebBrainTransport(
                endpoint: URL(string: "http://example.invalid/voice-turn")!,
                tokenProvider: { "test-token" }
            )
            fatalError("Insecure HTTP endpoints must be rejected.")
        } catch NEMUWebBrainHTTPError.invalidEndpoint {
            print("PASS: rejects non-HTTPS endpoints")
        }

        do {
            _ = try NEMUURLSessionWebBrainTransport(
                endpoint: URL(string: "https://user:password@example.invalid/voice-turn")!,
                tokenProvider: { "test-token" }
            )
            fatalError("Endpoints containing embedded credentials must be rejected.")
        } catch NEMUWebBrainHTTPError.invalidEndpoint {
            print("PASS: rejects embedded endpoint credentials")
        }

        precondition(NEMUURLSessionWebBrainTransport.acceptsJSONContentType("application/json"))
        precondition(NEMUURLSessionWebBrainTransport.acceptsJSONContentType("application/json; charset=utf-8"))
        precondition(!NEMUURLSessionWebBrainTransport.acceptsJSONContentType(nil))
        precondition(!NEMUURLSessionWebBrainTransport.acceptsJSONContentType("text/plain"))
        print("PASS: requires an explicit JSON response content type")

        let encoded = try JSONEncoder().encode(request)
        let decoded = try JSONDecoder().decode(NEMUWebBrainTurnRequest.self, from: encoded)
        precondition(decoded == request)
        print("PASS: request JSON round-trip")
        print("NEMU shared Web brain contract: 9 checks passed.")
    }
}
