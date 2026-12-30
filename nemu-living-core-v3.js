/* NEMU LIVING CORE 3.0.0
 * TEST-only modular orchestration kernel.
 * No network access, model downloads, user-data migration, or autonomous external actions.
 */
(()=> {
 "use strict";
 const GLOBAL="NEMU_LIVING_CORE_3";
 if(window[GLOBAL])return;
 const VERSION="3.2.0",SCHEMA=1;
 const listeners=new Map(),capabilities=new Map();
 let legacyAdapter=null,sequence=0;
 const now=()=>new Date().toISOString();
 const clean=(v,n=240)=>String(v??"").replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim().slice(0,n);
 const freeze=value=>{try{return Object.freeze(value)}catch(_){return value}};
 function emit(type,payload={}) {
  const event=freeze({type:String(type),payload,sequence:++sequence,at:now()});
  const set=listeners.get(type);
  if(set)for(const fn of [...set])try{fn(event)}catch(error){console.warn("NEMU core listener failed",error)}
  const all=listeners.get("*");
  if(all)for(const fn of [...all])try{fn(event)}catch(error){console.warn("NEMU core listener failed",error)}
  return event;
 }
 function subscribe(type,fn) {
  if(typeof fn!=="function")throw new TypeError("listener must be a function");
  const key=String(type||"*");
  if(!listeners.has(key))listeners.set(key,new Set());
  listeners.get(key).add(fn);
  return ()=>listeners.get(key)?.delete(fn);
 }
 function registerCapability(name,descriptor={}) {
  const key=clean(name,48);
  if(!key)throw new TypeError("capability name is required");
  const item=freeze({name:key,description:clean(descriptor.description,160),local:descriptor.local!==false,requiresConfirmation:descriptor.requiresConfirmation===true,run:typeof descriptor.run==="function"?descriptor.run:null});
  capabilities.set(key,item);
  emit("capability:registered",{name:key,local:item.local,requiresConfirmation:item.requiresConfirmation});
  return ()=>capabilities.delete(key);
 }
 function listCapabilities(){return [...capabilities.values()].map(({name,description,local,requiresConfirmation})=>({name,description,local,requiresConfirmation,available:typeof capabilities.get(name)?.run==="function"}))}
 function connectLegacy(adapter) {
  if(typeof adapter!=="function")throw new TypeError("legacy adapter must be a function");
  legacyAdapter=adapter;
  emit("legacy:connected",{readOnly:true});
  return ()=>{if(legacyAdapter===adapter){legacyAdapter=null;emit("legacy:disconnected",{})}};
 }
 function readLegacySnapshot() {
  if(!legacyAdapter)return {connected:false};
  try {
   const data=legacyAdapter()||{};
   return {
    connected:true,
    historyCount:Number(data.historyCount)||0,
    experienceCount:Number(data.experienceCount)||0,
    memoryCategories:Array.isArray(data.memoryCategories)?data.memoryCategories.slice(0,12):[],
    learningSignals:Number(data.learningSignals)||0
   };
  } catch(error) {return {connected:false,error:clean(error?.message||error,120)}}
 }
 const rules=[
  {id:"destructive",re:/削除|消去|初期化|リセット|破棄|上書き|解約|退会|cancel subscription|delete|erase|reset/i},
  {id:"external_commit",re:/送信して|公開して|投稿して|購入して|注文して|予約して|支払って|申し込んで|確定して|send|publish|post|purchase|order|book|pay|submit/i},
  {id:"sensitive",re:/パスワード|暗証番号|秘密鍵|APIキー|口座番号|クレジットカード|password|secret key|api key|credit card/i}
 ];
 function analyzeRisk(text) {
  const value=String(text||"");
  const flags=rules.filter(rule=>rule.re.test(value)).map(rule=>rule.id);
  return freeze({flags,requiresConfirmation:flags.includes("destructive")||flags.includes("external_commit"),sensitiveInput:flags.includes("sensitive"),externalActionAllowed:false});
 }
 function inferDomain(text,intent={}) {
  const t=String(text||"");
  if(/エレベーター|巻上|ロープ|シーブ|綱車|軸受|ベアリング|応力|荷重|トルク|モーター|JIS|強度|安全率|たわみ|歯車|軸径|吊り上げ|アイボルト|材料力学|機械力学|熱力学|流体力学|振動|疲労|有限要素|FEM|公差|幾何公差|機械加工|材料選定|伝熱|流体解析|構造解析|制御工学|機械設計|機構学|塑性加工|破壊力学|弾性力学/.test(t))return "engineering";
  if(/旅行|旅程|観光|観光地|観光スポット|旅行先|宿泊|ホテル|旅館|温泉|周遊|モデルコース|日帰り旅行|旅行日程|旅行費用|旅行予算|観光ルート|移動手段|乗り換え/.test(t))return "travel";
  if(/天気|気温|降水確率|天候|天気予報|ニュース|交通情報|運行情報|道路情報|防災情報|避難情報|地域のお知らせ/.test(t))return "life_information";
  if(/調べて|検索|最新|今日の|現在の|ニュース|公式サイト|出典/.test(t))return "research";
  if(/数学|算数|代数|幾何学|微分|積分|線形代数|確率|統計学|物理学|量子力学|電磁気学|化学|有機化学|無機化学|生物学|情報科学|情報工学|計算機科学|アルゴリズム|データ構造|電子工学|電気工学|回路理論|信号処理|材料科学|地学|天文学|学術|論文|研究手法/.test(t))return "academic";
  if(/画像|イラスト|描いて|絵を|デザイン案|キャラクター/.test(t))return "creative";
  if(/計画|手順|スケジュール|ロードマップ|実装|開発|進めて|作業して/.test(t)||intent.task)return "planning";
  if(/覚えて|記憶|前に話|以前|過去|忘れて/.test(t))return "memory";
  if(intent.type==="greeting"||intent.type==="farewell"||intent.type==="emotional"||intent.type==="conversation")return "conversation";
  return "general";
 }
 function makePlan(text,options={}) {
  const value=clean(text,2000),intent=options.intent||options||{},domain=inferDomain(value,intent),risk=analyzeRisk(value);
  const complexity=value.length>420||/[\n。].*[\n。]/.test(value)||/すべて|全体|詳細|比較|複数|一気に|根本/.test(value)?"high":value.length>100||/なぜ|どうして|方法|計算|設計|原因|比較/.test(value)?"medium":"low";
  const steps=[];
  steps.push({id:"understand",label:"依頼・目的・明示条件を整理"});
  if(domain!=="conversation")steps.push({id:"retrieve",label:"関連する会話文脈・保存情報を必要な範囲で参照"});
  if(domain==="engineering")steps.push({id:"calculate",label:"専門計算・単位・成立条件・安全上の前提を確認"});
  if(domain==="academic")steps.push({id:"study",label:"学術分野・基礎理論・定義・適用範囲を整理"});
  if(domain==="life_information")steps.push({id:"life_info",label:"地域・情報の更新時刻・緊急性・情報源を確認"});
  if(domain==="travel"){
   steps.push({id:"travel_constraints",label:"出発地・日程・人数・予算・移動手段・希望条件を整理"});
   steps.push({id:"travel_verify",label:"施設の実在・所在地・営業情報・交通時刻・料金を一次情報で確認"});
   steps.push({id:"travel_route",label:"地理的な位置関係・移動順・所要時間・休憩・代替案を検討"});
  }
  if(domain==="research")steps.push({id:"verify",label:"必要な場合に外部情報を確認し、出典と鮮度を区別"});
  if(domain==="planning")steps.push({id:"decompose",label:"成果物・依存関係・実行順・未完了条件へ分解"});
  if(domain==="memory")steps.push({id:"memory_policy",label:"明示された記憶・訂正・削除要求を区別"});
  steps.push({id:"validate",label:"矛盾・不足・不確実性・安全性を点検"});
  steps.push({id:"respond",label:"実行した範囲と未実行の範囲を分けて回答"});
  const policy={
   storage:"既存の保存領域を維持し、新しい形式への移行は明示的な検証なしに行わない",
   privacy:"個人情報・記憶は必要最小限。不要な外部送信をしない",
   actions:risk.requiresConfirmation?"外部への確定操作・破壊的操作は実行前に明示確認":"情報整理・計算・下書きまで。外部状態は勝手に変更しない",
   truth:"未実行の作業を完了と表現しない。根拠のない数値・規格・出典を作らない"
  };
  const category=domain==="engineering"||domain==="research"||domain==="academic"?"academic":domain==="life_information"?"daily_life":domain;
  return freeze({schema:"nemu.living.plan",schemaVersion:SCHEMA,coreVersion:VERSION,request:value,domain,category,complexity,confidence:domain==="general"?0.55:0.82,risk,steps,policy,createdAt:now()});
 }
 function renderPlan(plan) {
  if(!plan)return "";
  const steps=plan.steps.map((step,i)=>(i+1)+". "+step.label).join("\n");
  const domainLabels={engineering:"機械・エレベーター工学",academic:"一般学術・基礎科学",life_information:"生活情報",travel:"旅行・地域観光",research:"調査・研究",planning:"計画・実装",memory:"記憶・継続性",conversation:"日常会話",creative:"創作",general:"一般"};
  const categoryLabels={academic:"学術分野",daily_life:"生活・地域"};
  return [
   "【NEMU LIVING 3.0 実行方針】",
   "担当領域："+(domainLabels[plan.domain]||plan.domain)+"（大分類："+(categoryLabels[plan.category]||plan.category||"一般")+")／依頼規模："+plan.complexity,
   "処理順：\n"+steps,
   "安全・品質ルール："+plan.policy.truth,
   "記憶・プライバシー："+plan.policy.privacy,
   "操作制御："+plan.policy.actions,
   "必要な作業だけを実施し、未実施の工程・確認できていない事実は明確に区別する。"
  ].join("\n");
 }
 async function executeCapability(name,input={},options={}) {
  const item=capabilities.get(String(name));
  if(!item||typeof item.run!=="function")return {ok:false,error:"capability-unavailable"};
  if(item.requiresConfirmation&&options.confirmed!==true)return {ok:false,error:"confirmation-required"};
  if(item.local===false&&options.confirmed!==true)return {ok:false,error:"external-action-blocked"};
  emit("capability:started",{name:item.name});
  try {
   const result=await item.run(input);
   emit("capability:finished",{name:item.name,ok:true});
   return {ok:true,result};
  } catch(error) {
   emit("capability:finished",{name:item.name,ok:false,error:clean(error?.message||error,160)});
   return {ok:false,error:clean(error?.message||error,160)};
  }
 }
 function selfTest() {
  const a=makePlan("こんにちは",{type:"greeting"});
  const b=makePlan("エレベーター巻上機の軸受寿命を計算したい",{type:"question"});
  const c=makePlan("このデータを削除して",{type:"task"});
  const d=makePlan("最新情報を調べて",{type:"task"});
  const tests=[
   {name:"雑談を会話領域へ分類",ok:a.domain==="conversation"},
   {name:"機械設計を学術分野の専門領域へ分類",ok:b.domain==="engineering"&&b.category==="academic"&&b.steps.some(x=>x.id==="calculate")},
   {name:"数学・自然科学を学術領域へ分類",ok:makePlan("線形代数と量子力学の基礎を説明して",{type:"question"}).domain==="academic"},
   {name:"天気・ニュースを生活情報へ分類",ok:makePlan("今日の京都の天気とニュースを教えて",{type:"question"}).domain==="life_information"&&renderPlan(makePlan("今日の京都の天気",{type:"question"})).includes("生活情報")},
   {name:"旅行依頼を専門領域へ分類",ok:makePlan("京都の旅行プランを立てて",{type:"question"}).domain==="travel"},
   {name:"旅行計画に条件・一次情報・ルート確認を追加",ok:["travel_constraints","travel_verify","travel_route"].every(id=>makePlan("京都の旅行プランを立てて",{type:"question"}).steps.some(step=>step.id===id))},
   {name:"破壊的操作に確認を要求",ok:c.risk.requiresConfirmation},
   {name:"調査依頼に検証工程を追加",ok:d.domain==="research"&&d.steps.some(x=>x.id==="verify")},
   {name:"既存データを自動移行しない",ok:b.policy.storage.includes("移行は明示的な検証なしに行わない")},
   {name:"外部操作を既定で禁止",ok:b.risk.externalActionAllowed===false}
  ];
  return freeze({version:VERSION,passed:tests.filter(x=>x.ok).length,total:tests.length,ok:tests.every(x=>x.ok),tests});
 }
 function status() {
  return freeze({version:VERSION,schemaVersion:SCHEMA,legacyConnected:!!legacyAdapter,capabilityCount:capabilities.size,capabilities:listCapabilities(),userDataMigration:"not-started",externalActions:"blocked-by-default"});
 }
 const api=freeze({version:VERSION,schemaVersion:SCHEMA,subscribe,emit,registerCapability,listCapabilities,connectLegacy,readLegacySnapshot,analyzeRisk,plan:makePlan,renderPlan,executeCapability,selfTest,status});
 window[GLOBAL]=api;
 emit("core:ready",{version:VERSION});
})();
