import ActivityKit
import AppIntents
import AVFoundation
import Foundation
import Speech
import WidgetKit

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
    private var lastPartialTranscript = ""
    // Ignore queued partial-result callbacks once Speech has delivered a final transcript.
    // Otherwise an out-of-order MainActor task can overwrite the visible thinking/speaking state.
    private var hasReceivedFinalTranscript = false
    private var partialTranscriptPublishTask: Task<Void, Never>?
    private var voiceActivityDetector = NEMUVoiceActivityDetector()
    private var isStopping = false
    // Keep the voice session alive across successful AI/TTS turns. Explicit stop,
    // interruption, silence timeout, and recognition errors disable this loop.
    private var shouldAutoContinue = false
    // Invalidates an in-flight permission/setup sequence when the user stops or
    // the audio session is interrupted while start() is suspended at an await.
    private var sessionGeneration = UUID()
    // MainActor methods can re-enter at permission and ActivityKit awaits. Reserve
    // startup synchronously so two widget taps/continuations cannot create two engines.
    private var startupToken: UUID?
    private init() {}

    func start(isContinuation: Bool = false) async throws {
        guard audioEngine == nil, startupToken == nil else {
            throw NEMUVoiceCaptureError.alreadyRecording
        }
        if !isContinuation {
            sessionGeneration = UUID()
            shouldAutoContinue = true
        }
        // Each asynchronous start attempt owns cleanup only while its generation is current.
        // A duplicate tap or explicit stop invalidates older permission/setup continuations.
        let expectedGeneration = sessionGeneration
        let expectedStartupToken = UUID()
        startupToken = expectedStartupToken
        defer {
            // A stopped/obsolete startup must not clear a newer attempt's reservation.
            if startupToken == expectedStartupToken { startupToken = nil }
        }
        // Treat permission, Live Activity, and audio-engine setup as one cleanup transaction.
        var startupStage = "開始前確認"
        let session = AVAudioSession.sharedInstance()
        do {
            guard shouldAutoContinue else { throw CancellationError() }
            guard ActivityAuthorizationInfo().areActivitiesEnabled else {
                throw NEMUVoiceCaptureError.liveActivitiesDisabled
            }
            // Play the invitation on an explicit spoken-audio route first. VOICE-04
            // activated measurement mode before AVSpeechSynthesizer playback; on some
            // iPhones that route produced no audible invitation. Keep this brief
            // playback session mixable, then release it before configuring capture.
            if !isContinuation {
                startupStage = "開始案内用の音声セッション設定"
                try session.setCategory(.playback, mode: .spokenAudio, options: [.mixWithOthers])
                startupStage = "開始案内用音声セッションの有効化"
                try session.setActive(true)
                startupStage = "開始案内の音声再生"
                await NEMUVoiceConversationPipeline.shared.speakInitialPrompt()
                guard sessionGeneration == expectedGeneration, shouldAutoContinue else {
                    throw CancellationError()
                }
                startupStage = "開始案内用音声セッションの終了"
                try session.setActive(false, options: [.notifyOthersOnDeactivation])
            }

            // Microphone capture uses its own mixable measurement-mode session.
            // Explicit .mixWithOthers prevents iOS from rejecting activation when
            // another app has a nonmixable audio session active.
            let voiceSessionOptions: AVAudioSession.CategoryOptions = [
                .defaultToSpeaker, .mixWithOthers
            ]
            startupStage = "音声会話用のバックグラウンド対応セッション設定"
            try session.setCategory(
                .playAndRecord,
                mode: .measurement,
                options: voiceSessionOptions
            )
            startupStage = "音声会話用セッションの有効化"
            try session.setActive(true)

            startupStage = "マイクアクセス許可の確認"
            guard await AVAudioApplication.requestRecordPermission() else {
                throw NEMUVoiceCaptureError.microphonePermissionDenied
            }
            guard sessionGeneration == expectedGeneration, shouldAutoContinue else {
                throw CancellationError()
            }
    
            startupStage = "Apple日本語音声認識の許可・準備"
            let speech = NEMUJapaneseSpeechRecognizer()
            try await speech.authorize()
            guard sessionGeneration == expectedGeneration, shouldAutoContinue else {
                throw CancellationError()
            }
            NEMUVoiceConversationPipeline.shared.beginSession()
            let initialState = NEMUVoiceActivityAttributes.ContentState(
                phase: "starting", message: "音声セッションを準備しています", capturedBufferCount: 0, updatedAt: .now
            )
            if let existingActivity = activity {
                // Preserve the same system surface during the next listening turn.
                await existingActivity.update(
                    ActivityContent(state: initialState, staleDate: Date.now.addingTimeInterval(60))
                )
                guard sessionGeneration == expectedGeneration, shouldAutoContinue else {
                    throw CancellationError()
                }
            } else {
                let attributes = NEMUVoiceActivityAttributes(sessionID: UUID().uuidString)
                let newActivity = try Activity.request(
                    attributes: attributes,
                    content: ActivityContent(state: initialState, staleDate: Date.now.addingTimeInterval(60)),
                    pushType: nil
                )
                activity = newActivity
            }
    
            // Capture uses the measurement-mode route configured above.
            installAudioSessionObservers(session: session)

            startupStage = "iPhoneマイク入力の準備"
            let engine = AVAudioEngine()
            let input = engine.inputNode
            let format = input.outputFormat(forBus: 0)
            guard format.channelCount > 0, format.sampleRate > 0 else {
                throw NEMUVoiceCaptureError.noMicrophoneInput
            }
            capturedBufferCount = 0
            voiceActivityDetector = NEMUVoiceActivityDetector()
            isStopping = false
            speechService = speech
            lastPartialTranscript = ""
            hasReceivedFinalTranscript = false
            partialTranscriptPublishTask?.cancel()
            partialTranscriptPublishTask = nil
            let speechRequest = try speech.start(
                onPartialTranscript: { [weak self] transcript in
                    await self?.receivePartialTranscriptIfCurrent(transcript, generation: expectedGeneration)
                },
                onFinalTranscript: { [weak self] transcript in
                    // Ignore a delayed result from a superseded microphone session.
                    await self?.receiveTranscriptIfCurrent(transcript, generation: expectedGeneration)
                },
                onFinished: { [weak self] in
                    // Recognition invokes this only after the transcript handoff returns.
                    // That handoff includes AI generation and speech playback, so a clean
                    // completion is the safe point to begin the next listening turn.
                    Task { @MainActor [weak self] in
                        guard let self, self.sessionGeneration == expectedGeneration else { return }
                        self.speechService = nil
                        guard self.sessionGeneration == expectedGeneration else { return }

                        let hasError = NEMUVoiceConversationPipeline.shared.lastError != nil
                        if hasError {
                            // Keep the actionable error visible on the Home Screen instead
                            // of immediately ending the Live Activity and hiding the cause.
                            self.shouldAutoContinue = false
                            await self.finishActivity(endingActivity: false)
                            return
                        }

                        // Reuse the Live Activity across successful turns to avoid a visible gap.
                        await self.finishActivity(endingActivity: false)
                        guard self.sessionGeneration == expectedGeneration else { return }
                        guard NEMUVoiceAutoContinuePolicy.shouldRestart(
                            shouldAutoContinue: self.shouldAutoContinue,
                            hasError: false,
                            isCancelled: NEMUVoiceConversationPipeline.shared.isSessionCancelled
                        ) else {
                            await self.finishActivity()
                            return
                        }
                        do {
                            try await self.start(isContinuation: true)
                        } catch {
                            // A newer user-initiated session may have superseded this restart.
                            guard self.sessionGeneration == expectedGeneration else { return }
                            self.shouldAutoContinue = false
                            NEMUVoiceConversationPipeline.shared.recordMicrophoneRestartFailure(
                                error.localizedDescription
                            )
                            // The Web NEMU answer has already been spoken successfully.
                            // Do not append a second spoken error that sounds like the answer
                            // itself failed. Keep the restart problem visible on the widget;
                            // the user can explicitly start another microphone session.
                            await self.finishActivity()
                        }
                    }
                },
                onFailure: { [weak self] message in
                    Task { @MainActor [weak self] in
                        guard let self, self.sessionGeneration == expectedGeneration else { return }
                        // Recognition failure is terminal for this microphone turn.
                        // Invalidate any pending auto-restart before stopping the engine;
                        // the recognizer's onFinished callback must not reopen the mic.
                        // Preserve the latest partial Japanese transcript in the visible
                        // failure message. This distinguishes "no speech reached Speech"
                        // from "Speech heard words but finalization failed".
                        let partial = self.lastPartialTranscript
                        let diagnostic = partial.isEmpty
                            ? message
                            : message + "（途中認識：" + String(partial.prefix(100)) + "）"
                        NEMUVoiceConversationPipeline.shared.recordRecognitionFailure(diagnostic)
                        await self.stop(finalizeSpeech: false, preserveActivity: true)
                        await NEMUVoiceConversationPipeline.shared.announceLastError()
                    }
                }
            )
            var microphoneFormat = format
            let installMicrophoneTap = {
                input.installTap(onBus: 0, bufferSize: 1024, format: microphoneFormat) { buffer, _ in
                    guard buffer.frameLength > 0 else { return }
                    // Live PCM is appended to Apple's Speech request; it is not written to disk.
                    speechRequest.append(buffer)
                    let level = Self.rootMeanSquareLevel(buffer)
                    let frameCount = Int(buffer.frameLength)
                    let sampleRate = buffer.format.sampleRate
                    Task { @MainActor [weak self] in
                        await self?.consumeAudioLevel(
                            level,
                            frameCount: frameCount,
                            sampleRate: sampleRate,
                            generation: expectedGeneration
                        )
                    }
                }
            }
            installMicrophoneTap()
            engine.prepare()
            // Retain before start so the catch/stop path can always remove the tap.
            audioEngine = engine
            startupStage = "iPhoneマイク入力の開始"
            do {
                try engine.start()
            } catch {
                // After Web NEMU's reply is spoken, iOS may have just switched the
                // audio route from playback back to microphone capture. Recover one
                // transient CoreAudio graph-start failure before declaring the whole
                // successful conversation turn failed and speaking a false error.
                let firstStartError = error as NSError
                NSLog(
                    "NEMU TEST microphone engine first start failed; rebuilding audio route domain=%@ code=%ld",
                    firstStartError.domain,
                    firstStartError.code
                )
                startupStage = "iPhoneマイク入力の再設定"
                engine.stop()
                input.removeTap(onBus: 0)
                engine.reset()
                try? session.setActive(false, options: [.notifyOthersOnDeactivation])
                try session.setCategory(
                    .playAndRecord,
                    mode: .measurement,
                    options: voiceSessionOptions
                )
                try session.setActive(true)
                try await Task.sleep(for: .milliseconds(350))
                let retryFormat = input.outputFormat(forBus: 0)
                guard retryFormat.channelCount > 0, retryFormat.sampleRate > 0 else {
                    throw NEMUVoiceCaptureError.noMicrophoneInput
                }
                microphoneFormat = retryFormat
                installMicrophoneTap()
                engine.prepare()
                startupStage = "iPhoneマイク入力の再試行"
                try engine.start()
            }
            await publish(phase: "listening")
            // ActivityKit publication suspends on MainActor. A stop/interruption can
            // arrive while that update is in flight; do not report a successful start
            // after the session has already been invalidated and its engine torn down.
            guard sessionGeneration == expectedGeneration,
                  shouldAutoContinue,
                  audioEngine === engine else {
                throw CancellationError()
            }
        } catch {
            // A newer start or explicit stop already owns the current session. Do not let
            // this stale attempt tear down its Live Activity or microphone resources.
            guard sessionGeneration == expectedGeneration else { throw error }
            if error is CancellationError {
                await finishActivity()
            } else {
                shouldAutoContinue = false
                sessionGeneration = UUID()
                let nsError = error as NSError
                let rootCause = nsError.code == 560557684
                    ? "iOSがバックグラウンド音声セッションの有効化を拒否しました（CannotInterruptOthers）"
                    : error.localizedDescription
                let diagnostic = "開始段階[\(startupStage)]で失敗しました（\(nsError.domain) / \(nsError.code)）：\(rootCause)"
                NSLog(
                    "NEMU TEST audio startup failed stage=%@ domain=%@ code=%ld category=%@ mode=%@ options=%lu",
                    startupStage,
                    nsError.domain,
                    nsError.code,
                    session.category.rawValue,
                    session.mode.rawValue,
                    session.categoryOptions.rawValue
                )
                NEMUVoiceConversationPipeline.shared.recordRecognitionFailure(
                    diagnostic
                )
                await finishActivity()
                await NEMUVoiceConversationPipeline.shared.announceLastError()
            }
            throw error
        }
    }

    func stop(finalizeSpeech: Bool = true, preserveActivity: Bool = false) async {
        // An explicit stop/interruption cancels the whole turn; VAD turn-end still finalizes speech.
        if !finalizeSpeech {
            shouldAutoContinue = false
            sessionGeneration = UUID()
            // Release the reservation immediately so an intentional retry can start
            // while an older permission/setup await is still unwinding.
            startupToken = nil
            NEMUVoiceConversationPipeline.shared.cancelSession()
        }
        guard !isStopping else {
            if !finalizeSpeech {
                speechService?.cancel()
                speechService = nil
                await finishActivity(endingActivity: !preserveActivity)
            }
            return
        }
        isStopping = true
        partialTranscriptPublishTask?.cancel()
        partialTranscriptPublishTask = nil
        // Keep interruption/reset observers alive while final transcription, AI generation,
        // and speech playback are in progress. A phone call or audio-route interruption
        // during those phases must cancel the whole hands-free session instead of allowing
        // a delayed reply or automatic microphone restart. finishActivity() removes them.
        if !finalizeSpeech {
            removeAudioSessionObservers()
        }
        // Stop the producer before closing the Speech request. Otherwise an in-flight
        // input tap can append another PCM buffer after endAudio().
        if let engine = audioEngine {
            engine.inputNode.removeTap(onBus: 0)
            engine.stop()
            audioEngine = nil
        }
        // Keep the Live Activity visible during final transcription and AI handoff.
        if speechService != nil && finalizeSpeech {
            NEMUVoiceConversationPipeline.shared.beginTranscription()
            await publish(phase: "transcribing")
            speechService?.finish()
        } else {
            speechService?.cancel()
            speechService = nil
            await finishActivity(endingActivity: !preserveActivity)
        }
    }

    /// Publish throttled partial Japanese recognition so the Home Screen can show
    /// that microphone audio is actually reaching Speech before the final handoff.
    private func receivePartialTranscriptIfCurrent(_ transcript: String, generation: UUID) async {
        let normalized = transcript.trimmingCharacters(in: .whitespacesAndNewlines)
        guard sessionGeneration == generation, shouldAutoContinue,
              !isStopping, !hasReceivedFinalTranscript,
              !normalized.isEmpty, normalized != lastPartialTranscript else { return }
        // Track each interim hypothesis internally for VAD and failure diagnostics;
        // do not expose unstable kana as if it were the confirmed transcript.
        lastPartialTranscript = normalized
        // Mirror the capture-side hypothesis into the recognizer's thread-safe
        // fallback snapshot. This closes the race where the UI/VAD has "おはよう"
        // but Speech's finalization callback sees an empty snapshot.
        speechService?.retainPartialTranscript(normalized)
        // Speech recognition can identify quiet Japanese speech even when the PCM
        // amplitude remains below the VAD threshold. Trust recognized words and
        // prevent the no-speech timer from discarding a valid utterance.
        voiceActivityDetector.confirmSpeechDetected()
        // Debounce a generic recognition status instead of showing provisional kana.
        // The full confirmed transcript is published separately by the final callback.
        partialTranscriptPublishTask?.cancel()
        partialTranscriptPublishTask = Task { @MainActor [weak self] in
            do {
                try await Task.sleep(for: .milliseconds(350))
            } catch {
                return
            }
            guard let self,
                  self.sessionGeneration == generation,
                  self.shouldAutoContinue,
                  !self.isStopping,
                  !self.hasReceivedFinalTranscript,
                  self.lastPartialTranscript == normalized else { return }
            await self.publish(
                phase: "listening",
                message: "音声を認識中（確定待ち）…"
            )
            self.partialTranscriptPublishTask = nil
        }
    }

    /// Consume one microphone frame through the pure elapsed-time VAD.
    private func receiveTranscriptIfCurrent(_ transcript: String, generation: UUID) async {
        guard sessionGeneration == generation, shouldAutoContinue else { return }
        // Final recognition closes the partial-result window before awaiting the AI.
        // Speech callbacks may have already queued partial updates on MainActor.
        hasReceivedFinalTranscript = true
        partialTranscriptPublishTask?.cancel()
        partialTranscriptPublishTask = nil
        // Always expose Apple's final result distinctly from the interim hypotheses.
        // This makes it possible to tell recognition failure from later AI handoff failure.
        await publish(
            phase: "thinking",
            message: "確定した認識結果：" + String(transcript.prefix(160))
        )
        guard sessionGeneration == generation, shouldAutoContinue else { return }
        await NEMUVoiceConversationPipeline.shared.receive(transcript: transcript)
    }

    private func consumeAudioLevel(
        _ level: Float,
        frameCount: Int,
        sampleRate: Double,
        generation: UUID
    ) async {
        guard sessionGeneration == generation, shouldAutoContinue,
              !isStopping, audioEngine != nil else { return }
        capturedBufferCount += 1
        guard let event = voiceActivityDetector.consume(
            level: level,
            frameCount: frameCount,
            sampleRate: sampleRate
        ) else { return }

        switch event {
        case .speechStarted:
            await publish(phase: "listening")
        case .continueCapture:
            if capturedBufferCount.isMultiple(of: 100) {
                await publish(phase: "listening")
            }
        case .endOfSpeech:
            await publish(phase: "transcribing")
            await stop(finalizeSpeech: true)
        case .noSpeechTimeout:
            NEMUVoiceConversationPipeline.shared.recordRecognitionFailure(
                "音声が検出されませんでした。もう一度マイクを開始してください。"
            )
            await stop(finalizeSpeech: false, preserveActivity: true)
            await NEMUVoiceConversationPipeline.shared.announceLastError()
        case .maximumDuration:
            await stop(finalizeSpeech: true)
        }
    }

    /// Supports the common float, Int16, and Int32 PCM representations exposed by AVAudioEngine.
    private nonisolated static func rootMeanSquareLevel(_ buffer: AVAudioPCMBuffer) -> Float {
        let frames = Int(buffer.frameLength)
        let channels = Int(buffer.format.channelCount)
        guard frames > 0, channels > 0 else { return 0 }
        let count = Float(frames * channels)
        var sum: Float = 0

        if let samples = buffer.floatChannelData {
            for channel in 0..<channels {
                for frame in 0..<frames {
                    let value = samples[channel][frame]
                    sum += value * value
                }
            }
        } else if let samples = buffer.int16ChannelData {
            let scale = 1.0 / Float(Int16.max)
            for channel in 0..<channels {
                for frame in 0..<frames {
                    let value = Float(samples[channel][frame]) * scale
                    sum += value * value
                }
            }
        } else if let samples = buffer.int32ChannelData {
            let scale = 1.0 / Float(Int32.max)
            for channel in 0..<channels {
                for frame in 0..<frames {
                    let value = Float(samples[channel][frame]) * scale
                    sum += value * value
                }
            }
        } else {
            return 0
        }
        return sqrt(sum / count)
    }

    private func finishActivity(endingActivity: Bool = true) async {
        // Recognition can fail before VAD/user-stop closes the input engine.
        // Tear down the producer first so no microphone tap survives the Live Activity.
        isStopping = true
        removeAudioSessionObservers()
        if let engine = audioEngine {
            engine.inputNode.removeTap(onBus: 0)
            engine.stop()
            audioEngine = nil
        }
        // A failed startup can reach finishActivity() while Apple's Speech task is
        // still active (for example, if AVAudioEngine.start() throws). Always cancel
        // that task before releasing the audio route; successful turns already clear it.
        speechService?.cancel()
        speechService = nil

        // Always release the audio session, even if the Live Activity was already dismissed.
        try? AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation])
        let pipeline = NEMUVoiceConversationPipeline.shared
        let phase = endingActivity
            ? (pipeline.lastError != nil ? "error" : (pipeline.isSessionCancelled ? "stopped" : "completed"))
            : (pipeline.lastError != nil ? "error" : "starting")
        guard let activity else {
            publishHomeScreenPresence(phase: phase)
            return
        }
        let finalState = NEMUVoiceActivityAttributes.ContentState(
            phase: phase,
            message: pipeline.lastError ?? phaseMessage(for: phase),
            capturedBufferCount: capturedBufferCount,
            updatedAt: .now
        )
        guard endingActivity else {
            await activity.update(
                ActivityContent(state: finalState, staleDate: Date.now.addingTimeInterval(60))
            )
            publishHomeScreenPresence(phase: phase)
            return
        }
        // Detach before the suspension point. A fresh start may create a new
        // Live Activity while ActivityKit is dismissing the previous one.
        self.activity = nil
        await activity.end(
            ActivityContent(state: finalState, staleDate: nil),
            dismissalPolicy: .immediate
        )
        publishHomeScreenPresence(phase: phase)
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

    func publishConversationPhase(_ phase: String, message: String? = nil) async {
        await publish(phase: phase, message: message)
    }

    private func publish(phase: String, message: String? = nil) async {
        guard let activity else {
            publishHomeScreenPresence(phase: phase)
            return
        }
        let state = NEMUVoiceActivityAttributes.ContentState(
            phase: phase,
            message: message ?? NEMUVoiceConversationPipeline.shared.lastError ?? phaseMessage(for: phase),
            capturedBufferCount: capturedBufferCount,
            updatedAt: .now
        )
        await activity.update(
            ActivityContent(state: state, staleDate: Date.now.addingTimeInterval(60))
        )
        // Reload only after ActivityKit has accepted the new state; otherwise the
        // Home Screen provider can race and read the previous message.
        publishHomeScreenPresence(phase: phase)
    }

    /// Mirrors the current voice phase into the App Group for the Home Screen widget.
    /// WidgetKit decides when the refreshed timeline is rendered; this is not a real-time guarantee.
    private func publishHomeScreenPresence(phase: String) {
        // The widget derives state from ActivityKit; no shared container is required.
        WidgetCenter.shared.reloadTimelines(ofKind: "NEMUHomeCompanion")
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

/// LiveActivityIntent forces execution in the main app process. The native voice
/// singleton and TEST WebView memory store therefore share the app container without
/// an App Group entitlement or a separate paid capability.
struct NEMUStartVoiceRecordingIntent: AudioRecordingIntent, LiveActivityIntent {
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
