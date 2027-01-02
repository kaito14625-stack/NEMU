import AVFoundation
import Foundation
import Speech

/// Thread-safe snapshot of the most recent useful hypothesis.
///
/// SFSpeechRecognizer invokes its result handler outside the main actor. The
/// microphone/VAD can request finalization while a MainActor Task for the same
/// partial result is still queued. Store the transcript synchronously in the
/// callback so finish()/error recovery can never outrun that actor hop.
private final class NEMUSpeechPartialTranscriptSnapshot: @unchecked Sendable {
    private let lock = NSLock()
    private var value = ""

    func store(_ transcript: String) {
        let normalized = transcript.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !normalized.isEmpty else { return }
        lock.lock()
        defer { lock.unlock() }
        value = normalized
    }

    func load() -> String {
        lock.lock()
        defer { lock.unlock() }
        return value
    }

    func clear() {
        lock.lock()
        defer { lock.unlock() }
        value = ""
    }
}

/// Streams microphone PCM buffers into Apple's Japanese Speech recognizer.
/// No audio file is created. Recognition permission is separate from microphone permission.
@MainActor
final class NEMUJapaneseSpeechRecognizer {
    private let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "ja-JP"))
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var finishTimeoutTask: Task<Void, Never>?
    private var latestPartialTranscript = ""
    private var partialTranscriptSnapshot = NEMUSpeechPartialTranscriptSnapshot()
    private var onPartialTranscriptHandler: ((String) async -> Void)?
    private var onFinalTranscriptHandler: ((String) async -> Void)?
    private var onFinishedHandler: (() -> Void)?
    private var onFailureHandler: ((String) -> Void)?
    private var didFinish = false
    private var recognitionModeDescription = "Apple日本語音声認識"

    func authorize() async throws {
        let status = await withCheckedContinuation { continuation in
            SFSpeechRecognizer.requestAuthorization { continuation.resume(returning: $0) }
        }
        guard status == .authorized else { throw NEMUSpeechError.permissionDenied }
        guard let recognizer, recognizer.isAvailable else {
            throw NEMUSpeechError.recognizerUnavailable
        }
        // Prefer on-device Japanese recognition whenever this device supports it.
        // Network recognition is permitted only as Apple's fallback when local
        // recognition is unavailable, as explicitly approved for NEMU TEST.
    }

    func start(
        onPartialTranscript: @escaping (String) async -> Void,
        onFinalTranscript: @escaping (String) async -> Void,
        onFinished: @escaping () -> Void,
        onFailure: @escaping (String) -> Void
    ) throws -> SFSpeechAudioBufferRecognitionRequest {
        guard request == nil, task == nil else { throw NEMUSpeechError.alreadyRunning }
        guard let recognizer, recognizer.isAvailable else { throw NEMUSpeechError.recognizerUnavailable }
        let useOnDeviceRecognition = recognizer.supportsOnDeviceRecognition
        recognitionModeDescription = useOnDeviceRecognition ? "端末内日本語音声認識" : "Appleサーバー日本語音声認識"

        let audioRequest = SFSpeechAudioBufferRecognitionRequest()
        audioRequest.shouldReportPartialResults = true
        audioRequest.taskHint = .dictation
        // Bias Japanese recognition toward vocabulary used in NEMU conversations.
        // When local recognition is unavailable, Apple's Speech service may process
        // audio outside this device; this fallback is enabled only for NEMU TEST.
        audioRequest.contextualStrings = [
            "NEMU", "ネム", "おはよう", "おはようございます", "こんにちは", "こんばんは",
            "ありがとう", "お願いします", "今何してる", "エレベーター", "エレベータ",
            "機械設計", "機械開発", "フジテック", "シーブ", "ロープ", "巻上機",
            "軸受", "ベアリング", "Qwen", "ウィジェット", "ホーム画面"
        ]
        audioRequest.requiresOnDeviceRecognition = useOnDeviceRecognition
        request = audioRequest
        didFinish = false
        latestPartialTranscript = ""
        partialTranscriptSnapshot.clear()
        let partialSnapshot = partialTranscriptSnapshot
        onPartialTranscriptHandler = onPartialTranscript
        onFinalTranscriptHandler = onFinalTranscript
        onFinishedHandler = onFinished
        onFailureHandler = onFailure

        // Apple's final callback is asynchronous. A bounded timeout prevents a stuck
        // recognizer from retaining the Live Activity and audio session indefinitely.
        task = recognizer.recognitionTask(with: audioRequest) { [weak self] result, error in
            if let result, result.isFinal {
                let transcript = result.bestTranscription.formattedString
                    .trimmingCharacters(in: .whitespacesAndNewlines)
                Task { @MainActor [weak self] in
                    await self?.complete(transcript: transcript)
                }
                return
            }
            if let result {
                let partial = result.bestTranscription.formattedString
                    .trimmingCharacters(in: .whitespacesAndNewlines)
                if !partial.isEmpty {
                    // Save immediately on Speech's callback queue. The capture
                    // service's MainActor callback is deliberately secondary:
                    // finalization may begin before that Task gets scheduled.
                    partialSnapshot.store(partial)
                    Task { @MainActor [weak self] in
                        guard let self, !self.didFinish else { return }
                        self.latestPartialTranscript = partial
                        await self.onPartialTranscriptHandler?(partial)
                    }
                }
            }
            if let error {
                let nsError = error as NSError
                let errorDomain = nsError.domain
                let errorCode = nsError.code
                let errorDescription = error.localizedDescription
                Task { @MainActor [weak self] in
                    guard let self else { return }
                    let diagnostic = self.recognitionModeDescription +
                        "エラー（" + errorDomain + " / " + String(errorCode) +
                        "）：" + errorDescription
                    await self.complete(error: diagnostic)
                }
            }
        }
        return audioRequest
    }

    /// Preserve a hypothesis already accepted by the capture/VAD layer.
    /// Speech's callback queue and the MainActor UI callback are independent;
    /// mirroring here ensures finalization/error recovery uses the same latest text.
    func retainPartialTranscript(_ transcript: String) {
        partialTranscriptSnapshot.store(transcript)
    }

    /// Ends the audio buffer and explicitly tells Apple's recognition task to
    /// finish processing. Apple documents that buffer-based recognition does not
    /// complete until SFSpeechRecognitionTask.finish() is called.
    ///
    /// Some iOS routes still omit the final callback after delivering a stable
    /// partial hypothesis. After a short grace period, use that last non-empty
    /// hypothesis rather than discarding speech already understood by Apple.
    func finish() {
        request?.endAudio()
        request = nil
        task?.finish()
        finishTimeoutTask?.cancel()
        finishTimeoutTask = Task { @MainActor [weak self] in
            do {
                try await Task.sleep(for: .seconds(5))
            } catch {
                return
            }
            guard let self, !self.didFinish else { return }
            let partial = self.partialTranscriptSnapshot.load()
                .trimmingCharacters(in: .whitespacesAndNewlines)
            if !partial.isEmpty {
                NSLog("NEMU TEST Speech final callback missing; using stable partial transcript")
                self.finishTimeoutTask = nil
                await self.complete(transcript: partial, useStablePartialFallback: true)
                return
            }
            self.didFinish = true
            self.task?.cancel()
            self.task = nil
            self.request = nil
            self.onFailureHandler?(self.recognitionModeDescription + "の最終結果が5秒以内に返らず、途中認識結果もありませんでした。")
            self.finishTimeoutTask = nil
            // Failure is terminal. The capture service's onFailure handler owns
            // cancellation and teardown; do not also invoke onFinished, which could
            // race that teardown and schedule an automatic microphone restart.
            self.clearCallbacks()
        }
    }

    private func complete(transcript: String, useStablePartialFallback: Bool = false) async {
        guard !didFinish else { return }
        let confirmedTranscript = transcript.trimmingCharacters(in: .whitespacesAndNewlines)
        // A few iOS/Speech routes can emit an isFinal result with an empty
        // formattedString even though earlier callbacks recognized the words.
        // In that case prefer the stable partial hypothesis over reporting a
        // false recognition failure.
        let stablePartial = partialTranscriptSnapshot.load()
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let transcriptToDeliver = confirmedTranscript.isEmpty ? stablePartial : confirmedTranscript
        if confirmedTranscript.isEmpty && !stablePartial.isEmpty {
            NSLog("NEMU TEST Speech final result was empty; recovering stable partial transcript")
        }
        didFinish = true
        finishTimeoutTask?.cancel()
        finishTimeoutTask = nil
        if useStablePartialFallback || confirmedTranscript.isEmpty {
            // Cancel any late Apple callback before handing the same recognized
            // words to the normal Web NEMU pipeline.
            task?.cancel()
        }
        task = nil
        request = nil
        guard !transcriptToDeliver.isEmpty else {
            // Empty recognition is a terminal failure, not a successful turn.
            // Keep the callback contract exclusive so cleanup cannot race auto-restart.
            onFailureHandler?("音声を文字に変換できませんでした。")
            clearCallbacks()
            return
        }
        await onFinalTranscriptHandler?(transcriptToDeliver)
        let finished = onFinishedHandler
        clearCallbacks()
        finished?()
    }

    private func complete(error: String) async {
        guard !didFinish else { return }
        let partial = partialTranscriptSnapshot.load()
            .trimmingCharacters(in: .whitespacesAndNewlines)
        if !partial.isEmpty {
            // Apple can emit an error after already recognizing useful Japanese
            // words. Preserve that input and pass it through the same final
            // transcript -> Web NEMU -> Japanese speech pipeline.
            NSLog("NEMU TEST Speech error after partial; using stable partial transcript: %@", error)
            await complete(transcript: partial, useStablePartialFallback: true)
            return
        }
        didFinish = true
        finishTimeoutTask?.cancel()
        finishTimeoutTask = nil
        task = nil
        request = nil
        // A recognition error with no usable hypothesis is terminal. onFailure
        // owns session teardown; do not also schedule an automatic restart.
        onFailureHandler?(recognitionModeDescription + "エラー：" + error)
        clearCallbacks()
    }

    private func clearCallbacks() {
        onPartialTranscriptHandler = nil
        onFinalTranscriptHandler = nil
        onFinishedHandler = nil
        onFailureHandler = nil
    }

    func cancel() {
        finishTimeoutTask?.cancel()
        finishTimeoutTask = nil
        task?.cancel()
        task = nil
        request = nil
        partialTranscriptSnapshot.clear()
        didFinish = true
        clearCallbacks()
    }
}

