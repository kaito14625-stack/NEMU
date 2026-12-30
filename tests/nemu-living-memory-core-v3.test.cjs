const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("nemu-living-memory-core-v3.js", "utf8");
const sandbox = { window: {}, console, Date, Map, Set, Object, String, Number, Array, Math, TypeError };
vm.runInNewContext(source, sandbox, { filename: "nemu-living-memory-core-v3.js" });
const memory = sandbox.window.NEMU_LIVING_MEMORY_3;
assert.ok(memory);
assert.equal(memory.version, "3.0.1");
const self = memory.selfTest();
assert.equal(self.ok, true, JSON.stringify(self.tests));

const original = {
  profile: { name: "海翔", likes: ["機械設計", "猫"], hobbies: ["登山"], facts: [], goals: ["NEMUを育てる"] },
  experiences: [
    { id: "1", text: "エレベーター巻上機の軸受寿命を計算したい", reply: "条件を整理します", date: new Date().toISOString() },
    { id: "2", text: "週末にカレーを作った", reply: "いいですね", date: new Date().toISOString() }
  ],
  knowledge: [{ title: "軸受寿命", content: "基本定格寿命 L10 の計算", date: new Date().toISOString() }],
  learning: { corrections: [{ prompt: "軸受寿命", correction: "荷重と回転数の単位を明記する" }], positiveExamples: [], negativeExamples: [] }
};
const before = JSON.stringify(original);
memory.connect(() => original);
const result = memory.retrieve("エレベーター軸受の寿命計算");
assert.equal(result.connected, true);
assert.ok(result.experiences.length > 0);
assert.ok(result.knowledge.length > 0);
assert.ok(result.corrections.length > 0);
const context = memory.buildContext("エレベーター軸受の寿命計算");
assert.match(context, /関連する過去の会話/);
assert.match(context, /関連する保存知識/);
assert.match(context, /過去に明示された訂正/);
assert.equal(JSON.stringify(original), before, "memory core must not mutate existing user data");
assert.equal(memory.status().persistence, "existing-store-read-only");

const alternate = {
  profile: {},
  experiences: [{ id: "alt-1", prompt: "過去の設計相談", content: "シーブ溝の検討記録" }],
  knowledge: [{ title: "別形式の保存知識", content: "ロープ寿命の検討条件" }],
  learning: { corrections: [{ prompt: "訂正対象", text: "単位を明記する" }] }
};
const disconnect = memory.connect(() => alternate);
const alternateContext = memory.buildContext("過去の設計相談 シーブ溝 ロープ寿命 訂正対象");
assert.match(alternateContext, /過去の設計相談/);
assert.match(alternateContext, /ロープ寿命の検討条件/);
assert.match(alternateContext, /単位を明記する/);
disconnect();

console.log("NEMU MEMORY CORE 3.0.1 tests passed:", self.passed + "/" + self.total, "self-tests plus adapter/retrieval/schema-fallback/immutability checks");
