const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("nemu-living-core-v3.js", "utf8");
const sandbox = { window: {}, console, Date, Map, Set, Object, String, Number, Array, Math, TypeError };
vm.runInNewContext(source, sandbox, { filename: "nemu-living-core-v3.js" });
const core = sandbox.window.NEMU_LIVING_CORE_3;
assert.ok(core, "core global should be installed");
assert.equal(core.version, "3.2.0");
const report = core.selfTest();
assert.equal(report.ok, true, JSON.stringify(report.tests));
assert.equal(report.passed, report.total);

const eng = core.plan("エレベーター巻上機の軸受寿命を計算したい", { intent: { type: "question" } });
assert.equal(eng.domain, "engineering");
assert.equal(eng.category, "academic", "mechanical and elevator engineering belongs to the academic category");
assert.ok(eng.steps.some(step => step.id === "calculate"));

const broadAcademicCases = [
  "線形代数の固有値を説明して",
  "量子力学の不確定性原理を教えて",
  "有機化学の反応機構を説明して",
  "アルゴリズムとデータ構造の違いを教えて"
];
for (const query of broadAcademicCases) {
  const plan = core.plan(query, { intent: { type: "question" } });
  assert.equal(plan.domain, "academic", `broad academic routing: ${query}`);
  assert.equal(plan.category, "academic", `broad academic category: ${query}`);
  assert.ok(plan.steps.some(step => step.id === "study"));
}

const academicCases = [
  "材料力学の曲げ応力を計算したい",
  "流体力学のベルヌーイの定理を説明して",
  "有限要素法 FEM の構造解析について教えて",
  "熱力学の熱効率を求めたい"
];
for (const query of academicCases) {
  const plan = core.plan(query, { intent: { type: "question" } });
  assert.equal(plan.domain, "engineering", `academic specialist routing: ${query}`);
  assert.equal(plan.category, "academic", `academic top-level category: ${query}`);
  assert.ok(plan.steps.some(step => step.id === "calculate"));
}

const destructive = core.plan("このデータを削除して", { intent: { task: true, type: "task" } });
assert.equal(destructive.risk.requiresConfirmation, true);

const research = core.plan("今日の最新情報を調べて", { intent: { task: true, type: "task" } });
assert.equal(research.domain, "research");
assert.equal(research.category, "academic", "research and technical study belong to the academic category");
assert.ok(research.steps.some(step => step.id === "verify"));

let seen = 0;
const unsubscribe = core.subscribe("test:event", () => seen++);
core.emit("test:event", { ok: true });
unsubscribe();
core.emit("test:event", { ok: true });
assert.equal(seen, 1);

let executed = false;
core.registerCapability("external-test", { local: false, requiresConfirmation: true, run: () => { executed = true; return "ok"; } });
(async () => {
  const blocked = await core.executeCapability("external-test");
  assert.equal(blocked.error, "confirmation-required");
  assert.equal(executed, false);
  const allowed = await core.executeCapability("external-test", {}, { confirmed: true });
  assert.equal(allowed.ok, true);
  assert.equal(executed, true);
  assert.equal(core.status().externalActions, "blocked-by-default");
  console.log("NEMU LIVING CORE 3.0 tests passed:", report.passed + "/" + report.total, "self-tests plus academic routing and integration checks");
})().catch(error => { console.error(error); process.exitCode = 1; });

const lifeInfoPlan = core.plan("明日の京都の天気と地域ニュースを教えて", { intent: { type: "question" } });
assert.equal(lifeInfoPlan.domain, "life_information");
assert.equal(lifeInfoPlan.category, "daily_life");
assert.ok(lifeInfoPlan.steps.some(step => step.id === "life_info"));

const travelPlan = core.plan("京都の旅行プランを立てて", { intent: { type: "question" } });
assert.equal(travelPlan.domain, "travel");
const travelWeatherPlan = core.plan("京都旅行中の明日の天気を確認して", { intent: { type: "question" } });
assert.equal(travelWeatherPlan.domain, "travel", "weather inside an explicit trip remains in travel planning context");
const plainWeatherPlan = core.plan("明日の京都の天気を教えて", { intent: { type: "question" } });
assert.equal(plainWeatherPlan.domain, "life_information", "standalone weather requests remain life information");
assert.equal(travelPlan.category, "travel");
for (const stepId of ["travel_constraints", "travel_verify", "travel_route"]) {
  assert.ok(travelPlan.steps.some(step => step.id === stepId), `travel plan includes ${stepId}`);
}
assert.match(core.renderPlan(travelPlan), /旅行・地域観光/);
