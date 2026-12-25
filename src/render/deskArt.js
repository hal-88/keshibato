// 机と 床を「本物らしく」かく。
// 木目・ステンレスの すじ などは 1点ずつ 計算するので 重い → 対戦の はじめに 1回だけ 別の キャンバスに かいて、あとは はりつける だけ。
// ルールには 手を 出さない（見た目だけ）。
import { roundRectPath } from './drawEraser.js';
import { findDesk } from '../config/desks.js';
import { deskView, drawDeskBase, buildDeskShadow } from './deskBase.js';

const PAD = 96; // 机の まわりに とる 余白（あしの ぶん）。世界の 長さ（大きい 机は もっと）
const CORNER = 10; // 角の 丸み（CanvasRenderer の _addDeskPath と 同じ）
const HAN_GAP = 14; // 班の机の すき間（desks.js の gap と 同じ）

// 教室の机（きず・えんぴつの あと・横の フックを かく）
const CLASS_DESKS = new Set(['study', 'wax', 'night', 'kyushokuTime', 'giant']);

const WHITE = [255, 255, 255];
const BLACK = [0, 0, 0];

// ---------- 小さな 道具 ----------
export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** 種つきの 乱数（毎回 同じ もようになる） */
export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** なめらかな でたらめ（0〜1）。x・y が 近いと 近い 値に なる */
export function makeNoise(seed) {
  const t = new Float32Array(65536);
  const r = mulberry(seed);
  for (let i = 0; i < 65536; i++) t[i] = r();
  return (x, y) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const x0 = xi & 255;
    const x1 = (xi + 1) & 255;
    const y0 = (yi & 255) << 8;
    const y1 = ((yi + 1) & 255) << 8;
    const a = t[x0 + y0];
    const b = t[x1 + y0];
    const c = t[x0 + y1];
    const d = t[x1 + y1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

export function rgb(hex) {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
export function mixRgb(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
export function css(c, alpha = 1) {
  return `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${alpha})`;
}

function shapeSize(shape) {
  return shape.type === 'circle' ? { w: shape.radius * 2, h: shape.radius * 2 } : { w: shape.w, h: shape.h };
}

/** 机の 形の パス（中心が 0,0）。grow で 外へ 広げる（マイナスで 内へ） */
function deskPath(ctx, shape, ox = 0, oy = 0, grow = 0) {
  ctx.beginPath();
  if (shape.type === 'circle') {
    ctx.arc(ox, oy, Math.max(0.1, shape.radius + grow), 0, Math.PI * 2);
  } else {
    const r = Math.max(0, Math.min(CORNER, shape.w / 2, shape.h / 2) + grow);
    roundRectPath(ctx, -shape.w / 2 + ox - grow, -shape.h / 2 + oy - grow, shape.w + grow * 2, shape.h + grow * 2, r);
  }
}

/**
 * 四角い 場所を 1点ずつ ぬる。shade(x, y, data, i) が 色を 書きこむ（x・y は 四角の 左上からの 世界の 長さ）。
 * lowRes＝世界の 1 が 何px か（あらめに かいて、なめらかに 引きのばす）
 */
export function paintRect(ctx, x, y, w, h, lowRes, shade) {
  const c = makeCanvas(w * lowRes, h * lowRes);
  const cx = c.getContext('2d');
  const img = cx.createImageData(c.width, c.height);
  const d = img.data;
  let i = 0;
  for (let py = 0; py < c.height; py++) {
    const wy = py / lowRes;
    for (let px = 0; px < c.width; px++) {
      shade(px / lowRes, wy, d, i);
      i += 4;
    }
  }
  cx.putImageData(img, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(c, x, y, w, h);
  ctx.restore();
}

/** ぼかした 形（かげ・光）だけを かく。形そのものは 画面の 外に かいて、かげだけ 中に 落とす */
export function softShape(ctx, res, path, dx, dy, blur, color) {
  const OFF = 30000;
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = blur * res;
  ctx.shadowOffsetX = OFF + dx * res;
  ctx.shadowOffsetY = dy * res;
  ctx.translate(-OFF / res, 0);
  ctx.fillStyle = '#000';
  path();
  ctx.fill();
  ctx.restore();
}
export function dropShadow(ctx, res, path, dx, dy, blur, alpha) {
  softShape(ctx, res, path, dx, dy, blur, `rgba(0,0,0,${alpha})`);
}

// ---------- 木目 ----------
// 木の こさ（0＝明るい 〜 1＝こい）。x が 木目の 向き。
// 年輪の 線（ゆっくり こくなって すとんと 明るく もどる）＋ 細い すじ ＋ 大きな むら
export function woodTone(n, x, y, o) {
  const warp = n(x * 0.0026 + 11.3, y * 0.01 + 3.7);
  const g = y / o.ring + warp * o.warp + n(x * 0.011, y * 0.06 + 40) * 0.3;
  let r = g - Math.floor(g);
  r = r < 0.8 ? r / 0.8 : (1 - r) / 0.2;
  r = r ** o.sharp;
  const fiber = n(x * 0.005 + 70, y * 1.1) * 0.55 + n(x * 0.028 + 9, y * 2.7 + 5) * 0.45;
  const blot = n(x * 0.0045 + 200, y * 0.007 + 100);
  return o.wRing * r + o.wFiber * fiber + o.wBlot * blot;
}

/** こさ（0〜1）を 3色（明るい・ふつう・こい）の 色に する */
export function toneColor(t, col, out, i, gain = 0) {
  let u = (t - 0.15) / 0.7;
  u = u < 0 ? 0 : u > 1 ? 1 : u;
  const a = u < 0.5 ? col[0] : col[1];
  const b = u < 0.5 ? col[1] : col[2];
  const f = u < 0.5 ? u * 2 : (u - 0.5) * 2;
  const k = 1 + gain;
  out[i] = (a[0] + (b[0] - a[0]) * f) * k;
  out[i + 1] = (a[1] + (b[1] - a[1]) * f) * k;
  out[i + 2] = (a[2] + (b[2] - a[2]) * f) * k;
  out[i + 3] = 255;
}

export const DESK_WOOD = { ring: 26, warp: 2.4, sharp: 6, wRing: 0.24, wFiber: 0.5, wBlot: 0.26 }; // メラミンの 天板（木目は ひかえめ）
const OLD_WOOD = { ring: 20, warp: 3.4, sharp: 3, wRing: 0.34, wFiber: 0.42, wBlot: 0.24 }; // 図工室の 古い 板（木目が こい）
const FLOOR_WOOD = { ring: 15, warp: 3.2, sharp: 3, wRing: 0.3, wFiber: 0.46, wBlot: 0.24 }; // 床の 板

/** 木の 導管（細くて 短い こい 線）。これが あると 印刷でない 木に 見える。中心が 0,0 */
export function drawPores(ctx, w, h, rand, color, per = 70, scale = 1) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  const n = Math.round((w * h) / per / (scale * scale));
  for (let i = 0; i < n; i++) {
    const x = (rand() - 0.5) * w;
    const y = (rand() - 0.5) * h;
    const len = (3 + rand() * 10) * scale;
    ctx.globalAlpha = 0.07 + rand() * 0.15;
    ctx.lineWidth = (0.4 + rand() * 0.5) * scale;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + (rand() - 0.5) * 0.6);
    ctx.stroke();
  }
  ctx.restore();
}

/** 四角い 場所を 木目で ぬる（S は buildSurface の 道具ばこ） */
function woodRect(S, x, y, w, h, seed, gain = 0, o = DESK_WOOD, cols = null) {
  const { ctx, res, L, K } = S;
  const top = rgb(L.top);
  const grain = rgb(L.grain);
  const col = cols || [mixRgb(top, WHITE, 0.12), top, mixRgb(grain, BLACK, 0.1)];
  const n = makeNoise(seed);
  const lowRes = Math.min(res, 1.4 / K, Math.sqrt(700000 / (w * h)));
  paintRect(ctx, x, y, w, h, lowRes, (px, py, d, i) => toneColor(woodTone(n, px / K, py / K, o), col, d, i, gain));
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.translate(x + w / 2, y + h / 2);
  drawPores(ctx, w, h, mulberry(seed ^ 0x9e37), css(mixRgb(grain, BLACK, 0.4)), 70, K);
  ctx.restore();
}

/** 使いこんだ 机の あと：細い ひっかききず と、えんぴつの うすい 線。中心が 0,0 */
function drawWear(ctx, w, h, rand, K = 1) {
  ctx.save();
  ctx.lineCap = 'round';
  const nScratch = Math.round(16 * Math.min(4, (w * h) / 268800 / (K * K)) + 4);
  for (let i = 0; i < nScratch; i++) {
    const x = (rand() - 0.5) * w * 0.92;
    const y = (rand() - 0.5) * h * 0.9;
    const a = (rand() - 0.5) * 1.3 + (rand() < 0.5 ? 0 : Math.PI / 2);
    const len = (12 + rand() * 55) * K;
    const dx = Math.cos(a) * len;
    const dy = Math.sin(a) * len;
    const al = 0.1 + rand() * 0.14;
    ctx.globalAlpha = al;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 0.7 * K;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + dx, y + dy);
    ctx.stroke();
    ctx.globalAlpha = al * 0.7;
    ctx.strokeStyle = '#3a2410';
    ctx.lineWidth = 0.5 * K;
    ctx.beginPath();
    ctx.moveTo(x + 0.5 * K, y + 0.8 * K);
    ctx.lineTo(x + dx + 0.5 * K, y + dy + 0.8 * K);
    ctx.stroke();
  }
  // えんぴつの あと（けしのこし）
  ctx.strokeStyle = '#4a4a50';
  for (let i = 0; i < 5; i++) {
    let x = (rand() - 0.5) * w * 0.8;
    let y = (rand() - 0.5) * h * 0.8;
    ctx.globalAlpha = 0.06 + rand() * 0.07;
    ctx.lineWidth = (0.8 + rand() * 0.6) * K;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const seg = 2 + Math.floor(rand() * 3);
    for (let k = 0; k < seg; k++) {
      const nx = x + (rand() - 0.3) * 34 * K;
      const ny = y + (rand() - 0.5) * 22 * K;
      ctx.quadraticCurveTo(x + (rand() - 0.5) * 20 * K, y + (rand() - 0.5) * 20 * K, nx, ny);
      x = nx;
      y = ny;
    }
    ctx.stroke();
  }
  ctx.restore();
}

/** まどは 左（教室は 左から 光が 入る）：左が 少し 明るく、右が 少し 暗い ＋ ぼんやりした てり */
function windowLight(ctx, w, h, k = 1) {
  const g = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  g.addColorStop(0, `rgba(255,255,255,${0.1 * k})`);
  g.addColorStop(0.55, 'rgba(255,255,255,0)');
  g.addColorStop(1, `rgba(40,20,0,${0.07 * k})`);
  ctx.fillStyle = g;
  ctx.fillRect(-w / 2, -h / 2, w, h);
  const s = ctx.createRadialGradient(-w * 0.28, -h * 0.25, 0, -w * 0.28, -h * 0.25, Math.max(w, h) * 0.55);
  s.addColorStop(0, `rgba(255,255,255,${0.1 * k})`);
  s.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = s;
  ctx.fillRect(-w / 2, -h / 2, w, h);
}

/** ななめに さしこむ まどの 形（まどわくで 4つに 分かれる）。世界の 座標の 四角形の ならび */
function windowPanes(x0, y0, pw, ph, skew, gap = 9) {
  const quads = [];
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 2; c++) {
      const u0 = c * (pw + gap);
      const v0 = r * (ph + gap);
      const P = (u, v) => [x0 + u + v * skew, y0 + v];
      quads.push([P(u0, v0), P(u0 + pw, v0), P(u0 + pw, v0 + ph), P(u0, v0 + ph)]);
    }
  }
  return quads;
}
function quadPath(ctx, q) {
  ctx.beginPath();
  ctx.moveTo(q[0][0], q[0][1]);
  for (let i = 1; i < 4; i++) ctx.lineTo(q[i][0], q[i][1]);
  ctx.closePath();
}
const moonPanes = (w, h) => windowPanes(-w * 0.56, -h * 0.6, w * 0.2, h * 0.32, 0.35);

