// 消しゴムカーリングの ルール。Game.js から 呼ばれる。描画の ことは 知らない。
// ふつうの 対戦では game.curling は null。数字は config/curling.js。
//
// 消しゴムの 持ち方
//   erasers[i] … i 番の 人が いちばん 新しく 出した 消しゴム（弾く 場所で 待って いる・弾いた あと 机に 残って いる）。
//                まだ 出して いない 人・落ちた あとは alive が false（机には ない）
//   extras     … その 前に 弾いて、机に 残って いる 消しゴム（だれのかは playerIndex）
// phase に 'endBreak'（エンドの 点を 見せて いる。nextEnd() で 次の エンドへ）が ふえる
//
// カード（config/curling.js の cards）
//   エンドの はじめに 1人 1枚 配る（deal）。使えるのは その エンドの 間に 1回だけ。使わなかった カードは 次の エンドで 入れかわる
//   効果の しくみは ふつうの 対戦と 同じ（Game.useCard）。切れる ときも 同じ「次の 自分の 番」（_tickCards）
import Matter from 'matter-js';
import { CURLING, stonePoints } from '../config/curling.js';
import { findCard } from '../config/cards.js';

const { Composite } = Matter;

export class Curling {
  constructor(game) {
    this.g = game;
    this.sheet = game.desk.curling;
    this.end = 0; // 今の エンド（0 から）
    this.thrown = 0; // この エンドで 弾き終わった 数
    this.first = 0; // 1エンド目に 最初に 弾く 人
    this.totals = game.players.map(() => 0);
    this.history = []; // エンドごとの 点 [[人数ぶん], …]
  }

  /** 1エンドに 1人が 弾く 数 */
  get per() {
    return CURLING.stones[this.g.players.length] ?? 3;
  }

  /** 1エンドに みんなで 弾く 数 */
  get total() {
    return this.per * this.g.players.length;
  }

  /** この エンドの 弾く 順番（エンドごとに 逆に する） */
  order() {
    const n = this.g.players.length;
    const o = Array.from({ length: n }, (_, k) => (this.first + k) % n);
    return this.end % 2 ? o.reverse() : o;
  }

  /** k 番目（0 から）に 弾く 人 */
  thrower(k = this.thrown) {
    const o = this.order();
    return o[k % o.length];
  }

  /** i 番の 人が この エンドで まだ 弾いて いない 数（弾く 場所で 待って いる ものも 数える） */
  left(i) {
    const o = this.order();
    const done = Math.floor(this.thrown / o.length) + (this.thrown % o.length > o.indexOf(i) ? 1 : 0);
    const flying = this.g.turn.flicked && !this.g.turn.counted && this.g.turnIndex === i ? 1 : 0; // 今 すべって いる
    return Math.max(0, this.per - done - flying);
  }

  /** 弾く 場所（みんな 同じ） */
  seat() {
    const h = this.sheet.hack;
    return { x: h.x, y: h.y, a: Math.PI };
  }

  /** はじめ：みんなの 消しゴムを 机から 下げて、最初の 人の ぶんだけ 置く */
  setup() {
    const g = this.g;
    this.first = g.turnIndex;
    for (const e of g.erasers) this._takeOff(e);
    this._place(g.turnIndex);
    this.deal();
  }

  /** エンドの はじめ：みんなに カードを 1枚ずつ 配る（前の エンドと 同じ カードは 出さない） */
  deal() {
    const g = this.g;
    const ids = (CURLING.cards || []).filter((id) => findCard(id));
    if (!ids.length) return;
    for (const p of g.players) {
      const prev = p.card?.def.id;
      const pool = ids.length > 1 ? ids.filter((id) => id !== prev) : ids;
      p.card = { def: findCard(pool[Math.floor(Math.random() * pool.length)]), used: false };
      p.cardQueue = [];
    }
    g._emit('curlDeal', { end: this.end, cards: g.players.map((p) => p.card.def) });
  }

  /** カーリングの ときだけ 変える カードの 数字（Game.useCard から） */
  cardPrm(id) {
    return CURLING.cardParams?.[id] ?? null;
  }

  /**
   * i 番の 人の 番が 来た：机に 残って いる その人の 消しゴムの カードの 効果を 進める（Game._startTurnFor と 同じ きまり）
   * 滑り止め・筆箱は ここまで／ビッグ・ちびっこは 自分の 番 2回分
   */
  _tickCards(i) {
    const g = this.g;
    for (const e of g._allPieces()) {
      if (!e.alive || e.playerIndex !== i) continue;
      e.grip = 0;
      e.shield = false;
      if (e.sizeLeft > 0 && --e.sizeLeft === 0) g._setCardSize(e, null);
    }
  }

  /** 机から 下げる（落ちる 動きは なし） */
  _takeOff(e) {
    if (!e.alive) return;
    const { x, y } = e.body.position;
    Composite.remove(this.g.engine.world, e.body);
    e.alive = false;
    e.fall = { t: 1e9, x, y, angle: e.body.angle, vx: 0, vy: 0, av: 0 };
  }

  /** i 番の 人の 次の 消しゴムを 弾く 場所に 置く（前に 弾いた ぶんは 机に 残す） */
  _place(i) {
    const g = this.g;
    const old = g.erasers[i];
    if (old.alive) {
      old.isExtra = true;
      g.extras.push(old);
    }
    const s = this.seat();
    g.erasers[i] = g._makePiece(g.players[i].eraser, i, s.x, s.y, s.a + Math.PI / 2);
  }

