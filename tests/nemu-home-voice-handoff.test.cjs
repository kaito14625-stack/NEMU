"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
const widget = read("native-companion/NEMUWidget.swift");
const recording = read("native-companion/NEMUVoiceRecording.swift");
const speech = read("native-companion/NEMUVoiceSpeechServices.swift");
const memory = read("native-companion/NEMUVoiceMemoryContext.swift");
const intentRouter = read("native-companion/NEMUVoiceTurnState.swift");
const web = read("test346.html");
const host = read("native-companion/NEMUCompanionHost.swift");
const headless = read("native-companion/NEMUHeadlessWebPageRuntime.swift");
const app = read("native-companion/NEMUApp.swift");
const rootView = read("native-companion/NEMUCompanionRootView.swift");
const project = read("native-companion/project.yml");
const detector = read("native-companion/NEMUVoiceActivityDetector.swift");

const checks = [
  ["Web NEMU processing stages are streamed to the native Home Screen widget",
    /Object\.defineProperty\(window,"NEMU_NATIVE_VOICE_STAGE"/.test(web) &&
    /messageHandlers\?\.nemuVoiceStatus\?\.postMessage/.test(web) &&
    /controller\.add\(messageHandler, name: "nemuVoiceStatus"\)/.test(headless) &&
    /contentController\.add\(memoryHandler, name: "nemuVoiceStatus"\)/.test(host) &&
    /message\.name == "nemuVoiceStatus"/.test(host) &&
    /publishConversationPhase\(/.test(host)],
  ["native voice weather lookup publishes region resolution, forecast retrieval, and response stages",
    /setVoiceStage\("天気予報：地域の特定"\)/.test(web) &&
    /setVoiceStage\("天気予報：予報データの取得"\)/.test(web) &&
    /setVoiceStage\("天気予報：結果の整理"\)/.test(web) &&
    /天気予報：地域を確認中/.test(web) &&
    /天気予報：回答文の作成/.test(web)],
  ["short Home Screen weather questions route to the dedicated weather handler instead of generic research",
    /isLifeCommandRequest\(text\)\?\{research:false,reason:"life_command"/.test(web) &&
    /const lifeReply=\(decision\.research\|\|diagnosticReply/.test(web) &&
    /await handleLifeCommand\(text\)/.test(web) &&
    /assert\(isLifeCommandRequest\("天気は"\)\)/.test(web)],

  ["headless voice weather without a saved region asks for a city instead of relying on a Safari location prompt",
    /if\(!place&&!wantsCurrent\)/.test(web) && /nativeVoice/.test(web) &&
    /天気を調べる地域を教えてね/.test(web) &&
    /標準地域として保存するね/.test(web) &&
    /!nativeVoice&&safeRead\("nemu_weather_use_current_location"/.test(web)],

  ["visible Web weather without a saved region asks for a city instead of silently waiting for geolocation",
    /if\(!place&&!wantsCurrent\)/.test(web) &&
    /天気を調べる地域を教えてね/.test(web) &&
    /if\(wantsCurrent\)/.test(web) &&
    !/if\(wantsCurrent\|\|!place\)/.test(web)],

  ["headless Web NEMU returns the answer and memory-sync diagnostics for native speech preparation",
    headless.includes("let result = try await page.callJavaScript(") &&
    /const memorySync = contextForRestore && contextForRestore !== null/.test(headless) &&
    /return \{ \.\.\.turn, memorySync \}/.test(headless) &&
    /会話履歴同期：\\\(mergedTurns\)件/.test(host)],

  ["headless voice failures report the exact generation stage, WebGPU readiness, and 1.7B model state",
    /catch \(error\) \{[\s\S]{0,220}const latest = api\.diagnostics\(\)/.test(headless) &&
    /window\.NEMU_NATIVE_VOICE_STAGE/.test(headless) &&
    /latest\.webGPUAvailable \? "利用可能" : "利用不可"/.test(headless) &&
    /latest\.modelReady/.test(headless) &&
    /latest\.modelLoading/.test(headless) &&
    /latest\.modelError/.test(headless) &&
    /診断：段階=/.test(headless)],

  ["Home Screen widget starts the native recording intent",
    /Button\(intent:\s*NEMUStartVoiceRecordingIntent\(\)\)/.test(widget)],
  ["recording intent runs without opening the NEMU app UI",
    /struct NEMUStartVoiceRecordingIntent:\s*AudioRecordingIntent,\s*LiveActivityIntent/.test(recording) &&
    /static var openAppWhenRun:\s*Bool\s*=\s*false/.test(recording)],
  ["Live Activity is requested before microphone capture begins",
    (() => {
      const start = recording.slice(recording.indexOf("func start(isContinuation: Bool = false)"),
        recording.indexOf("func stop(finalizeSpeech: Bool = true, preserveActivity: Bool = false)"));
      const activityRequest = start.indexOf("Activity.request(");
      const audioStart = start.indexOf("try engine.start()");
      return activityRequest >= 0 && audioStart > activityRequest &&
        /guard ActivityAuthorizationInfo\(\)\.areActivitiesEnabled/.test(start);
    })()],
  ["audio input is detached and stopped before Speech finalization",
    (() => {
      const stop = recording.slice(recording.indexOf("func stop(finalizeSpeech: Bool = true, preserveActivity: Bool = false)"),
        recording.indexOf("private func receivePartialTranscriptIfCurrent"));
      const removeTap = stop.indexOf("engine.inputNode.removeTap(onBus: 0)");
      const stopEngine = stop.indexOf("engine.stop()");
      const finishSpeech = stop.indexOf("speechService?.finish()");
      return removeTap >= 0 && stopEngine > removeTap && finishSpeech > stopEngine;
    })()],
  ["capture-side Japanese partial transcript is mirrored into Speech finalization fallback",
    /speechService\?\.retainPartialTranscript\(normalized\)/.test(recording) &&
    /func retainPartialTranscript\(_ transcript: String\)/.test(speech) &&
    /partialTranscriptSnapshot\.store\(transcript\)/.test(speech)],
  ["partial Japanese recognition does not expose unstable kana in the Home Screen popup",
    /message:\s*"音声を認識中（確定待ち）…"/.test(recording) &&
    /entry\.state == "user" && entry\.message\.hasPrefix\("音声を認識中（確定待ち）"\)/.test(widget) &&
    !/message:\s*"途中認識（未確定）："/.test(recording)],
  ["interim Japanese hypotheses update VAD internally while only a generic status is debounced",
    /partialTranscriptPublishTask\?\.cancel\(\)/.test(recording) &&
    /Task\.sleep\(for: \.milliseconds\(350\)\)/.test(recording) &&
    /self\.lastPartialTranscript == normalized/.test(recording) &&
    /self\.hasReceivedFinalTranscript/.test(recording) &&
    !recording.includes("lastPartialPublishedAt")],
  ["opening invitation uses a dedicated spoken-audio route before mixable background microphone capture",
    recording.includes("setCategory(.playback, mode: .spokenAudio, options: [.mixWithOthers])") &&
    /let voiceSessionOptions: AVAudioSession\.CategoryOptions = \[[\s\S]{0,100}\.defaultToSpeaker, \.mixWithOthers[\s\S]{0,30}\]/.test(recording) &&
    /mode: \.measurement,[\s\S]{0,100}options: voiceSessionOptions/.test(recording) &&
    (() => {
      const start = recording.indexOf("func start(isContinuation: Bool = false)");
      const prompt = recording.indexOf("await NEMUVoiceConversationPipeline.shared.speakInitialPrompt()", start);
      const releasePrompt = recording.indexOf("session.setActive(false, options: [.notifyOthersOnDeactivation])", prompt);
      const captureRoute = recording.indexOf("mode: .measurement", releasePrompt);
      const captureActive = recording.indexOf("try session.setActive(true)", captureRoute);
      const permission = recording.indexOf("AVAudioApplication.requestRecordPermission()", captureActive);
      const startup = recording.slice(start, permission);
      return start >= 0 && prompt > start && releasePrompt > prompt &&
        captureRoute > releasePrompt && captureActive > captureRoute && permission > captureActive &&
        startup.split("session.setActive(true)").length === 3 &&
        captureRoute > prompt &&
        !startup.includes(".duckOthers");
    })()],

  ["background voice startup failures identify their exact setup stage and native OSStatus",
    /var startupStage = "開始前確認"/.test(recording) &&
    recording.includes("開始段階[\\(startupStage)]") &&
    /nsError\.domain/.test(recording) &&
    /nsError\.code/.test(recording) &&
    /CannotInterruptOthers/.test(recording)],
  ["successful spoken replies recover one transient CoreAudio microphone restart failure before announcing an error",
    recording.includes("let installMicrophoneTap = {") &&
    recording.includes("first start failed; rebuilding audio route") &&
    recording.includes("engine.reset()") &&
    recording.includes("mode: .measurement,") &&
    recording.includes("options: voiceSessionOptions") &&
    recording.includes('startupStage = "iPhoneマイク入力の再試行"') &&
    recording.includes("try engine.start()")],

  ["a post-reply microphone restart failure is not announced as a speech-recognition failure",
    recording.includes("recordMicrophoneRestartFailure(") &&
    !recording.includes("announceMicrophoneRestartFailure()") &&
    recording.includes("Do not append a second spoken error") &&
    speech.includes("func recordMicrophoneRestartFailure(_ message: String)") &&
    !recording.includes('recordRecognitionFailure(\n                                "次の聞き取りを開始できませんでした')],
  ["background voice error speech uses an explicitly mixable playback route",
    /setCategory\(\.playback, mode: \.spokenAudio, options: \[\.mixWithOthers, \.duckOthers\]\)/.test(speech)],
  ["Apple Speech failures retain a diagnostic domain and numeric error code without logging audio",
    /let nsError = error as NSError/.test(speech) &&
    /nsError\.domain/.test(speech) &&
    /let errorCode = nsError\.code/.test(speech) &&
    /String\(errorCode\)/.test(speech) &&
    /NEMU TEST voice recognition failure: %\@/.test(speech)],
  ["speech failure diagnostics identify whether Apple used on-device or server Japanese recognition",
    /recognitionModeDescription = "Apple日本語音声認識"/.test(speech) &&
    /端末内日本語音声認識/.test(speech) &&
    /Appleサーバー日本語音声認識/.test(speech) &&
    /recognitionModeDescription \+ "エラー："/.test(speech)],
  ["Japanese speech gets a 4-second silence window and 5-second finalization grace period",
    /silenceLimit: TimeInterval = 4\.0/.test(detector) &&
    /Task\.sleep\(for: \.seconds\(5\)\)/.test(speech) &&
    /contextualStrings = \[[\s\S]{0,300}"おはよう"/.test(speech)],
  ["late partial recognition cannot overwrite the transcribing state after microphone capture stops",
    (() => {
      const stopStart = recording.indexOf("func stop(finalizeSpeech: Bool = true, preserveActivity: Bool = false)");
      const stopFlag = recording.indexOf("isStopping = true", stopStart);
      const speechFinish = recording.indexOf("speechService?.finish()", stopStart);
      return /!isStopping, !hasReceivedFinalTranscript/.test(recording) &&
        stopStart >= 0 && stopFlag > stopStart && speechFinish > stopFlag;
    })()],
  ["recognition failures retain their concrete cause in the Home Screen retry state",
    /lastError = "音声認識に失敗しました: " \+ message/.test(speech) &&
    /message: pipeline\.lastError \?\? phaseMessage\(for: phase\)/.test(recording) &&
    /\["thinking", "speaking", "error"\]\.contains\(entry\.state\)/.test(widget) &&
    /if !entry\.message\.isEmpty/.test(widget)],

  ["partial recognition text does not mask the underlying Apple Speech error",
    (() => {
      const start = speech.indexOf("func announceLastError()");
      const end = speech.indexOf("func beginTranscription()", start);
      const branch = speech.slice(start, end);
      return start >= 0 && end > start &&
        !branch.includes('source.contains("途中認識")') &&
        branch.includes('source.replacingOccurrences');
    })()],
  ["unknown WebPage and shared-brain failures are spoken with their concrete diagnostic",
    /音声処理に失敗しました。原因は、/.test(speech) &&
    /source\.replacingOccurrences/.test(speech) &&
    /prefix\(140\)/.test(speech)],
  ["only Apple's final Japanese transcript is displayed as recognized text",
    /音声を認識中（確定待ち）/.test(recording) &&
    !/途中認識（未確定）：/.test(recording) &&
    !/String\(normalized\.prefix\(120\)\)/.test(recording) &&
    /確定した認識結果：/.test(recording) &&
    /hasReceivedFinalTranscript = true/.test(recording)],
  ["native Web handoff accepts only a persisted committed reply, including a saved recovery reply",
    /nativeHandoffFailure/.test(web) &&
    /window\.NEMU_NATIVE_VOICE_HANDOFF_ERROR=assistantCommitted\?null:nativeHandoffFailure/.test(web) &&
    /if\(fallbackSaved\)[\s\S]{0,100}assistantCommitted=true/.test(web) &&
    /persistedReply/.test(web)],
  ["final Japanese transcript is handed to the native NEMU conversation pipeline",
    /onFinalTranscript:\s*\{\s*\[weak self\]\s*transcript in[\s\S]{0,700}receiveTranscriptIfCurrent\(transcript/.test(recording) &&
    /receiveTranscriptIfCurrent\([\s\S]{0,900}NEMUVoiceConversationPipeline\.shared\.receive\(transcript:\s*transcript\)/.test(recording)],
  ["AI generation receives the recognized utterance through the bounded shared-Web-NEMU handoff",
    /generateReplyWithTimeout\(to:\s*normalized\)/.test(speech) &&
    /let generation = Task \{ try await ai\.generateReply\(to:\s*transcript\) \}/.test(speech)],
  ["shared Web NEMU generation has intent-specific native deadlines independent of WebPage JavaScript timers",
    /generateReplyWithTimeout\(to:\s*normalized\)/.test(speech) &&
    /NEMUVoiceIntentRouter\.intent\(for: transcript\) == \.currentInformation/.test(speech) &&
    /\? 50\s*:\s*135/.test(speech) &&
    /Task\.sleep\(for: timeout\)/.test(speech) &&
    /NEMUVoicePipelineError\.generationTimedOut\(seconds: timeoutSeconds\)/.test(speech) &&
    /String\(seconds\)/.test(speech) &&
    /回答生成が" \+ String\(seconds\) \+ "秒以内/.test(speech)],
  ["generation timeout, model completion, and explicit stop share a single-resume guard",
    speech.includes("private var generationContinuation: CheckedContinuation<String, Error>?") &&
    speech.includes("guard generationRequestID == requestID") &&
    speech.includes("continuation.resume(with: result)") &&
    speech.includes("completeGeneration(.failure(CancellationError()), requestID: requestID)")],
  ["Home Screen voice path contains no alternate Apple Foundation Models implementation",
    !/import FoundationModels/.test(speech) &&
    !/NEMUAppleFoundationModelsVoiceAIService/.test(speech) &&
    !/NEMUUnconfiguredVoiceAIService/.test(speech)],
  ["widget extension fails closed with an accurate app-process execution error",
    /Extension-only fail-closed guard/.test(speech) &&
    /LiveActivityIntent must/.test(speech) &&
    /ウィジェット拡張で実行されました/.test(speech) &&
    !/接続先がまだ設定されていません/.test(speech)],
  ["voice pipeline documentation identifies Web NEMU, not an on-device answer model",
    /shared Web NEMU engine is generating/.test(speech) &&
    !/on-device model is generating/.test(speech)],
  ["Live Activity describes local-first Apple speech recognition and the shared Web NEMU answer engine accurately",
    /端末内認識を優先。非対応時のみAppleの音声認識を使用します。回答はWeb版NEMUが行います。/.test(widget)],
  ["Home Screen app-process voice service calls the actual shared Web NEMU WKWebView",
    /struct NEMUSharedWebBrainVoiceAIService:\s*NEMUVoiceAIService/.test(speech) &&
    /NEMUCompanionHost\.shared\.generateSharedWebBrainReply/.test(speech) &&
    /return NEMUSharedWebBrainVoiceAIService\(\)/.test(speech) &&
    /#if NEMU_WIDGET_EXTENSION[\s\S]{0,300}return NEMUSharedWebBrainUnavailableVoiceAIService\(\)/.test(speech) &&
    !/return NEMUAppleFoundationModelsVoiceAIService\(\)/.test(speech)],
  ["Live Activity voice intent and foreground UI share one Web NEMU host instance",
    /static let shared = NEMUCompanionHost\(\)/.test(host) &&
    /NEMUCompanionHost\.shared/.test(app) &&
    /LiveActivityIntent/.test(recording)],
  ["native voice awaits the browser bridge and validates the exact Web NEMU answer",
    /func generateSharedWebBrainReply\(transcript rawTranscript: String\) async throws -> String/.test(host) &&
    /callAsyncJavaScript\(/.test(host) &&
    /NEMUWebBrainTurnResponse\.requiredAnswerEngine/.test(host) &&
    /NEMUWebBrainTurnResponse\.maximumReplyCharacters/.test(host)],
  ["native voice memory and prior turns are hydrated into the existing Web NEMU page before generation",
    /syncNativeContext\(contextForRestore\)/.test(host) &&
    /NEMUVoiceMemoryStore\.shared\.bridgePayload\(\)/.test(host) &&
    /func bridgePayload\(\) -> \[String: Any\]\?/.test(memory) &&
    /syncNativeContext\(snapshot\)/.test(web) &&
    /nativeRecentTurns/.test(web)],
  ["Web NEMU page readiness and generation are bounded and serialized",
    /pageReadyTimeout/.test(host) &&
    /addingTimeInterval\(180\)/.test(host) &&
    /isGeneratingSharedReply/.test(host) &&
    /try await Task\.sleep\(for: \.milliseconds\(250\)\)/.test(host)],
  ["WKWebView is not marked ready until the exact shared Web NEMU bridge contract is verified",
    /func webView\(_ webView: WKWebView, didFinish navigation: WKNavigation!\)/.test(host) &&
    /evaluateJavaScript\(/.test(host) &&
    /api\.version === 1/.test(host) &&
    /api\.answerEngine === "web-nemu-shared"/.test(host) &&
    /typeof api\.syncNativeContext === "function"/.test(host) &&
    /typeof api\.submitTranscript === "function"/.test(host) &&
    /guard result as\? Bool == true/.test(host)],
  ["native voice validates the exact Web NEMU model identity but delegates GPU checks to model-backed turns",
    /typeof api\.diagnostics !== "function"/.test(host) &&
    /diagnostics\.modelID !== "Qwen3-1\.7B-q4f16_1-MLC"/.test(host) &&
    !/diagnostics\.webGPUAvailable/.test(host) &&
    /diagnostics\(\)/.test(web) &&
    /webGPUAvailable:!!navigator\.gpu/.test(web) &&
    /modelID:MODEL_ID/.test(web) &&
    /activeModelID:activeModelId/.test(web) &&
    /activeModelId===MODEL_ID/.test(web) &&
    /modelError:String/.test(web) &&
    /WEBLLM_RUNTIME_VERSION/.test(web)],
  ["native Web NEMU host recovers after WebContent process termination or page load failure",
    /webViewWebContentProcessDidTerminate\(_ webView: WKWebView\)/.test(host) &&
    /if !hasStartedInitialLoad \|\| loadError != nil/.test(host) &&
    /loadTestExperience\(force: true\)/.test(host)],
  ["widget extension is compile-time isolated from app-only WebKit bridge",
    /SWIFT_ACTIVE_COMPILATION_CONDITIONS: "\$\(inherited\) NEMU_WIDGET_EXTENSION"/.test(project) &&
    /#if !NEMU_WIDGET_EXTENSION/.test(speech)],
  ["shared Web NEMU response contract rejects non-Web answer engines",
    /static let requiredAnswerEngine = "web-nemu-shared"/.test(read("native-companion/NEMUVoiceTransport.swift")) &&
    /guard answerEngine == Self\.requiredAnswerEngine/.test(read("native-companion/NEMUVoiceTransport.swift"))],
  ["native and WebView conversation context is restored into the shared Web NEMU history before generation",
    /syncNativeContext\(contextForRestore\)/.test(host) &&
    /syncNativeContext\(snapshot\)/.test(web) &&
    /nativeRecentTurns/.test(web) &&
    /recentTurns/.test(memory)],
  ["successful user and AI turns are persisted before speech playback",
    /appendNativeUserTurn\(userText:\s*normalized\)/.test(speech) &&
    /appendNativeAssistantTurn\(reply:\s*reply\)/.test(speech)],
  ["recognized speech is saved before AI generation so failures do not discard the user turn",
    /appendNativeUserTurn\(userText:\s*normalized\)/.test(speech) &&
    speech.indexOf("appendNativeUserTurn(userText: normalized)") < speech.indexOf("generateReplyWithTimeout(to: normalized)") &&
    /func appendNativeUserTurn\(userText: String\)/.test(memory) &&
    /func appendNativeAssistantTurn\(reply: String\)/.test(memory)],
  ["native voice history is resynchronized when the NEMU app returns to the foreground",
    /@Environment\(\\.scenePhase\)/.test(rootView) &&
    /\.onChange\(of: scenePhase\)/.test(rootView) &&
    /phase == \.active/.test(rootView) &&
    /await host\.syncNativeVoiceHistoryToVisibleWebView\(\)/.test(rootView)],
  ["completed native voice turns synchronize into the visible in-app Web NEMU history",
    /syncNativeVoiceHistoryToVisibleWebView\(\)/.test(speech) &&
    /func syncNativeVoiceHistoryToVisibleWebView\([\s\S]{0,120}pendingTranscript: String\? = nil[\s\S]{0,20}\) async/.test(host) &&
    /await self\?\.syncNativeVoiceHistoryToVisibleWebView\(\)/.test(host) &&
    /api\.syncNativeContext\(snapshot\)/.test(host) &&
    /const persistedHistory=safeRead\(KEY\.history,\[\]\)/.test(web) &&
    /persistedTail\.role!==expectedTail\.role/.test(web) &&
    /persistedTail\.text!==expectedTail\.text/.test(web)],
  ["AI response is spoken with a Japanese system voice",
    /AVSpeechSynthesisVoice\(language:\s*"ja-JP"\)/.test(speech) &&
    /synthesizer\.speak\(utterance\)/.test(speech)],
  ["Home Screen presence changes to speaking with the actual reply",
    /publishConversationPhase\(\s*"speaking",\s*message:\s*String\(reply\.prefix\(240\)\)\s*\)/.test(speech) &&
    /case "speaking": return "🔊 声を届けているよ"/.test(widget)],
  ["next listening turn starts only after the prior recognition handoff finishes",
    /onFinished:\s*\{[\s\S]{0,2600}start\(isContinuation:\s*true\)/.test(recording) &&
    /await speakAndWait\(utterance\)/.test(speech)],
  ["explicit stop cancels AI generation and speech playback",
    /shouldAutoContinue\s*=\s*false/.test(recording) &&
    /generationTask\?\.cancel\(\)/.test(speech) &&
    /stopSpeaking\(\)/.test(speech)],
  ["Home Screen widget identifies the January 3 voice-capture TEST build",
    /NEMU TEST • VOICE-07/.test(widget)],
  ["Home Screen widget uses distinct readable state labels and expressive mascot poses",
    widget.includes("💭 考え中…") &&
    widget.includes("🌙 そばで待機中") &&
    widget.includes("🎧 お話を聞いているよ") &&
    widget.includes("Color.yellow") &&
    widget.includes("case \"thinking\": return 4") &&
    widget.includes("case \"speaking\": return 1.10") &&
    widget.includes(".background(.white.opacity(0.10), in: Capsule())")],
  ["speaking widget snapshot renders an open-mouth pose",
    /if entry\.state == "speaking"[\s\S]{0,500}Ellipse\(\)/.test(widget) &&
    /NEMUが話している口元/.test(widget)],
  ["idle widget requests multiple low-motion pose snapshots",
    /if entry\.state == "idle"[\s\S]{0,700}for step in 1\.\.\.2/.test(widget) &&
    /mascotVerticalOffset/.test(widget)],
  ["idle pose variations are explicitly documented as system-scheduled snapshots",
    /no continuous animation is promised/.test(widget) &&
    /WidgetKit renders snapshots/.test(widget)],
  ["Japanese speech recognition keeps NEMU and elevator-engineering vocabulary hints with local-first Apple fallback",
    speech.includes('audioRequest.contextualStrings = [') &&
    speech.includes('"NEMU"') &&
    speech.includes('"エレベーター"') &&
    speech.includes('"シーブ"') &&
    speech.includes('"Qwen"') &&
    speech.includes('audioRequest.requiresOnDeviceRecognition = useOnDeviceRecognition') &&
    speech.includes('let useOnDeviceRecognition = recognizer.supportsOnDeviceRecognition')],
  ["empty final speech transcripts fail explicitly instead of entering AI generation or auto-continuation",
    /guard !transcriptToDeliver.isEmpty else \{[\s\S]{0,420}onFailureHandler\?\("音声を文字に変換できませんでした。"\)[\s\S]{0,180}clearCallbacks\(\)[\s\S]{0,120}return/.test(speech) &&
    /guard !didFinish else \{ return \}/.test(speech) &&
    /await onFinalTranscriptHandler\?\(transcriptToDeliver\)[\s\S]{0,180}finished\?\(\)/.test(speech)],
  ["terminal speech-recognition failures never invoke the success callback or schedule auto-continuation",
    (() => {
      const emptyStart = speech.indexOf("guard !transcriptToDeliver.isEmpty else {");
      const emptyEnd = speech.indexOf("\n        }", emptyStart);
      const emptyBranch = speech.slice(emptyStart, emptyEnd);
      const errorStart = speech.indexOf("private func complete(error: String)");
      const errorEnd = speech.indexOf("\n    private func clearCallbacks()", errorStart);
      const errorBranch = speech.slice(errorStart, errorEnd);
      return emptyStart >= 0 && emptyEnd > emptyStart &&
        /onFailureHandler\?\(/.test(emptyBranch) &&
        /clearCallbacks\(\)/.test(emptyBranch) &&
        !/onFinishedHandler|finished\?\(\)/.test(emptyBranch) &&
        errorStart >= 0 && errorEnd > errorStart &&
        /onFailureHandler\?\(recognitionModeDescription \+ "エラー：" \+ error\)/.test(errorBranch) &&
        /clearCallbacks\(\)/.test(errorBranch) &&
        !/onFinishedHandler|finished\?\(\)/.test(errorBranch);
    })()],
  ["speech recognition prefers on-device processing and uses Apple network fallback only when local recognition is unsupported",
    speech.includes("audioRequest.requiresOnDeviceRecognition = useOnDeviceRecognition") &&
    speech.includes("let useOnDeviceRecognition = recognizer.supportsOnDeviceRecognition") &&
    speech.includes("Network recognition is permitted only as Apple's fallback") &&
    !speech.includes("onDeviceRecognitionUnavailable")],
  ["AI failures publish an actionable error state to the Home Screen",
    /lastError = error\.localizedDescription/.test(speech) &&
    /publishConversationPhase\("error"\)/.test(speech)],
  ["quiet Japanese partial recognition prevents false no-speech timeout",
    /voiceActivityDetector\.confirmSpeechDetected\(\)/.test(recording) &&
    /mutating func confirmSpeechDetected\(\)/.test(read("native-companion/NEMUVoiceActivityDetector.swift"))],
  ["speech-recognition and VAD failures preserve a visible retry state on the Home Screen",
    /stop\(finalizeSpeech: false, preserveActivity: true\)/.test(recording) &&
    /finishActivity\(endingActivity: !preserveActivity\)/.test(recording)],
  ["queued partial recognition cannot overwrite the final transcript thinking or speaking state",
    /private var hasReceivedFinalTranscript = false/.test(recording) &&
    /hasReceivedFinalTranscript = false/.test(recording) &&
    /!hasReceivedFinalTranscript/.test(recording) &&
    /hasReceivedFinalTranscript = true[\s\S]{0,500}NEMUVoiceConversationPipeline\.shared\.receive/.test(recording)],
  ["speech-recognition errors retain the latest partial Japanese transcript for diagnosis",
    /let partial = self\.lastPartialTranscript/.test(recording) &&
    /let diagnostic = partial\.isEmpty/.test(recording) &&
    /途中認識：/.test(recording) &&
    /recordRecognitionFailure\(diagnostic\)/.test(recording)],
  ["AI failure keeps the Live Activity error visible instead of immediately returning the widget to idle",
    /if hasError \{[\s\S]{0,420}self\.shouldAutoContinue = false[\s\S]{0,420}finishActivity\(endingActivity: false\)[\s\S]{0,120}return/.test(recording) &&
    /: \(pipeline\.lastError != nil \? "error" : "starting"\)/.test(recording)],
  ["speech playback has a bounded timeout and releases its continuation",
    /NEMUVoiceSpeechDurationPolicy\.timeout/.test(speech) &&
    /guard let self, self\.speechContinuation != nil else \{ return \}/.test(speech) &&
    /completeSpeech\(\)/.test(speech)],
  ["recognition handoff completes before automatic next-turn restart",
    /await NEMUVoiceConversationPipeline\.shared\.receive\(transcript:\s*transcript\)/.test(recording) &&
    /Recognition invokes this only after the transcript handoff returns/.test(recording) &&
    /try await self\.start\(isContinuation:\s*true\)/.test(recording)]
];

checks.push(
  ["headless voice bridge delegates model startup to the existing sendMessage routing",
    /async submitTranscript\(rawTranscript\)/.test(web) &&
    /sendTask,[\s\S]{0,500}120000/.test(web) &&
    !/const loaded=await LLM\.load\(\)/.test(web) &&
    /if\(!reply&&!llmReady\)[\s\S]{0,500}await LLM\.load\(\)/.test(web)],
  ["simple Web and Home Screen greetings use Web NEMU's deterministic helper before 1.7B initialization",
    /if\(!reply&&isSimpleChat\(text\)\)[\s\S]{0,260}localReply\(text\)[\s\S]{0,500}if\(!reply&&!llmReady\)/.test(web) &&
    !/NEMU_NATIVE_VOICE_HANDOFF===true&&!reply&&isSimpleChat\(text\)/.test(web)],
  ["native voice exposes separate model startup, Qwen generation, and answer-commit diagnostic stages",
    /conversationStage="1\.7Bモデルの初期化"[\s\S]{0,180}NEMU_NATIVE_VOICE_STAGE=conversationStage/.test(web) &&
    /conversationStage="Qwen3 1\.7B回答生成"[\s\S]{0,180}NEMU_NATIVE_VOICE_STAGE=conversationStage[\s\S]{0,100}LLM\.reply\(/.test(web) &&
    /conversationStage="回答の確定"[\s\S]{0,180}NEMU_NATIVE_VOICE_STAGE=conversationStage[\s\S]{0,180}addMessage\(reply/.test(web)],
  ["native voice timeout reports model readiness and the captured model error",
    /diagnostics=window\.NEMU_SHARED_WEB_BRAIN\.diagnostics\(\)/.test(web) &&
    /modelState=diagnostics\.modelLoading/.test(web) &&
    /diagnostics\.modelError/.test(web) &&
    /1\.7Bモデル：/.test(web)],
  ["native voice timeout keeps ownership until the original Web NEMU task settles",
    /const sendTask=Promise\.resolve\(\)\.then\(\(\)=>sendMessage\(\)\)/.test(web) &&
    /handoffTimedOut=true[\s\S]{0,260}sendTask\.then\(clearHandoff,clearHandoff\)/.test(web) &&
    /if\(!handoffTimedOut\)clearHandoff\(\)/.test(web)],
  ["native voice bridge calls the existing Web NEMU sendMessage pipeline",
    /window\.NEMU_SHARED_WEB_BRAIN\s*=\s*Object\.freeze/.test(web) &&
    /async submitTranscript\(rawTranscript\)/.test(web) &&
    /sendTask,[\s\S]{0,500}120000/.test(web) &&
    /window\.NEMU_NATIVE_VOICE_HANDOFF!==true&&text===lastSubmittedText&&now-lastSubmittedAt<1800/.test(web)],
  ["shared brain bridge returns the existing committed Web NEMU answer and engine identity",
    /answerEngine:\s*"web-nemu-shared"/.test(web) &&
    /history\.slice\(historyStart\)\.reverse\(\)\.find/.test(web) &&
    /reply:\s*committed\.text\.trim\(\)/.test(web)],
  ["voice handoff confirms both user and assistant turns survive Web NEMU storage readback",
    /if\(!Core\.persist\(\)\)throw new Error/.test(web) &&
    /persistedHistory=safeRead\(KEY\.history,\[\]\)/.test(web) &&
    /persistedUser/.test(web) && /persistedReply/.test(web) &&
    /historyPersisted:true/.test(web)],
  ["iOS 26 headless runtime uses WebPage without presenting a WKWebView",
    /final class NEMUHeadlessWebPageRuntime/.test(read("native-companion/NEMUHeadlessWebPageRuntime.swift")) &&
    /private let page: WebPage/.test(read("native-companion/NEMUHeadlessWebPageRuntime.swift")) &&
    /page\.load\(request\)/.test(read("native-companion/NEMUHeadlessWebPageRuntime.swift")) &&
    /page\.callJavaScript\(/.test(read("native-companion/NEMUHeadlessWebPageRuntime.swift"))],
  ["iOS 26 voice requests use the headless WebPage and clear a failed runtime for recovery",
    /if #available\(iOS 26\.0, \*\)/.test(host) &&
    /NEMUHeadlessWebPageRuntime\(/.test(host) &&
    /runtime\.submitTranscript\(/.test(host) &&
    /headlessWebPageRuntime = nil/.test(host)],
  ["headless WebPage forwards the transcript and native memory snapshot to the shared Web NEMU bridge",
    /arguments:\s*\[\s*"transcript": transcript,\s*"nativeContext": nativeContext\s*\]/.test(read("native-companion/NEMUHeadlessWebPageRuntime.swift")) &&
    /api\.syncNativeContext\(contextForRestore\)/.test(read("native-companion/NEMUHeadlessWebPageRuntime.swift")) &&
    /turn = await api\.submitTranscript\(transcript\)/.test(read("native-companion/NEMUHeadlessWebPageRuntime.swift")) &&
    /return \{ \.\.\.turn, memorySync \}/.test(read("native-companion/NEMUHeadlessWebPageRuntime.swift"))],
  ["visible Web NEMU sync excludes the pending utterance before generation and restores it after failure",
    /func syncNativeVoiceHistoryToVisibleWebView\(\s*excludingPendingTranscript pendingTranscript: String\? = nil\s*\)/.test(host) &&
    /last\["role"\] as\? String == "user"/.test(host) &&
    /turns\.removeLast\(\)/.test(host) &&
    /await NEMUCompanionHost\.shared\.syncNativeVoiceHistoryToVisibleWebView\(\)/.test(speech)],
  ["native voice reports the exact number of restored Web and native conversation turns",
    /const memorySync = contextForRestore && contextForRestore !== null/.test(read("native-companion/NEMUHeadlessWebPageRuntime.swift")) &&
    /return \{ \.\.\.turn, memorySync \}/.test(read("native-companion/NEMUHeadlessWebPageRuntime.swift")) &&
    /会話履歴同期：\\\(mergedTurns\)件/.test(host)],
  ["legacy WebView voice path returns the same memory-sync diagnostics envelope",
    /const memorySync = contextForRestore && contextForRestore !== null/.test(host) &&
    /return \{ \.\.\.turn, memorySync \}/.test(host)],
  ["headless and fallback WebView hydration exclude the pending user transcript to prevent duplicate turns",
    /nativeRecentTurns: Array\.isArray\(nativeContext\.nativeRecentTurns\)/.test(read("native-companion/NEMUHeadlessWebPageRuntime.swift")) &&
    /turn\?\.role === "user"/.test(read("native-companion/NEMUHeadlessWebPageRuntime.swift")) &&
    /String\(turn\?\.text \|\| ""\)\.trim\(\) === transcript/.test(read("native-companion/NEMUHeadlessWebPageRuntime.swift")) &&
    /nativeRecentTurns: Array\.isArray\(nativeContext\.nativeRecentTurns\)/.test(host) &&
    /String\(turn\?\.text \|\| ""\)\.trim\(\) === transcript/.test(host)],
  ["headless WebPage validates the exact Web NEMU model but does not block deterministic replies on WebGPU",
    /diagnostics\.answerEngine !== "web-nemu-shared"/.test(read("native-companion/NEMUHeadlessWebPageRuntime.swift")) &&
    /diagnostics\.modelID !== "Qwen3-1\.7B-q4f16_1-MLC"/.test(read("native-companion/NEMUHeadlessWebPageRuntime.swift")) &&
    /Model-backed turns perform their own WebGPU\/adapter checks in LLM\.load\(\)/.test(read("native-companion/NEMUHeadlessWebPageRuntime.swift")) &&
    !/requestAdapter/.test(read("native-companion/NEMUHeadlessWebPageRuntime.swift")) &&
    !/!diagnostics\.webGPUAvailable/.test(read("native-companion/NEMUHeadlessWebPageRuntime.swift"))],
  ["Live Activity exposes headless page startup, transcript handoff, and ready-for-generation stages",
    /message: "Web版NEMUを起動しています…"/.test(read("native-companion/NEMUHeadlessWebPageRuntime.swift")) &&
    /message: "Web版NEMUへ質問を引き渡しています…"/.test(read("native-companion/NEMUHeadlessWebPageRuntime.swift")) &&
    /message: "Web版NEMUの共通回答エンジンを確認しました。回答を生成しています…"/.test(read("native-companion/NEMUHeadlessWebPageRuntime.swift"))],
  ["headless WebPage waits up to 15 seconds for deferred Web NEMU bridge initialization",
    read("native-companion/NEMUHeadlessWebPageRuntime.swift").includes("private func waitForBridgeReady() async throws") &&
    read("native-companion/NEMUHeadlessWebPageRuntime.swift").includes("for _ in 0..<60") &&
    read("native-companion/NEMUHeadlessWebPageRuntime.swift").includes("Task.sleep(for: .milliseconds(250))") &&
    read("native-companion/NEMUHeadlessWebPageRuntime.swift").includes("try await waitForBridgeReady()") &&
    read("native-companion/NEMUHeadlessWebPageRuntime.swift").includes("15秒以内")],
  ["native handoff suppresses duplicate browser speech playback",
    /if\(window\.NEMU_NATIVE_VOICE_HANDOFF===true\)return false/.test(web)],
  ["native handoff preserves unsent user drafts and rejects invalid input",
    /transcript\.length>2000/.test(web) &&
    /if\(input\.value\.trim\(\)\)throw new Error/.test(web)]
);

checks.push(
  ["Japanese voice capture tolerates quiet speech, normal phrase pauses, and longer spoken requests",
    /rmsThreshold: Float = 0\.005/.test(detector) &&
    /silenceLimit: TimeInterval = 4\.0/.test(detector) &&
    /noSpeechLimit: TimeInterval = 15\.0/.test(detector) &&
    /maximumDuration: TimeInterval = 45\.0/.test(detector) &&
    /A 4-second pause window tolerates normal Japanese phrase breaks/.test(detector) &&
    /45-second cap still bounds microphone and Speech resource usage/.test(detector)]
);


checks.push(
  ["Speech finalization timeout is bounded and terminal when neither final nor partial text exists",
    speech.includes("try await Task.sleep(for: .seconds(5))") &&
    speech.includes('onFailureHandler?(self.recognitionModeDescription + "の最終結果が5秒以内に返らず、途中認識結果もありませんでした。")') &&
    (() => {
      const start = speech.indexOf('self.onFailureHandler?(self.recognitionModeDescription');
      const end = speech.indexOf("private func complete(transcript:", start);
      const timeoutPath = speech.slice(start, end);
      return start >= 0 && end > start && timeoutPath.includes("clearCallbacks()") &&
        !timeoutPath.includes("onFinishedHandler?()");
    })()],
  ["Speech audio closure calls task.finish() after ending the input request",
    (() => {
      const start = speech.indexOf("func finish()");
      const end = speech.indexOf("private func complete(transcript:", start);
      const finishPath = speech.slice(start, end);
      return start >= 0 && end > start &&
        finishPath.indexOf("request?.endAudio()") >= 0 &&
        finishPath.indexOf("task?.finish()") > finishPath.indexOf("request?.endAudio()");
    })()],
  ["recognition errors after a partial transcript recover through the same confirmed-transcript pipeline",
    speech.includes("private func complete(error: String) async") &&
    (speech.includes("await self?.complete(error: diagnostic)") || speech.includes("await self.complete(error: diagnostic)")) &&
    /let partial = partialTranscriptSnapshot\.load\(\)[\s\S]{0,100}\.trimmingCharacters/.test(speech) &&
    speech.includes("await complete(transcript: partial, useStablePartialFallback: true)") &&
    speech.includes("Speech error after partial; using stable partial transcript")],
  ["Speech callback stores each non-empty partial synchronously before scheduling MainActor delivery",
    (() => {
      const store = speech.indexOf("partialSnapshot.store(partial)");
      const actorTask = speech.indexOf("Task { @MainActor [weak self] in", store);
      return /private final class NEMUSpeechPartialTranscriptSnapshot: @unchecked Sendable/.test(speech) &&
        speech.includes("private let lock = NSLock()") &&
        speech.includes("func load() -> String") &&
        store >= 0 && actorTask > store;
    })()],
  ["an empty Apple final result recovers the last useful Japanese partial transcript",
    (() => {
      const start = speech.indexOf("private func complete(transcript:");
      const end = speech.indexOf("private func complete(error:", start);
      const completion = speech.slice(start, end);
      return start >= 0 && end > start &&
        completion.includes("let confirmedTranscript = transcript.trimmingCharacters") &&
        completion.includes("let stablePartial = partialTranscriptSnapshot.load()") &&
        completion.includes("let transcriptToDeliver = confirmedTranscript.isEmpty ? stablePartial : confirmedTranscript") &&
        completion.includes('NSLog("NEMU TEST Speech final result was empty; recovering stable partial transcript")') &&
        completion.includes("await onFinalTranscriptHandler?(transcriptToDeliver)");
    })()],
  ["a non-empty stable partial transcript is delivered to the normal final-transcript pipeline when Apple omits its final callback",
    speech.includes("private var latestPartialTranscript = \"\"") &&
    speech.includes("self.latestPartialTranscript = partial") &&
    /await self\??\.complete\(transcript: partial, useStablePartialFallback: true\)/.test(speech) &&
    speech.includes("task?.cancel()") &&
    speech.includes("onFinalTranscriptHandler?(transcriptToDeliver)")],
  ["Speech recognition invokes successful completion only after a non-empty final transcript",
    (() => {
      const start = speech.indexOf("private func complete(transcript:");
      const end = speech.indexOf("private func complete(error:", start);
      const successPath = speech.slice(start, end);
      return start >= 0 && end > start &&
        successPath.indexOf("let transcriptToDeliver = confirmedTranscript.isEmpty ? stablePartial : confirmedTranscript") >= 0 &&
        successPath.indexOf("guard !transcriptToDeliver.isEmpty") < successPath.indexOf("await onFinalTranscriptHandler?(transcriptToDeliver)") &&
        successPath.indexOf("await onFinalTranscriptHandler?(transcriptToDeliver)") < successPath.indexOf("finished?()");
    })()],
  ["Web NEMU replies use a spoken-audio playback session after microphone capture and before synthesis",
    (() => {
      const start = speech.indexOf("func receive(transcript:");
      const end = speech.indexOf("} catch is CancellationError", start);
      const turn = speech.slice(start, end);
      const releaseCapture = turn.indexOf("playbackSession.setActive(false, options: [.notifyOthersOnDeactivation])");
      const playbackCategory = turn.indexOf("playbackSession.setCategory(");
      const playbackActive = turn.indexOf("try playbackSession.setActive(true)");
      const speakReply = turn.indexOf("await speakAndWait(utterance)");
      const releasePlayback = turn.indexOf("try? playbackSession.setActive(false, options: [.notifyOthersOnDeactivation])");
      return start >= 0 && end > start && releaseCapture >= 0 &&
        playbackCategory > releaseCapture && playbackActive > playbackCategory &&
        speakReply > playbackActive && releasePlayback > speakReply &&
        turn.includes(".playback") && turn.includes(".spokenAudio");
    })()],
  ["recognized speech is mirrored into the visible Web NEMU chat before AI generation starts",
    (() => {
      const start = speech.indexOf("func receive(transcript:");
      const end = speech.indexOf("private func generateReplyWithTimeout", start);
      const path = speech.slice(start, end);
      return start >= 0 && end > start &&
        path.indexOf("appendNativeUserTurn(userText: normalized)") < path.indexOf("syncNativeVoiceHistoryToVisibleWebView()") &&
        path.indexOf("syncNativeVoiceHistoryToVisibleWebView(excludingPendingTranscript: normalized)") < path.indexOf("generateReplyWithTimeout(to: normalized)");
    })()],
  ["recognized user speech is saved when the shared Web NEMU handoff fails",
    speech.includes("NEMUVoiceMemoryStore.shared.appendNativeUserTurn(userText: normalized)") &&
    speech.includes("聞き取った内容は保存済み：")],
  ["recognition failure disables auto-continuation before tearing down the active microphone session",
    (() => {
      const start = recording.indexOf("// Recognition failure is terminal");
      const failurePath = recording.slice(start, start + 1200);
      return start >= 0 &&
        failurePath.indexOf("self.shouldAutoContinue = false") < failurePath.indexOf("recordRecognitionFailure") &&
        failurePath.indexOf("recordRecognitionFailure") < failurePath.indexOf("stop(finalizeSpeech: false, preserveActivity: true)");
    })()]
);


checks.push(
  ["Speech permission disclosure explains Apple server processing when local Japanese recognition is unavailable",
    project.includes('端末内で認識できない場合はAppleのサーバーで処理するため、音声を送信します。') &&
    project.includes('INFOPLIST_KEY_NSSpeechRecognitionUsageDescription')],
  ["Japanese speech recognition prefers on-device processing and permits Apple network fallback only when local recognition is unavailable",
    speech.includes('Locale(identifier: "ja-JP")') &&
    speech.includes("audioRequest.requiresOnDeviceRecognition = useOnDeviceRecognition") &&
    speech.includes("let useOnDeviceRecognition = recognizer.supportsOnDeviceRecognition") &&
    speech.includes("Prefer on-device Japanese recognition whenever this device supports it.") && speech.includes("Network recognition is permitted only as Apple") &&
    !speech.includes("guard recognizer.supportsOnDeviceRecognition else") &&
    !speech.includes("onDeviceRecognitionUnavailable")],
  ["Live Activity popup uses high-contrast white text and a translucent message surface",
    widget.includes('.foregroundStyle(.white)') &&
    widget.includes('Color.white.opacity(0.13)') &&
    widget.includes('.foregroundStyle(.white.opacity(0.92))') &&
    widget.includes('.activityBackgroundTint(Color(red: 0.05, green: 0.10, blue: 0.20))')],
  ["voice greeting and microphone capture use separate playback and mixable measurement sessions",
    recording.includes('setCategory(.playback, mode: .spokenAudio, options: [.mixWithOthers])') &&
    recording.includes('.defaultToSpeaker, .mixWithOthers') &&
    recording.includes('options: voiceSessionOptions') &&
    (() => {
      const start = recording.indexOf("func start(isContinuation: Bool = false)");
      const prompt = recording.indexOf("await NEMUVoiceConversationPipeline.shared.speakInitialPrompt()", start);
      const releasePrompt = recording.indexOf("session.setActive(false, options: [.notifyOthersOnDeactivation])", prompt);
      const captureRoute = recording.indexOf("mode: .measurement", releasePrompt);
      const captureActive = recording.indexOf("try session.setActive(true)", captureRoute);
      const permission = recording.indexOf("AVAudioApplication.requestRecordPermission()", captureActive);
      return start >= 0 && prompt > start && releasePrompt > prompt &&
        captureRoute > releasePrompt && captureActive > captureRoute && permission > captureActive &&
        (recording.match(/session\.setActive\(true\)/g) || []).length === 3 &&
        recording.includes('installAudioSessionObservers(session: session)');
    })() &&
    !recording.includes('try session.setCategory(.playAndRecord, mode: .voiceChat, options: [.defaultToSpeaker])')],
  ["Home Screen voice button speaks the exact opening prompt after reserving startup and before microphone permission/capture",
    speech.includes('speakInitialPrompt() async') &&
    speech.includes('ご用件はなんでしょうか') &&
    recording.includes('startupToken = expectedStartupToken') &&
    recording.includes('await NEMUVoiceConversationPipeline.shared.speakInitialPrompt()') &&
    recording.includes('requestRecordPermission') &&
    !recording.includes('func perform() async throws -> some IntentResult {\n        await NEMUVoiceConversationPipeline.shared.speakInitialPrompt()')],
  ["recognition and AI failures are announced through Japanese speech, not only displayed",
    speech.includes('func announceError(_ message: String) async') &&
    speech.includes('await announceLastError()') &&
    speech.includes('申し訳ありません。エラーが発生しました。')],
  ["voice activity cleanup cancels any still-running Apple Speech task before releasing the audio session",
    (() => {
      const start = recording.indexOf("private func finishActivity(");
      const end = recording.indexOf("private func installAudioSessionObservers", start);
      const cleanup = recording.slice(start, end);
      return start >= 0 && end > start &&
        cleanup.includes('speechService?.cancel()\n        speechService = nil') &&
        cleanup.indexOf('speechService?.cancel()') <
          cleanup.indexOf('setActive(false, options: [.notifyOthersOnDeactivation])');
    })()],
  ["voice errors are spoken as actionable Japanese guidance instead of raw platform diagnostics",
    speech.includes('source.localizedCaseInsensitiveContains("permission")') &&
    speech.includes('Web版NEMUのAIモデルを起動できませんでした') &&
    speech.includes('通信状態を確認して、もう一度お試しください') &&
    speech.includes('音声を聞き取れませんでした') &&
    speech.includes('await announceLastError()')],
  ["voice recognition errors are announced only after microphone teardown and playback route activation",
    speech.includes('func announceLastError() async') &&
    speech.includes('session.setCategory(.playback, mode: .spokenAudio') &&
    recording.includes('await self.stop(finalizeSpeech: false, preserveActivity: true)\n                        await NEMUVoiceConversationPipeline.shared.announceLastError()') &&
    recording.includes('await stop(finalizeSpeech: false, preserveActivity: true)\n            await NEMUVoiceConversationPipeline.shared.announceLastError()')],
  ["NEMU mechanical and home-screen vocabulary is supplied as local recognition context",
    speech.includes('"エレベーター"') &&
    speech.includes('"機械設計"') &&
    speech.includes('"シーブ"') &&
    speech.includes('"巻上機"') &&
    speech.includes('"軸受"') &&
    speech.includes('"ホーム画面"')]
);

for (const [name, ok] of checks) {
  assert.equal(ok, true, name);
  console.log("PASS:", name);
}
console.log(`NEMU Home Screen voice handoff contract: ${checks.length} passed.`);

async function runSharedWebBrainBridgeBehaviorChecks() {
  const start = web.indexOf("window.NEMU_SHARED_WEB_BRAIN = Object.freeze({");
  const end = web.indexOf("\n\n/* =========================================", start);
  assert.notEqual(start, -1, "shared Web NEMU bridge source exists");
  assert.notEqual(end, -1, "shared Web NEMU bridge has a bounded source section");
  const bridgeSource = web.slice(start, end);
  const input = { value: "" };
  const history = [];
  const storage = new Map();
  let observedHandoffDuringSend = false;
  let shouldFailGeneration = false;
  let requiresModel = false;
  let modelLoadCalls = 0;
  let forceTimeout = false;
  let holdGeneration = false;
  let resolveHeldGeneration = null;
  const context = {
    window: {}, navigator: { gpu: {} }, sending: false, history,
    setTimeout: (callback, delay) => {
      if (forceTimeout && delay === 120000) {
        queueMicrotask(callback);
        return 991;
      }
      return setTimeout(callback, delay);
    },
    clearTimeout,
    KEY: { history: "nemu_history" },
    WEBLLM_RUNTIME_VERSION: "0.2.89", MODEL_ID: "Qwen3-1.7B-q4f16_1-MLC",
    activeModelId: "", lastLLMError: "", llmReady: false, engine: null, llmLoading: false,
    LLM: { load: async () => { modelLoadCalls++; context.llmReady = true; context.engine = { testEngine: true }; context.activeModelId = context.MODEL_ID; return true; } },
    memory: { name: "", nameReading: "", likes: [], hobbies: [], facts: [], goals: [] },
    persona: { likes: [], hobbies: [] },
    date: () => "2027-01-02",
    Core: { persist: () => { storage.set("nemu_history", context.history.slice()); return true; } },
    $: (id) => id === "input" ? input : null,
    resizeChatInput: () => {},
    renderHistory: () => { context.renderHistoryCalls = (context.renderHistoryCalls || 0) + 1; },
    safeRead: (key, fallback) => storage.has(key) ? storage.get(key) : fallback,
    safeWrite: (key, value) => storage.set(key, value),
    uid: () => "web-conversation-test",
    sendMessage: async () => {
      observedHandoffDuringSend = context.window.NEMU_NATIVE_VOICE_HANDOFF === true;
      context.window.NEMU_NATIVE_VOICE_STAGE = "テスト回答生成";
      const prompt = input.value;
      context.history.push({ role: "user", text: prompt });
      if (holdGeneration) {
        context.sending = true;
        return new Promise((resolve) => {
          resolveHeldGeneration = () => {
            context.history.push({ role: "bot", prompt, text: "遅れて完成したWeb版NEMUの回答" });
            input.value = "";
            context.sending = false;
            resolve();
          };
        });
      }
      if (requiresModel && !context.llmReady) {
        const loaded = await context.LLM.load();
        if (!loaded) throw new Error("simulated model startup failure");
      }
      if (shouldFailGeneration) throw new Error("simulated generation failure");
      context.history.push({ role: "bot", prompt, text: "Web版NEMUの既存回答" });
      input.value = "";
    }
  };
  vm.runInNewContext(bridgeSource, context, { timeout: 1000 });
  const api = context.window.NEMU_SHARED_WEB_BRAIN;
  assert.equal(typeof api.syncNativeContext, "function", "native memory/history hydration API exists");
  assert.equal(typeof api.diagnostics, "function", "native runtime preflight API exists");
  assert.deepEqual(JSON.parse(JSON.stringify(api.diagnostics())), {
    version: 1, answerEngine: "web-nemu-shared", webGPUAvailable: true,
    webLLMRuntimeVersion: "0.2.89", modelID: "Qwen3-1.7B-q4f16_1-MLC",
    activeModelID: "", modelReady: false, modelLoading: false, modelError: "",
    generationInProgress: false, generationStage: "idle", voiceHandoffActive: false
  });
  context.navigator.gpu = undefined;
  assert.equal(api.diagnostics().webGPUAvailable, false, "WKWebView without WebGPU is detected before voice handoff");
  context.navigator.gpu = {};
  const nativeSnapshot = {
    schemaVersion: 1,
    profile: { name: "海翔", nameReading: "かいと", likes: ["機械設計"], hobbies: ["開発"], facts: [], goals: ["NEMU完成"] },
    persona: { likes: ["会話"], hobbies: ["発見"] },
    recentTurns: [
      { role: "user", text: "Web版での前回の質問" },
      { role: "assistant", text: "Web版での前回の回答" }
    ],
    nativeRecentTurns: [
      { role: "user", text: "前回の音声質問" },
      { role: "assistant", text: "前回の音声回答" }
    ]
  };
  const hydrated = api.syncNativeContext(nativeSnapshot);
  assert.equal(hydrated.mergedTurns, 4, "Web and native voice histories are merged into Web NEMU");
  assert.equal(hydrated.mergedWebTurns, 2, "recent Web turns are restored into a fresh WebView");
  assert.equal(hydrated.mergedNativeTurns, 2, "native voice history is merged after Web history");
  assert.equal(context.renderHistoryCalls, 1, "newly hydrated voice turns are rendered into the visible Web NEMU chat");
  assert.equal(context.history.length, 4);
  assert.equal(context.history[0].text, "Web版での前回の質問");
  assert.equal(context.history[1].role, "bot");
  assert.equal(context.history[2].text, "前回の音声質問");
  assert.equal(context.history[3].role, "bot");
  assert.equal(context.memory.name, "海翔");
  assert.equal(context.memory.nameReading, "かいと");
  assert.deepEqual(Array.from(context.memory.likes), ["機械設計"]);
  assert.deepEqual(Array.from(context.persona.likes), ["会話"]);
  assert.equal(api.syncNativeContext(nativeSnapshot).mergedTurns, 0, "repeated hydration does not duplicate native turns");
  assert.equal(context.renderHistoryCalls, 1, "duplicate hydration does not re-render or disturb the visible chat");
  const result = await api.submitTranscript("  音声からの質問  ");
  assert.equal(modelLoadCalls, 0, "a simple greeting does not eagerly initialize or download the 1.7B model");
  assert.equal(context.llmReady, false, "deterministic replies can complete without model startup");
  assert.equal(observedHandoffDuringSend, true);
  assert.equal(result.answerEngine, "web-nemu-shared");
  assert.equal(result.reply, "Web版NEMUの既存回答");
  assert.equal(result.conversationID, "web-conversation-test");
  assert.equal(context.window.NEMU_NATIVE_VOICE_HANDOFF, false);
  assert.equal(input.value, "");
  assert.equal(api.diagnostics().generationStage, "テスト回答生成", "native diagnostics expose the latest pipeline stage");
  assert.equal(api.diagnostics().generationInProgress, false, "native diagnostics expose the generation busy state");
  assert.equal(api.diagnostics().voiceHandoffActive, false, "native diagnostics confirm handoff cleanup");
  assert.equal(context.history.length, 6);

  requiresModel = true;
  const modelBackedResult = await api.submitTranscript("詳しい説明をして");
  assert.equal(modelLoadCalls, 1, "model-backed questions initialize the model through the existing sendMessage route");
  assert.equal(modelBackedResult.reply, "Web版NEMUの既存回答");
  requiresModel = false;

  input.value = "未送信の下書き";
  await assert.rejects(() => api.submitTranscript("別の質問"), /未送信/);
  assert.equal(input.value, "未送信の下書き");
  input.value = "";

  context.sending = true;
  await assert.rejects(() => api.submitTranscript("処理中の質問"), /生成中/);
  context.sending = false;
  await assert.rejects(() => api.submitTranscript("   "), /1〜2000文字/);
  await assert.rejects(() => api.submitTranscript("あ".repeat(2001)), /1〜2000文字/);

  shouldFailGeneration = true;
  await assert.rejects(() => api.submitTranscript("失敗時の質問"), /simulated generation failure/);
  assert.equal(context.window.NEMU_NATIVE_VOICE_HANDOFF, false);
  assert.equal(input.value, "");
  assert.equal(context.history.length, 9);

  // A timeout must not release ownership while the original sendMessage is
  // still running; otherwise a late answer can collide with the next voice turn.
  forceTimeout = true;
  holdGeneration = true;
  await assert.rejects(() => api.submitTranscript("遅延回答の質問"), /120秒以内/);
  assert.equal(context.window.NEMU_NATIVE_VOICE_HANDOFF, true,
    "timed-out Web NEMU generation retains native handoff ownership");
  assert.equal(input.value, "遅延回答の質問",
    "timed-out generation retains its transcript until the original task settles");
  assert.equal(api.diagnostics().generationInProgress, true,
    "the original Web NEMU generation remains visibly busy after timeout");
  assert.equal(typeof resolveHeldGeneration, "function");
  resolveHeldGeneration();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(context.window.NEMU_NATIVE_VOICE_HANDOFF, false,
    "handoff ownership is released only after the original generation settles");
  assert.equal(input.value, "");
  assert.equal(api.diagnostics().generationInProgress, false);
  assert.equal(context.history.at(-1).text, "遅れて完成したWeb版NEMUの回答");
  console.log("PASS: shared Web NEMU bridge runtime behavior (history restore, existing pipeline, draft safety, timeout ownership, late completion cleanup, failure cleanup)");
}

runSharedWebBrainBridgeBehaviorChecks().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

