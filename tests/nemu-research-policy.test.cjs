const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "test346.html"), "utf8");

test("時事結果の回答資料は公開日時付きニュース検索に限定する", () => {
  const news = html.slice(html.indexOf("async function googleNewsResearchSearch"), html.indexOf("async function wikiSearch"));
  const research = html.slice(html.indexOf("async function researchUncached"), html.indexOf("function research(query)"));
  assert.match(news, /Date\.parse\(item\.publishedAt\|\|""\)/);
  assert.match(news, /age<=365\*86400000/);
  assert.match(research, /if\(liveNewsRequested\)/);
  assert.match(research, /if\(!liveNewsItems\.length\)/);
  assert.match(research, /informationType:"current-result"/);
  assert.match(research, /Wikipedia\/Wikidataの一般説明で検索失敗を埋め合わせない/);
});

test("時事検索に失敗した場合は百科事典や古いキャッシュで最新結果を補完しない", () => {
  const research = html.slice(html.indexOf("async function researchUncached"), html.indexOf("function research(query)"));
  const guard = research.indexOf("if(liveNewsRequested){");
  const failureGuard = research.indexOf("if(!liveNewsItems.length)", guard);
  const staleFallback = research.indexOf("researchStaleCacheFallback(cached)", guard);
  assert.ok(guard >= 0);
  assert.ok(failureGuard > guard);
  assert.ok(staleFallback < 0 || staleFallback > failureGuard);
});

test("人物の年齢などの属性質問は事実調査として分類する", () => {
  const classifier = html.slice(html.indexOf("function classifyIntent"), html.indexOf("function isCasualConversation"));
  assert.match(classifier, /const personFact=/);
  assert.match(classifier, /年齢\|生年月日\|誕生日/);
  assert.match(classifier, /isTimeSensitiveResultQuestion\(t\)\|\|personFact/);
});

test("調査が必要な質問を生活・デザイン会話ハンドラーが横取りしない", () => {
  const send = html.slice(html.indexOf("async function sendMessage"), html.indexOf("function stopVoiceSession"));
  assert.match(send, /lifeReply=\(decision\.research\|\|diagnosticReply/);
  assert.match(send, /!decision\.research&&!contextShare/);
});

test("調査と日常会話を別モードとして分類する", () => {
  const classifier = html.slice(html.indexOf("function classifyIntent"), html.indexOf("function isCasualConversation"));
  assert.match(classifier, /const factualQuestion=/);
  assert.match(classifier, /const mode=researchRequired\?"research":\(technical\?"specialist":"conversation"\)/);
  assert.match(classifier, /mode,research:researchRequired/);
});

test("調査不要の感想・雑談を事実調査へ過剰分類しないための境界を維持する", () => {
  const classifier = html.slice(html.indexOf("function classifyIntent"), html.indexOf("function isCasualConversation"));
  assert.match(classifier, /の代表曲/);
  assert.match(classifier, /の年齢/);
  assert.match(classifier, /const emotional=/);
  assert.match(classifier, /!emotional&&!contextShare/);
});
