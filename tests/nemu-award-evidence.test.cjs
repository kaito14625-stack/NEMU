const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const html = fs.readFileSync("test346.html", "utf8");
const start = html.indexOf("function buildAwardResultReply(");
const end = html.indexOf("\n/* 調査資料を取得できたのにLLMが回答を構成できない場合", start);
assert(start >= 0 && end > start, "award evidence parser must exist");
const source = html.slice(start, end);
const context = { URL };
vm.runInNewContext(source + "\nthis.buildAwardResultReply = buildAwardResultReply;", context);
const sources = [
 {title:"2026年新語・流行語大賞 年間大賞は「りくりゅう」",summary:"2026年12月1日、年間大賞には「りくりゅう」が選ばれた。",source:"https://news.example.jp/a",publishedAt:"2026-12-01"},
 {title:"2026年流行語大賞、年間大賞は「りくりゅう」",summary:"年間大賞は「りくりゅう」。",source:"https://media.example.com/b",publishedAt:"2026-12-01"}
];
const answer = context.buildAwardResultReply("2026年の流行語大賞は？", sources);
assert.match(answer, /年間大賞は「りくりゅう」です/);
assert.match(answer, /複数の異なる情報源で一致/);
assert.equal(context.buildAwardResultReply("今日は疲れた", sources), "");
assert.equal(context.buildAwardResultReply("2026年の流行語大賞は？", [sources[0]]), "");
assert.equal(context.buildAwardResultReply("2025年の流行語大賞は？", sources), "");
console.log("NEMU award evidence extraction tests passed");
