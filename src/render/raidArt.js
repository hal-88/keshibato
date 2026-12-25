// レイドのボスの絵（ケシキング＝raidBoss、ネリゴン＝neriBoss、ギュイーン＝denkiBoss、コクバーン＝kokubanBoss）と かけら。config/raid.js の look.art の名前で呼ばれる。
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

// ---- ギュイーン（電動消しゴム） ----
const DENKI = { w: 98, h: 46, r: 21 };

// 体の 形。chunk … かけら（0＝うしろが ちぎれた・1＝すこし 欠けた）
function denkiPath(ctx, chunk) {
  const { w, h, r } = DENKI;
  if (chunk == null) return rr(ctx, -w / 2, -h / 2, w, h, r);
  const back = chunk ? [[-46, 23], [-49, 10], [-41, 4], [-48, -8], [-43, -23]] : [[-38, 23], [-45, 14], [-34, 6], [-43, -3], [-33, -11], [-40, -23]];
  ctx.beginPath();
  ctx.moveTo(w / 2 - r, -h / 2);
  ctx.arc(w / 2 - r, -h / 2 + r, r, -Math.PI / 2, 0);
  ctx.arc(w / 2 - r, h / 2 - r, r, 0, Math.PI / 2);
  for (const [x, y] of back) ctx.lineTo(x, y);
  ctx.closePath();
}

// 顔の 画面（まっ黒な 板に 光る 目）。sleep … ねている（育つ 前の かけら）
function denkiFace(ctx, worn, sleep) {
  const panic = worn >= 0.75;
  const angry = worn >= 0.4 && !panic;
  const glow = sleep ? '#5f86a8' : panic ? '#a8ecff' : angry ? '#ff6a45' : '#ffe14a';
  rr(ctx, -31, -16, 52, 31, 9);
  fill(ctx, '#0d1a2c');
  rr(ctx, -29.5, -14.5, 49, 28, 8);
  const g = ctx.createLinearGradient(0, -15, 0, 14);
  g.addColorStop(0, '#2a3f5e');
  g.addColorStop(0.4, '#16263d');
  g.addColorStop(1, '#0f1b2e');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.save();
  ctx.translate(-5, 0);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (!sleep) {
    ctx.shadowColor = glow;
    ctx.shadowBlur = 5;
  }
  for (const sx of [-1, 1]) {
    const x = sx * 11.5;
    if (sleep) {
      path(ctx, [[x - 5.5, -2], [x + 5.5, -2]]);
      line(ctx, glow, 2.6);
    } else if (panic) {
      // ぐるぐる 目
      ctx.beginPath();
      for (let k = 0; k <= 26; k++) {
        const a = k * 0.5;
        const q = 0.4 + k * 0.21;
        const p = [x + Math.cos(a) * q, -4 + Math.sin(a) * q];
        if (k) ctx.lineTo(...p);
        else ctx.moveTo(...p);
      }
      line(ctx, glow, 1.6);
    } else {
      path(ctx, [[x - sx * 7, -2.6], [x + sx * 7, angry ? -11 : -9], [x + sx * 6, -0.6], [x - sx * 3.6, 1]], true);
      fill(ctx, glow);
    }
  }
  // 口：電気の ギザギザ
  const m = sleep ? [[-4, 7], [4, 7]] : panic ? [[-9, 8], [-6, 5.5], [-3, 9], [0, 5.5], [3, 9], [6, 5.5], [9, 8]] : [[-12, 5], [-8, 9.5], [-4, 5.5], [0, 10], [4, 5.5], [8, 9.5], [12, 5]];
  path(ctx, m);
  line(ctx, glow, 2.1);
  ctx.restore();
  // 画面の てかり
  ctx.save();
  rr(ctx, -29.5, -14.5, 49, 28, 8);
  ctx.clip();
  path(ctx, [[-29, -15], [-15, -15], [-25, 14], [-39, 14]], true);
  fill(ctx, 'rgba(255,255,255,0.09)');
  // われた 画面
  if (panic) {
    path(ctx, [[20, -12], [12, -7], [14, -1], [7, 3]]);
    line(ctx, 'rgba(220,240,255,0.75)', 1);
    path(ctx, [[12, -7], [5, -9]]);
    line(ctx, 'rgba(220,240,255,0.75)', 1);
  }
  ctx.restore();
}

