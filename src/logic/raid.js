// レイド（みんな 対 ボス1体）の ルール。Game.js から 呼ばれる。描画の ことは 知らない。
// ふつうの 対戦では game.raid は null。
//
// ボスは players の いちばん 最後。erasers[boss] が ボスの 体。
import Matter from 'matter-js';
import { PHYSICS } from '../config/physics.js';
import { RAID, BOSSES, findBoss } from '../config/raid.js';
import { clampInside, deskSize, distanceToEdge, edgeClearance } from './geometry.js';

const { Body, Query } = Matter;
const lerp = (a, b, t) => a + (b - a) * t;

/** 速さ v で すべりだした ときに 進む きょり */
function slideDist(v, fa, decel) {
  let d = 0;
  while (v > 0.01) {
    v = Math.max(0, v - decel) * (1 - fa);
    d += v;
  }
  return d;
}
/** dist だけ すべって 止まる ための 速さ */
function speedFor(dist, fa, decel) {
  let lo = 0;
  let hi = 80;
  for (let i = 0; i < 26; i++) {
    const m = (lo + hi) / 2;
    if (slideDist(m, fa, decel) >= dist) hi = m;
    else lo = m;
  }
  return hi;
}

/** body が ボスの ほうへ 近づく 速さ（当たった 面に まっすぐな 分だけ。はなれる ときは マイナス） */
function towardBoss(body, boss, normal) {
  const dx = boss.position.x - body.position.x;
  const dy = boss.position.y - body.position.y;
  const l = Math.hypot(dx, dy) || 1;
  let n = normal || { x: dx / l, y: dy / l };
  if (n.x * dx + n.y * dy < 0) n = { x: -n.x, y: -n.y };
  return (body.velocity.x - boss.velocity.x) * n.x + (body.velocity.y - boss.velocity.y) * n.y;
}

export class Raid {
  constructor(game) {
    this.game = game;
    this.boss = game.players.length - 1; // ボスの 番号
    this.humans = this.boss; // 人（と CPU の 仲間）の 数
    this.def = findBoss(game.players[this.boss].eraser?.id) || BOSSES[0]; // どの ボスか（数字と 技）
    this.max = this.def.hp[this.humans] ?? this.def.hp[4];
    this.hp = this.max;
    this.lap = 1; // 何周目か（ボスが 動いたら 次の 周）
    this.next = null; // 予告中の 技 { type, x, y }（体当たりは 向き）
    this.last = null; // 1つ前の 技
    this.down = game.players.map(() => 0); // 落ちた人が あと何回 休むか
    this.retries = this.humans === 1 ? RAID.soloRetries : 0;
    this.damage = game.players.map(() => 0); // けずった 量（だれの 番に けずれたか）
    this.falls = game.players.map(() => 0);
    this._pending = 0; // このコマで けずれる 量（物理の あとで 体に 反映する）
    this._pendingAt = null;
    this._hitAt = new Map(); // 同じ 消しゴムが つづけて 当たった ときの まびき
    this._trailAt = null; // ダッシュで さいごに ねばねばを おとした 場所
    this._touchAt = new Map(); // さいごに ボスに ふれた 番（そっと ふれた 分は 1番に 1回だけ）
  }

  /** 体が できた あと：ボスを 大きくして、はじめの 予告を 決める */
  setup() {
    this.body();
    this.next = this._pick([this.def.first]);
  }

  /** ぜんぶ けずれたら 1、元気なら 0 */
  get worn() {
    return 1 - this.hp / this.max;
  }
  isBoss(i) {
    return i === this.boss;
  }
  sameTeam(a, b) {
    return this.isBoss(a) === this.isBoss(b);
  }
  get bossPiece() {
    return this.game.erasers[this.boss];
  }

  // ---- 席 ----
  seat(i) {
    if (this.isBoss(i)) return { x: 0, y: 0, a: -Math.PI / 2 };
    const S = RAID.seat;
    const { w, h } = deskSize(this.game.desk);
    const a = ((S.angles[this.humans]?.[i] ?? 90) * Math.PI) / 180;
    return { x: Math.cos(a) * w * S.w, y: Math.sin(a) * h * S.h, a };
  }

