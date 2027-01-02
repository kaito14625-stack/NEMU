import Foundation

/// Authenticated HTTPS adapter for the shared Web NEMU conversation engine.
///
/// The endpoint must be a TEST-only server route that invokes the exact same
/// orchestration as the browser chat. Authentication is injected at runtime;
/// no credential or provider key is compiled into the app.
actor NEMUURLSessionWebBrainTransport: NEMUWebBrainTransport {
    static let requestTimeout: TimeInterval = 25
    static let maximumResponseBytes = 64 * 1024

    private let endpoint: URL
    private let tokenProvider: @Sendable () async throws -> String
    private let session: URLSession

    init(
        endpoint: URL,
        session: URLSession = .shared,
        tokenProvider: @escaping @Sendable () async throws -> String
    ) throws {
        guard endpoint.scheme?.lowercased() == "https",
              endpoint.host != nil,
              endpoint.user == nil,
              endpoint.password == nil,
              endpoint.fragment == nil else {
            throw NEMUWebBrainHTTPError.invalidEndpoint
        }
        self.endpoint = endpoint
        self.session = session
        self.tokenProvider = tokenProvider
    }

    static func acceptsJSONContentType(_ value: String?) -> Bool {
        guard let value else { return false }
        let mediaType = value.split(separator: ";", maxSplits: 1, omittingEmptySubsequences: true)
            .first?
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased()
        return mediaType == "application/json"
    }

    func generateTurn(_ request: NEMUWebBrainTurnRequest) async throws -> NEMUWebBrainTurnResponse {
        try Task.checkCancellation()
        let token = try await tokenProvider()
        guard !token.isEmpty, token.count <= 4_096,
              !token.contains("\n"), !token.contains("\r") else {
            throw NEMUWebBrainHTTPError.invalidCredential
        }

        var urlRequest = URLRequest(url: endpoint, timeoutInterval: Self.requestTimeout)
        urlRequest.httpMethod = "POST"
        urlRequest.cachePolicy = .reloadIgnoringLocalCacheData
        urlRequest.setValue("application/json", forHTTPHeaderField: "Accept")
        urlRequest.setValue("application/json", forHTTPHeaderField: "Content-Type")
        urlRequest.setValue("no-store", forHTTPHeaderField: "Cache-Control")
        urlRequest.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        urlRequest.httpBody = try JSONEncoder().encode(request)

        let (data, response): (Data, URLResponse)
        do {
            (data, response) = try await session.data(for: urlRequest)
        } catch is CancellationError {
            throw CancellationError()
        } catch {
            throw NEMUWebBrainHTTPError.networkUnavailable
        }
        try Task.checkCancellation()

        guard let http = response as? HTTPURLResponse else {
            throw NEMUWebBrainHTTPError.invalidHTTPResponse
        }
        guard http.statusCode != 401 && http.statusCode != 403 else {
            throw NEMUWebBrainHTTPError.authenticationRejected
        }
        guard http.statusCode == 200 else {
            throw NEMUWebBrainHTTPError.serverRejected(http.statusCode)
        }
        guard data.count <= Self.maximumResponseBytes else {
            throw NEMUWebBrainHTTPError.responseTooLarge
        }
        guard Self.acceptsJSONContentType(http.value(forHTTPHeaderField: "Content-Type")) else {
            throw NEMUWebBrainHTTPError.invalidContentType
        }

        let decoded: NEMUWebBrainTurnResponse
        do {
            decoded = try JSONDecoder().decode(NEMUWebBrainTurnResponse.self, from: data)
        } catch {
            throw NEMUWebBrainHTTPError.invalidPayload
        }
        try decoded.validate(for: request)
        return decoded
    }
}

enum NEMUWebBrainHTTPError: Error, Equatable, LocalizedError {
    case invalidEndpoint
    case invalidCredential
    case networkUnavailable
    case invalidHTTPResponse
    case authenticationRejected
    case serverRejected(Int)
    case responseTooLarge
    case invalidContentType
    case invalidPayload

    var errorDescription: String? {
        switch self {
        case .invalidEndpoint: return "Web版NEMUの接続先はHTTPSで設定してください。"
        case .invalidCredential: return "Web版NEMUの一時認証情報が不正です。"
        case .networkUnavailable: return "Web版NEMUに接続できませんでした。"
        case .invalidHTTPResponse: return "Web版NEMUから有効なHTTP応答がありません。"
        case .authenticationRejected: return "Web版NEMUの認証に失敗しました。"
        case .serverRejected(let status): return "Web版NEMUがリクエストを拒否しました（HTTP \(status)）。"
        case .responseTooLarge: return "Web版NEMUの応答サイズが上限を超えています。"
        case .invalidContentType: return "Web版NEMUの応答形式がJSONではありません。"
        case .invalidPayload: return "Web版NEMUの応答データを読み取れません。"
        }
    }
}
