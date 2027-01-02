const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync("nemu-weather-location-core-v1.js", "utf8");
const sandbox = { window: {}, Object, String, Number, Array, Math, RegExp };
vm.runInNewContext(source, sandbox, { filename: "nemu-weather-location-core-v1.js" });
const core = sandbox.window.NEMU_WEATHER_LOCATION_CORE_1;
assert.ok(core);
assert.equal(core.version, "1.2.0");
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
for (const name of ["岩出市","和歌山県岩出市","岩出","Iwade","Iwade City"]) {
 const iwade=core.resolveAdministrativeArea(name);
 assert.equal(iwade.kind,"municipality");
 assert.equal(iwade.label,"和歌山県岩出市");
 assert.equal(iwade.prefecture,"和歌山県");
 assert.ok(Math.abs(iwade.latitude-34.2559)<0.001);
 assert.ok(Math.abs(iwade.longitude-135.3112)<0.001);
}
const searchPlan=core.buildGeocodingQueries("和歌山県岩出市","和歌山県岩出市の天気");
assert.ok(searchPlan.some(x=>x.name==="岩出市"&&x.qualifier==="和歌山県"));
assert.ok(searchPlan.some(x=>x.name==="岩出市"&&!x.qualifier));
assert.ok(searchPlan.some(x=>x.name==="和歌山県岩出市"));
assert.equal(core.buildGeocodingQueries("", "").length,0);
assert.ok(core.extractCandidates("和歌山県岩出市の天気は？").includes("和歌山県岩出市"));
assert.ok(core.extractCandidates("滋賀県長浜市の今日の天気は？").includes("滋賀県長浜市"));
assert.ok(core.extractCandidates("岩出市の天気は？").includes("岩出市"));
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
console.log("NEMU WEATHER LOCATION CORE 1.2 tests passed");

const html=fs.readFileSync("test346.html","utf8");
const lifeRoute=html.slice(html.indexOf("function isLifeCommandRequest"),html.indexOf("function isExplicitNewsRequest"));
const sendRoute=html.slice(html.indexOf("function sendMessage()"),html.indexOf("CHARACTER / EMOTION"));
const weatherRoute=html.slice(html.indexOf("function isWeatherRequest"),html.indexOf("function isLifeCommandRequest"));
assert.ok(lifeRoute.includes("isWeatherRequest(text)"));
assert.ok(weatherRoute.includes("天気")&&weatherRoute.includes("気温")&&weatherRoute.includes("降水確率"));
assert.ok(weatherRoute.includes("isTravelPlanningRequest(text)"));
assert.ok(lifeRoute.includes("isExplicitNewsRequest(text)"));
assert.ok(sendRoute.includes('isLifeCommandRequest(text)?{research:false,reason:"life_command"'));
assert.ok(sendRoute.includes("await handleLifeCommand(text)"));
const lifeHandlerStart=html.indexOf("async function handleLifeCommand");
const lifeHandler=html.slice(lifeHandlerStart,lifeHandlerStart+3500);
assert.ok(lifeHandler.includes("if(!place&&!wantsCurrent)"));
assert.ok(lifeHandler.includes("if(wantsCurrent)"));
assert.ok(lifeHandler.includes("fetchWeatherAtCurrentLocation()"));
assert.ok(lifeHandler.includes("天気を調べる地域を教えてね"));
assert.ok(html.includes("const geocodingDeadline=Date.now()+18000"));
assert.ok(html.includes("Math.min(8000,remaining)"));
assert.ok(html.includes("timeout:12000,maximumAge:300000"));
assert.ok(html.includes('cache:"no-store"},15000)'));
assert.ok(lifeHandler.includes("地名を指定してもう一度聞いてね"));
const weatherDate=html.slice(html.indexOf("function weatherDateFromMessage"),html.indexOf("function localDateString"));
assert.ok(weatherDate.includes("let target=new Date(now.getFullYear(),now.getMonth(),now.getDate())"));
assert.ok(weatherDate.includes("return localDateString(target)"));
console.log("NEMU weather conversation routing tests passed");
