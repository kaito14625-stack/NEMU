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

{id:"shear_stress",title:"平均せん断応力",equation:"τ = V / A",vars:"τ[Pa], V[N], A[m²]",conditions:"断面に一様分布するとみなす平均値。梁のせん断応力分布や局所応力とは異なる。",keys:["平均せん断応力","せん断荷重","せん断面","せん断力"],inputs:{V:"N",A:"m²"},output:"Pa",calc:v=>v.V/v.A},
{id:"von_mises",title:"ミーゼス相当応力（主応力表示）",equation:"σv = √(((σ1−σ2)²+(σ2−σ3)²+(σ3−σ1)²)/2)",vars:"σv, σ1, σ2, σ3[Pa]",conditions:"延性等方性材料の降伏評価に用いる。主応力が既知で、線形弾性を前提とした評価。脆性材料や疲労評価を単独で代替しない。",keys:["ミーゼス","von mises","相当応力","降伏判定"],inputs:{s1:"Pa",s2:"Pa",s3:"Pa"},output:"Pa",calc:v=>Math.sqrt(((v.s1-v.s2)**2+(v.s2-v.s3)**2+(v.s3-v.s1)**2)/2)},
{id:"euler_buckling",title:"オイラー座屈荷重",equation:"Pcr = π² E I / (K L)²",vars:"Pcr[N], E[Pa], I[m⁴], K：有効長係数[無次元], L[m]",conditions:"細長い理想柱・弾性座屈・直線性・中心圧縮等を仮定。初期曲がり、偏心、残留応力、非弾性座屈は別途検討。",keys:["オイラー座屈","座屈荷重","座屈","細長比"],inputs:{E:"Pa",I:"m⁴",K:"1",L:"m"},output:"N",calc:v=>Math.PI**2*v.E*v.I/((v.K*v.L)**2)},
{id:"solid_shaft_j",title:"中実丸軸の極断面二次モーメント",equation:"J = π d⁴ / 32",vars:"J[m⁴], d：軸径[m]",conditions:"中実の円形断面。",keys:["中実丸軸","極断面二次モーメント","極断面二次","丸棒断面"],inputs:{d:"m"},output:"m⁴",calc:v=>Math.PI*v.d**4/32},
{id:"hollow_shaft_j",title:"中空丸軸の極断面二次モーメント",equation:"J = π (Do⁴ − Di⁴) / 32",vars:"J[m⁴], Do：外径[m], Di：内径[m]",conditions:"同心円の中空円形断面。Do > Di > 0。",keys:["中空丸軸","パイプの極断面二次","中空軸","外径","内径"],inputs:{Do:"m",Di:"m"},output:"m⁴",calc:v=>Math.PI*(v.Do**4-v.Di**4)/32},
{id:"solid_beam_i",title:"中実丸断面の断面二次モーメント",equation:"I = π d⁴ / 64",vars:"I[m⁴], d[m]",conditions:"中実円形断面の重心軸まわり。",keys:["丸棒の断面二次","丸軸の断面二次","円形断面二次"],inputs:{d:"m"},output:"m⁴",calc:v=>Math.PI*v.d**4/64},
{id:"section_modulus",title:"断面係数",equation:"Z = I / c",vars:"Z[m³], I[m⁴], c：中立軸から最外縁まで[m]",conditions:"指定した曲げ軸・断面について評価。",keys:["断面係数","断面係数の計算"],inputs:{I:"m⁴",c:"m"},output:"m³",calc:v=>v.I/v.c},
{id:"cantilever_deflection",title:"片持ちはり先端集中荷重のたわみ",equation:"δ = P L³ / (3 E I)",vars:"δ[m], P[N], L[m], E[Pa], I[m⁴]",conditions:"片持ちはり・先端一点荷重・一定断面・線形弾性・小たわみ。",keys:["片持ちはり","片持ち梁","先端荷重たわみ","片持ちたわみ"],inputs:{P:"N",L:"m",E:"Pa",I:"m⁴"},output:"m",calc:v=>v.P*v.L**3/(3*v.E*v.I)},
{id:"udl_beam_deflection",title:"単純支持はり等分布荷重の最大たわみ",equation:"δmax = 5 w L⁴ / (384 E I)",vars:"δ[m], w[N/m], L[m], E[Pa], I[m⁴]",conditions:"両端単純支持・全長等分布荷重・一定断面・線形弾性・小たわみ。",keys:["等分布荷重たわみ","分布荷重たわみ","単純支持等分布","はり等分布荷重"],inputs:{w:"N/m",L:"m",E:"Pa",I:"m⁴"},output:"m",calc:v=>5*v.w*v.L**4/(384*v.E*v.I)},
{id:"rpm_omega",title:"回転数と角速度の換算",equation:"ω = 2π n / 60",vars:"ω[rad/s], n[rpm]",conditions:"回転数一定の単位換算。",keys:["rpm角速度","回転数から角速度","角速度換算"],inputs:{n:"rpm"},output:"rad/s",calc:v=>2*Math.PI*v.n/60},
{id:"rotational_energy",title:"回転運動エネルギー",equation:"E = 1/2 I ω²",vars:"E[J], I[kg·m²], ω[rad/s]",conditions:"固定軸まわりの剛体回転。",keys:["回転エネルギー","回転運動エネルギー","フライホイール"],inputs:{I:"kg·m²",omega:"rad/s"},output:"J",calc:v=>0.5*v.I*v.omega**2},
{id:"angular_dynamics",title:"回転運動方程式",equation:"T = I α",vars:"T[N·m], I[kg·m²], α[rad/s²]",conditions:"固定軸まわり・慣性モーメント一定。",keys:["回転運動方程式","角加速度","慣性モーメントトルク"],inputs:{I:"kg·m²",alpha:"rad/s²"},output:"N·m",calc:v=>v.I*v.alpha},
{id:"solid_cylinder_inertia",title:"中実円柱の質量慣性モーメント",equation:"I = 1/2 m r²",vars:"I[kg·m²], m[kg], r[m]",conditions:"一様な中実円柱の中心軸まわり。",keys:["円柱慣性モーメント","円盤慣性モーメント","円柱の慣性"],inputs:{m:"kg",r:"m"},output:"kg·m²",calc:v=>0.5*v.m*v.r**2},
{id:"spring_energy",title:"線形ばねの弾性エネルギー",equation:"U = 1/2 k x²",vars:"U[J], k[N/m], x[m]",conditions:"線形ばね・弾性範囲。",keys:["ばねエネルギー","ばねの弾性エネルギー"],inputs:{k:"N/m",x:"m"},output:"J",calc:v=>0.5*v.k*v.x**2},
{id:"natural_frequency",title:"1自由度ばね質量系の固有角振動数",equation:"ωn = √(k / m)",vars:"ωn[rad/s], k[N/m], m[kg]",conditions:"線形・無減衰・1自由度系。実機では支持剛性・付加質量・境界条件をモデル化する。",keys:["固有振動数","固有角振動数","共振","ばね質量系"],inputs:{k:"N/m",m:"kg"},output:"rad/s",calc:v=>Math.sqrt(v.k/v.m)},
{id:"thermal_stress",title:"完全拘束時の一次元熱応力",equation:"σ = E α ΔT",vars:"σ[Pa], E[Pa], α[1/K], ΔT[K]",conditions:"一様温度変化・完全拘束・線形弾性・一次元の理想化。符号は膨張拘束で圧縮、冷却拘束で引張となる。",keys:["熱応力","拘束熱応力","熱膨張拘束"],inputs:{E:"Pa",alpha:"1/K",deltaT:"K"},output:"Pa",calc:v=>v.E*v.alpha*v.deltaT},
{id:"conduction",title:"平板の定常一次元熱伝導",equation:"Q̇ = λ A ΔT / L",vars:"Q̇[W], λ[W/(m·K)], A[m²], ΔT[K], L[m]",conditions:"平板・定常・一次元・熱伝導率一定・側面断熱の近似。",keys:["熱伝導","熱伝導率","伝熱量","熱流束"],inputs:{lambda:"W/(m·K)",A:"m²",deltaT:"K",L:"m"},output:"W",calc:v=>v.lambda*v.A*v.deltaT/v.L},
{id:"convection",title:"ニュートンの冷却則",equation:"Q̇ = h A (Ts − T∞)",vars:"Q̇[W], h[W/(m²·K)], A[m²], Ts・T∞[K]",conditions:"熱伝達率hを既知とする集中パラメータ的な熱収支。hは流れ・形状・物性に依存。",keys:["熱伝達","対流熱伝達","ニュートン冷却","冷却能力"],inputs:{h:"W/(m²·K)",A:"m²",Ts:"K",Tinf:"K"},output:"W",calc:v=>v.h*v.A*(v.Ts-v.Tinf)},
{id:"ideal_gas",title:"理想気体の状態方程式",equation:"p V = m R T",vars:"p[Pa], V[m³], m[kg], R[J/(kg·K)], T[K]",conditions:"理想気体近似。高圧・低温では実在気体補正が必要。",keys:["理想気体","状態方程式","気体の圧力","気体温度"],inputs:{m:"kg",R:"J/(kg·K)",T:"K",V:"m³"},output:"Pa",calc:v=>v.m*v.R*v.T/v.V},
{id:"bernoulli",title:"ベルヌーイ式の全圧（位置項を含む）",equation:"pt = p + 1/2 ρv² + ρgz",vars:"pt・p[Pa], ρ[kg/m³], v[m/s], g[m/s²], z[m]",conditions:"定常・非圧縮・非粘性近似・同一流線。基準面からの全圧相当値。実流れでは損失水頭やポンプ仕事を加える。",keys:["ベルヌーイ","ベルヌーイの定理","全水頭","全圧"],inputs:{p:"Pa",rho:"kg/m³",g:"m/s²",v:"m/s",z:"m"},output:"Pa",calc:v=>v.p+v.rho*v.g*v.z+0.5*v.rho*v.v**2},
{id:"darcy_loss",title:"ダルシー・ワイスバッハ管摩擦損失",equation:"Δp = f (L/D) (ρ v²/2)",vars:"Δp[Pa], f[無次元], L[m], D[m], ρ[kg/m³], v[m/s]",conditions:"円管等の管摩擦損失。摩擦係数fはレイノルズ数・相対粗さ等から別途求める。局所損失は別途加算。",keys:["管摩擦損失","ダルシー","圧力損失","配管損失"],inputs:{f:"1",L:"m",D:"m",rho:"kg/m³",v:"m/s"},output:"Pa",calc:v=>v.f*(v.L/v.D)*(v.rho*v.v**2/2)},
{id:"pump_power",title:"流体の水動力",equation:"P = Δp Q / η",vars:"P[W], Δp[Pa], Q[m³/s], η[無次元]",conditions:"ポンプ入力側の必要動力の理想化。効率ηは0より大きく1以下。",keys:["ポンプ動力","水動力","流体動力","ポンプ出力"],inputs:{deltaP:"Pa",Q:"m³/s",eta:"1"},output:"W",calc:v=>v.deltaP*v.Q/v.eta},
{id:"gear_ratio",title:"歯車の速度比（外歯車）",equation:"n2/n1 = z1/z2",vars:"n1,n2[rpm], z1,z2：歯数",conditions:"理想的な外歯車一段かみあい。回転方向は逆。損失・弾性変形・バックラッシを含まない。",keys:["歯車速度比","ギヤ比","歯数比","減速比"],inputs:{z1:"1",z2:"1",n1:"rpm"},output:"rpm",calc:v=>v.n1*v.z1/v.z2},
{id:"belt_speed",title:"ベルトの周速度",equation:"v = π D n / 60",vars:"v[m/s], D[m], n[rpm]",conditions:"滑りなし・有効径を使用。",keys:["ベルト速度","プーリ周速","シーブ周速","周速度"],inputs:{D:"m",n:"rpm"},output:"m/s",calc:v=>Math.PI*v.D*v.n/60},
{id:"efficiency",title:"機械効率",equation:"η = Pout / Pin",vars:"η[無次元], Pout・Pin[W]",conditions:"定常状態で入力・出力を同じエネルギー形態の率で比較。",keys:["機械効率","伝達効率","効率計算"],inputs:{Pout:"W",Pin:"W"},output:"1",calc:v=>v.Pout/v.Pin},
{id:"safety_factor",title:"安全率（許容値との比）",equation:"n = S / σ",vars:"n[無次元], S：基準強度[Pa], σ：評価応力[Pa]",conditions:"基準強度の選択は材料・規格・荷重状態・破損モードに依存。設計許容値そのものを自動決定しない。",keys:["安全率","安全係数","強度余裕"],inputs:{S:"Pa",sigma:"Pa"},output:"1",calc:v=>v.S/v.sigma}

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
 const missing=Object.keys(formula.inputs).filter(key=>values[key]===undefined||values[key]===null||String(values[key]).trim()===""||!Number.isFinite(Number(values[key])));if(missing.length)throw new Error("入力不足："+missing.join(", "));
 const invalid=Object.entries(values).filter(([k,v])=>Object.prototype.hasOwnProperty.call(formula.inputs,k)&&!Number.isFinite(Number(v)));if(invalid.length)throw new Error("数値以外の入力があります");
 const positiveKeys={pressure:["A"],normal_stress:["A"],bending_stress:["I"],torsion_stress:["J"],torsion_angle:["G","J","L"],shaft_power_speed:["n"],density:["V"],hydrostatic:["rho","g","h"],flow:["A"],reynolds:["rho","D","mu"],centripetal:["r"],beam_deflection:["L","E","I"],bearing_life:["C","P","p"],shear_stress:["A"],euler_buckling:["E","I","K","L"],solid_shaft_j:["d"],hollow_shaft_j:["Do","Di"],section_modulus:["I","c"],conduction:["lambda","A","L"],darcy_loss:["f","L","D","rho"],pump_power:["deltaP","Q"],ideal_gas:["R","m","T","V"],solid_beam_i:["d"],section_modulus:["c"],cantilever_deflection:["L","E","I"],udl_beam_deflection:["L","E","I"],rpm_omega:["n"],natural_frequency:["k","m"],conduction:["lambda","A","L"],ideal_gas:["m","R","T","V"],darcy_loss:["D"],pump_power:["eta"],gear_ratio:["z1","z2"],belt_speed:["D","n"],efficiency:["Pin"],safety_factor:["sigma"]};
 const mustPositive=positiveKeys[formula.id]||[];for(const key of mustPositive){if(!(Number(values[key])>0))throw new Error(key+" は0より大きい値を入力してください");}
 if(formula.id==="hollow_shaft_j"&&!(Number(values.Do)>Number(values.Di)))throw new Error("外径Doは内径Diより大きくしてください");
 if(formula.id==="pump_power"&&!(Number(values.eta)<=1))throw new Error("効率ηは1以下で入力してください");
 if(formula.id==="efficiency"&&Number(values.Pout)>Number(values.Pin))throw new Error("出力動力が入力動力を超えています。測定値・単位・損失の前提を確認してください");
 if(formula.id==="gear_ratio"&&!(Number(values.z1)>0&&Number(values.z2)>0))throw new Error("歯数は正の値を入力してください");
 const result=formula.calc(Object.fromEntries(Object.entries(values).map(([k,v])=>[k,Number(v)])));if(!Number.isFinite(result))throw new Error("計算結果が有限値になりません");
 return {id:formula.id,title:formula.title,equation:formula.equation,value:result,unit:formula.output,inputs:formula.inputs,conditions:formula.conditions};
}
