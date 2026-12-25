// 机の 上に おく もの（えんぴつ・定規・ブロック・ドミノ）と、消しゴムから 外れた もの（パーツ・から・ネタ・カバー・消しカス）の 立体の もと
// 絵は まっすぐ（右向き）に かく。高さと 質感は materials.js の 消しゴムと 同じ 決め方
import { FONT, T } from '../../i18n.js';
import { roundRectPath } from '../drawEraser.js';

const box = (c, x, y, w, h, r) => {
  c.beginPath();
  roundRectPath(c, x, y, w, h, r);
};
const step = (v, soft = 0.6) => Math.max(0, Math.min(1, v / soft + 0.5)); // 0 を さかいに 0→1

// ---- えんぴつ：六角の じく・金具・消しゴム・けずった 先 ----
const TIP = 27; // けずった ところの 長さ
const PINK = 13;
const RING = 12;

function pencil(L, W) {
  const hl = L / 2;
  const hw = W / 2;
  const H = W * 0.86;
  const x0 = -hl + PINK; // 金具の はじまり
  const x1 = x0 + RING; // じくの はじまり
  const x2 = hl - TIP; // けずりはじめ
  return {
    mat: { h: H, edge: 0.7, puff: 0, gloss: 0.6, shin: 46, grain: 0.02, emboss: 0.12, push: 1.1, autoMetal: 0.9 },
    raise: (x, y) => {
      const a = Math.abs(y);
      if (x > x2) {
        // 円すい：先へ いくほど 細く、少し さがる
        const t = Math.min(1, (x - x2) / TIP);
        const r = hw * (1 - t) + 0.7 * t;
        const axis = H * (0.5 - 0.22 * t);
        return axis + Math.sqrt(Math.max(0, r * r - a * a)) * (H / W) - H;
      }
      // 六角：上の 面は たいら、となりの 面は ななめに さがる
      const hex = -Math.max(0, a - hw * 0.5) * 0.98;
      if (x > x1) return hex;
      const round = (Math.sqrt(Math.max(0, hw * hw - a * a)) / hw - 1) * H * 0.55;
      if (x > x0) {
        // 金具：丸い 筒に みぞ
        const k = (x - x0) / RING;
        const groove = Math.max(0, 1 - Math.abs(k - 0.32) / 0.09) + Math.max(0, 1 - Math.abs(k - 0.68) / 0.09);
        return round + 0.5 - groove * 0.9;
      }
      const end = Math.max(0, 1 - (x + hl) / 4.5); // 消しゴムの 先は 丸い
      return round - end * end * H * 0.4 - 0.4;
    },
    glossAt: (x) => (x > x2 || x < x0 ? 0.25 : 1),
    draw: (c) => {
      // 消しゴム
      c.fillStyle = '#ef8fae';
      box(c, -hl, -hw + 0.3, PINK + 3, W - 0.6, 4);
      c.fill();
      c.fillStyle = 'rgba(120,60,80,0.16)';
      box(c, -hl, -hw + 0.3, 3, W - 0.6, 1.5);
      c.fill();
      // 金具
      c.fillStyle = '#c3c7cd';
      c.fillRect(x0, -hw, RING, W);
      c.fillStyle = '#8f959e';
      for (const k of [0.32, 0.68]) c.fillRect(x0 + RING * k - 0.6, -hw, 1.2, W);
      // けずった ところ（木）
      const wood = c.createLinearGradient(x2 - 4, 0, hl, 0);
      wood.addColorStop(0, '#eccb98');
      wood.addColorStop(1, '#e3b97f');
      c.fillStyle = wood;
      c.beginPath();
      c.moveTo(x2 - 5, -hw);
      c.lineTo(x2, -hw);
      c.lineTo(hl - 1.2, -0.8);
      c.quadraticCurveTo(hl, 0, hl - 1.2, 0.8);
      c.lineTo(x2, hw);
      c.lineTo(x2 - 5, hw);
      c.closePath();
      c.fill();
      c.strokeStyle = 'rgba(150,100,50,0.28)';
      c.lineWidth = 0.5;
      for (const k of [-0.62, -0.3, 0.05, 0.38, 0.7]) {
        c.beginPath();
        c.moveTo(x2 - 3, k * hw);
        c.lineTo(hl - 9, k * hw * 0.36);
        c.stroke();
      }
      // しん
      const lr = hw * (9.5 / TIP);
      c.fillStyle = '#3d3f45';
      c.beginPath();
      c.moveTo(hl - 9.5, -lr);
      c.quadraticCurveTo(hl - 8.2, 0, hl - 9.5, lr);
      c.lineTo(hl - 1, 0.8);
      c.quadraticCurveTo(hl, 0, hl - 1, -0.8);
      c.closePath();
      c.fill();
      // じく：けずった さかいは 六角の 面ごとに 波に なる
      c.fillStyle = '#f2b92c';
      c.beginPath();
      c.moveTo(x1, -hw);
      c.lineTo(x2 - 2, -hw);
      c.quadraticCurveTo(x2 + 3.4, -hw * 0.75, x2 - 1.5, -hw * 0.5);
      c.quadraticCurveTo(x2 + 5, 0, x2 - 1.5, hw * 0.5);
      c.quadraticCurveTo(x2 + 3.4, hw * 0.75, x2 - 2, hw);
      c.lineTo(x1, hw);
      c.closePath();
      c.fill();
      // 金の はく押し
      c.fillStyle = 'rgba(122,74,10,0.62)';
      c.font = `800 ${W * 0.36}px ${FONT}`;
      c.textBaseline = 'middle';
      c.textAlign = 'left';
      c.fillText('HB', x1 + 9, 0.3);
      c.fillRect(x1 + 4, -hw * 0.34, 1.2, hw * 0.68);
      c.fillRect(x1 + 22, -hw * 0.34, 1.2, hw * 0.68);
    },
  };
}

