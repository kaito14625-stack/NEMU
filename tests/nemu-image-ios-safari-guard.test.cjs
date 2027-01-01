const assert = require("node:assert/strict");
const fs = require("node:fs");

const engine = fs.readFileSync("test346-image-engine.html", "utf8");
const main = fs.readFileSync("test346.html", "utf8");

const runtimeStart = engine.indexOf("async function getTinySdLocalOrtRuntime");
const runtimeEnd = engine.indexOf("window.__NEMU_GET_LOCAL_ORT_RUNTIME__", runtimeStart);
assert.ok(runtimeStart >= 0 && runtimeEnd > runtimeStart, "Tiny-SD runtime selector must exist");
const runtime = engine.slice(runtimeStart, runtimeEnd);
assert.match(runtime, /const isIOSWebKit=\/iPhone\|iPad\|iPod\/i/);
assert.match(runtime, /if\(isIOSWebKit\)options=\{\.\.\.options,forceWasm:true\}/);
assert.match(runtime, /providers=\["wasm"\]/);
assert.match(runtime, /ort\.env\.wasm\.numThreads=1/);
assert.match(runtime, /if\(options\.forceWasm!==true&&typeof navigator!=="undefined"&&navigator\.gpu\)/, "WebGPU selection must be explicitly disabled when iOS forces WASM");

const embeddedStart = engine.indexOf("async function createTinySdEmbeddedOrtSession");
const embeddedEnd = engine.indexOf("function tinySdFloat32ToFloat16Bits", embeddedStart);
assert.ok(embeddedStart >= 0 && embeddedEnd > embeddedStart, "embedded ONNX session factory must exist");
const embedded = engine.slice(embeddedStart, embeddedEnd);
assert.match(embedded, /preferred=isIOSWebKit\?'wasm'/);
assert.match(embedded, /navigator\\.platform===["']MacIntel["']&&navigator\\.maxTouchPoints>1/, "iPadOS desktop-mode Safari must force the WASM provider too");
assert.match(embedded, /executionProviders:\[candidate\.provider\]/);
assert.match(embedded, /intraOpNumThreads:1/);
assert.match(embedded, /executionMode:'sequential'/);

assert.match(engine, /const maxBytes=Number\.isSafeInteger\(sessionOptions\.maxExternalDataBytes\)/);
assert.match(engine, /response\.arrayBuffer\(\)/);
assert.match(engine, /crypto\.subtle\.digest\('SHA-256'/);
assert.match(engine, /finally\{[\s\S]{0,300}delete shardBuffers\[key\]/, "verified external-data references must be dropped after session creation");
assert.match(engine, /if\(session&&typeof session\.release==='function'\)await session\.release\(\)/);
assert.match(engine, /async function runRealTinySdImageGeneration/);
assert.match(engine, /window\.__NEMU_RUN_REAL_TINY_SD_IMAGE_GENERATION__=runRealTinySdImageGeneration/);
assert.match(engine, /result\.modelWeightsUsed!==true/, "synthetic results must not pass the real-model image gate");
assert.match(engine, /source:'learned-onnx-model'/, "real-model output must be attributed to learned ONNX weights");

assert.match(main, /const expectedEngineVersion="3\.982"/);
assert.match(main, /typeof w\.__NEMU_RUN_REAL_TINY_SD_IMAGE_GENERATION__==="function"/);
assert.match(main, /2700000/, "main page must retain a bounded stage-aware inference watchdog");

console.log("NEMU iOS Safari ONNX runtime and learned-weight inference guard: PASS (static contract only; no model inference performed)");
