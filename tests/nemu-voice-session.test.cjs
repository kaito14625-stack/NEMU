const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "test346.html"), "utf8");

test("初回タップでiOS音声出力を可聴音声として一度だけ解錠する", () => {
  assert.match(html, /let nemuSpeechUnlockPending=false/);
  assert.match(html, /new SpeechSynthesisUtterance\("音声の準備ができたよ。"/);
  assert.match(html, /unlockUtterance\.volume=1/);
  assert.match(html, /if\(nemuSpeechUnlockPending\)return/);
});

test("音声認識の再開失敗で音声会話を終了せず自動再試行する", () => {
  const start = html.slice(html.indexOf("function startVoiceRecognition(){"), html.indexOf("function startVoiceConversationGreeting(){"));
  assert.match(start, /voiceRecognitionRetryCount\+\+/);
  assert.match(start, /startVoiceRecognition\(\);/);
  assert.doesNotMatch(start.slice(start.indexOf("}catch(error){")), /voiceSessionActive=false/);
});

test("終了案内は一文のutteranceを最後まで再生し、割り込み時は再試行する", () => {
  const exit = html.slice(html.indexOf("function announceVoiceConversationExit(){"), html.indexOf("function armWakeWordFromGesture(event){"));
  assert.match(exit, /new SpeechSynthesisUtterance\("音声会話を終了します。"/);
  assert.match(exit, /utterance\.onend=\(\)=>close\(false\)/);
  assert.match(exit, /retried=true/);
  assert.match(exit, /18000/);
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