// ---------- 天板の 種類ごとの かき方（中心が 0,0） ----------
function surfaceWood(S) {
  const { ctx, w, h, L, K, seed, rand, res, desk } = S;
  woodRect(S, -w / 2, -h / 2, w, h, seed);
  if (CLASS_DESKS.has(desk.id)) drawWear(ctx, w, h, rand, K);
  if (L.style === 'night') {
    // 夜の教室：ぜんたいは 暗く、まどの 形の 月あかりが 左上から さしこむ
    const g = ctx.createRadialGradient(-w * 0.3, -h * 0.35, 10, -w * 0.3, -h * 0.35, w * 0.9);
    g.addColorStop(0, 'rgba(120,140,220,0.10)');
    g.addColorStop(1, 'rgba(0,0,18,0.42)');
    ctx.fillStyle = g;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    for (const q of moonPanes(w, h)) softShape(ctx, res, () => quadPath(ctx, q), 0, 0, 5, 'rgba(176,200,255,0.34)');
    // 月あかりの 中に うかぶ ほこり
    ctx.fillStyle = 'rgba(225,235,255,0.5)';
    for (let i = 0; i < 22; i++) {
      const u = rand();
      const v = rand();
      ctx.beginPath();
      ctx.arc(-w * 0.56 + u * w * 0.42 + v * h * 0.66 * 0.35, -h * 0.5 + v * h * 0.6, 0.6 + rand() * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }
  windowLight(ctx, w, h);
  if (L.style === 'wax') {
    // ワックス机：まどが 映りこむ てり（ななめの 明るい 帯。まどわくで 切れている）
    const sk = 0.55;
    for (let i = 0; i < 2; i++) {
      const cx = -w * 0.14 + i * w * 0.4;
      const bw = w * (i === 0 ? 0.15 : 0.11);
      const n = 3;
      const span = (h + 60) / n;
      for (let j = 0; j < n; j++) {
        const ya = -h / 2 - 30 + j * span + 5;
        const yb = ya + span - 10;
        const q = [
          [cx - ya * sk - bw / 2, ya],
          [cx - ya * sk + bw / 2, ya],
          [cx - yb * sk + bw / 2, yb],
          [cx - yb * sk - bw / 2, yb],
        ];
        softShape(ctx, res, () => quadPath(ctx, q), 0, 0, 7, `rgba(255,255,255,${i === 0 ? 0.36 : 0.24})`);
      }
    }
    // ぬりたての つや：ぜんたいに うすい 白い まく
    const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.14)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.02)');
    g.addColorStop(1, 'rgba(255,255,255,0.10)');
    ctx.fillStyle = g;
    ctx.fillRect(-w / 2, -h / 2, w, h);
  }
}

