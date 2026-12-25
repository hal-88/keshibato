// 机の 天板より 下：天板の 厚み・引き出しの 箱・あし・とだな・床の かげ。
// 真上より 少し 手前から 見た 形で かく（下に ある ものほど まん中へ よって、手前へ ずれる）。
// deskArt.js の buildFinal から 1回だけ よばれる（毎コマは かかない）。見た目だけで ルールには 関係ない。
//
// 座標は「画面の 向き」：x＝画面の 右、y＝画面の 下、d＝天板の 上の 面から 下へ どれだけ
import { roundRectPath } from './drawEraser.js';
import { rgb, mixRgb, css, softShape, makeCanvas, mulberry } from './deskArt.js';

const WHITE = [255, 255, 255];
const BLACK = [0, 0, 0];
const FAR = 1350; // 大きいほど 下の ものが まん中へ よらない（あしが まっすぐ 見える）
const FRONT = 0.36; // 手前の ふちで、下へ 1 さがると 画面で どれだけ ずれるか

/** 机の 種類ごとの 下の 形。floor＝床までの 深さ・slab＝天板の 厚み（どちらも 天板から 下へ） */
const KINDS = {
  school: { slab: 34, base: 'box' }, // 学校の 机（箱と パイプの あし）
  steel: { slab: 44, base: 'shelf' }, // 給食台（角パイプと 下の たな）
  round: { slab: 40, base: 'legs', leg: 30, apron: 34 },
  library: { slab: 40, base: 'legs', leg: 36, apron: 46 },
  old: { slab: 58, base: 'legs', leg: 54, apron: 52 }, // 図工室（太い あし）
  lab: { slab: 40, base: 'cabinet', wood: '#b48a5c', kick: '#3a3026', handle: '#d8dde0' },
  kitchen: { slab: 42, base: 'cabinet', wood: '#e6e0d0', kick: '#565b5e', handle: '#aeb6bb' },
};
const KIND_OF = { kyushoku: 'steel', round: 'round', tosho: 'library', zuko: 'old', rika: 'lab', kateika: 'kitchen' };
const DEPTH = 215; // 天板から 床まで

/** 机 1つ分の 見え方。shape は 画面の 向きに なおした もの */
export function deskView(desk, shape, [ux, uy], light = [0.6, 0.8]) {
  const kind = KINDS[KIND_OF[desk.id] || 'school'];
  const K = Math.min(desk.look.scale || 1, 1.7);
  const round = shape.type === 'circle';
  const side = Math.abs(ux) > 0.5; // 画面が 90度 回って いる
  const w = round ? shape.radius * 2 : side ? shape.h : shape.w;
  const h = round ? w : side ? shape.w : shape.h;
  const far = Math.max(FAR, h * 1.3);
  const tilt = FRONT + h / 2 / far;
  const D = DEPTH * K;
  // 画面の 右＝(uy, -ux)、下＝(ux, uy)
  return {
    kind,
    K,
    D,
    w,
    h,
    round,
    side,
    far,
    tilt,
    T: kind.slab * K,
    down: [ux, uy],
    light: [light[0] * uy - light[1] * ux, light[0] * ux + light[1] * uy], // 光が すすむ 向き
    P: (x, y, d) => [x * (1 - d / far), y * (1 - d / far) + tilt * d],
    s: (d) => 1 - d / far,
  };
}

/** この 向きの ctx に する（中心が 0,0 の 世界の 座標 → 画面の 向き） */
export function toView(ctx, V) {
  const [ux, uy] = V.down;
  ctx.transform(uy, -ux, ux, uy, 0, 0);
}

