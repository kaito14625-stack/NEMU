# NEMU Widget-First Voice Architecture (TEST)

Date: 2027-01-02
Status: implementation updated; physical-device end-to-end verification pending.

> **Current source-of-truth correction (2027-01-02):** Read this section as authoritative. The historical sections below describe earlier implementation milestones and must not be used to infer the current runtime.
>
> ## Current implementation path
>
> Home Screen Widget → `NEMUStartVoiceRecordingIntent` (`AudioRecordingIntent + LiveActivityIntent`) → app-process `NEMUVoiceCaptureService` → Apple on-device Japanese Speech recognition (`requiresOnDeviceRecognition = true`) → `NEMUVoiceConversationPipeline` → `NEMUSharedWebBrainVoiceAIService` → iOS 26+ `NEMUHeadlessWebPageRuntime` (`WebPage`) → TEST `test346.html` `NEMU_SHARED_WEB_BRAIN.submitTranscript()` → the existing `sendMessage()` / `LLM.reply()` path and configured Qwen3 1.7B model where that route requires it → validated committed Web NEMU reply → native Japanese `AVSpeechSynthesizer` → automatic next listening turn.
>
> On iOS versions below 26, the host uses its app-process `WKWebView` bridge. The iOS 26+ route uses `WebPage` and does not present a WebView. Both paths explicitly validate `answerEngine == "web-nemu-shared"`; no Foundation Models, Groq, or separate fallback answer engine is accepted.
>
> ## What is verified and what is not
>
> - **CI verified:** TEST source validation passes; Xcode project generation passes; unsigned Release build for physical iPhone arm64 passes; app and embedded WidgetKit extension bundle verification passes; unsigned IPA packaging and artifact upload pass.
> - **Source-level implementation:** native microphone capture, on-device Japanese transcription, Web NEMU bridge, native Japanese speech playback, and guarded turn continuation are present in TEST source.
> - **Not device-verified:** the complete iPhone 16e / iOS 26.2 sequence from widget tap through transcript, Web NEMU response generation, spoken answer, and repeated turns. The user's observed Live Activity showing recognized text followed by "thinking" proves transcript recognition reached the native handoff display; it does not prove WebPage execution, Web NEMU generation, or speech playback.
> - **Signing/install:** the CI artifact is unsigned. No signing credentials are stored in GitHub and no validated iOS 26.2 installation route is claimed.
>
> ## Browser storage boundary
>
> The native app's `WebPage` and foreground `WKWebView` use the app's WebKit data store. Safari is a separate browser process with separate page storage. The current native memory snapshot bridge hydrates the app-process Web NEMU page; it does **not** write a new voice turn into Safari's already-open page or its chat UI. Safari live synchronization needs a separately designed Safari Web Extension or an explicitly approved shared service. No paid or external backend is silently introduced.
>
> ## Current blocker
>
> The observed device state ("thinking" after a recognized transcript) narrows the next investigation to the app-process WebPage load/bridge/answer-generation boundary. The generated IPA's successful compile and package do not validate WebGPU availability or background execution behavior. Until the physical device reports a committed Web NEMU answer and native TTS playback, the overall project completion remains at 75%.
>
> ---

## Product requirement

A user taps a NEMU Home Screen widget and can complete Japanese voice input, AI response, spoken playback, and repeated conversation turns without ever presenting the NEMU app UI. The widget is a launcher/control surface, not a place to host a live microphone, WebView, or continuous JavaScript runtime.

## Platform-supported entry points

- WidgetKit interactive buttons invoke App Intents without necessarily opening the app UI.
- AudioRecordingIntent (iOS 18+) marks an intent as audio-recording functionality and causes the system to show its recording indicator. Apple requires a Live Activity to start when recording starts and remain active for the duration of recording; otherwise recording stops.
- LiveActivityIntent can launch the app process and start a Live Activity without opening the app UI.

These capabilities provide a supported starting point for no-app-UI recording. They do not promise an unlimited background assistant or automatically provide continuous networked AI conversation.

## Target architecture

