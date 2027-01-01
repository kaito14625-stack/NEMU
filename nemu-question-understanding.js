/* NEMU generic question understanding — domain-neutral, multi-form intent analysis. */
(function(root,factory){
 const api=factory();
 if(typeof module==="object"&&module.exports)module.exports=api;
 if(root)root.NEMU_QUESTION_UNDERSTANDING_1=api;
})(typeof window!=="undefined"?window:globalThis,function(){
 "use strict";
 const norm=v=>String(v||"").normalize("NFKC").replace(/[「」『』"]/g,"").replace(/\\s+/g," ").trim();
 const stripLead=v=>String(v||"").replace(/^(?:ねえ|ねぇ|ちょっと|ちなみに|ところで|すみません|教えてください|教えて|質問です)[、,：:\\s]*/,"").trim();
 function extractSubject(t){
  let s=stripLead(t).replace(/[？?。!！]+$/g,"").trim();
  const patterns=[
   /^(.+?)(?:について|に関して)(?:は)?(?:教えて|説明して|解説して|知りたい|調べて|確認して|まとめて|詳しく|簡単に|具体的に|何|どう|どんな|どのよう|[？?]|$)/,
   /^(.+?)(?:とは何|とは|って何|って誰|ってどんな|ってどういう)/,
   /^(.+?)(?:の意味|の由来|の仕組み|の原因|の理由|の方法|の手順|の違い|の特徴|の歴史|の価格|の性能|の結果|の所在地|の生年月日|の年齢|の発売日|の定義|の概要)(?:は|を|が|について|$)/,
   /^(.+?)(?:は誰|は何|はいつ|はどこ|はいくら|は何歳|は何年|は何人|はどう|はなぜ|はどのよう)/,
   /^(.+?)(?:を|が)(?:教えて|説明して|解説して|調べて|確認して|比較して|要約して|翻訳して|作って|計算して|解決して|直して|修正して)/
  ];
  for(const re of patterns){const m=s.match(re);if(m&&m[1]){const v=m[1].replace(/(?:について|に関して)$/,"").trim();if(v.length>=2&&v.length<=140)return v;}}
  return "";
 }
 function analyze(input){
  const raw=norm(input),t=raw.toLowerCase();
  if(!t)return {speechAct:"empty",requiresResearch:false,subject:"",confidence:1,cues:[]};
  const cues=[];
  const greeting=/^(?:おはよう|こんにちは|こんばんは|やあ|どうも|お疲れ(?:さま)?|おやすみ)(?:ございます|なさい)?[！!。〜～ ]*$/.test(raw);
  const emotional=/(?:つらい|辛い|しんどい|疲れた|悲しい|寂しい|不安|怖い|悔しい|嬉しい|腹が立つ|落ち込んだ|限界)/.test(raw);
  const opinion=/(?:どう思う|あなたの意見|感想を聞かせて|どっちが好き|おすすめはどれ|私に合うのは)/.test(raw);
  const freshness=/(?:最新|今日|きょう|現在|今の|直近|速報|今年の|今週|今月|いま時点|現時点|営業中|空席|在庫|価格|株価|為替|天気|ニュース|運行状況)/.test(raw);
  const factWords=/(?:生年月日|誕生日|年齢|出身|本名|経歴|プロフィール|所在地|住所|営業時間|料金|価格|発売日|仕様|スペック|性能|定義|意味|由来|仕組み|原理|原因|理由|歴史|結果|記録|規格|法令|基準|統計|データ|事実|根拠|出典|違い|比較|一覧|概要|特徴|用途|方法|手順|条件|場所|人数|数量|割合|確率|何歳|何年|何人|何円|いくら|どこ|いつ|誰|なぜ|どうして|どのよう|何が|何を|何ですか|何でしょう)/.test(raw);
  const requestVerb=/(?:教えて|説明して|解説して|知りたい|調べて|検索して|確認して|根拠を示して|出典を付けて|比較して|違いを|まとめて|要約して|翻訳して|計算して|分析して|評価して|検証して|整理して|列挙して|紹介して|作って|考えて|提案して|選んで|直して|修正して|解決して|手順を|方法を)/.test(raw);
  const interrogative=/(?:[？?]|ですか(?:ね)?$|でしょうか$|ますか$|なの\?$|かな\?$|だっけ\?$|かどうか|教えて(?:ください)?$|知りたい$|調べて(?:ください)?$|確認して(?:ください)?$)/.test(raw);
  const explanatory=/(?:とは|って何|どういう|どのような|について|に関して|の仕組み|の意味|の原因|の理由|の違い|の方法|の手順)/.test(raw);
  const compare=/(?:比較|違い|どちら|どっち|優劣|メリット|デメリット|長所|短所)/.test(raw);
  const procedural=/(?:どうすれば|どうしたら|どう.{0,8}(?:すれば|したら)|やり方|方法|手順|設定方法|作り方|直し方|解決方法)/.test(raw);
  const task=/(?:作って|作成して|書いて|まとめて|翻訳して|計算して|設計して|修正して|直して|実装して|計画して|予約して|送って|登録して)/.test(raw);
  const creative=/(?:物語|小説|詩を|歌詞|アイデア|ネーミング|創作|架空の|想像して)/.test(raw);
  const explicitSearch=/(?:調べて|検索して|確認して|検証して|根拠|出典|事実確認)/.test(raw);
  const subjectiveOnly=opinion||emotional||greeting;
  const factRequest=!subjectiveOnly&&(freshness||explicitSearch||procedural||factWords&&(interrogative||requestVerb||explanatory)||interrogative&&explanatory);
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
  if(factRequest)cues.push("fact-request");
  if(freshness)cues.push("freshness");
  if(explicitSearch)cues.push("explicit-search");
  if(compare)cues.push("comparison");
  if(procedural)cues.push("procedure");
  if(task)cues.push("task");
  return {
   speechAct,
   requiresResearch:!!factRequest,
   subject,
   freshness:!!freshness,
   interrogative:!!interrogative,
   requestVerb:!!requestVerb,
   comparison:!!compare,
   procedural:!!procedural,
   creative:!!creative,
   emotional:!!emotional,
   subjective:!!opinion||!!emotional,
   answerShape:compare?"comparison":procedural?"steps":/(?:何歳|生年月日|誕生日|いつ|何年|いくら|何人|どこ)/.test(raw)?"direct-fact":task?"deliverable":explanatory?"explanation":"conversational",
   confidence:factRequest?(subject?.length?0.9:0.78):interrogative?0.76:0.62,
   cues
  };
 }
 function selfTest(){
  const cases=[
   ["友近 由紀子の生年月日は？",true,"友近 由紀子"],
   ["量子コンピューターについて詳しく説明してください",true,"量子コンピューター"],
   ["なぜ空は青いの？",true,""],
   ["この2つの製品の違いを教えて",true,""],
   ["シーブ溝の摩耗をどう評価すればいい？",true,""],
   ["今日の大阪の天気は？",true,""],
   ["あなたはどう思う？",false,""],
   ["今日は疲れた",false,""],
   ["おやすみ",false,""],
   ["この文章を英語に翻訳して",false,""]
  ];
  return cases.map(([q,expected,subject])=>{const x=analyze(q);return {query:q,ok:x.requiresResearch===expected&&(!subject||x.subject===subject),actual:x.requiresResearch,subject:x.subject};});
 }
 return {version:"1.0.0",analyze,extractSubject,selfTest};
});
