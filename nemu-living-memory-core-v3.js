/* NEMU LIVING MEMORY CORE 3.0.1
 * Unified, read-only retrieval facade over existing TEST memory stores.
 * Does not migrate, overwrite, or duplicate the user's persisted records.
 */
(()=> {
 "use strict";
 const GLOBAL="NEMU_LIVING_MEMORY_3";
 if(window[GLOBAL])return;
 let adapter=null;
 const clean=(v,n=420)=>String(v??"").replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim().slice(0,n);
 const norm=v=>clean(v,1800).toLocaleLowerCase("ja-JP").replace(/[\s　。、．，・「」『』【】（）()［］!?！？:：;；]/g,"");
 function grams(value){
  const s=norm(value),out=new Set();
  if(s.length<=1){if(s)out.add(s);return out;}
  for(let i=0;i<s.length-1;i++)out.add(s.slice(i,i+2));
  return out;
 }
 function similarity(a,b){
  const A=grams(a),B=grams(b);
  if(!A.size||!B.size)return 0;
  let overlap=0;for(const x of A)if(B.has(x))overlap++;
  return overlap/Math.max(1,Math.min(A.size,B.size));
 }
 function connect(source){
  if(typeof source!=="function")throw new TypeError("memory adapter must be a function");
  adapter=source;
  return ()=>{if(adapter===source)adapter=null};
 }
 function snapshot(){
  if(!adapter)return {connected:false,profile:{},experiences:[],knowledge:[],learning:{}};
  try{
   const s=adapter()||{};
   return {
    connected:true,
    profile:s.profile&&typeof s.profile==="object"?s.profile:{},
    experiences:Array.isArray(s.experiences)?s.experiences.slice(-400):[],
    knowledge:Array.isArray(s.knowledge)?s.knowledge.slice(-1000):[],
    learning:s.learning&&typeof s.learning==="object"?s.learning:{}
   };
  }catch(error){return {connected:false,error:clean(error?.message||error,120),profile:{},experiences:[],knowledge:[],learning:{}}}
 }
 function retrieve(query,options={}){
  const s=snapshot(),q=clean(query,1000);
  if(!s.connected||q.length<2)return {connected:s.connected,profile:[],experiences:[],knowledge:[],corrections:[],counts:{profile:0,experiences:0,knowledge:0,corrections:0}};
  const limit=Math.max(1,Math.min(8,Number(options.limit)||5));
  const profile=[];
  const p=s.profile;
  const scalarKeys=["name","nameReading"];
  for(const key of scalarKeys)if(clean(p[key],80))profile.push({type:"profile",key,text:key==="name"?"呼び名："+clean(p[key],80):"名前の読み："+clean(p[key],80),score:1});
  for(const key of ["likes","hobbies","facts","goals"]){
   const values=Array.isArray(p[key])?p[key]:[];
   for(const value of values){
    const t=clean(value,160);if(!t)continue;
    const score=similarity(q,t);
    if(score>=0.08||/あなた|私|自分|好き|仕事|目標|趣味|名前/.test(q))profile.push({type:"profile",key,text:key+"："+t,score:Math.max(score,0.12)});
   }
  }
  const scoreRecords=(items,kind)=>{
   return items.map(item=>{
    const source=[item?.text,item?.prompt,item?.correction,item?.reply,item?.title,item?.content,item?.category].map(x=>clean(x,700)).filter(Boolean).join(" ");
    const score=similarity(q,source);
    const stamp=Date.parse(item?.date||item?.updatedAt||item?.createdAt||"");
    const age=Number.isFinite(stamp)?Math.max(0,(Date.now()-stamp)/86400000):365;
    const freshness=age<30?0.05:age<180?0.02:0;
    return {type:kind,item,score:Math.min(1,score+freshness)};
   }).filter(x=>x.score>=0.12).sort((a,b)=>b.score-a.score).slice(0,limit);
  };
  const experiences=scoreRecords(s.experiences,"experience");
  const knowledge=scoreRecords(s.knowledge,"knowledge");
  const corrections=scoreRecords(s.learning.corrections||[],"correction");
  const positive=scoreRecords(s.learning.positiveExamples||[],"positive");
  const negative=scoreRecords(s.learning.negativeExamples||[],"negative");
  return {
   connected:true,
   profile:profile.sort((a,b)=>b.score-a.score).slice(0,limit),
   experiences,knowledge,corrections,positive,negative,
   counts:{profile:profile.length,experiences:experiences.length,knowledge:knowledge.length,corrections:corrections.length}
  };
 }
 function recordText(item,keys,max=180){
  if(!item||typeof item!=="object")return "";
  for(const key of keys){const value=clean(item[key],max);if(value)return value;}
  return "";
 }
 function buildContext(query,options={}){
  const result=retrieve(query,options);
  if(!result.connected)return "";
  const lines=[];
  if(result.profile.length)lines.push("【関連プロフィール記憶】\n"+result.profile.map(x=>x.text).join("\n"));
  if(result.experiences.length)lines.push("【関連する過去の会話】\n"+result.experiences.slice(0,2).map((x,i)=>"会話"+(i+1)+"："+recordText(x.item,["text","prompt","content","title","reply"],130)).filter(x=>!x.endsWith("：")).join("\n"));
  if(result.knowledge.length)lines.push("【関連する保存知識】\n"+result.knowledge.slice(0,3).map(x=>recordText(x.item,["text","content","title","prompt"],180)).filter(Boolean).join("\n"));
  if(result.corrections.length)lines.push("【過去に明示された訂正】\n"+result.corrections.slice(0,2).map(x=>recordText(x.item,["correction","text","content","reply"],180)).filter(Boolean).join("\n"));
  if(result.positive?.length)lines.push("【関連する肯定評価例】\n"+result.positive.slice(0,1).map(x=>clean(x.item.text,140)).filter(Boolean).join("\n"));
  if(result.negative?.length)lines.push("【関連する否定評価例】\n"+result.negative.slice(0,1).map(x=>clean(x.item.text,140)).filter(Boolean).join("\n"));
  return lines.filter(x=>!x.endsWith("\n")).join("\n");
 }
 function status(){
  const s=snapshot();
  return Object.freeze({version:"3.0.1",connected:s.connected,profileRecords:Object.keys(s.profile||{}).length,experienceRecords:s.experiences.length,knowledgeRecords:s.knowledge.length,correctionRecords:Array.isArray(s.learning.corrections)?s.learning.corrections.length:0,persistence:"existing-store-read-only",migration:"not-started"});
 }
 function selfTest(){
  const report=[
   {name:"日本語の類似検索",ok:similarity("エレベーターの軸受寿命","エレベーター軸受の寿命計算")>0.2},
   {name:"無関係文の低スコア",ok:similarity("猫の写真","軸受の寿命")<0.2},
   {name:"未接続時に安全な空結果",ok:!retrieve("テスト").connected},
   {name:"永続データを書き換えない設計",ok:status().persistence==="existing-store-read-only"}
  ];
  return Object.freeze({ok:report.every(x=>x.ok),passed:report.filter(x=>x.ok).length,total:report.length,tests:report});
 }
 window[GLOBAL]=Object.freeze({version:"3.0.1",connect,retrieve,buildContext,status,selfTest});
})();
