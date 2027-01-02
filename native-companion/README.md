# NEMU Native Companion — TEST integration contract

This folder is the native iOS implementation scaffold for the requested Home Screen companion. GitHub Pages / PWA alone cannot install a WidgetKit extension or keep an interactive mascot floating over SpringBoard.

## Target experience

- NEMU's character is visible as a Home Screen widget.
- The small and medium widget voice buttons invoke `AudioRecordingIntent` with `openAppWhenRun = false`; the intended path does not present the NEMU app UI.
- A separate widget surface tap can still open the TEST app through its URL route, but that fallback is not the voice-start path.
- The visible TEST app uses WKWebView for the web chat. On iOS 26+, the Home Screen voice path uses a separate headless WebKit `WebPage` so the app UI does not need to be presented; older supported iOS versions use the app-process WKWebView fallback.
- Widget visuals are refreshed by WidgetKit timelines / app-driven reloads. They are not continuously animated or a permanently running chat surface.

## Files in this scaffold

- `NEMUWidget.swift`: WidgetKit timeline provider, character/state display, voice-start and voice-stop App Intents, and Live Activity UI.
- `NEMUWidgetPresenceState.swift`: pure ActivityKit phase/freshness mapper used by the Home Screen widget and tested independently.
- `NEMUCompanionHost.swift`: shared TEST web-brain host, iOS 26 headless `WebPage` routing, older-iOS WKWebView fallback, and URL routing.
- `NEMUHeadlessWebPageRuntime.swift`: iOS 26+ headless WebKit runtime that loads the exact TEST page, hydrates native conversation context, and invokes `NEMU_SHARED_WEB_BRAIN.submitTranscript()`.
- `NEMUPushToTalkController.swift`: deferred research scaffold only; excluded from the first installable app target so the initial widget + WKWebView route does not depend on Apple's Push to Talk entitlement.
- `NEMUVoiceTransport.swift`: typed async transport contract for authenticated session setup, audio-frame upload, and turn completion. It has no configured backend implementation and must not be mistaken for working audio streaming.
- `NEMUVoiceFrameValidator.swift`: bounded PCM S16LE frame validation (supported sample rates, payload-size ceiling, alignment, and monotonic sequence checks) before a future transport accepts audio. It validates supplied bytes only; it does not access the microphone or transmit audio.
- `NEMUApp.swift` / `NEMUCompanionRootView.swift`: native SwiftUI app entry point and WKWebView container.
- `project.yml`: XcodeGen project definition for the app and WidgetKit extension.
- `NEMUApp-Info.plist` / `NEMUWidget-Info.plist`: URL scheme, microphone/speech privacy usage strings, and WidgetKit extension metadata.
- `../nemu-native-companion-bridge.js`: TEST web-side bridge.
- `../tests/nemu-native-companion-bridge.test.cjs`: Node-based behavior tests for the bridge command allowlist, control availability, and presence-only privacy.
- Native voice status is read from the system-owned ActivityKit Live Activity state. The native app/widget handoff no longer requires an App Group container.

## Native widget state handoff

The Home Screen widget reads the active `NEMUVoiceActivityAttributes` Live Activity through ActivityKit. Native voice-state changes request a WidgetKit timeline refresh; the widget never reads chat text, memory, transcripts, or generated replies. This removes the App Group entitlement from the first native voice path. WidgetKit still controls when the refreshed Home Screen snapshot is rendered.

## Required Xcode project configuration

The XcodeGen template uses TEST-specific bundle identifiers `com.kaito14625stack.nemu` and `com.kaito14625stack.nemu.widget`. The widget reads voice state from ActivityKit, so the first native voice path no longer requires an App Group entitlement. The identifiers still need to be registered and signed by the Apple team used for physical-device installation.

### Build the native TEST project on a Mac

1. Install Xcode and XcodeGen (`brew install xcodegen`).
2. In this folder run `xcodegen generate --spec project.yml`.
3. Open `NEMU.xcodeproj`, select the NEMU scheme, choose an iPhone simulator, and build.
4. For a physical iPhone, select the correct Apple Development team and configure signing/provisioning for both the app and widget extension before installing.

GitHub Actions runs an unsigned **Release** build for generic `iphoneos` on a hosted macOS runner whenever `native-companion/**` changes. The workflow verifies the arm64 executable, app and embedded widget bundle identifiers, minimum iOS version, and both Info.plist files, then uploads the unsigned `.app`, build logs, and a reproducibility manifest as 30-day artifacts. This proves that the Release app and WidgetKit extension compile and package for the iPhone device architecture. It does not sign, install, or test the app on the user's physical iPhone. An unsigned `.app` cannot be installed on an iPhone. The current app embeds the TEST Pages URL; it does not yet bundle the web app offline.

## Platform boundaries

