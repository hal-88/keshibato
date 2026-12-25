// 消しゴム1個を Canvas に描く（対戦画面と選択画面の両方で使う）

import { eraserExtent } from '../logic/geometry.js';
import { STATIONERY_ART } from './stationeryArt.js';
import { ERASER_ART } from './eraserArt.js';
import { SPECIAL_ART } from './specialArt.js';
import { RAID_ART } from './raidArt.js';
import { FONT } from '../i18n.js';

export function roundRectPath(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function shapePath(ctx, shape, ox = 0, oy = 0, blob = false) {
  ctx.beginPath();
  if (shape.type === 'circle' && blob) {
    // ねりけし：少しでこぼこした丸
    const n = 36;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = shape.radius * (1 + 0.05 * Math.sin(a * 5) + 0.03 * Math.sin(a * 3 + 1));
      const x = ox + Math.cos(a) * r;
      const y = oy + Math.sin(a) * r;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.closePath();
  } else if (shape.type === 'rect') {
    roundRectPath(ctx, -shape.w / 2 + ox, -shape.h / 2 + oy, shape.w, shape.h, shape.chamfer || 0);
  } else if (shape.type === 'circle') {
    ctx.arc(ox, oy, shape.radius, 0, Math.PI * 2);
  } else if (shape.type === 'polygon') {
    // Matter.js の Bodies.polygon と同じ角の位置
    const th = (Math.PI * 2) / shape.sides;
    for (let i = 0; i < shape.sides; i++) {
      const a = th / 2 + i * th;
      const x = ox + Math.cos(a) * shape.radius;
      const y = oy + Math.sin(a) * shape.radius;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
}

// tv … とくせいの見た目（Game の getState().erasers[i].trait）。選ぶ画面などでは なくてよい
// ---------- 立体感（対戦の 画面だけ）：手前に 見える 厚みと、ぼかした かげ ----------
// 上の 面の 絵を 暗く した ものを 少しずつ ずらして 重ねると 厚みに なる（どの 消しゴムの 絵でも 同じ やり方）。
// 絵は 消しゴムごとに 1回だけ 作って おぼえる（多くても SOLID_MAX こ）
const SOLID = new Map();
const SOLID_MAX = 14;
const SOLID_RES = 3;
function solidSprites(def) {
  let e = SOLID.get(def);
  if (e && e.look === def.look) return e;
  if (typeof document === 'undefined') return null;
  const half = eraserExtent(def) + 10;
  const px = Math.ceil(half * 2 * SOLID_RES);
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = c.height = px;
    return c;
  };
  const dark = mk();
  let c = dark.getContext('2d');
  c.setTransform(SOLID_RES, 0, 0, SOLID_RES, px / 2, px / 2);
  drawEraser(c, def, 0, 0, 0, { shadow: false });
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'source-atop';
  c.fillStyle = 'rgba(34,20,8,0.45)';
  c.fillRect(0, 0, px, px);
  // かげ：形を 画面の 外に かいて、ぼかした かげだけを 中に 落とす
  const shade = mk();
  c = shade.getContext('2d');
  c.shadowColor = '#000';
  c.shadowBlur = 2.4 * SOLID_RES;
  c.shadowOffsetX = 30000;
  c.drawImage(dark, -30000, 0);
  e = { look: def.look, half, dark, shade };
  if (SOLID.size >= SOLID_MAX) SOLID.delete(SOLID.keys().next().value);
  SOLID.set(def, e);
  return e;
}
/** 消しゴムの 厚み（世界の 長さ）。うすい 文房具は look.thick で 決める */
function thickOf(def) {
  if (def.look.thick != null) return def.look.thick;
  const s = def.shape;
  const min = s.type === 'rect' ? Math.min(s.w, s.h) : s.radius * 2;
  return Math.max(4, Math.min(7, min * 0.3));
}

/**
 * solid＝{ down: [x, y], light: [x, y] } を わたすと、厚みと ぼかした かげを かく。
 * down＝画面の 下の 向き、light＝かげが のびる 向き（どちらも 消しゴムを 置く 座標での 向き）
 */
export function drawEraser(ctx, def, x, y, angle, { scale = 1, alpha = 1, shadow = true, tv = null, solid = null } = {}) {
  const s = def.shape;
  const look = def.look;
  const ext = eraserExtent(def);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  // グニャット：当てられた瞬間にぐにゃっとつぶれる
  if (tv && tv.squish > 0) ctx.scale(1 + 0.22 * tv.squish, 1 - 0.18 * tv.squish);
  ctx.globalAlpha *= alpha;

  const blob = !!look.blob;

  // かげ（と 厚み）
  const sp = solid && solidSprites(def);
  if (sp) {
    const T = thickOf(def);
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    // 置いて ある 座標での 向きを、回った 消しゴムの 中の 向きに 直す
    const loc = (vx, vy) => [vx * ca + vy * sa, -vx * sa + vy * ca];
    const [dx, dy] = loc(solid.down[0] * T, solid.down[1] * T);
    const [lx, ly] = loc(solid.light[0], solid.light[1]);
    const d = sp.half * 2;
    const a0 = ctx.globalAlpha;
    if (shadow) {
      ctx.globalAlpha = a0 * 0.36;
      ctx.drawImage(sp.shade, dx + lx * T * 1.15 - sp.half, dy + ly * T * 1.15 - sp.half, d, d);
      ctx.globalAlpha = a0 * 0.4;
      ctx.drawImage(sp.shade, dx + lx * 1.6 - sp.half, dy + ly * 1.6 - sp.half, d, d);
      ctx.globalAlpha = a0;
    }
    // 厚み：すけて いる ときは 重ねると こく なるので 少しだけ
    const n = a0 < 0.95 ? 2 : Math.ceil(T / 0.7);
    for (let i = n; i >= 1; i--) ctx.drawImage(sp.dark, (dx * i) / n - sp.half, (dy * i) / n - sp.half, d, d);
  } else if (shadow) {
    ctx.fillStyle = look.art ? 'rgba(50, 30, 10, 0.18)' : 'rgba(50, 30, 10, 0.28)';
    shapePath(ctx, s, 3, 5, blob);
    ctx.fill();
  }

  // 文房具・とくせいのある消しゴム・キャラ：専用の絵で描く
  const art = look.art && (STATIONERY_ART[look.art] || ERASER_ART[look.art] || SPECIAL_ART[look.art] || RAID_ART[look.art]);
  if (art) {
    art(ctx, s, look, tv);
    ctx.restore();
    return;
  }

  // 本体
  shapePath(ctx, s, 0, 0, blob);
  ctx.fillStyle = look.body;
  ctx.fill();

  // すなけし：ざらざらのつぶ
  if (look.speckle) {
    ctx.save();
    shapePath(ctx, s, 0, 0, blob);
    ctx.clip();
    ctx.fillStyle = look.speckle;
    for (let i = 0; i < 40; i++) {
      const x = (((i * 37) % 100) / 100 - 0.5) * ext * 2;
      const y = (((i * 61 + 13) % 100) / 100 - 0.5) * ext * 2;
      ctx.beginPath();
      ctx.arc(x, y, 0.8 + (i % 3) * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // カドだらけ：面の切りかえ線
  if (s.type === 'polygon' && look.facet) {
    const th = (Math.PI * 2) / s.sides;
    ctx.strokeStyle = look.facet;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < s.sides; i++) {
      const a = th / 2 + i * th;
      const x = Math.cos(a) * s.radius * 0.55;
      const y = Math.sin(a) * s.radius * 0.55;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.closePath();
    for (let i = 0; i < s.sides; i++) {
      const a = th / 2 + i * th;
      ctx.moveTo(Math.cos(a) * s.radius * 0.55, Math.sin(a) * s.radius * 0.55);
      ctx.lineTo(Math.cos(a) * s.radius, Math.sin(a) * s.radius);
    }
    ctx.stroke();
  }

  // ねりけし：こねたあとのしわ
  if (blob) {
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(-s.radius * 0.2, -s.radius * 0.1, s.radius * 0.45, 0.4, 2.2);
    ctx.moveTo(s.radius * 0.5, s.radius * 0.1);
    ctx.arc(s.radius * 0.15, s.radius * 0.25, s.radius * 0.35, -0.2, 1.4);
    ctx.stroke();
  }

  // 紙ケース（長方形のときだけ）
  if (look.sleeve && s.type === 'rect') {
    ctx.save();
    shapePath(ctx, s);
    ctx.clip();
    const long = s.w >= s.h;
    const bw = (long ? s.w : s.h) * (look.sleeveRatio ?? 0.58);
    ctx.fillStyle = look.sleeve;
    if (long) ctx.fillRect(-bw / 2, -s.h / 2 - 2, bw, s.h + 4);
    else ctx.fillRect(-s.w / 2 - 2, -bw / 2, s.w + 4, bw);
    // ケースのふちの線
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    if (long) {
      ctx.fillRect(-bw / 2, -s.h / 2, 2, s.h);
      ctx.fillRect(bw / 2 - 2, -s.h / 2, 2, s.h);
    }
    if (look.sleeveText) {
      const fs = Math.min(s.w, s.h) * 0.32;
      ctx.fillStyle = look.sleeveTextColor || 'rgba(255,255,255,0.95)';
      ctx.font = `800 ${fs}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (!long) ctx.rotate(Math.PI / 2);
      ctx.fillText(look.sleeveText, 0, 1, bw * 0.86);
    }
    ctx.restore();
  }

  // チビケシ：使いこんだよごれ
  if (look.smudge) {
    ctx.save();
    shapePath(ctx, s);
    ctx.clip();
    ctx.fillStyle = 'rgba(90,90,100,0.18)';
    for (const [x, y, r] of [[-ext * 0.4, -2, 6], [ext * 0.3, 4, 5], [ext * 0.6, -5, 3]]) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // マトマール：まとまったカス（ぶつかるほど増える）
  if (look.crumbs) {
    const n = 2 + (tv ? tv.gathered : 0) * 2;
    ctx.fillStyle = 'rgba(120,130,150,0.75)';
    for (let i = 0; i < Math.min(n, 14); i++) {
      const a = i * 2.39;
      const r = ext * (0.55 + ((i * 13) % 10) / 30);
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * r, Math.sin(a) * r * 0.55, 3, 2, a, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // つや
  ctx.save();
  shapePath(ctx, s, 0, 0, blob);
  ctx.clip();
  const g = ctx.createLinearGradient(-ext, -ext, ext, ext);
  g.addColorStop(0, 'rgba(255,255,255,0.45)');
  g.addColorStop(0.45, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.1)');
  ctx.fillStyle = g;
  ctx.fillRect(-ext, -ext, ext * 2, ext * 2);
  ctx.restore();

  // りんかく
  shapePath(ctx, s, 0, 0, blob);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = look.outline || 'rgba(70, 50, 30, 0.4)';
  ctx.stroke();

  ctx.restore();
}

/** 選択画面などの小さなキャンバスに、消しゴムを1個ちょうどよく描く */
/**
 * キラ（ガチャで 2回出た）：にじ色に 光る ふちと キラキラ（見た目だけ）
 * x, y, angle, scale は drawEraser と同じ
 */
export function drawKira(ctx, def, x, y, angle, scale = 1, now = performance.now()) {
  const ext = eraserExtent(def);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  // にじ色の ふち（ゆっくり 色が まわる）
  const t = now / 900;
  const g = ctx.createLinearGradient(-ext, -ext, ext, ext);
  for (let i = 0; i <= 5; i++) g.addColorStop(i / 5, `hsl(${(t * 120 + i * 60) % 360}, 90%, 62%)`);
  ctx.save();
  ctx.shadowColor = `hsl(${(t * 120) % 360}, 90%, 70%)`;
  ctx.shadowBlur = 12;
  ctx.strokeStyle = g;
  ctx.lineWidth = 3.5;
  shapePath(ctx, def.shape, 0, 0, !!def.look.blob);
  ctx.stroke();
  ctx.restore();
  ctx.restore();
  // キラキラ（まわりを まわる 星）
  ctx.save();
  ctx.translate(x, y);
  for (let i = 0; i < 4; i++) {
    const a = t * 1.3 + (i * Math.PI) / 2;
    const r = ext * scale * (1.05 + 0.12 * Math.sin(t * 3 + i));
    const sx = Math.cos(a) * r;
    const sy = Math.sin(a) * r * 0.75;
    const sz = (3 + 2.5 * Math.abs(Math.sin(t * 4 + i * 1.7))) * Math.max(0.7, scale);
    ctx.fillStyle = i % 2 ? '#fff59d' : '#ffffff';
    ctx.beginPath();
    ctx.moveTo(sx, sy - sz);
    ctx.quadraticCurveTo(sx, sy, sx + sz, sy);
    ctx.quadraticCurveTo(sx, sy, sx, sy + sz);
    ctx.quadraticCurveTo(sx, sy, sx - sz, sy);
    ctx.quadraticCurveTo(sx, sy, sx, sy - sz);
    ctx.fill();
  }
  ctx.restore();
}

export function drawEraserPreview(canvas, def, angle = -0.18, { kira = false, fit = 1, dy = 0 } = {}) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const cw = canvas.clientWidth || canvas.width;
  const ch = canvas.clientHeight || canvas.height;
  canvas.width = Math.round(cw * dpr);
  canvas.height = Math.round(ch * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cw, ch);
  // 一番大きい消しゴム（ジャンボ）が収まる倍率でそろえると、大きさのちがいがわかる
  // fit・dy：王冠や つのが はみ出す ボスを 小さめ・下げて かく ため
  const scale = (Math.min(cw, ch * 1.6) / 110) * fit;
  const y = ch * (0.5 + dy);
  drawEraser(ctx, def, cw / 2, y, angle, { scale });
  if (kira) drawKira(ctx, def, cw / 2, y, angle, scale, 600);
}
