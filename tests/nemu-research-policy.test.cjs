const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const questionUnderstanding = require("../nemu-question-understanding.js");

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

test("「〜について教えてください」は一般情報の調査モードに分類する", () => {
  const classifier = html.slice(html.indexOf("function classifyIntent"), html.indexOf("function isCasualConversation"));
  assert.match(classifier, /について教えて/);
  const overviewStart=html.indexOf("function parseOverviewRequest(query){");
  const overviewEnd=html.indexOf("\nfunction parseQuestionFactRequest",overviewStart);
  assert.ok(overviewStart>=0&&overviewEnd>overviewStart);
  const vm=require("node:vm"),context={window:{NEMU_QUESTION_UNDERSTANDING_1:questionUnderstanding}};
  vm.runInNewContext(html.slice(overviewStart,overviewEnd)+";this.parse=parseOverviewRequest;",context);
  assert.deepEqual(JSON.parse(JSON.stringify(context.parse("フジテックについて教えてください"))),{subject:"フジテック",kind:"overview"});
  assert.ok(html.includes("googleGeneralResearchSearch(plan)"));
  assert.ok(html.includes("汎用的な概要回答ルール"));
  assert.ok(html.includes("function buildGeneralResearchQueryPlan(query)"));
  assert.ok(!html.includes("fujitec\\\\.co\\\\.jp"), "ranking must not privilege a specific company domain");
});

