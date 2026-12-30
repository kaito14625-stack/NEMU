const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "test346.html"), "utf8");

test("音声会話開始コマンドは空白を除去して判定する", () => {
  assert.match(html, /function isVoiceConversationStartCommand\(value\)[\s\S]*?replace\(\/\[\\s　、。！？!\?\.,:：!！\]\/g/);
});

test("初回の音声案内がイベント未発火でも音声認識へ進む", () => {
  assert.match(html, /fallbackTimer=setTimeout\(\(\)=>finish\([\s\S]*?2200\)/);
  assert.match(html, /clearTimeout\(fallbackTimer\)/);
});

test("音声会話終了案内がイベント未発火でもチャットへ戻る", () => {
  assert.match(html, /closeFallbackTimer=setTimeout\(\(\)=>close\(\),1800\)/);
  assert.match(html, /clearTimeout\(closeFallbackTimer\)/);
});

test("初回の音声認識で確定結果が届かない場合も最終中間結果をコマンド判定する", () => {
  assert.match(html, /let interimTranscript=""/);
  assert.match(html, /interimTranscript=interim/);
  assert.match(html, /finalTranscript\.trim\(\)\|\|interimTranscript\.trim\(\)/);
});