Home Screen Widget button -> AudioRecordingIntent / LiveActivityIntent -> ActivityKit Live Activity -> Native Audio Session + capture service -> Japanese speech recognition -> NEMU turn coordinator -> Authenticated AI transport -> Native speech playback -> loop back to listening until explicit stop.

No part of the final audio path may require the app's visible UI to be presented. Because Web NEMU's actual Qwen/WebLLM brain currently lives in browser JavaScript, the selected no-hosted-AI implementation attempt is to create or reuse a hidden WKWebView in the app process from the LiveActivityIntent. That WebView must load the TEST page and execute the same browser engine while the voice session is active. Its ability to initialize WebGPU and finish inference in this execution state is a mandatory physical-device verification gate, not an assumption.

## Session state machine

- idle
- requestingPermission
- starting
- listening
- transcribing
- thinking
- speaking
- stopping
- interrupted
- failed

Transitions must be serialized. Every stop, permission denial, interruption, process failure, network failure, and Live Activity end must release audio resources and leave a recoverable idle or explicit error state. Never report listening until actual capture is confirmed; never report speaking until playback starts.

## Non-negotiable privacy and safety requirements

- Ask for microphone/speech permissions through the system and explain why.
- Show the system recording indicator and a visible listening/stop affordance.
- Do not persist raw microphone audio or transcripts in the widget App Group.
- Do not send audio/transcripts to a remote service until the endpoint, authentication, retention, and user disclosure are implemented.
- Do not hide recording or restart it after the user stops it.

## Verification gates

A. Native iOS 18+ project and Live Activity compile.
B. Widget tap executes the intent without presenting app UI.
C. Actual microphone audio is captured and the system recording indicator is visible.
D. Live Activity remains valid during capture and stop/interruption cleanup succeeds.
E. Japanese transcription works without presenting app UI.
F. An AI response is generated and spoken without presenting app UI.
G. Multiple listen/transcribe/think/speak cycles work on a physical iPhone until the user stops.

Gate G is the only completion criterion for the requested experience. A build, an intent callback, or a Live Activity alone is not proof of voice conversation. Keep the overall progress percentage unchanged until a gate is independently verified.

## Current implementation status — 2026-12-27

The first native voice loop is now implemented in TEST source and compiles in the hosted generic iPhoneOS Release build. The current widget start action uses NEMUStartVoiceRecordingIntent: AudioRecordingIntent with openAppWhenRun = false; the capture service starts a Live Activity, captures microphone buffers with AVAudioEngine, passes them directly to Japanese Speech with requiresOnDeviceRecognition = true, sends the transcript to Apple Foundation Models on iOS 26+, speaks the reply with AVSpeechSynthesizer, and attempts to start the next listening turn while retaining the same Live Activity.

The loop is deliberately local-only. If on-device Japanese recognition is unsupported, or Apple Intelligence / Japanese model availability is missing, it stops with an explicit error. The NEMUVoiceTransport and NEMUVoiceSessionCoordinator remain an unused future authenticated-transport boundary; they are not called by the current local path. No microphone data or transcript is uploaded to a NEMU server.

Startup failure handling now covers microphone permission, speech authorization, Live Activity creation, audio-session setup, and AVAudioEngine startup. Failures disable auto-continuation, release audio resources, and publish the error state even if the Live Activity was never created. The build and source checks pass, but the complete widget-to-multi-turn loop remains **unverified on a physical iPhone**.

## Delivery constraints

- TEST only; never modify the production app/page.
- Preserve the current TEST URL: https://kaito14625-stack.github.io/NEMU/test346.html
- Do not claim the feature is complete until Gate G passes on a real iPhone.
- If iOS background execution or recording policy prevents the requested continuous loop, report that boundary honestly and identify the closest supported alternative rather than disguising an app launch as widget-only operation.


## Implemented first native capture milestone (2026-12-27)

The TEST code now adds a shared iOS 18+ AudioRecordingIntent and LiveActivityIntent. The start intent requests microphone permission, starts ActivityKit before AVAudioEngine capture, and updates a count of received audio buffers. Audio buffers are immediately discarded and never stored or transmitted. The Live Activity and Dynamic Island expose an explicit stop action. Stop removes the input tap, stops AVAudioEngine, deactivates AVAudioSession, and ends the activity.

