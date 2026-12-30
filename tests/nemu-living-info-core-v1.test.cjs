const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync("nemu-living-info-core-v1.js", "utf8");
const sandbox = { window: {}, console, Date, Map, Set, Object, String, Number, Array, Math, RegExp, Error, AbortController, setTimeout, clearTimeout };
vm.runInNewContext(source, sandbox, { filename: "nemu-living-info-core-v1.js" });
const info = sandbox.window.NEMU_LIVING_INFO_1;
assert.ok(info);
assert.equal(info.version, "1.0.0");
const xml = '<?xml version="1.0"?><rss><channel>' +
'<item><title>大雨警報 避難情報を確認</title><description>自治体が避難情報を発表</description><link>https://example.jp/a</link><pubDate>Tue, 30 Dec 2026 09:00:00 +0900</pubDate></item>' +
'<item><title>新しい科学技術の研究</title><description><![CDATA[新技術の発表]]></description><link>https://example.jp/b</link><pubDate>Tue, 30 Dec 2026 08:00:00 +0900</pubDate></item>' +
'</channel></rss>';
const items = info.parseRss(xml, "test");
assert.equal(items.length, 2);
assert.equal(items[0].title, "大雨警報 避難情報を確認");
assert.equal(info.classify(items[0].title), "safety");
const ranked = info.rankItems(items, { now: Date.parse("2026-12-30T02:00:00Z") });
assert.equal(ranked[0].category, "safety");
assert.equal(info.shouldPresent(ranked[0], { intent: "conversation" }).show, false);
assert.equal(info.shouldPresent(ranked[0], { explicitRequest: true }).show, true);
assert.equal(info.shouldPresent({ title: "古い話題", category: "general", score: 0.9, ageHours: 100 }).show, false);
assert.deepEqual(Array.from(info.weatherAdvice({ daily: { precipitation_probability_max: [70], temperature_2m_max: [32], temperature_2m_min: [4] } })), [
 "降水確率が高めです。傘を持つと安心です。",
 "暑さが予想されます。水分補給と暑さ対策を。",
 "冷え込みが予想されます。暖かい服装を。"
]);
assert.equal(info.shouldRefresh(new Date(Date.now()-61*60000).toISOString()), true);
assert.equal(info.shouldRefresh(new Date().toISOString()), false);
console.log("NEMU LIVING INFORMATION CORE 1.0 tests passed");
