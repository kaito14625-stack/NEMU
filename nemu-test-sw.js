/* NEMU TEST offline shell 1.0.0
 * Narrow scope: /NEMU/test346.html only. Never controls the production page.
 * Caches the TEST app shell and icon; does not cache model weights or user data.
 */
"use strict";
const CACHE_NAME="nemu-test-shell-v22";
const PAGE_URL=new URL("./test346.html",self.location.href).href;
const ASSETS=[
 PAGE_URL,
 new URL("./test346.webmanifest",self.location.href).href,
 new URL("./nemu-home-icon-v2.png",self.location.href).href,
 new URL("./nemu-core-diagnostics.js",self.location.href).href,
 new URL("./nemu-companion-shell.js",self.location.href).href,
 new URL("./nemu-watch-bridge.js",self.location.href).href,
 new URL("./nemu-home-presence.js",self.location.href).href,
 new URL("./nemu-native-companion-bridge.js",self.location.href).href
];
self.addEventListener("install",event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE_NAME);
  for(const asset of ASSETS){
   try{await cache.add(new Request(asset,{cache:"reload"}));}
   catch(error){if(asset===PAGE_URL)throw error;console.warn("Optional NEMU shell asset was not cached:",asset,error);}
  }
  await self.skipWaiting();
 })());
});
self.addEventListener("activate",event=>{
 event.waitUntil((async()=>{
  const names=await caches.keys();
  await Promise.all(names.filter(name=>name.startsWith("nemu-test-shell-")&&name!==CACHE_NAME).map(name=>caches.delete(name)));
  await self.clients.claim();
 })());
});
self.addEventListener("fetch",event=>{
 const request=event.request;
 if(request.method!=="GET")return;
 const url=new URL(request.url);
 if(url.origin!==self.location.origin)return;
 if(url.href.split("#")[0].split("?")[0]===PAGE_URL){
  event.respondWith((async()=>{
   const cache=await caches.open(CACHE_NAME);
   try{
    const response=await fetch(request);
    if(response&&response.ok)await cache.put(PAGE_URL,response.clone());
    return response;
   }catch(error){
    const cached=await cache.match(PAGE_URL);
    if(cached)return cached;
    throw error;
   }
  })());
  return;
 }
 if(ASSETS.includes(url.href.split("#")[0].split("?")[0])){
  event.respondWith((async()=>{
   const cache=await caches.open(CACHE_NAME);
   const cacheKey=url.href.split("#")[0].split("?")[0];
   /* TESTの補助スクリプトは更新版を優先し、通信不能時だけ保存版へ戻す。
      古いJSが残ってドラッグ・会話UIの変更が反映されない状態を防ぐ。 */
   try{
    const response=await fetch(request,{cache:"no-store"});
    if(response&&response.ok)await cache.put(cacheKey,response.clone());
    return response;
   }catch(error){
    const cached=await cache.match(cacheKey);
    if(cached)return cached;
    throw error;
   }
  })());
 }
});