const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("nemu-living-skill-core-v3.js", "utf8");
const sandbox = { window: {}, console, Object, String, Number, Array, Map, Set, TypeError, Error, Math };
vm.runInNewContext(source, sandbox, { filename: "nemu-living-skill-core-v3.js" });
const core = sandbox.window.NEMU_LIVING_SKILL_3;
assert.ok(core);
assert.equal(core.version, "3.0.0");
assert.equal(core.status().version, "3.0.0");
assert.equal(core.selfTest().ok, true);

core.register({
  id: "engineering",
  name: "Engineering",
  domains: ["機械設計", "engineering"],
  keywords: ["軸受", "寿命", "計算", "応力", "エレベーター"],
  priority: 90,
  handler: async ({ query }) => ({ accepted: true, query })
});
core.register({
  id: "conversation",
  name: "Conversation",
  domains: ["conversation"],
  keywords: ["こんにちは", "雑談", "ありがとう"],
  priority: 30,
  handler: async () => "conversation-result"
});
core.register({
  id: "planning",
  name: "Planning",
  domains: ["planning"],
  keywords: ["計画", "実装", "進めたい"],
  priority: 70,
  handler: async () => "planning-result"
});
core.register({
  id: "travel",
  name: "Travel",
  domains: ["travel"],
  keywords: ["旅行", "観光", "旅程", "整理"],
  priority: 80,
  handler: async () => "travel-result"
});

const plan = core.match("エレベーター巻上機の軸受寿命計算");
assert.equal(plan.selected.id, "engineering");
assert.ok(plan.matches.length >= 1);
assert.throws(() => core.register({ id: "engineering", name: "Duplicate" }), /duplicate/);
assert.throws(() => core.register({ id: "Bad ID", name: "Invalid" }), /invalid/);

(async () => {
  const result = await core.invoke("軸受寿命計算", { units: "SI" });
  assert.equal(result.ok, true);
  assert.equal(result.skill, "engineering");
  assert.equal(result.value.accepted, true);

  const missing = await core.invoke("全く関係ない質問");
  assert.equal(missing.ok, false);
  assert.equal(missing.fallback, true);

  const emotional = await core.invoke("今日は少し疲れた", { intent: { type: "emotional" } });
  assert.equal(emotional.ok, true);
  assert.equal(emotional.skill, "conversation");
  assert.equal(emotional.value, "conversation-result");

  const taskIntent = core.match("この件を進めたい", { intent: { type: "task" } });
  assert.equal(taskIntent.selected.id, "planning");

  const explicitStringDomain = core.match("短い曖昧な依頼", { intent: "engineering" });
  assert.equal(explicitStringDomain.selected.id, "engineering", "string intent domains must be honored");
  const explicitObjectDomain = core.match("旅行先のニュースを整理して", { intent: { type: "question", domain: "travel" } });
  assert.equal(explicitObjectDomain.selected.id, "travel", "intent.domain must be honored even when keywords overlap");
  const explicitOptionDomain = core.match("旅行先のニュースを整理して", { domain: "travel" });
  assert.equal(explicitOptionDomain.selected.id, "travel", "explicit domain option must remain supported");
  const planningResult = await core.invoke("この件を進めたい", { intent: { type: "task" } });
  assert.equal(planningResult.ok, true);
  assert.equal(planningResult.skill, "planning");
  assert.equal(planningResult.value, "planning-result");

  core.register({
    id: "test-error",
    name: "Test Error",
    keywords: ["例外試験"],
    handler: async () => { throw new Error("controlled failure"); }
  });
  const failed = await core.invoke("例外試験");
  assert.equal(failed.ok, false);
  assert.equal(failed.reason, "handler-error");

  assert.equal(core.status().externalSideEffects, false);
  console.log("NEMU SKILL CORE 3.0 tests passed:", core.selfTest().passed + "/" + core.selfTest().total, "self-tests plus registry/dispatch/fallback/error checks");
})().catch(error => { console.error(error); process.exitCode = 1; });