// ---- 定規：すけた 板。目もりの がわは ななめに うすい ----
function ruler(L, W) {
  const hl = L / 2;
  const hw = W / 2;
  return {
    mat: { h: 3.4, edge: 0.6, puff: 0, gloss: 1.1, shin: 90, grain: 0, emboss: 0.05, push: 1, clear: 0.55, cut: 0.1 },
    raise: (x, y) => -Math.max(0, 1 - (y + hw) / (W * 0.36)) * 2.1,
    draw: (c) => {
      const g = c.createLinearGradient(0, -hw, 0, hw);
      g.addColorStop(0, 'rgba(196,232,250,0.5)');
      g.addColorStop(0.36, 'rgba(176,222,246,0.62)');
      g.addColorStop(0.4, 'rgba(158,211,240,0.72)');
      g.addColorStop(1, 'rgba(150,205,236,0.78)');
      c.fillStyle = g;
      box(c, -hl, -hw, L, W, 2.4);
      c.fill();
      c.strokeStyle = 'rgba(50,120,170,0.7)';
      c.lineWidth = 0.9;
      box(c, -hl + 0.45, -hw + 0.45, L - 0.9, W - 0.9, 2.1);
      c.stroke();
      c.fillStyle = 'rgba(24,60,92,0.92)';
      for (let i = 0; i * 10 <= L - 8; i++) {
        const x = -hl + 4 + i * 10;
        const len = i % 5 === 0 ? W * 0.36 : W * 0.25;
        c.fillRect(x - 0.45, -hw + 0.8, 0.9, len);
        if (i * 10 + 5 <= L - 8) c.fillRect(x + 4.7, -hw + 0.8, 0.6, W * 0.17);
      }
      c.font = `800 ${W * 0.32}px ${FONT}`;
      c.textBaseline = 'middle';
      c.textAlign = 'center';
      for (let i = 5; i * 10 <= L - 12; i += 5) c.fillText(String(i), -hl + 4 + i * 10, hw * 0.16);
      // つるす 穴
      c.globalCompositeOperation = 'destination-out';
      c.beginPath();
      c.arc(hl - 7, hw * 0.36, 2.2, 0, Math.PI * 2);
      c.fill();
      c.globalCompositeOperation = 'source-over';
      c.strokeStyle = 'rgba(50,120,170,0.7)';
      c.lineWidth = 0.7;
      c.stroke();
    },
  };
}