- WidgetKit widgets are system-rendered snapshots with scheduled / system-controlled refresh. They cannot host a permanently running JavaScript view or arbitrary continuous animation.
- A widget button can perform supported App Intent actions; it is not a general-purpose text input field.
- Native widget voice capture is initiated through `AudioRecordingIntent` and a Live Activity without intentionally presenting the app UI. The headless WebPage loads the exact trusted HTTPS TEST page for answer generation. The visible app's WKWebView microphone permission is restricted to the trusted TEST origin; camera capture is denied. A widget is not an always-on microphone and iOS controls the recording/Live Activity lifecycle.
- A PWA icon is not a WidgetKit widget. This native target is separate from the existing Pages deployment.
- No production page or production data is modified by this TEST scaffold.

## Validation status

As of 2027-01-02, commit `51ed7aa01b5047a998197571b2356b0b79a3d0c9` passed the latest source-validation workflow (`53293969638`) and Pages deployment (`53293967522`). The native iOS Release build workflow `53293969699` also completed successfully. All native build, voice-frame validation, app/widget bundle verification, unsigned IPA packaging, manifest generation, and artifact-upload steps passed.

The build used Xcode 26.6 / iOS SDK 26.5 for `generic/platform=iOS`, architecture `arm64`, Release configuration. It produced:
- `NEMU-TEST-unsigned.ipa` (358,756 bytes; SHA-256 `f90e01e852429ffc3c1839c34b1122c3733f2def7b11df0972dcc270e58ea721`)
- The unsigned `.app` bundle with the embedded `NEMU Widget.appex`
- Build logs and a reproducibility / installation-status manifest

The IPA archive was independently inspected: it is a valid Payload-based ZIP containing app bundle ID `com.kaito14625stack.nemu` and widget bundle ID `com.kaito14625stack.nemu.widget`; both declare minimum iOS 18.0 and contain arm64 executables. The app declares Live Activities support and the audio background mode. The IPA is **unsigned and cannot be installed as-is**. These checks prove packaging and metadata integrity, not successful installation or runtime behavior on a physical iPhone.

The user's target device is iOS 26.2. The build manifest explicitly records that no signing/install route has yet been validated for this exact iOS 26.2 + WidgetKit package. Free Personal Team signatures generally expire after 7 days, and no Apple credentials are stored in GitHub. Do not assume an iOS 27+-specific alternative sideloading route applies to iOS 26.2. Before asking the user to install, establish a supported signing path for both the app and widget extension and provide precise, safe steps. Never request Apple passwords or 2FA codes in chat.

The latest source includes guarded voice-session startup, protection against late partial Speech callbacks, bounded Web NEMU handoff, explicit model/WebGPU failure diagnostics, and regression coverage for terminal recognition errors and calculation-intent routing. All of these remain source/build-verified only. Physical-device execution, headless WebPage WebGPU availability, Qwen3 1.7B initialization, widget-triggered microphone capture, Japanese transcription, spoken response, and multi-turn continuation remain unverified.

The current intended native voice path is: Home Screen WidgetKit `AudioRecordingIntent` -> Live Activity -> native `AVAudioEngine` -> on-device Japanese Speech recognition (required; no online recognition fallback) -> iOS 26+ headless WebKit `WebPage` loading the exact TEST `test346.html` -> `NEMU_SHARED_WEB_BRAIN.syncNativeContext()` -> `NEMU_SHARED_WEB_BRAIN.submitTranscript()` -> existing Web NEMU `sendMessage()` / Qwen3 1.7B routing -> native `AVSpeechSynthesizer` -> guarded next listening turn. On iOS versions below 26, the app-process WKWebView bridge is the fallback. The voice answer is not generated by Apple Foundation Models and does not use the unconfigured `NEMUVoiceTransport` protocol. The native microphone audio is processed by Apple's on-device Japanese Speech recognizer; the transcript and native context are handed to the TEST web page for the existing Web NEMU answer pipeline. Physical-device execution, WebGPU availability inside headless WebPage, model initialization, repeated turns, and data-flow behavior still require verification.

## Push to Talk investigation — TEST scaffold

Apple's PushToTalk framework is the strongest documented route for system-mediated audio controls outside the app UI. The repository retains a PushToTalk research scaffold, but it is intentionally excluded from the first native app build. The current TEST experiment is widget → system `AudioRecordingIntent` → native capture / on-device Japanese speech recognition → iOS 26 headless WebPage → existing Web NEMU answer engine → native TTS. The app-process WKWebView is the fallback on older supported iOS versions.

