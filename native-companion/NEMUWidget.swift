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

    var body: some View {
        VStack(spacing: 8) {
            HStack(spacing: 10) {
                NEMUMascotGlyph()
                    .scaleEffect(family == .systemMedium ? 1.28 : 1.0)
                    .frame(width: family == .systemMedium ? 88 : 68,
                           height: family == .systemMedium ? 88 : 68)
                VStack(alignment: .leading, spacing: 4) {
                    Text("NEMU")
                        .font(.headline)
                        .foregroundStyle(.white)
                    if let speechBubble = NEMUWidgetPresenceState.speechBubbleMessage(
                        forPhase: entry.state,
                        message: entry.message
                    ) {
                        Text(speechBubble)
                            .font(.caption)
                            .foregroundStyle(.white)
                            .lineLimit(family == .systemMedium ? 3 : 2)
                            .padding(7)
                            .background(
                                Color.white.opacity(0.14),
                                in: RoundedRectangle(cornerRadius: 10, style: .continuous)
                            )
                            .accessibilityLabel("NEMUの返答: " + speechBubble)
                    } else {
                        Text(stateLabel)
                            .font(.caption)
                            .foregroundStyle(.white.opacity(0.9))
                            .lineLimit(2)
                    }
                }
                Spacer(minLength: 0)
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
                    Image(systemName: "mic.fill").foregroundStyle(.cyan)
                    Text("NEMU 音声セッション").font(.headline)
                    Spacer()
                    Text(NEMUWidgetPresenceState.displayLabel(forPhase: context.state.phase))
                        .font(.caption)
                }
                Text(context.state.message)
                    .font(.caption2).foregroundStyle(.secondary)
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
                    Text("NEMU " + NEMUWidgetPresenceState.displayLabel(forPhase: context.state.phase))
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
    private let bodyGradient = LinearGradient(
        colors: [Color(red: 0.82, green: 0.96, blue: 1.0), Color(red: 0.22, green: 0.62, blue: 0.94)],
        startPoint: .topLeading,
        endPoint: .bottomTrailing
    )

    var body: some View {
        ZStack {
            // A soft halo keeps the character recognizable at small widget sizes.
            Capsule()
                .stroke(Color.white.opacity(0.84), lineWidth: 3)
                .frame(width: 43, height: 9)
                .rotationEffect(.degrees(-18))
                .offset(y: -25)

            // Small rounded arms and feet make the mascot read as a character,
            // not just a floating face, while staying within the widget footprint.
            HStack(spacing: 0) {
                Capsule().fill(bodyGradient)
                    .frame(width: 10, height: 24)
                    .rotationEffect(.degrees(24))
                Spacer(minLength: 0)
                Capsule().fill(bodyGradient)
                    .frame(width: 10, height: 24)
                    .rotationEffect(.degrees(-24))
            }
            .frame(width: 64)
            .offset(y: 7)

            HStack(spacing: 13) {
                Capsule().fill(Color(red: 0.22, green: 0.62, blue: 0.94))
                    .frame(width: 10, height: 13)
                Capsule().fill(Color(red: 0.22, green: 0.62, blue: 0.94))
                    .frame(width: 10, height: 13)
            }
            .offset(y: 29)

            Ellipse()
                .fill(bodyGradient)
                .frame(width: 48, height: 53)
                .overlay(alignment: .bottom) {
                    Ellipse()
                        .fill(Color.white.opacity(0.9))
                        .frame(width: 29, height: 22)
                        .offset(y: -5)
                }
                .overlay {
                    HStack(spacing: 11) {
                        Circle().fill(Color(red: 0.08, green: 0.20, blue: 0.40))
                            .frame(width: 4, height: 6)
                        Circle().fill(Color(red: 0.08, green: 0.20, blue: 0.40))
                            .frame(width: 4, height: 6)
                    }
                    .offset(y: -6)
                }
                .overlay {
                    HStack(spacing: 23) {
                        Circle().fill(Color.white.opacity(0.65)).frame(width: 5, height: 4)
                        Circle().fill(Color.white.opacity(0.65)).frame(width: 5, height: 4)
                    }
                    .offset(y: 5)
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
