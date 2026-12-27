import ActivityKit
import AppIntents
import AVFoundation
import Foundation
import Speech

struct NEMUVoiceActivityAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var phase: String
        var message: String
        var capturedBufferCount: Int
        var updatedAt: Date
    }
    var sessionID: String
}

/// Captures microphone audio while a Live Activity is active and streams PCM to Speech.
@MainActor
final class NEMUVoiceCaptureService {
    static let shared = NEMUVoiceCaptureService()
    private var audioEngine: AVAudioEngine?
    private var activity: Activity<NEMUVoiceActivityAttributes>?
    private var capturedBufferCount = 0
    private var interruptionObserver: NSObjectProtocol?
    private var mediaServicesResetObserver: NSObjectProtocol?
    private var speechService: NEMUJapaneseSpeechRecognizer?
    private var speechDetected = false
    private var silentBufferCount = 0
    private var isStopping = false
    private let silenceBufferLimit = 45
    private let noSpeechBufferLimit = 350
    private let maximumCaptureBufferCount = 1_300
    private init() {}

    func start() async throws {
        guard audioEngine == nil else { throw NEMUVoiceCaptureError.alreadyRecording }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
            throw NEMUVoiceCaptureError.liveActivitiesDisabled
        }
        guard await AVAudioApplication.requestRecordPermission() else {
            throw NEMUVoiceCaptureError.microphonePermissionDenied
        }

