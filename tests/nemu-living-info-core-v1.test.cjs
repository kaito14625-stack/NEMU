const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync("nemu-living-info-core-v1.js", "utf8");
const sandbox = { window: {}, console, Date, Map, Set, Object, String, Number, Array, Math, RegExp, Error, AbortController, URL, URLSearchParams, setTimeout, clearTimeout };
vm.runInNewContext(source, sandbox, { filename: "nemu-living-info-core-v1.js" });
const info = sandbox.window.NEMU_LIVING_INFO_1;
assert.ok(info);
const attempts = info.buildFetchAttempts({url:"https://example.com/feed.xml"});
assert.equal(attempts.length,4);
assert.match(attempts[0].url,/proxy\.cors\.dev/);
assert.match(attempts[1].url,/api\.allorigins\.win/);
assert.match(attempts[2].url,/corsproxy\.io/);
assert.equal(attempts[3].url,"https://example.com/feed.xml");
assert.throws(()=>info.buildFetchAttempts({url:"http://example.com/feed.xml"}),/HTTPS/);
assert.equal(info.version, "1.8.0");
const pageAttempts=info.buildPageFetchAttempts("https://example.com/article");
assert.equal(pageAttempts[0].mode,"Jina Reader");
assert.equal(pageAttempts[0].url,"https://r.jina.ai/https://example.com/article");
assert.equal(pageAttempts.length,5);
assert.throws(()=>info.buildPageFetchAttempts("http://example.com"),/HTTPS/);
const xml = '<?xml version="1.0"?><rss><channel>' +
'<item><title>大雨警報 避難情報を確認</title><description>自治体が避難情報を発表</description><link>https://example.jp/a</link><pubDate>Tue, 30 Dec 2026 09:00:00 +0900</pubDate></item>' +
'<item><title>新しい科学技術の研究</title><description><![CDATA[新技術の発表]]></description><link>https://example.jp/b</link><pubDate>Tue, 30 Dec 2026 08:00:00 +0900</pubDate></item>' +
'</channel></rss>';
const items = info.parseRss(xml, "test");
assert.equal(items.length, 2);
assert.equal(items[0].title, "大雨警報 避難情報を確認");
const publisherItem = info.parseRss('<rss><channel><item><title>2026年流行語大賞 年間大賞は「りくりゅう」</title><description>2026年12月1日に年間大賞が発表されました。</description><source url="https://publisher.example.jp/news">公式配信元</source><link>https://news.google.com/rss/articles/example</link><pubDate>Tue, 01 Dec 2026 14:00:00 +0900</pubDate></item></channel></rss>', "Google News");
assert.equal(publisherItem.length, 1);
assert.equal(publisherItem[0].publisher, "公式配信元");
assert.equal(publisherItem[0].publisherUrl, "https://publisher.example.jp/news");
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
console.log("NEMU LIVING INFORMATION CORE 1.4 tests passed");

const now = Date.parse("2026-12-30T02:00:00Z");
const safetyFresh = info.rankItems([{title:"大雨警報",summary:"避難情報",link:"https://example.jp/alert",publishedAt:new Date(now-2*3600000).toISOString()}],{now})[0];
const safetyOld = info.rankItems([{title:"大雨警報",summary:"避難情報",link:"https://example.jp/old-alert",publishedAt:new Date(now-30*3600000).toISOString()}],{now})[0];
const noDate = info.rankItems([{title:"地震情報",summary:"速報",link:"https://example.jp/no-date"}],{now})[0];
assert.equal(info.shouldPresent(safetyFresh,{explicitRequest:true}).show,true);
assert.equal(info.shouldPresent(safetyOld,{explicitRequest:true}).reason,"stale");
assert.equal(info.shouldPresent(noDate,{explicitRequest:true}).reason,"unknown-published-time");
assert.equal(info.selectBriefing([safetyFresh,safetyOld,noDate],{explicitRequest:true,limit:8}).length,1);
const duplicate = info.rankItems([
 {title:"記事A",link:"https://example.jp/story?utm_source=one",publishedAt:new Date(now).toISOString()},
 {title:"記事A重複",link:"https://example.jp/story?utm_source=two",publishedAt:new Date(now).toISOString()}
],{now});
assert.equal(duplicate.length,1);
assert.equal(info.maxAgeHours("safety"),24);
assert.equal(info.maxAgeHours("general"),72);

const invalidEntity = info.parseRss('<rss><channel><item><title>異常文字 &#x110000; と &#99999999;</title><link>https://example.jp/entity</link><pubDate>Tue, 30 Dec 2026 09:00:00 +0900</pubDate></item></channel></rss>', "test");
assert.equal(invalidEntity.length, 1);
assert.match(invalidEntity[0].title, /�/);
const atom = info.parseRss('<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Atomニュース</title><summary>要約</summary><link rel="alternate" href="https://example.jp/atom"/><updated>2026-12-30T09:00:00+09:00</updated></entry></feed>', "Atom");
assert.equal(atom.length, 1);
assert.equal(atom[0].link, "https://example.jp/atom");
const encodedSummary=info.parseRss('<rss><channel><item><title>京都の地域ニュース</title><content:encoded><![CDATA[京都市内で新しい取り組みが始まりました。詳しい内容です。]]></content:encoded><link>https://example.jp/kyoto-detail</link><pubDate>Tue, 30 Dec 2026 09:00:00 +0900</pubDate></item></channel></rss>',"Google News");
assert.match(encodedSummary[0].summary,/京都市内で新しい取り組み/);

const regionalItems = [
 {title:"京都市で文化行事",summary:"京都府内の催し",link:"https://example.jp/kyoto"},
 {title:"大阪の交通情報",summary:"大阪府内",link:"https://example.jp/osaka"},
 {title:"全国の経済ニュース",summary:"物価",link:"https://example.jp/national"}
];
assert.equal(info.filterByRegion(regionalItems,"京都府").length,1);
assert.equal(info.filterByRegion(regionalItems,"大阪市")[0].title,"大阪の交通情報");
assert.equal(info.filterByRegion(regionalItems,"").length,0);

