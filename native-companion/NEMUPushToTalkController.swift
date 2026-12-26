import AVFoundation
import Combine
import Foundation
import PushToTalk
import UIKit

/// TEST-only Push to Talk channel bootstrap.
/// Audio encoding, transport, AI inference, and APNs delivery are deliberately not
/// claimed as implemented here; they require a separate backend integration.
@MainActor
final class NEMUPushToTalkController: NSObject, ObservableObject,
                                     PTChannelManagerDelegate, PTChannelRestorationDelegate {
    static let channelUUID = UUID(uuidString: "5A6D5C2E-6A2A-4A5D-9E61-4E454D550001")!

    @Published private(set) var status = "未接続"
    @Published private(set) var isJoined = false

    private var channelManager: PTChannelManager?
    private let descriptor = PTChannelDescriptor(name: "NEMU", image: UIImage(systemName: "waveform"))

    override init() {
        super.init()
        // Apple recommends creating the manager as early as app launch so the
        // system can restore an active channel and deliver PTT notifications.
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
            guard let manager = channelManager else {
                // prepareChannelManager already publishes the initialization error.
                return
            }
            manager.requestJoinChannel(channelUUID: Self.channelUUID, descriptor: descriptor)
        }
    }

    func leaveNEMUChannel() {
        guard let channelManager, isJoined else { return }
        channelManager.leaveChannel(channelUUID: Self.channelUUID)
    }

    // MARK: PTChannelRestorationDelegate

    func channelDescriptor(restoredChannelUUID channelUUID: UUID) -> PTChannelDescriptor {
        descriptor
    }

    // MARK: PTChannelManagerDelegate

    func channelManager(_ channelManager: PTChannelManager,
                        channelUUID: UUID,
                        didBeginTransmittingFrom source: PTChannelTransmitRequestSource) {
        status = "送話開始（音声ストリーム接続待ち）"
        // TODO(TEST): Start microphone capture only after didActivate(audioSession),
        // then encode and stream audio to the NEMU voice backend.
    }

    func channelManager(_ channelManager: PTChannelManager,
                        channelUUID: UUID,
                        didEndTransmittingFrom source: PTChannelTransmitRequestSource) {
        status = "送話終了"
        // TODO(TEST): Stop capture and finalize the user audio turn on the backend.
    }

    func channelManager(_ channelManager: PTChannelManager, didActivate audioSession: AVAudioSession) {
        status = "音声セッション有効（音声処理未接続）"
        // Apple requires the app to wait for this callback before recording.
    }

    func channelManager(_ channelManager: PTChannelManager, didDeactivate audioSession: AVAudioSession) {
        status = isJoined ? "待機中（音声処理未接続）" : "未接続"
    }

    func channelManager(_ channelManager: PTChannelManager,
                        didJoinChannelWithUUID channelUUID: UUID,
                        reason: PTChannelJoinReason) {
        isJoined = true
        status = "チャンネル参加済み・AI音声サーバー未接続"
        Task {
            do {
                // Keep the system PTT service visibly connecting until an authenticated
                // NEMU audio backend is actually attached. Never advertise a false-ready state.
                try await channelManager.setServiceStatus(.connecting, channelUUID: channelUUID)
                try await channelManager.setTransmissionMode(.fullDuplex, channelUUID: channelUUID)
                status = "参加済み・音声サーバー接続待ち"
            } catch {
                status = "PTT設定失敗: \(error.localizedDescription)"
            }
        }
    }

    func channelManager(_ channelManager: PTChannelManager,
                        didLeaveChannelWithUUID channelUUID: UUID,
                        reason: PTChannelLeaveReason) {
        isJoined = false
        status = "未接続"
    }

    func channelManager(_ channelManager: PTChannelManager,
                        receivedEphemeralPushToken pushToken: Data) {
        // Do not persist this short-lived token in local storage.
        // TODO(TEST): Send it over an authenticated TLS connection to the PTT backend.
        status = "PTTトークン取得済み・サーバー登録待ち（\(pushToken.count) bytes）"
    }

    func incomingPushResult(channelManager: PTChannelManager,
                            channelUUID: UUID,
                            pushPayload: [String: Any]) -> PTPushResult {
        // TODO(TEST): Validate a signed backend payload and prepare the NEMU audio stream.
        // Returning a participant alone does not deliver audio; the backend must stream it.
        guard pushPayload["activeSpeaker"] as? String == "NEMU" else {
            return .leaveChannel
        }
        return .activeRemoteParticipant(PTParticipant(name: "NEMU", image: UIImage(systemName: "waveform")))
    }

    func channelManager(_ channelManager: PTChannelManager,
                        failedToJoinChannelWithUUID channelUUID: UUID,
                        error: Error) {
        isJoined = false
        status = "参加失敗: \(error.localizedDescription)"
    }

    func channelManager(_ channelManager: PTChannelManager,
                        failedToBeginTransmittingInChannel channelUUID: UUID,
                        error: Error) {
        status = "送話開始失敗: \(error.localizedDescription)"
    }

    func channelManager(_ channelManager: PTChannelManager,
                        failedToStopTransmittingInChannel channelUUID: UUID,
                        error: Error) {
        status = "送話停止失敗: \(error.localizedDescription)"
    }
}