This is an implementation attempt only. It does not yet prove widget-triggered background execution, real microphone capture on a physical iPhone, Japanese transcription, AI response, speech playback, or continuous turn-taking. No progress percentage increase until physical-device gates pass.

## Required architecture correction — Web NEMU is the sole answer generator (2027-01-02)

The product requirement is more specific than the earlier native-voice-loop description:

**Home Screen NEMU microphone → Japanese transcription → the same Web NEMU conversation engine → native Home Screen NEMU speech playback.**

Apple Foundation Models must not be treated as an equivalent implementation of this requirement. It is currently the native fallback implementation, and its replies do not prove that Web NEMU generated the answer.

### Required request path

1. The Home Screen voice action captures audio and obtains a Japanese transcript on device.
2. The native voice pipeline submits that transcript to a server-accessible interface backed by the **same answer-generation logic and conversation state used by Web NEMU**.
3. The service returns the generated answer and a conversation/session identifier. The response must be the actual Web NEMU result, not a separate generic prompt or a locally generated substitute.
4. Native NEMU validates the response, publishes the real answer to the Live Activity, and reads it using Japanese speech synthesis.
5. Follow-up turns reuse the same conversation/session identity so context is continuous with Web NEMU. Stop, cancellation, and stale-turn protections remain in force.

### Important existing-code distinction

- `test346.html` currently runs its main NEMU chat engine in the browser. Its optional `GroqRemote` path sends only the latest message to `groq-worker.js`; that worker uses a separate generic system prompt and does not share Web NEMU's full conversation state, intent routing, engineering tools, or memory. **It is not an acceptable substitute for the requested Web NEMU engine.**
- The worker URL is stored in WebView localStorage and is not currently available to a background App Intent.
- The Home Screen App Intent cannot assume the foreground SwiftUI view has already created a WKWebView. The native host must create or reuse its app-process singleton WebView, load the trusted TEST page, and wait for page readiness before calling the browser bridge.
- `NEMUVoiceTransport` and `NEMUVoiceSessionCoordinator` are protocol scaffolding, not a connected implementation.
- The current `NEMUAppleFoundationModelsVoiceAIService` generates replies locally and therefore does not satisfy the target path.

### Integration contract before implementation

A production-quality native adapter must use an authenticated HTTPS endpoint that invokes the shared Web NEMU engine. Its request/response contract must support:
- a bounded Japanese transcript;
- a stable conversation/session ID for follow-up turns;
- the same conversation context and intent/tool routing as Web NEMU;
- a bounded reply, explicit error codes, request timeout, and cancellation;
- authenticated requests, secret handling outside the app bundle, and an explicit disclosure of any transcript data sent off-device.

The current Groq Worker does not meet these requirements. Do not point native voice at it or silently substitute it. Do not embed a provider API key in the iOS app, widget, JavaScript, or repository. No paid provider or new external service may be enabled without explicit user approval.

### Delivery gates for the requested feature

- H1: identify and expose the shared Web NEMU generation engine behind a server-accessible interface without changing production.
- H2: implement and test the authenticated native text-turn client against that exact interface.
- H3: route the native recognized transcript to that client; remove Apple Foundation Models from the successful target path (it may remain only as an explicitly labelled temporary fallback until the shared path is verified).
- H4: return the exact Web NEMU reply to native speech playback and preserve multi-turn session context.
- H5: verify on the physical iPhone that a Home Screen voice turn is generated by Web NEMU, spoken by the widget companion, and repeated correctly without presenting the app UI.

Do not mark H1–H5 complete from static checks or an unsigned build. Do not increase the overall completion percentage until the corresponding gate is independently verified. TEST only; production remains untouched.

### H1 investigation result — where the current Web brain actually runs (2027-01-02)