function denkiBody(ctx, look, worn, chunk) {
  const { h } = DENKI;
  ctx.save();
  denkiPath(ctx, chunk);
  ctx.clip();
  // 白い 消しゴムの 先っぽ（けずれるほど 黒ずむ）
  const t = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  t.addColorStop(0, '#ffffff');
  t.addColorStop(0.5, look.body);
  t.addColorStop(1, '#cfc7b2');
  ctx.fillStyle = t;
  ctx.fillRect(28, -h / 2, 24, h);
  ctx.lineCap = 'round';
  for (const y of [-26, -14, -2, 10, 22]) {
    ctx.beginPath();
    ctx.moveTo(33, y + 9);
    ctx.quadraticCurveTo(42, y + 6, 50, y - 3);
    line(ctx, 'rgba(120,108,90,0.3)', 1.6);
  }
  const d = ctx.createRadialGradient(50, 0, 0, 50, 0, 12 + 12 * worn);
  d.addColorStop(0, `rgba(66,60,58,${0.35 + 0.4 * worn})`);
  d.addColorStop(1, 'rgba(66,60,58,0)');
  ctx.fillStyle = d;
  ctx.fillRect(24, -h / 2, 28, h);
  // モーターの 胴
  const b = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  b.addColorStop(0, '#6fb6ee');
  b.addColorStop(0.28, '#2f84cf');
  b.addColorStop(0.7, look.sleeve);
  b.addColorStop(1, '#123f6e');
  ctx.fillStyle = b;
  ctx.fillRect(-52, -h / 2, 76, h);
  // 黄色と 黒の しましま（注意の もよう）
  ctx.save();
  ctx.beginPath();
  ctx.rect(-52, h / 2 - 6.5, 76, 7);
  ctx.clip();
  ctx.fillStyle = '#f6c62e';
  ctx.fillRect(-52, h / 2 - 7, 76, 8);
  for (let x = -56; x < 26; x += 9) {
    path(ctx, [[x, 24], [x + 4.5, 24], [x + 9, 15], [x + 4.5, 15]], true);
    fill(ctx, '#2a2f38');
  }
  ctx.restore();
  // 空気の あな
  for (const y of [-9, -3, 3, 9]) {
    rr(ctx, -45, y - 1.4, 10, 2.8, 1.4);
    fill(ctx, 'rgba(8,24,44,0.75)');
  }
  // 銀の わ
  const s = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  s.addColorStop(0, '#f7f9fb');
  s.addColorStop(0.45, '#aab4bf');
  s.addColorStop(0.6, '#e6ebf0');
  s.addColorStop(1, '#6d7883');
  ctx.fillStyle = s;
  ctx.fillRect(23, -h / 2, 7, h);
  ctx.fillStyle = 'rgba(30,40,52,0.55)';
  ctx.fillRect(22.4, -h / 2, 1.2, h);
  ctx.fillRect(29.6, -h / 2, 1.2, h);
  ctx.fillRect(26, -h / 2, 0.8, h);
  // すりきず
  ctx.lineJoin = 'round';
  for (const [at, pts] of [[0.2, [[-20, -22], [-14, -18.5], [-7, -20]]], [0.4, [[8, -23], [12, -18], [18, -19]]], [0.6, [[-49, 12], [-40, 14], [-36, 19]]]]) {
    if (worn < at) continue;
    path(ctx, pts);
    line(ctx, 'rgba(232,240,248,0.75)', 1.5);
  }
  if (chunk != null) {
    denkiPath(ctx, chunk);
    line(ctx, 'rgba(255,255,255,0.5)', 4.5);
  }
  ctx.restore();
  denkiPath(ctx, chunk);
  ctx.lineJoin = 'round';
  line(ctx, 'rgba(14,34,58,0.75)', 2);
  // 電気が もれて いる
  if (worn >= 0.75) {
    ctx.lineCap = 'round';
    for (const pts of [[[-50, -16], [-56, -21], [-53, -24], [-60, -29]], [[36, 20], [40, 26], [44, 24], [48, 31]]]) {
      path(ctx, pts);
      line(ctx, '#f2b81e', 3);
      path(ctx, pts);
      line(ctx, '#fff6c0', 1.2);
    }
  }
}

