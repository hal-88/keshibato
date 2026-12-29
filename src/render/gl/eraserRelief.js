// 消しゴムを 立体の 描き手（relief.js）で 描くための つなぎ
import { eraserExtent } from '../../logic/geometry.js';
import { drawEraser } from '../drawEraser.js';
import { drawWhirl, whirlAngle } from '../specialArt.js';
import { isRoller } from '../roll.js';
import { materialOf, stateOf } from './materials.js';
import { getRelief, stamp, DAY } from './relief.js';
import { thingModel } from './thingModels.js';

/** 机の 面は、もの（当たり判定の 位置）より どれだけ 下に 見えるか（高さで 言うと） */
export const BASE_Z = 7;
export const TILT = 0.52; // 真上から どれだけ かたむけて 見て いるか
const FAR = 950; // 遠近の つよさ（大きいほど 真上から 見た まま）

/** 夜の 教室：青い 月あかり */
export const NIGHT = { ...DAY, sun: [0.8, 0.88, 1.08], sky: [0.8, 0.88, 1.12], bounce: [0.2, 0.24, 0.42], win: 0.75, shade: 0.62, tint: [0.012, 0.016, 0.06] };
export const deskEnv = (desk) => (desk?.dark ? NIGHT : DAY);

const uids = new WeakMap();
let nextUid = 1;
const uid = (o) => {
  let u = uids.get(o);
  if (!u) uids.set(o, (u = nextUid++));
  return u;
};

/** 消しゴムの 立体の もと。dots＝1 の 長さを 何ピクセルで 見せるか（大きく 見せる 絵では、もとも 細かく 作る） */
export function eraserModel(rl, def, tv, now, dots = 0) {
  const st = stateOf(tv);
  const big = dots > 4.6;
  // 転がる 玉（roll.js）：1こずつ 向きが ちがうので、もとも 1こずつ 持つ。向きが 変わった コマだけ 絵を かき直す（形は そのまま）
  const roll = (tv && tv.roll) || null;
  const m = rl.model(`e${uid(def.look)}|${st}${big ? '|big' : ''}${roll ? `|r${roll.id}` : ''}`, st, () => {
    const mat = materialOf(def, tv);
    if (isRoller(def) && def.shape.type === 'circle') mat.ball = def.shape.radius; // 玉は 本当の 球として 描く（shaders.js の「玉」）
    const still = tv && { ...tv, squish: 0, ...(mat.spin ? { spinning: false, topTired: true } : null) };
    const half = eraserExtent(def) + 12;
    const spec = {
      half,
      res: big ? Math.min(8, 1500 / (half * 2)) : half > 90 ? 3 : 4,
      fine: big,
      mat,
      raise: mat.raise,
      live: mat.live,
      rollV: roll ? roll.v : 0,
      draw: (c) => {
        drawEraser(c, def, 0, 0, 0, { shadow: false, flat: true, tv: still });
        if (!mat.hole) return;
        // あなを くりぬく（形も 色も ここから 作るので、本当に むこうが 見える）
        c.globalCompositeOperation = 'destination-out';
        c.beginPath();
        c.arc(0, 0, def.shape.radius * mat.hole, 0, Math.PI * 2);
        c.fill();
        c.globalCompositeOperation = 'source-over';
      },
    };
    return spec;
  }, now);
  if (roll && m.spec.rollV !== roll.v) {
    m.spec.rollV = roll.v;
    rl.repaint(m, now);
  }
  return m;
}

/**
 * 画面の 場所ごとの、下が どちらへ ずれて 見えるか（高さ 1 あたり・画面の 向き）。
 * x, y＝画面の まん中からの 位置（世界の 長さ）、reach＝画面の まん中から はしまで（たて長の 画面で 上と 下の 差が つきすぎない ように）
 */
export function leanAt(x, y, reach = 0) {
  const far = Math.max(FAR, reach * 2.6);
  return [-x / far, TILT - y / far];
}

/**
 * 1コマ分の 消しゴムを まとめて 描く 入れもの。
 *  begin() → eraser() を いるだけ → flush() → shade()・body() で 画面へ はる
 * 前の コマと 何も 変わって いなければ 描き直さない（ねらって いる 間は ほぼ ただ）
 */
export class EraserLayer {
  constructor() {
    this.target = null;
    this.prev = [];
    this.prevKey = '';
    this.quality = 1; // こまかさ（対戦の 画面だけ、重い 端末で 下がる。0＝平らな 絵）
  }