        let speech = NEMUJapaneseSpeechRecognizer()
        try await speech.authorize()
        NEMUVoiceConversationPipeline.shared.beginSession()
        let attributes = NEMUVoiceActivityAttributes(sessionID: UUID().uuidString)
        let initialState = NEMUVoiceActivityAttributes.ContentState(
            phase: "starting", message: "音声セッションを準備しています", capturedBufferCount: 0, updatedAt: .now
        )
        let newActivity = try Activity.request(
            attributes: attributes,
            content: ActivityContent(state: initialState, staleDate: Date.now.addingTimeInterval(60)),
            pushType: nil
        )
        activity = newActivity

        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playAndRecord, mode: .voiceChat, options: [.defaultToSpeaker])
            try session.setActive(true)
            installAudioSessionObservers(session: session)

            let engine = AVAudioEngine()
            let input = engine.inputNode
            let format = input.outputFormat(forBus: 0)
            guard format.channelCount > 0, format.sampleRate > 0 else {
                throw NEMUVoiceCaptureError.noMicrophoneInput
            }
            capturedBufferCount = 0
            speechDetected = false
            silentBufferCount = 0
            isStopping = false
            speechService = speech
            let speechRequest = try speech.start(
                onFinalTranscript: { transcript in
                    // Keep the Live Activity alive while the transcript is handed to the AI layer.
                    await NEMUVoiceConversationPipeline.shared.receive(transcript: transcript)
                },
                onFinished: { [weak self] in
                    // Release only after recognition and the AI handoff have completed.
                    self?.speechService = nil
                    Task { @MainActor [weak self] in
                        await self?.finishActivity()
                    }
                },
                onFailure: { message in
                    NEMUVoiceConversationPipeline.shared.recordRecognitionFailure(message)
                }
            )
            input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
                guard buffer.frameLength > 0 else { return }
                // Live PCM is appended to Apple's Speech request; it is not written to disk.
                speechRequest.append(buffer)
                let level = Self.rootMeanSquareLevel(buffer)
                Task { @MainActor [weak self] in
                    await self?.consumeAudioLevel(level)
                }
            }
            engine.prepare()
            // Retain before start so the catch/stop path can always remove the tap.
            audioEngine = engine
            try engine.start()
            await publish(phase: "listening")
        } catch {
            await stop(finalizeSpeech: false)
            throw error
        }
    }

    func stop(finalizeSpeech: Bool = true) async {
        // An explicit stop/interruption cancels the whole turn; VAD turn-end still finalizes speech.
        if !finalizeSpeech {
            NEMUVoiceConversationPipeline.shared.cancelSession()
        }
        guard !isStopping else {
            if !finalizeSpeech {
                speechService?.cancel()
                speechService = nil
                await finishActivity()
            }
            return
        }
        isStopping = true
        removeAudioSessionObservers()
        // Stop the producer before closing the Speech request. Otherwise an in-flight
        // input tap can append another PCM buffer after endAudio().
        if let engine = audioEngine {
            engine.inputNode.removeTap(onBus: 0)
            engine.stop()
            audioEngine = nil
        }
        // Keep the Live Activity visible during final transcription and AI handoff.
        if speechService != nil && finalizeSpeech {
            await publish(phase: "transcribing")
            speechService?.finish()
        } else {
            speechService?.cancel()
            speechService = nil
            await finishActivity()
        }
    }

    /// Voice activity detection: end a spoken turn after sustained silence.
    /// The initial grace period allows the user to start speaking after tapping the widget.
    private func consumeAudioLevel(_ level: Float) async {
        guard !isStopping, audioEngine != nil else { return }
        capturedBufferCount += 1

        if level >= 0.010 {
            speechDetected = true
            silentBufferCount = 0
            if capturedBufferCount == 1 || capturedBufferCount.isMultiple(of: 100) {
                await publish(phase: "listening")
            }
        } else if speechDetected {
            silentBufferCount += 1
        }

        if speechDetected && silentBufferCount >= silenceBufferLimit {
            await publish(phase: "transcribing")
            await stop(finalizeSpeech: true)
        } else if !speechDetected && capturedBufferCount >= noSpeechBufferLimit {
            NEMUVoiceConversationPipeline.shared.recordRecognitionFailure("音声が検出されませんでした。もう一度マイクを開始してください。")
            await stop(finalizeSpeech: false)
        } else if capturedBufferCount >= maximumCaptureBufferCount {
            await stop(finalizeSpeech: true)
        }
    }

    private nonisolated static func rootMeanSquareLevel(_ buffer: AVAudioPCMBuffer) -> Float {
        guard let channels = buffer.floatChannelData else { return 0 }
        let frames = Int(buffer.frameLength)
        guard frames > 0, buffer.format.channelCount > 0 else { return 0 }
        var sum: Float = 0
        for channel in 0..<Int(buffer.format.channelCount) {
            let samples = channels[channel]
            for frame in 0..<frames {
                let sample = samples[frame]
                sum += sample * sample
            }
        }
        let count = Float(frames * Int(buffer.format.channelCount))
        return sqrt(sum / count)
    }

    private func finishActivity() async {
        // Recognition can fail before VAD/user-stop closes the input engine.
        // Tear down the producer first so no microphone tap survives the Live Activity.
        isStopping = true
        removeAudioSessionObservers()
        if let engine = audioEngine {
            engine.inputNode.removeTap(onBus: 0)
            engine.stop()
            audioEngine = nil
        }
        speechService = nil

        // Always release the audio session, even if the Live Activity was already dismissed.
        try? AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation])
        guard let activity else { return }
        let pipeline = NEMUVoiceConversationPipeline.shared
        let phase = pipeline.lastError != nil ? "error" : (pipeline.isSessionCancelled ? "stopped" : "completed")
        let finalState = NEMUVoiceActivityAttributes.ContentState(
            phase: phase,
            message: NEMUVoiceConversationPipeline.shared.lastError ?? phaseMessage(for: phase),
            capturedBufferCount: capturedBufferCount,
            updatedAt: .now
        )
        await activity.end(
            ActivityContent(state: finalState, staleDate: nil),
            dismissalPolicy: .immediate
        )
        self.activity = nil
    }

    private func installAudioSessionObservers(session: AVAudioSession) {
        removeAudioSessionObservers()
        interruptionObserver = NotificationCenter.default.addObserver(
            forName: AVAudioSession.interruptionNotification,
            object: session,
            queue: .main
        ) { [weak self] notification in
            guard let rawValue = notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
                  AVAudioSession.InterruptionType(rawValue: rawValue) == .began else { return }
            Task { @MainActor [weak self] in
                await self?.stop(finalizeSpeech: false)
            }
        }
        mediaServicesResetObserver = NotificationCenter.default.addObserver(
            forName: AVAudioSession.mediaServicesWereResetNotification,
            object: session,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor [weak self] in
                await self?.stop(finalizeSpeech: false)
            }
        }
    }

    private func removeAudioSessionObservers() {
        if let interruptionObserver {
            NotificationCenter.default.removeObserver(interruptionObserver)
            self.interruptionObserver = nil
        }
        if let mediaServicesResetObserver {
            NotificationCenter.default.removeObserver(mediaServicesResetObserver)
            self.mediaServicesResetObserver = nil
        }
    }

    private func phaseMessage(for phase: String) -> String {
        switch phase {
        case "listening": return "聞き取り中 · 話し終えると自動で認識します"
        case "transcribing": return "日本語音声を文字に変換しています"
        case "thinking": return "NEMUが返答を考えています"
        case "speaking": return "NEMUが返答を話しています"
        case "completed": return "音声処理が完了しました"
        case "error": return "音声処理でエラーが発生しました"
        case "stopped": return "音声会話を停止しました"
        default: return "NEMU音声セッション"
        }
    }

    func publishConversationPhase(_ phase: String) async {
        await publish(phase: phase)
    }

    private func publish(phase: String) async {
        guard let activity else { return }
        let state = NEMUVoiceActivityAttributes.ContentState(
            phase: phase,
            message: NEMUVoiceConversationPipeline.shared.lastError ?? phaseMessage(for: phase),
            capturedBufferCount: capturedBufferCount,
            updatedAt: .now
        )
        await activity.update(
            ActivityContent(state: state, staleDate: Date.now.addingTimeInterval(60))
        )
    }
}

enum NEMUVoiceCaptureError: LocalizedError {
    case alreadyRecording
    case liveActivitiesDisabled
    case microphonePermissionDenied
    case noMicrophoneInput

    var errorDescription: String? {
        switch self {
        case .alreadyRecording: return "NEMUの音声セッションは既に実行中です。"
        case .liveActivitiesDisabled: return "Live Activityが無効のため録音を開始できません。"
        case .microphonePermissionDenied: return "マイクの使用が許可されていません。設定から許可してください。"
        case .noMicrophoneInput: return "利用可能なマイク入力が見つかりません。"
        }
    }
}

struct NEMUStartVoiceRecordingIntent: AudioRecordingIntent {
    static var title: LocalizedStringResource = "NEMU音声会話を開始"
    static var description = IntentDescription("NEMUの音声セッションを開始します。録音中はLive Activityを表示します。")
    static var openAppWhenRun: Bool = false
    func perform() async throws -> some IntentResult {
        try await NEMUVoiceCaptureService.shared.start()
        return .result()
    }
}

struct NEMUStopVoiceRecordingIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "NEMU音声会話を停止"
    static var description = IntentDescription("NEMUのマイク録音とLive Activityを停止します。")
    func perform() async throws -> some IntentResult {
        await NEMUVoiceCaptureService.shared.stop(finalizeSpeech: false)
        return .result()
    }
}