// ---------- 道具 ----------
const lerp = (a, b, t) => a + (b - a) * t;
/** 四角形を ぬる（点 4つ） */
function quad(ctx, a, b, c, d, fill) {
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.lineTo(c[0], c[1]);
  ctx.lineTo(d[0], d[1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}
function grad(ctx, x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [t, c] of stops) g.addColorStop(t, c);
  return g;
}
/** 面の 明るさ。(nx, ny)＝面の 向き。光に むいて いれば 明るい */
const faceLight = (V, nx, ny) => -(nx * V.light[0] + ny * V.light[1]);
/** 明るさ k（-1〜1）で 色を 動かす */
const tone = (c, k) => (k >= 0 ? mixRgb(c, WHITE, k) : mixRgb(c, BLACK, -k));

/** 角材（箱）の 見える 面を かく：手前の 面と、まん中がわの 横の 面 */
function prism(ctx, V, x0, x1, y0, y1, d0, d1, col) {
  const { P } = V;
  const cx = (x0 + x1) / 2;
  const right = cx < 0; // 左に ある ものは 右の 面が 見える
  const sx = right ? x1 : x0;
  if (Math.abs(cx) > 1) {
    const k = faceLight(V, right ? 1 : -1, 0) * 0.34 - 0.12;
    const a = P(sx, y0, d0);
    const b = P(sx, y1, d0);
    const c = P(sx, y1, d1);
    const e = P(sx, y0, d1);
    quad(ctx, a, b, c, e, grad(ctx, b[0], b[1], c[0], c[1], [[0, css(tone(col, k - 0.22))], [0.4, css(tone(col, k))], [1, css(tone(col, k - 0.1))]]));
  }
  const k = faceLight(V, 0, 1) * 0.2;
  const a = P(x0, y1, d0);
  const b = P(x1, y1, d0);
  const c = P(x1, y1, d1);
  const e = P(x0, y1, d1);
  quad(ctx, a, b, c, e, grad(ctx, a[0], a[1], e[0], e[1], [[0, css(tone(col, k - 0.3))], [0.35, css(tone(col, k))], [1, css(tone(col, k - 0.08))]]));
}

/** パイプ：(a)→(b) へ、太さ wa→wb。まるみの 明暗を 横むきに つける */
function pipe(ctx, a, b, wa, wb, col, lx = -1) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const L = Math.hypot(dx, dy) || 1;
  const nx = -dy / L;
  const ny = dx / L;
  const s = nx * lx >= 0 ? 1 : -1; // 明るい がわ
  const mx = (a[0] + b[0]) / 2;
  const my = (a[1] + b[1]) / 2;
  const w = Math.max(wa, wb) / 2;
  const g = grad(ctx, mx + nx * w * s, my + ny * w * s, mx - nx * w * s, my - ny * w * s, [
    [0, css(tone(col, -0.18))],
    [0.22, css(tone(col, 0.5))],
    [0.4, css(tone(col, 0.12))],
    [0.72, css(tone(col, -0.34))],
    [0.92, css(tone(col, -0.5))],
    [1, css(tone(col, -0.36))],
  ]);
  quad(ctx, [a[0] + (nx * wa) / 2, a[1] + (ny * wa) / 2], [b[0] + (nx * wb) / 2, b[1] + (ny * wb) / 2], [b[0] - (nx * wb) / 2, b[1] - (ny * wb) / 2], [a[0] - (nx * wa) / 2, a[1] - (ny * wa) / 2], g);
}

/** 天板の 形（深さ d での）。cx, w＝1まいの まん中と 幅（班の机は 2まい） */
function slabPath(ctx, V, d, grow, part) {
  const { P, s } = V;
  const k = s(d);
  const c = P(part.cx, 0, d);
  ctx.beginPath();
  if (V.round) ctx.arc(c[0], c[1], Math.max(0.1, (part.w / 2 + grow) * k), 0, Math.PI * 2);
  else {
    const w = (part.w + grow * 2) * k;
    const h = (V.h + grow * 2) * k;
    roundRectPath(ctx, c[0] - w / 2, c[1] - h / 2, w, h, Math.max(0, Math.min(10, part.w / 2, V.h / 2) + grow) * k);
  }
}

