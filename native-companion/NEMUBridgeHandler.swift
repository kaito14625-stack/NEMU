import Foundation
import WebKit
import WidgetKit

/// Receives the privacy-limited presence envelope from nemu-native-companion-bridge.js.
/// Add this handler to WKUserContentController using the exact name "nemu".
final class NEMUBridgeHandler: NSObject, WKScriptMessageHandler {
    private let appGroupID = "group.REPLACE_WITH_YOUR_NEMU_APP_GROUP"
    private let allowedStates: Set<String> = ["idle", "user", "thinking", "reply", "speaking"]

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage) {
        guard message.name == "nemu",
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