// 対戦画面の描画（2D Canvas）。
// Game.getState() の中身を絵にするだけで、ルールには手を出さない。
// 3D にするときは、このファイルの代わりを作れば差し替えられる。

import { drawEraser, roundRectPath, shapePath, drawKira } from './drawEraser.js';
import { deskSize, distanceToEdge, eraserExtent } from '../logic/geometry.js';
import { drawIcon } from '../ui/icons.js';
import { T, FONT } from '../i18n.js';
import { getShake } from '../ui/motion.js';
import { GAME } from '../config/game.js';
import { CURLING, stonePoints } from '../config/curling.js';
import { DeskArt, FloorArt } from './deskArt.js';
import { EraserLayer, deskEnv, drawSpinMarks, getRelief } from './gl/eraserRelief.js';
import { pace } from './gl/pace.js';
import { RollTracker, isRoller } from './roll.js';
import { drawBoard, drawTray, drawPuddle, drawNeba, drawChalk, drawSink, drawBooks, drawDict, drawGroove, drawBurner, drawMilkBottle, drawGasTap, drawBeaker, drawFlask, drawKnife } from './stageArt.js';

// 立って いる 置物の 絵（stageArt.js）
const POST_ART = { burner: drawBurner, tap: drawGasTap, beaker: drawBeaker, flask: drawFlask, bottle: drawMilkBottle, bottleOpen: (c, res, r, dir, o) => drawMilkBottle(c, res, r, dir, { ...o, fill: 0.42, cap: false }) };
// 立って いる 置物（フラスコ・牛乳びん など）。背が 高いので、消しゴムと まぜて 奥から 順に かく
const standing = (p) => !p.effects && p.kind in POST_ART;

const WORLD_MARGIN = 70; // 机のまわりに見せる床の広さ

/** 絵に わたす ようす。レイドの ボスは「けずれぐあい」も */
// 机を 180度 回して 見ている人にも、ボスの 顔が 上を 向いて 始まるように（形は 180度 回しても 同じ）
const artAngle = (e, flip) => (e.boss && flip ? e.angle + Math.PI : e.angle);
const artState = (e) => (e.boss ? { ...e.trait, worn: e.boss.worn } : e.trait);

/**
 * 空中の 高さ（0〜1）。t は とびはじめ 0 → 着地 1。
 * すっと 上がって（さいしょの 3わり）、てっぺんで ふわっと 止まり、ゆっくり おりて 地面の 近くで さらに ゆっくり（着地が やわらか）。
 * 着地が のびている（下に だれかが いる）ときは 少し 浮いた まま
 */
/** 画面の 下の 安全な 余白（Android の ジェスチャーの 線・iPhone の ホームバー）。px */
function safeAreaBottom() {
  if (typeof document === 'undefined') return 0;
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;visibility:hidden;padding-bottom:env(safe-area-inset-bottom, 0px)';
  document.body.appendChild(d);
  const v = parseFloat(getComputedStyle(d).paddingBottom) || 0;
  d.remove();
  return v;
}

function airHeight(t) {
  if (t >= 1) return 0.08;
  if (t < 0.3) {
    const u = t / 0.3;
    return 1 - (1 - u) ** 3; // すっと 上がる
  }
  const q = (t - 0.3) / 0.7;
  return Math.max(0.08 * q, 1 - q * q * (3 - 2 * q)); // ゆっくり おりる（はじめも おわりも ゆるやか）
}

// レイドの 予告の 赤（ぬり・点線）。こさは 点めつで かわる
const WARN_INK = { fill: 'rgb(230 40 40)', line: 'rgb(200 20 20)' };

