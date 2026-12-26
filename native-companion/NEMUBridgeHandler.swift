import Foundation
import WebKit
import WidgetKit

/// Receives the privacy-limited presence envelope from nemu-native-companion-bridge.js.
/// Add this handler to WKUserContentController using the exact name "nemu".
final class NEMUBridgeHandler: NSObject, WKScriptMessageHandler {
    private let appGroupID = "group.com.example.nemu"
    private let allowedStates: Set<String> = ["idle", "user", "thinking", "reply", "speaking"]

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage) {
        // Only the trusted top-level TEST Pages document may publish widget state.
        let origin = message.frameInfo.securityOrigin
        guard message.name == "nemu",
              message.frameInfo.isMainFrame,
              message.frameInfo.request.url?.path == "/NEMU/test346.html",
              origin.host == "kaito14625-stack.github.io",
              origin.protocol == "https",
              let envelope = message.body as? [String: Any],
              envelope["schema"] as? String == "nemu.native-companion",
              envelope["type"] as? String == "presence",
              let payload = envelope["payload"] as? [String: Any],
              let state = payload["state"] as? String,
              allowedStates.contains(state) else {
            return
        }

        // Intentionally accept only a small state enum and timestamp. Never persist chat text,
        // memory, model prompts, generated answers, or microphone transcripts in the widget store.
        let milliseconds = (payload["updatedAt"] as? NSNumber)?.doubleValue
        let updatedAt = milliseconds.map { Date(timeIntervalSince1970: $0 / 1000.0) } ?? .now

        DispatchQueue.main.async {
            guard let defaults = UserDefaults(suiteName: self.appGroupID) else { return }
            defaults.set(state, forKey: "presenceState")
            defaults.set(updatedAt, forKey: "presenceUpdatedAt")
            WidgetCenter.shared.reloadTimelines(ofKind: "NEMUHomeCompanion")
        }
    }

    static func install(on controller: WKUserContentController,
                        handler: NEMUBridgeHandler) {
        controller.add(handler, name: "nemu")
    }
}