// ---------- 床の かげ ----------
/** 机が 床に 落とす かげ（別の あらい 絵に する。ぼけて いるので あらくて よい）。{ canvas, x, y, w, h } は 世界の 座標 */
export function buildDeskShadow(desk, V, extra) {
  const { D, P, light, K } = V;
  const reach = Math.hypot(V.w, V.h) / 2 + 330 * K;
  const res = Math.min(0.6, 900 / (reach * 2));
  const c = makeCanvas(reach * 2 * res, reach * 2 * res);
  const ctx = c.getContext('2d');
  ctx.scale(res, res);
  ctx.translate(reach, reach);
  extra?.(ctx, res);
  // かげは「ずらした かげだけ」を 落とす しくみなので、ctx は 回さずに 形だけ 画面の 向きに する
  const shade = (path, dx, dy, blur, a) =>
    softShape(ctx, res, () => {
      ctx.save();
      toView(ctx, V);
      path();
      ctx.restore();
    }, dx, dy, blur, `rgba(16,8,0,${a})`);
  const dark = desk.dark ? 1.35 : 1;
  const parts = slabParts(desk, V);
  const top = () => slabPath(ctx, V, D, 0, { cx: 0, w: V.w });
  const n = [light[0], light[1]];
  // softShape の ずらしは 画面の ピクセルで きくので、世界の 向きに なおす
  const world = (x, y) => [x * V.down[1] + y * V.down[0], -x * V.down[0] + y * V.down[1]];
  const S = [n[0] * 176 * K, n[1] * 150 * K];
  const [ox, oy] = world(S[0], S[1]);
  // まわりの 光が さえぎられた かげ（机の 真下）
  shade(top, 0, 0, 62 * K, 0.42 * dark);
  // まどからの 光の かげ（右の 手前へ のびる）
  shade(top, ox, oy, 20 * K, 0.36 * dark);
  // あしの かげ：足もとから 天板の かげの 角へ のびる
  if (V.kind.base === 'cabinet') {
    const [x0, x1] = [-V.w / 2 + 16 * K, V.w / 2 - 16 * K];
    const y1 = V.h / 2 - 16 * K;
    const foot = () => {
      const a = P(x0, y1, D);
      const b = P(x1, y1, D);
      ctx.beginPath();
      ctx.rect(a[0], a[1] - 60, b[0] - a[0], 60);
    };
    shade(foot, 0, 0, 22 * K, 0.6 * dark);
  } else {
    for (const [x, y, w] of legSpots(desk, V, parts)) {
      const f = P(x, y, D);
      const path = () => {
        ctx.beginPath();
        ctx.moveTo(f[0] - w * 0.4, f[1]);
        ctx.lineTo(f[0] + w * 0.4, f[1] - w * 0.3);
        ctx.lineTo(f[0] + S[0] + w * 0.4, f[1] + S[1] - w * 0.3);
        ctx.lineTo(f[0] + S[0] - w * 0.4, f[1] + S[1]);
        ctx.closePath();
      };
      shade(path, 0, 0, 7 * K, 0.42 * dark);
      shade(() => (ctx.beginPath(), ctx.ellipse(f[0], f[1], w * 0.9, w * 0.55, 0, 0, Math.PI * 2)), 0, 0, 8 * K, 0.6 * dark);
    }
  }
  return { canvas: c, x: -reach, y: -reach, w: reach * 2, h: reach * 2 };
}

/** 天板の まい数（班の机は 手前に 2台 見える） */
function slabParts(desk, V) {
  if (desk.id !== 'han' || V.w < 60) return [{ cx: 0, w: V.w }];
  const g = 14;
  const w = (V.w - g) / 2;
  return [{ cx: -(w + g) / 2, w }, { cx: (w + g) / 2, w }];
}

/** 見える（手前の）あしの 場所 [x, y, 太さ] */
function legSpots(desk, V, parts) {
  const { kind, K } = V;
  if (V.round) {
    const r = V.w / 2 - 34 * K;
    return [-1, 1].map((s) => [s * r * 0.6, r * 0.8, kind.leg * K]);
  }
  const t = (kind.leg || 17) * K;
  const inset = kind.base === 'legs' ? t / 2 + 12 * K : 24 * K;
  const out = [];
  for (const p of parts) for (const s of [-1, 1]) out.push([p.cx + s * (p.w / 2 - inset), V.h / 2 - inset, t]);
  return out;
}

