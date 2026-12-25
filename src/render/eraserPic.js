// 画面の 中の 消しゴムの 絵（えらぶ 画面・図鑑・結果・ガチャ・タイトル など）。
// 対戦と 同じ 立体で 描く。立体が 使えない 端末では、今までの 平らな 絵に もどる。

import { drawEraser, drawKira } from './drawEraser.js';
import { drawEraserRelief } from './gl/eraserRelief.js';

/**
 * 消しゴムを 1つ、その場に 描く（ctx の いまの 変換の 中で）
 * opt：scale・tv（くるくる など 見た目の ようす）・shadow（かげ。なしは false）・now（動く 絵の 時間）
 * fit＝true なら canvas の まん中に 入る ように 置く
 */
export function drawEraserPic(ctx, def, x, y, angle, opt = {}) {
  const { scale = 1, tv = null, shadow = true, now = 0, fit = false } = opt;
  const j = drawEraserRelief(ctx, def, x, y, angle, { scale, tv, now, shade: shadow, fit });
  if (!j) drawEraser(ctx, def, x, y, angle, { scale, tv: tv || undefined, shadow });
  return j;
}

/** canvas の 大きさを 見た目に 合わせて、まっさらに する */
function ready(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const cw = canvas.clientWidth || canvas.width;
  const ch = canvas.clientHeight || canvas.height;
  canvas.width = Math.round(cw * dpr);
  canvas.height = Math.round(ch * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cw, ch);
  return { ctx, dpr, cw, ch };
}

/**
 * canvas いっぱいに 消しゴムを 1つ 描く。
 * 立体の もとを 作るのに 1こ 約0.01秒 かかるので、図鑑の ように たくさん ならぶ ときは
 * はじめに 平らな 絵を 出して おいて、見えて いる ものから 少しずつ 立体に かえて いく。
 * flat＝true なら 平らな まま（黒い シルエット用）
 */
export function drawEraserPreview(canvas, def, angle = -0.18, { kira = false, fit = 1, dy = 0, flat = false } = {}) {
  const v = ready(canvas);
  // 一番大きい消しゴム（ジャンボ）が収まる倍率でそろえると、大きさのちがいがわかる
  // fit・dy：王冠や つのが はみ出す ボスを 小さめ・下げて かく ため
  const scale = (Math.min(v.cw, v.ch * 1.6) / 110) * fit;
  const p = { canvas, def, angle, kira, scale, dy, size: [canvas.width, canvas.height] };
  waiting.delete(canvas);
  if (flat) return paintFlat(p, v);
  if (budget > 0 || pics.has(keyOf(p))) return paintSolid(p, v);
  paintFlat(p, v);
  waiting.set(canvas, p);
}

function paintFlat({ def, angle, kira, scale, dy }, { ctx, cw, ch }) {
  const y = ch * (0.5 + dy);
  drawEraser(ctx, def, cw / 2, y, angle, { scale });
  if (kira) drawKira(ctx, def, cw / 2, y, angle, scale, 600);
}

/** できた 立体の 絵（つぎに 同じ 画面を 開いた ときに すぐ 出す） */
const pics = new Map();
const MAX_PICS = 180;
const ids = new WeakMap();
let nextId = 1;
const idOf = (o) => ids.get(o) || (ids.set(o, nextId), nextId++);
const keyOf = (p) => `${idOf(p.def.look)}|${p.angle}|${p.scale.toFixed(3)}|${p.size}`;

function paintSolid(p, { ctx, dpr, cw, ch }) {
  const t = performance.now();
  const key = keyOf(p);
  let pic = pics.get(key);
  if (!pic) {
    const c = document.createElement('canvas');
    [c.width, c.height] = p.size;
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const j = drawEraserPic(g, p.def, cw / 2, ch / 2, p.angle, { scale: p.scale, fit: true });
    if (!j) return paintFlat(p, { ctx, cw, ch });
    pic = { c, k: j.k, move: j.move };
  }
  pics.delete(key);
  pics.set(key, pic); // 新しく 使った 順
  if (pics.size > MAX_PICS) pics.delete(pics.keys().next().value);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(pic.c, 0, 0);
  ctx.restore();
  if (p.kira) drawKira(ctx, p.def, cw / 2 + pic.move[0] / dpr, ch / 2 + pic.move[1] / dpr, p.angle, p.scale * pic.k, 600);
  spend(performance.now() - t);
}

// ---- 1コマに 使って よい 時間（ミリ秒）と、順番まち ----
const PER_FRAME = 14;
let budget = PER_FRAME;
let ticking = false;
const waiting = new Map(); // canvas → 描く もの

function spend(ms) {
  budget -= ms;
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(tick);
}

function tick() {
  ticking = false;
  budget = PER_FRAME;
  while (waiting.size && budget > 0) {
    const p = nextUp();
    if (!p) break;
    waiting.delete(p.canvas);
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const ctx = p.canvas.getContext('2d');
    const [w, h] = p.size;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    paintSolid(p, { ctx, dpr, cw: w / dpr, ch: h / dpr });
  }
}

/** 見えて いる ものから。画面から なくなった ものは すてる */
function nextUp() {
  let first = null;
  for (const [c, p] of waiting) {
    if (!c.isConnected || c.width !== p.size[0] || c.height !== p.size[1]) {
      waiting.delete(c);
      continue;
    }
    first ||= p;
    const r = c.getBoundingClientRect();
    if (r.bottom > 0 && r.top < innerHeight && r.width) return p;
  }
  return first;
}
