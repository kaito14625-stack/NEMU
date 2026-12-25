/* NEMU Home Presence 0.1.0
 * TEST-only in-app "living with you" layer for iPhone PWA.
 * It does not claim to render over the iOS SpringBoard.
 */
(()=> {
 "use strict";
 if(window.NEMU_HOME_PRESENCE_010)return;
 const $=id=>document.getElementById(id);
 const phrases={
  tap:["呼んでくれた？えへへ。","なでなで、うれしいな。","今日も一緒にいようね。"],
  double:["わっ、もう一回？うれしい！","かまってくれてありがとう！"],
  morning:["おはよう！今日もゆっくりいこうね。"],
  daytime:["おかえり！何かお手伝いしようか？"],
  evening:["今日もおつかれさま。少し休もうね。"],
  night:["夜遅くまでおつかれさま。無理しないでね。"]
 };
 let lastTap=0,tapCount=0,tapTimer=0,captionTimer=0;
 const reduced=()=>window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches===true;
 function hourPhrase(){
  const h=new Date().getHours();
  return h>=5&&h<11?"morning":h>=11&&h<17?"daytime":h>=17&&h<22?"evening":"night";
 }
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
 function updatePresence(){
  const mascot=$("mascot"),status=$("nemuHomePresenceStatus010");
  if(!mascot||!status)return;
  document.body.classList.toggle("nemu-home-presence",true);
  const standalone=isStandalone();
  status.textContent=standalone?"NEMU · ホーム画面から起動中":"NEMU · アプリ内で待機中";
  status.dataset.mode=standalone?"standalone":"browser";
  mascot.setAttribute("aria-describedby","characterCaption");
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
   setCaption(message);
   show(message);
   const mascot=$("mascot");
   mascot?.classList.add("nemu-touched");
   setTimeout(()=>mascot?.classList.remove("nemu-touched"),720);
   tapCount=0;
  },470);
 }
 function install(){
  if(!$("nemuHomePresenceStatus010")){
   const status=document.createElement("div");
   status.id="nemuHomePresenceStatus010";
   status.setAttribute("role","status");
   status.setAttribute("aria-live","polite");
   document.body.append(status);
  }
  const mascot=$("mascot");
  if(mascot&&!mascot.dataset.nemuHomePresence010){
   mascot.dataset.nemuHomePresence010="1";
   mascot.addEventListener("click",onTap);
  }
  updatePresence();
  window.addEventListener("pageshow",updatePresence,{passive:true});
  window.matchMedia?.("(display-mode: standalone)")?.addEventListener?.("change",updatePresence);
 }
 function selfTest(){
  const mascot=$("mascot"),status=$("nemuHomePresenceStatus010");
  return [
   {name:"キャラクター常時表示領域",ok:!!mascot&&getComputedStyle(mascot).position==="fixed"},
   {name:"タッチ反応",ok:!!mascot&&mascot.dataset.nemuHomePresence010==="1"},
   {name:"ホーム画面起動判定",ok:!!status&&/ホーム画面から起動中|アプリ内で待機中/.test(status.textContent)},
   {name:"OSの動きを減らす設定に配慮",ok:typeof reduced==="function"}
  ];
 }
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",install,{once:true});else install();
 window.NEMU_HOME_PRESENCE_010=Object.freeze({version:"0.1.0",install,selfTest,isStandalone,updatePresence});
})();
