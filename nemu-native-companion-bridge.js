/* NEMU Native Companion Bridge 0.1.0
 * TEST-only adapter for a future iOS WKWebView host.
 * Sends presence metadata only; never forwards chat text, memory, or voice transcripts.
 */
(()=> {
 "use strict";
 const KEY="NEMU_NATIVE_COMPANION_BRIDGE";
 if(window[KEY])return;
 const VERSION="0.1.0",CHANNEL="nemu";
 const $=id=>document.getElementById(id);
 const labels={idle:"そばで待機中",user:"お話を聞いているよ",thinking:"考え中…",reply:"お返事を考えたよ",speaking:"声を届けているよ"};
 let readySent=false;
 function handler(){try{return window.webkit?.messageHandlers?.[CHANNEL]||null;}catch(_){return null;}}
 function isNativeHost(){const h=handler();return !!h&&typeof h.postMessage==="function";}
 function send(type,payload={}){
  const h=handler();if(!h||typeof h.postMessage!=="function")return false;
  try{h.postMessage({schema:"nemu.native-companion",version:VERSION,type,payload,source:"NEMU TEST",sentAt:Date.now()});return true;}
  catch(error){console.warn("NEMU native bridge send failed:",error);return false;}
 }
 function isStandalone(){return window.matchMedia?.("(display-mode: standalone)")?.matches===true||navigator.standalone===true;}
 function publishPresence(detail={}){
  const state=Object.prototype.hasOwnProperty.call(labels,detail.state)?detail.state:"idle";
  send("presence",{state,label:labels[state],updatedAt:Number(detail.updatedAt)||Date.now(),standalone:isStandalone()});
 }
 function publishReady(){
  if(readySent)return;readySent=true;
  send("ready",{bridgeVersion:VERSION,nativeHost:isNativeHost(),standalone:isStandalone(),capabilities:["presence","focus-input","start-voice","toggle-voice"],voiceTransport:"web-speech-api-only",privacy:"presence-only"});
 }
 function receive(command){
  if(!command||typeof command!=="object"||Array.isArray(command))return {ok:false,error:"invalid-command"};
  const action=String(command.action||"");
  if(action==="focus-input"||action==="open-chat"){
   const input=$("input");if(!input)return {ok:false,error:"input-unavailable"};
   input.focus({preventScroll:false});send("command-result",{action,ok:true});return {ok:true,action};
  }
  if(action==="start-voice"){
   const mic=$("micButton");
   if(!mic||mic.disabled)return {ok:false,error:"microphone-unavailable"};
   // A successful DOM click is not proof that speech capture can start.
   // Match the Web Speech API capability check used by test346.html setupMic().
   const SpeechAPI=window.SpeechRecognition||window.webkitSpeechRecognition;
   if(typeof SpeechAPI!=="function")return {ok:false,error:"speech-recognition-unavailable"};
   mic.click();send("command-result",{action,ok:true,transport:"web-speech-api"});return {ok:true,action,transport:"web-speech-api"};
  }
  if(action==="toggle-voice"){
   const voice=$("voiceButton");if(!voice||voice.disabled)return {ok:false,error:"voice-control-unavailable"};
   voice.click();send("command-result",{action,ok:true});return {ok:true,action};
  }
  return {ok:false,error:"unsupported-command"};
 }
 function selfTest(){
  return [
   {name:"ネイティブ連携ブリッジ初期化",ok:!!window[KEY]},
   {name:"WKWebView接続状態を安全に判定",ok:typeof isNativeHost()==="boolean"},
   {name:"会話本文を送らないプライバシー設計",ok:!String(send).includes("textContent")&&!String(send).includes("transcript")},
   {name:"ホーム画面起動状態を取得",ok:typeof isStandalone()==="boolean"},
   {name:"ネイティブ操作を許可リストで制限",ok:receive({action:"__invalid__"}).error==="unsupported-command"},
   {name:"音声開始操作の接続先",ok:typeof $("micButton")?.click==="function"},\n   {name:"音声認識APIの有無を検査",ok:typeof (window.SpeechRecognition||window.webkitSpeechRecognition)==="function"},
   {name:"会話入力への接続先",ok:typeof $("input")?.focus==="function"}
  ];
 }
 window.addEventListener("nemu:presence",event=>publishPresence(event.detail||{}));
 window.addEventListener("pageshow",publishReady,{once:true});
 window[KEY]=Object.freeze({version:VERSION,isNativeHost,isStandalone,publishPresence,receive,selfTest});
 setTimeout(publishReady,0);
})();