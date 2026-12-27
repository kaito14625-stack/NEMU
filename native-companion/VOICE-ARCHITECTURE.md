# NEMU Widget-First Voice Architecture (TEST)

Date: 2026-12-27
Status: architecture pivot; implementation and device verification pending.

## Product requirement

A user taps a NEMU Home Screen widget and can complete Japanese voice input, AI response, spoken playback, and repeated conversation turns without ever presenting the NEMU app UI. The widget is a launcher/control surface, not a place to host a live microphone, WebView, or continuous JavaScript runtime.

## Platform-supported entry points

- WidgetKit interactive buttons invoke App Intents without necessarily opening the app UI.
- AudioRecordingIntent (iOS 18+) marks an intent as audio-recording functionality and causes the system to show its recording indicator. Apple requires a Live Activity to start when recording starts and remain active for the duration of recording; otherwise recording stops.
- LiveActivityIntent can launch the app process and start a Live Activity without opening the app UI.

These capabilities provide a supported starting point for no-app-UI recording. They do not promise an unlimited background assistant or automatically provide continuous networked AI conversation.

## Target architecture

Home Screen Widget button -> AudioRecordingIntent / LiveActivityIntent -> ActivityKit Live Activity -> Native Audio Session + capture service -> Japanese speech recognition -> NEMU turn coordinator -> Authenticated AI transport -> Native speech playback -> loop back to listening until explicit stop.

No part of the final audio path may require the WKWebView to be visible, loaded, or foregrounded. The current WKWebView bridge remains a fallback and development harness only.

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