enum NEMUSpeechError: LocalizedError {
    case permissionDenied
    case recognizerUnavailable
    case alreadyRunning

    var errorDescription: String? {
        switch self {
        case .permissionDenied: return "日本語音声認識の許可がありません。設定から音声認識を許可してください。"
        case .recognizerUnavailable: return "日本語音声認識を現在利用できません。"
        case .alreadyRunning: return "音声認識は既に実行中です。"
        }
    }
}

/// AI service boundary. A production backend must be authenticated and configured explicitly.
protocol NEMUVoiceAIService: Sendable {
    func generateReply(to JapaneseTranscript: String) async throws -> String
}

enum NEMUVoiceAIError: LocalizedError {
    case unavailable(String)

    var errorDescription: String? {
        switch self {
        case .unavailable(let reason):
            return "NEMUの共通回答エンジンを利用できません: " + reason
        }
    }
}

/// Extension-only fail-closed guard. The widget extension must never attempt
/// to create a second WebView or select another model; LiveActivityIntent must
/// execute the real voice turn in the containing app process.
struct NEMUSharedWebBrainUnavailableVoiceAIService: NEMUVoiceAIService {
    func generateReply(to JapaneseTranscript: String) async throws -> String {
        throw NEMUVoiceAIError.unavailable(
            "ホーム画面音声処理がアプリ本体ではなくウィジェット拡張で実行されました。別のAIには切り替えず停止しました。"
        )
    }
}

