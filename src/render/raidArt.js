// レイドのボスの絵（ケシキング＝raidBoss、ネリゴン＝neriBoss）。config/raid.js の look.art の名前で呼ばれる。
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

// ---- ネリゴン（ねりけしの かいじゅう） ----
const GOO = { light: '#c4ecd9', mid: '#8fd0b4', dark: '#55a98a', edge: '#2f7f68' };

// ぐにゃっと した 丸。k＝大きさ、sag＝けずれるほど いびつに なる
function gooPath(ctx, r, sag = 0) {
  const n = 48;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const q = r * (0.985 + 0.016 * Math.sin(a * 5 + 0.6) + 0.016 * Math.sin(a * 3 + 1.4) + sag * 0.045 * Math.sin(a * 7 + 2));
    if (i) ctx.lineTo(Math.cos(a) * q, Math.sin(a) * q);
    else ctx.moveTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  ctx.closePath();
}

function gooFill(ctx, r) {
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r * 1.08);
  g.addColorStop(0, GOO.light);
  g.addColorStop(0.55, GOO.mid);
  g.addColorStop(1, GOO.dark);
  ctx.fillStyle = g;
  ctx.fill();
}

// 頭の つの 2本と 背びれ。ねって つまみ上げた 形。けずれるほど へたる
function gooHorns(ctx, r, worn) {
  const k = 1 - 0.45 * worn;
  for (const [a, w, h, bend] of [[-Math.PI / 2 - 0.62, 7.5, 15, -5], [-Math.PI / 2 + 0.62, 7.5, 15, 5], [-Math.PI / 2, 5.5, 9, 0]]) {
    ctx.save();
    ctx.rotate(a + Math.PI / 2 + Math.sign(bend) * worn * 0.35);
    ctx.translate(0, -r * 0.88);
    ctx.beginPath();
    ctx.moveTo(-w, 4);
    ctx.quadraticCurveTo(-w * 0.5, -h * 0.4 * k, bend * 0.9, -h * k);
    ctx.quadraticCurveTo(w * 0.7, -h * 0.35 * k, w, 4);
    ctx.closePath();
    fill(ctx, bend ? GOO.light : GOO.mid);
    line(ctx, GOO.edge, 1.4);
    ctx.restore();
  }
}

// ねばーっと した 口（けずれるほど 大きく ゆがむ）と 目
function gooFace(ctx, worn) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const panic = worn >= 0.75;
  const angry = worn >= 0.4 && !panic;
  for (const sx of [-1, 1]) {
    const x = sx * 12;
    // 目：左右で 大きさが ちがう
    const er = (sx < 0 ? 7 : 5.6) * (panic ? 1.12 : 1);
    circle(ctx, x, -7, er);
    fill(ctx, '#fff');
    line(ctx, INK, 1.5);
    circle(ctx, x + (panic ? 0 : 1), panic ? -7 : -5.8, panic ? 1.6 : 2.7);
    fill(ctx, angry ? '#c4261d' : INK);
    circle(ctx, x + (panic ? 0 : 0.2), panic ? -7.5 : -6.8, 0.8);
    fill(ctx, '#fff');
    if (!panic) {
      // 上の まぶた：ふつうは ねむそう、怒ると つり目
      ctx.save();
      circle(ctx, x, -7, er + 0.6);
      ctx.clip();
      const t = angry ? 3.4 : 0.8;
      path(ctx, [[x - 9, -17], [x + 9, -17], [x + 9, sx > 0 ? -9.5 - t : -9.5 + t * 0.6], [x - 9, sx > 0 ? -9.5 + t * 0.6 : -9.5 - t]], true);
      fill(ctx, GOO.dark);
      line(ctx, INK, 1.3);
      ctx.restore();
    }
  }
  // 口
  const open = panic ? 10 : angry ? 8.5 : 7;
  ctx.beginPath();
  if (panic) {
    ctx.ellipse(0, 11, 8, open * 0.75, 0, 0, Math.PI * 2);
  } else {
    ctx.moveTo(-14, 5);
    ctx.quadraticCurveTo(0, 8.5, 14, 4);
    ctx.quadraticCurveTo(11, 5 + open * 1.7, 0, 6 + open * 1.7);
    ctx.quadraticCurveTo(-11, 5 + open * 1.7, -14, 5);
    ctx.closePath();
  }
  fill(ctx, '#1f4a40');
  ctx.save();
  ctx.clip();
  // した と 口の 中の 糸
  ctx.beginPath();
  ctx.ellipse(1, 19, 7, 5, 0, 0, Math.PI * 2);
  fill(ctx, '#ef8f9a');
  ctx.beginPath();
  for (const x of [-7, 5]) {
    ctx.moveTo(x, 3);
    ctx.quadraticCurveTo(x + 1.4, 11, x - 0.4, 21);
  }
  line(ctx, GOO.light, 1.9);
  ctx.restore();
  ctx.beginPath();
  if (panic) ctx.ellipse(0, 11, 8, open * 0.75, 0, 0, Math.PI * 2);
  else {
    ctx.moveTo(-14, 5);
    ctx.quadraticCurveTo(0, 8.5, 14, 4);
    ctx.quadraticCurveTo(11, 5 + open * 1.7, 0, 6 + open * 1.7);
    ctx.quadraticCurveTo(-11, 5 + open * 1.7, -14, 5);
    ctx.closePath();
  }
  line(ctx, INK, 1.5);
  if (panic) {
    for (const [x, y, k] of [[-24, -10, 1], [23, -13, 0.85]]) {
      ctx.beginPath();
      ctx.moveTo(x, y - 5 * k);
      ctx.quadraticCurveTo(x + 4 * k, y + k, x, y + 3 * k);
      ctx.quadraticCurveTo(x - 4 * k, y + k, x, y - 5 * k);
      fill(ctx, '#6cc3f2');
      line(ctx, 'rgba(30,90,140,0.7)', 0.8);
    }
  }
}

