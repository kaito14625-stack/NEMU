const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync("nemu-weather-location-core-v1.js", "utf8");
const sandbox = { window: {}, Object, String, Number, Array, Math, RegExp };
vm.runInNewContext(source, sandbox, { filename: "nemu-weather-location-core-v1.js" });
const core = sandbox.window.NEMU_WEATHER_LOCATION_CORE_1;
assert.ok(core);
assert.equal(core.version, "1.0.0");
assert.equal(Object.keys(core.prefectures).length, 47);
for (const name of ["北海道","青森県","東京都","京都府","大阪府","福岡県","沖縄県"]) {
 const area=core.resolveAdministrativeArea(name);
 assert.equal(area.kind,"prefecture");
 assert.ok(Number.isFinite(area.latitude)&&Number.isFinite(area.longitude));
 assert.ok(area.label.includes(name));
}
for (const name of ["関西","近畿","関東","東北","中部","東海","北陸","中国地方","四国","九州"]) {
 assert.equal(core.resolveAdministrativeArea(name).kind,"region");
}
assert.equal(core.resolveAdministrativeArea("京都市"),null);
assert.equal(core.prepareQuery("京都府京都市","京都府").query,"京都市");
assert.equal(core.prepareQuery("大阪府 堺市","大阪府").query,"堺市");
assert.equal(core.prepareQuery("New York, USA","").query,"New York, USA");
assert.ok(core.extractCandidates("明日の京都府の天気を教えて").includes("京都府"));
assert.ok(core.extractCandidates("大阪府堺市の明日の天気").some(x=>x.includes("堺市")));
assert.ok(core.extractCandidates("関西の天気を教えて").includes("関西"));
assert.equal(core.extractCandidates("現在地の天気").length,0);
assert.equal(core.resolveAdministrativeArea("北海道").kind,"prefecture");
assert.equal(core.resolveAdministrativeArea("中国"),null);
const self=core.selfTest();
assert.equal(self.filter(x=>x.ok).length,self.length,self.filter(x=>!x.ok).map(x=>x.name).join(", "));
console.log("NEMU WEATHER LOCATION CORE 1.0 tests passed");
