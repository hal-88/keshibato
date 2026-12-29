// 立体を 描く GPU の プログラム（WebGL2）

export const VERT = `#version 300 es
in vec2 aP;
uniform vec4 uRect;   // アトラスの 中の 場所（x, y, 幅, 高さ。上が 0）
uniform vec2 uAtlas;
uniform vec2 uC;      // 消しゴムの 中心（四角の 左上から）
out vec2 vP;
void main() {
  vec2 q = aP * uRect.zw;
  vP = q - uC;
  vec2 a = (uRect.xy + q) / uAtlas;
  gl_Position = vec4(a.x * 2.0 - 1.0, 1.0 - a.y * 2.0, 0.0, 1.0);
}`;

const COMMON = `#version 300 es
precision highp float;
uniform sampler2D uAlb;
uniform sampler2D uDat;
uniform float uS;     // 1の 長さが 何ピクセルか
uniform vec2 uR;      // 向き（cos, sin）
uniform vec2 uSq;     // つぶれ
uniform float uHalf;  // 絵の 半分の 大きさ
uniform float uH;     // いちばん 高い ところ
uniform vec3 uShp;    // 高さ, 角の 丸み, ふくらみの 割合
uniform vec2 uV;      // 高さ 1 あたり、下が どちらへ ずれて 見えるか
uniform vec3 uL;      // 光の くる 向き
uniform float uBall;  // 玉（本当の 球）の 半径。0 なら ふつうの 形。球は 式で じかに 描く（下の「玉」）
in vec2 vP;
out vec4 o;
vec2 rotIn(vec2 p) { return vec2(uR.x * p.x + uR.y * p.y, -uR.y * p.x + uR.x * p.y) / uSq; }
vec2 rotOut(vec2 p) { return vec2(uR.x * p.x - uR.y * p.y, uR.y * p.x + uR.x * p.y); }
vec2 uv(vec2 l) { return l / uHalf * 0.5 + 0.5; }
// 形の データ → 距離（中が マイナス）・高さ・つや。ふちの 丸みと ふくらみは ここで 計算する
vec4 dat(vec2 l) {
  vec2 k = clamp(l, vec2(-uHalf * 0.985), vec2(uHalf * 0.985));
  vec4 t = texture(uDat, uv(k));
  float d = t.x + length(l - k);
  // 玉：球の ところは 式で 描くので、形の データからは ぬく（のこるのは 玉の 外に かいた もの＝のこり回数の 点 など）
  if (uBall > 0.0) d = max(d, uBall + 1.2 - length(l));
  float q = 1.0 - min(1.0, max(0.0, -d) / uShp.y);
  float box = uShp.x - uShp.y + uShp.y * sqrt(1.0 - q * q);
  float h = mix(box, sqrt(max(0.0, t.z)) * uShp.x, uShp.z) + t.y;
  return vec4(d, max(0.4, h), t.w, 0.0);
}
`;

