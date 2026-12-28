const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const html = fs.readFileSync("test346.html", "utf8");
const start = html.indexOf("function publishNativeMemorySnapshot(){");
const end = html.indexOf("\n\nconst Core={", start);
assert(start >= 0 && end > start, "native memory bridge function must exist before Core");
const bridgeSource = html.slice(start, end);

const sent = [];
const context = {
  memory: {
    name: "NEMU user",
    nameReading: "nemu",
    likes: Array.from({ length: 12 }, (_, i) => "like-" + i),
    hobbies: ["walking"],
    facts: ["local-only"],
    goals: ["home-screen companion"],
  },
  persona: { likes: ["curious"], hobbies: ["imagining"] },
  history: [
    { role: "user", text: "hello" },
    { role: "bot", text: "hi" },
    { role: "assistant", text: "recent response" },
  ],
  window: {
    webkit: {
      messageHandlers: {
        nemuMemorySnapshot: { postMessage: (payload) => sent.push(payload) },
      },
    },
  },
  console: { warn: () => {} },
  result: false,
};
vm.runInNewContext(bridgeSource + "\nresult = publishNativeMemorySnapshot();", context);
assert.equal(context.result, true, "bridge should publish when native handler exists");
assert.equal(sent.length, 1, "one bounded snapshot should be sent");
const payload = sent[0];
assert.equal(payload.schemaVersion, 1);
assert.equal(payload.profile.name, "NEMU user");
assert.equal(payload.profile.likes.length, 8, "profile lists must be capped");
assert.equal(payload.persona.likes[0], "curious");
assert.deepEqual(Array.from(payload.recentTurns, (turn) => turn.role), ["user", "assistant", "assistant"]);
assert.deepEqual(Object.keys(payload).sort(), ["persona", "profile", "recentTurns", "schemaVersion", "updatedAt"]);
assert(!("diary" in payload) && !("tasks" in payload) && !("alarms" in payload),
  "private diary, tasks, and alarms must never enter the native snapshot");

const absentHandler = { ...context, window: {}, result: true };
vm.runInNewContext(bridgeSource + "\nresult = publishNativeMemorySnapshot();", absentHandler);
assert.equal(absentHandler.result, false, "web-only Safari must safely skip the native bridge");

const failingHandler = {
  ...context,
  window: { webkit: { messageHandlers: { nemuMemorySnapshot: { postMessage: () => { throw new Error("bridge unavailable"); } } } } },
  result: true,
};
vm.runInNewContext(bridgeSource + "\nresult = publishNativeMemorySnapshot();", failingHandler);
assert.equal(failingHandler.result, false, "bridge failures must not break the web experience");

console.log("NEMU native memory bridge tests passed: payload allowlist, caps, role mapping, optional bridge, failure isolation.");
