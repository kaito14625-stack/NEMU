/* NEMU Watch Bridge 0.1.0
 * TEST-only, transport-neutral contract for a future native watchOS companion.
 * A web page cannot use WatchConnectivity; this module deliberately reports
 * "not connected" until a native iOS/watchOS transport is supplied.
 */
(()=> {
 "use strict";
 if(window.NEMU_WATCH_BRIDGE_010)return;
 const VERSION="0.1.0";
 const listeners=new Set();
 let latest=null,transport=null;
 const cleanText=(value,max=96)=>String(value??"").replace(/[\\u0000-\\u001f\\u007f]/g," ").replace(/\\s+/g," ").trim().slice(0,max);
 const clampInt=(value,min=0,max=999)=>Math.max(min,Math.min(max,Number.isFinite(Number(value))?Math.floor(Number(value)):min));
 function makeSnapshot(input={}){
  const data=input&&typeof input==="object"?input:{};
  const tasks=Array.isArray(data.tasks)?data.tasks.slice(0,3).map(item=>cleanText(typeof item==="string"?item:item?.title,72)).filter(Boolean):[];
  const reminders=Array.isArray(data.reminders)?data.reminders.slice(0,3).map(item=>cleanText(typeof item==="string"?item:item?.title,72)).filter(Boolean):[];
  return Object.freeze({
   schema:"nemu.watch.snapshot",
   schemaVersion:1,
   generatedAt:new Date().toISOString(),
   character:{name:"NEMU",mood:cleanText(data.mood||"idle",24)},
   summary:cleanText(data.summary,120),
   tasks,
   reminders,
   unreadCount:clampInt(data.unreadCount),
   voiceAvailable:data.voiceAvailable===true
  });
 }
 function publish(input={}){
  latest=makeSnapshot(input);
  const event=Object.freeze({type:"snapshot",payload:latest});
  listeners.forEach(fn=>{try{fn(event)}catch(error){console.warn("NEMU Watch subscriber failed",error)}});
  if(transport&&typeof transport.send==="function"){
   try{
    const result=transport.send(latest);
    if(result&&typeof result.catch==="function")result.catch(error=>console.warn("NEMU Watch transport send failed",error));
   }catch(error){console.warn("NEMU Watch transport send failed",error)}
  }
  return latest;
 }
 function subscribe(listener){
  if(typeof listener!=="function")throw new TypeError("listener must be a function");
  listeners.add(listener);
  return ()=>listeners.delete(listener);
 }
 function attachTransport(adapter){
  if(!adapter||typeof adapter.send!=="function")throw new TypeError("transport.send(snapshot) is required");
  transport=adapter;
  return ()=>{if(transport===adapter)transport=null};
 }
 function status(){
  return Object.freeze({version:VERSION,connected:!!transport,transport:transport?"native-adapter":"none",snapshotReady:!!latest});
 }
 function selfTest(){
  const sample=makeSnapshot({summary:"動作確認",tasks:["タスクA"],unreadCount:2});
  return [
   {name:"Watch用データ形式",ok:sample.schema==="nemu.watch.snapshot"&&sample.schemaVersion===1},
   {name:"短文・件数の制限",ok:sample.summary.length<=120&&sample.tasks.length<=3&&sample.unreadCount===2},
   {name:"個人情報を自動収集しない",ok:!Object.keys(sample).some(key=>/email|phone|location|password/i.test(key))},
   {name:"WatchConnectivity未接続を明示",ok:status().connected===false}
  ];
 }
 window.NEMU_WATCH_BRIDGE_010=Object.freeze({version:VERSION,makeSnapshot,publish,subscribe,attachTransport,status,selfTest,getLatest:()=>latest});
})();