  // ---- けずれる ----
  /** ボスの 大きさと 重さ（Game._traitSize から） */
  sizeOf() {
    const t = this.worn;
    // 大きさは まっすぐ、重さは はじめに ぐっと へる（けずるほど 動くのが すぐ わかる）
    const { size, mass } = this.def;
    return { sizeScale: lerp(size.full, size.worn, t), massScale: mass.full * Math.pow(mass.worn / mass.full, t) };
  }
  body() {
    this.game._refreshSize(this.bossPiece);
  }

  /** ぶつかった（Game._onCollision から）。人の番に、だれかの 消しゴムが ボスに 当たったら けずれる。normal … 当たった 面の 向き */
  onHit(pa, pb, power, just, x, y, normal) {
    const g = this.game;
    if (!pa || !pb || (g.phase !== 'moving' && g.phase !== 'settling') || this.isBoss(g.turnIndex)) return;
    const boss = this.isBoss(pa.playerIndex) ? pa : this.isBoss(pb.playerIndex) ? pb : null;
    const o = boss === pa ? pb : pa;
    if (!boss || !boss.alive || this.isBoss(o.playerIndex)) return;
    const W = RAID.wear;
    if (this.hp <= 0) return;
    if (power < W.minPower) {
      if (this._touchAt.get(o.pid) === g.turnCount || towardBoss(o.body, boss.body, normal) <= 0) return; // こすれ・はなれる ところは 数えない
    } else {
      if (g.time - (this._hitAt.get(o.pid) ?? -1e9) < W.sameHitMs) return;
      this._hitAt.set(o.pid, g.time);
    }
    this._touchAt.set(o.pid, g.turnCount);
    const heavy = o.body.isStatic ? 1 : Math.sqrt(o.body.mass / 4.6); // 重い 消しゴムほど よく けずれる
    this._pending += Math.min(W.maxPerHit, Math.max(W.touch, power * heavy * (just ? W.justMul : 1)));
    this._pendingAt = { x, y, just };
  }

  /** 弾いた しゅんかん（Game.flick から）。はじめから ボスに くっついて いると「ぶつかった」が 起きないので、押す 向きの 強さで 数える */
  onFlick(e) {
    const boss = this.bossPiece;
    if (!boss?.alive || e === boss || e.airborne || !e.body.collisionFilter.mask) return;
    const c = Query.collides(e.body, [boss.body])[0];
    if (!c) return;
    const push = towardBoss(e.body, boss.body, c.normal);
    const at = c.supports?.[0] || e.body.position;
    if (push > 0) this.onHit(e, boss, push, false, at.x, at.y, c.normal);
  }

  /** 物理の 1コマの あと：けずれた 分を 体に 反映・押されすぎを おさえる */
  afterStep(dt = 0) {
    this._applySlide(dt);
    this._holdEdge();
    // 机ゆらし・ばくはつの とちゅうは ふんばる（とばした 消しゴムに 押されて 自分が 落ちない ように）
    if (this.isBoss(this.game.turnIndex) && this.last !== 'charge' && this.game.phase === 'moving' && this.bossPiece.alive) {
      Body.setVelocity(this.bossPiece.body, { x: 0, y: 0 });
      Body.setAngularVelocity(this.bossPiece.body, 0);
    }
    this._layTrail();
    const g = this.game;
    const b = this.bossPiece;
    if (!b.alive) return;
    if (this._pending > 0) {
      const amount = Math.min(this.hp, this._pending);
      const before = this.hp;
      this._pending = 0;
      this.hp = Math.max(0, this.hp - amount);
      if (this.hp < 0.5) this.hp = 0;
      this.damage[g.turnIndex] += amount;
      this.body();
      g._emit('wear', { ...this._pendingAt, amount, hp: this.hp, max: this.max, broken: before > 0 && this.hp === 0, playerIndex: g.turnIndex });
    }
    if (!this.isBoss(g.turnIndex) && this.hp > 0 && !b.body.isStatic) {
      const cap = lerp(this.def.pushCap.full, this.def.pushCap.worn, this.worn * this.worn);
      const s = b.body.speed;
      if (s > cap) Body.setVelocity(b.body, { x: (b.body.velocity.x / s) * cap, y: (b.body.velocity.y / s) * cap });
    }
  }