// ---- ボスの かけら（みんなが 使える 消しゴム）。look.grow＝0〜3（たおした 回数で 育つ。形と 強さは 同じ）----
// 0：欠けた かたまり → 1：欠けが 少し → 2：小さい ボス → 3：王冠つき
const KESHI_CHUNK = [
  [[-44, -14], [-33, -22], [-27, -29], [9, -29], [15, -19], [25, -23], [33, -14], [44, -10], [44, 19], [36, 29], [2, 29], [-6, 23], [-17, 29], [-31, 29], [-35, 17], [-44, 12]],
  [[-44, -22], [-37, -29], [24, -29], [30, -21], [44, -17], [44, 21], [36, 29], [-24, 29], [-30, 23], [-44, 21]],
];

// ねむそうな 目（育つ 前）
function sleepyEyes(ctx, dx, y, r) {
  ctx.lineCap = 'round';
  for (const sx of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(sx * dx, y, r, 0.15 * Math.PI, 0.85 * Math.PI);
    line(ctx, INK, 2.4);
  }
  ctx.beginPath();
  ctx.arc(0, y + r * 1.5, r * 0.55, 0.1 * Math.PI, 0.9 * Math.PI);
  line(ctx, INK, 2);
}

// ねりけしの かたまり。bites＝ちぎれた あと [角度, 深さ, はば]
function gooLump(ctx, r, bites) {
  const n = 60;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    let q = r * (0.985 + 0.02 * Math.sin(a * 5 + 0.6) + 0.02 * Math.sin(a * 3 + 1.4));
    for (const [b, d, w] of bites) {
      const g = Math.atan2(Math.sin(a - b), Math.cos(a - b)) / w;
      q -= r * d * Math.exp(-g * g);
    }
    if (i) ctx.lineTo(Math.cos(a) * q, Math.sin(a) * q);
    else ctx.moveTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  ctx.closePath();
}