  /** 机に 残って いる 消しゴム（弾く 場所で 待って いる ものは 入れない） */
  stones() {
    const g = this.g;
    const waiting = g.turn.flicked ? null : g.erasers[g.turnIndex];
    return g._allPieces().filter((e) => e.alive && e !== waiting);
  }

  pointsOf(e) {
    return stonePoints(this.sheet, e.body.position.x, e.body.position.y);
  }

  /** 今 エンドが 終わったら 何点か（人ごと） */
  now() {
    const pts = this.g.players.map(() => 0);
    for (const e of this.stones()) pts[e.playerIndex] += this.pointsOf(e);
    return pts;
  }

  /** 弾いた 消しゴムが 止まった（Game._finishShot から） */
  afterShot() {
    const g = this.g;
    if (!g.turn.flicked || g.turn.counted) return;
    g.turn.counted = true;
    this.thrown++;
    // 線を こえずに 止まった 消しゴムは 外す（弾く 場所の 前を あけて おく）
    for (const e of g._allPieces()) {
      if (!e.alive || e.body.position.x >= this.sheet.hog) continue;
      const { x, y } = e.body.position;
      this._takeOff(e);
      if (e.isExtra) g.extras = g.extras.filter((s) => s !== e);
      g._emit('curlOut', { playerIndex: e.playerIndex, x, y });
    }
    const shot = g.erasers[g.turnIndex];
    const at = shot.alive ? shot.body.position : shot.fall;
    g._emit('curlShot', { playerIndex: g.turnIndex, alive: shot.alive, points: shot.alive ? this.pointsOf(shot) : 0, x: at.x, y: at.y });
  }

  /** 机から 落ちた（Game._checkFalls から。もう alive は false・机からは 外して ある） */
  onFall(e) {
    const g = this.g;
    if (e.isExtra) {
      g.extras = g.extras.filter((s) => s !== e);
      g.debris.push(e);
    }
    g._emit('curlFall', { playerIndex: e.playerIndex, shooter: g.turnIndex, x: e.fall.x, y: e.fall.y });
  }

  /** エンドが 終わったか。終わったら 点を 数える（最後の エンドなら 決着） */
  checkOver() {
    const g = this.g;
    if (g.phase === 'over' || g.phase === 'endBreak') return true;
    if (this.thrown < this.total) return false;
    const stones = this.stones()
      .map((e) => ({ playerIndex: e.playerIndex, x: e.body.position.x, y: e.body.position.y, points: this.pointsOf(e) }))
      .filter((s) => s.points > 0);
    const points = this.now();
    this.history.push(points);
    points.forEach((p, i) => (this.totals[i] += p));
    const last = this.end + 1 >= CURLING.ends;
    const info = { end: this.end, points, totals: [...this.totals], stones, last };
    if (!last) {
      g.phase = 'endBreak';
      g._emit('endOver', info);
      return true;
    }
    g.phase = 'over';
    // 同点の ときは、最後の エンドで まとの 中心に いちばん 近かった 人の 勝ち（near＝中心までの きょり）
    const near = this.totals.map(() => Infinity);
    for (const e of this.stones()) {
      const d = Math.hypot(e.body.position.x - this.sheet.house.x, e.body.position.y - this.sheet.house.y);
      near[e.playerIndex] = Math.min(near[e.playerIndex], d);
    }
    const ranking = [...this.totals.keys()].sort((a, b) => this.totals[b] - this.totals[a] || near[a] - near[b] || a - b);
    const max = this.totals[ranking[0]];
    const top = ranking.filter((i) => this.totals[i] === max);
    // 同点で、だれも 机に 残って いない（きょりも 同じ）ときだけ 引き分け
    const draw = top.length > 1 && near[top[0]] === near[top[1]];
    g.result = {
      winner: draw ? null : ranking[0],
      ranking,
      curling: { totals: [...this.totals], ends: this.history.map((h) => [...h]), tiebreak: top.length > 1 && !draw },
    };
    g._emit('endOver', info);
    g._emit('over', g.result);
    return true;
  }

  /** 次の 人の 番へ（Game._advance の かわり） */
  advance() {
    const g = this.g;
    const next = this.thrower();
    g.turnIndex = next;
    g.turnCount++;
    g.turn = g._newTurn();
    g.phase = 'aim';
    this._tickCards(next);
    this._place(next);
    g._emit('turn', { turnIndex: next, turnCount: g.turnCount });
  }

  /** 次の エンドへ：机の 上を かたづけて、逆の 順番で はじめる */
  nextEnd() {
    const g = this.g;
    if (g.phase !== 'endBreak') return false;
    for (const e of g._allPieces()) this._takeOff(e);
    g.extras = [];
    g.debris = [];
    this.end++;
    this.thrown = 0;
    this.deal(); // 使わなかった カードは ここで 入れかわる
    this.advance();
    return true;
  }

  /** 画面に 出す 情報（getState） */
  view() {
    const counted = this.g.phase === 'endBreak' || this.g.phase === 'over'; // もう 合計に 入れた あと
    return {
      end: this.end,
      ends: CURLING.ends,
      per: this.per,
      left: this.g.players.map((_, i) => this.left(i)),
      totals: [...this.totals],
      now: counted ? this.totals.map(() => 0) : this.now(), // この エンドで 今 入って いる 点（まだ 合計には 入って いない）
      cards: this.g.players.map((p) => (p.card ? { id: p.card.def.id, used: p.card.used } : null)), // この エンドの カード（used＝もう 使った）
    };
  }
}