Important boundaries:
- A person must join a PTT channel while the app is in the foreground with explicit interaction.
- The system activates the audio session; NEMU must wait for the delegate activation callback before capturing audio.
- The app must provide its own audio encoding/streaming and backend service.
- Incoming AI audio requires an authenticated backend and APNs Push-to-Talk notifications using the ephemeral token. The token must not be treated as a permanent device token or stored as a durable credential.
- The first native app target does not request Push to Talk background mode, Push to Talk entitlement, or APNs credentials. Those are deferred because the current goal is to get a basic widget + app + foreground microphone flow installed and tested first.
- The current small and medium widget voice actions invoke `NEMUStartVoiceRecordingIntent` (`AudioRecordingIntent`) with `openAppWhenRun = false`; this is still source-level implementation until physical-device behavior is proven.
- The PTT service status intentionally remains `connecting`; it is a separate deferred research path. The `NEMUVoiceTransport` protocol defines a future authenticated audio-streaming boundary only and is not used by the current widget-to-Web-NEMU transcript handoff.

Verification gate A is now passed by hosted Xcode Release compilation for generic iPhoneOS, including the embedded widget. The next gate is B: invoke the recording intent from the Home Screen widget on a physical iPhone while confirming the app UI stays closed. This requires a signed installation and actual device execution; a hosted build cannot prove it. Push to Talk can be reconsidered only after the basic native app is installed and the foreground voice path is proven.


### Deferred Push to Talk research (TEST)

Push-to-Talk is not part of the initial build target. The research source remains fail-closed: incoming remote participation must remain disabled until a backend signature and channel binding can be verified.


### Voice session coordinator (TEST)

`NEMUVoiceSessionCoordinator` is retained as a future transport contract and is not on the first installable voice path. It does not capture microphone audio, play AI audio, authenticate a backend, or provide a working PTT service.


## 2026-12-27 direction change: widget-first, no app UI voice conversation

The product target has changed. The previous widget -> open app -> WKWebView voice flow is no longer the target experience. It may remain as a fallback/debug path, but it must not be described as completion of the user's requirement.

### Required end state

From a Home Screen widget interaction, without presenting the NEMU app UI:

1. Start microphone capture through a supported system-mediated App Intent.
2. Keep the recording session alive under the system's required recording lifecycle.
3. Transcribe Japanese speech and deliver it to the NEMU conversation engine.
4. Generate a reply and play spoken Japanese audio.
5. Continue listening/responding in a controlled conversational loop until the user explicitly stops it.
6. Show clear listening/thinking/speaking/stopped states in a Live Activity and provide a stop action.

The widget itself remains a system-rendered surface; do not attempt to run continuous JavaScript, a WebView, or an always-on microphone inside the widget extension.

### New implementation direction

- Make iOS 18+ the minimum native target for the first no-app-UI recording experiment, because Apple's AudioRecordingIntent is available from iOS 18.
- Replace the old openAppWhenRun = true voice-start assumption with a system App Intent conforming to AudioRecordingIntent and a corresponding ActivityKit Live Activity lifecycle. Do not claim the feature works until real recording is proven.
- Keep recording, speech recognition, AI turn orchestration, and speech playback in native services invoked by the system recording intent; do not depend on a WKWebView being visible or loaded.
- Reuse the existing TEST web app as the authoritative conversation engine. On iOS 26+, invoke it through headless WebKit `WebPage`; do not silently substitute Apple Foundation Models, another LLM, or a reduced prompt. A backend/audio-streaming transport is not required for this transcript handoff and remains a separate deferred design.
- Use an explicit state machine: idle -> requestingPermission -> starting -> listening -> transcribing -> thinking -> speaking -> listening; stop/error/interruption transitions must always close the audio session and end/update the Live Activity safely.
- Keep microphone capture and Japanese recognition on-device. The recognized transcript is passed to the exact TEST Web NEMU page and its existing answer pipeline. Do not upload raw microphone audio or introduce another external provider/backend without explicit approval and an authenticated, disclosed design.
- Treat app termination, permission denial, phone call/audio interruption, network loss, thermal/battery pressure, and Live Activity dismissal as first-class failure cases.

### Hard platform gate — do not overpromise

Apple documents that AudioRecordingIntent starts/modifies recording and that on iOS the app must start a Live Activity when recording begins and keep it active while recording, otherwise recording stops. Apple also documents that LiveActivityIntent can launch the app process without opening the app UI. These APIs establish a supported route to test background/no-UI recording; they do NOT by themselves guarantee an unlimited always-listening assistant, continuous background networking, or uninterrupted two-way AI conversation. Validate each stage on a physical iPhone before increasing the completion percentage.

### Verification gates

A. Compile the iOS 18+ native target and Live Activity/widget extension.
B. From a Home Screen widget tap, execute the recording intent while keeping the app UI unpresented.
C. Verify the system microphone indicator and actual captured audio; reject any success result without non-empty captured audio.
D. Keep the Live Activity alive for the recording session and verify stop/interruption cleanup.
E. Perform Japanese speech recognition without opening the app UI.
F. Produce and play one AI response without opening the app UI.
G. Complete multiple listen -> reply -> speak cycles, with a user-controlled stop, on a physical iPhone.

