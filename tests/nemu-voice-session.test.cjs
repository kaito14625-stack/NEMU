const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "test346.html"), "utf8");

test("通常チャットでは初回開始コマンド待機を起動せず、音声会話ボタンを開始経路とする", () => {
  const helper = html.slice(html.indexOf("function scheduleInitialVoiceCommandRecognition"), html.indexOf("function setupMic(){"));
  const mic = html.slice(html.indexOf("function setupMic(){"), html.indexOf("DIARY / TASKS"));
  const onerror = mic.slice(mic.indexOf("recognition.onerror=e=>"), mic.indexOf("recognition.onend=()=>"));
  const onend = mic.slice(mic.indexOf("recognition.onend=()=>"), mic.indexOf("};", mic.indexOf("recognition.onend=()=>")) + 2);
  assert.match(helper, /initialVoiceCommandWaiting/);
  assert.match(helper, /recognition\.start\(\)/);
  assert.match(helper, /initialVoiceCommandRetryCount/);
  assert.match(onerror, /if\(initialVoiceCommandWaiting\)/);
  assert.match(onerror, /scheduleInitialVoiceCommandRecognition/);
  assert.match(onend, /if\(initialVoiceCommandWaiting\)/);
  assert.doesNotMatch(onend, /scheduleInitialVoiceCommandRecognition\(350\)/);
  assert.match(onend, /pendingVoiceModeCommand/);
});

test("音声認識の再開失敗で音声会話を終了せず自動再試行する", () => {
  const start = html.slice(html.indexOf("function startVoiceRecognition(){"), html.indexOf("function startVoiceConversationGreeting(){"));
  assert.match(start, /voiceRecognitionRetryCount\+\+/);
  assert.match(start, /startVoiceRecognition\(\);/);
  assert.doesNotMatch(start.slice(start.indexOf("}catch(error){")), /voiceSessionActive=false/);
});

test("終了案内は単一utteranceを再試行可能にし、終了前に700msの余裕を置く", () => {
  const exit = html.slice(html.indexOf("function announceVoiceConversationExit(){"), html.indexOf("function armWakeWordFromGesture(event){"));
  assert.match(exit, /const text="音声会話を終了します。"/);
  assert.match(exit, /utterance\.onend=\(\)=>close\(false\)/);
  assert.match(exit, /retried=true/);
  assert.match(exit, /finishDelay=setTimeout\(\(\)=>\{if\(generation===nemuVoiceGeneration\)setVoiceConversationMode\(false\);\},700\)/);
  assert.match(exit, /watchdog=setTimeout\(\(\)=>close\(true\),28000\)/);
});

test("一時的な音声認識エラーで確定済みテキストを破棄しない", () => {
  const mic = html.slice(html.indexOf("function setupMic(){"), html.indexOf("DIARY / TASKS"));
  const onerror = mic.slice(mic.indexOf("recognition.onerror=e=>"), mic.indexOf("recognition.onend=()=>"));
  assert.doesNotMatch(onerror, /finalTranscript=""/);
  assert.match(onerror, /scheduleVoiceRecognitionRestart\(e\.error==="no-speech"\?450:850\)/);
});

test("聞き取り終了後は短い間隔で音声認識を再開する", () => {
  assert.match(html, /scheduleVoiceRecognitionRestart\(Math\.min\(900,350\+voiceSilenceCount\*80\)\)/);
});


test("指定された初回開始から音声対話終了までの音声操作を保証する", () => {
  const mic = html.slice(html.indexOf("function setupMic(){"), html.indexOf("DIARY / TASKS"));
  const dispatch = mic.slice(mic.indexOf("const dispatchVoiceModeCommand="), mic.indexOf("recognition.onstart="));
  const onend = mic.slice(mic.indexOf("recognition.onend=()=>"), mic.indexOf("};", mic.indexOf("recognition.onend=()=>")) + 2);
  const micButton = html.slice(html.indexOf('bind("micButton"'), html.indexOf('const voiceSelect=$("voiceSelect")'));
  assert.match(html, /音声(?:会話|対話).*開始/);
  assert.match(html, /function isVoiceConversationExitCommand\(value\)/);
  assert.match(html, /const text="音声会話を終了します。"/);
  assert.match(dispatch, /pendingVoiceModeCommand="start"/);
  assert.match(dispatch, /pendingVoiceModeCommand="exit"/);
  assert.doesNotMatch(dispatch, /recognition\.stop\(\)/);
  assert.doesNotMatch(dispatch, /setVoiceConversationMode\(true\)|announceVoiceConversationExit\(\)/);
  assert.match(onend, /if\(pendingVoiceModeCommand\)/);
  assert.ok(onend.indexOf('command==="start"') < onend.indexOf("setVoiceConversationMode(true)"));
  assert.ok(onend.indexOf('command==="exit"') < onend.indexOf("announceVoiceConversationExit()"));
  assert.match(micButton, /通常チャットではマイクを起動しない/);
  assert.doesNotMatch(micButton, /recognition\.start\(\)/);
});


