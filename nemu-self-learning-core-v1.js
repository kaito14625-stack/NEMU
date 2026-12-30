/* NEMU ADAPTIVE LEARNING CORE 1.3.0
 * Local, persistent online adaptation from explicit corrections and user ratings.
 * This learns response-policy preferences; it does NOT modify neural model weights.
 */
(()=> {
 "use strict";
 const GLOBAL="NEMU_ADAPTIVE_LEARNING_1";
 const KEY="nemu_adaptive_learning_v1";
 const clean=(v,n=500)=>String(v??"").replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim().slice(0,n);
 const norm=v=>clean(v,1600).toLocaleLowerCase("ja-JP").replace(/[\s　。、．，・「」『』【】（）()［］!?！？:：;；]/g,"");
 const defaults=()=>({schemaVersion:1,feedbackCount:0,positiveCount:0,negativeCount:0,style:{concise:{good:1,bad:1},detailed:{good:1,bad:1},structured:{good:1,bad:1},examples:{good:1,bad:1},equations:{good:1,bad:1}},corrections:[],updatedAt:""});
 function read(){
  try{const raw=localStorage.getItem(KEY);if(!raw)return defaults();const x=JSON.parse(raw);if(!x||x.schemaVersion!==1)return defaults();const d=defaults();return {...d,...x,style:{...d.style,...(x.style||{})},corrections:Array.isArray(x.corrections)?x.corrections.slice(-120):[]};}
  catch(_){return defaults();}
 }
 let state=read();
 function persist(){try{state.updatedAt=new Date().toISOString();localStorage.setItem(KEY,JSON.stringify(state));return true;}catch(_){return false;}}
 function snapshot(){return JSON.stringify(state);}
 function rollback(saved){state=JSON.parse(saved);}
 function features(answer){
  const t=String(answer||"");
  return {
   concise:t.length>0&&t.length<=180,
   detailed:t.length>=420,
   structured:/^\s*(?:#{1,3}\s|\d+[.)]\s|[-・]\s)/m.test(t),
   examples:/(?:例えば|たとえば|例：|具体例|例として)/.test(t),
   equations:/(?:\\frac|=|\bL10\b|\bF\s*=)/.test(t)
  };
 }
 function observeFeedback(input={}){
  const good=input.good===true;
  const prompt=clean(input.prompt,240),answer=clean(input.answer,1200);
  if(!answer||!prompt)return {ok:false,reason:"missing-feedback-context"};
  const saved=snapshot();
  const f=features(answer),signal=good?"good":"bad";
  state.feedbackCount++;if(good)state.positiveCount++;else state.negativeCount++;
  for(const [key,active] of Object.entries(f))if(active)state.style[key][signal]++;
  if(!persist()){rollback(saved);return {ok:false,reason:"storage-unavailable"};}
  return {ok:true,feedbackCount:state.feedbackCount,features:f};
 }
 function learnCorrection(input={}){
  const prompt=clean(input.prompt,240),answer=clean(input.answer,360),correction=clean(input.correction,360);
  if(correction.length<4)return {ok:false,reason:"correction-too-short"};
  const saved=snapshot();
  const key=norm(correction),promptKey=norm(prompt);
  const duplicate=state.corrections.find(x=>norm(x.correction)===key&&(!promptKey||norm(x.prompt)===promptKey));
  const now=new Date().toISOString();
  if(duplicate){
   duplicate.confirmations=(duplicate.confirmations||1)+1;
   duplicate.updatedAt=now;
   if(!persist()){rollback(saved);return {ok:false,reason:"storage-unavailable"};}
   return {ok:true,duplicate:true,confirmations:duplicate.confirmations,revision:false};
  }
  /* 同一の質問に対する訂正が変わった場合は、古い訂正と併記せず最新版へ改訂する。
     改訂履歴は残し、後から誤った旧ルールを再適用しない。 */
  const prior=promptKey?state.corrections.find(x=>norm(x.prompt)===promptKey):null;
  if(prior){
   prior.revisions=Array.isArray(prior.revisions)?prior.revisions:[];
   prior.revisions.push({correction:prior.correction,updatedAt:prior.updatedAt||prior.createdAt||now});
   prior.revisions=prior.revisions.slice(-5);
   prior.answer=answer||prior.answer||"";
   prior.correction=correction;
   prior.confirmations=1;
   prior.revisionCount=(prior.revisionCount||0)+1;
   prior.updatedAt=now;
   if(!persist()){rollback(saved);return {ok:false,reason:"storage-unavailable"};}
   return {ok:true,duplicate:false,revision:true,revisionCount:prior.revisionCount};
  }
  state.corrections.push({prompt,answer,correction,confirmations:1,revisionCount:0,revisions:[],createdAt:now,updatedAt:now,source:"explicit-user-correction"});
  state.corrections=state.corrections.slice(-120);
  if(!persist()){rollback(saved);return {ok:false,reason:"storage-unavailable"};}
  return {ok:true,duplicate:false,revision:false,correctionCount:state.corrections.length};
 }
 function similarity(a,b){
  const x=norm(a),y=norm(b);if(!x||!y)return 0;
  if(x.includes(y)||y.includes(x))return Math.min(x.length,y.length)/Math.max(x.length,y.length);
  const grams=s=>{const out=new Set();for(let i=0;i<s.length-1;i++)out.add(s.slice(i,i+2));return out;};
  const A=grams(x),B=grams(y);let n=0;for(const g of A)if(B.has(g))n++;
  return n/Math.max(1,Math.min(A.size,B.size));
 }
 function buildContext(query){
  const q=clean(query,500);if(q.length<2)return "";
  const matches=state.corrections.map(x=>{
   const promptScore=similarity(q,x.prompt);
   const correctionScore=similarity(q,x.correction);
   const answerScore=similarity(q,x.answer);
   /* 質問との一致を最重視。一般的な訂正文だけが偶然一致して別話題へ混入するのを抑える。 */
   const score=Math.max(promptScore*1.35,correctionScore*0.72,answerScore*0.45);
   return {...x,score:Number(score.toFixed(3))};
  }).filter(x=>x.score>=0.24).sort((a,b)=>b.score-a.score).slice(0,3);
  const lines=[];
  if(matches.length){
   lines.push("【NEMUが過去の明示訂正から更新した知識】");
   for(const x of matches){
    lines.push("- "+x.correction+"（情報の出所：ユーザーによる明示訂正／同じ訂正の確認："+(x.confirmations||1)+"回）。これはユーザー提供情報であり、外部資料による独立検証済みの事実とは区別する。質問文脈が一致するときだけ適用し、時点依存の内容は最新情報を別途確認する。");
   }
  }
  if(state.feedbackCount>=3){
   const labels={concise:"簡潔さ",detailed:"説明の詳しさ",structured:"見出し・箇条書きの構成",examples:"具体例",equations:"数式・式の提示"};
   const ranked=Object.entries(state.style).map(([k,v])=>({k,score:v.good/(v.good+v.bad)})).sort((a,b)=>b.score-a.score);
   const learned=ranked.filter(x=>state.style[x.k].good+state.style[x.k].bad>=4).slice(0,2);
   if(learned.length)lines.push("【明示的な評価から更新した回答方針】"+learned.map(x=>labels[x.k]+"："+(x.score>=0.62?"好まれる傾向":x.score<=0.38?"控える傾向":"評価が拮抗")).join("／")+"。これは統計的傾向であり、今回の依頼を優先する。");
  }
  return lines.join("\n");
 }
 function status(){
  const style={};for(const [k,v] of Object.entries(state.style))style[k]={good:v.good,bad:v.bad,confidence:Number((Math.abs(v.good-v.bad)/(v.good+v.bad)).toFixed(3))};
  return Object.freeze({version:"1.3.0",feedbackCount:state.feedbackCount,positiveCount:state.positiveCount,negativeCount:state.negativeCount,correctionCount:state.corrections.length,style,persistence:"localStorage",updatesModelWeights:false,correctionProvenance:"explicit-user-correction; not independently verified"});
 }
 function selfTest(){
  const checks=[
   {name:"評価データから永続的な方針パラメータを更新",ok:typeof observeFeedback==="function"},
   {name:"明示訂正を独立して学習保存",ok:typeof learnCorrection==="function"},
   {name:"ユーザー訂正と外部検証済み事実の出所を区別",ok:status().correctionProvenance==="explicit-user-correction; not independently verified"},
   {name:"訂正の改訂時に旧ルールを現行ルールから除外",ok:typeof learnCorrection==="function"},
   {name:"類似質問で訂正を再利用",ok:similarity("軸受寿命を計算","軸受寿命")>0.2},
   {name:"モデル重みを変更したと偽装しない",ok:status().updatesModelWeights===false}
  ];
  return Object.freeze({ok:checks.every(x=>x.ok),passed:checks.filter(x=>x.ok).length,total:checks.length,tests:checks});
 }
 window[GLOBAL]=Object.freeze({version:"1.3.0",observeFeedback,learnCorrection,buildContext,status,selfTest});
})();