  /** 元気な うちは、自分の 番に 机から 出ない（ふちの 手前で ふんばる）。けずりきった あとは ふつうに 落ちる */
  _holdEdge() {
    const g = this.game;
    const b = this.bossPiece;
    if (!b?.alive || this.hp <= 0 || !this.isBoss(g.turnIndex) || this._slide || b.body.isStatic) return;
    const { x, y } = b.body.position;
    const v = b.body.velocity;
    const s = Math.hypot(v.x, v.y);
    if (s < 0.01 || distanceToEdge(g.desk, x, y, v.x / s, v.y / s) > RAID.edgeHold + s) return;
    Body.setVelocity(b.body, { x: 0, y: 0 });
    Body.setAngularVelocity(b.body, 0);
  }

  // ---- 落ちる・もどる・勝ち負け ----
  onFall(i) {
    if (this.isBoss(i)) return;
    this.falls[i]++;
    this.down[i] = this.humans === 1 ? 0 : RAID.restTurns;
  }

  /** 2〜4人で 1人 1機の とき、落ちた 人は もう もどれない */
  get noRevive() {
    return this.humans > 1 && !RAID.teamRevive;
  }

  aliveHumans() {
    return this.game.erasers.filter((e) => e.alive && !this.isBoss(e.playerIndex));
  }

  /** 決着が ついたら { win }、まだなら null */
  verdict() {
    if (!this.bossPiece.alive) return { win: true }; // 同時に 落ちても ボスが 落ちたら 勝ち
    if (this.aliveHumans().length) return null;
    if (this.retries > 0) return null; // ひとりの とき：あと 何回か もどれる
    return { win: false };
  }

  /** 番が 回ってきた i が 落ちている とき。'rest' … 休み／'back' … もどってきた／'out' … もう もどれない（1人 1機） */
  comeBack(i) {
    const g = this.game;
    if (this.noRevive) return 'out';
    if (this.down[i] > 0) {
      this.down[i]--;
      return 'rest';
    }
    if (this.humans === 1) this.retries = Math.max(0, this.retries - 1);
    const old = g.erasers[i];
    const s = this.seat(i);
    const e = g._makePiece(g.players[i].eraser, i, s.x, s.y, s.a + Math.PI / 2);
    g.erasers[i] = e;
    // 自分の 席の 近く（あいていなければ ボスから 遠い 席）
    const seats = Array.from({ length: this.humans }, (_, k) => this.seat(k));
    const far = (q) => Math.hypot(q.x - this.bossPiece.body.position.x, q.y - this.bossPiece.body.position.y);
    const need = g.pieceExtent(this.bossPiece) + g.pieceExtent(e) + 60;
    const base = far(s) >= need ? s : [...seats, { x: -s.x, y: -s.y }].sort((a, b) => far(b) - far(a))[0];
    const spot = g._freeSpotNear(base.x, base.y, e) || g._randomFreeSpot(e) || base;
    Body.setPosition(e.body, spot);
    g.fallOrder = g.fallOrder.filter((k) => k !== i);
    g._emit('cardFx', { type: 'revive', playerIndex: i, x: spot.x, y: spot.y, fx: old.fall?.x ?? spot.x, fy: old.fall?.y ?? spot.y });
    return 'back';
  }

  // ---- ボスの 技 ----
  /** 次の 技を 決める（only を わたすと その中から） */
  _pick(only = null) {
    const moves = this.def.moves;
    let list = Object.keys(moves).filter((k) => !only || only.includes(k));
    if (!only && this.last && this.last !== 'charge') list = list.filter((k) => k !== this.last); // 体当たり 以外は つづけない
    // ふちに 近い ときは、かならず 体当たりで 中へ もどる
    const at = this.bossPiece.body.position;
    if (!only && edgeClearance(this.game.desk, at.x, at.y) < moves.charge.edgeRoom + 10) list = ['charge'];
    let r = Math.random() * list.reduce((s, k) => s + moves[k].weight, 0);
    let type = list[list.length - 1];
    for (const k of list) {
      r -= moves[k].weight;
      if (r < 0) {
        type = k;
        break;
      }
    }
    if (type === 'stretch') return { type, a: this._aimArms() };
    if (type === 'spit' || type === 'powder') return { type, at: this._aimSpots(moves[type]) };
    if (type === 'spin') return { type, dir: Math.random() < 0.5 ? 1 : -1 };
    if (type === 'wipe') return { type, a: this._aimWipe() };
    if (type !== 'charge') return { type };
    // 体当たり：だれか1人の いる ほうへ。向きは ここで 決めて、もう 変えない
    const b = this.bossPiece.body.position;
    const cand = this.aliveHumans().map((e) => e.body.position);
    if (!cand.length) cand.push(this.seat(0));
    let best = null;
    for (const p of cand) {
      const d = Math.hypot(p.x - b.x, p.y - b.y) || 1;
      const u = { x: (p.x - b.x) / d, y: (p.y - b.y) / d };
      const hits = cand.filter((q) => this._inLane(this._lane(u), q.x, q.y, 25)).length;
      const score = hits + Math.random() * 1.2;
      if (!best || score > best.score) best = { ...u, score };
    }
    return { type, x: best.x, y: best.y };
  }

