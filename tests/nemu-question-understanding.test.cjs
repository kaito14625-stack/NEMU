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

test("外部事実が必要な質問には未検証時の保留ポリシーを付与する",()=>{
 for(const q of ["誰が発明したの？","この制度の条件を教えて","How does a heat pump work?"]){
  const x=api.analyze(q);
  assert.equal(x.requiresResearch,true,q);
  assert.equal(x.mustAbstainIfUnverified,true,q);
  assert.equal(x.evidencePolicy,"external-evidence-required",q);
 }
});
test("依頼された文章変換や計算を事実検索と混同しない",()=>{
 for(const q of ["この文章を英語に翻訳して","次の文章を要約して","12×13を計算して"]){
  assert.equal(api.analyze(q).requiresResearch,false,q);
 }
});


test("列挙表現の件数を日本語の助数詞と動詞から抽出する",()=>{\n assert.equal(api.analyze("日本の観光地を挙げて").requestedItemCount,3);\n assert.equal(api.analyze("日本の観光地を5つ紹介して").requestedItemCount,5);\n assert.equal(api.analyze("歴史上の人物を三人紹介して").requestedItemCount,3);\n});\n\ntest("質問の要求形式に応じて回答形態を分類する",()=>{
 assert.equal(api.analyze("友近由紀子の生年月日は？").answerShape,"direct-fact");
 assert.equal(api.analyze("日本の観光地を5つ挙げて").answerShape,"list");
 assert.equal(api.analyze("AとBの違いを比較して").answerShape,"comparison");
 assert.equal(api.analyze("ベアリング交換の手順を教えて").answerShape,"steps");
 assert.equal(api.analyze("エレベーターの仕組みについて説明して").answerShape,"explanation");
 assert.match(html,/answerShapeInstruction/);
 assert.match(html,/全質問に同じ見出し構成を強制しない/);
});
