import SwiftUI
import WebKit

struct NEMUCompanionRootView: View {
    @ObservedObject var host: NEMUCompanionHost
    @StateObject private var ptt = NEMUPushToTalkController()

    var body: some View {
        ZStack {
            NEMUWebView(host: host)
                .ignoresSafeArea()
            VStack(alignment: .trailing, spacing: 6) {
                HStack(spacing: 8) {
                    Text(ptt.status)
                        .font(.caption2)
                        .lineLimit(1)
                    if ptt.isJoined {
                        Button("退出") { ptt.leaveNEMUChannel() }
                            .font(.caption.weight(.semibold))
                    } else {
                        Button("音声チャンネルに参加") { ptt.joinNEMUChannel() }
                            .font(.caption.weight(.semibold))
                    }
                }
                .padding(.horizontal, 11)
                .padding(.vertical, 8)
                .background(.ultraThinMaterial, in: Capsule())
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
            .padding(.top, 8)
            .padding(.horizontal, 10)
            if let message = host.loadError {
                VStack(spacing: 14) {
                    Text("NEMU TEST")
                        .font(.title2.weight(.bold))
                    Text(message)
                        .font(.body)
                        .multilineTextAlignment(.center)
                    Button("再読み込み") {
                        host.retryTestExperience()
                    }
                    .buttonStyle(.borderedProminent)
                }
                .padding(24)
                .frame(maxWidth: 320)
                .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 22))
                .padding()
                .accessibilityElement(children: .contain)
            }
        }
        .background(Color(red: 0.035, green: 0.055, blue: 0.12))
    }
}

private struct NEMUWebView: UIViewRepresentable {
    let host: NEMUCompanionHost

    func makeUIView(context: Context) -> WKWebView {
        let webView = host.makeWebView()
        host.loadTestExperience()
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {
        // Navigation is controlled by NEMUCompanionHost.
    }
}
