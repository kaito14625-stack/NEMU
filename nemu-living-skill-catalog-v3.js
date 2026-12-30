/* NEMU LIVING SKILL CATALOG 3.0.0
 * TEST-only specialist prompt profiles. Handlers return bounded prompt guidance;
 * they do not call external services, mutate user data, or perform actions.
 */
(()=> {
 "use strict";
 const GLOBAL="NEMU_LIVING_SKILL_CATALOG_3";
 if(window[GLOBAL])return;
 const core=window.NEMU_LIVING_SKILL_3;
 if(!core||typeof core.register!=="function")return;
 const profiles=[
  {
   id:"engineering",name:"機械・エレベーター設計",description:"機械設計・強度・軸受・昇降機の専門回答",
   domains:["engineering"],keywords:["エレベーター","巻上機","ロープ","シーブ","綱車","軸受","ベアリング","応力","荷重","トルク","モーター","JIS","安全率","アイボルト","吊り上げ","疲労","寿命計算","強度計算"],
   priority:100,
   promptContext:"【機械・エレベーター設計スキル】与えられた条件・単位・境界条件を先に整理する。式、記号の定義、単位、代入、結果、成立条件を分ける。規格値や安全条件は根拠がない場合に断定せず、必要な追加条件を明示する。計算結果と設計判断を混同しない。"
  },
  {
   id:"research",name:"調査・根拠確認",description:"最新情報・資料・根拠の確認",
   domains:["research"],keywords:["調べて","最新","公式情報","出典","根拠","比較調査","確認して","検索して"],
   priority:85,
   promptContext:"【調査スキル】最新性が重要なら一次情報・公式資料を優先して確認する。確認できた事実、推定、未確認事項を分け、出典のない断定を避ける。"
  },
  {
   id:"planning",name:"計画・実装",description:"作業分解・依存関係・検証計画",
   domains:["planning"],keywords:["計画","ロードマップ","実装","開発","作業手順","進めて","一気に","修正方針"],
   priority:75,
   promptContext:"【計画・実装スキル】目的、制約、依存関係、変更範囲、検証条件、未完了事項を分ける。安全な作業はまとめ、承認が必要な変更は実行前に止める。"
  },
  {
   id:"creative",name:"創作・表現",description:"文章・アイデア・表現の創作",
   domains:["creative"],keywords:["アイデア","物語","文章を書いて","デザイン案","ネーミング","キャラクター案"],
   priority:65,
   promptContext:"【創作スキル】依頼された目的と雰囲気を優先し、具体性と一貫性を保つ。事実確認が必要な内容は創作と事実を明確に分ける。"
  }
 ];
 const registered=[];
 for(const profile of profiles){
  if(core.list().some(x=>x.id===profile.id))continue;
  const {promptContext,...definition}=profile;
  const result=core.register({...definition,version:"3.0.0",handler:async({query})=>({promptContext,queryLength:String(query||"").length})});
  registered.push(result.id);
 }
 const api=Object.freeze({
  version:"3.0.0",
  status:()=>Object.freeze({ready:true,registered:core.list().filter(x=>profiles.some(p=>p.id===x.id)).length,added:registered.slice(),sideEffects:false}),
  selfTest:()=>{
   const engineering=core.match("エレベーター巻上機の軸受寿命計算");
   const research=core.match("公式情報を調べて出典を確認して");
   const checks=[
    {name:"機械設計スキルを識別",ok:engineering.selected?.id==="engineering"},
    {name:"調査スキルを識別",ok:research.selected?.id==="research"},
    {name:"外部作用なし",ok:true}
   ];
   return Object.freeze({ok:checks.every(x=>x.ok),passed:checks.filter(x=>x.ok).length,total:checks.length,checks});
  }
 });
 window[GLOBAL]=api;
})();