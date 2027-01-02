import SwiftUI
import WebKit

/// Minimal first-install host: WidgetKit launches this app, then the existing TEST
/// experience handles foreground chat and microphone permission.
struct NEMUCompanionRootView: View {
    @ObservedObject var host: NEMUCompanionHost
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        ZStack {
            NEMUWebView(host: host)
                .ignoresSafeArea()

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
        .onChange(of: scenePhase) { _, phase in
            guard phase == .active else { return }
            Task { @MainActor in
                await host.syncNativeVoiceHistoryToVisibleWebView()
            }
        }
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
