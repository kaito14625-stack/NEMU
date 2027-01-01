import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

enum NEMUWidgetConfiguration {
    static let widgetKind = "NEMUHomeCompanion"
    static let mascotAssetName = "NEMUHomeIcon"
}

struct NEMUWidgetEntry: TimelineEntry {
    let date: Date
    let state: String
    let message: String
    let updatedAt: Date
}

struct NEMUWidgetProvider: TimelineProvider {
    func placeholder(in context: Context) -> NEMUWidgetEntry {
        NEMUWidgetEntry(date: .now, state: "idle", message: "", updatedAt: .now)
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
                    NEMUWidgetEntry(date: expiry, state: "idle", message: "", updatedAt: expiry)
                )
            }
        }

        completion(Timeline(
            entries: entries,
            policy: .after(entry.date.addingTimeInterval(30 * 60))
        ))
    }

    private func loadEntry() -> NEMUWidgetEntry {
        let now = Date.now
        // Read the system-owned Live Activity state directly. This avoids an App Group
        // entitlement and keeps the widget status aligned with the native recording session.
        let currentActivity = Activity<NEMUVoiceActivityAttributes>.activities
            .filter { $0.activityState == .active || $0.activityState == .stale }
            .max { $0.content.state.updatedAt < $1.content.state.updatedAt }

        guard let currentActivity else {
            return NEMUWidgetEntry(date: now, state: "idle", message: "", updatedAt: now)
        }

        let state = currentActivity.content.state
        let widgetState = NEMUWidgetPresenceState.resolve(
            phase: state.phase,
            updatedAt: state.updatedAt,
            now: now
        )
        return NEMUWidgetEntry(date: now, state: widgetState, message: state.message, updatedAt: state.updatedAt)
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

    private var mascotScale: CGFloat {
        switch entry.state {
        case "user": return 1.04
        case "thinking": return 0.97
        case "speaking": return 1.08
        default: return 1.0
        }
    }

    private var mascotTilt: Double {
        switch entry.state {
        case "user": return -3
        case "thinking": return 2
        case "speaking": return -2
        default: return 0
        }
    }

    private var activitySymbol: String {
        switch entry.state {
        case "user": return "ear"
        case "thinking": return "ellipsis"
        case "speaking": return "waveform"
        case "error": return "exclamationmark.triangle"
        default: return "moon.zzz"
        }
    }

    var body: some View {
        VStack(spacing: 8) {
            HStack(spacing: 10) {
                Image(NEMUWidgetConfiguration.mascotAssetName)
                    .resizable()
                    .scaledToFit()
                    .frame(width: family == .systemMedium ? 116 : 92,
                           height: family == .systemMedium ? 116 : 92)
                    // WidgetKit snapshots cannot continuously animate. Use a clear
                    // phase-specific pose and indicator whenever ActivityKit updates.
                    .scaleEffect(mascotScale)
                    .rotationEffect(.degrees(mascotTilt))
                    .overlay(alignment: .bottomTrailing) {
                        Image(systemName: activitySymbol)
                            .font(.system(size: 17, weight: .bold))
                            .foregroundStyle(.cyan)
                            .padding(5)
                            .background(.black.opacity(0.55), in: Circle())
                            .offset(x: 3, y: 3)
                    }
                    .accessibilityLabel("NEMU")
                VStack(alignment: .leading, spacing: 4) {
                    Text("NEMU")
                        .font(.headline)
                        .foregroundStyle(.white)
                    Text(stateLabel)
                        .font(.caption)
                        .foregroundStyle(.white.opacity(0.9))
                        .lineLimit(2)
                    if entry.state == "speaking" {
                        HStack(alignment: .center, spacing: 3) {
                            ForEach([5.0, 10.0, 15.0, 9.0, 13.0], id: \.self) { height in
                                Capsule()
                                    .fill(Color.cyan.opacity(0.95))
                                    .frame(width: 3, height: height)
                            }
                        }
                        .accessibilityLabel("NEMUが話しています")
                    }
                }
                Spacer(minLength: 0)
            }
            // Show the recognized utterance, spoken reply, or actionable error
            // directly on the Home Screen. This is plain text, not a speech bubble.
            if !entry.message.isEmpty &&
                (["thinking", "speaking", "error"].contains(entry.state) ||
                 (entry.state == "user" && entry.message.hasPrefix("認識中："))) {
                Text(entry.message)
                    .font(.caption2)
                    .foregroundStyle(.white.opacity(0.95))
                     .lineLimit(family == .systemMedium ? 3 : 2)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            if ["user", "thinking", "speaking"].contains(entry.state) {
                Button(intent: NEMUStopVoiceRecordingIntent()) {
                    Label(family == .systemSmall ? "停止" : "会話を停止",
                          systemImage: "stop.fill")
                        .font(.caption.weight(.semibold))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, family == .systemSmall ? 5 : 0)
                }
                .tint(.red.opacity(0.7))
                .accessibilityLabel("NEMUの音声会話を停止")
            } else {
                Button(intent: NEMUStartVoiceRecordingIntent()) {
                    Label(family == .systemSmall ? "声で話す" : "NEMUと声で話す",
                          systemImage: "mic.fill")
                        .font(.caption.weight(.semibold))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, family == .systemSmall ? 5 : 0)
                }
                .tint(.blue.opacity(0.55))
                .accessibilityLabel("NEMUの音声会話を開始")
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
                    Image(systemName: context.state.phase == "speaking" ? "waveform" : "mic.fill")
                        .foregroundStyle(.cyan)
                    Text("NEMU 音声セッション").font(.headline)
                    Spacer()
                    Text(NEMUWidgetPresenceState.displayLabel(forPhase: context.state.phase))
                        .font(.caption)
                }
                Text(context.state.message)
                    .font(.caption2).foregroundStyle(.secondary)
                    .contentTransition(.opacity)
                Text("音声認識とAI応答は端末内処理のみ。非対応の場合は開始しません。")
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
                    VStack(alignment: .leading, spacing: 2) {
                        Text("NEMU " + NEMUWidgetPresenceState.displayLabel(forPhase: context.state.phase))
                            .font(.caption)
                        if context.state.phase == "speaking" {
                            Label("話しています", systemImage: "waveform")
                                .font(.caption2)
                                .foregroundStyle(.cyan)
                        }
                    }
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

