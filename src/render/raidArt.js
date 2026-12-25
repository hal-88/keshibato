// レイドのボス「ケシキング」の絵。raid.js の look.art の名前で呼ばれる。
// 中心が (0, 0)、長い向きが よこ（x）。上から見たところ。
// tv.worn＝けずれぐあい（0＝新品、1＝けずりきった）。体力がへるほど、こわい顔 → あせった顔に。

import { roundRectPath } from './drawEraser.js';

const rr = (ctx, x, y, w, h, r) => {
  ctx.beginPath();
  roundRectPath(ctx, x, y, w, h, r);
};
const circle = (ctx, x, y, r) => {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
};
const fill = (ctx, color) => {
  ctx.fillStyle = color;
  ctx.fill();
};
const line = (ctx, color, w) => {
  ctx.lineWidth = w;
  ctx.strokeStyle = color;
  ctx.stroke();
};
const path = (ctx, pts, close = false) => {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  if (close) ctx.closePath();
};

const INK = '#3a2a24';
const GOLD = '#f2c230';

// ひび（けずれるほど 1本ずつ ふえる）
const CRACKS = [
  { at: 0.2, pts: [[-44, -12], [-36, -9], [-33, -14], [-26, -10]] },
  { at: 0.4, pts: [[44, -6], [37, -8], [34, -3], [27, -5]] },
  { at: 0.6, pts: [[-30, 29], [-27, 21], [-31, 17], [-26, 11]] },
  { at: 0.8, pts: [[24, -29], [26, -21], [22, -17], [27, -11], [24, -7]] },
];

