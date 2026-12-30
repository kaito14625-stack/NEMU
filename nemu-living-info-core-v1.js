/* NEMU LIVING INFORMATION CORE 1.1.0
 * TEST-only life-information policy and RSS normalization.
 * No background polling, location access, notifications, or external calls unless invoked.
 */
(()=> {
 "use strict";
 const GLOBAL="NEMU_LIVING_INFO_1";
 if(window[GLOBAL])return;
 const VERSION="1.1.0";
 const FEEDS=Object.freeze([{id:"nhk-main",name:"NHKニュース・総合",url:"https://www3.nhk.or.jp/rss/news/cat0.xml",category:"general"}]);
 const clean=(value,max=500)=>String(value??"").replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim().slice(0,max);
 function decodePoint(value,radix=10){
  const point=Number.parseInt(value,radix);
  return Number.isInteger(point)&&point>0&&point<=0x10ffff&&!(point>=0xd800&&point<=0xdfff)?String.fromCodePoint(point):"�";
 }
 function decodeXml(value){
  return String(value||"").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1")
   .replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">")
   .replace(/&quot;/g,'"').replace(/&apos;/g,"'")
   .replace(/&#(\d+);/g,(_,n)=>decodePoint(n,10))
   .replace(/&#x([\da-f]+);/gi,(_,n)=>decodePoint(n,16));
 }
 function stripMarkup(value){return clean(decodeXml(value).replace(/<[^>]*>/g," "),1000);}
 function tagValue(block,name){
  const match=block.match(new RegExp("<"+name+"(?:\\s[^>]*)?>([\\s\\S]*?)</"+name+">","i"));
  return match?stripMarkup(match[1]):"";
 }
 function parseRss(xml,sourceName="ニュース"){
  const text=String(xml||"");
  if(!text||text.length>2000000)throw new Error("RSSデータが空、または上限を超えています");
  const blocks=[...text.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map(x=>x[1]);
  const entries=blocks.length?blocks:[...text.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)].map(x=>x[1]);
  return entries.map(block=>{
   const title=tagValue(block,"title");
   const summary=tagValue(block,"description")||tagValue(block,"summary")||tagValue(block,"content");
   const dateText=tagValue(block,"pubDate")||tagValue(block,"published")||tagValue(block,"updated");
   const linkMatch=block.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?\s*>/i);
   const link=tagValue(block,"link")||decodeXml(linkMatch?.[1]||"");
   const timestamp=Date.parse(dateText);
   return {title,summary,link,source:sourceName,publishedAt:Number.isFinite(timestamp)?new Date(timestamp).toISOString():null};
  }).filter(x=>x.title&&/^https?:\/\//i.test(x.link)).slice(0,60);
 }
 function classify(text){
  const t=String(text||"");
  if(/地震|津波|台風|大雨|洪水|土砂災害|避難|警報|注意報|火災|事故/.test(t))return "safety";
  if(/交通|運休|遅延|道路|通行止め|鉄道|電車|バス/.test(t))return "transport";
  if(/経済|物価|金融|景気|企業|雇用/.test(t))return "economy";
  if(/科学|技術|研究|宇宙|医療|教育/.test(t))return "science";
  return "general";
 }
 function rankItems(items,options={}){
  const now=Number(options.now)||Date.now(),seen=new Set();
  return (Array.isArray(items)?items:[]).map(item=>{
   const title=clean(item?.title,180),summary=clean(item?.summary,500),link=clean(item?.link,1000);
   if(!title||!/^https?:\/\//i.test(link))return null;
   const canonical=link.replace(/[?#].*$/,"").replace(/\/+$/,"").toLowerCase();
   const key=canonical||title.toLowerCase();if(seen.has(key))return null;seen.add(key);
   const published=Date.parse(item.publishedAt||"");
   const ageHours=Number.isFinite(published)?Math.max(0,(now-published)/3600000):Infinity;
   const category=classify(title+" "+summary);
   const urgency=category==="safety"?1:category==="transport"?0.75:0.35;
   const freshness=Number.isFinite(ageHours)?Math.max(0,1-ageHours/72):0;
   const topic=String(options.topic||"");
   const topicHit=topic&&((title+" "+summary).toLowerCase().includes(topic.toLowerCase()))?0.25:0;
   return {...item,title,summary,link,category,ageHours,hasPublishedAt:Number.isFinite(published),score:urgency*0.55+freshness*0.35+topicHit};
  }).filter(Boolean).sort((a,b)=>b.score-a.score).slice(0,Number(options.limit)||8);
 }
 function maxAgeHours(category){
  return category==="safety"?24:category==="transport"?24:72;
 }
 function shouldPresent(candidate,context={}){
  if(!candidate||!candidate.title)return {show:false,reason:"invalid"};
  if(context.intent==="conversation"||context.intent==="greeting"||context.intent==="emotional")return {show:false,reason:"conversation"};
  if(context.userPaused===true)return {show:false,reason:"paused"};
  if(candidate.hasPublishedAt===false||!Number.isFinite(Number(candidate.ageHours)))return {show:false,reason:"unknown-published-time"};
  const age=Number(candidate.ageHours);
  if(age>maxAgeHours(candidate.category))return {show:false,reason:"stale"};
  const score=Number(candidate.score)||0;
  const threshold=context.explicitRequest?0.15:(candidate.category==="safety"?0.35:candidate.category==="transport"?0.42:0.45);
  return {show:score>=threshold,reason:score>=threshold?"relevant":"low-relevance"};
 }
 function selectBriefing(items,context={}){
  return (Array.isArray(items)?items:[]).filter(item=>shouldPresent(item,context).show).slice(0,Math.max(1,Math.min(20,Number(context.limit)||8)));
 }
 function filterByRegion(items,region){
  const key=String(region||"").normalize("NFKC").replace(/[\s　]/g,"").replace(/(都|道|府|県|市|区|町|村)$/,"").toLowerCase();
  if(!key)return [];
  return (Array.isArray(items)?items:[]).filter(item=>{
   const haystack=(String(item.title||"")+" "+String(item.summary||"")).normalize("NFKC").replace(/[\s　]/g,"").toLowerCase();
   return haystack.includes(key);
  });
 }
 function weatherAdvice(data){
  const daily=data?.daily||{},rain=Number(daily.precipitation_probability_max?.[0]);
  const max=Number(daily.temperature_2m_max?.[0]),min=Number(daily.temperature_2m_min?.[0]);
  const wind=Number(daily.wind_speed_10m_max?.[0]),uv=Number(daily.uv_index_max?.[0]),snow=Number(daily.snowfall_sum?.[0]);
  const advice=[];
  if(Number.isFinite(rain)&&rain>=50)advice.push("降水確率が高めです。傘を持つと安心です。");
  if(Number.isFinite(max)&&max>=30)advice.push("暑さが予想されます。水分補給と暑さ対策を。");
  if(Number.isFinite(min)&&min<=5)advice.push("冷え込みが予想されます。暖かい服装を。");
  if(Number.isFinite(wind)&&wind>=40)advice.push("風が強くなる可能性があります。自転車や屋外作業では風に注意してください。");
  if(Number.isFinite(uv)&&uv>=7)advice.push("紫外線が強い予報です。日焼け止めや帽子などで対策を。");
  if(Number.isFinite(snow)&&snow>=3)advice.push("雪が積もる可能性があります。路面凍結や交通への影響に注意してください。");
  return advice;
 }
 function shouldRefresh(lastFetchedAt,now=Date.now(),minimumMinutes=60){
  const last=Date.parse(lastFetchedAt||"");
  return !Number.isFinite(last)||now-last>=Math.max(5,Number(minimumMinutes)||60)*60000;
 }
 async function fetchFeed(feed,options={}){
  if(typeof fetch!=="function")throw new Error("この環境ではニュース取得に対応していません");
  const controller=new AbortController(),timeout=Math.max(3000,Number(options.timeoutMs)||10000);
  const timer=setTimeout(()=>controller.abort(),timeout);
  try{
   const response=await fetch(feed.url,{signal:controller.signal,cache:"no-store",headers:{Accept:"application/rss+xml, application/xml, text/xml"}});
   if(!response.ok)throw new Error("ニュース配信元がHTTP "+response.status+"を返しました");
   const xml=await response.text();
   return rankItems(parseRss(xml,feed.name),{limit:options.limit||8,now:options.now});
  }finally{clearTimeout(timer);}
 }
 window[GLOBAL]=Object.freeze({version:VERSION,feeds:FEEDS,parseRss,rankItems,classify,maxAgeHours,shouldPresent,selectBriefing,filterByRegion,weatherAdvice,shouldRefresh,fetchFeed});
})();