  /** 体当たりの 通り道（ボスの 今の 場所から）{ x, y, ux, uy, len, half } */
  _lane(u) {
    const M = this.def.moves.charge;
    const body = this.bossPiece.body;
    const { x, y } = body.position;
    const edge = distanceToEdge(this.game.desk, x, y, u.x, u.y);
    // ふちの 手前で 止まる。ふちに 近すぎて 走れない ときは 行ける ところまで
    const len = Math.max(0, Math.min(M.maxDist, edge - M.edgeRoom));
    let half = 0;
    let front = 0;
    for (const v of body.vertices) {
      half = Math.max(half, Math.abs((v.x - x) * -u.y + (v.y - y) * u.x));
      front = Math.max(front, (v.x - x) * u.x + (v.y - y) * u.y);
    }
    return { x, y, ux: u.x, uy: u.y, len, half, front };
  }
  _inLane(l, px, py, ext) {
    const dx = px - l.x;
    const dy = py - l.y;
    const along = dx * l.ux + dy * l.uy;
    return along > -ext && along < l.len + l.front + ext && Math.abs(dx * -l.uy + dy * l.ux) < l.half + ext;
  }

  /** のびる うで：いちばん 多くの 人に 当たる 向き（少し ばらつく）。1本めの うでの 角度 */
  _aimArms() {
    const b = this.bossPiece.body.position;
    const cand = this.aliveHumans().map((e) => e.body.position);
    if (!cand.length) cand.push(this.seat(0));
    let best = null;
    for (const p of cand) {
      const a = Math.atan2(p.y - b.y, p.x - b.x);
      const w = this._arms(a);
      const score = cand.filter((q) => this._armAt(w, q.x, q.y, 25)).length + Math.random() * 1.2;
      if (!best || score > best.score) best = { a, score };
    }
    return best.a;
  }
  /** うでの 形 { x, y, a, arms, len, half }（ボスの 今の 場所から） */
  _arms(a) {
    const M = this.def.moves.stretch;
    const { x, y } = this.bossPiece.body.position;
    return { x, y, a, arms: M.arms[this.humans] ?? M.arms[4], len: this.game.pieceExtent(this.bossPiece) + M.reach * this.force, half: M.half };
  }
  /** (px, py) に とどいて いる うで { ux, uy, along }。なければ null */
  _armAt(w, px, py, ext) {
    const dx = px - w.x;
    const dy = py - w.y;
    for (let k = 0; k < w.arms; k++) {
      const t = w.a + (k / w.arms) * Math.PI * 2;
      const ux = Math.cos(t);
      const uy = Math.sin(t);
      const along = dx * ux + dy * uy;
      if (along > 0 && along < w.len + ext && Math.abs(dx * -uy + dy * ux) < w.half + ext) return { ux, uy, along };
    }
    return null;
  }

