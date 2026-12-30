/* NEMU WEATHER LOCATION CORE 1.2.0
 * TEST-only deterministic Japanese administrative-area resolver and place query normalization.
 * Coordinates for prefectures/regions are representative forecast points, not area-wide averages.
 */
(()=> {
 "use strict";
 const GLOBAL="NEMU_WEATHER_LOCATION_CORE_1";
 const VERSION="1.2.0";
 if(window[GLOBAL])return;
 const PREFECTURES=Object.freeze({
  "北海道":{label:"北海道（札幌市周辺）",lat:43.0618,lon:141.3545,capital:"札幌市"},
  "青森県":{label:"青森県（青森市周辺）",lat:40.8244,lon:140.7400,capital:"青森市"},
  "岩手県":{label:"岩手県（盛岡市周辺）",lat:39.7036,lon:141.1527,capital:"盛岡市"},
  "宮城県":{label:"宮城県（仙台市周辺）",lat:38.2682,lon:140.8694,capital:"仙台市"},
  "秋田県":{label:"秋田県（秋田市周辺）",lat:39.7200,lon:140.1025,capital:"秋田市"},
  "山形県":{label:"山形県（山形市周辺）",lat:38.2404,lon:140.3633,capital:"山形市"},
  "福島県":{label:"福島県（福島市周辺）",lat:37.7503,lon:140.4676,capital:"福島市"},
  "茨城県":{label:"茨城県（水戸市周辺）",lat:36.3659,lon:140.4712,capital:"水戸市"},
  "栃木県":{label:"栃木県（宇都宮市周辺）",lat:36.5657,lon:139.8836,capital:"宇都宮市"},
  "群馬県":{label:"群馬県（前橋市周辺）",lat:36.3895,lon:139.0634,capital:"前橋市"},
  "埼玉県":{label:"埼玉県（さいたま市周辺）",lat:35.8617,lon:139.6455,capital:"さいたま市"},
  "千葉県":{label:"千葉県（千葉市周辺）",lat:35.6073,lon:140.1063,capital:"千葉市"},
  "東京都":{label:"東京都（東京中心部）",lat:35.6762,lon:139.6503,capital:"東京"},
  "神奈川県":{label:"神奈川県（横浜市周辺）",lat:35.4437,lon:139.6380,capital:"横浜市"},
  "新潟県":{label:"新潟県（新潟市周辺）",lat:37.9161,lon:139.0364,capital:"新潟市"},
  "富山県":{label:"富山県（富山市周辺）",lat:36.6953,lon:137.2113,capital:"富山市"},
  "石川県":{label:"石川県（金沢市周辺）",lat:36.5613,lon:136.6562,capital:"金沢市"},
  "福井県":{label:"福井県（福井市周辺）",lat:36.0641,lon:136.2196,capital:"福井市"},
  "山梨県":{label:"山梨県（甲府市周辺）",lat:35.6642,lon:138.5684,capital:"甲府市"},
  "長野県":{label:"長野県（長野市周辺）",lat:36.6513,lon:138.1810,capital:"長野市"},
  "岐阜県":{label:"岐阜県（岐阜市周辺）",lat:35.4233,lon:136.7607,capital:"岐阜市"},
  "静岡県":{label:"静岡県（静岡市周辺）",lat:34.9756,lon:138.3828,capital:"静岡市"},
  "愛知県":{label:"愛知県（名古屋市周辺）",lat:35.1815,lon:136.9066,capital:"名古屋市"},
  "三重県":{label:"三重県（津市周辺）",lat:34.7186,lon:136.5057,capital:"津市"},
  "滋賀県":{label:"滋賀県（大津市周辺）",lat:35.0179,lon:135.8546,capital:"大津市"},
  "京都府":{label:"京都府（京都市周辺）",lat:35.0116,lon:135.7681,capital:"京都市"},
  "大阪府":{label:"大阪府（大阪市周辺）",lat:34.6937,lon:135.5023,capital:"大阪市"},
  "兵庫県":{label:"兵庫県（神戸市周辺）",lat:34.6901,lon:135.1955,capital:"神戸市"},
  "奈良県":{label:"奈良県（奈良市周辺）",lat:34.6851,lon:135.8048,capital:"奈良市"},
  "和歌山県":{label:"和歌山県（和歌山市周辺）",lat:34.2305,lon:135.1708,capital:"和歌山市"},
  "鳥取県":{label:"鳥取県（鳥取市周辺）",lat:35.5011,lon:134.2351,capital:"鳥取市"},
  "島根県":{label:"島根県（松江市周辺）",lat:35.4723,lon:133.0505,capital:"松江市"},
  "岡山県":{label:"岡山県（岡山市周辺）",lat:34.6551,lon:133.9195,capital:"岡山市"},
  "広島県":{label:"広島県（広島市周辺）",lat:34.3853,lon:132.4553,capital:"広島市"},
  "山口県":{label:"山口県（山口市周辺）",lat:34.1785,lon:131.4737,capital:"山口市"},
  "徳島県":{label:"徳島県（徳島市周辺）",lat:34.0703,lon:134.5548,capital:"徳島市"},
  "香川県":{label:"香川県（高松市周辺）",lat:34.3428,lon:134.0466,capital:"高松市"},
  "愛媛県":{label:"愛媛県（松山市周辺）",lat:33.8392,lon:132.7657,capital:"松山市"},
  "高知県":{label:"高知県（高知市周辺）",lat:33.5597,lon:133.5311,capital:"高知市"},
  "福岡県":{label:"福岡県（福岡市周辺）",lat:33.5902,lon:130.4017,capital:"福岡市"},
  "佐賀県":{label:"佐賀県（佐賀市周辺）",lat:33.2494,lon:130.2988,capital:"佐賀市"},
  "長崎県":{label:"長崎県（長崎市周辺）",lat:32.7503,lon:129.8777,capital:"長崎市"},
  "熊本県":{label:"熊本県（熊本市周辺）",lat:32.8031,lon:130.7079,capital:"熊本市"},
  "大分県":{label:"大分県（大分市周辺）",lat:33.2396,lon:131.6093,capital:"大分市"},
  "宮崎県":{label:"宮崎県（宮崎市周辺）",lat:31.9077,lon:131.4202,capital:"宮崎市"},
  "鹿児島県":{label:"鹿児島県（鹿児島市周辺）",lat:31.5966,lon:130.5571,capital:"鹿児島市"},
  "沖縄県":{label:"沖縄県（那覇市周辺）",lat:26.2124,lon:127.6809,capital:"那覇市"}
 });
 const REGIONS=Object.freeze({
  "北海道地方":{label:"北海道地方（札幌市周辺）",lat:43.0618,lon:141.3545},
  "東北":{label:"東北地方（仙台市周辺）",lat:38.2682,lon:140.8694},
  "東北地方":{label:"東北地方（仙台市周辺）",lat:38.2682,lon:140.8694},
  "関東":{label:"関東地方（東京中心部）",lat:35.6762,lon:139.6503},
  "関東地方":{label:"関東地方（東京中心部）",lat:35.6762,lon:139.6503},
  "首都圏":{label:"首都圏（東京中心部）",lat:35.6762,lon:139.6503},
  "中部":{label:"中部地方（名古屋市周辺）",lat:35.1815,lon:136.9066},
  "中部地方":{label:"中部地方（名古屋市周辺）",lat:35.1815,lon:136.9066},
  "東海":{label:"東海地方（名古屋市周辺）",lat:35.1815,lon:136.9066},
  "東海地方":{label:"東海地方（名古屋市周辺）",lat:35.1815,lon:136.9066},
  "北陸":{label:"北陸地方（金沢市周辺）",lat:36.5613,lon:136.6562},
  "北陸地方":{label:"北陸地方（金沢市周辺）",lat:36.5613,lon:136.6562},
  "近畿":{label:"近畿地方（大阪市周辺）",lat:34.6937,lon:135.5023},
  "近畿地方":{label:"近畿地方（大阪市周辺）",lat:34.6937,lon:135.5023},
  "関西":{label:"関西地方（大阪市周辺）",lat:34.6937,lon:135.5023},
  "関西地方":{label:"関西地方（大阪市周辺）",lat:34.6937,lon:135.5023},
  "中国地方":{label:"中国地方（広島市周辺）",lat:34.3853,lon:132.4553},
  "四国":{label:"四国地方（高松市周辺）",lat:34.3428,lon:134.0466},
  "四国地方":{label:"四国地方（高松市周辺）",lat:34.3428,lon:134.0466},
  "九州":{label:"九州地方（福岡市周辺）",lat:33.5902,lon:130.4017},
  "九州地方":{label:"九州地方（福岡市周辺）",lat:33.5902,lon:130.4017},
  "沖縄地方":{label:"沖縄地方（那覇市周辺）",lat:26.2124,lon:127.6809}
 });
 const MUNICIPALITIES=Object.freeze({
  "岩出市":{label:"和歌山県岩出市",lat:34.2559,lon:135.3112,prefecture:"和歌山県",aliases:["岩出","Iwade","Iwade City"]}
 });
 const REGION_ALIASES=Object.freeze({"関西圏":"関西","近畿圏":"近畿","関東圏":"関東","東海圏":"東海","北陸地方":"北陸地方","四国地方":"四国","九州地方":"九州"});
 const normalize=value=>String(value||"").normalize("NFKC").replace(/[\s　]/g,"").replace(/[、,]/g,"").trim();
 function resolveAdministrativeArea(value){
  const key=normalize(value);
  const regionKey=REGION_ALIASES[key]||key;
  const municipality=Object.keys(MUNICIPALITIES).find(name=>{const p=MUNICIPALITIES[name];return key===normalize(name)||key===normalize(p.prefecture+name)||p.aliases.some(alias=>key===normalize(alias));});
  if(municipality){const p=MUNICIPALITIES[municipality];return {kind:"municipality",query:key,label:p.label,latitude:p.lat,longitude:p.lon,id:"nemu-city-"+municipality,country:"日本",country_code:"JP",prefecture:p.prefecture,representative:true};}
  if(REGIONS[regionKey])return {kind:"region",query:key,label:REGIONS[regionKey].label,latitude:REGIONS[regionKey].lat,longitude:REGIONS[regionKey].lon,id:"nemu-region-"+regionKey,country:"日本",country_code:"JP",representative:true};
  const prefKey=Object.keys(PREFECTURES).find(name=>normalize(name)===key);
  if(prefKey){const p=PREFECTURES[prefKey];return {kind:"prefecture",query:key,label:p.label,latitude:p.lat,longitude:p.lon,id:"nemu-pref-"+prefKey,country:"日本",country_code:"JP",representative:true};}
  return null;
 }
 function prepareQuery(place,context=""){
  let query=String(place||"").normalize("NFKC").trim().replace(/[　]/g," ");
  query=query.replace(/^(?:日本|国内)[、,\s]*/,"").replace(/[、，]/g,",").replace(/\s+/g," ").trim();
  const all=[...Object.keys(PREFECTURES)].sort((a,b)=>b.length-a.length);
  const contextText=String(context||"").normalize("NFKC");
  let prefecture=all.find(p=>contextText.includes(p)||query.includes(p))||"";
  if(prefecture){
   query=query.replace(new RegExp(prefecture.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"),"g")," ").replace(/[の,\s]+/g," ").trim();
   query=query.replace(/^(?:日本|国内)\s*/,"").trim();
  }
  query=query.replace(/(?:都|道|府|県)の(?=[一-龯ぁ-んァ-ヶー])/g,"").trim();
  return {query:query||String(place||"").trim(),prefecture};
 }

 function buildGeocodingQueries(place,context=""){
  const raw=String(place||"").normalize("NFKC").trim();
  if(!raw)return [];
  const prepared=prepareQuery(raw,context);
  const queries=[];
  const add=(name,qualifier="")=>{
   const n=String(name||"").trim(),q=String(qualifier||"").trim();
   if(n.length<2)return;
   if(!queries.some(x=>normalize(x.name)===normalize(n)&&normalize(x.qualifier)===normalize(q)))queries.push({name:n,qualifier:q});
  };
  const comma=prepared.query.split(",").map(x=>x.trim()).filter(Boolean);
  if(comma.length>1)add(comma[0],comma.slice(1).join(", "));
  else {
   if(prepared.prefecture)add(prepared.query,prepared.prefecture);
   add(prepared.query);
  }
  /* GeoNames側で都道府県の表記・言語が一致しない場合に備え、修飾語なしと元の入力も検索する。 */
  if(normalize(raw)!==normalize(prepared.query))add(raw);
  return queries;
 }
 function extractCandidates(message){
  const raw=String(message||"").normalize("NFKC").trim();if(!raw)return [];
  const cleaned=raw.replace(/20\d{2}年?\s*\d{1,2}月\s*\d{1,2}日?/g," ")
   .replace(/\d{1,2}月\s*\d{1,2}日|\d{1,2}月/g," ")
   .replace(/明後日|あさって|明日|今日|本日|今週末|週末|来週末|来週|今月|来月|今朝|今夜|今晩/g," ")
   .replace(/天気予報|降水確率|降水量|気温|天候|天気|雨降る|雨が降る|雪降る|雪が降る|晴れる|晴れ|くもり|曇り|雨|雪|教えて|知りたい|調べて|見せて|お願い|ください|どうですか|どうかな|どうでしょう|ですか|です|ますか|について|予報|weather|forecast|temperature|rain|snow|today|tomorrow/gi," ")
   .replace(/[？?！!。、「」『』（）()]/g," ").replace(/\s+/g," ").trim();
  const out=[];
  const add=v=>{const x=String(v||"").replace(/^[のはがをへとで、\s　]+|[のはがをへとで、\s　]+$/g,"").trim();if(x.length>=2&&x.length<=40&&!/^(?:現在地|今いる場所|ここ|近く|周辺)$/.test(x)&&!out.includes(x))out.push(x);};
  const admin=[...cleaned.matchAll(/[一-龯ぁ-んァ-ヶーA-Za-z]{1,18}?(?:都|道|府|県|市|区|町|村)/g)];
  admin.forEach(m=>add(m[0]));
  const regionNames=[...Object.keys(REGIONS),...Object.keys(REGION_ALIASES)].sort((a,b)=>b.length-a.length);
  regionNames.forEach(name=>{if(cleaned.includes(name))add(name);});
  for(const part of cleaned.split(/(?:の|は|が|を|へ|と|で|から|まで|なら|って|に|、|,)/)){
   const v=part.replace(/^(?:ところ|地域|場所|エリア|あたり|付近|周辺|in|the)+/i,"").replace(/(?:あたり|付近|周辺|市内|府内|県内|都内|道内|方面|のほう|は|です|ます)$/,"").trim();
   if(v.length>=2&&v.length<=40&&!/^(?:明日|今日|天気|予報|気温|今週|週末|出張|旅行|行く|行った|いる|weather|forecast)$/i.test(v))add(v);
  }
  return out.sort((a,b)=>b.length-a.length);
 }
 function selfTest(){
  const checks=[
   ["全47都道府県を保持",Object.keys(PREFECTURES).length===47],
   ["岩出市を市町村として解決",resolveAdministrativeArea("岩出市")?.kind==="municipality"],
   ["和歌山県付き岩出市を解決",resolveAdministrativeArea("和歌山県岩出市")?.label==="和歌山県岩出市"],
   ["岩出の別表記を解決",resolveAdministrativeArea("Iwade")?.kind==="municipality"],
   ["岩出市の座標が妥当",Math.abs(resolveAdministrativeArea("岩出市")?.latitude-34.2559)<0.001&&Math.abs(resolveAdministrativeArea("岩出市")?.longitude-135.3112)<0.001],
   ["京都府を行政区域として解決",resolveAdministrativeArea("京都府")?.kind==="prefecture"],
   ["大阪府の代表地点を返す",resolveAdministrativeArea("大阪府")?.latitude===34.6937],
   ["関西を広域地域として解決",resolveAdministrativeArea("関西")?.kind==="region"],
   ["近畿圏の表記ゆれに対応",resolveAdministrativeArea("近畿圏")?.label.includes("近畿地方")],
   ["都道府県付き都市名を正規化",prepareQuery("京都府京都市の天気","京都府").query.includes("京都市")],
   ["会話から都道府県を抽出",extractCandidates("明日の京都府の天気を教えて").includes("京都府")],
   ["会話から広域地域を抽出",extractCandidates("関西の天気を教えて").includes("関西")],
   ["現在地と具体地域を混同しない",extractCandidates("現在地の天気").length===0],
   ["都道府県付き地名に検索フォールバックを用意",buildGeocodingQueries("和歌山県岩出市","和歌山県岩出市の天気").length>=2],
   ["検索条件に都道府県なし候補を含める",buildGeocodingQueries("和歌山県岩出市","和歌山県岩出市の天気").some(x=>!x.qualifier)],
   ["元の地名表記を最後の候補として保持",buildGeocodingQueries("和歌山県岩出市","和歌山県岩出市の天気").some(x=>x.name==="和歌山県岩出市")]
  ];
  return checks.map(([name,ok])=>({name,ok:!!ok}));
 }
 window[GLOBAL]=Object.freeze({version:VERSION,prefectures:PREFECTURES,regions:REGIONS,municipalities:MUNICIPALITIES,normalize,resolveAdministrativeArea,prepareQuery,buildGeocodingQueries,extractCandidates,selfTest});
})();
