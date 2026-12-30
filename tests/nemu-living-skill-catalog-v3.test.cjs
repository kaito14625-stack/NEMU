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

  const research = await core.invoke("公式情報を調べて出典を確認して");
  assert.equal(research.ok, true);
  assert.equal(research.skill, "research");
  assert.match(research.value.promptContext, /一次情報/);

  const planning = await core.invoke("NEMUの実装計画を作って");
  assert.equal(planning.ok, true);
  assert.equal(planning.skill, "planning");

  const fallback = await core.invoke("無関係な短い文字列");
  assert.equal(fallback.ok, false);
  assert.equal(fallback.fallback, true);

  console.log("NEMU SKILL CATALOG 3.0 tests passed:", catalog.selfTest().passed + "/" + catalog.selfTest().total);
})().catch(error => { console.error(error); process.exitCode = 1; });