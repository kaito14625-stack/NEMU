/* NEMU Engineering Knowledge Base 3.151
 * SI-unit formula reference and deterministic calculators.
 * Formula applicability is explicit; this is not a substitute for standards review.
 */
"use strict";
const ENGINEERING_FORMULAS=[
{id:"newton",title:"運動方程式",equation:"F = m a",vars:"F[N], m[kg], a[m/s²]",conditions:"慣性系・質量一定。",keys:["運動方程式","ニュートン","合力","加速度"],inputs:{m:"kg",a:"m/s²"},output:"N",calc:v=>v.m*v.a},
{id:"weight",title:"重力荷重",equation:"W = m g",vars:"W[N], m[kg], g[m/s²]",conditions:"地表付近ではg≈9.80665 m/s²。",keys:["重量","自重","重力"],inputs:{m:"kg",g:"m/s²"},output:"N",calc:v=>v.m*v.g},
{id:"moment",title:"力のモーメント",equation:"M = F l",vars:"M[N·m], F[N], l：作用線からの垂直距離[m]",conditions:"一般にはベクトル積r×F。",keys:["モーメント","曲げモーメント","腕の長さ","支点"],inputs:{F:"N",l:"m"},output:"N·m",calc:v=>v.F*v.l},
{id:"pressure",title:"平均圧力",equation:"p = F / A",vars:"p[Pa], F[N], A[m²]",conditions:"一様分布の平均値。局所応力とは区別。",keys:["圧力","面圧","接触圧"],inputs:{F:"N",A:"m²"},output:"Pa",calc:v=>v.F/v.A},
{id:"normal_stress",title:"軸方向の平均垂直応力",equation:"σ = F / A",vars:"σ[Pa], F[N], A：断面積[m²]",conditions:"一様応力とみなせる単純軸荷重。応力集中部には直接適用しない。",keys:["垂直応力","引張応力","圧縮応力","軸応力","断面積"],inputs:{F:"N",A:"m²"},output:"Pa",calc:v=>v.F/v.A},
{id:"strain",title:"公称ひずみ",equation:"ε = ΔL / L",vars:"ε[無次元], ΔL[m], L[m]",conditions:"微小変形の公称ひずみ。",keys:["ひずみ","歪み","伸び","変形量"],inputs:{deltaL:"m",L:"m"},output:"1",calc:v=>v.deltaL/v.L},
{id:"hooke",title:"フックの法則",equation:"σ = E ε",vars:"σ[Pa], E：ヤング率[Pa], ε[無次元]",conditions:"線形弾性範囲・単軸応力状態。",keys:["フックの法則","ヤング率","弾性係数","応力ひずみ"],inputs:{E:"Pa",epsilon:"1"},output:"Pa",calc:v=>v.E*v.epsilon},
{id:"bending_stress",title:"曲げ応力（弾性曲げ）",equation:"σ = M y / I",vars:"σ[Pa], M[N·m], y：中立軸からの距離[m], I：断面二次モーメント[m⁴]",conditions:"Euler-Bernoulliはり理論の線形弾性・小変形等の前提。最大応力は最外縁。",keys:["曲げ応力","曲げ強度","断面二次モーメント","はり","梁","軸の曲げ"],inputs:{M:"N·m",y:"m",I:"m⁴"},output:"Pa",calc:v=>v.M*v.y/v.I},
{id:"torsion_stress",title:"丸軸のねじりせん断応力",equation:"τ = T r / J",vars:"τ[Pa], T[N·m], r[m], J：極断面二次モーメント[m⁴]",conditions:"円形断面の弾性ねじり。非円形断面・応力集中部は別途検討。",keys:["ねじり応力","せん断応力","トルク","極断面二次モーメント","丸軸"],inputs:{T:"N·m",r:"m",J:"m⁴"},output:"Pa",calc:v=>v.T*v.r/v.J},
{id:"torsion_angle",title:"丸軸のねじれ角",equation:"θ = T L / (G J)",vars:"θ[rad], T[N·m], L[m], G[Pa], J[m⁴]",conditions:"一様円形軸・線形弾性・トルク一定。",keys:["ねじれ角","ねじり剛性","横弾性係数"],inputs:{T:"N·m",L:"m",G:"Pa",J:"m⁴"},output:"rad",calc:v=>v.T*v.L/(v.G*v.J)},
{id:"power_torque",title:"回転運動の動力",equation:"P = T ω",vars:"P[W], T[N·m], ω[rad/s]",conditions:"回転軸の機械動力。損失は効率を別途考慮。",keys:["回転動力","軸動力","トルク","角速度","回転出力"],inputs:{T:"N·m",omega:"rad/s"},output:"W",calc:v=>v.T*v.omega},
{id:"shaft_power_speed",title:"動力・回転数からトルク",equation:"T[N·m] ≈ 9550 P[kW] / n[rpm]",vars:"T[N·m], P[kW], n[rpm]",conditions:"定常回転の機械出力。9550は単位換算の近似係数。",keys:["回転数","rpm","軸トルク","モーター出力","動力からトルク"],inputs:{P:"kW",n:"rpm"},output:"N·m",calc:v=>9550*v.P/v.n},
{id:"linear_power",title:"並進運動の動力",equation:"P = F v",vars:"P[W], F[N], v[m/s]",conditions:"力と速度が同一直線方向。一般には内積F·v。",keys:["並進動力","牽引力","仕事率"],inputs:{F:"N",v:"m/s"},output:"W",calc:v=>v.F*v.v},
{id:"spring",title:"線形ばね荷重",equation:"F = k x",vars:"F[N], k[N/m], x[m]",conditions:"線形ばねの弾性範囲。",keys:["ばね定数","ばね荷重","ばね力"],inputs:{k:"N/m",x:"m"},output:"N",calc:v=>v.k*v.x},
{id:"friction",title:"クーロン摩擦力",equation:"F = μ N",vars:"F[N], μ[無次元], N[N]",conditions:"単純乾燥摩擦モデル。静止・動摩擦、潤滑、温度、表面状態を区別。",keys:["摩擦力","摩擦係数","垂直抗力"],inputs:{mu:"1",N:"N"},output:"N",calc:v=>v.mu*v.N},
{id:"thermal_expansion",title:"線膨張",equation:"ΔL = α L ΔT",vars:"ΔL[m], α[1/K], L[m], ΔT[K]",conditions:"α一定の自由膨張。拘束がある場合は熱応力を別途検討。",keys:["熱膨張","線膨張係数","温度変化","熱変形"],inputs:{alpha:"1/K",L:"m",deltaT:"K"},output:"m",calc:v=>v.alpha*v.L*v.deltaT},
{id:"heat",title:"顕熱",equation:"Q = m c ΔT",vars:"Q[J], m[kg], c[J/(kg·K)], ΔT[K]",conditions:"相変化なし・比熱一定の近似。",keys:["熱量","比熱","温度上昇","顕熱"],inputs:{m:"kg",c:"J/(kg·K)",deltaT:"K"},output:"J",calc:v=>v.m*v.c*v.deltaT},
{id:"density",title:"密度",equation:"ρ = m / V",vars:"ρ[kg/m³], m[kg], V[m³]",conditions:"均質物質の平均密度。",keys:["密度","比重","体積"],inputs:{m:"kg",V:"m³"},output:"kg/m³",calc:v=>v.m/v.V},
{id:"hydrostatic",title:"静水圧",equation:"p = ρ g h",vars:"p[Pa], ρ[kg/m³], g[m/s²], h[m]",conditions:"静止流体・密度一定。絶対圧は大気圧を加える。",keys:["静水圧","液圧","水圧","流体圧力","深さ"],inputs:{rho:"kg/m³",g:"m/s²",h:"m"},output:"Pa",calc:v=>v.rho*v.g*v.h},
{id:"flow",title:"体積流量",equation:"Q = A v",vars:"Q[m³/s], A[m²], v[m/s]",conditions:"非圧縮性流体の断面平均速度。",keys:["流量","体積流量","流速"],inputs:{A:"m²",v:"m/s"},output:"m³/s",calc:v=>v.A*v.v},
{id:"reynolds",title:"レイノルズ数",equation:"Re = ρ v D / μ",vars:"ρ[kg/m³], v[m/s], D[m], μ[Pa·s]",conditions:"代表長さ・流速は流路形状に合わせる。遷移条件は形状等で異なる。",keys:["レイノルズ","乱流","層流","粘度"],inputs:{rho:"kg/m³",v:"m/s",D:"m",mu:"Pa·s"},output:"1",calc:v=>v.rho*v.v*v.D/v.mu},
{id:"centripetal",title:"向心力",equation:"F = m v² / r",vars:"F[N], m[kg], v[m/s], r[m]",conditions:"等速円運動の向心方向合力。",keys:["向心力","遠心力","円運動","回転半径"],inputs:{m:"kg",v:"m/s",r:"m"},output:"N",calc:v=>v.m*v.v*v.v/v.r},
{id:"kinetic_energy",title:"運動エネルギー",equation:"E = 1/2 m v²",vars:"E[J], m[kg], v[m/s]",conditions:"並進運動。回転体には回転エネルギーを加える。",keys:["運動エネルギー","衝突"],inputs:{m:"kg",v:"m/s"},output:"J",calc:v=>0.5*v.m*v.v*v.v},
{id:"potential_energy",title:"重力位置エネルギー",equation:"E = m g h",vars:"E[J], m[kg], g[m/s²], h[m]",conditions:"重力加速度一定の近似。",keys:["位置エネルギー","高さ","落下"],inputs:{m:"kg",g:"m/s²",h:"m"},output:"J",calc:v=>v.m*v.g*v.h},
{id:"beam_deflection",title:"単純支持ばり中央集中荷重のたわみ",equation:"δ = P L³ / (48 E I)",vars:"δ[m], P[N], L[m], E[Pa], I[m⁴]",conditions:"両端単純支持・中央一点荷重・一定断面・線形弾性・小たわみ。条件違いでは式も変わる。",keys:["はりのたわみ","梁のたわみ","たわみ量","単純支持","中央集中荷重"],inputs:{P:"N",L:"m",E:"Pa",I:"m⁴"},output:"m",calc:v=>v.P*v.L*v.L*v.L/(48*v.E*v.I)},
{id:"bearing_life",title:"転がり軸受の基本定格寿命",equation:"L10 = (C / P)^p × 10⁶ [rev]",vars:"L10[回転数], C：基本動定格荷重[N], P：動等価荷重[N], p：玉3・ころ10/3",conditions:"ISO 281系の基本式。信頼度・潤滑・汚染・疲労限荷重等の補正を含まない。",keys:["軸受寿命","ベアリング寿命","基本定格寿命","動定格荷重","動等価荷重"],inputs:{C:"N",P:"N",p:"1"},output:"rev",calc:v=>Math.pow(v.C/v.P,v.p)*1e6}
];
function isEngineeringQuestion(text){return /(機械|物理|工学|設計|強度|応力|ひずみ|歪み|荷重|軸|シーブ|ロープ|滑車|プーリ|ベアリング|軸受|歯車|ギヤ|モーター|モータ|振動|熱|流体|圧力|流量|摩擦|トルク|回転数|rpm|材料|材質|溶接|疲労|安全率|たわみ|撓み|剛性|寸法|公差|加工|機構|物性|公式|計算|導出|単位)/i.test(String(text||""));}
function findEngineeringFormulas(text,limit=3){const value=String(text||"").toLowerCase();if(!isEngineeringQuestion(value))return [];return ENGINEERING_FORMULAS.map(item=>({item,score:item.keys.reduce((n,key)=>n+(value.includes(key.toLowerCase())?1:0),0)})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,limit).map(x=>x.item);}
function buildEngineeringContext(text){
 if(!isEngineeringQuestion(text))return "";
 const matches=findEngineeringFormulas(text,3);
 const cards=matches.map((f,i)=>(i+1)+". "+f.title+"："+f.equation+"\n変数・単位："+f.vars+"\n適用条件："+f.conditions).join("\n");
 return "【NEMU 工学支援モード】\n目的、荷重経路、境界条件、形状・材料、運転条件を整理し、支配的な物理現象と理論を選ぶ。\n回答は「既知条件→法則・公式→式の変形・導出→単位をそろえた計算→妥当性・限界→次の設計確認」の順にする。\n変数の定義・SI単位・成立条件を明示。不足情報があれば数値を作らず、結論を左右する確認事項を一つずつ尋ねる。複数解法があれば比較する。\n式と代入値を示し、次元整合を確認。安全設計では応力集中、疲労、動荷重、温度、摩耗、公差、規格・法令・社内基準を別途確認し、未確認の許容値を捏造しない。\n"+(cards?"【関連する基礎公式候補（適用条件を確認）】\n"+cards:"【公式候補】一致する式を特定できない。荷重・運動・強度・熱・流体等に分解してから選定する。");
}
function calculateEngineeringFormula(id,values={}){
 const formula=ENGINEERING_FORMULAS.find(x=>x.id===id);if(!formula)throw new Error("未登録の公式IDです");
 const missing=Object.keys(formula.inputs).filter(key=>!Number.isFinite(Number(values[key])));if(missing.length)throw new Error("入力不足："+missing.join(", "));
 const result=formula.calc(Object.fromEntries(Object.entries(values).map(([k,v])=>[k,Number(v)])));if(!Number.isFinite(result))throw new Error("計算結果が有限値になりません");
 return {id:formula.id,title:formula.title,equation:formula.equation,value:result,unit:formula.output,inputs:formula.inputs,conditions:formula.conditions};
}
