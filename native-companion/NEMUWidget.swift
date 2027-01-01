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

/// Widget rendition aligned with the in-app TEST mascot: pearl body, cyan halo,
/// navy eyes, pink cheeks, and the same small arms and feet.
private struct NEMUMascotGlyph: View {
    private let pearl = Color(red: 0.96, green: 0.985, blue: 1.0)
    private let shadowBlue = Color(red: 0.51, green: 0.78, blue: 0.96)
    private let navy = Color(red: 0.09, green: 0.15, blue: 0.30)
    private let pink = Color(red: 1.0, green: 0.55, blue: 0.68)

    var body: some View {
        ZStack {
            Ellipse()
                .fill(Color(red: 0.45, green: 0.82, blue: 1).opacity(0.20))
                .frame(width: 64, height: 62)
                .blur(radius: 7)
                .offset(y: 5)

            Capsule()
                .stroke(Color(red: 0.46, green: 0.86, blue: 1), lineWidth: 3)
                .frame(width: 29, height: 9)
                .rotationEffect(.degrees(-5))
                .offset(y: -27)
                .shadow(color: .cyan.opacity(0.85), radius: 5)
            Capsule()
                .fill(Color(red: 0.46, green: 0.86, blue: 1))
                .frame(width: 2.5, height: 7)
                .offset(x: -1, y: -19)

            HStack(spacing: 0) {
                Capsule()
                    .fill(LinearGradient(colors: [.white, shadowBlue], startPoint: .topLeading, endPoint: .bottomTrailing))
                    .frame(width: 8, height: 20)
                    .rotationEffect(.degrees(24))
                Spacer(minLength: 0)
                Capsule()
                    .fill(LinearGradient(colors: [.white, shadowBlue], startPoint: .topLeading, endPoint: .bottomTrailing))
                    .frame(width: 8, height: 20)
                    .rotationEffect(.degrees(-24))
            }
            .frame(width: 66)
            .offset(y: 10)

            HStack(spacing: 23) {
                Capsule().fill(LinearGradient(colors: [pearl, shadowBlue], startPoint: .top, endPoint: .bottom))
                    .frame(width: 10, height: 10)
                Capsule().fill(LinearGradient(colors: [pearl, shadowBlue], startPoint: .top, endPoint: .bottom))
                    .frame(width: 10, height: 10)
            }
            .offset(y: 31)

            Ellipse()
                .fill(RadialGradient(
                    colors: [.white, pearl, Color(red: 0.80, green: 0.91, blue: 1), shadowBlue],
                    center: .init(x: 0.34, y: 0.22), startRadius: 1, endRadius: 48
                ))
                .frame(width: 57, height: 57)
                .overlay {
                    ZStack {
                        HStack(spacing: 17) {
                            Capsule().fill(navy).frame(width: 6, height: 10)
                            Capsule().fill(navy).frame(width: 6, height: 10)
                        }
                        .offset(y: -5)

                        HStack(spacing: 27) {
                            Ellipse().fill(pink.opacity(0.58)).frame(width: 10, height: 6)
                            Ellipse().fill(pink.opacity(0.58)).frame(width: 10, height: 6)
                        }
                        .blur(radius: 1.2)
                        .offset(y: 7)

                        Ellipse()
                            .trim(from: 0.08, to: 0.92)
                            .stroke(Color(red: 0.64, green: 0.30, blue: 0.47), lineWidth: 1.8)
                            .frame(width: 9, height: 5)
                            .rotationEffect(.degrees(180))
                            .offset(y: 14)
                    }
                }
                .shadow(color: Color.cyan.opacity(0.42), radius: 9)
                .offset(y: 3)
        }
        .frame(width: 68, height: 68)
        .accessibilityLabel("NEMU")
    }
}
