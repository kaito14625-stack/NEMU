import Foundation
import SwiftUI
import WebKit
import UIKit

private final class NEMUWeakScriptMessageHandler: NSObject, WKScriptMessageHandler {
    weak var host: NEMUCompanionHost?
    init(host: NEMUCompanionHost) { self.host = host }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        host?.userContentController(userContentController, didReceive: message)
    }
}

/// Native host for the NEMU TEST web experience.
@MainActor
final class NEMUCompanionHost: NSObject, ObservableObject, WKNavigationDelegate, WKUIDelegate {
    static let shared = NEMUCompanionHost()
    static let testURL = URL(string: "https://kaito14625-stack.github.io/NEMU/test346.html?source=homescreen")!

    @Published private(set) var webView: WKWebView?
    @Published private(set) var loadError: String?
    private var hasStartedInitialLoad = false
    private var pageReady = false
    private var memoryMessageHandler: NEMUWeakScriptMessageHandler?
    private var isGeneratingSharedReply = false
    // Stored type is erased because Swift disallows availability annotations on stored properties.
    private var headlessWebPageRuntime: AnyObject?

    func makeWebView() -> WKWebView {
        let configuration = WKWebViewConfiguration()
        let contentController = WKUserContentController()
        let memoryHandler = NEMUWeakScriptMessageHandler(host: self)
        memoryMessageHandler = memoryHandler
        contentController.add(memoryHandler, name: "nemuMemorySnapshot")
        contentController.add(memoryHandler, name: "nemuVoiceStatus")
        configuration.userContentController = contentController
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []

        let view = WKWebView(frame: .zero, configuration: configuration)
        view.navigationDelegate = self
        view.uiDelegate = self
        view.scrollView.contentInsetAdjustmentBehavior = .never
        webView = view
        return view
    }

    /// Starts the TEST page once. SwiftUI can call view lifecycle methods more than once.
    func loadTestExperience(force: Bool = false) {
        guard let webView else { return }
        guard force || !hasStartedInitialLoad else { return }
        hasStartedInitialLoad = true
        pageReady = false
        loadError = nil
        webView.load(URLRequest(url: Self.testURL,
                                cachePolicy: .reloadIgnoringLocalCacheData,
                                timeoutInterval: 30))
    }

    func retryTestExperience() {
        hasStartedInitialLoad = false
        loadTestExperience(force: true)
    }

    @available(iOS 26.0, *)
    private func makeHeadlessMessageHandler() -> WKScriptMessageHandler {
        let handler = NEMUWeakScriptMessageHandler(host: self)
        memoryMessageHandler = handler
        return handler
    }

