const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const sandbox = { window: {}, console, Object, String, Number, Array, Map, Set, TypeError, Error, Math };
for (const path of ["nemu-living-skill-core-v3.js", "nemu-living-skill-catalog-v3.js"]) {
  vm.runInNewContext(fs.readFileSync(path, "utf8"), sandbox, { filename: path });
}
const core = sandbox.window.NEMU_LIVING_SKILL_3;
const catalog = sandbox.window.NEMU_LIVING_SKILL_CATALOG_3;
assert.ok(core);
assert.ok(catalog);
assert.equal(catalog.version, "3.0.0");
assert.equal(catalog.selfTest().ok, true);
assert.equal(catalog.status().sideEffects, false);

(async () => {
  const engineering = await core.invoke("エレベーター巻上機の軸受寿命計算", { intent: "engineering" });
  assert.equal(engineering.ok, true);
  assert.equal(engineering.skill, "engineering");
  assert.match(engineering.value.promptContext, /単位/);

  const academic = await core.invoke("線形代数の固有値と量子力学の基礎を説明して");
  assert.equal(academic.ok, true);
  assert.equal(academic.skill, "academic");
  assert.match(academic.value.promptContext, /定義/);

  const travel = await core.invoke("京都の旅行プランを立てて");
  assert.equal(travel.ok, true);
  assert.equal(travel.skill, "travel");
  assert.match(travel.value.promptContext, /施設の実在・所在地/);
  assert.match(travel.value.promptContext, /移動順/);

  const research = await core.invoke("公式情報を調べて出典を確認して");
  assert.equal(research.ok, true);
  assert.equal(research.skill, "research");
  assert.match(research.value.promptContext, /一次情報/);

  const planning = await core.invoke("NEMUの実装計画を作って");
  const memory = await core.invoke("前回の続きから以前の決定を確認して");
  assert.equal(memory.ok, true);
  assert.equal(memory.skill, "memory");
  const conversation = await core.invoke("こんにちは、ちょっと話を聞いて");
  assert.equal(conversation.ok, true);
  assert.equal(conversation.skill, "conversation");
  const emotionalConversation = await core.invoke("今日は少し疲れた", { intent: { type: "emotional" } });
  assert.equal(emotionalConversation.ok, true);
  assert.equal(emotionalConversation.skill, "conversation");
  assert.match(emotionalConversation.value.promptContext, /寄り添う/);
  const taskIntent = await core.invoke("この件を進めたい", { intent: { type: "task" } });
  assert.equal(taskIntent.ok, true);
  assert.equal(taskIntent.skill, "planning");
  const action = await core.invoke("アラームを設定して");
  assert.equal(action.ok, true);
  assert.equal(action.skill, "bounded-action");
  assert.match(action.value.promptContext, /確認/);
  assert.equal(planning.ok, true);
  assert.equal(planning.skill, "planning");

  const fallback = await core.invoke("無関係な短い文字列");
  assert.equal(fallback.ok, false);
  assert.equal(fallback.fallback, true);

  const lifeInfo = await core.invoke("明日の京都の天気と地域ニュースを教えて", { intent: { type: "question" } });
  assert.equal(lifeInfo.ok, true);
  assert.equal(lifeInfo.skill, "life-information");
  assert.match(lifeInfo.value.promptContext, /更新時刻/);

  console.log("NEMU SKILL CATALOG 3.0 tests passed:", catalog.selfTest().passed + "/" + catalog.selfTest().total);
})().catch(error => { console.error(error); process.exitCode = 1; });
