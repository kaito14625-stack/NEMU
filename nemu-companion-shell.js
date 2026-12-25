/* NEMU Companion Shell 1.0.0
 * Character-first iPhone interface for TEST only.
 * Keeps the existing conversation, memory, voice and model engines.
 */
(()=> {
 "use strict";
 if(window.NEMU_COMPANION_SHELL_4100)return;
 const STYLE_ID="nemuCompanionShellStyle4100";
 const BUBBLE_ID="nemuCompanionBubble4100";
 let hideTimer=0, positionFrame=0, positionUntil=0, speechActive=false;
 const $=id=>document.getElementById(id);
 function ensureUI(){
  if(!document.getElementById(STYLE_ID)){
   const style=document.createElement("style");style.id=STYLE_ID;
   style.textContent=`
    /* Character-first mode: transcript remains stored, but is not the primary UI. */
    body.nemu-companion-mode>header,
    body.nemu-companion-mode>footer,
    body.nemu-companion-mode .memory-label,
    body.nemu-companion-mode .llm-status,
    body.nemu-companion-mode #messages,
    body.nemu-companion-mode .voice-controls,
    body.nemu-companion-mode .voice-settings {display:none!important}
    body.nemu-companion-mode .voice-settings[open]{display:block!important;position:fixed;left:3vw;right:3vw;bottom:82px;width:auto;z-index:48;background:#142b55f5}
    body.nemu-companion-mode .chat{flex:1;min-height:0;padding:0 12px max(8px,env(safe-area-inset-bottom));}
    body.nemu-companion-mode .input-area{padding:8px 0 7px;gap:8px;align-items:center;}
    body.nemu-companion-mode #input{height:44px;min-height:44px;border-radius:22px;background:#101e43d9;border-color:#a9dcff88;}
    body.nemu-companion-mode #micButton{width:46px;height:44px;border-radius:22px;font-size:19px;}
    body.nemu-companion-mode #sendButton{height:44px;min-width:48px;border-radius:22px;font-size:17px;}
    body.nemu-companion-mode .menu-drawer{margin:0 0 3px;background:#101e43cc;border-color:#b9e3ff55;}
    body.nemu-companion-mode .menu-drawer>summary{padding:7px 12px;font-size:10px;}
    body.nemu-companion-mode .menu-drawer>summary span{display:none}
    body.nemu-companion-mode .character-stage{height:0}
    /* Keep NEMU as a stable, larger on-screen companion instead of a roaming avatar. */
    body.nemu-companion-mode #mascot{
     position:fixed!important;left:50%!important;top:53%!important;right:auto!important;bottom:auto!important;
     width:145px!important;height:155px!important;transform:translate(-50%,-50%) scale(.92)!important;
     transform-origin:center center!important;animation:none!important;z-index:15!important;
    }
    body.nemu-companion-mode #mascot.roaming{animation:none!important}
    body.nemu-companion-mode #characterCaption{font-size:10px!important;color:#e3f3ff!important;text-shadow:0 1px 9px #07132f;margin-top:2px!important}
    #${BUBBLE_ID}{position:fixed;z-index:14;display:none;box-sizing:border-box;width:min(88vw,420px);max-height:30svh;overflow:auto;padding:12px 16px;border:1px solid #d9f2ffb8;border-radius:19px;background:linear-gradient(145deg,rgba(247,252,255,.97),rgba(208,237,255,.96));color:#17345c;box-shadow:0 9px 32px #07132f66,0 0 22px #9cddff66;font-size:14px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere;pointer-events:none;transform:translateX(-50%);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}
    #${BUBBLE_ID}.visible{display:block;animation:nemuBubbleIn4100 .22s ease-out}
    #${BUBBLE_ID}:after{content:"";position:absolute;left:var(--tail-x,50%);bottom:-9px;width:16px;height:16px;background:#d8efff;border-right:1px solid #d9f2ffb8;border-bottom:1px solid #d9f2ffb8;transform:translateX(-50%) rotate(45deg)}
    #${BUBBLE_ID}[data-kind="user"]{background:linear-gradient(145deg,#e7f5ff,#c8e5ff)}
    #${BUBBLE_ID}[data-kind="thinking"]{background:linear-gradient(145deg,#f5f2ff,#dfe8ff)}
    #nemuCompanionTools4100{position:fixed;top:max(8px,env(safe-area-inset-top));right:9px;z-index:45;display:flex;gap:6px}
    #nemuCompanionTools4100 button{padding:7px 10px;border:1px solid #d2edff66;border-radius:18px;background:#10244dcc;color:#f4fbff;font-size:12px;box-shadow:0 3px 14px #07132f55}
    #nemuCompanionShellStatus4100{position:fixed;left:9px;top:max(10px,env(safe-area-inset-top));z-index:44;max-width:48vw;padding:5px 8px;border-radius:12px;background:#10244d99;color:#d8edff;font-size:9px;pointer-events:none}
    @keyframes nemuBubbleIn4100{from{opacity:0;transform:translate(-50%,6px) scale(.97)}to{opacity:1;transform:translate(-50%,0) scale(1)}}
    @media(prefers-reduced-motion:reduce){#${BUBBLE_ID}.visible{animation:none}}
   `;
   document.head.append(style);
  }
  document.body.classList.add("nemu-companion-mode");
  if(!$(BUBBLE_ID)){
   const bubble=document.createElement("div");bubble.id=BUBBLE_ID;bubble.setAttribute("role","status");bubble.setAttribute("aria-live","polite");bubble.setAttribute("aria-atomic","true");document.body.append(bubble);
  }
  if(!$("nemuCompanionTools4100")){
   const tools=document.createElement("div");tools.id="nemuCompanionTools4100";
   tools.innerHTML='<button type="button" id="nemuCompanionVoice4100" aria-label="NEMUの音声切替">🔊</button><button type="button" id="nemuCompanionVoiceSettings4100" aria-label="声の設定">声</button>';
   document.body.append(tools);
   $("nemuCompanionVoice4100").addEventListener("click",()=>{$("voiceButton")?.click();syncVoiceButton();});
   $("nemuCompanionVoiceSettings4100").addEventListener("click",()=>{const d=document.querySelector(".voice-settings");if(d){d.open=!d.open;}});
  }
  if(!$("nemuCompanionShellStatus4100")){
   const status=document.createElement("div");status.id="nemuCompanionShellStatus4100";status.textContent="NEMU · 起動準備";document.body.append(status);
  }
 }
 function syncVoiceButton(){
  const enabled=String($("voiceButton")?.textContent||"").includes("音声 ON");
  const button=$("nemuCompanionVoice4100");if(button)button.textContent=enabled?"🔊":"🔇";
 }
 function placeBubble(){
  const bubble=$(BUBBLE_ID),mascot=$("mascot");if(!bubble||!mascot||!bubble.classList.contains("visible"))return;
  const r=mascot.getBoundingClientRect(),b=bubble.getBoundingClientRect(),gap=12;
  let x=r.left+r.width/2,y=r.top-b.height-gap;
  if(y<Math.max(8,window.visualViewport?.offsetTop||0)+8)y=Math.min(window.innerHeight-b.height-12,r.bottom+gap);
  x=Math.max(b.width/2+8,Math.min(window.innerWidth-b.width/2-8,x));
  bubble.style.left=x+"px";bubble.style.top=Math.max(8,y)+"px";
  const tail=Math.max(18,Math.min(b.width-18,r.left+r.width/2-(x-b.width/2)));
  bubble.style.setProperty("--tail-x",tail+"px");
 }
 function followMascot(ms=900){
  positionUntil=Date.now()+ms;
  if(positionFrame)return;
  const tick=()=>{placeBubble();if(Date.now()<positionUntil&&document.visibilityState==="visible")positionFrame=requestAnimationFrame(tick);else positionFrame=0;};
  positionFrame=requestAnimationFrame(tick);
 }
 function showBubble(value,kind="bot",duration){
  ensureUI();const bubble=$(BUBBLE_ID);if(!bubble)return;
  const text=String(value||"").trim();if(!text)return;
  bubble.textContent=text.slice(0,1200);bubble.dataset.kind=kind;bubble.classList.add("visible");
  clearTimeout(hideTimer);
  followMascot(1400);
  if(duration!==0){const ms=duration||Math.max(6500,Math.min(18000,text.length*95));hideTimer=setTimeout(()=>bubble.classList.remove("visible"),ms);}
 }
 function wrapGlobal(name,wrapper){
  const original=window[name];if(typeof original!=="function"||original.__nemuCompanionWrapped)return;
  const wrapped=wrapper(original);wrapped.__nemuCompanionWrapped=true;window[name]=wrapped;
 }
 function installHooks(){
  wrapGlobal("addMessage",original=>function(text,role="bot",sources=[],target=null){
   const result=original.apply(this,arguments);
   if(role==="user")showBubble("「"+String(text||"").slice(0,170)+"」", "user",4200);
   else showBubble(text,"bot");
   return result;
  });
  wrapGlobal("speak",original=>function(text){
   return original.apply(this,arguments);
  });
  wrapGlobal("setThinking",original=>function(on){
   if(on)showBubble("うーん…ちょっと考えているね。","thinking",0);
   else if($(BUBBLE_ID)?.dataset.kind==="thinking")showBubble("できたよ。","bot",2800);
   return original.apply(this,arguments);
  });
  const mascot=$("mascot");
  if(mascot&&!mascot.dataset.nemuBubbleFollow4100){
   mascot.dataset.nemuBubbleFollow4100="1";
   const observer=new MutationObserver(()=>followMascot(800));
   observer.observe(mascot,{attributes:true,attributeFilter:["style","class"]});
   mascot.addEventListener("pointerdown",()=>followMascot(5000),{passive:true});
   mascot.addEventListener("pointerup",()=>followMascot(1200),{passive:true});
  }
  window.addEventListener("resize",()=>followMascot(500),{passive:true});
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")followMascot(500);else{clearTimeout(hideTimer);if(positionFrame)cancelAnimationFrame(positionFrame);positionFrame=0;}});
  const input=$("input");
  if(input)input.placeholder="NEMUに話しかけてみて…";
  const send=$("sendButton");if(send)send.textContent="➤";
  const mic=$("micButton");if(mic)mic.title="NEMUに声で話しかける";
  const menu=document.querySelector(".menu-drawer>summary");if(menu){menu.childNodes[0].textContent="☰ 機能メニュー";}
  if(typeof recognition!=="undefined"&&recognition&&!recognition.__nemuBubbleHook4100){
   const old=recognition.onresult;
   recognition.onresult=function(event){
    if(typeof old==="function")old.call(this,event);
    let spoken="";for(let i=event.resultIndex;i<event.results.length;i++)spoken+=event.results[i][0]?.transcript||"";
    if(spoken)showBubble(spoken,"user",0);
   };
   recognition.__nemuBubbleHook4100=true;
  }
  syncVoiceButton();
 }
 function speechStarted(text){
  speechActive=true;clearTimeout(hideTimer);showBubble(text,"bot",0);
 }
 function speechFinished(){
  speechActive=false;clearTimeout(hideTimer);
  hideTimer=setTimeout(()=>{const bubble=$(BUBBLE_ID);if(bubble?.dataset.kind==="bot")bubble.classList.remove("visible");},1200);
 }
 function selfTest(){
  const checks=[];
  checks.push({name:"キャラクター中心モード",ok:document.body.classList.contains("nemu-companion-mode")});
  checks.push({name:"吹き出しDOM",ok:!!$(BUBBLE_ID)});
  checks.push({name:"音声終了連動フック",ok:typeof speechStarted==="function"&&typeof speechFinished==="function"});
  checks.push({name:"既存チャット入力を維持",ok:!!$("input")&&!!$("micButton")&&!!$("sendButton")});
  checks.push({name:"既存キャラクターを維持",ok:!!$("mascot")});
  checks.push({name:"キャラクター固定・下寄せ",ok:!!$("mascot")&&getComputedStyle($("mascot")).position==="fixed"&&getComputedStyle($("mascot")).top!=="auto"});
  return checks;
 }
 function boot(){
  ensureUI();installHooks();
  const status=$("nemuCompanionShellStatus4100");
  if(status)status.textContent="NEMU · キャラクター待機中";
  setTimeout(()=>{if(!$(BUBBLE_ID)?.classList.contains("visible"))showBubble("おかえり！今日は何をお話ししよう？","bot",7000);},900);
  if("serviceWorker" in navigator){
   navigator.serviceWorker.register("./nemu-test-sw.js",{scope:"./test346.html",updateViaCache:"none"}).then(reg=>{
    const text=navigator.serviceWorker.controller?"本体キャッシュ利用可能":"本体を保存中（次回起動から適用）";
    if(status)status.textContent="NEMU · "+text;
    reg.update().catch(()=>{});
   }).catch(error=>{if(status)status.textContent="NEMU · オンライン起動（保存準備未完了）";console.warn("NEMU TEST service worker registration:",error);});
  }else if(status)status.textContent="NEMU · この環境ではオフライン保存非対応";
 }
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot();
 window.NEMU_COMPANION_SHELL_4100={version:"1.3.0",showBubble,speechStarted,speechFinished,selfTest,boot};
})();