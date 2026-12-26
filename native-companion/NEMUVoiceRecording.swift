import ActivityKit
import AppIntents
import AVFoundation
import Foundation
import Speech

struct NEMUVoiceActivityAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var phase: String
        var capturedBufferCount: Int
        var updatedAt: Date
    }
    var sessionID: String
}

/// Initial native proof: capture microphone buffers and discard them immediately.
/// No audio file, transcript, or network request is created in this milestone.
@MainActor
final class NEMUVoiceCaptureService {
    static let shared = NEMUVoiceCaptureService()
    private var audioEngine: AVAudioEngine?
    private var activity: Activity<NEMUVoiceActivityAttributes>?
    private var capturedBufferCount = 0
    private var interruptionObserver: NSObjectProtocol?
    private var mediaServicesResetObserver: NSObjectProtocol?
    private var speechService: NEMUJapaneseSpeechRecognizer?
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
        let attributes = NEMUVoiceActivityAttributes(sessionID: UUID().uuidString)
        let initialState = NEMUVoiceActivityAttributes.ContentState(
            phase: "starting", capturedBufferCount: 0, updatedAt: .now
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
            let speechRequest = try speech.start { transcript in
                Task { @MainActor in
                    await NEMUVoiceConversationPipeline.shared.receive(transcript: transcript)
                }
            }
            speechService = speech
            input.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] buffer, _ in
                guard buffer.frameLength > 0 else { return }
                // The live PCM buffer is appended to Apple's Speech request; it is not written to disk.
                speechRequest.append(buffer)
                Task { @MainActor [weak self] in
                    guard let self else { return }
                    self.capturedBufferCount += 1
                    if self.capturedBufferCount == 1 || self.capturedBufferCount.isMultiple(of: 25) {
                        await self.publish(phase: "listening")
                    }
                }
            }
            engine.prepare()
            // Retain before start so the catch/stop path can always remove the tap.
            audioEngine = engine
            try engine.start()
            await publish(phase: "listening")
        } catch {
            await stop()
            throw error
        }
    }

    func stop() async {
        removeAudioSessionObservers()
        speechService?.finish()
        speechService = nil
        if let engine = audioEngine {
            engine.inputNode.removeTap(onBus: 0)
            engine.stop()
            audioEngine = nil
        }
        try? AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation])
        if let activity {
            let finalState = NEMUVoiceActivityAttributes.ContentState(
                phase: "stopped", capturedBufferCount: capturedBufferCount, updatedAt: .now
            )
            await activity.end(
                ActivityContent(state: finalState, staleDate: nil),
                dismissalPolicy: .immediate
            )
            self.activity = nil
        }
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
                // A phone call, Siri, or another system audio owner ends this session safely.
                await self?.stop()
            }
        }
        mediaServicesResetObserver = NotificationCenter.default.addObserver(
            forName: AVAudioSession.mediaServicesWereResetNotification,
            object: session,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor [weak self] in
                // The audio server may have invalidated every engine object; never claim to listen.
                await self?.stop()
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

    private func publish(phase: String) async {
        guard let activity else { return }
        let state = NEMUVoiceActivityAttributes.ContentState(
            phase: phase, capturedBufferCount: capturedBufferCount, updatedAt: .now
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
    func perform() async throws -> some IntentResult {
        try await NEMUVoiceCaptureService.shared.start()
        return .result()
    }
}

struct NEMUStopVoiceRecordingIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "NEMU音声会話を停止"
    static var description = IntentDescription("NEMUのマイク録音とLive Activityを停止します。")
    func perform() async throws -> some IntentResult {
        await NEMUVoiceCaptureService.shared.stop()
        return .result()
    }
}
