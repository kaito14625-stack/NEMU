import AVFoundation
import Foundation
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

struct NEMUVoiceAIError: LocalizedError {
    var errorDescription: String? { "NEMUのAI接続先が未設定です。音声認識結果はAIへ送信していません。" }
}

/// Fail-closed default: never pretends to answer or silently sends private speech elsewhere.
struct NEMUUnconfiguredVoiceAIService: NEMUVoiceAIService {
    func generateReply(to JapaneseTranscript: String) async throws -> String {
        throw NEMUVoiceAIError()
    }
}

/// Native Japanese speech output and the explicit AI handoff boundary.
@MainActor
final class NEMUVoiceConversationPipeline {
    static let shared = NEMUVoiceConversationPipeline()
    private let ai: any NEMUVoiceAIService = NEMUUnconfiguredVoiceAIService()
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
