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
- `NEMUBridgeHandler.swift`: WKWebView message handler. Accepts only the five-state presence enum and timestamp from the main-frame `/NEMU/test346.html` document on the exact HTTPS TEST host, then asks WidgetKit to refresh. Chat content and other paths cannot publish widget state.
- `NEMUCompanionHost.swift`: TEST app-side WKWebView host, URL routing, and one-shot App Group action delivery.
- `NEMUPushToTalkController.swift`: deferred research scaffold only; excluded from the first installable app target so the initial widget + WKWebView route does not depend on Apple's Push to Talk entitlement.
- `NEMUVoiceTransport.swift`: typed async transport contract for authenticated session setup, audio-frame upload, and turn completion. It has no configured backend implementation and must not be mistaken for working audio streaming.
- `NEMUVoiceFrameValidator.swift`: bounded PCM S16LE frame validation (supported sample rates, payload-size ceiling, alignment, and monotonic sequence checks) before a future transport accepts audio. It validates supplied bytes only; it does not access the microphone or transmit audio.
- `NEMUApp.swift` / `NEMUCompanionRootView.swift`: native SwiftUI app entry point and WKWebView container.
- `project.yml`: XcodeGen project definition for the app and WidgetKit extension.
- `NEMUApp-Info.plist` / `NEMUWidget-Info.plist`: URL scheme, microphone/speech privacy usage strings, and WidgetKit extension metadata.
- `NEMUApp.entitlements` / `NEMUWidget.entitlements`: matching App Group declarations only. The first installable route deliberately avoids the extra Push to Talk entitlement.
- `../nemu-native-companion-bridge.js`: TEST web-side bridge.
- `../tests/nemu-native-companion-bridge.test.cjs`: Node-based behavior tests for the bridge command allowlist, control availability, and presence-only privacy.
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

The XcodeGen template currently uses placeholder identifiers `com.example.nemu`, `com.example.nemu.widget`, and `group.com.example.nemu`. Replace these with identifiers registered to the eventual Apple Developer team before device signing. Both entitlement files and all three Swift App Group constants must use the exact same registered App Group ID.

### Build the native TEST project on a Mac

1. Install Xcode and XcodeGen (`brew install xcodegen`).
2. In this folder run `xcodegen generate --spec project.yml`.
3. Open `NEMU.xcodeproj`, select the NEMU scheme, choose an iPhone simulator, and build.
4. For a physical iPhone, select the correct Apple Development team, register the App Group for both targets, and configure signing/provisioning before installing.

GitHub Actions runs one unsigned generic `iphoneos` build on a hosted macOS runner whenever `native-companion/**` changes. The simulator build was removed from the shortest install path so CI spends its build time on the physical-device architecture. The workflow is intended to produce `NEMU.app` as a short-lived CI artifact for a later signing handoff. An unsigned `.app` cannot be installed on an iPhone. Neither build signs, installs, nor tests on the user's physical device. The current app embeds the TEST Pages URL; it does not yet bundle the web app offline.

## Platform boundaries

- WidgetKit widgets are system-rendered snapshots with scheduled / system-controlled refresh. They cannot host a permanently running JavaScript view or arbitrary continuous animation.
- A widget button can perform supported App Intent actions; it is not a general-purpose text input field.
- Microphone permission is requested only for the main frame on the exact trusted HTTPS TEST host, and only for microphone capture; camera capture is denied. Live conversation transitions into the app. A widget cannot continuously listen in the background.
- A PWA icon is not a WidgetKit widget. This native target is separate from the existing Pages deployment.
- No production page or production data is modified by this TEST scaffold.

## Validation status

The JavaScript bridge and existing TEST web source pass GitHub Actions source validation. A Node-based bridge behavior test is also wired into CI to exercise the allowed commands, missing/disabled controls, and presence-only payload privacy. An XcodeGen project definition, SwiftUI app host, WidgetKit extension, App Group entitlement files, URL route, and hosted macOS simulator plus generic `iphoneos` build workflow are present. The bundle IDs and App Group are placeholders. Until the hosted macOS iPhone-device build succeeds, compilation remains unverified; even a successful simulator build will not prove physical-device signing, microphone permission, App Intent launch, or real widget refresh.

## Push to Talk investigation — TEST scaffold

Apple's PushToTalk framework is the strongest documented route for system-mediated audio controls outside the app UI. The repository retains a PushToTalk research scaffold, but it is intentionally excluded from the first native app build. The initial delivery path is the simpler widget → app → existing WKWebView voice interface.

Important boundaries:
- A person must join a PTT channel while the app is in the foreground with explicit interaction.
- The system activates the audio session; NEMU must wait for the delegate activation callback before capturing audio.
- The app must provide its own audio encoding/streaming and backend service.
- Incoming AI audio requires an authenticated backend and APNs Push-to-Talk notifications using the ephemeral token. The token must not be treated as a permanent device token or stored as a durable credential.
- The first native app target does not request Push to Talk background mode, Push to Talk entitlement, or APNs credentials. Those are deferred because the current goal is to get a basic widget + app + foreground microphone flow installed and tested first.
- The current small-widget voice action still opens the app. It is not evidence that a home-screen widget can directly record audio.
- The PTT service status intentionally remains `connecting` until a real authenticated backend is attached. The transport protocol defines the future integration boundary only; no audio frames are currently captured, uploaded, or played back.

The immediate engineering gate is a successful hosted Xcode simulator and generic iPhone build of the reduced app target. Push to Talk can be reconsidered only after the basic native app is installed and the foreground voice path is proven.


### Deferred Push to Talk research (TEST)

Push-to-Talk is not part of the initial build target. The research source remains fail-closed: incoming remote participation must remain disabled until a backend signature and channel binding can be verified.


### Voice session coordinator (TEST)

`NEMUVoiceSessionCoordinator` is retained as a future transport contract and is not on the first installable voice path. It does not capture microphone audio, play AI audio, authenticate a backend, or provide a working PTT service.
