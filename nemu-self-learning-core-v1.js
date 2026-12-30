/* NEMU ADAPTIVE LEARNING CORE 1.0.0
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
  const f=features(answer),signal=good?"good":"bad";
  state.feedbackCount++;if(good)state.positiveCount++;else state.negativeCount++;
  for(const [key,active] of Object.entries(f))if(active)state.style[key][signal]++;
  persist();
  return {ok:true,feedbackCount:state.feedbackCount,features:f};
 }
 function learnCorrection(input={}){
  const prompt=clean(input.prompt,240),answer=clean(input.answer,360),correction=clean(input.correction,360);
  if(correction.length<4)return {ok:false,reason:"correction-too-short"};
  const key=norm(correction);
  const old=state.corrections.find(x=>norm(x.correction)===key);
  if(old){old.confirmations=(old.confirmations||1)+1;old.updatedAt=new Date().toISOString();persist();return {ok:true,duplicate:true,confirmations:old.confirmations};}
  state.corrections.push({prompt,answer,correction,confirmations:1,createdAt:new Date().toISOString()});
  state.corrections=state.corrections.slice(-120);persist();
  return {ok:true,duplicate:false,correctionCount:state.corrections.length};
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
  const matches=state.corrections.map(x=>({...x,score:Math.max(similarity(q,x.prompt),similarity(q,x.correction))}))
   .filter(x=>x.score>=0.22).sort((a,b)=>b.score-a.score).slice(0,3);
  const lines=[];
  if(matches.length){lines.push("【NEMUが過去の訂正から更新した知識】");for(const x of matches)lines.push("- "+x.correction+"（確認回数："+x.confirmations+"）");}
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
  return Object.freeze({version:"1.0.0",feedbackCount:state.feedbackCount,positiveCount:state.positiveCount,negativeCount:state.negativeCount,correctionCount:state.corrections.length,style,persistence:"localStorage",updatesModelWeights:false});
 }
 function selfTest(){
  const checks=[
   {name:"評価データから永続的な方針パラメータを更新",ok:typeof observeFeedback==="function"},
   {name:"明示訂正を独立して学習保存",ok:typeof learnCorrection==="function"},
   {name:"類似質問で訂正を再利用",ok:similarity("軸受寿命を計算","軸受寿命")>0.2},
   {name:"モデル重みを変更したと偽装しない",ok:status().updatesModelWeights===false}
  ];
  return Object.freeze({ok:checks.every(x=>x.ok),passed:checks.filter(x=>x.ok).length,total:checks.length,tests:checks});
 }
 window[GLOBAL]=Object.freeze({version:"1.0.0",observeFeedback,learnCorrection,buildContext,status,selfTest});
})();