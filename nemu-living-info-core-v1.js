/* NEMU LIVING INFORMATION CORE 1.5.1
 * TEST-only life-information policy and RSS normalization.
 * No background polling, location access, notifications, or external calls unless invoked.
 */
(()=> {
 "use strict";
 const GLOBAL="NEMU_LIVING_INFO_1";
 if(window[GLOBAL])return;
 const VERSION="1.8.0";
 const FEEDS=Object.freeze([
  {id:"nhk-main",name:"NHKニュース・総合",url:"https://news.web.nhk/n-data/conf/na/rss/cat0.xml",category:"general"},
  {id:"nhk-fallback",name:"NHKニュース・総合（予備）",url:"https://www3.nhk.or.jp/rss/news/cat0.xml",category:"general"}
 ]);
 const EDITIONS=Object.freeze({
  JP:{hl:"ja",gl:"JP",ceid:"JP:ja",label:"日本"},
  US:{hl:"en-US",gl:"US",ceid:"US:en",label:"アメリカ"},
  GB:{hl:"en-GB",gl:"GB",ceid:"GB:en",label:"イギリス"},
  KR:{hl:"ko",gl:"KR",ceid:"KR:ko",label:"韓国"},
  CN:{hl:"zh-CN",gl:"CN",ceid:"CN:zh-Hans",label:"中国"},
  TW:{hl:"zh-TW",gl:"TW",ceid:"TW:zh-Hant",label:"台湾"},
  DE:{hl:"de",gl:"DE",ceid:"DE:de",label:"ドイツ"},
  FR:{hl:"fr",gl:"FR",ceid:"FR:fr",label:"フランス"},
  CA:{hl:"en-CA",gl:"CA",ceid:"CA:en",label:"カナダ"},
  AU:{hl:"en-AU",gl:"AU",ceid:"AU:en",label:"オーストラリア"},
  SG:{hl:"en-SG",gl:"SG",ceid:"SG:en",label:"シンガポール"},
  IN:{hl:"en-IN",gl:"IN",ceid:"IN:en",label:"インド"},
  IE:{hl:"en-IE",gl:"IE",ceid:"IE:en",label:"アイルランド"},
  NZ:{hl:"en-NZ",gl:"NZ",ceid:"NZ:en",label:"ニュージーランド"},
  PH:{hl:"en-PH",gl:"PH",ceid:"PH:en",label:"フィリピン"},
  NG:{hl:"en-NG",gl:"NG",ceid:"NG:en",label:"ナイジェリア"},
  ZA:{hl:"en-ZA",gl:"ZA",ceid:"ZA:en",label:"南アフリカ"},
  MX:{hl:"es-419",gl:"MX",ceid:"MX:es-419",label:"メキシコ"},
  BR:{hl:"pt-BR",gl:"BR",ceid:"BR:pt-419",label:"ブラジル"},
  IT:{hl:"it",gl:"IT",ceid:"IT:it",label:"イタリア"},
  ES:{hl:"es",gl:"ES",ceid:"ES:es",label:"スペイン"},
  NL:{hl:"nl",gl:"NL",ceid:"NL:nl",label:"オランダ"},
  SE:{hl:"sv",gl:"SE",ceid:"SE:sv",label:"スウェーデン"}
 });
 function editionFor(value){
  const raw=String(value||"").trim().toUpperCase();
  const aliases={日本:"JP",日本国内:"JP",国内:"JP",JAPAN:"JP",米国:"US",アメリカ:"US",アメリカ合衆国:"US",USA:"US",UNITEDSTATES:"US",英国:"GB",イギリス:"GB",UK:"GB",UNITEDKINGDOM:"GB",韓国:"KR",大韓民国:"KR",KOREA:"KR",中国:"CN",CHINA:"CN",台湾:"TW",TAIWAN:"TW",ドイツ:"DE",GERMANY:"DE",フランス:"FR",FRANCE:"FR",カナダ:"CA",CANADA:"CA",オーストラリア:"AU",AUSTRALIA:"AU",シンガポール:"SG",SINGAPORE:"SG",インド:"IN",INDIA:"IN",アイルランド:"IE",IRELAND:"IE",ニュージーランド:"NZ",NEWZEALAND:"NZ",フィリピン:"PH",PHILIPPINES:"PH",ナイジェリア:"NG",NIGERIA:"NG",南アフリカ:"ZA",SOUTHAFRICA:"ZA",メキシコ:"MX",MEXICO:"MX",ブラジル:"BR",BRAZIL:"BR",イタリア:"IT",ITALY:"IT",スペイン:"ES",SPAIN:"ES",オランダ:"NL",NETHERLANDS:"NL",スウェーデン:"SE",SWEDEN:"SE"};
  const key=aliases[raw.replace(/[\s　]/g,"")]||raw;
  return EDITIONS[key]?{code:key,...EDITIONS[key]}:null;
 }
 function buildNewsFeeds(options={}){
  const raw=clean(options.region||"",100);
  const parts=raw.split(",").map(x=>x.trim()).filter(Boolean);
  const explicit=editionFor(options.countryCode||parts[parts.length-1]||raw);
  const edition=explicit||{code:"JP",...EDITIONS.JP};
  const region=parts.length>1&&explicit?parts.slice(0,-1).join(", "):(raw&&!explicit?raw:"");
  const params=new URLSearchParams({hl:edition.hl,gl:edition.gl,ceid:edition.ceid});
  const feeds=[];
  if(region){
   const query=new URLSearchParams({q:region,hl:edition.hl,gl:edition.gl,ceid:edition.ceid});
   feeds.push({id:"google-geo",name:"Google News 地域版 · "+region,url:"https://news.google.com/rss/headlines/section/geo/"+encodeURIComponent(region)+"?"+params.toString(),category:"general",edition:edition.code,region});
   feeds.push({id:"google-region",name:"Google News 検索 · "+region,url:"https://news.google.com/rss/search?"+query.toString(),category:"general",edition:edition.code,region});
  }else{
   feeds.push({id:"google-"+edition.code,name:"Google News · "+edition.label,url:"https://news.google.com/rss?"+params.toString(),category:"general",edition:edition.code});
   if(edition.code==="JP")feeds.push(...FEEDS);
  }
  return feeds;
 }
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
   const summary=tagValue(block,"description")||tagValue(block,"content:encoded")||tagValue(block,"summary")||tagValue(block,"content")||tagValue(block,"media:description");
   const dateText=tagValue(block,"pubDate")||tagValue(block,"published")||tagValue(block,"updated");
   const linkMatch=block.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?\s*>/i);
   const link=tagValue(block,"link")||decodeXml(linkMatch?.[1]||"");
   const sourceMatch=block.match(/<source\b([^>]*)>([\s\S]*?)<\/source>/i);
   const publisher=stripMarkup(sourceMatch?.[2]||"");
   const publisherUrl=decodeXml(sourceMatch?.[1]?.match(/\burl=["']([^"']+)["']/i)?.[1]||"");
   const timestamp=Date.parse(dateText);
   return {title,summary,link,source:sourceName,publisher,publisherUrl,publishedAt:Number.isFinite(timestamp)?new Date(timestamp).toISOString():null};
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

 function htmlText(value,max=1800){
  return clean(decodeXml(String(value||"").replace(/&nbsp;/gi," ").replace(/&#39;/g,"'").replace(/&mdash;/gi,"—").replace(/&ndash;/gi,"–").replace(/&hellip;/gi,"…").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi," ").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi," ").replace(/<[^>]*>/g," ")),max);
 }
 function normalizeSearchText(value){return String(value||"").normalize("NFKC").toLowerCase().replace(/[\s　]+/g," ").trim();}
 function unwrapSearchUrl(value){
  let raw=decodeXml(String(value||"").replace(/&amp;/g,"&"));
  try{
   if(raw.startsWith("//"))raw="https:"+raw;
   const u=new URL(raw,"https://www.google.com");
   if(/(^|\.)google\./i.test(u.hostname)&&u.pathname==="/url")raw=u.searchParams.get("q")||u.searchParams.get("url")||raw;
   else if(/duckduckgo\.com$/i.test(u.hostname)&&u.pathname==="/l/")raw=u.searchParams.get("uddg")||raw;
   const target=new URL(raw);
   if(target.protocol!=="https:")return "";
   if(/(^|\.)google\./i.test(target.hostname)||/(^|\.)bing\.com$/i.test(target.hostname)||/(^|\.)duckduckgo\.com$/i.test(target.hostname))return "";
   target.hash="";return target.toString();
  }catch(e){return "";}
 }
 function parseSearchResults(markup,provider="Google",limit=10){
  const source=String(markup||"").slice(0,2500000),rows=[],seen=new Set(),patterns=[];
  if(/duck/i.test(provider))patterns.push(/<a\b(?=[^>]*class=["'][^"']*result__a)[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi);
  if(/bing/i.test(provider))patterns.push(/<li\b(?=[^>]*class=["'][^"']*b_algo)[^>]*>[\s\S]*?<\/li>/gi);
  if(/google/i.test(provider))patterns.push(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi);
  if(!patterns.length)patterns.push(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi);
  const max=Math.max(1,Number(limit)||10);
  for(const re of patterns){
   let match;
   while((match=re.exec(source))&&rows.length<max){
    let href="",inner="",context="";
    if(/bing/i.test(provider)){
     const block=match[0],link=block.match(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
     if(!link)continue;href=link[1];inner=link[2];context=block;
    }else{href=match[1];inner=match[2];context=source.slice(Math.max(0,match.index-260),Math.min(source.length,re.lastIndex+1000));}
    const url=unwrapSearchUrl(href),title=htmlText(inner,220);
    if(!url||title.length<3||title.length>200)continue;
    const host=new URL(url).hostname.toLowerCase().replace(/^www\./,""),key=host+"|"+normalizeSearchText(title);
    if(seen.has(key))continue;seen.add(key);
    const summary=htmlText(context,650).replace(title,"").trim().slice(0,520);
    rows.push({title,summary,source:url,sourceName:host,host,searchProvider:provider,retrievedAt:new Date().toISOString(),verification:"single_source",informationType:"web-search-result"});
   }
  }
  const markdownLink=/\[([^\]]{3,220})\]\((https?:\/\/[^)\s]+)(?:\s+[^)]*)?\)/g;
  let item;
  while((item=markdownLink.exec(source))&&rows.length<max){
   const title=htmlText(item[1],220),url=unwrapSearchUrl(item[2]);let parsed;
   if(!url||title.length<3||/^(Google|Bing|DuckDuckGo|Sign in|Images|Videos)/i.test(title))continue;
   try{parsed=new URL(url)}catch(e){continue}
   if(parsed.protocol!=="https:"||/^(www\.)?(google|bing|duckduckgo)\.com$/i.test(parsed.hostname))continue;
   const host=parsed.hostname.toLowerCase().replace(/^www\./,""),key=host+"|"+normalizeSearchText(title);
   if(seen.has(key))continue;seen.add(key);
   rows.push({title,summary:"",source:parsed.toString(),sourceName:host,host,searchProvider:provider,retrievedAt:new Date().toISOString(),verification:"single_source",informationType:"web-search-result"});
  }
  return rows;
 }
 function buildSearchProviderUrls(query){
  const q=String(query||"").trim();if(!q)throw new Error("検索語が空です");
  return [
   {provider:"Google Search",url:"https://www.google.com/search?"+new URLSearchParams({q,num:"10",hl:"ja",gl:"JP"}).toString()},
   {provider:"Bing Search",url:"https://www.bing.com/search?"+new URLSearchParams({q,count:"10",setlang:"ja-JP"}).toString()},
   {provider:"DuckDuckGo Search",url:"https://html.duckduckgo.com/html/?"+new URLSearchParams({q}).toString()}
  ];
 }
 function buildPageFetchAttempts(target,options={}){
  const url=String(target||"").trim();
  if(!/^https:\/\//i.test(url))throw new Error("WebページURLはHTTPSで指定してください");
  const attempts=[];
  if(options.reader!==false)attempts.push({url:"https://r.jina.ai/"+url,mode:"Jina Reader"});
  attempts.push(...buildFetchAttempts({url}));
  return attempts;
 }
 async function fetchHtml(url,options={}){
  if(typeof fetch!=="function")throw new Error("この環境ではWebページ取得に対応していません");
  const timeout=Math.max(2500,Number(options.timeoutMs)||6000),totalTimeout=Math.max(timeout,Number(options.totalTimeoutMs)||11000),deadline=Date.now()+totalTimeout,attempts=buildPageFetchAttempts(url,options),errors=[];
  for(const attempt of attempts){
   const remaining=deadline-Date.now();if(remaining<=0){errors.push("全体タイムアウト");break;}
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),Math.min(timeout,remaining));
   try{
    const response=await fetch(attempt.url,{signal:controller.signal,cache:"no-store",credentials:"omit",headers:{Accept:attempt.mode==="Jina Reader"?"text/plain, text/markdown, */*":options.accept||"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"}});
    if(!response.ok)throw new Error("HTTP "+response.status);
    const body=await response.text();if(!body||body.length<80)throw new Error("取得内容が空です");
    return {body,url,via:attempt.mode};
   }catch(error){errors.push(attempt.mode+": "+String(error?.name==="AbortError"?"タイムアウト":error?.message||error));}
   finally{clearTimeout(timer);}
  }
  throw new Error("Webページ取得失敗: "+errors.join(" / "));
 }
 function parseJinaSearchResults(markup,limit=10){
  const source=String(markup||"").slice(0,2500000),rows=[],seen=new Set(),max=Math.max(1,Math.min(20,Number(limit)||10));
  const fromMarkdown=parseSearchResults(source,"Jina Search",max);
  for(const row of fromMarkdown){const key=row.host+"|"+normalizeSearchText(row.title);if(!seen.has(key)){seen.add(key);rows.push(row);}}
  const blocks=source.split(/(?=^Title:\s*)/m);
  for(const block of blocks){
   if(rows.length>=max)break;
   const titleMatch=block.match(/^Title:\s*(.+)$/m),urlMatch=block.match(/^URL Source:\s*(https?:\/\/\S+)/m);
   if(!titleMatch||!urlMatch)continue;
   const title=clean(titleMatch[1],220),url=unwrapSearchUrl(urlMatch[1]);let parsed;
   try{parsed=new URL(url)}catch(e){continue}
   if(parsed.protocol!=="https:"||!title)continue;
   const host=parsed.hostname.toLowerCase().replace(/^www\./,""),key=host+"|"+normalizeSearchText(title);
   if(seen.has(key))continue;seen.add(key);
   const content=block.match(/^Markdown Content:\s*([\s\S]*?)(?=^Title:\s*|$)/m);
   rows.push({title,summary:clean(content?.[1]||"",1200),source:parsed.toString(),sourceName:host,host,searchProvider:"Jina Search",retrievedAt:new Date().toISOString(),verification:"single_source",informationType:"web-search-result"});
  }
  return rows.slice(0,max);
 }
 async function searchJina(query,options={}){
  if(typeof fetch!=="function")throw new Error("この環境ではWeb検索に対応していません");
  const url="https://s.jina.ai/?"+new URLSearchParams({q:String(query||"").trim()}).toString();
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),Math.max(2500,Number(options.timeoutMs)||6500));
  try{
   const response=await fetch(url,{signal:controller.signal,cache:"no-store",credentials:"omit",headers:{Accept:"text/plain","X-Respond-With":"no-content"}});
   if(!response.ok)throw new Error("Jina Search HTTP "+response.status);
   const body=await response.text(),rows=parseJinaSearchResults(body,options.limit||10);
   if(!rows.length)throw new Error("Jina Searchから有効な検索結果を抽出できませんでした");
   return rows;
  }finally{clearTimeout(timer);}
 }
 async function searchWeb(query,options={}){
  const limit=Math.max(1,Math.min(20,Number(options.limit)||10)),failures=[];
  /* Google検索を第一経路として実行し、検索結果のリンクを抽出する。空振り時のみ他索引へ進む。 */
  const providers=buildSearchProviderUrls(query);
  const google=providers.find(item=>item.provider==="Google Search");
  if(google){
   try{
    const page=await fetchHtml(google.url,{timeoutMs:options.timeoutMs||5500,totalTimeoutMs:options.totalTimeoutMs||10000});
    let rows=parseSearchResults(page.body,"Google Search",limit);
    if(!rows.length&&page.via==="Jina Reader"){
     const direct=await fetchHtml(google.url,{timeoutMs:options.timeoutMs||5500,totalTimeoutMs:options.totalTimeoutMs||10000,reader:false});
     rows=parseSearchResults(direct.body,"Google Search",limit);
    }
    if(rows.length)return rows;
    failures.push("Google Search: 検索結果リンクを抽出できませんでした");
   }catch(error){failures.push("Google Search: "+String(error?.message||error));}
  }
  try{return await searchJina(query,{limit,timeoutMs:options.jinaTimeoutMs||6500});}
  catch(error){failures.push("Jina Search: "+String(error?.message||error));}
  const fallbackProviders=providers.filter(item=>item.provider!=="Google Search");
  const settled=await Promise.allSettled(fallbackProviders.map(async item=>{
   let page=await fetchHtml(item.url,{timeoutMs:options.timeoutMs||4500,totalTimeoutMs:options.totalTimeoutMs||9000}),rows=parseSearchResults(page.body,item.provider,limit);
   if(!rows.length&&page.via==="Jina Reader"){
    page=await fetchHtml(item.url,{timeoutMs:options.timeoutMs||4500,totalTimeoutMs:options.totalTimeoutMs||9000,reader:false});
    rows=parseSearchResults(page.body,item.provider,limit);
   }
   if(!rows.length)throw new Error("検索結果リンクを抽出できませんでした");
   return rows;
  }));
  const results=[],seen=new Set();
  settled.forEach((result,index)=>{
   if(result.status==="rejected"){failures.push(fallbackProviders[index].provider+": "+String(result.reason?.message||result.reason));return;}
   for(const row of result.value||[]){const key=row.host+"|"+normalizeSearchText(row.title);if(seen.has(key))continue;seen.add(key);results.push(row);}
  });
  if(!results.length)throw new Error("Google・Jina・代替Web検索の全経路で結果を取得できませんでした。"+failures.join(" / "));
  return results.slice(0,limit);
 }
 function extractPageContent(markup,url=""){
  const source=String(markup||"").slice(0,5000000);let title="",description="",body="",publishedAt="";
  if(typeof DOMParser!=="undefined"){
   try{
    const doc=new DOMParser().parseFromString(source,"text/html");
    title=String(doc.querySelector("meta[property='og:title']")?.content||doc.querySelector("title")?.textContent||"").trim();
    description=String(doc.querySelector("meta[name='description']")?.content||doc.querySelector("meta[property='og:description']")?.content||"").trim();
    publishedAt=String(doc.querySelector("meta[property='article:published_time']")?.content||doc.querySelector("meta[name='datePublished']")?.content||doc.querySelector("time[datetime]")?.getAttribute("datetime")||"").trim();
    doc.querySelectorAll("script,style,noscript,svg,canvas,nav,footer,header,aside,form,button,[aria-hidden='true']").forEach(node=>node.remove());
    const root=doc.querySelector("article")||doc.querySelector("main")||doc.querySelector("[role='main']")||doc.body;
    body=Array.from(root.querySelectorAll("h1,h2,h3,p,li,blockquote,td,th")).map(node=>String(node.textContent||"").replace(/\s+/g," ").trim()).filter(text=>text.length>25).join("\n");
    if(!body)body=String(root.textContent||"").replace(/\s+/g," ");
   }catch(e){}
  }
  if(!body){
   const titleMatch=source.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
   const descMatch=source.match(/<meta\b[^>]*(?:name|property)=["'](?:description|og:description)["'][^>]*content=["']([^"']*)["'][^>]*>/i);
   const publishedMatch=source.match(/<meta\b[^>]*(?:property|name)=["'](?:article:published_time|datePublished|pubdate)["'][^>]*content=["']([^"']+)["']/i)||source.match(/<meta\b[^>]*content=["']([^"']+)["'][^>]*(?:property|name)=["'](?:article:published_time|datePublished|pubdate)["']/i)||source.match(/<time\b[^>]*datetime=["']([^"']+)["']/i)||source.match(/"datePublished"\s*:\s*"([^"]+)"/i);
   title=title||htmlText(titleMatch?.[1]||"",220);description=description||htmlText(descMatch?.[1]||"",500);publishedAt=publishedAt||String(publishedMatch?.[1]||"").trim();
   body=htmlText(source.replace(/<(script|style|noscript|svg|nav|footer|header|aside|form)\b[^>]*>[\s\S]*?<\/\1>/gi," ").replace(/<\/?(?:p|div|li|h[1-6]|article|main|section|br)\b[^>]*>/gi,"\n"),12000);
  }
  body=clean(body,12000);
  const publishedStamp=Date.parse(publishedAt);
  return {title:title||url,summary:clean([description,body].filter(Boolean).join("\n"),9000),source:url,sourceName:(()=>{try{return new URL(url).hostname.replace(/^www\./,"")}catch(e){return "Webページ"}})(),publishedAt:Number.isFinite(publishedStamp)?new Date(publishedStamp).toISOString():"",retrievedAt:new Date().toISOString(),verification:"single_source",informationType:"web-page-content",contentLength:body.length};
 }
 async function fetchPage(url,options={}){
  const parsed=new URL(String(url||""));if(parsed.protocol!=="https:")throw new Error("HTTPSのページのみ取得できます");
  const page=await fetchHtml(parsed.toString(),{timeoutMs:options.timeoutMs||6000}),extracted=extractPageContent(page.body,parsed.toString());
  if(extracted.summary.length<60)throw new Error("本文を十分に抽出できませんでした");
  return extracted;
 }

 function buildFetchAttempts(feed){
  const target=String(feed?.url||"").trim();
  if(!/^https:\/\//i.test(target))throw new Error("検索先URLはHTTPSで指定してください");
  return [
   {url:"https://proxy.cors.dev/"+target,mode:"CORS中継1",credentials:"omit"},
   {url:"https://api.allorigins.win/raw?url="+encodeURIComponent(target),mode:"CORS中継2",credentials:"omit"},
   {url:"https://corsproxy.io/?url="+encodeURIComponent(target),mode:"CORS中継3",credentials:"omit"},
   {url:target,mode:"配信元へ直接接続",credentials:"omit"}
  ];
 }
 async function fetchFeed(feed,options={}){
  if(typeof fetch!=="function")throw new Error("この環境ではニュース取得に対応していません");
  const timeout=Math.max(5000,Number(options.timeoutMs)||15000);
  const attempts=buildFetchAttempts(feed);
  const errors=[];
  for(const attempt of attempts){
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
   try{
    const response=await fetch(attempt.url,{signal:controller.signal,cache:"no-store",credentials:attempt.credentials,headers:{Accept:"application/rss+xml, application/xml, text/xml"}});
    if(!response.ok)throw new Error("HTTP "+response.status);
    const xml=await response.text();
    const parsed=parseRss(xml,feed.name);
    if(!parsed.length)throw new Error("RSS内に有効な記事がありません");
    return rankItems(parsed,{limit:options.limit||20,now:options.now});
   }catch(error){
    errors.push(attempt.mode+": "+String(error?.name==="AbortError"?"タイムアウト":error?.message||error));
   }finally{clearTimeout(timer);}
  }
  throw new Error(feed.name+"の取得に失敗しました（"+errors.join(" / ")+"）。通信制限または配信元の仕様を確認してください。");
 }
 async function fetchBriefing(options={}){
  const feeds=buildNewsFeeds(options);
  const settled=await Promise.allSettled(feeds.map(feed=>fetchFeed(feed,{limit:30,timeoutMs:options.timeoutMs||15000,now:options.now})));
  const items=[],failures=[];
  settled.forEach((result,index)=>{
   if(result.status==="fulfilled")items.push(...result.value);
   else failures.push({feed:feeds[index].name,error:String(result.reason?.message||result.reason)});
  });
  const ranked=rankItems(items,{limit:60,now:options.now});
  const selected=selectBriefing(ranked,{explicitRequest:true,limit:options.limit||12});
  if(!selected.length)throw new Error("ニュース取得元すべてから記事を取得できませんでした。"+failures.map(x=>x.feed+": "+x.error).join(" / "));
  return {items:selected,feedsUsed:feeds.filter((feed,index)=>settled[index].status==="fulfilled").map(x=>x.name),failures,edition:editionFor(options.countryCode||options.region)||EDITIONS.JP,region:clean(options.region||"",100),fetchedAt:new Date(Number(options.now)||Date.now()).toISOString()};
 }
 window[GLOBAL]=Object.freeze({version:VERSION,feeds:FEEDS,editions:EDITIONS,editionFor,buildNewsFeeds,buildFetchAttempts,buildPageFetchAttempts,parseSearchResults,parseJinaSearchResults,buildSearchProviderUrls,searchWeb,extractPageContent,fetchPage,parseRss,rankItems,classify,maxAgeHours,shouldPresent,selectBriefing,filterByRegion,weatherAdvice,shouldRefresh,fetchFeed,fetchBriefing});
})();