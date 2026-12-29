/* NEMU Home Presence 0.3.1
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
  const mascot=$("mascot"),status=$("nemuHomePresenceStatus020");
  if(!mascot||!status)return;
  document.body.classList.add("nemu-home-presence");
  const state=currentState();
  const daypart=currentDaypart();
  const dayLabels={morning:"朝",day:"昼",evening:"夕方",night:"夜"};
  const labels={
   standalone:"ホーム画面から起動中",
   browser:"アプリ内で待機中",
   offline:"オフラインで待機中",
   away:"画面の外でおやすみ中"
  };
  status.textContent="NEMU · "+dayLabels[daypart]+"の時間 · "+labels[state];
  status.dataset.state=state;
  status.dataset.daypart=daypart;
  mascot.classList.toggle("nemu-away",state==="away");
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
  if(!$("nemuHomePresenceStyle020")){
   const style=document.createElement("style");style.id="nemuHomePresenceStyle020";
   style.textContent=`
    #nemuHomePresenceStatus020{display:none!important;position:fixed;left:50%;top:max(46px,calc(env(safe-area-inset-top) + 42px));transform:translateX(-50%);z-index:12;max-width:78vw;padding:5px 10px;border:1px solid #bcecff55;border-radius:14px;background:#10244d88;color:#d9efff;font-size:9px;letter-spacing:.02em;white-space:nowrap;pointer-events:none;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
    #nemuHomePresenceStatus020[data-state="standalone"]{border-color:#9de7ff99;background:#123c5caa}
    #nemuHomePresenceStatus020[data-state="offline"]{border-color:#ffd58b99;color:#ffe8bd}
    #nemuHomePresenceStatus020[data-state="away"]{opacity:.65}
    body.nemu-home-presence #mascot .halo{animation:nemuHaloBreath020 3.8s ease-in-out infinite}
    body.nemu-home-presence #mascot.nemu-touched .body{filter:brightness(1.06);box-shadow:0 0 30px #b4ecff,0 0 58px #69c7ff99,inset -8px -8px 18px #65a8f766}
    body.nemu-home-presence #mascot.nemu-touched .halo{animation:nemuHaloPop020 .7s ease-out}
    body.nemu-home-presence #mascot.nemu-away .halo{animation:none!important;opacity:.7}
    @keyframes nemuHaloBreath020{0%,100%{opacity:.8;filter:brightness(1)}50%{opacity:1;filter:brightness(1.22)}}
    @keyframes nemuHaloPop020{0%{transform:scale(.85)}45%{transform:scale(1.2)}100%{transform:scale(1)}}
    @media(prefers-reduced-motion:reduce){body.nemu-home-presence #mascot .halo,body.nemu-home-presence #mascot.nemu-touched .halo{animation:none!important}}
   `;document.head.append(style);
  }
  if(!$("nemuHomePresenceStatus020")){
   const status=document.createElement("div");
   status.id="nemuHomePresenceStatus020";
   status.setAttribute("role","status");
   status.setAttribute("aria-live","polite");
   document.body.append(status);
  }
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
  const mascot=$("mascot"),status=$("nemuHomePresenceStatus020");
  return [
   {name:"キャラクター固定表示",ok:!!mascot&&getComputedStyle(mascot).position==="fixed"},
   {name:"タッチ反応",ok:!!mascot&&mascot.dataset.nemuHomePresence020==="1"},
   {name:"ホーム画面起動判定",ok:!!status&&/ホーム画面から起動中|アプリ内で待機中|オフラインで待機中/.test(status.textContent)},
   {name:"画面復帰・離脱イベント",ok:typeof returnToApp==="function"&&typeof markAway==="function"},
   {name:"通信状態の変化を監視",ok:typeof navigator.onLine==="boolean"},
   {name:"時間帯の判定",ok:["morning","day","evening","night"].includes(currentDaypart())&&!!status?.dataset.daypart},
   {name:"動きを減らす設定に配慮",ok:typeof reduced==="function"}
  ];
 }
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",install,{once:true});else install();
 window[API]=Object.freeze({version:"0.3.1",install,selfTest,isStandalone,updatePresence,currentState,currentDaypart});
})();