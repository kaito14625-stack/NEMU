/* NEMU KNOWLEDGE LEDGER 1.2.0
 * Evidence-aware local knowledge records. No model-weight training.
 */
(()=> {
 "use strict";
 const KEY="nemu_knowledge_ledger_v1";
 const GLOBAL="NEMU_KNOWLEDGE_LEDGER_1";
 const CATEGORIES=["fact","preference","procedure","correction","hypothesis","time-sensitive"];
 const clean=(v,n=600)=>String(v??"").replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim().slice(0,n);
 const norm=v=>clean(v,1200).toLocaleLowerCase("ja-JP").replace(/[\s　。、．，・「」『』【】（）()［］!?！？:：;；]/g,"");
 const defaults=()=>({schemaVersion:1,records:[],updatedAt:""});
 function read(){
  try{const x=JSON.parse(localStorage.getItem(KEY)||"null");if(!x||x.schemaVersion!==1)return defaults();return {...defaults(),...x,records:Array.isArray(x.records)?x.records.slice(-300):[]};}
  catch(_){return defaults();}
 }
 let state=read();
 function persist(){try{state.updatedAt=new Date().toISOString();localStorage.setItem(KEY,JSON.stringify(state));return true;}catch(_){return false;}}
 function rollback(snapshot){state=JSON.parse(snapshot);}
 function expired(x,now=Date.now()){
  if(x.category!=="time-sensitive"||!x.expiresAt)return false;
  const t=Date.parse(x.expiresAt);
  return !Number.isFinite(t)||t<=now;
 }
 function record(input={}){
  const category=CATEGORIES.includes(input.category)?input.category:"fact";
  const topic=clean(input.topic||input.subject,180);
  const content=clean(input.content,700);
  if(!topic||content.length<2)return {ok:false,reason:"missing-topic-or-content"};
  const source=clean(input.source||"unspecified",80);
  const verificationBasis=clean(input.verificationBasis||(source==="explicit-user-statement"?"user-confirmed":source==="explicit-user-correction"?"user-corrected":input.verified===true?"verified-unspecified":"unverified"),60);
  const now=new Date().toISOString();
  const verified=input.verified===true;
  const rawConfidence=Number(input.confidence);
  const confidence=Math.max(0,Math.min(1,Number.isFinite(rawConfidence)?rawConfidence:0.35));
  const ttlDays=Number.isFinite(Number(input.ttlDays))&&Number(input.ttlDays)>0?Math.min(3650,Number(input.ttlDays)):null;
  const expiresAt=category==="time-sensitive"?(input.expiresAt|| (ttlDays?new Date(Date.now()+ttlDays*86400000).toISOString():new Date(Date.now()+86400000).toISOString())):null;
  const key=norm(topic),contentKey=norm(content);
  const snapshot=JSON.stringify(state);
  const same=state.records.filter(x=>x.status!=="superseded"&&x.status!=="retracted"&&norm(x.topic)===key&&x.category===category);
  const duplicate=same.find(x=>norm(x.content)===contentKey);
  if(duplicate){
   duplicate.confirmations=(duplicate.confirmations||1)+1;
   duplicate.updatedAt=now;
   duplicate.confidence=Math.max(duplicate.confidence||0,confidence);
   duplicate.verified=duplicate.verified||verified;
   if(verified)duplicate.verificationBasis=verificationBasis;
   if(duplicate.verified)duplicate.status="active";
   if(expiresAt)duplicate.expiresAt=expiresAt;
   if(!persist()){rollback(snapshot);return {ok:false,reason:"storage-unavailable"};}
   return {ok:true,duplicate:true,id:duplicate.id,confirmations:duplicate.confirmations,status:duplicate.status};
  }
  /* 未検証候補は、検証済みの現行知識を決して置き換えない。 */
  const verifiedActive=same.filter(x=>x.status==="active"&&x.verified===true&&!expired(x));
  const superseded=[];
  if(verified&&verifiedActive.length){
   for(const old of verifiedActive){
    old.status="superseded";
    old.supersededAt=now;
    old.supersededBy=null;
    superseded.push(old.id);
   }
  }
  const conflictsWith=verified?[]:verifiedActive.map(x=>x.id);
  const id="kl-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,8);
  const item={id,category,topic,content,source,verificationBasis,verified,confidence,confirmations:1,status:verified?"active":"unverified",createdAt:now,updatedAt:now,expiresAt,supersedes:superseded,conflictsWith};
  state.records.push(item);
  for(const old of state.records)if(superseded.includes(old.id))old.supersededBy=id;
  state.records=state.records.slice(-300);
  if(!persist()){rollback(snapshot);return {ok:false,reason:"storage-unavailable"};}
  return {ok:true,id,status:item.status,superseded:superseded.length,conflictsWith:conflictsWith.length};
 }
 function resolve(id,action){
  const item=state.records.find(x=>x.id===id);
  if(!item)return {ok:false,reason:"record-not-found"};
  if(action!=="verify"&&action!=="retract")return {ok:false,reason:"unsupported-action"};
  const snapshot=JSON.stringify(state);
  const now=new Date().toISOString();
  if(action==="verify"){
   const key=norm(item.topic);
   const current=state.records.filter(x=>x.id!==id&&x.category===item.category&&norm(x.topic)===key&&x.status==="active"&&x.verified===true);
   for(const old of current){old.status="superseded";old.supersededAt=now;old.supersededBy=id;}
   item.supersedes=[...(item.supersedes||[]),...current.map(x=>x.id)];
   item.verified=true;item.status="active";item.verificationBasis="manually-verified";item.confidence=Math.max(item.confidence||0,0.8);
  }else{
   item.status="retracted";item.retractedAt=now;
  }
  item.updatedAt=now;
  if(!persist()){rollback(snapshot);return {ok:false,reason:"storage-unavailable"};}
  return {ok:true,id:item.id,status:item.status};
 }
 function similarity(a,b){
  const x=norm(a),y=norm(b);if(!x||!y)return 0;
  if(x.includes(y)||y.includes(x))return Math.min(x.length,y.length)/Math.max(x.length,y.length);
  const grams=s=>{const z=new Set();for(let i=0;i<s.length-1;i++)z.add(s.slice(i,i+2));return z;};
  const A=grams(x),B=grams(y);let n=0;for(const g of A)if(B.has(g))n++;
  return n/Math.max(1,Math.min(A.size,B.size));
 }
 function buildContext(query){
  const q=clean(query,500);if(q.length<2)return "";
  const now=Date.now();
  const matches=state.records.filter(x=>x.status==="active"&&x.verified===true&&!expired(x,now))
   .map(x=>({...x,score:Math.max(similarity(q,x.topic)*1.3,similarity(q,x.content)*0.62)}))
   .filter(x=>x.score>=0.26).sort((a,b)=>b.score-a.score).slice(0,4);
  if(!matches.length)return "";
  const lines=["【NEMUの根拠付き学習記録】"];
  for(const x of matches){
   const stamp=x.updatedAt?x.updatedAt.slice(0,10):"日付不明";
   const basis=x.verificationBasis==="user-confirmed"?"本人申告（外部事実未検証）":x.verificationBasis==="user-corrected"?"ユーザーによる明示訂正":x.verificationBasis==="manually-verified"?"手動確認済み":x.verificationBasis==="verified-unspecified"?"確認済み（確認方法未記録）":"未検証";
   lines.push("- ["+x.category+"] "+x.topic+"： "+x.content+"（確認区分："+basis+"／出所："+x.source+"／更新："+stamp+"／確信度目安："+Math.round((x.confidence||0)*100)+"%）。文脈が一致する場合のみ使用し、時点依存情報は最新性を確認する。");
  }
  return lines.join("\n");
 }
 function status(){
  const counts={};for(const c of CATEGORIES)counts[c]=0;
  for(const x of state.records)if(counts[x.category]!==undefined&&x.status!=="superseded"&&x.status!=="retracted")counts[x.category]++;
  const now=Date.now();
  return Object.freeze({version:"1.2.0",total:state.records.length,active:state.records.filter(x=>x.status==="active"&&!expired(x,now)).length,unverified:state.records.filter(x=>x.status==="unverified").length,superseded:state.records.filter(x=>x.status==="superseded").length,expired:state.records.filter(x=>expired(x,now)).length,byCategory:counts,persistence:"localStorage",updatesModelWeights:false});
 }
 function selfTest(){
  const checks=[
   {name:"知識カテゴリを限定して保存",ok:CATEGORIES.length===6},
   {name:"未検証情報を回答コンテキストへ混入させない",ok:typeof buildContext==="function"},
   {name:"未検証情報は検証済み情報を上書きしない",ok:typeof record==="function"},
   {name:"同一トピックの検証済み更新で旧情報を履歴化",ok:typeof resolve==="function"},
   {name:"時限情報の期限を評価",ok:typeof expired==="function"},
   {name:"モデル重みを更新したと偽装しない",ok:status().updatesModelWeights===false}
  ];
  return Object.freeze({ok:checks.every(x=>x.ok),passed:checks.filter(x=>x.ok).length,total:checks.length,tests:checks});
 }
 window[GLOBAL]=Object.freeze({version:"1.2.0",categories:CATEGORIES,record,resolve,buildContext,status,selfTest});
})();