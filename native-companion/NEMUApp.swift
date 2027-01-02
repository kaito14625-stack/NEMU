import SwiftUI

@main
struct NEMUApp: App {
    @StateObject private var host = NEMUCompanionHost.shared

    var body: some Scene {
        WindowGroup {
            NEMUCompanionRootView(host: host)
                .onOpenURL { url in host.handle(url: url) }
        }
    }
}