export const RAID_ART = {
  keshiShard(ctx, s, look) {
    const g = look.grow || 0;
    const w = 88;
    const h = 58;
    ctx.save();
    ctx.scale(s.w / w, s.h / h); // ボスと 同じ 大きさで かいて 小さくする
    const body = () => (KESHI_CHUNK[g] ? path(ctx, KESHI_CHUNK[g], true) : rr(ctx, -w / 2, -h / 2, w, h, 10));
    body();
    const c = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    c.addColorStop(0, '#fffdf6');
    c.addColorStop(0.5, look.body);
    c.addColorStop(1, '#d8cfba');
    ctx.fillStyle = c;
    ctx.fill();
    ctx.save();
    ctx.clip();
    if (g < 2) wornCorners(ctx, w, h, g ? 0.25 : 0.6);
    cape(ctx, w, h, look, 0);
    // 欠けた ふちの 明るい 面（ちぎれた 断面）
    if (g < 2) {
      body();
      line(ctx, 'rgba(255,255,255,0.75)', 6);
      if (!g) {
        ctx.lineCap = 'round';
        path(ctx, [[9, -29], [5, -20], [10, -13], [6, -6]]);
        line(ctx, 'rgba(60,46,40,0.6)', 1.8);
      }
    }
    ctx.restore();
    body();
    ctx.lineJoin = 'round';
    line(ctx, 'rgba(58,38,30,0.7)', 2.4);
    if (g) face(ctx, 0);
    else sleepyEyes(ctx, 13, -10, 5);
    if (g >= 3) crown(ctx, 0);
    ctx.restore();
  },
  neriShard(ctx, s, look) {
    const g = look.grow || 0;
    const r = 37;
    const bites = [[[-0.75, 0.2, 0.3], [2.5, 0.16, 0.26], [0.75, 0.1, 0.2]], [[-0.7, 0.1, 0.24]], [], []][g];
    ctx.save();
    ctx.scale(s.radius / r, s.radius / r);
    if (g >= 2) gooHorns(ctx, r, 0);
    gooLump(ctx, r, bites);
    gooFill(ctx, r);
    ctx.save();
    ctx.clip();
    ctx.lineCap = 'round';
    for (const [x, y, q, a] of [[-19, 20, 13, 0.5], [21, 17, 11, -0.6], [-25, -8, 9, 1.3], [25, -14, 9, -1.2]]) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(-q, 0);
      ctx.quadraticCurveTo(0, -q * 0.7, q, 0);
      line(ctx, 'rgba(38,110,88,0.5)', 1.9);
      ctx.restore();
    }
    ctx.beginPath();
    ctx.ellipse(-r * 0.42, -r * 0.62, r * 0.26, r * 0.1, -0.6, 0, Math.PI * 2);
    fill(ctx, 'rgba(255,255,255,0.7)');
    ctx.restore();
    gooLump(ctx, r, bites);
    line(ctx, GOO.edge, 2.4);
    if (g) gooFace(ctx, 0);
    else sleepyEyes(ctx, 12, -5, 5);
    if (g >= 3) {
      ctx.translate(0, -13);
      ctx.scale(0.85, 0.85);
      crown(ctx, 0);
    }
    ctx.restore();
  },
  neriBoss(ctx, s, look, tv) {
    const worn = Math.max(0, Math.min(1, tv?.worn ?? 0));
    const r = s.radius;
    ctx.save();
    gooHorns(ctx, r, worn);
    gooPath(ctx, r, worn);
    gooFill(ctx, r);
    ctx.save();
    ctx.clip();
    // ねった すじ（うずまき）
    ctx.lineCap = 'round';
    for (const [x, y, w, a] of [[-19, 20, 13, 0.5], [21, 17, 11, -0.6], [-25, -8, 9, 1.3], [25, -14, 9, -1.2]]) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(-w, 0);
      ctx.quadraticCurveTo(0, -w * 0.7, w, 0);
      line(ctx, 'rgba(38,110,88,0.5)', 1.6);
      ctx.beginPath();
      ctx.moveTo(-w, 2);
      ctx.quadraticCurveTo(0, -w * 0.7 + 2, w, 2);
      line(ctx, 'rgba(255,255,255,0.5)', 1.5);
      ctx.restore();
    }
    // えんぴつの 黒い よごれ（けずれるほど こくなる）
    for (const [x, y, q] of [[-14, 27, 8], [27, 6, 7], [-29, 7, 6], [10, 29, 6], [16, -27, 6], [-12, -27, 5]]) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, q * (1 + worn * 0.6));
      g.addColorStop(0, `rgba(52,58,60,${0.16 + 0.34 * worn})`);
      g.addColorStop(1, 'rgba(52,58,60,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-r * 1.1, -r * 1.1, r * 2.2, r * 2.2);
    }
    // つや
    ctx.beginPath();
    ctx.ellipse(-r * 0.42, -r * 0.62, r * 0.26, r * 0.1, -0.6, 0, Math.PI * 2);
    fill(ctx, 'rgba(255,255,255,0.7)');
    ctx.restore();
    gooPath(ctx, r, worn);
    line(ctx, GOO.edge, 1.8);
    gooFace(ctx, worn);
    ctx.restore();
  },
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
