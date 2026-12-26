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

    func authorize() async throws {
        let status = await withCheckedContinuation { continuation in
            SFSpeechRecognizer.requestAuthorization { continuation.resume(returning: $0) }
        }
        guard status == .authorized else { throw NEMUSpeechError.permissionDenied }
        guard recognizer?.isAvailable == true else { throw NEMUSpeechError.recognizerUnavailable }
    }

    func start(
        onFinalTranscript: @escaping (String) async -> Void,
        onFinished: @escaping () -> Void,
        onFailure: @escaping (String) -> Void
    ) throws -> SFSpeechAudioBufferRecognitionRequest {
        guard request == nil, task == nil else { throw NEMUSpeechError.alreadyRunning }
        guard let recognizer, recognizer.isAvailable else { throw NEMUSpeechError.recognizerUnavailable }

        let audioRequest = SFSpeechAudioBufferRecognitionRequest()
        audioRequest.shouldReportPartialResults = true
        audioRequest.taskHint = .dictation
        if recognizer.supportsOnDeviceRecognition {
            audioRequest.requiresOnDeviceRecognition = true
        }
        request = audioRequest

        // Keep the task and this service alive until Apple's asynchronous final/error callback.
        task = recognizer.recognitionTask(with: audioRequest) { [weak self] result, error in
            if let result, result.isFinal {
                let transcript = result.bestTranscription.formattedString
                    .trimmingCharacters(in: .whitespacesAndNewlines)
                Task { @MainActor [weak self] in
                    if !transcript.isEmpty { await onFinalTranscript(transcript) }
                    self?.request = nil
                    self?.task = nil
                    onFinished()
                }
                return
            }

            if let error {
                Task { @MainActor [weak self] in
                    self?.request = nil
                    self?.task = nil
                    onFailure(error.localizedDescription)
                    onFinished()
                }
            }
        }
        return audioRequest
    }

    /// Ends audio input but deliberately retains the recognition task until its callback arrives.
    func finish() {
        request?.endAudio()
        request = nil
    }

    func cancel() {
        task?.cancel()
        task = nil
        request = nil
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
    private var session: LanguageModelSession?

    func generateReply(to JapaneseTranscript: String) async throws -> String {
        let model = SystemLanguageModel.default
        guard case .available = model.availability else {
            throw NEMUVoiceAIError.unavailable("Apple Intelligenceのモデルが未準備、無効、またはこの端末で利用できません。設定とモデル準備状態を確認してください。")
        }
        guard model.supportsLocale(Locale(identifier: "ja-JP")) else {
            throw NEMUVoiceAIError.unavailable("現在の端末内モデルは日本語に対応していません。")
        }

        if session == nil {
            session = LanguageModelSession(instructions: """
            あなたはNEMUという日本語の生活 companion です。
            ユーザーと自然で親しみやすい日本語で会話してください。
            質問には直接答え、分からないことは推測で断定せず、短く確認してください。
            音声会話なので、読み上げやすい自然な文章で簡潔に返答してください。
            マークダウン、箇条書き、絵文字の多用、内部思考の開示は避けてください。
            """)
        }

        let response = try await session!.respond(to: JapaneseTranscript)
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

enum NEMUVoiceAIServiceFactory {
    @MainActor
    static func make() -> any NEMUVoiceAIService {
        if #available(iOS 26.0, *) {
            return NEMUAppleFoundationModelsVoiceAIService()
        }
        return NEMUUnconfiguredVoiceAIService()
    }
}

/// Native Japanese speech output and the explicit AI handoff boundary.
@MainActor
final class NEMUVoiceConversationPipeline {
    static let shared = NEMUVoiceConversationPipeline()
    private let ai: any NEMUVoiceAIService = NEMUVoiceAIServiceFactory.make()
    private let synthesizer = AVSpeechSynthesizer()
    private var speechContinuation: CheckedContinuation<Void, Never>?
    private(set) var lastTranscript: String?
    private(set) var lastError: String?

    private init() {
        synthesizer.delegate = self
    }

    func receive(transcript: String) async {
        let normalized = transcript.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !normalized.isEmpty else { return }
        lastTranscript = normalized
        lastError = nil
        do {
            let reply = try await ai.generateReply(to: normalized)
            guard !reply.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
                throw NEMUVoicePipelineError.emptyReply
            }
            let utterance = AVSpeechUtterance(string: reply)
            utterance.voice = AVSpeechSynthesisVoice(language: "ja-JP")
            utterance.rate = AVSpeechUtteranceDefaultSpeechRate
            await speakAndWait(utterance)
        } catch {
            lastError = error.localizedDescription
        }
    }

    func recordRecognitionFailure(_ message: String) {
        lastError = "音声認識に失敗しました: " + message
    }

    private func speakAndWait(_ utterance: AVSpeechUtterance) async {
        await withCheckedContinuation { continuation in
            speechContinuation = continuation
            synthesizer.speak(utterance)
        }
    }

    func stopSpeaking() {
        guard synthesizer.isSpeaking else { return }
        synthesizer.stopSpeaking(at: .immediate)
    }

    fileprivate func completeSpeech() {
        speechContinuation?.resume()
        speechContinuation = nil
    }
}

extension NEMUVoiceConversationPipeline: AVSpeechSynthesizerDelegate {
    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        completeSpeech()
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        completeSpeech()
    }
}

enum NEMUVoicePipelineError: LocalizedError {
    case emptyReply
    var errorDescription: String? { "AIから空の返答が返されました。" }
}