export class CanvasRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = 1;
    this.w = 0;
    this.h = 0;
    this.view = { cx: 0, cy: 0, scale: 1, rot: 0, swap: false };
    this.flip = false; // true：机を180度回して見せる（オンラインで、自分の席を画面の下にする）
    this.cam = { x: 0, y: 0, zoom: 1 }; // スロー演出のズーム
    this.effects = [];
    this.deskArt = new DeskArt(); // 机の 絵（1回 かいて おぼえておく）
    this._fade = new Map(); // 牛乳びんの すけぐあい（_postAlpha）
    this.floorArt = new FloorArt(); // 床の もよう
    this.layer = new EraserLayer(); // 消しゴムの 立体（WebGL。使えない 端末では 2D の まま）
    this._sprites = new Map(); // 動かない ものの 絵（まな板・流し・本 など）
    this._warnArt = { key: '', fill: null, line: null }; // レイドの 予告の 大きな 形（_warnShape）
    this._prevLand = new Map(); // 着地の ほこりを 1回だけ 出す
    this._floatFx = new Map(); // ふわっと 浮く ときの 風の 輪を 出した 時間
    this.rolls = new RollTracker(); // 玉（コロビー）が 転がった 向き（見た目だけ）
    this.shakeUntil = 0;
    this.shakePower = 0;
    this.shakeMs = 1;
  }

  /** 画面サイズが変わったら呼ぶ。縦長の画面では机を90度回して大きく見せる */
  resize(desk) {
    const rect = this.canvas.getBoundingClientRect();
    this.safeBottom = safeAreaBottom(); // 下の ジェスチャーの 線（強さバーを その上に）
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.w = rect.width;
    this.h = rect.height;
    this.canvas.width = Math.round(rect.width * this.dpr);
    this.canvas.height = Math.round(rect.height * this.dpr);

    const ds = deskSize(desk);
    this.deskHalf = { x: ds.w / 2, y: ds.h / 2 };
    const ww = ds.w + WORLD_MARGIN * 2;
    const wh = ds.h + WORLD_MARGIN * 2;
    const portrait = rect.height > rect.width * 1.05;
    const swap = portrait && ds.w > ds.h; // 机を90度回す（たてとよこが入れかわる）
    // カーリング：たて向きの 画面では、弾く 場所が 手前（下）・まとが 奥（上）に なる 向きに 回す
    const rot = (swap ? Math.PI / 2 : 0) + (this.flip ? Math.PI : 0) + (swap && desk.curling ? Math.PI : 0);
    const vw = swap ? wh : ww;
    const vh = swap ? ww : wh;
    this.view = {
      cx: rect.width / 2,
      cy: rect.height / 2,
      scale: Math.min(rect.width / vw, rect.height / vh),
      rot,
      swap,
    };
  }

  setCamera(x, y, zoom) {
    this.cam = { x, y, zoom };
  }

  /**
   * 机の上の四角い範囲 (minX, minY)〜(maxX, maxY) がちょうど画面に入るカメラ。
   * 机の外が見えすぎないように、中心は机の中におさえる。
   */
  fitCamera(minX, minY, maxX, maxY, maxZoom = 2) {
    const { scale, swap } = this.view;
    const bw = Math.max(1, maxX - minX);
    const bh = Math.max(1, maxY - minY);
    const sw = swap ? bh : bw; // 画面のよこ方向に並ぶ机の長さ
    const sh = swap ? bw : bh;
    const zoom = Math.max(1, Math.min(maxZoom, this.w / (sw * scale), this.h / (sh * scale)));
    // 画面に見える机の半分の大きさ
    const visX = (swap ? this.h : this.w) / (2 * scale * zoom);
    const visY = (swap ? this.w : this.h) / (2 * scale * zoom);
    const limX = Math.max(0, this.deskHalf.x + WORLD_MARGIN - visX);
    const limY = Math.max(0, this.deskHalf.y + WORLD_MARGIN - visY);
    const clamp = (v, l) => Math.max(-l, Math.min(l, v));
    return { x: clamp((minX + maxX) / 2, limX), y: clamp((minY + maxY) / 2, limY), zoom };
  }

  /**
   * 画面を ゆらす。power は はじめの ゆれ幅（px）。ms かけて だんだん おさまる。
   * いま ゆれている ぶんより 弱い ゆれでは 上書きしない（大きい ゆれの とちゅうで 小さい 当たりが 来ても 消えない）。
   */
  shake(ms, power = 6) {
    const now = performance.now();
    if (this._shakeAmp(now) > power) return;
    this.shakeUntil = now + ms;
    this.shakeMs = Math.max(1, ms);
    this.shakePower = power;
  }

  /** いまの ゆれ幅（px）。はじめが いちばん 大きく、まっすぐ 0 まで へる */
  _shakeAmp(now) {
    if (now >= this.shakeUntil) return 0;
    return this.shakePower * Math.min(1, (this.shakeUntil - now) / this.shakeMs);
  }

  /**
   * 演出を足す。type: burst（ぶつかった火花）/ ring（広がる輪）/ text（文字や絵文字がうかぶ）/
   * pop（その 場所の 近くに いる 消しゴムが ぷにっと ふくらんで もどる。amp＝ふくらむ 割合）
   */
  addEffect(fx) {
    const f = { start: performance.now(), ...fx };
    if (f.type === 'pop') {
      // どの 消しゴムが ふくらむかは 出した しゅんかんに 決める（そのあと 動いても ついて いく）
      const st = this._state;
      f.pids = [];
      for (const e of st ? [...st.erasers, ...st.extras] : []) {
        if (!e.alive) continue;
        const reach = eraserExtent(e.def) * e.size + (fx.reach ?? 18);
        if (Math.hypot(e.x - f.x, e.y - f.y) <= reach) f.pids.push(e.pid);
      }
      if (!f.pids.length) return;
    }
    this.effects.push(f);
  }

  /** ぷにっと ふくらむ 倍率（pop の 演出）。ぽんと 大きく なって、少し ゆれながら もどる */
  _popScale(pid, now) {
    let s = 1;
    for (const fx of this.effects) {
      if (fx.type !== 'pop' || !fx.pids.includes(pid)) continue;
      const t = (now - fx.start) / (fx.dur || 260);
      if (t < 0 || t >= 1) continue;
      s += (fx.amp || 0.1) * (1 - t) * (1 - t) * Math.cos(t * 9);
    }
    return s;
  }

  get zoomScale() {
    return this.view.scale * this.cam.zoom;
  }

  worldToScreen(x, y) {
    const { cx, cy, rot } = this.view;
    const z = this.zoomScale;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const dx = x - this.cam.x;
    const dy = y - this.cam.y;
    return { x: cx + (dx * c - dy * s) * z, y: cy + (dx * s + dy * c) * z };
  }

  screenToWorld(sx, sy) {
    const { cx, cy } = this.view;
    const d = this.screenDeltaToWorld(sx - cx, sy - cy);
    return { x: d.x + this.cam.x, y: d.y + this.cam.y };
  }

  /** 画面上のずれ（px）を、机の上のずれに直す */
  /** 立体感の 向き：down＝画面の 下（厚みが 見える 向き）、light＝かげが のびる 向き（光は 左の まどから） */
  _solid() {
    const rot = this.view.rot || 0;
    if (!this._solidV || this._solidV.rot !== rot) this._solidV = { rot, down: [Math.sin(rot), Math.cos(rot)], light: [0.6, 0.8] };
    return this._solidV;
  }

  /** 机に ねて いる 四角い もの（鉛筆・定規など）の かげ。いまの 回転の 中で、世界の 右手前へ ずらして 2まい 重ねる */
  _flatShadow(ctx, angle, x, y, w, h, r = 2, lift = 4) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const lx = 0.6 * c + 0.8 * s;
    const ly = -0.6 * s + 0.8 * c;
    ctx.fillStyle = 'rgba(30,18,6,0.2)';
    for (const k of [lift, lift * 0.45]) {
      ctx.beginPath();
      roundRectPath(ctx, x + lx * k - 0.5, y + ly * k - 0.5, w + 1, h + 1, r);
      ctx.fill();
    }
  }

  screenDeltaToWorld(dx, dy) {
    const { rot } = this.view;
    const z = this.zoomScale;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    return { x: (dx * c + dy * s) / z, y: (-dx * s + dy * c) / z };
  }

  /**
   * @param state     Game.getState()
   * @param aim       引っぱり中の矢印 { playerIndex, dirX, dirY, strength, spin }
   * @param now       performance.now()
   * @param placement カードで置く場所のプレビュー { kind, x, y, angle, ok, def, size, params }
   * @param targets   カードで相手をえらぶとき、えらべる人の番号
   */
  draw(state, aim, now, placement = null, targets = null) {
    const ctx = this.ctx;
    this._state = state; // とうめいの 見え方に つかう
    const { cx, cy, rot } = this.view;
    const z = this.zoomScale;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this._drawFloor(ctx, state.desk);

    // 画面の ゆれ：コマごとの でたらめな 位置（ビリビリ して 見える）ではなく、速さの ちがう 波を 重ねて なめらかに ゆらす。
    // だんだん 小さく なって 必ず 止まる。設定の「画面の ゆれ」で 弱め・なし に できる
    let sx = 0;
    let sy = 0;
    let roll = 0;
    const amp = this._shakeAmp(now) * getShake() * GAME.feel.shakeScale;
    if (amp > 0) {
      // 1秒に 8〜13回 くらいの ゆれ（速すぎると ビリビリ、おそすぎると 船の ように なる）
      sx = amp * (0.62 * Math.sin(now * 0.052 + 1.3) + 0.38 * Math.sin(now * 0.081 + 0.4));
      sy = amp * (0.62 * Math.sin(now * 0.061 + 2.9) + 0.38 * Math.sin(now * 0.073 + 5.1));
      roll = amp * 0.0011 * Math.sin(now * 0.045 + 0.8); // ほんの 少し かたむく（いちばん 強くて 0.4度）
    }

    ctx.save();
    ctx.translate(cx + sx, cy + sy);
    ctx.rotate(rot + roll);
    ctx.scale(z, z);
    ctx.translate(-this.cam.x, -this.cam.y);

    this.layer.quality = pace.quality; // 重い 端末では あらく なる（はかるのは battle.js）
    // 立体の 消しゴムは、この コマの ぶんを さきに まとめて 描いて おく（あとで 1つずつ はる）
    const poses = this._poseThings(ctx, state, now, placement);
    this.poses = poses;

    // 落ちていくものは机より下にあるので、机より先に描く（机のふちに隠れる）
    for (const pc of state.pencils) {
      if (pc.alive) continue;
      if (poses) {
        this.layer.stamp(ctx, poses.get(pc)?.job.body, 1 - pc.fallProgress);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = 1 - pc.fallProgress;
      this._drawPencil(ctx, pc.x, pc.y, pc.angle, pc.length, pc.width, 1 - 0.4 * pc.fallProgress, pc.look, pc.color);
      ctx.restore();
    }
    for (const e of [...state.erasers, ...state.debris]) {
      if (e.alive || e.fallProgress >= 1) continue;
      const p = e.fallProgress;
      const fall = poses?.get(e);
      if (fall) {
        this.layer.stamp(ctx, fall.job.body, 1 - p);
        continue;
      }
      const art = this._artOf(e);
      drawEraser(ctx, e.def, e.x, e.y, art.angle, { scale: e.size * (1 - 0.55 * p), alpha: 1 - p, shadow: false, tv: art.tv, solid: this._solid() });
    }
    for (const j of state.junk || []) {
      if (j.alive || j.fallProgress >= 1) continue;
      if (poses) {
        this.layer.stamp(ctx, poses.get(j)?.job.body, 1 - j.fallProgress);
        continue;
      }
      this._drawJunk(ctx, j, 1 - 0.55 * j.fallProgress, 1 - j.fallProgress);
    }

    this._drawDesk(ctx, state.desk);
    if (state.desk.curling) this._drawCurlingSheet(ctx, state.desk.curling);
    this._drawStageUnder(ctx, state.desk.features);
    for (const zone of state.waxZones) this._drawWax(ctx, zone, now);
    // ねて いる 置物（本・包丁）は ここで。立って いる ものは かげだけ 先に、本体は 消しゴムと 奥から 順に
    for (const p of state.posts || []) this._drawPost(ctx, p, standing(p) ? 'shade' : undefined);
    // ペタン：ねらっている間は「まんなか ボーナス」の 輪を 見せる
    {
      const cur = state.erasers[state.turnIndex];
      if (state.phase === 'aim' && cur?.alive && cur.def.trait?.id === 'petanque') this._drawPetanqueRing(ctx, cur.def.trait.center ?? 95, now);
    }
    if (state.stuck) this._drawNattoThreads(ctx, state.stuck, now);
    if (state.bamboo) this._drawBamboo(ctx, state.bamboo, now);
    if (state.tilt) this._drawTilt(ctx, state, now);
    if (state.blackHole) this._drawBlackHole(ctx, state.blackHole, now);
    if (state.pendingShrink) this._drawShrinkWarning(ctx, state.desk, state.pendingShrink, now);
    if (state.raid?.warning) this._drawRaidWarning(ctx, state.desk, state.raid.warning, now);

    // 自分のばんの消しゴムの下に光る輪（分かれたパカッターは、どっちも弾けるので両方）
    const cur = state.erasers[state.turnIndex];
    if (state.phase === 'aim' && cur && cur.alive) {
      const color = state.players[cur.playerIndex].color;
      const pulse = 0.5 + 0.5 * Math.sin(now / 220);
      // カーリング：机に 残って いる 消しゴムは もう 弾けないので、光るのは 弾く 場所の 1こだけ
      const mine = state.desk.curling ? [cur] : [cur, ...state.extras.filter((x) => x.playerIndex === cur.playerIndex)];
      ctx.save();
      ctx.globalAlpha = 0.25 + 0.25 * pulse;
      ctx.fillStyle = color;
      for (const m of mine) {
        ctx.beginPath();
        ctx.arc(m.x, m.y, eraserExtent(m.def) * m.size + 10 + pulse * 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (!poses) {
      for (const pc of state.pencils) {
        if (pc.alive) this._drawPencil(ctx, pc.x, pc.y, pc.angle, pc.length, pc.width, 1, pc.look, pc.color);
      }
      for (const j of state.junk || []) if (j.alive) this._drawJunk(ctx, j, 1, 1);
    }

    // 立体の ものの かげ：みんなの ぶんを さきに（ほかの 消しゴムの 上に のらない ように）。机の 外には おちない
    if (poses) {
      ctx.save();
      this._deskPath(ctx, state.desk.shape);
      ctx.clip();
      for (const q of poses.values()) if (q.job.shade) this.layer.stamp(ctx, q.job.shade, q.shadeAlpha);
      ctx.restore();
    }

    for (const e of poses ? this._order : this._drawOrder(state)) {
      if (standing(e)) {
        ctx.globalAlpha = this._postAlpha(e, state);
        this._drawPost(ctx, e, 'body');
        ctx.globalAlpha = 1;
        continue;
      }
      if (!e.effects) {
        this.layer.stamp(ctx, poses.get(e).job.body); // 鉛筆・定規・ブロック・外れた パーツ
        continue;
      }
      if (e.effects.anchor) this._drawAnchorShadow(ctx, e);
      if (this._hidden(e)) continue;
      const q = poses?.get(e) || this._pose(e, state, now);
      const { jx, jy, alpha, flying, floaty, h, air, land } = q;
      if (flying && !q.job) this._drawAirShadow(ctx, e, floaty ? Math.min(1.6, h * 1.6) : h);
      if (floaty && h > 0.12 && now - (this._floatFx.get(e.pid) || 0) > 170) {
        this._floatFx.set(e.pid, now);
        this.addEffect({ type: 'ring', x: e.x, y: e.y, color: 'rgba(255,255,255,0.7)', dur: 520, r: eraserExtent(e.def) * e.size * 0.35, grow: 30 });
      }
      // ふわっと 着地した しゅんかん：小さな ほこりの 輪
      const pl = this._prevLand.get(e.pid) || 0;
      if (land > 0.8 && pl < 0.5) this.addEffect({ type: 'ring', x: e.x, y: e.y, color: 'rgba(160,130,90,0.55)', dur: 420, r: eraserExtent(e.def) * e.size * 0.7, grow: 26 });
      this._prevLand.set(e.pid, land);
      // 上の 面の ずれ（重ねて かく ものは、机の 上では なく 消しゴムの 上に のる）
      const lift = q.job ? q.job.top : q.lift;
      if (q.job) this.layer.stamp(ctx, q.job.body, alpha);
      else drawEraser(ctx, e.def, e.x + jx + lift.x, e.y + jy + lift.y, q.angle, { scale: q.scale * air, alpha, tv: q.tv, shadow: !e.trait.clear && !flying, solid: this._solid() });
      if (e.effects.shield) this._drawShield(ctx, e, now);
      ctx.save();
      if (q.job) ctx.translate(lift.x, lift.y);
      if (q.job) drawSpinMarks(ctx, e.def, q.job, e.x + jx, e.y + jy, q.scale * air, alpha); // ハンドスピナー・こま
      if (e.effects.inked) this._drawInk(ctx, e); // ハゴイタンの 墨で ×
      if (e.trait.frozen && alpha > 0.5) this._drawFrozen(ctx, e); // 白の スピナーに こおらされた
      if (Math.abs(e.effects.spin || 0) > 0.05 && alpha > 0.5) this._drawSpin(ctx, e, e.effects.spin, now, q.job ? undefined : lift); // くるくる 回っている
      if (e.trait.clear && e.trait.camo) this._drawCamo(ctx, e, state.desk);
      // キラ（ガチャで 2回出た）は にじ色に 光る（見た目だけ）
      if (state.players[e.playerIndex]?.kira && alpha > 0.5) drawKira(ctx, e.def, e.x + jx, e.y + jy, e.angle, e.size * air, now);
      ctx.restore();
      // 分かれたかけらには、持ち主の色の輪
      if (state.desk.curling) {
        // カーリング：机に 残って いる 消しゴムは ぜんぶ、だれのか わかる 色の 輪（弾く 場所で 待って いる ものは 光る 輪が ある）
        const waiting = state.phase === 'aim' && e.pid === state.erasers[state.turnIndex]?.pid;
        if (!waiting) this._drawStoneRing(ctx, e, state.players[e.playerIndex].color);
      } else if (e.isExtra) this._drawPieceRing(ctx, e, state.players[e.playerIndex].color);
      if (e.effects.hold) this._drawHoldRing(ctx, e, now);
    }

    if (targets) this._drawTargets(ctx, state, targets, now);
    if (aim) this._drawAimArrow(ctx, state, aim);
    if (placement) this._drawPlacement(ctx, placement, state, now);
    this._drawWorldEffects(ctx, now);

    ctx.restore();

    if (state.blackout) this._drawBlackout(ctx, state, now);
    this._drawLabels(ctx, state, now);
    this._drawScreenEffects(ctx, now);
    if (state.desk.autoCamera && this.cam.zoom > 1.1 && !state.blackout) this._drawMinimap(ctx, state);
    if (aim) this._drawGauge(ctx, aim, state);
  }

  /**
   * 机の 上の ものを かく 順：画面の 奥から 手前へ。空中は 最後（飛びこえている 相手の 上に 見える ように）
   * things＝鉛筆や 外れた パーツも まぜる。長い ものは まん中の 位置だけでは 決められないので、横に 重なる ところの 前後で くらべる
   */
  _drawOrder(state, things = false) {
    const { rot } = this.view;
    const sn = Math.sin(rot);
    const cs = Math.cos(rot);
    const air = [];
    const list = [];
    // l＝長い 向きの 半分から 太さを ひいた もの、r＝太さの 半分
    const put = (e, angle, l, r) => {
      const ax = Math.cos(angle + rot) * l;
      const o = { e, x: e.x * cs - e.y * sn, y: e.x * sn + e.y * cs, ax, ay: Math.sin(angle + rot) * l, w: Math.abs(ax) + r, after: [], n: 0 };
      (e.effects && (e.effects.flying ?? e.effects.airborne) ? air : list).push(o);
    };
    for (const e of [...state.erasers, ...state.extras]) {
      if (!e.alive) continue;
      const sh = e.def.shape;
      if (sh.type === 'rect') {
        const tall = sh.h > sh.w;
        const r = (Math.min(sh.w, sh.h) / 2) * e.size;
        put(e, e.angle + (tall ? Math.PI / 2 : 0), (Math.max(sh.w, sh.h) / 2) * e.size - r, r);
      } else put(e, 0, 0, sh.radius * e.size);
    }
    for (const p of state.posts || []) if (standing(p)) put(p, 0, 0, p.r);
    if (things) {
      for (const p of state.pencils) if (p.alive) put(p, p.angle, (p.length - p.width) / 2, p.width / 2);
      for (const j of state.junk || []) if (j.alive) put(j, j.angle + (j.h > j.w ? Math.PI / 2 : 0), Math.abs(j.w - j.h) / 2, Math.min(j.w, j.h) / 2);
    }
    const byY = (p, q) => p.y - q.y;
    list.sort(byY);
    const at = (o, x) => o.y + (Math.abs(o.ax) < 1 ? 0 : Math.max(-1, Math.min(1, (x - o.x) / o.ax)) * o.ay);
    for (let i = 0; i < list.length; i++) {
      for (let k = i + 1; k < list.length; k++) {
        const p = list[i];
        const q = list[k];
        const lo = Math.max(p.x - p.w, q.x - q.w);
        const hi = Math.min(p.x + p.w, q.x + q.w);
        if (hi <= lo) continue; // 横に 重ならない＝どちらが 先でも 同じ
        const mid = (lo + hi) / 2;
        const [back, front] = at(p, mid) <= at(q, mid) ? [p, q] : [q, p];
        back.after.push(front);
        front.n++;
      }
    }
    const out = [];
    while (list.length) {
      let i = list.findIndex((o) => o.n === 0);
      if (i < 0) i = 0; // ぐるっと 重なって 決められない ときは 奥の ものから
      const [o] = list.splice(i, 1);
      for (const q of o.after) q.n--;
      out.push(o.e);
    }
    for (const o of air.sort(byY)) out.push(o.e);
    return out;
  }

  /**
   * 絵の 向きと ようす。転がる 玉（コロビー）は 絵を 回さず、転がった 向き（roll）を わたす。
   * 進んだ きょりは 画面の 向きで 数える（机を 回して 見て いても、光は 左上・転がる 向きは 見た まま）
   */
  _artOf(e) {
    const tv = artState(e);
    if (!isRoller(e.def)) return { angle: artAngle(e, this.flip), tv };
    const rot = this.view.rot || 0;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const roll = this.rolls.step(e.pid, e.x * c - e.y * s, e.x * s + e.y * c, e.angle, e.def.shape.radius * (e.size || 1));
    return { angle: -rot, tv: { ...tv, roll } };
  }

  /** いまの 1つの 消しゴムの 見え方（ふるえ・すけ具合・空中の 高さ・大きさ） */
  _pose(e, state, now) {
    const art = this._artOf(e);
    // ブルブル：いつも少しふるえている
    const jx = e.trait.vibrating ? Math.sin(now / 23 + e.playerIndex) * 0.9 : 0;
    const jy = e.trait.vibrating ? Math.cos(now / 29 + e.playerIndex) * 0.9 : 0;
    // クリアン：すけすけのときは 完全に見えない／イロカワール：机の色に とけこむ／とうめい（カード）
    let alpha = e.trait.clear ? e.trait.clearAlpha : 1;
    if (e.effects.invisible) alpha = Math.min(alpha, 0.4);
    if (state.seatMoved?.includes(e.pid)) alpha = Math.min(alpha, 0.25); // せきがえで 場所を決めたもの
    // 空中：すっと 高く 上がって、ゆっくり ふわっと おりてくる（高さで 大きく 見えて、かげが はなれる）
    const flying = e.effects.flying ?? e.effects.airborne; // 古い 記録（ふりかえり）にも 合わせる
    const h = flying ? airHeight(e.effects.airT ?? 0.5) : 0;
    const land = e.effects.landing || 0; // 着地 した ばかり：少し つぶれて もどる
    // ふわっと 浮く（トンボン・ケリハネ）：もっと 高く 上がって、ゆらゆら する。下に 風の 輪
    const floaty = !!(flying && e.effects.floaty);
    const air = (1 + (floaty ? 0.85 : 0.7) * h) * (1 - 0.08 * Math.sin(Math.PI * land));
    const swayX = floaty ? Math.sin(now / 210 + e.playerIndex) * 3 * h : 0;
    const swayY = floaty ? Math.sin(now / 150 + e.playerIndex) * 4 * h : 0;
    // 画面の 上の ほうへ 浮く（机が 回っていても 画面で 上）
    const lift = this.screenDeltaToWorld(swayX, (floaty ? -52 : -26) * h + swayY);
    return {
      jx, jy, alpha, flying, floaty, h, air, land, lift, swayX,
      up: Math.max(0, (floaty ? 92 : 46) * h - swayY * 1.8), // 机からの 高さ（立体の とき）
      scale: e.size * this._popScale(e.pid, now),
      angle: art.angle + (e.boss ? this._bossTurn(now) : 0),
      tv: art.tv,
    };
  }

  /** 立体の もの（消しゴム・鉛筆・外れた パーツなど）を この コマの ぶん まとめて 描く。使えない 端末では null（2D で かく） */
  _poseThings(ctx, state, now, placement) {
    const { layer } = this;
    if (!layer.begin(ctx, deskEnv(state.desk))) return null;
    const out = new Map();
    const falling = (p) => ({ near: 1 - 0.55 * p, drop: 34 * p, shade: false, now });
    const pencil = (p, opt) => layer.thing(p.look || 'pencil', p.length, p.width, p.color, p.x, p.y, p.angle || 0, opt);
    const junk = (j, opt) => layer.thing(j.kind, j.w, j.h, j.color, j.x, j.y, j.angle, opt);
    for (const p of state.pencils) if (!p.alive && p.fallProgress < 1) out.set(p, { job: pencil(p, falling(p.fallProgress)) });
    for (const e of [...state.erasers, ...state.debris]) {
      if (e.alive || e.fallProgress >= 1) continue;
      const art = this._artOf(e);
      out.set(e, { job: layer.eraser(e.def, e.x, e.y, art.angle, { scale: e.size, tv: art.tv, ...falling(e.fallProgress) }) });
    }
    for (const j of state.junk || []) if (!j.alive && j.fallProgress < 1) out.set(j, { job: junk(j, falling(j.fallProgress)) });
    this._order = this._drawOrder(state, true);
    for (const e of this._order) {
      if (standing(e)) continue; // 置物は 立体では なく 絵（_drawPost）
      if (!e.effects) {
        out.set(e, { job: e.kind ? junk(e, { now }) : pencil(e, { now }), shadeAlpha: 1 });
        continue;
      }
      if (this._hidden(e)) continue;
      const q = this._pose(e, state, now);
      const sway = this.screenDeltaToWorld(q.swayX, 0);
      q.job = layer.eraser(e.def, e.x + q.jx + sway.x, e.y + q.jy + sway.y, q.angle, { scale: q.scale, near: q.air, up: q.up, tv: q.tv, now });
      q.shadeAlpha = q.alpha * (1 - 0.35 * q.h);
      out.set(e, q);
    }
    // これから 置く もの（置く 場所を 選んで いる とき）
    this._ghosts = null;
    if (placement?.kind === 'eraser') {
      const one = (o) => layer.eraser(o.def, o.x, o.y, o.angle || 0, { scale: o.size || 1, now });
      this._ghosts = { chosen: (placement.chosen || []).map(one), main: placement.chosenOnly ? null : one(placement) };
    } else if (placement?.kind === 'pencil') {
      this._ghosts = { chosen: [], main: pencil({ ...placement.params, x: placement.x, y: placement.y, angle: placement.angle }, { now }) };
    }
    return layer.flush() ? out : null;
  }

  // 床：部屋ごとに ちがう（教室＝フローリングブロック・理科室＝Pタイル・図書室＝カーペット…）。カメラに ついて 動く（もようは deskArt.js）
  _drawFloor(ctx, desk) {
    const fl = this.floorArt.get(ctx, desk?.floor);
    const o = this.worldToScreen(0, 0);
    // 床は 机より ずっと 下に あるので 小さく 見える（0.74）。巨人の机は 床の もようも 大きい
    const k = ((this.view.scale * this.cam.zoom) / fl.res) * (desk?.look?.scale || 1) * 0.74;
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.scale(k, k);
    ctx.fillStyle = fl.pattern;
    ctx.fillRect(-o.x / k, -o.y / k, this.w / k, this.h / k);
    ctx.restore();
    if (desk?.dark) {
      // 夜の教室：床も 暗い
      ctx.fillStyle = 'rgba(10,14,38,0.78)';
      ctx.fillRect(0, 0, this.w, this.h);
    }
    // まどは 左：左が 明るく、右が 少し 暗い（画面を 回して いたら 光も 回る）
    const dx = Math.cos(this.view.rot);
    const dy = Math.sin(this.view.rot);
    const L = Math.max(this.w, this.h) / 2;
    const cx = this.w / 2;
    const cy = this.h / 2;
    const lg = ctx.createLinearGradient(cx - dx * L, cy - dy * L, cx + dx * L, cy + dy * L);
    lg.addColorStop(0, desk?.dark ? 'rgba(150,170,255,0.10)' : 'rgba(255,244,214,0.16)');
    lg.addColorStop(0.5, 'rgba(255,255,255,0)');
    lg.addColorStop(1, 'rgba(20,10,0,0.16)');
    ctx.fillStyle = lg;
    ctx.fillRect(0, 0, this.w, this.h);
    // 画面の はしを 少し 暗く（机に 目が いく）
    const vg = ctx.createRadialGradient(cx, cy, Math.min(this.w, this.h) * 0.35, cx, cy, Math.hypot(this.w, this.h) * 0.6);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(20,10,0,0.3)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, this.w, this.h);
  }

  // 机の形のパスを足す（beginPath はしない）
  _addDeskPath(ctx, shape, ox = 0, oy = 0, grow = 0) {
    if (shape.type === 'circle') {
      ctx.moveTo(ox + shape.radius + grow, oy);
      ctx.arc(ox, oy, shape.radius + grow, 0, Math.PI * 2);
    } else {
      const r = Math.min(10, shape.w / 2, shape.h / 2);
      roundRectPath(ctx, -shape.w / 2 + ox - grow, -shape.h / 2 + oy - grow, shape.w + grow * 2, shape.h + grow * 2, r);
    }
  }

  _deskPath(ctx, shape, ox = 0, oy = 0, grow = 0) {
    ctx.beginPath();
    this._addDeskPath(ctx, shape, ox, oy, grow);
  }

  /** 見えなくなっている消しゴム（クリアンの すけすけ） */
  _hidden(e) {
    if (e.trait?.clear && !e.trait.camo && (e.trait.clearAlpha ?? 0.3) <= 0.01) return true;
    // とうめい（カード）：見ている人が 持ち主なら うすく見える。みんなで1台なら 持ち主の番だけ 見える
    if (e.effects?.invisible) {
      const st = this._state || {};
      if (st.viewer === e.playerIndex) return false;
      if (!st.online && st.turnIndex === e.playerIndex) return false;
      return true;
    }
    return false;
  }

  // イロカワール：机の色を うすく かさねて、とけこんで見えるようにする
  _drawCamo(ctx, e, desk) {
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.rotate(e.angle);
    ctx.scale(e.size, e.size);
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = desk.look.top;
    shapePath(ctx, e.def.shape);
    ctx.fill();
    ctx.restore();
  }

  // 机（床の かげ・あし・箱・厚み・天板・ふち）。絵は deskArt.js が 1回 かいて おぼえている
  _drawDesk(ctx, desk) {
    const a = this.deskArt.get(desk, this.dpr, this.view.rot || 0);
    const f = a.shadow; // 床の かげは ぼけて いるので あらい 絵を のばす
    ctx.drawImage(f.canvas, f.x, f.y, f.w, f.h);
    ctx.drawImage(a.canvas, a.x, a.y, a.w, a.h);
  }

  // サドンデス：けずれる部分を赤く点滅
  _drawShrinkWarning(ctx, desk, next, now) {
    const blink = 0.5 + 0.5 * Math.sin(now / 130);
    ctx.save();
    ctx.beginPath();
    this._addDeskPath(ctx, desk.shape);
    this._addDeskPath(ctx, next);
    ctx.fillStyle = `rgba(230, 40, 40, ${0.18 + 0.32 * blink})`;
    ctx.fill('evenodd');
    ctx.setLineDash([10, 8]);
    ctx.lineWidth = 3;
    ctx.strokeStyle = `rgba(200, 20, 20, ${0.5 + 0.5 * blink})`;
    this._deskPath(ctx, next);
    ctx.stroke();
    ctx.restore();
  }

  /** レイド：ボスの 次の 技が とどく ところ（赤い しるし） */
  // のびるうでの 形を 1本 足す（(x,y) から a の 向きへ 長さ len。先は まるい）
  _addArm(ctx, x, y, a, len, half) {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const at = (u, v) => [x + u * c - v * s, y + u * s + v * c];
    ctx.moveTo(...at(0, -half));
    ctx.lineTo(...at(len - half, -half));
    ctx.arc(...at(len - half, 0), half, a - Math.PI / 2, a + Math.PI / 2);
    ctx.lineTo(...at(0, half));
    ctx.closePath();
  }

  /**
   * 予告の 大きな 形（赤い ぬり ＋ 点線）。大きな 形を 毎コマ かくと 重いので、1回 絵に して はる。
   * 点めつは はる ときの こさ（ink.fill・ink.line）で 出すので、見た目は じかに かくのと 同じ。
   * GPU が ない 端末（getRelief が null）では 絵を はる ほうが おそいので、いつも じかに かく。
   * key … 形が 同じ 間は 同じ 文字。ボスが すべって いる 間など 毎コマ かわる ときは 絵に せず じかに かく
   * box … 形の はんい [左, 上, 右, 下]。paths … { fill, line（なければ fill と 同じ）, rule }
   */
  _warnShape(ctx, key, box, ink, { fill, line = fill, rule = 'nonzero' }) {
    const art = this._warnArt;
    const pad = 4; // 点線の はみ出し
    const [x, y, w, h] = [box[0] - pad, box[1] - pad, box[2] - box[0] + pad * 2, box[3] - box[1] + pad * 2];
    // 絵の こまかさ：画面と 同じ。ズームは 0.5きざみ（カメラが 動く たびに かき直さない）。1まい 2048px まで
    const zoom = Math.min(2, Math.max(1, Math.ceil(this.cam.zoom * 2 - 0.1) / 2));
    const res = Math.min(this.dpr * this.view.scale * zoom, 2048 / w, 2048 / h);
    const id = `${key}|${box.map((v) => v.toFixed(1))}|${res.toFixed(3)}`;
    const paint = (c, part) => {
      c.beginPath();
      (part === 'fill' ? fill : line)(c);
      if (part === 'fill') c.fill(rule);
      else c.stroke();
    };
    if (art.key !== id || !getRelief()) {
      art.key = id;
      art.ready = false;
      paint(ctx, 'fill');
      paint(ctx, 'line');
      return;
    }
    if (!art.ready) {
      for (const part of ['fill', 'line']) {
        const c = (art[part] ||= document.createElement('canvas'));
        c.width = Math.ceil(w * res); // 大きさを 入れると 中身も 消える
        c.height = Math.ceil(h * res);
        const g = c.getContext('2d');
        g.scale(res, res);
        g.translate(-x, -y);
        g.fillStyle = WARN_INK.fill;
        g.strokeStyle = WARN_INK.line;
        g.lineWidth = ctx.lineWidth;
        g.setLineDash(ctx.getLineDash());
        paint(g, part);
      }
      art.ready = true;
    }
    for (const part of ['fill', 'line']) {
      const c = art[part];
      ctx.globalAlpha = ink[part];
      ctx.drawImage(c, x, y, c.width / res, c.height / res);
    }
    ctx.globalAlpha = 1;
  }

  _drawRaidWarning(ctx, desk, w, now) {
    const blink = 0.5 + 0.5 * Math.sin(now / 200);
    const ink = { fill: 0.12 + 0.16 * blink, line: 0.45 + 0.4 * blink };
    const fillColor = WARN_INK.fill.replace(')', ` / ${ink.fill})`);
    const lineColor = WARN_INK.line.replace(')', ` / ${ink.line})`);
    ctx.save();
    // 机の 外には かかない（四角い 机は まっすぐ 切る。角の 丸みに そって 切ると それだけで 1コマ 約4ms かかる）
    if (desk.shape.type === 'rect') {
      ctx.beginPath();
      ctx.rect(-desk.shape.w / 2, -desk.shape.h / 2, desk.shape.w, desk.shape.h);
    } else this._deskPath(ctx, desk.shape);
    ctx.clip();
    ctx.lineWidth = 4;
    ctx.setLineDash([16, 12]);
    ctx.strokeStyle = lineColor;
    ctx.fillStyle = fillColor;
    if (w.type === 'charge') {
      if (w.len > 40) {
        const reach = w.len + w.front;
        ctx.translate(w.x, w.y);
        ctx.rotate(Math.atan2(w.uy, w.ux));
        this._warnShape(ctx, 'charge', [0, -w.half, reach, w.half], ink, { fill: (c) => c.rect(0, -w.half, reach, w.half * 2) });
        // すすむ 向きの 矢じり（先へ ながれる）
        ctx.setLineDash([]);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 12;
        const step = 90;
        const a = Math.min(46, w.half * 0.55);
        for (let x = w.front + ((now / 9) % step); x < reach - 8; x += step) {
          ctx.globalAlpha = 0.75 * Math.min(1, (x - w.front) / 40, (reach - x) / 40);
          ctx.beginPath();
          ctx.moveTo(x - a * 0.6, -a);
          ctx.lineTo(x, 0);
          ctx.lineTo(x - a * 0.6, a);
          ctx.stroke();
        }
      }
    } else if (w.type === 'crumbs') {
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 外へ ひろがる 輪
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.6 * (1 - ((now / 1100) % 1));
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.r * ((now / 1100) % 1), 0, Math.PI * 2);
      ctx.stroke();
    } else if (w.type === 'quake') {
      // ふちから push の 広さの 帯（ルールの _quakeFalls と 同じ はかり方）
      const safe = [];
      for (let i = 0; i < 180; i++) {
        const a = (i / 180) * Math.PI * 2;
        const u = [Math.cos(a), Math.sin(a)];
        const d = Math.max(0, distanceToEdge(desk, 0, 0, u[0], u[1]) - w.push);
        safe.push([u[0] * d, u[1] * d]);
      }
      const ring = (c) => {
        safe.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
        c.closePath();
      };
      const { w: dw, h: dh } = deskSize(desk);
      this._warnShape(ctx, `quake|${w.push}`, [-dw / 2, -dh / 2, dw / 2, dh / 2], ink, {
        fill: (c) => {
          this._addDeskPath(c, desk.shape);
          ring(c);
        },
        line: ring,
        rule: 'evenodd',
      });
    } else if (w.type === 'stretch') {
      // うでの 道：まん中から arms 本（先が まるい。重なっても 1つの 形で ぬる）
      ctx.save();
      ctx.translate(w.x, w.y);
      this._warnShape(ctx, `stretch|${w.arms}|${w.a}|${w.half}`, [-w.len, -w.len, w.len, w.len], ink, {
        fill: (c) => {
          for (let k = 0; k < w.arms; k++) this._addArm(c, 0, 0, w.a + (k / w.arms) * Math.PI * 2, w.len, w.half);
        },
      });
      ctx.restore();
      // 外へ すすむ 矢じり
      ctx.setLineDash([]);
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const t = (now / 900) % 1;
      for (let k = 0; k < w.arms; k++) {
        ctx.save();
        ctx.translate(w.x, w.y);
        ctx.rotate(w.a + (k / w.arms) * Math.PI * 2);
        for (const s of [0.45, 0.65, 0.85]) {
          const x = w.len * (s + t * 0.2 - 0.05);
          ctx.globalAlpha = 0.75 * Math.sin(Math.min(1, Math.max(0, (x / w.len - 0.38) / 0.62)) * Math.PI);
          ctx.beginPath();
          ctx.moveTo(x - 10, -w.half * 0.42);
          ctx.lineTo(x + 6, 0);
          ctx.lineTo(x - 10, w.half * 0.42);
          ctx.stroke();
        }
        ctx.restore();
      }
    } else if (w.type === 'spit' || w.type === 'powder') {
      const t = (now / 1000) % 1;
      for (const p of w.at || []) {
        ctx.setLineDash([16, 12]);
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, w.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // 上から おちてくる 感じ：外から ちぢむ 輪
        ctx.setLineDash([]);
        ctx.globalAlpha = 0.7 * t;
        ctx.beginPath();
        ctx.arc(p.x, p.y, w.r * (1.35 - 1.1 * t), 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (w.type === 'spin') {
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // まわる 向きの 矢印（ふちの 内がわを ぐるぐる）
      ctx.setLineDash([]);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 12;
      ctx.translate(w.x, w.y);
      ctx.scale(1, w.dir); // dir が -1 なら 左まわり
      ctx.rotate(now / 700);
      const q = w.r * 0.78;
      for (let k = 0; k < 3; k++) {
        ctx.rotate((Math.PI * 2) / 3);
        ctx.beginPath();
        ctx.arc(0, 0, q, -0.95, 0);
        ctx.moveTo(q - 26, -20);
        ctx.lineTo(q + 1, 4);
        ctx.lineTo(q + 24, -24);
        ctx.stroke();
      }
    } else if (w.type === 'ring') {
      // ドーナツの 形：まん中（ボスの すぐ よこ）は 安全
      ctx.save();
      ctx.translate(w.x, w.y);
      this._warnShape(ctx, `ring|${w.r1}`, [-w.r2, -w.r2, w.r2, w.r2], ink, {
        fill: (c) => {
          c.arc(0, 0, w.r2, 0, Math.PI * 2);
          c.moveTo(w.r1, 0);
          c.arc(0, 0, w.r1, 0, Math.PI * 2);
        },
        rule: 'evenodd',
      });
      ctx.restore();
      // 内から 外へ ひろがる ギザギザの 輪（電気）
      ctx.setLineDash([]);
      ctx.lineJoin = 'round';
      for (const o of [0, 0.5]) {
        const t = (now / 1500 + o) % 1;
        ctx.globalAlpha = 0.8 * Math.sin(t * Math.PI);
        this._zigzag(ctx, w.x, w.y, w.r1 + (w.r2 - w.r1) * t, 9);
        ctx.stroke();
      }
    } else if (w.type === 'wipe') {
      // ふきとばされて 落ちる 所：机から「ふかれる 分だけ ずらした 机」を ぬいた のこり
      // （ずらした 机は 机の 外へ はみ出すが、そこは 見えないので 絵は 机の 大きさで よい）
      const edge = (c, push) => {
        this._addDeskPath(c, desk.shape);
        this._addDeskPath(c, desk.shape, -w.ux * push, -w.uy * push);
      };
      const { w: dw, h: dh } = deskSize(desk);
      this._warnShape(ctx, `wipe|${w.ux}|${w.uy}|${w.push}`, [-dw / 2, -dh / 2, dw / 2, dh / 2], ink, {
        fill: (c) => edge(c, w.push),
        line: (c) => this._addDeskPath(c, desk.shape, -w.ux * w.push, -w.uy * w.push),
        rule: 'evenodd',
      });
      // 粉の 上は もっと 遠くまで すべる
      for (const c of w.chalk || []) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
        ctx.clip();
        ctx.beginPath();
        edge(ctx, w.push * w.slip);
        ctx.fill('evenodd');
        ctx.restore();
      }
      // ふく 向きの 矢印（机 いっぱいに ながれる）
      ctx.setLineDash([]);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 10;
      ctx.rotate(Math.atan2(w.uy, w.ux));
      const gap = 300;
      const t = (now / 1300) % 1;
      for (let row = -4; row <= 4; row++) {
        for (let col = -4; col <= 3; col++) {
          const x = (col + t + (row % 2 ? 0.5 : 0)) * gap;
          ctx.globalAlpha = 0.5 * Math.min(1, Math.max(0, 1.3 - Math.abs(x) / 700));
          ctx.beginPath();
          ctx.moveTo(x - 62, row * 150);
          ctx.lineTo(x, row * 150);
          ctx.moveTo(x - 22, row * 150 - 20);
          ctx.lineTo(x, row * 150);
          ctx.lineTo(x - 22, row * 150 + 20);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  // ギザギザの 輪（ビリビリしんどう）
  _zigzag(ctx, x, y, r, amp, turn = 0) {
    const n = Math.max(20, Math.round(r / 7)) & ~1;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * Math.PI * 2;
      const q = r + (i % 2 ? amp : -amp);
      if (i) ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
      else ctx.moveTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
    }
    ctx.closePath();
  }

  // ---- ステージの しかけ ----
  // みぞ・流し（消しゴムの下に かく）
  _drawStageUnder(ctx, f) {
    if (!f) return;
    ctx.save();
    for (const g of f.grooves || []) drawGroove(ctx, g); // 彫刻刀の みぞ
    // ガス栓から ガスバーナーへの ゴムホース（机に ねているだけ。ぶつからない）
    const tap = (f.posts || []).find((p) => p.kind === 'tap');
    const burner = (f.posts || []).find((p) => p.kind === 'burner');
    if (tap && burner) {
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#c2410c';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(tap.x - 10, tap.y + 8);
      ctx.bezierCurveTo(tap.x - 70, tap.y + 60, burner.x + 70, burner.y - 70, burner.x + 14, burner.y - 4);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,200,160,0.5)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    for (const h of f.holes || []) {
      // 流し：ステンレスの くぼみと はいすい口
      this._stamp(ctx, this._sprite(`sink|${h.w}|${h.h}`, h.w + 24, h.h + 24, (c, r) => drawSink(c, r, h.w, h.h)), h.x, h.y);
    }
    ctx.restore();
  }

  /** 動かない ものの 絵を 1回だけ 別の キャンバスに かいて おぼえておく。w・h は 余白こみの 大きさ（中心が 0,0） */
  _sprite(key, w, h, draw) {
    let s = this._sprites.get(key);
    if (!s) {
      const res = Math.min(3, Math.max(2, this.dpr * 1.5));
      const c = document.createElement('canvas');
      c.width = Math.ceil(w * res);
      c.height = Math.ceil(h * res);
      const x = c.getContext('2d');
      x.scale(res, res);
      x.translate(w / 2, h / 2);
      draw(x, res);
      if (this._sprites.size > 80) this._sprites.clear();
      s = { c, w, h };
      this._sprites.set(key, s);
    }
    return s;
  }

  _stamp(ctx, s, x = 0, y = 0) {
    ctx.drawImage(s.c, x - s.w / 2, y - s.h / 2, s.w, s.h);
  }

  _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // 牛乳びんの うしろに 消しゴムが いる ときは、びんを すけさせる（小さい 消しゴムは まるごと かくれて しまう ため）。
  // ガラスの ビーカー・フラスコと、細い バーナー・ガス栓は そのまま
  _postAlpha(p, state) {
    if (p.kind !== 'bottle' && p.kind !== 'bottleOpen') return 1;
    const rot = this.view.rot || 0;
    const behind = state.erasers.some((e) => {
      if (!e.alive) return false;
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      const up = -(dx * Math.sin(rot) + dy * Math.cos(rot)); // 画面で びんの 根もとより どれだけ 上か
      return up > 0 && up < p.r * 3 && Math.abs(dx * Math.cos(rot) - dy * Math.sin(rot)) < p.r * 1.3;
    });
    const key = `${p.x}|${p.y}`;
    const to = behind ? 0.5 : 1;
    const from = this._fade.get(key) ?? 1;
    const a = Math.abs(to - from) < 0.01 ? to : from + (to - from) * 0.18;
    this._fade.set(key, a);
    return a;
  }

  // 机の 置物（動かない じゃまもの）
  //  包丁は 机に ねている（上から見た絵）。ほかは 立っているので、横から見た絵を 画面の上むきに かく
  //  part＝'shade' なら かげだけ・'body' なら 本体だけ（立って いる もの）
  _drawPost(ctx, p, part) {
    ctx.save();
    ctx.translate(p.x, p.y);
    if (p.kind === 'knife' || p.kind === 'books' || p.kind === 'dict') {
      ctx.rotate(p.angle || 0);
      if (p.kind === 'knife') this._stamp(ctx, this._sprite(`knife|${p.w}|${p.h}`, p.w + 28, p.h + 30, (c, r) => drawKnife(c, r, p.w, p.h)));
      // 本の 背表紙は 机の まん中の ほうを 向く
      else if (p.kind === 'books') this._stamp(ctx, this._sprite(`books|${p.w}|${p.h}|${p.y > 0}`, p.w + 50, p.h + 64, (c, r) => drawBooks(c, r, p.w, p.h, p.y > 0 ? -1 : 1)));
      else this._stamp(ctx, this._sprite(`dict|${p.w}|${p.h}`, p.w + 48, p.h + 60, (c, r) => drawDict(c, r, p.w, p.h)));
      ctx.restore();
      return;
    }
    const rot = this.view.rot || 0;
    ctx.rotate(-rot); // 画面が回っていても 立って見えるように
    const r = p.r;
    const art = POST_ART[p.kind];
    if (art) {
      // かげは 右手前へ（光は 左の まどから）。画面が 回って いたら かげの 向きも 回す
      const dir = [0.6 * Math.cos(rot) - 0.8 * Math.sin(rot), 0.6 * Math.sin(rot) + 0.8 * Math.cos(rot)];
      const size = (r * 3.4 + 14) * 2;
      this._stamp(ctx, this._sprite(`${p.kind}|${r}|${Math.round(rot * 100)}|${part || ''}`, size, size, (c, res) => art(c, res, r, dir, { part })));
      if (p.kind === 'burner' && part !== 'shade') this._drawFlame(ctx, r);
    } else {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(3, 3, r * 1.1, r * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#888';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ガスバーナーの ほのお（ゆらゆら。まわりが ぼんやり 青く 光る）
  _drawFlame(ctx, r) {
    const top = -r * 2.3;
    const bw = r * 0.3;
    const t = performance.now() / 120;
    const fh = r * (1.25 + 0.12 * Math.sin(t) + 0.06 * Math.sin(t * 2.3));
    const glow = ctx.createRadialGradient(0, top - fh * 0.4, 0, 0, top - fh * 0.4, fh * 1.1);
    glow.addColorStop(0, 'rgba(90,150,255,0.30)');
    glow.addColorStop(1, 'rgba(90,150,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-fh * 1.1, top - fh * 1.5, fh * 2.2, fh * 2.2);
    const flame = (w, h, color) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(-w, top - 1);
      ctx.quadraticCurveTo(-w * 1.15, top - h * 0.45, 0, top - h);
      ctx.quadraticCurveTo(w * 1.15, top - h * 0.45, w, top - 1);
      ctx.closePath();
      ctx.fill();
    };
    const og = ctx.createLinearGradient(0, top, 0, top - fh);
    og.addColorStop(0, 'rgba(70,130,255,0.85)');
    og.addColorStop(0.6, 'rgba(120,180,255,0.6)');
    og.addColorStop(1, 'rgba(170,210,255,0.15)');
    flame(bw * 1.05, fh, og);
    const ig = ctx.createLinearGradient(0, top, 0, top - fh * 0.55);
    ig.addColorStop(0, 'rgba(225,245,255,0.95)');
    ig.addColorStop(1, 'rgba(60,120,250,0.9)');
    flame(bw * 0.58, fh * 0.55, ig);
  }

  // 机の しかけ（すき間・まな板・トレー・絵の具・牛乳）。絵は stageArt.js が 1回 かいて おぼえている
  _drawStageZone(ctx, z) {
    if (z.kind === 'gap') return; // 机と机の すき間は 天板の 絵（deskArt.js の surfaceHan）に かいて ある
    if (z.kind === 'board') {
      const seed = 1 + (Math.abs(Math.round(z.x * 3 + z.y)) % 90);
      this._stamp(ctx, this._sprite(`board|${z.w}|${z.h}|${seed}`, z.w + 32, z.h + 36, (c, r) => drawBoard(c, r, z.w, z.h, seed)), z.x, z.y);
    } else if (z.kind === 'rim') {
      const t = z.rim ?? 10;
      this._stamp(ctx, this._sprite(`tray|${z.w}|${z.h}|${t}`, z.w + 36, z.h + 40, (c, r) => drawTray(c, r, z.w, z.h, t)), z.x, z.y);
    } else {
      // 絵の具・牛乳：水たまり（ふちが でこぼこ。形は 場所で 決まる）
      const sd = z.x * 0.13 + z.y * 0.07;
      const size = z.r * 2.7 + 16;
      const key = `pud|${z.kind}|${z.r}|${z.color || ''}|${Math.round(z.x)}|${Math.round(z.y)}`;
      this._stamp(ctx, this._sprite(key, size, size, (c, r) => drawPuddle(c, r, z.r, z.kind, z.color, sd)), z.x, z.y);
    }
  }

  // バンブー：竹 2本（次の 番で 閉じるときは 点めつ）
  _drawBamboo(ctx, b, now) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle);
    if (b.closing) {
      const k = 0.5 + 0.5 * Math.sin(now / 150);
      ctx.fillStyle = `rgba(255,214,0,${0.15 + 0.2 * k})`;
      ctx.fillRect(-b.len / 2, -b.gap / 2, b.len, b.gap);
    }
    for (const y of [-b.gap / 2, b.gap / 2]) {
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.fillRect(-b.len / 2 + 2, y - 4, b.len, 10);
      ctx.fillStyle = '#8bc34a';
      ctx.beginPath();
      roundRectPath(ctx, -b.len / 2, y - 5, b.len, 10, 5);
      ctx.fill();
      ctx.fillStyle = 'rgba(51,105,30,0.7)';
      for (let i = 1; i < 5; i++) ctx.fillRect(-b.len / 2 + (b.len * i) / 5, y - 5, 2, 10);
    }
    if (b.closing) {
      ctx.fillStyle = 'rgba(80,60,0,0.9)';
      ctx.font = `800 13px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(T('次の番で 閉じる！'), 0, -b.gap / 2 - 10);
    }
    ctx.restore();
  }

  // ハゴイタンの 墨で ×（次の番 ねらいの線が 見えない）
  /**
   * 回転の 線：回っている 向きに ながれる 弧（速く 回っているほど 濃く・長く）
   * @param spin 回転の 速さ（＋は 時計回り）
   */
  _drawSpin(ctx, e, spin, now, lift = { x: 0, y: 0 }) {
    const r = eraserExtent(e.def) * e.size;
    const k = Math.min(1, Math.abs(spin) / 0.45);
    const dir = spin > 0 ? 1 : -1;
    const phase = (now / 70) * dir;
    const len = 0.5 + 1.0 * k; // 弧の 長さ（ラジアン）
    ctx.save();
    ctx.translate(e.x + lift.x, e.y + lift.y);
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const a0 = phase + (i * Math.PI * 2) / 3;
      const rr = r * (1.12 + 0.1 * (i % 2));
      // しっぽ（うしろ）ほど うすく：2つに 分けて かく
      for (const [from, to, alpha, lw] of [[0, 0.55, 0.35, 2.2], [0.55, 1, 0.85, 3.2]]) {
        ctx.beginPath();
        ctx.arc(0, 0, rr, a0 - dir * len * (1 - from), a0 - dir * len * (1 - to), dir < 0);
        ctx.strokeStyle = `rgba(255,255,255,${(alpha * (0.35 + 0.65 * k)).toFixed(3)})`;
        ctx.lineWidth = lw;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /** ねらっている 間：かかる 回転の 向きと 強さ（消しゴムの まわりの 矢印の 輪） */
  _drawAimSpin(ctx, e, spin) {
    const r = eraserExtent(e.def) * e.size + 9;
    const dir = spin > 0 ? 1 : -1;
    const k = Math.min(1, Math.abs(spin));
    const len = 0.7 + 3.6 * k; // 強いほど 長い 輪
    const a0 = -Math.PI / 2 - (dir * len) / 2;
    const a1 = a0 + dir * len;
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.lineCap = 'round';
    for (const [lw, col] of [[7, 'white'], [4, `hsl(${200 - 150 * k}, 85%, 50%)`]]) {
      ctx.beginPath();
      ctx.arc(0, 0, r, a0, a1, dir < 0);
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.stroke();
    }
    // 矢じり
    const hx = Math.cos(a1) * r;
    const hy = Math.sin(a1) * r;
    const ta = a1 + (dir * Math.PI) / 2;
    ctx.translate(hx, hy);
    ctx.rotate(ta);
    ctx.beginPath();
    ctx.moveTo(9, 0);
    ctx.lineTo(-4, -7);
    ctx.lineTo(-4, 7);
    ctx.closePath();
    ctx.fillStyle = `hsl(${200 - 150 * k}, 85%, 50%)`;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'white';
    ctx.stroke();
    ctx.restore();
  }

  /** こおっている（白の スピナー）：うすい 水色の こおりと ❄ */
  _drawFrozen(ctx, e) {
    const r = eraserExtent(e.def) * e.size;
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = '#b3e5fc';
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = '#e1f5fe';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.globalAlpha = 1;
    drawIcon(ctx, 'snow', r * 0.55, -r * 0.55, r * 0.8);
    ctx.restore();
  }

  _drawInk(ctx, e) {
    const r = eraserExtent(e.def) * e.size * 0.75;
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(20,20,20,0.85)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-r, -r);
    ctx.lineTo(r, r);
    ctx.moveTo(r, -r);
    ctx.lineTo(-r, r);
    ctx.stroke();
    ctx.restore();
  }

  // ナットウで くっついた 2つの あいだの ネバネバの 糸
  _drawNattoThreads(ctx, s, now) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) {
      const off = (i - 1.5) * 5;
      const mx = (s.ax + s.bx) / 2 + Math.sin(now / 200 + i) * 6;
      const my = (s.ay + s.by) / 2 + off + Math.cos(now / 240 + i) * 6;
      ctx.beginPath();
      ctx.moveTo(s.ax, s.ay + off);
      ctx.quadraticCurveTo(mx, my, s.bx, s.by + off);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawPetanqueRing(ctx, r, now) {
    ctx.save();
    ctx.setLineDash([8, 8]);
    ctx.lineDashOffset = -now / 40;
    ctx.strokeStyle = 'rgba(255,193,7,0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,193,7,0.12)';
    ctx.fill();
    ctx.rotate(-(this.view.rot || 0)); // 画面が 回っていても 文字は まっすぐ
    ctx.fillStyle = 'rgba(160,110,0,0.9)';
    ctx.font = `800 14px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(T('ここから 弾くと パワーアップ'), 0, -r - 8);
    ctx.restore();
  }

  // マンカランの 小石（上に 来ると 止まる）
  _drawPebble(ctx, z) {
    ctx.save();
    const cols = ['#90caf9', '#f48fb1', '#fff59d'];
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + z.x * 0.05;
      const x = z.x + Math.cos(a) * z.r * 0.4;
      const y = z.y + Math.sin(a) * z.r * 0.4;
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.beginPath();
      ctx.ellipse(x + 1.5, y + 2, z.r * 0.42, z.r * 0.32, a, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = cols[i];
      ctx.beginPath();
      ctx.ellipse(x, y, z.r * 0.42, z.r * 0.32, a, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();
  }

  // アゲパンの 砂糖の道（すべりにくい）
  _drawSugar(ctx, z) {
    ctx.save();
    ctx.fillStyle = 'rgba(255,248,225,0.35)';
    ctx.beginPath();
    ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 26; i++) {
      const a = i * 2.39996;
      const r = z.r * Math.sqrt(((i * 37) % 100) / 100);
      ctx.fillStyle = i % 4 ? 'rgba(255,255,255,0.95)' : 'rgba(240,200,120,0.9)';
      ctx.fillRect(z.x + Math.cos(a) * r - 1, z.y + Math.sin(a) * r - 1, 2.2, 2.2);
    }
    ctx.restore();
  }

  _drawWax(ctx, z, now) {
    if (z.stage || z.kind === 'milk') return this._drawStageZone(ctx, z);
    if (z.kind === 'sugar') return this._drawSugar(ctx, z);
    if (z.kind === 'pebble') return this._drawPebble(ctx, z);
    if (z.kind === 'ice') return this._drawIce(ctx, z, now);
    if (z.kind === 'neri') return this._drawNeba(ctx, z);
    if (z.kind === 'chalk') return this._drawChalk(ctx, z);
    if (z.kind === 'crumbs' || (z.scale && z.scale > 1)) return this._drawCrumbs(ctx, z);
    ctx.save();
    const g = ctx.createRadialGradient(z.x, z.y, 0, z.x, z.y, z.r);
    g.addColorStop(0, 'rgba(255,255,255,0.65)');
    g.addColorStop(0.7, 'rgba(220,240,255,0.35)');
    g.addColorStop(1, 'rgba(200,230,255,0.08)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = 'rgba(120,170,220,0.6)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);
    // キラキラ
    for (let i = 0; i < 6; i++) {
      const a = i * 2.4 + 0.7;
      const r = z.r * (0.25 + ((i * 37) % 60) / 100);
      const tw = 0.5 + 0.5 * Math.sin(now / 300 + i * 1.7);
      this._sparkle(ctx, z.x + Math.cos(a) * r, z.y + Math.sin(a) * r, 4 + 5 * tw, `rgba(255,255,255,${0.4 + 0.6 * tw})`);
    }
    ctx.restore();
  }

  // けしくず：消しカスが ちらばっている
  // ねりけしの ねばねば（形は 場所で 決まる）
  _drawNeba(ctx, z) {
    const size = z.r * 2.7 + 16;
    const key = `neba|${z.r}|${Math.round(z.x)}|${Math.round(z.y)}`;
    this._stamp(ctx, this._sprite(key, size, size, (c, r) => drawNeba(c, r, z.r, z.x * 0.13 + z.y * 0.07)), z.x, z.y);
  }

  // 黒板消しの 粉（ふむと すべる）
  _drawChalk(ctx, z) {
    const size = z.r * 2.7 + 16;
    const key = `chalk|${z.r}|${Math.round(z.x)}|${Math.round(z.y)}`;
    this._stamp(ctx, this._sprite(key, size, size, (c, r) => drawChalk(c, r, z.r, z.x * 0.13 + z.y * 0.07)), z.x, z.y);
  }

  _drawCrumbs(ctx, z) {
    ctx.save();
    ctx.fillStyle = 'rgba(120,90,60,0.12)';
    ctx.beginPath();
    ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.setLineDash([5, 6]);
    ctx.strokeStyle = 'rgba(120,90,60,0.4)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);
    for (let i = 0; i < 34; i++) {
      const a = i * 2.39996;
      const r = z.r * Math.sqrt(((i * 37) % 100) / 100);
      const x = z.x + Math.cos(a) * r;
      const y = z.y + Math.sin(a) * r;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(i * 1.7);
      ctx.fillStyle = i % 3 ? 'rgba(235,225,215,0.95)' : 'rgba(150,140,130,0.9)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 3.5 + (i % 3), 1.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  // かたむき：ひくいほうへ 矢印
  _drawTilt(ctx, state, now) {
    const t = state.tilt;
    const { w, h } = deskSize(state.desk);
    const a = Math.atan2(t.y, t.x);
    ctx.save();
    ctx.globalAlpha = 0.18 + 0.08 * Math.sin(now / 250);
    ctx.fillStyle = '#1e3a8a';
    const step = 150;
    for (let gx = -w / 2 + step / 2; gx < w / 2; gx += step) {
      for (let gy = -h / 2 + step / 2; gy < h / 2; gy += step) {
        ctx.save();
        ctx.translate(gx, gy);
        ctx.rotate(a);
        const off = ((now / 25) % 30) - 15;
        ctx.beginPath();
        ctx.moveTo(off - 14, -16);
        ctx.lineTo(off + 10, 0);
        ctx.lineTo(off - 14, 16);
        ctx.lineTo(off - 6, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  // ブラックホール：まんなかの あな
  _drawBlackHole(ctx, bh, now) {
    ctx.save();
    ctx.setLineDash([8, 8]);
    ctx.lineDashOffset = -now / 40;
    ctx.strokeStyle = 'rgba(80,40,160,0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(bh.x, bh.y, bh.R, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    const g = ctx.createRadialGradient(bh.x, bh.y, 0, bh.x, bh.y, bh.r * 2.6);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(0.38, 'rgba(10,0,30,0.95)');
    g.addColorStop(0.6, 'rgba(90,40,180,0.5)');
    g.addColorStop(1, 'rgba(90,40,180,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bh.x, bh.y, bh.r * 2.6, 0, Math.PI * 2);
    ctx.fill();
    // うずまき
    ctx.strokeStyle = 'rgba(180,140,255,0.6)';
    ctx.lineWidth = 2;
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      for (let i = 0; i <= 30; i++) {
        const r = bh.r * 2.4 * (1 - i / 30);
        const a = (i / 30) * Math.PI * 2.5 + (k * Math.PI * 2) / 3 + now / 300;
        const x = bh.x + Math.cos(a) * r;
        const y = bh.y + Math.sin(a) * r;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // ふでばこ：まわりを かこむ 青い箱
  _drawShield(ctx, e, now) {
    const r = eraserExtent(e.def) * e.size + 9;
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.rotate(e.angle);
    ctx.globalAlpha = 0.75 + 0.2 * Math.sin(now / 200);
    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = 4;
    ctx.beginPath();
    roundRectPath(ctx, -r * 1.15, -r * 0.8, r * 2.3, r * 1.6, 8);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    roundRectPath(ctx, -r * 1.15 + 4, -r * 0.8 + 4, r * 2.3 - 8, r * 1.6 - 8, 6);
    ctx.stroke();
    ctx.restore();
  }

  // ジャンプ中の かげ（高いほど 地面に はなれて、小さく うすく うつる）
  _drawAirShadow(ctx, e, h = 0.6) {
    const r = eraserExtent(e.def) * e.size;
    const k = Math.max(0.45, 1 - 0.3 * h);
    const off = this.screenDeltaToWorld(3 + 6 * h, 5 + 8 * h); // かげは 画面で 少し 右下
    ctx.save();
    ctx.fillStyle = `rgba(40,25,10,${Math.max(0.12, 0.32 - 0.16 * h).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(e.x + off.x, e.y + off.y, r * 0.95 * k, r * 0.95 * k, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // ていでん：画面が まっくら（弾く人のまわりだけ すこし見える。光る消しゴムは 光る）
  _drawBlackout(ctx, state, now) {
    ctx.save();
    // 完全に まっくら。見えるのは 弾く人の 消しゴムの まわりだけ（ふちは ぼんやり）
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.rect(0, 0, this.w, this.h);
    const cur = state.erasers[state.turnIndex];
    let spot = null;
    if (cur && cur.alive) {
      const p = this.worldToScreen(cur.x, cur.y);
      const r = (eraserExtent(cur.def) * cur.size + 26) * this.zoomScale;
      spot = { p, r };
      ctx.moveTo(p.x + r, p.y);
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2, true);
    }
    ctx.fill('evenodd');
    if (spot) {
      const g = ctx.createRadialGradient(spot.p.x, spot.p.y, spot.r * 0.55, spot.p.x, spot.p.y, spot.r);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,1)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(spot.p.x, spot.p.y, spot.r + 1, 0, Math.PI * 2);
      ctx.fill();
    }
    // 光る消しゴム（ヒカルン）は くらくても 見える
    for (const e of [...state.erasers, ...state.extras]) {
      if (!e.alive || !e.trait?.glowing) continue;
      const p = this.worldToScreen(e.x, e.y);
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 40 * this.zoomScale);
      g.addColorStop(0, 'rgba(180,255,120,0.9)');
      g.addColorStop(1, 'rgba(118,255,3,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 40 * this.zoomScale, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,240,180,0.85)';
    ctx.font = `800 16px ${FONT}`;
    ctx.textAlign = 'center';
    const by = 70 + Math.sin(now / 300) * 3;
    ctx.fillText(T('停電中…'), this.w / 2 + 12, by);
    drawIcon(ctx, 'blackout', this.w / 2 - 34, by - 5, 24, { ink: '#fff0b4' });
    ctx.restore();
  }

  // アイスケシの こおりの道
  _drawIce(ctx, z, now) {
    ctx.save();
    const g = ctx.createRadialGradient(z.x, z.y, 0, z.x, z.y, z.r);
    g.addColorStop(0, 'rgba(225,245,255,0.75)');
    g.addColorStop(0.75, 'rgba(160,215,255,0.45)');
    g.addColorStop(1, 'rgba(160,215,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
    ctx.fill();
    const tw = 0.5 + 0.5 * Math.sin(now / 350 + z.x);
    this._sparkle(ctx, z.x + z.r * 0.25, z.y - z.r * 0.2, 3 + 3 * tw, 'rgba(255,255,255,' + (0.5 + 0.5 * tw) + ')');
    ctx.restore();
  }

  _sparkle(ctx, x, y, s, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y - s);
    ctx.quadraticCurveTo(x, y, x + s, y);
    ctx.quadraticCurveTo(x, y, x, y + s);
    ctx.quadraticCurveTo(x, y, x - s, y);
    ctx.quadraticCurveTo(x, y, x, y - s);
    ctx.fill();
  }

  // ブロッケンが のこした ブロックの壁
  // ドミノン：立てた ドミノ（上から 見ると 細い 牌）
  _drawDominoTile(ctx, x, y, angle, L, W, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(-L / 2 + 2, -W / 2 + 4, L, W);
    ctx.fillStyle = '#fafafa';
    ctx.beginPath();
    roundRectPath(ctx, -L / 2, -W / 2, L, W, 2);
    ctx.fill();
    ctx.strokeStyle = '#212121';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#212121';
    ctx.fillRect(-1, -W / 2 + 1, 2, W - 2);
    for (const px of [-L * 0.3, -L * 0.15, L * 0.22]) {
      ctx.beginPath();
      ctx.arc(px, 0, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawBlock(ctx, x, y, angle, L, W, scale, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    this._flatShadow(ctx, angle, -L / 2, -W / 2, L, W, 2, 6);
    ctx.fillStyle = color || '#42a5f5';
    ctx.beginPath();
    roundRectPath(ctx, -L / 2, -W / 2, L, W, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 2; j++) {
        const cx = -L / 2 + (L / 4) * (i + 0.5);
        const cy = -W / 2 + (W / 2) * (j + 0.5);
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.beginPath();
        ctx.arc(cx + 1, cy + 1.5, W * 0.18, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.beginPath();
        ctx.arc(cx, cy, W * 0.18, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // 外れたパーツ（ガッタイン）・カバー（ガードン）・ネタ（スシケシ）・から（タマゴン）
  /** 大きな 消しカス（レイドの ボスが ばらまく）：よじれて まるまった 棒 */
  _drawCrumb(ctx, { w, h, color }) {
    const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    g.addColorStop(0, '#efe9dc');
    g.addColorStop(0.5, color);
    g.addColorStop(1, '#8d8578');
    ctx.beginPath();
    roundRectPath(ctx, -w / 2, -h / 2, w, h, h / 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = 'rgba(70,60,50,0.6)';
    ctx.stroke();
    ctx.clip();
    // よじれた すじ（えんぴつの 黒）
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = 'rgba(60,56,54,0.42)';
    ctx.beginPath();
    for (let x = -w / 2 + 3; x < w / 2 + h; x += 7) {
      ctx.moveTo(x, -h / 2);
      ctx.quadraticCurveTo(x - 1, 0, x - h * 0.6, h / 2);
    }
    ctx.stroke();
  }

  _drawJunk(ctx, j, scale, alpha) {
    const { w, h } = j;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(j.x, j.y);
    ctx.rotate(j.angle);
    ctx.scale(scale, scale);
    if (alpha >= 1) {
      ctx.fillStyle = 'rgba(50,30,10,0.22)';
      ctx.beginPath();
      roundRectPath(ctx, -w / 2 + 2, -h / 2 + 3, w, h, j.kind === 'crumb' ? h / 2 : 3);
      ctx.fill();
    }
    if (j.kind === 'crumb') {
      this._drawCrumb(ctx, j);
      ctx.restore();
      return;
    }
    ctx.fillStyle = j.color;
    ctx.beginPath();
    roundRectPath(ctx, -w / 2, -h / 2, w, h, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(-w / 2 + 2, -h / 2 + 1.5, w - 4, Math.max(1.5, h * 0.2));
    if (j.kind === 'neta') {
      // サーモンの しま
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 2;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(i * w * 0.17 - 3, -h / 2 + 2);
        ctx.lineTo(i * w * 0.17 + 2, h / 2 - 2);
        ctx.stroke();
      }
    } else if (j.kind === 'shell') {
      // たまごの から（ギザギザ）
      ctx.strokeStyle = 'rgba(120,100,60,0.6)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 0; i <= 6; i++) ctx.lineTo(-w / 2 + (i * w) / 6, i % 2 ? -h / 4 : h / 4);
      ctx.stroke();
    } else if (j.kind === 'cover') {
      // カバーの口（中がからっぽ）
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(w / 2 - 4, -h / 2 + 2, 2, h - 4);
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.font = `800 ${h * 0.55}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(T('ガード'), -2, 1, w * 0.75);
    } else {
      // パーツのつなぎ目のポッチ
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      const r = Math.min(w, h) * 0.18;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawPencil(ctx, x, y, angle, L, W, scale = 1, look = 'pencil', color = null) {
    if (look === 'ruler') return this._drawRuler(ctx, x, y, angle, L, W, scale);
    if (look === 'block') return this._drawBlock(ctx, x, y, angle, L, W, scale, color);
    if (look === 'domino') return this._drawDominoTile(ctx, x, y, angle, L, W, scale);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    const hl = L / 2;
    const hw = W / 2;
    // かげ
    this._flatShadow(ctx, angle, -hl, -hw, L, W, hw * 0.6, 5);
    // 消しゴム側（ピンク＋金具）
    ctx.fillStyle = '#f48fb1';
    ctx.beginPath();
    roundRectPath(ctx, -hl, -hw, 14, W, 4);
    ctx.fill();
    ctx.fillStyle = '#c9ccd1';
    ctx.fillRect(-hl + 11, -hw, 12, W);
    // 軸
    ctx.fillStyle = '#f6c445';
    ctx.fillRect(-hl + 23, -hw, L - 23 - 26, W);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(-hl + 23, -hw + 2, L - 23 - 26, W * 0.25);
    ctx.fillStyle = 'rgba(0,0,0,0.1)';
    ctx.fillRect(-hl + 23, hw - W * 0.3, L - 23 - 26, W * 0.3);
    // けずったところ
    ctx.fillStyle = '#f2d2a0';
    ctx.beginPath();
    ctx.moveTo(hl - 26, -hw);
    ctx.lineTo(hl, 0);
    ctx.lineTo(hl - 26, hw);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#444';
    ctx.beginPath();
    ctx.moveTo(hl - 9, -hw * 0.35);
    ctx.lineTo(hl, 0);
    ctx.lineTo(hl - 9, hw * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 相手をえらぶとき：えらべる消しゴムに、ねらいのマーク
  _drawTargets(ctx, state, targets, now) {
    const pulse = 0.5 + 0.5 * Math.sin(now / 160);
    for (const i of targets) {
      const e = state.erasers[i];
      if (!e || !e.alive) continue;
      const r = eraserExtent(e.def) * e.size + 14 + pulse * 5;
      ctx.save();
      ctx.strokeStyle = state.players[i].color;
      ctx.lineWidth = 4;
      ctx.setLineDash([8, 6]);
      ctx.lineDashOffset = -now / 40;
      ctx.beginPath();
      ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
        ctx.moveTo(e.x + Math.cos(a) * (r - 6), e.y + Math.sin(a) * (r - 6));
        ctx.lineTo(e.x + Math.cos(a) * (r + 8), e.y + Math.sin(a) * (r + 8));
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  // じょうぎ：すけた板に目もり
  _drawRuler(ctx, x, y, angle, L, W, scale = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    const hl = L / 2;
    const hw = W / 2;
    this._flatShadow(ctx, angle, -hl, -hw, L, W, 3, 2.5);
    ctx.fillStyle = 'rgba(190, 230, 255, 0.85)';
    ctx.beginPath();
    roundRectPath(ctx, -hl, -hw, L, W, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(60, 120, 170, 0.8)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i * 10 <= L - 8; i++) {
      const tx = -hl + 4 + i * 10;
      const len = i % 5 === 0 ? W * 0.55 : W * 0.3;
      ctx.moveTo(tx, -hw);
      ctx.lineTo(tx, -hw + len);
    }
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  /** カーリング：だれの 消しゴムか（白い ふち＋持ち主の 色の 輪。まとの 色に まけない ように） */
  _drawStoneRing(ctx, e, color) {
    const r = eraserExtent(e.def) * e.size + 5;
    ctx.save();
    ctx.beginPath();
    ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.restore();
  }

  /** カーリングの 机の しるし：まと（輪が 3つ・内がわほど 高い 点）・こえる 線・弾く 場所 */
  _drawCurlingSheet(ctx, s) {
    const { x, y, r } = s.house;
    const INK = 'rgba(58,48,38,0.6)';
    const fills = ['#ffd95a', '#ffffff', '#bfe3f7']; // 内がわから（持ち主の 色＝赤・青・緑・むらさき と かぶらない 色）
    ctx.save();
    for (let i = r.length - 1; i >= 0; i--) {
      ctx.beginPath();
      ctx.arc(x, y, r[i], 0, Math.PI * 2);
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = fills[i] || '#fff';
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = INK;
      ctx.lineWidth = i === r.length - 1 ? 3 : 2;
      ctx.stroke();
    }
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
    // 輪ごとの 点（輪の 手前がわに。机を 回して 見て いても 字は まっすぐ）
    ctx.font = `900 20px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    r.forEach((rad, i) => {
      const mid = ((i ? r[i - 1] : 0) + rad) / 2;
      ctx.save();
      ctx.translate(x - (i ? mid : 0), y + (i ? 0 : mid * 1.1));
      ctx.rotate(-this.view.rot);
      ctx.fillText(String(CURLING.points[i] ?? ''), 0, 0);
      ctx.restore();
    });
    // こえる 線（ここより 手前で 止まると 外される）
    const hy = this.deskHalf.y;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 9]);
    ctx.beginPath();
    ctx.moveTo(s.hog, -hy + 8);
    ctx.lineTo(s.hog, hy - 8);
    ctx.stroke();
    ctx.setLineDash([]);
    // 弾く 場所
    ctx.lineWidth = 2.5;
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.arc(s.hack.x, s.hack.y, 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  /** カーリング：まとに 入って いる 消しゴムの 右上に、今の 点の しるし（画面の 上に かく） */
  _drawStonePoints(ctx, state) {
    const z = this.zoomScale;
    ctx.save();
    ctx.font = `900 14px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const e of [...state.erasers, ...state.extras]) {
      if (!e.alive) continue;
      const pts = stonePoints(state.desk.curling, e.x, e.y);
      if (!pts) continue;
      const p = this.worldToScreen(e.x, e.y);
      const k = eraserExtent(e.def) * e.size * z * 0.72;
      const bx = p.x + k;
      const by = p.y - k;
      ctx.beginPath();
      ctx.arc(bx, by, 11, 0, Math.PI * 2);
      ctx.fillStyle = state.players[e.playerIndex].color;
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.fillText(String(pts), bx, by + 1);
    }
    ctx.restore();
  }

  _drawPieceRing(ctx, e, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(e.x, e.y, eraserExtent(e.def) * e.size + 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  _drawAnchorShadow(ctx, e) {
    ctx.save();
    ctx.strokeStyle = 'rgba(60,60,70,0.7)';
    ctx.lineWidth = 4;
    ctx.setLineDash([3, 5]);
    ctx.beginPath();
    ctx.arc(e.x, e.y, eraserExtent(e.def) * e.size + 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  _drawHoldRing(ctx, e, now) {
    ctx.save();
    ctx.strokeStyle = `rgba(80,180,255,${0.5 + 0.3 * Math.sin(now / 180)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(e.x, e.y, eraserExtent(e.def) * e.size + 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  _strengthColor(s) {
    return `hsl(${120 - 120 * s}, 80%, 46%)`;
  }

  // 矢印。回転がかかると曲がった矢印になる
  _drawAimArrow(ctx, state, aim) {
    const e = state.erasers[aim.playerIndex];
    const len = Math.hypot(aim.dirX, aim.dirY);
    if (!e || !e.alive || len < 1e-6 || aim.strength <= 0) return;
    // ハゴイタンの 墨で ×：ねらいの線が 見えない（強さの ゲージだけ）
    if (e.effects?.inked) {
      ctx.save();
      ctx.fillStyle = 'rgba(20,20,20,0.8)';
      ctx.font = `800 16px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(T('墨で 見えない！'), e.x, e.y - eraserExtent(e.def) * e.size - 14);
      ctx.restore();
      return;
    }

    if (e.def.trait?.id === 'boccia') aim = { ...aim, strength: e.def.trait.fixed ?? 0.72, spin: 0 }; // ボッチャ：いつも 同じ 強さ
    const start = eraserExtent(e.def) * e.size + 10;
    const L = 30 + aim.strength * 220;
    const spin = aim.spin || 0;
    const p0 = { x: start, y: 0 };
    const p1 = { x: start + L * 0.6, y: 0 };
    // 曲がり：回転（＝指を 置いた 場所）で 曲がる。見やすいように 表示だけ 少し 大きめ（物理は かえない）
    const p2 = { x: start + L, y: spin * L * 0.5 };
    const ta = Math.atan2(p2.y - p1.y, p2.x - p1.x);
    const head = 24;
    const end = { x: p2.x - Math.cos(ta) * head * 0.7, y: p2.y - Math.sin(ta) * head * 0.7 };
    const color = this._strengthColor(aim.strength);
    const max = aim.strength >= 0.999; // いちばん 強い
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 90);
    // かかる 回転の 向きと 強さ（回らない 消しゴムには 出さない）
    if (Math.abs(spin) > 0.01 && !['hajiki', 'boccia', 'tube', 'knight', 'boomerang'].includes(e.def.trait?.id)) this._drawAimSpin(ctx, e, spin);

    ctx.save();
    ctx.translate(e.x, e.y);
    const wobble = state.glare ? Math.sin(performance.now() / 70) * state.glare * 0.9 : 0; // キラリンで まぶしい
    ctx.rotate(Math.atan2(aim.dirY, aim.dirX) + wobble);
    ctx.globalAlpha = 0.92;
    ctx.lineCap = 'round';
    // 強さの 色：根もとは みどり → 先は いまの 強さの 色（弱い みどり → 黄 → 赤）。MAX は 金の ふちで 光る
    const grad = ctx.createLinearGradient(p0.x, p0.y, p2.x, p2.y);
    for (let k = 0; k <= 4; k++) grad.addColorStop(k / 4, this._strengthColor((aim.strength * k) / 4)); // 色を まぜると にごるので、とちゅうの 色も 入れる
    const rim = max ? '#ffd54f' : 'white';
    if (max) {
      ctx.shadowColor = 'rgba(255, 90, 0, 0.95)';
      ctx.shadowBlur = 12 + 12 * pulse;
    }
    for (const [lw, col] of [[max ? 22 + 3 * pulse : 18, rim], [11, grad]]) {
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.quadraticCurveTo(p1.x, p1.y, end.x, end.y);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
    // ハジキング：当たる 相手と、その相手が 飛ぶ 向きまで 見える
    if (e.def.trait?.id === 'hajiki') this._drawHajikiGuide(ctx, state, e, aim);
    // ナイトン（L字）・ブーメ（弧）：進む 道を 点線で
    if (e.def.trait?.id === 'knight' || e.def.trait?.id === 'boomerang') this._drawCurvedGuide(ctx, e, aim);
    // チクワ：のぞき穴で、ねらいの線が 長く見える（点線）
    if (e.def.trait?.id === 'scope') {
      const G = e.def.trait.guide ?? 260;
      ctx.save();
      ctx.setLineDash([10, 10]);
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath();
      ctx.moveTo(p2.x, p2.y);
      ctx.lineTo(p2.x + Math.cos(ta) * G, p2.y + Math.sin(ta) * G);
      ctx.stroke();
      ctx.restore();
    }
    ctx.translate(p2.x, p2.y);
    ctx.rotate(ta);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-head, -16);
    ctx.lineTo(-head, 16);
    ctx.closePath();
    if (max) {
      ctx.shadowColor = 'rgba(255, 90, 0, 0.95)';
      ctx.shadowBlur = 12 + 12 * pulse;
    }
    ctx.fillStyle = color;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = max ? 4 : 3;
    ctx.strokeStyle = rim;
    ctx.stroke();
    ctx.restore();
  }

  /** ナイトン・ブーメ：曲がる 道（いまの 回転した 座標で かく。つかむ 場所で 向きが かわる） */
  _drawCurvedGuide(ctx, e, aim) {
    const t = e.def.trait;
    const side = (aim.spin || 0) < 0 ? -1 : 1;
    const me = eraserExtent(e.def) * e.size;
    ctx.save();
    ctx.setLineDash([7, 7]);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    let end;
    let dir;
    if (t.id === 'knight') {
      const leg = t.leg ?? 110;
      const b = 60 + 140 * aim.strength;
      ctx.moveTo(me + 4, 0);
      ctx.lineTo(leg, 0);
      ctx.lineTo(leg, side * b);
      end = { x: leg, y: side * b };
      dir = { x: 0, y: side };
    } else {
      const R = 30 + 110 * aim.strength;
      const a0 = -side * Math.PI / 2;
      const span = 5.2;
      ctx.arc(0, side * R, R, a0, a0 + side * span, side < 0);
      const ae = a0 + side * span;
      end = { x: Math.cos(ae) * R, y: side * R + Math.sin(ae) * R };
      dir = { x: -Math.sin(ae) * side, y: Math.cos(ae) * side };
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    const ha = Math.atan2(dir.y, dir.x);
    ctx.beginPath();
    ctx.moveTo(end.x + Math.cos(ha) * 10, end.y + Math.sin(ha) * 10);
    ctx.lineTo(end.x + Math.cos(ha + 2.5) * 10, end.y + Math.sin(ha + 2.5) * 10);
    ctx.lineTo(end.x + Math.cos(ha - 2.5) * 10, end.y + Math.sin(ha - 2.5) * 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /** ハジキング：まっすぐ 進んで 最初に 当たる 相手と、その相手が 飛ぶ向き（いまの 回転した 座標で かく） */
  _drawHajikiGuide(ctx, state, e, aim) {
    const ang = Math.atan2(aim.dirY, aim.dirX);
    const c = Math.cos(-ang);
    const s = Math.sin(-ang);
    const me = eraserExtent(e.def) * e.size;
    let best = null;
    for (const o of [...state.erasers, ...state.extras]) {
      if (!o.alive || o === e || o.playerIndex === e.playerIndex) continue;
      if (o.trait?.clear && o.trait.clearAlpha === 0) continue; // 見えない 相手は わからない
      if (o.effects?.invisible) continue;
      const dx = o.x - e.x;
      const dy = o.y - e.y;
      const lx = dx * c - dy * s;
      const ly = dx * s + dy * c;
      const R = me + eraserExtent(o.def) * o.size;
      if (lx <= 0 || Math.abs(ly) >= R) continue;
      const hit = lx - Math.sqrt(R * R - ly * ly);
      if (hit < 0) continue;
      if (!best || hit < best.hit) best = { hit, lx, ly };
    }
    const L = best ? best.hit : 330;
    ctx.save();
    ctx.setLineDash([6, 8]);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,150,170,0.9)';
    ctx.beginPath();
    ctx.moveTo(me + 6, 0);
    ctx.lineTo(L, 0);
    ctx.stroke();
    ctx.setLineDash([]);
    if (best) {
      // 当たる ときの 自分の 場所（うすい 丸）
      ctx.beginPath();
      ctx.arc(best.hit, 0, me, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(0,150,170,0.7)';
      ctx.lineWidth = 2;
      ctx.stroke();
      // 相手が 飛ぶ 向き
      const vx = best.lx - best.hit;
      const vy = best.ly;
      const vl = Math.hypot(vx, vy) || 1;
      const ex = best.lx + (vx / vl) * 110;
      const ey = best.ly + (vy / vl) * 110;
      ctx.strokeStyle = 'rgba(255,87,34,0.95)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(best.lx, best.ly);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      const ha = Math.atan2(vy, vx);
      ctx.fillStyle = 'rgba(255,87,34,0.95)';
      ctx.beginPath();
      ctx.moveTo(ex + Math.cos(ha) * 10, ey + Math.sin(ha) * 10);
      ctx.lineTo(ex + Math.cos(ha + 2.5) * 10, ey + Math.sin(ha + 2.5) * 10);
      ctx.lineTo(ex + Math.cos(ha - 2.5) * 10, ey + Math.sin(ha - 2.5) * 10);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  _drawPlacement(ctx, pl, state, now) {
    const okColor = pl.ok ? 'rgba(40,190,90,0.9)' : 'rgba(230,50,50,0.9)';
    const blink = 0.6 + 0.2 * Math.sin(now / 150); // ゆっくり 明るく なったり うすく なったり
    const ghosts = this.poses && this._ghosts;
    const ghost = (job, alpha) => {
      this.layer.stamp(ctx, job.shade, alpha);
      this.layer.stamp(ctx, job.body, alpha);
    };
    ctx.save();
    ctx.globalAlpha = blink;
    if (pl.kind === 'eraser') {
      (pl.chosen || []).forEach((c, i) => {
        if (ghosts) ghost(ghosts.chosen[i], 0.85);
        else drawEraser(ctx, c.def, c.x, c.y, c.angle || 0, { scale: c.size || 1, shadow: false, alpha: 0.85 });
      });
      if (pl.chosenOnly) {
        ctx.restore();
        return;
      }
      if (ghosts) ghost(ghosts.main, 1);
      else drawEraser(ctx, pl.def, pl.x, pl.y, pl.angle || 0, { scale: pl.size || 1, shadow: false });
      ctx.globalAlpha = 1;
      ctx.strokeStyle = okColor;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(pl.x, pl.y, eraserExtent(pl.def) * (pl.size || 1) + 8, 0, Math.PI * 2);
      ctx.stroke();
    } else if (pl.kind === 'pencil') {
      if (ghosts) ghost(ghosts.main, 1);
      else this._drawPencil(ctx, pl.x, pl.y, pl.angle || 0, pl.params.length, pl.params.width, 1, pl.params.look);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = okColor;
      ctx.lineWidth = 3;
      ctx.save();
      ctx.translate(pl.x, pl.y);
      ctx.rotate(pl.angle || 0);
      ctx.strokeRect(-pl.params.length / 2 - 4, -pl.params.width / 2 - 4, pl.params.length + 8, pl.params.width + 8);
      ctx.restore();
    } else if (pl.kind === 'circle') {
      this._drawWax(ctx, { x: pl.x, y: pl.y, r: pl.params.radius }, now);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = okColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(pl.x, pl.y, pl.params.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // のびるうで：びよーんと のびて（はじめの 3割）、少し とまって、ちぢむ
  // 大回転の あいだ、ボスの 絵を ぐるぐる 回す（ほんとうの 向きは かわらない）
  _bossTurn(now) {
    const fx = this.effects.find((f) => f.type === 'gale' && !f.small);
    if (!fx) return 0;
    const t = Math.min(1, Math.max(0, (now - fx.start) / fx.dur));
    return fx.dir * Math.PI * 4 * (1 - (1 - t) ** 2.4);
  }

  // 大回転：うずまきの 風
  _drawGale(ctx, fx, t) {
    ctx.save();
    ctx.translate(fx.x, fx.y);
    ctx.scale(1, fx.dir);
    ctx.rotate(t * 7);
    ctx.lineCap = 'round';
    for (const [w, c] of [[15, 'rgba(31,111,181,0.35)'], [7, 'rgba(255,255,255,0.95)']]) {
      ctx.lineWidth = w;
      ctx.strokeStyle = c;
      for (let k = 0; k < 4; k++) {
        ctx.beginPath();
        for (let i = 0; i <= 14; i++) {
          const a = (k / 4) * Math.PI * 2 - (i / 14) * 1.5;
          const q = fx.r * (0.35 + 0.68 * Math.min(1, t * 1.5)) * (1 - (i / 14) * 0.35);
          if (i) ctx.lineTo(Math.cos(a) * q, Math.sin(a) * q);
          else ctx.moveTo(Math.cos(a) * q, Math.sin(a) * q);
        }
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // ビリビリしんどう：ひろがる 電気の 輪
  _drawZap(ctx, fx, t) {
    ctx.lineJoin = 'round';
    for (const o of [0, 0.14, 0.28]) {
      const k = Math.min(1, Math.max(0, (t - o) / 0.7));
      if (!k || k === 1) continue;
      const q = fx.r1 + (fx.r2 - fx.r1) * k;
      const flick = Math.floor(t * 18) * 0.7 + o * 9;
      for (const [w, c] of [[13, 'rgba(255,196,0,0.5)'], [5, '#fff7c2']]) {
        this._zigzag(ctx, fx.x, fx.y, q, 13, flick);
        ctx.lineWidth = w;
        ctx.strokeStyle = c;
        ctx.stroke();
      }
    }
  }

  // ひとふき：粉まじりの 風が 机を ふきぬける
  _drawBlow(ctx, fx, t) {
    ctx.save();
    ctx.rotate(Math.atan2(fx.uy, fx.ux));
    ctx.lineCap = 'round';
    for (let i = 0; i < 34; i++) {
      const y = ((i * 97) % 34) / 34 * 1500 - 750;
      const l = 90 + ((i * 53) % 130);
      const x = -1100 + ((i * 71) % 420) + t * 2100;
      ctx.beginPath();
      ctx.moveTo(x - l, y);
      ctx.quadraticCurveTo(x - l / 2, y + (i % 2 ? 9 : -9), x, y);
      ctx.lineWidth = 5 + (i % 4) * 3;
      ctx.strokeStyle = ['rgba(255,255,255,0.85)', 'rgba(255,255,255,0.6)', 'rgba(255,214,224,0.75)', 'rgba(255,241,186,0.75)'][i % 4];
      ctx.stroke();
    }
    ctx.restore();
  }

  // 粉けむり：もくもく ふくらんで きえる
  _drawPuff(ctx, fx, t) {
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4 + 0.5;
      const d = fx.r * (0.2 + 0.75 * t) * (i ? 0.55 + ((i * 37) % 45) / 100 : 0);
      ctx.fillStyle = ['rgba(255,255,255,0.75)', 'rgba(255,226,232,0.7)', 'rgba(255,246,206,0.7)'][i % 3];
      ctx.beginPath();
      ctx.arc(fx.x + Math.cos(a) * d, fx.y + Math.sin(a) * d, fx.r * (0.24 + 0.24 * t), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawArms(ctx, fx, t) {
    const ext = t < 0.3 ? 1 - (1 - t / 0.3) ** 3 : t < 0.5 ? 1 : 1 - ((t - 0.5) / 0.5) ** 2;
    const from = fx.from || 0;
    const len = from + (fx.len - from) * ext;
    if (len - from < 6) return;
    const root = fx.half * (0.95 - 0.3 * ext); // のびるほど 細い
    const hand = fx.half * 0.92;
    ctx.lineJoin = 'round';
    for (let k = 0; k < fx.arms; k++) {
      ctx.save();
      ctx.translate(fx.x, fx.y);
      ctx.rotate(fx.a + (k / fx.arms) * Math.PI * 2);
      const mid = (from + len) / 2;
      const neck = root * 0.62;
      const tip = Math.max(from, len - hand);
      const shape = () => {
        ctx.beginPath();
        ctx.moveTo(from * 0.86, -root);
        const w = Math.PI - Math.asin((neck * 0.9) / hand);
        ctx.quadraticCurveTo(mid, -neck, tip + Math.cos(w) * hand, -neck * 0.9);
        ctx.arc(tip, 0, hand, -w, w);
        ctx.quadraticCurveTo(mid, neck, from * 0.86, root);
        ctx.closePath();
      };
      ctx.save();
      ctx.translate(5, 9);
      shape();
      ctx.fillStyle = 'rgba(40,30,20,0.18)';
      ctx.fill();
      ctx.restore();
      shape();
      ctx.fillStyle = '#8fd0b4';
      ctx.fill();
      ctx.strokeStyle = '#2f8f74';
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(from + 8, -neck * 0.45);
      ctx.lineTo(Math.max(from + 9, tip - 8), -neck * 0.4);
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawWorldEffects(ctx, now) {
    for (const fx of this.effects) {
      const t = (now - fx.start) / (fx.dur || 400);
      if (t < 0 || t > 1) continue;
      ctx.save();
      if (fx.type === 'burst') {
        const n = 8;
        const r0 = 6 + t * 14;
        const r1 = r0 + 6 + (fx.power || 5) * 1.2 * (1 - t);
        ctx.strokeStyle = fx.color || '#fff';
        ctx.globalAlpha = 1 - t;
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + fx.x * 0.01;
          ctx.moveTo(fx.x + Math.cos(a) * r0, fx.y + Math.sin(a) * r0);
          ctx.lineTo(fx.x + Math.cos(a) * r1, fx.y + Math.sin(a) * r1);
        }
        ctx.stroke();
      } else if (fx.type === 'ring') {
        ctx.strokeStyle = fx.color || '#fff';
        ctx.globalAlpha = 1 - t;
        ctx.lineWidth = 6 * (1 - t) + 1;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, (fx.r || 20) + t * (fx.grow || 60), 0, Math.PI * 2);
        ctx.stroke();
      } else if (fx.type === 'arms') {
        this._drawArms(ctx, fx, t);
      } else if (fx.type === 'gale') {
        this._drawGale(ctx, fx, t);
      } else if (fx.type === 'zap') {
        this._drawZap(ctx, fx, t);
      } else if (fx.type === 'blow') {
        this._drawBlow(ctx, fx, t);
      } else if (fx.type === 'puff') {
        this._drawPuff(ctx, fx, t);
      } else if (fx.type === 'glob') {
        // 飛んでいく ねばねばの 玉（まん中あたりで いちばん 高い）
        const x = fx.x + (fx.tx - fx.x) * t;
        const y = fx.y + (fx.ty - fx.y) * t;
        const up = Math.sin(t * Math.PI);
        const r = fx.r * (0.32 + 0.16 * up);
        ctx.fillStyle = 'rgba(40,30,20,0.18)';
        ctx.beginPath();
        ctx.arc(x + 10 * up, y + 26 * up, r * 0.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = fx.fill || '#8fd0b4';
        ctx.strokeStyle = fx.edge || '#2f8f74';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.beginPath();
        ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.22, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // 文字や絵文字の演出は、画面がまわっていてもまっすぐ見えるように画面の座標で描く
  _drawScreenEffects(ctx, now) {
    this.effects = this.effects.filter((fx) => now - fx.start < (fx.dur || 400));
    for (const fx of this.effects) {
      if (fx.type !== 'text') continue;
      const t = (now - fx.start) / (fx.dur || 1200);
      const p = this.worldToScreen(fx.x, fx.y);
      ctx.save();
      ctx.globalAlpha = t < 0.8 ? 1 : (1 - t) / 0.2;
      const pop = t < 0.15 ? 0.5 + (t / 0.15) * 0.7 : 1.2 - Math.min(0.2, (t - 0.15) * 0.5);
      let fs = (fx.size || 34) * pop;
      ctx.font = `800 ${fs}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const y = p.y - 30 - t * 40;
      // 画面の はしで 切れないように：はばに 入らなければ 小さく、はみ出す ぶんは 内側へ
      const fullW = (s) => (fx.icon ? (fx.text ? s * 1.6 : s * 1.25) : 0) + (fx.text ? (ctx.measureText(fx.text).width * s) / fs : 0);
      const room = this.w - 16;
      if (fullW(fs) > room) {
        fs *= room / fullW(fs);
        ctx.font = `800 ${fs}px ${FONT}`;
      }
      const half = fullW(fs) / 2;
      const cx = Math.min(Math.max(p.x, 8 + half), this.w - 8 - half);
      let x = cx;
      if (fx.icon) {
        // らくがきアイコン（文字が ないときは 大きく 1つ）
        const isz = fx.text ? fs * 1.35 : fs * 1.25;
        const gap = fx.text ? fs * 0.25 : 0;
        const tw = fx.text ? ctx.measureText(fx.text).width : 0;
        const left = cx - (isz + gap + tw) / 2;
        if (fx.text) {
          // 白い まるの 上に のせて、どんな 机でも 見えるように
          ctx.fillStyle = 'rgba(255,255,255,0.85)';
          ctx.beginPath();
          ctx.arc(left + isz / 2, y, isz * 0.55, 0, Math.PI * 2);
          ctx.fill();
        }
        drawIcon(ctx, fx.icon, left + isz / 2, y, isz);
        x = left + isz + gap + tw / 2;
      }
      if (fx.text) {
        if (fx.stroke) {
          ctx.lineWidth = 5;
          ctx.strokeStyle = 'rgba(0,0,0,0.35)';
          ctx.strokeText(fx.text, x, y);
        }
        ctx.fillStyle = fx.color || '#fff';
        ctx.fillText(fx.text, x, y);
      }
      ctx.restore();
    }
  }

  _drawLabels(ctx, state, now) {
    const z = this.zoomScale;
    ctx.font = `800 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (state.desk.curling) this._drawStonePoints(ctx, state);
    for (const e of state.erasers) {
      if (!e.alive || this._hidden(e)) continue;
      if (state.blackout && e.playerIndex !== state.turnIndex) continue;
      if (state.desk.curling && e.playerIndex !== state.turnIndex) continue; // カーリング：名前の 札は 今 弾く 人の 1こだけ（ほかは 色の 輪で 見分ける）
      const player = state.players[e.playerIndex];
      const p = this.worldToScreen(e.x, e.y);
      const isTurn = state.phase === 'aim' && state.turnIndex === e.playerIndex;
      const bob = isTurn ? Math.sin(now / 200) * 3 : 0;
      // ふわっと 浮いている ときは、名前の 札も いっしょに 上がる（札が 消しゴムに かぶらない ように）
      const flying = e.effects.flying ?? e.effects.airborne;
      const fh = flying ? airHeight(e.effects.airT ?? 0.5) : 0;
      // 立体の ときは 上の 面が 上に ずれて いるので、その ぶんも 上げる（札の 先が 消しゴムに かぶらない ように）
      const q = this.poses?.get(e);
      const rise = q?.job ? this.worldToScreen(e.x + q.job.top.x, e.y + q.job.top.y).y - p.y : (e.effects.floaty ? -52 : -26) * fh;
      const y = p.y - eraserExtent(e.def) * e.size * z * (1 + (e.effects.floaty ? 0.85 : 0.7) * fh) - 18 + bob + rise;
      // しるし（アイコン と 短い 文字）
      const marks = [];
      if (state.raid?.danger.includes(e.playerIndex)) marks.push(['warn']); // ボスの 次の 技が とどく
      if (e.effects.big) marks.push(['big']);
      if (e.effects.mini) marks.push(['mini']);
      if (e.effects.grip) marks.push(['grip']);
      if (e.effects.confused) marks.push(['berry', T('混乱')]);
      if (e.effects.clear && !e.trait.camo) marks.push(['ghost']);
      if (e.trait.dice) marks.push(['dice', String(e.trait.dice)]);
      if (e.trait.charging) marks.push(['skip', T('ためる')]);
      if (e.effects.invisible) marks.push(['invisible']);
      if (e.effects.shield) marks.push(['pencase']);
      if (e.effects.extraLife) marks.push(['extralife']);
      if (e.effects.reversed) marks.push(['reverse', T('逆さま')]);
      if (e.effects.power) marks.push(['tameuchi']);
      if (e.trait.happy) marks.push(['hanamaru']);
      if (e.effects.anchor) marks.push(['anchor']);
      if (e.effects.hold) marks.push(['hold']);
      const text = player.name;
      const IS = 18; // アイコンの 大きさ
      const nameW = ctx.measureText(text).width;
      const markW = marks.reduce((w, [, t]) => w + 4 + IS + (t ? ctx.measureText(t).width + 1 : 0), 0);
      const tw = nameW + markW + 18;
      const tx = Math.min(Math.max(p.x, tw / 2 + 4), this.w - tw / 2 - 4); // 画面の はしで 切れないように
      ctx.fillStyle = player.color;
      ctx.beginPath();
      roundRectPath(ctx, tx - tw / 2, y - 11, tw, 22, 11);
      ctx.fill();
      // 落書き風：ペンの ふち
      ctx.strokeStyle = '#3a3026';
      ctx.lineWidth = 2;
      ctx.stroke();
      if (isTurn) {
        ctx.beginPath();
        ctx.moveTo(p.x - 6, y + 10);
        ctx.lineTo(p.x + 6, y + 10);
        ctx.lineTo(p.x, y + 17);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = 'white';
      let x = tx - tw / 2 + 9;
      ctx.textAlign = 'left';
      ctx.fillText(text, x, y + 1);
      x += nameW;
      for (const [icon, t] of marks) {
        x += 4;
        // アイコンは 白い まるの 上に（札の 色に まけないように）
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.beginPath();
        ctx.arc(x + IS / 2, y, IS / 2 + 1, 0, Math.PI * 2);
        ctx.fill();
        drawIcon(ctx, icon, x + IS / 2, y, IS);
        x += IS;
        if (t) {
          ctx.fillStyle = 'white';
          ctx.fillText(t, x + 1, y + 1);
          x += ctx.measureText(t).width + 1;
        }
      }
      ctx.textAlign = 'center';
    }
  }

  // 大きい机でズームしているとき：右上に机ぜんたいの小さな地図
  _drawMinimap(ctx, state) {
    const { rot } = this.view;
    const ds = deskSize(state.desk);
    const sw = this.view.swap ? ds.h : ds.w; // 画面の向きでの机の大きさ
    const sh = this.view.swap ? ds.w : ds.h;
    const maxSide = Math.min(130, this.w * 0.3);
    const ms = maxSide / Math.max(sw, sh);
    const mw = sw * ms;
    const mh = sh * ms;
    const x0 = this.w - mw - 12;
    const y0 = 12;

    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath();
    roundRectPath(ctx, x0 - 6, y0 - 6, mw + 12, mh + 12, 10);
    ctx.fill();
    ctx.translate(x0 + mw / 2, y0 + mh / 2);
    ctx.rotate(rot);
    ctx.scale(ms, ms);
    // 机
    ctx.fillStyle = state.desk.look.top;
    this._deskPath(ctx, state.desk.shape);
    ctx.fill();
    if (state.pendingShrink) {
      ctx.beginPath();
      this._addDeskPath(ctx, state.desk.shape);
      this._addDeskPath(ctx, state.pendingShrink);
      ctx.fillStyle = 'rgba(230,40,40,0.5)';
      ctx.fill('evenodd');
    }
    // 消しゴム
    for (const e of [...state.erasers, ...state.extras]) {
      if (!e.alive || this._hidden(e)) continue;
      ctx.fillStyle = state.players[e.playerIndex].color;
      ctx.beginPath();
      ctx.arc(e.x, e.y, Math.max(22, eraserExtent(e.def) * e.size), 0, Math.PI * 2);
      ctx.fill();
    }
    // いま見えているところ
    const z = this.zoomScale;
    const hx = (this.view.swap ? this.h : this.w) / (2 * z);
    const hy = (this.view.swap ? this.w : this.h) / (2 * z);
    ctx.strokeStyle = 'rgba(40,40,60,0.8)';
    ctx.lineWidth = 2 / ms;
    ctx.strokeRect(this.cam.x - hx, this.cam.y - hy, hx * 2, hy * 2);
    ctx.restore();
  }

  _drawGauge(ctx, aim, state) {
    if (aim.strength <= 0) return;
    const bw = Math.min(260, this.w * 0.6, this.w - 160); // 右に 大きい ％が 入る はばを のこす
    const bh = 16;
    const x = (this.w - bw) / 2;
    const y = this.h - 30 - (this.safeBottom || 0);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    roundRectPath(ctx, x - 3, y - 3, bw + 6, bh + 6, 11);
    ctx.fill();
    ctx.fillStyle = this._strengthColor(aim.strength);
    ctx.beginPath();
    roundRectPath(ctx, x, y, Math.max(bh, bw * aim.strength), bh, 8);
    ctx.fill();
    ctx.font = `800 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = 'white';
    let label = aim.strength >= 1 ? T('強さ MAX！') : T('強さ');
    // ハンドスピナー：止まっているときは、横から 引けているか 見せる（回転の かわりに）
    const pe = state?.erasers?.[aim.playerIndex];
    if (pe?.trait?.id === 'spinner' && pe.trait.spinLeft === 0) {
      label += Math.abs(aim.spin || 0) >= (pe.def.trait.respinMin ?? 0.35) ? T('　回し直し！') : T('　横から 引いて');
    } else if (Math.abs(aim.spin || 0) > 0.01) label += T('　回転 ') + (aim.spin > 0 ? '↻' : '↺');
    ctx.fillText(label, this.w / 2, y - 6);
    // 強さの ％（バーの 右に 大きく・強さの 色で）。強すぎて 自分が 落ちるのに 気づける ように（2026-12-05 感想①）
    // カード・能力で ふつうより 強い ときは 100％を こえて 金色
    const pct = Math.round((aim.power ?? aim.strength) * 100);
    const over = pct > 100;
    ctx.font = `900 ${over ? 24 : 22}px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.strokeText(`${pct}%`, x + bw + 9, y + bh / 2);
    ctx.fillStyle = over ? '#ffd54f' : `hsl(${120 - 120 * Math.min(1, aim.strength)}, 90%, 62%)`;
    ctx.fillText(`${pct}%`, x + bw + 9, y + bh / 2);
  }
}
