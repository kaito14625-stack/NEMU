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

    func start(onFinalTranscript: @escaping (String) -> Void) throws -> SFSpeechAudioBufferRecognitionRequest {
        guard request == nil else { throw NEMUSpeechError.alreadyRunning }
        guard let recognizer, recognizer.isAvailable else { throw NEMUSpeechError.recognizerUnavailable }

        let audioRequest = SFSpeechAudioBufferRecognitionRequest()
        audioRequest.shouldReportPartialResults = true
        audioRequest.taskHint = .dictation
        if recognizer.supportsOnDeviceRecognition {
            audioRequest.requiresOnDeviceRecognition = true
        }
        request = audioRequest
        task = recognizer.recognitionTask(with: audioRequest) { result, error in
            guard let result, result.isFinal else { return }
            let transcript = result.bestTranscription.formattedString
                .trimmingCharacters(in: .whitespacesAndNewlines)
            guard !transcript.isEmpty else { return }
            Task { @MainActor in onFinalTranscript(transcript) }
            _ = error
        }
        return audioRequest
    }

    /// Ends the current utterance stream. The recognizer emits a final transcript asynchronously.
    func finish() {
        request?.endAudio()
        request = nil
        task = nil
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
    private(set) var lastTranscript: String?
    private(set) var lastError: String?

    private init() {}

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
            synthesizer.speak(utterance)
        } catch {
            lastError = error.localizedDescription
        }
    }

    func stopSpeaking() {
        synthesizer.stopSpeaking(at: .immediate)
    }
}

enum NEMUVoicePipelineError: LocalizedError {
    case emptyReply
    var errorDescription: String? { "AIから空の返答が返されました。" }
}