The TEST page inspection confirms that the main chat engine is currently browser-resident:
- `test346.html` loads and owns the Qwen3 1.7B WebLLM engine in the page runtime.
- `sendMessage()` constructs its system prompt from browser-side conversation history, intent analysis, evidence/research context, specialist skills, learning state, and other page modules, then calls the in-page WebLLM engine.
- The browser's optional Groq Worker helper is not called by normal `sendMessage()`; its own tests explicitly protect the local-first behavior. The Worker currently accepts only one message string and uses a generic prompt.
- Therefore there is currently **no server-side endpoint that can be called by the background Live Activity/App Intent to execute the same Web NEMU answer-generation pipeline**. A native HTTP client alone cannot solve this missing server capability.

This means H1 is not a matter of wiring a URL. It requires a deliberate engine-boundary change. The technically honest options are:

1. **Shared hosted brain (closest to the requested architecture):** extract the answer-generation orchestration into a server-accessible service, make the Web NEMU chat call that same service, and make native voice call it with the same session ID. This changes the Web NEMU inference path and requires a server-capable model/provider, authenticated requests, operating-cost limits, and explicit approval for transcript data leaving the iPhone. The existing Groq Worker is not yet this service.
2. **App-process headless WebView execution (no new hosted AI):** the LiveActivityIntent creates or reuses a hidden WKWebView in the app process, loads the same TEST page, and calls the existing browser bridge. This is now implemented as a TEST integration attempt. It is only acceptable if the physical iPhone proves WebLLM/WebGPU inference and repeated turns work without presenting app UI; WebKit lifecycle, WebGPU availability, model-cache persistence, and memory pressure remain unresolved risks.
3. **Native local model:** keeps the current background voice loop but is a different answer generator and therefore does not meet the user's specified architecture.

Do not quietly select option 2 or 3 and describe it as option 1. Continue preparing the shared-service interface and test contracts, but do not send transcripts to a new external provider or change Web NEMU's normal model routing without explicit approval. Keep production untouched.



## Native answer-engine routing safeguard — 2027-01-02

The native voice service factory now fails closed with an explicit "shared Web NEMU endpoint not configured" error. It no longer selects Apple Foundation Models as the default Home Screen answer generator. The Apple Foundation Models implementation remains in source temporarily for comparison/rollback analysis, but the factory does not instantiate it.

This is an intentional safety gate: the HTTPS transport is still only an adapter and has no configured endpoint or authentication issuer. Until the shared Web NEMU orchestration is exposed and verified, the native path must not claim a successful Web NEMU answer or silently provide a different model's answer.

Status:
- Native default engine substitution prevented: implemented in TEST source.
- Real shared Web NEMU server endpoint: not available yet.
- Native HTTP transport wired to a real endpoint: not implemented.
- Conversation ID continuity with Web NEMU: not implemented.
- Physical-device Web-brain voice turn: not verified.


## Shared Web NEMU browser-engine bridge — 2027-01-02

The TEST page now exposes `window.NEMU_SHARED_WEB_BRAIN.submitTranscript(text)`. This bridge does not create a second model or a reduced prompt. It injects the transcript into the existing chat input and awaits the existing `sendMessage()` pipeline, which retains the page's intent routing, local Qwen3-1.7B/WebLLM generation, memory retrieval, specialist skills, deterministic engineering calculations, research/evidence handling, answer-quality checks, and persistence. It returns the committed assistant turn with the required `answerEngine: "web-nemu-shared"` identity. Native handoff suppresses browser speech playback so the native AVSpeechSynthesizer can speak the returned answer once.

Safety properties:
- Rejects empty or over-2,000-character transcripts.
- Rejects handoff while the Web NEMU chat is already processing.
- Rejects if the existing input contains an unsent user draft; it will not overwrite that draft.
- Returns only after the existing Web NEMU assistant turn is committed to browser history.
- Does not send the transcript to Groq or another external model.
- Persists a Web conversation identifier in the TEST page's existing local storage.