export const BODY = `${COMMON}
uniform vec4 uM0;     // つや, するどさ, 金ぞく, 絵の でこぼこ
uniform vec4 uM1;     // 側面の 色を 取る 深さ, ざらざら, すけ具合, 計算の 目の こまかさ
uniform float uAuto;  // 灰色の ところだけ 金ぞくに する
uniform vec3 uSun;
uniform vec3 uSky;
uniform vec3 uBnc;
uniform float uWin;   // まどの 映りこみの 強さ
uniform float uFlash; // 白く 光る（当たった ときなど）

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
// 絵の どの こまかさを 読むかは 自分で 決める（まかせると、ふちの 1ピクセルだけ ぼけた 色＝黒い 点々に なる）
float lod() { return max(0.0, log2(float(textureSize(uAlb, 0).x) / (uHalf * 2.0 * uS))); }
vec4 alb(vec2 l) { vec4 c = textureLod(uAlb, uv(l), lod()); return vec4(c.a > 0.003 ? c.rgb / c.a : vec3(0.0), c.a); }
float lum(vec2 l) { vec4 c = textureLod(uAlb, uv(l), lod() + 0.6); return dot(c.rgb, vec3(0.3, 0.59, 0.11)) + (1.0 - c.a) * 0.6; }

// まわりの 景色：左おくに まど、上は 明るい 天井、下は 机の 色
vec3 env(vec3 r, float sharp) {
  float up = r.z * 0.5 + 0.5;
  vec3 c = mix(uBnc * 0.55, uSky * 0.62, smoothstep(0.35, 0.95, up));
  vec3 t = normalize(cross(vec3(0.0, 0.0, 1.0), uL));
  vec3 b = cross(uL, t);
  vec2 q = vec2(dot(r, t), dot(r, b));
  float e = mix(0.3, 0.025, sharp);
  float f = step(0.0, dot(r, uL));
  float w = smoothstep(0.34 + e, 0.34 - e, abs(q.x)) * smoothstep(0.26 + e, 0.26 - e, abs(q.y)) * f;
  float bar = smoothstep(0.018 - e * 0.4, 0.018 + e, abs(q.x)) * smoothstep(0.018 - e * 0.4, 0.018 + e, abs(q.y + 0.03));
  return c + uSun * w * mix(0.55, 1.9, sharp) * mix(1.0, bar, sharp) * uWin;
}

// 光を 当てて 色を 出す（ふつうの 形と 玉で 同じ 計算）
void shadeOut(vec3 c, vec4 base, vec3 N3, float occ, float ao, float glossMap, float side, float lowr, float cov) {
  float ndl = dot(N3, uL);
  float dif = max(ndl, 0.0) / uL.z * (1.0 - occ * 0.85);
  // 光が 半分 回りこむ（やわらかい ゴム）
  dif = mix(dif, max(0.0, (ndl + 0.35) / (uL.z + 0.35)) * (1.0 - occ * 0.6), 0.45);
  vec3 amb = mix(uBnc, uSky, N3.z * 0.5 + 0.5);
  vec3 col = c * (amb * 0.5 * ao + uSun * dif * 0.52);

  // つや・映りこみ
  vec3 E = normalize(vec3(uV, 1.0));
  vec3 R = reflect(-E, N3);
  float ne = max(dot(N3, E), 0.0);
  float gl = clamp(uM0.x * glossMap, 0.0, 1.5);
  float mx = max(base.r, max(base.g, base.b)), mn = min(base.r, min(base.g, base.b));
  float metal = max(uM0.z, uAuto * (1.0 - smoothstep(0.07, 0.17, mx - mn)) * smoothstep(0.3, 0.5, mx));
  float fr = 0.028 + 0.5 * pow(1.0 - max(ne, 0.12), 5.0);
  vec3 H3 = normalize(uL + E);
  // たいらな 面に いつも のる 分は 引く（もとの 色が 白っぽく ならない ように）
  float sp = max(0.0, pow(max(dot(N3, H3), 0.0), uM0.y) - pow(H3.z, uM0.y) * 0.9) * (1.0 - occ);
  float sharp = clamp(gl, 0.0, 1.0);
  vec3 en = env(R, sharp * sharp);
  col += (en * fr * 1.6 + uSun * sp * 0.32) * gl * ao;
  if (metal > 0.0) {
    vec3 mc = c * (en * 1.35 + 0.12) + uSun * sp * 0.5 * mix(vec3(1.0), c, 0.5);
    col = mix(col, mc * mix(0.75, 1.0, ao) + c * dif * 0.3, metal * 0.85);
  }
  col = mix(col, vec3(1.0), uFlash);
  float al = cov;
  if (uM1.z > 0.0) {
    al *= mix(1.0, clamp(base.a + fr * 0.7 + sp * gl * 0.5 + side * (0.2 + 0.3 * lowr), 0.0, 1.0), uM1.z);
  }
  // 明るすぎる ところを なめらかに おさえる
  col *= 0.95;
  col = mix(col, 1.0 - 0.2 * exp(-(col - 0.8) / 0.2), step(0.8, col));
  o = vec4(pow(col, vec3(1.0 / 2.2)) * al, al);
}

void main() {
  vec2 l0 = rotIn(vP / uS);
  vec2 vl = rotIn(uV);
  if (uBall > 0.0) {
    // ---- 玉：机に のった 球（半径 uBall・まん中の 高さも uBall）を、目から 見た 丸として 式で 描く ----
    // 高さの データだと「半分の 球＋側面の 帯」に なって 球に 見えない。高さで ずらす だけの 見せ方を そのまま 球に 当てても、
    // たてに 13% のびて たまごに 見える。そこで ふちは「球の まん中の 高さで 見た 半径 uBall の 円」に して、面の 向きだけ 球から 取る
    vec2 q = l0 - vl * (uH - uBall); // 球の まん中の 高さでの、まん中からの ずれ
    float d2 = dot(q, q);
    float cv = clamp((uBall - sqrt(d2)) * uS + 0.5, 0.0, 1.0);
    if (cv > 0.0) {
      vec3 D = normalize(vec3(vl, 1.0)); // 目の ほうへ 向かう 向き
      vec3 e1 = normalize(vec3(1.0, 0.0, 0.0) - D * D.x);
      vec3 e2 = cross(D, e1);
      vec3 nb = normalize(e1 * q.x + e2 * q.y + D * sqrt(max(0.0, uBall * uBall - d2)));
      float up = nb.z; // 上を 向いて いる 度合い（下の 半分は 机の かげで 少し 暗く する）
      // 絵は そのまま 丸に はる（もようの まん中が 球の まん中に 見える・りんかくの 線が ふちに 来る）
      vec4 bb = alb(q);
      vec3 cb = pow(bb.rgb, vec3(2.2));
      float eb = max(0.45, 1.0 / uS);
      vec2 db = vec2(lum(q + vec2(eb, 0)) - lum(q - vec2(eb, 0)), lum(q + vec2(0, eb)) - lum(q - vec2(0, eb)));
      nb = normalize(nb - (e1 * db.x + e2 * db.y) * uM0.w * (1.0 - uM1.z * 0.85));
      cb *= 1.0 + (noise(q * 2.6) * 0.6 + noise(q * 7.0) * 0.4 - 0.5) * uM1.y;
      float aob = mix(0.6, 1.0, smoothstep(-1.0, 0.25, up));
      shadeOut(cb, bb, normalize(vec3(rotOut(nb.xy), nb.z)), 0.0, aob, 1.0, 0.0, 0.0, cv);
      return;
    }
  }
  const int N = 24;
  float stp = uH * 0.9995 / float(N);
  float z = uH * 0.9995, zp = z, best = 1e3, bz = 0.0;
  vec2 l = l0;
  vec4 t = vec4(0.0);
  bool hit = false;
  for (int i = 0; i <= N; i++) {
    z = uH * 0.9995 - stp * float(i);
    l = l0 - vl * (uH - z);
    t = dat(l);
    if (t.x < 0.0 && t.y >= z) { hit = true; break; }
    float f = max(t.x, (z - t.y) * 0.5);
    if (f < best) { best = f; bz = z; }
    zp = z;
  }
  float cov = 1.0;
  if (hit) {
    float a = zp, b = z;
    for (int i = 0; i < 6; i++) {
      float m = 0.5 * (a + b);
      vec2 lm = l0 - vl * (uH - m);
      vec4 tm = dat(lm);
      if (tm.x < 0.0 && tm.y >= m) { b = m; l = lm; t = tm; } else a = m;
    }
    z = b;
  } else {
    // りんかくの すぐ 外：いちばん 近づく ところを こまかく さがして、はなれ具合で うすく する
    if (best > stp + 1.5 / uS) { o = vec4(0.0); return; }
    float a = max(0.0, bz - stp), b = min(uH, bz + stp);
    for (int i = 0; i < 6; i++) {
      float m1 = mix(a, b, 0.38), m2 = mix(a, b, 0.62);
      vec4 t1 = dat(l0 - vl * (uH - m1)), t2 = dat(l0 - vl * (uH - m2));
      if (max(t1.x, (m1 - t1.y) * 0.5) < max(t2.x, (m2 - t2.y) * 0.5)) b = m2; else a = m1;
    }
    z = 0.5 * (a + b);
    l = l0 - vl * (uH - z);
    if (uBall > 0.0 && length(l) < uBall + 2.2) { o = vec4(0.0); return; } // 玉の ぬいた あとの ふちは かかない（うすい 輪に なる）
    t = dat(l);
    float e1 = uM1.w * 0.6;
    float sl = length(vec2(dat(l + vec2(e1, 0)).y - dat(l - vec2(e1, 0)).y, dat(l + vec2(0, e1)).y - dat(l - vec2(0, e1)).y)) / (2.0 * e1);
    float far = max(t.x, (z - t.y) / max(sl, 0.35));
    cov = clamp(1.0 - far * uS, 0.0, 1.0);
    if (cov <= 0.0) { o = vec4(0.0); return; }
  }

  // 面の 向き
  float e = uM1.w;
  vec4 dx1 = dat(l + vec2(e, 0)), dx0 = dat(l - vec2(e, 0));
  vec4 dy1 = dat(l + vec2(0, e)), dy0 = dat(l - vec2(0, e));
  vec2 g = vec2(dx1.x - dx0.x, dy1.x - dy0.x);
  g /= max(length(g), 1e-4);
  vec2 dh = vec2(dx1.y - dx0.y, dy1.y - dy0.y) / (2.0 * e);
  float side = smoothstep(0.05, 0.6, t.y - z);
  float lowr = clamp(1.0 - z / max(uH * 0.22, 0.5), 0.0, 1.0);

  // 側面には、ふちの 少し 内がわの 色を のばす（りんかく線が 側面に ならない）
  float push = uM1.x;
  vec2 lc = l - g * max(0.0, t.x + push);
  vec4 base = alb(lc);
  if (uM1.z > 0.0) { // すける もの：上は 絵の まま、横は 中の 色が すけて 見える
    base = alb(l - g * max(0.0, t.x + 0.5));
    vec4 deep = alb(l - g * max(0.0, t.x + 5.0));
    base = mix(base, vec4(mix(deep.rgb, base.rgb, 0.35), deep.a), side * uM1.z);
    lc = l - g * max(0.0, t.x + 0.5);
  }
  // 細い 毛・とがった 角：内がわへ 行きすぎて 絵の 外に 出たら、近い ところの 色に する
  if (base.a < 0.7) {
    vec4 b1 = alb(l - g * max(0.0, t.x + push * 2.0));
    vec4 b2 = alb(l - g * max(0.0, t.x + push * 0.4));
    vec4 b3 = alb(l);
    if (b1.a > base.a) base = b1;
    if (b2.a > base.a + 0.05) base = b2;
    if (b3.a > base.a + 0.05) base = b3;
    // それでも 色が ない ときは、まわりを ぼかした 色
    vec4 b4 = textureLod(uAlb, uv(l - g * max(0.0, t.x + push)), lod() + 3.5);
    if (base.a < 0.5 && b4.a > 0.02) base = vec4(mix(b4.rgb / b4.a, base.rgb, base.a), 1.0);
  }
  vec3 c = pow(base.rgb, vec3(2.2));

  // 絵の 明るさから 浅い でこぼこ
  vec3 n = normalize(vec3(-dh, 1.0));
  float ee = max(0.45, 1.0 / uS);
  vec2 dl = vec2(lum(lc + vec2(ee, 0)) - lum(lc - vec2(ee, 0)), lum(lc + vec2(0, ee)) - lum(lc - vec2(0, ee)));
  n = normalize(n - vec3(dl * uM0.w * (1.0 - side) * (1.0 - uM1.z * 0.85), 0.0));
  n = normalize(mix(n, vec3(g, -0.55 * lowr * lowr), side));
  // ゴムの ざらざら
  float gr = noise(l * 2.6) * 0.6 + noise(l * 7.0) * 0.4 - 0.5;
  c *= 1.0 + gr * uM1.y;
  vec3 N3 = normalize(vec3(rotOut(n.xy), n.z));

  // くぼみは 暗く、出っぱりは 明るく
  float r2 = 2.2;
  float av = dat(l + vec2(r2, r2)).y + dat(l - vec2(r2, r2)).y +
             dat(l + vec2(r2, -r2)).y + dat(l + vec2(-r2, r2)).y;
  float cav = clamp(1.0 - (av * 0.25 - t.y) * 0.22 * (1.0 - side), 0.62, 1.12);

  // 自分の かげ（ケースの 段・つまみ・つのなど）
  vec2 ll = rotIn(uL.xy / uL.z);
  float occ = 0.0;
  for (int i = 1; i <= 9; i++) {
    float dz = (uH - z) * float(i) / 9.0 + 0.15 * float(i);
    vec2 q = l + ll * dz;
    vec4 s = dat(q);
    if (s.x < 0.0) occ = max(occ, smoothstep(0.25, 1.4, s.y - (z + dz)));
  }
  float ao = mix(1.0, mix(0.42, 1.0, smoothstep(0.0, uH * 0.75, z)), side) * cav;
  shadeOut(c, base, N3, occ, ao, t.z, side, lowr, cov);
}`;

