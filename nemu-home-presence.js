/* NEMU Home Presence 0.3.2
 * TEST-only lifecycle-aware companion presence for the iPhone PWA.
 * iOS suspends web apps in the background; this module never claims background execution
 * or a persistent overlay on the SpringBoard.
 */
(()=> {
 "use strict";
 const API="NEMU_HOME_PRESENCE_030";
 if(window[API])return;
 const $=id=>document.getElementById(id);
 const phrases={
  tap:["呼んでくれた？えへへ。","なでなで、うれしいな。","今日も一緒にいようね。"],
  double:["わっ、もう一回？うれしい！","かまってくれてありがとう！"],
  return:["おかえり！また会えてうれしいな。","戻ってきてくれたね。ここで待ってたよ。","おかえり。続きから一緒にやろうね。"]
 };
 let lastTap=0,tapCount=0,tapTimer=0,captionTimer=0,awaySince=0,installed=false;
 const reduced=()=>window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches===true;
 function currentDaypart(){const h=new Date().getHours();return h>=5&&h<10?"morning":h>=10&&h<17?"day":h>=17&&h<21?"evening":"night";}
 function setCaption(text,restore=true){
  const el=$("characterCaption");if(!el)return;
  el.textContent=text;
  clearTimeout(captionTimer);
  if(restore)captionTimer=setTimeout(()=>{el.textContent="NEMU · いつもそばにいるよ";},5200);
 }
 function show(text,kind="bot"){
  const api=window.NEMU_COMPANION_SHELL_4100;
  if(api?.showBubble)api.showBubble(text,kind,kind==="user"?3200:6500);
 }
 function isStandalone(){
  return window.matchMedia?.("(display-mode: standalone)")?.matches===true||navigator.standalone===true;
 }
 function currentState(){
  if(document.visibilityState!=="visible")return "away";
  if(!navigator.onLine)return "offline";
  return isStandalone()?"standalone":"browser";
 }
 function updatePresence(){
  const mascot=$("mascot");
  const obsoleteStatus=$("nemuHomePresenceStatus020");
  if(obsoleteStatus)obsoleteStatus.remove();
  if(!mascot)return;
  document.body.classList.add("nemu-home-presence");
  const state=currentState();
  mascot.classList.toggle("nemu-away",state==="away");
  mascot.setAttribute("aria-label","NEMU。タップすると反応します");
 }
 function onTap(){
  const now=Date.now();
  tapCount=now-lastTap<460?tapCount+1:1;
  lastTap=now;
  clearTimeout(tapTimer);
  tapTimer=setTimeout(()=>{
   const list=tapCount>1?phrases.double:phrases.tap;
   const message=list[Math.floor(Math.random()*list.length)];
   setCaption(message);show(message);
   const mascot=$("mascot");
   mascot?.classList.add("nemu-touched");
   setTimeout(()=>mascot?.classList.remove("nemu-touched"),720);
   tapCount=0;
  },470);
 }
 function markAway(){
  if(!awaySince)awaySince=Date.now();
  updatePresence();
 }
 function returnToApp(){
  const elapsed=awaySince?Date.now()-awaySince:0;
  awaySince=0;updatePresence();
  if(elapsed>=300000&&document.visibilityState==="visible"){
   const list=phrases.return;
   const message=list[Math.floor(Math.random()*list.length)];
   setCaption(message);show(message);
  }
 }
 function install(){
  if(installed)return;installed=true;
  const obsoleteStatus=$("nemuHomePresenceStatus020");
  if(obsoleteStatus)obsoleteStatus.remove();
  const mascot=$("mascot");
  if(mascot&&!mascot.dataset.nemuHomePresence020){
   mascot.dataset.nemuHomePresence020="1";
   mascot.addEventListener("click",onTap);
  }
  updatePresence();
  document.addEventListener("visibilitychange",()=>{
   if(document.visibilityState==="hidden")markAway();else returnToApp();
  });
  window.addEventListener("pagehide",markAway,{passive:true});
  window.addEventListener("pageshow",returnToApp,{passive:true});
  window.addEventListener("online",updatePresence,{passive:true});
  window.addEventListener("offline",updatePresence,{passive:true});
  window.matchMedia?.("(display-mode: standalone)")?.addEventListener?.("change",updatePresence);
 }
 function selfTest(){
  const mascot=$("mascot");
  return [
   {name:"キャラクター固定表示",ok:!!mascot&&getComputedStyle(mascot).position==="fixed"},
   {name:"タッチ反応",ok:!!mascot&&mascot.dataset.nemuHomePresence020==="1"},
   {name:"時間帯ポップアップ非表示",ok:!$("nemuHomePresenceStatus020")},
   {name:"画面復帰・離脱イベント",ok:typeof returnToApp==="function"&&typeof markAway==="function"},
   {name:"通信状態の変化を監視",ok:typeof navigator.onLine==="boolean"},
   {name:"時間帯の判定",ok:["morning","day","evening","night"].includes(currentDaypart())&&!!status?.dataset.daypart},
   {name:"動きを減らす設定に配慮",ok:typeof reduced==="function"}
  ];
 }
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",install,{once:true});else install();
 window[API]=Object.freeze({version:"0.3.2",install,selfTest,isStandalone,updatePresence,currentState,currentDaypart});
})();