// 玉が 転がって 見える ように する（見た目だけ。ルール・当たり・強さは 変えない）
// 進んだ きょりの ぶん、進む 向きへ 玉の 向き（3×3 の 回転）を 回して いく。
// 絵（specialArt.js の marble）が その 向きで 中の もようを かくので、すべるのでは なく 転がって 見える。
// 向きは 画面に 合わせた 軸で 持つ：x＝右、y＝下、z＝手前（見て いる 人の ほう）

/**
 * 転がる 玉の 絵（erasers.js の look.art の 名前）。ふやす ときは、絵の 関数で もようを drawRolled の 中に かく。
 * 当たり判定が 丸で、絵に 向きの ある もの（顔・バット など）が ついて いない 玉だけ
 * （タマゴン＝顔と ひび・ホームラン＝バットつき は 入れて いない）
 */
const ROLLERS = new Set(['marble', 'ball', 'petanque', 'snowball', 'boccia', 'takraw', 'frozenmikan']);
export const isRoller = (def) => ROLLERS.has(def.look.art);

/** 進む 向き (ux, uy) へ 角度 a だけ 転がす（上の 点が 進む 向きへ 動く） */
export function rollBy(R, ux, uy, a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  for (let j = 0; j < 3; j++) {
    const pd = R[j] * ux + R[3 + j] * uy;
    const pz = R[6 + j];
    const nd = pd * c + pz * s - pd;
    R[j] += nd * ux;
    R[3 + j] += nd * uy;
    R[6 + j] = pz * c - pd * s;
  }
  return R;
}

/** 机の 上で くるっと 回す（上から 見て。canvas の rotate と 同じ 向き） */
export function spinBy(R, a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  for (let j = 0; j < 3; j++) {
    const x = R[j];
    const y = R[3 + j];
    R[j] = x * c - y * s;
    R[3 + j] = x * s + y * c;
  }
  return R;
}

/** 少しずつ たまる 計算の ずれを 直す（たて 3本を 長さ 1・直角に もどす） */
function tidy(R) {
  const col = (j) => [R[j], R[3 + j], R[6 + j]];
  const unit = (v) => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const a = unit(col(0));
  let b = col(1);
  const k = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  b = unit([b[0] - a[0] * k, b[1] - a[1] * k, b[2] - a[2] * k]);
  const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  [a, b, c].forEach((v, j) => {
    R[j] = v[0];
    R[3 + j] = v[1];
    R[6 + j] = v[2];
  });
}

/** 止まって いる ときの 向き（えらぶ 画面・図鑑。中の もようが ななめに 見える） */
export const REST = spinBy(rollBy(rollBy([1, 0, 0, 0, 1, 0, 0, 0, 1], 0, 1, 0.55), 1, 0, 0.5), -0.42);

// ---------- 玉の 表面に もようを かく 道具（絵の 関数が 使う） ----------
// 表面の 点は「長さ 1 の 向き」で 持つ。R で 回して、z > 0（手前の 半分）だけ かく

/** 向き p を R で 回す。返り値 [x, y, z]（z > 0 が 手前） */
export const turn = (R, p) => [R[0] * p[0] + R[1] * p[1] + R[2] * p[2], R[3] * p[0] + R[4] * p[1] + R[5] * p[2], R[6] * p[0] + R[7] * p[1] + R[8] * p[2]];
/** 画面で 見た 向き p が、R で 回す 前は どの 向きだったか（止まって いる ときに ここに 見せたい、という 置き方に 使う） */
export const unturn = (R, p) => [R[0] * p[0] + R[3] * p[1] + R[6] * p[2], R[1] * p[0] + R[4] * p[1] + R[7] * p[2], R[2] * p[0] + R[5] * p[1] + R[8] * p[2]];
const unit = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** 輪（じく axis の まわり。s＝じくに そった 高さ −1〜1。0 なら 大きな 輪）の 点 */
export function ringPts(axis, s = 0, n = 40) {
  const a = unit(axis);
  const h = Math.abs(a[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0];
  const u = unit([a[1] * h[2] - a[2] * h[1], a[2] * h[0] - a[0] * h[2], a[0] * h[1] - a[1] * h[0]]);
  const v = [a[1] * u[2] - a[2] * u[1], a[2] * u[0] - a[0] * u[2], a[0] * u[1] - a[1] * u[0]];
  const w = Math.sqrt(Math.max(0, 1 - s * s));
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    const c = Math.cos(t) * w;
    const d = Math.sin(t) * w;
    out.push([a[0] * s + u[0] * c + v[0] * d, a[1] * s + u[1] * c + v[1] * d, a[2] * s + u[2] * c + v[2] * d]);
  }
  return out;
}