/** ふちの 樹脂（エッジ）。天板より 少し こい 色の わく。path(grow) が 形の パスを 作る（clip の 中で 使う） */
function resinEdge(ctx, path, top, edge, E, hi = 0.38) {
  ctx.strokeStyle = css(mixRgb(edge, top, 0.3));
  ctx.lineWidth = E * 2;
  path(0);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(50,28,8,0.3)'; // 天板と エッジの さかいめ
  ctx.lineWidth = 0.8;
  path(-E);
  ctx.stroke();
  ctx.strokeStyle = `rgba(255,255,255,${hi})`; // エッジの 角の てり
  ctx.lineWidth = 1.2;
  path(-1.4);
  ctx.stroke();
}

/** 班の机：机 4台を くっつけた 形。1台ずつ 木目・色あい・ふちが ちがう。すき間からは 下が 見える */
function surfaceHan(S) {
  const { ctx, w, h, L, seed, rand } = S;
  const dw = (w - HAN_GAP) / 2;
  const dh = (h - HAN_GAP) / 2;
  const top = rgb(L.top);
  const edge = rgb(L.edge);
  ctx.fillStyle = '#3a2a1a'; // すき間の 奥（机の 下の かげ）
  ctx.fillRect(-w / 2, -h / 2, w, h);
  // 上の 2台の 手前の 面（よこの すき間に 天板の 厚みが 見える）
  const sg = ctx.createLinearGradient(0, -HAN_GAP / 2 - 2, 0, -HAN_GAP / 2 + 9);
  sg.addColorStop(0, css(mixRgb(edge, WHITE, 0.1)));
  sg.addColorStop(1, css(mixRgb(edge, BLACK, 0.3)));
  ctx.fillStyle = sg;
  ctx.fillRect(-w / 2 + 2, -HAN_GAP / 2 - 6, dw - 4, 15);
  ctx.fillRect(HAN_GAP / 2 + 2, -HAN_GAP / 2 - 6, dw - 4, 15);
  for (let k = 0; k < 4; k++) {
    const x = k % 2 ? HAN_GAP / 2 : -w / 2;
    const y = k < 2 ? -h / 2 : HAN_GAP / 2;
    const path = (g) => {
      ctx.beginPath();
      roundRectPath(ctx, x - g, y - g, dw + g * 2, dh + g * 2, Math.max(0, CORNER + g));
    };
    ctx.save();
    path(0);
    ctx.clip();
    woodRect(S, x, y, dw, dh, seed + k * 977, (rand() - 0.5) * 0.07);
    ctx.save();
    ctx.translate(x + dw / 2, y + dh / 2);
    drawWear(ctx, dw, dh, rand);
    ctx.restore();
    resinEdge(ctx, path, top, edge, 4.5);
    ctx.restore();
  }
  windowLight(ctx, w, h);
}

