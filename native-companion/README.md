# NEMU Native Companion — TEST integration contract

This folder is the native iOS implementation scaffold for the requested Home Screen companion. GitHub Pages / PWA alone cannot install a WidgetKit extension or keep an interactive mascot floating over SpringBoard.

## Target experience

- NEMU's character is visible as a Home Screen widget.
- Tapping a widget action opens the NEMU iOS app at its conversation surface.
- A widget button invokes a supported App Intent to open chat or begin a voice session.
- The app embeds the existing TEST web experience in a WKWebView, allowing existing conversation, memory, and voice logic to be reused while native features are developed.
- Widget visuals are refreshed by WidgetKit timelines / app-driven reloads. They are not continuously animated or a permanently running chat surface.

## Files in this scaffold

- `NEMUWidget.swift`: WidgetKit timeline provider, character/state display, and two App Intents.
- `NEMUBridgeHandler.swift`: WKWebView message handler. Accepts only the five-state presence enum and timestamp, then asks WidgetKit to refresh.
- `NEMUCompanionHost.swift`: TEST app-side WKWebView host, URL routing, and one-shot App Group action delivery.
- `../nemu-native-companion-bridge.js`: TEST web-side bridge.
- The app must consume the App Group key `pendingNEMUAction` after the widget opens it, route to the conversation screen, and click the existing voice-start control only after the user explicitly requested it.

## Web-to-native bridge

The TEST page sends envelopes through a WKWebView script message handler named `nemu`. The native host registers it:

```swift
let controller = WKUserContentController()
let bridge = NEMUBridgeHandler()
NEMUBridgeHandler.install(on: controller, handler: bridge)
let configuration = WKWebViewConfiguration()
configuration.userContentController = controller
```

Only presence metadata is sent. Chat text, memory contents, microphone transcripts, and generated answers are deliberately excluded.

## Required Xcode project configuration

1. Create an iOS app target and a Widget Extension target.
2. Add `NEMUWidget.swift` to the Widget Extension target.
3. Add `NEMUBridgeHandler.swift` and `NEMUCompanionHost.swift` to the iOS app target. The bridge handler is retained by the WKWebView user-content controller.
4. Enable the same App Group capability on both targets, then replace `group.REPLACE_WITH_YOUR_NEMU_APP_GROUP` in all Swift files with the actual identifier.
5. Add the current NEMU home icon image to the widget extension asset catalog as `NEMUHomeIcon`.
6. Embed `NEMUCompanionHost` in the app UI, call `makeWebView()` and `loadTestExperience()`, and forward `.onOpenURL` to `handle(url:)` plus app activation to `handleAppBecameActive()`.
7. Sign, install, and validate on a physical iPhone. Microphone permission and foreground activation remain user-mediated.

## Platform boundaries

- WidgetKit widgets are system-rendered snapshots with scheduled / system-controlled refresh. They cannot host a permanently running JavaScript view or arbitrary continuous animation.
- A widget button can perform supported App Intent actions; it is not a general-purpose text input field.
- Microphone and live conversation transition into the app. A widget cannot continuously listen in the background.
- A PWA icon is not a WidgetKit widget. This native target is separate from the existing Pages deployment.
- No production page or production data is modified by this TEST scaffold.

## Validation status

The JavaScript bridge and existing TEST web source pass GitHub Actions validation. The three Swift files are integration scaffolds only: no Xcode project, App Group entitlement, asset catalog, signing profile, physical-device build, or installable widget exists yet. Swift compilation has not been run in this environment. The host source does not prove that App Intents, WKWebView microphone permissions, or widget refresh work on a device.
