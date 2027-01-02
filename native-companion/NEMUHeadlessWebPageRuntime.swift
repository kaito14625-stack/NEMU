import Foundation
import WebKit

/// iOS 26+ headless execution host for the exact TEST Web NEMU page.
/// Apple documents WebPage as usable without presenting a WebView; this removes
/// the unattached-WKWebView assumption from the Home Screen Live Activity path.
@available(iOS 26.0, *)
@MainActor
final class NEMUHeadlessWebPageRuntime {
    private let page: WebPage
    private var isLoaded = false

    init(messageHandler: WKScriptMessageHandler) {
        var configuration = WebPage.Configuration()
        let controller = WKUserContentController()
        controller.add(messageHandler, name: "nemuMemorySnapshot")
        configuration.userContentController = controller
        configuration.websiteDataStore = .default()
        page = WebPage(configuration: configuration)
    }

    func submitTranscript(
        _ transcript: String,
        nativeContext: Any,
        pageURL: URL
    ) async throws -> Any {
        await NEMUVoiceCaptureService.shared.publishConversationPhase(
            "thinking",
            message: "Web版NEMUを起動しています…"
        )
        try await loadIfNeeded(pageURL: pageURL)

        await NEMUVoiceCaptureService.shared.publishConversationPhase(
            "thinking",
            message: "Web版NEMUへ質問を引き渡しています…"
        )
        let result = try await page.callJavaScript(
            """
            const api = window.NEMU_SHARED_WEB_BRAIN;
            if (!api || typeof api.submitTranscript !== "function" ||
                typeof api.syncNativeContext !== "function" ||
                typeof api.diagnostics !== "function") {
                throw new Error("Web版NEMU共通エンジン、診断API、または共有メモリーAPIが公開されていません。");
            }
            const diagnostics = api.diagnostics();
            if (diagnostics.answerEngine !== "web-nemu-shared" ||
                diagnostics.modelID !== "Qwen3-1.7B-q4f16_1-MLC") {
                throw new Error("Web版NEMUの既定1.7Bモデル構成を確認できません。別の回答エンジンには切り替えません。");
            }
            // Do not gate every utterance on WebGPU. The existing sendMessage()
            // pipeline may answer greetings or deterministic requests without a model.
            // Model-backed turns perform their own WebGPU/adapter checks in LLM.load().
            if (nativeContext && nativeContext !== null) {
                api.syncNativeContext(nativeContext);
            }
            return await api.submitTranscript(transcript);
            """,
            arguments: [
                "transcript": transcript,
                "nativeContext": nativeContext
            ],
            in: nil,
            contentWorld: .page
        ) ?? NSNull()

        // Make the boundary between Web NEMU generation and native speech explicit.
        // The next native pipeline phase changes to "speaking" only after TTS is prepared.
        await NEMUVoiceCaptureService.shared.publishConversationPhase(
            "thinking",
            message: "Web版NEMUから回答を受信しました。音声を準備しています…"
        )
        return result
    }

    private func loadIfNeeded(pageURL: URL) async throws {
        guard !isLoaded else { return }

        let request = URLRequest(
            url: pageURL,
            cachePolicy: .reloadIgnoringLocalCacheData,
            timeoutInterval: 30
        )
        for try await _ in page.load(request) { }

        try await waitForBridgeReady()
        isLoaded = true
        await NEMUVoiceCaptureService.shared.publishConversationPhase(
            "thinking",
            message: "Web版NEMUの共通回答エンジンを確認しました。回答を生成しています…"
        )
    }

    /// WebPage navigation can finish before the page's deferred application
    /// scripts publish the shared-brain bridge. Wait briefly for that exact
    /// API instead of failing the first voice turn on a transient race.
    private func waitForBridgeReady() async throws {
        for _ in 0..<60 {
            let ready = try await page.callJavaScript(
                """
                const api = window.NEMU_SHARED_WEB_BRAIN;
                return !!api && api.version === 1 &&
                    api.answerEngine === "web-nemu-shared" &&
                    typeof api.submitTranscript === "function" &&
                    typeof api.syncNativeContext === "function" &&
                    typeof api.diagnostics === "function";
                """,
                in: nil,
                contentWorld: .page
            )
            if ready as? Bool == true {
                return
            }
            try await Task.sleep(for: .milliseconds(250))
        }
        throw NEMUHeadlessWebPageError.bridgeNotReady
    }
}

private enum NEMUHeadlessWebPageError: LocalizedError {
    case bridgeNotReady

    var errorDescription: String? {
        switch self {
        case .bridgeNotReady:
            return "ホーム画面用のWebPageでWeb版NEMU共通エンジンを15秒以内に確認できませんでした。"
        }
    }
}