#if !NEMU_WIDGET_EXTENSION
/// Executes the same browser-resident Web NEMU engine through the app-process
/// WKWebView. No alternate model or reduced prompt is selected.
@MainActor
struct NEMUSharedWebBrainVoiceAIService: NEMUVoiceAIService {
    func generateReply(to JapaneseTranscript: String) async throws -> String {
        try await NEMUCompanionHost.shared.generateSharedWebBrainReply(
            transcript: JapaneseTranscript
        )
    }
}
#endif

enum NEMUVoiceAIServiceFactory {
    @MainActor
    static func make() -> any NEMUVoiceAIService {
        #if NEMU_WIDGET_EXTENSION
        // App Intents using LiveActivityIntent execute in the app process.
        // The extension copy exists only to satisfy target compilation.
        return NEMUSharedWebBrainUnavailableVoiceAIService()
        #else
        return NEMUSharedWebBrainVoiceAIService()
        #endif
    }
}

/// Native Japanese speech output and the explicit AI handoff boundary.
@MainActor
final class NEMUVoiceConversationPipeline: NSObject {
    static let shared = NEMUVoiceConversationPipeline()
    private let ai: any NEMUVoiceAIService = NEMUVoiceAIServiceFactory.make()
    private let synthesizer = AVSpeechSynthesizer()
    private var speechContinuation: CheckedContinuation<Void, Never>?
    private var speechTimeoutTask: Task<Void, Never>?
    private var generationTask: Task<String, Error>?
    private var generationContinuation: CheckedContinuation<String, Error>?
    private var generationTimeoutTask: Task<Void, Never>?
    private var generationRequestID: UUID?
    private(set) var lastTranscript: String?
    private(set) var lastError: String?
    private(set) var isSessionCancelled = false
    // Every native conversation lifetime owns a generation token. This prevents an
    // older suspended receive() from resuming after stop + a newer start.
    private var sessionGeneration = UUID()
    private var turnState = NEMUVoiceTurnState()