Only gate G counts as the requested experience being achieved. Until then, report the exact highest passed gate and keep overall progress unchanged. The existing app-open voice flow does not count toward these gates.


Architecture note: this document is the active TEST development direction as of 2026-12-27; no production files were changed.


## First native recording milestone (TEST, 2026-12-27)

The initial capture milestone originally discarded buffers. Subsequent TEST commits now append microphone PCM directly to Apple's Speech request, run Japanese transcription, pass the transcript to the native AI boundary, and speak successful replies with AVSpeechSynthesizer. The recording intent requests microphone permission and starts a Live Activity before capture. This remains source implementation until hosted iPhoneOS compilation and physical-iPhone tests pass.

The small and medium voice buttons invoke the AudioRecordingIntent path. A separate widget URL tap may open the app as a fallback, but no chat button is presented as the voice-start action.

Implementation note: the iOS 18 widget voice actions now invoke the native AudioRecordingIntent; the Live Activity provides an explicit stop control. This remains an unverified TEST capture prototype until the device build and physical-device checks pass.

Validation follow-up: the TEST source-validation contract now checks that widget voice buttons call NEMUStartVoiceRecordingIntent and that the capture/stop/Live Activity hooks remain present.

Source validation passed for the widget-first capture prototype on commit d554241a. Native iPhone compilation and physical-device execution remain pending; do not infer device support from source checks.


## Audio interruption recovery hardening (TEST, 2026-12-27)

The native capture prototype now observes AVAudioSession interruption-began and media-services-reset notifications. Either event routes through the same stop/cleanup path: observers are removed, the input tap and engine are stopped, the audio session is deactivated, and the Live Activity is ended. The engine is retained before `start()` so a startup failure can remove an installed input tap rather than leaving cleanup to object destruction. This is defensive lifecycle code, not proof of successful background recording or recovery on a physical iPhone.

Native lifecycle hardening is included in the current TEST revision; the latest hosted Release build and pure Swift lifecycle checks passed.


## Japanese speech / AI handoff / speech output integration (TEST, 2026-12-27)

- Added a native Speech-framework recognizer configured for `ja-JP`, with a separate speech-recognition permission request.
- Live microphone PCM buffers are appended directly to `SFSpeechAudioBufferRecognitionRequest`; no audio file is written. Current policy requires on-device Japanese recognition (`supportsOnDeviceRecognition` and `requiresOnDeviceRecognition = true`); if unavailable, the turn fails closed with no online speech-recognition fallback.
- Final Japanese transcripts are passed to a native AI-service protocol boundary.
- On iOS 26+, the current implementation routes the recognized transcript through the headless WebKit `WebPage` to the existing TEST Web NEMU bridge. The bridge verifies `answerEngine == web-nemu-shared` and model ID `Qwen3-1.7B-q4f16_1-MLC`, hydrates native context, then calls the existing `sendMessage()` route. The separate `NEMUVoiceTransport` backend protocol remains unconfigured and is not used.
- Added native Japanese `AVSpeechSynthesizer` output for replies returned by a future configured AI service.
- The native voice loop is integrated in source: on-device Japanese transcription, shared Web NEMU answer generation through the headless WebPage on iOS 26+, native AVSpeechSynthesizer playback, and guarded next-turn listening. The latest generic iPhoneOS Release build compiles and packages the app plus WidgetKit extension. Real microphone permission, widget-triggered no-UI execution, WebPage/WebGPU/model behavior, playback, and repeated turns still require physical-iPhone verification.

The Japanese speech integration is included in the native TEST target. VAD-based end-of-turn detection and the guarded next-turn restart were added later; only a successful non-cancelled reply may start another listening turn.


## Recognition finalization and widget execution hardening (TEST)

The native recognizer now has a 12-second final-result deadline after audio input ends. A late or missing Speech callback is reported as an explicit failure, the recognition task is cancelled, and the completion callback releases the Live Activity/audio session path. Empty transcripts are rejected instead of being treated as successful turns. The widget's AudioRecordingIntent explicitly declares that it should not open the NEMU app UI. Live Activity presence updates are throttled to every 100 input buffers rather than every 25 to reduce update churn. These changes are source-level safeguards; the hosted iOS build and physical-device no-UI behavior remain unverified.


### Native voice implementation status (TEST)