// ---------- 学校の 机：箱（教科書を 入れる ところ） ----------
const BOOKS = ['#4f86c6', '#e08a3c', '#5aa469', '#d95d5d', '#e3c04b', '#8a6bb8'];
function drawBox(ctx, V, part, seed) {
  const { P, K, T } = V;
  const rand = mulberry(seed);
  const x0 = part.cx - part.w / 2 + 44 * K;
  const x1 = part.cx + part.w / 2 - 44 * K;
  if (x1 - x0 < 60) return;
  const y1 = V.h / 2 - 12 * K;
  const d0 = T - 4;
  const d1 = T + 92 * K;
  const metal = [168, 178, 182];
  prism(ctx, V, x0, x1, -V.h / 2 + 40, y1, d0, d1, metal);
  const F = (u, v) => P(lerp(x0, x1, u), y1, lerp(d0, d1, v)); // 手前の 面の 上の 点（0〜1）
  const px = 1 / (x1 - x0);
  if (V.side) {
    // 横から 見た ところ：板の 折りすじと、手さげを かける フック
    const [a, b] = [F(0.06, 0.8), F(0.94, 0.8)];
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1 * K;
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
    const h = F(0.5, 0.42);
    ctx.lineCap = 'round';
    for (const [c, w, dy] of [['rgba(20,15,10,0.35)', 5, 2.4], ['#7f898f', 4.6, 0], ['#dfe5e8', 1.6, -0.9]]) {
      ctx.strokeStyle = c;
      ctx.lineWidth = w * K;
      ctx.beginPath();
      ctx.moveTo(h[0] - 9 * K, h[1] + dy);
      ctx.lineTo(h[0] - 9 * K, h[1] + 9 * K + dy);
      ctx.quadraticCurveTo(h[0], h[1] + 15 * K + dy, h[0] + 9 * K, h[1] + 9 * K + dy);
      ctx.stroke();
    }
    return;
  }
  // 口（中は 暗い）
  const m = 7 * K * px;
  const [a, b, c, e] = [F(m, 0.02), F(1 - m, 0.02), F(1 - m, 0.88), F(m, 0.88)];
  quad(ctx, a, b, c, e, grad(ctx, a[0], a[1], e[0], e[1], [[0, '#120e0a'], [0.6, '#2a231c'], [1, '#463c31']]));
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(...a);
  ctx.lineTo(...b);
  ctx.lineTo(...c);
  ctx.lineTo(...e);
  ctx.closePath();
  ctx.clip();
  // 中に 重ねた 教科書・ノートと、ふでばこ
  let u = 0.05 + rand() * 0.03;
  const stack = (u0, wide, n) => {
    let v = 0.88;
    for (let i = 0; i < n; i++) {
      const t = 0.12 + rand() * 0.07;
      const o = (rand() - 0.5) * 0.02;
      const col = rgb(BOOKS[Math.floor(rand() * BOOKS.length)]);
      const [p, q, r, s] = [F(u0 + o, v - t), F(u0 + wide + o, v - t), F(u0 + wide + o, v), F(u0 + o, v)];
      quad(ctx, p, q, r, s, css(tone(col, -0.12)));
      // 紙の ところ（表紙に はさまれて 白い）
      const [p2, q2, r2, s2] = [F(u0 + o + 0.004, v - t * 0.76), F(u0 + wide + o, v - t * 0.76), F(u0 + wide + o, v - t * 0.24), F(u0 + o + 0.004, v - t * 0.24)];
      quad(ctx, p2, q2, r2, s2, '#cfc8b8');
      v -= t;
    }
  };
  stack(u, 0.32, 3);
  u += 0.38;
  stack(u, 0.26, 2);
  const [p, r] = [F(0.79, 0.52), F(0.94, 0.88)];
  const pc = rgb(BOOKS[Math.floor(rand() * BOOKS.length)]);
  ctx.beginPath();
  roundRectPath(ctx, p[0], p[1], r[0] - p[0], r[1] - p[1], 4 * K);
  ctx.fillStyle = grad(ctx, p[0], p[1], p[0], r[1], [[0, css(tone(pc, 0.25))], [0.35, css(pc)], [1, css(tone(pc, -0.45))]]);
  ctx.fill();
  // 天板の かげが 口の 上に かかる
  quad(ctx, a, b, F(1 - m, 0.55), F(m, 0.55), grad(ctx, a[0], a[1], a[0], F(m, 0.55)[1], [[0, 'rgba(0,0,0,0.75)'], [1, 'rgba(0,0,0,0)']]));
  ctx.restore();
  // 口の 下の ふち（折りまげた 鉄板の てり）
  const [l0, l1] = [F(0.01, 0.9), F(0.99, 0.9)];
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 1 * K;
  ctx.beginPath();
  ctx.moveTo(l0[0], l0[1]);
  ctx.lineTo(l1[0], l1[1]);
  ctx.stroke();
}