// 角の けずれた あと（黒ずみ）。worn が大きいほど 広がる
function wornCorners(ctx, w, h, worn) {
  for (const [sx, sy, k] of [[-1, -1, 1], [1, 1, 0.9], [1, -1, 0.75], [-1, 1, 0.6]]) {
    const r = (7 + 21 * worn) * k;
    const g = ctx.createRadialGradient(sx * w / 2, sy * h / 2, 0, sx * w / 2, sy * h / 2, r);
    g.addColorStop(0, `rgba(66,60,58,${0.3 + 0.35 * worn})`);
    g.addColorStop(1, 'rgba(66,60,58,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-w / 2, -h / 2, w, h);
  }
}

// 紫の カバー（王様の マント）。けずれると すそが やぶれる
function cape(ctx, w, h, look, worn) {
  const top = 9;
  const n = 8;
  const pts = [[-w / 2, h / 2], [-w / 2, top]];
  for (let i = 1; i < n; i++) {
    const rip = worn > 0.35 ? (i % 2 ? 1 : -0.35) * 9 * (worn - 0.35) * (1 + 0.5 * Math.sin(i * 2.7)) : 0;
    pts.push([-w / 2 + (w * i) / n, top + rip]);
  }
  pts.push([w / 2, top], [w / 2, h / 2]);
  path(ctx, pts, true);
  const g = ctx.createLinearGradient(0, top, 0, h / 2);
  g.addColorStop(0, '#8d4cba');
  g.addColorStop(0.55, look.sleeve);
  g.addColorStop(1, '#552375');
  ctx.fillStyle = g;
  ctx.fill();
  // 金の ふちどり
  path(ctx, pts.slice(1, -1));
  line(ctx, '#9a6d10', 4.4);
  path(ctx, pts.slice(1, -1));
  line(ctx, GOLD, 2.8);
  // ひし形の もよう
  ctx.globalAlpha *= 0.55;
  for (const x of [-34, -17, 0, 17, 34]) {
    path(ctx, [[x, 18], [x + 3, 21.5], [x, 25], [x - 3, 21.5]], true);
    fill(ctx, GOLD);
  }
}

function crown(ctx, worn) {
  ctx.save();
  // けずれるほど かたむく
  ctx.translate(2 * worn, -20 + 2 * worn);
  ctx.rotate(0.16 * worn);
  const pts = [[-17, 5], [-20, -11], [-10.5, -3.5], [0, -15], [10.5, -3.5], [20, -11], [17, 5]];
  ctx.save();
  ctx.translate(1.5, 2.5);
  path(ctx, pts, true);
  fill(ctx, 'rgba(50,30,10,0.25)');
  ctx.restore();
  path(ctx, pts, true);
  const g = ctx.createLinearGradient(-18, -14, 18, 6);
  g.addColorStop(0, '#ffe98a');
  g.addColorStop(0.45, GOLD);
  g.addColorStop(1, '#c98d12');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineJoin = 'round';
  line(ctx, '#8a5c0c', 1.6);
  rr(ctx, -17, 1.5, 34, 4.5, 1.5);
  fill(ctx, '#d99c18');
  line(ctx, '#8a5c0c', 1);
  for (const [x, y, r, c] of [[-20, -11, 2.3, '#e2433c'], [0, -15, 2.8, '#3d8fe0'], [20, -11, 2.3, '#e2433c']]) {
    circle(ctx, x, y, r);
    fill(ctx, c);
    line(ctx, 'rgba(60,30,10,0.6)', 0.9);
    circle(ctx, x - r * 0.3, y - r * 0.35, r * 0.32);
    fill(ctx, 'rgba(255,255,255,0.85)');
  }
  ctx.restore();
}

function face(ctx, worn) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const panic = worn >= 0.75;
  const angry = worn >= 0.4 && !panic;
  // 目
  for (const sx of [-1, 1]) {
    const x = sx * 13;
    if (panic) {
      circle(ctx, x, -5, 5.2);
      fill(ctx, '#fff');
      line(ctx, INK, 1.5);
      circle(ctx, x + 0.6, -4.6, 1.7);
      fill(ctx, INK);
    } else {
      // つり目
      path(ctx, [[x - sx * 6.5, -4.6], [x + sx * 6.5, -9], [x + sx * 5, -1.8], [x - sx * 3, -0.8]], true);
      fill(ctx, angry ? '#ffe2d6' : '#fff');
      line(ctx, INK, 1.3);
      circle(ctx, x + sx * 0.4, -3.9, 2.1);
      fill(ctx, angry ? '#c4261d' : '#7b1f1f');
    }
    // まゆ
    path(ctx, panic
      ? [[x - sx * 5, -13], [x + sx * 5, -10]]
      : [[x - sx * 7.5, -7], [x + sx * 7.5, -12]]);
    line(ctx, INK, panic ? 2 : 3);
  }
  // 口
  if (panic) {
    ctx.beginPath();
    ctx.moveTo(-8, 5);
    ctx.quadraticCurveTo(-5.5, 1.5, -2.7, 4.5);
    ctx.quadraticCurveTo(0, 7.5, 2.7, 4.5);
    ctx.quadraticCurveTo(5.5, 1.5, 8, 5);
    line(ctx, INK, 2);
    // あせ
    for (const [x, y, k] of [[-25, -7, 1], [25.5, -10, 0.85], [27, 1, 0.65]]) {
      ctx.beginPath();
      ctx.moveTo(x, y - 5 * k);
      ctx.quadraticCurveTo(x + 4 * k, y + 1 * k, x, y + 3 * k);
      ctx.quadraticCurveTo(x - 4 * k, y + 1 * k, x, y - 5 * k);
      fill(ctx, '#6cc3f2');
      line(ctx, 'rgba(30,90,140,0.7)', 0.8);
    }
  } else if (angry) {
    // 歯を くいしばる
    rr(ctx, -9.5, 0.6, 19, 6, 2);
    fill(ctx, '#fff');
    line(ctx, INK, 1.6);
    ctx.beginPath();
    for (const x of [-4.8, 0, 4.8]) {
      ctx.moveTo(x, 0.8);
      ctx.lineTo(x, 6.4);
    }
    ctx.moveTo(-9, 3.6);
    ctx.lineTo(9, 3.6);
    line(ctx, INK, 0.9);
  } else {
    // にやり
    ctx.beginPath();
    ctx.moveTo(-10, 0.8);
    ctx.quadraticCurveTo(0, 3.4, 10.5, -0.6);
    ctx.quadraticCurveTo(6, 7.6, -1, 6.8);
    ctx.quadraticCurveTo(-7.5, 5.8, -10, 0.8);
    fill(ctx, '#6b1d24');
    line(ctx, INK, 1.4);
    path(ctx, [[-7, 1.9], [-4.6, 2.3], [-5.6, 4.8]], true);
    fill(ctx, '#fff');
    path(ctx, [[4.6, 1.6], [7.3, 0.7], [6.6, 3.7]], true);
    fill(ctx, '#fff');
  }
}

export const RAID_ART = {
  raidBoss(ctx, s, look, tv) {
    const worn = Math.max(0, Math.min(1, tv?.worn ?? 0));
    const { w, h } = s;
    // 本体（けずれるほど 角が まるい）
    const r = 9 + 13 * worn;
    ctx.save();
    rr(ctx, -w / 2, -h / 2, w, h, r);
    const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    g.addColorStop(0, '#fffdf6');
    g.addColorStop(0.5, look.body);
    g.addColorStop(1, '#d8cfba');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.save();
    ctx.clip();
    wornCorners(ctx, w, h, worn);
    cape(ctx, w, h, look, worn);
    ctx.restore();
    rr(ctx, -w / 2, -h / 2, w, h, r);
    line(ctx, 'rgba(58,38,30,0.6)', 1.8);
    ctx.save();
    rr(ctx, -w / 2, -h / 2, w, h, r);
    ctx.clip();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const c of CRACKS) {
      if (worn < c.at) continue;
      path(ctx, c.pts);
      line(ctx, 'rgba(60,46,40,0.75)', 1.5);
    }
    ctx.restore();
    face(ctx, worn);
    crown(ctx, worn);
    ctx.restore();
  },
};
