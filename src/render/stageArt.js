// 机の 上の もの（流し・まな板・トレー・水たまり・本・辞書）を「本物らしく」かく。
// どれも 動かないので、1回だけ 別の キャンバスに かいて おぼえておく（CanvasRenderer の _sprite）。
// どの 関数も 中心が (0, 0)。res＝世界の 1 が 何px か（ぼかした かげに 使う）。
import { roundRectPath } from './drawEraser.js';
import { FONT } from '../i18n.js';
import { makeNoise, mulberry, paintRect, toneColor, woodTone, dropShadow, softShape, rgb, mixRgb, css } from './deskArt.js';

const WHITE = [255, 255, 255];
const BLACK = [0, 0, 0];

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  roundRectPath(ctx, x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
}

/** まな板（木）。木目・包丁の あと・厚み */
export function drawBoard(ctx, res, w, h, seed = 1) {
  const r = 7;
  dropShadow(ctx, res, () => rr(ctx, -w / 2, -h / 2, w, h, r), 4, 6, 5, 0.32);
  ctx.fillStyle = '#b2925c'; // 厚み（手前の 面）
  rr(ctx, -w / 2, -h / 2 + 4, w, h, r);
  ctx.fill();
  ctx.save();
  rr(ctx, -w / 2, -h / 2, w, h, r);
  ctx.clip();
  const n = makeNoise(seed);
  const col = [rgb('#f7ecd0'), rgb('#ecd9ae'), rgb('#c9a871')];
  const o = { ring: 9, warp: 1.6, sharp: 4, wRing: 0.3, wFiber: 0.5, wBlot: 0.2 };
  paintRect(ctx, -w / 2, -h / 2, w, h, 1.6, (x, y, d, i) => toneColor(woodTone(n, x + seed * 37, y, o), col, d, i));
  // 包丁の あと（同じ 向きの 細い 線が たくさん）
  const rand = mulberry(seed * 7 + 3);
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#8a6532';
  for (let i = 0; i < 46; i++) {
    const x = (rand() - 0.5) * w * 0.8;
    const y = (rand() - 0.5) * h * 0.7;
    const an = Math.PI / 2 + (rand() - 0.5) * 0.9;
    const len = 8 + rand() * 26;
    ctx.globalAlpha = 0.12 + rand() * 0.2;
    ctx.lineWidth = 0.4 + rand() * 0.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(an) * len, y + Math.sin(an) * len);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 1.2;
  rr(ctx, -w / 2 + 1, -h / 2 + 1, w - 2, h - 2, r - 1);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(110,80,40,0.35)';
  ctx.lineWidth = 1;
  rr(ctx, -w / 2, -h / 2, w, h, r);
  ctx.stroke();
  ctx.restore();
}

/** 給食の トレー（メラミン）。ふちが 一段 高い。左の まどからの 光で、左と 上の かべが かげに なる */
export function drawTray(ctx, res, w, h, t = 12) {
  const R = 16;
  dropShadow(ctx, res, () => rr(ctx, -w / 2, -h / 2, w, h, R), 4, 7, 6, 0.3);
  const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
  g.addColorStop(0, '#a9d7c8');
  g.addColorStop(1, '#6ea695');
  ctx.fillStyle = g;
  rr(ctx, -w / 2, -h / 2, w, h, R);
  ctx.fill();
  ctx.strokeStyle = 'rgba(40,90,75,0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.6)'; // ふちの 上の てり
  ctx.lineWidth = 1.4;
  rr(ctx, -w / 2 + 2.2, -h / 2 + 2.2, w - 4.4, h - 4.4, R - 2);
  ctx.stroke();
  // 中：ふちの かべ（かげ）と、ひくい 面
  const ix = -w / 2 + t;
  const iy = -h / 2 + t;
  const iw = w - t * 2;
  const ih = h - t * 2;
  ctx.fillStyle = '#5d9383';
  rr(ctx, ix, iy, iw, ih, R - t * 0.55);
  ctx.fill();
  ctx.save();
  rr(ctx, ix, iy, iw, ih, R - t * 0.55);
  ctx.clip();
  const fg = ctx.createLinearGradient(ix, iy, ix + iw, iy + ih);
  fg.addColorStop(0, '#a3d2c3');
  fg.addColorStop(1, '#b4dfd1');
  ctx.fillStyle = fg;
  rr(ctx, ix + 3.2, iy + 3.6, iw - 4, ih - 4.4, R - t * 0.55 - 2);
  ctx.fill();
  // つや（ななめの 白い 帯）
  for (const [cx, bw, al] of [
    [-iw * 0.12, iw * 0.16, 0.2],
    [iw * 0.14, iw * 0.06, 0.14],
  ]) {
    softShape(
      ctx,
      res,
      () => {
        ctx.beginPath();
        ctx.moveTo(cx + ih * 0.3 - bw / 2, -ih / 2 - 6);
        ctx.lineTo(cx + ih * 0.3 + bw / 2, -ih / 2 - 6);
        ctx.lineTo(cx - ih * 0.3 + bw / 2, ih / 2 + 6);
        ctx.lineTo(cx - ih * 0.3 - bw / 2, ih / 2 + 6);
        ctx.closePath();
      },
      0,
      0,
      5,
      `rgba(255,255,255,${al})`,
    );
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.4)'; // 右と 手前の かべは 光が 当たる
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(ix + iw - 1.2, iy + 14);
  ctx.lineTo(ix + iw - 1.2, iy + ih - 12);
  ctx.moveTo(ix + 14, iy + ih - 1.2);
  ctx.lineTo(ix + iw - 12, iy + ih - 1.2);
  ctx.stroke();
}

function blobPath(ctx, r, sd, k = 1) {
  const n = 40;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const q = r * k * (0.88 + 0.08 * Math.sin(a * 3 + sd) + 0.05 * Math.sin(a * 5 + sd * 2));
    if (i === 0) ctx.moveTo(Math.cos(a) * q, Math.sin(a) * q);
    else ctx.lineTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  ctx.closePath();
}

