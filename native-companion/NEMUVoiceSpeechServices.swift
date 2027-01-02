import AVFoundation
import Foundation
import FoundationModels
import Speech

/// Streams microphone PCM buffers into Apple's Japanese Speech recognizer.
/// No audio file is created. Recognition permission is separate from microphone permission.
@MainActor
final class NEMUJapaneseSpeechRecognizer {
    private let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "ja-JP"))
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var finishTimeoutTask: Task<Void, Never>?
    private var onPartialTranscriptHandler: ((String) async -> Void)?
    private var onFinalTranscriptHandler: ((String) async -> Void)?
    private var onFinishedHandler: (() -> Void)?
    private var onFailureHandler: ((String) -> Void)?
    private var didFinish = false

    func authorize() async throws {
        let status = await withCheckedContinuation { continuation in
            SFSpeechRecognizer.requestAuthorization { continuation.resume(returning: $0) }
        }
        guard status == .authorized else { throw NEMUSpeechError.permissionDenied }
        guard let recognizer, recognizer.isAvailable else {
            throw NEMUSpeechError.recognizerUnavailable
        }
        // Privacy-first: never fall back to Apple's network speech service.
        // If this device cannot recognize Japanese locally, fail before capture.
        guard recognizer.supportsOnDeviceRecognition else {
            throw NEMUSpeechError.onDeviceRecognitionUnavailable
        }
    }

    func start(
        onPartialTranscript: @escaping (String) async -> Void,
        onFinalTranscript: @escaping (String) async -> Void,
        onFinished: @escaping () -> Void,
        onFailure: @escaping (String) -> Void
    ) throws -> SFSpeechAudioBufferRecognitionRequest {
        guard request == nil, task == nil else { throw NEMUSpeechError.alreadyRunning }
        guard let recognizer, recognizer.isAvailable else { throw NEMUSpeechError.recognizerUnavailable }
        guard recognizer.supportsOnDeviceRecognition else {
            throw NEMUSpeechError.onDeviceRecognitionUnavailable
        }

        let audioRequest = SFSpeechAudioBufferRecognitionRequest()
        audioRequest.shouldReportPartialResults = true
        audioRequest.taskHint = .dictation
        audioRequest.requiresOnDeviceRecognition = true
        request = audioRequest
        didFinish = false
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
                    Task { @MainActor [weak self] in
                        await self?.onPartialTranscriptHandler?(partial)
                    }
                }
            }
            if let error {
                Task { @MainActor [weak self] in
                    self?.complete(error: error.localizedDescription)
                }
            }
        }
        return audioRequest
    }

    /// Ends audio input and waits briefly for Apple's final recognition callback.
    /// The timeout is a cleanup path, not a fabricated transcript or successful result.
    func finish() {
        request?.endAudio()
        request = nil
        finishTimeoutTask?.cancel()
        finishTimeoutTask = Task { @MainActor [weak self] in
            do {
                try await Task.sleep(for: .seconds(12))
            } catch {
                return
            }
            guard let self, !self.didFinish else { return }
            self.task?.cancel()
            self.task = nil
            self.request = nil
            self.didFinish = true
            self.onFailureHandler?("音声認識の最終結果が12秒以内に返りませんでした。")
            self.finishTimeoutTask = nil
            // Failure is terminal. The capture service's onFailure handler owns
            // cancellation and teardown; do not also invoke onFinished, which could
            // race that teardown and schedule an automatic microphone restart.
            self.clearCallbacks()
        }
    }

    private func complete(transcript: String) async {
        guard !didFinish else { return }
        didFinish = true
        finishTimeoutTask?.cancel()
        finishTimeoutTask = nil
        task = nil
        request = nil
        guard !transcript.isEmpty else {
            // Empty recognition is a terminal failure, not a successful turn.
            // Keep the callback contract exclusive so cleanup cannot race auto-restart.
            onFailureHandler?("音声を文字に変換できませんでした。")
            clearCallbacks()
            return
        }
        await onFinalTranscriptHandler?(transcript)
        let finished = onFinishedHandler
        clearCallbacks()
        finished?()
    }

    private func complete(error: String) {
        guard !didFinish else { return }
        didFinish = true
        finishTimeoutTask?.cancel()
        finishTimeoutTask = nil
        task = nil
        request = nil
        // A recognition error is terminal. onFailure owns session teardown;
        // invoking onFinished as well can race teardown and auto-continuation.
        onFailureHandler?(error)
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
        didFinish = true
        clearCallbacks()
    }
}

enum NEMUSpeechError: LocalizedError {
    case permissionDenied
    case recognizerUnavailable
    case onDeviceRecognitionUnavailable
    case alreadyRunning

