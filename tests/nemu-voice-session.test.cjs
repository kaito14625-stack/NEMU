const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "test346.html"), "utf8");

test("初回音声解錠の仮utteranceを短時間で破棄し、iOSの読み上げキューを塞がない", () => {
  const unlock = html.slice(html.indexOf("function unlockNemuSpeechFromGesture"), html.indexOf("function classifyVoiceEmotion"));
  assert.match(unlock, /new SpeechSynthesisUtterance\(" "\)/);
  assert.match(unlock, /utterance\.volume=0/);
  assert.match(unlock, /utterance\.onend=finishUnlock/);
  assert.match(unlock, /utterance\.onerror=finishUnlock/);
  assert.match(unlock, /nemuSpeechGestureUnlocked=true/);
  assert.match(unlock, /setTimeout\(\(\)=>\{/);
  assert.match(unlock, /speechSynthesis\.cancel\(\)/);
  assert.match(unlock, /\},250\)/);
  assert.doesNotMatch(unlock, /\\u200B/);
  assert.doesNotMatch(unlock, /speaking=false|finishMood\(\)/);
});

test("初回開始案内の前に残留した解錠音声キューを破棄して再開する", () => {
  const greeting = html.slice(html.indexOf("function startVoiceConversationGreeting(){"), html.indexOf("function setVoiceConversationMode("));
  assert.ok(greeting.indexOf("speechSynthesis.cancel()") < greeting.indexOf('new SpeechSynthesisUtterance("音声会話を開始します。")'));
  assert.ok(greeting.indexOf("speechSynthesis.resume") < greeting.indexOf('new SpeechSynthesisUtterance("音声会話を開始します。")'));
});

test("音声解錠中も音声認識結果とonendを処理し、認識をstopしない", () => {
  const mic = html.slice(html.indexOf("function setupMic(){"), html.indexOf("DIARY / TASKS"));
  const onstart = mic.slice(mic.indexOf("recognition.onstart=()=>"), mic.indexOf("recognition.onresult=e=>"));
  assert.doesNotMatch(onstart, /recognition\.stop\(\)/);
  assert.doesNotMatch(onstart, /nemuSpeechUnlockPending/);
  assert.doesNotMatch(mic, /if\(nemuSpeechUnlockPending\)return/);
});

test("音声認識の再開失敗で音声会話を終了せず自動再試行する", () => {
  const start = html.slice(html.indexOf("function startVoiceRecognition(){"), html.indexOf("function startVoiceConversationGreeting(){"));
  assert.match(start, /voiceRecognitionRetryCount\+\+/);
  assert.match(start, /startVoiceRecognition\(\);/);
  assert.doesNotMatch(start.slice(start.indexOf("}catch(error){")), /voiceSessionActive=false/);
});

test("終了案内は単一utteranceを再試行可能にし、終了前に700msの余裕を置く", () => {
  const exit = html.slice(html.indexOf("function announceVoiceConversationExit(){"), html.indexOf("function armWakeWordFromGesture(event){"));
  assert.match(exit, /const text="音声対話を終了します。"/);
  assert.match(exit, /utterance\.onend=\(\)=>close\(false\)/);
  assert.match(exit, /retried=true/);
  assert.match(exit, /finishDelay=setTimeout\(\(\)=>\{if\(generation===nemuVoiceGeneration\)setVoiceConversationMode\(false\);\},700\)/);
  assert.match(exit, /watchdog=setTimeout\(\(\)=>close\(true\),20000\)/);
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
  assert.match(html, /音声(?:会話|対話)(?:を)?(?:終了|終わり|終えて|やめて)/);
  assert.match(html, /const text="音声対話を終了します。"/);
  assert.match(dispatch, /pendingVoiceModeCommand="start"/);
  assert.match(dispatch, /pendingVoiceModeCommand="exit"/);
  assert.doesNotMatch(dispatch, /recognition\.stop\(\)/);
  assert.doesNotMatch(dispatch, /setVoiceConversationMode\(true\)|announceVoiceConversationExit\(\)/);
  assert.match(onend, /if\(pendingVoiceModeCommand\)/);
  assert.ok(onend.indexOf('command==="start"') < onend.indexOf("setVoiceConversationMode(true)"));
  assert.ok(onend.indexOf('command==="exit"') < onend.indexOf("announceVoiceConversationExit()"));
  assert.match(micButton, /wakeWordListening=false/);
  assert.match(micButton, /unlockNemuSpeechFromGesture\(\)/);
  assert.match(micButton, /recognition\.start\(\)/);
});


test("初回の音声会話開始はHey NEMU待機に入らず通常認識経路を使う", () => {
  const micButton = html.slice(html.indexOf('bind("micButton"'), html.indexOf('const voiceSelect=$("voiceSelect")'));
  const onstart = html.slice(html.indexOf("recognition.onstart=()=>"), html.indexOf("recognition.onresult=e=>"));
  assert.match(micButton, /wakeWordListening=false/);
  assert.doesNotMatch(micButton, /wakeWordListening=true/);
  assert.match(micButton, /recognition.start\(\)/);
  assert.doesNotMatch(onstart, /Hey NEMU/);
});

test("音声会話中の確定音声はトーク入力欄へ即時反映する", () => {
  const mic = html.slice(html.indexOf("function setupMic(){"), html.indexOf("DIARY / TASKS"));
  const onresult = mic.slice(mic.indexOf("recognition.onresult=e=>"), mic.indexOf("recognition.onerror=e=>"));
  assert.match(onresult, /input.value=finalTranscript/);
  assert.match(onresult, /resizeChatInput\(\)/);
  assert.match(onresult, /聞き取ったよ：/);
});


test("初回の読み上げ解錠は空白utteranceを短時間で破棄し、音声認識と競合させない", () => {
  const unlock = html.slice(html.indexOf("function unlockNemuSpeechFromGesture"), html.indexOf("function classifyVoiceEmotion"));
  assert.match(unlock, /SpeechSynthesisUtterance\(" "\)/);
  assert.match(unlock, /utterance\.volume=0/);
  assert.match(unlock, /nemuSpeechGestureUnlocked=true/);
  assert.match(unlock, /speechSynthesis\.cancel\(\)/);
  assert.doesNotMatch(unlock, /\\u200B|SpeechSynthesisUtterance\("あ"\)/);
});

test("返答生成中に受け取った音声発話は送信完了後にキューから送る", () => {
  const send = html.slice(html.indexOf("function sendMessage()"), html.indexOf("CHARACTER / EMOTION"));
  const mic = html.slice(html.indexOf("function setupMic(){"), html.indexOf("DIARY / TASKS"));
  assert.match(mic, /pendingVoiceTranscript=completedTranscript/);
  assert.match(send, /if\(pendingVoiceTranscript&&voiceConversationMode&&voiceSessionActive\)/);
  assert.match(send, /const queued=pendingVoiceTranscript;pendingVoiceTranscript=""/);
  assert.match(send, /sendMessage\(\)/);
});
