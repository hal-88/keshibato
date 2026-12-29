// ガチャ限定の「とくべつ消しゴム」の絵。erasers.js の look.art の名前で呼ばれる。
// どれも、消しゴムの中心が (0, 0)、長い向きが よこ（x）。上から見たところ。
// tv はとくせいの見た目（サイコロの目・ブースト中など）。選ぶ画面では undefined のこともある。

import { roundRectPath } from './drawEraser.js';
import { T, FONT } from '../i18n.js';
import { REST, drawRolled, fibPts, ringPts, sphDots, sphPath, turn, unturn } from './roll.js';

const rr =(ctx, x, y, w, h, r) => {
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
const line = (ctx, color = 'rgba(40,30,20,0.45)', w = 1.5) => {
  ctx.lineWidth = w;
  ctx.strokeStyle = color;
  ctx.stroke();
};
const gloss = (ctx, r) => {
  const g = ctx.createLinearGradient(-r, -r, r, r);
  g.addColorStop(0, 'rgba(255,255,255,0.5)');
  g.addColorStop(0.5, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.1)');
  ctx.fillStyle = g;
  ctx.fill();
};
const eyes = (ctx, dx, y, r = 2.4, color = '#222') => {
  ctx.fillStyle = color;
  for (const sx of [-1, 1]) {
    circle(ctx, sx * dx, y, r);
    ctx.fill();
  }
  ctx.fillStyle = '#fff';
  for (const sx of [-1, 1]) {
    circle(ctx, sx * dx + r * 0.35, y - r * 0.35, r * 0.35);
    ctx.fill();
  }
};
// 4つのとげの キラッ
const sparkle = (ctx, x, y, r, color = '#fff') => {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
};
const text = (ctx, str, x, y, size, color, maxW) => {
  ctx.fillStyle = color;
  ctx.font = `800 ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y, maxW);
};
const now = () => (typeof performance !== 'undefined' ? performance.now() : 0);

/** くるくる 回る もの（ハンドスピナー・こま）の、いまの 角度。止まって いれば null */
export function whirlAngle(look, tv) {
  if (!tv) return null;
  if (look.art === 'koma') return tv.topTired ? null : now() / 60;
  if (look.art === 'spinner') return tv.spinning === false ? null : now() / (look.spinColor === 'white' ? 160 : 45); // 白は ゆっくり
  return null;
}
/** 回っている しるしの 線（立体の ときは、上の 面に かさねて かく） */
export function drawWhirl(ctx, def, a) {
  const r = def.shape.radius;
  const c = def.look.spinColor;
  ctx.lineWidth = 2;
  if (def.look.art === 'koma') {
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(0, 0, r * (0.45 + i * 0.18), a + i, a + i + 0.9);
      ctx.stroke();
    }
    return;
  }
  ctx.strokeStyle = c === 'white' ? 'rgba(179,229,252,0.9)' : c === 'gold' ? 'rgba(255,236,130,0.95)' : 'rgba(255,255,255,0.75)';
  for (let i = 0; i < 2; i++) {
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.08, a * 1.3 + i * Math.PI, a * 1.3 + i * Math.PI + 1.1);
    ctx.stroke();
  }
}

// ---- コロビー（ビー玉）の 中身：ねじれた 3まいの 羽根と 小さな あわ ----
// R＝玉の 向き（3×3。roll.js）。転がると 羽根が 回りこんで 見え方が 変わる
const VANES = [[[255, 112, 67], 0], [[255, 238, 88], (Math.PI * 2) / 3], [[139, 212, 80], (Math.PI * 4) / 3]];
const BUBBLES = [[0.14, 0.62, 0.3, 1.5], [-0.52, -0.24, 0.42, 1.2], [0.4, -0.46, -0.42, 1.3], [-0.22, 0.36, -0.58, 1.1], [0.6, 0.24, 0.26, 1]];
function drawMarbleCore(ctx, r, R) {
  const L = r * 0.68; // じくの 半分の 長さ
  const W = r * 0.52; // 羽根の はば（玉の 表面の 近くまで。転がると はしへ 回りこむ）
  const N = 16;
  const at = (x, y, z) => [R[0] * x + R[1] * y + R[2] * z, R[3] * x + R[4] * y + R[5] * z, R[6] * x + R[7] * y + R[8] * z];
  const quads = [];
  for (const [rgb, phase] of VANES) {
    let a0 = null;
    let b0 = null;
    for (let i = 0; i <= N; i++) {
      const t = (i / N) * 2 - 1;
      const w = W * (1 - t * t) ** 0.6;
      const ph = phase + t * 1.25; // ねじれ
      const a = at(t * L, 0, 0);
      const b = at(t * L, Math.cos(ph) * w, Math.sin(ph) * w);
      if (a0) {
        // 面の 向き：こちらを 向いて いる ほど 明るい・おくに ある ほど 少し 暗い
        const ux = b0[0] - a0[0];
        const uy = b0[1] - a0[1];
        const uz = b0[2] - a0[2];
        const vx = a[0] - a0[0];
        const vy = a[1] - a0[1];
        const vz = a[2] - a0[2];
        const nx = uy * vz - uz * vy;
        const ny = uz * vx - ux * vz;
        const nz = ux * vy - uy * vx;
        const face = Math.abs(nz) / (Math.hypot(nx, ny, nz) || 1);
        const z = (a0[2] + b0[2] + a[2] + b[2]) / 4;
        const k = (0.8 + 0.2 * face) * (0.94 + (0.06 * z) / r);
        quads.push({ z, p: [a0, b0, b, a], color: `rgb(${Math.round(rgb[0] * k)},${Math.round(rgb[1] * k)},${Math.round(rgb[2] * k)})` });
      }
      a0 = a;
      b0 = b;
    }
  }
  quads.sort((p, q) => p.z - q.z);
  ctx.lineWidth = 0.5;
  ctx.lineJoin = 'round';
  for (const q of quads) {
    ctx.beginPath();
    ctx.moveTo(q.p[0][0], q.p[0][1]);
    for (let i = 1; i < 4; i++) ctx.lineTo(q.p[i][0], q.p[i][1]);
    ctx.closePath();
    ctx.fillStyle = ctx.strokeStyle = q.color;
    ctx.fill();
    ctx.stroke(); // となりの 面との すき間を うめる
  }
  // あわ：玉の 表面の 近く。転がると はしから はしへ 動く（おくに 回ると うすく）
  for (const [x, y, z, size] of BUBBLES) {
    const p = at(x * r, y * r, z * r);
    ctx.fillStyle = `rgba(255,255,255,${p[2] > 0 ? 0.8 : 0.3})`;
    circle(ctx, p[0], p[1], size * (p[2] > 0 ? 1 : 0.8));
    ctx.fill();
  }
}

// ---- 転がる 玉の もよう（表面の 点。roll.js の 道具で かく） ----
const SNOW_DOTS = fibPts(30);
const MIKAN_DOTS = fibPts(46);
// ペタンの みぞ：ならんだ 輪 3本と、それを 横切る 輪 1本
const PETAN_RINGS = [ringPts([0, 1, 0], -0.42), ringPts([0, 1, 0], 0), ringPts([0, 1, 0], 0.42), ringPts([1, 0, 0], 0)];
// タクローの あみ目：大きな 輪 6本（正二十面体の じく）
const PHI = (1 + Math.sqrt(5)) / 2;
const TAKRAW_RINGS = [[0, 1, PHI], [0, -1, PHI], [1, PHI, 0], [-1, PHI, 0], [PHI, 0, 1], [PHI, 0, -1]].map((a) => ringPts(a, 0, 48));
// ボールの ぬい目（野球の ボールと 同じ、ぐるっと ひとつながりの 線）
const SEAM = (() => {
  const out = [];
  const n = 96;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 4;
    const th = Math.PI / 2 - (Math.PI / 2 - 0.42) * Math.cos(t);
    const ph = t / 2 + 0.42 * Math.sin(2 * t);
    out.push([Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)]);
  }
  return out;
})();
// みかんの へた：止まって いる ときに まん中より 少し 左上に 見える 向き。おしりは その 反対
const MIKAN_TOP = unturn(REST, [-0.26, -0.3, 0.92]);
const MIKAN_STEM = (() => {
  const base = ringPts(MIKAN_TOP, 0, 10); // へたの まわりの 向き 10こ
  const n = Math.hypot(...MIKAN_TOP);
  const top = MIKAN_TOP.map((v) => v / n);
  return base.map((p, i) => {
    const a = i % 2 ? 0.1 : 0.25; // ぎざぎざ（中心からの 角度）
    return [top[0] * Math.cos(a) + p[0] * Math.sin(a), top[1] * Math.cos(a) + p[1] * Math.sin(a), top[2] * Math.cos(a) + p[2] * Math.sin(a)];
  });
})();
/** 玉の 中だけに かく。ふちの すぐ 内がわは あけて おく（立体の 絵は ふちの 色を 側面に のばすので、もようが すじに なる） */
const inBall = (ctx, r, draw) => {
  ctx.save();
  circle(ctx, 0, 0, r - 2.6);
  ctx.clip();
  draw();
  ctx.restore();
};
/** 表面の 線を まとめて かく */
const sphLines = (ctx, R, r, list, closed = true) => {
  ctx.beginPath();
  for (const pts of list) sphPath(ctx, R, r, pts, closed);
  ctx.stroke();
};

export const SPECIAL_ART = {
  // キラリン：ラメ入り。キラキラが またたく
  glitter(ctx, s, look) {
    const { w, h, chamfer } = s;
    rr(ctx, -w / 2, -h / 2, w, h, chamfer);
    const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    g.addColorStop(0, '#fce4ec');
    g.addColorStop(0.5, look.body);
    g.addColorStop(1, '#ce93d8');
    fill(ctx, g);
    gloss(ctx, w / 2);
    line(ctx);
    // ラメのつぶ
    const dots = [[-20, -7], [-9, 6], [4, -5], [15, 7], [21, -6], [-15, 2], [9, 2], [-3, -9], [-23, 8], [18, -1]];
    dots.forEach(([x, y], i) => {
      ctx.fillStyle = ['#fff', '#ffd54f', '#80deea', '#f48fb1'][i % 4];
      circle(ctx, (x * w) / 56, (y * h) / 30, 1.4);
      ctx.fill();
    });
    const t = now() / 300;
    sparkle(ctx, -w * 0.22, -h * 0.12, 4 + 2 * Math.abs(Math.sin(t)));
    sparkle(ctx, w * 0.25, h * 0.1, 3 + 2 * Math.abs(Math.sin(t + 1.7)));
    sparkle(ctx, w * 0.02, h * 0.2, 2 + 1.5 * Math.abs(Math.sin(t + 3.1)), '#fff59d');
  },

  // コロコイン：平たい 金色の円ばん
  coin(ctx, s, look) {
    const r = s.radius;
    circle(ctx, 0, 0, r);
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 2, 0, 0, r);
    g.addColorStop(0, '#fff8d6');
    g.addColorStop(0.5, look.body);
    g.addColorStop(1, '#c79100');
    fill(ctx, g);
    line(ctx, 'rgba(120,80,0,0.6)', 2);
    circle(ctx, 0, 0, r * 0.74);
    line(ctx, 'rgba(150,100,0,0.55)', 1.5);
    // まん中の ほし
    ctx.fillStyle = 'rgba(160,110,0,0.55)';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr2 = i % 2 ? r * 0.2 : r * 0.46;
      const x = Math.cos(a) * rr2;
      const y = Math.sin(a) * rr2;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    // ふちの ギザギザ
    ctx.strokeStyle = 'rgba(150,100,0,0.35)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.86);
      ctx.lineTo(Math.cos(a) * r * 0.98, Math.sin(a) * r * 0.98);
      ctx.stroke();
    }
  },

  // サイコロン：いまの目（tv.dice）を出す
  dice(ctx, s, look, tv) {
    const { w, h, chamfer } = s;
    rr(ctx, -w / 2, -h / 2, w, h, chamfer);
    fill(ctx, look.body);
    gloss(ctx, w / 2);
    line(ctx, 'rgba(0,0,0,0.35)', 1.8);
    const v = tv?.dice || 5;
    const q = w * 0.26;
    const P = {
      1: [[0, 0]],
      2: [[-q, -q], [q, q]],
      3: [[-q, -q], [0, 0], [q, q]],
      4: [[-q, -q], [q, -q], [-q, q], [q, q]],
      5: [[-q, -q], [q, -q], [0, 0], [-q, q], [q, q]],
      6: [[-q, -q], [q, -q], [-q, 0], [q, 0], [-q, q], [q, q]],
    }[v];
    ctx.fillStyle = v === 1 ? '#e53935' : '#263238';
    for (const [x, y] of P) {
      circle(ctx, x, y, v === 1 ? w * 0.14 : w * 0.085);
      ctx.fill();
    }
  },

  // スシケシ：シャリの上に サーモン（とれたら シャリだけ）
  sushi(ctx, s, look, tv) {
    const { w, h, chamfer } = s;
    rr(ctx, -w / 2, -h / 2, w, h, chamfer);
    fill(ctx, look.body);
    line(ctx, 'rgba(0,0,0,0.25)', 1.2);
    // ごはんつぶ
    ctx.fillStyle = 'rgba(200,190,170,0.6)';
    for (let i = 0; i < 16; i++) {
      const x = -w / 2 + 6 + ((i * 37) % (w - 12));
      const y = -h / 2 + 5 + ((i * 23) % (h - 10));
      ctx.beginPath();
      ctx.ellipse(x, y, 2.4, 1.2, (i * 0.7) % 3, 0, Math.PI * 2);
      ctx.fill();
    }
    const covered = tv ? tv.covered : true;
    if (covered) {
      rr(ctx, -w / 2 - 3, -h / 2 + 1, w + 6, h - 2, h / 2 - 1);
      fill(ctx, look.neta);
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 2.5;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(i * w * 0.17 - 5, -h / 2 + 3);
        ctx.quadraticCurveTo(i * w * 0.17 + 2, 0, i * w * 0.17 - 4, h / 2 - 3);
        ctx.stroke();
      }
      rr(ctx, -w / 2 - 3, -h / 2 + 1, w + 6, h - 2, h / 2 - 1);
      gloss(ctx, w / 2);
      line(ctx, 'rgba(160,60,30,0.45)', 1.2);
    }
  },

  // ドーナッツ：あなあき。ピンクの アイシングと カラフルな つぶ
  donut(ctx, s, look) {
    const r = s.radius;
    circle(ctx, 0, 0, r);
    fill(ctx, look.body);
    line(ctx, 'rgba(110,60,20,0.5)', 1.5);
    // アイシング（なみなみ）
    ctx.beginPath();
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const rr2 = r * (0.86 + 0.05 * Math.sin(a * 7));
      const x = Math.cos(a) * rr2;
      const y = Math.sin(a) * rr2;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.closePath();
    fill(ctx, look.icing);
    const cols = ['#fff176', '#81d4fa', '#a5d6a7', '#fff', '#ce93d8'];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.3;
      const d = r * (0.5 + 0.22 * ((i * 7) % 3) / 2);
      ctx.save();
      ctx.translate(Math.cos(a) * d, Math.sin(a) * d);
      ctx.rotate(a * 3);
      ctx.fillStyle = cols[i % cols.length];
      ctx.fillRect(-2.5, -1, 5, 2);
      ctx.restore();
    }
    // あな
    circle(ctx, 0, 0, r * 0.3);
    fill(ctx, 'rgba(70,45,20,0.55)');
    circle(ctx, 0, 0, r * 0.3);
    line(ctx, 'rgba(110,60,20,0.5)', 1.2);
  },

  // ブロッケン：ポッチのある ブロック
  brick(ctx, s, look) {
    const { w, h } = s;
    rr(ctx, -w / 2, -h / 2, w, h, 3);
    fill(ctx, look.body);
    line(ctx, 'rgba(0,0,0,0.35)', 1.5);
    const cols = 4;
    const rows = 2;
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const x = -w / 2 + (w / cols) * (i + 0.5);
        const y = -h / 2 + (h / rows) * (j + 0.5);
        circle(ctx, x + 1, y + 1.5, h * 0.2);
        fill(ctx, 'rgba(0,0,0,0.2)');
        circle(ctx, x, y, h * 0.2);
        fill(ctx, look.body);
        circle(ctx, x, y, h * 0.2);
        gloss(ctx, h * 0.2);
        line(ctx, 'rgba(0,0,0,0.25)', 1);
      }
    }
  },

  // ロケッター：先が とがった ロケット（右が前）。ブースト中は うしろから ほのお
  rocket(ctx, s, look, tv) {
    const { w, h } = s;
    if (tv?.boosting) {
      const f = 0.7 + 0.3 * Math.sin(now() / 30);
      ctx.beginPath();
      ctx.moveTo(-w / 2 + 4, -h * 0.3);
      ctx.quadraticCurveTo(-w / 2 - 26 * f, 0, -w / 2 + 4, h * 0.3);
      ctx.closePath();
      fill(ctx, '#ff9800');
      ctx.beginPath();
      ctx.moveTo(-w / 2 + 4, -h * 0.16);
      ctx.quadraticCurveTo(-w / 2 - 14 * f, 0, -w / 2 + 4, h * 0.16);
      ctx.closePath();
      fill(ctx, '#fff59d');
    }
    // つばさ
    for (const sy of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(-w / 2 + 4, (sy * h) / 2 - sy * 2);
      ctx.lineTo(-w / 2 - 2, sy * (h / 2 + 7));
      ctx.lineTo(-w / 2 + 16, (sy * h) / 2 - sy * 2);
      ctx.closePath();
      fill(ctx, '#e53935');
      line(ctx, 'rgba(0,0,0,0.3)', 1);
    }
    // からだ
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 2, -h / 2 + 2);
    ctx.lineTo(w / 2 - 16, -h / 2 + 2);
    ctx.quadraticCurveTo(w / 2 + 2, 0, w / 2 - 16, h / 2 - 2);
    ctx.lineTo(-w / 2 + 2, h / 2 - 2);
    ctx.closePath();
    fill(ctx, look.body);
    gloss(ctx, w / 2);
    line(ctx);
    // 先っぽ
    ctx.beginPath();
    ctx.moveTo(w / 2 - 12, -h / 2 + 5);
    ctx.quadraticCurveTo(w / 2 + 2, 0, w / 2 - 12, h / 2 - 5);
    ctx.closePath();
    fill(ctx, '#e53935');
    // まど
    circle(ctx, w * 0.08, 0, h * 0.24);
    fill(ctx, '#4fc3f7');
    line(ctx, '#90a4ae', 2);
    circle(ctx, w * 0.08 - 2, -2, h * 0.08);
    fill(ctx, 'rgba(255,255,255,0.8)');
  },

  // ニンジャケシ：くろい ずきんに、目のところだけ あいている
  ninja(ctx, s, look) {
    const { w, h, chamfer } = s;
    rr(ctx, -w / 2, -h / 2, w, h, chamfer);
    fill(ctx, look.body);
    gloss(ctx, w / 2);
    line(ctx, 'rgba(0,0,0,0.5)');
    // はちまき
    ctx.fillStyle = '#c62828';
    ctx.fillRect(-w / 2, -h * 0.36, w, h * 0.14);
    ctx.beginPath();
    ctx.moveTo(-w / 2, -h * 0.3);
    ctx.lineTo(-w / 2 - 9, -h * 0.48);
    ctx.lineTo(-w / 2 - 6, -h * 0.18);
    ctx.closePath();
    ctx.fill();
    // 目のところ
    rr(ctx, -w * 0.36, -h * 0.12, w * 0.72, h * 0.28, 4);
    fill(ctx, '#ffe0b2');
    ctx.fillStyle = '#222';
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(sx * w * 0.16, h * 0.02, 2.6, 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // しゅりけん マーク
    ctx.save();
    ctx.translate(0, h * 0.32);
    ctx.fillStyle = '#b0bec5';
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(1.6, -1.6);
      ctx.lineTo(0, -5);
      ctx.lineTo(-1.6, -1.6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  },

  // ヒカルン：くらい机では ぼんやり光る
  glow(ctx, s, look, tv) {
    const { w, h, chamfer } = s;
    const lit = tv?.glowing;
    if (lit) {
      ctx.save();
      ctx.shadowColor = look.glow;
      ctx.shadowBlur = 22 + 6 * Math.sin(now() / 260);
      rr(ctx, -w / 2, -h / 2, w, h, chamfer);
      fill(ctx, look.glow);
      ctx.restore();
    }
    rr(ctx, -w / 2, -h / 2, w, h, chamfer);
    fill(ctx, lit ? '#ccff90' : look.body);
    gloss(ctx, w / 2);
    line(ctx, lit ? '#64dd17' : undefined);
    ctx.globalAlpha *= lit ? 1 : 0.6;
    sparkle(ctx, -w * 0.2, -h * 0.08, 5, lit ? '#fff' : '#a5d6a7');
    sparkle(ctx, w * 0.18, h * 0.12, 4, lit ? '#fff' : '#a5d6a7');
    circle(ctx, w * 0.24, -h * 0.2, 1.5);
    fill(ctx, lit ? '#fff' : '#a5d6a7');
  },

  // イロカワール：色が ゆっくり かわる（にじ色の グラデーション）
  thermo(ctx, s) {
    const { w, h, chamfer } = s;
    const t = now() / 1400;
    rr(ctx, -w / 2, -h / 2, w, h, chamfer);
    const g = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
    for (let i = 0; i <= 4; i++) {
      const hue = (t * 60 + i * 45) % 360;
      g.addColorStop(i / 4, `hsl(${hue}, 70%, 68%)`);
    }
    fill(ctx, g);
    gloss(ctx, w / 2);
    line(ctx);
    // ゆびのあと（ここだけ 色がかわった）
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.ellipse(w * 0.12, 0, w * 0.13, h * 0.26, 0.3, 0, Math.PI * 2);
    ctx.fill();
  },

  // トゲトゲン：まわりに トゲ
  spiky(ctx, s, look) {
    const r = s.radius;
    const n = 12;
    ctx.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const a = (i / (n * 2)) * Math.PI * 2;
      const rr2 = i % 2 ? r * 0.86 : r * 1.12;
      const x = Math.cos(a) * rr2;
      const y = Math.sin(a) * rr2;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.closePath();
    fill(ctx, '#7cb342');
    line(ctx, 'rgba(30,60,0,0.5)');
    circle(ctx, 0, 0, r * 0.82);
    fill(ctx, look.body);
    gloss(ctx, r);
    eyes(ctx, r * 0.3, -r * 0.08, 2.6);
    // ムッとした まゆ
    ctx.strokeStyle = '#33691e';
    ctx.lineWidth = 2;
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sx * r * 0.45, -r * 0.36);
      ctx.lineTo(sx * r * 0.15, -r * 0.26);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(-r * 0.15, r * 0.3);
    ctx.lineTo(r * 0.15, r * 0.3);
    ctx.stroke();
  },

  // ジシャクン：赤（N）と 青（S）
  magnet(ctx, s) {
    const { w, h, chamfer } = s;
    ctx.save();
    rr(ctx, -w / 2, -h / 2, w, h, chamfer);
    ctx.clip();
    ctx.fillStyle = '#ef5350';
    ctx.fillRect(0, -h / 2, w / 2, h);
    ctx.fillStyle = '#42a5f5';
    ctx.fillRect(-w / 2, -h / 2, w / 2, h);
    ctx.restore();
    rr(ctx, -w / 2, -h / 2, w, h, chamfer);
    gloss(ctx, w / 2);
    line(ctx);
    text(ctx, 'N', w / 4, 1, h * 0.55, '#fff');
    text(ctx, 'S', -w / 4, 1, h * 0.55, '#fff');
    // じりょくの なみ
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, h * 0.3, -0.8, 0.8);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, h * 0.3, Math.PI - 0.8, Math.PI + 0.8);
    ctx.stroke();
  },

  // アイスケシ：ワッフルコーンに ピンクのアイス
  icecream(ctx, s, look) {
    const r = s.radius;
    ctx.save();
    circle(ctx, 0, 0, r);
    ctx.clip();
    // コーン（左がわ）
    ctx.fillStyle = '#e8b56a';
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.strokeStyle = 'rgba(150,90,30,0.5)';
    ctx.lineWidth = 1.2;
    for (let i = -4; i <= 4; i++) {
      ctx.beginPath();
      ctx.moveTo(-r, i * 9 - r);
      ctx.lineTo(r, i * 9 + r);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r, i * 9 + r);
      ctx.lineTo(r, i * 9 - r);
      ctx.stroke();
    }
    // アイス（右がわ、たれている）
    ctx.beginPath();
    ctx.moveTo(-r * 0.1, -r);
    for (let i = 0; i <= 8; i++) {
      const y = -r + (i / 8) * r * 2;
      const x = -r * 0.15 - (i % 2 ? 7 : 0) - Math.sin(i) * 3;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(r, r);
    ctx.lineTo(r, -r);
    ctx.closePath();
    fill(ctx, look.scoop);
    ctx.restore();
    circle(ctx, 0, 0, r);
    gloss(ctx, r);
    line(ctx);
    // チョコチップ
    ctx.fillStyle = '#5d4037';
    for (const [x, y] of [[r * 0.35, -r * 0.4], [r * 0.55, r * 0.15], [r * 0.2, r * 0.45], [r * 0.15, -r * 0.05]]) {
      ctx.fillRect(x - 1.5, y - 1, 3, 2);
    }
    // こおりの キラッ
    sparkle(ctx, r * 0.45, -r * 0.6, 4, '#e1f5fe');
  },

  // タマゴン：たまご（すこし ひびが入っている）
  egg(ctx, s, look) {
    const r = s.radius;
    ctx.beginPath();
    ctx.ellipse(0, 0, r, r * 0.86, 0, 0, Math.PI * 2);
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 2, 0, 0, r);
    g.addColorStop(0, '#fff');
    g.addColorStop(1, look.body);
    fill(ctx, g);
    line(ctx, 'rgba(120,100,60,0.45)');
    // もよう
    ctx.fillStyle = 'rgba(255,183,77,0.55)';
    for (const [x, y, rr2] of [[-r * 0.4, r * 0.2, 4], [r * 0.3, -r * 0.35, 3], [r * 0.5, r * 0.3, 3.5], [-r * 0.1, -r * 0.5, 2.5]]) {
      circle(ctx, x, y, rr2);
      ctx.fill();
    }
    // ひび
    ctx.strokeStyle = 'rgba(90,70,40,0.7)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-r * 0.15, -r * 0.84);
    ctx.lineTo(-r * 0.02, -r * 0.55);
    ctx.lineTo(-r * 0.2, -r * 0.35);
    ctx.lineTo(r * 0.02, -r * 0.12);
    ctx.stroke();
    // のぞいている 目
    eyes(ctx, r * 0.18, r * 0.12, 2);
  },

  // ユウレイケシ：おばけ（すりぬけ中は もっと すける）
  ghost(ctx, s, look, tv) {
    const { w, h } = s;
    ctx.globalAlpha *= tv?.ghost ? 0.35 : 0.8;
    ctx.beginPath();
    ctx.moveTo(-w / 2, 0);
    ctx.arc(w / 2 - h / 2, 0, h / 2, -Math.PI / 2, Math.PI / 2);
    // うしろは なみなみ
    const n = 4;
    for (let i = 0; i <= n; i++) {
      const x = w / 2 - h / 2 - (i / n) * (w - h / 2);
      ctx.lineTo(x, h / 2 - (i % 2 ? 5 : 0));
    }
    ctx.lineTo(-w / 2, -h / 2);
    for (let i = n; i >= 0; i--) {
      const x = w / 2 - h / 2 - (i / n) * (w - h / 2);
      ctx.lineTo(x, -h / 2 + (i % 2 ? 5 : 0));
    }
    ctx.closePath();
    fill(ctx, look.body);
    gloss(ctx, w / 2);
    line(ctx, 'rgba(90,100,160,0.45)');
    eyes(ctx, h * 0.2, -1, 2.6, '#3949ab');
    circle(ctx, w * 0.32, 0, 2.6);
    fill(ctx, '#3949ab');
    ctx.fillStyle = 'rgba(255,170,200,0.5)';
    circle(ctx, w * 0.12, h * 0.28, 2.6);
    ctx.fill();
    circle(ctx, w * 0.12, -h * 0.28, 2.6);
    ctx.fill();
  },

  // カガミン：かがみの ケース（はね返したあとは ひび）
  mirror(ctx, s, look, tv) {
    const { w, h, chamfer } = s;
    rr(ctx, -w / 2, -h / 2, w, h, chamfer);
    fill(ctx, '#78909c');
    rr(ctx, -w / 2 + 3, -h / 2 + 3, w - 6, h - 6, chamfer);
    const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.35, look.body);
    g.addColorStop(0.5, '#ffffff');
    g.addColorStop(0.7, '#b0bec5');
    g.addColorStop(1, '#eceff1');
    fill(ctx, g);
    // うつりこみの 線
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-w * 0.25, h * 0.3);
    ctx.lineTo(-w * 0.05, -h * 0.3);
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-w * 0.12, h * 0.3);
    ctx.lineTo(w * 0.06, -h * 0.3);
    ctx.stroke();
    if (tv?.defUsed) {
      ctx.strokeStyle = 'rgba(40,40,40,0.6)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(w * 0.15, 0);
      for (const [x, y] of [[w * 0.32, -h * 0.3], [w * 0.15, 0], [w * 0.38, h * 0.2], [w * 0.15, 0], [w * 0.0, h * 0.35]]) ctx.lineTo(x, y);
      ctx.stroke();
    } else {
      sparkle(ctx, w * 0.3, -h * 0.15, 4);
    }
    rr(ctx, -w / 2, -h / 2, w, h, chamfer);
    line(ctx, 'rgba(0,0,0,0.4)');
  },

  // キョウリュウ：組み立ての きょうりゅう（右が あたま、左が しっぽ）
  dinokit(ctx, s, look) {
    const { w, h } = s;
    // しっぽ
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 6, -h * 0.2);
    ctx.lineTo(-w / 2 - 10, 0);
    ctx.lineTo(-w / 2 + 6, h * 0.2);
    ctx.closePath();
    fill(ctx, '#43a047');
    line(ctx, 'rgba(0,50,0,0.4)', 1);
    // せなかの トゲ（上と下）
    ctx.fillStyle = '#ffb300';
    for (let i = 0; i < 4; i++) {
      const x = -w * 0.3 + i * w * 0.16;
      for (const sy of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(x - 5, (sy * h) / 2 - sy * 2);
        ctx.lineTo(x, sy * (h / 2 + 5));
        ctx.lineTo(x + 5, (sy * h) / 2 - sy * 2);
        ctx.closePath();
        ctx.fill();
      }
    }
    rr(ctx, -w / 2 + 2, -h / 2, w - 4, h, s.chamfer);
    fill(ctx, look.body);
    gloss(ctx, w / 2);
    line(ctx, 'rgba(0,60,0,0.5)');
    // くみたての つなぎめ
    ctx.strokeStyle = 'rgba(0,60,0,0.35)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 2]);
    for (const x of [-w * 0.18, w * 0.14]) {
      ctx.beginPath();
      ctx.moveTo(x, -h / 2 + 2);
      ctx.lineTo(x, h / 2 - 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // かお
    eyes(ctx, h * 0.18, 0, 2.4);
    ctx.save();
    ctx.translate(w * 0.3, 0);
    ctx.fillStyle = '#fff';
    for (const sy of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(w * 0.1, sy * 3);
      ctx.lineTo(w * 0.14, sy * 6);
      ctx.lineTo(w * 0.06, sy * 6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.translate(0, 0);
  },

  // カラッポ：中身のない 紙ケースだけ
  emptycase(ctx, s, look) {
    const { w, h } = s;
    rr(ctx, -w / 2, -h / 2, w, h, s.chamfer);
    fill(ctx, look.body);
    line(ctx, 'rgba(0,60,90,0.5)');
    // 中は からっぽ（机が見える）
    rr(ctx, -w / 2 + 6, -h / 2 + 6, w - 12, h - 12, 3);
    fill(ctx, 'rgba(255,255,255,0.35)');
    ctx.setLineDash([4, 3]);
    line(ctx, 'rgba(0,60,90,0.4)', 1.2);
    ctx.setLineDash([]);
    text(ctx, T('からっぽ'), 0, 1, h * 0.32, 'rgba(0,70,110,0.7)', w * 0.7);
    // ほこり
    ctx.fillStyle = 'rgba(120,120,120,0.35)';
    circle(ctx, w * 0.3, h * 0.15, 1.5);
    ctx.fill();
    circle(ctx, -w * 0.32, -h * 0.12, 1.2);
    ctx.fill();
  },

  // ダイオウケシ：記念品サイズ。むらさきの ケースに 金の おうかん
  giant(ctx, s, look) {
    const { w, h, chamfer } = s;
    rr(ctx, -w / 2, -h / 2, w, h, chamfer);
    fill(ctx, look.body);
    gloss(ctx, w / 2);
    line(ctx, 'rgba(0,0,0,0.4)', 2);
    rr(ctx, -w * 0.32, -h / 2 - 1, w * 0.64, h + 2, 3);
    fill(ctx, look.sleeve);
    line(ctx, 'rgba(0,0,0,0.3)', 1.5);
    // 金の わく
    rr(ctx, -w * 0.28, -h / 2 + 5, w * 0.56, h - 10, 4);
    line(ctx, '#ffd54f', 2);
    // おうかん
    ctx.fillStyle = '#ffd54f';
    ctx.beginPath();
    const cx = 0;
    const cy = -h * 0.12;
    ctx.moveTo(cx - 12, cy + 6);
    ctx.lineTo(cx - 12, cy - 4);
    ctx.lineTo(cx - 6, cy + 1);
    ctx.lineTo(cx, cy - 8);
    ctx.lineTo(cx + 6, cy + 1);
    ctx.lineTo(cx + 12, cy - 4);
    ctx.lineTo(cx + 12, cy + 6);
    ctx.closePath();
    ctx.fill();
    text(ctx, T('ダイオウ'), 0, h * 0.22, h * 0.24, '#fff', w * 0.5);
  },

  // ---- トーナメント優勝 限定 ----

  // トロフィン：金のトロフィー（横から当てられて 倒れているときは 横だおし）
  trophy(ctx, s, look, tv) {
    const { w, h } = s;
    ctx.save();
    if (tv?.toppled) ctx.rotate(Math.sin(now() / 90) * 0.15);
    const gold = (x0, y0, x1, y1) => {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, '#fff3c4');
      g.addColorStop(0.45, look.body);
      g.addColorStop(1, '#b8860b');
      return g;
    };
    // 台
    rr(ctx, -w / 2, -h * 0.22, w * 0.22, h * 0.44, 3);
    fill(ctx, '#5d4037');
    // 柄
    ctx.fillStyle = gold(-w / 2, 0, w / 2, 0);
    ctx.fillRect(-w / 2 + w * 0.2, -h * 0.08, w * 0.18, h * 0.16);
    // カップ
    ctx.beginPath();
    ctx.moveTo(-w * 0.12, -h * 0.42);
    ctx.lineTo(w / 2, -h / 2 + 1);
    ctx.lineTo(w / 2, h / 2 - 1);
    ctx.lineTo(-w * 0.12, h * 0.42);
    ctx.quadraticCurveTo(-w * 0.2, 0, -w * 0.12, -h * 0.42);
    ctx.closePath();
    fill(ctx, gold(-w / 2, -h / 2, w / 2, h / 2));
    line(ctx, 'rgba(120,80,0,0.6)');
    // とって
    ctx.strokeStyle = look.body;
    ctx.lineWidth = 3;
    for (const sy of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(w * 0.18, sy * (h / 2 + 1), 6, sy > 0 ? 0 : Math.PI, sy > 0 ? Math.PI : Math.PI * 2);
      ctx.stroke();
    }
    // ★
    text(ctx, '★', w * 0.2, 1, h * 0.42, '#fff8e1');
    sparkle(ctx, w * 0.36, -h * 0.25, 3 + 1.5 * Math.abs(Math.sin(now() / 300)));
    ctx.restore();
  },

  // キンメダル：金メダル（リボンつき）
  medal(ctx, s, look) {
    const r = s.radius;
    // リボン
    ctx.fillStyle = '#e53935';
    ctx.beginPath();
    ctx.moveTo(-r * 0.95, -r * 0.35);
    ctx.lineTo(-r * 1.25, -r * 0.1);
    ctx.lineTo(-r * 1.25, r * 0.1);
    ctx.lineTo(-r * 0.95, r * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1e88e5';
    ctx.fillRect(-r * 1.25, -r * 0.1, r * 0.3, r * 0.2);
    circle(ctx, 0, 0, r);
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 2, 0, 0, r);
    g.addColorStop(0, '#fffde7');
    g.addColorStop(0.55, look.body);
    g.addColorStop(1, '#c79100');
    fill(ctx, g);
    line(ctx, 'rgba(120,80,0,0.6)', 2);
    circle(ctx, 0, 0, r * 0.72);
    line(ctx, 'rgba(160,110,0,0.5)', 1.5);
    text(ctx, '1', 0, 1, r * 0.95, 'rgba(140,90,0,0.75)');
    sparkle(ctx, r * 0.45, -r * 0.45, 3 + 2 * Math.abs(Math.sin(now() / 280)));
  },

  // オウカン：王冠（トゲが5つ。上から見たところ）
  crown(ctx, s, look) {
    const r = s.radius;
    const th = (Math.PI * 2) / 5;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = th / 2 + (i * th) / 2;
      const rr2 = i % 2 === 0 ? r : r * 0.62;
      const x = Math.cos(a) * rr2;
      const y = Math.sin(a) * rr2;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.closePath();
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 2, 0, 0, r);
    g.addColorStop(0, '#fff8e1');
    g.addColorStop(0.6, look.body);
    g.addColorStop(1, '#c79100');
    fill(ctx, g);
    line(ctx, 'rgba(120,80,0,0.6)', 1.8);
    // トゲの先の 宝石
    for (let i = 0; i < 5; i++) {
      const a = th / 2 + i * th;
      circle(ctx, Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82, 2.6);
      fill(ctx, ['#e53935', '#1e88e5', '#43a047', '#8e24aa', '#fb8c00'][i]);
    }
    circle(ctx, 0, 0, r * 0.32);
    fill(ctx, '#c62828');
    circle(ctx, 0, 0, r * 0.32);
    gloss(ctx, r * 0.32);
  },

  // ハナマルン：先生の はなまるスタンプ
  hanamaru(ctx, s, look) {
    const r = s.radius;
    circle(ctx, 0, 0, r);
    fill(ctx, '#fffaf0');
    line(ctx, 'rgba(0,0,0,0.25)', 1.5);
    // 花びら
    ctx.strokeStyle = '#e53935';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (let i = 0; i <= 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      const rr2 = r * (0.72 + 0.14 * Math.sin(a * 6));
      const x = Math.cos(a) * rr2;
      const y = Math.sin(a) * rr2;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
    // まる（ぐるっと うずまき）
    ctx.beginPath();
    for (let i = 0; i <= 50; i++) {
      const a = (i / 50) * Math.PI * 2.4;
      const rr2 = r * (0.18 + 0.28 * (i / 50));
      const x = Math.cos(a) * rr2;
      const y = Math.sin(a) * rr2;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
    // 持ち手（ふち）
    circle(ctx, 0, 0, r);
    line(ctx, look.body, 3);
  },

  // ショウジョウヅツ：賞状を入れる 紺色の筒（金の帯）
  tube(ctx, s, look) {
    const { w, h } = s;
    rr(ctx, -w / 2, -h / 2, w, h, h / 2);
    const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    g.addColorStop(0, '#5c6bc0');
    g.addColorStop(0.45, look.body);
    g.addColorStop(1, '#1a237e');
    fill(ctx, g);
    line(ctx, 'rgba(0,0,0,0.45)');
    // ふた
    for (const sx of [-1, 1]) {
      rr(ctx, sx > 0 ? w / 2 - 9 : -w / 2, -h / 2, 9, h, 4);
      fill(ctx, '#1a237e');
    }
    // 金の帯と もじ
    ctx.fillStyle = '#ffd54f';
    ctx.fillRect(-w * 0.18, -h / 2, 3, h);
    ctx.fillRect(w * 0.15, -h / 2, 3, h);
    text(ctx, T('賞'), 0, 1, h * 0.6, '#ffd54f');
    // つや（転がる 向きが わかるように）
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.fillRect(-w / 2 + 10, -h / 2 + 3, w - 20, 2.5);
  },

  // マッサラ：新品。まっ白で かどが ピンピン、青いケースに NEW
  brandnew(ctx, s, look) {
    const { w, h } = s;
    ctx.beginPath();
    ctx.rect(-w / 2, -h / 2, w, h);
    fill(ctx, look.body);
    gloss(ctx, w / 2);
    line(ctx, 'rgba(0,0,0,0.45)', 1.2);
    ctx.fillStyle = look.sleeve;
    ctx.fillRect(-w * 0.2, -h / 2, w * 0.56, h);
    ctx.fillStyle = '#fff';
    ctx.fillRect(-w * 0.2, -h / 2 + 3, w * 0.56, 2);
    ctx.fillRect(-w * 0.2, h / 2 - 5, w * 0.56, 2);
    text(ctx, 'NEW', w * 0.08, 1, h * 0.36, '#fff', w * 0.5);
    // かどの キラッ
    const t = now() / 400;
    sparkle(ctx, -w / 2 + 1, -h / 2 + 1, 4 + 2 * Math.abs(Math.sin(t)));
    sparkle(ctx, w / 2 - 1, h / 2 - 1, 3 + 2 * Math.abs(Math.sin(t + 2)));
  },

  // ---- 世界の遊び（後半） ----
  // ケンパー：けんけんぱの マス（石が のっている）
  hopscotch(ctx, s, look) {
    const { w, h } = s;
    rr(ctx, -w / 2, -h / 2, w, h, s.chamfer);
    fill(ctx, look.body);
    ctx.strokeStyle = '#1565c0';
    ctx.lineWidth = 1.8;
    const c = w / 3;
    ctx.strokeRect(-c / 2, h / 2 - c - 2, c, c);
    ctx.strokeRect(-c, h / 2 - 2 * c - 2, c, c);
    ctx.strokeRect(0, h / 2 - 2 * c - 2, c, c);
    ctx.strokeRect(-c / 2, -h / 2 + 2, c, c * 0.9);
    text(ctx, '1', 0, h / 2 - c / 2 - 2, c * 0.6, '#1565c0');
    text(ctx, '2', -c / 2, h / 2 - 1.5 * c - 2, c * 0.6, '#1565c0');
    text(ctx, '3', c / 2, h / 2 - 1.5 * c - 2, c * 0.6, '#1565c0');
    circle(ctx, 0, -h / 2 + 2 + c * 0.45, c * 0.25);
    fill(ctx, '#8d6e63');
    rr(ctx, -w / 2, -h / 2, w, h, s.chamfer);
    line(ctx, 'rgba(0,0,0,0.3)', 1.2);
  },

  // ユキダマン：雪玉（大きいほど つぶつぶ）。つぶは 転がると 回りこむ（roll.js）
  snowball(ctx, s, look, tv) {
    const r = s.radius;
    circle(ctx, 0, 0, r);
    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.35, 1, 0, 0, r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#cfe8fc');
    ctx.fillStyle = g;
    ctx.fill();
    line(ctx, 'rgba(120,170,210,0.7)', 1.3);
    ctx.fillStyle = 'rgba(150,190,225,0.55)';
    inBall(ctx, r, () => drawRolled(ctx, tv, (R) => sphDots(ctx, R, r, SNOW_DOTS, 1.7)));
    sparkle(ctx, -r * 0.4, -r * 0.4, 3);
  },

  // ボッチャ：赤い 革の ボール（ぬい目）。ぬい目は 転がると 回りこむ（roll.js）
  boccia(ctx, s, look, tv) {
    const r = s.radius;
    circle(ctx, 0, 0, r);
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 1, 0, 0, r);
    g.addColorStop(0, '#ff8a80');
    g.addColorStop(1, look.body);
    ctx.fillStyle = g;
    ctx.fill();
    line(ctx, 'rgba(90,0,0,0.5)', 1.3);
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.setLineDash([2.4, 2]);
    ctx.lineWidth = 1.2;
    inBall(ctx, r, () => drawRolled(ctx, tv, (R) => sphLines(ctx, R, r, [SEAM])));
    ctx.setLineDash([]);
  },

  // モルッキー：木の 棒（はしに 数字）
  molkky(ctx, s, look) {
    const { w, h } = s;
    rr(ctx, -w / 2, -h / 2, w, h, s.chamfer);
    fill(ctx, look.body);
    line(ctx, 'rgba(110,70,30,0.6)', 1.3);
    ctx.strokeStyle = 'rgba(140,90,40,0.45)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(-w / 2 + 8, -h * 0.25 + i * h * 0.25);
      ctx.lineTo(w / 2 - 8, -h * 0.2 + i * h * 0.22);
      ctx.stroke();
    }
    circle(ctx, w / 2 - h / 2, 0, h * 0.36);
    fill(ctx, '#fff8e1');
    text(ctx, '12', w / 2 - h / 2, 0.5, h * 0.42, '#5d4037');
  },

  // シャガイン：くるぶしの 骨。出た 動物の 顔
  shagai(ctx, s, look, tv) {
    const { w, h } = s;
    ctx.beginPath();
    ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
    fill(ctx, look.body);
    line(ctx, 'rgba(120,90,50,0.6)', 1.3);
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.32, h * 0.3, 0, 0, Math.PI * 2);
    fill(ctx, 'rgba(200,170,120,0.45)');
    const icons = ['🐎', '🐫', '🐑', '🐐'];
    ctx.font = `${h * 0.55}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(icons[tv ? tv.shagai || 0 : 0], 0, 1);
  },

  // カポエ：黄色と 緑の ベルト・回しげりの 足
  capoeira(ctx, s, look) {
    const r = s.radius;
    circle(ctx, 0, 0, r);
    fill(ctx, '#009c3b');
    circle(ctx, 0, 0, r * 0.8);
    fill(ctx, look.body);
    ctx.strokeStyle = '#3e2723';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, r * 0.1);
    ctx.lineTo(-r * 0.15, r * 0.55);
    ctx.moveTo(0, r * 0.1);
    ctx.quadraticCurveTo(r * 0.4, -r * 0.1, r * 0.6, -r * 0.45);
    ctx.moveTo(0, r * 0.1);
    ctx.lineTo(0, -r * 0.25);
    ctx.moveTo(0, -r * 0.2);
    ctx.lineTo(-r * 0.45, -r * 0.05);
    ctx.stroke();
    circle(ctx, -r * 0.05, -r * 0.42, r * 0.14);
    fill(ctx, '#3e2723');
    ctx.strokeStyle = 'rgba(0,39,118,0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.7, -1.4, 0.2);
    ctx.stroke();
  },

  // ドミノン：ドミノの 牌（目）
  domino(ctx, s, look) {
    const { w, h } = s;
    rr(ctx, -w / 2, -h / 2, w, h, s.chamfer);
    fill(ctx, look.body);
    line(ctx, 'rgba(0,0,0,0.45)', 1.5);
    ctx.fillStyle = '#212121';
    ctx.fillRect(-w / 2 + 3, -1, w - 6, 2);
    const pip = (x, y) => {
      circle(ctx, x, y, 2.4);
      ctx.fill();
    };
    ctx.fillStyle = '#212121';
    pip(-w * 0.22, -h * 0.34);
    pip(w * 0.22, -h * 0.12);
    pip(0, -h * 0.23);
    for (const [x, y] of [[-w * 0.22, h * 0.14], [w * 0.22, h * 0.14], [-w * 0.22, h * 0.34], [w * 0.22, h * 0.34]]) pip(x, y);
  },

  // ホームラン：野球の ボール（赤い ぬい目）と バット
  baseball(ctx, s, look) {
    const r = s.radius;
    // バット
    ctx.save();
    ctx.rotate(-0.6);
    rr(ctx, r * 0.2, -3, r * 1.4, 6, 3);
    fill(ctx, '#a1887f');
    line(ctx, 'rgba(60,40,20,0.5)', 1);
    ctx.restore();
    circle(ctx, 0, 0, r);
    fill(ctx, look.body);
    line(ctx, 'rgba(0,0,0,0.3)', 1.3);
    ctx.save();
    circle(ctx, 0, 0, r - 1);
    ctx.clip(); // ぬい目は ボールの 中だけ
    ctx.strokeStyle = '#e53935';
    ctx.lineWidth = 1.5;
    for (const k of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(k * r * 1.15, 0, r * 0.75, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  },

  // バンブー：竹の 節
  bamboo(ctx, s, look) {
    const { w, h } = s;
    for (const y of [-h * 0.25, h * 0.25]) {
      rr(ctx, -w / 2, y - h * 0.2, w, h * 0.4, h * 0.2);
      fill(ctx, look.body);
      line(ctx, 'rgba(50,90,20,0.6)', 1.2);
      ctx.fillStyle = 'rgba(50,90,20,0.6)';
      for (const x of [-w * 0.25, w * 0.15]) ctx.fillRect(x, y - h * 0.2, 2, h * 0.4);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillRect(-w / 2 + 4, -h * 0.35, w - 8, 2);
  },

  // タクロー：籐（とう）の ボール（あみ目）
  takraw(ctx, s, look, tv) {
    const r = s.radius;
    circle(ctx, 0, 0, r);
    fill(ctx, look.body);
    // あみ目：玉を ぐるっと 回る 帯 6本。転がると 回りこむ（roll.js）
    ctx.strokeStyle = 'rgba(120,70,0,0.7)';
    ctx.lineWidth = 1.5;
    inBall(ctx, r, () => drawRolled(ctx, tv, (R) => sphLines(ctx, R, r, TAKRAW_RINGS)));
    circle(ctx, 0, 0, r);
    line(ctx, 'rgba(100,60,0,0.7)', 1.5);
    // のこり回数：玉の 下の ほうに のせる（転がっても 動かない。前は 玉の 外・下に かいて いたが、球に すると 机に はなれて 落ちて 見えた）
    const left = tv ? tv.takrawLeft ?? 3 : 3;
    for (let i = 0; i < 3; i++) {
      circle(ctx, -6 + i * 6, r * 0.62, 2.4);
      fill(ctx, i < left ? '#ff5722' : 'rgba(90,50,0,0.45)');
      line(ctx, 'rgba(255,255,255,0.85)', 0.9);
    }
  },

  // ---- 世界の遊びシリーズ ----
  // ペタン：鉄の 玉（まんなか ボーナスの ときは 光る）
  petanque(ctx, s, look, tv) {
    const r = s.radius;
    // まんなか ボーナスの ときは、玉の ふちに 金色の 輪（下で かく。前は 玉の まわりに 黄色い 丸を かいて いたが、球に すると 机の 上の 輪に なって 変だった）
    circle(ctx, 0, 0, r);
    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.35, 1, 0, 0, r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.35, look.body);
    g.addColorStop(1, '#546e7a');
    ctx.fillStyle = g;
    ctx.fill();
    // みぞ：転がると 回りこむ（roll.js）
    ctx.strokeStyle = 'rgba(55,71,79,0.6)';
    ctx.lineWidth = 1.5;
    inBall(ctx, r, () => drawRolled(ctx, tv, (R) => sphLines(ctx, R, r, PETAN_RINGS)));
    if (tv && tv.center) {
      circle(ctx, 0, 0, r - 1.8);
      line(ctx, 'rgba(255,214,64,0.95)', 2.6);
    }
    circle(ctx, 0, 0, r);
    line(ctx, 'rgba(38,50,56,0.6)', 1.3);
  },

  // ケリハネ：羽根（上から）。重りと カラフルな 羽
  jianzi(ctx, s, look, tv) {
    const r = s.radius;
    const cols = [look.body, '#fdd835', '#43a047', '#1e88e5', '#8e24aa', '#fb8c00'];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.ellipse(r * 0.5, 0, r * 0.52, r * 0.2, 0, 0, Math.PI * 2);
      fill(ctx, cols[i]);
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(r * 0.1, 0);
      ctx.lineTo(r * 0.95, 0);
      ctx.stroke();
      ctx.restore();
    }
    circle(ctx, 0, 0, r * 0.32);
    fill(ctx, tv && tv.kickUsed ? '#9e9e9e' : '#ffd54f');
    circle(ctx, 0, 0, r * 0.32);
    line(ctx, 'rgba(120,80,0,0.6)', 1.2);
    circle(ctx, 0, 0, r * 0.1);
    fill(ctx, '#5d4037');
  },

  // マンカラン：木の 盤と 小石
  mancala(ctx, s, look) {
    const { w, h } = s;
    rr(ctx, -w / 2, -h / 2, w, h, s.chamfer);
    fill(ctx, look.body);
    line(ctx, 'rgba(70,40,20,0.6)', 1.3);
    const pits = [-0.33, -0.11, 0.11, 0.33];
    const stones = ['#90caf9', '#f48fb1', '#fff59d', '#a5d6a7'];
    for (const [j, y] of [[0, -h * 0.22], [1, h * 0.22]]) {
      pits.forEach((px, i) => {
        circle(ctx, px * w, y, h * 0.17);
        fill(ctx, '#6d4024');
        for (let k = 0; k < 3; k++) {
          circle(ctx, px * w + (k - 1) * 2.5, y + ((k + i + j) % 2 ? 1.5 : -1.5), 1.8);
          fill(ctx, stones[(i + k + j) % 4]);
        }
      });
    }
    for (const x of [-w / 2 + 6, w / 2 - 6]) {
      ctx.beginPath();
      ctx.ellipse(x, 0, 4, h * 0.36, 0, 0, Math.PI * 2);
      fill(ctx, '#6d4024');
    }
  },

  // カバディン：オレンジの ユニフォームと 手を 広げた 人
  kabaddi(ctx, s, look) {
    const { w, h } = s;
    rr(ctx, -w / 2, -h / 2, w, h, s.chamfer);
    fill(ctx, look.body);
    line(ctx, 'rgba(120,60,0,0.5)', 1.3);
    // 体と 手
    ctx.strokeStyle = '#3e2723';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-w * 0.32, -h * 0.25);
    ctx.lineTo(0, 0);
    ctx.lineTo(w * 0.32, -h * 0.25);
    ctx.moveTo(0, 0);
    ctx.lineTo(0, h * 0.25);
    ctx.stroke();
    circle(ctx, 0, -h * 0.18, h * 0.14);
    fill(ctx, '#8d6e63');
    // 白と 緑の すじ（3色）
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-w / 2 + 3, h * 0.28, w - 6, 2.5);
    ctx.fillStyle = '#138808';
    ctx.fillRect(-w / 2 + 3, h * 0.36, w - 6, 2.5);
    text(ctx, T('カバディ'), 0, h * 0.06 + 9, h * 0.22, '#fff', w * 0.9);
  },

  // ナイトン：チェスの ナイト（馬の 頭）
  knight(ctx, s, look) {
    const r = s.radius;
    circle(ctx, 0, 0, r);
    fill(ctx, look.body);
    circle(ctx, 0, 0, r * 0.82);
    line(ctx, 'rgba(255,255,255,0.35)', 1.5);
    ctx.fillStyle = '#eceff1';
    ctx.beginPath();
    ctx.moveTo(-r * 0.35, r * 0.55);
    ctx.lineTo(-r * 0.2, -r * 0.05);
    ctx.quadraticCurveTo(-r * 0.45, -r * 0.2, -r * 0.2, -r * 0.55);
    ctx.lineTo(0, -r * 0.62);
    ctx.quadraticCurveTo(r * 0.55, -r * 0.45, r * 0.5, r * 0.05);
    ctx.lineTo(r * 0.15, -r * 0.05);
    ctx.lineTo(r * 0.35, r * 0.55);
    ctx.closePath();
    ctx.fill();
    circle(ctx, r * 0.15, -r * 0.3, 2);
    fill(ctx, '#263238');
    circle(ctx, 0, 0, r);
    line(ctx, 'rgba(0,0,0,0.5)', 1.3);
  },

  // カーリン：カーリングの 石（取っ手つき）
  curling(ctx, s, look, tv) {
    const r = s.radius;
    circle(ctx, 0, 0, r);
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 2, 0, 0, r);
    g.addColorStop(0, '#e0e0e0');
    g.addColorStop(1, look.body);
    ctx.fillStyle = g;
    ctx.fill();
    circle(ctx, 0, 0, r * 0.72);
    fill(ctx, '#d32f2f');
    rr(ctx, -r * 0.55, -r * 0.14, r * 1.1, r * 0.28, r * 0.14);
    fill(ctx, '#fdd835');
    line(ctx, 'rgba(120,90,0,0.6)', 1);
    circle(ctx, 0, 0, r);
    line(ctx, 'rgba(0,0,0,0.4)', 1.3);
    if (tv && tv.brushing) {
      const t = now() / 60;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const y = -r + 6 + i * 6;
        ctx.beginPath();
        ctx.moveTo(r + 4 + Math.sin(t + i) * 4, y);
        ctx.lineTo(r + 14 + Math.sin(t + i) * 4, y);
        ctx.stroke();
      }
    }
  },

  // ユンノ：4本の 棒（出た目の ぶんだけ 平らな 面が 上）
  yut(ctx, s, look, tv) {
    const { w, h } = s;
    rr(ctx, -w / 2, -h / 2, w, h, s.chamfer);
    fill(ctx, '#c62828');
    line(ctx, 'rgba(0,0,0,0.3)', 1.2);
    const v = tv ? tv.yut || 0 : 3;
    const flat = v === 5 ? 0 : v; // モは 4本とも まるい面（うら）
    for (let i = 0; i < 4; i++) {
      const x = -w * 0.33 + i * w * 0.22;
      rr(ctx, x - 4, -h / 2 + 4, 8, h - 8, 4);
      fill(ctx, i < flat ? look.body : '#8d6e63');
      line(ctx, 'rgba(60,30,10,0.5)', 1);
      if (i < flat) {
        ctx.strokeStyle = 'rgba(120,60,20,0.8)';
        ctx.lineWidth = 1;
        for (const yy of [-h * 0.2, 0, h * 0.2]) {
          ctx.beginPath();
          ctx.moveTo(x - 2.5, yy - 2);
          ctx.lineTo(x + 2.5, yy + 2);
          ctx.moveTo(x + 2.5, yy - 2);
          ctx.lineTo(x - 2.5, yy + 2);
          ctx.stroke();
        }
      }
    }
  },

  // ブーメ：ブーメラン（くの字）。アボリジナルアートの 点もよう
  boomerang(ctx, s, look) {
    const { w, h } = s;
    ctx.beginPath();
    ctx.moveTo(-w / 2, h * 0.1);
    ctx.quadraticCurveTo(-w * 0.1, -h * 0.9, 0, -h * 0.5);
    ctx.quadraticCurveTo(w * 0.1, -h * 0.9, w / 2, h * 0.1);
    ctx.quadraticCurveTo(w * 0.45, h * 0.5, w * 0.35, h * 0.35);
    ctx.quadraticCurveTo(w * 0.05, -h * 0.15, 0, -h * 0.05);
    ctx.quadraticCurveTo(-w * 0.05, -h * 0.15, -w * 0.35, h * 0.35);
    ctx.quadraticCurveTo(-w * 0.45, h * 0.5, -w / 2, h * 0.1);
    ctx.closePath();
    fill(ctx, look.body);
    line(ctx, 'rgba(90,50,20,0.6)', 1.3);
    const dots = ['#fff', '#ffeb3b', '#e53935'];
    for (let i = 0; i < 12; i++) {
      const tt = i / 11;
      const x = -w * 0.42 + tt * w * 0.84;
      const y = -h * 0.05 - Math.sin(tt * Math.PI) * h * 0.38 + h * 0.08;
      circle(ctx, x, y, 1.6);
      fill(ctx, dots[i % 3]);
    }
  },

  // ピニャ：ピニャータ（星の 形の かざり・ひらひら）。割れると ひびと 穴
  pinata(ctx, s, look, tv) {
    const { w, h } = s;
    const cols = [look.body, '#ffeb3b', '#29b6f6', '#66bb6a', '#ab47bc'];
    rr(ctx, -w / 2, -h / 2, w, h, s.chamfer);
    fill(ctx, cols[0]);
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = cols[(i + 1) % cols.length];
      ctx.fillRect(-w / 2 + 3, -h / 2 + 4 + i * (h - 8) / 5, w - 6, (h - 8) / 10);
    }
    // ひらひら
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(-w / 2 + 4 + i * (w - 8) / 5, h / 2 - 1);
      ctx.lineTo(-w / 2 + 1 + i * (w - 8) / 5, h / 2 + 6);
      ctx.lineTo(-w / 2 + 7 + i * (w - 8) / 5, h / 2 + 6);
      ctx.closePath();
      fill(ctx, cols[i % cols.length]);
    }
    rr(ctx, -w / 2, -h / 2, w, h, s.chamfer);
    line(ctx, 'rgba(0,0,0,0.3)', 1.3);
    if (tv && tv.broken) {
      circle(ctx, w * 0.1, -h * 0.05, h * 0.2);
      fill(ctx, '#3e2723');
      ctx.strokeStyle = '#3e2723';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(w * 0.1, -h * 0.05);
      ctx.lineTo(-w * 0.3, -h * 0.4);
      ctx.moveTo(w * 0.1, -h * 0.05);
      ctx.lineTo(w * 0.4, h * 0.3);
      ctx.stroke();
    } else {
      sparkle(ctx, -w * 0.3, -h * 0.3, 3, '#fff');
    }
  },

  // マトリョ：マトリョーシカ（顔と 花もよう）。復活すると 色が かわる
  matryoshka(ctx, s, look, tv) {
    const { w, h } = s;
    const body = ['#d32f2f', '#1e88e5', '#43a047'][Math.min(2, tv ? tv.dolls || 0 : 0)];
    rr(ctx, -w / 2, -h / 2, w, h, s.chamfer);
    fill(ctx, body);
    line(ctx, 'rgba(0,0,0,0.35)', 1.3);
    // スカーフと 顔
    ctx.beginPath();
    ctx.ellipse(0, -h * 0.16, w * 0.36, h * 0.26, 0, 0, Math.PI * 2);
    fill(ctx, '#fff3e0');
    ctx.beginPath();
    ctx.ellipse(0, -h * 0.16, w * 0.24, h * 0.18, 0, 0, Math.PI * 2);
    fill(ctx, '#ffe0c2');
    eyes(ctx, w * 0.09, -h * 0.18, 1.8);
    circle(ctx, -w * 0.13, -h * 0.1, 2.2);
    fill(ctx, 'rgba(244,67,54,0.45)');
    circle(ctx, w * 0.13, -h * 0.1, 2.2);
    fill(ctx, 'rgba(244,67,54,0.45)');
    // エプロンの 花
    ctx.beginPath();
    ctx.ellipse(0, h * 0.22, w * 0.3, h * 0.2, 0, 0, Math.PI * 2);
    fill(ctx, '#fff8e1');
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      circle(ctx, Math.cos(a) * 4, h * 0.22 + Math.sin(a) * 4, 2.6);
      fill(ctx, '#ffca28');
    }
    circle(ctx, 0, h * 0.22, 2);
    fill(ctx, '#e53935');
  },

  // ---- 昔あそびシリーズ ----
  // オテダマ：着物の 布の お手玉。ぬい目が 十字
  otedama(ctx, s, look) {
    const { w, h } = s;
    rr(ctx, -w / 2, -h / 2, w, h, s.chamfer);
    fill(ctx, look.body);
    // 小花もよう
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 9; i++) {
      const x = -w / 2 + 7 + ((i * 13) % (w - 14));
      const y = -h / 2 + 7 + ((i * 11) % (h - 14));
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        circle(ctx, x + Math.cos(a) * 2, y + Math.sin(a) * 2, 1.2);
        ctx.fill();
      }
    }
    // ぬい目
    ctx.strokeStyle = 'rgba(120,20,20,0.5)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(0, -h / 2 + 3);
    ctx.lineTo(0, h / 2 - 3);
    ctx.moveTo(-w / 2 + 3, 0);
    ctx.lineTo(w / 2 - 3, 0);
    ctx.stroke();
    ctx.setLineDash([]);
    rr(ctx, -w / 2, -h / 2, w, h, s.chamfer);
    gloss(ctx, w / 2);
    line(ctx, 'rgba(120,20,20,0.45)', 1.3);
  },

  // コロビー：ビー玉。ガラスと 中の ねじれた 羽根。
  // 絵は 回さず（光は いつも 左上）、転がった 向き tv.roll.R で 中身だけ 変わる（roll.js）
  marble(ctx, s, look, tv) {
    const r = s.radius;
    circle(ctx, 0, 0, r);
    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.35, 1, 0, 0, r);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.35, look.body);
    g.addColorStop(1, 'rgba(0,120,170,0.85)');
    ctx.fillStyle = g;
    ctx.fill();
    // 中身（速く 転がって いる 間は 残像つき）
    drawRolled(ctx, tv, (R) => drawMarbleCore(ctx, r, R));
    // ガラスの 光（中身の 上に かぶる。玉が 転がっても 動かない）
    circle(ctx, -r * 0.36, -r * 0.42, r * 0.18);
    fill(ctx, 'rgba(255,255,255,0.85)');
    circle(ctx, 0, 0, r);
    line(ctx, 'rgba(0,90,130,0.6)', 1.3);
  },

  // ハゴイタン：羽子板と 羽根
  hagoita(ctx, s, look) {
    const { w, h } = s;
    // 持つところ
    rr(ctx, w * 0.12, -h * 0.16, w * 0.38, h * 0.32, 3);
    fill(ctx, '#8d6e63');
    // 板
    rr(ctx, -w / 2, -h / 2, w * 0.66, h, 8);
    fill(ctx, look.body);
    line(ctx, 'rgba(120,80,30,0.5)', 1.3);
    // 絵（着物の 人）
    rr(ctx, -w / 2 + 6, -h / 2 + 4, w * 0.5, h - 8, 6);
    fill(ctx, '#e91e63');
    circle(ctx, -w * 0.18, -h * 0.08, h * 0.2);
    fill(ctx, '#ffe0c2');
    ctx.beginPath();
    ctx.arc(-w * 0.18, -h * 0.13, h * 0.22, Math.PI, 0);
    fill(ctx, '#212121');
    ctx.fillStyle = '#ffd54f';
    ctx.fillRect(-w / 2 + 8, h * 0.18, w * 0.44, 3);
    // 羽根
    circle(ctx, w * 0.42, -h * 0.34, 3.5);
    fill(ctx, '#212121');
    for (const [a, c] of [[-0.9, '#e53935'], [-0.3, '#fdd835'], [0.3, '#43a047']]) {
      ctx.save();
      ctx.translate(w * 0.42, -h * 0.34);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.ellipse(0, -7, 2.5, 6, 0, 0, Math.PI * 2);
      fill(ctx, c);
      ctx.restore();
    }
  },

  // カゼダコ：角凧。「風」の字と 竹の 骨
  kite(ctx, s, look, tv) {
    const { w, h } = s;
    rr(ctx, -w / 2, -h / 2, w, h, 2);
    fill(ctx, look.body);
    ctx.strokeStyle = 'rgba(140,100,50,0.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-w / 2, -h / 2);
    ctx.lineTo(w / 2, h / 2);
    ctx.moveTo(w / 2, -h / 2);
    ctx.lineTo(-w / 2, h / 2);
    ctx.stroke();
    rr(ctx, -w / 2 + 2, -h / 2 + 2, w - 4, h - 4, 2);
    line(ctx, '#e53935', 3);
    text(ctx, T('風'), 0, 1, h * 0.6, '#c62828', w);
    // しっぽ
    ctx.strokeStyle = '#e53935';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.quadraticCurveTo(6, h / 2 + 6, 0, h / 2 + 11);
    ctx.stroke();
    // 風に 乗っている ときの すじ
    if (tv && tv.kite) {
      const t = now() / 120;
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const y = -h / 2 + 8 + i * 14;
        const o = (t + i * 7) % 16;
        ctx.beginPath();
        ctx.moveTo(-w / 2 - 18 + o, y);
        ctx.lineTo(-w / 2 - 6 + o, y);
        ctx.stroke();
      }
    }
  },

  // コマワール：こま（上から）。回っている間は すじが 回る
  koma(ctx, s, look, tv) {
    const r = s.radius;
    const cols = [look.body, '#fdd835', '#2e7d32', '#fff', look.body];
    for (let i = 0; i < cols.length; i++) {
      circle(ctx, 0, 0, r * (1 - i * 0.18));
      fill(ctx, cols[i]);
    }
    circle(ctx, 0, 0, r);
    line(ctx, 'rgba(0,0,0,0.4)', 1.3);
    // 心棒
    circle(ctx, 0, 0, r * 0.12);
    fill(ctx, '#5d4037');
    if (!(tv && tv.topTired)) drawWhirl(ctx, { shape: s, look }, tv ? whirlAngle(look, tv) : 0.4);
  },

  // ハンドスピナー：3つの 羽根と まん中の 軸。回っている 間は くるくる 回って 見える（色で 能力が ちがう）
  spinner(ctx, s, look, tv) {
    const r = s.radius;
    const c = look.spinColor;
    const metal = c === 'silver' || c === 'gold';
    const whirl = whirlAngle(look, tv); // 回っている 見た目
    const a = whirl || 0;
    ctx.save();
    ctx.rotate(a);
    const lobeR = r * 0.4;
    const lobeD = r * 0.58;
    // 羽根を つなぐ 本体（3つの 羽根の まるい 形）
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const t = (i / 3) * Math.PI * 2 - Math.PI / 2;
      ctx.moveTo(Math.cos(t) * lobeD + lobeR, Math.sin(t) * lobeD);
      ctx.arc(Math.cos(t) * lobeD, Math.sin(t) * lobeD, lobeR, 0, Math.PI * 2);
    }
    ctx.moveTo(r * 0.42, 0);
    ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
    let g = look.body;
    if (metal) {
      g = ctx.createLinearGradient(-r, -r, r, r);
      g.addColorStop(0, c === 'gold' ? '#fff3c4' : '#f5f7f8');
      g.addColorStop(0.5, look.body);
      g.addColorStop(1, c === 'gold' ? '#c79100' : '#78909c');
    }
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    // 羽根の 中の おもり（ベアリング）
    for (let i = 0; i < 3; i++) {
      const t = (i / 3) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(t) * lobeD;
      const y = Math.sin(t) * lobeD;
      circle(ctx, x, y, lobeR * 0.62);
      fill(ctx, '#cfd8dc');
      circle(ctx, x, y, lobeR * 0.62);
      line(ctx, 'rgba(0,0,0,0.3)', 1);
      circle(ctx, x - lobeR * 0.15, y - lobeR * 0.15, lobeR * 0.18);
      fill(ctx, 'rgba(255,255,255,0.8)');
    }
    ctx.restore();
    // まん中の 軸（回らない）
    circle(ctx, 0, 0, r * 0.26);
    fill(ctx, metal ? '#eceff1' : '#fafafa');
    circle(ctx, 0, 0, r * 0.26);
    line(ctx, 'rgba(0,0,0,0.35)', 1.2);
    circle(ctx, 0, 0, r * 0.12);
    fill(ctx, look.body);
    // 回っている しるし（まわりの 線）
    if (whirl !== null) drawWhirl(ctx, { shape: s, look }, a);
  },

  // メンコン：丸めんこ。「武」の字
  menko(ctx, s, look) {
    const r = s.radius;
    circle(ctx, 0, 0, r);
    fill(ctx, '#fbc02d');
    circle(ctx, 0, 0, r * 0.84);
    fill(ctx, look.body);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.save();
      ctx.rotate(a);
      ctx.fillStyle = i % 2 ? '#e53935' : '#fff';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r * 0.84, 0, Math.PI / 6);
      ctx.closePath();
      ctx.globalAlpha = 0.25;
      ctx.fill();
      ctx.restore();
    }
    circle(ctx, 0, 0, r * 0.5);
    fill(ctx, '#fff');
    text(ctx, T('武'), 0, 1, r * 0.75, '#c62828', r);
    circle(ctx, 0, 0, r);
    line(ctx, 'rgba(0,0,0,0.4)', 1.3);
  },

  // トンボン：竹とんぼ（羽根と まん中の 軸）
  taketombo(ctx, s, look) {
    const { w, h } = s;
    for (const k of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.2);
      ctx.quadraticCurveTo(k * w * 0.3, -h / 2, k * w / 2, -h * 0.15);
      ctx.lineTo(k * w / 2, h * 0.25);
      ctx.quadraticCurveTo(k * w * 0.3, h / 2, 0, h * 0.2);
      ctx.closePath();
      fill(ctx, k < 0 ? look.body : '#c49a4f');
      line(ctx, 'rgba(110,80,30,0.6)', 1.2);
    }
    ctx.strokeStyle = 'rgba(110,80,30,0.35)';
    ctx.lineWidth = 1;
    for (const x of [-w * 0.32, -w * 0.16, w * 0.16, w * 0.32]) {
      ctx.beginPath();
      ctx.moveTo(x, -h * 0.3);
      ctx.lineTo(x, h * 0.3);
      ctx.stroke();
    }
    circle(ctx, 0, 0, h * 0.32);
    fill(ctx, '#8d6e63');
    circle(ctx, 0, 0, h * 0.32);
    line(ctx, 'rgba(60,40,20,0.6)', 1.2);
  },

  // ケンダマン：けん（木）と 糸で つながった 赤い玉
  kendama(ctx, s, look) {
    const { w, h } = s;
    // 糸
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-w * 0.1, 0);
    ctx.bezierCurveTo(w * 0.05, h * 0.45, w * 0.15, -h * 0.4, w * 0.25, 0);
    ctx.stroke();
    // けん（十字と 皿）
    rr(ctx, -w / 2 + 2, -h * 0.12, w * 0.45, h * 0.24, 3);
    fill(ctx, look.body);
    rr(ctx, -w * 0.32, -h / 2 + 2, w * 0.12, h - 4, 3);
    fill(ctx, look.body);
    for (const y of [-h / 2 + 5, h / 2 - 5]) {
      circle(ctx, -w * 0.26, y, 5);
      fill(ctx, '#bcaaa4');
      line(ctx, 'rgba(80,50,30,0.5)', 1);
    }
    // 玉
    const r = h * 0.38;
    circle(ctx, w / 2 - r - 1, 0, r);
    const g = ctx.createRadialGradient(w / 2 - r - 4, -4, 1, w / 2 - r - 1, 0, r);
    g.addColorStop(0, '#ff8a80');
    g.addColorStop(1, '#c62828');
    ctx.fillStyle = g;
    ctx.fill();
    line(ctx, 'rgba(100,0,0,0.5)', 1.2);
    circle(ctx, w / 2 - r - 1, 0, r * 0.18);
    fill(ctx, '#3e2723');
  },

  // ダルマン：だるま落とし（上から）。まわりに 残っている 段、まん中に だるまの 顔
  darumaotoshi(ctx, s, look, tv) {
    const r = s.radius;
    const left = tv ? tv.parts ?? 3 : 3;
    const cols = ['#43a047', '#fdd835', '#1e88e5'];
    for (let i = left - 1; i >= 0; i--) {
      circle(ctx, 0, 0, r * (0.72 + 0.1 * (i + 1)));
      fill(ctx, cols[i]);
      line(ctx, 'rgba(0,0,0,0.3)', 1);
    }
    const hr = r * 0.72;
    circle(ctx, 0, 0, hr);
    fill(ctx, look.body);
    line(ctx, 'rgba(90,0,0,0.5)', 1.3);
    ctx.beginPath();
    ctx.ellipse(0, -hr * 0.1, hr * 0.6, hr * 0.5, 0, 0, Math.PI * 2);
    fill(ctx, '#fff3e0');
    eyes(ctx, hr * 0.25, -hr * 0.15, 2.6);
    ctx.strokeStyle = '#212121';
    ctx.lineWidth = 2;
    for (const k of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(k * hr * 0.1, -hr * 0.42);
      ctx.lineTo(k * hr * 0.42, -hr * 0.35);
      ctx.stroke();
    }
    ctx.fillStyle = '#ffd54f';
    ctx.fillRect(-hr * 0.35, hr * 0.5, hr * 0.7, 3);
  },

  // ハジキング：おはじき。平たい ガラスに 花もよう。キラッ
  ohajiki(ctx, s, look) {
    const r = s.radius;
    ctx.beginPath();
    for (let i = 0; i <= 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const rr2 = r * (0.95 + 0.05 * Math.sin(a * 5));
      i ? ctx.lineTo(Math.cos(a) * rr2, Math.sin(a) * rr2) : ctx.moveTo(Math.cos(a) * rr2, Math.sin(a) * rr2);
    }
    ctx.closePath();
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 1, 0, 0, r);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.5, look.body);
    g.addColorStop(1, 'rgba(0,150,170,0.85)');
    ctx.fillStyle = g;
    ctx.fill();
    line(ctx, 'rgba(0,110,130,0.6)', 1.3);
    // 花
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * r * 0.32, Math.sin(a) * r * 0.32, r * 0.22, r * 0.12, a, 0, Math.PI * 2);
      fill(ctx, 'rgba(255,128,171,0.85)');
    }
    circle(ctx, 0, 0, r * 0.14);
    fill(ctx, '#ffeb3b');
    const t = now() / 400;
    sparkle(ctx, -r * 0.45, -r * 0.45, 3 + 2 * Math.abs(Math.sin(t)));
    sparkle(ctx, r * 0.5, r * 0.3, 2 + 2 * Math.abs(Math.sin(t + 2)));
  },

  // ---- 給食シリーズ ----
  // ギュウニュウ：牛乳パック（上から見ると 屋根の 折り目）
  milkpack(ctx, s, look) {
    const { w, h } = s;
    rr(ctx, -w / 2, -h / 2, w, h, 3);
    fill(ctx, look.body);
    line(ctx, 'rgba(30,80,160,0.6)', 1.5);
    // 青い 帯
    ctx.fillStyle = '#1e6fd0';
    ctx.fillRect(-w / 2 + 2, h / 2 - 11, w - 4, 9);
    // 屋根（まん中の 折り目と 2まいの 面）
    ctx.fillStyle = '#e8eef5';
    ctx.fillRect(-w / 2 + 3, -h / 2 + 3, w - 6, h * 0.42);
    ctx.strokeStyle = 'rgba(60,90,130,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 3, -h / 2 + 3 + h * 0.21);
    ctx.lineTo(w / 2 - 3, -h / 2 + 3 + h * 0.21);
    ctx.stroke();
    text(ctx, T('牛乳'), 0, h * 0.08, h * 0.26, '#1e6fd0', w * 0.8);
    // ストロー
    ctx.fillStyle = '#ff7043';
    ctx.fillRect(w * 0.22, -h / 2 - 3, 4, h * 0.3);
  },

  // ミソシル：おわんに みそ汁。豆腐・わかめ・ねぎ。湯気が 立つと 見えにくい
  misosoup(ctx, s, look, tv) {
    const r = s.radius;
    circle(ctx, 0, 0, r);
    fill(ctx, '#7f1d1d'); // うるしの おわん
    line(ctx, 'rgba(0,0,0,0.4)', 1.5);
    circle(ctx, 0, 0, r * 0.82);
    const g = ctx.createRadialGradient(-r * 0.2, -r * 0.2, 2, 0, 0, r * 0.82);
    g.addColorStop(0, '#c48a55');
    g.addColorStop(1, look.body);
    ctx.fillStyle = g;
    ctx.fill();
    // 豆腐
    ctx.fillStyle = '#fffdf5';
    for (const [x, y, a] of [[-8, -4, 0.3], [6, 6, -0.2], [7, -9, 0.6]]) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      ctx.fillRect(-4, -4, 8, 8);
      ctx.restore();
    }
    // わかめ
    ctx.fillStyle = '#2e5e2e';
    for (const [x, y] of [[-6, 9], [10, -1], [-12, -10]]) {
      ctx.beginPath();
      ctx.ellipse(x, y, 5, 2.5, x * 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    // ねぎ
    ctx.strokeStyle = '#7cb342';
    ctx.lineWidth = 1.5;
    for (const [x, y] of [[0, -2], [-2, 12], [13, 8], [-14, 2]]) {
      circle(ctx, x, y, 2);
      ctx.stroke();
    }
    // 湯気（近くに 相手がいると もくもく）
    const t = now() / 500;
    const thick = tv && tv.steamy;
    const n = thick ? 6 : 2;
    for (let i = 0; i < n; i++) {
      const a = i * 2.1 + t * 0.6;
      const d = r * (thick ? 0.35 : 0.2) + Math.sin(t + i) * 3;
      ctx.fillStyle = `rgba(255,255,255,${thick ? 0.72 : 0.35})`;
      circle(ctx, Math.cos(a) * d, Math.sin(a) * d, r * (thick ? 0.48 : 0.25) * (0.85 + 0.15 * Math.sin(t * 2 + i)));
      ctx.fill();
    }
  },

  // チクワ：焼き色の ついた ちくわ。はしに 穴
  chikuwa(ctx, s, look) {
    const { w, h } = s;
    rr(ctx, -w / 2, -h / 2, w, h, h / 2);
    fill(ctx, look.body);
    // 焼き色
    const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    g.addColorStop(0, 'rgba(150,80,20,0.25)');
    g.addColorStop(0.5, 'rgba(160,85,25,0.85)');
    g.addColorStop(1, 'rgba(150,80,20,0.25)');
    rr(ctx, -w / 2 + 8, -h / 2 + 1, w - 16, h - 2, h / 2 - 1);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.fillStyle = 'rgba(90,45,10,0.45)';
    for (let i = 0; i < 9; i++) {
      ctx.beginPath();
      ctx.ellipse(-w / 2 + 12 + i * 5, ((i * 7) % 9) - 4, 2.5, 1.4, 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    // はしの 穴（のぞき穴）
    ctx.beginPath();
    ctx.ellipse(w / 2 - 6, 0, 5, h / 2 - 2, 0, 0, Math.PI * 2);
    fill(ctx, '#f9ead0');
    ctx.beginPath();
    ctx.ellipse(w / 2 - 6, 0, 2.5, h / 2 - 6, 0, 0, Math.PI * 2);
    fill(ctx, '#3b2a1a');
    rr(ctx, -w / 2, -h / 2, w, h, h / 2);
    line(ctx, 'rgba(110,60,20,0.5)', 1.2);
  },

  // ナットウ：パックの中の 豆と ネバネバの 糸。たれと からし
  natto(ctx, s, look) {
    const { w, h } = s;
    rr(ctx, -w / 2, -h / 2, w, h, s.chamfer);
    fill(ctx, '#f4f1ea'); // パック
    line(ctx, 'rgba(0,0,0,0.3)', 1.2);
    rr(ctx, -w / 2 + 4, -h / 2 + 4, w - 8, h - 8, 4);
    fill(ctx, '#8a5a24');
    // 豆
    for (let i = 0; i < 18; i++) {
      const x = -w / 2 + 8 + ((i * 13) % (w - 16));
      const y = -h / 2 + 8 + ((i * 17) % (h - 16));
      ctx.beginPath();
      ctx.ellipse(x, y, 3.6, 2.8, i, 0, Math.PI * 2);
      fill(ctx, i % 3 ? look.body : '#b07c3a');
    }
    // ネバネバ
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(-w / 2 + 6 + i * 9, -h / 2 + 7);
      ctx.bezierCurveTo(-w / 4 + i * 6, 0, w / 4 - i * 4, -h / 4 + i * 3, w / 2 - 8 - i * 5, h / 2 - 8);
      ctx.stroke();
    }
    // たれ と からし
    rr(ctx, w * 0.06, -h / 2 + 5, 11, 7, 2);
    fill(ctx, '#e65100');
    rr(ctx, w * 0.06 + 12, -h / 2 + 5, 7, 7, 2);
    fill(ctx, '#fdd835');
  },

  // ソフトメン：ふくろに入った くねくねの めん
  softmen(ctx, s, look) {
    const { w, h } = s;
    rr(ctx, -w / 2, -h / 2, w, h, s.chamfer);
    fill(ctx, look.body);
    ctx.strokeStyle = 'rgba(220,180,90,0.9)';
    ctx.lineWidth = 2;
    for (let j = 0; j < 4; j++) {
      const y0 = -h / 2 + 4 + j * ((h - 8) / 3);
      ctx.beginPath();
      for (let x = -w / 2 + 5; x <= w / 2 - 5; x += 2) {
        const y = y0 + Math.sin(x * 0.35 + j * 1.3) * 1.6;
        x === -w / 2 + 5 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // ふくろの つや と はし
    rr(ctx, -w / 2, -h / 2, w, h, s.chamfer);
    gloss(ctx, w / 2);
    line(ctx, 'rgba(160,130,60,0.55)', 1.2);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillRect(-w / 2 + 2, -h / 2 + 3, 4, h - 6);
    ctx.fillRect(w / 2 - 6, -h / 2 + 3, 4, h - 6);
  },

  // カラアゲ：でこぼこの 衣と レモン
  karaage(ctx, s, look, tv) {
    const r = s.radius;
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const rr2 = r * (0.9 + 0.08 * Math.sin(a * 5 + 1) + 0.05 * Math.sin(a * 9));
      i ? ctx.lineTo(Math.cos(a) * rr2, Math.sin(a) * rr2) : ctx.moveTo(Math.cos(a) * rr2, Math.sin(a) * rr2);
    }
    ctx.closePath();
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 2, 0, 0, r);
    g.addColorStop(0, '#f0b45a');
    g.addColorStop(1, look.body);
    ctx.fillStyle = g;
    ctx.fill();
    line(ctx, 'rgba(110,50,10,0.5)', 1.3);
    // カリカリ
    ctx.fillStyle = 'rgba(120,55,15,0.55)';
    for (let i = 0; i < 12; i++) {
      const a = i * 2.4;
      const d = r * (0.2 + ((i * 37) % 60) / 100);
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * d, Math.sin(a) * d, 2.6, 1.6, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,230,160,0.7)';
    for (let i = 0; i < 6; i++) {
      const a = i * 1.9 + 0.5;
      circle(ctx, Math.cos(a) * r * 0.45, Math.sin(a) * r * 0.45, 1.5);
      ctx.fill();
    }
    // レモン（じゃんけんを 使ったら なし）
    if (!tv || !tv.jankenUsed) {
      ctx.beginPath();
      ctx.moveTo(r * 0.25, -r * 0.95);
      ctx.arc(r * 0.25, -r * 0.95, r * 0.42, 0.2, Math.PI - 0.2);
      ctx.closePath();
      fill(ctx, '#fff176');
      line(ctx, '#f9a825', 1.2);
    }
  },

  // レイトウミカン：みかん。最初は 霜で 白い。溶けると 水てき
  frozenmikan(ctx, s, look, tv) {
    const r = s.radius;
    const melt = tv ? tv.melt || 0 : 0;
    circle(ctx, 0, 0, r);
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 2, 0, 0, r);
    g.addColorStop(0, '#ffcc80');
    g.addColorStop(1, look.body);
    ctx.fillStyle = g;
    ctx.fill();
    line(ctx, 'rgba(160,80,0,0.5)', 1.3);
    // つぶつぶ・へた・おしり：転がると 回りこむ（roll.js）。へたが うらへ 回ると おしりの 点が 見える
    inBall(ctx, r, () =>
      drawRolled(ctx, tv, (R) => {
        ctx.fillStyle = 'rgba(200,100,0,0.35)';
        sphDots(ctx, R, r, MIKAN_DOTS, 1);
        ctx.fillStyle = 'rgba(170,85,0,0.55)';
        sphDots(ctx, R, r, [MIKAN_TOP.map((v) => -v)], 1.8);
        if (turn(R, MIKAN_TOP)[2] > 0.12) {
          ctx.fillStyle = '#558b2f';
          ctx.beginPath();
          MIKAN_STEM.forEach((p, i) => {
            const q = turn(R, p);
            i ? ctx.lineTo(q[0] * r, q[1] * r) : ctx.moveTo(q[0] * r, q[1] * r);
          });
          ctx.closePath();
          ctx.fill();
        }
      }),
    );
    // 霜（溶けると うすくなる）
    if (melt < 1) {
      circle(ctx, 0, 0, r);
      ctx.fillStyle = `rgba(235,248,255,${0.55 * (1 - melt)})`;
      ctx.fill();
      for (let i = 0; i < 5; i++) {
        const a = i * 1.3 + 0.4;
        sparkle(ctx, Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6, 3.5, `rgba(255,255,255,${0.9 * (1 - melt)})`);
      }
    }
    // 水てき（溶けてきたら）
    if (melt > 0.3) {
      ctx.fillStyle = 'rgba(120,190,255,0.75)';
      for (const [x, y] of [[r * 0.95, r * 0.3], [-r * 0.7, r * 0.8], [r * 0.2, -r * 1.02]]) {
        ctx.beginPath();
        ctx.ellipse(x, y, 2.6, 3.4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  },

  // プリン：カラメル・ホイップ・さくらんぼ。いつも ぷるぷる
  pudding(ctx, s, look, tv) {
    const r = s.radius;
    const t = now() / 90;
    const amp = tv && tv.wobbly ? 0.09 : 0.03;
    ctx.save();
    ctx.scale(1 + amp * Math.sin(t), 1 - amp * Math.sin(t));
    // お皿
    circle(ctx, 0, 0, r);
    fill(ctx, '#f5f5f5');
    line(ctx, 'rgba(0,0,0,0.2)', 1.2);
    // プリン
    circle(ctx, 0, 0, r * 0.82);
    fill(ctx, look.body);
    circle(ctx, 0, 0, r * 0.55);
    fill(ctx, '#8d4f1a'); // カラメル
    circle(ctx, 0, 0, r * 0.55);
    gloss(ctx, r * 0.55);
    // ホイップ
    ctx.fillStyle = '#fffaf0';
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      circle(ctx, Math.cos(a) * 5, Math.sin(a) * 5, 4.2);
      ctx.fill();
    }
    // さくらんぼ
    circle(ctx, 1, -1, 4.5);
    fill(ctx, '#e53935');
    circle(ctx, -0.5, -2.5, 1.4);
    fill(ctx, 'rgba(255,255,255,0.8)');
    ctx.restore();
  },

  // カレーライス：お皿に ごはんと カレー（にんじん・じゃがいも・お肉）
  curry(ctx, s, look) {
    const { w, h } = s;
    rr(ctx, -w / 2, -h / 2, w, h, s.chamfer);
    fill(ctx, look.body);
    line(ctx, 'rgba(0,0,0,0.25)', 1.2);
    // ごはん（左）
    ctx.beginPath();
    ctx.ellipse(-w * 0.16, 0, w * 0.26, h * 0.34, 0, 0, Math.PI * 2);
    fill(ctx, '#fffdf7');
    ctx.fillStyle = 'rgba(200,190,170,0.6)';
    for (let i = 0; i < 12; i++) {
      ctx.beginPath();
      ctx.ellipse(-w * 0.3 + ((i * 7) % 20), -h * 0.2 + ((i * 11) % 16), 2, 1, i, 0, Math.PI * 2);
      ctx.fill();
    }
    // カレー（右）
    ctx.beginPath();
    ctx.ellipse(w * 0.14, 0, w * 0.27, h * 0.36, 0, 0, Math.PI * 2);
    fill(ctx, '#b8701e');
    ctx.beginPath();
    ctx.ellipse(w * 0.1, -h * 0.08, w * 0.15, h * 0.12, 0, 0, Math.PI * 2);
    fill(ctx, 'rgba(255,200,120,0.35)');
    // 具
    const chunk = (x, y, c, sz) => {
      rr(ctx, x - sz / 2, y - sz / 2, sz, sz, 2);
      fill(ctx, c);
    };
    chunk(w * 0.08, h * 0.12, '#ff7043', 6);
    chunk(w * 0.24, -h * 0.1, '#ffe082', 7);
    chunk(w * 0.26, h * 0.16, '#6d3b1a', 6);
    chunk(w * 0.02, -h * 0.16, '#ffe082', 5);
    // スプーン
    ctx.fillStyle = '#b0bec5';
    ctx.fillRect(-w / 2 + 6, h / 2 - 6, w * 0.4, 2.5);
  },

  // アゲパン：さとう たっぷり。キラッと 光る
  agepan(ctx, s, look) {
    const { w, h } = s;
    rr(ctx, -w / 2, -h / 2, w, h, s.chamfer);
    const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    g.addColorStop(0, '#eab676');
    g.addColorStop(1, look.body);
    ctx.fillStyle = g;
    ctx.fill();
    line(ctx, 'rgba(120,60,10,0.5)', 1.3);
    // 砂糖
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    for (let i = 0; i < 46; i++) {
      const x = -w / 2 + 5 + ((i * 29) % (w - 10));
      const y = -h / 2 + 4 + ((i * 17) % (h - 8));
      ctx.fillRect(x, y, 1.8, 1.8);
    }
    rr(ctx, -w / 2, -h / 2, w, h, s.chamfer);
    gloss(ctx, w / 2);
    const t = now() / 350;
    sparkle(ctx, -w * 0.22, -h * 0.12, 3 + 2 * Math.abs(Math.sin(t)));
    sparkle(ctx, w * 0.25, h * 0.15, 3 + 2 * Math.abs(Math.sin(t + 1.7)));
  },
};