The native TEST voice path uses Apple's Speech framework for on-device Japanese transcription and, on iOS 26+, calls the exact Web NEMU page through headless WebKit `WebPage`. The page verifies the shared-brain bridge and expected Qwen3 1.7B model identity, merges native conversation context, and routes the transcript through its existing `sendMessage()` pipeline. Native AVSpeechSynthesizer reads the returned answer. VAD closes each spoken turn; after a successful reply and playback, the service attempts to start the next listening turn. Explicit stop, recognition failure, AI failure, and audio interruption prevent automatic restart. This reuses the Web TEST page's answer engine, but its browser localStorage is not the same store as Safari's separate browsing session; native conversation context is explicitly hydrated from the native store. Reliable Home Screen-only continuous conversation, headless WebGPU/model startup, and real speech output still require physical-iPhone verification.

The future network transport and frame validator are separate scaffolding. The validator now requires complete interleaved Int16 sample frames for the declared channel count; passing validation does not mean audio is captured or transmitted. A real authenticated backend, signed native app, registered bundle identifiers, and device testing are still required.


## Release build and signing handoff (TEST, 2026-12-27)

The hosted CI workflow successfully builds the Release configuration for generic iPhoneOS (arm64) using Xcode 26.6, verifies the executable architecture, checks that the WidgetKit extension is embedded, validates app/widget bundle identifiers and Info.plist files, and checks the minimum iOS deployment target. The unsigned app, build logs, and a commit/toolchain/SHA-256 handoff manifest are retained as 30-day artifacts. The resulting app is still unsigned and cannot be installed directly.

### What is needed to install on a physical iPhone

The TEST targets now use these distinct bundle identifiers:
- App bundle ID: `com.kaito14625stack.nemu`
- Widget bundle ID: `com.kaito14625stack.nemu.widget`

The App Group entitlement was removed from this first-install route; widget state is derived from ActivityKit instead. The Apple team used for signing still needs to register the app and extension identifiers.

For TestFlight or Ad Hoc distribution, an active Apple Developer Program membership is normally required. The Apple Developer account owner must register the app and extension identifiers, create matching provisioning profiles for both targets, and provide an Apple Development/Distribution certificate. Signing secrets must be added to the repository's GitHub Actions secrets only after the identifiers and profiles are ready. Never commit certificates, private keys, provisioning profiles, or passwords to source control. A successful unsigned CI build is not a signed IPA and is not installable.


## Hands-free turn loop hardening (TEST, 2026-12-27)

The voice capture service now uses a guarded turn-completion callback: after a non-empty Japanese transcript is processed, an AI reply is generated, and speech playback finishes, the capture service may create the next listening turn. The restart gate rejects explicit stop, cancellation, recognition failure, and AI failure. A pure policy test covers successful continuation and the three rejection cases. The Live Activity is currently ended and recreated between turns, so a brief state refresh/flicker is possible; WidgetKit refresh timing remains system-controlled. This is a source-level flow, not proof of an uninterrupted always-on assistant.

The small and medium Home Screen widget variants both switch between a voice-start action and a stop action based on the last published presence state. Presence older than five minutes or with an invalid future timestamp is treated as idle. WidgetKit may delay rendering, so the visible button can briefly lag the underlying recording state.


### Live Activity continuity hardening (TEST, 2026-12-27)

Successful voice turns now retain and update the existing Live Activity instead of ending it and immediately requesting a replacement. During the handoff, the existing Live Activity is updated in place, and the Home Screen widget reads its current phase through ActivityKit rather than a shared App Group store. Explicit stop, failed replies, cancellation, and next-turn startup failures still end the activity. This reduces a source-level UI gap; it does not establish that iOS will keep the recording intent alive indefinitely or that the flow works on a physical iPhone.

The start path also carries a session-generation token across asynchronous permission and recognizer setup. An explicit stop or audio interruption invalidates that token, preventing a delayed permission callback from resurrecting a microphone session after the user has stopped it.


### Privacy hardening: fail-closed local Japanese recognition (TEST, 2026-12-27)

The native Speech path now requires SFSpeechRecognizer.supportsOnDeviceRecognition and always sets requiresOnDeviceRecognition = true. If the iPhone cannot perform Japanese recognition locally, NEMU reports a clear error and does not silently fall back to Apple's network speech recognition. This is a privacy safeguard; local model availability and recognition quality still need physical-device verification.


## TEST build queue recovery and App Group removal (2026-12-28)

The native build workflow was updated to use the standard `macos-26` Apple Silicon hosted runner after repeated jobs remained unassigned on the Intel pool. GitHub Actions also showed unrelated Pages/Linux jobs queued, so the remaining delay is consistent with a hosted Actions scheduling backlog rather than an Xcode compile error. The build will be considered recovered only when a new run receives a runner and completes the Xcode build and artifact checks.

The first native install path no longer uses an App Group entitlement. Widget state is derived from the active ActivityKit Live Activity; the legacy WKWebView presence bridge and shared pending-action store were removed from the native target. This avoids requiring a shared-container capability merely to mirror the microphone session state. The app and extension still require valid signing/provisioning for device installation.