// ---- コクバーン（黒板消し） ----
const KOKU = { w: 96, h: 54 };
const KOKU_CHUNK = [
  [[-38, -27], [40, -27], [48, -19], [48, 14], [39, 19], [41, 27], [-6, 27], [-13, 18], [-22, 27], [-41, 27], [-48, 18], [-48, -2], [-40, -9], [-48, -17]],
  [[-41, -27], [41, -27], [48, -20], [48, 20], [41, 27], [-30, 27], [-37, 20], [-48, 19], [-48, -20]],
];
const kokuPath = (ctx, chunk) => (chunk == null ? rr(ctx, -KOKU.w / 2, -KOKU.h / 2, KOKU.w, KOKU.h, 9) : path(ctx, KOKU_CHUNK[chunk], true));

function kokuBody(ctx, look, worn, chunk) {
  const { w, h } = KOKU;
  ctx.save();
  kokuPath(ctx, chunk);
  ctx.clip();
  // フェルト（たての すじ）
  ctx.fillStyle = look.body;
  ctx.fillRect(-w / 2, -h / 2, w, h);
  for (let x = -w / 2 + 2; x < w / 2; x += 4.6) {
    ctx.fillStyle = 'rgba(255,255,255,0.13)';
    ctx.fillRect(x, -h / 2, 1.7, h);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(x + 2.4, -h / 2, 1.2, h);
  }
  // フェルトに ついた チョークの 粉（けずれるほど ふえる）
  const dust = [[-46, 6, 13, '255,255,255'], [46, -10, 12, '255,214,224'], [-12, 28, 16, '255,255,255'], [34, 27, 13, '255,240,170'], [-44, -24, 11, '255,240,170'], [18, -28, 13, '255,255,255']];
  dust.forEach(([x, y, r, c], i) => {
    const q = r * (0.8 + 0.7 * worn) * (i % 2 ? 1 : 1.1);
    const g = ctx.createRadialGradient(x, y, 0, x, y, q);
    g.addColorStop(0, `rgba(${c},0.85)`);
    g.addColorStop(1, `rgba(${c},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - q, y - q, q * 2, q * 2);
  });
  // 上の 木の 板
  rr(ctx, -40, -20, 80, 40, 6);
  fill(ctx, 'rgba(20,16,20,0.35)');
  rr(ctx, -41, -21.5, 80, 40, 6);
  const g = ctx.createLinearGradient(0, -21, 0, 19);
  g.addColorStop(0, '#eeb274');
  g.addColorStop(0.5, '#d98a4a');
  g.addColorStop(1, look.sleeve);
  ctx.fillStyle = g;
  ctx.fill();
  line(ctx, 'rgba(84,40,14,0.75)', 1.6);
  ctx.save();
  rr(ctx, -41, -21.5, 80, 40, 6);
  ctx.clip();
  // 木目
  for (const [y, k] of [[-8, 2], [3, -2.5], [12, 2]]) {
    ctx.beginPath();
    ctx.moveTo(-42, y);
    ctx.bezierCurveTo(-20, y + k * 1.6, 12, y - k * 1.6, 40, y + k);
    line(ctx, 'rgba(120,60,20,0.28)', 1.1);
  }
  // 手を 通す バンド（はちまき みたいに 上に まく）
  ctx.fillStyle = '#f3ead6';
  ctx.fillRect(-42, -19.5, 82, 7.4);
  ctx.fillStyle = 'rgba(120,90,60,0.35)';
  ctx.fillRect(-42, -12.6, 82, 1.2);
  ctx.setLineDash([3, 2.6]);
  path(ctx, [[-40, -17.6], [38, -17.6]]);
  line(ctx, 'rgba(178,60,50,0.75)', 0.9);
  path(ctx, [[-40, -14.2], [38, -14.2]]);
  line(ctx, 'rgba(178,60,50,0.75)', 0.9);
  ctx.setLineDash([]);
  ctx.restore();
  for (const x of [-35.5, 33.5]) {
    circle(ctx, x, -15.8, 3);
    fill(ctx, '#cfd5db');
    line(ctx, '#5d6670', 1);
  }
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const c of CRACKS) {
    if (worn < c.at) continue;
    path(ctx, c.pts);
    line(ctx, 'rgba(255,248,236,0.8)', 1.5);
  }
  if (chunk != null) {
    kokuPath(ctx, chunk);
    line(ctx, 'rgba(255,255,255,0.5)', 5);
  }
  ctx.restore();
  kokuPath(ctx, chunk);
  ctx.lineJoin = 'round';
  line(ctx, 'rgba(26,24,34,0.8)', 2);
}

// チョークの ひげ（白と ピンク）
function kokuChalk(ctx) {
  for (const [sx, c, e] of [[-1, '#fffefa', '#cfcabd'], [1, '#ffc4d2', '#d98ea2']]) {
    ctx.save();
    ctx.translate(sx * 25.5, 6.5);
    ctx.rotate(sx * 0.3);
    rr(ctx, -8.5, -2.7, 17, 5.4, 2);
    fill(ctx, c);
    line(ctx, 'rgba(60,40,40,0.65)', 1.1);
    rr(ctx, sx < 0 ? -8.5 : 5.6, -2.7, 2.9, 5.4, 1.2);
    fill(ctx, e);
    ctx.restore();
  }
}

export const RAID_ART = {
  denkiShard(ctx, s, look) {
    const g = look.grow || 0;
    ctx.save();
    ctx.scale(s.w / DENKI.w, s.h / DENKI.h);
    denkiBody(ctx, look, g ? 0 : 0.2, g < 2 ? g : null);
    denkiFace(ctx, 0, !g);
    if (g >= 3) {
      ctx.translate(-5, 2);
      crown(ctx, 0);
    }
    ctx.restore();
  },
  denkiBoss(ctx, s, look, tv) {
    const worn = Math.max(0, Math.min(1, tv?.worn ?? 0));
    ctx.save();
    ctx.scale(s.w / DENKI.w, s.h / DENKI.h);
    denkiBody(ctx, look, worn, null);
    denkiFace(ctx, worn, false);
    ctx.restore();
  },
  kokubanShard(ctx, s, look) {
    const g = look.grow || 0;
    ctx.save();
    ctx.scale(s.w / KOKU.w, s.h / KOKU.h);
    kokuBody(ctx, look, g ? 0 : 0.3, g < 2 ? g : null);
    ctx.translate(-1, 3);
    if (g) face(ctx, 0);
    else sleepyEyes(ctx, 13, -4, 5);
    if (g) kokuChalk(ctx);
    if (g >= 3) crown(ctx, 0);
    ctx.restore();
  },
  kokubanBoss(ctx, s, look, tv) {
    const worn = Math.max(0, Math.min(1, tv?.worn ?? 0));
    ctx.save();
    ctx.scale(s.w / KOKU.w, s.h / KOKU.h);
    kokuBody(ctx, look, worn, null);
    ctx.translate(-1, 3);
    kokuChalk(ctx);
    face(ctx, worn);
    ctx.restore();
  },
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