// ---- ブロック：ポッチが 4×2 ----
function block(L, W, color) {
  const hl = L / 2;
  const hw = W / 2;
  const r = Math.min(L / 4, W / 2) * 0.33;
  const near = (x, y) => {
    const sx = L / 4;
    const sy = W / 2;
    const dx = x + hl - (Math.min(3, Math.max(0, Math.floor((x + hl) / sx))) + 0.5) * sx;
    const dy = y + hw - (Math.min(1, Math.max(0, Math.floor((y + hw) / sy))) + 0.5) * sy;
    return Math.hypot(dx, dy);
  };
  return {
    mat: { h: 13, edge: 0.9, puff: 0, gloss: 0.8, shin: 60, grain: 0, emboss: 0, push: 1.4 },
    raise: (x, y) => step(r - near(x, y), 0.9) * 3.2,
    draw: (c) => {
      c.fillStyle = color || '#42a5f5';
      box(c, -hl, -hw, L, W, 1.6);
      c.fill();
      // ポッチの つけ根の かげ
      c.strokeStyle = 'rgba(0,0,0,0.16)';
      c.lineWidth = 0.8;
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 2; j++) {
          c.beginPath();
          c.arc(-hl + (L / 4) * (i + 0.5), -hw + (W / 2) * (j + 0.5), r + 0.3, 0, Math.PI * 2);
          c.stroke();
        }
      }
    },
  };
}

// ---- ドミノ：立てて ある 牌（上の 面に 目） ----
function domino(L, W) {
  const hl = L / 2;
  const hw = W / 2;
  const pips = [-L * 0.33, -L * 0.17, L * 0.25];
  return {
    mat: { h: 19, edge: 1.3, puff: 0, gloss: 0.7, shin: 60, grain: 0, emboss: 0.15, push: 1.2 },
    raise: (x, y) => {
      let v = -step(0.55 - Math.abs(x), 0.7) * 0.7;
      for (const p of pips) v -= step(1.55 - Math.hypot(x - p, y), 0.9) * 0.8;
      return v;
    },
    draw: (c) => {
      c.fillStyle = '#f7f2e6';
      box(c, -hl, -hw, L, W, 1.8);
      c.fill();
      c.fillStyle = '#2b2b30';
      c.fillRect(-0.7, -hw + 1.2, 1.4, W - 2.4);
      for (const p of pips) {
        c.beginPath();
        c.arc(p, 0, 1.6, 0, Math.PI * 2);
        c.fill();
      }
    },
  };
}

// ---- 外れた もの ----
function part(w, h, color) {
  const r = Math.min(w, h) * 0.24;
  return {
    mat: { h: 9, edge: 1.4, puff: 0, gloss: 0.75, shin: 60, grain: 0, emboss: 0.1, push: 1.6 },
    raise: (x, y) => step(r - Math.hypot(x, y), 0.9) * 2.6,
    draw: (c) => {
      c.fillStyle = color;
      box(c, -w / 2, -h / 2, w, h, 2.4);
      c.fill();
      c.strokeStyle = 'rgba(0,0,0,0.2)';
      c.lineWidth = 0.8;
      c.beginPath();
      c.arc(0, 0, r + 0.3, 0, Math.PI * 2);
      c.stroke();
    },
  };
}

function shell(w, h, color) {
  // われた から：片がわが ギザギザの、丸く ふくらんだ かけら
  return {
    mat: { h: h * 0.62, edge: 3, puff: 0.85, gloss: 0.35, shin: 24, grain: 0.05, emboss: 0.2, push: 1.6 },
    draw: (c) => {
      const hw = w / 2;
      const hh = h / 2;
      c.fillStyle = color;
      c.beginPath();
      c.moveTo(-hw, hh * 0.2);
      c.bezierCurveTo(-hw, -hh * 1.1, hw, -hh * 1.1, hw, hh * 0.2);
      for (let i = 0; i <= 6; i++) c.lineTo(hw - (i * w) / 6, i % 2 ? hh : hh * 0.25);
      c.closePath();
      c.fill();
      c.strokeStyle = 'rgba(150,120,70,0.5)';
      c.lineWidth = 0.7;
      c.beginPath();
      c.moveTo(-hw * 0.3, hh * 0.2);
      c.lineTo(-hw * 0.12, -hh * 0.25);
      c.lineTo(hw * 0.14, -hh * 0.1);
      c.lineTo(hw * 0.26, -hh * 0.5);
      c.stroke();
    },
  };
}

