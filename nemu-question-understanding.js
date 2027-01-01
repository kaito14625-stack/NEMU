/* NEMU generic question understanding — intent routing and evidence policy. */
(function(root,factory){
 const api=factory();
 if(typeof module==="object"&&module.exports)module.exports=api;
 if(root)root.NEMU_QUESTION_UNDERSTANDING_1=api;
})(typeof window!=="undefined"?window:globalThis,function(){
 "use strict";
 const norm=v=>String(v||"").normalize("NFKC").replace(/[「」『』"]/g,"").replace(/\s+/g," ").trim();
 const stripLead=v=>String(v||"").replace(/^(?:ねえ|ねぇ|ちょっと|ちなみに|ところで|すみません|教えてください|教えて|質問です)[、,：:\s]*/,"").trim();
 function extractSubject(input){
  let s=stripLead(input).replace(/[？?。!！]+$/g,"").trim();
  const patterns=[
   /^(.+?)(?:について|に関して)(?:は)?(?:教えて|説明して|解説して|知りたい|調べて|確認して|まとめて|詳しく|簡単に|具体的に|何|どう|どんな|どのよう|[？?]|$)/,
   /^(.+?)(?:とは何|とは|って何|って誰|ってどんな|ってどういう)/,
   /^(.+?)(?:の意味|の由来|の仕組み|の原因|の理由|の方法|の手順|の違い|の特徴|の歴史|の価格|の性能|の結果|の所在地|の生年月日|の年齢|の発売日|の定義|の概要|の用途|の条件)(?:は|を|が|について|$)/,
   /^(.+?)(?:は誰|は何|はいつ|はどこ|はいくら|は何歳|は何年|は何人|はどう|はなぜ|はどのよう)/,
   /^(.+?)(?:を|が)(?:(?:\d+|一|二|三|四|五|六|七|八|九|十|何)?(?:人|つ|個|件|点|項目))?(?:あげて|挙げて|列挙して|並べて|紹介して|教えて|説明して|解説して|調べて|確認して|比較して|要約して|分析して|検証して)/
  ];
  for(const re of patterns){const m=s.match(re);if(m&&m[1]){const v=m[1].replace(/(?:について|に関して)$/,"").trim();if(v.length>=2&&v.length<=140)return v;}}
  return "";
 }
 function classifyRequestedAttribute(input){
  const q=norm(input).toLowerCase();
  if(/(?:計算|確認|評価|測定|算出|実施).{0,8}(?:方法|手順)|(?:方法|手順)/.test(q))return "method";
  const rules=[
   ["birthdate",/生年月日|誕生日|いつ生まれ/],["age",/年齢|何歳/],
   ["origin",/出身地|出身は|どこの出身/],["real-name",/本名|実名/],
   ["career",/経歴|職歴|キャリア/],["affiliation",/所属|勤務先|在籍/],
   ["occupation",/職業|何をしている人|何者/],["location",/所在地|住所|どこにある|どこに位置/],
   ["price",/価格|値段|料金|いくら|何円/],["release-date",/発売日|公開日|リリース日|施行日|開始日/],
   ["specification",/仕様|スペック|定格/],["performance",/性能|能力|処理速度/],["duration",/期間|耐用年数|寿命|何日間|何年間/],["capacity",/容量|定員|収容人数|最大荷重|積載量/],["safety",/安全性|危険性|リスク|事故率/],["material",/材質|材料|素材/],["author",/作者|著者|作詞|作曲/],["award",/受賞|賞を取|優勝/],
   ["definition",/定義|とは何|って何|何ですか/],["meaning",/意味|どういう意味/],
   ["cause",/原因|理由|なぜ|どうして/],["mechanism",/仕組み|原理|どう動く/],
   ["history",/歴史|沿革/],["result",/結果|成績|記録/],["standard",/規格|法令|基準/],
   ["hours",/営業時間|何時から|何時まで/],["statistics",/統計|割合|確率|何人|何件|何％/],
   ["comparison",/違い|比較|どちら|どっち/],["method",/方法|手順|やり方|どうすれば/]
  ];
  return rules.find(([,re])=>re.test(q))?.[0]||"general";
 }
 function extractRequestedAspects(input){
  const q=norm(input);
  const rules=[["birthdate",/生年月日|誕生日|いつ生まれ/],["age",/年齢|何歳/],["origin",/出身地|出身は|どこの出身/],["career",/経歴|職歴|キャリア/],["affiliation",/所属|勤務先|在籍/],["location",/所在地|住所|どこにある/],["price",/価格|値段|料金|いくら|何円/],["release-date",/発売日|公開日|リリース日/],["specification",/仕様|スペック|定格/],["performance",/性能|能力|処理速度/],["capacity",/容量|定員|収容人数|最大荷重/],["safety",/安全性|危険性|リスク/],["material",/材質|材料|素材/],["author",/作者|著者|作詞|作曲/],["award",/受賞|賞を取|優勝/],["definition",/定義|とは何|って何/],["meaning",/意味|どういう意味/],["cause",/原因|理由|なぜ|どうして/],["mechanism",/仕組み|原理|どう動く/],["history",/歴史|沿革/],["result",/結果|成績|記録/],["standard",/規格|法令|基準/],["hours",/営業時間|何時から|何時まで/],["statistics",/統計|割合|確率|何人|何件|何％/],["comparison",/違い|比較|どちら|どっち/],["method",/方法|手順|やり方|どうすれば/]];
  const attributes=rules.filter(([,re])=>re.test(q)).map(([name])=>name);
  const parts=q.split(/(?:[。！？?;；\n]+|、(?:また|さらに|加えて)|(?:また|さらに|加えて|それと))/).map(x=>x.trim()).filter(x=>x.length>=3);
  const actionable=parts.length>1?parts:parts.filter(x=>/(?:教えて|説明|解説|調べ|確認|比較|まとめ|知りたい|何|誰|いつ|どこ|いくら|なぜ|どう|方法|手順|生年月日|年齢|価格|性能|仕組み|原因|理由|出身|経歴|所在地|仕様|違い)/.test(x));
  return {attributes:[...new Set(attributes)],parts:actionable.length>1?actionable.slice(0,6):[]};
 }
 function analyze(input){
  const raw=norm(input),lower=raw.toLowerCase();
  if(!raw)return {speechAct:"empty",mode:"conversation",requiresResearch:false,subject:"",confidence:1,cues:[],answerShape:"conversational",evidencePolicy:"none"};
  const cues=[];
  const greeting=/^(?:おはよう|こんにちは|こんばんは|やあ|どうも|お疲れ(?:さま)?|おやすみ)(?:ございます|なさい)?[！!。〜～ ]*$/.test(raw);
  const emotional=/(?:つらい|辛い|しんどい|疲れた|悲しい|寂しい|不安|怖い|悔しい|嬉しい|腹が立つ|落ち込んだ|限界)/.test(raw);
  const opinion=/(?:どう思う|あなたの意見|感想を聞かせて|どっちが好き|おすすめはどれ|私に合うのは|あなたならどうする)/.test(raw);
  /* 日付語だけでは検索しない。「今日どうだった？」などの日常会話を除外し、
     天気・ニュース・価格・試合結果など外部で変動する対象と結び付いた場合に限る。 */
  const freshness=/(?:最新(?:情報|の|版|結果|ニュース)?|速報|直近の|現時点|いま時点|営業中|空席|在庫|株価|為替|天気|ニュース|運行状況|予約状況)|(?:(?:今日|きょう|昨日|きのう|昨夜|今朝|今週|今月|今年|現在|今の)(?:の)?(?:天気|ニュース|出来事|株価|為替|相場|試合|結果|流行語|漢字|受賞|運行状況|営業時間|在庫|価格))/.test(raw);
  const factWords=/(?:生年月日|誕生日|年齢|出身|本名|経歴|プロフィール|所在地|住所|営業時間|料金|価格|発売日|仕様|スペック|性能|定義|意味|由来|仕組み|原理|原因|理由|歴史|結果|記録|規格|法令|基準|統計|データ|事実|根拠|出典|違い|比較|一覧|概要|特徴|用途|方法|手順|条件|場所|人数|数量|割合|確率|何歳|何年|何人|何円|いくら|どこ|いつ|誰|なぜ|どうして|どのよう|何が|何を|何ですか|何でしょう|how|why|what|when|where|who|which|how much|how many)/i.test(raw);
  const compactListText=raw.replace(/\\s/g,"");
  const requestedItemCountMatch=compactListText.match(/([0-9]+|一|二|三|四|五|六|七|八|九|十)(人|つ|個|件|点|項目)/);
  const listVerb=["あげて","挙げて","列挙して","並べて","一覧にして","リストアップして"].some(v=>raw.includes(v));
  const listingRequest=listVerb||((raw.includes("紹介して")||raw.includes("紹介してください"))&&!!requestedItemCountMatch);
  const japaneseCounts={一:1,二:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9,十:10};
  const requestedItemCount=listingRequest?(requestedItemCountMatch?(Number(requestedItemCountMatch[1])||japaneseCounts[requestedItemCountMatch[1]]||0):3):0;
  const requestVerb=/(?:教えて|説明して|解説して|知りたい|調べて|検索して|確認して|根拠を示して|出典を付けて|比較して|違いを|まとめて|要約して|分析して|評価して|検証して|整理して|列挙して|紹介して|提案して|選んで|手順を|方法を|あげて|挙げて|tell me|explain|find out|look up|check|compare|summari[sz]e|analy[sz]e)/i.test(raw);
  const interrogative=/(?:[？?]|ですか(?:ね)?$|でしょうか$|ますか$|なの\?$|かな\?$|だっけ\?$|かどうか|教えて(?:ください)?$|知りたい$|調べて(?:ください)?$|確認して(?:ください)?$|\b(?:what|why|when|where|who|which|how)\b)/i.test(raw);
  const explanatory=/(?:とは|って何|どういう|どのような|について|に関して|の仕組み|の意味|の原因|の理由|の違い|の方法|の手順|about|what is|how does|why does)/i.test(raw);
  const compare=/(?:比較|違い|どちら|どっち|優劣|メリット|デメリット|長所|短所|compare|difference|versus|\bvs\b)/i.test(raw);
  const procedural=/(?:どうすれば|どうしたら|どう.{0,8}(?:すれば|したら)|やり方|方法|手順|設定方法|作り方|直し方|解決方法|how to|steps to)/i.test(raw);
  const task=/(?:作って|作成して|書いて|まとめて|翻訳して|訳して|計算して|設計して|修正して|直して|実装して|計画して|予約して|送って|登録して|draft|write|translate|rewrite|calculate|create|build|implement)/i.test(raw);
  const suppliedContentTransform=/(?:この文章|次の文章|以下の文|この文|この内容|下記|次のテキスト).{0,30}(?:翻訳|要約|言い換え|校正|添削|書き直し)/.test(raw)||/(?:translate|rewrite|proofread|summari[sz]e)\s+(?:this text|the following|the text below)/i.test(raw);
  const creative=/(?:物語|小説|詩を|歌詞|アイデア|ネーミング|創作|架空の|想像して|story|poem|fiction|brainstorm)/i.test(raw);
  const explicitSearch=/(?:調べて|検索して|確認して|検証して|根拠|出典|事実確認|research|search for|verify|source)/i.test(raw);
  const causalQuestion=/(?:なぜ|どうして|原因は|理由は|どういう仕組み|なぜなら|why\b|how come)/i.test(raw)&& (interrogative||requestVerb||/[？?]/.test(raw));
  const subjectiveOnly=opinion||emotional||greeting;
  const contentTransformOnly=suppliedContentTransform&&!freshness&&!explicitSearch;
  const factRequest=!subjectiveOnly&&!contentTransformOnly&&(
   freshness||explicitSearch||
   (factWords&&(interrogative||requestVerb||explanatory||compare||procedural))||
   (listingRequest&&!task)||
   (explanatory&&requestVerb&&!task)||
   (causalQuestion&&!task)||
   (procedural&&!task)||
   (interrogative&&explanatory&&!task)
  );
  let speechAct="conversation";
  if(greeting)speechAct="greeting";
  else if(emotional)speechAct="emotional-support";
  else if(opinion)speechAct="opinion";
  else if(compare)speechAct="compare";
  else if(procedural)speechAct="how-to";
  else if(creative)speechAct="creative";
  else if(task)speechAct="task";
  else if(requestVerb)speechAct="request";
  else if(interrogative)speechAct="question";
  const subject=extractSubject(raw);
  const requestedAttribute=classifyRequestedAttribute(raw);
  const requestedAspects=extractRequestedAspects(raw);
  if(factRequest)cues.push("fact-request");
  if(freshness)cues.push("freshness");
  if(explicitSearch)cues.push("explicit-search");
  if(compare)cues.push("comparison");
  if(listingRequest)cues.push("listing-request");
  if(procedural)cues.push("procedure");
  if(task)cues.push("task");
  if(causalQuestion)cues.push("causal-question");
  if(suppliedContentTransform)cues.push("user-supplied-content-transform");
  const mode=factRequest?"research":creative?"creative":task||procedural?"task":opinion?"opinion":emotional?"support":"conversation";
  const answerShape=listingRequest?"list":compare?"comparison":procedural?"steps":/(?:何歳|生年月日|誕生日|いつ|何年|いくら|何人|どこ|\b(?:what|when|where|who|how much|how many)\b)/i.test(raw)?"direct-fact":task?"deliverable":explanatory?"explanation":"conversational";
  return {
   speechAct,mode,requiresResearch:!!factRequest,subject,requestedAttribute,requestedAttributes:requestedAspects.attributes,requestedParts:requestedAspects.parts,
   freshness:!!freshness,interrogative:!!interrogative,requestVerb:!!requestVerb,
   comparison:!!compare,procedural:!!procedural,creative:!!creative,
   emotional:!!emotional,subjective:!!opinion||!!emotional,
   answerShape,requestedItemCount,confidence:factRequest?(subject?.length?0.94:0.82):interrogative?0.78:0.64,
   evidencePolicy:factRequest?"external-evidence-required":"no-external-evidence-required",
   mustAbstainIfUnverified:!!factRequest,
   cues
  };
 }
 function selfTest(){
  const cases=[
   ["友近 由紀子の生年月日は？",true,"友近 由紀子"],
   ["量子コンピューターについて詳しく説明してください",true,"量子コンピューター"],
   ["エレベーターの仕組みについて教えてください",true,"エレベーターの仕組み"],
   ["生成AIについて教えて",true,"生成AI"],
   ["なぜ空は青いの？",true,""],
   ["この2つの製品の違いを教えて",true,""],
   ["シーブ溝の摩耗をどう評価すればいい？",true,""],
   ["今日の大阪の天気は？",true,""],
   ["今日のニュースを教えて",true,""],
   ["今年の流行語大賞は？",true,""],
   ["日本の首都はどこですか",true,"日本の首都"],
   ["What is the capital of Japan?",true,""],
   ["あなたはどう思う？",false,""],
   ["今日は疲れた",false,""],
   ["今日どうだった？",false,""],
   ["今日何してた？",false,""],
   ["今何してる？",false,""],
   ["最近どう？",false,""],
   ["おやすみ",false,""],
   ["この文章を英語に翻訳して",false,""],
   ["この文章を短く要約して",false,""],
   ["この計算をして：12×13",false,""],
   ["安土桃山時代の偉人を三人あげて",true,"安土桃山時代の偉人"],
   ["日本の観光地を5つ挙げて",true,"日本の観光地"],
   ["歴史上の女性を三人紹介して",true,"歴史上の女性"]
  ];
  return cases.map(([q,expected,subject])=>{const x=analyze(q);return {query:q,ok:x.requiresResearch===expected&&(!subject||x.subject===subject),actual:x.requiresResearch,subject:x.subject};});
 }
 return {version:"1.2.0",analyze,extractSubject,selfTest};
});
