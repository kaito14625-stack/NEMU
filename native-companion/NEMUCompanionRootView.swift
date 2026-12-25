import SwiftUI
import WebKit

struct NEMUCompanionRootView: View {
    @ObservedObject var host: NEMUCompanionHost

    var body: some View {
        NEMUWebView(host: host)
            .ignoresSafeArea()
            .background(Color(red: 0.035, green: 0.055, blue: 0.12))
            .onAppear {
                host.loadTestExperience()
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
