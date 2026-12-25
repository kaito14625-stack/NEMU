import Foundation
import SwiftUI
import WebKit

/// Minimal native host for the TEST web companion.
/// Add this file to the iOS app target, not the Widget Extension target.
@MainActor
final class NEMUCompanionHost: NSObject, ObservableObject, WKNavigationDelegate {
    static let appGroupID = "group.REPLACE_WITH_YOUR_NEMU_APP_GROUP"
    static let testURL = URL(string: "https://kaito14625-stack.github.io/NEMU/test346.html")!
    static let conversationURL = URL(string: "nemu://conversation")!

    @Published private(set) var webView: WKWebView?
    private var pendingAction: String?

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
        view.scrollView.contentInsetAdjustmentBehavior = .never
        webView = view
        return view
    }

    func loadTestExperience() {
        guard let webView else { return }
        webView.load(URLRequest(url: Self.testURL, cachePolicy: .reloadIgnoringLocalCacheData,
                                timeoutInterval: 30))
    }

    /// Call from the app's onOpenURL handler for nemu://conversation.
    func handle(url: URL) {
        guard url.scheme == "nemu", url.host == "conversation" else { return }
        pendingAction = consumePendingAction() ?? "open-chat"
        if webView?.url == nil {
            loadTestExperience()
        } else {
            deliverPendingActionIfReady()
        }
    }

    /// Also call once when the app becomes active, in case the App Intent opened it
    /// without delivering the custom URL on a particular iOS version.
    func handleAppBecameActive() {
        if let action = consumePendingAction() {
            pendingAction = action
            if webView?.url == nil { loadTestExperience() }
            else { deliverPendingActionIfReady() }
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        deliverPendingActionIfReady()
    }

    private func consumePendingAction() -> String? {
        let defaults = UserDefaults(suiteName: Self.appGroupID)
        let action = defaults?.string(forKey: "pendingNEMUAction")
        defaults?.removeObject(forKey: "pendingNEMUAction")
        guard ["open-chat", "start-voice"].contains(action ?? "") else { return nil }
        return action
    }

    private func deliverPendingActionIfReady() {
        guard let action = pendingAction, let webView else { return }
        pendingAction = nil
        // The action is selected from a fixed allowlist; no user-provided script is interpolated.
        let script = "window.NEMU_NATIVE_COMPANION_BRIDGE?.receive({action:'\(action)'})"
        webView.evaluateJavaScript(script) { _, error in
            if let error {
                NSLog("NEMU TEST native action delivery failed: %@", error.localizedDescription)
            }
        }
    }
}
