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
    /// Static pose variation for WidgetKit snapshots; this is not a continuous animation.
    let idlePose: Int
}

struct NEMUWidgetProvider: TimelineProvider {
    func placeholder(in context: Context) -> NEMUWidgetEntry {
        NEMUWidgetEntry(date: .now, state: "idle", message: "", updatedAt: .now, idlePose: 0)
    }

    func getSnapshot(in context: Context, completion: @escaping (NEMUWidgetEntry) -> Void) {
        completion(loadEntry())
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<NEMUWidgetEntry>) -> Void) {
        let entry = loadEntry()
        var entries = [entry]

        if entry.state == "idle" {
            // Ask WidgetKit for occasional alternate breathing/leaning poses while idle.
            // Delivery is system-scheduled and may be delayed; no continuous animation is promised.
            for step in 1...3 {
                let date = entry.date.addingTimeInterval(TimeInterval(step * 5 * 60))
                entries.append(NEMUWidgetEntry(
                    date: date, state: "idle", message: "", updatedAt: date,
                    idlePose: (entry.idlePose + step) % 3
                ))
            }
        } else {
            // Return to an idle pose after a stale interaction. WidgetKit controls delivery.
            let expiry = entry.updatedAt.addingTimeInterval(5 * 60)
            if expiry > entry.date {
                entries.append(
                    NEMUWidgetEntry(
                        date: expiry, state: "idle", message: "", updatedAt: expiry,
                        idlePose: (entry.idlePose + 1) % 3
                    )
                )
            }
        }

        completion(Timeline(
            entries: entries,
            policy: .after(entry.date.addingTimeInterval(15 * 60))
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
            let pose = Int(now.timeIntervalSince1970 / (10 * 60)) % 3
            return NEMUWidgetEntry(
                date: now, state: "idle", message: "", updatedAt: now, idlePose: pose
            )
        }

        let state = currentActivity.content.state
        let widgetState = NEMUWidgetPresenceState.resolve(
            phase: state.phase,
            updatedAt: state.updatedAt,
            now: now
        )
        return NEMUWidgetEntry(
            date: now, state: widgetState, message: state.message, updatedAt: state.updatedAt,
            idlePose: Int(now.timeIntervalSince1970 / (10 * 60)) % 3
        )
    }
}

struct NEMUHomeCompanionWidgetView: View {
    let entry: NEMUWidgetEntry
    @Environment(\.widgetFamily) private var family

    private var stateLabel: String {
        switch entry.state {
        case "user": return "🎧 お話を聞いているよ"
        case "thinking": return "💭 考え中…"
        case "reply": return "✨ お返事ができたよ"
        case "speaking": return "🔊 声を届けているよ"
        case "error": return "⚠️ もう一度タップしてね"
        case "stopped": return "⏸ お話を停止したよ"
        default: return "🌙 そばで待機中"
        }
    }

    private var mascotScale: CGFloat {
        switch entry.state {
        case "user": return 1.07
        case "thinking": return 0.96
        case "speaking": return 1.10
        case "idle":
            return [0.985, 1.015, 1.0][entry.idlePose % 3]
        default: return 1.0
        }
    }

    private var mascotTilt: Double {
        switch entry.state {
        case "user": return -5
        case "thinking": return 4
        case "speaking": return -4
        case "idle":
            return [-1.5, 1.2, 0.0][entry.idlePose % 3]
        default: return 0
        }
    }

    private var mascotVerticalOffset: CGFloat {
        switch entry.state {
        case "user": return -2
        case "thinking": return 2
        case "speaking": return -2
        case "reply": return -1
        case "idle": return [-3.0, 0.0, 3.0][entry.idlePose % 3]
        default: return 0
        }
    }

    private var activitySymbol: String {
        switch entry.state {
        case "user": return "ear"
        case "thinking": return "ellipsis"
        case "speaking": return "waveform"
        case "reply": return "checkmark.circle.fill"
        case "error": return "exclamationmark.triangle"
        case "stopped": return "pause.circle"
        case "idle": return "moon.zzz"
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
                    .offset(y: mascotVerticalOffset)
                    // A visible open-mouth pose while the native synthesizer is speaking.
                    // WidgetKit renders snapshots, so this pose does not claim lip-sync animation.
                    .overlay(alignment: .center) {
                        if entry.state == "speaking" {
                            Ellipse()
                                .fill(Color(red: 0.20, green: 0.07, blue: 0.12))
                                .frame(
                                    width: family == .systemMedium ? 9 : 7,
                                    height: family == .systemMedium ? 12 : 10
                                )
                                .offset(y: family == .systemMedium ? 22 : 18)
                                .accessibilityLabel("NEMUが話している口元")
                        }
                    }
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
                    // Visible build identity lets the user confirm that the installed
                    // Home Screen widget came from the latest TEST source.
                    Text("NEMU TEST • VOICE-07")
                        .font(.system(size: 8, weight: .semibold, design: .monospaced))
                        .foregroundStyle(.cyan.opacity(0.95))
                        .lineLimit(1)
                        .minimumScaleFactor(0.75)
                    HStack(spacing: 5) {
                        Circle()
                            .fill(entry.state == "error" ? Color.orange :
                                  entry.state == "thinking" ? Color.yellow :
                                  entry.state == "speaking" ? Color.cyan :
                                  entry.state == "user" ? Color.green : Color.white.opacity(0.75))
                            .frame(width: 6, height: 6)
                        Text(stateLabel)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(.white.opacity(0.96))
                            .lineLimit(2)
                    }
                    .padding(.horizontal, 7)
                    .padding(.vertical, 4)
                    .background(.white.opacity(0.10), in: Capsule())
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
                 (entry.state == "user" && entry.message.hasPrefix("音声を認識中（確定待ち）"))) {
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
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.white)
                }
                Text(context.state.message)
                    .font(.callout.weight(.medium))
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 8)
                    .background(Color.white.opacity(0.13), in: RoundedRectangle(cornerRadius: 10))
                    .contentTransition(.opacity)
                Text("端末内認識を優先。非対応時のみAppleの音声認識を使用します。回答はWeb版NEMUが行います。")
                    .font(.caption2)
                    .foregroundStyle(.white.opacity(0.92))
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
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(.white)
                        if context.state.phase == "speaking" {
                            Label("話しています", systemImage: "waveform")
                                .font(.caption2.weight(.semibold))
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