  /** ctx の いまの 変換（世界 → 画面の ピクセル）を おぼえる。使えない ときは false */
  begin(ctx, env = DAY) {
    this.rl = this.quality > 0 ? getRelief() : null;
    if (!this.rl) return false;
    const m = ctx.getTransform();
    this.m = m;
    this.s = Math.hypot(m.a, m.b);
    this.rot = Math.atan2(m.b, m.a);
    this.mx = ctx.canvas.width / 2;
    this.my = ctx.canvas.height / 2;
    this.env = env;
    this.jobs = [];
    return true;
  }

  /** 世界の 位置の、下が ずれて 見える 向き（画面の 向き・高さ 1 あたり） */
  leanOf(x, y) {
    const { m, s } = this;
    const px = m.a * x + m.c * y + m.e;
    const py = m.b * x + m.d * y + m.f;
    return { px, py, v: leanAt((px - this.mx) / s, (py - this.my) / s, this.my / s) };
  }

  /**
   * 消しゴムを 1つ たのむ。x, y＝机の 上の 位置、up＝机から どれだけ 浮いて いるか、drop＝机より どれだけ 下か
   * 返り値の top＝上の 面の ずれ（世界の 向き・長さ。上に 重ねて かく ものに つかう）
   */
  eraser(def, x, y, angle, opt = {}) {
    const { tv = null, now = 0 } = opt;
    if (isRoller(def)) angle = -this.rot; // 転がる 玉：絵は 回さず、いつも 画面に まっすぐ（光は 左上から）
    const sq = tv && tv.squish > 0 ? [1 + 0.22 * tv.squish, 1 - 0.18 * tv.squish] : undefined;
    const model = eraserModel(this.rl, def, tv, now, opt.hi ? this.s * (opt.scale ?? 1) : 0);
    // くるくる 回る もの：立体の もとは 止まった 絵の まま、置く 向きを 回す（しるしの 線は whirl() で かさねる）
    const turn = model.mat.spin ? whirlAngle(def.look, tv) : null;
    const j = this.put(model, x, y, angle + (turn || 0), { ...opt, sq });
    if (turn !== null) j.whirl = turn;
    return j;
  }

  /** 机の 上の 小物（鉛筆・定規・ブロック・ドミノ・外れた パーツ）を 1つ たのむ。L・W＝長さと はば */
  thing(look, L, W, color, x, y, angle, opt = {}) {
    return this.put(thingModel(this.rl, look, L, W, color, opt.now), x, y, angle, opt);
  }

  /** 立体の もとを 1つ、机の 上に 置く */
  put(model, x, y, angle, { scale = 1, near = 1, sq, up = 0, drop = 0, shade = true, flash = 0 } = {}) {
    const { rl, s, rot, env } = this;
    const { px, py, v } = this.leanOf(x, y);
    const S = s * scale;
    const th = rot + angle;
    // 机の 面から 上の 面まで（当たり判定の 位置は その 間に 来る ように、少し 下げる）
    const rise = (h, k) => (h - BASE_Z) * k * s;
    const h1 = model.H * scale * near;
    const base = { th, sq, v, env, rot, flash };
    const dz = rise(h1, 1) + (up - drop) * s;
    const body = rl.add(model, { ...base, x: px - v[0] * dz, y: py - v[1] * dz, s: S * near }, 'body');
    let shadeJob = null;
    if (shade) {
      const z0 = rise(model.H * scale, 1) + up * s;
      shadeJob = rl.add(model, { ...base, x: px - v[0] * z0, y: py - v[1] * z0, s: S, lift: up / scale }, 'shade');
    }
    const c = Math.cos(rot);
    const sn = Math.sin(rot);
    const tx = -v[0] * dz;
    const ty = -v[1] * dz;
    return { body, shade: shadeJob, top: { x: (tx * c + ty * sn) / s, y: (-tx * sn + ty * c) / s } };
  }

  flush() {
    const { rl } = this;
    this.target ||= document.createElement('canvas');
    const jobs = rl.jobs;
    let key = `${this.quality};`;
    for (const j of jobs) {
      const L = j.L;
      key += `${j.m.id},${j.m.at},${j.kind[0]},${j.cx.toFixed(2)},${j.cy.toFixed(2)},${j.dw},${j.dh},${j.s.toFixed(3)},${j.c.toFixed(4)},${j.sn.toFixed(4)},${j.sq[0].toFixed(3)},${j.v[0].toFixed(3)},${j.v[1].toFixed(3)},${j.lift.toFixed(1)},${j.flash},${L[0].toFixed(2)};`;
    }
    if (key === this.prevKey && jobs.length === this.prev.length) {
      rl.jobs = [];
      jobs.forEach((j, i) => {
        const q = this.prev[i];
        j.sx = q.sx;
        j.sy = q.sy;
        j.sw = q.sw;
        j.sh = q.sh;
      });
      this.prev = jobs;
      return true;
    }
    const ok = rl.flush(this.target, this.quality);
    this.prev = ok ? jobs : [];
    this.prevKey = ok ? key : '';
    return ok;
  }

