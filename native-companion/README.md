# NEMU Native Companion — TEST integration contract

This folder documents the native iOS layer required for the requested Home Screen companion. GitHub Pages / PWA alone cannot install a WidgetKit extension or keep an interactive mascot floating over SpringBoard.

## Target experience

- NEMU's character is visible as a Home Screen widget.
- Tapping the widget opens the NEMU iOS app at its conversation surface.
- A widget button may invoke a supported App Intent (for example, open conversation or start a voice session).
- The app embeds the existing TEST web experience in a WKWebView first, allowing the existing conversation, memory, and voice logic to be reused while native features are developed.
- Widget visuals are refreshed by WidgetKit timelines / app-driven reloads. They are not continuously animated or a permanently running chat surface.

## Web-to-native bridge

The TEST page loads `nemu-native-companion-bridge.js`. A native WKWebView host registers a script message handler named `nemu`:

```swift
userContentController.add(messageHandler, name: "nemu")
```

The page sends envelopes such as:

```json
{
  "schema": "nemu.native-companion",
  "version": "0.1.0",
  "type": "presence",
  "payload": {
    "state": "idle",
    "label": "そばで待機中",
    "updatedAt": 1798240000000,
    "standalone": false
  },
  "source": "NEMU TEST",
  "sentAt": 1798240000000
}
```

Only presence metadata is sent. Chat text, memory contents, microphone transcripts, and generated answers are deliberately excluded.

Native-to-web commands are delivered by calling:

```javascript
window.NEMU_NATIVE_COMPANION_BRIDGE.receive({ action: "open-chat" });
```

Allowed commands: `open-chat` / `focus-input`, `start-voice`, and `toggle-voice`. Unknown commands are rejected. The bridge never evaluates arbitrary JavaScript supplied by native code.

## Native app / widget implementation plan

1. Create an iOS app target with a WKWebView that loads the TEST URL and registers the `nemu` script-message handler.
2. Add an App Group only if the app and widget need to exchange a minimal, non-sensitive presence snapshot. Do not store chat history in the widget.
3. Create a WidgetKit extension with small, medium, and (where supported) large layouts. Render mascot art and a short state label.
4. Add App Intents for opening NEMU and starting a voice session. Microphone permission and foreground activation remain user-mediated.
5. Add a universal-link / app-link route so widget taps land on the correct conversation view.
6. Validate signing, installation, microphone permission, widget refresh behavior, and memory/voice reuse on a physical iPhone.

## Platform boundaries

- WidgetKit widgets are system-rendered snapshots with scheduled / system-controlled refresh. They cannot host a permanently running JavaScript view or arbitrary continuous animation.
- A widget button can perform supported App Intent actions; it is not a general-purpose text input field.
- Microphone and live conversation should transition into the app. A widget cannot continuously listen in the background.
- A PWA icon is not a WidgetKit widget. This native target is separate from the existing Pages deployment.
- No production page or production data is modified by this TEST bridge.

## Status

This milestone adds the web-to-native bridge contract and TEST diagnostics only. It does not yet contain an Xcode project, signed iOS app, WidgetKit extension, or an installable Home Screen widget.
