import SwiftUI

@main
struct NEMUApp: App {
    @StateObject private var host = NEMUCompanionHost()
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            NEMUCompanionRootView(host: host)
                .onOpenURL { url in host.handle(url: url) }
                .onChange(of: scenePhase) { _, phase in
                    if phase == .active {
                        host.handleAppBecameActive()
                    }
                }
        }
    }
}
