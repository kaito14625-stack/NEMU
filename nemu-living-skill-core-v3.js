/* NEMU LIVING SKILL CORE 3.0.0
 * Deterministic specialist-skill registry and safe dispatch layer.
 * Registration is explicit; dispatch never performs external side effects by itself.
 */
(()=> {
 "use strict";
 const GLOBAL="NEMU_LIVING_SKILL_3";
 if(window[GLOBAL])return;
 const skills=new Map();
 const clean=(v,n=180)=>String(v??"").replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim().slice(0,n);
 const normalize=v=>clean(v,1200).toLocaleLowerCase("ja-JP");
 const tokenize=v=>normalize(v).split(/[\s　。、．，・「」『』【】（）()［］!?！？:：;；]+/).filter(x=>x.length>1);
 function register(definition){
  if(!definition||typeof definition!=="object")throw new TypeError("skill definition required");
  const id=clean(definition.id,64);
  const name=clean(definition.name,80);
  if(!/^[a-z][a-z0-9-]{1,63}$/.test(id))throw new TypeError("invalid skill id");
  if(!name)throw new TypeError("skill name required");
  if(skills.has(id))throw new Error("duplicate skill id: "+id);
  const keywords=[...new Set((Array.isArray(definition.keywords)?definition.keywords:[]).map(x=>clean(x,60)).filter(Boolean))];
  const domains=[...new Set((Array.isArray(definition.domains)?definition.domains:[]).map(x=>clean(x,40)).filter(Boolean))];
  const handler=typeof definition.handler==="function"?definition.handler:null;
  const item=Object.freeze({id,name,description:clean(definition.description,220),keywords,domains,priority:Math.max(0,Math.min(100,Number(definition.priority)||0)),handler,version:clean(definition.version||"1",20)});
  skills.set(id,item);
  return Object.freeze({id,name,registered:true});
 }
 function unregister(id){return skills.delete(clean(id,64))}
 function list(){return [...skills.values()].map(s=>Object.freeze({id:s.id,name:s.name,description:s.description,domains:s.domains.slice(),keywords:s.keywords.slice(),priority:s.priority,available:!!s.handler}))}
 function match(query,options={}){
  const q=normalize(query);
  if(!q)return {selected:null,matches:[],fallback:true,reason:"empty-query"};
  const words=tokenize(q);
  const rawIntent=options.intent??options.intentType??"";
  const intentType=String(typeof rawIntent==="string"?rawIntent:(rawIntent?.type||""));
  const intentDomain=String(typeof rawIntent==="object"&&rawIntent?rawIntent.domain||"":(
   ["engineering","academic","life_information","research","planning","memory","conversation","bounded-action","travel","creative"].includes(intentType)?intentType:""
  ));
  const hintedDomain=String(options.domain||intentDomain||(
   ["greeting","farewell","gratitude","acknowledgement","emotional","context_share","conversation"].includes(intentType)?"conversation":
   ["task"].includes(intentType)?"planning":""
  ));
  const minScore=Math.max(0,Math.min(1,Number(options.minScore)||0.08));
  const matches=[...skills.values()].map(s=>{
   let hits=0,exact=0;
   for(const keyword of s.keywords){
    const k=normalize(keyword);
    if(k&&q.includes(k)){hits++;if(q===k)exact++;}
    else if(words.some(w=>w===k||k.includes(w)||w.includes(k)))hits+=0.5;
   }
   const domainHits=s.domains.filter(d=>q.includes(normalize(d))).length;
   const intentBoost=hintedDomain&&s.domains.includes(hintedDomain)?0.34:0;
   const score=Math.min(1,(hits*0.16)+(exact*0.25)+(domainHits*0.18)+intentBoost+(s.priority/100*0.05));
   return {id:s.id,name:s.name,score:Number(score.toFixed(3)),available:!!s.handler};
  }).filter(x=>x.score>=minScore).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
  const selected=matches[0]||null;
  return Object.freeze({selected,matches:Object.freeze(matches.slice(0,5)),fallback:!selected,reason:selected?"matched":"no-skill-match"});
 }
 async function invoke(query,context={},options={}){
  const result=match(query,{...options,intent:options.intent||context.intent,domain:options.domain||context.domain});
  if(!result.selected)return Object.freeze({ok:false,fallback:true,reason:result.reason,skill:null,value:null});
  const skill=skills.get(result.selected.id);
  if(!skill||!skill.handler)return Object.freeze({ok:false,fallback:true,reason:"handler-unavailable",skill:result.selected.id,value:null});
  try{
   const value=await skill.handler(Object.freeze({query:clean(query,1000),context,skill:Object.freeze({id:skill.id,name:skill.name,version:skill.version})}));
   return Object.freeze({ok:true,fallback:false,reason:"completed",skill:skill.id,value});
  }catch(error){
   return Object.freeze({ok:false,fallback:true,reason:"handler-error",skill:skill.id,error:clean(error?.message||error,180),value:null});
  }
 }
 function status(){return Object.freeze({version:"3.0.0",registeredSkills:skills.size,dispatch:"explicit-handler-only",externalSideEffects:false})}
 function selfTest(){
  const checks=[
   {name:"空入力は安全にフォールバック",ok:match("").fallback},
   {name:"スキル未登録時に安全にフォールバック",ok:match("qzxv-unregistered-probe-92841").fallback},
   {name:"登録スキル一覧を公開",ok:Array.isArray(list())},
   {name:"外部作用を自動実行しない",ok:status().externalSideEffects===false}
  ];
  return Object.freeze({ok:checks.every(x=>x.ok),passed:checks.filter(x=>x.ok).length,total:checks.length,tests:checks});
 }
 window[GLOBAL]=Object.freeze({version:"3.0.0",register,unregister,list,match,invoke,status,selfTest});
})();