function neta(w, h, color) {
  // スシの ネタ：つやの ある 切り身。すじが 少し へこむ
  const line = (x, y) => {
    let m = 9;
    for (let i = -2; i <= 2; i++) m = Math.min(m, Math.abs(x - (i * w * 0.17 - 0.5 + (y / h) * 6)));
    return m;
  };
  return {
    mat: { h: 6.5, edge: 2.6, puff: 0.35, gloss: 0.75, shin: 36, grain: 0.02, emboss: 0.1, push: 1.6 },
    raise: (x, y) => -Math.max(0, 1 - line(x, y) / 1.3) * 0.45 - Math.max(0, Math.abs(x) - w * 0.36) * 0.35,
    draw: (c) => {
      c.fillStyle = color;
      box(c, -w / 2, -h / 2, w, h, 4);
      c.fill();
      c.save();
      c.clip();
      c.strokeStyle = 'rgba(255,240,228,0.82)';
      c.lineWidth = 1.7;
      for (let i = -2; i <= 2; i++) {
        c.beginPath();
        c.moveTo(i * w * 0.17 - 3.5, -h / 2);
        c.quadraticCurveTo(i * w * 0.17 + 1, 0, i * w * 0.17 + 2.5, h / 2);
        c.stroke();
      }
      c.restore();
    },
  };
}

function cover(w, h, color) {
  // ぬけた 紙ケース：右の 口が あいて 中が 暗い
  const mouth = w / 2 - 4.5;
  return {
    mat: { h: 9, edge: 0.7, puff: 0, gloss: 0.4, shin: 26, grain: 0.03, emboss: 0.05, push: 1.2 },
    raise: (x, y) => -step(x - mouth, 1.6) * step(h / 2 - 1.8 - Math.abs(y), 0.8) * 6,
    draw: (c) => {
      c.fillStyle = color;
      box(c, -w / 2, -h / 2, w, h, 1.2);
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.28)';
      c.fillRect(-w / 2 + 2, -h / 2, 2, h);
      c.fillStyle = 'rgba(10,16,30,0.62)';
      c.fillRect(mouth, -h / 2 + 1.6, 5, h - 3.2);
      c.fillStyle = 'rgba(255,255,255,0.95)';
      c.font = `800 ${h * 0.55}px ${FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(T('ガード'), -1.5, 0.6, w * 0.68);
    },
  };
}

function crumb(w, h, color) {
  // 大きな 消しカス：よじれて まるまった 棒
  const twist = (x, y) => {
    const v = (x + (y / h) * 7) / 7;
    return Math.abs(v - Math.round(v)); // 0＝みぞ
  };
  return {
    mat: { h: h * 0.85, edge: h * 0.4, puff: 0.95, gloss: 0.08, shin: 10, grain: 0.22, emboss: 0.4, push: 1.8 },
    raise: (x, y, d) => -Math.max(0, 1 - twist(x, y) / 0.22) * Math.min(1.5, d * 0.4),
    draw: (c) => {
      c.fillStyle = color;
      c.beginPath();
      // 太さが 少し ゆれる 棒
      const N = 26;
      for (let i = 0; i <= N * 2; i++) {
        const top = i <= N;
        const t = top ? i / N : (N * 2 - i) / N;
        const u = t * 2 - 1;
        const r = (h / 2) * Math.sqrt(Math.max(0, 1 - Math.abs(u) ** 7)) * (0.92 + 0.08 * Math.sin(t * 19 + (top ? 0 : 1.6)));
        c.lineTo((u * w) / 2, top ? -r : r);
      }
      c.closePath();
      c.fill();
      c.save();
      c.clip();
      c.lineWidth = 1.5;
      c.strokeStyle = 'rgba(60,56,54,0.4)';
      for (let i = Math.floor(-w / 14) - 1; i <= w / 14 + 1; i++) {
        c.beginPath();
        c.moveTo(i * 7 + 3.5, -h / 2);
        c.lineTo(i * 7 - 3.5, h / 2);
        c.stroke();
      }
      c.restore();
    },
  };
}

const MAKE = { pencil, ruler, block, domino, part, shell, neta, cover, crumb };

/** 1つの ものの 立体の もと（大きさと 色が 同じ なら 同じ ものを 使う） */
export function thingModel(rl, look, L, W, color, now) {
  const kind = MAKE[look] ? look : 'part';
  return rl.model(`t${kind}|${L}|${W}|${color || ''}`, '-', () => {
    const o = MAKE[kind](L, W, color || '#bdbdbd');
    const half = Math.hypot(L, W) / 2 + 6;
    return { half, res: half > 90 ? 3 : 4, fine: true, mat: { ...o.mat, glossAt: o.glossAt }, raise: o.raise, draw: o.draw };
  }, now);
}