test("概要調査の対象・表現が変わっても同じ汎用検索計画を使う", () => {
  const start=html.indexOf("function cleanResearchQuery(value){");
  const end=html.indexOf("\n/* タイトルと質問",start);
  const parserStart=html.indexOf("function parseOverviewRequest(query){");
  const parserEnd=html.indexOf("\nfunction parseQuestionFactRequest",parserStart);
  assert.ok(start>=0&&end>start&&parserStart>=0&&parserEnd>parserStart);
  const vm=require("node:vm"),context={};
  vm.runInNewContext("const window={NEMU_QUESTION_UNDERSTANDING_1:{analyze:()=>null}};"+html.slice(start,end)+"\n"+html.slice(parserStart,parserEnd)+"\nthis.parse=parseOverviewRequest;this.plan=buildGeneralResearchQueryPlan;",context);
  const examples=[
    ["フジテックについて教えてください","フジテック"],
    ["量子コンピューターについて詳しく説明してください","量子コンピューター"],
    ["京都の概要を教えて","京都"],
    ["Pythonとは何ですか","Python"],
    ["友近由紀子について知りたい","友近由紀子"]
  ];
  for(const [query,subject] of examples){
    assert.equal(context.parse(query).subject,subject);
    const plan=context.plan(query);
    assert.equal(plan.subject,subject);
    assert.ok(plan.queries.length>=3);
  }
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

test("回答を裏付けられない検索資料を回答のように羅列せず保留する", () => {
  const extractStart=html.indexOf("function extractRelevantEvidencePassages(query,items,limit=10){");
  const extractEnd=html.indexOf("\nfunction parseQuestionFactRequest",extractStart);
  const start = html.indexOf("function formatResearchEvidenceFallback(query,items){");
  const end = html.indexOf("\n}\n\nasync function sendMessage()", start);
  assert.ok(extractStart>=0&&extractEnd>extractStart&&start>=0&&end>start);
  const vm = require("node:vm");
  const context = { URL,window:{NEMU_QUESTION_UNDERSTANDING_1:{analyze:()=>({subject:"2026年流行語大賞"})}},researchTitleScore:()=>0,normalizeText:value=>String(value||"").normalize("NFKC").toLowerCase().replace(/[\s　]/g,"") };
  vm.runInNewContext(html.slice(extractStart,extractEnd)+"\n"+html.slice(start,end+2)+";this.summarize=formatResearchEvidenceFallback;", context);
  const result = context.summarize("2026年の流行語大賞は？", [
    {title:"2026年新語・流行語大賞 候補発表",summary:"候補語の一覧を紹介します。",source:"https://news.example.jp/a"}
  ]);
  assert.equal(result, "関連資料は取得できましたが、質問に直接答える本文の記述を確認できませんでした。未確認の内容を推測で補わず、回答を保留します。");
});

test("一般調査の一次検索が弱い場合に対象語・属性を使った汎用再検索語を生成する",()=>{
 const start=html.indexOf("function buildAdaptiveResearchFallbackQueries(plan){");
 const end=html.indexOf("\nfunction parseQuestionFactRequest",start);
 assert.ok(start>=0&&end>start);
 const vm=require("node:vm"),context={normalizeText:value=>String(value||"").normalize("NFKC").toLowerCase().replace(/\\s+/g,""),cleanResearchQuery:value=>String(value||"").replace(/について|教えてください|[？?]/g,"").trim()};
 vm.runInNewContext(html.slice(start,end)+";this.build=buildAdaptiveResearchFallbackQueries;",context);
 const plan={subject:"量子コンピューター",attribute:"mechanism",queries:["量子コンピューター","量子コンピューター 公式情報"]};
 const result=context.build(plan);
 assert.match(html,/mechanism:\["原理","mechanism"\]/);
 assert.ok(result.length>=2);
 assert.ok(result.some(value=>value.includes('原理')));
 assert.ok(!result.includes("量子コンピューター 公式情報"));
 assert.equal(new Set(result).size,result.length);
 assert.ok(context.build({subject:"",queries:[]}).length===0);
});

test("同一発行元のサブドメインを独立した出典として重複計上しない",()=>{
 const start=html.indexOf("function researchPublisherIdentity(item){");
 const end=html.indexOf("\nfunction extractComparableResearchClaims",start);
 assert.ok(start>=0&&end>start);
 const vm=require("node:vm"),context={URL};
 vm.runInNewContext(html.slice(start,end)+";this.identity=researchPublisherIdentity;",context);
 assert.equal(context.identity({source:"https://news.example.com/a"}),"example.com");
 assert.equal(context.identity({source:"https://www.example.com/b"}),"example.com");
 assert.equal(context.identity({source:"https://docs.example.co.jp/c"}),"example.co.jp");
 assert.equal(context.identity({source:"https://www.agency.gov.uk/d"}),"agency.gov.uk");
 assert.equal(context.identity({source:"not a url"}),"");
});

test("一般調査の根拠充足度は検索件数ではなく独立出典と本文実質性で評価する",()=>{
 const start=html.indexOf("function researchPublisherIdentity(item){");
 const end=html.indexOf("\nfunction parseQuestionFactRequest",start);
 assert.ok(start>=0&&end>start);
 const vm=require("node:vm"),context={URL,researchTitleScore:()=>.8};
 vm.runInNewContext(html.slice(start,end)+";this.assess=assessResearchEvidenceCoverage;",context);
 const duplicate=context.assess([
  {title:"対象の説明",summary:"x".repeat(160),source:"https://example.com/a"},
  {title:"対象の詳細",summary:"y".repeat(160),source:"https://www.example.com/b"}
 ],"対象");
 assert.equal(duplicate.independentSourceCount,1);
 assert.equal(duplicate.level,"single-source");
 assert.equal(duplicate.sufficient,false);
 const independent=context.assess([
  {title:"対象の説明",summary:"x".repeat(160),source:"https://example.com/a"},
  {title:"対象の詳細",summary:"y".repeat(160),publisherSource:"https://agency.jp/b"}
 ],"対象");
 assert.equal(independent.independentSourceCount,2);
 assert.equal(independent.level,"corroborated");
 assert.equal(independent.sufficient,true);
 const reference=context.assess([
  {title:"対象の概要",summary:"z".repeat(200),source:"https://ja.wikipedia.org/wiki/Test",verification:"reference-only",informationType:"entity-overview"}
 ],"対象");
 assert.equal(reference.independentSourceCount,0);
 assert.equal(reference.referenceSourceCount,1);
 assert.equal(reference.level,"unverified-reference");
 const snippets=context.assess([
  {title:"検索結果の抜粋",summary:"x".repeat(240),source:"https://publisher.example/search",verification:"search-snippet-only",informationType:"search-result-snippet"}
 ],"対象");
 assert.equal(snippets.independentSourceCount,0,"search snippets must not count as full-text evidence");
 assert.equal(snippets.substantiveCount,0);
 assert.equal(snippets.sufficient,false);
 assert.match(html,/verification:hasFullPageText\?"single_source":"search-snippet-only"/);
 assert.match(html,/informationType:hasFullPageText\?"web-page-content":"search-result-snippet"/);
 assert.match(html,/検索結果の抜粋のみ・ページ本文未取得/);
 assert.match(html,/リンク先ページ本文は未取得のため、本文確認済みの根拠・独立した裏付けとして扱わない/);
 assert.match(html,/検索結果の抜粋のみ・本文未取得/);
});

test("人物属性質問は対象人物と要求項目だけを回答する", () => {
  const start = html.indexOf("function parseQuestionFactRequest(query){");
  const end = html.indexOf("\nfunction buildAwardResultReply", start);
  assert.ok(start >= 0 && end > start, "question-focused fact resolver must exist");
  const vm = require("node:vm");
  const context = { URL, Date };
  const birthStart=html.indexOf("function extractBirthDateFact(value){");
  const birthEnd=html.indexOf("\nasync function wikiSummary", birthStart);
  assert.ok(birthStart >= 0 && birthEnd > birthStart);
  const personNormalizeStart=html.indexOf("function normalizePersonName(");
  const personNormalizeEnd=html.indexOf("\n}",personNormalizeStart)+2;
  assert.ok(personNormalizeStart>=0&&personNormalizeEnd>personNormalizeStart,"person-name normalizer must exist");
  const script = [
    "function normalizeText(v){return String(v||'').normalize('NFKC').toLowerCase().replace(/[^a-z0-9\\u3040-\\u30ff\\u4e00-\\u9fff]/g,'');}",
    html.slice(personNormalizeStart,personNormalizeEnd),
    html.slice(birthStart, birthEnd),
    html.slice(start, end),
    "this.parse=parseQuestionFactRequest;this.answer=buildQuestionFocusedFactReply;"
  ].join("\n");
  vm.runInNewContext(script, context);
  assert.deepEqual(JSON.parse(JSON.stringify(context.parse("中島みゆきの生年月日は？"))), {subject:"中島みゆき",fact:"birthdate"});
  const directWikipedia = context.answer("中島みゆきの生年月日は？", [
    {title:"中島みゆき",summary:"中島 みゆき（なかじま みゆき、1952年2月23日 - ）は、日本のシンガーソングライター。",source:"https://ja.wikipedia.org/wiki/中島みゆき"}
  ]);
  assert.equal(directWikipedia, "中島みゆきの生年月日は1952年2月23日です。", "an exact person article should answer the requested fact directly");
  const spacedNameAnswer = context.answer("中島 みゆきさんの生年月日は？", [
    {title:"中島みゆき",summary:"中島みゆき（1952年2月23日生まれ）。",source:"https://ja.wikipedia.org/wiki/中島みゆき"}
  ]);
  assert.equal(spacedNameAnswer, "中島 みゆきの生年月日は1952年2月23日です。", "spacing and honorific variants should resolve to the same person");
  assert.deepEqual(JSON.parse(JSON.stringify(context.parse("友近 由紀子の生年月日は？"))), {subject:"友近 由紀子",fact:"birthdate"});
  const legalNameAliasAnswer=context.answer("友近 由紀子の生年月日は？", [
    {title:"友近",summary:"友近（ともちか）。本名は友近由紀子。1973年8月2日生まれ。",source:"https://ja.wikipedia.org/wiki/友近"}
  ]);
  assert.equal(legalNameAliasAnswer, "友近 由紀子の生年月日は1973年8月2日です。", "a legal-name alias explicitly stated in the exact canonical person article should resolve");
  const directStructured = context.answer("中島みゆきの生年月日は？", [
    {title:"中島みゆき",summary:"シンガーソングライター。生年月日：1952年2月23日",source:"https://www.wikidata.org/wiki/Q193595",verification:"structured-entity-exact-label",entityId:"Q193595"}
  ]);
  assert.equal(directStructured, "中島みゆきの生年月日は1952年2月23日です。", "an exact structured human entity should answer directly");
  const singleSource = context.answer("中島みゆきの生年月日は？", [
    {title:"中島みゆき",summary:"中島 みゆき（なかじま みゆき、1952年2月23日 - ）は、日本のシンガーソングライター。",source:"https://ja.wikipedia.org/wiki/中島みゆき"}
  ]);
  assert.equal(singleSource, "中島みゆきの生年月日は1952年2月23日です。", "an exact Wikipedia person article should answer directly");
  const wikiOnly = context.answer("中島みゆきの生年月日は？", [
    {title:"中島みゆき",summary:"中島 みゆき（なかじま みゆき、1952年2月23日 - ）は、日本のシンガーソングライター。",source:"https://ja.wikipedia.org/wiki/中島みゆき"},
    {title:"中島みゆき",summary:"中島みゆきの誕生日は1952年2月23日です。",source:"https://www.wikidata.org/wiki/Q193595"}
  ]);
  assert.equal(wikiOnly, "中島みゆきの生年月日は1952年2月23日です。", "an exact person article or structured entity can answer directly");
  const answer = context.answer("中島みゆきの生年月日は？", [
    {title:"中島みゆき",summary:"中島みゆきの生年月日は1952年2月23日です。",source:"https://t.pia.jp/artist/11011555/"},
    {title:"中島みゆき",summary:"中島みゆきは1952年2月23日生まれです。",source:"https://www.cinemacafe.net/person/12345/"}
  ]);
  assert.equal(answer, "中島みゆきの生年月日は1952年2月23日です。");
  assert.equal(context.answer("中島みゆきの生年月日は？", [
    {title:"みゆき (漫画)",summary:"『みゆき』は、あだち充による日本の漫画作品。",source:"https://ja.wikipedia.org/wiki/みゆき"}
  ]), "");
});

test("人物の生年月日・年齢質問で検索資料一覧を最終回答にしない", () => {
  assert.match(html, /人物の生年月日・年齢質問では、検証済みの直接回答か短い確認不能回答だけを返す/);
  assert.match(html, /現在取得できた資料では生年月日を確認できませんでした。未確認の情報を推測で回答しません。/);
});

test("調査で結論を抽出できた場合は資料一覧で上書きせず直接回答を保持する", () => {
  assert.match(html, /if\(decision\.research&&sources\.length&&!reply\)/);
  assert.match(html, /【最優先：ダイレクト回答】/);
  assert.match(html, /生年月日なら「YYYY年M月D日です。」/);
});

test("人物調査はWikidataの完全一致エンティティから構造化された生年月日を取得する", () => {
  const code = html.slice(html.indexOf("async function wikidataPersonFactSearch"), html.indexOf("function extractBirthDateFact"));
  assert.match(code, /aliases\.includes\(wanted\)/);
  assert.match(code, /requestedNameMatch/);
  assert.match(code, /claims\?\.P569/);
  assert.match(code, /structured-entity-exact-name/);
  const extract = html.slice(html.indexOf("function extractBirthDateFact"), html.indexOf("async function wikiSummary(title)"));
  assert.match(extract, /〈\[\^〉\]\+〉/);
});

test("人物名の別名・敬称・異なる質問表現に対応するパーサーと別名照合を備える", () => {
  const parser = html.slice(html.indexOf("function parseQuestionFactRequest"), html.indexOf("function buildQuestionFocusedFactReply"));
  const wikidata = html.slice(html.indexOf("async function wikidataPersonFactSearch"), html.indexOf("function extractBirthDateFact"));
  assert.match(parser, /いつ生まれ/);
  assert.match(parser, /教えて/);
  assert.match(parser, /(?:さん\|氏\|先生)/);
  assert.match(wikidata, /aliases\.includes\(wanted\)/);
  assert.match(wikidata, /requestedNameMatch:true/);
  assert.match(wikidata, /props:"label\\|description\\|aliases"/);
  assert.ok(html.includes('wikiSearchLanguage(name,"ja")'), "Wikipedia lookup should retry names without spaces");
  assert.ok(html.includes("normalizePersonName(item.snippet||"), "Wikipedia snippets should allow a clearly stated legal-name alias to resolve to its canonical person article");
});

test("全般的な質問形式を意図分類し、外部事実には証拠必須を適用する", () => {
  const queries = [
    "友近 由紀子の生年月日は？",
    "量子コンピューターについて詳しく説明してください",
    "京都の概要を教えて",
    "Pythonとは何ですか",
    "なぜ空は青いの？",
    "今日の大阪の天気は？",
    "日本の首都はどこですか",
    "この2つの製品の違いを教えて",
    "How does a heat pump work?"
  ];
  for (const query of queries) {
    const result = questionUnderstanding.analyze(query);
    assert.equal(result.requiresResearch, true, query);
    assert.equal(result.mustAbstainIfUnverified, true, query);
    assert.equal(result.evidencePolicy, "external-evidence-required", query);
  }
});
test("文章変換・計算・感想は外部事実検索へ誤分類しない", () => {
  for (const query of [
    "この文章を英語に翻訳して",
    "次の文章を短く要約して",
    "12×13を計算して",
    "あなたはどう思う？",
    "今日は疲れた"
  ]) assert.equal(questionUnderstanding.analyze(query).requiresResearch, false, query);
  assert.ok(questionUnderstanding.selfTest().every(x => x.ok));
});

test("質問属性抽出テストは出典のない断片を根拠として採用しない",()=>{ assert.ok(html.includes("該当する本文記述を抽出できていない")); });
test("質問属性に対応する本文証拠だけを出典付きで抽出し、見出しだけの一致を除外する",()=>{
 const start=html.indexOf("function extractRequestedAttributeEvidence");
 const end=html.indexOf("function parseQuestionFactRequest",start);
 assert.ok(start>=0&&end>start);
 const vm=require("node:vm"),context={window:{NEMU_QUESTION_UNDERSTANDING_1:{analyze:()=>({requestedAttribute:"price",subject:"製品A"})}},researchTitleScore:()=>.8,normalizeText:value=>String(value||"").toLowerCase(),researchPublisherIdentity:item=>new URL(item.source).hostname};
 vm.runInNewContext(html.slice(start,end)+";this.extract=extractRequestedAttributeEvidence;",context);
 const found=context.extract("製品Aの価格はいくら？",[
  {title:"製品A 価格と仕様",summary:"製品Aの価格は税込12,000円です。",source:"https://maker.example/product-a"},
  {title:"製品A 価格",summary:"製品Aの紹介ページです。",source:"https://other.example/product-a"},
  {title:"製品A 価格・関連製品",summary:"製品Bの価格は税込8,000円です。",source:"https://related.example/product-b"},
  {title:"製品A 価格",summary:"製品Aの価格は税込9,000円です。",source:"https://snippet.example/result",verification:"search-snippet-only",informationType:"search-result-snippet"}
 ]);
 assert.equal(found.length,1);
 assert.match(found[0].snippet,/12,000円/);
 assert.equal(found[0].source,"https://maker.example/product-a");
 assert.ok(!found.some(x=>x.source.includes("related.example")),"related subject must not be treated as the requested entity");
 assert.ok(!found.some(x=>x.source.includes("snippet.example")),"search snippets must not be direct attribute evidence");
});
test("人物の生年月日抽出は日本語・英語の公開プロフィール表記に対応する", () => {
  const start=html.indexOf("function extractBirthDateFact(value){");
  const end=html.indexOf("async function wikiSummary(title){",start);
  assert.ok(start>=0&&end>start);
  const vm=require("node:vm"),context={};
  vm.runInNewContext(html.slice(start,end)+";this.extract=extractBirthDateFact;",context);
  assert.equal(context.extract("生年月日：1980年4月12日"),"1980年4月12日");
  assert.equal(context.extract("She was born March 17, 1955 in Tokyo."),"1955年3月17日");
  assert.equal(context.extract("born 1980-04-12"),"1980年4月12日");
  assert.equal(context.extract("born February 31, 1980"),"");
});
test("人物検索は日本語・英語のWikidata索引と別名を統合し、同名誤認を避ける", () => {
  const code=html.slice(html.indexOf("async function wikidataPersonFactSearch"),html.indexOf("function extractBirthDateFact"));
  assert.match(code,/for\(const language of \["ja","en"\]\)/);
  assert.match(code,/Object\.values\(entity\.aliases\|\|\{\}\)/);
  assert.match(code,/labels\.includes\(wanted\)\|\|aliases\.includes\(wanted\)\|\|searchAliases\.includes\(wanted\)/);
  assert.match(code,/dates\.length!==1/);
  assert.match(code,/isHuman/);
});

test("英語Wikipediaで同名完全一致した人物記事も生年月日の抽出対象に含める", () => {
  const start=html.indexOf("function buildQuestionFocusedFactReply(query,items){");
  const end=html.indexOf("/* 質問の要求",start);
  const code=html.slice(start,end);
  assert.ok(code.includes('host==="ja.wikipedia.org"||host==="en.wikipedia.org"'));
  assert.ok(code.includes('const exactTitle=normalizeText(item.title||"")===subject'));
});

test("生年月日以外の質問属性も汎用分類する", () => {
  const cases = [
    ["友近の出身地は？", "origin"],
    ["この製品の価格はいくら？", "price"],
    ["巻上機の定格仕様を教えて", "specification"],
    ["軸受の疲労寿命の計算方法は？", "method"],
    ["量子コンピューターの仕組みを説明して", "mechanism"],
    ["この法律の施行日はいつ？", "release-date"],
    ["会社の沿革を教えて", "history"],
    ["営業時間は何時まで？", "hours"],
    ["二つの方式の違いは？", "comparison"]
  ];
  for (const [query, attribute] of cases) {
    assert.equal(questionUnderstanding.analyze(query).requestedAttribute, attribute, query);
  }
  assert.equal(questionUnderstanding.version, "1.2.0");
});

test("質問属性に応じて汎用検索計画の検索語を切り替える", () => {
  const strategyStart=html.indexOf("function researchSourceSearchStrategy(attribute){");
  const start=html.indexOf("function buildGeneralResearchQueryPlan(query){");
  const end=html.indexOf("\nfunction parseQuestionFactRequest",start);
  assert.ok(strategyStart>=0&&start>strategyStart&&end>start);
  const vm=require("node:vm"),context={window:{NEMU_QUESTION_UNDERSTANDING_1:questionUnderstanding},parseOverviewRequest:()=>null,cleanResearchQuery:q=>q.replace(/[？?]/g,"").trim()};
  vm.runInNewContext(html.slice(strategyStart,start)+html.slice(start,end)+";this.plan=buildGeneralResearchQueryPlan;",context);
  const cases=[
    ["巻上機の定格仕様を教えて","specification","定格"],
    ["この製品の価格はいくら？","price","価格"],
    ["この法律の施行日はいつ？","release-date","施行日"],
    ["軸受の寿命について教えて","duration","耐用年数"],
    ["この施設の所在地は？","location","所在地"]
  ];
  for(const [query,attribute,hint] of cases){
    const plan=context.plan(query);
    assert.equal(plan.attribute,attribute,query);
    assert.ok(plan.queries.some(q=>q.includes(hint)),query);
  }
});

test("複合質問では求める行為を対象の属性より優先する", () => {
  assert.equal(questionUnderstanding.analyze("軸受の疲労寿命の計算方法は？").requestedAttribute,"method");
  assert.equal(questionUnderstanding.analyze("軸受の疲労寿命は？").requestedAttribute,"duration");
  assert.equal(questionUnderstanding.analyze("この法律の施行日はいつ？").requestedAttribute,"release-date");
});

test("一般調査の資料順位は関連性に加えて出典種別と公開時期を補助評価する", () => {
  const start=html.indexOf("function researchSourceAuthority(item){");
  const end=html.indexOf("function buildGeneralResearchQueryPlan(query){",start);
  assert.ok(start>=0&&end>start);
  const vm=require("node:vm"),context={URL,Date};
  vm.runInNewContext(html.slice(start,end)+";this.quality=researchSourceQualityScore;this.fresh=researchFreshnessScore;",context);
  assert.ok(context.quality({source:"https://www.mhlw.go.jp/example"})>context.quality({source:"https://random-blog.example/article"}));
  assert.ok(context.quality({source:"https://news.google.com/rss/item",publisherSource:"https://www.iso.org/example"})>0);
  assert.ok(context.quality({source:"https://ja.wikipedia.org/wiki/example"})>=0);
  assert.ok(context.fresh({publishedAt:new Date().toISOString()})>context.fresh({publishedAt:"2020-01-01T00:00:00Z"}));
  assert.equal(context.quality({source:"not-a-url"}),0);
});

test("複数資料の日付・数量の食い違いを検出するが正誤は断定しない",()=>{
 const start=html.indexOf("function researchPublisherIdentity(item){");
 const end=html.indexOf("function researchFreshnessScore",start);
 assert.ok(start>=0&&end>start);
 const vm=require("node:vm"),context={URL,Date,normalizeText:value=>String(value||"").toLowerCase()};
 vm.runInNewContext(html.slice(start,end)+";this.analyze=analyzeResearchEvidenceAgreement;",context);
 const result=context.analyze([
  {title:"新型装置の発売日と仕様",summary:"発売日は2026年4月3日。最大出力は120 kW。",source:"https://a.example.jp/info"},
  {title:"新型装置の発売日と仕様",summary:"発売日は2026年5月3日。最大出力は150 kW。",source:"https://b.example.com/info"}
 ]);
 assert.equal(result.hasConflict,true);
 assert.ok(result.conflicts.some(item=>item.type==="date"));
 assert.ok(result.conflicts.some(item=>item.type==="quantity"));
 assert.equal(result.independentSources,2);
 const unrelated=context.analyze([
  {title:"研究装置の公開情報",summary:"発表日は2026年4月3日。利用者は120人。",source:"https://c.example.jp/info"},
  {title:"研究装置の公開情報",summary:"発表日は2026年4月3日。参加者は150人。",source:"https://d.example.com/info"}
 ]);
 assert.equal(unrelated.hasConflict,false);
});


test("旅行計画は天気キーワードに横取りされず、外部情報を使う調査経路へ送る", () => {
  const classifier = html.slice(html.indexOf("function classifyIntent"), html.indexOf("function isCasualConversation"));
  assert.match(html, /function isTravelPlanningRequest/);
  assert.match(html, /if\(isTravelPlanningRequest\(text\)\)return false/);
  assert.match(classifier, /const travelPlanning=isTravelPlanningRequest\(t\)/);
  const start=html.indexOf("function isTravelPlanningRequest");
  const end=html.indexOf("function isExplicitNewsRequest",start);
  const vm=require("node:vm"),context={};
  vm.runInNewContext(html.slice(start,end)+";this.travel=isTravelPlanningRequest;this.weather=isWeatherRequest;this.life=isLifeCommandRequest;",context);
  assert.equal(context.travel("京都へ2泊3日で旅行プランを作って"),true);
  assert.equal(context.life("京都へ2泊3日で旅行プランを作って、雨の日の候補も入れて"),false);
  assert.equal(context.weather("明日の大阪の天気は？"),true);
  assert.equal(context.life("明日の大阪の天気は？"),true);
  assert.equal(context.weather("京都旅行で雨の日に行ける場所を提案して"),false);
});


test("日付語を含む日常会話を外部検索へ誤分類せず、変動情報は検索する", () => {
  for (const query of ["今日どうだった？","今日何してた？","今何してる？","最近どう？","今日の予定を一緒に考えて"]) {
    assert.equal(questionUnderstanding.analyze(query).requiresResearch, false, query);
  }
  for (const query of ["今日の大阪の天気は？","今日のニュースを教えて","今年の流行語大賞は？","今の株価は？"]) {
    assert.equal(questionUnderstanding.analyze(query).requiresResearch, true, query);
  }
  assert.equal(questionUnderstanding.version,"1.2.0");
});

test("調査対象は意味解析フラグの取りこぼしに左右されず一般検索へ送る",()=>{
  assert.match(html,/if\(overviewRequest\|\|genericResearchEligible\)\{/);
  assert.doesNotMatch(html,/genericResearchEligible&&semanticQuestion\?\.requiresResearch/);
});

test("日常会話の例外処理は検索失敗メッセージを使わない",()=>{
  assert.match(html,/let requiresExternalResearch=false[\s\S]{0,700}requiresExternalResearch=classifyIntent\(text\)\.research/);
  assert.match(html,/!requiresExternalResearch[\s\S]{0,100}localReply\(text\)/);
  assert.match(html,/if\(lastLifeCommandSources\.length\)sources=lastLifeCommandSources/);
});

test("天気・ニュースの回答に取得元を添付する",()=>{
  const life=html.slice(html.indexOf("async function handleLifeCommand"),html.indexOf("function renderWeather"));
  assert.match(life,/lastLifeCommandSources=\[\{title:"Open-Meteo/);
  assert.match(life,/lastLifeCommandSources=\(Array\.isArray\(result\.items\)/);
});


test("天気の自然な言い回しも生活情報へ振り分ける",()=>{
 const start=html.indexOf("function isTravelPlanningRequest");
 const end=html.indexOf("function isExplicitNewsRequest",start);
 const vm=require("node:vm"),context={isExplicitNewsRequest:()=>false};
 vm.runInNewContext(html.slice(start,end)+";this.weather=isWeatherRequest;this.life=isLifeCommandRequest;",context);
 assert.equal(context.life("明日雨降る？"),true);
 assert.equal(context.life("週末は雪かな？"),true);
 assert.equal(context.life("雨の日は好き？"),false);
 assert.equal(context.life("京都旅行で雨の日に行ける場所を提案して"),false);
});

test("根拠抽出は質問の依頼定型句を除き、対象・属性に関連する本文を優先する", () => {
  const start = html.indexOf("function extractRelevantEvidencePassages(query,items,limit=10){");
  const end = html.indexOf("\nfunction parseQuestionFactRequest", start);
  assert.ok(start >= 0 && end > start);
  const vm = require("node:vm");
  const context = {
    window: { NEMU_QUESTION_UNDERSTANDING_1: { analyze: () => ({ subject: "量子コンピューター" }) } },
    researchTitleScore: () => 0,
    normalizeText: value => String(value || "").normalize("NFKC").toLowerCase().replace(/[\\s　]/g, "")
  };
  vm.runInNewContext(html.slice(start, end) + ";this.extract=extractRelevantEvidencePassages;", context);
  const results = context.extract("量子コンピューターについて詳しく教えてください", [
    { title: "量子コンピューターの原理", source: "https://example.jp/quantum", summary: "量子コンピューターは量子ビットを利用し、重ね合わせや量子もつれなどの性質を計算に活用する。これは従来型計算機とは異なる計算方式である。" },
    { title: "一般的な案内", source: "https://example.jp/general", summary: "詳しく教えてくださいという依頼に対して、一般的な案内を説明します。問い合わせ先はこちらです。" }
  ]);
  assert.ok(results.length > 0);
  assert.match(results[0].snippet, /量子ビット/);
  assert.equal(results[0].subjectHit, true);
});

test("生成失敗時の根拠提示は意味ベースで関連箇所を抽出し、無関係資料を回答扱いしない", () => {
  const extractStart=html.indexOf("function extractRelevantEvidencePassages(query,items,limit=10){");
  const extractEnd=html.indexOf("\nfunction parseQuestionFactRequest",extractStart);
  const fallbackStart=html.indexOf("function formatResearchEvidenceFallback(query,items){");
  const fallbackEnd=html.indexOf("\n}\n\nasync function sendMessage()",fallbackStart);
  assert.ok(extractStart>=0&&extractEnd>extractStart&&fallbackStart>=0&&fallbackEnd>fallbackStart);
  const vm=require("node:vm");
  const context={
    window:{NEMU_QUESTION_UNDERSTANDING_1:{analyze:()=>({subject:"量子コンピューター"})}},
    researchTitleScore:()=>0,
    normalizeText:value=>String(value||"").normalize("NFKC").toLowerCase().replace(/[\s　]/g,"")
  };
  vm.runInNewContext(
    html.slice(extractStart,extractEnd)+"\n"+
    html.slice(fallbackStart,fallbackEnd+2)+
    ";this.fallback=formatResearchEvidenceFallback;",
    context
  );
  const relevant=context.fallback("量子コンピューターについて詳しく教えてください",[
    {title:"量子コンピューターの原理",source:"https://example.jp/quantum",sourceName:"技術資料",summary:"量子コンピューターは量子ビットを利用し、重ね合わせや量子もつれなどの性質を計算に活用する。これは従来型計算機とは異なる計算方式である。"}
  ]);
  assert.match(relevant,/量子ビット/);
  assert.match(relevant,/\n出典：/);
  assert.doesNotMatch(relevant,/\\\\n/);
  const unrelated=context.fallback("量子コンピューターの価格はいくら？",[
    {title:"一般的な問い合わせ案内",source:"https://example.jp/help",summary:"詳しく教えてくださいという依頼に対して、一般的な案内を説明します。問い合わせ先はこちらです。"}
  ]);
  assert.match(unrelated,/回答を保留します/);
  assert.doesNotMatch(unrelated,/一般的な問い合わせ案内/);
});

test("根拠文の順位付けは質問の要求属性も反映する",()=>{
 const start=html.indexOf("function extractRelevantEvidencePassages(query,items,limit=10){");
 const end=html.indexOf("\nfunction parseQuestionFactRequest",start);
 assert.ok(start>=0&&end>start);
 const vm=require("node:vm");
 const context={
  window:{NEMU_QUESTION_UNDERSTANDING_1:{analyze:()=>({subject:"エレベーター",requestedAttribute:"mechanism"})}},
  researchTitleScore:()=>0,
  normalizeText:value=>String(value||"").normalize("NFKC").toLowerCase().replace(/[\s　]/g,"")
 };
 vm.runInNewContext(html.slice(start,end)+";this.extract=extractRelevantEvidencePassages;",context);
 const rows=context.extract("エレベーターの仕組みを教えてください",[
  {title:"エレベーターの概要",source:"https://example.jp/a",summary:"エレベーターは建物内で人や荷物を運ぶための設備です。一般的に多くの建物で利用されています。"},
  {title:"エレベーターの動作原理",source:"https://example.jp/b",summary:"エレベーターは巻上機がロープを介してかごを昇降させる仕組みです。制御装置が速度や停止位置を管理し、安全装置が異常を検知します。"}
 ],10);
 assert.ok(rows.length>=1);
 assert.match(rows[0].snippet,/巻上機|仕組み|制御装置/);
});


test("複数サイトに転載された同一根拠文は重複表示せず出典数を保持する",()=>{
 const start=html.indexOf("function extractRelevantEvidencePassages(query,items,limit=10){");
 const end=html.indexOf("\nfunction parseQuestionFactRequest",start);
 assert.ok(start>=0&&end>start);
 const vm=require("node:vm"),context={window:{NEMU_QUESTION_UNDERSTANDING_1:{analyze:()=>({subject:"量子コンピューター"})}},researchTitleScore:()=>0,normalizeText:value=>String(value||"").normalize("NFKC").toLowerCase().replace(/[\\s　]/g,"")};
 vm.runInNewContext(html.slice(start,end)+";this.extract=extractRelevantEvidencePassages;",context);
 const sentence="量子コンピューターは量子ビットを利用して重ね合わせの性質を計算に活用する技術です。";
 const rows=context.extract("量子コンピューターの仕組みを教えて",[
  {title:"量子計算の仕組み",source:"https://a.example.jp/a",sourceName:"資料A",summary:sentence},
  {title:"量子計算の仕組み",source:"https://b.example.org/b",sourceName:"資料B",summary:sentence}
 ]);
 assert.equal(rows.length,1);
 assert.equal(rows[0].corroborationCount,2);
 assert.equal(rows[0].corroboratingSources.length,2);
});

test("同一発行元の複数URLは独立した裏付けとして数えない",()=>{
 const start=html.indexOf("function extractRelevantEvidencePassages(query,items,limit=10){");
 const end=html.indexOf("\nfunction parseQuestionFactRequest",start);
 assert.ok(start>=0&&end>start);
 const vm=require("node:vm"),context={window:{NEMU_QUESTION_UNDERSTANDING_1:{analyze:()=>({subject:"量子コンピューター"})}},researchTitleScore:()=>0,normalizeText:value=>String(value||"").normalize("NFKC").toLowerCase().replace(/[\\s　]/g,"")};
 vm.runInNewContext(html.slice(start,end)+";this.extract=extractRelevantEvidencePassages;",context);
 const sentence="量子コンピューターは量子ビットを利用して重ね合わせの性質を計算に活用する技術です。";
 const rows=context.extract("量子コンピューターの仕組みを教えて",[
  {title:"資料1",source:"https://publisher.example.jp/a",sourceName:"同一出版社",summary:sentence},
  {title:"資料2",source:"https://publisher.example.jp/mirror/b",sourceName:"同一出版社",summary:sentence}
 ]);
 assert.equal(rows.length,1);
 assert.equal(rows[0].sourceUrlCount,2);
 assert.equal(rows[0].independentPublisherCount,1);
 assert.equal(rows[0].corroborationCount,1);
});

test("短い日本語の事実文も根拠候補から脱落させない",()=>{
 const start=html.indexOf("function extractRelevantEvidencePassages(query,items,limit=10){");
 const end=html.indexOf("\nfunction parseQuestionFactRequest",start);
 assert.ok(start>=0&&end>start);
 const vm=require("node:vm"),context={window:{NEMU_QUESTION_UNDERSTANDING_1:{analyze:()=>({subject:"製品A",requestedAttribute:"price"})}},researchTitleScore:()=>0,normalizeText:value=>String(value||"").normalize("NFKC").toLowerCase().replace(/[\\s　]/g,"")};
 vm.runInNewContext(html.slice(start,end)+";this.extract=extractRelevantEvidencePassages;",context);
 const rows=context.extract("製品Aの価格はいくら？",[{title:"製品A 公式仕様",source:"https://maker.example/spec",sourceName:"メーカー",summary:"価格は1,200円です。"}]);
 assert.ok(rows.some(x=>x.snippet==="価格は1,200円です。"),"短い価格記述が抽出されること");
});
 
test("隣接文に分かれた属性と数値を一つの根拠として結合する",()=>{
 const start=html.indexOf("function extractRelevantEvidencePassages(query,items,limit=10){");
 const end=html.indexOf("\nfunction parseQuestionFactRequest",start);
 assert.ok(start>=0&&end>start);
 const vm=require("node:vm"),context={window:{NEMU_QUESTION_UNDERSTANDING_1:{analyze:()=>({subject:"製品A",requestedAttribute:"price"})}},researchTitleScore:()=>0,normalizeText:value=>String(value||"").normalize("NFKC").toLowerCase().replace(/[\\s　]/g,"")};
 vm.runInNewContext(html.slice(start,end)+";this.extract=extractRelevantEvidencePassages;",context);
 const rows=context.extract("製品Aの価格はいくら？",[{title:"製品A 公式仕様",source:"https://maker.example/spec",sourceName:"メーカー",summary:"製品Aの価格は次の通りです。1,200円です。"}]);
 assert.ok(rows.some(x=>x.snippet.includes("価格は次の通りです。")&&x.snippet.includes("1,200円です。")),"属性と数値を含む隣接文が結合されること");
});

test("検索資料の鮮度評価は情報種別に応じて時間軸を変える",()=>{
 const start=html.indexOf("function researchFreshnessScore(item,now=Date.now()){");
 const end=html.indexOf("\nfunction buildGeneralResearchQueryPlan",start);
 assert.ok(start>=0&&end>start);
 const vm=require("node:vm"),context={};
 vm.runInNewContext(html.slice(start,end)+";this.score=researchFreshnessScore;",context);
 const now=Date.parse("2027-01-01T00:00:00Z");
 const recentNews=context.score({publishedAt:"2026-12-20T00:00:00Z",informationType:"news-search-result"},now);
 const oldNews=context.score({publishedAt:"2026-09-01T00:00:00Z",informationType:"news-search-result"},now);
 const oldScholarly=context.score({publishedAt:"2024-01-01T00:00:00Z",informationType:"scholarly-abstract"},now);
 assert.ok(recentNews>oldNews);
 assert.ok(oldScholarly>oldNews);
 assert.equal(context.score({informationType:"general-web-search"},now),0);
});

test("資料間の矛盾照合はタイトル類似度より質問対象の本文一致を優先する",()=>{
 const start=html.indexOf("function researchPublisherIdentity(item){");
 const end=html.indexOf("\nfunction researchFreshnessScore",start);
 assert.ok(start>=0&&end>start);
 const vm=require("node:vm"),context={URL,normalizeText:value=>String(value||"").normalize("NFKC").toLowerCase(),window:{NEMU_QUESTION_UNDERSTANDING_1:{analyze:()=>({subject:"製品A"})}}};
 vm.runInNewContext(html.slice(start,end)+";this.compare=analyzeResearchEvidenceAgreement;",context);
 const relevant=context.compare([{title:"メーカー仕様書",source:"https://maker-one.example/a",summary:"製品Aの定格速度は1.0 m/sです。"},{title:"技術データシート",source:"https://maker-two.example/b",summary:"製品Aの定格速度は1.5 m/sです。"}],"製品Aの定格速度は？");
 assert.equal(relevant.hasConflict,true,"タイトルが異なっても同じ対象の本文なら矛盾を検出すること");
 const unrelated=context.compare([{title:"製品A 仕様",source:"https://maker-one.example/a",summary:"製品Aの定格速度は1.0 m/sです。"},{title:"製品A 仕様",source:"https://maker-two.example/b",summary:"製品Bの定格速度は1.5 m/sです。"}],"製品Aの定格速度は？");
 assert.equal(unrelated.hasConflict,false,"タイトルが似ていても本文の対象が違えば矛盾扱いしないこと");
});

test("情報源の権威区分は公式・規格・学術・参考資料を区別する",()=>{
 const start=html.indexOf("function researchSourceAuthority(item){");
 const end=html.indexOf("\n\n/* 同じ論点を扱う資料間",start);
 assert.ok(start>=0&&end>start);
 const vm=require("node:vm"),context={URL};
 vm.runInNewContext(html.slice(start,end)+";this.authority=researchSourceAuthority;",context);
 assert.equal(context.authority({source:"https://www.meti.go.jp/policy/a",informationType:"general-web-search"}).tier,"official");
 assert.equal(context.authority({source:"https://www.iso.org/standard/1.html",informationType:"standard"}).tier,"standards");
 assert.equal(context.authority({source:"https://www.example.ac.jp/paper",informationType:"scholarly-abstract"}).tier,"academic");
 assert.equal(context.authority({source:"https://ja.wikipedia.org/wiki/Test",verification:"reference-only"}).tier,"reference");
 assert.equal(context.authority({source:"https://unknown.example/article",informationType:"general-web-search"}).tier,"unclassified");
});

test("質問属性に応じて一次資料・独立照合資料・参考資料の検索語を切り替える",()=>{
 const start=html.indexOf("function researchSourceSearchStrategy(attribute){");
 const end=html.indexOf("function buildGeneralResearchQueryPlan(query){",start);
 assert.ok(start>=0&&end>start);
 const vm=require("node:vm"),context={};
 vm.runInNewContext(html.slice(start,end)+";this.strategy=researchSourceSearchStrategy;",context);
 const standard=context.strategy("standard");
 assert.match(standard.primary,/規格発行機関|法令/);
 assert.match(standard.corroboration,/政府|公的機関/);
 const person=context.strategy("birthdate");
 assert.match(person.primary,/公式プロフィール/);
 assert.match(person.reference,/百科事典/);
 const unknown=context.strategy("unmapped");
 assert.ok(unknown.primary&&unknown.corroboration&&unknown.reference);
});


test("質問属性に一致した直接根拠候補を回答生成と最終監査の両方へ渡す",()=>{
 const systemStart=html.indexOf("const system=(casual?casualSystem:factualSystem)");
 const systemEnd=html.indexOf("const messages=[",systemStart);
 assert.ok(systemStart>=0&&systemEnd>systemStart);
 const system=html.slice(systemStart,systemEnd);
 assert.match(system,/requestedEvidenceContext/);
 const auditStart=html.indexOf("const auditInput=");
 const auditEnd=html.indexOf(";",auditStart);
 assert.ok(auditStart>=0&&auditEnd>auditStart);
 assert.match(html.slice(auditStart,auditEnd),/requestedEvidenceContext/);
});


test("最終監査に失敗した調査回答は未検証ドラフトへ戻さず保留する",()=>{
 const start=html.indexOf("const auditSystem=");
 const end=html.indexOf("}catch(e){",start);
 assert.ok(start>=0&&end>start);
 const audit=html.slice(start,end);
 assert.match(audit,/各事実主張を提示資料の本文と一つずつ照合/);
 assert.match(audit,/検索抜粋だけの一致を本文根拠に格上げしてはいけません/);
 assert.match(audit,/return null;/);
 assert.doesNotMatch(audit,/return assessResponseQuality\(text,clean\)\.ok\?clean:null/);
});

test("矛盾照合は単位換算後の同値を同じ値として扱う",()=>{
 const start=html.indexOf("function extractComparableResearchClaims(item){");
 const end=html.indexOf("\nfunction analyzeResearchEvidenceAgreement",start);
 assert.ok(start>=0&&end>start);
 const vm=require("node:vm"),context={Date};
 vm.runInNewContext(html.slice(start,end)+";this.extract=extractComparableResearchClaims;",context);
 const a=context.extract({summary:"製品Aの定格速度は1.0 m/sです。"});
 const b=context.extract({summary:"製品Aの定格速度は3.6 km/hです。"});
 assert.equal(a[0].value,b[0].value,"単位が異なっても同じ物理量なら一致すること");
});

test("矛盾照合は異なる属性の数値を誤って比較しない",()=>{
 const start=html.indexOf("function researchPublisherIdentity(item){");
 const end=html.indexOf("\nfunction researchFreshnessScore",start);
 assert.ok(start>=0&&end>start);
 const vm=require("node:vm"),context={Date,URL,normalizeText:value=>String(value||"").normalize("NFKC").toLowerCase(),window:{NEMU_QUESTION_UNDERSTANDING_1:{analyze:()=>({subject:"製品A"})}}};
 vm.runInNewContext(html.slice(start,end)+";this.compare=analyzeResearchEvidenceAgreement;",context);
 const result=context.compare([
  {title:"仕様A",source:"https://one.example/a",summary:"製品Aの価格は1,000円です。定格速度は1.0 m/sです。"},
  {title:"仕様B",source:"https://two.example/b",summary:"製品Aの価格は1,000円です。定格速度は1.5 m/sです。重量は50 kgです。"}
 ],"製品Aの定格速度は？");
 assert.equal(result.hasConflict,true);
 assert.equal(result.conflicts.some(x=>x.attribute==="速度|速度"),true);
 assert.equal(result.conflicts.some(x=>x.attribute==="価格|金額"),false);
});

test("英語の質問対象名は空白を正規化して資料本文と照合する",()=>{
 const start=html.indexOf("function researchPublisherIdentity(item){");
 const end=html.indexOf("\nfunction researchFreshnessScore",start);
 assert.ok(start>=0&&end>start);
 const vm=require("node:vm"),context={Date,URL,normalizeText:value=>String(value||"").normalize("NFKC").toLowerCase(),window:{NEMU_QUESTION_UNDERSTANDING_1:{analyze:()=>({subject:"Open AI"})}}};
 vm.runInNewContext(html.slice(start,end)+";this.compare=analyzeResearchEvidenceAgreement;",context);
 const result=context.compare([
  {title:"A",source:"https://one.example/a",summary:"OpenAIの速度は1.0 m/sです。"},
  {title:"B",source:"https://two.example/b",summary:"Open AIの速度は1.5 m/sです。"}
 ],"Open AI speed?");
 assert.equal(result.hasConflict,true);
});

test("複数文に分散した対象・属性・数値を一つの根拠単位として抽出する",()=>{
 const start=html.indexOf("function extractRelevantEvidencePassages(query,items,limit=10){");
 const end=html.indexOf("\nfunction parseQuestionFactRequest",start);
 assert.ok(start>=0&&end>start);
 const vm=require("node:vm"),context={window:{NEMU_QUESTION_UNDERSTANDING_1:{analyze:()=>({subject:"製品A",requestedAttribute:"price"})}},normalizeText:value=>String(value||"").normalize("NFKC").toLowerCase(),researchTitleScore:()=>0,URL};
 vm.runInNewContext(html.slice(start,end)+";this.extract=extractRelevantEvidencePassages;",context);
 const result=context.extract("製品Aの価格はいくら？",[
  {title:"製品Aの仕様",source:"https://example.com/a",sourceName:"Example",summary:"製品Aの価格について説明します。標準モデルは税込1,200円です。"}
 ],8);
 assert.ok(result.some(x=>x.snippet.includes("税込1,200円")&&x.snippet.includes("価格")),"前文の属性と後続文の価格を結合して抽出する");
});

test("三文にまたがる主語・属性・値の連鎖を保持する",()=>{
 const start=html.indexOf("function extractRelevantEvidencePassages(query,items,limit=10){");
 const end=html.indexOf("\nfunction parseQuestionFactRequest",start);
 const vm=require("node:vm"),context={window:{NEMU_QUESTION_UNDERSTANDING_1:{analyze:()=>({subject:"製品A",requestedAttribute:"price"})}},normalizeText:value=>String(value||"").normalize("NFKC").toLowerCase(),researchTitleScore:()=>0,URL};
 vm.runInNewContext(html.slice(start,end)+";this.extract=extractRelevantEvidencePassages;",context);
 const result=context.extract("製品Aの価格はいくら？",[
  {title:"製品A概要",source:"https://example.com/a",sourceName:"Example",summary:"製品Aを紹介します。価格体系は標準モデルに適用されます。税込1,200円で販売されています。"}
 ],8);
 assert.ok(result.some(x=>x.snippet.includes("製品A")&&x.snippet.includes("標準モデル")&&x.snippet.includes("1,200円")),"三文に分散した証拠を保持する");
});

test("属性別の直接根拠抽出は複数文に分散した対象・属性・値を結合する",()=>{
 const start=html.indexOf("function extractRequestedAttributeEvidence(query,items,attributeOverride){");
 const end=html.indexOf("\nfunction parseQuestionFactRequest",start);
 assert.ok(start>=0&&end>start);
 const vm=require("node:vm"),context={
  window:{NEMU_QUESTION_UNDERSTANDING_1:{analyze:()=>({subject:"製品A",requestedAttribute:"price"})}},
  normalizeText:value=>String(value||"").normalize("NFKC").toLowerCase(),
  normalizeTextForTest:value=>String(value||"").normalize("NFKC").toLowerCase(),
  researchPublisherIdentity:()=> "example.com",
  researchTitleScore:()=>0,
  URL
 };
 const helpers=html.slice(html.indexOf("function extractRelevantEvidencePassages(query,items,limit=10){"),html.indexOf("\nfunction parseQuestionFactRequest"));
 vm.runInNewContext(helpers+"\n"+html.slice(start,end)+";this.extract=extractRequestedAttributeEvidence;",context);
 const result=context.extract("製品Aの価格はいくら？",[
  {title:"製品A仕様",source:"https://example.com/a",sourceName:"Example",summary:"製品Aを紹介します。価格体系は標準モデルに適用されます。税込1,200円で販売されています。"}
 ]);
 assert.ok(result.some(x=>x.snippet.includes("価格")&&x.snippet.includes("1,200円")),"属性と価格が別文にある場合も直接根拠候補を抽出する");
});

test("属性別の直接根拠抽出は対象が別文にある場合も対象一致を維持する",()=>{
 const start=html.indexOf("function extractRequestedAttributeEvidence(query,items,attributeOverride){");
 const end=html.indexOf("\nfunction parseQuestionFactRequest",start);
 const vm=require("node:vm"),context={
  window:{NEMU_QUESTION_UNDERSTANDING_1:{analyze:()=>({subject:"製品A",requestedAttribute:"price"})}},
  normalizeText:value=>String(value||"").normalize("NFKC").toLowerCase(),
  researchPublisherIdentity:()=> "example.com",researchTitleScore:()=>0,URL
 };
 const helpers=html.slice(html.indexOf("function extractRelevantEvidencePassages(query,items,limit=10){"),html.indexOf("\nfunction parseQuestionFactRequest"));
 vm.runInNewContext(helpers+"\n"+html.slice(start,end)+";this.extract=extractRequestedAttributeEvidence;",context);
 const result=context.extract("製品Aの価格はいくら？",[
  {title:"製品A仕様",source:"https://example.com/a",summary:"製品Aの概要です。価格は1,200円です。"}
 ]);
 assert.ok(result.length>0&&result.every(x=>x.identityMatch),"結合後の根拠にも対象名が保持される");
});

test("検索計画の先頭3件は対象属性を含み、一般語だけの検索枠を消費しない",()=>{
 const start=html.indexOf("function buildGeneralResearchQueryPlan(query){");
 const end=html.indexOf("\n/* 一次検索の結果が薄い場合",start);
 const source=html.slice(start,end);
 const vm=require("node:vm"),context={
  window:{NEMU_QUESTION_UNDERSTANDING_1:{analyze:()=>({subject:"製品A",requestedAttribute:"price"})}},
  parseOverviewRequest:()=>null,cleanResearchQuery:x=>x,
  researchSourceSearchStrategy:()=>({primary:"公式価格 料金表",corroboration:"販売元 価格 公表",reference:"価格 比較 解説"}),
  normalizeText:x=>String(x||"").normalize("NFKC").toLowerCase()
 };
 vm.runInNewContext(source+"\nthis.plan=buildGeneralResearchQueryPlan;",context);
 const plan=context.plan("製品Aの価格を教えて");
 assert.equal(plan.queries.length>=3,true);
 assert.ok(plan.queries[0].includes("公式価格"),"最初の検索は属性に適した一次資料を狙う");
 assert.ok(plan.queries[1].includes("価格"),"2番目の検索も要求属性を明示する");
 assert.ok(plan.queries[2].includes("販売元"),"3番目の検索は独立した照合先を狙う");
 assert.ok(!plan.queries[0].trim().endsWith("製品A"),"対象名だけの一般検索を先頭に置かない");
});

test("調査回答の属性値ゲートは価格根拠を回答から落とした場合に不合格にする",()=>{
 const start=html.indexOf("function assessRequestedAnswerCoverage");
 const end=html.indexOf("\nfunction assessResponseQuality",start);
 assert.ok(start>=0&&end>start);
 const vm=require("node:vm"),context={window:{NEMU_QUESTION_UNDERSTANDING_1:{analyze:()=>({requestedAttribute:"price"})}}};
 vm.runInNewContext(html.slice(start,end)+"\nthis.check=assessRequestedAnswerCoverage;",context);
 const evidence=[{snippet:"標準モデルの価格は税込1,200円です。"}];
 assert.equal(context.check("製品Aの価格は？","標準モデルが販売されています。",evidence).ok,false);
 assert.equal(context.check("製品Aの価格は？","標準モデルは税込1,200円です。",evidence).ok,true);
});

test("定義質問でも直接根拠がなければ調査回答を合格にしない",()=>{
 const start=html.indexOf("function assessRequestedAnswerCoverage");
 const end=html.indexOf("\nfunction assessResponseQuality",start);
 const vm=require("node:vm"),context={window:{NEMU_QUESTION_UNDERSTANDING_1:{analyze:()=>({requestedAttribute:"definition"})}}};
 vm.runInNewContext(html.slice(start,end)+"\nthis.check=assessRequestedAnswerCoverage;",context);
 assert.equal(context.check("これは何？","資料では定義を確認できません。",[]).ok,false);
 assert.equal(context.check("これは何？","これはAを指す定義です。",[{snippet:"これはAを指す定義です。"}]).ok,true);
});

test("要求属性の直接根拠がない価格質問は回答を合格にしない",()=>{
 const start=html.indexOf("function assessRequestedAnswerCoverage");
 const end=html.indexOf("\nfunction assessResponseQuality",start);
 const vm=require("node:vm"),context={window:{NEMU_QUESTION_UNDERSTANDING_1:{analyze:()=>({requestedAttribute:"price"})}}};
 vm.runInNewContext(html.slice(start,end)+"\nthis.check=assessRequestedAnswerCoverage;",context);
 assert.equal(context.check("製品Aの価格は？","価格は1,200円です。",[]).ok,false);
});
test("複数資料の価格が食い違う場合は回答に両方の値を残す",()=>{
 const start=html.indexOf("function assessRequestedAnswerCoverage");
 const end=html.indexOf("\nfunction assessResponseQuality",start);
 const vm=require("node:vm"),context={window:{NEMU_QUESTION_UNDERSTANDING_1:{analyze:()=>({requestedAttribute:"price"})}}};
 vm.runInNewContext(html.slice(start,end)+"\nthis.check=assessRequestedAnswerCoverage;",context);
 const evidence=[{snippet:"価格は1,200円です。"},{snippet:"価格は1,500円です。"}];
 assert.equal(context.check("製品Aの価格は？","資料Aでは1,200円です。",evidence).ok,false);
 assert.equal(context.check("製品Aの価格は？","資料Aでは1,200円、資料Bでは1,500円です。",evidence).ok,true);
});

test("属性の直接根拠が不足する場合は独立資料数が多くても再検索する",()=>{
 const start=html.indexOf("function shouldRetryResearchForAttribute");
 const end=html.indexOf("\nfunction buildAdaptiveResearchFallbackQueries",start);
 const vm=require("node:vm"),context={};
 vm.runInNewContext(html.slice(start,end)+"\nthis.check=shouldRetryResearchForAttribute;",context);
 assert.equal(context.check({independentSourceCount:4,relevantCount:8},[],"price"),true);
 assert.equal(context.check({independentSourceCount:4,relevantCount:8},[{snippet:"価格は1,200円"}],"price"),false);
 assert.equal(context.check({independentSourceCount:1,relevantCount:1},[],"general"),true);
});


test("定義・仕組みの回答は根拠の中核語句を反映し、一般的な確認文だけでは合格しない",()=>{
 const start=html.indexOf("function assessRequestedAnswerCoverage");
 const end=html.indexOf("\nfunction assessResponseQuality",start);
 assert.ok(start>=0&&end>start);
 const vm=require("node:vm"),context={window:{NEMU_QUESTION_UNDERSTANDING_1:{analyze:()=>({subject:"巻上機",requestedAttribute:"mechanism"})}}};
 vm.runInNewContext(html.slice(start,end)+"\nthis.check=assessRequestedAnswerCoverage;",context);
 const evidence=[{snippet:"巻上機はモーターの回転を減速機で調整し、シーブを回転させてロープを動かす仕組みです。"}];
 assert.equal(context.check("巻上機の仕組みは？","資料を確認しました。",evidence).ok,false);
 assert.equal(context.check("巻上機の仕組みは？","モーターの回転を減速機で調整し、シーブを回転させてロープを動かします。",evidence).ok,true);
});

test("一般的な雑談は要求属性の根拠語句ゲートの対象外",()=>{
 const start=html.indexOf("function assessRequestedAnswerCoverage");
 const end=html.indexOf("\nfunction assessResponseQuality",start);
 const vm=require("node:vm"),context={window:{NEMU_QUESTION_UNDERSTANDING_1:{analyze:()=>({requestedAttribute:"general"})}}};
 vm.runInNewContext(html.slice(start,end)+"\nthis.check=assessRequestedAnswerCoverage;",context);
 assert.equal(context.check("今日は何してる？","ゆっくり過ごしています。",[]).ok,true);
});


/* 3.1147: 列挙要求は日本語助数詞・紹介表現も含めて件数を検証する。 */
/* 出力形態の変更は学習コンテキストの連結を壊さないことも統合テストで確認する。 */
test("列挙質問から要求件数を抽出し、指定件数に満たない回答を不合格にする",()=>{
 const vm=require("node:vm"),mod=require("../nemu-question-understanding.js");
 assert.equal(mod.analyze("日本の観光地を5つ挙げて").requestedItemCount,5);
 assert.equal(mod.analyze("歴史上の人物を三人紹介して").requestedItemCount,3);
 assert.equal(mod.analyze("日本の観光地を挙げて").requestedItemCount,3);
 assert.equal(mod.analyze("日本の観光地を5つ紹介して").requestedItemCount,5);
 const start=html.indexOf("function assessRequestedAnswerCoverage");
 const end=html.indexOf("\nfunction assessResponseQuality",start);
 assert.ok(start>=0&&end>start);
 const context={window:{NEMU_QUESTION_UNDERSTANDING_1:{analyze:()=>({requestedAttribute:"general",requestedItemCount:3})}}};
 vm.runInNewContext(html.slice(start,end)+"\nthis.check=assessRequestedAnswerCoverage;",context);
 assert.equal(context.check("日本の観光地を3つ",["1. 京都","2. 奈良"].join(String.fromCharCode(10)),[]).ok,false);
 assert.equal(context.check("日本の観光地を3つ",["1. 京都","2. 奈良","3. 金沢"].join(String.fromCharCode(10)),[]).ok,true);
});


test("調査回答の出力形態は質問形式に応じて切り替わり、固定見出しを強制しない",()=>{
 const mod=require("../nemu-question-understanding.js");
 assert.equal(mod.analyze("AとBの違いを比較して").answerShape,"comparison");
 assert.equal(mod.analyze("エレベーターの仕組みについて説明して").answerShape,"explanation");
 assert.equal(mod.analyze("日本の観光地を5つ紹介して").answerShape,"list");
 assert.match(html,/answerShapeInstruction/);
 assert.match(html,/質問の要求形式に合う構造を維持/);
 assert.doesNotMatch(html,/今回は資料付きの調査回答として、必ず「## 回答」「## 根拠・補足」「## 関連資料一覧」/);
});

test("複数要求の属性と質問節を抽出し、単一要求では過剰分割しない",()=>{
 const mod=require("../nemu-question-understanding.js");
 const x=mod.analyze("友近由紀子の生年月日と出身地を教えて");
 assert.ok(x.requestedAttributes.includes("birthdate"));
 assert.ok(x.requestedAttributes.includes("origin"));
 const y=mod.analyze("2026年の流行語大賞は？また、選考理由も教えて");
 assert.ok(y.requestedParts.length>=2);
 const z=mod.analyze("量子コンピューターの仕組みを教えて");
 assert.equal(z.requestedParts.length,0);
});
test("複数要求の回答指示は生成プロンプトに渡される",()=>{
 assert.match(html,/const multiPartInstruction=/);
 assert.match(html,/質問に含まれる要求項目をすべて回答する/);
 assert.match(html,/multiPartInstruction/);
});

test("専門計算エンジンは設計会話エンジンより優先される",()=>{
 const start=html.indexOf("const engineeringCalculation=");
 const design=html.indexOf("const designOSConversation=",start);
 const calcBranch=html.indexOf("}else if(engineeringCalculation)",start);
 const designBranch=html.indexOf("}else if(designOSConversation)",calcBranch);
 assert.ok(start>=0&&design>start,"専門計算の判定が設計会話より後になっている");
 assert.ok(calcBranch>=0&&designBranch>calcBranch,"回答分岐で設計会話が計算結果を横取りできる");
 assert.ok(html.includes("formatEngineeringCalculationResponse(engineeringCalculation,text)"));
});
test("専門計算の回答は調査用の複数要求プロンプトから独立している",()=>{
 assert.ok(html.includes("async reply(text,sources=[],precomputedCalculation)"));
 assert.ok(html.includes("autoEngineeringCalculation=precomputedCalculation!==undefined?precomputedCalculation:tryAutoEngineeringCalculation(text)"));
 assert.ok(html.includes("端末内の数値計算エンジンによる結果"));
 assert.ok(html.includes("if(!sources.length)return assessResponseQuality(text,clean).ok?clean:null"));
});

test("複数属性の直接根拠を属性別に抽出する",()=>{
 assert.match(html,/function extractRequestedAttributeEvidence\(query,items,attributeOverride\)/);
 assert.match(html,/requestedAttributeList\.flatMap\(attribute=>extractRequestedAttributeEvidence\(text,sources,attribute\)\)/);
 assert.match(html,/requested_attributes_omitted/);
 assert.match(html,/missingAttributes:missing\.map\(x=>x\.attribute\)/);
});
test("複数属性回答の監査は各属性の根拠と回答内容を個別に確認する",()=>{
 const start=html.indexOf("function assessRequestedAnswerCoverage(");
 const end=html.indexOf("\nfunction assessResponseQuality",start);
 assert.ok(start>=0&&end>start);
 const vm=require("node:vm");
 const semantic={requestedAttribute:"birthdate",requestedAttributes:["birthdate","origin"],subject:"友近由紀子",requestedItemCount:0};
 const context={window:{NEMU_QUESTION_UNDERSTANDING_1:{analyze:()=>semantic}}};
 vm.runInNewContext(html.slice(start,end)+"\nthis.check=assessRequestedAnswerCoverage;",context);
 const complete=[
  {attribute:"birthdate",snippet:"友近由紀子の生年月日は1973年8月2日です。"},
  {attribute:"origin",snippet:"友近由紀子は大阪府出身です。"}
 ];
 const answer="生年月日は1973年8月2日です。出身地は大阪府です。";
 assert.equal(context.check("友近由紀子の生年月日と出身地を教えて",answer,complete).ok,true);
 assert.equal(context.check("友近由紀子の生年月日と出身地を教えて","生年月日は1973年8月2日です。",complete).ok,false);
});

// 3.1151: regression coverage for independent verification of every requested attribute.

test("複数要求のうち根拠不足の属性だけを対象に追加検索を組み立てる",()=>{
 const start=html.indexOf("function buildMultiAttributeRetryQueries(plan,missingAttributes){");
 const end=html.indexOf("\nfunction buildAdaptiveResearchFallbackQueries",start);
 assert.ok(start>=0&&end>start);
 const helper=html.slice(start,end);
 assert.match(helper,/attributes\.flatMap\(attribute=>/);
 assert.match(helper,/\.slice\(2,4\)/);
 const research=html.slice(html.indexOf("async function researchUncached"),html.indexOf("function research(query)"));
 assert.match(research,/missingAttributes=requestedAttributes\.filter/);
 assert.match(research,/buildMultiAttributeRetryQueries\(plan,missingAttributes\.length\?missingAttributes:/);
});

test("専門計算モードは通常AI・検索より先に独立実行される",()=>{
 const send=html.slice(html.indexOf("async function sendMessage()"),html.indexOf("\nfunction ",html.indexOf("async function sendMessage()")+30));
 assert.match(html,/id="engineeringModeButton"/);
 assert.match(html,/id="engineeringModeNotice"/);
 assert.match(html,/bind\("engineeringModeButton",\(\)=>setEngineeringMode\(!engineeringModeActive\)\)/);
 assert.ok(send.indexOf("if(engineeringModeActive)")>=0&&send.indexOf("if(engineeringModeActive)")<send.indexOf("const contextShare="));
 assert.match(send,/tryAutoEngineeringCalculation\(text\)/);
 assert.match(send,/formatEngineeringCalculationResponse\(calculation,text\)/);
});
test("専門計算モードは通常会話へ戻る指示で解除でき、計算意図から自動移行する",()=>{
 assert.match(html,/function isEngineeringCalculationIntent\(text\)/);
 assert.match(html,/const enterEngineeringMode=.*isEngineeringCalculationIntent\(text\)/);
 assert.match(html,/const exitEngineeringMode=.*通常会話に戻る/);
 assert.match(html,/setEngineeringMode\(false\)/);
 assert.match(html,/placeholder=engineeringModeActive\?/);
});

test("複数属性の人物質問は人物名を分離して専用検索へ振り分ける",()=>{
 const start=html.indexOf("function parseCompoundPersonAttributeRequest(query){");
 const end=html.indexOf("\nfunction buildQuestionFocusedFactReply",start);
 assert.ok(start>=0&&end>start);
 const context={window:{NEMU_QUESTION_UNDERSTANDING_1:{analyze:()=>({requestedAttributes:["birthdate","origin"]})}}};
 require("node:vm").runInNewContext(html.slice(start,end)+"\nthis.parse=parseCompoundPersonAttributeRequest;this.origin=extractPersonOriginFact;",context);
 const request=context.parse("友近由紀子の生年月日と出身地を教えて");
 assert.equal(request.subject,"友近由紀子");
 assert.deepEqual(Array.from(request.attributes),["birthdate","origin"]);
 assert.equal(context.origin("友近由紀子は愛媛県松山市出身です。"),"愛媛県");
});
test("人物の複数属性は独立資料一致と単一資料の未照合状態を区別する",()=>{
 const start=html.indexOf("function buildPersonAttributeFactReply(query,items,request){");
 const end=html.indexOf("\nfunction buildQuestionFocusedFactReply",start);
 assert.ok(start>=0&&end>start);
 const context={URL,normalizePersonName:x=>String(x||"").replace(/[\s　]/g,""),extractBirthDateFact:body=>String(body).match(/1973年8月2日/)?.[0]||"",extractPersonOriginFact:body=>/愛媛県[^。]{0,12}出身/.test(body)?"愛媛県":""};
 require("node:vm").runInNewContext(html.slice(start,end)+"\nthis.reply=buildPersonAttributeFactReply;",context);
 const items=[
  {title:"友近",summary:"生年月日：1973年8月2日。愛媛県松山市出身。",source:"https://profile-a.example/profile",requestedSubjectMatch:true},
  {title:"友近由紀子",summary:"友近由紀子は1973年8月2日生まれ、愛媛県出身です。",source:"https://profile-b.example/tomochika"},
  {title:"友近由紀子",summary:"友近由紀子は1974年8月2日生まれ、東京都出身です。",source:"https://snippet.example/result",verification:"search-snippet-only"}
 ];
 const answer=context.reply("友近由紀子の生年月日と出身地を教えて",items,{subject:"友近由紀子",attributes:["birthdate","origin"]});
 assert.match(answer,/1973年8月2日/);
 assert.match(answer,/愛媛県/);
 assert.doesNotMatch(answer,/東京都/);
 const partial=context.reply("友近由紀子の生年月日と出身地を教えて",items.slice(0,1),{subject:"友近由紀子",attributes:["birthdate","origin"]});
 assert.match(partial,/独立した別資料での照合は未完了/);
 assert.doesNotMatch(partial,/複数の独立した情報源で確認できた/);
});
test("複数属性人物検索は属性別Google検索語でリンク先ページを取得し、スニペットを根拠から除外する",()=>{
 const search=html.slice(html.indexOf("async function googlePersonFactResearchSearch(subject,attributes"),html.indexOf("\nfunction buildGeneralResearchFeedDescriptors"));
 assert.match(search,/queryHints/);
 assert.match(search,/origin:\[/);
 assert.match(search,/info\.searchWeb\(q/);
 assert.match(search,/info\.fetchPage\(row\.source/);
 assert.match(search,/verification:"search-snippet-only"/);
 assert.match(search,/requestedSubjectMatch/);
 const research=html.slice(html.indexOf("async function researchUncached"),html.indexOf("function research(query)"));
 assert.match(research,/!compoundPersonRequest/);
 assert.match(research,/personAttributeRequest=compoundPersonRequest\|\|/);
 assert.match(research,/lastResearchFailure=\{stage:"person-search"/);
 assert.match(research,/googlePersonFactResearchSearch\(personAttributeRequest\.subject,personAttributeRequest\.attributes\)/);
 assert.match(research,/buildPersonAttributeFactReply\(query,personSources,personAttributeRequest\)/);
});

test("複数属性人物質問は完全一致したWikidata人物エンティティの生年月日を拾い、未確認属性を明示する",()=>{
 const start=html.indexOf("function buildPersonAttributeFactReply(query,items,request){");
 const end=html.indexOf("\nfunction buildQuestionFocusedFactReply",start);
 assert.ok(start>=0&&end>start);
 const context={
  URL,
  normalizePersonName:x=>String(x||"").replace(/[\s　]/g,""),
  extractBirthDateFact:body=>String(body).match(/1973年8月2日/)?.[0]||"",
  extractPersonOriginFact:body=>/愛媛県[^。]{0,12}出身/.test(body)?"愛媛県":""
 };
 require("node:vm").runInNewContext(html.slice(start,end)+"\nthis.reply=buildPersonAttributeFactReply;",context);
 const items=[{
  title:"友近",summary:"人物。生年月日：1973年8月2日",
  birthDate:"1973年8月2日",source:"https://www.wikidata.org/wiki/Q11410372",
  sourceName:"Wikidata（構造化人物データ）",verification:"structured-entity-exact-name",
  entityId:"Q11410372",requestedNameMatch:true
 }];
 const answer=context.reply("友近由紀子の生年月日と出身地を教えて",items,{subject:"友近由紀子",attributes:["birthdate","origin"]});
 assert.match(answer,/1973年8月2日/);
 assert.match(answer,/独立した別資料での照合は未完了/);
 assert.match(answer,/出身地：取得した資料では確認できませんでした/);
});
test("複数属性人物質問の抽出回答をsendMessageがLLMより前に採用する",()=>{
 const start=html.indexOf("/* 調査資料から結論を直接抽出");
 const end=html.indexOf("/* 外部確認が必要",start);
 const block=html.slice(start,end);
 assert.match(block,/parseCompoundPersonAttributeRequest\(text\)/);
 assert.match(block,/buildPersonAttributeFactReply\(text,sources,compoundPersonRequest\)/);
 assert.ok(block.includes("buildPersonAttributeFactReply(text,sources,compoundPersonRequest)"));
 const send=html.slice(html.indexOf("async function sendMessage(){"));
 assert.ok(send.indexOf("buildPersonAttributeFactReply(text,sources,compoundPersonRequest)")<send.indexOf("if(!reply&&llmReady)reply=await LLM.reply"));
});

test("専門計算モードは計算手順・入力方法・出力構成を説明する",()=>{
 assert.match(html,/function buildEngineeringModeGuideReply\(\)/);
 assert.match(html,/専門計算は4ステップです/);
 assert.match(html,/必要な値と単位だけを提示/);
 assert.match(html,/計算開始/);
 assert.match(html,/値を推測して計算することはありません/);
 assert.match(html,/計算方法\|どう計算\|計算の進め方/);
});
test("専門計算の不足値案内は変数定義と適用条件を示す",()=>{
 assert.match(html,/【必要な値】/);
 assert.match(html,/【入力方法】/);
 assert.match(html,/【計算開始】/);
 assert.match(html,/条件：/);
 assert.match(html,/中実または中空の円形軸に対する曲げ＋ねじり複合応力/);
 assert.match(html,/両端単純支持・集中荷重1点のはり/);
});
test("調査回答は資料抜粋の列挙ではなく結論を先に出すよう監査する",()=>{
 assert.match(html,/【調査回答の完成条件】検索結果や本文抜粋を並べただけの文章は最終回答ではない/);
 assert.match(html,/検索結果・資料抜粋・出典URLを並べただけの文章を最終回答として通してはいけません/);
});

test("調査回答の生成失敗時に資料一覧を最終回答として返さず、本文の直接回答または確認保留にする",()=>{
 const start=html.indexOf("function formatResearchEvidenceFallback(query,items){");
 const end=html.indexOf("\nasync function sendMessage(){",start);
 assert.ok(start>=0&&end>start);
 const block=html.slice(start,end);
 assert.ok(block.includes('item.verification!=="search-snippet-only"'));
 assert.ok(block.includes("質問へ直接答える一節"));
 assert.ok(block.includes("const best=selected[0]"));
 assert.ok(block.includes("analyzeResearchEvidenceAgreement(usable,query)"));
 assert.ok(block.includes("if(agreement.hasConflict)"));
 assert.ok(block.includes("【確認された不一致】"));
 assert.ok(!block.includes("【確認資料"));
 assert.ok(!block.includes("lines.join"));
});
test("専門計算は入力値・公式メタデータ・計算結果の妥当性を確認してから返す",()=>{
 const start=html.indexOf("function calculateEngineeringFormula(id,values={}){");
 const end=html.indexOf("\n}\n\n</script>",start);
 assert.ok(start>=0&&end>start);
 const block=html.slice(start,end);
 assert.ok(block.includes("Number.isFinite(numericValues[key])"));
 assert.ok(block.includes("!formula.output||!formula.equation||!formula.conditions"));
 assert.ok(block.includes("!Number.isFinite(result)"));
});


test("人物の直接事実フォールバックは対象名と要求属性の両方が本文で一致しない限り回答を保留する",()=>{
 const start=html.indexOf("function formatResearchEvidenceFallback(query,items){");
 const end=html.indexOf("\\nasync function sendMessage(){",start);
 const block=html.slice(start,end);
 assert.ok(block.includes("parseQuestionFactRequest(query)"));
 assert.ok(block.includes("parseCompoundPersonAttributeRequest(query)"));
 assert.ok(block.includes("subjectConfirmed&&attributesConfirmed"));
 assert.ok(block.includes("const selected=factQualified.filter"));
});
test("汎用の専門計算は全公式で入力記号と単位を数値代入欄に表示する",()=>{
 const start=html.indexOf("function formatEngineeringCalculationResponseCore(calculation,sourceText){");
 const end=html.indexOf("function buildEngineeringModeGuideReply",start);
 const block=html.slice(start,end);
 assert.ok(block.includes('"式："+r.equation'));
 assert.ok(block.includes("Object.entries(r.values||{})"));
 assert.ok(block.includes("r.inputs?.[key]"));
});

test("専門計算は目的入力から必要値の確認・値の保持・明示的な計算開始へ誘導する",()=>{
 const start=html.indexOf("function tryAutoEngineeringCalculation(text){");
 const end=html.indexOf("\n\nfunction isEngineeringCalculationIntent",start);
 const block=html.slice(start,end);
 assert.ok(block.includes("nemu_engineering_pending_formula"));
 assert.ok(block.includes("quickStart:true"));
 assert.ok(block.includes("explicitStart"));
 assert.ok(block.includes("status:\"ready\""));
 assert.ok(block.includes('status:"cancelled"'));
 assert.ok(block.includes("sourceText:Object.entries(rawValues)"));
 const formatter=html.slice(html.indexOf("function formatEngineeringCalculationResponseCore"),html.indexOf("function buildEngineeringModeGuideReply"));
 assert.ok(formatter.includes("sourceText=calculation.sourceText||sourceText"));
 assert.ok(formatter.includes("【計算開始】"));
 assert.ok(formatter.includes("【入力値を確認しました】"));
 assert.ok(formatter.includes("【記号の意味】"));
});


test("軸受寿命計算は軸受種類から指数pを自動設定し、指数の手入力を要求しない",()=>{
 const calc=html.slice(html.indexOf("function tryAutoEngineeringCalculation"),html.indexOf("function formatEngineeringCalculationResponseCore"));
 assert.match(calc,/if\(\/玉軸受\/\.test\(source\)\)\{rawValues\.p=3/);
 assert.match(calc,/else if\(\/ころ軸受\/\.test\(source\)\)\{rawValues\.p=10\/3/);
 assert.match(calc,/\(\?:玉軸受\|ころ軸受\)/);
 const formatter=html.slice(html.indexOf("function formatEngineeringCalculationResponseCore"),html.indexOf("function buildEngineeringModeGuideReply"));
 assert.match(formatter,/軸受種類（玉軸受 または ころ軸受）/);
});