/** ステンレス（給食台・調理台）：よこ向きの 細かい すじ（ヘアライン）と、たてに のびる 映りこみ */
function surfaceSteel(S) {
  const { ctx, w, h, L, seed, rand, res } = S;
  const base = rgb(L.top);
  const n = makeNoise(seed);
  const lowRes = Math.min(res, 1.4, Math.sqrt(700000 / (w * h)));
  paintRect(ctx, -w / 2, -h / 2, w, h, lowRes, (x, y, d, i) => {
    const t = n(x * 0.004, y * 1.6) * 0.45 + n(x * 0.03 + 9, y * 5) * 0.35 + n(x * 0.2, y * 14) * 0.2;
    const band = n(x * 0.007 + 50, y * 0.0015 + 3);
    const k = 0.89 + t * 0.14 + (band - 0.5) * 0.22;
    d[i] = base[0] * k;
    d[i + 1] = base[1] * k;
    d[i + 2] = base[2] * k;
    d[i + 3] = 255;
  });
  // ヘアライン（みがいた あとの 細い すじ）
  ctx.save();
  ctx.lineCap = 'round';
  const lines = Math.round((w * h) / 520);
  for (let i = 0; i < lines; i++) {
    const x = (rand() - 0.5) * w;
    const y = (rand() - 0.5) * h;
    const len = 40 + rand() * 240;
    ctx.globalAlpha = 0.05 + rand() * 0.1;
    ctx.strokeStyle = rand() < 0.55 ? '#ffffff' : '#56626d';
    ctx.lineWidth = 0.35 + rand() * 0.45;
    ctx.beginPath();
    ctx.moveTo(x - len / 2, y);
    ctx.lineTo(x + len / 2, y);
    ctx.stroke();
  }
  // なべや 食かんを 置いた あとの まるい すりきず
  for (let i = 0; i < 9; i++) {
    const x = (rand() - 0.5) * w * 0.85;
    const y = (rand() - 0.5) * h * 0.8;
    const r = 16 + rand() * 40;
    const a0 = rand() * 6.28;
    ctx.globalAlpha = 0.05 + rand() * 0.06;
    ctx.strokeStyle = rand() < 0.5 ? '#ffffff' : '#4b5560';
    ctx.lineWidth = 0.7 + rand() * 0.8;
    ctx.beginPath();
    ctx.arc(x, y, r, a0, a0 + 1.5 + rand() * 3.5);
    ctx.stroke();
  }
  ctx.restore();
  windowLight(ctx, w, h, 1.3);
}

