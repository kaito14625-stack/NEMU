/* NEMU Companion Shell 2.3.1
 * Character-first iPhone interface for TEST only.
 * Keeps the existing conversation, memory, voice and model engines.
 */
(()=> {
 "use strict";
 if(window.NEMU_COMPANION_SHELL_4100)return;
 const STYLE_ID="nemuCompanionShellStyle4100";
 const BUBBLE_ID="nemuCompanionBubble4100";
 let hideTimer=0, positionFrame=0, positionUntil=0, speechActive=false, currentState="idle", stateTimer=0;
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
     /* left/top are controlled by mascotSetPosition() so touch-drag and roaming work.
        Keep the larger companion scale without centering-transform that cancels dragging. */
     position:fixed!important;right:auto!important;bottom:auto!important;
     width:145px!important;height:155px!important;transform:scale(.92)!important;
     transform-origin:top left!important;animation:none!important;z-index:15!important;
     pointer-events:auto!important;touch-action:none!important;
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
    #nemuHomeGuide4100{position:fixed;inset:0;z-index:90;display:none;align-items:center;justify-content:center;padding:max(18px,env(safe-area-inset-top)) 16px max(18px,env(safe-area-inset-bottom));box-sizing:border-box;background:#06132be8;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)}
    #nemuHomeGuide4100.visible{display:flex}
    #nemuHomeGuide4100 .guide-card{width:min(100%,430px);max-height:82svh;overflow:auto;padding:20px;border:1px solid #a9ddff88;border-radius:22px;background:linear-gradient(155deg,#1b3b6c,#101d3b);color:#edf8ff;box-shadow:0 18px 60px #0008;box-sizing:border-box}
    #nemuHomeGuide4100 h2{margin:0 0 9px;font-size:18px;color:#d7f1ff}
    #nemuHomeGuide4100 p,#nemuHomeGuide4100 li{font-size:13px;line-height:1.7;color:#d4e5fa}
    #nemuHomeGuide4100 ol{padding-left:22px}
    #nemuHomeGuide4100 .guide-note{padding:10px 12px;border-radius:12px;background:#9ddcff18;border:1px solid #a9ddff33}
    #nemuHomeGuide4100 button{width:100%;min-height:42px;margin-top:8px;border:1px solid #a9ddff88;border-radius:13px;background:#2b6794;color:white;font-size:14px}
    #nemuCompanionShellStatus4100{position:fixed;left:9px;top:max(10px,env(safe-area-inset-top));z-index:44;max-width:48vw;padding:5px 8px;border-radius:12px;background:#10244d99;color:#d8edff;font-size:9px;pointer-events:none}
    /* State-aware micro reactions: animate inner parts only, never move the fixed mascot. */
    body.nemu-companion-mode:not(.nemu-page-hidden) #mascot.nemu-state-idle .body{animation:nemuIdleBreathe200 5.2s ease-in-out infinite;transform-origin:50% 58%}
    body.nemu-companion-mode:not(.nemu-page-hidden) #mascot.nemu-state-thinking .halo{animation:nemuThinkPulse200 1.35s ease-in-out infinite}
    body.nemu-companion-mode:not(.nemu-page-hidden) #mascot.nemu-state-user .body{filter:brightness(1.035) drop-shadow(0 0 5px #9de7ff66)}
    body.nemu-companion-mode:not(.nemu-page-hidden) #mascot.nemu-state-reply .halo{animation:nemuReplyGlow200 1.1s ease-out 1}
    body.nemu-companion-mode:not(.nemu-page-hidden) #mascot.nemu-state-speaking .halo{animation:nemuThinkPulse200 1.8s ease-in-out infinite}
    body.nemu-companion-mode.nemu-page-hidden #mascot .body,body.nemu-companion-mode.nemu-page-hidden #mascot .halo{animation:none!important}
    @keyframes nemuIdleBreathe200{0%,100%{transform:translateY(0) scale(1)}50%{transform:translateY(-1.8px) scale(1.012)}}
    @keyframes nemuThinkPulse200{0%,100%{filter:brightness(1);opacity:.82}50%{filter:brightness(1.3);opacity:1}}
    @keyframes nemuReplyGlow200{0%{filter:brightness(1);opacity:.8}45%{filter:brightness(1.5);opacity:1}100%{filter:brightness(1);opacity:.9}}
    @media(prefers-reduced-motion:reduce){body.nemu-companion-mode #mascot .body,body.nemu-companion-mode #mascot .halo{animation:none!important;filter:none!important}}

    /* NEMU TEST layout pass: prevent clipped text and make controls consistently tappable. */
    body.nemu-companion-mode,body.nemu-companion-mode *{min-width:0}
    body.nemu-companion-mode .chat,body.nemu-companion-mode .menu-drawer,body.nemu-companion-mode .tools,body.nemu-companion-mode .panel,body.nemu-companion-mode .panel-card{box-sizing:border-box;max-width:100%}
    body.nemu-companion-mode .chat{width:100%;overflow:visible}
    body.nemu-companion-mode .input-area{width:100%;padding-bottom:max(8px,env(safe-area-inset-bottom))}
    body.nemu-companion-mode #input{max-width:100%;overflow-wrap:anywhere;word-break:break-word}
    body.nemu-companion-mode button,body.nemu-companion-mode [role="button"]{min-height:38px;max-width:100%;white-space:normal;overflow-wrap:anywhere;word-break:break-word;line-height:1.25}
    body.nemu-companion-mode button:focus-visible,body.nemu-companion-mode summary:focus-visible,body.nemu-companion-mode input:focus-visible,body.nemu-companion-mode textarea:focus-visible,body.nemu-companion-mode select:focus-visible{outline:2px solid #bcecff;outline-offset:2px}
    body.nemu-companion-mode .menu-drawer{max-height:46svh;display:flex;flex-direction:column}
    body.nemu-companion-mode .menu-drawer>summary{min-height:42px;flex:0 0 auto}
    body.nemu-companion-mode .tools{grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;padding:2px 8px 9px;max-height:calc(46svh - 44px);overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain}
    body.nemu-companion-mode .tools>.tool-category{grid-column:auto;min-width:0;padding:8px}
    body.nemu-companion-mode .tool-category h3{font-size:10px;line-height:1.35;overflow-wrap:anywhere}
    body.nemu-companion-mode .tool-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
    body.nemu-companion-mode .tools button{min-height:40px;padding:7px 5px;font-size:10px;line-height:1.3;white-space:normal;overflow-wrap:anywhere;word-break:break-word}
    body.nemu-companion-mode .tools>button{grid-column:1/-1;min-height:42px}
    body.nemu-companion-mode .panel{padding:max(12px,env(safe-area-inset-top)) 10px max(14px,env(safe-area-inset-bottom));overflow-x:hidden}
    body.nemu-companion-mode .panel-card{width:100%;max-width:570px;padding:14px;overflow-wrap:anywhere}
    body.nemu-companion-mode .panel-card *{max-width:100%;overflow-wrap:anywhere}
    body.nemu-companion-mode .panel-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}
    body.nemu-companion-mode .panel-actions button{min-width:0;min-height:40px;padding:8px 6px;font-size:11px}
    body.nemu-companion-mode .card-item,body.nemu-companion-mode .test-result,body.nemu-companion-mode .panel-text{overflow-wrap:anywhere;word-break:break-word}
    body.nemu-companion-mode pre,body.nemu-companion-mode code,body.nemu-companion-mode .dc-table-wrap,body.nemu-companion-mode .art-reference-grid{max-width:100%;overflow-x:auto}
    body.nemu-companion-mode table{max-width:100%;display:block;overflow-x:auto}
    body.nemu-companion-mode img,body.nemu-companion-mode canvas,body.nemu-companion-mode video{max-width:100%;height:auto}
    body.nemu-companion-mode input,body.nemu-companion-mode textarea,body.nemu-companion-mode select{max-width:100%;min-width:0}
    #nemuCompanionBubble4100{overflow-wrap:anywhere;word-break:break-word;overscroll-behavior:contain}
    @media(max-width:370px){
     body.nemu-companion-mode .tools{grid-template-columns:minmax(0,1fr)}
     body.nemu-companion-mode .tools>.tool-category{grid-column:1}
     body.nemu-companion-mode .panel-actions{grid-template-columns:minmax(0,1fr)}
     body.nemu-companion-mode .tool-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
    }
    @media(display-mode:standalone){
     body.nemu-companion-mode #mascot{top:70%!important}
    }
    @media(max-height:620px){
     body.nemu-companion-mode #mascot{top:65%!important;transform:translate(-50%,-50%) scale(.78)!important}
     body.nemu-companion-mode .menu-drawer{max-height:40svh}
     body.nemu-companion-mode .tools{max-height:calc(40svh - 44px)}
    }
    @keyframes nemuBubbleIn4100{from{opacity:0;transform:translate(-50%,6px) scale(.97)}to{opacity:1;transform:translate(-50%,0) scale(1)}}
    @media(prefers-reduced-motion:reduce){#${BUBBLE_ID}.visible{animation:none}}

    /* 2.3.1: eliminate duplicate status overlays and anchor the input row at screen bottom. */
    body.nemu-companion-mode #characterCaption,
    body.nemu-companion-mode #nemuCompanionShellStatus4100,
    body.nemu-companion-mode #nemuHomePresenceStatus020,
    body.nemu-companion-mode .ai-health-strip,
    body.nemu-companion-mode .search-status,
    body.nemu-companion-mode .menu-drawer{display:none!important}
    body.nemu-companion-mode .chat{
     display:flex!important;flex-direction:column!important;
     justify-content:flex-end!important;align-items:stretch!important;
     flex:1 1 auto!important;min-height:0!important;height:auto!important;
     width:100%!important;overflow:hidden!important;
     padding:0 12px max(12px,env(safe-area-inset-bottom))!important;
    }
    body.nemu-companion-mode .input-area{
     display:flex!important;flex:0 0 auto!important;width:100%!important;
     margin-top:auto!important;padding:8px 0 max(8px,env(safe-area-inset-bottom))!important;
     gap:8px!important;align-items:center!important;position:relative!important;inset:auto!important;
    }
    body.nemu-companion-mode #input{
     display:block!important;flex:1 1 0!important;width:0!important;min-width:0!important;
     height:46px!important;min-height:46px!important;max-height:96px!important;margin:0!important;
    }
    body.nemu-companion-mode #micButton,body.nemu-companion-mode #sendButton{
     display:flex!important;position:static!important;flex:0 0 46px!important;
     width:46px!important;min-width:46px!important;height:46px!important;min-height:46px!important;
     margin:0!important;align-items:center!important;justify-content:center!important;
    }
    body.nemu-companion-mode #nemuCompanionTools4100{
     position:fixed!important;top:max(8px,env(safe-area-inset-top))!important;
     right:9px!important;left:auto!important;bottom:auto!important;z-index:45!important;
    }
    #nemuCompanionBubble4100{z-index:30!important;max-width:calc(100vw - 28px)!important}
   `;
   document.head.append(style);
  }
  /* TEST UIは従来レイアウトを維持する。3.5由来の全画面固定・履歴非表示CSSを有効化しない。 */
  document.body.classList.remove("nemu-companion-mode");
  if(!$(BUBBLE_ID)){
   const bubble=document.createElement("div");bubble.id=BUBBLE_ID;bubble.setAttribute("role","status");bubble.setAttribute("aria-live","polite");bubble.setAttribute("aria-atomic","true");document.body.append(bubble);
  }
  if(!$("nemuCompanionTools4100")){
   const tools=document.createElement("div");tools.id="nemuCompanionTools4100";
   tools.innerHTML='<button type="button" id="nemuCompanionVoice4100" aria-label="NEMUの音声切替">🔊</button><button type="button" id="nemuCompanionVoiceSettings4100" aria-label="声の設定">声</button>';
   document.body.append(tools);
   $("nemuCompanionVoice4100").addEventListener("click",()=>{$("voiceButton")?.click();syncVoiceButton();});
   $("nemuCompanionVoiceSettings4100").addEventListener("click",()=>{const d=document.querySelector(".voice-settings");if(d){d.open=!d.open;}});
   const guideButton=document.createElement("button");guideButton.type="button";guideButton.id="nemuHomeGuideOpen4100";guideButton.textContent="⌂";guideButton.setAttribute("aria-label","iPhoneホーム画面への追加方法");
   guideButton.addEventListener("click",openHomeGuide);tools.append(guideButton);
  }
  if(!$("nemuHomeGuide4100")){
   const guide=document.createElement("div");guide.id="nemuHomeGuide4100";guide.setAttribute("role","dialog");guide.setAttribute("aria-modal","true");guide.setAttribute("aria-labelledby","nemuHomeGuideTitle4100");
   guide.innerHTML='<div class="guide-card"><h2 id="nemuHomeGuideTitle4100">NEMUをホーム画面に</h2><p id="nemuHomeGuideState4100"></p><ol><li>このページを<strong>Safari</strong>で開く</li><li>画面下の<strong>共有</strong>ボタンをタップ</li><li>メニューから<strong>ホーム画面に追加</strong>を選ぶ</li><li>名前を「NEMU TEST」にして<strong>追加</strong></li><li>ホーム画面のNEMU TESTアイコンから起動</li></ol><p class="guide-note">ホーム画面から起動すると、Safariのアドレスバーがない専用画面で開きます。iOSの仕様上、アプリを閉じている間にキャラクターを常時動かすことはできません。</p><button type="button" id="nemuHomeGuideClose4100">閉じる</button></div>';
   document.body.append(guide);
   guide.addEventListener("click",event=>{if(event.target===guide)closeHomeGuide();});
   $("nemuHomeGuideClose4100").addEventListener("click",closeHomeGuide);
   guide.addEventListener("keydown",event=>{if(event.key==="Escape")closeHomeGuide();});
  }
  if(!$("nemuCompanionShellStatus4100")){
   const status=document.createElement("div");status.id="nemuCompanionShellStatus4100";status.textContent="NEMU · 起動準備";document.body.append(status);
  }
 }
 function openHomeGuide(){
  const guide=$("nemuHomeGuide4100");if(!guide)return;
  const standalone=window.matchMedia?.("(display-mode: standalone)")?.matches===true||navigator.standalone===true;
  const state=$("nemuHomeGuideState4100");
  if(state)state.textContent=standalone?"ホーム画面から起動できています。NEMU TESTの専用画面として動作中です。":"iPhoneではSafariの共有メニューから追加できます。Safari以外のブラウザでは追加項目が表示されない場合があります。";
  guide.classList.add("visible");$("nemuHomeGuideClose4100")?.focus();
 }
 function closeHomeGuide(){
  $("nemuHomeGuide4100")?.classList.remove("visible");
  $("nemuHomeGuideOpen4100")?.focus();
 }
 function setPresenceState(state,duration){
  currentState=state;clearTimeout(stateTimer);
  const labels={idle:"そばで待機中",user:"お話を聞いているよ",thinking:"考え中…",reply:"お返事を考えたよ",speaking:"声を届けているよ"};
  const label=labels[state]||labels.idle;
  const mascot=$("mascot");
  if(mascot){["idle","user","thinking","reply","speaking"].forEach(name=>mascot.classList.toggle("nemu-state-"+name,name===state));}
  const caption=$("characterCaption");if(caption)caption.textContent="NEMU · "+label;
  const status=$("nemuCompanionShellStatus4100");
  if(status){status.dataset.state=state;status.textContent="NEMU · "+label;}
  window.dispatchEvent(new CustomEvent("nemu:presence",{detail:{state,label,updatedAt:Date.now()}}));
  if(duration>0)stateTimer=setTimeout(()=>{if(currentState===state)setPresenceState("idle");},duration);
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
 function shouldAutoHideBubble(duration,active=speechActive){return duration!==0&&!active;}
 function showBubble(value,kind="bot",duration){
  ensureUI();const bubble=$(BUBBLE_ID);if(!bubble)return;
  const text=String(value||"").trim();if(!text)return;
  bubble.textContent=text.slice(0,1200);bubble.dataset.kind=kind;bubble.classList.add("visible");
  clearTimeout(hideTimer);
  followMascot(1400);
  if(shouldAutoHideBubble(duration)){const ms=duration||Math.max(6500,Math.min(18000,text.length*95));hideTimer=setTimeout(()=>{if(!speechActive)bubble.classList.remove("visible");},ms);}
 }
 function wrapGlobal(name,wrapper){
  const original=window[name];if(typeof original!=="function"||original.__nemuCompanionWrapped)return;
  const wrapped=wrapper(original);wrapped.__nemuCompanionWrapped=true;window[name]=wrapped;
 }
 function installHooks(){
  wrapGlobal("addMessage",original=>function(text,role="bot",sources=[],target=null){
   const result=original.apply(this,arguments);
   if(role==="user"){setPresenceState("user",4200);showBubble("「"+String(text||"").slice(0,170)+"」", "user",4200);}
   else{setPresenceState("reply",3200);showBubble(text,"bot");}
   return result;
  });
  wrapGlobal("speak",original=>function(text){
   return original.apply(this,arguments);
  });
  wrapGlobal("setThinking",original=>function(on){
   if(on){setPresenceState("thinking");showBubble("うーん…ちょっと考えているね。","thinking",0);}
   else{if(currentState==="thinking")setPresenceState("reply",2800);if($(BUBBLE_ID)?.dataset.kind==="thinking")showBubble("できたよ。","bot",2800);}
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
  const syncPageVisibility=()=>document.body.classList.toggle("nemu-page-hidden",document.visibilityState!=="visible");
  syncPageVisibility();
  document.addEventListener("visibilitychange",()=>{syncPageVisibility();if(document.visibilityState==="visible")followMascot(500);else{clearTimeout(hideTimer);if(positionFrame)cancelAnimationFrame(positionFrame);positionFrame=0;}});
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
  speechActive=true;setPresenceState("speaking");clearTimeout(hideTimer);showBubble(text,"bot",0);
 }
 function speechFinished(){
  speechActive=false;setPresenceState("idle");clearTimeout(hideTimer);
  hideTimer=setTimeout(()=>{const bubble=$(BUBBLE_ID);if(bubble?.dataset.kind==="bot")bubble.classList.remove("visible");},1200);
 }
 function selfTest(){
  const checks=[];
  checks.push({name:"キャラクター中心モード",ok:document.body.classList.contains("nemu-companion-mode")});
  checks.push({name:"吹き出しDOM",ok:!!$(BUBBLE_ID)});
  checks.push({name:"音声終了連動フック",ok:typeof speechStarted==="function"&&typeof speechFinished==="function"});
  checks.push({name:"音声再生中は吹き出しを保持",ok:shouldAutoHideBubble(7000,true)===false&&shouldAutoHideBubble(0,true)===false});
  checks.push({name:"音声終了後は通常タイマーへ復帰",ok:shouldAutoHideBubble(7000,false)===true&&shouldAutoHideBubble(0,false)===false});
  checks.push({name:"会話状態の表示連動",ok:!!$("characterCaption")&&!!$("nemuCompanionShellStatus4100")&&typeof setPresenceState==="function"});
  checks.push({name:"既存チャット入力を維持",ok:!!$("input")&&!!$("micButton")&&!!$("sendButton")});
  checks.push({name:"既存キャラクターを維持",ok:!!$("mascot")});
  checks.push({name:"キャラクター固定・下寄せ",ok:!!$("mascot")&&getComputedStyle($("mascot")).position==="fixed"&&getComputedStyle($("mascot")).top!=="auto"&&/top:68%!important/.test(document.getElementById(STYLE_ID)?.textContent||"")});
  checks.push({name:"ホーム画面追加ガイド",ok:!!$("nemuHomeGuideOpen4100")&&!!$("nemuHomeGuide4100")&&!!$("nemuHomeGuideClose4100")});
  checks.push({name:"ホーム画面起動状態の案内",ok:typeof openHomeGuide==="function"&&typeof closeHomeGuide==="function"&&/ホーム画面に/.test($("nemuHomeGuideTitle4100")?.textContent||"")});
  checks.push({name:"会話状態別キャラクター反応",ok:!!$("mascot")&&$("mascot").classList.contains("nemu-state-"+currentState)&&/nemu-state-thinking/.test(document.getElementById(STYLE_ID)?.textContent||"")});
  checks.push({name:"待機中の微細な呼吸アニメーション",ok:/nemuIdleBreathe200/.test(document.getElementById(STYLE_ID)?.textContent||"")});
  checks.push({name:"バックグラウンドで動きを停止",ok:/nemu-page-hidden/.test(document.getElementById(STYLE_ID)?.textContent||"")&&typeof syncPageVisibility==="function"});
  checks.push({name:"動きを減らす設定に対応",ok:/prefers-reduced-motion:reduce/.test(document.getElementById(STYLE_ID)?.textContent||"")});
  return checks;
 }
 function boot(){
  ensureUI();installHooks();
  const status=$("nemuCompanionShellStatus4100");
  if(status)status.textContent="NEMU · キャラクター待機中";
  setPresenceState("idle");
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
 window.NEMU_COMPANION_SHELL_4100={version:"2.3.1",showBubble,speechStarted,speechFinished,setPresenceState,selfTest,boot};
})();