    private override init() {
        super.init()
        synthesizer.delegate = self
    }

    func beginSession() {
        sessionGeneration = UUID()
        isSessionCancelled = false
        lastError = nil
        turnState.reset()
        _ = turnState.beginListening()
    }

    /// Speak the invitation before opening the microphone.
    func speakInitialPrompt() async {
        await speakTextAndWait("ご用件はなんでしょうか")
    }

    /// Speak actionable errors as well as publishing them to the Live Activity.
    func announceError(_ message: String) async {
        let detail = String(message.trimmingCharacters(in: .whitespacesAndNewlines).prefix(180))
        let spoken = detail.isEmpty
            ? "申し訳ありません。エラーが発生しました。もう一度お試しください。"
            : "申し訳ありません。エラーが発生しました。" + detail + "。もう一度お試しください。"
        // Recognition teardown may have deactivated the capture session. Reactivate
        // a playback-only route so the spoken error is not cut off by microphone cleanup.
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .spokenAudio, options: [.mixWithOthers, .duckOthers])
        try? session.setActive(true)
        await speakTextAndWait(spoken)
        try? session.setActive(false, options: [.notifyOthersOnDeactivation])
    }

    func announceLastError() async {
        let source = lastError ?? ""
        let spokenDetail: String
        if let partialRange = source.range(of: "途中認識：") {
            let partialStart = partialRange.upperBound
            let partialEnd = source[partialStart...].firstIndex(of: "）") ?? source.endIndex
            let partial = String(source[partialStart..<partialEnd])
                .trimmingCharacters(in: .whitespacesAndNewlines)
            let cause = String(source[..<partialRange.lowerBound])
                .trimmingCharacters(in: .whitespacesAndNewlines)
            spokenDetail = partial.isEmpty
                ? "音声認識の確定結果を取得できず終了しました。"
                : "「" + partial + "」までは認識しましたが、音声認識の確定結果を取得できず終了しました。";
            NSLog("NEMU TEST voice recognition failure: %@", cause);
        } else if source.localizedCaseInsensitiveContains("permission") || source.contains("許可") {
            spokenDetail = "マイクまたは音声認識の許可がありません。iPhoneの設定でNEMUへのアクセスを許可してください。"
        } else if source.contains("音声が検出されませんでした") ||
                    source.contains("文字に変換できません") {
            spokenDetail = "音声を聞き取れませんでした。少しゆっくり、マイクに近づいてお話しください。"
        } else if source.localizedCaseInsensitiveContains("WebGPU") ||
                    source.contains("1.7B") ||
                    source.contains("モデル") {
            spokenDetail = "Web版NEMUのAIモデルを起動できませんでした。TEST画面でモデルの読み込み状態を確認してください。"
        } else if source.localizedCaseInsensitiveContains("network") ||
                    source.localizedCaseInsensitiveContains("timeout") ||
                    source.contains("時間内") ||
                    source.contains("通信") {
            spokenDetail = "音声認識または回答生成が時間内に完了しませんでした。通信状態を確認して、もう一度お試しください。"
        } else if source.contains("日本語音声認識を現在利用できません") {
            spokenDetail = "日本語音声認識を利用できません。通信状態とiPhoneの音声認識設定を確認してください。"
        } else {
            // Unknown failures must not collapse into the same generic spoken
            // message. The exact native/WebPage/JavaScript cause is needed to
            // diagnose the real-device handoff without asking the user for logs.
            spokenDetail = source.isEmpty
                ? "音声処理に失敗しました。もう一度、短く話しかけてください。"
                : "音声処理に失敗しました。原因は、" +
                    String(source.replacingOccurrences(of: "\\n", with: " ")
                        .replacingOccurrences(of: "\\r", with: " ")
                        .prefix(140)) +
                    "。"
        }
        await announceError(spokenDetail)
    }

    /// A reply may already have been spoken successfully when the next microphone
    /// turn fails to reopen. Keep that distinct from recognition/generation failure.
    func recordMicrophoneRestartFailure(_ message: String) {
        let detail = String(message.trimmingCharacters(in: .whitespacesAndNewlines).prefix(180))
        lastError = "回答は完了しました。次の聞き取りを開始できませんでした。" +
            (detail.isEmpty ? "" : detail)
        turnState.fail()
    }

    /// Do not announce a successful reply's microphone restart problem as
    /// "音声認識に失敗しました"; the user has already received the answer.
    func announceMicrophoneRestartFailure() async {
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .spokenAudio, options: [.mixWithOthers, .duckOthers])
        try? session.setActive(true)
        await speakTextAndWait(
            "回答は完了しました。ただ、次の聞き取りを開始できなかったため、もう一度NEMUと声で話すボタンを押してください。"
        )
        try? session.setActive(false, options: [.notifyOthersOnDeactivation])
    }

    func beginTranscription() {
        _ = turnState.beginTranscribing()
    }

    func cancelSession() {
        isSessionCancelled = true
        // Invalidate suspended receive() calls before cancelling their model task.
        // A subsequent beginSession() receives a different token and cannot revive them.
        sessionGeneration = UUID()
        // Cancel an in-flight shared Web NEMU generation immediately when the user stops
        // or iOS interrupts the session; do not leave answer-generation work running in background.
        generationTask?.cancel()
        if let requestID = generationRequestID {
            completeGeneration(.failure(CancellationError()), requestID: requestID)
        } else {
            generationTask = nil
        }
        turnState.stop()
        stopSpeaking()
    }

    func receive(transcript: String) async {
        let normalized = transcript.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !normalized.isEmpty, !isSessionCancelled else { return }
        let expectedSession = sessionGeneration
        lastTranscript = normalized
        lastError = nil
        guard turnState.beginThinking() else { return }
        // Commit the recognized user text before attempting AI generation. This
        // preserves the actual speech in native history even when Web NEMU fails.
        NEMUVoiceMemoryStore.shared.appendNativeUserTurn(userText: normalized)
        #if !NEMU_WIDGET_EXTENSION
        await NEMUCompanionHost.shared.syncNativeVoiceHistoryToVisibleWebView(excludingPendingTranscript: normalized)
        #endif
        // Publish the actual recognized Japanese words so the Home Screen
        // widget can confirm that speech reached the AI handoff.
        await NEMUVoiceCaptureService.shared.publishConversationPhase(
            "thinking",
            message: "聞き取った内容：" + String(normalized.prefix(160))
        )
        // publishConversationPhase() suspends. The user may stop or start a new
        // session while ActivityKit updates; never launch stale model work afterward.
        guard sessionGeneration == expectedSession, !isSessionCancelled else { return }
        do {
            // Keep a cancellable handle while the shared Web NEMU engine is generating.
            // A Live Activity stop or audio interruption must not allow a late reply
            // to start speaking after the user has ended the session.
            let reply = try await generateReplyWithTimeout(to: normalized)
            guard sessionGeneration == expectedSession,
                  !isSessionCancelled else { return }
            guard !reply.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
                throw NEMUVoicePipelineError.emptyReply
            }
            // Persist successful native turns separately so a later WebView sync
            // cannot overwrite the Home Screen conversation history.
            NEMUVoiceMemoryStore.shared.appendNativeAssistantTurn(reply: reply)
            // If the app's visible TEST WebView exists, mirror the committed native
            // turn into its actual chat history. A later app launch also hydrates it
            // from the same local snapshot in NEMUCompanionHost.webView(didFinish:).
            #if !NEMU_WIDGET_EXTENSION
            await NEMUCompanionHost.shared.syncNativeVoiceHistoryToVisibleWebView()
            #endif
            guard let japaneseVoice = AVSpeechSynthesisVoice(language: "ja-JP") else {
                throw NEMUVoicePipelineError.japaneseVoiceUnavailable
            }
            let utterance = AVSpeechUtterance(string: reply)
            utterance.voice = japaneseVoice
            utterance.rate = AVSpeechUtteranceDefaultSpeechRate
            guard sessionGeneration == expectedSession,
                  !isSessionCancelled, turnState.beginSpeaking() else { return }
            // Keep the spoken text available to the Home Screen widget while TTS runs.
            await NEMUVoiceCaptureService.shared.publishConversationPhase(
                "speaking",
                message: String(reply.prefix(240))
            )
            // A stop/new session can arrive during the ActivityKit update above.
            guard sessionGeneration == expectedSession, !isSessionCancelled else { return }

            // The microphone uses measurement mode for recognition. Switch to a
            // dedicated spoken-audio playback route before reading the Web NEMU reply,
            // then release it so the continuation can reopen the microphone cleanly.
            let playbackSession = AVAudioSession.sharedInstance()
            try playbackSession.setActive(false, options: [.notifyOthersOnDeactivation])
            try playbackSession.setCategory(
                .playback,
                mode: .spokenAudio,
                options: [.mixWithOthers, .duckOthers]
            )
            try playbackSession.setActive(true)
            await speakAndWait(utterance)
            try? playbackSession.setActive(false, options: [.notifyOthersOnDeactivation])
        } catch is CancellationError {
            // A user stop is an intentional end, not an AI failure.
            guard sessionGeneration == expectedSession else { return }
            lastError = nil
        } catch {
            // An obsolete turn must not overwrite the current session's visible error.
            guard sessionGeneration == expectedSession, !isSessionCancelled else { return }
            generationTask = nil
            lastError = error.localizedDescription
            // A failed generation still leaves the recognized user turn visible in
            // the in-app Web NEMU history; restore it now without an exclusion.
            #if !NEMU_WIDGET_EXTENSION
            await NEMUCompanionHost.shared.syncNativeVoiceHistoryToVisibleWebView()
            #endif
            turnState.fail()
            await NEMUVoiceCaptureService.shared.publishConversationPhase(
                "error",
                message: "聞き取った内容は保存済み：" + String(normalized.prefix(120)) +
                    "／回答処理：" + String(error.localizedDescription.prefix(160))
            )
            await announceLastError()
        }
    }

    /// Bound the Web NEMU handoff independently of JavaScript timers. A headless
    /// WebPage can be background-throttled; the Live Activity must still receive
    /// a terminal error instead of remaining on "thinking" indefinitely.
    private func generateReplyWithTimeout(to transcript: String) async throws -> String {
        let requestID = UUID()
        let generation = Task { try await ai.generateReply(to: transcript) }
        generationTask = generation

        let timeoutSeconds = NEMUVoiceIntentRouter.intent(for: transcript) == .currentInformation
            ? 50
            : 135
        let timeout: Duration = .seconds(Int64(timeoutSeconds))

        return try await withCheckedThrowingContinuation { continuation in
            generationRequestID = requestID
            generationContinuation = continuation

            Task { @MainActor [weak self] in
                do {
                    let reply = try await generation.value
                    self?.completeGeneration(.success(reply), requestID: requestID)
                } catch {
                    self?.completeGeneration(.failure(error), requestID: requestID)
                }
            }

            generationTimeoutTask = Task { @MainActor [weak self] in
                do {
                    try await Task.sleep(for: timeout)
                } catch {
                    return
                }
                guard let self, self.generationRequestID == requestID else { return }
                self.generationTask?.cancel()
                self.completeGeneration(
                    .failure(NEMUVoicePipelineError.generationTimedOut(seconds: timeoutSeconds)),
                    requestID: requestID
                )
            }
        }
    }

    /// Exactly one of the model result, cancellation, or deadline may resume a turn.
    private func completeGeneration(_ result: Result<String, Error>, requestID: UUID) {
        guard generationRequestID == requestID,
              let continuation = generationContinuation else { return }
        generationRequestID = nil
        generationContinuation = nil
        generationTimeoutTask?.cancel()
        generationTimeoutTask = nil
        generationTask = nil
        continuation.resume(with: result)
    }

    func recordRecognitionFailure(_ message: String) {
        lastError = "音声認識に失敗しました: " + message
        turnState.fail()
        Task { @MainActor in
            await NEMUVoiceCaptureService.shared.publishConversationPhase("error")
        }
    }

    private func speakTextAndWait(_ text: String) async {
        let utterance = AVSpeechUtterance(string: text)
        utterance.voice = AVSpeechSynthesisVoice(language: "ja-JP")
        utterance.rate = AVSpeechUtteranceDefaultSpeechRate
        await speakAndWait(utterance)
    }

    private func speakAndWait(_ utterance: AVSpeechUtterance) async {
        await withCheckedContinuation { continuation in
            speechContinuation = continuation
            // AVSpeechSynthesizer normally calls its delegate, but interruptions or
            // media-service resets must not leave the Live Activity suspended forever.
            speechTimeoutTask?.cancel()
            speechTimeoutTask = Task { @MainActor [weak self] in
                do {
                    let timeout = NEMUVoiceSpeechDurationPolicy.timeout(
                        forCharacterCount: utterance.speechString.count
                    )
                    try await Task.sleep(for: .seconds(timeout))
                } catch {
                    return
                }
                guard let self, self.speechContinuation != nil else { return }
                self.synthesizer.stopSpeaking(at: .immediate)
                self.completeSpeech()
            }
            synthesizer.speak(utterance)
        }
    }

    func stopSpeaking() {
        // Cancel both phases of the turn: model generation and speech playback.
        generationTask?.cancel()
        generationTask = nil
        if synthesizer.isSpeaking {
            synthesizer.stopSpeaking(at: .immediate)
        }
        // The delegate is not guaranteed to fire when playback has already been
        // interrupted; release any waiter explicitly and idempotently.
        if speechContinuation != nil {
            completeSpeech()
        }
    }

    fileprivate func completeSpeech() {
        speechTimeoutTask?.cancel()
        speechTimeoutTask = nil
        speechContinuation?.resume()
        speechContinuation = nil
    }
}

extension NEMUVoiceConversationPipeline: @preconcurrency AVSpeechSynthesizerDelegate {
    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        completeSpeech()
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        completeSpeech()
    }
}

enum NEMUVoicePipelineError: LocalizedError {
    case emptyReply
    case japaneseVoiceUnavailable
    case generationTimedOut(seconds: Int)

    var errorDescription: String? {
        switch self {
        case .emptyReply:
            return "AIから空の返答が返されました。"
        case .japaneseVoiceUnavailable:
            return "日本語音声が端末で利用できないため、読み上げを開始できません。"
        case .generationTimedOut(let seconds):
            return "Web版NEMUの回答生成が" + String(seconds) + "秒以内に完了しませんでした。もう一度お試しください。"
        }
    }
}
