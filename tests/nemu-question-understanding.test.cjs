const test=require("node:test");
const assert=require("node:assert/strict");
const api=require("../nemu-question-understanding.js");
const fs=require("node:fs");
const path=require("node:path");
const html=fs.readFileSync(path.join(__dirname,"..","test346.html"),"utf8");

test("質問理解エンジンは異なる日本語質問形式から要求意図を抽出する",()=>{
 const results=api.selfTest();
 assert.ok(results.every(x=>x.ok),JSON.stringify(results));
});
test("質問理解は事実調査・比較・手順・意見を区別する",()=>{
 assert.equal(api.analyze("なぜ空は青いの？").requiresResearch,true);
 assert.equal(api.analyze("AとBの違いを説明して").comparison,true);
 assert.equal(api.analyze("どうすれば直せますか？").procedural,true);
 assert.equal(api.analyze("あなたはどう思う？").requiresResearch,false);
});
test("特定の人物・企業名を固定せず、任意の対象語を抽出する",()=>{
 assert.equal(api.analyze("友近 由紀子の生年月日は？").subject,"友近 由紀子");
 assert.equal(api.analyze("量子コンピューターについて詳しく説明してください").subject,"量子コンピューター");
 assert.equal(api.analyze("Pythonとは何ですか").subject,"Python");
});
test("NEMUの意図分類と検索計画が汎用質問理解エンジンを利用する",()=>{
 assert.match(html,/NEMU_QUESTION_UNDERSTANDING_1/);
 assert.match(html,/semanticUnderstanding\?\.requiresResearch/);
 assert.match(html,/semantic\?\.subject\|\|cleanResearchQuery/);
 assert.match(html,/genericResearchEligible&&semanticQuestion\?\.requiresResearch/);
 assert.match(html,/NEMU TEST · 3\.1082/);
});
