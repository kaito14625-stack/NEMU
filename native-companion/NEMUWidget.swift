import AppIntents
import SwiftUI
import WidgetKit

// Replace this identifier with the App Group enabled for BOTH the iOS app and widget targets.
enum NEMUWidgetConfiguration {
    static let appGroupID = "group.REPLACE_WITH_YOUR_NEMU_APP_GROUP"
    static let widgetKind = "NEMUHomeCompanion"
    static let mascotAssetName = "NEMUHomeIcon"
}

struct NEMUWidgetEntry: TimelineEntry {
    let date: Date
    let state: String
    let updatedAt: Date
}

struct NEMUWidgetProvider: TimelineProvider {
    func placeholder(in context: Context) -> NEMUWidgetEntry {
        NEMUWidgetEntry(date: .now, state: "idle", updatedAt: .now)
    }

    func getSnapshot(in context: Context, completion: @escaping (NEMUWidgetEntry) -> Void) {
        completion(loadEntry())
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<NEMUWidgetEntry>) -> Void) {
        let entry = loadEntry()
        // WidgetKit controls actual refresh timing; this is a requested refresh, not a guarantee.
        completion(Timeline(entries: [entry], policy: .after(.now.addingTimeInterval(30 * 60))))
    }

    private func loadEntry() -> NEMUWidgetEntry {
        let defaults = UserDefaults(suiteName: NEMUWidgetConfiguration.appGroupID)
        let allowed = ["idle", "user", "thinking", "reply", "speaking"]
        let rawState = defaults?.string(forKey: "presenceState") ?? "idle"
        let state = allowed.contains(rawState) ? rawState : "idle"
        let updatedAt = defaults?.object(forKey: "presenceUpdatedAt") as? Date ?? .now
        return NEMUWidgetEntry(date: .now, state: state, updatedAt: updatedAt)
    }
}

struct NEMUHomeCompanionWidgetView: View {
    let entry: NEMUWidgetEntry

    private var stateLabel: String {
        switch entry.state {
        case "user": return "お話を聞いているよ"
        case "thinking": return "考え中…"
        case "reply": return "お返事を考えたよ"
        case "speaking": return "声を届けているよ"
        default: return "そばで待機中"
        }
    }

    var body: some View {
        VStack(spacing: 8) {
            HStack(spacing: 10) {
                Image(NEMUWidgetConfiguration.mascotAssetName)
                    .resizable()
                    .scaledToFit()
                    .frame(width: 64, height: 64)
                VStack(alignment: .leading, spacing: 4) {
                    Text("NEMU")
                        .font(.headline)
                        .foregroundStyle(.white)
                    Text(stateLabel)
                        .font(.caption)
                        .foregroundStyle(.white.opacity(0.9))
                        .lineLimit(2)
                }
                Spacer(minLength: 0)
            }
            HStack(spacing: 8) {
                Button(intent: NEMUOpenConversationIntent()) {
                    Label("お話しする", systemImage: "bubble.left.and.bubble.right.fill")
                        .frame(maxWidth: .infinity)
                }
                .tint(.white.opacity(0.2))

                Button(intent: NEMUStartVoiceIntent()) {
                    Label("声で話す", systemImage: "mic.fill")
                        .frame(maxWidth: .infinity)
                }
                .tint(.blue.opacity(0.45))
            }
            .font(.caption.weight(.semibold))
        }
        .padding()
        .containerBackground(
            LinearGradient(
                colors: [Color(red: 0.10, green: 0.22, blue: 0.43),
                         Color(red: 0.04, green: 0.08, blue: 0.20)],
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            ),
            for: .widget
        )
        .widgetURL(URL(string: "nemu://conversation"))
    }
}

struct NEMUOpenConversationIntent: AppIntent {
    static var title: LocalizedStringResource = "NEMUと話す"
    static var description = IntentDescription("NEMUの会話画面を開きます。")
    static var openAppWhenRun: Bool = true

    func perform() async throws -> some IntentResult {
        let defaults = UserDefaults(suiteName: NEMUWidgetConfiguration.appGroupID)
        defaults?.set("open-chat", forKey: "pendingNEMUAction")
        return .result()
    }
}

struct NEMUStartVoiceIntent: AppIntent {
    static var title: LocalizedStringResource = "NEMUに声で話す"
    static var description = IntentDescription("NEMUを開いて音声会話を始めます。")
    static var openAppWhenRun: Bool = true

    func perform() async throws -> some IntentResult {
        let defaults = UserDefaults(suiteName: NEMUWidgetConfiguration.appGroupID)
        defaults?.set("start-voice", forKey: "pendingNEMUAction")
        return .result()
    }
}

struct NEMUHomeCompanionWidget: Widget {
    let kind = NEMUWidgetConfiguration.widgetKind

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: NEMUWidgetProvider()) { entry in
            NEMUHomeCompanionWidgetView(entry: entry)
        }
        .configurationDisplayName("NEMU")
        .description("ホーム画面からNEMUと会話できます。")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

@main
struct NEMUWidgetBundle: WidgetBundle {
    var body: some Widget {
        NEMUHomeCompanionWidget()
    }
}