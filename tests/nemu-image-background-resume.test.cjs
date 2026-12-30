const assert = require("node:assert/strict");
const fs = require("node:fs");

const main = fs.readFileSync("test346.html", "utf8");
const engine = fs.readFileSync("test346-image-engine.html", "utf8");

const start = main.indexOf("const onVisibility=()=>{", main.indexOf("async function createChatImage"));
const end = main.indexOf("\n  };", start);
assert.ok(start >= 0 && end > start, "createChatImage visibility handler must exist");

const visibilityHandler = main.slice(start, end);
assert.match(visibilityHandler, /画面復帰後の再開確認/);
assert.match(visibilityHandler, /lastProgressAt=Date\.now\(\)/);
assert.match(visibilityHandler, /armInactivity\(\)/);
assert.match(visibilityHandler, /clearTimeout\(hardTimer\)/);
assert.match(visibilityHandler, /hardTimer=setTimeout\(failTimeout,2700000\)/);
assert.doesNotMatch(visibilityHandler, /NEMU_TINY_SD_CANCEL/);
assert.doesNotMatch(visibilityHandler, /reject\(/);

assert.match(engine, /const waitUntilVisible=async\(\)=>/);
assert.match(engine, /const retryRead=async\(reason\)=>/);
assert.match(engine, /retryAttempt>=2/);
assert.match(engine, /onnx-component-stream-read:/);

/* iOS Safari must use WASM even when navigator.gpu is exposed. */
assert.match(engine, /if\(isIOSWebKit\)options=\{\.\.\.options,forceWasm:true\}/);
assert.match(engine, /preferred=isIOSWebKit\?'wasm'/);
assert.match(engine, /executionProviders:\[candidate\.provider\]/);

/* Synthetic ORT fixtures must never satisfy the learned-weight image acceptance gate. */
assert.match(engine, /result\.modelWeightsUsed!==true/);
assert.match(engine, /result\.syntheticOrRealSessions!=='verified-learned-onnx-sessions'/);
assert.match(engine, /source:'learned-onnx-model'/);

console.log("NEMU image background-resume and real-inference safety contract: PASS");
