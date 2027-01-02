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
        try await loadIfNeeded(pageURL: pageURL)

        return try await page.callJavaScript(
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
            const gpu = navigator.gpu;
            const adapter = gpu && typeof gpu.requestAdapter === "function"
                ? await gpu.requestAdapter()
                : null;
            if (!diagnostics.webGPUAvailable || !adapter) {
                throw new Error("このWebPageではWebGPUアダプターを取得できません。Web版NEMUと同じ1.7B回答エンジンを起動できないため、音声回答を停止しました。");
            }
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
    }

    private func loadIfNeeded(pageURL: URL) async throws {
        guard !isLoaded else { return }

        let request = URLRequest(
            url: pageURL,
            cachePolicy: .reloadIgnoringLocalCacheData,
            timeoutInterval: 30
        )
        for try await _ in page.load(request) { }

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
        guard ready as? Bool == true else {
            throw NEMUHeadlessWebPageError.bridgeNotReady
        }
        isLoaded = true
    }
}

private enum NEMUHeadlessWebPageError: LocalizedError {
    case bridgeNotReady

    var errorDescription: String? {
        switch self {
        case .bridgeNotReady:
            return "ホーム画面用のWebPageでWeb版NEMU共通エンジンを確認できませんでした。"
        }
    }
}