/** ねりけしの ねばねば：ぷっくりした みどりの かたまり。指の あとと、のびた 糸が ある */
export function drawNeba(ctx, res, r, sd) {
  // ほんとうの 広さ（ここに 入ると すべりにくい）
  ctx.fillStyle = 'rgba(47,143,116,0.16)';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.setLineDash([6, 6]);
  ctx.strokeStyle = 'rgba(30,100,80,0.45)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.setLineDash([]);
  drawPuddle(ctx, res, r * 1.02, 'neri', '#7ccbab', sd);
  const rand = mulberry(Math.round(Math.abs(sd) * 700) + 5);
  ctx.save();
  blobPath(ctx, r * 1.02, sd);
  ctx.clip();
  ctx.lineCap = 'round';
  // こねた すじ
  for (let i = 0; i < 4; i++) {
    const a = rand() * Math.PI * 2;
    const d = r * (0.25 + rand() * 0.4);
    const x = Math.cos(a) * d;
    const y = Math.sin(a) * d;
    const l = r * (0.22 + rand() * 0.2);
    for (const [o, c, w] of [[1.4, 'rgba(255,255,255,0.4)', 2.2], [0, 'rgba(26,96,76,0.38)', 2]]) {
      ctx.beginPath();
      ctx.moveTo(x - l, y + o);
      ctx.quadraticCurveTo(x, y - l * 0.6 + o, x + l, y + l * 0.15 + o);
      ctx.strokeStyle = c;
      ctx.lineWidth = w;
      ctx.stroke();
    }
  }
  // えんぴつの 黒い よごれ
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = 'rgba(50,60,58,0.16)';
    ctx.beginPath();
    ctx.arc((rand() - 0.5) * r * 1.4, (rand() - 0.5) * r * 1.4, r * (0.05 + rand() * 0.07), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** チョークの 粉：うっすら 白い 粉が ちらばって いる（ふむと よく すべる） */
export function drawChalk(ctx, res, r, sd) {
  const rand = mulberry(Math.round(Math.abs(sd) * 700) + 9);
  ctx.setLineDash([6, 6]);
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  // 粉の かたまり（白・ピンク・黄色）
  const tint = ['255,255,255', '255,226,232', '255,246,206'];
  for (let i = 0; i < 9; i++) {
    const a = rand() * Math.PI * 2;
    const d = i ? r * 0.6 * Math.sqrt(rand()) : 0;
    const q = i ? r * (0.28 + rand() * 0.24) : r * 0.98;
    const [x, y] = [Math.cos(a) * d, Math.sin(a) * d];
    const g = ctx.createRadialGradient(x, y, 0, x, y, q);
    const c = i ? tint[i % 3] : tint[0];
    g.addColorStop(0, `rgba(${c},${i ? 0.6 : 0.62})`);
    g.addColorStop(0.7, `rgba(${c},${i ? 0.24 : 0.42})`);
    g.addColorStop(1, `rgba(${c},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, q, 0, Math.PI * 2);
    ctx.fill();
  }
  // つぶ
  for (let i = 0; i < 46; i++) {
    const a = rand() * Math.PI * 2;
    const d = r * 1.04 * Math.sqrt(rand());
    ctx.fillStyle = `rgba(${tint[i % 3]},${0.55 + rand() * 0.4})`;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * d, Math.sin(a) * d, r * (0.012 + rand() * 0.022), 0, Math.PI * 2);
    ctx.fill();
  }
  // すべった あと
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const x = (rand() - 0.5) * r * 0.8;
    const y = (rand() - 0.5) * r * 0.9;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.3, y);
    ctx.quadraticCurveTo(x, y - r * 0.12, x + r * 0.3, y - r * 0.04);
    ctx.strokeStyle = 'rgba(150,120,86,0.35)';
    ctx.lineWidth = r * 0.05;
    ctx.stroke();
  }
}

/** 水たまり：こぼれた 牛乳（milk）か、ぬれた 絵の具（色つき）。ふちが でこぼこで、ぷっくり もり上がる */
export function drawPuddle(ctx, res, r, kind, color, sd) {
  const rand = mulberry(Math.round(Math.abs(sd) * 1000) + 11);
  const milk = kind === 'milk';
  const base = milk ? [250, 251, 252] : rgb(color || '#3b82f6');
  dropShadow(ctx, res, () => blobPath(ctx, r, sd), 1.5, 2.5, 2.5, milk ? 0.2 : 0.3);
  const g = ctx.createRadialGradient(-r * 0.25, -r * 0.3, r * 0.05, 0, 0, r);
  if (milk) {
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.75, '#f4f6f9');
    g.addColorStop(1, '#dfe6ee');
  } else {
    g.addColorStop(0, css(mixRgb(base, WHITE, 0.28)));
    g.addColorStop(0.7, css(base));
    g.addColorStop(1, css(mixRgb(base, BLACK, 0.28)));
  }
  ctx.fillStyle = g;
  ctx.globalAlpha = milk ? 0.96 : 0.93;
  blobPath(ctx, r, sd);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = milk ? 'rgba(150,175,205,0.6)' : css(mixRgb(base, BLACK, 0.45), 0.55);
  ctx.lineWidth = 1.3;
  ctx.stroke();
  // とびちった しずく
  for (let i = 0; i < 5; i++) {
    const a = rand() * Math.PI * 2;
    const d = r * (1.02 + rand() * 0.22);
    const q = r * (0.04 + rand() * 0.07);
    ctx.fillStyle = milk ? 'rgba(250,251,252,0.95)' : css(base, 0.9);
    ctx.beginPath();
    ctx.arc(Math.cos(a) * d, Math.sin(a) * d, q, 0, Math.PI * 2);
    ctx.fill();
  }
  // ぬれた てり（大きい ぼんやり と、小さい くっきり）
  ctx.save();
  blobPath(ctx, r, sd);
  ctx.clip();
  softShape(
    ctx,
    res,
    () => {
      ctx.beginPath();
      ctx.ellipse(-r * 0.28, -r * 0.34, r * 0.42, r * 0.18, -0.6, 0, Math.PI * 2);
    },
    0,
    0,
    3,
    `rgba(255,255,255,${milk ? 0.9 : 0.42})`,
  );
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.36, -r * 0.42, r * 0.13, r * 0.05, -0.6, 0, Math.PI * 2);
  ctx.fill();
}

/** 流し（理科室）：ステンレスの ふち・深い くぼみ・はいすい口。まん中が 入ると 落ちる 穴 */
export function drawSink(ctx, res, w, h) {
  const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
  g.addColorStop(0, '#e8edf1');
  g.addColorStop(0.5, '#b4bec7');
  g.addColorStop(1, '#8e99a3');
  ctx.fillStyle = g;
  rr(ctx, -w / 2 - 7, -h / 2 - 7, w + 14, h + 14, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,25,30,0.6)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 1.2;
  rr(ctx, -w / 2 - 5, -h / 2 - 5, w + 10, h + 10, 10.5);
  ctx.stroke();
  // くぼみの かべ（左と 上は かげ、右と 下は 光が 当たる）
  const wg = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
  wg.addColorStop(0, '#161b21');
  wg.addColorStop(0.6, '#39424b');
  wg.addColorStop(1, '#6b7680');
  ctx.fillStyle = wg;
  rr(ctx, -w / 2, -h / 2, w, h, 8);
  ctx.fill();
  // 底（深いので 暗い）
  const bg = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  bg.addColorStop(0, '#2a3138');
  bg.addColorStop(1, '#434d57');
  ctx.fillStyle = bg;
  rr(ctx, -w / 2 + 8, -h / 2 + 9, w - 13, h - 15, 6);
  ctx.fill();
  // はいすい口（金具の 輪と、十字の 目皿）
  ctx.fillStyle = '#0a0d10';
  ctx.beginPath();
  ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#aab4bd';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = '#7d8893';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-6, 0);
  ctx.lineTo(6, 0);
  ctx.moveTo(0, -6);
  ctx.lineTo(0, 6);
  ctx.stroke();
  // 水の しずく
  ctx.fillStyle = 'rgba(200,225,245,0.35)';
  for (const [x, y, q] of [
    [w * 0.18, -h * 0.26, 2.6],
    [-w * 0.12, h * 0.22, 2],
    [w * 0.1, h * 0.3, 1.5],
  ]) {
    ctx.beginPath();
    ctx.ellipse(x, y, q, q * 0.8, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

const BOOK_COLORS = ['#b8322a', '#2a6fb0', '#2e8f55', '#d9772b', '#7a3f9d', '#d8b02e', '#1e8a7a', '#c44f7e', '#3f4f8f', '#7b5a3a', '#e8e2d2', '#35393f'];

/**
 * 立てて ならべた 本。上から 見た ページの 束（天）と、手前に 見える 面（背表紙 か 小口）で 高さを 出す。
 * 両はしに 金ぞくの ブックエンド。spine＝背表紙の 向き（1＝手前・-1＝むこう）
 */
export function drawBooks(ctx, res, w, h, spine = 1) {
  const rand = mulberry(Math.round(w * 13 + h * 7 + (spine > 0 ? 1 : 2)));
  const E = spine > 0 ? 13 : 9; // 手前に 見える 面の 高さ（手前の 列は 机の ふちから はみ出さない ように 低め）
  // 背が 高いので、かげは 右手前に 長く のびる
  softShape(ctx, res, () => rr(ctx, -w / 2, -h / 2 + E, w, h, 2), 11, 8, 6, 'rgba(0,0,0,0.34)');
  softShape(ctx, res, () => rr(ctx, -w / 2, -h / 2 + E, w, h, 2), 3, 3, 2.5, 'rgba(0,0,0,0.4)');
  const end = 5;
  const books = [];
  let x = -w / 2 + end;
  const stop = w / 2 - end;
  let i = 0;
  while (x < stop - 1.5) {
    const bw = Math.min(stop - x, 7 + Math.floor(rand() * 5) * 3.2); // 本の あつさは いろいろ
    const bh = h - Math.floor(rand() * 3) * 2.6; // 本の 大きさも いろいろ
    const col = rgb(BOOK_COLORS[(i * 5 + Math.floor(rand() * 3)) % BOOK_COLORS.length]);
    books.push({ x, bw, bh, col, y0: spine > 0 ? h / 2 - bh : -h / 2, label: rand(), tall: rand() });
    x += bw;
    i++;
  }
  // ブックエンド（うすい 鉄板が 立って いる）
  for (const sx of [-1, 1]) {
    const bx = sx < 0 ? -w / 2 : w / 2 - end;
    const g = ctx.createLinearGradient(bx, 0, bx + end, 0);
    g.addColorStop(0, '#3d4652');
    g.addColorStop(0.4, '#8f9aa8');
    g.addColorStop(1, '#4a5461');
    ctx.fillStyle = g;
    ctx.fillRect(bx, -h / 2, end, h + E);
    ctx.fillStyle = '#6d7886';
    ctx.fillRect(bx, -h / 2, end, h);
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.fillRect(bx + (sx < 0 ? 0.6 : end - 1.6), -h / 2 + 1, 1, h - 2);
  }
  for (const b of books) {
    const { bw, bh, col, y0 } = b;
    const wy = y0 + bh; // 手前の 面の 上の はし
    // --- 手前の 面 ---
    if (spine > 0) {
      // 背表紙：まん中が 明るく、はしが 暗い（丸い 背）
      const g = ctx.createLinearGradient(b.x, 0, b.x + bw, 0);
      g.addColorStop(0, css(mixRgb(col, BLACK, 0.45)));
      g.addColorStop(0.35, css(mixRgb(col, WHITE, 0.16)));
      g.addColorStop(0.7, css(col));
      g.addColorStop(1, css(mixRgb(col, BLACK, 0.5)));
      ctx.fillStyle = g;
      rr(ctx, b.x + 0.3, wy - 1, bw - 0.6, E + 1, 1.2);
      ctx.fill();
      if (bw > 8) {
        // 題名の ラベルと、図書室の 分類シール
        ctx.fillStyle = 'rgba(250,244,225,0.9)';
        ctx.fillRect(b.x + 2, wy + 1.6, bw - 4, 3.4);
        ctx.fillStyle = 'rgba(60,45,25,0.6)';
        ctx.fillRect(b.x + 3, wy + 2.6, bw - 6, 0.6);
        ctx.fillRect(b.x + 3, wy + 3.8, (bw - 6) * 0.6, 0.5);
        ctx.fillStyle = b.label < 0.5 ? '#f4f1e8' : '#f7d54a';
        ctx.fillRect(b.x + bw / 2 - 2, wy + E - 4.4, 4, 2.6);
      } else {
        ctx.fillStyle = 'rgba(255,240,200,0.7)';
        ctx.fillRect(b.x + bw / 2 - 0.4, wy + 2, 0.8, E - 6);
      }
    } else {
      // 小口（ページの 束が 見える）と、両がわの 表紙
      ctx.fillStyle = css(mixRgb(col, BLACK, 0.25));
      ctx.fillRect(b.x + 0.3, wy - 1, bw - 0.6, E + 1);
      const g = ctx.createLinearGradient(b.x, 0, b.x + bw, 0);
      g.addColorStop(0, '#d9cdb0');
      g.addColorStop(0.5, '#f6f0dc');
      g.addColorStop(1, '#cfc3a4');
      ctx.fillStyle = g;
      ctx.fillRect(b.x + 1.4, wy - 1, bw - 2.8, E);
      ctx.strokeStyle = 'rgba(130,112,80,0.35)';
      ctx.lineWidth = 0.3;
      ctx.beginPath();
      for (let k = b.x + 2.4; k < b.x + bw - 1.6; k += 1.2) {
        ctx.moveTo(k, wy);
        ctx.lineTo(k, wy + E - 1);
      }
      ctx.stroke();
    }
    // 下ほど 暗い（机に 近い ところ）
    const ag = ctx.createLinearGradient(0, wy, 0, wy + E);
    ag.addColorStop(0, 'rgba(0,0,0,0)');
    ag.addColorStop(0.6, 'rgba(0,0,0,0.06)');
    ag.addColorStop(1, 'rgba(0,0,0,0.38)');
    ctx.fillStyle = ag;
    ctx.fillRect(b.x, wy, bw, E);
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; // 本と 本の あいだ
    ctx.fillRect(b.x + bw - 0.45, wy, 0.9, E);
  }
  for (const b of books) {
    const { bw, bh, col, y0 } = b;
    // --- 上の 面（天）：表紙の あいだに ページの 束 ---
    ctx.fillStyle = css(mixRgb(col, WHITE, 0.08));
    rr(ctx, b.x + 0.3, y0, bw - 0.6, bh, 1.6);
    ctx.fill();
    if (bw > 5) {
      const px = b.x + 1.5;
      const pw = bw - 3;
      const py = spine > 0 ? y0 + 1.2 : y0 + 2.6;
      const phh = bh - 3.8;
      const pg = ctx.createLinearGradient(px, 0, px + pw, 0);
      pg.addColorStop(0, '#e9dfc6');
      pg.addColorStop(0.5, '#fdf9ea');
      pg.addColorStop(1, '#e4d9bd');
      ctx.fillStyle = pg;
      ctx.fillRect(px, py, pw, phh);
      ctx.strokeStyle = 'rgba(140,120,85,0.3)';
      ctx.lineWidth = 0.3;
      ctx.beginPath();
      for (let k = px + 1; k < px + pw - 0.5; k += 1.3) {
        ctx.moveTo(k, py + 0.6);
        ctx.lineTo(k, py + phh - 0.6);
      }
      ctx.stroke();
      ctx.fillStyle = css(mixRgb(col, BLACK, 0.3)); // 花ぎれ（背の はしの 布）
      ctx.fillRect(b.x + 1.2, spine > 0 ? y0 + bh - 2.6 : y0 + 1, bw - 2.4, 1.6);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; // となりの 本との すき間
    ctx.fillRect(b.x + bw - 0.5, y0, 0.8, bh);
    ctx.fillStyle = css(mixRgb(col, WHITE, 0.45), 0.85); // 左から 光が 当たる 表紙の はし
    ctx.fillRect(b.x + 0.5, y0 + 0.6, 0.7, bh - 1.2);
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; // 上の 面と 手前の 面の 角
    ctx.fillRect(b.x + 0.6, y0 + bh - 0.5, bw - 1.2, 0.7);
  }
}

/** ぶあつい 辞書（ねかせて ある）。布ばりの 表紙・金の 箔おし・手前に 見える ページの 厚み・しおりひも */
export function drawDict(ctx, res, w, h) {
  const E = 8; // 厚み（手前に 見える ぶん）
  const cw = w - 2;
  const ch = h - 2;
  const x0 = -w / 2;
  const y0 = -h / 2;
  softShape(ctx, res, () => rr(ctx, x0, y0 + E, cw, ch, 4), 8, 7, 5, 'rgba(0,0,0,0.36)');
  softShape(ctx, res, () => rr(ctx, x0, y0 + E, cw, ch, 4), 2, 2.5, 2, 'rgba(0,0,0,0.45)');
  // 下の 表紙
  ctx.fillStyle = '#46101a';
  rr(ctx, x0, y0 + E, cw, ch, 3.5);
  ctx.fill();
  // ページの 束（手前の 面）：細い 紙の 線が かさなって いる
  const py = y0 + ch - 4;
  const pg = ctx.createLinearGradient(0, py, 0, py + E + 2.6);
  pg.addColorStop(0, '#fbf6e4');
  pg.addColorStop(0.7, '#e6dcc0');
  pg.addColorStop(1, '#bfb393');
  ctx.fillStyle = pg;
  rr(ctx, x0 + 6, py, cw - 8, E + 2.6, 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(125,108,75,0.4)';
  ctx.lineWidth = 0.3;
  ctx.beginPath();
  for (let k = 0; k < 6; k++) {
    ctx.moveTo(x0 + 7, py + 4.6 + k * 1.05);
    ctx.lineTo(x0 + cw - 3, py + 4.6 + k * 1.05);
  }
  ctx.stroke();
  // 背（左の はし）：丸みの ある 布
  const sg = ctx.createLinearGradient(x0, 0, x0 + 8, 0);
  sg.addColorStop(0, '#3d0d16');
  sg.addColorStop(0.5, '#7c1f2d');
  sg.addColorStop(1, '#55141e');
  ctx.fillStyle = sg;
  rr(ctx, x0, y0 + ch - 6, 8, E + 6, 3);
  ctx.fill();
  // しおりひも
  ctx.strokeStyle = '#d2453a';
  ctx.lineWidth = 1.3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(w * 0.12, py + E + 1);
  ctx.quadraticCurveTo(w * 0.17, py + E + 9, w * 0.07, py + E + 13);
  ctx.stroke();
  // 上の 表紙（布ばり）
  const g = ctx.createLinearGradient(x0, y0, x0 + cw, y0 + ch);
  g.addColorStop(0, '#9a2a3b');
  g.addColorStop(1, '#6a1823');
  ctx.fillStyle = g;
  rr(ctx, x0, y0, cw, ch, 3.5);
  ctx.fill();
  ctx.save();
  rr(ctx, x0, y0, cw, ch, 3.5);
  ctx.clip();
  const rand = mulberry(97);
  ctx.fillStyle = '#000';
  for (let i = 0; i < 260; i++) {
    ctx.globalAlpha = 0.04 + rand() * 0.07;
    ctx.fillRect(x0 + rand() * cw, y0 + rand() * ch, 0.7, 0.7);
  }
  ctx.globalAlpha = 1;
  // 背と みぞ
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(x0, y0, 7.5, ch);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(x0 + 7.5, y0, 0.9, ch);
  // 手前の 角は 少し 暗い（表紙が 丸く 下がる）
  const eg = ctx.createLinearGradient(0, y0 + ch - 5, 0, y0 + ch);
  eg.addColorStop(0, 'rgba(0,0,0,0)');
  eg.addColorStop(1, 'rgba(0,0,0,0.3)');
  ctx.fillStyle = eg;
  ctx.fillRect(x0, y0 + ch - 5, cw, 5);
  ctx.restore();
  // 金の 箔おし（わくと 題名）
  ctx.strokeStyle = '#e3c26a';
  ctx.lineWidth = 1.1;
  ctx.strokeRect(x0 + 12, y0 + 5, cw - 17, ch - 11);
  ctx.lineWidth = 0.4;
  ctx.strokeRect(x0 + 13.8, y0 + 6.8, cw - 20.6, ch - 14.6);
  ctx.fillStyle = '#e8c96f';
  ctx.fillRect(x0 + 19, -h * 0.2, cw - 31, 3.6);
  ctx.fillRect(x0 + 24, -h * 0.02, cw - 41, 2.4);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; // 左上の 角に 光
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(x0 + 1, y0 + ch - 6);
  ctx.lineTo(x0 + 1, y0 + 4);
  ctx.quadraticCurveTo(x0 + 1, y0 + 1, x0 + 4, y0 + 1);
  ctx.lineTo(x0 + cw - 5, y0 + 1);
  ctx.stroke();
}

/** 彫刻刀の みぞ（図工室）。V字に ほった あと：左の かべは かげ、右の かべは 光が 当たる。両はしは 細く なる */
export function drawGroove(ctx, g) {
  const wd = g.width ?? 12;
  const dx = g.x2 - g.x1;
  const dy = g.y2 - g.y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  // 光は 左から → みぞの 中で、光の ほうを 向いた かべが 明るい
  const lit = nx < 0 ? 1 : -1;
  const taper = (half, off = 0) => {
    const n = 14;
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const k = Math.sin(Math.PI * Math.min(1, Math.max(0, t)) ** 0.9) ** 0.35;
      const x = g.x1 + dx * t + nx * (half * k + off);
      const y = g.y1 + dy * t + ny * (half * k + off);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let i = n; i >= 0; i--) {
      const t = i / n;
      const k = Math.sin(Math.PI * t ** 0.9) ** 0.35;
      ctx.lineTo(g.x1 + dx * t - nx * (half * k - off), g.y1 + dy * t - ny * (half * k - off));
    }
    ctx.closePath();
  };
  ctx.fillStyle = 'rgba(58,32,12,0.78)';
  taper(wd * 0.46);
  ctx.fill();
  ctx.fillStyle = 'rgba(236,196,140,0.5)'; // 光の 当たる かべ（ほりたての 明るい 木）
  taper(wd * 0.17, -lit * wd * 0.24);
  ctx.fill();
  ctx.fillStyle = 'rgba(20,10,2,0.55)'; // 谷の 底
  taper(wd * 0.07, 0);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,236,205,0.4)'; // ふちの めくれ
  ctx.lineWidth = 0.9;
  taper(wd * 0.5);
  ctx.stroke();
}

// ---------- 立って いる 置物（理科室）と 包丁 ----------
// 立って いる ものは、横から 見た 形を 画面の 上むきに かく。足もとが (0, 0)。r＝当たる 丸の 半径。
// dir＝かげが のびる 向き（光は 左の まどから。画面が 回って いたら かげも 回る）
// part＝'shade' なら 机に おちる かげだけ、'body' なら 本体だけ（消しゴムと 奥から 順に かく ため、かげは 先に かく）

/** 立って いる ものの かげ。sil()＝立って いる 形の パス（上が マイナス）を 机の 上に たおして ぼかす */
function castShadow(ctx, res, sil, dir, len, alpha, blur) {
  softShape(
    ctx,
    res,
    () => {
      ctx.transform(1, 0, -dir[0] * len, -dir[1] * len, 0, 0);
      sil();
    },
    0,
    0,
    blur,
    `rgba(0,0,0,${alpha})`,
  );
}

/** 足もとの こい かげ（ここが 当たる 場所） */
function contactShadow(ctx, res, rx, ry, dir, alpha = 0.5) {
  softShape(
    ctx,
    res,
    () => {
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    },
    dir[0] * 3,
    dir[1] * 3 + 1.2,
    2.5,
    `rgba(0,0,0,${alpha})`,
  );
}

/** 丸い つつの 明暗（左から 光）。x0〜x1 の よこ向きの グラデーション */
function cyl(ctx, x0, x1, stops) {
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}
const CHROME = [[0, '#474e57'], [0.16, '#98a2ad'], [0.34, '#fbfcfd'], [0.5, '#a7b0ba'], [0.7, '#59626c'], [0.9, '#8d96a0'], [1, '#434a52']];
const BRASS = [[0, '#5e4409'], [0.18, '#c2952a'], [0.38, '#fde893'], [0.56, '#c8982a'], [0.84, '#7a5910'], [1, '#553d09']];
const IRON = [[0, '#12161a'], [0.28, '#5f6873'], [0.5, '#39414a'], [1, '#0e1114']];

function ell(ctx, x, y, rx, ry, a0 = 0, a1 = Math.PI * 2, ccw = false) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, a0, a1, ccw);
}

/** ガスバーナー（ほのおは 別に かく）：鋳物の 丸い 台・クロムの つつ・真ちゅうの ねじ 2つ・ホースの 口 */
export function drawBurner(ctx, res, r, dir, { part } = {}) {
  const top = -r * 2.3;
  const bw = r * 0.3;
  const bt = r * 0.24; // 台の 厚み
  const ey = r * 0.42;
  if (part !== 'body') {
    castShadow(
      ctx,
      res,
      () => {
        ctx.beginPath();
        ctx.rect(-bw, top, bw * 2, -top);
        ctx.rect(-bw * 1.5, -r * 1.3, bw * 3, r * 0.9);
        ctx.rect(-r * 0.95, -bt * 1.6, r * 1.9, bt * 1.6);
      },
      dir,
      0.78,
      0.4,
      2.5,
    );
    contactShadow(ctx, res, r * 1.1, ey * 1.15, dir, 0.55);
  }
  if (part === 'shade') return;
  // 台：よこの 面
  ctx.fillStyle = cyl(ctx, -r * 1.05, r * 1.05, IRON);
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.05, ey, 0, 0, Math.PI);
  ctx.lineTo(-r * 1.05, -bt);
  ctx.lineTo(r * 1.05, -bt);
  ctx.closePath();
  ctx.fill();
  // 台：上の 面（左上が 明るい）
  const tg = ctx.createRadialGradient(-r * 0.45, -bt - ey * 0.35, 1, 0, -bt, r * 1.1);
  tg.addColorStop(0, '#7b8591');
  tg.addColorStop(0.5, '#454d57');
  tg.addColorStop(1, '#262b31');
  ctx.fillStyle = tg;
  ell(ctx, 0, -bt, r * 1.05, ey);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.3)';
  ctx.lineWidth = 0.9;
  ell(ctx, 0, -bt, r * 1.02, ey * 0.96, Math.PI * 0.95, Math.PI * 1.6);
  ctx.stroke();
  // つつの 根もとの ふくらみ と、その かげ
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ell(ctx, r * 0.1, -bt + 1, r * 0.62, ey * 0.55);
  ctx.fill();
  ctx.fillStyle = cyl(ctx, -r * 0.5, r * 0.5, IRON);
  ctx.beginPath();
  ctx.ellipse(0, -bt - r * 0.02, r * 0.5, ey * 0.48, 0, 0, Math.PI);
  ctx.lineTo(-r * 0.36, -bt - r * 0.3);
  ctx.lineTo(r * 0.36, -bt - r * 0.3);
  ctx.closePath();
  ctx.fill();
  // つつ（クロムめっき）
  ctx.fillStyle = cyl(ctx, -bw, bw, CHROME);
  ctx.fillRect(-bw, top, bw * 2, -top - bt - r * 0.28);
  ctx.fillStyle = '#15191d';
  ell(ctx, 0, top, bw, bw * 0.4);
  ctx.fill();
  ctx.strokeStyle = 'rgba(235,240,245,0.95)';
  ctx.lineWidth = 1;
  ctx.stroke();
  // ねじ 2つ（下＝ガス、上＝空気。真ちゅうで、すべり止めの きざみ つき）
  for (const [yc, hw, hh] of [
    [-r * 0.68, bw * 1.55, r * 0.3],
    [-r * 1.14, bw * 1.42, r * 0.27],
  ]) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ell(ctx, 0, yc + hh / 2 + 1.2, hw * 0.95, hw * 0.32);
    ctx.fill();
    ctx.fillStyle = cyl(ctx, -hw, hw, BRASS);
    ctx.beginPath();
    ctx.ellipse(0, yc + hh / 2, hw, hw * 0.3, 0, 0, Math.PI);
    ctx.lineTo(-hw, yc - hh / 2);
    ctx.lineTo(hw, yc - hh / 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(70,50,5,0.4)';
    ctx.lineWidth = 0.45;
    ctx.beginPath();
    for (let x = -hw + 1; x < hw; x += 1.5) {
      ctx.moveTo(x, yc - hh / 2 + 0.6);
      ctx.lineTo(x, yc + hh / 2 + 0.4);
    }
    ctx.stroke();
    ctx.fillStyle = '#f7e08a';
    ell(ctx, 0, yc - hh / 2, hw, hw * 0.3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(110,80,10,0.6)';
    ctx.lineWidth = 0.6;
    ctx.stroke();
    // ねじの 上に 出る つつ
    ctx.fillStyle = cyl(ctx, -bw, bw, CHROME);
    ctx.fillRect(-bw, yc - hh / 2 - 2.5, bw * 2, 2.5);
  }
  // ホースの 口（右へ 出て いる。ぎざぎざ つき）
  const hy = -r * 0.36;
  const hg = ctx.createLinearGradient(0, hy, 0, hy + r * 0.22);
  hg.addColorStop(0, '#e9edf1');
  hg.addColorStop(0.45, '#9aa4ae');
  hg.addColorStop(1, '#4f5760');
  ctx.fillStyle = hg;
  ctx.fillRect(bw * 0.9, hy, r * 0.66, r * 0.22);
  ctx.fillStyle = 'rgba(30,35,40,0.45)';
  for (let k = 0; k < 3; k++) ctx.fillRect(bw * 0.9 + r * 0.2 + k * r * 0.14, hy, 0.8, r * 0.22);
}

/** ガス栓：ステンレスの 座・真ちゅうの 柱・ホースの 口・黄色い コック */
export function drawGasTap(ctx, res, r, dir, { part } = {}) {
  if (part !== 'body') {
    castShadow(
      ctx,
      res,
      () => {
        ctx.beginPath();
        ctx.rect(-r * 0.45, -r * 1.7, r * 0.9, r * 1.7);
        ctx.rect(-r * 0.3, -r * 2.15, r * 1.5, r * 0.42);
      },
      dir,
      0.78,
      0.4,
      2,
    );
    contactShadow(ctx, res, r, r * 0.42, dir, 0.5);
  }
  if (part === 'shade') return;
  // 座（丸い 金ぞくの 板）
  ctx.fillStyle = '#4c555f';
  ell(ctx, 0, 0.6, r * 0.98, r * 0.38);
  ctx.fill();
  const pg = ctx.createLinearGradient(-r, 0, r, 0);
  pg.addColorStop(0, '#f1f4f7');
  pg.addColorStop(0.5, '#b3bdc7');
  pg.addColorStop(1, '#7c8791');
  ctx.fillStyle = pg;
  ell(ctx, 0, -1.8, r * 0.98, r * 0.38);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ell(ctx, r * 0.1, -1.6, r * 0.58, r * 0.22);
  ctx.fill();
  // 柱（真ちゅう）
  ctx.fillStyle = cyl(ctx, -r * 0.45, r * 0.45, BRASS);
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.14, r * 0.45, r * 0.17, 0, 0, Math.PI);
  ctx.lineTo(-r * 0.45, -r * 1.7);
  ctx.lineTo(r * 0.45, -r * 1.7);
  ctx.closePath();
  ctx.fill();
  // 六角ナット（下の ほう）
  ctx.fillStyle = cyl(ctx, -r * 0.58, r * 0.58, BRASS);
  ctx.fillRect(-r * 0.58, -r * 0.62, r * 1.16, r * 0.36);
  ctx.fillStyle = 'rgba(60,40,0,0.35)';
  ctx.fillRect(-r * 0.2, -r * 0.62, 0.7, r * 0.36);
  ctx.fillRect(r * 0.24, -r * 0.62, 0.7, r * 0.36);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(-r * 0.58, -r * 0.27, r * 1.16, 1);
  ctx.fillStyle = '#f8e493';
  ell(ctx, 0, -r * 1.7, r * 0.45, r * 0.17);
  ctx.fill();
  ctx.strokeStyle = 'rgba(110,80,10,0.6)';
  ctx.lineWidth = 0.6;
  ctx.stroke();
  // ホースを つなぐ 口（ななめ下へ）
  ctx.save();
  ctx.translate(-r * 0.3, -r * 0.95);
  ctx.rotate(0.5);
  const ng = ctx.createLinearGradient(0, -r * 0.15, 0, r * 0.15);
  ng.addColorStop(0, '#fbe58e');
  ng.addColorStop(0.5, '#c2952a');
  ng.addColorStop(1, '#6a4d0b');
  ctx.fillStyle = ng;
  ctx.fillRect(-r * 1.15, -r * 0.15, r * 1.15, r * 0.3);
  ctx.fillStyle = 'rgba(60,40,0,0.4)';
  for (let k = 0; k < 3; k++) ctx.fillRect(-r * 1.05 + k * r * 0.2, -r * 0.15, 0.7, r * 0.3);
  ctx.restore();
  // コック（黄色い レバー。厚みが ある）
  ctx.fillStyle = '#9c6f08';
  rr(ctx, -r * 0.3, -r * 2.15 + 2.4, r * 1.5, r * 0.4, r * 0.16);
  ctx.fill();
  const lg = ctx.createLinearGradient(0, -r * 2.15, 0, -r * 1.75);
  lg.addColorStop(0, '#fff09a');
  lg.addColorStop(0.5, '#fbd02a');
  lg.addColorStop(1, '#e2a90c');
  ctx.fillStyle = lg;
  rr(ctx, -r * 0.3, -r * 2.15, r * 1.5, r * 0.4, r * 0.16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(130,90,5,0.7)';
  ctx.lineWidth = 0.7;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillRect(-r * 0.12, -r * 2.09, r * 1.15, 0.9);
  ctx.fillStyle = '#7a5206';
  ell(ctx, 0, -r * 1.95, r * 0.15, r * 0.15);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ell(ctx, -r * 0.04, -r * 1.99, r * 0.05, r * 0.05);
  ctx.fill();
}

/** ガラスを 通った 光（かげの 中の 明るい ところ） */
function caustic(ctx, res, dir, dist, rx, ry, color) {
  softShape(
    ctx,
    res,
    () => {
      ctx.beginPath();
      ctx.ellipse(dir[0] * dist, dir[1] * dist, rx, ry, Math.atan2(dir[1], dir[0]), 0, Math.PI * 2);
    },
    0,
    0,
    3,
    color,
  );
}

/** ビーカー：ガラスの つつ（はしほど こく 見える）・水・目もり・そそぎ口 */
export function drawBeaker(ctx, res, r, dir, { part } = {}) {
  const top = -r * 2.1;
  const ey = r * 0.24;
  const lv = top * 0.5;
  const body = () => {
    ctx.beginPath();
    ctx.moveTo(-r, top);
    ctx.lineTo(-r, 0);
    ctx.ellipse(0, 0, r, ey, 0, Math.PI, 0, true);
    ctx.lineTo(r, top);
    ctx.ellipse(0, top, r, ey, 0, 0, Math.PI, true);
    ctx.closePath();
  };
  if (part !== 'body') {
    castShadow(
      ctx,
      res,
      () => {
        ctx.beginPath();
        ctx.rect(-r, top, r * 2, -top);
      },
      dir,
      0.78,
      0.2,
      3,
    );
    caustic(ctx, res, dir, r * 0.75, r * 0.6, r * 0.3, 'rgba(160,220,255,0.55)');
    contactShadow(ctx, res, r * 1.02, ey * 1.2, dir, 0.4);
  }
  if (part === 'shade') return;
  // 奥の ガラス
  ctx.fillStyle = 'rgba(205,228,246,0.14)';
  body();
  ctx.fill();
  // 水（はしが こく、まん中が うすい）
  ctx.save();
  body();
  ctx.clip();
  const wg = ctx.createLinearGradient(-r, 0, r, 0);
  wg.addColorStop(0, 'rgba(30,120,215,0.8)');
  wg.addColorStop(0.28, 'rgba(95,180,250,0.55)');
  wg.addColorStop(0.62, 'rgba(120,195,255,0.5)');
  wg.addColorStop(1, 'rgba(30,110,200,0.78)');
  ctx.fillStyle = wg;
  ctx.fillRect(-r, lv, r * 2, -lv + ey);
  ctx.fillStyle = 'rgba(15,80,170,0.38)'; // 底は こく 見える
  ell(ctx, 0, 0, r * 0.95, ey * 0.92);
  ctx.fill();
  ctx.restore();
  // 水面
  const sg = ctx.createLinearGradient(-r, 0, r, 0);
  sg.addColorStop(0, 'rgba(235,248,255,0.95)');
  sg.addColorStop(1, 'rgba(150,205,250,0.9)');
  ctx.fillStyle = sg;
  ell(ctx, 0, lv, r * 0.96, ey * 0.92);
  ctx.fill();
  ctx.strokeStyle = 'rgba(50,130,215,0.7)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  // ガラスの かべ：はしほど 白く・こく 見える
  ctx.save();
  body();
  ctx.clip();
  let g = ctx.createLinearGradient(-r, 0, -r * 0.55, 0);
  g.addColorStop(0, 'rgba(255,255,255,0.7)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-r, top - ey, r * 0.45, -top + ey * 2);
  g = ctx.createLinearGradient(r * 0.55, 0, r, 0);
  g.addColorStop(0, 'rgba(90,135,180,0)');
  g.addColorStop(1, 'rgba(70,115,165,0.6)');
  ctx.fillStyle = g;
  ctx.fillRect(r * 0.55, top - ey, r * 0.45, -top + ey * 2);
  ctx.restore();
  ctx.strokeStyle = 'rgba(130,172,210,0.95)';
  ctx.lineWidth = 1.2;
  body();
  ctx.stroke();
  // 底の あつい ガラス
  ctx.strokeStyle = 'rgba(240,248,255,0.85)';
  ctx.lineWidth = 1.6;
  ell(ctx, 0, -0.6, r * 0.93, ey * 0.86, Math.PI * 0.12, Math.PI * 0.88);
  ctx.stroke();
  // 口（ふちが 丸く 広がる）と そそぎ口
  ctx.strokeStyle = 'rgba(232,244,254,0.98)';
  ctx.lineWidth = 2.1;
  ell(ctx, 0, top, r, ey);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(110,155,200,0.65)';
  ctx.lineWidth = 0.7;
  ell(ctx, 0, top + 0.6, r * 0.9, ey * 0.8);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(232,244,254,0.98)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-r * 0.92, top - ey * 0.45);
  ctx.quadraticCurveTo(-r * 1.3, top - ey * 0.9, -r * 1.02, top + ey * 0.35);
  ctx.stroke();
  // 目もり（白い 線）
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  for (let i = 1; i <= 4; i++) {
    const y = top * (i / 5);
    ctx.moveTo(r * 0.3, y + 1.5);
    ctx.lineTo(r * (i % 2 ? 0.74 : 0.58), y);
  }
  ctx.stroke();
  // てり（たてに 長い 光）
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  rr(ctx, -r * 0.74, top * 0.9, r * 0.14, -top * 0.66, r * 0.07);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  rr(ctx, r * 0.62, top * 0.78, r * 0.07, -top * 0.42, r * 0.04);
  ctx.fill();
}

/** 三角フラスコ：細い 首・広い 底・緑の 液 */
export function drawFlask(ctx, res, r, dir, { part } = {}) {
  const nw = r * 0.3;
  const top = -r * 2.6;
  const neckEnd = -r * 1.75;
  const ey = r * 0.22;
  const lv = -r * 0.85;
  const body = () => {
    ctx.beginPath();
    ctx.moveTo(-nw, top);
    ctx.lineTo(-nw, neckEnd);
    ctx.lineTo(-r, -r * 0.06);
    ctx.ellipse(0, -r * 0.03, r, ey, 0, Math.PI, 0, true);
    ctx.lineTo(nw, neckEnd);
    ctx.lineTo(nw, top);
    ctx.ellipse(0, top, nw, nw * 0.36, 0, 0, Math.PI, true);
    ctx.closePath();
  };
  if (part !== 'body') {
    castShadow(
      ctx,
      res,
      () => {
        ctx.beginPath();
        ctx.moveTo(-nw, top);
        ctx.lineTo(-nw, neckEnd);
        ctx.lineTo(-r, 0);
        ctx.lineTo(r, 0);
        ctx.lineTo(nw, neckEnd);
        ctx.lineTo(nw, top);
        ctx.closePath();
      },
      dir,
      0.78,
      0.22,
      3,
    );
    caustic(ctx, res, dir, r * 0.55, r * 0.62, r * 0.3, 'rgba(150,245,190,0.55)');
    contactShadow(ctx, res, r * 1.02, ey * 1.2, dir, 0.4);
  }
  if (part === 'shade') return;
  ctx.fillStyle = 'rgba(205,228,246,0.14)';
  body();
  ctx.fill();
  // 液
  const wl = nw + ((r - nw) * (lv - neckEnd)) / -neckEnd; // 液面の 半分の はば
  ctx.save();
  body();
  ctx.clip();
  const wg = ctx.createLinearGradient(-r, 0, r, 0);
  wg.addColorStop(0, 'rgba(20,150,85,0.85)');
  wg.addColorStop(0.3, 'rgba(80,215,135,0.6)');
  wg.addColorStop(0.65, 'rgba(110,230,160,0.55)');
  wg.addColorStop(1, 'rgba(20,140,80,0.82)');
  ctx.fillStyle = wg;
  ctx.fillRect(-r * 1.1, lv, r * 2.2, -lv + ey + 2);
  ctx.fillStyle = 'rgba(10,105,60,0.35)';
  ell(ctx, 0, -r * 0.03, r * 0.94, ey * 0.9);
  ctx.fill();
  ctx.restore();
  const sg = ctx.createLinearGradient(-wl, 0, wl, 0);
  sg.addColorStop(0, 'rgba(225,255,235,0.95)');
  sg.addColorStop(1, 'rgba(140,235,175,0.9)');
  ctx.fillStyle = sg;
  ell(ctx, 0, lv, wl * 0.95, (ey * wl) / r);
  ctx.fill();
  ctx.strokeStyle = 'rgba(25,150,90,0.7)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  // ガラスの かべ（右は 暗く、左は 明るい）
  ctx.strokeStyle = 'rgba(70,115,165,0.55)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(nw - 1, top + 2);
  ctx.lineTo(nw - 1, neckEnd);
  ctx.lineTo(r - 2.2, -r * 0.1);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(130,172,210,0.95)';
  ctx.lineWidth = 1.2;
  body();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(240,248,255,0.85)';
  ctx.lineWidth = 1.6;
  ell(ctx, 0, -r * 0.03 - 0.6, r * 0.93, ey * 0.86, Math.PI * 0.12, Math.PI * 0.88);
  ctx.stroke();
  // 口（ふちの 丸み）
  ctx.strokeStyle = 'rgba(232,244,254,0.98)';
  ctx.lineWidth = 2;
  ell(ctx, 0, top, nw * 1.22, nw * 0.44);
  ctx.stroke();
  // てり（首から かたへ）
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-nw * 0.45, top * 0.92);
  ctx.lineTo(-nw * 0.45, neckEnd);
  ctx.lineTo(-r * 0.62, -r * 0.5);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(r * 0.45, -r * 0.75);
  ctx.lineTo(r * 0.66, -r * 0.4);
  ctx.stroke();
}

/** 包丁（ねかせて ある。上から 見た 絵）。x の − がわが 持つところ。持つところは 丸く、刃は うすい */
export function drawKnife(ctx, res, w, h) {
  const hl = w * 0.36; // 持つところの 長さ
  const x0 = -w / 2;
  const bx = x0 + hl + 3;
  const blade = () => {
    ctx.beginPath();
    ctx.moveTo(bx, -h / 2);
    ctx.lineTo(w / 2 - h * 0.6, -h / 2);
    ctx.quadraticCurveTo(w / 2, -h / 2, w / 2, -h * 0.35);
    ctx.quadraticCurveTo(w / 2 - h * 0.8, h / 2, w / 2 - h * 2, h / 2);
    ctx.lineTo(bx, h / 2);
    ctx.closePath();
  };
  // かげ：持つところは 厚いので こく・遠く、刃は うすいので 近く
  softShape(ctx, res, () => rr(ctx, x0, -h * 0.32, hl + 4, h * 0.64, h * 0.25), 3.5, 5, 3, 'rgba(0,0,0,0.45)');
  softShape(ctx, res, blade, 1.5, 2.2, 1.6, 'rgba(0,0,0,0.38)');
  // 持つところ（木。丸みが ある）
  const hg = ctx.createLinearGradient(0, -h * 0.32, 0, h * 0.32);
  hg.addColorStop(0, '#3a2413');
  hg.addColorStop(0.3, '#8a5d38');
  hg.addColorStop(0.5, '#6b4526');
  hg.addColorStop(1, '#2c1a0d');
  ctx.fillStyle = hg;
  rr(ctx, x0, -h * 0.32, hl, h * 0.64, h * 0.25);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,225,190,0.35)';
  rr(ctx, x0 + 3, -h * 0.2, hl - 7, h * 0.09, h * 0.04);
  ctx.fill();
  for (const k of [0.3, 0.7]) {
    ctx.fillStyle = '#8e969e';
    ell(ctx, x0 + hl * k, 0, h * 0.1, h * 0.1);
    ctx.fill();
    ctx.fillStyle = '#f3f5f7';
    ell(ctx, x0 + hl * k - h * 0.03, -h * 0.03, h * 0.045, h * 0.045);
    ctx.fill();
  }
  // つば（金ぞく）
  const tg = ctx.createLinearGradient(0, -h * 0.4, 0, h * 0.4);
  tg.addColorStop(0, '#6d7680');
  tg.addColorStop(0.35, '#eef1f4');
  tg.addColorStop(1, '#5d666f');
  ctx.fillStyle = tg;
  ctx.fillRect(x0 + hl - 2, -h * 0.4, 5, h * 0.8);
  // 刃：みね（上）は 厚く 暗い、刃先（下）は みがかれて 明るい
  const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  g.addColorStop(0, '#7f8a95');
  g.addColorStop(0.18, '#c9d0d7');
  g.addColorStop(0.55, '#aeb7c0');
  g.addColorStop(0.62, '#f6f8fa');
  g.addColorStop(1, '#dfe4e9');
  ctx.fillStyle = g;
  blade();
  ctx.fill();
  ctx.strokeStyle = 'rgba(70,80,90,0.65)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.save();
  blade();
  ctx.clip();
  // 刃の 面に うつる 光（ななめの 帯）
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath();
  ctx.moveTo(bx + (w / 2 - bx) * 0.3, -h / 2);
  ctx.lineTo(bx + (w / 2 - bx) * 0.42, -h / 2);
  ctx.lineTo(bx + (w / 2 - bx) * 0.3, h / 2);
  ctx.lineTo(bx + (w / 2 - bx) * 0.18, h / 2);
  ctx.closePath();
  ctx.fill();
  // 切刃の さかいめ
  ctx.strokeStyle = 'rgba(90,100,110,0.45)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(bx, h * 0.12);
  ctx.lineTo(w / 2 - h * 1.3, h * 0.12);
  ctx.stroke();
  ctx.restore();
}

/**
 * 牛乳びん（給食の 200mL の ガラスびん）。fill＝牛乳の 量（1＝いっぱい・0.4＝のみかけ）。
 * cap＝false だと ふた（紫の フードと 紙の ふた）が ない
 */
export function drawMilkBottle(ctx, res, r, dir, { fill = 1, cap = true, part } = {}) {
  const H = r * 3.3;
  const ey = r * 0.26;
  const y1 = -H * 0.5; // 胴の 上
  const y2 = -H * 0.74; // 首の 下
  const y3 = -H * 0.92; // 口の ふくらみの 下
  const top = -H;
  const rn = r * 0.56;
  const rl = r * 0.68;
  const eyl = (ey * rl) / r;
  const sil = () => {
    ctx.beginPath();
    ctx.moveTo(-r, y1);
    ctx.lineTo(-r, 0);
    ctx.ellipse(0, 0, r, ey, 0, Math.PI, 0, true);
    ctx.lineTo(r, y1);
    ctx.bezierCurveTo(r, y1 + (y2 - y1) * 0.62, rn, y2 - (y2 - y1) * 0.5, rn, y2);
    ctx.lineTo(rn, y3 + 1.5);
    ctx.quadraticCurveTo(rl, y3 + 1, rl, y3 - 1);
    ctx.lineTo(rl, top);
    ctx.ellipse(0, top, rl, eyl, 0, 0, Math.PI, true);
    ctx.lineTo(-rl, y3 - 1);
    ctx.quadraticCurveTo(-rl, y3 + 1, -rn, y3 + 1.5);
    ctx.lineTo(-rn, y2);
    ctx.bezierCurveTo(-rn, y2 - (y2 - y1) * 0.5, -r, y1 + (y2 - y1) * 0.62, -r, y1);
    ctx.closePath();
  };
  // 高さ y での びんの 半径
  const radAt = (y) => {
    if (y >= y1) return r;
    if (y <= y2) return rn;
    const t = (y1 - y) / (y1 - y2);
    return r + (rn - r) * t * t * (3 - 2 * t);
  };
  const lv = -H * 0.86 * fill; // 牛乳の 面
  const lr = radAt(lv) * 0.93;

  if (part !== 'body') {
    castShadow(ctx, res, sil, dir, 0.8, 0.26, 3);
    if (fill < 0.7) caustic(ctx, res, dir, r * 1.5, r * 0.5, r * 0.22, 'rgba(255,255,255,0.4)');
    contactShadow(ctx, res, r * 1.04, ey * 1.25, dir, 0.5);
  }
  if (part === 'shade') return;

  // 奥の ガラス
  ctx.fillStyle = 'rgba(206,228,240,0.3)';
  sil();
  ctx.fill();

  // 牛乳（丸い びんなので 左が 明るく、右が かげ）
  ctx.save();
  sil();
  ctx.clip();
  if (fill < 1) {
    // のんだ あとの 白い まく
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.fillRect(-r, y2, r * 2, lv - y2);
  }
  const mg = ctx.createLinearGradient(-r, 0, r, 0);
  mg.addColorStop(0, '#c9ced2');
  mg.addColorStop(0.1, '#f4f5f4');
  mg.addColorStop(0.3, '#ffffff');
  mg.addColorStop(0.58, '#f6f2e8');
  mg.addColorStop(0.84, '#d9d3c5');
  mg.addColorStop(1, '#aaa598');
  ctx.fillStyle = mg;
  ctx.fillRect(-r, lv, r * 2, -lv + ey + 1);
  // 底の 丸みの かげ
  const bg = ctx.createLinearGradient(0, -r * 0.5, 0, ey);
  bg.addColorStop(0, 'rgba(120,112,95,0)');
  bg.addColorStop(1, 'rgba(120,112,95,0.4)');
  ctx.fillStyle = bg;
  ctx.fillRect(-r, -r * 0.5, r * 2, r * 0.5 + ey + 1);
  ctx.restore();
  // 牛乳の 面
  if (fill < 1) {
    ctx.fillStyle = '#fffdf5';
    ell(ctx, 0, lv, lr, (ey * lr) / r);
    ctx.fill();
    ctx.strokeStyle = 'rgba(150,145,128,0.7)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }

  // びんに 刷って ある 青い 字と 線
  ctx.save();
  sil();
  ctx.clip();
  const ink = 'rgba(28,84,170,0.9)';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.1;
  for (const y of [y1 * 0.9, y1 * 0.26]) {
    ell(ctx, 0, y - ey * 0.5, r * 0.99, ey, Math.PI * 0.14, Math.PI * 0.86);
    ctx.stroke();
  }
  ctx.fillStyle = ink;
  ctx.font = `900 ${r * 0.62}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.save();
  ctx.translate(0, y1 * 0.56 + ey * 0.35);
  ctx.scale(0.84, 1);
  ctx.fillText('牛乳', 0, 0);
  ctx.restore();
  // ガラスの かべ：はしほど 白く・こく 見える
  let g = ctx.createLinearGradient(-r, 0, -r * 0.6, 0);
  g.addColorStop(0, 'rgba(255,255,255,0.75)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-r, top - eyl, r * 0.4, H + eyl + ey);
  g = ctx.createLinearGradient(r * 0.5, 0, r, 0);
  g.addColorStop(0, 'rgba(70,95,120,0)');
  g.addColorStop(1, 'rgba(60,85,112,0.5)');
  ctx.fillStyle = g;
  ctx.fillRect(r * 0.5, top - eyl, r * 0.5, H + eyl + ey);
  // 首も 丸い：右がわに かげ
  g = ctx.createLinearGradient(rn * 0.3, 0, rn, 0);
  g.addColorStop(0, 'rgba(70,95,120,0)');
  g.addColorStop(1, 'rgba(60,85,112,0.35)');
  ctx.fillStyle = g;
  ctx.fillRect(rn * 0.3, y3, rn * 0.7, y2 - y3);
  ctx.restore();

  ctx.strokeStyle = 'rgba(112,150,186,0.95)';
  ctx.lineWidth = 1.1;
  sil();
  ctx.stroke();
  // 底の あつい ガラス
  ctx.strokeStyle = 'rgba(240,248,255,0.8)';
  ctx.lineWidth = 1.5;
  ell(ctx, 0, -0.5, r * 0.93, ey * 0.86, Math.PI * 0.12, Math.PI * 0.88);
  ctx.stroke();

  if (cap) {
    // 紫の フード（うすい ビニール）：口に かぶさって、下が ひだに なる
    const hb = y3 + 3.5;
    const hr = rl * 1.07;
    const hood = () => {
      ctx.beginPath();
      ctx.moveTo(-hr, top);
      const n = 9;
      ctx.lineTo(-hr, hb - 1);
      for (let i = 1; i <= n; i++) {
        const x0 = -hr + (hr * 2 * (i - 0.5)) / n;
        const x1 = -hr + (hr * 2 * i) / n;
        const sag = Math.sin((Math.PI * i) / n) * eyl * 0.9;
        ctx.quadraticCurveTo(x0, hb + sag + 2.2, x1, hb + sag * (i === n ? 0 : 1) - (i === n ? 1 : 0));
      }
      ctx.lineTo(hr, top);
      ctx.ellipse(0, top, hr, eyl * 1.07, 0, 0, Math.PI, true);
      ctx.closePath();
    };
    const hg = ctx.createLinearGradient(-hr, 0, hr, 0);
    hg.addColorStop(0, 'rgba(84,62,170,0.92)');
    hg.addColorStop(0.3, 'rgba(168,150,238,0.9)');
    hg.addColorStop(0.62, 'rgba(112,88,200,0.92)');
    hg.addColorStop(1, 'rgba(62,44,136,0.95)');
    ctx.fillStyle = hg;
    hood();
    ctx.fill();
    // ひだの すじ
    ctx.strokeStyle = 'rgba(40,26,104,0.45)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    for (let i = 1; i < 9; i++) {
      const x = -hr + (hr * 2 * i) / 9;
      ctx.moveTo(x * 0.96, top + eyl * 0.9);
      ctx.lineTo(x, hb + Math.sin((Math.PI * i) / 9) * eyl * 0.9);
    }
    ctx.stroke();
    // 上の 面（ぴんと はった ビニールの 下に 紙の ふたが すけて 見える）
    const tg = ctx.createLinearGradient(-hr, top - eyl, hr, top + eyl);
    tg.addColorStop(0, '#cfc4f6');
    tg.addColorStop(1, '#8a74d6');
    ctx.fillStyle = tg;
    ell(ctx, 0, top, hr, eyl * 1.07);
    ctx.fill();
    ctx.strokeStyle = 'rgba(52,36,120,0.6)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 0.9;
    ell(ctx, 0, top, hr * 0.66, eyl * 0.7);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ell(ctx, -hr * 0.38, top - eyl * 0.3, hr * 0.24, eyl * 0.2);
    ctx.fill();
  } else {
    // 口（あつい ガラスの ふち）と 中
    ctx.fillStyle = 'rgba(150,180,205,0.4)';
    ell(ctx, 0, top, rl * 0.8, eyl * 0.8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(236,246,254,0.98)';
    ctx.lineWidth = 2.4;
    ell(ctx, 0, top, rl * 0.93, eyl * 0.93);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(105,145,185,0.75)';
    ctx.lineWidth = 0.7;
    ell(ctx, 0, top, rl * 1.02, eyl * 1.04);
    ctx.stroke();
    // 口の ふくらみ
    ctx.strokeStyle = 'rgba(245,250,255,0.75)';
    ctx.lineWidth = 1.2;
    ell(ctx, 0, y3 + 0.5, rl * 0.98, eyl, Math.PI * 0.1, Math.PI * 0.9);
    ctx.stroke();
  }

  // てり（たてに 長い 光）
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  rr(ctx, -r * 0.76, y1 * 0.94, r * 0.13, -y1 * 0.8, r * 0.065);
  ctx.fill();
  rr(ctx, -rn * 0.72, y3 + 2.5, rn * 0.2, (y2 - y3) * 0.8, rn * 0.1);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.32)';
  rr(ctx, r * 0.66, y1 * 0.8, r * 0.07, -y1 * 0.5, r * 0.035);
  ctx.fill();
}