/** 理科室：黒い 天板。つやけしの むら・細かい すりきず・ビーカーの 輪じみ・チョークの 粉 */
function surfaceLab(S) {
  const { ctx, w, h, L, seed, rand } = S;
  const a = rgb(L.top);
  const b = rgb(L.grain);
  const n = makeNoise(seed);
  paintRect(ctx, -w / 2, -h / 2, w, h, 1.2, (x, y, d, i) => {
    const t = (n(x * 0.015, y * 0.015) * 0.5 + n(x * 0.07 + 3, y * 0.07) * 0.3 + n(x * 0.5, y * 0.5) * 0.2) * 0.85;
    d[i] = a[0] + (b[0] - a[0]) * t;
    d[i + 1] = a[1] + (b[1] - a[1]) * t;
    d[i + 2] = a[2] + (b[2] - a[2]) * t;
    d[i + 3] = 255;
  });
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#d5dae2';
  for (let i = 0; i < 90; i++) {
    const x = (rand() - 0.5) * w * 0.96;
    const y = (rand() - 0.5) * h * 0.94;
    const an = rand() * Math.PI;
    const len = 8 + rand() * 70;
    ctx.globalAlpha = 0.04 + rand() * 0.1;
    ctx.lineWidth = 0.4 + rand() * 0.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(an) * len, y + Math.sin(an) * len);
    ctx.stroke();
  }
  // ビーカーを 置いた あとの 白い 輪じみ
  for (let i = 0; i < 8; i++) {
    const x = (rand() - 0.5) * w * 0.8;
    const y = (rand() - 0.5) * h * 0.75;
    const a0 = rand() * 6.28;
    ctx.globalAlpha = 0.05 + rand() * 0.07;
    ctx.lineWidth = 1 + rand() * 1.2;
    ctx.beginPath();
    ctx.arc(x, y, 15 + rand() * 9, a0, a0 + 3.5 + rand() * 2.78);
    ctx.stroke();
  }
  ctx.restore();
  // チョークの 粉・ふきあと（うすい 白い もや）
  for (let i = 0; i < 6; i++) {
    const x = (rand() - 0.5) * w * 0.8;
    const y = (rand() - 0.5) * h * 0.8;
    const r = 40 + rand() * 70;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(230,235,240,0.06)');
    g.addColorStop(1, 'rgba(230,235,240,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // 黒い天板の つや（左の まどから）
  const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
  g.addColorStop(0, 'rgba(255,255,255,0.11)');
  g.addColorStop(0.5, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(255,255,255,0.05)');
  ctx.fillStyle = g;
  ctx.fillRect(-w / 2, -h / 2, w, h);
}

export const PAINTS = ['#e23b3b', '#2f6fde', '#f2c230', '#2fa567', '#f4f1e8', '#7a4bc2', '#ef7d2d', '#1f2937'];

/** 図工室：あつい 板を ならべた 作業台。板の つぎめ・しみ・彫刻刀や カッターの きず・とびちった 絵の具 */
function surfaceOld(S) {
  const { ctx, w, h, L, seed, rand } = S;
  const top = rgb(L.top);
  const grain = rgb(L.grain);
  const planks = 5;
  const ph = h / planks;
  const cols = [mixRgb(top, WHITE, 0.1), mixRgb(top, grain, 0.35), mixRgb(grain, BLACK, 0.32)];
  for (let p = 0; p < planks; p++) woodRect(S, -w / 2, -h / 2 + p * ph, w, ph + 0.5, seed + p * 131, (rand() - 0.5) * 0.13, OLD_WOOD, cols);
  for (let p = 1; p < planks; p++) {
    const y = -h / 2 + p * ph;
    ctx.fillStyle = 'rgba(45,25,8,0.55)';
    ctx.fillRect(-w / 2, y - 0.7, w, 1.4);
    ctx.fillStyle = 'rgba(255,235,200,0.16)';
    ctx.fillRect(-w / 2, y + 0.7, w, 0.9);
  }
  // しみ（水・のり・古い 絵の具を ふいた あと）
  for (let i = 0; i < 12; i++) {
    const x = (rand() - 0.5) * w * 0.9;
    const y = (rand() - 0.5) * h * 0.9;
    const r = 18 + rand() * 40;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rand() * 3.14);
    ctx.scale(1, 0.55 + rand() * 0.4);
    const g = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r);
    g.addColorStop(0, 'rgba(80,48,20,0.2)');
    g.addColorStop(0.8, 'rgba(80,48,20,0.12)');
    g.addColorStop(1, 'rgba(80,48,20,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.restore();
  }
  // カッター・彫刻刀の 切りきず（こい 線の となりに 明るい ふち）
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < 70; i++) {
    const x = (rand() - 0.5) * w * 0.95;
    const y = (rand() - 0.5) * h * 0.93;
    const an = rand() * Math.PI;
    const len = 6 + rand() * 46;
    const dx = Math.cos(an) * len;
    const dy = Math.sin(an) * len;
    const al = 0.25 + rand() * 0.3;
    ctx.globalAlpha = al;
    ctx.strokeStyle = '#3d2410';
    ctx.lineWidth = 0.6 + rand() * 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + dx, y + dy);
    ctx.stroke();
    ctx.globalAlpha = al * 0.5;
    ctx.strokeStyle = '#ffe9c4';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(x + 0.8, y + 0.9);
    ctx.lineTo(x + dx + 0.8, y + dy + 0.9);
    ctx.stroke();
  }
  ctx.restore();
  // とびちって かわいた 絵の具（小さな 点と、こすった あと）
  for (let i = 0; i < 110; i++) {
    const x = (rand() - 0.5) * w * 0.96;
    const y = (rand() - 0.5) * h * 0.94;
    ctx.fillStyle = PAINTS[Math.floor(rand() * PAINTS.length)];
    ctx.globalAlpha = 0.45 + rand() * 0.4;
    ctx.beginPath();
    if (rand() < 0.2) ctx.ellipse(x, y, 3 + rand() * 7, 1 + rand() * 2, rand() * 3.14, 0, Math.PI * 2);
    else ctx.arc(x, y, 0.6 + rand() * rand() * 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  windowLight(ctx, w, h);
}

/** 絵の こさから でこぼこを つける：みぞ・きずの 左上は 暗く、右下は 明るく（光は 左上から）。k＝強さ */
function emboss(ctx, W, H, k) {
  const im = ctx.getImageData(0, 0, W, H);
  const d = im.data;
  // 1つ 左上の 点との 明るさの 差を 足す（右下から 順に かくので、まだ 変えて いない 点と くらべられる）
  for (let y = H - 1; y > 0; y--) {
    for (let x = W - 1; x > 0; x--) {
      const i = (y * W + x) * 4;
      const j = i - (W + 1) * 4;
      let e = (d[i] * 0.4 + d[i + 1] * 0.5 + d[i + 2] * 0.1 - d[j] * 0.4 - d[j + 1] * 0.5 - d[j + 2] * 0.1) * k;
      e = e > 16 ? 16 : e < -16 ? -16 : e;
      d[i] += e;
      d[i + 1] += e;
      d[i + 2] += e;
    }
  }
  ctx.putImageData(im, 0, 0);
}

// ---------- 天板（けずれる 前の 大きさで 1回だけ かく） ----------
function buildSurface(desk, fs, res) {
  const L = desk.look;
  const { w, h } = fs;
  const c = makeCanvas(w * res, h * res);
  const ctx = c.getContext('2d');
  ctx.scale(res, res);
  ctx.translate(w / 2, h / 2);
  const seed = hashStr(desk.id);
  const S = { ctx, w, h, res, L, K: L.scale || 1, seed, rand: mulberry(seed), desk };
  if (desk.id === 'han') surfaceHan(S);
  else if (L.style === 'steel') surfaceSteel(S);
  else if (L.style === 'lab') surfaceLab(S);
  else if (L.style === 'old') surfaceOld(S);
  else surfaceWood(S);
  if (L.style !== 'steel') emboss(ctx, c.width, c.height, L.style === 'old' ? 0.75 : L.style === 'lab' ? 0.35 : 0.5);
  return c;
}

/** 机の 横の フック（手さげを かける 金具）。天板の 下から 少し 出ている */
function drawHooks(ctx, halfW, ys, K = 1) {
  for (const y of ys) {
    for (const sx of [-1, 1]) {
      ctx.save();
      ctx.translate(sx * halfW, y);
      ctx.scale(sx * K, K);
      ctx.fillStyle = '#aeb5bc';
      ctx.strokeStyle = '#6f7880';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      roundRectPath(ctx, -6, -3, 14, 6, 3);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.beginPath();
      ctx.moveTo(-2, -1.2);
      ctx.lineTo(5, -1.2);
      ctx.stroke();
      ctx.restore();
    }
  }
}

// ---------- 机 ぜんたい（いまの 形で かく。けずれたら かき直す） ----------
function buildFinal(desk, fs, shape, res, surface, down = [0, 1]) {
  const L = desk.look;
  const K = Math.min(L.scale || 1, 1.6);
  const V = deskView(desk, shape, down); // どこから 見た 形か（あし・箱・厚みは deskBase.js）
  const pad = PAD * K;
  const W = fs.w + pad * 2;
  const H = fs.h + pad * 2;
  const c = makeCanvas(W * res, H * res);
  const ctx = c.getContext('2d');
  ctx.scale(res, res);
  ctx.translate(W / 2, H / 2);
  const top = rgb(L.top);
  const edge = rgb(L.edge);
  const path = (g) => deskPath(ctx, shape, 0, 0, g);

  // 床に 落ちる 光と かげ（あらい 別の 絵）。まどは 左 → かげは 右・手前
  const shadow = buildDeskShadow(desk, V, (x, r) => {
    // 夜の教室：月あかりは 床にも 落ちる（机の 上の 光と つながる）
    if (L.style === 'night') for (const q of moonPanes(fs.w, fs.h)) softShape(x, r, () => quadPath(x, q), 6, 8, 7, 'rgba(150,175,255,0.2)');
  });

  // 横の フック（画面が 90度 回って いる ときは 箱の 面に かく）
  if (!V.side && shape.type !== 'circle' && shape.w === fs.w && CLASS_DESKS.has(desk.id)) drawHooks(ctx, shape.w / 2 - 1, [V.down[1] * shape.h * 0.2 + V.down[1] * 12], K);
  drawDeskBase(ctx, desk, V, res, hashStr(desk.id));

  // 天板
  ctx.save();
  path(0);
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(surface, -fs.w / 2, -fs.h / 2, fs.w, fs.h);
  // まどからの 光：左おくが 明るく、右手前が 少し 暗い
  if (!desk.dark) {
    const R = Math.hypot(fs.w, fs.h) * 0.5;
    const lg = ctx.createLinearGradient(-0.6 * R, -0.8 * R, 0.6 * R, 0.8 * R);
    lg.addColorStop(0, 'rgba(255,250,235,0.13)');
    lg.addColorStop(0.5, 'rgba(255,250,235,0)');
    lg.addColorStop(1, 'rgba(20,10,0,0.12)');
    ctx.fillStyle = lg;
    ctx.fillRect(-fs.w / 2, -fs.h / 2, fs.w, fs.h);
  }
  if (desk.id === 'han') {
    // 1台ずつの ふちは 天板の 絵に かいて ある
  } else if (L.style === 'steel') {
    // ステンレスの ふち：折りまげて 丸めて ある（明るい 帯と 細い かげ）
    ctx.strokeStyle = css(mixRgb(top, WHITE, 0.5), 0.9);
    ctx.lineWidth = 12;
    path(0);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(40,50,60,0.38)';
    ctx.lineWidth = 1;
    path(-6);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1.4;
    path(-2.4);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(60,70,80,0.3)';
    ctx.lineWidth = 1;
    path(-0.5);
    ctx.stroke();
  } else if (L.style === 'lab') {
    ctx.strokeStyle = css(mixRgb(top, WHITE, 0.13));
    ctx.lineWidth = 8;
    path(0);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 0.8;
    path(-4);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 1.2;
    path(-1.3);
    ctx.stroke();
  } else if (L.style === 'old') {
    // むくの 板：角が すりへって 丸い
    ctx.strokeStyle = 'rgba(60,35,12,0.35)';
    ctx.lineWidth = 5;
    path(0);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,235,200,0.3)';
    ctx.lineWidth = 1;
    path(-2.8);
    ctx.stroke();
  } else {
    resinEdge(ctx, path, top, edge, 4.5 * K, desk.dark ? 0.14 : 0.38);
  }
  ctx.restore();

  return { canvas: c, x: -W / 2, y: -H / 2, w: W, h: H, shadow };
}

