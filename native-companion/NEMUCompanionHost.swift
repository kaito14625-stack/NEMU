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
    static let testURL = URL(string: "https://kaito14625-stack.github.io/NEMU/test346.html?source=homescreen")!

    @Published private(set) var webView: WKWebView?
    @Published private(set) var loadError: String?
    private var hasStartedInitialLoad = false
    private var pageReady = false
    private var memoryMessageHandler: NEMUWeakScriptMessageHandler?

    func makeWebView() -> WKWebView {
        let configuration = WKWebViewConfiguration()
        let contentController = WKUserContentController()
        let memoryHandler = NEMUWeakScriptMessageHandler(host: self)
        memoryMessageHandler = memoryHandler
        contentController.add(memoryHandler, name: "nemuMemorySnapshot")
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
        guard message.name == "nemuMemorySnapshot",
              message.frameInfo.isMainFrame,
              message.frameInfo.securityOrigin.host == Self.testURL.host,
              message.frameInfo.securityOrigin.protocol == "https" else { return }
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
        pageReady = true
        loadError = nil
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        reportLoadFailure(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        reportLoadFailure(error)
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
