import AppIntents
import SwiftUI
import WidgetKit

// Replace this identifier with the App Group enabled for BOTH the iOS app and widget targets.
enum NEMUWidgetConfiguration {
    static let appGroupID = "group.com.example.nemu"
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
        var entries = [entry]

        // Schedule a quiet-state snapshot at the five-minute expiry boundary.
        // WidgetKit still controls delivery timing; this is a requested timeline, not a guarantee.
        if entry.state != "idle" {
            let expiry = entry.updatedAt.addingTimeInterval(5 * 60)
            if expiry > entry.date {
                entries.append(
                    NEMUWidgetEntry(date: expiry, state: "idle", updatedAt: expiry)
                )
            }
        }

        completion(Timeline(
            entries: entries,
            policy: .after(entry.date.addingTimeInterval(30 * 60))
        ))
    }

    private func loadEntry() -> NEMUWidgetEntry {
        let defaults = UserDefaults(suiteName: NEMUWidgetConfiguration.appGroupID)
        let allowed = ["idle", "user", "thinking", "reply", "speaking", "error", "stopped"]
        let rawState = defaults?.string(forKey: "presenceState") ?? "idle"
        let storedDate = defaults?.object(forKey: "presenceUpdatedAt") as? Date
        let now = Date.now
        let updatedAt = storedDate ?? now
        let age = now.timeIntervalSince(updatedAt)

        // Presence is ephemeral. Never leave a stale "speaking/thinking" state on the Home Screen.
        // Invalid future timestamps and entries older than five minutes fall back to idle.
        let timestampIsValid = age >= 0 && age <= 5 * 60
        let state = allowed.contains(rawState) && timestampIsValid ? rawState : "idle"
        return NEMUWidgetEntry(date: now, state: state, updatedAt: updatedAt)
    }
}

struct NEMUHomeCompanionWidgetView: View {
    let entry: NEMUWidgetEntry
    @Environment(\.widgetFamily) private var family

    private var stateLabel: String {
        switch entry.state {
        case "user": return "お話を聞いているよ"
        case "thinking": return "考え中…"
        case "reply": return "お返事を考えたよ"
        case "speaking": return "声を届けているよ"
        case "error": return "もう一度試してね"
        case "stopped": return "お話を停止したよ"
        default: return "そばで待機中"
        }
    }

    var body: some View {
        VStack(spacing: 8) {
            HStack(spacing: 10) {
                NEMUMascotGlyph()
                    .frame(width: 68, height: 68)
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
            if family == .systemSmall {
                Button(intent: NEMUStartVoiceRecordingIntent()) {
                    Label("声で話す", systemImage: "mic.fill")
                        .font(.caption.weight(.semibold))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 5)
                }
                .tint(.blue.opacity(0.55))
                .accessibilityLabel("NEMUの音声会話を開始")
            } else {
                if ["user", "thinking", "speaking"].contains(entry.state) {
                    Button(intent: NEMUStopVoiceRecordingIntent()) {
                        Label("会話を停止", systemImage: "stop.fill")
                            .frame(maxWidth: .infinity)
                    }
                    .tint(.red.opacity(0.7))
                    .accessibilityLabel("NEMUの音声会話を停止")
                    .font(.caption.weight(.semibold))
                } else {
                    Button(intent: NEMUStartVoiceRecordingIntent()) {
                        Label("NEMUと声で話す", systemImage: "mic.fill")
                            .frame(maxWidth: .infinity)
                    }
                    .tint(.blue.opacity(0.55))
                    .accessibilityLabel("NEMUの音声会話を開始")
                    .font(.caption.weight(.semibold))
                }
            }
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
        defaults?.set(Date.now, forKey: "pendingNEMUActionAt")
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
        defaults?.set(Date.now, forKey: "pendingNEMUActionAt")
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
        NEMUVoiceLiveActivityWidget()
    }
}

struct NEMUVoiceLiveActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: NEMUVoiceActivityAttributes.self) { context in
            VStack(alignment: .leading, spacing: 10) {
                HStack(spacing: 8) {
                    Image(systemName: "mic.fill").foregroundStyle(.cyan)
                    Text("NEMU 音声セッション").font(.headline)
                    Spacer()
                    Text(context.state.phase == "listening" ? "聞き取り中" : context.state.phase)
                        .font(.caption)
                }
                Text(context.state.message)
                    .font(.caption2).foregroundStyle(.secondary)
                Text("NEMU独自サーバーへの音声送信は行いません。音声認識の処理方式はiOSの対応状況に依存します。")
                    .font(.caption2).foregroundStyle(.secondary)
                Button(intent: NEMUStopVoiceRecordingIntent()) {
                    Label("会話を停止", systemImage: "stop.fill")
                        .frame(maxWidth: .infinity)
                }.tint(.red)
            }
            .padding()
            .activityBackgroundTint(Color(red: 0.05, green: 0.10, blue: 0.20))
            .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Image(systemName: "mic.fill").foregroundStyle(.cyan)
                }
                DynamicIslandExpandedRegion(.center) {
                    Text(context.state.phase == "listening" ? "NEMU 聞き取り中" : context.state.message)
                        .font(.caption)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Text("\(context.state.capturedBufferCount)")
                        .font(.caption.monospacedDigit())
                }
                DynamicIslandExpandedRegion(.bottom) {
                    Button(intent: NEMUStopVoiceRecordingIntent()) {
                        Label("停止", systemImage: "stop.fill")
                    }.tint(.red)
                }
            } compactLeading: {
                Image(systemName: "mic.fill")
            } compactTrailing: {
                Image(systemName: "waveform")
            } minimal: {
                Image(systemName: "mic.fill")
            }
        }
    }
}

/// Lightweight vector placeholder so the widget target builds without a missing image asset.
/// Replace the artwork with the final NEMU mascot asset once the approved artwork is added.
private struct NEMUMascotGlyph: View {
    var body: some View {
        ZStack {
            Capsule()
                .stroke(Color.white.opacity(0.82), lineWidth: 3)
                .frame(width: 48, height: 10)
                .rotationEffect(.degrees(-18))
                .offset(y: -23)
            Ellipse()
                .fill(LinearGradient(
                    colors: [Color(red: 0.78, green: 0.94, blue: 1.0), Color(red: 0.22, green: 0.62, blue: 0.94)],
                    startPoint: .topLeading, endPoint: .bottomTrailing
                ))
                .frame(width: 48, height: 53)
                .overlay(alignment: .bottom) {
                    Ellipse()
                        .fill(Color.white.opacity(0.88))
                        .frame(width: 29, height: 22)
                        .offset(y: -5)
                }
                .overlay {
                    HStack(spacing: 11) {
                        Circle().fill(Color(red: 0.08, green: 0.20, blue: 0.40)).frame(width: 4, height: 6)
                        Circle().fill(Color(red: 0.08, green: 0.20, blue: 0.40)).frame(width: 4, height: 6)
                    }
                    .offset(y: -5)
                }
                .overlay(alignment: .bottom) {
                    Capsule().fill(Color(red: 0.08, green: 0.20, blue: 0.40))
                        .frame(width: 7, height: 2)
                        .offset(y: -14)
                }
                .shadow(color: Color.cyan.opacity(0.55), radius: 9)
        }
        .frame(width: 68, height: 68)
        .accessibilityLabel("NEMU")
    }
}