/** 机の 絵を つくって おぼえておく */
export class DeskArt {
  constructor() {
    this._surfKey = '';
    this._surface = null;
    this._finalKey = '';
    this._final = null;
  }

  /** いまの 形の 机の 絵。{ canvas, x, y, w, h }（世界の 座標で drawImage する） */
  get(desk, dpr = 1, rot = 0) {
    // けずれる 前の 大きさ（木目が ずれない ように、いつも この 大きさで 天板を かく）
    const cur = shapeSize(desk.shape);
    const base = shapeSize(findDesk(desk.id)?.shape ?? desk.shape);
    const fs = { w: Math.max(cur.w, base.w), h: Math.max(cur.h, base.h) };
    // こまかさ：画面の こまかさに 合わせる。大きい机は メモリを 食うので おさえる
    let res = Math.min(2.5, Math.max(2, dpr * 1.5));
    res = Math.min(res, 2600 / (Math.max(fs.w, fs.h) + PAD * 2 * Math.min(desk.look.scale || 1, 1.6)));
    res = Math.round(res * 100) / 100;

    const sKey = `${desk.id}|${fs.w}x${fs.h}|${res}`;
    if (sKey !== this._surfKey) {
      this._surface = buildSurface(desk, fs, res);
      this._surfKey = sKey;
      this._finalKey = '';
    }
    const s = desk.shape;
    // 画面が 回って いても、厚みは 画面の 下がわに 見せる（90度ずつ）
    const q = ((Math.round(rot / (Math.PI / 2)) % 4) + 4) % 4;
    const fKey = (s.type === 'circle' ? `c${s.radius}` : `r${s.w}x${s.h}`) + '|' + q;
    if (fKey !== this._finalKey) {
      this._final = buildFinal(desk, fs, s, res, this._surface, [[0, 1], [1, 0], [0, -1], [-1, 0]][q]);
      this._finalKey = fKey;
    }
    return this._final;
  }
}

