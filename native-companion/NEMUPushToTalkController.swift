import AVFoundation
import Combine
import Foundation
import PushToTalk
import UIKit

/// TEST-only Push to Talk lifecycle coordinator.
/// Audio capture, encoding, transport, AI inference, and playback are not implemented.
@MainActor
final class NEMUPushToTalkController: NSObject, ObservableObject,
                                     PTChannelManagerDelegate, PTChannelRestorationDelegate {
    static let channelUUID = UUID(uuidString: "5A6D5C2E-6A2A-4A5D-9E61-4E454D550001")!

    @Published private(set) var status = "未接続"
    @Published private(set) var isJoined = false
    @Published private(set) var isAudioSessionActive = false
    @Published private(set) var isTransmitting = false
    @Published private(set) var hasEphemeralPushToken = false

    private var channelManager: PTChannelManager?
    private let descriptor = PTChannelDescriptor(name: "NEMU", image: UIImage(systemName: "waveform"))

    override init() {
        super.init()
        // Create the manager early so iOS can restore an active channel and deliver PTT pushes.
        Task { [weak self] in
            await self?.prepareChannelManager()
        }
    }

    private func prepareChannelManager() async {
        guard channelManager == nil else { return }
        do {
            channelManager = try await PTChannelManager.channelManager(
                delegate: self,
                restorationDelegate: self
            )
            status = "PTT準備完了・チャンネル未参加"
        } catch {
            status = "PTT初期化失敗: \(error.localizedDescription)"
        }
    }

    func joinNEMUChannel() {
        guard !isJoined else { return }
        status = "音声チャンネルを準備中…"
        Task { @MainActor in
            await prepareChannelManager()
            guard let manager = channelManager else { return }
            manager.requestJoinChannel(channelUUID: Self.channelUUID, descriptor: descriptor)
        }
    }

    func leaveNEMUChannel() {
        guard let channelManager, isJoined else { return }
        channelManager.leaveChannel(channelUUID: Self.channelUUID)
    }

    private func refreshLifecycleStatus() {
        guard isJoined else {
            status = "未接続"
            return
        }
        // A transmit request alone is not permission to touch the microphone.
        // Recording may begin only after iOS activates the PTT audio session.
        if isTransmitting && !isAudioSessionActive {
            status = "送話要求受付・iOS音声セッション待ち"
        } else if isTransmitting && isAudioSessionActive {
            status = "送話中・音声バックエンド未接続"
        } else if isAudioSessionActive {
            status = "音声セッション有効・バックエンド未接続"
        } else {
            status = hasEphemeralPushToken
                ? "参加済み・音声サーバー接続待ち"
                : "参加済み・PTTトークン待ち"
        }
    }

    // MARK: PTChannelRestorationDelegate

    func channelDescriptor(restoredChannelUUID channelUUID: UUID) -> PTChannelDescriptor {
        descriptor
    }

    // MARK: PTChannelManagerDelegate

    func channelManager(_ channelManager: PTChannelManager,
                        channelUUID: UUID,
                        didBeginTransmittingFrom source: PTChannelTransmitRequestSource) {
        isTransmitting = true
        refreshLifecycleStatus()
        // TODO(TEST): Capture only after didActivate(audioSession), then encode and stream.
    }

    func channelManager(_ channelManager: PTChannelManager,
                        channelUUID: UUID,
                        didEndTransmittingFrom source: PTChannelTransmitRequestSource) {
        isTransmitting = false
        refreshLifecycleStatus()
        // TODO(TEST): Stop capture and finalize the audio turn once a real transport exists.
    }

    func channelManager(_ channelManager: PTChannelManager, didActivate audioSession: AVAudioSession) {
        isAudioSessionActive = true
        refreshLifecycleStatus()
        // Do not call setActive here; iOS owns PTT audio-session activation.
    }

    func channelManager(_ channelManager: PTChannelManager, didDeactivate audioSession: AVAudioSession) {
        // Fail closed: no future audio work may assume the session remains active.
        isAudioSessionActive = false
        isTransmitting = false
        refreshLifecycleStatus()
    }

    func channelManager(_ channelManager: PTChannelManager,
                        didJoinChannelWithUUID channelUUID: UUID,
                        reason: PTChannelJoinReason) {
        isJoined = true
        Task {
            do {
                // Keep PTT visibly connecting until an authenticated backend is attached.
                try await channelManager.setServiceStatus(.connecting, channelUUID: channelUUID)
                try await channelManager.setTransmissionMode(.fullDuplex, channelUUID: channelUUID)
                refreshLifecycleStatus()
            } catch {
                status = "PTT設定失敗: \(error.localizedDescription)"
            }
        }
    }

    func channelManager(_ channelManager: PTChannelManager,
                        didLeaveChannelWithUUID channelUUID: UUID,
                        reason: PTChannelLeaveReason) {
        isJoined = false
        isAudioSessionActive = false
        isTransmitting = false
        hasEphemeralPushToken = false
        refreshLifecycleStatus()
    }

    func channelManager(_ channelManager: PTChannelManager,
                        receivedEphemeralPushToken pushToken: Data) {
        // Keep only availability state. Never persist or expose this short-lived secret.
        hasEphemeralPushToken = !pushToken.isEmpty
        refreshLifecycleStatus()
    }

    func incomingPushResult(channelManager: PTChannelManager,
                            channelUUID: UUID,
                            pushPayload: [String: Any]) -> PTPushResult {
        // TODO(TEST): Verify a signed backend payload and prepare an authenticated audio stream.
        guard pushPayload["activeSpeaker"] as? String == "NEMU" else {
            return .leaveChannel
        }
        return .activeRemoteParticipant(PTParticipant(name: "NEMU", image: UIImage(systemName: "waveform")))
    }

    func channelManager(_ channelManager: PTChannelManager,
                        failedToJoinChannelWithUUID channelUUID: UUID,
                        error: Error) {
        isJoined = false
        isAudioSessionActive = false
        isTransmitting = false
        status = "参加失敗: \(error.localizedDescription)"
    }

    func channelManager(_ channelManager: PTChannelManager,
                        failedToBeginTransmittingInChannel channelUUID: UUID,
                        error: Error) {
        isTransmitting = false
        status = "送話開始失敗: \(error.localizedDescription)"
    }

    func channelManager(_ channelManager: PTChannelManager,
                        failedToStopTransmittingInChannel channelUUID: UUID,
                        error: Error) {
        isTransmitting = false
        refreshLifecycleStatus()
        status = "送話停止失敗: \(error.localizedDescription)"
    }
}
