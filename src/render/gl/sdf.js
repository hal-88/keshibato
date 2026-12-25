// 絵の 形（すきとおり具合）から、立体の もとに なる 数字を 作る
// ・距離：ふちから どれだけ 中（マイナス）か 外（プラス）か
// ・高さ：面ごとの 高さ（たいらな 台・ふくらみ・その 間）

const INF = 1e12;

/** 1列ぶんの 距離の 計算（Felzenszwalb の やり方）。いちばん 近い 場所の 番号も のこす */
function edt1d(f, d, arg, v, z, n) {
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s;
    do {
      const r = v[k];
      s = (f[q] + q * q - (f[r] + r * r)) / (2 * (q - r));
    } while (s <= z[k] && --k > -1);
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const r = v[k];
    d[q] = (q - r) * (q - r) + f[r];
    arg[q] = r;
  }
}

/** seed[i] が 0 の 場所までの 距離（2乗）と、その 場所の 番号 */
function edt2d(seed, n, wantIndex) {
  const out = new Float64Array(n * n);
  const idx = wantIndex ? new Int32Array(n * n) : null;
  const f = new Float64Array(n);
  const d = new Float64Array(n);
  const arg = new Int32Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  const rowOf = new Int32Array(n * n);
  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) f[y] = seed[y * n + x];
    edt1d(f, d, arg, v, z, n);
    for (let y = 0; y < n; y++) {
      out[y * n + x] = d[y];
      rowOf[y * n + x] = arg[y];
    }
  }
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) f[x] = out[y * n + x];
    edt1d(f, d, arg, v, z, n);
    for (let x = 0; x < n; x++) {
      out[y * n + x] = d[x];
      if (idx) idx[y * n + x] = rowOf[y * n + arg[x]] * n + arg[x];
    }
  }
  return { d2: out, idx };
}

/**
 * ふくらみ：ふちを 0 に して 中を ふくらませた 高さ（0〜1）。
 * だ円なら 本当の だ円体、棒なら 丸い 棒に なる（∇²u = -1 を とく。√ は 描く ときに とる）
 */
function inflate(inside, n) {
  // あらい ます目で 先に といて、だんだん 細かく する（はやい）
  const levels = [];
  let cur = { n, m: inside };
  while (cur.n > 24) {
    const hn = Math.ceil(cur.n / 2);
    const m = new Uint8Array(hn * hn);
    for (let y = 0; y < hn; y++) {
      for (let x = 0; x < hn; x++) {
        const x0 = x * 2;
        const y0 = y * 2;
        const x1 = Math.min(cur.n - 1, x0 + 1);
        const y1 = Math.min(cur.n - 1, y0 + 1);
        const c = cur.m[y0 * cur.n + x0] + cur.m[y0 * cur.n + x1] + cur.m[y1 * cur.n + x0] + cur.m[y1 * cur.n + x1];
        m[y * hn + x] = c >= 2 ? 1 : 0;
      }
    }
    levels.push(cur);
    cur = { n: hn, m };
  }
  const relax = (u, m, k, iters, hh) => {
    const w = 1.7;
    for (let it = 0; it < iters; it++) {
      for (let c = 0; c < 2; c++) {
        for (let y = 1; y < k - 1; y++) {
          for (let x = 1 + ((y + c) & 1); x < k - 1; x += 2) {
            const i = y * k + x;
            if (!m[i]) continue;
            const g = (u[i - 1] + u[i + 1] + u[i - k] + u[i + k] + hh) / 4;
            u[i] += (g - u[i]) * w;
          }
        }
      }
    }
  };
  let u = new Float32Array(cur.n * cur.n);
  let hh = 4 ** levels.length;
  relax(u, cur.m, cur.n, 60, hh);
  while (levels.length) {
    const f = levels.pop();
    const nu = new Float32Array(f.n * f.n);
    for (let y = 0; y < f.n; y++) {
      const fy = Math.max(0, Math.min(cur.n - 1.001, (y - 0.5) / 2));
      const y0 = fy | 0;
      const ty = fy - y0;
      for (let x = 0; x < f.n; x++) {
        const i = y * f.n + x;
        if (!f.m[i]) continue;
        const fx = Math.max(0, Math.min(cur.n - 1.001, (x - 0.5) / 2));
        const x0 = fx | 0;
        const tx = fx - x0;
        const a = y0 * cur.n + x0;
        nu[i] =
          (u[a] * (1 - tx) + u[a + 1] * tx) * (1 - ty) + (u[a + cur.n] * (1 - tx) + u[a + cur.n + 1] * tx) * ty;
      }
    }
    hh /= 4;
    relax(nu, f.m, f.n, 14, hh);
    u = nu;
    cur = f;
  }
  let max = 0;
  for (let i = 0; i < u.length; i++) if (u[i] > max) max = u[i];
  const out = new Float32Array(u.length);
  if (max > 0) for (let i = 0; i < u.length; i++) out[i] = Math.max(0, u[i]) / max;
  return out;
}