const html = fs.readFileSync("test346.html", "utf8");
assert.ok(html.includes('const VERSION="3.1169";'), "TEST app version should be current");
assert.ok(html.includes('wikiSearchLanguage(term,"en")'), "general research should include an English encyclopedia fallback");
assert.ok(html.includes('wikiSummaryLanguage(x.title,"en")'), "English encyclopedia candidates should be resolved to article summaries");
assert.ok(html.includes("englishWikiBatches"), "general research should merge English encyclopedia evidence");
assert.ok(html.includes("const researchResultCache=new Map();"), "research results should use a bounded in-memory cache");
assert.ok(html.includes("const RESEARCH_CACHE_TTL=5*60*1000;"), "research cache must have a short five-minute TTL");
assert.match(html,/setThinking\(true\);\s*updateAIHealthStrip\(\);/,"thinking state must start immediately after a send");
assert.match(html,/await new Promise\(resolve=>\{\s*if\(window\.NEMU_NATIVE_VOICE_HANDOFF===true\)setTimeout\(resolve,0\);\s*else if\(typeof requestAnimationFrame==="function"\)requestAnimationFrame/,"send flow must yield to the browser or native headless handoff before heavy work");
assert.ok(html.includes('chat.setAttribute("aria-busy",thinking?"true":"false")'),"chat region must expose its active thinking state");
assert.ok(html.includes("function researchStaleCacheFallback(cached){"),"expired research cache should provide a controlled fallback when fresh retrieval fails");
const currentRouteStart=html.indexOf("function isTimeSensitiveResultQuestion(value){");
const currentRouteEnd=html.indexOf("\nfunction classifyIntent(text)",currentRouteStart);
assert.ok(currentRouteStart>=0&&currentRouteEnd>currentRouteStart,"time-sensitive research classifier should exist");
const currentRouteSandbox={Date};
vm.runInNewContext(html.slice(currentRouteStart,currentRouteEnd)+";this.isTimeSensitiveResultQuestion=isTimeSensitiveResultQuestion;this.isLiveNewsQuestion=isLiveNewsQuestion;this.buildResearchSearchQuery=buildResearchSearchQuery;",currentRouteSandbox);
assert.equal(currentRouteSandbox.isTimeSensitiveResultQuestion("2026年の流行語大賞は？"),true,"annual award questions must require current research");
assert.equal(currentRouteSandbox.isTimeSensitiveResultQuestion("今年の年間大賞は何？"),true,"current-year award results must require research");
assert.equal(currentRouteSandbox.isTimeSensitiveResultQuestion("今日はいい天気だね"),false,"ordinary conversation must not be routed to current-event search");
assert.equal(currentRouteSandbox.isTimeSensitiveResultQuestion("今年の漢字は？"),true,"annual kanji result questions must require current research");
assert.equal(currentRouteSandbox.isTimeSensitiveResultQuestion("今年のMVPは誰？"),true,"current MVP questions must require current research");
assert.equal(currentRouteSandbox.isTimeSensitiveResultQuestion("2026年のノーベル賞受賞者は？"),true,"year-specific Nobel result questions must require current research");
assert.equal(currentRouteSandbox.isLiveNewsQuestion("昨日のニュースは？"),true,"yesterday's news must trigger live news search");
assert.equal(currentRouteSandbox.isLiveNewsQuestion("今週のニュースを教えて"),true,"this week's news must trigger live news search");
assert.equal(currentRouteSandbox.isLiveNewsQuestion("ニュースって何？"),false,"general news definitions must not trigger live search");
assert.equal(currentRouteSandbox.buildResearchSearchQuery("今年の漢字は？"),new Date().getFullYear()+"年 今年の漢字 発表","current-year queries must follow the test runtime year");
assert.equal(currentRouteSandbox.buildResearchSearchQuery("昨日のニュースは？"),"日本 昨日のニュースは 最新");
assert.ok(html.includes("const liveNewsOffset=liveNewsRequested?searchTasks.length:-1;"),"live news result offset must be computed from actual task ordering");
assert.ok(html.includes("const openAlexOffset=scholarlyRequested?searchTasks.length:-1;"),"scholarly result offset must remain correct when news search is included");
assert.ok(html.includes("settled[liveNewsOffset]?.status"),"news results must use their computed result index");
assert.equal(currentRouteSandbox.buildResearchSearchQuery("2026年の流行語大賞は？"),"2026年 新語・流行語大賞 年間大賞 発表");
assert.ok(html.includes("async function googleNewsResearchSearch(query){"),"time-sensitive fact lookup should use a live news search feed");
assert.ok(html.includes("if(liveNewsRequested)searchTasks.push(googleNewsResearchSearch(q));"),"current-result and live-news questions must launch live search before answer generation");
assert.ok(html.includes('sourceName:String(item.publisher||"").trim()||"Google News検索結果（配信元未特定）"'),"news-index results must preserve publisher identity without claiming primary-source verification");
const staleStart=html.indexOf("function researchStaleCacheFallback(cached){");
const staleEnd=html.indexOf("\nasync function researchUncached(query)",staleStart);
assert.ok(staleStart>=0&&staleEnd>staleStart,"stale cache fallback helper should be isolated");
const staleSandbox={Array};
vm.runInNewContext(html.slice(staleStart,staleEnd)+";this.fallback=researchStaleCacheFallback;",staleSandbox);
const staleResult=staleSandbox.fallback({items:[{title:"prior result",retrievedAt:"2026-12-30T00:00:00Z"}]});
assert.equal(staleResult.length,1);
assert.equal(staleResult[0].staleCache,true,"fallback data must be explicitly marked stale");
assert.equal(staleSandbox.fallback({items:[]}).length,0);
assert.equal(staleSandbox.fallback(null).length,0);
assert.ok(html.includes("過去の検索結果を再利用・最新性未確認"),"stale research must be visibly labeled as not current");
assert.ok(html.includes("async function crossrefSearch(query){"), "scholarly searches must include Crossref metadata lookup");
assert.ok(html.includes("metadataCrossCheck"), "Crossref DOI metadata comparison must be recorded");
assert.ok(html.includes("const RESEARCH_CACHE_MAX=40;"), "research cache must have a bounded entry count");
assert.ok(html.includes('return cached.items.map(item=>({...item}));'), "cached results should be returned as copies");
assert.ok(html.includes("const cacheAge=cached?Date.now()-cached.at:NaN;"), "cache age must be validated against clock rollback");
assert.ok(html.includes("cacheAge>=0&&cacheAge<RESEARCH_CACHE_TTL"), "future-dated cache entries must not be treated as fresh");
assert.ok(html.includes("researchResultCache.delete(cacheKey);\n  researchResultCache.set(cacheKey,cached);"), "cache hits should refresh recency for least-recently-used eviction");
assert.ok(html.includes('researchResultCache.set(cacheKey,{at:Date.now(),items:uniqueResults.map(item=>({...item}))});'), "only successful research results should be cached with their original provenance");
assert.ok(html.includes('while(researchResultCache.size>RESEARCH_CACHE_MAX){'), "oldest cached results should be evicted at the configured limit");

const knowledgeMergeStart=html.indexOf("function saveKnowledge(item){");
const knowledgeMergeEnd=html.indexOf("\nfunction renderKnowledge()",knowledgeMergeStart);
assert.ok(knowledgeMergeStart>=0&&knowledgeMergeEnd>knowledgeMergeStart,"knowledge persistence implementation should exist");
const knowledgeMergeSource=html.slice(knowledgeMergeStart,knowledgeMergeEnd);
assert.ok(knowledgeMergeSource.includes('oldVerification==="multi_source_verified"&&oldEvidence>=2?3'),"existing multi-source evidence must receive the strongest trust level");
assert.ok(knowledgeMergeSource.includes("if(oldStrength>newStrength)"),"weaker evidence must not overwrite stronger saved knowledge");
assert.ok(knowledgeMergeSource.includes("...old," )&&knowledgeMergeSource.includes("keywords:record.keywords||old.keywords"),"stronger saved knowledge content and source must be retained");
assert.ok(knowledgeMergeSource.includes("Math.max(record.evidenceCount,oldEvidence)"),"evidence counts must not decrease on equal-or-stronger updates");
assert.ok(knowledgeMergeSource.includes("const evidenceSources=Array.isArray(item.evidenceSources)?item.evidenceSources:[]"),"multi-source verification must require explicit evidence URLs");
assert.ok(knowledgeMergeSource.includes("const host=normalizeEvidenceHost(value);"),"multi-source verification must count canonical distinct HTTPS hosts, not duplicate URLs");
assert.ok(knowledgeMergeSource.includes("const independentlyVerified=verification===\"multi_source_verified\"&&evidenceCount>=2"),"self-reported evidence counts must not grant multi-source status");
const evidenceHostStart=html.indexOf("function normalizeEvidenceHost(value){");
const evidenceHostEnd=html.indexOf("\nfunction saveKnowledge(item){",evidenceHostStart);
assert.ok(evidenceHostStart>=0&&evidenceHostEnd>evidenceHostStart,"evidence host canonicalizer should exist");
const evidenceHostSandbox={URL};
vm.runInNewContext(html.slice(evidenceHostStart,evidenceHostEnd)+";this.normalize=normalizeEvidenceHost;",evidenceHostSandbox);
assert.equal(evidenceHostSandbox.normalize("https://example.com/a"),"example.com");
assert.equal(evidenceHostSandbox.normalize("https://www.example.com/b"),"example.com","www aliases must collapse to one evidence host");
assert.equal(evidenceHostSandbox.normalize("http://example.net"),"","HTTP sources must not count as independent verified evidence");
assert.equal(evidenceHostSandbox.normalize("javascript:alert(1)"),"","non-HTTPS schemes must never count as evidence");
assert.ok(knowledgeMergeSource.includes("const host=normalizeEvidenceHost(value);"),"saved knowledge must use canonical HTTPS evidence hosts");
assert.ok(html.includes("function syncVoiceOutputUI(){"), "voice output state should have one synchronized UI updater");
assert.match(html, /voiceConversationMode=true;[\s\S]{0,180}voiceOn=true;[\s\S]{0,120}syncVoiceOutputUI\(\);/, "starting voice conversation should force voice output ON and synchronize its controls");
assert.match(html, /voiceOn=false;[\s\S]{0,500}syncVoiceOutputUI\(\);/, "ending voice conversation should turn voice output OFF and synchronize its controls");
assert.match(html, /function speak\(text\)\{\s*\/\*[\s\S]*?\*\/\s*if\(voiceConversationMode&&voiceSessionActive&&!voiceOn\)\{voiceOn=true;syncVoiceOutputUI\(\);\}/, "speech output must be forced ON whenever voice conversation is active");
const voiceWakeParserSandbox={window:{},SpeechSynthesisUtterance:function(text){this.text=text;}};
const wakeParserStart=html.indexOf("function parseWakeWordTranscript(value){");
const wakeParserEnd=html.indexOf("function scheduleWakeWordRecognition",wakeParserStart);
const exitStart=html.indexOf("function isVoiceConversationExitCommand(value){");
const exitEnd=html.indexOf("function armWakeWordFromGesture",exitStart);
assert.ok(wakeParserStart>=0&&wakeParserEnd>wakeParserStart&&exitStart>wakeParserEnd&&exitEnd>exitStart);
const normalizeStart=html.indexOf("function normalizeVoiceCommandText(value){");
vm.runInNewContext(html.slice(wakeParserStart,wakeParserEnd)+html.slice(normalizeStart,exitEnd)+"window.parseWake=parseWakeWordTranscript;window.exit=isVoiceConversationExitCommand;",voiceWakeParserSandbox);
assert.equal(voiceWakeParserSandbox.window.parseWake("音声会話開始").detected,true);
assert.equal(voiceWakeParserSandbox.window.parseWake("音声会話を開始").detected,true);
assert.equal(voiceWakeParserSandbox.window.parseWake("音声会話開始して").command,"");
assert.equal(voiceWakeParserSandbox.window.parseWake("Hey NEMU 音声会話開始して").command,"");
assert.equal(voiceWakeParserSandbox.window.parseWake("ヘイ、ネム 音声会話を開始してください").command,"");
assert.equal(voiceWakeParserSandbox.window.parseWake("Hey NEMU").detected,true);
assert.equal(voiceWakeParserSandbox.window.parseWake("ヘイ、ネム").detected,true);
assert.equal(voiceWakeParserSandbox.window.exit("音声会話終了"),true);
assert.equal(voiceWakeParserSandbox.window.exit("音声会話を終了します"),true);
assert.equal(voiceWakeParserSandbox.window.exit("音声会話を終了してください"),true);
assert.equal(voiceWakeParserSandbox.window.exit("終了音声会話終了音声会話終了"),true);
assert.equal(voiceWakeParserSandbox.window.exit("音声通話を終了して"),true);
assert.equal(voiceWakeParserSandbox.window.exit("会話終了"),true);
const voiceStartStart=html.indexOf("function isVoiceConversationStartCommand(value){");
const voiceStartEnd=html.indexOf("function isVoiceConversationExitCommand(value){",voiceStartStart);
assert.ok(voiceStartStart>=0&&voiceStartEnd>voiceStartStart);
const voiceStartSandbox={window:{}};
vm.runInNewContext(html.slice(normalizeStart,voiceStartEnd)+"window.isStart=isVoiceConversationStartCommand;",voiceStartSandbox);
assert.equal(voiceStartSandbox.window.isStart("音声会話開始"),true);
assert.equal(voiceStartSandbox.window.isStart("音声会話を開始して"),true);
assert.equal(voiceStartSandbox.window.isStart("音声会話を開始してください"),true);
assert.equal(voiceStartSandbox.window.isStart("音声会話開始しました"),true);
assert.equal(voiceStartSandbox.window.isStart("普通に会話を始めたい"),false);
assert.ok(html.includes('if(isVoiceConversationStartCommand(completedTranscript))'), "spoken start command must be intercepted before normal chat submission");
assert.ok(html.includes('if(isVoiceConversationExitCommand(completedTranscript))'), "spoken exit command must be intercepted before normal chat submission");
assert.ok(html.includes("announceVoiceConversationExit();"), "voice exit paths should use the spoken exit announcement");
assert.match(html.slice(html.indexOf("function startVoiceConversationGreeting()"),html.indexOf("function setVoiceConversationMode(enabled)")), /utterance\.rate=\.9[\s\S]*speechSynthesis\.speak\(utterance\)[\s\S]*speechSynthesis\.resume\?\.\(\)/, "voice start greeting should use a clear speaking rate and resume the queue after enqueueing");
assert.match(html.slice(html.indexOf("function announceVoiceConversationExit()"),html.indexOf("function armWakeWordFromGesture(event)")), /speechSynthesis\.resume\?\.\(\);play\(\)/, "voice exit should resume the unlocked queue before announcing");
assert.doesNotMatch(html, /setTimeout\(\(\)=>\{if\(!closed&&voiceOn\)try\{speechSynthesis\.resume/, "voice exit should not schedule a delayed speech queue resume");
assert.ok(!html.includes('bind("voiceModeButton",()=>setVoiceConversationMode(!voiceConversationMode));'), "voice button should not use a silent toggle");
assert.ok(html.includes('announceVoiceConversationExit();')&&html.includes('else setVoiceConversationMode(true);'), "voice button should announce both entering and leaving voice mode");
assert.match(html.slice(html.indexOf("function announceVoiceConversationExit()"),html.indexOf("function armWakeWordFromGesture(event)")), /utterance\.onstart=\(\)=>\{if\(generation!==nemuVoiceGeneration\)return;if\(startWatchdog\)clearTimeout\(startWatchdog\);startWatchdog=null;speaking=true;setMood\("speaking"\);window\.NEMU_COMPANION_SHELL_4100\?\.speechStarted\?\.\(text\);\}/, "exit lip-sync should start only when the exit utterance actually starts");
assert.ok(html.includes("音声会話を終了します。"), "NEMU should announce voice-session exit using the requested wording");
assert.match(html, /function announceVoiceConversationExit\(\)\{[\s\S]*?voiceOn=true;syncVoiceOutputUI\(\);[\s\S]*?const text="音声会話を終了します。"[\s\S]*?new SpeechSynthesisUtterance\(text\)/, "voice exit must force output ON and queue the spoken exit announcement even if voice was OFF");
assert.match(html, /utterance\.onend=\(\)=>close\(false\)/, "voice exit must wait for the exit utterance completion callback");
assert.match(html, /utterance\.onend=\(\)=>close\(false\)/, "voice mode shutdown must be driven by the utterance completion callback");
assert.match(html, /finishDelay=setTimeout\(\(\)=>\{if\(generation===nemuVoiceGeneration\)setVoiceConversationMode\(false\);\},700\)/, "voice mode shutdown must preserve a trailing-audio grace period");
assert.ok(html.includes('utterance.lang="ja-JP";utterance.volume=1;'), "voice exit announcement should use audible full volume");
assert.match(html, /function startVoiceConversationGreeting\(\)[\s\S]*?new SpeechSynthesisUtterance\("音声会話を開始します。"\)[\s\S]*?speechSynthesis\.speak\(utterance\)/, "voice conversation start should queue a single direct greeting utterance");
assert.ok(html.includes('window.NEMU_COMPANION_SHELL_4100?.speechStarted?.("音声会話を開始します。")'), "avatar lip-sync should begin only after greeting playback actually starts");
assert.match(html.slice(html.indexOf("function startVoiceConversationGreeting()"),html.indexOf("function setVoiceConversationMode(enabled)")), /retryCount<1[\s\S]*開始案内を再生できなかったため、音声認識を続けます。/, "voice greeting should retry once before recovering recognition");

assert.ok(html.includes("const newsIntent=isExplicitNewsRequest(text);"), "news routing requires an explicit request");
const intentSandbox={window:{}};
const newsStart=html.indexOf("function isExplicitNewsRequest(value){");
const facilityStart=html.indexOf("function isFacilityExistenceQuestion(value){");
const parseStart=html.indexOf("function parseFacilityExistenceQuery(value){");
const verifyStart=html.indexOf("async function verifyFacilityExistence(query){");
assert.ok(newsStart>=0&&facilityStart>newsStart&&parseStart>facilityStart&&verifyStart>parseStart);
const newsFn=html.slice(newsStart,facilityStart).trim();
const facilityFn=html.slice(facilityStart,parseStart).trim();
const parseFn=html.slice(parseStart,verifyStart).trim();
vm.runInNewContext([newsFn,facilityFn,parseFn,"window.news=isExplicitNewsRequest;window.facility=isFacilityExistenceQuestion;window.parse=parseFacilityExistenceQuery;"].join("\n"),intentSandbox);
assert.equal(intentSandbox.window.news("ニュースという単語の意味を話しているだけ"),false);
assert.equal(intentSandbox.window.news("ニュースについて教えて"),true);
assert.equal(intentSandbox.window.news("今日のニュースは？"),true);
assert.equal(intentSandbox.window.news("今日のニュース"),true);
assert.equal(intentSandbox.window.news("京都のニュース"),true);
assert.equal(intentSandbox.window.news("京都府のニュース"),true);
assert.equal(intentSandbox.window.news("ニュース一覧を表示して"),true);
assert.equal(intentSandbox.window.news("ニュースという言葉について教えて"),false);
assert.equal(intentSandbox.window.news("今日はニュースの話題になった"),false);
assert.equal(intentSandbox.window.facility("架空グランドホテルは青葉町という地名にある？"),true);
assert.equal(intentSandbox.window.facility("ホテルとは何？"),false);
assert.deepEqual(JSON.parse(JSON.stringify(intentSandbox.window.parse("架空グランドホテルは青葉町という地名にある？"))),{name:"架空グランドホテル",location:"青葉町"});
assert.ok(html.includes("async function verifyFacilityExistence(query)"));
assert.ok(html.includes("1100-(Date.now()-lastFacilityLookupAt)"), "Nominatim requests must be rate-limited");
assert.ok(html.includes("24*60*60*1000"), "facility lookup results should be cached for 24 hours");
assert.ok(html.includes('verification:"not-confirmed"'));
assert.ok(html.includes("【施設実在確認の厳格ルール】"));
assert.ok(html.includes("info.fetchBriefing({region"));
assert.ok(html.includes("newsRegion"));
assert.ok(html.includes("weatherCountryCode"));
assert.ok(html.includes("timeout:12000"), "current-location lookup must not block a conversation for 30 seconds");
assert.ok(html.includes("weatherCurrentLocationButton"));
assert.ok(html.includes('return lines.join("\\n")'), "weather reply should use compact line breaks");
assert.ok(html.includes('locationLabel=result.requestedPlace==="現在地"?"現在地"'), "current location label should be concise");
assert.ok(!html.includes('info.fetchBriefing({region:q,limit:6'), "generic fact research must not mix in unrelated news feeds");
assert.ok(html.includes("if(!reply&&decision.research&&!sources.length)"), "unverified factual questions must not be answered from model memory alone");
assert.ok(html.includes('sources[0]?.verification!=="name-and-location-match"'), "facility existence must require a matched map record");
assert.ok(!html.includes("publishedAt:item.publishedAt||null"), "generic research must not import live news article records");
assert.ok(html.includes("公開日："), "source context should distinguish publication dates");
const sourceAnswerStart=html.indexOf("function answerWithSources(items){");
const sourceAnswerEnd=html.indexOf("\nfunction resolveFollowup(text)",sourceAnswerStart);
assert.ok(sourceAnswerStart>=0&&sourceAnswerEnd>sourceAnswerStart,"source answer formatter should exist");
const sourceAnswer=html.slice(sourceAnswerStart,sourceAnswerEnd);
assert.ok(sourceAnswer.includes("出典URL："),"factual context should expose a clickable source URL to the model");
assert.ok(sourceAnswer.includes("複数出典で照合済み"),"source context should distinguish multi-source verified information");
assert.ok(sourceAnswer.includes("単一出典・独立照合なし"),"source context should label single-source information accurately");
assert.ok(sourceAnswer.includes('parsed.protocol==="https:"'),"source URLs must be restricted to HTTPS");
assert.ok(sourceAnswer.includes("取得日時："),"source context should include retrieval timestamps");
assert.ok(sourceAnswer.includes("researchSourceAuthorityLabel(x)"),"source context must label source type without overstating verification");
const authorityStart=html.indexOf("function researchSourceAuthorityLabel(item){");
const authorityEnd=html.indexOf("\nfunction answerWithSources(items)",authorityStart);
assert.ok(authorityStart>=0&&authorityEnd>authorityStart,"source authority classifier should exist");
const authoritySandbox={URL};
vm.runInNewContext(html.slice(authorityStart,authorityEnd)+";this.label=researchSourceAuthorityLabel;",authoritySandbox);
assert.equal(authoritySandbox.label({informationType:"scholarly-abstract"}),"学術文献索引（抄録情報・原著本文は未確認）");
assert.equal(authoritySandbox.label({informationType:"scholarly-metadata"}),"書誌メタデータ索引（本文の根拠ではない）");
assert.equal(authoritySandbox.label({sourceName:"Wikipedia（百科事典）"}),"百科事典（一次資料ではない）");
assert.equal(authoritySandbox.label({source:"https://www.mhlw.go.jp/example",sourceName:"厚生労働省"}),"公的機関系ドメイン（発行主体・一次資料性は要確認）");
assert.equal(authoritySandbox.label({source:"https://www.example.ac.jp/paper"}),"大学・研究機関系ドメイン（内容の独立検証なし）");
assert.equal(authoritySandbox.label({source:"https://www.city.example.lg.jp/notice"}),"公的機関系ドメイン（発行主体・一次資料性は要確認）");
assert.equal(authoritySandbox.label({source:"https://www.mhlw.go.jp.example.com/fake"}),"発行主体の種別未分類","lookalike hostnames must not be treated as government domains");
assert.equal(authoritySandbox.label({source:"https://unknown.example/page"}),"発行主体の種別未分類");
assert.equal(authoritySandbox.label({source:"http://www.mhlw.go.jp/example"}),"発行主体の種別未分類","non-HTTPS source must not receive an authority label");


assert.ok(html.includes("function researchSourceDifferenceLabel(items)"),"source description differences must be conservatively detected");
const differenceStart=html.indexOf("function researchSourceDifferenceLabel(items){");
const differenceEnd=html.indexOf("\nfunction answerWithSources(items)",differenceStart);
assert.ok(differenceStart>=0&&differenceEnd>differenceStart);
const differenceHostStart=html.indexOf("function normalizeEvidenceHost(value){");
const differenceHostEnd=html.indexOf("\nfunction saveKnowledge(item){",differenceHostStart);
assert.ok(differenceHostStart>=0&&differenceHostEnd>differenceHostStart,"evidence host normalizer should exist");
const differenceSandbox={window:{},URL};
vm.runInNewContext(html.slice(differenceHostStart,differenceHostEnd)+";"+html.slice(differenceStart,differenceEnd)+"window.label=researchSourceDifferenceLabel;",differenceSandbox);
assert.equal(differenceSandbox.window.label([
 {title:"同じ資料",summary:"内容はAです",source:"https://one.example/a"},
 {title:"同じ資料",summary:"内容はBです",source:"https://two.example/b"}
]),"同一題名の複数出典で記述差異あり・要照合（矛盾とは未確定）");
assert.equal(differenceSandbox.window.label([
 {title:"同じ資料",summary:"内容はAです",source:"https://one.example/a"},
 {title:"同じ資料",summary:"内容はAです",source:"https://two.example/b"}
]),"");
assert.equal(differenceSandbox.window.label([
 {title:"同じ資料",summary:"内容はAです",source:"https://one.example/a"},
 {title:"同じ資料",summary:"内容はBです",source:"http://two.example/b"}
]),"");
assert.equal(differenceSandbox.window.label([
 {title:"同じ資料",summary:"内容はAです",source:"https://one.example/a"},
 {title:"同じ資料",summary:"内容はBです",source:"https://www.one.example/b"}
]),"","www aliases of the same host must not be counted as independent sources");
assert.equal(differenceSandbox.window.label([
 {title:"同じ資料",summary:"内容はAです",source:"https://one.example/a"},
 {title:"同じ資料",summary:"内容はBです",source:"https://one.example./b"}
]),"","trailing-dot aliases must not be counted as independent sources");
assert.equal(differenceSandbox.window.label([
 {title:"同じ資料",summary:"内容はAです",source:"https://one.example/a"},
 {title:"別の資料",summary:"内容はBです",source:"https://two.example/b"}
]),"","different titles must not trigger a same-title discrepancy warning");
assert.ok(html.includes("出典間の確認："),"AI source context must include conservative source-difference warnings");
assert.ok(html.includes("function researchFreshnessLabel(value,now=Date.now())"),"research source freshness must be classified from retrieval time");
assert.ok(sourceAnswer.includes("researchFreshnessLabel(x.retrievedAt)"),"AI source context must receive freshness warnings");
assert.ok(html.includes("function researchPublicationLabel(value,now=Date.now())"),"publication date validation must be separate from retrieval freshness");
assert.ok(sourceAnswer.includes("researchPublicationLabel(x.publishedAt)"),"AI context must receive validated publication-date labels");
const publicationStart=html.indexOf("function researchPublicationLabel(value,now=Date.now()){");
const publicationEnd=html.indexOf("\nfunction answerWithSources(items)",publicationStart);
assert.ok(publicationStart>=0&&publicationEnd>publicationStart);
const publicationSandbox={window:{},Date};
vm.runInNewContext(html.slice(publicationStart,publicationEnd)+"window.label=researchPublicationLabel;",publicationSandbox);
assert.equal(publicationSandbox.window.label("",Date.UTC(2026,0,1)),"公開日不明");
assert.equal(publicationSandbox.window.label("not-a-date",Date.UTC(2026,0,1)),"公開日不正・確認不能");
assert.equal(publicationSandbox.window.label("2027-01-01",Date.UTC(2026,0,1)),"公開日が未来・要確認");
assert.ok(publicationSandbox.window.label("2025-12-31",Date.UTC(2026,0,1)).startsWith("公開日："));

assert.ok(html.includes("取得日時が未来・時刻要確認"),"future retrieval timestamps must not be treated as fresh");
assert.ok(html.includes("古い情報の可能性"),"older research results must be marked as potentially stale");

// Factual research should use Wikidata only as a clearly-labeled fallback,
// never present its short entity description as independently verified fact.
const researchStart=html.indexOf("function research(query){");
const researchEnd=html.indexOf("\nfunction researchFreshnessLabel(value,now=Date.now())",researchStart);
assert.ok(researchStart>=0&&researchEnd>researchStart,"research request coordinator should exist");
const researchSource=html.slice(researchStart,researchEnd);
assert.ok(html.includes("const researchInFlight=new Map();"),"identical concurrent research queries should share one in-flight request");
assert.ok(researchSource.includes("researchInFlight.get(key)"),"research coordinator should reuse an active same-query promise");
assert.ok(researchSource.includes(".finally(()=>"),"in-flight request entries must be cleared after success or failure");
assert.ok(researchSource.includes("researchInFlight.delete(key)"),"completed requests must release the in-flight key");
assert.ok(researchSource.includes("items.map(item=>({...item}))"),"concurrent callers must receive independent result objects");
const uncachedStart=html.indexOf("async function researchUncached(query){");
const uncachedEnd=html.indexOf("\n/* 同一クエリの同時実行",uncachedStart);
assert.ok(uncachedStart>=0&&uncachedEnd>uncachedStart,"uncached research implementation should remain available");
const researchUncachedSource=html.slice(uncachedStart,uncachedEnd);
assert.ok(researchUncachedSource.includes("const searchTasks=[wikiSearch(searchTarget),wikidataSearch(searchTarget)]"),"Wikipedia and Wikidata should remain concurrent baseline indexes");
assert.ok(researchUncachedSource.includes("if(scholarlyRequested)searchTasks.push(openAlexSearch(q),crossrefSearch(q))"),"technical queries should also query the scholarly index");
assert.ok(researchUncachedSource.includes("const liveNewsOffset=liveNewsRequested?searchTasks.length:-1;")&&researchUncachedSource.includes("settled[liveNewsOffset]?.status")&&researchUncachedSource.includes("const openAlexOffset=scholarlyRequested?searchTasks.length:-1;")&&researchUncachedSource.includes("settled[openAlexOffset]?.status")&&researchUncachedSource.includes("settled[crossrefOffset]?.status"),"dynamic research-source offsets must preserve correct independent result mapping");
assert.ok(html.includes("OpenAlex（学術文献索引）"),"scholarly records must be clearly labeled");
assert.ok(html.includes("Crossref（書誌メタデータ索引）"),"Crossref records must be clearly labeled as bibliographic metadata");
const openAlexStart=html.indexOf("async function openAlexSearch(query){");
const openAlexEnd=html.indexOf("\nfunction prioritizeScholarlyEvidence",openAlexStart);
assert.ok(openAlexStart>=0&&openAlexEnd>openAlexStart,"OpenAlex source adapter should exist");
const openAlexSource=html.slice(openAlexStart,openAlexEnd);
assert.ok(openAlexSource.includes("publication_date"),"OpenAlex should request publication dates");
assert.ok(openAlexSource.includes("publishedAt"),"OpenAlex records should expose validated publication dates to AI context");
assert.ok(openAlexSource.includes("location.landing_page_url"),"OpenAlex should prefer a publisher landing page when DOI is unavailable");
assert.ok(openAlexSource.includes("location.source?.display_name"),"OpenAlex should preserve journal or venue metadata");
assert.ok(openAlexSource.includes("venueLabel"),"journal metadata should be included in the evidence summary");
assert.ok(researchUncachedSource.includes('verification:"single_source"'),"scholarly metadata must not be mislabeled independently verified");
const scholarlyStart=html.indexOf("function isScholarlyResearchQuery(value){");
const scholarlyEnd=html.indexOf("\nasync function wikidataSearch(query)",scholarlyStart);
assert.ok(scholarlyStart>=0&&scholarlyEnd>scholarlyStart,"scholarly helpers should exist");
const priorityStart=html.indexOf("function prioritizeScholarlyEvidence(items,enabled){");
const priorityEnd=html.indexOf("\nasync function wikidataSearch(query)",priorityStart);
assert.ok(priorityStart>=0&&priorityEnd>priorityStart,"scholarly evidence prioritizer should exist");
const prioritySandbox={};
vm.runInNewContext(html.slice(priorityStart,priorityEnd)+";this.run=prioritizeScholarlyEvidence;",prioritySandbox);
const prioritized=prioritySandbox.run([
 {title:"百科事典1"},{title:"百科事典2"},{title:"百科事典3"},
 {title:"論文",informationType:"scholarly-abstract"}
],true);
assert.equal(prioritized[2].title,"論文","one scholarly result must be included in the top three AI evidence items");
assert.equal(prioritySandbox.run([{title:"A"},{title:"B"}],false).length,2);
const scholarlySandbox={URLSearchParams,Date};
vm.runInNewContext(html.slice(scholarlyStart,scholarlyEnd)+";this.isTechnical=isScholarlyResearchQuery;this.reconstruct=reconstructOpenAlexAbstract;",scholarlySandbox);
assert.equal(scholarlySandbox.isTechnical("エレベーターのロープ疲労寿命"),true);
assert.equal(scholarlySandbox.isTechnical("今日の天気"),false);
assert.equal(scholarlySandbox.reconstruct({"疲労":[2],"ロープ":[0],"寿命":[1]}),"ロープ 寿命 疲労");
assert.equal(scholarlySandbox.reconstruct(null),"");
assert.ok(researchUncachedSource.includes('if(!uniqueResults.length&&settled[1].status===\"fulfilled\")'),"Wikidata should only be used when Wikipedia yields no relevant article");
assert.ok(researchUncachedSource.includes("Wikidata（エンティティ索引・補助情報）"),"Wikidata fallback must be labeled as auxiliary information");
assert.ok(researchUncachedSource.includes('verification:\"single_source\"'),"Wikidata fallback must not be labeled multi-source verified");
assert.ok(researchUncachedSource.includes("独立検証未実施"),"UI status must disclose that independent verification was not performed");
assert.ok(researchUncachedSource.includes('if(!uniqueResults.length&&settled[1].status==="fulfilled")'),"Wikidata should only be used when Wikipedia yields no relevant article");
const inflightSandbox={Map,Promise,cleanResearchQuery:value=>String(value||"").trim(),normalizeText:value=>String(value).toLowerCase(),researchInFlight:new Map(),calls:0};
inflightSandbox.researchUncached=async()=>{inflightSandbox.calls++;await new Promise(resolve=>setTimeout(resolve,5));return [{title:"共有結果"}];};
vm.runInNewContext(researchSource+";this.run=research;",inflightSandbox);
(async()=>{
 const [first,second]=await Promise.all([inflightSandbox.run("同じ質問"),inflightSandbox.run("同じ質問")]);
 assert.equal(inflightSandbox.calls,1,"same-query concurrent requests should invoke the underlying research once");
 assert.equal(first.length,1);assert.equal(second.length,1);
 first[0].title="変更";
 assert.equal(second[0].title,"共有結果","callers must not share mutable result objects");
 assert.equal(inflightSandbox.researchInFlight.size,0,"in-flight entries should be removed after completion");
 const independentSandbox={Map,Promise,cleanResearchQuery:value=>String(value||"").trim(),normalizeText:value=>String(value).toLowerCase(),researchInFlight:new Map(),calls:[]};
 independentSandbox.researchUncached=async query=>{independentSandbox.calls.push(query);await new Promise(resolve=>setTimeout(resolve,5));return [{title:query}];};
 vm.runInNewContext(researchSource+";this.run=research;",independentSandbox);
 const [alpha,beta]=await Promise.all([independentSandbox.run("alpha"),independentSandbox.run("beta")]);
 assert.equal(independentSandbox.calls.length,2,"different queries should run independently");
 assert.equal(alpha[0].title,"alpha");assert.equal(beta[0].title,"beta");
 const failureSandbox={Map,Promise,cleanResearchQuery:value=>String(value||"").trim(),normalizeText:value=>String(value).toLowerCase(),researchInFlight:new Map(),researchUncached:async()=>{throw new Error("expected test failure");}};
 vm.runInNewContext(researchSource+";this.run=research;",failureSandbox);
 await assert.rejects(failureSandbox.run("失敗する質問"),/expected test failure/);
 assert.equal(failureSandbox.researchInFlight.size,0,"failed requests must also release their in-flight key");
})().catch(error=>{console.error(error);process.exitCode=1;});


const extendedAdvice = info.weatherAdvice({ daily: {
 precipitation_probability_max: [10], temperature_2m_max: [22], temperature_2m_min: [12],
 wind_speed_10m_max: [45], uv_index_max: [8], snowfall_sum: [4]
} });
assert.equal(extendedAdvice.length, 3);
assert.ok(extendedAdvice.some(x => x.includes("風が強く")));
assert.ok(extendedAdvice.some(x => x.includes("紫外線")));
assert.ok(extendedAdvice.some(x => x.includes("雪が積もる")));

assert.equal(info.editionFor("アメリカ").code, "US");
assert.equal(info.editionFor("JP").label, "日本");
assert.equal(info.editionFor("フィリピン").code, "PH");
assert.equal(info.editionFor("Brazil").code, "BR");
const kyotoFeeds = info.buildNewsFeeds({ region: "京都市" });
assert.ok(kyotoFeeds.some(feed => feed.id === "google-region" && decodeURIComponent(feed.url).includes("京都市")));
assert.ok(kyotoFeeds.some(feed => feed.id === "google-geo" && decodeURIComponent(feed.url).includes("京都市")));
assert.ok(!kyotoFeeds.some(feed => feed.id === "nhk-main"), "regional feeds must not mix national NHK feeds");
assert.equal(kyotoFeeds.length,2,"regional news should use only region-targeted feeds");
const londonFeeds = info.buildNewsFeeds({ region: "London, UK" });
assert.equal(londonFeeds[0].edition, "GB");
assert.ok(londonFeeds[0].url.includes("London"));
const usFeeds = info.buildNewsFeeds({ region: "アメリカ" });
assert.equal(usFeeds[0].edition, "US");
const jpFeeds = info.buildNewsFeeds({ region: "日本" });
assert.ok(jpFeeds.some(feed => feed.id === "google-JP"));
assert.ok(jpFeeds.some(feed => feed.id === "nhk-main"), "national Japan news may include NHK national feed");

const proxyCalls = [];
const proxySandbox = {
 window: {}, console, Date, Map, Set, Object, String, Number, Array, Math, RegExp, Error,
 AbortController, URLSearchParams, setTimeout, clearTimeout,
 fetch: async (url) => {
  proxyCalls.push(url);
  if (url.startsWith("https://proxy.cors.dev/")) return { ok: true, text: async () => xml };
  throw new Error("direct feed blocked");
 }
};
vm.runInNewContext(source, proxySandbox, { filename: "nemu-living-info-core-v1.js" });
const proxyInfo = proxySandbox.window.NEMU_LIVING_INFO_1;
(async()=>{
 const proxyItems = await proxyInfo.fetchFeed({name:"Mock feed",url:"https://feed.example/rss"},{limit:5,timeoutMs:5000});
 assert.equal(proxyItems.length, 2);
 assert.ok(proxyCalls[0].startsWith("https://proxy.cors.dev/"));
})().catch(error=>{console.error(error);process.exitCode=1;});

assert.ok(html.includes("【かんたん確認①】"), "weather instructions should be user-friendly");
assert.ok(html.includes("【かんたん確認②】"), "news instructions should be user-friendly");
assert.ok(html.includes("記事のタイトルが表示されたら成功"), "news success condition should be explicit");
const testVersion = html.match(/const VERSION="([^"]+)"/)?.[1];
assert.ok(testVersion, "NEMU TEST version constant should exist");
assert.ok(html.includes("<title>NEMU TEST · 3.1167</title>"), "NEMU TEST title should match release");
assert.ok(html.includes("<footer>NEMU TEST · 3.1167</footer>"), "NEMU TEST footer should match release");


// Administrative-area weather resolution must be integrated into the chat weather path.
assert.ok(html.includes('nemu-weather-location-core-v1.js?v=20261230-4'), "weather location core must load before the chat logic");
assert.ok(html.includes("NEMU_WEATHER_LOCATION_CORE_1"), "chat weather resolver must use the location core");
assert.ok(html.includes("const administrativeArea=locationCore?.resolveAdministrativeArea(raw)"), "prefectures and regions must resolve without city geocoding");
assert.ok(html.includes("const prepared=locationCore?.prepareQuery(raw,context)"), "prefecture-qualified city names must be normalized before geocoding");
assert.ok(html.includes("const core=window.NEMU_WEATHER_LOCATION_CORE_1;"), "chat place extraction must use the location core");


assert.ok(html.includes('id="voiceModeButton"'), "chat and voice conversation modes must be selectable");
assert.ok(html.includes("function setVoiceConversationMode(enabled)"), "voice mode switching must be implemented");
assert.ok(html.includes("function startVoiceRecognition()"), "voice recognition session start must be implemented");
assert.ok(html.includes("scheduleVoiceRecognitionRestart(500)"), "voice recognition must restart after NEMU finishes speaking");
assert.ok(html.includes('chat.classList.toggle("voice-mode",voiceConversationMode)'), "voice mode must hide text entry and send controls");
assert.ok(html.includes('document.visibilityState==="hidden"'), "voice recognition must respect Safari background visibility");
assert.ok(html.includes("if(voiceConversationMode&&voiceSessionActive)scheduleVoiceRecognitionRestart(450)"), "stopping speech must restore the listening loop when the session remains active");
const voiceHelperStart=html.indexOf("function shouldRestartVoiceSession(");
const voiceHelperEnd=html.indexOf("function updateVoiceConversationUI(",voiceHelperStart);
assert.ok(voiceHelperStart>=0&&voiceHelperEnd>voiceHelperStart, "voice session restart policy must exist");
const voiceCommandTestSandbox={window:{}};
vm.runInNewContext(html.slice(voiceHelperStart,voiceHelperEnd)+"window.check=shouldRestartVoiceSession;",voiceCommandTestSandbox);
assert.equal(voiceCommandTestSandbox.window.check(true,true,false,false,false),true);
assert.equal(voiceCommandTestSandbox.window.check(false,true,false,false,false),false);
assert.equal(voiceCommandTestSandbox.window.check(true,true,true,false,false),false);
assert.equal(voiceCommandTestSandbox.window.check(true,true,false,true,false),false);
assert.equal(voiceCommandTestSandbox.window.check(true,true,false,false,true),false);


// Voice exit command, news-region parsing, and travel specialist regression coverage.
const newsRegionStart=html.indexOf("function normalizeNewsRegion(value){");
const newsRegionEnd=html.indexOf("function isExplicitNewsRequest(value){",newsRegionStart);
assert.ok(newsRegionStart>=0&&newsRegionEnd>newsRegionStart);
const newsRegionSandbox={window:{}};
vm.runInNewContext(html.slice(newsRegionStart,newsRegionEnd)+"window.extract=extractNewsRegion;window.normalize=normalizeNewsRegion;",newsRegionSandbox);
assert.equal(newsRegionSandbox.window.extract("今日のニュースについて"),"");
assert.equal(newsRegionSandbox.window.extract("京都のニュースを教えて"),"京都");
assert.equal(newsRegionSandbox.window.extract("今日のニュースについて聞くと、先ほどホテルアカオと言いましたよね"),"");
assert.equal(newsRegionSandbox.window.extract("でも先ほどホテルアカオ白浜にあると言いましたよねのニュース"),"");
assert.equal(newsRegionSandbox.window.normalize("でも先ほどホテルアカオ白浜にあると言いましたよね"),"");
assert.equal(newsRegionSandbox.window.normalize("京都"),"京都");
assert.equal(newsRegionSandbox.window.normalize("ホテルアカオ"),"");

const voiceExitStart=html.indexOf("function normalizeVoiceCommandText(value){");
const voiceExitEnd=html.indexOf("function setupMic(){",voiceExitStart);
assert.ok(voiceExitStart>=0&&voiceExitEnd>voiceExitStart);
const voiceExitSandbox={window:{}};
vm.runInNewContext(html.slice(voiceExitStart,voiceExitEnd)+"window.isExit=isVoiceConversationExitCommand;",voiceExitSandbox);
assert.equal(voiceExitSandbox.window.isExit("音声会話終了"),true);
assert.equal(voiceExitSandbox.window.isExit("音声会話を終了して"),true);
assert.equal(voiceExitSandbox.window.isExit("チャットに戻って"),true);
assert.equal(voiceExitSandbox.window.isExit("今日のニュースを教えて"),false);
assert.ok(html.includes('class="chat-action-group"'),"voice and reset controls must remain visible together");
assert.equal((html.match(/id="resetChatButton"/g)||[]).length,1,"reset button id must be unique");
assert.equal((html.match(/id="voiceModeButton"/g)||[]).length,1,"voice mode button id must be unique");
assert.ok(html.includes("function parseWakeWordTranscript(value)"),"Hey NEMU wake-word parser must exist");
assert.ok(html.includes("function armWakeWordFromGesture(event){"),"startup wake listener must arm from first user gesture");
assert.ok(html.includes("let wakeWordArmed=false;"),"wake-word listening must be OFF by default");
assert.ok(html.includes('const region=extractNewsRegion(text)||"日本";'),"generic today-news request must default to Japan");
assert.ok(!html.includes('normalizeNewsRegion(safeRead(WEATHER_LOCATION_KEY,""))'),"news must not inherit weather location");
const voiceModeBlock=html.slice(html.indexOf("function setVoiceConversationMode(enabled){"),html.indexOf("function parseWakeWordTranscript(value)"));
assert.ok(voiceModeBlock.includes("wakeWordArmed=false;"),"leaving voice mode must disable wake-word listening");
assert.ok(!voiceModeBlock.includes("scheduleWakeWordRecognition"),"leaving voice mode must not restart background listening");
assert.ok(html.includes("factualIntegrityContext"),"factual integrity policy must be injected into model prompts");
const skillCatalog=fs.readFileSync("nemu-living-skill-catalog-v3.js","utf8");
assert.ok(skillCatalog.includes('id:"travel"'),"travel specialist skill must be registered");
assert.ok(skillCatalog.includes("旅行・地域観光スペシャリスト"),"travel specialist profile must be available");

const wakeStart=html.indexOf("function parseWakeWordTranscript(value){");
const wakeEnd=html.indexOf("function scheduleWakeWordRecognition(",wakeStart);
assert.ok(wakeStart>=0&&wakeEnd>wakeStart);
const wakeSandbox={};
vm.runInNewContext(html.slice(wakeStart,wakeEnd)+"this.parse=parseWakeWordTranscript;",wakeSandbox);
assert.deepEqual(JSON.parse(JSON.stringify(wakeSandbox.parse("Hey NEMU"))),{detected:true,command:""});
assert.deepEqual(JSON.parse(JSON.stringify(wakeSandbox.parse("Hey NEMU、明日の京都の天気を教えて"))),{detected:true,command:"明日の京都の天気を教えて"});
assert.deepEqual(JSON.parse(JSON.stringify(wakeSandbox.parse("ヘイ ネム、ニュースを教えて"))),{detected:true,command:"ニュースを教えて"});
assert.equal(wakeSandbox.parse("ねえ、別の話").detected,false);

assert.ok(html.includes("voiceExitAnnouncementCompleted=!failed"), "exit announcement completion must be recorded");
assert.ok(html.includes("if(voiceExitAnnouncementCompleted)voiceExitAnnouncementCompleted=false;"), "completed exit audio must not be canceled by the mode shutdown path");

assert.ok(html.includes("function prepareNemuSpeechText(value)"), "speech-only Japanese reading normalization should exist");
assert.ok(html.includes('["尼崎","あまがさき"]'), "known place-name reading should be normalized");


// OpenAlex runtime mapping tests: verify actual metadata transformation, not only source-code markers.
const openAlexStartRuntime=html.indexOf("async function openAlexSearch(query){");
const openAlexEndRuntime=html.indexOf("\nfunction prioritizeScholarlyEvidence",openAlexStartRuntime);
assert.ok(openAlexStartRuntime>=0&&openAlexEndRuntime>openAlexStartRuntime);
const openAlexRuntimeSource=html.slice(openAlexStartRuntime,openAlexEndRuntime);
(async()=>{
 const mockResults=[
  {
   id:"https://openalex.org/W1",
   doi:"https://doi.org/10.1234/nemu-test",
   title:"Elevator rope fatigue study",
   publication_year:2026,
   publication_date:"2026-06-15",
   authorships:[{author:{display_name:"A. Example"}}],
   primary_location:{landing_page_url:"https://publisher.example/paper",source:{display_name:"Journal of Lift Engineering"}},
   abstract_inverted_index:{Fatigue:[0],testing:[1]}
  },
  {
   id:"https://openalex.org/W2",
   doi:null,
   title:"Bearing durability study",
   publication_year:2025,
   publication_date:"2025-11-03",
   authorships:[],
   primary_location:{landing_page_url:"https://publisher.example/bearing",source:{display_name:"Mechanical Review"}},
   abstract_inverted_index:{Bearing:[0],durability:[1]}
  }
 ];
 const runtimeSandbox={
  URLSearchParams,Date,
  fetchTimeout:async()=>({ok:true,json:async()=>({results:mockResults})}),
  reconstructOpenAlexAbstract:index=>Object.keys(index||{}).join(" "),
  date:()=>"2026-12-31T00:00:00.000Z"
 };
 vm.runInNewContext(openAlexRuntimeSource+";this.run=openAlexSearch;",runtimeSandbox);
 const records=await runtimeSandbox.run("elevator rope fatigue");
 assert.equal(records.length,2);
 assert.equal(records[0].source,"https://doi.org/10.1234/nemu-test");
 assert.equal(records[0].doi,"10.1234/nemu-test");
 assert.equal(records[0].publishedAt,"2026-06-15");
 assert.equal(records[0].venue,"Journal of Lift Engineering");
  assert.match(records[0].summary,/A\. Example/);
 assert.match(records[0].summary,/掲載誌：Journal of Lift Engineering/);
 assert.equal(records[1].source,"https://publisher.example/bearing");
 assert.equal(records[1].publishedAt,"2025-11-03");
 assert.equal(records[1].verification,"single_source");
 console.log("NEMU OpenAlex runtime metadata tests passed");
})().catch(error=>{console.error(error);process.exitCode=1;});

/* Crossref runtime mapping and DOI-based bibliographic comparison. */
const crossrefStart=html.indexOf("async function crossrefSearch(query){");
const crossrefEnd=html.indexOf("async function openAlexSearch(query){",crossrefStart);
assert.ok(crossrefStart>=0&&crossrefEnd>crossrefStart,"Crossref search and metadata comparison helpers must exist");
const crossrefRuntimeSource=html.slice(crossrefStart,crossrefEnd);
(async()=>{
 const crossrefPayload={message:{items:[
  {DOI:"10.1234/nemu-test",title:["Elevator rope fatigue study"],published:{"date-parts":[[2026,6,15]]},publisher:"Example Publisher","container-title":["Journal of Lift Engineering"],author:[{given:"A.",family:"Example"}],URL:"https://publisher.example/paper"},
  {DOI:"10.9999/different",title:["Different paper"],published:{"date-parts":[[2025]]},publisher:"Other Publisher","container-title":["Other Journal"],author:[],URL:"https://publisher.example/other"},
  {DOI:"10.8888/year-only",title:["Year only paper"],published:{"date-parts":[[2024]]},publisher:"Year Publisher","container-title":["Year Journal"],author:[],URL:"https://publisher.example/year"}
 ]}};
 const sandbox={URLSearchParams,Date,fetchTimeout:async()=>({ok:true,json:async()=>crossrefPayload})};
 vm.runInNewContext(crossrefRuntimeSource+";this.search=crossrefSearch;this.compare=compareScholarlyMetadata;",sandbox);
 const records=await sandbox.search("elevator rope fatigue");
 assert.equal(records.length,3);
 assert.equal(records[0].doi,"10.1234/nemu-test");
 assert.equal(records[0].publishedAt,"2026-06-15");
 assert.equal(records[0].publisher,"Example Publisher");
 assert.equal(records[2].publicationYear,2024);
 assert.equal(records[2].publishedAt,"","year-only metadata must not be converted into a fabricated January 1 date");
 const base={doi:"10.1234/nemu-test",title:"Elevator rope fatigue study",publicationYear:2026,source:"https://doi.org/10.1234/nemu-test"};
 const matched=sandbox.compare(base,records);
 assert.equal(matched.metadataCrossCheck,"bibliographic-match");
 assert.equal(matched.metadataCrossCheckDetails.doiMatch,true);
 const mismatch=sandbox.compare({...base,title:"A different title"},records);
 assert.equal(mismatch.metadataCrossCheck,"bibliographic-difference");
 assert.equal(sandbox.compare({...base,doi:"10.0000/missing"},records).metadataCrossCheck,"crossref-no-match");
 const partial=sandbox.compare({...base,publicationYear:null},records);
 assert.equal(partial.metadataCrossCheck,"bibliographic-partial-match","missing publication year must not be reported as a full bibliographic match");
 assert.equal(partial.metadataCrossCheckDetails.yearComparable,false);
 const yearMismatch=sandbox.compare({...base,publicationYear:2024},records);
 assert.equal(yearMismatch.metadataCrossCheck,"bibliographic-difference","different publication years must be flagged");

 console.log("NEMU Crossref runtime metadata tests passed");
})().catch(error=>{console.error(error);process.exitCode=1;});

const googleHtml = '<a href="https://example.org/person"><h3>Example Person - Official Profile</h3></a><div>Example Person was born on 12 March 1980.</div>';
const googleRows = info.parseSearchResults(googleHtml,"Google Search",10);
assert.equal(googleRows.length,1);
assert.equal(googleRows[0].source,"https://example.org/person");
assert.match(googleRows[0].title,/Example Person/);
const bingHtml = '<li class="b_algo"><h2><a href="https://example.net/about">Example Company</a></h2><p>Company profile and history.</p></li>';
const bingRows = info.parseSearchResults(bingHtml,"Bing Search",10);
assert.equal(bingRows.length,1);
assert.equal(bingRows[0].source,"https://example.net/about");
const ddgHtml = '<a class="result__a" href="https://duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fabout">Example Topic</a>';
const ddgRows = info.parseSearchResults(ddgHtml,"DuckDuckGo Search",10);
assert.equal(ddgRows.length,1);
assert.equal(ddgRows[0].source,"https://example.com/about");
const markdownRows=info.parseSearchResults("[Example Topic](https://example.com/topic)\\n[Another useful result](https://another.example/page)","Google Search",10);
assert.equal(markdownRows.length,2);
assert.equal(markdownRows[0].source,"https://example.com/topic");
const jinaRows=info.parseJinaSearchResults("Title: Official profile\nURL Source: https://example.org/profile\nMarkdown Content: Official biography and details.\n\nTitle: Research page\nURL Source: https://research.example/paper\nMarkdown Content: Abstract and findings.",10);
assert.equal(jinaRows.length,2);
assert.equal(jinaRows[0].source,"https://example.org/profile");
assert.equal(jinaRows[0].searchProvider,"Jina Search");

assert.equal(info.buildSearchProviderUrls("test query").length,3);
const extracted = info.extractPageContent('<html><head><title>Example page</title><meta name="description" content="Useful summary"></head><body><nav>Menu</nav><main><h1>Example heading</h1><p>This is a sufficiently long paragraph containing useful information that can be extracted from a page.</p><script>ignore this</script></main></body></html>',"https://example.com");
assert.equal(extracted.title,"Example page");
assert.match(extracted.summary,/sufficiently long paragraph/);
assert.doesNotMatch(extracted.summary,/ignore this/);
assert.ok(html.includes("info.searchWeb(q"),"general research should use browser-style search engine results");
assert.ok(html.includes("info.fetchPage(row.source"),"general research should open result pages and extract their content");
assert.ok(html.includes("const rssPageCandidates=[...uniquePages.values()].filter(row=>String(row.searchProvider||\"\").includes(\"RSS\")).slice(0,4)"),"RSS article pages must receive dedicated fetch slots even when search results fill the candidate list");
assert.ok(html.includes("conversationStage=\"回答文の生成\""),"conversation failures must retain the processing stage");
assert.ok(html.includes("const evidenceFallback=requiresExternalResearch&&Array.isArray(sources)&&sources.length?formatResearchEvidenceFallback(text,sources):\"\""),"a response-generation error must fall back to the acquired evidence instead of discarding it");

const datedPage = info.extractPageContent('<html><head><title>Dated article</title><meta property="article:published_time" content="2026-12-31T10:30:00+09:00"></head><body><main><p>This article has enough readable content to be extracted for verification and source review.</p></main></body></html>',"https://example.com/news");
assert.equal(datedPage.publishedAt,"2026-12-31T01:30:00.000Z");

// Regression: catch must be able to read the evidence array after a failed turn.
const sendMessageStart=html.indexOf("async function sendMessage(){");
const sendMessageEnd=html.indexOf("\n/* =========================================\n   CHARACTER / EMOTION",sendMessageStart);
assert.ok(sendMessageStart>=0&&sendMessageEnd>sendMessageStart,"sendMessage source must be available");
const sendMessageSource=html.slice(sendMessageStart,sendMessageEnd);
assert.ok(sendMessageSource.indexOf("let sources=[];")<sendMessageSource.indexOf("try{"),"research sources must be declared outside try so catch recovery can access them");
assert.ok(sendMessageSource.includes("const evidenceFallback=requiresExternalResearch&&Array.isArray(sources)&&sources.length?formatResearchEvidenceFallback(text,sources):\"\""),"catch recovery must safely inspect acquired evidence");
assert.ok(sendMessageSource.includes('addMessage(fallback,"bot",sources,null,text)'),"catch fallback must pass acquired sources to the message renderer so links remain visible");
assert.ok(html.includes("function snapshotResearchSources(items){"),"research source snapshots must be retained with chat history");
assert.ok(sendMessageSource.includes("sources:snapshotResearchSources(sources)"),"successful research replies must persist their source links in history");
assert.ok(sendMessageSource.includes("sources:snapshotResearchSources(sources)"),"failed research replies must persist their source links in history");

// Regression: normal successful replies must persist source snapshots, not only render them transiently.
const normalReplyHistoryPushes=[...sendMessageSource.matchAll(/history\.push\(\{role:"bot",text:reply,prompt:text,date:date\(\),sources:snapshotResearchSources\(sources\)\}\)/g)];
assert.ok(normalReplyHistoryPushes.length>=2,"image and normal replies must persist their exact source snapshots");
assert.ok(sendMessageSource.indexOf('addMessage(reply,"bot",sources,null,text)')<normalReplyHistoryPushes[normalReplyHistoryPushes.length-1].index,"normal reply must persist sources after rendering the answer");
assert.ok(html.includes("const evidenceAgreement=analyzeResearchEvidenceAgreement(sources,text)"),"answer generation must inspect cross-source date and quantity conflicts");
assert.ok(html.includes("【複数資料の不一致検出】"),"detected evidence conflicts must be surfaced to the answer model");

assert.ok(!html.includes('?"\\\\n【複数資料の不一致検出】'),"evidence conflict context must use actual line breaks rather than escaped backslash text");

test("Web検索はGoogleを第一経路とし、失敗時にJinaと代替検索へフォールバックする",()=>{
 const start=source.indexOf("async function searchWeb(query,options={})");
 const end=source.indexOf("\n function extractPageContent",start);
 assert.ok(start>=0&&end>start);
 const search=source.slice(start,end);
 assert.ok(search.indexOf('provider==="Google Search"')<search.indexOf("searchJina(query"));
 assert.match(search,/Google検索を第一経路/);
 assert.match(search,/fallbackProviders=providers\.filter/);
 assert.match(search,/Jina Search/);
});
