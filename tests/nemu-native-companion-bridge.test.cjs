"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("nemu-native-companion-bridge.js", "utf8");
const listeners = new Map();
const messages = [];
const controls = {
  input: { focused: 0, focus() { this.focused += 1; } },
  micButton: { disabled: false, clicks: 0, click() { this.clicks += 1; } },
  voiceButton: { disabled: false, clicks: 0, click() { this.clicks += 1; } }
};
const window = {
  addEventListener(name, callback) { listeners.set(name, callback); },
  matchMedia() { return { matches: true }; },
  webkitSpeechRecognition: function FakeSpeechRecognition() {},
  webkit: { messageHandlers: { nemu: { postMessage(message) { messages.push(message); } } } }
};
const document = { getElementById(id) { return controls[id] || null; } };
const context = {
  window, document, navigator: { standalone: false }, Date, Object, String, Number,
  console: { warn() {} }, setTimeout(callback) { callback(); return 1; }
};
vm.runInNewContext(source, context, { filename: "nemu-native-companion-bridge.js" });

const bridge = window.NEMU_NATIVE_COMPANION_BRIDGE;
assert.ok(bridge, "bridge is installed");
assert.equal(bridge.version, "0.1.0");
assert.equal(bridge.isNativeHost(), true);
assert.equal(bridge.isStandalone(), true);

assert.equal(bridge.receive({ action: "open-chat" }).ok, true);
assert.equal(controls.input.focused, 1, "open-chat focuses the chat input");
assert.equal(bridge.receive({ action: "focus-input" }).ok, true);
assert.equal(controls.input.focused, 2, "focus-input focuses the chat input");
assert.equal(bridge.receive({ action: "start-voice" }).ok, true);
assert.equal(controls.micButton.clicks, 1, "start-voice clicks the microphone control when Web Speech exists");
window.webkitSpeechRecognition = undefined;
assert.equal(bridge.receive({ action: "start-voice" }).error, "speech-recognition-unavailable");
assert.equal(controls.micButton.clicks, 1, "unavailable speech API never reports a successful start");
window.webkitSpeechRecognition = function FakeSpeechRecognition() {};
assert.equal(bridge.receive({ action: "toggle-voice" }).ok, true);
assert.equal(controls.voiceButton.clicks, 1, "toggle-voice clicks the voice control");

assert.equal(bridge.receive(null).error, "invalid-command");
assert.equal(bridge.receive([]).error, "invalid-command");
assert.equal(bridge.receive({ action: "run-arbitrary-script" }).error, "unsupported-command");
controls.micButton.disabled = true;
assert.equal(bridge.receive({ action: "start-voice" }).error, "microphone-unavailable");
controls.voiceButton.disabled = true;
assert.equal(bridge.receive({ action: "toggle-voice" }).error, "voice-control-unavailable");

listeners.get("nemu:presence")({ detail: { state: "speaking", updatedAt: 1234, transcript: "must-not-leak" } });
const presence = messages.find(message => message.type === "presence");
assert.ok(presence, "presence event is sent to the native host");
assert.deepEqual(Object.keys(presence.payload).sort(), ["label", "standalone", "state", "updatedAt"].sort());
assert.equal(presence.payload.state, "speaking");
assert.equal(JSON.stringify(messages).includes("must-not-leak"), false, "transcript is never forwarded");
assert.equal(JSON.stringify(messages).includes("chat text"), false, "chat text is never forwarded");

const results = bridge.selfTest();
assert.ok(results.length >= 8);
assert.ok(results.every(result => result.ok), "bridge self-tests pass with a complete fake DOM");
console.log("NEMU native bridge behavior tests passed: command allowlist, controls, disabled states, presence-only privacy.");