  stamp(ctx, job, alpha = 1) {
    if (job) stamp(ctx, this.target, job, alpha);
  }
}

/**
 * canvas の まん中に、かげまで 入る ように 置きなおす（はみ出す ときだけ 小さく する）。
 * 立体は 上の 面が 上へ、かげが 右下へ のびるので、もとの 位置の ままだと 下が 切れる
 */
function fitIn(ctx, j, scale, ask) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const box = () => {
    const b = [j.body.dx, j.body.dy, j.body.dx + j.body.dw, j.body.dy + j.body.dh];
    const q = j.shade;
    if (q) {
      const soft = q.pad * q.s * 0.62; // かげの はしは ほとんど 見えない
      b[0] = Math.min(b[0], q.dx + soft);
      b[1] = Math.min(b[1], q.dy + soft);
      b[2] = Math.max(b[2], q.dx + q.dw - soft);
      b[3] = Math.max(b[3], q.dy + q.dh - soft);
    }
    return b;
  };
  let b = box();
  const k = Math.min(1, (W * 0.98) / (b[2] - b[0]), (H * 0.98) / (b[3] - b[1]));
  if (k < 1) {
    oneLayer.rl.jobs = [];
    j = ask(oneLayer, scale * k);
    b = box();
  }
  const mx = Math.round((W - b[0] - b[2]) / 2);
  const my = Math.round((H - b[1] - b[3]) / 2);
  for (const q of [j.body, j.shade]) {
    if (!q) continue;
    q.dx += mx;
    q.dy += my;
  }
  return { ...j, k, move: [mx, my] };
}

/** 回っている しるしの 線を、上の 面に かさねる（x, y＝上の 面の まん中） */
export function drawSpinMarks(ctx, def, j, x, y, scale = 1, alpha = 1) {
  if (j.whirl === undefined) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  drawWhirl(ctx, def, j.whirl);
  ctx.restore();
}

let oneLayer = null;
/** その場で 1つだけ 描く。ask(layer)＝何を たのむか */
function drawOne(ctx, x, y, opt, ask) {
  oneLayer ||= new EraserLayer();
  if (!oneLayer.begin(ctx, opt.env)) return false;
  if (!opt.byPlace) {
    // 絵の まん中に ある ものと して 見る
    const m = oneLayer.m;
    oneLayer.mx = m.a * x + m.c * y + m.e;
    oneLayer.my = m.b * x + m.d * y + m.f;
  }
  let j = ask(oneLayer, opt.scale ?? 1);
  if (opt.fit) j = fitIn(ctx, j, opt.scale ?? 1, ask);
  if (!oneLayer.flush()) return false;
  if (j.shade) oneLayer.stamp(ctx, j.shade, (opt.alpha ?? 1) * (opt.shadeAlpha ?? 1));
  oneLayer.stamp(ctx, j.body, opt.alpha ?? 1);
  return j;
}

/**
 * 消しゴムを 1つだけ、その場で 描く（ctx の いまの 変換の 中で）。使えない ときは false
 * fit＝true なら canvas の まん中に 入る ように 置く（返り値の move＝ずらした ピクセル・k＝小さく した 割合）
 * byPlace＝true なら 画面の 場所で かたむきを 変える（なければ、いつも 絵の まん中に ある ものと して 見る）
 */
export function drawEraserRelief(ctx, def, x, y, angle, opt = {}) {
  const j = drawOne(ctx, x, y, opt, (l, scale) => l.eraser(def, x, y, angle, { hi: true, ...opt, scale }));
  if (j) drawSpinMarks(ctx, def, j, x + j.top.x, y + j.top.y, opt.scale, opt.alpha);
  return j;
}

/** 机の 上の 小物を 1つだけ、その場で 描く */
export function drawThingRelief(ctx, look, L, W, color, x, y, angle, opt = {}) {
  return drawOne(ctx, x, y, opt, (l, scale) => l.thing(look, L, W, color, x, y, angle, { ...opt, scale }));
}

export { getRelief, stamp, DAY };