export const SHADE = `${COMMON}
uniform vec4 uSh;     // こさ, 浮いている 高さ, すけ具合, ぼけ
uniform vec3 uTint;
void main() {
  vec2 l0 = rotIn(vP / uS) - rotIn(uV) * (uH + uSh.y);
  vec2 ll = rotIn(uL.xy / uL.z);
  float occ = 0.0;
  for (int i = 0; i < 18; i++) {
    float zz = uH * (float(i) + 0.4) / 18.0;
    float z = uSh.y + zz;
    float w = 0.45 + z * uSh.w;
    float in1;
    if (uBall > 0.0) {
      in1 = 1.0 - smoothstep(-w, w, length(vec3(l0 + ll * z, zz - uBall)) - uBall); // 玉：球の 中か どうか
    } else {
      vec4 t = dat(l0 + ll * z);
      in1 = (1.0 - smoothstep(-w, w, t.x)) * smoothstep(-0.5 - zz * 0.14, 0.5, t.y - zz);
    }
    occ = max(occ, in1);
  }
  float d0 = max(dat(l0).x, 0.0);
  float ao = 0.42 * pow(max(0.0, 1.0 - d0 / (4.0 + uH * 0.55)), 2.6) / (1.0 + uSh.y * 0.35);
  // 玉は 机に 1点で ふれて いる：まん中の 下だけ こく
  if (uBall > 0.0) ao = 0.5 * pow(max(0.0, 1.0 - length(l0) / (uBall * 1.05)), 1.5) / (1.0 + uSh.y * 0.35);
  float a = 1.0 - (1.0 - occ * uSh.x) * (1.0 - ao * uSh.x * 2.0);
  a *= 1.0 - uSh.z * 0.55;
  o = vec4(uTint * a, a);
}`;