function drawPipeLegs(ctx, V, spots) {
  const { P, K, T, D, s } = V;
  const metal = [176, 184, 186];
  for (const [x, y, w] of spots) {
    // 床の 上の 横パイプ（おくへ のびる）→ 先の ゴム → たての あし
    const foot = P(x, y, D - 8 * K);
    const back = P(x, -V.h / 2, D - 8 * K);
    const nose = P(x, y + 22 * K, D - 8 * K);
    pipe(ctx, back, nose, w * s(D), w * s(D), tone(metal, -0.22));
    ctx.beginPath();
    ctx.ellipse(nose[0], nose[1] + 1.5 * K, w * s(D) * 0.62, w * s(D) * 0.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = grad(ctx, nose[0] - w * 0.5, nose[1] - w * 0.4, nose[0] + w * 0.5, nose[1] + w * 0.4, [[0, '#6a6f72'], [0.45, '#3b3f42'], [1, '#17191b']]);
    ctx.fill();
    pipe(ctx, P(x, y, T), foot, w * s(T), w * s(D), metal);
    ctx.beginPath();
    ctx.ellipse(foot[0], foot[1], w * s(D) * 0.5, w * s(D) * 0.36, 0, 0, Math.PI);
    ctx.fillStyle = css(tone(metal, -0.42));
    ctx.fill();
  }
}

/** 給食台：角パイプの あし・下の たな・キャスター */
function drawShelf(ctx, V, spots, col) {
  const { P, K, T, D, s } = V;
  const hx = V.w / 2 - 24 * K;
  const hy = V.h / 2 - 24 * K;
  const ds = D * 0.66;
  const f = (a, b) => [P(-hx, b, a), P(hx, b, a)];
  const [a, b] = f(ds, -hy);
  const [e, c] = f(ds, hy);
  const g = grad(ctx, e[0], 0, c[0], 0, [[0, '#aab3b9'], [0.3, '#c9d1d6'], [0.55, '#9aa4aa'], [1, '#7c868d']]);
  quad(ctx, a, b, c, e, g);
  quad(ctx, a, b, c, e, grad(ctx, 0, e[1] - 60 * K, 0, e[1], [[0, 'rgba(10,14,18,0.62)'], [1, 'rgba(10,14,18,0.12)']]));
  prism(ctx, V, -hx, hx, -hy, hy, ds, ds + 16 * K, col);
  for (const [x, y] of spots) {
    const t = 11 * K;
    // キャスター
    const w = P(x, y, D - 6 * K);
    ctx.beginPath();
    ctx.ellipse(w[0], w[1], 9 * K * s(D), 10 * K * s(D), 0, 0, Math.PI * 2);
    ctx.fillStyle = grad(ctx, w[0] - 8 * K, w[1] - 8 * K, w[0] + 8 * K, w[1] + 8 * K, [[0, '#7b8287'], [0.5, '#3c4145'], [1, '#14171a']]);
    ctx.fill();
    prism(ctx, V, x - t, x + t, y - t, y + t, T, D - 22 * K, col);
  }
}

/** 木の あしと、天板の 下の 横板（まく板） */
function drawWoodLegs(ctx, V, spots, wood) {
  const { P, K, T, D, kind } = V;
  const d1 = T + kind.apron * K;
  if (V.round) {
    // 丸い 机：横板も 丸く まわって いる
    const r = V.w / 2 - 26 * K;
    for (let d = d1; d >= T - 2; d -= 1.5) {
      const c = P(0, 0, d);
      ctx.beginPath();
      ctx.arc(c[0], c[1], r * V.s(d), 0, Math.PI * 2);
      const k = -0.34 + 0.16 * ((d - T) / (d1 - T));
      ctx.fillStyle = grad(ctx, -r, 0, r, 0, [[0, css(tone(wood, k + 0.12))], [0.45, css(tone(wood, k))], [1, css(tone(wood, k - 0.2))]]);
      ctx.fill();
    }
  } else {
    const [x0, x1] = [spots[0][0], spots[spots.length - 1][0]];
    const y1 = V.h / 2 - 22 * K;
    prism(ctx, V, x0, x1, -y1, y1, T - 4, d1, tone(wood, -0.12));
  }
  for (const [x, y, w] of spots) {
    const t = w / 2;
    prism(ctx, V, x - t, x + t, y - t, y + t, T - 2, D, wood);
    // 木目の すじ（手前の 面）
    ctx.strokeStyle = css(tone(wood, -0.45), 0.35);
    ctx.lineWidth = 0.8 * K;
    for (const u of [-0.55, -0.1, 0.42]) {
      const a = P(x + t * u, y + t, T);
      const b = P(x + t * (u + 0.12), y + t, D);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
    }
  }
}

/** 理科室・家庭科室：とだな（とびらと 取っ手・下の けこみ） */
function drawCabinet(ctx, V) {
  const { P, K, T, D, kind } = V;
  const col = rgb(kind.wood);
  const x0 = -V.w / 2 + 16 * K;
  const x1 = V.w / 2 - 16 * K;
  if (x1 - x0 < 40) return;
  const y1 = V.h / 2 - 16 * K;
  const dk = D - 34 * K;
  // けこみ（つま先が 入る くぼみ）
  prism(ctx, V, x0 + 18 * K, x1 - 18 * K, -y1, y1 - 16 * K, dk - 4, D, rgb(kind.kick));
  quad(ctx, P(x0, y1, T), P(x1, y1, T), P(x1, y1, dk), P(x0, y1, dk), css(tone(col, -0.3)));
  const n = Math.max(1, Math.round((x1 - x0) / 165));
  const gap = 3 * K;
  for (let i = 0; i < n; i++) {
    const a0 = lerp(x0, x1, i / n) + gap;
    const a1 = lerp(x0, x1, (i + 1) / n) - gap;
    // 上に 引き出し・下に とびら
    for (const [d0, d1, drawer] of [[T + 6, T + (dk - T) * 0.34, true], [T + (dk - T) * 0.34 + 5, dk - 5, false]]) {
      const [a, b, c, e] = [P(a0, y1, d0), P(a1, y1, d0), P(a1, y1, d1), P(a0, y1, d1)];
      const k = -0.05 + (drawer ? 0 : 0.03) - 0.05 * (i / Math.max(1, n - 1));
      quad(ctx, a, b, c, e, grad(ctx, a[0], a[1], a[0], e[1], [[0, css(tone(col, k + 0.05))], [1, css(tone(col, k - 0.1))]]));
      // 面の ふち：上は 光る・下と 右は かげ
      ctx.lineWidth = 0.9 * K;
      ctx.strokeStyle = 'rgba(255,255,255,0.4)';
      ctx.beginPath();
      ctx.moveTo(e[0], e[1]);
      ctx.lineTo(a[0], a[1] + 0.4);
      ctx.lineTo(b[0], b[1] + 0.4);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(30,18,6,0.4)';
      ctx.beginPath();
      ctx.moveTo(b[0], b[1]);
      ctx.lineTo(c[0], c[1]);
      ctx.lineTo(e[0], e[1]);
      ctx.stroke();
      // 取っ手
      const hd = drawer ? (d0 + d1) / 2 : d0 + 14 * K;
      const hx = drawer ? (a0 + a1) / 2 : i % 2 ? a0 + 26 * K : a1 - 26 * K;
      const h0 = P(hx - 17 * K, y1, hd);
      const h1 = P(hx + 17 * K, y1, hd);
      ctx.lineCap = 'round';
      for (const [cc, w, dy] of [['rgba(20,10,0,0.16)', 7, 2.6], ['rgba(20,10,0,0.26)', 4.6, 2], [css(tone(rgb(kind.handle), -0.45)), 3.8, 0.5], [kind.handle, 2.6, 0], ['#ffffff', 0.9, -0.7]]) {
        ctx.strokeStyle = cc;
        ctx.lineWidth = w * K;
        ctx.beginPath();
        ctx.moveTo(h0[0], h0[1] + dy * K);
        ctx.lineTo(h1[0], h1[1] + dy * K);
        ctx.stroke();
      }
    }
  }
  // 天板の 出っぱりの かげ
  const [s0, s1, s2, s3] = [P(x0, y1, T), P(x1, y1, T), P(x1, y1, T + 60 * K), P(x0, y1, T + 60 * K)];
  quad(ctx, s0, s1, s2, s3, grad(ctx, 0, s0[1], 0, s2[1], [[0, 'rgba(10,5,0,0.62)'], [0.45, 'rgba(10,5,0,0.28)'], [1, 'rgba(10,5,0,0)']]));
}

/** 天板の 厚み（下から 上へ うすく 重ねる。角の 丸みに そって 明るさが かわる） */
function drawSlab(ctx, V, parts, L, res) {
  const { T, K } = V;
  const edge = rgb(L.edge);
  const steel = L.style === 'steel';
  const lit = [faceLight(V, -1, 0), faceLight(V, 1, 0)];
  const n = Math.max(8, Math.ceil(T * (FRONT + 0.1) * res * 0.8));
  for (const part of parts) {
    const x0 = part.cx - part.w / 2;
    const x1 = part.cx + part.w / 2;
    for (let i = 0; i <= n; i++) {
      const t = 1 - i / n; // 1＝いちばん 下
      const d = T * t;
      // 上の 角と 下の 角は まるい
      const grow = -1.6 * K * Math.pow(Math.max(0, (t - 0.8) / 0.2), 2);
      let k;
      if (steel) {
        // ステンレス：折りまげた 面に まわりが うつる（明るい 帯と 暗い 帯）
        k = t < 0.16 ? 0.62 - t * 1.4 : t < 0.5 ? 0.42 - (t - 0.16) * 1.1 : t < 0.62 ? -0.18 : -0.05 - (t - 0.62) * 0.9;
      } else {
        k = t < 0.14 ? 0.3 - t * 1.4 : 0.1 - (t - 0.14) * 0.36;
        if (t > 0.86) k -= (t - 0.86) * 1.5;
      }
      slabPath(ctx, V, d, grow, part);
      ctx.fillStyle = grad(ctx, x0, 0, x1, 0, [
        [0, css(tone(edge, k + lit[0] * 0.2))],
        [Math.min(0.2, (16 * K) / part.w), css(tone(edge, k))],
        [0.55, css(tone(edge, k - 0.03))],
        [1 - Math.min(0.2, (16 * K) / part.w), css(tone(edge, k - 0.1))],
        [1, css(tone(edge, k - 0.1 + lit[1] * 0.2))],
      ]);
      ctx.fill();
    }
  }
}

/** 木の 切り口（むくの 板・合板）の すじ */
function slabGrain(ctx, V, parts, L, seed) {
  const { P, T, K } = V;
  if (V.round || !['old', 'wood'].includes(L.style)) return;
  const old = L.style === 'old';
  const rand = mulberry(seed);
  const dark = css(tone(rgb(L.edge), -0.55));
  ctx.save();
  ctx.strokeStyle = dark;
  for (const part of parts) {
    const y = V.h / 2;
    const n = Math.round(part.w / (old ? 7 : 16));
    for (let i = 0; i < n; i++) {
      const x = part.cx + (rand() - 0.5) * (part.w - 30);
      const len = (old ? 20 : 12) + rand() * 60;
      const d = T * (0.14 + rand() * 0.72);
      const a = P(Math.max(part.cx - part.w / 2 + 8, x - len / 2), y, d);
      const b = P(Math.min(part.cx + part.w / 2 - 8, x + len / 2), y, d + (rand() - 0.5) * 3);
      ctx.globalAlpha = (old ? 0.2 : 0.1) + rand() * 0.16;
      ctx.lineWidth = (0.5 + rand() * 0.6) * K;
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** 天板より 下を ぜんぶ かく（ctx は 中心が 0,0 の 世界の 座標） */
export function drawDeskBase(ctx, desk, V, res, seed) {
  const L = desk.look;
  const parts = slabParts(desk, V);
  const spots = legSpots(desk, V, parts);
  ctx.save();
  toView(ctx, V);
  const base = V.kind.base;
  if (Math.min(V.w, V.h) > 90) {
    if (base === 'box') {
      drawPipeLegs(ctx, V, spots);
      parts.forEach((p, i) => drawBox(ctx, V, p, seed + i * 71));
    } else if (base === 'shelf') drawShelf(ctx, V, spots, [172, 181, 187]);
    else if (base === 'legs') drawWoodLegs(ctx, V, spots, mixRgb(rgb(L.edge), rgb(L.top), 0.3));
    else if (base === 'cabinet') drawCabinet(ctx, V);
  }
  if (desk.dark) {
    // 夜の 教室：下の ものも 暗い
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = 'rgba(10,14,40,0.66)';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.restore();
  }
  drawSlab(ctx, V, parts, L, res);
  slabGrain(ctx, V, parts, L, seed + 9);
  ctx.restore();
}