/** 玉 ぜんたいに 同じ くらいの 間かくで ちらばる 点 */
export function fibPts(n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const z = 1 - (2 * (i + 0.5)) / n;
    const w = Math.sqrt(1 - z * z);
    const t = i * 2.39996323;
    out.push([Math.cos(t) * w, Math.sin(t) * w, z]);
  }
  return out;
}

/**
 * 表面の 線を、見えて いる 手前の 半分だけ いまの パスに 足す（ふちで 切れる）。あとで stroke() する。
 * pts＝表面の 点の ならび、closed＝輪なら true
 */
export function sphPath(ctx, R, r, pts, closed = false) {
  const n = pts.length;
  const m = closed ? n + 1 : n;
  let prev = null;
  let pen = false;
  for (let i = 0; i < m; i++) {
    const q = turn(R, pts[i % n]);
    const front = q[2] > 0;
    if (prev && prev[2] > 0 !== front) {
      // ふちを またぐ：ふちの 上の 点で 切る
      const t = prev[2] / (prev[2] - q[2]);
      const x = prev[0] + (q[0] - prev[0]) * t;
      const y = prev[1] + (q[1] - prev[1]) * t;
      const l = Math.hypot(x, y) || 1;
      if (front) ctx.moveTo((x / l) * r, (y / l) * r);
      else ctx.lineTo((x / l) * r, (y / l) * r);
      pen = front;
    }
    if (front) {
      if (pen) ctx.lineTo(q[0] * r, q[1] * r);
      else ctx.moveTo(q[0] * r, q[1] * r);
      pen = true;
    }
    prev = q;
  }
}

/** 表面の 点（つぶ）を かく。ふちに 近い ほど つぶれて 見える。いまの fillStyle で ぬる */
export function sphDots(ctx, R, r, pts, size) {
  for (const p of pts) {
    const q = turn(R, p);
    if (q[2] < 0.06) continue;
    ctx.beginPath();
    ctx.ellipse(q[0] * r, q[1] * r, size * Math.max(0.3, q[2]), size, Math.atan2(q[1], q[0]), 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * 玉の もようを かく。draw(R)＝向き R での もよう。tv.roll が なければ 止まって いる 向き（REST）。
 * 速く 転がって いる 間は、回る とちゅうの すがたを うすく 重ねる（残像）
 */
export function drawRolled(ctx, tv, draw) {
  const roll = tv && tv.roll;
  const R = (roll && roll.R) || REST;
  if (roll && roll.fast) {
    const { ux, uy, a } = roll.fast;
    for (const k of [0.66, 0.33]) {
      ctx.globalAlpha *= 0.4;
      draw(rollBy(R.slice(), ux, uy, -a * k));
      ctx.globalAlpha /= 0.4;
    }
  }
  draw(R);
}

const FAST = 0.3; // 1コマで これより 大きく 回ったら（ラジアン）、とちゅうの 残像を かく
const JUMP = 140; // 1コマで これより 動いたら、転がったのでは なく 置き直された（入れ替え・もどる など）

/** 消しゴムごとに、転がった 向きを おぼえて おく */
export class RollTracker {
  constructor() {
    this.map = new Map();
  }

  /**
   * id＝消しゴムの 番号、x・y＝画面の 向きに 合わせた 位置（世界の 長さ）、angle＝体の 向き、radius＝玉の 半径
   * 返り値＝{ id, v, R, fast }。v は 向きが 変わる たびに ふえる（同じ なら 絵を かき直さなくて よい）
   * fast＝この コマで 大きく 転がった とき だけ { ux, uy, a }（絵が 回る とちゅうの 残像を かく）
   */
  step(id, x, y, angle, radius) {
    let o = this.map.get(id);
    if (!o) {
      o = { id, v: 0, n: 0, R: REST.slice(), fast: null, x, y, angle };
      this.map.set(id, o);
      return o;
    }
    const dx = x - o.x;
    const dy = y - o.y;
    const d = Math.hypot(dx, dy);
    const da = angle - o.angle;
    o.x = x;
    o.y = y;
    o.angle = angle;
    let moved = !!o.fast; // 残像を 消す ために、止まった 次の コマも 1回 かき直す
    o.fast = null;
    if (d > JUMP) {
      if (moved) o.v++;
      return o;
    }
    if (d > 0.02) {
      const a = d / Math.max(4, radius);
      rollBy(o.R, dx / d, dy / d, a);
      if (a > FAST) o.fast = { ux: dx / d, uy: dy / d, a };
      moved = true;
    }
    if (Math.abs(da) > 0.0005 && Math.abs(da) < 1.5) {
      spinBy(o.R, da);
      moved = true;
    }
    if (moved) {
      o.v++;
      if (++o.n % 40 === 0) tidy(o.R);
    }
    return o;
  }
}
