import Foundation
import SwiftUI
import WebKit
import UIKit

/// Native host for the NEMU TEST web experience.
@MainActor
final class NEMUCompanionHost: NSObject, ObservableObject, WKNavigationDelegate, WKUIDelegate {
    static let appGroupID = "group.com.example.nemu"
    static let testURL = URL(string: "https://kaito14625-stack.github.io/NEMU/test346.html")!

    @Published private(set) var webView: WKWebView?
    @Published private(set) var loadError: String?
    private var pendingAction: String?
    private var hasStartedInitialLoad = false
    private var pageReady = false
    private var pendingActionAttempts = 0

    func makeWebView() -> WKWebView {
        let controller = WKUserContentController()
        let bridgeHandler = NEMUBridgeHandler()
        NEMUBridgeHandler.install(on: controller, handler: bridgeHandler)

        let configuration = WKWebViewConfiguration()
        configuration.userContentController = controller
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

    /// Call from the app's onOpenURL handler for nemu://conversation.
    func handle(url: URL) {
        guard url.scheme == "nemu", url.host == "conversation" else { return }
        pendingAction = consumePendingAction() ?? pendingAction ?? "open-chat"
        pendingActionAttempts = 0
        if webView?.url == nil && !hasStartedInitialLoad {
            loadTestExperience()
        } else {
            deliverPendingActionIfReady()
        }
    }

    /// Also consume actions when an App Intent activates the app.
    func handleAppBecameActive() {
        if let action = consumePendingAction() {
            pendingAction = action
            pendingActionAttempts = 0
            if webView?.url == nil && !hasStartedInitialLoad {
                loadTestExperience()
            } else {
                deliverPendingActionIfReady()
            }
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
        deliverPendingActionIfReady()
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

    private func consumePendingAction() -> String? {
        let defaults = UserDefaults(suiteName: Self.appGroupID)
        let action = defaults?.string(forKey: "pendingNEMUAction")
        let queuedAt = defaults?.object(forKey: "pendingNEMUActionAt") as? Date
        defaults?.removeObject(forKey: "pendingNEMUAction")
        defaults?.removeObject(forKey: "pendingNEMUActionAt")

        // Widget actions are short-lived commands, not durable tasks.
        // Drop stale or future-dated actions so an old tap cannot fire on a later app launch.
        guard ["open-chat", "start-voice"].contains(action ?? ""),
              let queuedAt else { return nil }
        let age = Date.now.timeIntervalSince(queuedAt)
        guard age >= 0, age <= 60 else { return nil }
        return action
    }

    private func deliverPendingActionIfReady() {
        guard pageReady, let action = pendingAction, let webView else { return }
        pendingActionAttempts += 1

        // The action is selected from a fixed allowlist; no user-provided script is interpolated.
        let script = """
        (() => {
            const bridge = window.NEMU_NATIVE_COMPANION_BRIDGE;
            if (!bridge || typeof bridge.receive !== 'function') {
                return JSON.stringify({ok:false,error:'bridge-unavailable'});
            }
            return JSON.stringify(bridge.receive({action:'\(action)'}));
        })()
        """
        webView.evaluateJavaScript(script) { [weak self] result, error in
            Task { @MainActor [weak self] in
                guard let self, self.pendingAction == action else { return }
                let accepted: Bool
                if error == nil,
                   let json = result as? String,
                   let data = json.data(using: .utf8),
                   let response = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
                    accepted = response["ok"] as? Bool == true
                } else {
                    accepted = false
                }

                if accepted {
                    self.pendingAction = nil
                    self.pendingActionAttempts = 0
                    NSLog("NEMU TEST native action delivered: %@", action)
                } else if self.pendingActionAttempts < 4 {
                    NSLog("NEMU TEST native action delivery retry %d/3: %@",
                          self.pendingActionAttempts, action)
                    Task { @MainActor [weak self] in
                        try? await Task.sleep(nanoseconds: 350_000_000)
                        self?.deliverPendingActionIfReady()
                    }
                } else {
                    self.pendingAction = nil
                    self.pendingActionAttempts = 0
                    NSLog("NEMU TEST native action abandoned after retries: %@ (error: %@, result: %@)",
                          action, error?.localizedDescription ?? "bridge-rejected", String(describing: result))
                }
            }
        }
    }
}