  /** ねばねばとばし・粉まき：みんなの いる ところ ＋ その近くに extra か所 */
  _aimSpots(M) {
    const desk = this.game.desk;
    const on = (p) => edgeClearance(desk, p.x, p.y) > M.r * 0.5;
    const cand = this.aliveHumans().map((e) => ({ x: e.body.position.x, y: e.body.position.y }));
    if (!cand.length) cand.push(this.seat(0));
    const at = cand.filter(on);
    for (let k = 0, guard = 0; k < M.extra && guard < 40; guard++) {
      const c = cand[Math.floor(Math.random() * cand.length)];
      const a = Math.random() * Math.PI * 2;
      const d = M.r * (2 + Math.random() * 1.6);
      const p = { x: c.x + Math.cos(a) * d, y: c.y + Math.sin(a) * d };
      if (!on(p) || at.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < M.r * 1.8)) continue;
      at.push(p);
      k++;
    }
    return at.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
  }

  /** 大回転・しんどうの 形 { x, y, r … }（ボスの 今の 場所から） */
  _spin(dir) {
    const { x, y } = this.bossPiece.body.position;
    return { x, y, r: this.game.pieceExtent(this.bossPiece) + this.def.moves.spin.range * this.force, dir };
  }
  _ring() {
    const M = this.def.moves.ring;
    const { x, y } = this.bossPiece.body.position;
    const r0 = this.game.pieceExtent(this.bossPiece);
    return { x, y, r1: r0 + M.inner, r2: r0 + M.outer * this.force };
  }

  /** ひとふき：いちばん 多くの 人を 落とせる 向き（少し ばらつく） */
  _aimWipe() {
    const cand = this.aliveHumans().map((e) => e.body.position);
    if (!cand.length) cand.push(this.seat(0));
    const off = Math.random() * Math.PI * 2;
    let best = null;
    for (let k = 0; k < 12; k++) {
      const a = off + (k / 12) * Math.PI * 2;
      const w = this._wipe(a);
      const score = cand.filter((p) => this._wipeFalls(w, p.x, p.y)).length + Math.random() * 1.2;
      if (!best || score > best.score) best = { a, score };
    }
    return best.a;
  }
  /** ひとふきの 形 { ux, uy, push, slip, chalk }（chalk … とくに 遠くまで すべる 粉の 場所） */
  _wipe(a) {
    const M = this.def.moves.wipe;
    const chalk = this.game.waxZones.filter((z) => z.kind === 'chalk' && z.by === this.boss).map(({ x, y, r }) => ({ x, y, r }));
    return { ux: Math.cos(a), uy: Math.sin(a), push: M.push * this.force, slip: M.slip, chalk };
  }
  /** ひとふきで (x, y) の ものが すべる 長さ・落ちるか */
  _wipeDist(w, x, y) {
    return w.push * (w.chalk.some((z) => Math.hypot(x - z.x, y - z.y) < z.r) ? w.slip : 1);
  }
  _wipeFalls(w, x, y) {
    return distanceToEdge(this.game.desk, x, y, w.ux, w.uy) < this._wipeDist(w, x, y);
  }

  /** 机に 床（ねばねば・チョークの 粉）を 残す（ボス 自分の ダッシュには きかない＝Game._localFriction） */
  _addFloor(x, y, r) {
    const g = this.game;
    const { kind, scale, max } = this.def.floor;
    if (edgeClearance(g.desk, x, y) < 8) return;
    g.waxZones.push({ x, y, r, scale, owner: this.boss, kind, by: this.boss });
    const mine = g.waxZones.filter((z) => z.kind === kind && z.by === this.boss);
    if (mine.length > max) g.waxZones.splice(g.waxZones.indexOf(mine[0]), 1);
  }
  /** ダッシュの 通った あとに 床を 残す */
  _layTrail() {
    const T = this.def.moves.charge?.trail;
    const b = this.bossPiece;
    if (!T || !this._trailAt || !b.alive || this.last !== 'charge' || !this.isBoss(this.game.turnIndex) || this.game.phase !== 'moving') return;
    const { x, y } = b.body.position;
    if (Math.hypot(x - this._trailAt.x, y - this._trailAt.y) < T.every) return;
    this._addFloor(this._trailAt.x, this._trailAt.y, T.r);
    this._trailAt = { x, y };
  }

  /** 机ゆらし・消しカスばくはつの 強さ（人数で かわる） */
  get force() {
    return this.def.force[this.humans] ?? 1;
  }

  /** ばくはつの とどく 半径（ボスの 体の 大きさ ＋ range） */
  _blastR() {
    return this.game.pieceExtent(this.bossPiece) + this.def.moves.crumbs.range * this.force;
  }

  /** 机ゆらしで (x, y) の ものが 落ちるか */
  _quakeFalls(x, y, push) {
    const d = Math.hypot(x, y);
    if (d < 1) return false;
    return distanceToEdge(this.game.desk, x, y, x / d, y / d) < push;
  }

  /** 予告の 絵の ための 形（描画・CPU が 使う） */
  warning() {
    const n = this.next;
    if (!n || !this.bossPiece.alive) return null;
    const M = this.def.moves[n.type];
    if (n.type === 'charge') return { type: 'charge', ...this._lane(n) };
    if (n.type === 'stretch') return { type: 'stretch', ...this._arms(n.a) };
    if (n.type === 'spit' || n.type === 'powder') return { type: n.type, at: n.at || [], r: M.r };
    if (n.type === 'spin') return { type: 'spin', ...this._spin(n.dir) };
    if (n.type === 'ring') return { type: 'ring', ...this._ring() };
    if (n.type === 'wipe') return { type: 'wipe', ...this._wipe(n.a) };
    if (n.type === 'crumbs') {
      const { x, y } = this.bossPiece.body.position;
      return { type: 'crumbs', x, y, r: this._blastR() };
    }
    return { type: 'quake', push: M.push * this.force };
  }

  /** (x, y) に いると 次の 技に まきこまれるか */
  inDanger(x, y, ext = 25) {
    const w = this.warning();
    if (!w) return false;
    if (w.type === 'charge') return w.len > 40 && this._inLane(w, x, y, ext);
    if (w.type === 'crumbs') return Math.hypot(x - w.x, y - w.y) < w.r;
    if (w.type === 'stretch') return !!this._armAt(w, x, y, ext);
    if (w.type === 'spin') return Math.hypot(x - w.x, y - w.y) < w.r;
    if (w.type === 'ring') return this._inRing(w, x, y);
    if (w.type === 'wipe') return this._wipeFalls(w, x, y);
    if (w.type === 'spit' || w.type === 'powder') return w.at.some((p) => Math.hypot(x - p.x, y - p.y) < w.r + 6);
    return this._quakeFalls(x, y, w.push);
  }

  _inRing(w, x, y) {
    const d = Math.hypot(x - w.x, y - w.y);
    return d > w.r1 && d < w.r2;
  }

  /** いま 技の とどく ところに いる 人の 番号 */
  danger() {
    if (!this.next || !this.bossPiece.alive) return [];
    return this.aliveHumans()
      .filter((e) => this.inDanger(e.body.position.x, e.body.position.y, this.game.pieceExtent(e) * 0.8))
      .map((e) => e.playerIndex);
  }

  /** ボスの 番：予告して いた 技を 出す */
  act() {
    const g = this.game;
    if (g.phase !== 'aim' || !this.isBoss(g.turnIndex) || !this.bossPiece.alive) return false;
    const move = this.next || this._pick();
    const M = this.def.moves[move.type];
    const b = this.bossPiece;
    const at = { ...b.body.position };
    g.turn.flicked = true;
    g.turn.flickAt = g.time;
    const decel = (e) => PHYSICS.kineticDecel * g.desk.frictionScale * (e.grip || 1) * (e.frictionMul || 1) * (e.baseBrake ?? 1);
    const shove = (e, ux, uy, dist) => {
      if (e.body.isStatic || dist <= 0) return;
      const v = speedFor(dist, e.baseFrictionAir, decel(e));
      Body.setVelocity(e.body, { x: ux * v, y: uy * v });
    };
    const targets = g._allPieces().filter((e) => e.alive && !this.isBoss(e.playerIndex));
    for (const e of targets) e.unstuck = move.type === 'stretch'; // うでに とばされた ときは、ねばねばから はがれる
    if (move.type === 'charge') {
      const l = this._lane(move);
      shove(b, move.x, move.y, l.len);
      this._trailAt = { ...at };
    } else if (move.type === 'stretch') {
      const w = this._arms(move.a);
      const r0 = g.pieceExtent(b);
      for (const e of targets) {
        const p = e.body.position;
        const arm = this._armAt(w, p.x, p.y, g.pieceExtent(e) * 0.8);
        if (!arm) continue;
        const near = 1 - Math.min(1, Math.max(0, arm.along - r0) / (w.len - r0)); // 1 … ボスに くっついている
        shove(e, arm.ux, arm.uy, lerp(M.minPush, M.push, near) * this.force);
        Body.setAngularVelocity(e.body, (Math.random() - 0.5) * 0.2);
      }
    } else if (move.type === 'spit' || move.type === 'powder') {
      for (const p of move.at || []) this._addFloor(p.x, p.y, M.r);
    } else if (move.type === 'spin') {
      const w = this._spin(move.dir);
      const r0 = g.pieceExtent(b);
      for (const e of targets) {
        const p = e.body.position;
        const d = Math.hypot(p.x - at.x, p.y - at.y) || 1;
        if (d >= w.r) continue;
        const near = 1 - Math.max(0, d - r0) / (w.r - r0); // 1 … ボスに くっついている
        const ox = (p.x - at.x) / d;
        const oy = (p.y - at.y) / d;
        const out = Math.sqrt(1 - M.side * M.side);
        shove(e, -oy * w.dir * M.side + ox * out, ox * w.dir * M.side + oy * out, lerp(M.minPush, M.push, near) * this.force);
        Body.setAngularVelocity(e.body, w.dir * 0.25);
      }
    } else if (move.type === 'ring') {
      const w = this._ring();
      for (const e of targets) {
        const p = e.body.position;
        if (!this._inRing(w, p.x, p.y)) continue;
        const d = Math.hypot(p.x - at.x, p.y - at.y) || 1;
        shove(e, (p.x - at.x) / d, (p.y - at.y) / d, M.push * this.force);
        Body.setAngularVelocity(e.body, (Math.random() - 0.5) * 0.3);
      }
    } else if (move.type === 'wipe') {
      const w = this._wipe(move.a);
      for (const e of targets) {
        const p = e.body.position;
        shove(e, w.ux, w.uy, this._wipeDist(w, p.x, p.y));
        Body.setAngularVelocity(e.body, (Math.random() - 0.5) * 0.2);
      }
    } else if (move.type === 'quake') {
      for (const e of targets) {
        const p = e.body.position;
        const d = Math.hypot(p.x, p.y) || 1;
        shove(e, p.x / d, p.y / d, M.push * this.force);
        Body.setAngularVelocity(e.body, (Math.random() - 0.5) * 0.2);
      }
    } else {
      const R = this._blastR();
      const r0 = g.pieceExtent(b);
      for (const e of targets) {
        const p = e.body.position;
        const d = Math.hypot(p.x - at.x, p.y - at.y) || 1;
        if (d >= R) continue;
        const near = 1 - Math.max(0, d - r0) / (R - r0); // 1 … ボスに くっついている
        shove(e, (p.x - at.x) / d, (p.y - at.y) / d, lerp(M.minPush, M.push, near) * this.force);
      }
      this._dropCrumbs(at, M);
    }
    const shape = { spin: () => this._spin(move.dir), ring: () => this._ring(), wipe: () => this._wipe(move.a) }[move.type]?.();
    this.last = move.type;
    this.next = null;
    g._startMotion('moving');
    g._emit('bossAct', {
      type: move.type, x: at.x, y: at.y, ux: move.x ?? 0, uy: move.y ?? 0, r: move.type === 'crumbs' ? this._blastR() : 0,
      ...(move.type === 'stretch' ? { ...this._arms(move.a), r: this.bossPiece.body.circleRadius || 0 } : null),
      ...(move.type === 'spit' || move.type === 'powder' ? { at: move.at || [], r: M.r } : null),
      ...shape,
    });
    return true;
  }

  _dropCrumbs(at, M) {
    const g = this.game;
    const b = this.bossPiece;
    const off = Math.random() * Math.PI;
    for (let k = 0; k < M.count; k++) {
      const a = off + (k / M.count) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      // 体の すぐ 外から 出す（ボスや 人に めりこまない）
      const r = g.pieceExtent(b) + 16;
      const x = at.x + c * r;
      const y = at.y + s * r;
      if (edgeClearance(g.desk, x, y) < 12) continue;
      if (g._allPieces().some((e) => e.alive && e !== b && Math.hypot(e.body.position.x - x, e.body.position.y - y) < g.pieceExtent(e) + 14)) continue;
      const v = 5 + Math.random() * 5;
      g._addJunk({ x, y, angle: Math.random() * 3, w: 26 + Math.random() * 12, h: 12 + Math.random() * 5, color: '#cfc6b4', kind: 'crumb', vx: c * v, vy: s * v, av: (Math.random() - 0.5) * 0.3 });
    }
    // ふえすぎたら 古い ものから けす
    const live = g.junk.filter((j) => j.alive && j.kind === 'crumb');
    for (const j of live.slice(0, Math.max(0, live.length - M.maxJunk))) {
      Matter.Composite.remove(g.engine.world, j.body);
      g.junk = g.junk.filter((x) => x !== j);
    }
  }

  /** ボスの 番が おわった：次の 周へ。次の 技を 予告する */
  endBossTurn() {
    this.lap++;
    this.next = this._pick();
    this.game._emit('raidNext', { type: this.next.type });
  }

  /** レイドでは 出さない カード（試合の とちゅうで カードが ふえる とき） */
  get bannedCards() {
    return RAID.bannedCards;
  }

  /** 長引いた ときに 机が けずれはじめる（Game._advance が 使う） */
  get suddenDeath() {
    const { startLap, shrinkPerLap } = RAID.suddenDeath;
    return { startTurn: (startLap - 1) * (this.humans + 1) + 1, shrinkPerTurn: shrinkPerLap / (this.humans + 1) };
  }

  /**
   * 机が けずれた（Game._finishShot から）。足もとが なくなっても ボスは 落ちずに 内がわへ ずれる。ずれる とき true
   * （2026-12-26：前は 勝ちの 半分くらいが「机が けずれて ボスが 勝手に 落ちた」だった。落とすのは いつも 人の 弾き）
   */
  onShrink() {
    const b = this.bossPiece;
    if (!b?.alive) return false;
    const { x, y } = b.body.position;
    const to = clampInside(this.game.desk, x, y, RAID.suddenDeath.bossMargin);
    if (Math.hypot(to.x - x, to.y - y) < 0.01) return false;
    const others = this.game._insidePieces().filter((e) => e !== b); // ずれる ボスに 押されて 落ちない ように
    this._slide = { x, y, to, t: 0, others };
    return true;
  }
  /** 内がわへ ずれて いる とちゅう（この あいだ ボスは 落ちない・次の 番へ 進まない） */
  get sliding() {
    return !!this._slide;
  }
  _applySlide(dt) {
    const s = this._slide;
    if (!s) return;
    s.t = Math.min(1, s.t + dt / RAID.suddenDeath.slideMs);
    const k = s.t * s.t * (3 - 2 * s.t); // ゆっくり 出て ゆっくり 止まる
    const { body } = this.bossPiece;
    Body.setPosition(body, { x: lerp(s.x, s.to.x, k), y: lerp(s.y, s.to.y, k) });
    Body.setVelocity(body, { x: 0, y: 0 });
    Body.setAngularVelocity(body, 0);
    this.game._keepInside(s.others);
    if (s.t >= 1) this._slide = null;
  }

  // ---- オンライン：みんなの 端末で そろえる ----
  /** 番の おわりに 送る 分（Game.exportState から）。max・人数・ボスの 番号は players から きまる */
  export() {
    return {
      hp: this.hp, lap: this.lap, next: this.next ? { ...this.next, ...(this.next.at && { at: this.next.at.map((p) => ({ ...p })) }) } : null, last: this.last, retries: this.retries,
      down: [...this.down], damage: [...this.damage], falls: [...this.falls],
    };
  }
  /** とどいた 分を 入れる（Game.importState から。駒を 作る 前に）。null は 送る とちゅうで 消えるので おぎなう */
  import(st) {
    const list = (a) => this.game.players.map((_, i) => a?.[i] ?? 0);
    this.hp = st?.hp ?? this.max;
    this.lap = st?.lap ?? 1;
    this.next = st?.next ? { ...st.next } : null;
    this.last = st?.last ?? null;
    this.retries = st?.retries ?? 0;
    this.down = list(st?.down);
    this.damage = list(st?.damage);
    this.falls = list(st?.falls);
    this._pending = 0;
    this._pendingAt = null;
    this._slide = null;
    this._hitAt.clear();
    this._touchAt.clear();
  }

  view() {
    return {
      boss: this.boss, hp: this.hp, max: this.max, worn: this.worn, lap: this.lap, next: this.next?.type ?? null,
      warning: this.warning(), danger: this.danger(), down: this.down, retries: this.retries, damage: this.damage, falls: this.falls,
      noRevive: this.noRevive,
    };
  }
}