// ---------- 床 ----------
/** 床の もようを 1まい つくる：あらく ぬって → 引きのばして → 目地（つぎめ）を くっきり かく */
function floorTile(W, H, res, lowRes, shade, lines) {
  const c = makeCanvas(W * res, H * res);
  const ctx = c.getContext('2d');
  ctx.scale(res, res);
  paintRect(ctx, 0, 0, W, H, lowRes, shade);
  lines(ctx);
  return c;
}

/**
 * 教室の 床＝フローリングブロック（約30cm の 正方形。細い 板 5まいを ならべて、となりと 向きを 90度 かえる 市松ばり）。
 * paint＝図工室（絵の具が とびちって いる）
 */
function buildParquet(colors, seed, paint = false) {
  const B = 300;
  const S = 5;
  const cols = 4;
  const rows = 2;
  const W = B * cols;
  const H = B * rows;
  const sw = B / S;
  const rand = mulberry(seed);
  const n = makeNoise(seed + 5);
  const col = colors.map(rgb);
  // 板 1まいごとの 木目の 場所と 明るさ
  const strips = [];
  for (let i = 0; i < cols * rows * S; i++) strips.push({ ox: rand() * 4000, oy: rand() * 4000, gain: (rand() - 0.5) * 0.2 });
  return floorTile(
    W,
    H,
    1.5,
    0.8,
    (x, y, d, i) => {
      const bx = Math.min(cols - 1, Math.floor(x / B));
      const by = Math.min(rows - 1, Math.floor(y / B));
      const lx = x - bx * B;
      const ly = y - by * B;
      const horiz = (bx + by) % 2 === 0;
      const across = horiz ? ly : lx;
      const st = strips[(by * cols + bx) * S + Math.min(S - 1, Math.floor(across / sw))];
      toneColor(woodTone(n, (horiz ? lx : ly) + st.ox, across + st.oy, FLOOR_WOOD), col, d, i, st.gain);
    },
    (ctx) => {
      // 板と 板の すき間（細い）・ブロックの さかいめ（少し こい）
      ctx.strokeStyle = 'rgba(52,30,10,0.34)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      for (let by = 0; by < rows; by++) {
        for (let bx = 0; bx < cols; bx++) {
          const x0 = bx * B;
          const y0 = by * B;
          for (let s = 1; s < S; s++) {
            if ((bx + by) % 2 === 0) {
              ctx.moveTo(x0, y0 + s * sw);
              ctx.lineTo(x0 + B, y0 + s * sw);
            } else {
              ctx.moveTo(x0 + s * sw, y0);
              ctx.lineTo(x0 + s * sw, y0 + B);
            }
          }
        }
      }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(40,22,6,0.5)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let bx = 0; bx <= cols; bx++) {
        ctx.moveTo(bx * B, 0);
        ctx.lineTo(bx * B, H);
      }
      for (let by = 0; by <= rows; by++) {
        ctx.moveTo(0, by * B);
        ctx.lineTo(W, by * B);
      }
      ctx.stroke();
      if (paint) {
        for (let i = 0; i < 150; i++) {
          const x = 10 + rand() * (W - 20);
          const y = 10 + rand() * (H - 20);
          ctx.fillStyle = PAINTS[Math.floor(rand() * PAINTS.length)];
          ctx.globalAlpha = 0.4 + rand() * 0.4;
          ctx.beginPath();
          ctx.arc(x, y, 1 + rand() * rand() * 6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    },
  );
}

/** Pタイル（30cm の ビニルの 床タイル）。流れもようの 向きを 1まいごとに 90度 かえて はる。理科室・家庭科室 */
function buildPTile(baseHex, streakHex, seed) {
  const B = 300;
  const cols = 4;
  const rows = 2;
  const W = B * cols;
  const H = B * rows;
  const rand = mulberry(seed);
  const n = makeNoise(seed + 3);
  const a = rgb(baseHex);
  const b = rgb(streakHex);
  const tiles = [];
  for (let i = 0; i < cols * rows; i++) tiles.push({ o: rand() * 3000, gain: 1 + (rand() - 0.5) * 0.06 });
  return floorTile(
    W,
    H,
    1.5,
    0.8,
    (x, y, d, i) => {
      const bx = Math.min(cols - 1, Math.floor(x / B));
      const by = Math.min(rows - 1, Math.floor(y / B));
      const horiz = (bx + by) % 2 === 0;
      const lx = x - bx * B;
      const ly = y - by * B;
      const u = horiz ? lx : ly;
      const v = horiz ? ly : lx;
      const tl = tiles[by * cols + bx];
      const t = n(u * 0.018 + tl.o, v * 0.12 + tl.o) * 0.6 + n(u * 0.07 + tl.o, v * 0.4) * 0.4;
      let s = (t - 0.47) / 0.22;
      s = (s < 0 ? 0 : s > 1 ? 1 : s) * 0.6;
      d[i] = (a[0] + (b[0] - a[0]) * s) * tl.gain;
      d[i + 1] = (a[1] + (b[1] - a[1]) * s) * tl.gain;
      d[i + 2] = (a[2] + (b[2] - a[2]) * s) * tl.gain;
      d[i + 3] = 255;
    },
    (ctx) => {
      ctx.strokeStyle = 'rgba(35,38,34,0.38)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let bx = 0; bx <= cols; bx++) {
        ctx.moveTo(bx * B, 0);
        ctx.lineTo(bx * B, H);
      }
      for (let by = 0; by <= rows; by++) {
        ctx.moveTo(0, by * B);
        ctx.lineTo(W, by * B);
      }
      ctx.stroke();
    },
  );
}