The latest code change is source-level only until the hosted iPhoneOS build passes. It does not prove that the widget extension can query the ActivityKit state on a physical device, nor that the AudioRecordingIntent works without opening the app UI.


## Signing and installation decision record (TEST, 2026-12-28)

### Current verified state

- The hosted macOS workflow builds the Release app and WidgetKit extension for `generic/platform=iOS` with `CODE_SIGNING_ALLOWED=NO`.
- The artifact is an unsigned `.app`, not an installable IPA.
- No Apple Development certificate, private key, provisioning profile, registered iPhone UDID, or Apple account credential is stored in this repository or required by the unsigned build.
- The current build pipeline therefore proves compilation and packaging only. It does not prove that the app can be installed or launched on an iPhone.

### Supported routes and blockers

1. **Free Personal Team + Xcode on a Mac (Apple-supported personal-device testing).** Apple explicitly allows personal-device installation without paid Apple Developer Program membership. Xcode signs the app and manages the Personal Team assets. Apple's current account documentation says Personal Team App IDs, registered devices, and provisioning profiles expire after 7 days; an app must be rebuilt/reinstalled after profile expiry. This route needs access to a Mac running Xcode and the physical iPhone for device registration/pairing. It is the lowest-cost supported native route, but it is not currently executable from an iPhone-only setup.
2. **GitHub-hosted macOS signing.** GitHub documents importing a signing certificate and provisioning profile into a macOS runner. This is a signing automation mechanism, not a source of signing identity. It still requires a valid Apple-issued certificate/private key and a provisioning profile that includes the target iPhone. A hosted runner cannot infer or manufacture a Personal Team device profile merely from an unsigned app. Do not enable this path until those prerequisites exist.
3. **Xcode Cloud.** Not a free workaround for the current constraints: Apple's setup documentation requires Apple Developer Program membership and an App Store Connect app record.
4. **Web/PWA installation.** The existing TEST Pages experience can be added to the iPhone Home Screen without native app signing, but it cannot install the WidgetKit extension, provide a native Live Activity, or replace the requested native Home Screen widget behavior. Keep this as a web fallback only; do not label it native completion.

### Security and policy rules

- Never request or commit the user's Apple Account password, certificate private key, API key, or provisioning profile in chat or source control.
- If signing credentials are ever introduced, use GitHub Actions encrypted secrets and ephemeral runner keychains; remove imported keychains/profiles at job completion.
- Do not use enterprise certificates, borrowed third-party signing identities, revoked certificates, jailbreak-only installation, or other methods that bypass Apple's intended personal-development/distribution model.
- Do not add a paid membership or paid cloud Mac service without explicit user approval.
- Keep all native signing work restricted to this TEST target. Production remains unchanged.

### Next viable milestone

The next genuine signing milestone requires access to a Mac with Xcode and the user's own iPhone for Personal Team registration/pairing, or another legitimate Apple-supported signing arrangement with a valid device-specific provisioning profile. Before signing, the mandatory Home Screen acceptance gate must also pass: the widget must invoke the no-UI recording path, use the exact shared Web NEMU engine, return Japanese speech, and complete repeated turns with explicit stop on the physical iPhone. Until both the device acceptance and legitimate signing prerequisites exist, continue improving the unsigned TEST build; do not fabricate a signed IPA or claim device installability.

### Official references

- Apple, Developer account overview / Personal Team limits: https://developer.apple.com/jp/help/account/basics/about-your-developer-account/
- Apple, Developer Program enrollment FAQ (personal-device install does not require paid membership): https://developer.apple.com/help/account/membership/program-enrollment/
- Apple, physical-device signing setup in Xcode: https://developer.apple.com/documentation/xcode/running-your-app-on-simulated-or-physical-devices
- Apple, Xcode Cloud prerequisites: https://developer.apple.com/documentation/xcode/setting-up-your-project-to-use-xcode-cloud
- GitHub, signing Xcode apps on macOS runners: https://docs.github.com/en/actions/how-tos/deploy/deploy-to-third-party-platforms/sign-xcode-applications


## Conditional signed TEST IPA pipeline (2026-12-28)

A separate manual-only workflow, `.github/workflows/nemu-native-ios-signing.yml`, defines the signing/export path without changing the normal unsigned validation workflow. It is deliberately not triggered by pushes and does not run unless a repository maintainer manually dispatches it.

The workflow expects these GitHub Actions secrets, created only after legitimate Apple-issued development assets exist:

- `APPLE_CERTIFICATE_P12_BASE64`: base64-encoded Apple Development certificate and private key exported as a password-protected PKCS#12 file.
- `APPLE_CERTIFICATE_PASSWORD`: password protecting that PKCS#12 file.
- `APPLE_TEAM_ID`: the 10-character Apple Team ID.
- `NEMU_APP_PROVISIONING_PROFILE_BASE64`: base64-encoded development provisioning profile for `com.kaito14625stack.nemu`.
- `NEMU_WIDGET_PROVISIONING_PROFILE_BASE64`: base64-encoded development provisioning profile for `com.kaito14625stack.nemu.widget`.
- `NEMU_DEVICE_UDID`: the exact UDID of the iPhone that will receive the development build.

The workflow validates profile CMS decoding, team IDs, exact bundle identifiers, the development-only `get-task-allow` entitlement, expiry, and that the exact configured iPhone UDID appears in both profiles. It also rejects accidental reuse of one profile UUID for both targets. Before Xcode archive, it extracts the leaf certificate from the supplied PKCS#12, rejects an expired certificate or a certificate whose subject Team ID does not match the configured team, and confirms that the certificate is explicitly authorized by the `DeveloperCertificates` list in both provisioning profiles. The one-time keychain password is generated randomly on the runner. It uses a temporary macOS keychain, manual per-target profile UUID settings, an Xcode archive, and a development IPA export. It verifies the IPA's app and embedded widget signatures, both Team IDs, and both bundle identifiers. After export it independently decodes the provisioning profiles embedded in the IPA, checks that Xcode embedded the exact expected profile UUIDs, verifies each profile's expiry, Team ID, App ID, development entitlement, target iPhone UDID, and authorization of the signing certificate, then compares the signed executable entitlements with the expected App IDs and development mode. The workflow uploads only the verified IPA for seven days and removes only the exact profile files imported by this job (rather than deleting every profile in the runner's profile directory) along with temporary keychain/input/export/verification material even after failure.

The XcodeGen project now has target-specific manual signing placeholders: the app reads `NEMU_APP_PROFILE_UUID`, while the widget extension reads `NEMU_WIDGET_PROFILE_UUID`; both read `NEMU_TEAM_ID`. The existing unsigned workflow continues to pass `CODE_SIGNING_ALLOWED=NO` and does not require any secrets.

**Important:** this pipeline is prepared but not yet credential-tested. No certificate, private key, profile, UDID, or Apple password was created or supplied by this change. The current hosted build remains unsigned until all six secrets contain valid Apple-issued assets and the device-specific profile pair. For a free Personal Team workflow, the development profiles must include the user's own iPhone and will need renewal when Apple's short-lived Personal Team assets expire. Do not upload secrets to chat or commit them to the repository.


## 2027-01-02 shared Web NEMU handoff and native build status (TEST)

The current native voice source was re-inspected against the active TEST code. On iOS 26+, `NEMUVoiceAIServiceFactory` selects `NEMUSharedWebBrainVoiceAIService`, which calls `NEMUCompanionHost.generateSharedWebBrainReply()`; that method selects `NEMUHeadlessWebPageRuntime`. The runtime loads the exact TEST Pages URL, waits for the bridge, checks the expected `web-nemu-shared` answer engine and `Qwen3-1.7B-q4f16_1-MLC` model identity, merges the native memory/history snapshot, and invokes `NEMU_SHARED_WEB_BRAIN.submitTranscript()`. The bridge delegates to the existing Web NEMU `sendMessage()` pipeline. The widget extension's duplicate service fails closed rather than choosing another model; the `LiveActivityIntent` path is intended to execute in the containing app process.

The hosted native build for commit `16751a40756deee7b1770319a6e92719a8bca79d` completed successfully in workflow run `53286509276`. The workflow passed native voice source checks, generic iPhoneOS arm64 Release compilation, embedded widget verification, unsigned IPA packaging, and artifact uploads. Artifacts retained for 30 days include `nemu-iphoneos-unsigned-ipa`, `nemu-iphoneos-unsigned-app`, `nemu-iphoneos-build-manifest`, and `nemu-native-ios-build-logs`. This is build gate A only; the IPA is unsigned and cannot be installed directly.

The following remain unverified on the target iPhone: widget-triggered `AudioRecordingIntent` execution without presenting app UI; microphone permission and actual Japanese recognition; headless WebPage readiness and WebGPU availability; Qwen3 1.7B initialization and successful answer commit; Japanese TTS; repeated listen-answer-speak turns; and explicit stop/interruption cleanup. Overall completion must remain at 75% until the full physical-device multi-turn acceptance gate passes. The signing workflow must remain blocked until the acceptance gate is explicitly confirmed and valid Apple-issued signing assets exist. Production remains unchanged.

## 2027-01-02 latest native TEST build handoff

The latest source revision is `3b3b153fb22e15cf2b704fc605837a8fef008a9a`. Source validation passed in workflow `53309755894`, Pages deployment passed in `53309753114`, and the native iPhoneOS Release build passed in `53309755900`. The native job completed all steps: Swift voice-frame checks, arm64 device build, app/widget bundle verification, unsigned IPA packaging, manifest generation, and artifact upload.

