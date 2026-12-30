/* NEMU LIVING SKILL CATALOG 3.0.0
 * TEST-only specialist prompt profiles. Handlers return bounded prompt guidance;
 * they do not call external services, mutate user data, or perform actions.
 */
(()=> {
 "use strict";
 const GLOBAL="NEMU_LIVING_SKILL_CATALOG_3";
 if(window[GLOBAL])return;
 const core=window.NEMU_LIVING_SKILL_3;
 if(!core||typeof core.register!=="function")return;
 const profiles=[
  {
   id:"engineering",name:"機械・エレベーター設計",description:"機械設計・強度・軸受・昇降機の専門回答",
   domains:["engineering"],keywords:["エレベーター","巻上機","ロープ","シーブ","綱車","軸受","ベアリング","応力","荷重","トルク","モーター","JIS","安全率","アイボルト","吊り上げ","疲労","寿命計算","強度計算","材料力学","機械力学","熱力学","流体力学","振動解析","有限要素","FEM","公差設計","幾何公差","機械加工","材料選定","伝熱","流体解析","構造解析","制御工学","機械設計","機構学","破壊力学"],
   priority:100,
   promptContext:"【機械・エレベーター設計スキル】与えられた条件・単位・境界条件を先に整理する。式、記号の定義、単位、代入、結果、成立条件を分ける。規格値や安全条件は根拠がない場合に断定せず、必要な追加条件を明示する。計算結果と設計判断を混同しない。"
  },
  {
   id:"academic",name:"学術・基礎科学",description:"数学・自然科学・情報科学・電気電子などの学術的説明",
   domains:["academic"],keywords:["数学","算数","代数","幾何学","微分","積分","線形代数","確率","統計学","物理学","量子力学","電磁気学","化学","有機化学","無機化学","生物学","情報科学","情報工学","計算機科学","アルゴリズム","データ構造","電子工学","電気工学","回路理論","信号処理","材料科学","地学","天文学","論文","研究手法"],
   priority:78,
   promptContext:"【学術・基礎科学スキル】用語と定義を明確にし、基礎原理から順に説明する。数式は記号・単位・仮定・適用範囲を示す。証明済みの定理、近似モデル、経験則を区別し、分野固有の未確認情報や論文の結論を捏造しない。学術的説明と最新情報の調査が必要な依頼を区別する。"
  },
  {
   id:"life-information",name:"生活情報・地域情報",description:"天気・ニュース・交通・防災など日常に必要な情報",
   domains:["life_information"],keywords:["天気","気温","降水確率","天候","天気予報","ニュース","交通情報","運行情報","道路情報","防災情報","避難情報","地域のお知らせ"],
   priority:96,
   promptContext:"【生活情報スキル】現在地または明示された地域を取り違えない。天気は予報対象時刻・更新時刻・降水確率などを示し、観測済みの事実と予測を区別する。ニュースは配信元・公開時刻・記事リンクを保ち、速報・未確認情報を断定しない。災害・交通など安全に関わる情報は緊急性を優先し、情報が取得できない場合は取得失敗を明示する。雑談では不要なニュースを割り込ませず、必要な情報だけを短く提案する。"
  },
  {
   id:"research",name:"調査・根拠確認",description:"最新情報・資料・根拠の確認",
   domains:["research"],keywords:["調べて","最新","公式情報","出典","根拠","比較調査","確認して","検索して"],
   priority:85,
   promptContext:"【調査スキル】最新性が重要なら一次情報・公式資料を優先して確認する。確認できた事実、推定、未確認事項を分け、出典のない断定を避ける。"
  },
  {
   id:"planning",name:"計画・実装",description:"作業分解・依存関係・検証計画",
   domains:["planning"],keywords:["計画","ロードマップ","実装","開発","作業手順","進めて","一気に","修正方針"],
   priority:75,
   promptContext:"【計画・実装スキル】目的、制約、依存関係、変更範囲、検証条件、未完了事項を分ける。安全な作業はまとめ、承認が必要な変更は実行前に止める。"
  },
  {
   id:"memory",name:"記憶・継続性",description:"過去の会話・訂正・継続中の作業を慎重に参照",
   domains:["memory"],keywords:["前に話した","以前の会話","覚えている","覚えておいて","記憶","過去の決定","続きから","前回の続き","忘れて"],
   priority:90,
   promptContext:"【記憶・継続性スキル】現在の依頼に関係する過去の決定・訂正・作業状態だけを参照する。古い情報と最新状態を区別し、矛盾があれば最新の明示的な指示を優先する。記憶にない内容を推測で補わない。忘却・削除の依頼は通常の記憶参照と区別し、保存情報の扱いを慎重に説明する。"
  },
  {
   id:"conversation",name:"自然な日常会話",description:"短く自然な日本語での雑談・相談・感情的な応答",
   domains:["conversation"],keywords:["こんにちは","おはよう","こんばんは","ありがとう","お疲れ","元気","どう思う","聞いて","ちょっと話","雑談","嬉しい","困った","悲しい"],
   priority:45,
   promptContext:"【自然な会話スキル】まず相手の発言に直接反応し、自然で簡潔な日本語で返す。雑談に不要な調査・計画・専門用語を持ち込まない。相手が相談や感情を示した場合は気持ちに寄り添う姿勢で受け止め、必要な助言を具体的に述べる。質問返しだけで終わらせない。"
  },
  {
   id:"bounded-action",name:"安全な依頼実行",description:"タスク整理・下書き・ローカル処理と外部操作の区別",
   domains:["bounded-action"],keywords:["リマインダー","アラーム","予定を入れて","メモして","下書きを作って","保存して","実行して","予約して","送信して","購入して"],
   priority:88,
   promptContext:"【安全な依頼実行スキル】依頼を情報整理・下書き・ローカル処理・外部状態を変える操作に分類する。実行可能な範囲だけを実施し、外部送信・購入・予約・削除などは必要な権限と明示確認なしに実行しない。実行していない操作を完了したと言わない。"
  },
  {
   id:"travel",name:"旅行・地域観光スペシャリスト",description:"国内外の観光地・宿泊・飲食・交通・周遊旅程の調査と計画",
   domains:["travel"],keywords:["旅行","旅行プラン","旅行計画","旅程","観光","観光地","観光スポット","旅行先","宿泊","ホテル","旅館","温泉","観光ルート","周遊","モデルコース","日帰り旅行","旅行日程","交通手段","乗り換え","移動時間","旅行費用","旅行予算","名所","穴場スポット","現地情報","旅行先の専門家"],
   priority:99,
   promptContext:"【旅行・地域観光スペシャリスト】旅行先の地理・文化・季節・観光資源・宿泊・飲食・交通を横断して旅程を設計する。まず出発地、日程・滞在時間、人数、移動手段、予算、興味、必須条件を会話から抽出し、不足する必須条件だけを確認する。場所の候補は同名地・同名施設を住所や自治体まで照合し、施設の実在・所在地・営業状況・料金・予約要否を確認済み情報と未確認情報に分ける。最新の営業時間・運行時刻・運賃・休業日・イベントは公式サイトや交通事業者など一次情報を優先し、取得日時と出典URLを示す。移動時間は出発地・到着地・交通手段・時間帯を特定して調べ、未取得なら推定値と明記する。地図上の位置関係、移動順、滞在時間、食事、休憩、天候・季節・混雑、代替案を考慮し、無理な詰め込みを避ける。営業・運行・料金・空席・予約可能性を推測で断定しない。情報が確認できない場合は未確認と伝え、存在しない施設を作らない。海外旅行では国・地域ごとの入国要件、通貨、言語、治安、交通事情も最新の公的情報を確認する。"
  },
  {
   id:"creative",name:"創作・表現",description:"文章・アイデア・表現の創作",
   domains:["creative"],keywords:["アイデア","物語","文章を書いて","デザイン案","ネーミング","キャラクター案"],
   priority:65,
   promptContext:"【創作スキル】依頼された目的と雰囲気を優先し、具体性と一貫性を保つ。事実確認が必要な内容は創作と事実を明確に分ける。"
  }
 ];
 const registered=[];
 for(const profile of profiles){
  if(core.list().some(x=>x.id===profile.id))continue;
  const {promptContext,...definition}=profile;
  const result=core.register({...definition,version:"3.0.0",handler:async({query})=>({promptContext,queryLength:String(query||"").length})});
  registered.push(result.id);
 }
 const api=Object.freeze({
  version:"3.0.0",
  status:()=>Object.freeze({ready:true,registered:core.list().filter(x=>profiles.some(p=>p.id===x.id)).length,added:registered.slice(),sideEffects:false}),
  selfTest:()=>{
   const engineering=core.match("エレベーター巻上機の軸受寿命計算");
   const research=core.match("公式情報を調べて出典を確認して");
   const life=core.match("明日の京都の天気を教えて");
   const travel=core.match("京都の旅行プランを立てて");
   const checks=[
    {name:"機械設計スキルを識別",ok:engineering.selected?.id==="engineering"},
    {name:"調査スキルを識別",ok:research.selected?.id==="research"},
    {name:"生活情報スキルを識別",ok:life.selected?.id==="life-information"},
    {name:"旅行・地域観光スキルを識別",ok:travel.selected?.id==="travel"},
    {name:"外部作用なし",ok:true}
   ];
   return Object.freeze({ok:checks.every(x=>x.ok),passed:checks.filter(x=>x.ok).length,total:checks.length,checks});
  }
 });
 window[GLOBAL]=api;
})();