test("音声会話開始は専用ボタンから行い、通常チャットでは音声認識を開始しない", () => {
  const micButton = html.slice(html.indexOf('bind("micButton"'), html.indexOf('const voiceSelect=$("voiceSelect")'));
  const onstart = html.slice(html.indexOf("recognition.onstart=()=>"), html.indexOf("recognition.onresult=e=>"));
  assert.match(micButton, /wakeWordListening=false/);
  assert.doesNotMatch(micButton, /wakeWordListening=true/);
  assert.match(micButton, /通常チャットではマイクを起動しない/);
  assert.doesNotMatch(micButton, /recognition\.start\(\)/);
  assert.doesNotMatch(micButton, /unlockNemuSpeechFromGesture\(beginInitialListening\)/);
  assert.doesNotMatch(onstart, /Hey NEMU/);
});

test("音声会話中の確定音声はトーク入力欄へ即時反映する", () => {
  const mic = html.slice(html.indexOf("function setupMic(){"), html.indexOf("DIARY / TASKS"));
  const onresult = mic.slice(mic.indexOf("recognition.onresult=e=>"), mic.indexOf("recognition.onerror=e=>"));
  assert.match(onresult, /scheduleVoiceTranscriptCommit\(finalTranscript\)/);
  assert.match(onresult, /聞き取ったよ：/);
  const commit = html.slice(html.indexOf("function scheduleVoiceTranscriptCommit"), html.indexOf("function shouldRestartVoiceSession"));
  assert.match(commit, /input\.value=value/);
  assert.match(commit, /resizeChatInput\(\)/);
  assert.match(commit, /setTimeout\(\(\)=>/);
  assert.match(commit, /sendMessage\(\)/);
  assert.match(commit, /pendingVoiceTranscriptQueue\.push\(value\)/);
});


test("初回の読み上げ解錠は空白utteranceを短時間で破棄し、音声認識と競合させない", () => {
  const unlock = html.slice(html.indexOf("function unlockNemuSpeechFromGesture"), html.indexOf("function classifyVoiceEmotion"));
  assert.match(unlock, /SpeechSynthesisUtterance\(" "\)/);
  assert.match(unlock, /utterance\.volume=0/);
  assert.match(unlock, /nemuSpeechGestureUnlocked=true/);
  assert.match(unlock, /onReady\(\)/);
  assert.match(unlock, /nemuSpeechUnlockTimer=setTimeout/);
  assert.doesNotMatch(unlock, /\\u200B|SpeechSynthesisUtterance\("あ"\)/);
});

test("返答生成中に受け取った音声発話は送信完了後にキューから送る", () => {
  const send = html.slice(html.indexOf("function sendMessage()"), html.indexOf("CHARACTER / EMOTION"));
  const mic = html.slice(html.indexOf("function setupMic(){"), html.indexOf("DIARY / TASKS"));
  const commit = html.slice(html.indexOf("function scheduleVoiceTranscriptCommit"), html.indexOf("function shouldRestartVoiceSession"));
  assert.match(mic, /scheduleVoiceTranscriptCommit\(completedTranscript\)/);
  assert.match(commit, /pendingVoiceTranscriptQueue\.push\(value\)/);
  assert.match(commit, /pendingVoiceTranscriptQueue\.includes\(value\)/);
  assert.match(send, /pendingVoiceTranscriptQueue\.length&&voiceConversationMode&&voiceSessionActive/);
  assert.match(send, /pendingVoiceTranscriptQueue\.shift\(\)/);
  assert.match(commit, /pendingVoiceTranscriptQueue\.length>=8/);
  assert.match(send, /sendMessage\(\)/);
});


test("開始・終了案内は音声キューを自分でcancelせず、解錠済み出力を使う", () => {
  const greeting = html.slice(html.indexOf("function startVoiceConversationGreeting(){"), html.indexOf("function setVoiceConversationMode(enabled){"));
  const exit = html.slice(html.indexOf("function announceVoiceConversationExit(){"), html.indexOf("function armWakeWordFromGesture(event){"));
  assert.match(greeting, /音声会話を開始します。/);
  assert.match(greeting, /speechSynthesis\.speak\(utterance\)/);
  assert.doesNotMatch(greeting, /speechSynthesis\.cancel\(\)/);
  assert.match(exit, /音声会話を終了します。/);
  assert.match(exit, /speechSynthesis\.resume\?\.\(\);play\(\)/);
  assert.doesNotMatch(exit, /speechSynthesis\.cancel\(\)/);
});


test("音声コマンドはiOSの誤認識・重複・言い換えでも終了操作として認識する", () => {
  const commands = html.slice(html.indexOf("function normalizeVoiceCommandText"), html.indexOf("function announceVoiceConversationExit"));
  assert.ok(commands.includes("音声(?:会話|対話|通話)"), "voice command parser should accept conversation, dialogue, and call synonyms");
  assert.match(commands, /会話終了/);
  assert.match(commands, /normalize\("NFKC"\)/);
  assert.match(commands, /return \/\(\?:音声/);
});


test("初回の音声出力解錠中にcancelでiOSの読み上げ許可を壊さない", () => {
  const unlock = html.slice(html.indexOf("function unlockNemuSpeechFromGesture"), html.indexOf("function classifyVoiceEmotion"));
  assert.match(unlock, /nemuSpeechUnlockTimer=setTimeout/);
  assert.match(unlock, /1400/);
  assert.doesNotMatch(unlock, /speechSynthesis\.cancel\(\)/);
});

test("通常チャットではマイク表示を赤い録音中状態にせず常に待機表示へ戻す", () => {
  const ui = html.slice(html.indexOf("function updateVoiceConversationUI(){"), html.indexOf("function scheduleVoiceRecognitionRestart"));
  const mic = html.slice(html.indexOf("recognition.onstart=()=>"), html.indexOf("recognition.onresult=e=>"));
  assert.match(ui, /if\(mic\)\{/);
  assert.match(ui, /if\(voiceConversationMode\)/);
  assert.match(ui, /mic\.textContent="🎙️"/);
  assert.match(ui, /mic\.setAttribute\("aria-pressed","false"\)/);
  assert.doesNotMatch(mic, /micButton"\)\.textContent="🔴"/);
});

test("通常チャットでは音声出力・ウェイクワード待機を停止し、音声会話中だけ有効にする", () => {
  const mode = html.slice(html.indexOf("function setVoiceConversationMode(enabled){"), html.indexOf("function parseWakeWordTranscript"));
  const micButton = html.slice(html.indexOf('bind("micButton"'), html.indexOf('const voiceSelect=$("voiceSelect")'));
  const exit = mode.slice(mode.indexOf("}else{"));
  assert.match(mode, /voiceConversationMode=true;[\s\S]*?voiceOn=true;/);
  assert.match(exit, /voiceOn=false;/);
  assert.match(exit, /wakeWordArmed=false;/);
  assert.match(exit, /wakeWordListening=false;/);
  assert.match(exit, /safeWrite\("nemu_wake_word_armed",false\)/);
  assert.doesNotMatch(exit, /scheduleWakeWordRecognition/);
  assert.match(micButton, /通常チャットではマイクを起動しない/);
  assert.doesNotMatch(micButton, /recognition\.start\(\)/);
});

test("NEMU起動時は保存済みウェイクワード設定にかかわらず常時待機をOFFにする", () => {
  assert.match(html, /let wakeWordArmed=false;/);
  assert.match(html, /safeWrite\("nemu_wake_word_armed",false\)/);
});

test("確定した音声はonendの有無に依存せずトーク送信へ反映する",()=>{
 assert.match(html,/function scheduleVoiceTranscriptCommit\(transcript\)/);
 const commit=html.slice(html.indexOf("function scheduleVoiceTranscriptCommit"),html.indexOf("function shouldRestartVoiceSession"));
 assert.match(commit,/input\.value=value/);
 assert.match(commit,/setTimeout\(\(\)=>/);
 assert.match(commit,/sendMessage\(\)/);
 assert.match(commit,/pendingVoiceTranscriptQueue\.push\(value\)/);
 assert.match(commit,/lastVoiceTranscriptCommitAt/);
 const mic=html.slice(html.indexOf("function setupMic(){"),html.indexOf("DIARY \/ TASKS"));
 const result=mic.slice(mic.indexOf("recognition.onresult=e=>"),mic.indexOf("recognition.onerror=e=>"));
 assert.match(result,/scheduleVoiceTranscriptCommit\(finalTranscript\)/);
 assert.doesNotMatch(result,/input\.value=finalTranscript/);
});

test("音声会話中の回答はvoiceOnの一時的な不整合に関係なく必ず読み上げ経路へ渡す",()=>{
 const helper=html.slice(html.indexOf("function speakAssistantReply(reply){"),html.indexOf("/* =========================================\\n   SPEECH RECOGNITION",html.indexOf("function speakAssistantReply(reply){")));
 const send=html.slice(html.indexOf("function sendMessage()"),html.indexOf("CHARACTER / EMOTION"));
 assert.match(helper,/voiceConversationMode&&voiceSessionActive/);
 assert.match(helper,/voiceOn=true/);
 assert.match(helper,/speak\(message\)/);
 assert.match(send,/speakAssistantReply\(reply\)/);
 assert.doesNotMatch(send,/if\(voiceOn\)speak\(reply\)/);
 assert.match(send,/speakAssistantReply\(fallback\)/);
});

test("通常の回答読み上げではiOS Safariの音声解錠を壊すcancelを呼ばない",()=>{
 const speak=html.slice(html.indexOf("function speak(text){"),html.indexOf("function speakAssistantReply(reply){"));
 assert.match(speak,/if\(speaking&&\(speechSynthesis\.speaking\|\|speechSynthesis\.pending\)\)speechSynthesis\.cancel\(\)/);
 assert.doesNotMatch(speak,/const generation=\+\+nemuVoiceGeneration;\s*speechSynthesis\.cancel\(\)/);
 assert.match(speak,/speechSynthesis\.resume\?\.\(\)/);
});


test("通常チャット中はマイクを起動せず、音声会話セッション中だけ認識を許可する",()=>{
 const start=html.slice(html.indexOf("function setVoiceConversationMode(enabled){"),html.indexOf("function parseWakeWordTranscript"));
 const handler=html.slice(html.indexOf('bind("micButton"'),html.indexOf('const voiceSelect=$("voiceSelect")'));
 const visStart=html.lastIndexOf('document.addEventListener("visibilitychange",()=>{',html.indexOf("const safeBoot="));
 const visibility=html.slice(visStart,html.indexOf("const safeBoot=",visStart));
 const startup=html.slice(html.indexOf("setupMic();",html.indexOf("function init(")),html.indexOf("if(window.speechSynthesis)",html.indexOf("function init(")));
 assert.match(start,/wakeWordArmed=false/);
 assert.match(start,/safeWrite\("nemu_wake_word_armed",false\)/);
 assert.match(handler,/if\(voiceConversationMode\)/);
 assert.doesNotMatch(handler,/recognition\.start\(\)/);
 assert.match(handler,/通常チャットではマイクを起動しない/);
 assert.doesNotMatch(visibility,/scheduleWakeWordRecognition/);
 assert.match(handler,/startVoiceRecognition\(\)/);
 assert.match(startup,/safeWrite\("nemu_wake_word_armed",false\)/);
 assert.doesNotMatch(startup,/safeWrite\("nemu_wake_word_armed",true\)/);
 assert.doesNotMatch(startup,/armWakeWordFromGesture/);
});


test("音声会話終了コマンドを受けた瞬間にマイク認識をabortし、終了後も再開させない", () => {
  const exit = html.slice(html.indexOf("function announceVoiceConversationExit(){"), html.indexOf("function armWakeWordFromGesture(event){"));
  const off = html.slice(html.indexOf("function setVoiceConversationMode(enabled){"), html.indexOf("function parseWakeWordTranscript(value){"));
  assert.match(exit, /voiceSessionActive=false/);
  assert.match(exit, /clearTimeout\(voiceRestartTimer\)/);
  assert.match(exit, /recognition\?\.abort\?\.\(\)/);
  assert.match(exit, /recognition\?\.stop\?\.\(\)/);
  assert.match(off, /recognition\?\.abort\?\.\(\)/);
  assert.match(off, /listening=false/);
});