The build used Xcode 26.6 / iOS SDK 26.5. The resulting `NEMU-TEST-unsigned.ipa` is 358,753 bytes with SHA-256 `febce8c3f6fcb7def7324b2c38075ee6bb2e2ed4c1c67460edbcfe2b4574a06e`. The IPA was downloaded from the workflow artifact and its ZIP structure was inspected. It contains the app and embedded WidgetKit extension. This remains an **unsigned** package; it is not directly installable.

The Japanese voice activity detector's silence window is now 1.8 seconds (previously 1.35 seconds) to reduce premature turn endings during natural Japanese pauses. Its native test was updated to exercise a full two-second quiet interval. The latest source-validation and native build both pass with this change.

The build manifest explicitly says no signing/install route has yet been validated for this exact package on the target iOS 26.2 device. Sideloadly on Windows remains a candidate path, not a verified result. Do not represent the unsigned IPA as ready to install, do not remove the widget extension as a workaround, and do not start signing until the device acceptance gate and legitimate Apple signing requirements are satisfied. The latest build artifact and manifest are retained as GitHub Actions artifacts for 30 days.

Overall progress remains 75% until the full Home Screen-only multi-turn voice acceptance sequence is verified on the physical iPhone. Production remains unchanged.


## 2027-01-02 reproducibility rebuild (run 53310727850)

A fresh hosted rebuild of the same TEST source, triggered from documentation revision `b56ac5f8c743dc59dd8497477209ef1ecfbe2927`, completed successfully in workflow run `53310727850`. All build steps passed, including the Swift voice validators, iPhoneOS arm64 Release build, embedded WidgetKit extension verification, unsigned IPA packaging, manifest generation, and artifact uploads. The job's final result was success.

The refreshed IPA was downloaded from artifact `nemu-iphoneos-unsigned-ipa` (artifact ID `18470717639`) and inspected locally. It is a valid Payload-based ZIP archive containing `NEMU TEST.app` and `PlugIns/NEMU Widget.appex`. The app bundle identifier is `com.kaito14625stack.nemu`; the widget bundle identifier is `com.kaito14625stack.nemu.widget`. The app declares microphone and speech-recognition usage descriptions, Live Activities support, and the audio background mode. The declared minimum OS is iOS 18.0, but this is not proof of runtime compatibility with iOS 26.2.

The refreshed `NEMU-TEST-unsigned.ipa` is 358,755 bytes; SHA-256: `0b58107a6371263c24fc14df266493b80dc574cc90bb57e346ccbf415397e730`. Xcode 26.6 / SDK 26.5, Release, generic iOS arm64. It remains **unsigned and not installable**. No signing credentials were supplied, no signing workflow was started, and no physical-device acceptance test has passed. This rebuild confirms reproducibility of the compile/package path only; it does not increase overall completion beyond 75%. Production remains unchanged.

## 2027-01-03 voice reliability hardening

The current TEST voice path is designed around this exact sequence:

1. The Home Screen Live Activity intent runs in the containing app process.
2. The app configures an audible speaker route, then speaks 「ご用件はなんでしょうか」 before opening microphone capture.
3. Japanese Speech recognition prefers on-device processing when `supportsOnDeviceRecognition` is true. If local Japanese recognition is unavailable, the explicitly approved TEST-only fallback allows Apple's Speech service to process the audio over the network.
4. The native app passes only a non-empty final transcript to the exact TEST `NEMU_SHARED_WEB_BRAIN.submitTranscript()` bridge. The bridge calls the existing Web NEMU `sendMessage()` and existing Qwen3 1.7B routing; it does not select Apple Foundation Models or another model.
5. The native app validates the committed shared-Web answer and speaks that exact reply with Japanese AVSpeechSynthesizer output.
6. Only after speech playback completes does the microphone automatically restart for the next turn.

Reliability safeguards include terminal handling for empty/failed transcripts, a 12-second Speech finalization deadline, a 135-second Web NEMU answer deadline, single-resume generation ownership, session-generation guards, microphone teardown before error playback, cancellation of lingering Speech tasks, and actionable Japanese spoken error guidance.

The iOS Speech permission description explicitly explains that audio may be sent to Apple's servers only when local recognition is unavailable. No third-party speech service, paid API, backend, or alternate AI model is used.

Build/installation status: source validation is tracked separately from the iPhone arm64 build. The IPA must contain both `com.kaito14625stack.nemu` and `com.kaito14625stack.nemu.widget`, pass ZIP/bundle verification, and be signed on the user's Windows PC with Sideloadly before it is installable. A successful CI compile alone does not count as real-device voice acceptance; overall completion remains 75% until the complete voice loop is tested on the iPhone.