/** 1:2:1 で ならす（たて・よこ） */
function blurAll(src, n) {
  const a = new Float32Array(n * n);
  const b = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      a[i] = (src[x ? i - 1 : i] + 2 * src[i] + src[x < n - 1 ? i + 1 : i]) / 4;
    }
  }
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      b[i] = (a[y ? i - n : i] + 2 * a[i] + a[y < n - 1 ? i + n : i]) / 4;
    }
  }
  return b;
}

/** 高さ：ふちの 丸みと ふくらみは 式で 出す（shaders.js の dat() と 同じ） */
export function heightAt(d, add, u, m, edge) {
  const q = Math.min(1, Math.max(0, -d) / edge);
  const box = m.h - edge + edge * Math.sqrt(1 - (1 - q) * (1 - q));
  const p = m.puff || 0;
  return Math.max(0.4, box * (1 - p) + Math.sqrt(Math.max(0, u)) * m.h * p + add);
}

/**
 * 形の もとを 作る。
 * alpha: n×n の すきとおり具合（0〜255）／unit: 1ますの 長さ（世界の 長さ）
 * m: { h＝高さ, edge＝角の 丸み, puff＝ふくらみの 割合（0＝たいら・1＝まんまる）, glossAt(x, y) }
 * raise(x, y, d): 場所ごとに 足す 高さ（紙ケースの 段など。なくても よい）
 * 返り値：RGBA（距離・足す 高さ・ふくらみの もと・つや）の Float32Array と、いちばん 高い ところ
 */
export function buildRelief(alpha, n, unit, m, raise = null) {
  const N = n * n;
  const inside = new Uint8Array(N);
  const fIn = new Float64Array(N);
  const fOut = new Float64Array(N);
  const edge = edgeOf(m);
  let any = false;
  for (let i = 0; i < N; i++) {
    const a = alpha[i];
    inside[i] = a >= 128 ? 1 : 0;
    if (inside[i]) any = true;
    // ふちの 半分だけ ぬれた ますは、その 分だけ 距離を ずらす（ぎざぎざを へらす）
    const c = a / 255;
    fIn[i] = a >= 250 ? INF : a <= 5 ? 0 : Math.max(0, c - 0.5) ** 2;
    fOut[i] = a >= 250 ? 0 : a <= 5 ? INF : Math.max(0, 0.5 - c) ** 2;
  }
  const out = new Float32Array(N * 4);
  if (!any) {
    for (let i = 0; i < N; i++) out[i * 4] = 99;
    return { data: out, maxH: 0.5, edge };
  }
  const dIn = edt2d(fIn, n, false).d2;
  const dOut = edt2d(fOut, n, false).d2;
  let dist = new Float32Array(N);
  for (let i = 0; i < N; i++) dist[i] = (Math.sqrt(dOut[i]) - Math.sqrt(dIn[i])) * unit;
  dist = blurAll(blurAll(dist, n), n); // ますめの ぎざぎざを ならす
  const seed = new Float64Array(N);
  let some = false;
  for (let i = 0; i < N; i++) {
    inside[i] = dist[i] < 0 ? 1 : 0;
    if (inside[i]) some = true;
    seed[i] = inside[i] ? 0 : INF;
  }
  const near = some ? edt2d(seed, n, true).idx : null;

  // ふくらみ。ふちの 近くは ますめの がたがたが 出るので、少し 中の 傾きを 外まで のばす
  let u = new Float32Array(N);
  if (m.puff) {
    const raw = inflate(inside, n);
    let deep = false;
    for (let i = 0; i < N; i++) {
      seed[i] = -dist[i] >= unit * 2.5 ? 0 : INF;
      if (!seed[i]) deep = true;
    }
    const e = deep ? edt2d(seed, n, true) : null;
    for (let i = 0; i < N; i++) {
      u[i] = raw[i];
      if (e && seed[i] && e.d2[i] < 40) {
        const j = e.idx[i];
        u[i] = (raw[j] / -dist[j]) * -dist[i];
      } else if (!inside[i]) u[i] = -0.02;
    }
    u = blurAll(u, n);
  }
  let add = new Float32Array(N);
  if (raise && near) {
    for (let i = 0; i < N; i++) {
      // 外は、いちばん 近い ふちの 高さ（ふちを またいでも なめらかに つながる）
      const j = inside[i] ? i : near[i];
      add[i] = raise(((j % n) + 0.5) * unit - (n * unit) / 2, (((j / n) | 0) + 0.5) * unit - (n * unit) / 2, Math.max(0, -dist[i])) || 0;
    }
    add = blurAll(add, n);
  }
  let maxH = 0.5;
  for (let i = 0; i < N; i++) {
    out[i * 4] = dist[i];
    out[i * 4 + 1] = add[i];
    out[i * 4 + 2] = u[i];
    out[i * 4 + 3] = m.glossAt ? m.glossAt(((i % n) + 0.5) * unit - (n * unit) / 2, (((i / n) | 0) + 0.5) * unit - (n * unit) / 2) : 1;
    if (inside[i]) maxH = Math.max(maxH, heightAt(dist[i], add[i], u[i], m, edge));
  }
  return { data: out, maxH, edge };
}

const edgeOf = (m) => Math.max(0.05, Math.min(m.edge ?? 2, m.h * 0.8));