Important remaining integration boundary:
- The browser bridge is implemented and statically regression-tested.
- The native app-process service now invokes it through a shared host singleton and can create/load a hidden WKWebView if the foreground UI has not created one.
- The native call path is covered by source-contract tests, but headless WebKit/WebGPU execution and the full Home Screen round trip remain unverified on the physical iPhone.
- If WebKit cannot run the real Web NEMU engine in this state, do not silently fall back to Apple Foundation Models, Groq, or another model; report the platform/runtime blocker and assess a true shared-engine hosting route.


## Native app-process WebView execution attempt — 2027-01-02

The native app now exposes one shared `NEMUCompanionHost.shared` instance to both the SwiftUI app and the `LiveActivityIntent` voice pipeline. The app-process AI service calls `generateSharedWebBrainReply`, which:
- creates or reuses the same TEST WKWebView host used by the foreground UI;
- loads the exact TEST page if the host has not yet loaded;
- waits up to 180 seconds for the page to finish loading;
- invokes `window.NEMU_SHARED_WEB_BRAIN.submitTranscript` through `WKWebView.callAsyncJavaScript`;
- validates `answerEngine == "web-nemu-shared"`, a non-empty bounded reply, and a stable conversation ID before returning the text for native Japanese speech synthesis;
- serializes generation requests and rejects concurrent calls.

The iOS app target selects `NEMUSharedWebBrainVoiceAIService`; the widget-extension compilation uses a compile-time guard and cannot instantiate the app-only WKWebView service. Apple Foundation Models is not selected as a fallback.

This is a concrete integration attempt, not a verified feature. The service may create a headless WKWebView when a LiveActivityIntent starts the app process without presenting app UI. Whether that hidden WKWebView can reliably load the TEST page, initialize WebLLM/WebGPU, retain model/cache state, and complete inference during the audio-recording Live Activity is not established by static CI. It must be tested on the actual iPhone 16e / iOS 26.2. If iOS suspends the WebContent process or disables WebGPU in this execution state, this path will fail explicitly; do not report it as a working widget-only voice round trip.

The existing app-visible WKWebView and the headless App Intent WKWebView are intended to share the same host singleton within the app process. A process restart may reconstruct the page from persistent WebKit storage; continuity of conversation history and downloaded model cache must be verified rather than assumed.


## Current implementation correction — 2027-01-02 (latest)

The earlier "Current implementation status" paragraph above described the first local Foundation Models prototype. That description is obsolete and must not be used as the current implementation status.

Current TEST source now:
- Performs Japanese speech recognition with Apple's Speech framework and explicitly requires on-device recognition.
- Routes the recognized transcript through the app-process NEMUCompanionHost.shared WKWebView to window.NEMU_SHARED_WEB_BRAIN.submitTranscript(...).
- Uses the existing Web NEMU sendMessage() pipeline and its existing browser-side Qwen3 1.7B/WebLLM orchestration, routing, memory, specialist calculations, research/evidence and quality checks.
- Synchronizes bounded Web and native conversation context into that same page before each voice turn.
- Speaks the returned Web NEMU answer with AVSpeechSynthesizer, suppressing duplicate browser speech.
- Does not select Apple Foundation Models, Groq, or a generic alternate model. If the shared Web NEMU page cannot run, the voice turn fails visibly rather than substituting another answer engine.

The obsolete Foundation Models implementation and import have now been removed from the native voice service. The Live Activity explanation now distinguishes on-device speech recognition from the shared Web NEMU answer engine; it no longer incorrectly claims that the entire AI response path is on-device only.

### Current evidence and remaining gates

- TEST source validation and bridge runtime tests: passing in CI.
- iPhoneOS arm64 unsigned app build and WidgetKit bundle packaging: passing in CI.
- TEST GitHub Pages deployment: passing.
- iPhone 16e / iOS 26.2 microphone-to-WebLLM-to-native-speech round trip without presenting the app UI: not yet tested.
- Hidden WKWebView/WebLLM/WebGPU viability while invoked by LiveActivityIntent: not yet established.
- App/widget signing and installation on iOS 26.2: not validated.

The successful unsigned build is not proof of runtime acceptance. Keep the release/signing gate closed until all requested Home Screen voice acceptance tests pass on the actual device. TEST only; production remains untouched.