    /// Execute a voice transcript through the exact Web NEMU page pipeline.
    /// The WKWebView is created in the app process and may be headless when a
    /// LiveActivityIntent invokes this method without presenting the app UI.
    /// Device verification is still required for WebGPU/background execution.
    func generateSharedWebBrainReply(transcript rawTranscript: String) async throws -> String {
        let transcript = rawTranscript.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !transcript.isEmpty, transcript.count <= 2_000 else {
            throw NEMUWebBrainRuntimeError.invalidTranscript
        }
        guard !isGeneratingSharedReply else {
            throw NEMUWebBrainRuntimeError.busy
        }
        isGeneratingSharedReply = true
        defer { isGeneratingSharedReply = false }

        let result: Any
        if #available(iOS 26.0, *) {
            let runtime: NEMUHeadlessWebPageRuntime
            if let existing = headlessWebPageRuntime as? NEMUHeadlessWebPageRuntime {
                runtime = existing
            } else {
                runtime = NEMUHeadlessWebPageRuntime(
                    messageHandler: makeHeadlessMessageHandler()
                )
                headlessWebPageRuntime = runtime
            }
            let nativeContext: Any
            if let snapshot = NEMUVoiceMemoryStore.shared.bridgePayload() {
                nativeContext = snapshot
            } else {
                nativeContext = NSNull()
            }
            do {
                result = try await runtime.submitTranscript(
                    transcript,
                    nativeContext: nativeContext,
                    pageURL: Self.testURL
                )
            } catch {
                // Recreate the page after navigation, content-process, or JavaScript failure.
                headlessWebPageRuntime = nil
                throw error
            }
        } else {
            // Older supported iOS versions retain the WKWebView bridge. The target iPhone
            // (iOS 26.2) uses WebPage, which Apple explicitly supports without a visible WebView.
            let view = webView ?? makeWebView()
            if !hasStartedInitialLoad || loadError != nil {
                loadTestExperience(force: true)
            }

            let deadline = Date.now.addingTimeInterval(180)
            while !pageReady {
                if let loadError {
                    throw NEMUWebBrainRuntimeError.pageLoadFailed(loadError)
                }
                guard Date.now < deadline else {
                    throw NEMUWebBrainRuntimeError.pageReadyTimeout
                }
                try await Task.sleep(for: .milliseconds(250))
            }

            let nativeContext: Any
            if let snapshot = NEMUVoiceMemoryStore.shared.bridgePayload() {
                nativeContext = snapshot
            } else {
                nativeContext = NSNull()
            }
            result = try await view.callAsyncJavaScript(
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
                // Let Web NEMU's sendMessage() choose its normal deterministic or
                // model-backed route. LLM.load() checks WebGPU only when required.
                // Exclude the current pending native user turn from hydration;
                // sendMessage() must append this utterance exactly once.
                const contextForRestore = nativeContext && nativeContext !== null
                    ? {
                        ...nativeContext,
                        nativeRecentTurns: Array.isArray(nativeContext.nativeRecentTurns)
                            ? nativeContext.nativeRecentTurns.filter((turn, index, turns) =>
                                !(index === turns.length - 1 && turn?.role === "user" &&
                                  String(turn?.text || "").trim() === transcript))
                            : nativeContext.nativeRecentTurns
                    }
                    : nativeContext;
                const memorySync = contextForRestore && contextForRestore !== null
                    ? api.syncNativeContext(contextForRestore)
                    : { mergedTurns: 0, mergedWebTurns: 0, mergedNativeTurns: 0 };
                const turn = await api.submitTranscript(transcript);
                return { ...turn, memorySync };
                """,
                arguments: [
                    "transcript": transcript,
                    "nativeContext": nativeContext
                ],
                in: nil,
                contentWorld: .page
            ) ?? NSNull()
        }

        let payload = result as? [String: Any]
        let memorySync = payload?["memorySync"] as? [String: Any]
        let mergedTurns = memorySync?["mergedTurns"] as? Int ?? 0
        await NEMUVoiceCaptureService.shared.publishConversationPhase(
            "thinking",
            message: "Web版NEMUから回答を受信しました（会話履歴同期：\(mergedTurns)件）。音声を準備しています…"
        )
        guard let payload,
              payload["answerEngine"] as? String == NEMUWebBrainTurnResponse.requiredAnswerEngine,
              let reply = payload["reply"] as? String,
              !reply.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
              reply.count <= NEMUWebBrainTurnResponse.maximumReplyCharacters,
              let conversationID = payload["conversationID"] as? String,
              !conversationID.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            throw NEMUWebBrainRuntimeError.invalidBridgeResponse
        }
        return reply.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Merge completed Home Screen voice turns into the visible in-app Web NEMU
    /// history when that page is available. The Safari browser remains a separate
    /// WebKit data store and is deliberately not represented as synchronized.
    func syncNativeVoiceHistoryToVisibleWebView(
        excludingPendingTranscript pendingTranscript: String? = nil
    ) async {
        guard pageReady, let view = webView,
              var snapshot = NEMUVoiceMemoryStore.shared.bridgePayload() else { return }
        // Do not hydrate the just-recognized pending user turn before sendMessage()
        // commits it. On a failed handoff, the caller syncs again without exclusion.
        if let pendingTranscript,
           var turns = snapshot["nativeRecentTurns"] as? [[String: Any]],
           let last = turns.last,
           last["role"] as? String == "user",
           (last["text"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) == pendingTranscript {
            turns.removeLast()
            snapshot["nativeRecentTurns"] = turns
        }
        do {
            _ = try await view.callAsyncJavaScript(
                """
                const api = window.NEMU_SHARED_WEB_BRAIN;
                if (!api || typeof api.syncNativeContext !== "function" ||
                    typeof api.diagnostics !== "function") {
                    throw new Error("Web NEMU history bridge is not ready.");
                }
                if (api.diagnostics().generationInProgress) {
                    return { deferred: true };
                }
                return api.syncNativeContext(snapshot);
                """,
                arguments: ["snapshot": snapshot],
                in: nil,
                contentWorld: .page
            )
        } catch {
            NSLog("NEMU TEST native voice history sync failed: %@", error.localizedDescription)
        }
    }

    /// The widget's deep link opens the TEST conversation page.
    /// Voice capture is started separately by AudioRecordingIntent without presenting this UI.
    func handle(url: URL) {
        guard url.scheme == "nemu", url.host == "conversation" else { return }
        if webView?.url == nil && !hasStartedInitialLoad {
            loadTestExperience()
        }
    }

    /// Accept snapshots only from the main frame of the trusted TEST origin.
    /// The data is written to the app's local Application Support storage and never uploaded.
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame,
              message.frameInfo.securityOrigin.host == Self.testURL.host,
              message.frameInfo.securityOrigin.protocol == "https" else { return }
        if message.name == "nemuVoiceStatus" {
            guard let payload = message.body as? [String: Any],
                  payload["kind"] as? String == "voiceStatus",
                  let phase = payload["phase"] as? String,
                  ["thinking", "reply", "speaking", "error"].contains(phase) else { return }
            let detail = String((payload["message"] as? String ?? "").prefix(180))
            Task { @MainActor in
                await NEMUVoiceCaptureService.shared.publishConversationPhase(
                    phase,
                    message: detail.isEmpty ? nil : detail
                )
            }
            return
        }
        guard message.name == "nemuMemorySnapshot" else { return }
        do {
            try NEMUVoiceMemoryStore.shared.save(messageBody: message.body)
        } catch {
            NSLog("NEMU local memory bridge could not save snapshot: %@", error.localizedDescription)
        }
    }

    /// Ask iOS to show its native permission prompt for microphone capture.
    /// Camera access is deliberately denied because NEMU voice chat needs audio only.
    @available(iOS 15.0, *)
    func webView(_ webView: WKWebView,
                 requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo,
                 type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        guard frame.isMainFrame,
              origin.host == Self.testURL.host,
              origin.protocol == "https",
              type == .microphone else {
            decisionHandler(.deny)
            return
        }
        decisionHandler(.prompt)
    }

    func webView(_ webView: WKWebView,
                 decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else {
            decisionHandler(.cancel)
            return
        }
        if url.scheme == "https", url.host == Self.testURL.host,
           url.path == Self.testURL.path {
            decisionHandler(.allow)
        } else if navigationAction.navigationType == .linkActivated,
                  ["https", "http", "mailto", "tel"].contains(url.scheme ?? "") {
            // Keep the native message bridge confined to the trusted TEST origin.
            UIApplication.shared.open(url)
            decisionHandler(.cancel)
        } else {
            decisionHandler(.cancel)
        }
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        pageReady = false
        loadError = nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        // Navigation completion alone does not prove the shared Web NEMU bridge
        // has been installed. Verify the exact API before accepting voice turns.
        webView.evaluateJavaScript(
            """
            (() => {
                const api = window.NEMU_SHARED_WEB_BRAIN;
                return !!api &&
                    api.version === 1 &&
                    api.answerEngine === "web-nemu-shared" &&
                    typeof api.syncNativeContext === "function" &&
                    typeof api.submitTranscript === "function" &&
                    typeof api.diagnostics === "function";
            })()
            """
        ) { [weak self] result, error in
            Task { @MainActor in
                guard let self else { return }
                if let error {
                    self.pageReady = false
                    self.loadError = "Web版NEMUの共通エンジン確認に失敗しました: " + error.localizedDescription
                    return
                }
                guard result as? Bool == true else {
                    self.pageReady = false
                    self.loadError = "Web版NEMUの共通回答エンジンが見つかりません。TEST版を再読み込みしてください。"
                    return
                }
                self.pageReady = true
                self.loadError = nil
                Task { @MainActor [weak self] in
                    await self?.syncNativeVoiceHistoryToVisibleWebView()
                }
            }
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        reportLoadFailure(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        reportLoadFailure(error)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        pageReady = false
        hasStartedInitialLoad = false
        loadError = "Web版NEMUのWebContentプロセスが終了しました。次の音声要求で再読み込みします。"
        NSLog("NEMU TEST WebContent process terminated; the next shared-brain request will reload the page.")
    }

    private func reportLoadFailure(_ error: Error) {
        let nsError = error as NSError
        // Ignore expected cancellations caused by a newer navigation.
        guard nsError.code != NSURLErrorCancelled else { return }
        pageReady = false
        loadError = "NEMU TESTを読み込めませんでした。通信状態を確認して再試行してください。"
        NSLog("NEMU TEST web load failed (%@): %@", nsError.domain, nsError.localizedDescription)
    }


}

private enum NEMUWebBrainRuntimeError: LocalizedError {
    case invalidTranscript
    case busy
    case pageReadyTimeout
    case pageLoadFailed(String)
    case invalidBridgeResponse

    var errorDescription: String? {
        switch self {
        case .invalidTranscript:
            return "Web版NEMUに渡す音声認識文が空、または長すぎます。"
        case .busy:
            return "Web版NEMUは別の回答を生成中です。"
        case .pageReadyTimeout:
            return "Web版NEMUの共通エンジン初期化が180秒以内に完了しませんでした。"
        case .pageLoadFailed(let reason):
            return reason
        case .invalidBridgeResponse:
            return "Web版NEMUから共通エンジンの有効な回答を受け取れませんでした。"
        }
    }
}
