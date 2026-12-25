/* NEMU Core Diagnostics 1.0.0
 * Read-only system checks plus deterministic regression checks.
 * No model downloads, external requests, or persistent user-data changes.
 */
(()=>{
  "use strict";
  if(window.NEMU_CORE_DIAGNOSTICS_4000)return;
  const VERSION="1.0.0";
  const add=(items,name,status,detail)=>items.push({name,status,detail:String(detail||"")});
  const safe=(fn)=>{try{return fn();}catch(e){return {error:String(e&&e.message||e)};}};
  function near(items,name,value,expected){
    const ok=typeof value==="number"&&Number.isFinite(value)&&Math.abs(value-expected)<=Math.max(1e-9,Math.abs(expected)*1e-9);
    add(items,name,ok?"pass":"fail",ok?"結果 "+value:"期待値 "+expected+" / 実際 "+String(value));
  }
  async function run(){
    const items=[];
    add(items,"JavaScript実行環境","pass","診断コードを実行できています");
    try{if(typeof WebAssembly!=="object")throw Error("WebAssembly APIなし");new WebAssembly.Module(new Uint8Array([0,97,115,109,1,0,0,0]));add(items,"WebAssembly基礎コンパイル","pass","空のWASMモジュールをコンパイルできました");}catch(e){add(items,"WebAssembly基礎コンパイル","fail",e.message||e);}
    try{if(!window.localStorage)throw Error("localStorageを利用できません");const key="__nemu_core_diag_probe_"+Date.now()+"_"+Math.random().toString(36).slice(2);localStorage.setItem(key,"ok");const ok=localStorage.getItem(key)==="ok";localStorage.removeItem(key);if(!ok)throw Error("保存値を読み戻せません");add(items,"一時ストレージ読み書き","pass","一時キーのみ使用し、検査後に削除しました");}catch(e){add(items,"一時ストレージ読み書き","fail",e.message||e);}
    add(items,"IndexedDB API",window.indexedDB?"pass":"warn",window.indexedDB?"APIを利用可能（DBの作成・変更はしていません）":"この環境では利用できません");
    add(items,"Web Worker API",typeof Worker==="function"?"pass":"warn",typeof Worker==="function"?"Workerを利用可能":"Worker APIなし");
    add(items,"WebGPU","info",navigator.gpu?"APIを検出。実GPU推論の成功を意味しません":"API未検出。WASM経路とは別判定です");
    let webgl="warn";try{const c=document.createElement("canvas"),g=c.getContext("webgl2");if(g){webgl="pass";const ext=g.getExtension("WEBGL_lose_context");if(ext)ext.loseContext();}}catch(_){}add(items,"WebGL2",webgl,"WebGL2の機能検出のみ。AIモデルの推論確認ではありません");
    add(items,"音声読み上げAPI",window.speechSynthesis&&window.SpeechSynthesisUtterance?"pass":"warn",window.speechSynthesis?"Speech Synthesis APIを検出":"音声APIを検出できません");
    add(items,"オンライン状態",navigator.onLine===false?"warn":"info",navigator.onLine===false?"現在オフライン":"ブラウザはオンラインと報告しています");
    if(navigator.storage&&typeof navigator.storage.estimate==="function")try{const q=await navigator.storage.estimate(),mib=n=>Number.isFinite(n)?(n/1048576).toFixed(1)+" MiB":"不明";add(items,"端末ストレージ概算","info","使用量 "+mib(q.usage)+" / 割当 "+mib(q.quota)+"。ブラウザ推定値であり空き容量の保証ではありません");}catch(e){add(items,"端末ストレージ概算","warn",e.message||e);}else add(items,"端末ストレージ概算","info","Storage Estimate APIなし");
    add(items,"端末メモリ情報","info",Number.isFinite(navigator.deviceMemory)?"navigator.deviceMemory="+navigator.deviceMemory+" GiB（概算）":"ブラウザがメモリ容量を公開していません");
    const ort=window.ort||window.onnxruntime;add(items,"ONNX Runtimeのグローバル検出","info",ort?"グローバル参照を検出。モデル推論の成功は未確認":"グローバル参照なし。動的import方式の場合は正常でも未検出です");
    if(typeof window.calculateEngineeringFormula==="function"){
      near(items,"工学計算：運動方程式",safe(()=>window.calculateEngineeringFormula("newton",{m:2,a:3})?.value),6);
      near(items,"工学計算：軸受寿命式",safe(()=>window.calculateEngineeringFormula("bearing_life",{C:20000,P:5000,p:3})?.value),64000000);
      let rejected=false;try{window.calculateEngineeringFormula("newton",{m:2,a:""});}catch(_){rejected=true;}add(items,"工学計算：不正入力の拒否",rejected?"pass":"fail",rejected?"入力不足を検出しました":"不正入力を拒否できませんでした");
    }else add(items,"工学計算API","warn","calculateEngineeringFormulaをグローバルから確認できません");
    const suites=[
      ["Design Lab",()=>window.NEMU_DESIGN_LAB_TESTS_3200?.()],
      ["Design OS",()=>window.NEMU_DESIGN_OS_SELFTEST_3300?.()],
      ["巻上機計算",()=>window.NEMU_HOISTING_SYSTEM_3650?.selfTest?.()],
      ["回転ブレーキ計算",()=>window.NEMU_ROTATIONAL_BRAKE_3670?.selfTest?.()],
      ["設計レビュー",()=>window.NEMU_DESIGN_REVIEW_3600?.selfTest?.()],
      ["画像プロンプト解析",()=>window.NEMU_ARTWORK_PARSER_3720?.selfTest?.()],
      ["キャラクター常駐UI",()=>window.NEMU_COMPANION_SHELL_4100?.selfTest?.()]
    ];
    for(const pair of suites){const name=pair[0],api=safe(pair[1]);if(api&&api.error){add(items,name+"自己テスト","fail",api.error);continue;}if(Array.isArray(api)){const normalized=api.map(x=>typeof x==="string"?{ok:x.trim().startsWith("✓"),name:x.trim().replace(/^[✓✗]\s*/,"")}:x);const failed=normalized.filter(x=>x&&typeof x==="object"&&!x.ok);add(items,name+"自己テスト",failed.length?"fail":"pass",(normalized.length-failed.length)+"/"+normalized.length+" 件成功"+(failed.length?"："+failed.map(x=>x.name||"未命名").join("、"):""));}else add(items,name+"自己テスト","info","対象APIなし、または自己テスト未公開");}
    const counts={pass:items.filter(x=>x.status==="pass").length,fail:items.filter(x=>x.status==="fail").length,warn:items.filter(x=>x.status==="warn").length,info:items.filter(x=>x.status==="info").length};
    return {module:"NEMU Core Diagnostics",version:VERSION,createdAt:new Date().toISOString(),counts,items,notes:["この診断は端末の機能検出と既存の決定論的テストです。","ONNXの実モデル推論、画像PNG生成、iPhone実機での長時間安定性は証明しません。","モデルのダウンロード、外部通信、既存の会話・記憶データの変更は行いません。"]};
  }
  function esc(v){return String(v).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));}
  function mount(){
    const card=document.querySelector("#testPanel .panel-card");if(!card||document.getElementById("nemuCoreDiagnostics4000"))return;
    const section=document.createElement("section");section.id="nemuCoreDiagnostics4000";section.style.cssText="margin-top:18px;padding:14px;border:1px solid #6d91c8;border-radius:14px;background:#14264b;color:#f4f7ff";
    section.innerHTML='<h3 style="margin:0 0 8px">🛠 NEMU共通基盤診断 1.0</h3><p style="margin:0 0 10px;font-size:13px;line-height:1.6;color:#cbd8f2">端末機能・工学計算・既存自己テストを確認します。モデルのダウンロードや会話データの変更は行いません。</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" id="nemuCoreDiagRun4000">診断を実行</button><button type="button" id="nemuCoreDiagCopy4000" disabled>JSONをコピー</button></div><p id="nemuCoreDiagSummary4000" aria-live="polite" style="margin:10px 0 6px">未実行</p><div id="nemuCoreDiagResults4000" style="font-size:13px;line-height:1.55"></div>';
    card.appendChild(section);const runButton=section.querySelector("#nemuCoreDiagRun4000"),copyButton=section.querySelector("#nemuCoreDiagCopy4000"),summary=section.querySelector("#nemuCoreDiagSummary4000"),results=section.querySelector("#nemuCoreDiagResults4000");let latest=null;
    runButton.addEventListener("click",async()=>{runButton.disabled=true;summary.textContent="診断中…";results.textContent="";try{latest=await run();const c=latest.counts;summary.textContent="完了：成功 "+c.pass+" / 失敗 "+c.fail+" / 注意 "+c.warn+" / 情報 "+c.info;results.innerHTML=latest.items.map(x=>{const color=x.status==="fail"?"#ff8d9a":x.status==="pass"?"#8fe0b0":x.status==="warn"?"#ffd27a":"#c8d8f5";return '<div style="padding:6px 0;border-bottom:1px solid #ffffff18"><strong style="color:'+color+'">'+esc(x.status.toUpperCase()+" · "+x.name)+'</strong><div style="color:#cbd8f2">'+esc(x.detail)+'</div></div>';}).join("");copyButton.disabled=false;}catch(e){summary.textContent="診断に失敗しました："+(e.message||e);}finally{runButton.disabled=false;}});
    copyButton.addEventListener("click",async()=>{if(!latest)return;try{await navigator.clipboard.writeText(JSON.stringify(latest,null,2));copyButton.textContent="コピー済み";}catch(_){summary.textContent="クリップボードを利用できません。画面の診断結果をご確認ください。";}});
  }
  window.NEMU_CORE_DIAGNOSTICS_4000={version:VERSION,run,mount};if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",mount,{once:true});else mount();
})();