    var errorDescription: String? {
        switch self {
        case .permissionDenied: return "日本語音声認識の許可がありません。設定から音声認識を許可してください。"
        case .recognizerUnavailable: return "日本語音声認識を現在利用できません。"
        case .onDeviceRecognitionUnavailable: return "この端末では日本語の端末内音声認識を利用できません。プライバシー保護のため、オンライン認識には切り替えません。"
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
    case unsupportedOS

    var errorDescription: String? {
        switch self {
        case .unavailable(let reason):
            return "端末内AIを利用できません: " + reason
        case .unsupportedOS:
            return "端末内AIにはiOS 26以降が必要です。"
        }
    }
}

/// Uses Apple's system-managed on-device model. No transcript is sent to NEMU servers.
@available(iOS 26.0, *)
@MainActor
final class NEMUAppleFoundationModelsVoiceAIService: NEMUVoiceAIService {
    func generateReply(to JapaneseTranscript: String) async throws -> String {
        let model = SystemLanguageModel.default
        guard case .available = model.availability else {
            throw NEMUVoiceAIError.unavailable("Apple Intelligenceのモデルが未準備、無効、またはこの端末で利用できません。設定とモデル準備状態を確認してください。")
        }
        guard model.supportsLocale(Locale(identifier: "ja-JP")) else {
            throw NEMUVoiceAIError.unavailable("現在の端末内モデルは日本語に対応していません。")
        }

        // Create a fresh session for each turn. The bounded local memory snapshot
        // already carries recent context; retaining a second growing transcript in
        // LanguageModelSession would duplicate history and exhaust the context window.
        let session = LanguageModelSession(instructions: NEMUVoiceIntentRouter.instructions(for: JapaneseTranscript))

        let memoryContext = NEMUVoiceMemoryStore.shared.promptContext()
        let prompt = memoryContext.map { $0 + "\n\n【今回の発言】\n" + JapaneseTranscript } ?? JapaneseTranscript
        let response = try await session.respond(to: prompt)
        let reply = response.content.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !reply.isEmpty else { throw NEMUVoicePipelineError.emptyReply }
        return reply
    }
}

/// Older OS versions fail explicitly rather than silently routing private speech elsewhere.
struct NEMUUnconfiguredVoiceAIService: NEMUVoiceAIService {
    func generateReply(to JapaneseTranscript: String) async throws -> String {
        throw NEMUVoiceAIError.unsupportedOS
    }
}

/// Explicitly fails closed until the authenticated endpoint backed by the
/// shared Web NEMU orchestration is configured. The Home Screen path must never
/// silently substitute Apple Foundation Models or another local/generic model.
struct NEMUSharedWebBrainUnavailableVoiceAIService: NEMUVoiceAIService {
    func generateReply(to JapaneseTranscript: String) async throws -> String {
        throw NEMUVoiceAIError.unavailable(
            "Web版NEMUの共通回答エンジンへの接続先がまだ設定されていません。別のAIで代替せず、安全に停止しました。"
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

    func beginTranscription() {
        _ = turnState.beginTranscribing()
    }

    func cancelSession() {
        isSessionCancelled = true
        // Invalidate suspended receive() calls before cancelling their model task.
        // A subsequent beginSession() receives a different token and cannot revive them.
        sessionGeneration = UUID()
        // Cancel an in-flight on-device generation immediately when the user stops
        // or iOS interrupts the session; do not leave model work running in background.
        generationTask?.cancel()
        generationTask = nil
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
            // Keep a cancellable handle while the on-device model is generating.
            // A Live Activity stop or audio interruption must not allow a late reply
            // to start speaking after the user has ended the session.
            let generation = Task { try await ai.generateReply(to: normalized) }
            generationTask = generation
            let reply = try await generation.value
            guard sessionGeneration == expectedSession,
                  !generation.isCancelled, !isSessionCancelled else { return }
            generationTask = nil
            guard !reply.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
                throw NEMUVoicePipelineError.emptyReply
            }
            // Persist successful native turns separately so a later WebView sync
            // cannot overwrite the Home Screen conversation history.
            NEMUVoiceMemoryStore.shared.appendNativeConversation(userText: normalized, reply: reply)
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
            await speakAndWait(utterance)
        } catch is CancellationError {
            // A user stop is an intentional end, not an AI failure.
            guard sessionGeneration == expectedSession else { return }
            lastError = nil
        } catch {
            // An obsolete turn must not overwrite the current session's visible error.
            guard sessionGeneration == expectedSession, !isSessionCancelled else { return }
            generationTask = nil
            lastError = error.localizedDescription
            turnState.fail()
            await NEMUVoiceCaptureService.shared.publishConversationPhase("error")
        }
    }

    func recordRecognitionFailure(_ message: String) {
        lastError = "音声認識に失敗しました: " + message
        turnState.fail()
        Task { @MainActor in
            await NEMUVoiceCaptureService.shared.publishConversationPhase("error")
        }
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

    var errorDescription: String? {
        switch self {
        case .emptyReply:
            return "AIから空の返答が返されました。"
        case .japaneseVoiceUnavailable:
            return "日本語音声が端末で利用できないため、読み上げを開始できません。"
        }
    }
}