/** タイルカーペット（50cm の 正方形。毛の 向きを 1まいごとに かえて はる）。図書室 */
function buildCarpet() {
  const B = 500;
  const W = B * 2;
  const H = B * 2;
  const n = makeNoise(8123);
  const dark = rgb('#4b6355');
  const light = rgb('#718c7b');
  const gains = [1.0, 0.94, 0.95, 1.02];
  const TAU = Math.PI * 2;
  return floorTile(
    W,
    H,
    1.2,
    1,
    (x, y, d, i) => {
      const bx = x < B ? 0 : 1;
      const by = y < B ? 0 : 1;
      const rib = 0.5 + 0.5 * Math.sin((((bx + by) % 2 === 0 ? y : x) * TAU) / 4);
      const t = rib * 0.4 + n(x * 0.8, y * 0.8) * 0.42 + n(x * 0.15 + 7, y * 0.15) * 0.18;
      const g = gains[by * 2 + bx];
      d[i] = (dark[0] + (light[0] - dark[0]) * t) * g;
      d[i + 1] = (dark[1] + (light[1] - dark[1]) * t) * g;
      d[i + 2] = (dark[2] + (light[2] - dark[2]) * t) * g;
      d[i + 3] = 255;
    },
    (ctx) => {
      ctx.strokeStyle = 'rgba(15,28,22,0.3)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let k = 0; k <= 2; k++) {
        ctx.moveTo(k * B, 0);
        ctx.lineTo(k * B, H);
        ctx.moveTo(0, k * B);
        ctx.lineTo(W, k * B);
      }
      ctx.stroke();
    },
  );
}

// 床の 種類（desks.js の floor）。res＝世界の 1 が もようの 何px か
const FLOORS = {
  classroom: { res: 1.5, build: () => buildParquet(['#b88b57', '#9d7345', '#77542f'], 7321) }, // 机より こい 色（机が うき上がって 見える）
  workshop: { res: 1.5, build: () => buildParquet(['#a47a4c', '#86613a', '#5f4224'], 4711, true) },
  lab: { res: 1.5, build: () => buildPTile('#8b978c', '#bcc7bb', 5501) },
  kitchen: { res: 1.5, build: () => buildPTile('#a99a7d', '#d2c6ab', 6203) },
  carpet: { res: 1.2, build: () => buildCarpet() },
};

const SOFT = 0.55; // 床は ぼかして おぼえる（この 倍の 大きさで。奥に あるように 見える）

/** 床の もよう（くり返して しきつめる）を つくって おぼえておく */
export class FloorArt {
  constructor() {
    this._kind = '';
    this._pattern = null;
  }

  /** { pattern, res }。res＝世界の 1 が もようの 何px か */
  get(ctx, kind = 'classroom') {
    const f = FLOORS[kind] || FLOORS.classroom;
    if (kind !== this._kind) {
      // 床は 遠いので 少し ぼかす（小さくして おいて、はる ときに のばす）
      const src = f.build();
      const c = makeCanvas(src.width * SOFT, src.height * SOFT);
      const x = c.getContext('2d');
      x.imageSmoothingQuality = 'high';
      x.drawImage(src, 0, 0, c.width, c.height);
      this._scale = c.width / src.width;
      this._pattern = ctx.createPattern(c, 'repeat');
      this._kind = kind;
    }
    return { pattern: this._pattern, res: f.res * this._scale };
  }
}
