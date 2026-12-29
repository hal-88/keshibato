// ゲームのロジック（物理・ターン・カード・とくせい・勝敗）。描画のことは一切知らない。
// 描画側は getState() で今の様子を受け取って絵にするだけ。
//
// phase（いまの状態）
//   aim       … 弾く前（カードもこのときだけ使える）
//   moving    … 弾いて動いている
//   settling  … じしんなどで動いている（止まったら同じ人がそのまま弾く）
//   shrinking … サドンデスで机がけずれて、落ちる消しゴムを待っている
//   over      … 決着
//   endBreak  … カーリングだけ：エンドの 点を 見せて いる（nextEnd() で 次の エンドへ）
//
// 消しゴムのかたまり（piece）
//   this.erasers[i] … i 番目の人の「メイン」の消しゴム
//   this.extras     … パカッターが分かれたときの「かけら」（メインが落ちたら、かけらがメインになる）
//   this.debris     … 落ちていくところ（演出用）
//   this.junk       … 外れたパーツ・カバー（だれのものでもない。机の上にころがっていて、ぶつかれる）

import Matter from 'matter-js';
import { PHYSICS, kickSpeed, unkickSpeed, rollEase, rollBrake } from '../config/physics.js';
import { GAME } from '../config/game.js';
import { drawRandomCard, drawChoiceCards, findCard } from '../config/cards.js';
import { findEraser, REGULAR_ERASERS } from '../config/erasers.js';
import {
  deskSize, isInsideDesk, distanceToEdge, eraserExtent, edgeClearance,
  clampInside, shrinkShape, pointSegDist, outlineOf,
} from './geometry.js';
import { T } from '../i18n.js';
import { Raid } from './raid.js';
import { Curling } from './curling.js';

const { Engine, Bodies, Body, Composite, Events, Query, Detector, Vertices, Bounds } = Matter;
const BASE_DT = 1000 / 60;

/**
 * 体の 形を、絵の 外形に する（world＝机の 上の 座標の 点。画面の 時計回り）。体の 中心（絵の まん中）は 動かさない。
 * Matter は 形の 重心を 体の 中心に 合わせて しまうので、ずらして もどす。回りにくさも 体の 中心の まわりで 計算し直す
 */
function setOutline(body, world) {
  const c = Vertices.centre(world);
  const d = { x: c.x - body.position.x, y: c.y - body.position.y };
  Body.setVertices(body, world);
  Vertices.translate(body.vertices, d);
  Vertices.translate(body.vertices, body.position, -1);
  Body.setInertia(body, Body._inertiaScale * Vertices.inertia(body.vertices, body.mass));
  Vertices.translate(body.vertices, body.position);
  Bounds.update(body.bounds, body.vertices, body.velocity);
}

// 相手のカードのうち、クロケシ（ガード）にきかないもの
const GUARDED_CARDS = ['skip', 'swap', 'fan', 'quake', 'guruguru', 'reverse', 'shrinkbeam', 'tilt', 'shuffle'];

const traitOf = (e) => e.def?.trait || {};
// はね返りの 割合（0〜1）は、ぶつかった 2つの うち「やわらかい ほう」で きまる（やわらかい ほうが 勢いを すいとる）。
//   Matter.js は 動かない もの（置物・鉛筆）の はね返りを 0 に して しまい、2つの「大きい ほう」を 使うので、
//   置物ごとの 数字（desks.js の bounce）が きいて いなかった（2026-12-26）。ここで 決めなおす。
//   plugin.rest が ない 動かない ものは「かたい」（＝相手の 数字が そのまま 出る）
const restOf = (b) => b.plugin?.rest ?? (b.isStatic ? 1 : b.restitution);
// 駒が 入れかわる とき（タマゴンの ふ化・パカッターの 分裂）に 引きつぐ、カードや 相手の とくせいの 効果
const CARRY_KEYS = ['confused', 'hold', 'holdUntil', 'grip', 'gripPending', 'gripScale', 'anchorPending', 'clear',
  'invisLeft', 'shield', 'extraLife', 'reverseNext', 'powerNext', 'curTurnPos', 'prevTurnPos', 'inked', 'wobbly', 'happy'];
// フルーツンの「こんらん」の数値（反対に飛ぶ確率・強さ）
const confuseParams = () => findEraser('fruit')?.trait || {};

export class Game {
  /**
   * @param {object} opts
   * @param {object} opts.desk    desks.js の1項目
   * @param {Array}  opts.players [{ name, type: 'human'|'cpu', eraser, color, card }]
   * @param {boolean} opts.raid  レイド（みんな 対 ボス）。players の いちばん 最後が ボス（raid.js）
   * @param {boolean} opts.curling  カーリング（curling.js）。desk は config/curling.js の 机。とくせいは 使わない・カードは curling.js が 配る
   */
  constructor({ desk, players, firstTurn = 0, raid = false, curling = false }) {
    this.desk = { ...desk, shape: { ...desk.shape } }; // サドンデスで形が変わるのでコピー
    // カーリング：とくせいは なし。カードは エンドごとに curling.js が 配る（わたされた カードは 使わない）。もとの 設定は 変えない
    if (curling) players = players.map((p) => ({ ...p, eraser: { ...p.eraser, trait: null }, card: null }));
    this.players = players.map((p, i) => ({
      ...p,
      index: i,
      card: p.card ? { def: p.card, used: false } : null,
      skipNext: false,
    }));
    this.engine = Engine.create({
      gravity: { x: 0, y: 0, scale: 0 },
      positionIterations: 10,
      velocityIterations: 8,
    });
    this.raid = raid ? new Raid(this) : null;
    this.curling = curling ? new Curling(this) : null;
    this._nextPid = 1; // 消しゴム1つずつの番号（オンラインで同じものを指すため）
    this.erasers = this.players.map((p, i) => {
      const pos = this._startPosition(i, this.players.length);
      return this._makePiece(p.eraser, i, pos.x, pos.y, pos.a + Math.PI / 2); // 広い面を机の中央に向ける
    });
    this.extras = [];
    this.debris = [];
    this.junk = [];
    this._junkQueue = [];
    this._hatchQueue = []; // タマゴン：からが われるのを待っている
    this._nextJid = 1;
    this.pencils = [];
    this.waxZones = [];
    this.tilt = null; // かたむき { x, y, untilTurn }
    this.blackout = null; // ていでん { fromTurn, untilTurn }
    this.blackHole = null; // ブラックホール { x, y, r, R, pull, untilTurn }

    // 風（カゼダコが 毎ターン 流される向き。少しずつ かわる）
    const wa = Math.random() * Math.PI * 2;
    this.wind = { x: Math.cos(wa), y: Math.sin(wa) };
    this.bamboo = null; // バンブー：机に 置いた 竹 { x, y, angle, len, gap, start, until, every }
    this._dominoQueue = []; // ドミノン：これから 倒れる ドミノ
    this.posts = []; // ステージの 動かない じゃまもの（ガス栓など）
    this._setupStage();

    this.turnIndex = Math.max(0, Math.min(this.players.length - 1, firstTurn)); // いま弾く人（さいしょはルーレットで決めた人）
    this.turnCount = 1; // 全体で何ターン目か
    this.turn = this._newTurn();
    this.phase = 'aim';
    this.result = null;
    this.pendingShrink = null; // 点滅で予告中の「けずれたあとの形」
    this.fallOrder = []; // 落ちた順（順位を出すため）
    this.time = 0;

    this._listeners = {};
    this._stillFrames = 0;
    this._movingMs = 0;
    Events.on(this.engine, 'collisionStart', (ev) => this._onCollision(ev));
    this.raid?.setup();
    this.curling?.setup();
  }

  // ---- イベント ----
  on(name, fn) {
    (this._listeners[name] ||= []).push(fn);
  }
  _emit(name, data) {
    (this._listeners[name] || []).forEach((fn) => fn(data));
  }

  // ---- 準備 ----
  _newTurn() {
    return { flicked: false, extraFlicks: 0, curve: null, steer: null, homing: null, powerMul: 1, flickAt: -1 };
  }

  // ---- ステージの しかけ（desks.js の features）----
  //   zones  … すべりやすさが かわる場所（rect か circle。scale が 1より小さいと つるつる、大きいと すべりにくい）
  //            kind: gap（すき間）/ board（まな板）/ paint（絵の具）/ rim（トレーのふち。わくの線だけ）
  //   holes  … 穴（rect）。消しゴムの まん中が 入ると 落ちる（流し）
  //   posts  … 動かない 丸いじゃまもの（ガス栓）
  //   grooves… みぞ（線）。上を通ると、みぞの向きに 引っぱられる
  //   spills … { every, r, scale } 何ターンかに1回、どこかに すべる水たまり（牛乳）
  _setupStage() {
    const f = this.desk.features || {};
    for (const z of f.zones || []) this.waxZones.push({ ...z, owner: -1, stage: true });
    this._addPosts();
  }

  _addPosts() {
    for (const p of this.posts) Composite.remove(this.engine.world, p.body);
    this.posts = [];
    for (const p of this.desk.features?.posts || []) {
      if (!isInsideDesk(this.desk, p.x, p.y)) continue;
      // 丸（ガスバーナー・ビーカーなど）か 四角（包丁。w・h・angle）
      // 丸の 置物は 立った 絵（底が よこ長の だ円）なので、手前に 絵より 広い 当たり判定が ある。
      // だ円には しない：スマホの 縦画面は 机を 90度 回して 見せるので、見る 人で 向きが 変わって しまう（2026-12-26 に ためした）
      const opt = { isStatic: true, angle: p.angle ?? 0 };
      const body = p.w != null ? Bodies.rectangle(p.x, p.y, p.w, p.h, opt) : Bodies.circle(p.x, p.y, p.r, opt);
      body.label = 'pencil'; // 当たったときの音は えんぴつと同じ（かたい）
      body.plugin = { rest: p.bounce ?? 1 }; // はね返りは _onCollision で 決める（restOf）
      Composite.add(this.engine.world, body);
      this.posts.push({ ...p, body });
    }
  }

  /** (x, y) が しかけの場所（rect / circle / rim）に 入っているか */
  _inZone(z, x, y) {
    if (z.w != null) {
      const ix = Math.abs(x - z.x) <= z.w / 2;
      const iy = Math.abs(y - z.y) <= z.h / 2;
      if (!ix || !iy) return false;
      if (z.kind === 'rim') {
        // トレーの ふち：まわりの わくの線だけ
        const t = z.rim ?? 10;
        return Math.abs(x - z.x) > z.w / 2 - t || Math.abs(y - z.y) > z.h / 2 - t;
      }
      return true;
    }
    return (x - z.x) ** 2 + (y - z.y) ** 2 <= z.r * z.r;
  }

  /** 穴（流し）に 入っているか */
  _inStageHole(x, y) {
    return (this.desk.features?.holes || []).some((h) => Math.abs(x - h.x) <= h.w / 2 && Math.abs(y - h.y) <= h.h / 2);
  }

  /** みぞ：上を 動いている消しゴムを、みぞの向きに 少し 引っぱる */
  _applyGrooves(dt) {
    const gs = this.desk.features?.grooves;
    if (!gs?.length) return;
    const k = dt / BASE_DT;
    for (const e of this._allPieces()) {
      if (!e.alive || e.body.isStatic || e.airborne || e.body.speed < 0.4) continue;
      const p = e.body.position;
      for (const g of gs) {
        if (pointSegDist(p.x, p.y, g.x1, g.y1, g.x2, g.y2) > (g.width ?? 12)) continue;
        let dx = g.x2 - g.x1;
        let dy = g.y2 - g.y1;
        const l = Math.hypot(dx, dy) || 1;
        dx /= l;
        dy /= l;
        const v = e.body.velocity;
        if (v.x * dx + v.y * dy < 0) [dx, dy] = [-dx, -dy]; // 進んでいる向きに近いほうへ
        const sp = e.body.speed;
        const a = (g.pull ?? 0.12) * k;
        const nx = v.x + (dx * sp - v.x) * a;
        const ny = v.y + (dy * sp - v.y) * a;
        const nl = Math.hypot(nx, ny) || 1;
        Body.setVelocity(e.body, { x: (nx / nl) * sp, y: (ny / nl) * sp });
        break;
      }
    }
  }

  /** 牛乳が こぼれる（何ターンかに1回。あいている場所に すべる水たまり） */
  _maybeSpill() {
    const sp = this.desk.features?.spills;
    if (!sp || this.turnCount % (sp.every ?? 3) !== 0) return;
    const { w, h } = deskSize(this.desk);
    for (let tries = 0; tries < 20; tries++) {
      const x = (Math.random() - 0.5) * w * 0.8;
      const y = (Math.random() - 0.5) * h * 0.8;
      if (!isInsideDesk(this.desk, x, y) || edgeClearance(this.desk, x, y) < sp.r * 0.5) continue;
      if (this._inStageHole(x, y)) continue;
      this.waxZones.push({ x, y, r: sp.r ?? 55, scale: sp.scale ?? 0.35, owner: -1, kind: 'milk', stage: true });
      // 古い水たまりから かわく
      const milks = this.waxZones.filter((z) => z.kind === 'milk');
      if (milks.length > (sp.max ?? 3)) this.waxZones.splice(this.waxZones.indexOf(milks[0]), 1);
      this._emit('stageFx', { type: 'spill', x, y });
      return;
    }
  }

  /** はじめの席。1人目は画面の下（手前）で、そこから時計回り（2人なら 手前と むこう） */
  _startPosition(i, n) {
    if (this.raid) return this.raid.seat(i);
    if (this.curling) return this.curling.seat(i);
    const { w, h } = deskSize(this.desk);
    const two = n === 2; // ななめの席・たての広がりは 2人のときだけ（3〜4人だと つまってしまう）
    const a = Math.PI / 2 + (i / n) * Math.PI * 2 + (two ? this.desk.seatTilt ?? 0 : 0) + (this.desk.seatTiltAll ?? 0);
    // 机が 席を 決めているとき（細長い机の 3〜4人など）は それを使う
    const fixed = this.desk.seats?.[n]?.[i];
    if (fixed) return { x: fixed[0], y: fixed[1], a: Math.atan2(fixed[1], fixed[0]) };
    const k = this.desk.startSpread ?? 0.3;
    const ky = two ? this.desk.startSpreadY ?? k : k;
    return { x: Math.cos(a) * w * k, y: Math.sin(a) * h * ky, a };
  }

  /** i 番目の人の席が、机の上がわ（向こうがわ）か */
  isFarSeat(i) {
    return this._startPosition(i, this.players.length).y < -1;
  }

  /** 消しゴム1つ（かたまり）をつくって机に置く */
  _makePiece(def, playerIndex, x, y, angle, massScale = 1) {
    const s = def.shape;
    const slideMul = PHYSICS.speedToFriction[def.stats.speed]; // スピードが 高いほど 小さい（よく すべる）
    const frictionAir = PHYSICS.frictionAir * slideMul * this.desk.frictionScale;
    const opts = {
      frictionAir,
      restitution: PHYSICS.materials?.[def.material ?? PHYSICS.materialOf?.[def.id]] ?? PHYSICS.restitution, // 素材で きまる はね返り
      friction: PHYSICS.friction,
      frictionStatic: 0.1,
    };
    let body;
    // 絵に 合わせた 外形（hitShapes.js）が あれば それを 当たり判定に する。なければ shape の 形
    const tr = def.trait || {};
    const pts = outlineOf(def, { covered: tr.id === 'cover', parts: tr.id === 'parts' || tr.id === 'daruma' ? tr.count ?? 3 : 0 });
    if (pts) {
      body = Body.create({ ...opts, position: { x, y } });
      setOutline(body, pts.map(([px, py]) => ({ x: x + px, y: y + py })));
      if (s.type === 'circle') body.circleRadius = s.radius; // 丸の 半径を 見る ところ（ボスの うで）の ために 残す
    } else if (s.type === 'rect') {
      body = Bodies.rectangle(x, y, s.w, s.h, { ...opts, chamfer: s.chamfer ? { radius: s.chamfer } : undefined });
    } else if (s.type === 'polygon') {
      body = Bodies.polygon(x, y, s.sides, s.radius, opts);
    } else {
      body = Bodies.circle(x, y, s.radius, opts);
    }
    Body.setAngle(body, angle);
    body.label = 'eraser';
    Composite.add(this.engine.world, body);

    const t = def.trait || {};
    const e = {
      pid: this._nextPid++,
      playerIndex,
      def,
      body,
      alive: true,
      fall: null,
      isExtra: false,
      maxSpeed: PHYSICS.powerToMaxSpeed[def.stats.power] * PHYSICS.flickSpeedScale,
      baseFrictionAir: frictionAir,
      baseBrake: slideMul, // 机の ブレーキ（kineticDecel）に かける、この 消しゴムの 倍率
      rolls: PHYSICS.rolling.ids.includes(def.id), // 丸い 玉：最後に ゆっくり 転がって 止まる（physics.js の rolling）
      baseMass: PHYSICS.balanceToMass[def.stats.balance] * massScale, // 重さはバランスだけで決める
      size: 1,
      // 重さ・すべりの倍率（とくせい・カード）
      traitMass: 1,
      cardMass: 1,
      frictionMul: 1,
      // カードの効果
      sizeLeft: 0, // ビッグ・ちびっこ が続く残りターン
      cardSize: null, // カードの 大きさ { sizeScale, massScale }（とくせいの 大きさとは 別に 持つ）
      anchorPending: false,
      anchored: false,
      hold: false,
      holdUntil: 0,
      gripPending: false,
      grip: 0, // すべりどめ中のブレーキの倍率（0 はなし）
      // とくせいの状態
      covered: t.id === 'cover',
      parts: t.id === 'parts' || t.id === 'daruma' ? t.count ?? 3 : 0, // ガッタインの パーツ・ダルマンの 段
      gathered: 0,
      confused: false,
      clear: false,
      splitDone: false,
      absorbNext: 0,
      weakNext: 0, // 当てた 側の「当てる 力が 弱い」（ソフトメン・ボスの かけら）。absorbNext と かけ合わせる
      pushNext: null,
      hitScale: 0, // 当たり方の 倍率（つぎの コマで 速さに かける。0 は なし）
      spinNext: null, // 回転で 当てられた：少し あとで うつる 回転と よこへの はじき
      squishAt: -1e9,
      lastBreakAt: -1e9,
      // ガチャの とくべつ消しゴム
      dice: 0, // サイコロン：いまの目（1〜6）
      dicePower: 1,
      defUsed: false, // ニンジャ・ユウレイ・カガミン：1回だけの守りを使ったか
      ghost: false, // ユウレイケシ：すりぬけ中
      ghostEnd: false, // ユウレイケシ：番が終わったので、重なっていなければ もどす
      blockUsed: false, // ブロッケン
      boostUntil: 0, // ロケッター
      charged: true, // ダイオウケシ：ためてある（弾ける）
      cornerUsed: false, // マッサラ
      hatched: false, // タマゴン
      lastIce: null, // アイスケシ：さいごに こおらせた場所
      tailAt: 0, // キョウリュウ：しっぽで押す時間と相手
      tailTarget: null,
      // 2026-11-08 のカード
      powerNext: 0, // ためうち：つぎの自分のターンの強さの倍率
      invisLeft: 0, // とうめい：のこりの自分のターン
      shield: false, // ふでばこ
      extraLife: false, // もういっかい
      reverseNext: false, // さかさま
      airborne: false, // ジャンプ中
      airUntil: 0,
      airFrom: 0, // 空中に なった 時間（見た目の 高さ）
      landAt: -1e9, // 着地した 時間（ふわっと 着地する 見た目）
      float: null, // ふわっと 浮いて はこばれている 道（トンボン・ケリハネ。_startFloat）
      airTail: null, // ふわっと 浮く ときの 見た目の のび { from, ms }
      pierceUntil: 0, // つらぬき
      pierceSpeed: 0,
      pierceDir: null,
      curTurnPos: { x, y }, // まきもどし：いまのターンと、1つ前の自分のターンの はじめの場所
      prevTurnPos: null,
      // トーナメント優勝 限定
      toppleUntil: 0, // トロフィン：倒れて転がっている
      stampUsed: false, // ハナマルン：はなまるを押したか
      happy: false, // はなまるを押されて、次の番 動けない
      pierceMs: 0,
      pierceKeep: 0,
      // 給食シリーズ
      meltTurns: 0, // レイトウミカン：自分の番が来た回数
      jankenUsed: false, // カラアゲ：じゃんけんを したか
      wobbly: false, // プリン：当てられて ゆれている（次の番 ねらいが ブレる）
      // 昔あそびシリーズ
      inked: false, // ハゴイタンに 墨で × を 書かれた（次の番 ねらいの線が 見えない）
      topFlicks: 0, // コマワール：弾いた回数（3回で 回転が 止まる）
      menkoUsed: false, // メンコン：ひっくり返しを 使ったか
      kiteUntil: 0, // カゼダコ：風に 乗っている 時間
      copterLand: false, // トンボン：着地のとき 少し ずれる
      // 世界の遊びシリーズ
      kickUsed: false, // ケリハネ：けり上げを 使ったか
      dolls: 0, // マトリョ：復活した 回数
      pinataBroken: false, // ピニャ：割れたか
      brushUntil: 0, // カーリン：ブラシで こすっている 時間
      yut: 0, // ユンノ：いまの 目（1〜5）
      yutPower: 1, // ユンノ：いまの 目の 強さ
      snow: 1, // ユキダマン：いまの 大きさ
      shagai: 0, // シャガイン：いまの 面（0〜3）
      takrawLeft: t.id === 'takraw' ? t.uses ?? 3 : 0, // タクロー：のこりの 宙返り
      hopLand: false, // ケンパー：着地で 勢いが 落ちる
      dominoUsed: false, // ドミノン
      bambooUsed: false, // バンブー
      // ハンドスピナー（ログインボーナス）
      spinLeft: t.id === 'spinner' ? (t.endless ? 99 : t.turns ?? 3) : 0, // 回転が 止まるまでの 自分の番
      dashEnd: 0, // 黄：一瞬 速い 時間の おわり
      // こおり（白の スピナーに 当てられた）：自分の番が おわるまで すべりやすい
      frozen: 0,
      frozenAt: -1,
    };
    if (e.covered) e.traitMass = t.massScale ?? 1.45;
    if (t.weight) e.traitMass = t.weight; // カラッポ（かるい）・ダイオウケシ（おもい）
    if (t.id === 'glow' && this.desk.dark) {
      // ヒカルン：くらい机では ぜんぶアップ
      e.traitMass = t.mass ?? 1.2;
      e.maxSpeed *= t.power ?? 1.12;
      e.frictionMul = t.slide ?? 0.9;
    }
    if (t.id === 'corner') {
      // マッサラ：ぜんぶの力が すこし高い
      const k = t.allUp ?? 1.06;
      e.traitMass = k;
      e.maxSpeed *= k;
      e.frictionMul = 1 / k;
    }
    if (t.id === 'melt') this._applyMelt(e);
    if (t.id === 'daruma') e.traitMass = t.massScale ?? 1.3; // ダルマン：段が そろっていると 重い
    if (t.id === 'yut') this._rollYut(e, true); // ユンノ：はじめの 目
    if (t.id === 'shagai') this._rollShagai(e, true); // シャガイン：はじめの 面
    body.plugin = { piece: e };
    if (t.id === 'dice') this._rollDice(e, true);
    this._applyMass(e);
    return e;
  }

  /** レイトウミカン：番が来るほど 溶けて、すべりにくく 遅くなる */
  _applyMelt(e) {
    const t = traitOf(e);
    const m = Math.min(1, Math.max(0, e.meltTurns - 1) / (t.turns ?? 6));
    const lerp = (a, b) => a + (b - a) * m;
    e.frictionMul = lerp(t.startSlide ?? 0.7, t.endSlide ?? 1.5);
    e.maxSpeed = PHYSICS.powerToMaxSpeed[e.def.stats.power] * PHYSICS.flickSpeedScale * lerp(t.startPower ?? 1.08, t.endPower ?? 0.88);
  }

  /** プリン：相手が 弾くと ぷるんと 少し ずれる（当てにくい） */
  _jiggle(shooter) {
    for (const o of this.erasers) {
      const t = traitOf(o);
      if (t.id !== 'jiggle' || !o.alive || o.playerIndex === shooter || o.body.isStatic) continue;
      const p = o.body.position;
      const ext = this.pieceExtent(o);
      for (let k = 0; k < 8; k++) {
        const a = Math.random() * Math.PI * 2;
        const d = (t.shift ?? 16) * (0.6 + 0.4 * Math.random());
        const q = { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d };
        if (!isInsideDesk(this.desk, q.x, q.y) || edgeClearance(this.desk, q.x, q.y) < ext + 4) continue;
        if (this._inStageHole(q.x, q.y)) continue;
        const busy = this._allPieces().some(
          (x) => x.alive && x !== o && Math.hypot(x.body.position.x - q.x, x.body.position.y - q.y) < this.pieceExtent(x) + ext + 2,
        );
        if (busy) continue;
        Body.setPosition(o.body, q);
        this._emit('trait', { type: 'jiggle', playerIndex: o.playerIndex, x: q.x, y: q.y });
        break;
      }
    }
  }

  /** ナットウ：くっついた2つは、その番の間 いっしょに 動く */
  _applySticky() {
    const st = this.turn.stuck;
    if (!st || (this.phase !== 'moving' && this.phase !== 'settling')) return;
    const { a, b } = st;
    if (!a.alive || !b.alive || a.body.isStatic || b.body.isStatic) return;
    const ma = a.body.mass;
    const mb = b.body.mass;
    const vx = (a.body.velocity.x * ma + b.body.velocity.x * mb) / (ma + mb);
    const vy = (a.body.velocity.y * ma + b.body.velocity.y * mb) / (ma + mb);
    // はなれすぎたら ネバネバの糸で 少し 引きよせる
    const dx = b.body.position.x - a.body.position.x;
    const dy = b.body.position.y - a.body.position.y;
    const d = Math.hypot(dx, dy) || 1;
    const want = this.pieceExtent(a) + this.pieceExtent(b) + 4;
    // のびすぎたら・時間がたったら 糸が 切れる（ずっと 動きつづけないように）
    if (this.time > st.until || d > want + 70) {
      this.turn.stuck = null;
      return;
    }
    const pull = d > want ? Math.min(1.5, (d - want) * 0.05) : 0;
    Body.setVelocity(a.body, { x: vx + (dx / d) * pull, y: vy + (dy / d) * pull });
    Body.setVelocity(b.body, { x: vx - (dx / d) * pull, y: vy - (dy / d) * pull });
  }

  /**
   * トンボン：まっすぐ 進む先で、すぐ前の 消しゴムを 飛び越えるきょり（飛ばないときは 0）。
   * 手前が 相手 1人だけなら ふつうに 当てる。その うしろに もう1人 相手がいるときに 飛び越える
   */
  _copterHop(e, ux, uy) {
    const t = traitOf(e);
    const me = this.pieceExtent(e);
    const p = e.body.position;
    const hits = [];
    for (const o of [...this._allPieces(), ...this.junk]) {
      if (o === e || !o.alive || !o.body) continue;
      const ext = o.def ? this.pieceExtent(o) : Math.hypot(o.w, o.h) / 2;
      const dx = o.body.position.x - p.x;
      const dy = o.body.position.y - p.y;
      const along = dx * ux + dy * uy;
      const side = Math.abs(dx * uy - dy * ux);
      if (along <= 0 || side > me + ext) continue;
      hits.push({ along, ext, foe: !!o.def && this.isFoe(e.playerIndex, o.playerIndex) });
    }
    if (!hits.length) return 0;
    hits.sort((a, b) => a.along - b.along);
    const first = hits[0];
    const behind = hits.slice(1).some((h) => h.foe && h.along - first.along < (t.reach ?? 320));
    if (first.foe && !behind) return 0;
    return first.along + first.ext + me + 4;
  }

  /** ユンノ：4本の 棒を 投げて、出た目で 弾く 強さを きめる */
  _rollYut(e, quiet = false) {
    const t = traitOf(e);
    const faces = t.faces || [];
    let r = Math.random() * faces.reduce((a, f) => a + f.weight, 0);
    let i = 0;
    for (; i < faces.length - 1; i++) {
      r -= faces[i].weight;
      if (r < 0) break;
    }
    e.yut = i + 1;
    e.yutPower = faces[i]?.power ?? 1;
    if (!quiet) {
      const f = faces[i];
      this._emit('trait', { type: 'yut', playerIndex: e.playerIndex, x: e.body.position.x, y: e.body.position.y, value: e.yut, name: `${f.name}（${f.animal}）` });
    }
  }

  /** ナイトン：少し 進んだら 直角に 曲がる */
  _applyKnight() {
    const kn = this.turn.knight;
    if (!kn || kn.done || this.phase !== 'moving') return;
    const e = this.erasers[this.turnIndex];
    if (!e.alive) return;
    const t = traitOf(e);
    const p = e.body.position;
    if (Math.hypot(p.x - kn.sx, p.y - kn.sy) < (t.leg ?? 110)) return;
    kn.done = true;
    const v = e.body.velocity;
    const k = t.keep ?? 0.95;
    Body.setVelocity(e.body, kn.side > 0 ? { x: -v.y * k, y: v.x * k } : { x: v.y * k, y: -v.x * k });
    this._emit('trait', { type: 'knight', playerIndex: e.playerIndex, x: p.x, y: p.y });
  }

  /** ブーメ：弧を えがいて もどってくる */
  _applyBoomerang(dt) {
    const bm = this.turn.boom;
    if (!bm || this.time > bm.until || this.phase !== 'moving') return;
    const e = this.erasers[this.turnIndex];
    if (!e.alive || e.body.speed < 0.3) return;
    const a = (bm.side * e.body.speed * (dt / BASE_DT)) / bm.R; // 進んだ ぶんだけ 曲がる（半径 R の 円）
    const v = e.body.velocity;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    Body.setVelocity(e.body, { x: v.x * c - v.y * sn, y: v.x * sn + v.y * c });
  }

  /**
   * ブーメ：strength で 弾いたときの 円の 半径（すべる きょりの だいたい 1周ぶん）。CPU の ねらいにも 使う
   */
  boomRadius(i, strength) {
    const e = this.erasers[i];
    const t = traitOf(e);
    // すべる きょりを、机の ブレーキと 同じ 計算で 見つもる
    const ph = this.getEraserPhysics(i);
    let v = ph.speedOf(strength);
    let S = 0;
    for (let n = 0; n < 600 && v > 0.2; n++) {
      v *= 1 - ph.frictionAir;
      v = Math.max(0, v - PHYSICS.kineticDecel * this.desk.frictionScale * ph.brake);
      S += v;
    }
    return Math.max(25, (S * (t.travel ?? 0.9)) / (2 * Math.PI * (t.loop ?? 0.85)));
  }

  /** カバディン：2回目の あと、スタート地点の ほうへ 少し もどる */
  _kabaddiBack(e) {
    const from = e.curTurnPos;
    if (!from) return;
    const p = e.body.position;
    const k = traitOf(e).back ?? 0.3;
    const q = { x: p.x + (from.x - p.x) * k, y: p.y + (from.y - p.y) * k };
    if (Math.hypot(q.x - p.x, q.y - p.y) < 3 || !isInsideDesk(this.desk, q.x, q.y) || this._inStageHole(q.x, q.y)) return;
    const ext = this.pieceExtent(e);
    const busy = this._allPieces().some(
      (x) => x.alive && x !== e && Math.hypot(x.body.position.x - q.x, x.body.position.y - q.y) < this.pieceExtent(x) + ext + 2,
    );
    if (busy) return;
    Body.setPosition(e.body, q);
    this._emit('trait', { type: 'kabaddiBack', playerIndex: e.playerIndex, x: q.x, y: q.y });
  }

  /** シャガイン：4つの 面の どれかが 出て、性格が かわる */
  _rollShagai(e, quiet = false) {
    const faces = traitOf(e).faces || [];
    e.shagai = Math.floor(Math.random() * faces.length);
    e.traitMass = faces[e.shagai]?.mass ?? 1;
    this._applyMass(e);
    if (!quiet) {
      const f = faces[e.shagai];
      this._emit('trait', { type: 'shagai', playerIndex: e.playerIndex, x: e.body.position.x, y: e.body.position.y, value: e.shagai, name: f.name });
    }
  }
  _shagaiFace(e) {
    return traitOf(e).faces?.[e.shagai] || {};
  }

  /** ユキダマン：大きさを なおす（大きいほど 重い） */
  _applySnow(e) {
    this._refreshSize(e); // カード（ビッグなど）の 大きさは 消さずに かけ合わせる
  }

  /** ケンパー：ぴょんぴょん はねる（はねている 間は 飛び越える） */
  _applyHop() {
    const h = this.turn.hop;
    if (!h || this.phase !== 'moving') return;
    const e = this.erasers[this.turnIndex];
    const t = traitOf(e);
    if (!e.alive || e.airborne || h.n >= (t.hops ?? 3) || e.body.speed < 1) return;
    const p = e.body.position;
    if (Math.hypot(p.x - h.sx, p.y - h.sy) < h.next) return;
    h.n++;
    h.next += t.step ?? 80;
    e.airborne = true;
    e.airFrom = this.time;
    e.airUntil = this.time + Math.max(40, ((t.air ?? 45) / Math.max(1, e.body.speed)) * BASE_DT);
    e.hopLand = true;
    e.body.collisionFilter.mask = 0;
    this._emit('trait', { type: 'hop', playerIndex: e.playerIndex, x: p.x, y: p.y, value: h.n });
  }

  /** ネリゴン・コクバーンのかけら：止まった ところに ねばねば／粉を 残す（古いのから 消える） */
  _applySpot() {
    const m = this.turn.spot;
    if (!m || m.done || this.phase !== 'moving') return;
    const e = this.erasers[this.turnIndex];
    if (!e.alive || e.body.speed > 0.8 || this.time - this.turn.flickAt < 200) return;
    m.done = true;
    const t = traitOf(e);
    const p = e.body.position;
    const kind = t.id === 'chalkspot' ? 'chalk' : 'neri';
    this.waxZones.push({ x: p.x, y: p.y, r: t.r ?? 40, scale: t.scale ?? 2.6, owner: e.playerIndex, kind, by: e.playerIndex });
    const mine = this.waxZones.filter((z) => z.kind === kind && z.by === e.playerIndex);
    if (mine.length > (t.max ?? 2)) this.waxZones.splice(this.waxZones.indexOf(mine[0]), 1);
    this._emit('trait', { type: t.id, playerIndex: e.playerIndex, x: p.x, y: p.y });
  }

  /** モルッキー：止まる ときに まわりの 相手を まとめて 押す */
  _applyMolkky() {
    const m = this.turn.molkky;
    if (!m || m.done || this.phase !== 'moving') return;
    const e = this.erasers[this.turnIndex];
    if (!e.alive || e.body.speed > 0.8 || this.time - this.turn.flickAt < 200) return;
    m.done = true;
    const t = traitOf(e);
    const p = e.body.position;
    const R = t.range ?? 95;
    let n = 0;
    for (const o of this._allPieces()) {
      if (!o.alive || !this.isFoe(e.playerIndex, o.playerIndex) || o.body.isStatic) continue;
      const dx = o.body.position.x - p.x;
      const dy = o.body.position.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d > R) continue;
      const k = kickSpeed((t.push ?? 2.2) * (1 - d / R + 0.3), o.body.speed);
      Body.setVelocity(o.body, { x: o.body.velocity.x + (dx / d) * k, y: o.body.velocity.y + (dy / d) * k });
      n++;
    }
    // 回転の せいで 止まる 場所が 少し ずれる
    const a = Math.random() * Math.PI * 2;
    const nudge = kickSpeed(t.nudge ?? 1);
    Body.setVelocity(e.body, { x: e.body.velocity.x + Math.cos(a) * nudge, y: e.body.velocity.y + Math.sin(a) * nudge });
    this._emit('trait', { type: 'molkky', playerIndex: e.playerIndex, x: p.x, y: p.y, value: n });
  }

  /** ドミノン：うしろに ドミノを 並べる（1試合1回） */
  _placeDominoes(e, ux, uy) {
    const t = traitOf(e);
    const p = e.body.position;
    const base = this.pieceExtent(e) + 10;
    let placed = 0;
    for (let i = 0; i < (t.count ?? 3); i++) {
      const d = base + i * (t.gap ?? 24);
      const q = { x: p.x - ux * d, y: p.y - uy * d };
      if (!isInsideDesk(this.desk, q.x, q.y) || edgeClearance(this.desk, q.x, q.y) < (t.length ?? 32) / 2) break;
      const hit = this._allPieces().some(
        (o) => o.alive && o !== e && Math.hypot(o.body.position.x - q.x, o.body.position.y - q.y) < this.pieceExtent(o) + (t.length ?? 32) / 2,
      );
      if (hit) break;
      this._addPencil(q.x, q.y, Math.atan2(uy, ux) + Math.PI / 2, { length: t.length ?? 32, width: t.width ?? 9, look: 'domino', color: e.def.look.body });
      this.pencils[this.pencils.length - 1].body.plugin = { domino: true };
      placed++;
    }
    if (placed) {
      e.dominoUsed = true;
      this._emit('trait', { type: 'dominoSet', playerIndex: e.playerIndex, x: p.x, y: p.y });
    }
  }

  /** ドミノに 消しゴムが 当たった：倒れて 押し返す（となりの ドミノも つぎつぎ） */
  _dominoHit(body, piece) {
    const pc = this.pencils.find((x) => x.alive && x.body === body);
    if (!pc || this._dominoQueue.some((q) => q.pc === pc)) return;
    this._dominoQueue.push({ pc, at: this.time, by: piece });
  }
  _updateDominoes() {
    if (!this._dominoQueue.length) return;
    const owner = this.erasers.find((e) => traitOf(e).id === 'domino');
    const t = owner ? traitOf(owner) : {};
    const due = this._dominoQueue.filter((q) => q.at <= this.time);
    this._dominoQueue = this._dominoQueue.filter((q) => q.at > this.time);
    for (const { pc } of due) {
      if (!pc.alive) continue;
      pc.alive = false;
      pc.fall = { t: 0 };
      Composite.remove(this.engine.world, pc.body);
      const c = pc.body.position;
      // まわりの 消しゴムを 押し返す（持ち主は 押さない）
      for (const o of this._allPieces()) {
        if (!o.alive || o.body.isStatic || (owner && o.playerIndex === owner.playerIndex)) continue;
        const dx = o.body.position.x - c.x;
        const dy = o.body.position.y - c.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d > this.pieceExtent(o) + 30) continue;
        const k = kickSpeed(t.push ?? 3, o.body.speed);
        Body.setVelocity(o.body, { x: o.body.velocity.x + (dx / d) * k, y: o.body.velocity.y + (dy / d) * k });
      }
      this._emit('trait', { type: 'domino', playerIndex: owner ? owner.playerIndex : 0, x: c.x, y: c.y });
      // となりの ドミノも 倒れる
      for (const nb of this.pencils) {
        if (!nb.alive || nb.look !== 'domino' || this._dominoQueue.some((q) => q.pc === nb)) continue;
        if (Math.hypot(nb.body.position.x - c.x, nb.body.position.y - c.y) < (t.gap ?? 24) * 1.6) {
          this._dominoQueue.push({ pc: nb, at: this.time + (t.chainMs ?? 130) });
        }
      }
    }
  }

  /** バンブー：竹を 置く（1試合1回） */
  _placeBamboo(e, ux, uy) {
    const t = traitOf(e);
    const p = e.body.position;
    e.bambooUsed = true;
    this.bamboo = {
      x: p.x, y: p.y, angle: Math.atan2(uy, ux),
      len: t.len ?? 170, gap: t.gap ?? 64,
      start: this.turnCount, every: t.every ?? 2, until: this.turnCount + (t.turns ?? 6), owner: e.playerIndex,
    };
    this._emit('trait', { type: 'bambooSet', playerIndex: e.playerIndex, x: p.x, y: p.y });
  }
  /** バンブー：番が かわるとき、リズムで 竹が 閉じる */
  _bambooTick() {
    const b = this.bamboo;
    if (!b) return;
    if (this.turnCount >= b.until) {
      this.bamboo = null;
      return;
    }
    const k = this.turnCount - b.start;
    if (k <= 0 || k % b.every !== 0) return;
    const c = Math.cos(-b.angle);
    const sn = Math.sin(-b.angle);
    const caught = [];
    for (const e of this.erasers) {
      if (!e.alive) continue;
      const dx = e.body.position.x - b.x;
      const dy = e.body.position.y - b.y;
      const lx = dx * c - dy * sn;
      const ly = dx * sn + dy * c;
      // 竹は 進む向きと 平行に 2本（間の はば gap）
      if (Math.abs(lx) <= b.len / 2 && Math.abs(ly) <= b.gap / 2) {
        this.players[e.playerIndex].skipNext = true;
        caught.push(e.playerIndex);
      }
    }
    this._emit('trait', { type: 'bamboo', playerIndex: b.owner, x: b.x, y: b.y, value: caught.length, name: caught.map((i) => this.players[i].name).join(T('・')) });
  }

  /** カゼダコ：毎ターン 風で 少し 流される */
  _windDrift() {
    const a = Math.atan2(this.wind.y, this.wind.x) + (Math.random() - 0.5) * 0.6;
    this.wind = { x: Math.cos(a), y: Math.sin(a) };
    for (const k of this.erasers) {
      const t = traitOf(k);
      if (t.id !== 'kite' || !k.alive || k.body.isStatic) continue;
      const p = k.body.position;
      const q = { x: p.x + this.wind.x * (t.wind ?? 10), y: p.y + this.wind.y * (t.wind ?? 10) };
      if (!isInsideDesk(this.desk, q.x, q.y) || this._inStageHole(q.x, q.y)) continue;
      const ext = this.pieceExtent(k);
      const busy = this._allPieces().some(
        (x) => x.alive && x !== k && Math.hypot(x.body.position.x - q.x, x.body.position.y - q.y) < this.pieceExtent(x) + ext + 2,
      );
      if (busy) continue;
      Body.setPosition(k.body, q);
      this._emit('trait', { type: 'wind', playerIndex: k.playerIndex, x: q.x, y: q.y });
    }
  }

  /** ギュウニュウ：牛乳が こぼれる（古いのから かわく） */
  _spillMilk(e, t) {
    const p = e.body.position;
    this.waxZones.push({ x: p.x, y: p.y, r: t.r ?? 50, scale: t.scale ?? 0.35, owner: e.playerIndex, kind: 'milk', by: e.playerIndex });
    const mine = this.waxZones.filter((z) => z.kind === 'milk' && z.by === e.playerIndex);
    if (mine.length > (t.max ?? 2)) this.waxZones.splice(this.waxZones.indexOf(mine[0]), 1);
    this._emit('stageFx', { type: 'spill', x: p.x, y: p.y });
  }

  /** カレーライス：自分の番の はじめに、近くの相手が 少し 寄ってくる */
  _gather(e) {
    const t = traitOf(e);
    if (!e.alive) return;
    const c = e.body.position;
    let n = 0;
    for (const o of this._allPieces()) {
      if (!o.alive || !this.isFoe(e.playerIndex, o.playerIndex) || o.body.isStatic) continue;
      const dx = c.x - o.body.position.x;
      const dy = c.y - o.body.position.y;
      const d = Math.hypot(dx, dy);
      const room = d - this.pieceExtent(e) - this.pieceExtent(o) - 12;
      if (d > (t.range ?? 220) || room <= 2) continue;
      const step = Math.min(t.pull ?? 30, room);
      const q = { x: o.body.position.x + (dx / d) * step, y: o.body.position.y + (dy / d) * step };
      const busy = this._allPieces().some(
        (x) => x.alive && x !== o && x !== e && Math.hypot(x.body.position.x - q.x, x.body.position.y - q.y) < this.pieceExtent(x) + this.pieceExtent(o) + 2,
      );
      if (busy || !isInsideDesk(this.desk, q.x, q.y) || this._inStageHole(q.x, q.y)) continue;
      Body.setPosition(o.body, q);
      n++;
    }
    if (n) this._emit('trait', { type: 'gather', playerIndex: e.playerIndex, x: c.x, y: c.y });
  }

  /** ミソシル：近くに 相手がいると 湯気で 見えにくい */
  _steamy(e) {
    const t = traitOf(e);
    if (t.id !== 'steam' || !e.alive) return false;
    const R = t.range ?? 170;
    return this._allPieces().some(
      (o) => o.alive && this.isFoe(e.playerIndex, o.playerIndex) && Math.hypot(o.body.position.x - e.body.position.x, o.body.position.y - e.body.position.y) < R,
    );
  }

  /** サイコロン：サイコロをふって、その目の能力にする */
  _rollDice(e, quiet = false) {
    e.dice = 1 + Math.floor(Math.random() * 6);
    this._applyDice(e);
    if (!quiet) {
      const f = traitOf(e).faces[e.dice - 1];
      this._emit('trait', { type: 'dice', playerIndex: e.playerIndex, x: e.body.position.x, y: e.body.position.y, value: e.dice, name: f.name });
    }
  }

  _applyDice(e) {
    const f = traitOf(e).faces?.[e.dice - 1];
    if (!f) return;
    e.traitMass = f.mass ?? 1;
    e.frictionMul = f.brake ?? 1;
    e.dicePower = f.power ?? 1;
    this._applyMass(e);
  }

  /** 状態で 絵が 変わる 消しゴム（カバーが 外れる・パーツが 取れる）：今の 絵に 合わせて 当たり判定の 形を 作り直す */
  _refreshOutline(e) {
    const h = e.def.shape.hull;
    if (!h || Array.isArray(h)) return;
    const pts = outlineOf(e.def, e);
    const b = e.body;
    const wasStatic = b.isStatic;
    if (wasStatic) Body.setStatic(b, false);
    const k = e.size || 1;
    const c = Math.cos(b.angle);
    const s = Math.sin(b.angle);
    const { x, y } = b.position;
    setOutline(b, pts.map(([px, py]) => ({ x: x + (px * c - py * s) * k, y: y + (px * s + py * c) * k })));
    this._applyMass(e);
    if (wasStatic) Body.setStatic(b, true);
  }

  /** 重さ = バランスの重さ × とくせい × カード（動かない間は、あとで反映） */
  _applyMass(e) {
    if (e.body.isStatic) return;
    Body.setMass(e.body, e.baseMass * e.traitMass * e.cardMass);
  }

  _allPieces() {
    return [...this.erasers, ...this.extras];
  }

  extentOf(i) {
    return this.pieceExtent(this.erasers[i]);
  }

  pieceExtent(e) {
    return eraserExtent(e.def) * e.size;
  }

  // ---- 弾く ----
  /** いまのターンの人が弾く。dir は向き、strength は 0〜1、spin は -1〜1（回転） */
  flick(playerIndex, dirX, dirY, strength, spin = 0) {
    if (this.phase !== 'aim' || playerIndex !== this.turnIndex) return false;
    const e = this.erasers[playerIndex];
    if (!e.alive) return false;
    if (e.float) this._endFloat(e); // まだ ふわっと 浮いている とちゅうなら、先に おろす（弾いた 力が 消えない ように）
    const t = traitOf(e);
    const len = Math.hypot(dirX, dirY) || 1;
    let ux = dirX / len;
    let uy = dirY / len;
    let s = Math.max(0, Math.min(1, strength));
    // フルーツン：こんらん中は、5回に1回くらい 反対の向きに よわく飛んでしまう
    const confused = e.confused;
    let backfire = false;
    if (confused) {
      e.confused = false;
      const c = confuseParams();
      if (Math.random() < (c.backChance ?? 0.2)) {
        ux = -ux;
        uy = -uy;
        s *= c.backPower ?? 0.3;
        backfire = true;
      }
    }
    // さかさま：向きが 反対（矢印も 反対に出ている）
    if (e.reverseNext) {
      e.reverseNext = false;
      ux = -ux;
      uy = -uy;
    }
    // キラリン：まぶしくて、向きが すこし ブレる
    const glare = t.id === 'hajiki' || t.id === 'boccia' ? 0 : this.glareFor(playerIndex); // ハジキング・ボッチャ：ねらい通り まっすぐ
    if (glare) {
      const a = (Math.random() * 2 - 1) * glare;
      [ux, uy] = [ux * Math.cos(a) - uy * Math.sin(a), ux * Math.sin(a) + uy * Math.cos(a)];
    }
    // ショウジョウヅツ：転がる向き（筒の長さと 直角）にしか 進めない
    if (t.id === 'tube') {
      const r = this._tubeAim(e, ux, uy);
      [ux, uy] = [r.x, r.y];
      Body.setAngle(e.body, e.body.angle + r.turn); // 指で すこしだけ 向きを かえられる
    }
    // ペタン：机の まんなか 近くから 弾くと パワーアップ
    if (t.id === 'petanque' && !this.turn.petanque && Math.hypot(e.body.position.x, e.body.position.y) < (t.center ?? 95)) {
      this.turn.petanque = true;
      this.turn.powerMul *= t.boost ?? 1.3;
      this._emit('trait', { type: 'petanque', playerIndex, x: e.body.position.x, y: e.body.position.y });
    }
    // カバディン：「カバディ！」で もう1回。2回目は 少し 弱い
    if (t.id === 'kabaddi') {
      if (!this.turn.kabaddi) {
        this.turn.kabaddi = 1;
        this.turn.extraFlicks += 1;
        this._emit('trait', { type: 'kabaddi', playerIndex, x: e.body.position.x, y: e.body.position.y });
      } else if (this.turn.kabaddi === 1) {
        this.turn.kabaddi = 2;
        s *= t.second ?? 0.75;
      }
    }
    // カーリン：重い石。弱く 弾くと あまり 動かない
    if (t.id === 'curling' && s < (t.minPower ?? 0.5)) s *= t.weak ?? 0.55;
    // マンカラン：小石は 動きだしてから まく
    if (t.id === 'pebbles') {
      e.lastIce = { x: e.body.position.x, y: e.body.position.y };
      this.turn.pebbles = 0;
    }
    // ボッチャ：いつも 同じ 強さ
    if (t.id === 'boccia') s = t.fixed ?? 0.72;
    // コマワール：3回 弾くと 回転が 止まって 弱くなる
    if (t.id === 'top') {
      e.topFlicks++;
      if (e.topFlicks === (t.turns ?? 3) + 1) {
        e.maxSpeed *= t.tiredPower ?? 0.85;
        this._emit('trait', { type: 'topTired', playerIndex, x: e.body.position.x, y: e.body.position.y });
      }
    }
    // ハンドスピナー：回転が 止まっていたら、横から 引いて（回転を かけて）弾くと 回し直せる（CPU は いつも 回し直す）
    if (t.id === 'spinner' && e.spinLeft <= 0 && (Math.abs(spin) >= (t.respinMin ?? 0.35) || this.players[playerIndex].type === 'cpu')) {
      e.spinLeft = t.turns ?? 3;
      this.turn.respun = true; // この 番の おわりには へらさない
      this._spinState(e);
      this._emit('trait', { type: 'respin', playerIndex, x: e.body.position.x, y: e.body.position.y });
    }
    // 弾く 速さ（前の まさつでの 数字 vOld → 同じ きょりだけ 飛ぶ 今の 速さ v）
    const vOld = s * e.maxSpeed * this.turn.powerMul * this._spinPower(e) * (e.dicePower || 1) * (t.id === 'yut' ? e.yutPower || 1 : 1) * (t.id === 'shagai' ? this._shagaiFace(e).power ?? 1 : 1); // ユンノの 目・シャガインの 面
    const v = kickSpeed(vOld);
    Body.setVelocity(e.body, { x: ux * v, y: uy * v });
    const spinScale = t.id === 'spinny' ? t.spinScale ?? 1.7 : 1;
    // 回転：弱く 弾いても かかる（minPowerShare）。のこりは 弾く 強さに 比例
    const sShare = PHYSICS.spin.minPowerShare ?? 0;
    let w = Math.max(-1, Math.min(1, spin)) * PHYSICS.spin.maxAngular * (sShare + (1 - sShare) * s) * spinScale;
    // ドーナッツ：まん中を弾いても くるくる回る
    if (t.autoSpin && Math.abs(w) < t.autoSpin * s) w = (w < 0 ? -1 : 1) * t.autoSpin * Math.max(0.4, s);
    if (t.id === 'tube') w = 0; // 転がるだけで 回らない
    if (t.id === 'hajiki' || t.id === 'boccia') w = 0; // ハジキング・ボッチャ：回転なしで まっすぐ
    // ナイトン・ブーメ：つかむ 場所（回転の 向き）で 曲がる 向きが きまる。自分は 回らない
    if (t.id === 'knight' || t.id === 'boomerang') {
      const side = spin < 0 ? -1 : 1;
      w = 0;
      if (t.id === 'knight') this.turn.knight = { sx: e.body.position.x, sy: e.body.position.y, side, done: false };
      else this.turn.boom = { side, until: this.time + (t.ms ?? 3000), R: this.boomRadius(playerIndex, vOld / (e.maxSpeed * this.turn.powerMul || 1)) };
    }
    // ケンパー：ぴょんぴょん はねる
    if (t.id === 'hopscotch') this.turn.hop = { sx: e.body.position.x, sy: e.body.position.y, n: 0, next: t.first ?? 70 };
    // モルッキー：止まる ときに まとめて 押す
    if (t.id === 'molkky') this.turn.molkky = { done: false };
    // ネリゴンのかけら：止まった ところに ねばねばを 残す
    if (t.id === 'nebaspot' || t.id === 'chalkspot') this.turn.spot = { done: false };
    // ユキダマン：どれだけ 転がったか
    if (t.id === 'snowball') this.turn.snowFrom = { x: e.body.position.x, y: e.body.position.y };
    // ドミノン・バンブー：はじめて 弾いたとき
    if (t.id === 'domino' && !e.dominoUsed) this._placeDominoes(e, ux, uy);
    if (t.id === 'bamboo' && !e.bambooUsed && !this.bamboo) this._placeBamboo(e, ux, uy);
    // タクロー：宙返り キック（1試合 3回まで）
    if (t.id === 'takraw' && e.takrawLeft > 0) {
      e.takrawLeft--;
      this.turn.takraw = true;
      const hop = this.turn.jump ? 0 : this._copterHop(e, ux, uy);
      if (hop > 0) {
        e.airborne = true;
        e.airFrom = this.time;
        e.airUntil = this.time + Math.max(50, (hop / Math.max(1, v)) * BASE_DT);
        e.body.collisionFilter.mask = 0;
      }
      this._emit('trait', { type: 'takraw', playerIndex, x: e.body.position.x, y: e.body.position.y, value: e.takrawLeft });
    }
    // カーリン：動いている 間に 1回だけ ブラシ（画面を さわる）
    if (t.id === 'curling' && !this.turn.curve) this.turn.curve = { budgetMs: 4000, accel: 0, turnsLeft: 1, brush: true };
    // ハンドスピナー（黄）：弾いた 直後だけ 一瞬 速い（そのあと すぐ 遅くなる）
    if (t.id === 'spinner' && t.color === 'yellow' && this._spinning(e)) e.dashEnd = this.time + (t.dashMs ?? 260);
    if (t.id === 'top' && e.topFlicks > (t.turns ?? 3)) w *= 0.3; // コマワール：回転が 止まった
    // ロケッター：強く弾くと まっすぐ突進
    if (t.id === 'rocket' && s >= (t.minPower ?? 0.8) && !backfire) {
      e.boostUntil = this.time + (t.ms ?? 520);
      w = 0;
      this._emit('trait', { type: 'boost', playerIndex, x: e.body.position.x, y: e.body.position.y });
    }
    Body.setAngularVelocity(e.body, w);
    // ソフトメン：弾いたあと、指で なぞって 2回まで 曲がれる
    if (t.id === 'noodle' && !this.turn.curve) this.turn.curve = { budgetMs: t.ms ?? 1400, accel: t.accel ?? 0.4, turnsLeft: t.turns ?? 2 };
    e.wobbly = false; // プリン：ゆれは 1回で おさまる
    e.inked = false; // ハゴイタンの 墨は 1回で おしまい
    // カゼダコ：弱く 弾くと 風に 乗って ふわっと 進む
    if (t.id === 'kite' && s <= (t.softMax ?? 0.5)) {
      e.kiteUntil = this.time + (t.ms ?? 1600);
      this._emit('trait', { type: 'kite', playerIndex, x: e.body.position.x, y: e.body.position.y });
    }
    // トンボン：くるくる 浮いて、ほかの消しゴムを 飛び越える
    const hop = t.id === 'copter' && !this.turn.jump && s >= (t.minPower ?? 0.6) ? this._copterHop(e, ux, uy) : 0;
    if (hop > 0) {
      // その場で くるくる 浮かび上がってから、すーっと 前へ（空中の 時間を 長く して、浮いたのが 見える ように）
      // 着地の 速さ：机を すべった ときと 同じ くらい 落とす（飛んだ きょりの ぶん）。でも 奥の 相手に 当たれる 速さは 残す
      const keep = Math.max(t.keep ?? 0.4, 1 - hop / ((t.glideLen ?? 18) * Math.max(1, v)));
      this._startFloat(e, { x: e.body.position.x + ux * hop, y: e.body.position.y + uy * hop }, Math.max(800, Math.min(1400, 600 + hop * 1.5)), {
        ease: 'in',
        exit: { x: ux * v * keep, y: uy * v * keep },
        spin: (t.airSpin ?? 0.45) * (w < 0 ? -1 : 1),
        exitSpin: w,
        tail: 220,
      });
      e.copterLand = true;
      this._emit('cardFx', { type: 'jump', playerIndex, x: e.body.position.x, y: e.body.position.y });
    }
    this._jiggle(playerIndex); // プリン：相手が 弾くと ぷるんと ずれる
    // ブロッケン：はじめて弾いたとき、うしろに ブロックを のこす
    if (t.id === 'block' && !e.blockUsed) this._placeBlock(e, ux, uy);
    // ダイオウケシ：弾いたら、つぎの自分の番は ためる番
    if (t.id === 'charge') e.charged = false;
    // ジャンプ：しばらく 空中（ほかのものを 飛びこえる）
    if (this.turn.jump) {
      e.airborne = true;
      e.airFrom = this.time;
      e.airUntil = this.time + this.turn.jump;
      e.body.collisionFilter.mask = 0;
      this._emit('cardFx', { type: 'jump', playerIndex, x: e.body.position.x, y: e.body.position.y });
    }
    this.turn.flicked = true;
    this.turn.flickAt = this.time;
    this._startMotion('moving');
    this.raid?.onFlick(e);
    this._emit('flick', { playerIndex, strength: s, confused, backfire });
    return true;
  }

  /** a から 見て b が 相手か（レイドの 味方どうしは 相手では ない） */
  isFoe(a, b) {
    return a !== b && !this.raid?.sameTeam(a, b);
  }

  /** i 番目の人が弾くとき、まぶしさ（キラリン）でブレる角度。なければ 0 */
  glareFor(i) {
    let g = 0;
    for (const o of this._allPieces()) {
      const t = traitOf(o);
      if (o.alive && this.isFoe(o.playerIndex, i) && t.id === 'glare') g = Math.max(g, t.spread ?? 0.09);
    }
    const me = this.erasers[i];
    if (me?.wobbly) g = Math.max(g, traitOf(me).wobble ?? 0.14); // プリン：ゆれて ねらいが ブレる
    const mt = me ? traitOf(me) : {};
    if (mt.id === 'top' && me.topFlicks >= (mt.turns ?? 3)) g = Math.max(g, mt.tiredWobble ?? 0.1); // コマワール：ふらつく
    return g;
  }

  /** ブロッケン：弾いた向きの うしろに、ブロックの壁を1こ置く */
  _placeBlock(e, ux, uy) {
    const t = traitOf(e);
    const L = t.length ?? 58;
    const W = t.width ?? 24;
    const p = e.body.position;
    const d = this.pieceExtent(e) + W / 2 + 4;
    const q = { x: p.x - ux * d, y: p.y - uy * d };
    if (!isInsideDesk(this.desk, q.x, q.y) || edgeClearance(this.desk, q.x, q.y) < L / 2) return;
    const hit = this._allPieces().some(
      (o) => o.alive && o !== e && Math.hypot(o.body.position.x - q.x, o.body.position.y - q.y) < this.pieceExtent(o) + L / 2,
    );
    if (hit) return;
    e.blockUsed = true;
    this._addPencil(q.x, q.y, Math.atan2(uy, ux) + Math.PI / 2, { length: L, width: W, look: 'block', color: e.def.look.body });
    this._emit('trait', { type: 'block', playerIndex: e.playerIndex, x: q.x, y: q.y });
  }

  isConfused(i) {
    return !!this.erasers[i]?.confused;
  }

  /**
   * ショウジョウヅツを弾くとき：指で 少しだけ（maxTurn まで）向きを かえて、転がる向きに進む
   * @returns {{x, y, turn}} 進む向きと、筒を回す角度
   */
  _tubeAim(e, ux, uy) {
    const [nx, ny] = this._tubeDir(e, ux, uy);
    const maxTurn = ((traitOf(e).maxTurnDeg ?? 35) * Math.PI) / 180;
    const d = Math.atan2(nx * uy - ny * ux, nx * ux + ny * uy);
    const turn = Math.max(-maxTurn, Math.min(maxTurn, d));
    return { x: nx * Math.cos(turn) - ny * Math.sin(turn), y: nx * Math.sin(turn) + ny * Math.cos(turn), turn };
  }

  /** ショウジョウヅツが 進める向き（筒と直角の 2つのうち、ねらった向きに近いほう） */
  _tubeDir(e, ux, uy) {
    const a = e.body.angle;
    const nx = -Math.sin(a);
    const ny = Math.cos(a);
    const d = ux * nx + uy * ny;
    return d >= 0 ? [nx, ny] : [-nx, -ny];
  }

  /** ほんとうに飛ぶ向き（矢印に出す）：さかさま・ショウジョウヅツ */
  aimDir(i, dx, dy) {
    const e = this.erasers[i];
    if (!e) return [dx, dy];
    let x = dx;
    let y = dy;
    if (e.reverseNext) [x, y] = [-x, -y];
    if (traitOf(e).id === 'tube') {
      const l = Math.hypot(x, y) || 1;
      const r = this._tubeAim(e, x / l, y / l);
      [x, y] = [r.x * l, r.y * l];
    }
    return [x, y];
  }

  /** さかさま中か（弾く向きが反対） */
  isReversed(i) {
    return !!this.erasers[i]?.reverseNext;
  }

  /** カーブのカード：動いている間に曲げたい向き（0,0 で止める） */
  steer(playerIndex, dx, dy) {
    if (playerIndex !== this.turnIndex || !this.turn.curve) return;
    const l = Math.hypot(dx, dy);
    const c = this.turn.curve;
    if (l > 1e-6 && !this.turn.steer && c.turnsLeft != null) {
      if (c.turnsLeft <= 0) return; // ソフトメン：曲がれるのは 2回まで
      c.turnsLeft--;
      if (c.brush) {
        // カーリン：ブラシで こする（曲げない。すべりが よくなる）
        const e = this.erasers[playerIndex];
        e.brushUntil = this.time + (traitOf(e).brushMs ?? 800);
        c.budgetMs = 0;
        this._emit('trait', { type: 'brush', playerIndex, x: e.body.position.x, y: e.body.position.y });
        return;
      }
    }
    if (c.brush) return;
    this.turn.steer = l > 1e-6 ? { x: dx / l, y: dy / l } : null;
  }

  canSteer(playerIndex) {
    const c = this.turn.curve;
    return this.phase === 'moving' && playerIndex === this.turnIndex && !!c && c.budgetMs > 0 && (c.turnsLeft == null || c.turnsLeft > 0 || !!this.turn.steer);
  }

  /** (x, y) の近くにある消しゴムの持ち主番号。なければ -1 */
  hitTest(x, y, slop = 0) {
    return this.hitTestPiece(x, y, slop)?.playerIndex ?? -1;
  }

  /** (x, y) の近くにある消しゴム（かたまり）。なければ null */
  hitTestPiece(x, y, slop = 0) {
    let best = null;
    let bestD = Infinity;
    for (const e of this._allPieces()) {
      if (!e.alive) continue;
      const d = Math.hypot(e.body.position.x - x, e.body.position.y - y);
      if (d <= this.pieceExtent(e) + slop && d < bestD) {
        best = e;
        bestD = d;
      }
    }
    return best;
  }

  /** 分かれた消しゴムのうち、弾くほうをえらぶ（えらんだほうがメインになる） */
  selectPiece(playerIndex, piece) {
    if (this.curling) return; // カーリング：机に 残って いる 消しゴムは もう 弾けない
    if (!piece || !piece.isExtra || piece.playerIndex !== playerIndex) return;
    const main = this.erasers[playerIndex];
    this.extras = this.extras.map((x) => (x === piece ? main : x));
    main.isExtra = true;
    piece.isExtra = false;
    this.erasers[playerIndex] = piece;
  }

  extrasOf(playerIndex) {
    return this.extras.filter((x) => x.alive && x.playerIndex === playerIndex);
  }

  // ---- カード ----
  canUseCard(i) {
    const p = this.players[i];
    return (
      this.phase === 'aim' && i === this.turnIndex && !!p.card && !p.card.used &&
      !this.turn.flicked && this.erasers[i].alive
    );
  }

  _guarded(e, cardOwner) {
    return traitOf(e).id === 'guard' && e.playerIndex !== cardOwner;
  }

  /** 相手を1人えらぶカードの、えらべる相手（クロケシのガードは えらべない） */
  opponentsOf(i, cardId = null) {
    return this.erasers
      .filter((e) => e.alive && this.isFoe(e.playerIndex, i))
      .filter((e) => !(cardId && GUARDED_CARDS.includes(cardId) && this._guarded(e, i)))
      .filter((e) => cardId !== 'thief' || (this.players[e.playerIndex].card && !this.players[e.playerIndex].card.used))
      .map((e) => e.playerIndex);
  }

  /** せきがえで ならべなおす じゅんばん（自分のものが先、つぎに相手） */
  seatOrder(i) {
    const all = this._allPieces().filter((e) => e.alive);
    return [...all.filter((e) => e.playerIndex === i), ...all.filter((e) => e.playerIndex !== i)].map((e) => e.pid);
  }

  pieceByPid(pid) {
    return this._allPieces().find((e) => e.pid === pid) || null;
  }

  /** せきがえ：pid の消しゴムを (x, y) に置けるか（chosen はもう決めた場所 [{pid, x, y}]） */
  validateSeat(pid, x, y, chosen = [], margin = 60) {
    const e = this.pieceByPid(pid);
    if (!e || !e.alive) return { ok: false, reason: T('その消しゴムは いないよ') };
    const ext = this.pieceExtent(e);
    if (!isInsideDesk(this.desk, x, y) || edgeClearance(this.desk, x, y) < margin) return { ok: false, reason: T('縁に近すぎるよ') };
    for (const c of chosen) {
      if (c.pid === pid) continue;
      const o = this.pieceByPid(c.pid);
      if (o && Math.hypot(c.x - x, c.y - y) < ext + this.pieceExtent(o) + 4) return { ok: false, reason: T('他の消しゴムと重なるよ') };
    }
    for (const pc of this.pencils) {
      if (!pc.alive) continue;
      const [a, b] = this._pencilEnds(pc);
      if (pointSegDist(x, y, a.x, a.y, b.x, b.y) < ext + pc.width / 2 + 2) return { ok: false, reason: T('鉛筆と重なるよ') };
    }
    return { ok: true };
  }

  /** 場所を選ぶカードで、そこに置けるか */
  validatePlacement(kind, { x, y, angle = 0 }, playerIndex, def) {
    const p = def?.params || {};
    if (kind === 'circle') {
      return isInsideDesk(this.desk, x, y) ? { ok: true } : { ok: false, reason: T('机の上を選んでね') };
    }
    if (kind === 'eraser') {
      const ext = this.extentOf(playerIndex);
      if (edgeClearance(this.desk, x, y) < (p.edgeMargin ?? 60)) return { ok: false, reason: T('縁に近すぎるよ') };
      for (const o of this._allPieces()) {
        if (!o.alive || o === this.erasers[playerIndex]) continue;
        const d = Math.hypot(o.body.position.x - x, o.body.position.y - y);
        if (d < ext + this.pieceExtent(o) + 4) return { ok: false, reason: T('他の消しゴムと重なるよ') };
      }
      for (const pc of this.pencils) {
        if (!pc.alive) continue;
        const [a, b] = this._pencilEnds(pc);
        if (pointSegDist(x, y, a.x, a.y, b.x, b.y) < ext + pc.width / 2 + 2) return { ok: false, reason: T('鉛筆と重なるよ') };
      }
      return { ok: true };
    }
    if (kind === 'pencil') {
      const L = p.length ?? 150;
      const W = p.width ?? 14;
      const ax = x - (Math.cos(angle) * L) / 2;
      const ay = y - (Math.sin(angle) * L) / 2;
      const bx = x + (Math.cos(angle) * L) / 2;
      const by = y + (Math.sin(angle) * L) / 2;
      if (!isInsideDesk(this.desk, ax, ay) || !isInsideDesk(this.desk, bx, by)) return { ok: false, reason: T('机からはみ出すよ') };
      for (const o of this._allPieces()) {
        if (!o.alive) continue;
        const d = pointSegDist(o.body.position.x, o.body.position.y, ax, ay, bx, by);
        if (d < this.pieceExtent(o) + W / 2 + 2) return { ok: false, reason: T('消しゴムと重なるよ') };
      }
      return { ok: true };
    }
    return { ok: true };
  }

  /**
   * カードを使う。params は場所（x, y, angle）や相手（target）
   * @returns {{ok: boolean, reason?: string}}
   */
  useCard(i, params = {}) {
    if (!this.canUseCard(i)) return { ok: false, reason: T('今は使えないよ') };
    const p = this.players[i];
    const def = p.card.def;
    const e = this.erasers[i];
    const prm = { ...def.params, ...this.curling?.cardPrm(def.id) }; // カーリングの ときだけ 変える 数字（config/curling.js の cardParams）
    let target = -1;

    if (def.place === 'seat') {
      const seats = params.seats || [];
      const need = this.seatOrder(i);
      if (seats.length !== need.length || !need.every((pid) => seats.some((c) => c.pid === pid))) {
        return { ok: false, reason: T('全部の消しゴムの 場所を 決めてね') };
      }
      for (const c of seats) {
        const v = this.validateSeat(c.pid, c.x, c.y, seats, prm.edgeMargin ?? 60);
        if (!v.ok) return v;
      }
    } else if (def.place) {
      const v = this.validatePlacement(def.place, params, i, def);
      if (!v.ok) return v;
    }
    if (def.id === 'rewind') {
      const q = e.prevTurnPos;
      if (!q) return { ok: false, reason: T('まだ 戻る場所が ないよ') };
      const v = this.validatePlacement('eraser', q, i, { params: { edgeMargin: 1 } });
      if (!v.ok || !isInsideDesk(this.desk, q.x, q.y)) return { ok: false, reason: T('戻る場所に 何かがあるよ') };
    }
    if (def.target) {
      const opps = this.opponentsOf(i, def.id);
      target = opps.includes(params.target) ? params.target : opps[0] ?? -1;
      if (target < 0) {
        const guarded = this.opponentsOf(i).length > 0;
        return { ok: false, reason: guarded ? T('相手はガードしているよ') : T('相手がいないよ') };
      }
    }

    // カードがきく相手（クロケシのガードはよける）
    const affected = (o) => o.alive && !o.body.isStatic && !(GUARDED_CARDS.includes(def.id) && this._guarded(o, i));

    switch (def.id) {
      case 'rapid':
        this.turn.extraFlicks += prm.extraFlicks ?? 1;
        this.turn.rapidPower = prm.secondPower ?? 1; // 2回目の 強さ（1 より 小さいと 弱い）
        break;
      case 'big':
      case 'mini':
        this._setCardSize(e, prm, prm.turns ?? 2);
        break;
      case 'curve':
        this.turn.curve = { budgetMs: prm.maxMs ?? 1600, accel: prm.accel ?? 0.45 };
        break;
      case 'magnet':
        this.turn.homing = { budgetMs: prm.maxMs ?? 1300, accel: prm.accel ?? 0.3 };
        break;
      case 'fullpower':
        this.turn.powerMul = prm.powerScale ?? 1.5;
        break;
      case 'anchor':
        e.anchorPending = true;
        break;
      case 'barrier':
      case 'ruler':
        this._addPencil(params.x, params.y, params.angle || 0, prm);
        break;
      case 'hold':
        e.hold = true;
        break;
      case 'grip':
        e.gripPending = true;
        e.gripScale = prm.scale ?? 3;
        break;
      case 'fan': {
        // 自分から遠ざかる向きに、近い相手ほど強くふきとばす
        const range = prm.range ?? 380;
        for (const o of this._allPieces()) {
          if (o.playerIndex === i || !affected(o)) continue;
          const dx = o.body.position.x - e.body.position.x;
          const dy = o.body.position.y - e.body.position.y;
          const d = Math.hypot(dx, dy) || 1;
          if (d > range) continue;
          const v = kickSpeed(Math.max(prm.minSpeed ?? 1.5, (prm.maxSpeed ?? 7.5) * (1 - d / range)));
          Body.setVelocity(o.body, { x: (dx / d) * v, y: (dy / d) * v });
        }
        this._startMotion('settling');
        break;
      }
      case 'guruguru':
        for (const o of this._allPieces()) {
          if (!affected(o)) continue;
          const w = (prm.minSpin ?? 0.25) + Math.random() * ((prm.maxSpin ?? 0.5) - (prm.minSpin ?? 0.25));
          Body.setAngularVelocity(o.body, Math.random() < 0.5 ? -w : w);
        }
        this._startMotion('settling');
        break;
      case 'skip':
        this.players[target].skipNext = true;
        break;
      case 'wax':
        this.waxZones.push({ x: params.x, y: params.y, r: prm.radius ?? 90, scale: prm.frictionScale ?? 0.3, owner: i });
        break;
      case 'swap': {
        const o = this.erasers[target];
        const a = { ...e.body.position };
        const b = { ...o.body.position };
        Body.setPosition(e.body, b);
        Body.setPosition(o.body, a);
        // 大きさが ちがうと、となりの 消しゴムや 鉛筆に めりこむことが ある → 少し おしあって はなれる
        const jammed = (x) =>
          this._allPieces().some((y) => y !== x && y.alive && Matter.Collision.collides(x.body, y.body)?.collided) ||
          this.pencils.some((pc) => pc.alive && Matter.Collision.collides(x.body, pc.body)?.collided);
        if (jammed(e) || jammed(o)) this._startMotion('settling');
        break;
      }
      case 'teleport':
        Body.setPosition(e.body, { x: params.x, y: params.y });
        Body.setVelocity(e.body, { x: 0, y: 0 });
        break;
      case 'quake':
        for (const o of this._allPieces()) {
          if (!affected(o)) continue;
          const a = Math.random() * Math.PI * 2;
          const v = kickSpeed((prm.minSpeed ?? 2) + Math.random() * ((prm.maxSpeed ?? 5.5) - (prm.minSpeed ?? 2)));
          Body.setVelocity(o.body, { x: Math.cos(a) * v, y: Math.sin(a) * v });
          Body.setAngularVelocity(o.body, (Math.random() - 0.5) * 0.15);
        }
        for (const j of this.junk) {
          if (!j.alive) continue;
          const a = Math.random() * Math.PI * 2;
          Body.setVelocity(j.body, { x: Math.cos(a) * 3, y: Math.sin(a) * 3 });
        }
        this._startMotion('settling');
        break;
      // ---- 2026-11-08 のカード ----
      case 'tameuchi':
        e.powerNext = prm.powerScale ?? 2;
        break;
      case 'cushion':
        this.turn.cushion = prm.bounce ?? 0.75;
        break;
      case 'pierce':
        this.turn.pierce = true;
        break;
      case 'bowling':
        this.turn.bowling = true;
        break;
      case 'invisible':
        e.invisLeft = traitOf(e).id === 'clear' ? prm.clearTurns ?? 3 : prm.turns ?? 2;
        break;
      case 'pencase':
        e.shield = true;
        break;
      case 'extralife':
        e.extraLife = true;
        break;
      case 'crumbs':
        this.waxZones.push({ x: params.x, y: params.y, r: prm.radius ?? 80, scale: prm.frictionScale ?? 2.4, owner: i, kind: 'crumbs' });
        break;
      case 'reverse':
        this.erasers[target].reverseNext = true;
        break;
      case 'shrinkbeam': {
        const o = this.erasers[target];
        this._setCardSize(o, { sizeScale: prm.sizeScale ?? 0.6, massScale: prm.massScale ?? 0.6 }, prm.turns ?? 2);
        break;
      }
      case 'thief':
        break; // うばうのは 下（カードを使ったあと）
      case 'jump':
        this.turn.jump = prm.airMs ?? 420;
        break;
      case 'center': {
        // 机のまんなかへ すべらせる（止まったら そのまま弾ける）
        const pos = e.body.position;
        const dist = Math.hypot(pos.x, pos.y);
        if (dist > 5 && !e.body.isStatic) {
          const d = Math.min(dist * (prm.ratio ?? 0.5), prm.maxDist ?? 170);
          const v = kickSpeed(Math.sqrt(2 * PHYSICS.legacy.kineticDecel * this.desk.frictionScale * d) * 1.15); // 進む きょりは 前と 同じ
          Body.setVelocity(e.body, { x: (-pos.x / dist) * v, y: (-pos.y / dist) * v });
          this._startMotion('settling');
        }
        break;
      }
      case 'rewind':
        Body.setPosition(e.body, { x: e.prevTurnPos.x, y: e.prevTurnPos.y });
        Body.setVelocity(e.body, { x: 0, y: 0 });
        break;
      case 'tilt': {
        // いちばん ふちに近い相手のほうへ かたむける
        let worst = null;
        for (const o of this.erasers) {
          if (!o.alive || o.playerIndex === i) continue;
          const c = edgeClearance(this.desk, o.body.position.x, o.body.position.y);
          if (!worst || c < worst.c) worst = { o, c };
        }
        const tp = worst ? worst.o.body.position : { x: 1, y: 0 };
        const l = Math.hypot(tp.x, tp.y) || 1;
        this.tilt = { x: tp.x / l, y: tp.y / l, untilTurn: this.turnCount + (prm.turns ?? 2), drift: prm.drift ?? 0.03 };
        for (const o of this._allPieces()) {
          if (!affected(o)) continue;
          const k = kickSpeed((prm.push ?? 2.6) * (0.8 + Math.random() * 0.4), o.body.speed);
          Body.setVelocity(o.body, { x: o.body.velocity.x + this.tilt.x * k, y: o.body.velocity.y + this.tilt.y * k });
        }
        this._startMotion('settling');
        break;
      }
      case 'blackout':
        this.blackout = { fromTurn: this.turnCount + 1, untilTurn: this.turnCount + 2 };
        break;
      case 'roulette':
        break; // 下で 1枚ひく
      case 'shuffle': {
        const list = this._allPieces().filter((o) => affected(o));
        const spots = list.map((o) => ({ ...o.body.position }));
        // ちがう場所になるまで まぜる
        for (let t = 0; t < 10; t++) {
          for (let k = spots.length - 1; k > 0; k--) {
            const j = Math.floor(Math.random() * (k + 1));
            [spots[k], spots[j]] = [spots[j], spots[k]];
          }
          if (spots.every((q, k) => q.x !== list[k].body.position.x || q.y !== list[k].body.position.y)) break;
        }
        const margin = prm.edgeMargin ?? 60;
        list.forEach((o, k) => {
          const q = edgeClearance(this.desk, spots[k].x, spots[k].y) < margin ? clampInside(this.desk, spots[k].x, spots[k].y, margin) : spots[k];
          Body.setPosition(o.body, q);
          Body.setVelocity(o.body, { x: 0, y: 0 });
        });
        this._startMotion('settling'); // 重なっていたら、すこし おしあって はなれる
        break;
      }
      case 'blackhole': {
        this.blackHole = {
          x: 0, y: 0, r: prm.radius ?? 24, R: prm.range ?? 190, pull: prm.pull ?? 0.09,
          untilTurn: this.turnCount + (prm.turns ?? 2),
        };
        for (const o of this._allPieces()) {
          if (!o.alive || o.body.isStatic) continue;
          const d = Math.hypot(o.body.position.x, o.body.position.y);
          if (d > this.blackHole.R || d < 1) continue;
          const v = kickSpeed((prm.push ?? 3.5) * (1 - d / this.blackHole.R));
          Body.setVelocity(o.body, { x: (-o.body.position.x / d) * v, y: (-o.body.position.y / d) * v });
        }
        this._startMotion('settling');
        break;
      }
      case 'seating':
        for (const c of params.seats) {
          const o = this.pieceByPid(c.pid);
          if (!o) continue;
          if (o.body.isStatic) {
            Body.setStatic(o.body, false);
            o.anchored = false;
            o.anchorPending = true; // おもりは つづける
            this._applyMass(o);
          }
          Body.setPosition(o.body, { x: c.x, y: c.y });
          Body.setVelocity(o.body, { x: 0, y: 0 });
          Body.setAngularVelocity(o.body, 0);
        }
        break;
      case 'hazure':
      default:
        break;
    }

    p.card.used = true;
    // カードどろぼう：相手のカードを うばう（使うまえに 相手のカードを 見ておく）
    let stolen = null;
    if (def.id === 'thief') {
      const victim = this.players[target];
      stolen = victim.card.def;
      victim.card.used = true;
      // 盗まれた人が まだ カードを 持っていたら（ピニャの カード）、次の 1枚が 手札に なる
      if (victim.cardQueue?.length) victim.card = { def: victim.cardQueue.shift(), used: false };
    }
    this._emit('card', { playerIndex: i, card: def, params, target });

    if (stolen) {
      p.card = { def: stolen, used: false };
      this._emit('newCard', { playerIndex: i, cards: [stolen], from: target });
      return { ok: true };
    }
    // チョイス（id は roulette のまま）：2枚の 中から えらんだ 1枚を 持つ。すぐ使える
    //   ひとは 画面で えらんだ カードを params.pick で わたす。CPU など（pick なし）は 2枚ひいて どちらか
    if (def.id === 'roulette') {
      const no = ['roulette', 'okawari'];
      let c = params.pick && !no.includes(params.pick) ? findCard(params.pick) : null;
      if (!c) {
        const two = drawChoiceCards(this.players.length);
        c = two[Math.floor(Math.random() * two.length)];
      }
      p.card = { def: c, used: false };
      this._emit('newCard', { playerIndex: i, cards: [c], roulette: true });
      return { ok: true };
    }
    // ためうち：このターンは おしまい（弾かない）
    if (def.id === 'tameuchi') {
      this._emit('cardFx', { type: 'charging', playerIndex: i, x: e.body.position.x, y: e.body.position.y });
      this._endTurn();
      return { ok: true };
    }

    // おかわり：ちがうカードを何枚かひいて、2枚とも いっしょに 使う（能力が 2つ 乗る）
    //   場所や 相手を えらぶカードは、そのあと すぐ えらぶ（cardQueue）
    if (def.id === 'okawari') {
      const cards = [];
      const no = ['okawari', 'roulette', 'tameuchi', 'thief']; // ターンが 終わる・カードが 入れかわるものは 出ない
      // 今 使えない カードも 出ない（引いたのに だまって 消える のを ふせぐ）
      //   戻る場所が ない・ふさがっている 巻き戻し／えらべる 相手が いない カード（クロケシの ガード）
      const q = e.prevTurnPos;
      if (!q || !isInsideDesk(this.desk, q.x, q.y) || !this.validatePlacement('eraser', q, i, { params: { edgeMargin: 1 } }).ok) no.push('rewind');
      for (const c of GUARDED_CARDS) {
        if (findCard(c)?.target && !this.opponentsOf(i, c).length) no.push(c);
      }
      for (let k = 0; k < (prm.draw ?? 2); k++) {
        const c = drawRandomCard([...no, ...cards.map((x) => x.id)], this.players.length);
        cards.push(c);
      }
      this._emit('newCard', { playerIndex: i, cards, together: true });
      const rest = p.cardQueue || []; // 前から 持っていた カード（ピニャ）は なくさない
      const later = [];
      for (const c of cards) {
        const needs = c.place || (c.target && this.opponentsOf(i, c.id).length > 1);
        if (needs) {
          later.push(c);
          continue;
        }
        p.card = { def: c, used: false };
        p.cardQueue = [];
        // 地震・扇風機などで 動き出していても、もう1枚も いっしょに 使う
        const moving = this.phase !== 'aim';
        this.phase = 'aim';
        const r = this.useCard(i, {});
        if (moving && this.phase === 'aim') this._startMotion('settling');
        if (!r.ok) later.push(c); // 使えなかったら 手札に のこす
      }
      later.push(...rest);
      p.card = later.length ? { def: later[0], used: false } : { def, used: true };
      p.cardQueue = later.slice(1);
      if (later.length) this._emit('nextCard', { playerIndex: i, card: later[0], pick: !rest.includes(later[0]) });
    } else if (p.cardQueue?.length) {
      p.card = { def: p.cardQueue.shift(), used: false };
      this._emit('nextCard', { playerIndex: i, card: p.card.def });
    }
    return { ok: true };
  }

  /** とくせいで 決まる 大きさ（ユキダマンの 雪・マトリョの 人形）。ふつうは null */
  _traitSize(e) {
    if (this.raid?.isBoss(e.playerIndex)) return this.raid.sizeOf(); // レイドの ボス：けずれるほど 小さく 軽く
    const t = traitOf(e);
    if (t.id === 'snowball' && Math.abs(e.snow - 1) >= 0.005) return { sizeScale: e.snow, massScale: e.snow * e.snow };
    if (t.id === 'matryoshka' && e.dolls > 0) {
      return { sizeScale: Math.pow(t.shrink ?? 0.8, e.dolls), massScale: Math.pow(t.lighter ?? 0.72, e.dolls) };
    }
    return null;
  }

  /** とくせいの 大きさ × カードの 大きさ を かけ合わせて、体に 反映する */
  _refreshSize(e) {
    const a = this._traitSize(e);
    const b = e.cardSize;
    if (!a && !b) return this._setSize(e, null);
    this._setSize(e, {
      sizeScale: (a?.sizeScale ?? 1) * (b?.sizeScale ?? 1),
      massScale: (a?.massScale ?? 1) * (b?.massScale ?? 1),
    });
  }

  /** カード（ビッグ・ちびっこ・縮めビーム）の 大きさ。prm が null なら 切れて、とくせいの 大きさに もどる */
  _setCardSize(e, prm, turns = 0) {
    e.cardSize = prm ? { sizeScale: prm.sizeScale ?? 1.5, massScale: prm.massScale ?? 1 } : null;
    e.sizeLeft = prm ? turns : 0;
    this._refreshSize(e);
  }

  /** 体の 大きさを 変える（下うけ。ふだんは _refreshSize / _setCardSize を 使う）。prm が null なら元にもどす */
  _setSize(e, prm) {
    const wasStatic = e.body.isStatic;
    if (wasStatic) Body.setStatic(e.body, false);
    if (e.size !== 1) {
      Body.scale(e.body, 1 / e.size, 1 / e.size);
      e.size = 1;
    }
    e.cardMass = 1;
    if (prm) {
      const k = prm.sizeScale ?? 1.5;
      Body.scale(e.body, k, k);
      e.size = k;
      e.cardMass = prm.massScale ?? 1;
    }
    this._applyMass(e);
    if (wasStatic) Body.setStatic(e.body, true);
  }

  _addPencil(x, y, angle, prm) {
    const length = prm.length ?? 150;
    const width = prm.width ?? 14;
    const look = prm.look || 'pencil';
    const body = Bodies.rectangle(x, y, length, width, {
      isStatic: true,
      angle,
      chamfer: { radius: 4 },
    });
    body.label = 'pencil';
    Composite.add(this.engine.world, body);
    this.pencils.push({ body, length, width, look, color: prm.color || null, alive: true, fall: null });
  }

  _pencilEnds(pc) {
    const { x, y } = pc.body.position;
    const c = Math.cos(pc.body.angle) * (pc.length / 2);
    const s = Math.sin(pc.body.angle) * (pc.length / 2);
    return [{ x: x - c, y: y - s }, { x: x + c, y: y + s }];
  }

  // ---- 外れたパーツ・カバー ----
  /** 机の上にころがるもの（パーツ・カバー）を1つ置く */
  _addJunk({ x, y, angle = 0, w, h, color, kind, vx = 0, vy = 0, av = 0, jid }) {
    const body = Bodies.rectangle(x, y, w, h, {
      angle,
      frictionAir: 0.02,
      restitution: 0.4,
      friction: 0.3,
      chamfer: { radius: Math.min(3, Math.min(w, h) / 2 - 0.5) },
    });
    Body.setMass(body, (w * h) / 300); // 小さくて軽い（消しゴムは 4〜5）
    Body.setVelocity(body, { x: vx, y: vy });
    Body.setAngularVelocity(body, av);
    body.label = 'junk';
    Composite.add(this.engine.world, body);
    const j = { jid: jid ?? this._nextJid++, kind, w, h, color, body, alive: true, fall: null };
    this.junk.push(j);
    return j;
  }

  /** ぶつかったときに外れたものを、物理の計算が終わってから机に置く */
  _spawnJunk() {
    const q = this._junkQueue;
    if (!q.length) return;
    this._junkQueue = [];
    for (const d of q) {
      const e = d.from;
      if (!e.alive) continue;
      const p = e.body.position;
      // 当たった相手と反対のがわ（なければ当たったところのほう）に、はじき出す
      let ax = p.x - (d.other ? d.other.body.position.x : d.x);
      let ay = p.y - (d.other ? d.other.body.position.y : d.y);
      if (!d.other) [ax, ay] = [-ax, -ay];
      if (d.toward && d.other) [ax, ay] = [-ax, -ay]; // ダルマン：抜けた段は 相手のほうへ 飛ぶ
      const base = Math.atan2(ay, ax) || 0;
      const w = d.w * e.size;
      const h = d.h * e.size;
      const r = Math.hypot(w, h) / 2;
      let spot = null;
      for (const da of [0.6, -0.6, 1.2, -1.2, 0, 2, -2, Math.PI]) {
        const a = base + da;
        const dist = this.pieceExtent(e) + r + 3;
        const q2 = { x: p.x + Math.cos(a) * dist, y: p.y + Math.sin(a) * dist, a };
        const hit =
          this._allPieces().some((o) => o.alive && o !== e && Math.hypot(o.body.position.x - q2.x, o.body.position.y - q2.y) < this.pieceExtent(o) + r) ||
          this.junk.some((j) => j.alive && Math.hypot(j.body.position.x - q2.x, j.body.position.y - q2.y) < r + Math.hypot(j.w, j.h) / 2);
        if (!hit) {
          spot = q2;
          break;
        }
      }
      if (!spot) continue; // すきまがなければ、こなごなになった（置かない）
      const sp = d.shoot != null ? d.shoot : 1.5 + Math.min(4, e.body.speed * 0.5);
      // 向きと 回り方は、出てくる 場所で きまる（ランダムでは ない。同じ 当たり方なら 同じ ところに 転がる）
      const jSide = Math.sin(spot.a - base) >= 0 ? 1 : -1;
      this._addJunk({
        x: spot.x, y: spot.y, angle: e.body.angle + 0.3 * jSide,
        w, h, color: d.color, kind: d.kind,
        vx: e.body.velocity.x * 0.5 + Math.cos(spot.a) * sp,
        vy: e.body.velocity.y * 0.5 + Math.sin(spot.a) * sp,
        av: 0.12 * jSide,
      });
    }
  }

  /**
   * すりぬけ防止（2026-12-05）。Matter.js は 1コマごとに 重なりを 見る だけなので、速い 消しゴムが
   * うすい もの（鉛筆カード＝太さ 14・小さく なった 相手）を 1コマで 通りこすと、むこうがわへ 抜けて しまう。
   * 速く 動いている 消しゴムの 進む 先を 少しずつ 調べて、「この 1コマで 相手の まん中を 通りこす」ときだけ、
   * 当たる 手前まで 引きもどしてから 進める（速さは そのまま。次の 当たりは いつもの 物理が 計算する）。
   * ふつうの 当たり（まん中を 通りこさない）は 何も 変えない。確かめるのは `node scripts/test-tunnel.mjs`。
   */
  _guardTunnel() {
    const T = PHYSICS.tunnel;
    let all = null;
    for (const e of [...this.erasers, ...this.extras]) {
      const b = e.body;
      if (!e.alive || b.isStatic || b.collisionFilter.mask === 0) continue;
      const dx = b.position.x - b.positionPrev.x;
      const dy = b.position.y - b.positionPrev.y;
      const sp = Math.hypot(dx, dy);
      if (sp < T.minSpeed) continue;
      all ||= Composite.allBodies(this.engine.world);
      let others = all.filter((o) => o !== b && !o.isSensor && Detector.canCollide(b.collisionFilter, o.collisionFilter));
      // もう ふれている 相手は いつもの 物理に まかせる
      const touching = Query.collides(b, others).map((c) => (c.bodyA === b ? c.bodyB : c.bodyA));
      if (touching.length) others = others.filter((o) => !touching.includes(o) && !touching.includes(o.parent));
      if (!others.length) continue;
      const ux = dx / sp;
      const uy = dy / sp;
      // 進む 先を 少しずつ（T.probe px ずつ）調べて、はじめに 重なる 場所を さがす
      let moved = 0;
      let target = null;
      while (moved < sp && !target) {
        const d = Math.min(T.probe, sp - moved);
        Body.translate(b, { x: ux * d, y: uy * d });
        moved += d;
        const c = Query.collides(b, others)[0];
        if (c) target = c.bodyA === b ? c.bodyB : c.bodyA;
      }
      Body.translate(b, { x: -ux * moved, y: -uy * moved });
      if (!target) continue;
      // この 1コマの 終わりに、自分の まん中が 相手の まん中を 通りこして いるか
      const tp = (target.parent || target).position;
      const ahead = (tp.x - (b.position.x + ux * sp)) * ux + (tp.y - (b.position.y + uy * sp)) * uy;
      if (ahead >= 0) continue; // 通りこさない：ふつうの 当たり
      const back = moved + T.overlap - sp; // マイナス＝うしろへ。進んだ あとに ちょうど 少し 重なる
      if (back < 0) Body.translate(b, { x: ux * back, y: uy * back });
    }
  }

  /**
   * 番の おわり：消しゴムどうし（と 鉛筆）が めりこんだ まま 止まって いたら、少しずつ 押して はなす。
   * 物理は ふつう 自分で はなすが、ゆっくり 止まると 数px 重なった まま 残る ことが あった（2026-12-05。CPU戦で 0.2% くらい）。
   * すり抜ける もの（ユウレイ・とうめい・空中）は わざと 重なるので さわらない。
   */
  _unjam() {
    const solid = (e) => e.alive && e.body && !e.airborne && !e.float && !e.ghost && e.body.collisionFilter.mask !== 0;
    const ps = this._allPieces().filter(solid);
    const walls = this.pencils.filter((pc) => pc.alive && pc.body);
    const push = (b, x, y) => !b.isStatic && Body.translate(b, { x, y });
    const inside = this.raid ? this._insidePieces() : [];
    for (let round = 0; round < 8; round++) {
      let moved = false;
      const fix = (a, b) => {
        const c = Matter.Collision.collides(a, b);
        if (!c?.collided || c.depth <= 1) return; // 1px までは ふれている だけ
        let { x: nx, y: ny } = c.normal;
        if (nx * (a.position.x - b.position.x) + ny * (a.position.y - b.position.y) < 0) { nx = -nx; ny = -ny; } // a を b から はなす 向き
        const d = c.depth + 0.5;
        const sa = b.isStatic ? 1 : a.isStatic ? 0 : b.mass / (a.mass + b.mass); // 軽い ほうが 多く 動く
        push(a, nx * d * sa, ny * d * sa);
        push(b, -nx * d * (1 - sa), -ny * d * (1 - sa));
        moved = true;
      };
      for (let i = 0; i < ps.length; i++) {
        for (let j = i + 1; j < ps.length; j++) fix(ps[i].body, ps[j].body);
        for (const w of walls) fix(ps[i].body, w.body);
      }
      if (!moved) break;
    }
    this._keepInside(inside); // レイド：はなした だけで 机から 落ちない
  }
  /** いま 机の 上に いる 駒（空中は のぞく） */
  _insidePieces() {
    return this._allPieces().filter((e) => e.alive && !e.airborne && isInsideDesk(this.desk, e.body.position.x, e.body.position.y));
  }
  /** だれも 弾いて いないのに 押されて 縁から 出た 駒を、縁の すぐ 内がわに もどす */
  _keepInside(pieces) {
    for (const e of pieces) {
      const { x, y } = e.body.position;
      if (e.alive && !isInsideDesk(this.desk, x, y)) Body.setPosition(e.body, clampInside(this.desk, x, y, 2));
    }
  }

  // ---- 時間を進める ----
  step(dt) {
    this.time += dt;
    if (this.phase !== 'over') {
      this._applyTraitsBeforeStep(dt);
      this._applySteer(dt);
      this._applyGrooves(dt);
      this._applySticky();
      this._applyKnight();
      this._applyBoomerang(dt);
      this._applyHop();
      this._applyMolkky();
      this._applySpot();
      this._applyDeskBrake(dt);
      this._applyFloat(dt);
      this._guardTunnel();
      Engine.update(this.engine, dt);
      this._hatchEggs();
      this._spawnJunk();
      this._updateDominoes();
      this._iceTrail();
      this._updateGhosts();
      this._updateAir();
      this.raid?.afterStep(dt);
      this._checkFalls();
    }
    this._updateFalls(dt);

    const fallsDone = [...this.erasers, ...this.debris].every((e) => !e.fall || e.fall.t >= GAME.fallAnimMs);

    if (this.phase === 'moving' || this.phase === 'settling') {
      this._movingMs += dt;
      const moving = [...this._allPieces(), ...this.junk].some(
        (e) =>
          e.alive && !e.body.isStatic &&
          (!!e.float || // ふわっと 浮いている あいだは 番を 終わらせない
            e.body.speed > PHYSICS.stopSpeed ||
            Math.abs(e.body.angularVelocity) > PHYSICS.stopAngularSpeed),
      );
      this._stillFrames = moving ? 0 : this._stillFrames + 1;
      const stopped = this._stillFrames >= PHYSICS.stopFrames || this._movingMs > PHYSICS.maxTurnMs;
      if (stopped && fallsDone) {
        if (this.phase === 'settling') this._resume();
        else this._finishShot();
        if (this.phase === 'aim') this._unjam(); // 番の おわりに すり抜けが もどってから はなす
      }
    } else if (this.phase === 'shrinking' && fallsDone && !this._floating() && !this.raid?.sliding) {
      if (!this._checkOver()) this._advance();
      if (this.phase === 'aim') this._unjam();
    }
  }

  _startMotion(phase) {
    this.phase = phase;
    this._stillFrames = 0;
    this._movingMs = 0;
  }

  // カーブのカード：指でなぞった向きに少しずつ曲げる
  // じしゃくのカード：一番近い相手に向かって少しずつ曲がる
  _applySteer(dt) {
    this._applyHoming(dt);
    const c = this.turn.curve;
    const st = this.turn.steer;
    if (this.phase !== 'moving' || !c || !st || c.budgetMs <= 0) return;
    const e = this.erasers[this.turnIndex];
    if (!e.alive) return;
    this._accelerate(e, st.x * c.accel, st.y * c.accel, dt);
    c.budgetMs -= dt;
  }

  _accelerate(e, ax, ay, dt) {
    const k = dt / BASE_DT;
    const b = e.body;
    let vx = b.velocity.x + ax * k;
    let vy = b.velocity.y + ay * k;
    const sp = Math.hypot(vx, vy);
    const max = kickSpeed(e.maxSpeed * 1.1);
    if (sp > max) {
      vx *= max / sp;
      vy *= max / sp;
    }
    Body.setVelocity(b, { x: vx, y: vy });
  }

  _applyHoming(dt) {
    const h = this.turn.homing;
    if (this.phase !== 'moving' || !h || h.budgetMs <= 0) return;
    const e = this.erasers[this.turnIndex];
    if (!e.alive) return;
    const me = e.body.position;
    let best = null;
    let bestD = Infinity;
    for (const o of this._allPieces()) {
      if (!o.alive || !this.isFoe(e.playerIndex, o.playerIndex)) continue;
      const d = Math.hypot(o.body.position.x - me.x, o.body.position.y - me.y);
      if (d < bestD) {
        best = o;
        bestD = d;
      }
    }
    if (!best) return;
    const ux = (best.body.position.x - me.x) / (bestD || 1);
    const uy = (best.body.position.y - me.y) / (bestD || 1);
    this._accelerate(e, ux * h.accel, uy * h.accel, dt);
    h.budgetMs -= dt;
  }

  // ---- とくせい ----
  // ぶつかったときに決めた「すいこむ」「はね返す」を、つぎのコマで反映する。ブルブルのしんどうもここ
  _applyTraitsBeforeStep(dt) {
    for (const e of this._allPieces()) {
      if (!e.alive || e.body.isStatic) {
        // 重りで 動かない 間（や 落ちた あと）に 当てられた 分は ここで 捨てる。
        // 残して おくと、動ける ように なった とたんに 勝手に 動いたり、次に 弾く 強さが 変わったり する
        e.absorbNext = 0;
        e.weakNext = 0;
        e.pushNext = null;
        e.spinNext = null;
        e.hitScale = 0;
        e.hitFrom = 0;
        continue;
      }
      const b = e.body;
      if (
        e.spinNext &&
        this.time >= e.spinNext.at &&
        (this.time >= e.spinNext.until || !Matter.Collision.collides(b, e.spinNext.from)?.collided)
      ) {
        // 回転で 当てられた：回転が うつって、よこへ はじかれる（当てた 相手と はなれてから）
        Body.setAngularVelocity(b, b.angularVelocity + e.spinNext.w);
        Body.setVelocity(b, { x: b.velocity.x + e.spinNext.x, y: b.velocity.y + e.spinNext.y });
        e.spinNext = null;
      }
      // カバー・パーツが 外れた：当たり判定の 形を 今の 絵に 合わせる（ぶつかりの 計算の 途中では 変えない）
      if (e.outlineDirty) {
        e.outlineDirty = false;
        this._refreshOutline(e);
      }
      if (e.hitScale) {
        // 当たり方（まん中・はし・回転）で 押される 強さが かわる。
        // 押される きょりは 前の まさつの ときと 同じに する：かわいた まさつでは「速さが 半分だと きょりは 4分の1」に なって
        // 重い ものが 強く なりすぎる ので、当てた 側の 速さ（hitFrom）との 割合を 前の 数字の 上で かけて、今の 速さに もどす
        const sp = b.speed;
        if (sp > 0) {
          const from = e.hitFrom || 0;
          const old = from > sp ? (sp / from) * unkickSpeed(from) : unkickSpeed(sp);
          const r = kickSpeed(old * e.hitScale) / sp;
          Body.setVelocity(b, { x: b.velocity.x * r, y: b.velocity.y * r });
        }
        e.hitScale = 0;
        e.hitFrom = 0;
      }
      if (e.absorbNext || e.weakNext) {
        // とくせいの「いきおいを 吸う・よく 飛ぶ」も、前の 数字の 上で かける（きょりの 変わり方が 前と 同じ）
        // absorbNext＝当てられた 側の とくせい、weakNext＝当てた 側の「当てる 力が 弱い」。両方 あれば かけ合わせる
        // （同じ 入れ物に 入れると、どちらの 消しゴムが 先に 作られたかで 片方が 消えて いた）
        const k = (e.absorbNext || 1) * (e.weakNext || 1);
        const sp = b.speed;
        const r = sp > 0 ? kickSpeed(unkickSpeed(sp) * k) / sp : k;
        Body.setVelocity(b, { x: b.velocity.x * r, y: b.velocity.y * r });
        Body.setAngularVelocity(b, b.angularVelocity * k);
        e.absorbNext = 0;
        e.weakNext = 0;
      }
      if (e.pushNext) {
        // 「押す 速さ」は 前の まさつで 決めた 数字なので、同じ きょりだけ 押せる ように 換算する
        const pl = Math.hypot(e.pushNext.x, e.pushNext.y);
        const kk = pl > 0 ? kickSpeed(pl, b.speed) / pl : 1;
        Body.setVelocity(b, { x: b.velocity.x + e.pushNext.x * kk, y: b.velocity.y + e.pushNext.y * kk });
        e.pushNext = null;
      }
    }
    // ブルブル：弾いたあと、止まりかけても少し前に進む
    const cur = this.erasers[this.turnIndex];
    const t = traitOf(cur);
    if (this.phase === 'moving' && cur.alive && t.id === 'vibrate' && this.time - this.turn.flickAt < (t.ms ?? 900)) {
      const sp = cur.body.speed;
      if (sp > 0.15 && sp < 5) {
        const ux = cur.body.velocity.x / sp;
        const uy = cur.body.velocity.y / sp;
        this._accelerate(cur, ux * (t.accel ?? 0.12), uy * (t.accel ?? 0.12), dt);
      }
    }
    const k = dt / BASE_DT;
    const motion = this.phase === 'moving' || this.phase === 'settling';
    for (const e of this._allPieces()) {
      if (!e.alive || e.body.isStatic) continue;
      // つらぬき：当てたあとも いきおいを たもつ
      if (e.pierceUntil > this.time && e.pierceDir) {
        const left = (e.pierceUntil - this.time) / (e.pierceMs || 600);
        // pierceSpeed は「前の まさつでの 数字」。同じ きょりだけ 進む 今の 速さに 換算して たもつ
        let want = kickSpeed(e.pierceSpeed * (e.pierceKeep || 0.9) * (0.4 + 0.6 * left));
        if (e.pierceEdge > 0) {
          // カードの 貫き：ふちの 手前で 止まれる 速さまでしか たもたない（押しながら 自分も 落ちる のを ふせぐ）
          const room = distanceToEdge(this.desk, e.body.position.x, e.body.position.y, e.pierceDir.x, e.pierceDir.y) - e.pierceEdge;
          want = Math.min(want, Math.sqrt(Math.max(0, 2 * PHYSICS.kineticDecel * this.desk.frictionScale * room)));
        }
        if (e.body.speed < want) Body.setVelocity(e.body, { x: e.pierceDir.x * want, y: e.pierceDir.y * want });
      }
      // ショウジョウヅツ：自分で弾いて 転がっているあいだは 向きが かわらない（転がる向きに まっすぐ）
      // 当てられたときは ふつうに動く
      if (traitOf(e).id === 'tube' && e.body.speed > 0.2 && this.phase === 'moving' && e.playerIndex === this.turnIndex) {
        const [ux, uy] = this._tubeDir(e, e.body.velocity.x, e.body.velocity.y);
        const along = e.body.velocity.x * ux + e.body.velocity.y * uy;
        Body.setVelocity(e.body, { x: ux * along, y: uy * along });
        Body.setAngularVelocity(e.body, 0);
      }
      // かたむき：動いている消しゴムは 低いほうへ すこし すべる（クロケシは へいき）
      if (this.tilt && motion && e.body.speed > 0.3 && !this._guarded(e, -1)) {
        const a = this.tilt.drift * k;
        Body.setVelocity(e.body, { x: e.body.velocity.x + this.tilt.x * a, y: e.body.velocity.y + this.tilt.y * a });
      }
      // ブラックホール：近くで 動いている消しゴムを すいよせる
      const bh = this.blackHole;
      if (bh && motion && e.body.speed > 0.2) {
        const dx = bh.x - e.body.position.x;
        const dy = bh.y - e.body.position.y;
        const d = Math.hypot(dx, dy);
        if (d < bh.R && d > 1) {
          const a = bh.pull * (1 - d / bh.R) * k;
          Body.setVelocity(e.body, { x: e.body.velocity.x + (dx / d) * a, y: e.body.velocity.y + (dy / d) * a });
        }
      }
      const et = traitOf(e);
      // ロケッター：ブースト中は まっすぐ 加速する（回らない）
      if (e.boostUntil > this.time) {
        const sp = e.body.speed;
        if (sp > 0.5) {
          const a = (et.accel ?? 0.32) * k;
          const v2 = Math.min(kickSpeed(e.maxSpeed * 1.35), sp + a) / sp;
          Body.setVelocity(e.body, { x: e.body.velocity.x * v2, y: e.body.velocity.y * v2 });
        }
        Body.setAngularVelocity(e.body, 0);
      }
      // キョウリュウ：当てたすこしあとに、しっぽで もう1回 押す
      if (e.tailTarget && this.time >= e.tailAt) {
        const o = e.tailTarget;
        e.tailTarget = null;
        if (o.alive && !o.body.isStatic) {
          const dx = o.body.position.x - e.body.position.x;
          const dy = o.body.position.y - e.body.position.y;
          const d = Math.hypot(dx, dy) || 1;
          const p = kickSpeed(et.push ?? 3.2, o.body.speed);
          Body.setVelocity(o.body, { x: o.body.velocity.x + (dx / d) * p, y: o.body.velocity.y + (dy / d) * p });
          this._emit('trait', { type: et.id === 'kendama' ? 'kendama' : 'tail', playerIndex: e.playerIndex, x: o.body.position.x, y: o.body.position.y });
        }
      }
      // 緑の スピナー：回りながら 動いている 間、近くの 相手を 風で 少しずつ 押す
      if (et.id === 'spinner' && et.color === 'green' && motion && e.body.speed > 0.5 && this._spinning(e)) {
        const R = et.range ?? 110;
        for (const o of this._allPieces()) {
          if (!o.alive || !this.isFoe(e.playerIndex, o.playerIndex) || o.body.isStatic) continue;
          const dx = o.body.position.x - e.body.position.x;
          const dy = o.body.position.y - e.body.position.y;
          const d = Math.hypot(dx, dy);
          if (d > R || d < 1) continue;
          const a = (et.wind ?? 0.05) * (1 - d / R) * k;
          Body.setVelocity(o.body, { x: o.body.velocity.x + (dx / d) * a, y: o.body.velocity.y + (dy / d) * a });
        }
      }
      // ジシャクン：近くを動いている相手を、すこし 引きよせる
      // （3.5秒を すぎたら 引かない。引きあって いつまでも 止まらない ことが あったため）
      if (et.id === 'magnet' && (this.phase === 'moving' || this.phase === 'settling') && this._movingMs < (et.maxMs ?? 3500)) {
        const R = et.range ?? 150;
        for (const o of this._allPieces()) {
          if (!o.alive || !this.isFoe(e.playerIndex, o.playerIndex) || o.body.isStatic || o.body.speed < 0.4) continue;
          const dx = e.body.position.x - o.body.position.x;
          const dy = e.body.position.y - o.body.position.y;
          const d = Math.hypot(dx, dy);
          if (d > R || d < 1) continue;
          const a = (et.accel ?? 0.12) * (1 - d / R) * k;
          Body.setVelocity(o.body, { x: o.body.velocity.x + (dx / d) * a, y: o.body.velocity.y + (dy / d) * a });
        }
      }
    }
  }

  // ねりけしの ねばねばが きかない とき：自分（レイドでは 味方も）の ねばねば・ボスの うでに とばされた とき・
  // ボスが みんなに 押されて いる とき（ボスの 番の ダッシュだけ 止まりやすい）
  _offNeba(e, z) {
    if (!this.isFoe(z.by, e.playerIndex)) return true;
    if (e.unstuck && this.turnIndex === z.by) return true;
    return !!this.raid?.isBoss(e.playerIndex) && this.turnIndex !== e.playerIndex;
  }

  // チョークの 粉で すべらない とき：自分（レイドでは 味方も）が まいた 粉・ボスの 番（ダッシュで 自分が 落ちない ように。
  // ひとふきで とぶ 長さは 技の ほうで 決める＝予告と 同じに なる）。ボスの 粉でも、みんなの 番に 押されると ボスも すべる
  _offChalk(e, z) {
    return this.raid?.isBoss(z.by) ? this.turnIndex === z.by : !this.isFoe(z.by, e.playerIndex);
  }

  // その場所のすべりやすさ（ワックスがけの中は小さくなる。クロケシは相手のワックスがきかない）
  _localFriction(e) {
    const { x, y } = e.body.position;
    let lo = 1; // つるつる（ワックス・こおり）
    let hi = 1; // ざらざら（けしくず）
    for (const z of this.waxZones) {
      if (!z.stage && this._guarded(e, z.owner)) continue; // 机の しかけは クロケシにも きく
      if ((z.kind === 'ice' || z.kind === 'milk') && z.by === e.playerIndex) continue; // アイスケシ・ギュウニュウは 自分の こおり・牛乳では すべらない
      if (z.kind === 'neri' && this._offNeba(e, z)) continue;
      if (z.kind === 'chalk' && this._offChalk(e, z)) continue;
      if ((z.kind === 'sugar' || z.kind === 'pebble') && z.by === e.playerIndex && z.turn === this.turnCount) continue; // アゲパン：いま まいている 砂糖では 止まらない
      if (!this._inZone(z, x, y)) continue;
      if (z.scale < 1) lo = Math.min(lo, z.scale);
      else hi = Math.max(hi, z.scale);
    }
    return lo * hi;
  }

  // 机とのこすれ：速さから毎コマ一定量を引く（遅くなるとピタッと止まる）
  // 回転していると、進む向きが少し曲がる
  _applyDeskBrake(dt) {
    const k = dt / BASE_DT;
    for (const e of this._allPieces()) {
      if (!e.alive || e.body.isStatic) continue;
      const b = e.body;
      const t = traitOf(e);
      // ワックスがけ・すべりどめ・とくせい（ブレーキ・ふんばり）・カバーやパーツ
      let local = this._localFriction(e) * (e.grip || 1) * e.frictionMul;
      if (t.id === 'brake') local *= t.scale ?? 1;
      if (t.slide && t.id !== 'crown' && t.id !== 'glow') local *= t.slide; // キンメダル・ハナマルン・ショウジョウヅツ
      if (t.id === 'crown') {
        // オウカン：縁の近くでは トゲで 粘る。それ以外は よく転がる
        local *= edgeClearance(this.desk, b.position.x, b.position.y) < (t.range ?? 50) ? t.grip ?? 4 : t.slide ?? 0.8;
      }
      if (e.toppleUntil > this.time) local *= t.rollSlide ?? 0.55; // トロフィン・ギュウニュウ：倒れて 転がっている
      if (e.kiteUntil > this.time) local *= t.glide ?? 0.55; // カゼダコ：風に 乗って ふわっと
      if (e.brushUntil > this.time) local *= t.brushSlide ?? 0.35; // カーリン：ブラシで こすって のびる
      if (t.id === 'shagai') local *= this._shagaiFace(e).brake ?? 1; // シャガイン：馬は 速い
      if ((t.id === 'petanque' || t.id === 'homerun') && this._isShooter(e)) local *= t.ownSlide ?? 1.3; // ペタン：重い玉・ホームラン：バットが 重い
      if (t.id === 'beanbag' && this._isShooter(e)) local *= t.ownSlide ?? 1.6; // オテダマ：重くて 遠くまで 進めない
      if (t.id === 'kendama' && b.speed > 0.3 && edgeClearance(this.desk, b.position.x, b.position.y) < (t.edge ?? 30)) {
        // ケンダマン：縁の近くでは 玉に 引っぱられて 外へ
        const d = Math.hypot(b.position.x, b.position.y) || 1;
        const pl = (t.pull ?? 0.12) * k;
        Body.setVelocity(b, { x: b.velocity.x + (b.position.x / d) * pl, y: b.velocity.y + (b.position.y / d) * pl });
      }
      if (t.id === 'steam' && edgeClearance(this.desk, b.position.x, b.position.y) < (t.edge ?? 55)) {
        // ミソシル：縁の近くでは おわんが くるくる回って すべる
        local *= t.edgeSlide ?? 0.75;
        if (b.speed > 0.3) Body.setAngularVelocity(b, b.angularVelocity + (t.edgeSpin ?? 0.01) * k * (b.angularVelocity < 0 ? -1 : 1));
      }
      if (t.id === 'edgeGrip' && edgeClearance(this.desk, b.position.x, b.position.y) < (t.range ?? 45)) {
        local *= t.scale ?? 3.5;
      }
      if (t.id === 'spinner') {
        if (t.spinSlide && this._spinning(e)) local *= t.spinSlide; // 青：回っていると よく すべる
        if (t.color === 'yellow' && e.dashEnd && this.time > e.dashEnd && this._isShooter(e)) local *= t.afterBrake ?? 1.7; // 黄：すぐ 遅くなる
      }
      if (e.frozen) local *= e.frozen; // 白の スピナーに こおらされた
      // ---- 机との まさつ（かわいた まさつ。数字は physics.js の kineticDecel・frictionAir・spin）----
      const S = PHYSICS.spin;
      // 玉：おそく なると ブレーキが ゆるんで、ゆっくり 転がって 止まる（進む ほうだけ。回転の ブレーキは そのまま）。
      // ただし 外から 押され つづけて いて おそく ならない とき（傾きの カード・風 など）は ゆるめない。
      // ゆるめた ブレーキより 押す 力の ほうが 強いと、いつまでも 止まらなく なる（傾きで 9秒 転がり つづけた）
      let rolling = false;
      if (e.rolls) {
        const sp = b.speed;
        const prev = e.rollPrev ?? 0;
        e.rollPrev = sp;
        if (sp > prev + 0.4) {
          // 弾いた・ぶつかった（急に 速く なった）→ また 転がる
          e.rollStall = 0;
          e.rollGrip = false;
        } else if (sp > 0.02 && sp >= prev - 0.001) {
          if ((e.rollStall = (e.rollStall || 0) + 1) >= 4) e.rollGrip = true; // 4コマ つづけて おそく ならない＝押されて いる
        } else if (e.rollStall > 0) e.rollStall--;
        rolling = !e.rollGrip;
      }
      const ease = rolling ? rollEase(b.speed) : 1;
      b.frictionAir = Math.min(0.5, e.baseFrictionAir * local * ease);
      const brake = k * this.desk.frictionScale * local * (e.baseBrake ?? 1);

      let vx = b.velocity.x;
      let vy = b.velocity.y;
      const w = b.angularVelocity;
      const s = Math.hypot(vx, vy);
      if (s > 0.2 && Math.abs(w) > 0.001) {
        const a = S.curve * w * k;
        const c = Math.cos(a);
        const sn = Math.sin(a);
        [vx, vy] = [vx * c - vy * sn, vx * sn + vy * c];
      }
      // すべりと 回転は 机の まさつを 分け合う（実物と 同じ）：
      //   速く 回って いるほど 進む ほうの ブレーキが へり（よく すべる）、
      //   速く すべって いるほど 回転の ブレーキが へる（すべって いる 間は 回りつづけ、止まる ころに 回転も 止まる）
      const R = this._spinRadius(b);
      const rim = Math.abs(w) * R; // 回って いる ふちの 速さ
      if (s > 0) {
        const share = rim > 0 ? s / Math.hypot(s, rim * (S.glide ?? 0)) : 1;
        const dec = PHYSICS.kineticDecel * brake * share;
        const r = Math.max(0, s - (rolling ? rollBrake(dec, s, k) : dec)) / s;
        Body.setVelocity(b, { x: vx * r, y: vy * r });
      }
      if (w !== 0) {
        // Matter.js は 回転にも frictionAir を かけるので、その分は 打ち消す（回転の ブレーキは 下の 1つだけ）
        const keep = 1 / (1 - b.frictionAir);
        const share = rim / Math.hypot(rim, s * (S.slideEase ?? 0));
        const size = S.sizeRef / Math.max(S.sizeMin, Math.min(S.sizeMax, R)); // 小さい ものほど 早く 止まる
        const drag = S.friction * size * brake * share * (t.id === 'spinny' ? t.spinFriction ?? 1 : 1);
        Body.setAngularVelocity(b, Math.sign(w) * Math.max(0, Math.abs(w) - drag) * keep);
      }
    }
    // 外れたパーツ・カバーも、こすれて止まる（ワックスの上はよくすべる）
    for (const j of this.junk) {
      if (!j.alive) continue;
      const b = j.body;
      const brake = k * this.desk.frictionScale * this._localFriction(j) * 0.6; // 小さくて 軽い パーツは 消しゴムより すべる
      const s = b.speed;
      if (s > 0) {
        const r = Math.max(0, s - PHYSICS.kineticDecel * brake) / s;
        Body.setVelocity(b, { x: b.velocity.x * r, y: b.velocity.y * r });
      }
      const w = b.angularVelocity;
      if (w !== 0) Body.setAngularVelocity(b, Math.sign(w) * Math.max(0, Math.abs(w) - PHYSICS.spin.friction * brake));
    }
  }

  /** 回る ときの 大きさ（まん中から「回る ふち」までの 長さ）。形と 大きさから きまる（丸なら 半径と 同じ） */
  _spinRadius(body) {
    // Matter.js は 回りにくさ（inertia）を 本当の 4倍に して 持って いるので、もどして 計算する
    return Math.sqrt(body.inertia / (2 * body.mass));
  }

  _onCollision(ev) {
    for (const pair of ev.pairs) {
      const a = pair.bodyA;
      const b = pair.bodyB;
      pair.restitution = Math.min(restOf(a), restOf(b)); // やわらかい ほうで きまる
      // 当たりの 強さ：速い ほうの 速さ。とくせい・ゆれ・音の 分かれ目は「前の まさつでの 数字」で 決めて あるので、もどして 使う
      const power = unkickSpeed(Math.max(a.speed || 0, b.speed || 0));
      if (power < 1.2) {
        // レイド：そっと ふれた だけ でも ボスは 少し けずれる
        const at = pair.collision?.supports?.[0] || a.position;
        if (this.raid) this.raid.onHit(a.plugin?.piece, b.plugin?.piece, power, false, at.x, at.y, pair.collision?.normal);
        continue;
      }
      // 当たった 場所：面と 面で 当たった ときは 2点の まん中（片方の 角だけ だと、まっすぐ 当たっても ずれて 見える）
      const sups = pair.collision?.supports || [];
      const nSup = Math.min(pair.collision?.supportCount ?? sups.length, sups.length);
      let x = (a.position.x + b.position.x) / 2;
      let y = (a.position.y + b.position.y) / 2;
      if (nSup >= 2 && sups[0] && sups[1]) {
        x = (sups[0].x + sups[1].x) / 2;
        y = (sups[0].y + sups[1].y) / 2;
      } else if (nSup >= 1 && sups[0]) {
        x = sups[0].x;
        y = sups[0].y;
      }
      // とくせい
      const pa = a.plugin?.piece;
      const pb = b.plugin?.piece;
      // 置物・鉛筆などに 当たって はね返る ときも、はね返った あとに 進む きょりを 前の まさつの ときと 同じに する
      // （hitFrom＝ぶつかる 前の 自分の 速さ。つぎの コマで _applyTraitsBeforeStep が 換算する）
      for (const [p, body, wall] of [[pa, a, b], [pb, b, a]]) {
        if (!p || !wall.isStatic || body.isStatic) continue;
        p.hitScale = p.hitScale || 1;
        p.hitFrom = Math.max(p.hitFrom || 0, body.speed || 0);
      }
      // ドミノン：ドミノに 当たったら 倒れる
      if (a.plugin?.domino && pb) this._dominoHit(a, pb);
      if (b.plugin?.domino && pa) this._dominoHit(b, pa);
      // 守りのとくせい（ニンジャ・ユウレイ・カガミン）・ふでばこ：ぶつかったこと自体を なかったことにする
      if (pa && pb && (this._defend(pair, pa, pb, power) || this._defend(pair, pb, pa, power))) continue;
      // 当たり方（まん中・はし・回転）で 押す 力と 回り方が きまる（ランダムでは ない）
      const how = this._hitTransfer(a, b, x, y, power);
      if (pa && pb && this.phase === 'moving') this._cardHit(pair, pa, pb);
      if (pa && pb) this.raid?.onHit(pa, pb, power, how.just, x, y, pair.collision?.normal);
      // 弾いた人の 消しゴムが 相手に 当たった（CPU の カーブが「当たった あと」を 知る ため）
      if (pa && pb && this.phase === 'moving' && this.isFoe(pa.playerIndex, pb.playerIndex) && (pa.playerIndex === this.turnIndex || pb.playerIndex === this.turnIndex)) this.turn.hitFoe = true;
      if (pa) this._traitHit(pa, pb, power, x, y);
      if (pb) this._traitHit(pb, pa, power, x, y);
      this._emit('hit', { x, y, power, pencil: a.label === 'pencil' || b.label === 'pencil', just: how.just, spun: how.spun });
    }
  }

  /**
   * 当たり方による 威力の 差（a と b が (x, y) で ぶつかった。ぶつかる 前の 速さ・回転で 計算する）
   * ・速い ほうが「当てた 側」、おそい ほうが「当てられた 側」。
   * ・まん中を まっすぐ つくと 押す 力が 最大（centerPower）、はしに 当たるほど 弱い（edgePower）。
   * ・当てた 側が 回っていると、押す 力は へる（spinPushLoss）が、相手に 回転が うつり（spinTransfer）、よこへ はじく（spinThrow）。
   * @returns { just: まん中を 強く ついた, spun: 回転で 当てた }
   */
  _hitTransfer(a, b, x, y, power) {
    const H = PHYSICS.hit;
    const [st, tg] = (a.speed || 0) >= (b.speed || 0) ? [a, b] : [b, a];
    const wSt = st.angularVelocity || 0; // ぶつかる 前の 回転（_spinHit が かえる 前に 読む）
    const stV = { x: st.velocity.x - tg.velocity.x, y: st.velocity.y - tg.velocity.y };
    // それぞれが くるっと 回る・回りながら 当たって 自分が それる
    this._spinHit(a, b, x, y, power);
    this._spinHit(b, a, x, y, power);
    const out = { just: false, spun: false };
    const tp = tg.plugin?.piece;
    if (!H || !tp || tg.isStatic || tg.label !== 'eraser' || st.label !== 'eraser' || !st.plugin?.piece) return out;
    // まん中の 近さ：当たった 場所が、ぶつかってきた 向きの 線から どれだけ ずれているか（1 が ど真ん中）
    const rx = x - tg.position.x;
    const ry = y - tg.position.y;
    const rl = Math.hypot(rx, ry);
    const vl = Math.hypot(stV.x, stV.y);
    if (rl < 1e-6 || vl < 1e-6) return out;
    const lever = Math.abs((rx * stV.y - ry * stV.x) / (rl * vl));
    const center = 1 - Math.min(1, lever);
    // 当てた 側の 回転（いちばん 速い 回転を 1 として）
    const spin = Math.min(1, Math.abs(wSt) / PHYSICS.spin.maxAngular);
    let scale = (H.edgePower + (H.centerPower - H.edgePower) * center) * (1 - H.spinPushLoss * spin);
    scale = Math.max(H.minScale, Math.min(H.maxScale, scale));
    tp.hitScale = Math.max(H.minScale, Math.min(H.maxScale, (tp.hitScale || 1) * scale));
    tp.hitFrom = Math.max(tp.hitFrom || 0, st.speed || 0); // 当てた 側の ぶつかる 前の 速さ
    // 弱い 当たり（はし・回転）では、当てた 側の 勢いも 同じだけ へる（そのまま 追いかけて もう1回 押して しまわないように）
    const sp = st.plugin.piece;
    if (scale < 1) sp.hitScale = Math.max(H.minScale, (sp.hitScale || 1) * scale);
    // 当てた 側が ぶつかった あとに 進む きょりも、前の まさつの ときと 同じに する（強く 当てると 自分も 前へ 出る）
    sp.hitScale = sp.hitScale || 1;
    sp.hitFrom = Math.max(sp.hitFrom || 0, st.speed || 0);
    if (spin > 0.05) {
      // 回転が うつる：相手は 逆向きに 回る（歯車と 同じ）。こすれて 相手を よこへ はじく。
      // ぶつかった しゅんかんは まだ くっついているので、少し はなれてから きかせる（spinDelayMs）
      const sx = x - st.position.x;
      const sy = y - st.position.y;
      tp.spinNext = {
        from: st, // この 相手と はなれてから きかせる
        at: this.time + (H.spinDelayMs ?? 0),
        until: this.time + 500,
        w: -wSt * H.spinTransfer,
        x: -sy * wSt * H.spinThrow,
        y: sx * wSt * H.spinThrow,
      };
    }
    out.just = center >= H.justCenter && spin < 0.2 && power >= H.justPower;
    out.spun = spin >= 0.35 && power >= 3;
    return out;
  }

  /**
   * ぶつかった ときの 回転（body が other と (x, y) で ぶつかった。ぶつかる 前の 速さで 計算する）
   * 1. くるっと 回る：当たった 場所が まん中から ずれているほど 大きく 回る。まん中を まっすぐ つかれたら 回らない。
   *    向きは 当たった 場所と ぶつかってきた 向きで きまる（同じ 当たり方なら いつも 同じ）
   * 2. 回りながら ぶつかると、こすれて 自分が よこへ それる（回転が 速いほど 大きく）。回転は へる
   */
  _spinHit(body, other, x, y, power) {
    if (body.isStatic || body.label !== 'eraser') return;
    const S = PHYSICS.spin;
    const rx = x - body.position.x;
    const ry = y - body.position.y;
    const rl = Math.hypot(rx, ry);
    if (rl < 1e-6) return;
    const nx = rx / rl; // まん中 → 当たった 場所
    const ny = ry / rl;
    const w0 = body.angularVelocity;
    // 2. 回りながら ぶつかった：よこへ それる（当たった 場所の 表面の 動きと 反対へ）
    const piece = body.plugin?.piece;
    if (piece && Math.abs(w0) > 0.03 && (S.hitDeflect ?? 0) > 0) {
      const surf = w0 * rl * S.hitDeflect; // 表面の 速さ × きき方
      const cur = piece.pushNext || { x: 0, y: 0 };
      piece.pushNext = { x: cur.x + ny * surf, y: cur.y - nx * surf };
    }
    // 1. くるっと 回る：ぶつかってきた 向き（相手から 見た 速さ）と、当たった 場所の ずれ
    const vx = other.velocity.x - body.velocity.x;
    const vy = other.velocity.y - body.velocity.y;
    const vl = Math.hypot(vx, vy);
    const lever = vl > 1e-6 ? (nx * vy - ny * vx) / vl : 0; // -1〜1（0 は まん中を まっすぐ）
    const kick = S.hitKick * Math.min(1, power / 15) * lever;
    Body.setAngularVelocity(body, w0 * (Math.abs(w0) > 0.03 ? S.hitSpinKeep ?? 1 : 1) + kick);
  }

  /**
   * e が相手 o に当てられたときの、1回だけの守り。使ったら true（このぶつかりは なかったことになる）
   * ニンジャケシ：よこへ よける／ユウレイケシ：この番のあいだ すりぬける／カガミン：力を そのまま返す
   */
  _defend(pair, e, o, power) {
    // ふでばこ（カード）：1回だけ 当たりを ふせぐ
    if (e.shield && e.alive && this.isFoe(e.playerIndex, o.playerIndex) && o.body.speed > e.body.speed + 0.3 && power >= 1.5) {
      e.shield = false;
      pair.isActive = false;
      const b = findCard('pencase')?.params?.bounce ?? 0.35;
      Body.setVelocity(o.body, { x: -o.body.velocity.x * b, y: -o.body.velocity.y * b });
      Body.setVelocity(e.body, { x: 0, y: 0 });
      // はなれるまで すりぬけて、おしこまれないようにする
      e.ghost = true;
      e.ghostEnd = true;
      e.body.collisionFilter.mask = 0;
      this._emit('cardFx', { type: 'shield', playerIndex: e.playerIndex, x: e.body.position.x, y: e.body.position.y });
      return true;
    }
    const t = traitOf(e);
    if (!['dodge', 'ghost', 'mirror', 'homerun'].includes(t.id) || e.defUsed || !e.alive) return false;
    if (!this.isFoe(e.playerIndex, o.playerIndex) || power < (t.minPower ?? 2.5)) return false;
    if (o.body.speed <= e.body.speed + 0.3) return false; // 当てられたほうのときだけ
    e.defUsed = true;
    pair.isActive = false; // このぶつかりは なし
    const p = { x: e.body.position.x, y: e.body.position.y };
    if (t.id === 'dodge') {
      // 相手の進む向きと 直角に よける（机の外や ほかの消しゴムの上には よけない）
      const sp = o.body.speed || 1;
      const nx = -o.body.velocity.y / sp;
      const ny = o.body.velocity.x / sp;
      const d = this.pieceExtent(e) * 2 + this.pieceExtent(o) * 0.6;
      let spot = null;
      for (const s of [1, -1, 1.5, -1.5]) {
        const q = { x: p.x + nx * d * s, y: p.y + ny * d * s };
        if (!isInsideDesk(this.desk, q.x, q.y) || edgeClearance(this.desk, q.x, q.y) < this.pieceExtent(e)) continue;
        const busy = this._allPieces().some(
          (x) => x.alive && x !== e && Math.hypot(x.body.position.x - q.x, x.body.position.y - q.y) < this.pieceExtent(x) + this.pieceExtent(e) + 4,
        );
        if (!busy) {
          spot = q;
          break;
        }
      }
      if (spot) Body.setPosition(e.body, spot);
      // よけきれないときも、こんかいは 動かない
      Body.setVelocity(e.body, { x: 0, y: 0 });
      // 相手は そのまま まっすぐ 進むので、すりぬけさせる
      e.ghost = true;
      e.ghostEnd = true;
      e.body.collisionFilter.mask = 0;
      this._emit('trait', { type: 'dodge', playerIndex: e.playerIndex, x: p.x, y: p.y, x2: e.body.position.x, y2: e.body.position.y });
    } else if (t.id === 'ghost') {
      e.ghost = true;
      e.body.collisionFilter.mask = 0; // この番のあいだ、なににも ぶつからない
      Body.setVelocity(e.body, { x: 0, y: 0 });
      this._emit('trait', { type: 'ghost', playerIndex: e.playerIndex, x: p.x, y: p.y });
    } else {
      const r = t.reflect ?? 1;
      Body.setVelocity(o.body, { x: -o.body.velocity.x * r, y: -o.body.velocity.y * r });
      Body.setVelocity(e.body, { x: 0, y: 0 });
      this._emit('trait', { type: t.id === 'homerun' ? 'homerun' : 'mirror', playerIndex: e.playerIndex, x: p.x, y: p.y }); // ホームラン：バットで 打ち返す
    }
    return true;
  }

  /** つらぬき・ボウリング（カード）のぶつかり */
  _cardHit(pair, a, b) {
    const shooter = this.turnIndex;
    // つらぬき：弾いた消しゴムが 相手に当たっても いきおいが へらない
    if (this.turn.pierce) {
      for (const [me, o] of [[a, b], [b, a]]) {
        if (me.playerIndex !== shooter || o.playerIndex === shooter || me.pierceUntil > this.time) continue;
        const sp = me.body.speed;
        if (sp < 1) continue;
        me.pierceSpeed = unkickSpeed(sp);
        me.pierceDir = { x: me.body.velocity.x / sp, y: me.body.velocity.y / sp };
        me.pierceMs = (findCard('pierce')?.params?.ms ?? 600) * (PHYSICS.holdTime ?? 1);
        me.pierceKeep = findCard('pierce')?.params?.keep ?? 0.9;
        me.pierceEdge = findCard('pierce')?.params?.edgeStop ?? 0;
        me.pierceUntil = this.time + me.pierceMs;
        this._emit('cardFx', { type: 'pierce', playerIndex: shooter, x: o.body.position.x, y: o.body.position.y });
      }
    }
    // ショウジョウヅツ：通り道の相手を まとめて押す（当たっても いきおいが へりにくい）
    for (const [me, o] of [[a, b], [b, a]]) {
      const t = traitOf(me);
      if (t.id !== 'tube' || me.playerIndex !== shooter || o.playerIndex === shooter) continue;
      const sp = me.body.speed;
      if (sp < 1) continue;
      me.pierceSpeed = Math.max(unkickSpeed(sp), me.pierceUntil > this.time ? me.pierceSpeed * 0.85 : 0);
      me.pierceDir = { x: me.body.velocity.x / sp, y: me.body.velocity.y / sp };
      me.pierceMs = (t.ms ?? 450) * (PHYSICS.holdTime ?? 1);
      me.pierceKeep = t.keep ?? 0.85;
      if (!this.turn.pierce) me.pierceEdge = 0; // とくせいの 貫きは ふちでも 止まらない
      me.pierceUntil = this.time + me.pierceMs;
    }
    // ボウリング：当てられた相手が ほかの相手に当たると、力が そのまま うつる
    if (this.turn.bowling && a.playerIndex !== shooter && b.playerIndex !== shooter) {
      const [fast, slow] = a.body.speed >= b.body.speed ? [a, b] : [b, a];
      if (fast.body.speed > slow.body.speed + 1 && !slow.body.isStatic) {
        pair.isActive = false;
        Body.setVelocity(slow.body, { x: fast.body.velocity.x, y: fast.body.velocity.y });
        Body.setVelocity(fast.body, { x: fast.body.velocity.x * 0.08, y: fast.body.velocity.y * 0.08 });
        this._emit('cardFx', { type: 'bowling', playerIndex: shooter, x: slow.body.position.x, y: slow.body.position.y });
      }
    }
  }

  /** ジャンプ中なら、着地できるか（だれとも重なっていなければ 着地） */
  _updateAir() {
    for (const e of this._allPieces()) {
      if (!e.airborne || !e.alive || this.time < e.airUntil) continue;
      const overlap = [...this._allPieces(), ...this.junk].some(
        (o) => o !== e && o.alive && o.body && Matter.Collision.collides(e.body, o.body)?.collided,
      ) || this.pencils.some((pc) => pc.alive && Matter.Collision.collides(e.body, pc.body)?.collided);
      if (overlap) {
        // ケリハネ：おりる 場所に だれかが 来ていたら、もう一度 あいている 場所へ
        if (e.float?.retarget) {
          const s2 = this._randomFreeSpot(e);
          if (s2) this._startFloat(e, s2, 500, { tail: 260, retarget: true, keepFrom: true });
        }
        continue;
      }
      e.airborne = false;
      e.landAt = this.time;
      if (e.float) {
        // ふわっと 浮いて 着いた：そこで 止まる
        Body.setVelocity(e.body, e.float.exit);
        Body.setAngularVelocity(e.body, e.float.exitSpin);
        e.float = null;
      }
      if (!e.ghost) e.body.collisionFilter.mask = 0xffffffff;
      if (e.hopLand) {
        // ケンパー：着地の たびに 勢いが 落ちる
        e.hopLand = false;
        const kk = traitOf(e).landKeep ?? 0.8;
        Body.setVelocity(e.body, { x: e.body.velocity.x * kk, y: e.body.velocity.y * kk });
      }
      if (e.copterLand) {
        // トンボン：着地する 場所が 少し ランダム
        e.copterLand = false;
        const a = Math.random() * Math.PI * 2;
        const d = kickSpeed(traitOf(e).drift ?? 1.6, e.body.speed);
        Body.setVelocity(e.body, { x: e.body.velocity.x + Math.cos(a) * d, y: e.body.velocity.y + Math.sin(a) * d });
      }
      this._emit('cardFx', { type: 'land', playerIndex: e.playerIndex, x: e.body.position.x, y: e.body.position.y });
    }
  }

  /** ユウレイ・ニンジャのすりぬけを もどす（番が終わって、だれとも重なっていなければ） */
  _updateGhosts() {
    for (const e of this._allPieces()) {
      if (!e.ghost || !e.ghostEnd || !e.alive) continue;
      const overlap = [...this._allPieces(), ...this.junk].some(
        (o) => o !== e && o.alive && o.body && Matter.Collision.collides(e.body, o.body)?.collided,
      ) || this.pencils.some((pc) => pc.alive && Matter.Collision.collides(e.body, pc.body)?.collided);
      if (overlap) continue;
      e.ghost = false;
      e.ghostEnd = false;
      if (!e.airborne) e.body.collisionFilter.mask = 0xffffffff;
    }
  }

  /** e がぶつかったときのとくせい（o はぶつかった相手の消しゴム。えんぴつなら null） */
  _traitHit(e, o, power, x, y) {
    const t = traitOf(e);
    const pos = e.body.position;
    const away = () => {
      const dx = o.body.position.x - pos.x;
      const dy = o.body.position.y - pos.y;
      const d = Math.hypot(dx, dy) || 1;
      return { x: dx / d, y: dy / d };
    };
    const addPush = (target, dir, amount) => {
      const cur = target.pushNext || { x: 0, y: 0 };
      target.pushNext = { x: cur.x + dir.x * amount, y: cur.y + dir.y * amount };
    };

    // こおらされた 消しゴムが 当たっても とくべつな ことは ない（すべりは _applyDeskBrake）
    switch (t.id) {
      case 'spinner': {
        // ハンドスピナー
        const foe = o && this.isFoe(e.playerIndex, o.playerIndex);
        // 緑：軽いので 当てられると 飛ばされやすい（回っていても いなくても）
        if (t.color === 'green' && foe && o.body.speed > e.body.speed && power >= 3) e.absorbNext = t.fly ?? 1.15;
        if (!this._spinning(e) || !foe) break;
        // 回っている 間は、当たった 相手を はじく（自分から 当たった とき）
        if (!o.body.isStatic && e.body.speed >= o.body.speed) addPush(o, away(), Math.min(t.max ?? 3.5, Math.max(t.min ?? 0, (t.push ?? 0.2) * power)));
        // 白：自分の 番に 当てた 相手を こおらせる（相手の 番が おわるまで すべりやすい）
        if (t.color === 'white' && this._isShooter(e) && power >= (t.freezeMin ?? 2) && !o.body.isStatic) {
          if (!o.frozen) this._emit('trait', { type: 'freeze', playerIndex: e.playerIndex, x: o.body.position.x, y: o.body.position.y });
          o.frozen = t.freezeSlide ?? 0.55;
          o.frozenAt = this.turnCount;
        }
        // 銀：回っている 間は 当てられても ほとんど 動かない
        if (t.color === 'silver' && o.body.speed > e.body.speed && power >= 2) e.absorbNext = t.hold ?? 0.3;
        break;
      }
      case 'gather': // マトマール：当たるたびに重くなる
        if (power > 2 && e.traitMass < (t.max ?? 1.6)) {
          e.gathered++;
          e.traitMass = Math.min(t.max ?? 1.6, 1 + (t.perHit ?? 0.1) * e.gathered);
          this._applyMass(e);
        }
        break;
      case 'cover': // ガードン：強く当たるとカバーが外れる
        if (e.covered && power >= (t.breakPower ?? 7)) {
          e.covered = false;
          e.outlineDirty = true;
          e.traitMass = t.afterMass ?? 0.8;
          e.frictionMul *= t.afterFriction ?? 0.85;
          this._applyMass(e);
          if (t.drop) this._junkQueue.push({ from: e, other: o, x, y, ...t.drop, kind: t.drop.look || 'cover' });
          this._emit('trait', { type: 'coverOff', playerIndex: e.playerIndex, x: pos.x, y: pos.y, look: t.drop?.look || 'cover' });
        }
        break;
      case 'parts': // ガッタイン：強く当たるとパーツが外れる
        if (e.parts > 0 && power >= (t.breakPower ?? 5) && this.time - e.lastBreakAt > 300) {
          e.parts--;
          e.outlineDirty = true;
          e.lastBreakAt = this.time;
          e.traitMass *= t.massStep ?? 0.82;
          e.frictionMul *= t.frictionStep ?? 0.9;
          e.maxSpeed *= t.speedStep ?? 1;
          this._applyMass(e);
          const drop = t.drops?.[e.parts];
          if (drop) this._junkQueue.push({ from: e, other: o, x, y, ...drop, kind: 'part' });
          this._emit('trait', { type: 'partOff', playerIndex: e.playerIndex, x: pos.x, y: pos.y, left: e.parts });
        }
        break;
      case 'absorb': // グニャット：当てられると勢いを吸い込む
        if (o && o.body.speed > e.body.speed) {
          e.absorbNext = t.keep ?? 0.4;
          e.squishAt = this.time;
        }
        break;
      case 'bouncy': // ポヨン・トゲトゲン：当たった相手を はね返す
        if (o && !o.body.isStatic) addPush(o, away(), Math.min(t.max ?? 8, Math.max(t.min ?? 0, (t.push ?? 0.5) * power)));
        break;
      case 'twoTone': // ツートン：赤い側（前）は強く押す、青い側（後ろ）は動きにくい
        if (o) {
          const c = Math.cos(-e.body.angle);
          const s = Math.sin(-e.body.angle);
          const lx = (x - pos.x) * c - (y - pos.y) * s;
          if (lx > 0) {
            if (!o.body.isStatic) addPush(o, away(), Math.min(t.max ?? 8, (t.attack ?? 0.45) * power));
          } else if (o.body.speed > e.body.speed) {
            e.absorbNext = t.defend ?? 0.5;
          }
        }
        break;
      case 'confuse': // フルーツン：当たった相手は、次に弾く向きが反対
        if (o && this.isFoe(e.playerIndex, o.playerIndex) && power > 2 && !o.confused) {
          o.confused = true;
          this._emit('trait', { type: 'confuse', playerIndex: o.playerIndex, x: o.body.position.x, y: o.body.position.y });
        }
        break;
      case 'tail': // キョウリュウ：自分の番に当てたら、しっぽで もう1回（1番に1回）
        if (o && this.isFoe(e.playerIndex, o.playerIndex) && this._isShooter(e) && !this.turn.tailDone && power > 2) {
          this.turn.tailDone = true;
          e.tailAt = this.time + (t.delayMs ?? 220);
          e.tailTarget = o;
        }
        break;
      case 'corner': // マッサラ：最初に 相手に当てた 一撃だけ 超強力
        if (o && this.isFoe(e.playerIndex, o.playerIndex) && this._isShooter(e) && !e.cornerUsed && power > 2 && !o.body.isStatic) {
          e.cornerUsed = true;
          addPush(o, away(), Math.min(t.max ?? 9, (t.push ?? 0.8) * power));
          this._emit('trait', { type: 'corner', playerIndex: e.playerIndex, x, y });
        }
        break;
      case 'topple': // トロフィン：前と後ろは 押されにくい。横から当てられると 倒れて転がる
        if (o && this.isFoe(e.playerIndex, o.playerIndex) && o.body.speed > e.body.speed) {
          const c = Math.cos(-e.body.angle);
          const sn = Math.sin(-e.body.angle);
          const lx = (x - pos.x) * c - (y - pos.y) * sn;
          const ly = (x - pos.x) * sn + (y - pos.y) * c;
          if (Math.abs(ly) * 1.25 >= Math.abs(lx)) {
            const dx = pos.x - o.body.position.x;
            const dy = pos.y - o.body.position.y;
            const d = Math.hypot(dx, dy) || 1;
            addPush(e, { x: dx / d, y: dy / d }, Math.min(t.sideMax ?? 4, (t.sidePush ?? 0.25) * power));
            if (e.toppleUntil < this.time && power > 3) this._emit('trait', { type: 'topple', playerIndex: e.playerIndex, x: pos.x, y: pos.y });
            e.toppleUntil = this.time + (t.ms ?? 1200);
          } else {
            e.absorbNext = t.front ?? 0.55;
          }
        }
        break;
      case 'shagai': { // シャガイン：羊は やわらか、ヤギは はね返す
        const f = this._shagaiFace(e);
        if (!o || !this.isFoe(e.playerIndex, o.playerIndex)) break;
        if (f.soft && o.body.speed > e.body.speed) e.absorbNext = f.soft;
        if (f.bounce && !o.body.isStatic) addPush(o, away(), Math.min(4, f.bounce * power));
        break;
      }
      case 'capoeira': // カポエ：自分の番に 当たると 回しげりで まわりの 相手 全員を 押す
        if (o && this.isFoe(e.playerIndex, o.playerIndex) && this._isShooter(e) && !this.turn.capoDone && power > 2) {
          this.turn.capoDone = true;
          const R = t.range ?? 120;
          for (const x2 of this._allPieces()) {
            if (!x2.alive || !this.isFoe(e.playerIndex, x2.playerIndex) || x2.body.isStatic) continue;
            const dx = x2.body.position.x - pos.x;
            const dy = x2.body.position.y - pos.y;
            const d = Math.hypot(dx, dy) || 1;
            if (d > R) continue;
            addPush(x2, { x: dx / d, y: dy / d }, (t.push ?? 2.4) * (1 - d / R + 0.4));
          }
          e.wobbly = true; // 回ったあと ふらつく
          this._emit('trait', { type: 'capoeira', playerIndex: e.playerIndex, x: pos.x, y: pos.y });
        }
        break;
      case 'takraw': // タクロー：宙返り キックの 最初の 一撃は 2倍
        if (o && this.isFoe(e.playerIndex, o.playerIndex) && this._isShooter(e) && this.turn.takraw && !this.turn.takrawHit && !o.body.isStatic) {
          this.turn.takrawHit = true;
          addPush(o, away(), Math.min(t.max ?? 7, (t.push ?? 0.9) * power));
          this._emit('trait', { type: 'takrawHit', playerIndex: e.playerIndex, x, y });
        }
        break;
      case 'boomerang': // ブーメ：回りながら 当たって、相手を 押す
        if (o && this.isFoe(e.playerIndex, o.playerIndex) && this._isShooter(e) && !o.body.isStatic) addPush(o, away(), Math.min(t.max ?? 4, (t.push ?? 0.3) * power));
        break;
      case 'knight': // ナイトン：曲がる前に 当たったら もう 曲がらない
        if (o && this.isFoe(e.playerIndex, o.playerIndex) && this._isShooter(e) && this.turn.knight) this.turn.knight.done = true;
        break;
      case 'pinata': // ピニャ：強く 当てられると 割れて、お菓子と カードが 出る（1試合1回）
        if (o && this.isFoe(e.playerIndex, o.playerIndex) && !e.pinataBroken && o.body.speed > e.body.speed && power >= (t.breakPower ?? 5)) {
          e.pinataBroken = true;
          e.traitMass *= t.afterMass ?? 0.8;
          this._applyMass(e);
          for (const d of t.drops || []) this._junkQueue.push({ from: e, other: o, x, y, ...d, kind: 'part' });
          const c = drawRandomCard(['okawari', 'roulette', 'thief', 'tameuchi', ...(this.raid ? this.raid.bannedCards : [])], this.players.length);
          const pl = this.players[e.playerIndex];
          if (!pl.card || pl.card.used) pl.card = { def: c, used: false };
          else pl.cardQueue = [...(pl.cardQueue || []), c];
          this._emit('trait', { type: 'pinata', playerIndex: e.playerIndex, x: pos.x, y: pos.y });
          this._emit('newCard', { playerIndex: e.playerIndex, cards: [c], pinata: true });
        }
        break;
      case 'beanbag': // オテダマ：当てられても ポテッと その場で 止まる
        if (o && this.isFoe(e.playerIndex, o.playerIndex) && o.body.speed > e.body.speed) e.absorbNext = t.catch ?? 0.45;
        break;
      case 'marble': // コロビー：当てた相手を まっすぐ 強く はじく
        if (o && this.isFoe(e.playerIndex, o.playerIndex) && this._isShooter(e) && !o.body.isStatic) addPush(o, away(), Math.min(t.max ?? 5, (t.push ?? 0.3) * power));
        break;
      case 'ink': // ハゴイタン：当てた相手の 顔に 墨で ×
        if (o && this.isFoe(e.playerIndex, o.playerIndex) && this._isShooter(e) && power >= (t.minPower ?? 2)) {
          const oe = this.erasers[o.playerIndex];
          if (oe && !oe.inked) {
            oe.inked = true;
            this._emit('trait', { type: 'ink', playerIndex: o.playerIndex, x: o.body.position.x, y: o.body.position.y });
          }
        }
        break;
      case 'top': // コマワール：回っている間は 当たった相手を はじき飛ばす
        if (o && this.isFoe(e.playerIndex, o.playerIndex) && this._isShooter(e) && e.topFlicks <= (t.turns ?? 3) && !o.body.isStatic) {
          addPush(o, away(), Math.min(t.max ?? 5, (t.push ?? 0.35) * power));
        }
        break;
      case 'menko': // メンコン：強く 当てた相手を ひっくり返す（1試合1回）。当てられると 弱い
        if (o && this.isFoe(e.playerIndex, o.playerIndex)) {
          if (this._isShooter(e) && !e.menkoUsed && power >= (t.minPower ?? 6) && o.alive) {
            e.menkoUsed = true;
            this.players[o.playerIndex].skipNext = true;
            this._emit('trait', { type: 'menko', playerIndex: o.playerIndex, x: o.body.position.x, y: o.body.position.y });
          } else if (o.body.speed > e.body.speed && power >= 3) {
            e.absorbNext = t.front ?? 1.3;
          }
        }
        break;
      case 'kendama': // ケンダマン：少し おくれて 玉が もう1回 当たる
        if (o && this.isFoe(e.playerIndex, o.playerIndex) && this._isShooter(e) && !this.turn.tailDone && power > 2) {
          this.turn.tailDone = true;
          e.tailAt = this.time + (t.delayMs ?? 200);
          e.tailTarget = o;
        }
        break;
      case 'daruma': // ダルマン：強く 当てられると 段が 抜けて 相手のほうへ 飛ぶ
        if (o && this.isFoe(e.playerIndex, o.playerIndex) && e.parts > 0 && o.body.speed > e.body.speed && power >= (t.breakPower ?? 5) && this.time - e.lastBreakAt > 300) {
          e.parts--;
          e.outlineDirty = true;
          e.lastBreakAt = this.time;
          e.traitMass *= t.massStep ?? 0.85;
          this._applyMass(e);
          const drop = t.drops?.[e.parts];
          if (drop) this._junkQueue.push({ from: e, other: o, x, y, ...drop, kind: 'part', toward: true, shoot: t.shoot ?? 4 });
          this._emit('trait', { type: 'darumaOff', playerIndex: e.playerIndex, x: pos.x, y: pos.y, left: e.parts });
        }
        break;
      case 'hajiki': // ハジキング：平たくて 軽いので 当てられると 弱い
        if (o && this.isFoe(e.playerIndex, o.playerIndex) && o.body.speed > e.body.speed && power >= 3) e.absorbNext = t.weak ?? 1.2;
        break;
      case 'milkpack': // ギュウニュウ：当てられると 牛乳が こぼれて、倒れて 転がる
        if (o && this.isFoe(e.playerIndex, o.playerIndex) && o.body.speed > e.body.speed && power >= (t.minPower ?? 3)) {
          this._spillMilk(e, t);
          if (e.toppleUntil < this.time) this._emit('trait', { type: 'topple', playerIndex: e.playerIndex, x: pos.x, y: pos.y });
          e.toppleUntil = this.time + (t.ms ?? 1000);
        }
        break;
      case 'kingquake': // ケシキングのかけら：自分の番に 強く 当てると 机が ゆれて、当てた 相手の ほかの 相手も ずれる。反動で 自分も 後ろへ
        if (o && this.isFoe(e.playerIndex, o.playerIndex) && this._isShooter(e) && !this.turn.quakeDone && power >= (t.minPower ?? 5)) {
          this.turn.quakeDone = true;
          const R = t.range ?? 190;
          for (const x2 of this._allPieces()) {
            if (!x2.alive || x2 === o || !this.isFoe(e.playerIndex, x2.playerIndex) || x2.body.isStatic) continue;
            const dx = x2.body.position.x - pos.x;
            const dy = x2.body.position.y - pos.y;
            const d = Math.hypot(dx, dy) || 1;
            if (d > R) continue;
            addPush(x2, { x: dx / d, y: dy / d }, (t.push ?? 2.2) * (1 - (d / R) * 0.5));
          }
          const a = away();
          addPush(o, a, t.hit ?? 0.7);
          addPush(e, { x: -a.x, y: -a.y }, t.recoil ?? 1.6);
          this._emit('trait', { type: 'kingquake', playerIndex: e.playerIndex, x: pos.x, y: pos.y });
        }
        break;
      case 'drillspin': // ギュイーンのかけら：自分の番に 強く 当てると、相手が 右へ ずれる。反動で 自分は 左へ
        if (o && this.isFoe(e.playerIndex, o.playerIndex) && this._isShooter(e) && !this.turn.drillDone && !o.body.isStatic && power >= (t.minPower ?? 4)) {
          this.turn.drillDone = true;
          const a = away();
          addPush(o, { x: -a.y, y: a.x }, t.push ?? 3);
          addPush(e, { x: a.y, y: -a.x }, t.recoil ?? 1.2);
          this._emit('trait', { type: 'drillspin', playerIndex: e.playerIndex, x: o.body.position.x, y: o.body.position.y });
        }
        break;
      case 'chalkspot': // コクバーンのかけら：フェルトが やわらかいので 当てる力が 弱い
      case 'nebaspot': // ネリゴンのかけら：やわらかいので 当てる力が 弱い
        if (o && this.isFoe(e.playerIndex, o.playerIndex) && this._isShooter(e) && !o.body.isStatic) o.weakNext = t.hitScale ?? 0.8;
        break;
      case 'noodle': // ソフトメン：細いので 当てる力が 弱い
        if (o && this.isFoe(e.playerIndex, o.playerIndex) && this._isShooter(e) && !o.body.isStatic) {
          o.weakNext = t.hitScale ?? 0.7;
          if (this.turn.curve?.turnsLeft != null) this.turn.curve.budgetMs = 0; // 当たったら もう 曲がらない（自分から 落ちないように）
        }
        break;
      case 'janken': // カラアゲ：1試合に1回 おかわりじゃんけん
        if (o && this.isFoe(e.playerIndex, o.playerIndex) && !e.jankenUsed && o.body.speed > e.body.speed && power >= (t.minPower ?? 3)) {
          e.jankenUsed = true;
          const win = Math.random() < 0.5;
          e.absorbNext = win ? 0.01 : t.lose ?? 1.6;
          this._emit('trait', { type: 'janken', playerIndex: e.playerIndex, x: pos.x, y: pos.y, value: win ? 1 : 0 });
        }
        break;
      case 'sticky': // ナットウ：自分の番に 当てた相手と くっつく
        if (o && this.isFoe(e.playerIndex, o.playerIndex) && this._isShooter(e) && !this.turn.stuck && power >= (t.minPower ?? 2) && !o.body.isStatic && o.alive) {
          this.turn.stuck = { a: e, b: o, until: this.time + (t.ms ?? 1500) };
          this._emit('trait', { type: 'sticky', playerIndex: e.playerIndex, x, y });
        }
        break;
      case 'jiggle': // プリン：当てられると 大きく ゆれる
        if (o && this.isFoe(e.playerIndex, o.playerIndex) && o.body.speed > e.body.speed && power >= (t.minPower ?? 2.5) && !e.wobbly) {
          e.wobbly = true;
          this._emit('trait', { type: 'wobble', playerIndex: e.playerIndex, x: pos.x, y: pos.y });
        }
        break;
      case 'curry': // カレーライス：お皿が 平たくて、強く 当てられると 飛ばされやすい
        if (o && this.isFoe(e.playerIndex, o.playerIndex) && o.body.speed > e.body.speed && power >= (t.minPower ?? 5)) e.absorbNext = t.fly ?? 1.35;
        break;
      case 'medal': // キンメダル：当てた相手を くるっと 回す
        if (o && this.isFoe(e.playerIndex, o.playerIndex) && e.body.speed >= o.body.speed && !o.body.isStatic) {
          // 回す 向きは、相手が 自分の 進む 線の どちら側に いるかで きまる（ランダムでは ない）
          const mv = e.body.velocity;
          const side = mv.x * (o.body.position.y - pos.y) - mv.y * (o.body.position.x - pos.x) >= 0 ? 1 : -1;
          const k = (t.spinKick ?? 0.45) * Math.min(1, power / 8) * side;
          Body.setAngularVelocity(o.body, o.body.angularVelocity + k);
        }
        break;
      case 'hanamaru': // ハナマルン：1試合に1回、当てた相手に はなまる（次の番 動けない）
        // スタンプなので、ポンと やさしく当てたときだけ（強すぎると はなまるに ならない）
        if (o && this.isFoe(e.playerIndex, o.playerIndex) && this._isShooter(e) && !e.stampUsed && power > 1.5 && power <= (t.maxPower ?? 6) && o.alive) {
          e.stampUsed = true;
          o.happy = true;
          this.players[o.playerIndex].skipNext = true;
          this._emit('trait', { type: 'hanamaru', playerIndex: o.playerIndex, x: o.body.position.x, y: o.body.position.y });
        }
        break;
      case 'egg': // タマゴン：強く当たると からがわれて、他の消しゴムが出てくる
        if (!e.hatched && power >= (t.breakPower ?? 6)) {
          e.hatched = true;
          this._hatchQueue.push(e);
        }
        break;
      default:
        break;
    }
  }

  /**
   * 画面に 出す 強さ（ふつうの 全力を 1 として）。弾いた ときと 同じ 倍率を かける
   * （フルパワー・ため打ちの カード、ペタン・ユンノ・サイコロン・シャガイン・スピナーなどの 能力。
   *  運で きまる もの〔フルーツンの 混乱・キラリンの ブレ〕は のぞく）
   * @param strength 引いた 強さ（0〜1）
   * @param spin     かける 回転（止まった スピナーの 回し直しに 使う）
   */
  aimPower(i, strength, spin = 0) {
    const e = this.erasers[i];
    if (!e) return strength;
    const t = traitOf(e);
    let s = Math.max(0, Math.min(1, strength));
    if (t.id === 'kabaddi' && this.turn.kabaddi === 1) s *= t.second ?? 0.75; // カバディン：2回目は 弱い
    if (t.id === 'curling' && s < (t.minPower ?? 0.5)) s *= t.weak ?? 0.55; // カーリン：弱いと 動かない
    if (t.id === 'boccia') s = t.fixed ?? 0.72; // ボッチャ：いつも 同じ
    let mul = this.turn.powerMul * (e.dicePower || 1);
    if (t.id === 'yut') mul *= e.yutPower || 1;
    if (t.id === 'shagai') mul *= this._shagaiFace(e).power ?? 1;
    // ペタン：まんなか 近くから 弾くと パワーアップ（まだ この 番で つかっていなければ）
    if (t.id === 'petanque' && !this.turn.petanque && Math.hypot(e.body.position.x, e.body.position.y) < (t.center ?? 95)) mul *= t.boost ?? 1.3;
    // スピナー：止まっていても、横から 引けば 回し直して 弾く（CPU は いつも）
    if (t.id === 'spinner' && e.spinLeft <= 0 && (Math.abs(spin) >= (t.respinMin ?? 0.35) || this.players[i].type === 'cpu')) {
      const keep = e.spinLeft;
      e.spinLeft = 1;
      mul *= this._spinPower(e);
      e.spinLeft = keep;
    } else mul *= this._spinPower(e);
    return s * mul;
  }

  /** i 番目の人の ハンドスピナーが 止まっているか（画面の 説明用） */
  spinStopped(i) {
    const e = this.erasers[i];
    return !!e && traitOf(e).id === 'spinner' && e.spinLeft <= 0;
  }

  /**
   * 空中の 見た目：本当に 空中に いる 時間より 少し 長く（0.6倍）、ゆっくり おりてくるように 見せる（当たり判定は かえない）
   * flying … 見た目で 空中か／airT … 0 とびはじめ → 1 着地／landing … 着地 した ばかり 1 → 0
   */
  _flyView(e) {
    if (!e.airFrom && !e.airborne) return { flying: false, airT: 0, landing: 0 };
    const dur = Math.max(1, e.airUntil - e.airFrom);
    const floaty = !!e.airTail && e.airTail.from === e.airFrom; // ふわっと 浮く（トンボン・ケリハネ）：高く 浮いて 見せる
    const visEnd = e.airUntil + (floaty ? e.airTail.ms : dur * 0.6);
    if (e.airborne && this.time >= visEnd) return { flying: true, airT: 1, landing: 0, floaty }; // 下に だれかが いて 着地が のびている
    if (this.time < visEnd && this.time >= e.airFrom) return { flying: true, airT: (this.time - e.airFrom) / (visEnd - e.airFrom), landing: 0, floaty };
    return { flying: false, airT: 0, landing: Math.max(0, 1 - (this.time - Math.max(visEnd, e.landAt)) / 260) };
  }

  /** ハンドスピナーが 回っているか */
  _spinning(e) {
    return traitOf(e).id === 'spinner' && e.spinLeft > 0;
  }

  /** ハンドスピナー：弾く 強さの 倍率（黄は 回っていると 一瞬 速い・銀は 止まると ただの 重り） */
  _spinPower(e) {
    const t = traitOf(e);
    if (t.id !== 'spinner') return 1;
    if (t.color === 'yellow' && this._spinning(e)) return t.dash ?? 1.3;
    if (t.color === 'silver' && !this._spinning(e)) return t.stopPower ?? 0.75;
    return 1;
  }

  /** ハンドスピナー：回っているか どうかで 重さを かえる（銀は 止まると 重い） */
  _spinState(e) {
    const t = traitOf(e);
    if (t.id !== 'spinner' || t.color !== 'silver') return;
    e.traitMass = this._spinning(e) ? t.weight ?? 1 : t.stopMass ?? 1.35;
    this._applyMass(e);
  }

  /** e が いま弾いている人の消しゴムか */
  _isShooter(e) {
    return this.phase === 'moving' && e.playerIndex === this.turnIndex;
  }

  /** タマゴン：からが われて、中から ランダムで ほかの消しゴムが出てくる */
  _hatchEggs() {
    const q = this._hatchQueue;
    if (!q.length) return;
    this._hatchQueue = [];
    for (const egg of q) {
      if (!egg.alive) continue;
      const i = egg.playerIndex;
      const pool = REGULAR_ERASERS;
      const def = pool[Math.floor(Math.random() * pool.length)];
      const b = egg.body;
      const n = this._makePiece(def, i, b.position.x, b.position.y, b.angle);
      Body.setVelocity(n.body, b.velocity);
      Body.setAngularVelocity(n.body, b.angularVelocity);
      // カードの効果などは そのまま 引きつぐ（大きさは もとにもどる）
      for (const k of CARRY_KEYS) n[k] = egg[k];
      n.hatched = true;
      n.isExtra = egg.isExtra;
      Composite.remove(this.engine.world, b);
      egg.alive = false;
      if (this.erasers[i] === egg) this.erasers[i] = n;
      else this.extras = this.extras.map((x) => (x === egg ? n : x));
      // われた から（机にころがる）
      for (const s of [1, -1]) {
        this._junkQueue.push({ from: n, other: null, x: b.position.x + s * 30, y: b.position.y + s * 10, w: 22, h: 14, color: '#fff8e1', kind: 'shell' });
      }
      this._emit('trait', { type: 'hatch', playerIndex: i, x: b.position.x, y: b.position.y, name: def.name });
    }
  }

  /** アイスケシ：自分が弾いて 通ったところを こおらせる（古いところから とける） */
  _iceTrail() {
    if (this.phase !== 'moving') return;
    for (const e of this._allPieces()) {
      const t = traitOf(e);
      if ((t.id !== 'ice' && t.id !== 'sugar' && t.id !== 'pebbles') || !e.alive || e.playerIndex !== this.turnIndex || e.body.speed < 0.6) continue;
      const kind = t.id === 'sugar' ? 'sugar' : t.id === 'pebbles' ? 'pebble' : 'ice'; // アゲパンは 砂糖の道・マンカランは 小石
      if (kind === 'pebble' && (this.turn.pebbles ?? 0) >= (t.perShot ?? 3)) continue;
      const p = e.body.position;
      if (e.lastIce && Math.hypot(p.x - e.lastIce.x, p.y - e.lastIce.y) < (t.spacing ?? 34)) continue;
      if (!isInsideDesk(this.desk, p.x, p.y)) continue;
      e.lastIce = { x: p.x, y: p.y };
      this.waxZones.push({ x: p.x, y: p.y, r: t.radius ?? 30, scale: t.scale ?? 0.45, owner: e.playerIndex, kind, by: e.playerIndex, turn: this.turnCount });
      if (kind === 'pebble') this.turn.pebbles = (this.turn.pebbles ?? 0) + 1;
      const mine = this.waxZones.filter((z) => z.kind === kind && z.by === e.playerIndex);
      if (mine.length > (t.max ?? 14)) this.waxZones.splice(this.waxZones.indexOf(mine[0]), 1);
    }
  }

  /** パカッター：ふちの近くで自分の番が来たら、2つに分かれる */
  _trySplit(i) {
    const e = this.erasers[i];
    const t = traitOf(e);
    if (t.id !== 'split' || e.splitDone || !e.alive) return;
    const p = e.body.position;
    if (edgeClearance(this.desk, p.x, p.y) >= (t.pinch ?? 75)) return;

    if (e.size !== 1 || e.cardSize) {
      e.cardSize = null;
      e.sizeLeft = 0;
      this._setSize(e, null);
    }
    if (e.anchored) {
      Body.setStatic(e.body, false);
      e.anchored = false;
    }

    // 半分の大きさの消しゴム
    const k = t.pieceScale ?? 0.62;
    const s = e.def.shape;
    const halfShape =
      s.type === 'rect'
        ? { ...s, hull: undefined, w: s.w * k, chamfer: Math.min(s.chamfer || 0, (s.w * k) / 2) }
        : { ...s, hull: undefined, radius: s.radius * Math.sqrt(k) };
    const halfDef = { ...e.def, shape: halfShape, look: { ...e.def.look, half: true } };
    const ext = eraserExtent(halfDef);

    // かけらを置く場所：机のまん中のほうへ
    const dc = Math.hypot(p.x, p.y) || 1;
    const base = Math.atan2(-p.y / dc, -p.x / dc);
    let spot = null;
    for (const da of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) {
      const a = base + da;
      const d = ext * 2 + 8;
      const q = { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d };
      if (!isInsideDesk(this.desk, q.x, q.y) || edgeClearance(this.desk, q.x, q.y) < ext) continue;
      const hit = this._allPieces().some(
        (o) => o.alive && o !== e && Math.hypot(o.body.position.x - q.x, o.body.position.y - q.y) < ext + this.pieceExtent(o) + 4,
      );
      if (!hit) {
        spot = q;
        break;
      }
    }
    if (!spot) return; // すきまがなければ、分かれない

    const angle = e.body.angle;
    Composite.remove(this.engine.world, e.body);
    const massScale = t.massScale ?? 0.6;
    const a = this._makePiece(halfDef, i, p.x, p.y, angle, massScale);
    const b = this._makePiece(halfDef, i, spot.x, spot.y, angle + 0.4, massScale);
    for (const piece of [a, b]) piece.splitDone = true;
    for (const k of CARRY_KEYS) a[k] = e[k]; // もういっかい・さかさま・墨 などは 分かれても そのまま
    b.isExtra = true;
    this.erasers[i] = a;
    this.extras.push(b);
    this._emit('split', { playerIndex: i, x: p.x, y: p.y, x2: spot.x, y2: spot.y });
  }

  _checkFalls() {
    let fell = false;
    for (const e of this._allPieces()) {
      if (!e.alive || e.airborne) continue; // ジャンプ中は 空中なので まだ落ちない
      if (this.raid?.sliding && this.raid.isBoss(e.playerIndex)) continue; // 机が けずれて 内がわへ ずれて いる ボス
      const p = e.body.position;
      const bh = this.blackHole;
      const inHole = (bh && Math.hypot(p.x - bh.x, p.y - bh.y) < bh.r) || this._inStageHole(p.x, p.y);
      if (isInsideDesk(this.desk, p.x, p.y) && !inHole) continue;

      // クッション（カード）：弾いた消しゴムが ふちで1回 はね返る
      if (!inHole && this.turn.cushion && e.playerIndex === this.turnIndex && this.phase === 'moving') {
        const q = clampInside(this.desk, p.x, p.y, 3);
        let nx = p.x - q.x;
        let ny = p.y - q.y;
        const nl = Math.hypot(nx, ny) || 1;
        nx /= nl;
        ny /= nl;
        const v = e.body.velocity;
        const dot = v.x * nx + v.y * ny;
        const b = this.turn.cushion;
        Body.setPosition(e.body, q);
        Body.setVelocity(e.body, { x: (v.x - 2 * dot * nx) * b, y: (v.y - 2 * dot * ny) * b });
        this.turn.cushion = 0;
        this._emit('cardFx', { type: 'cushion', playerIndex: e.playerIndex, x: q.x, y: q.y });
        continue;
      }
      const ft = traitOf(e);
      // ふみとどまり（カード）が きいている あいだは、とくせいの 復活や もういっかい を 使わずに とっておく
      const holding = !inHole && !e.isExtra && (e.hold || this.time < e.holdUntil);
      // ケリハネ：1試合に1回、羽根を けり上げて 机に もどる
      if (ft.id === 'kickback' && !e.kickUsed && !e.isExtra && !inHole && !holding) {
        e.kickUsed = true;
        const q = clampInside(this.desk, p.x, p.y, this.pieceExtent(e) + 6);
        const spot = this._randomFreeSpot(e);
        if (spot) {
          // ふわっと 浮いて、机の どこか（ランダム）へ ゆっくり おりる
          const far = Math.hypot(spot.x - p.x, spot.y - p.y);
          this._startFloat(e, spot, Math.max(1100, Math.min(1700, 900 + far * 1.4)), { spin: ft.airSpin ?? 0.12, tail: 260, retarget: true });
        } else {
          Body.setPosition(e.body, q);
          Body.setVelocity(e.body, { x: 0, y: 0 });
          Body.setAngularVelocity(e.body, 0);
        }
        if (ft.rest) this.players[e.playerIndex].skipNext = true; // もどった ので 次の番は お休み（設定の rest）
        this._emit('trait', { type: 'kickback', playerIndex: e.playerIndex, x: q.x, y: q.y, tx: spot?.x, ty: spot?.y });
        continue;
      }
      // マトリョ：中から 一回り 小さい 人形が 出てきて、まんなかで 復活
      if (ft.id === 'matryoshka' && (e.dolls || 0) < (ft.lives ?? 2) && !e.isExtra && !holding) {
        const n = (e.dolls || 0) + 1;
        const spot = this._freeSpotNear(0, 0, e);
        if (spot) {
          e.dolls = n;
          this._setCardSize(e, null); // カードの 大きさは ここで 切れる。人形の 大きさは _traitSize が 決める
          if (ft.restAfter !== false) this.players[e.playerIndex].skipNext = true; // 人形を 開けているので 次の番は お休み
          Body.setPosition(e.body, spot);
          Body.setVelocity(e.body, { x: 0, y: 0 });
          Body.setAngularVelocity(e.body, 0);
          this._emit('trait', { type: 'doll', playerIndex: e.playerIndex, x: spot.x, y: spot.y, left: (ft.lives ?? 2) - n, fx: p.x, fy: p.y });
          continue;
        }
      }
      // もういっかい（カード）：1回だけ まんなかに もどってくる
      if (e.extraLife && !holding && !e.isExtra && !this.extras.some((x) => x.alive && x.playerIndex === e.playerIndex)) {
        const spot = this._freeSpotNear(0, 0, e);
        if (spot) {
          e.extraLife = false;
          Body.setPosition(e.body, spot);
          Body.setVelocity(e.body, { x: 0, y: 0 });
          Body.setAngularVelocity(e.body, 0);
          this._emit('cardFx', { type: 'revive', playerIndex: e.playerIndex, x: spot.x, y: spot.y, fx: p.x, fy: p.y });
          continue;
        }
      }

      // ふみとどまり：ふちで止まる（しばらくは何度押されても止まる）
      if (!e.isExtra && (e.hold || this.time < e.holdUntil)) {
        const first = e.hold;
        e.hold = false;
        if (first) {
          const card = this.players[e.playerIndex].card?.def;
          e.holdUntil = this.time + (card?.params?.graceMs ?? 500);
        }
        Body.setPosition(e.body, clampInside(this.desk, p.x, p.y, 2));
        Body.setVelocity(e.body, { x: 0, y: 0 });
        Body.setAngularVelocity(e.body, 0);
        if (first) this._emit('hold', { playerIndex: e.playerIndex, x: e.body.position.x, y: e.body.position.y });
        continue;
      }

      e.alive = false;
      e.fall = {
        t: 0,
        x: p.x,
        y: p.y,
        angle: e.body.angle,
        vx: e.body.isStatic ? 0 : e.body.velocity.x,
        vy: e.body.isStatic ? 0 : e.body.velocity.y,
        av: e.body.isStatic ? 0 : e.body.angularVelocity,
      };
      Composite.remove(this.engine.world, e.body);
      fell = true;
      const i = e.playerIndex;
      if (this.curling) {
        this.curling.onFall(e); // カーリング：落ちても 負けでは ない（その 消しゴムが 0点に なるだけ）
        continue;
      }

      if (e.isExtra) {
        // かけらが落ちた（まだメインが残っている）
        this.extras = this.extras.filter((x) => x !== e);
        this.debris.push(e);
        if (e.extraLife && this.erasers[i]?.alive) this.erasers[i].extraLife = true; // もういっかい は のこった ほうへ
        this._emit('pieceFall', { playerIndex: i, x: p.x, y: p.y });
        continue;
      }
      const spare = this.extras.find((x) => x.alive && x.playerIndex === i);
      if (spare) {
        // メインが落ちたけど、かけらが残っているのでセーフ
        this.extras = this.extras.filter((x) => x !== spare);
        spare.isExtra = false;
        if (e.extraLife) spare.extraLife = true; // もういっかい は のこった ほうへ
        this.debris.push(e);
        this.erasers[i] = spare;
        this._emit('pieceFall', { playerIndex: i, x: p.x, y: p.y });
        continue;
      }
      this.fallOrder.push(i);
      this.raid?.onFall(i);
      this._emit('fall', { playerIndex: i, x: p.x, y: p.y });
    }
    // 外れたパーツ・カバーが机から落ちた（勝ち負けには関係ない）
    for (const j of this.junk) {
      if (!j.alive) continue;
      const p = j.body.position;
      if (isInsideDesk(this.desk, p.x, p.y)) continue;
      j.alive = false;
      j.fall = { t: 0, x: p.x, y: p.y, angle: j.body.angle, vx: j.body.velocity.x, vy: j.body.velocity.y, av: j.body.angularVelocity };
      Composite.remove(this.engine.world, j.body);
    }
    return fell;
  }

  /**
   * ふわっと 浮いて はこぶ（トンボン・ケリハネ）。ms の あいだ 空中で、いまの 場所から to まで 決まった 道を なぞる。
   * ease 'in' … その場で 浮いてから 進む／それ以外 … ゆっくり 出て ゆっくり 着く。exit … 着いたときの 速さ。tail … 見た目だけ のばす ms
   */
  _startFloat(e, to, ms, opt = {}) {
    const p = e.body.position;
    e.airborne = true;
    if (!opt.keepFrom) e.airFrom = this.time;
    e.airUntil = this.time + ms;
    e.airTail = { from: e.airFrom, ms: opt.tail ?? 240 };
    e.body.collisionFilter.mask = 0;
    e.float = {
      fx: p.x, fy: p.y, tx: to.x, ty: to.y, from: this.time, ms,
      ease: opt.ease || 'inout',
      exit: opt.exit || { x: 0, y: 0 },
      spin: opt.spin ?? 0,
      exitSpin: opt.exitSpin ?? 0,
      retarget: !!opt.retarget,
    };
  }

  /** だれかが ふわっと 浮いて はこばれている とちゅうか */
  _floating() {
    return this._allPieces().some((e) => e.alive && !!e.float);
  }

  /** ふわっと 浮いている とちゅうで 切り上げる：行き先に すぐ おろす */
  _endFloat(e) {
    const f = e.float;
    if (!f) return;
    e.float = null;
    Body.setPosition(e.body, { x: f.tx, y: f.ty });
    Body.setVelocity(e.body, { x: 0, y: 0 });
    Body.setAngularVelocity(e.body, 0);
    e.airborne = false;
    e.copterLand = false;
    e.airUntil = this.time;
    e.landAt = this.time;
    if (!e.ghost) e.body.collisionFilter.mask = 0xffffffff;
  }

  /** ふわっと 浮いている こまを 道の とおりに 進める（物理の 1コマの 直前） */
  _applyFloat(dt) {
    for (const e of this._allPieces()) {
      const f = e.float;
      if (!f) continue;
      if (!e.alive || !e.airborne || e.body.isStatic) {
        e.float = null;
        continue;
      }
      const u = Math.min(1, (this.time - f.from) / f.ms);
      if (u >= 1 && (f.exit.x || f.exit.y)) {
        // トンボン：着いたら 前へ 進む 勢いに もどす（下に だれかが いたら そのまま 通りすぎてから 着地）
        Body.setVelocity(e.body, f.exit);
        Body.setAngularVelocity(e.body, f.exitSpin);
        e.float = null;
        continue;
      }
      const k = f.ease === 'in' ? u ** 2.2 : u * u * (3 - 2 * u);
      const p = e.body.position;
      const s = BASE_DT / dt;
      Body.setVelocity(e.body, { x: (f.fx + (f.tx - f.fx) * k - p.x) * s, y: (f.fy + (f.ty - f.fy) * k - p.y) * s });
      Body.setAngularVelocity(e.body, f.spin);
    }
  }

  /** 机の上の ランダムな あいている 場所（ふち・穴・ほかの ものを さける）。見つからなければ まんなかの 近く */
  _randomFreeSpot(e) {
    const ext = this.pieceExtent(e);
    const { w, h } = deskSize(this.desk);
    const bh = this.blackHole;
    for (let i = 0; i < 60; i++) {
      const q = { x: (Math.random() - 0.5) * w, y: (Math.random() - 0.5) * h };
      if (!isInsideDesk(this.desk, q.x, q.y) || edgeClearance(this.desk, q.x, q.y) < ext + 24) continue;
      if (bh && Math.hypot(q.x - bh.x, q.y - bh.y) < bh.r + ext + 10) continue;
      let hole = this._inStageHole(q.x, q.y);
      for (let a = 0; a < 6.2 && !hole; a += Math.PI / 4) hole = this._inStageHole(q.x + Math.cos(a) * (ext + 10), q.y + Math.sin(a) * (ext + 10));
      if (hole) continue;
      const busy =
        this._allPieces().some((o) => o.alive && o !== e && Math.hypot(o.body.position.x - q.x, o.body.position.y - q.y) < ext + this.pieceExtent(o) + 8) ||
        this.junk.some((j) => j.alive && j.body && Math.hypot(j.body.position.x - q.x, j.body.position.y - q.y) < ext + Math.hypot(j.w, j.h) / 2 + 6) ||
        this.pencils.some((pc) => {
          if (!pc.alive) return false;
          const [a1, b1] = this._pencilEnds(pc);
          return pointSegDist(q.x, q.y, a1.x, a1.y, b1.x, b1.y) < ext + pc.width / 2 + 6;
        });
      if (!busy) return q;
    }
    return this._freeSpotNear(0, 0, e);
  }

  /** (x, y) の近くで、e を置ける あいている場所（机のまんなか・ブラックホールの外） */
  _freeSpotNear(x, y, e) {
    const ext = this.pieceExtent(e);
    const bh = this.blackHole;
    for (let r = 0; r < 260; r += 20) {
      for (let a = 0; a < Math.PI * 2; a += r ? 0.5 : 7) {
        const q = { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r };
        if (!isInsideDesk(this.desk, q.x, q.y) || edgeClearance(this.desk, q.x, q.y) < ext + 10) continue;
        if (bh && Math.hypot(q.x - bh.x, q.y - bh.y) < bh.r + ext + 10) continue;
        const busy = this._allPieces().some(
          (o) => o.alive && o !== e && Math.hypot(o.body.position.x - q.x, o.body.position.y - q.y) < ext + this.pieceExtent(o) + 6,
        );
        if (!busy) return q;
      }
    }
    return null;
  }

  /** イロカワール：止まったあと、こっそり 少しだけ 場所を かえる（縁の近く・ほかのものの上には 行かない） */
  _sneak(e, dist) {
    if (!e.alive || e.body.isStatic) return;
    const p = e.body.position;
    const ext = this.pieceExtent(e);
    const start = Math.random() * Math.PI * 2;
    for (let k = 0; k < 12; k++) {
      const a = start + (k * Math.PI * 2) / 12;
      const d = dist * (0.6 + Math.random() * 0.4);
      const q = { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d };
      if (!isInsideDesk(this.desk, q.x, q.y) || edgeClearance(this.desk, q.x, q.y) < ext + 25) continue;
      const busy =
        this._allPieces().some((o) => o.alive && o !== e && Math.hypot(o.body.position.x - q.x, o.body.position.y - q.y) < ext + this.pieceExtent(o) + 6) ||
        this.pencils.some((pc) => {
          if (!pc.alive) return false;
          const [a1, b1] = this._pencilEnds(pc);
          return pointSegDist(q.x, q.y, a1.x, a1.y, b1.x, b1.y) < ext + pc.width / 2 + 4;
        });
      if (busy) continue;
      Body.setPosition(e.body, q);
      Body.setVelocity(e.body, { x: 0, y: 0 });
      return;
    }
  }

  _dropPencilsOutside() {
    for (const pc of this.pencils) {
      if (!pc.alive) continue;
      const { x, y } = pc.body.position;
      if (isInsideDesk(this.desk, x, y)) continue;
      pc.alive = false;
      pc.fall = { t: 0 };
      Composite.remove(this.engine.world, pc.body);
    }
    this.waxZones = this.waxZones.filter((z) => isInsideDesk(this.desk, z.x, z.y));
    for (const p of this.posts) {
      if (!isInsideDesk(this.desk, p.x, p.y)) Composite.remove(this.engine.world, p.body);
    }
    this.posts = this.posts.filter((p) => isInsideDesk(this.desk, p.x, p.y));
  }

  _updateFalls(dt) {
    const k = dt / BASE_DT;
    for (const e of [...this.erasers, ...this.debris, ...this.junk]) {
      const f = e.fall;
      if (!f || f.t > GAME.fallAnimMs * 2) continue;
      f.t += dt;
      f.x += f.vx * k;
      f.y += f.vy * k;
      f.angle += f.av * k;
      f.vx *= 0.92;
      f.vy *= 0.92;
    }
    this.debris = this.debris.filter((e) => e.fall.t <= GAME.fallAnimMs * 2);
    this.junk = this.junk.filter((j) => j.alive || j.fall.t <= GAME.fallAnimMs * 2);
    for (const pc of this.pencils) if (pc.fall && pc.fall.t <= GAME.fallAnimMs * 2) pc.fall.t += dt;
  }

  _zeroAll() {
    for (const e of this._allPieces()) {
      if (!e.alive || e.body.isStatic) continue;
      Body.setVelocity(e.body, { x: 0, y: 0 });
      Body.setAngularVelocity(e.body, 0);
    }
  }

  _checkOver() {
    if (this.raid) return this._checkRaidOver();
    if (this.curling) return this.curling.checkOver();
    const alive = this.erasers.filter((e) => e.alive);
    if (alive.length > 1) return false;
    this.phase = 'over';
    this.pendingShrink = null;
    const winner = alive.length ? alive[0].playerIndex : null; // null はひきわけ
    // 順位：勝った人 → あとから落ちた人ほど上
    const ranking = [...(winner != null ? [winner] : []), ...[...this.fallOrder].reverse()];
    this.result = { winner, ranking };
    this._emit('over', this.result);
    return true;
  }

  /** レイドの 決着：ボスを 落としたら みんなの 勝ち・みんなが 同時に 落ちていたら 負け */
  _checkRaidOver() {
    const v = this.raid.verdict();
    if (!v) return false;
    this.phase = 'over';
    this.pendingShrink = null;
    const { boss, lap, hp, max, damage, falls } = this.raid;
    // winner … 勝ったら ボスを 落とした 番の 人（ボスが 自分で 落ちた ときは いちばん けずった 人）
    const best = damage.indexOf(Math.max(...damage.slice(0, boss)));
    const winner = !v.win ? boss : this.turnIndex === boss ? best : this.turnIndex;
    const ranking = v.win ? [...damage.keys()].filter((i) => i !== boss).sort((a, b) => damage[b] - damage[a]) : [boss];
    this.result = { winner, ranking, raid: { win: v.win, lap, hp, max, damage, falls, mvp: best } };
    this._emit('over', this.result);
    return true;
  }

  /** カーリング：エンドの 点を 見おわった。次の エンドへ（battle.js・sim から 呼ぶ） */
  nextEnd() {
    return this.curling?.nextEnd() ?? false;
  }

  /** レイドの ボスの 番：予告した 技を 出す（battle.js・sim から 呼ぶ） */
  bossAct() {
    return this.raid?.act() ?? false;
  }

  // 1回弾き終わったとき
  _finishShot() {
    this._zeroAll();
    this.turn.steer = null;
    this.curling?.afterShot();
    if (this._checkOver()) return;
    const cur = this.erasers[this.turnIndex];
    if (cur.alive && this.turn.extraFlicks > 0) {
      // 連打：同じ人がもう1回
      this.turn.extraFlicks--;
      if (this.turn.rapidPower) {
        this.turn.powerMul *= this.turn.rapidPower;
        this.turn.rapidPower = 0;
      }
      this.phase = 'aim';
      this._emit('again', { playerIndex: this.turnIndex });
      return;
    }
    if (cur.alive && traitOf(cur).id === 'kabaddi' && this.turn.kabaddi === 2) this._kabaddiBack(cur);
    if (cur.alive && traitOf(cur).id === 'snowball' && this.turn.snowFrom) {
      // ユキダマン：転がった ぶん 大きくなる
      const t = traitOf(cur);
      const p = cur.body.position;
      const d = Math.hypot(p.x - this.turn.snowFrom.x, p.y - this.turn.snowFrom.y);
      const next = Math.min(t.maxSize ?? 1.35, cur.snow + d * (t.grow ?? 0.0008));
      if (next > cur.snow + 0.01) {
        cur.snow = next;
        this._applySnow(cur);
        this._emit('trait', { type: 'snowGrow', playerIndex: cur.playerIndex, x: p.x, y: p.y });
      }
      this.turn.snowFrom = null;
    }
    this._endTurn();
  }

  // じしんなどでゆれたあと：同じ人が弾く
  _resume() {
    this._zeroAll();
    if (this._checkOver()) return;
    if (this.erasers[this.turnIndex].alive) {
      this.phase = 'aim';
      this._emit('resume', { playerIndex: this.turnIndex });
    } else {
      this._endTurn();
    }
  }

  _endTurn() {
    const cur = this.erasers[this.turnIndex];
    // ハンドスピナー：自分の 番が おわるたびに 回転が へる（回し直した 番は へらない）
    const ct = traitOf(cur);
    if (ct.id === 'spinner' && cur.alive && this.turn.flicked && !ct.endless && !this.turn.respun && cur.spinLeft > 0) {
      cur.spinLeft--;
      if (cur.spinLeft === 0) {
        this._spinState(cur);
        this._emit('trait', { type: 'spinStop', playerIndex: this.turnIndex, x: cur.body.position.x, y: cur.body.position.y });
      }
    }
    // こおり：こおらされた 人の 番が おわったら とける
    for (const pc of [cur, ...this.extrasOf(this.turnIndex)]) if (pc.frozen && pc.frozenAt < this.turnCount) pc.frozen = 0;
    // おもり：自分のターンが終わったら動かなくなる
    if (cur.anchorPending) {
      cur.anchorPending = false;
      if (cur.alive) {
        Body.setStatic(cur.body, true);
        cur.anchored = true;
      }
    }
    // すべりどめ：自分のターンが終わったらすべりにくくなる
    if (cur.gripPending) {
      cur.gripPending = false;
      cur.grip = cur.gripScale || 3;
    }
    // クリアン：弾いたあとは見えにくくなる（つぎの自分の番まで）
    if (traitOf(cur).id === 'clear' && cur.alive && this.turn.flicked) {
      const t = traitOf(cur);
      for (const pc of [cur, ...this.extrasOf(this.turnIndex)]) {
        pc.clear = true;
        if (t.camo) {
          // イロカワール：こっそり 少し動く。2回に1回は 完全に 見えなくなる
          pc.camoHidden = Math.random() < (t.hideChance ?? 0.5);
          this._sneak(pc, t.shift ?? 40);
        }
      }
    }
    // ユウレイケシ：番が終わったら すりぬけ おしまい（重なっていたら、はなれてから）
    for (const pc of this._allPieces()) if (pc.ghost) pc.ghostEnd = true;
    // サドンデス：予告していたところがけずれる
    if (this.pendingShrink) {
      this.desk.shape = this.pendingShrink;
      this.pendingShrink = null;
      this._emit('shrink', { shape: this.desk.shape });
      this._dropPencilsOutside();
      const slides = this.raid?.onShrink(); // レイドの ボスは 落ちずに 内がわへ ずれる
      if (this._checkFalls() || this._floating() || slides) {
        this.phase = 'shrinking'; // 落ちる演出（と ケリハネが 浮いて もどるの・ボスが ずれるの）が終わってから次へ
        return;
      }
    }
    if (this._checkOver()) return;
    this._advance();
  }

  _advance() {
    if (this.curling) return this.curling.advance();
    const n = this.erasers.length;
    let next = this.turnIndex;
    if (this.raid?.isBoss(next) && this.turn.flicked) this.raid.endBossTurn();
    for (let guard = 0; guard < n * 3; guard++) {
      next = (next + 1) % n;
      if (!this.erasers[next].alive) {
        if (!this.raid) continue;
        // レイド：落ちた人は 1周 休んで もどってくる（2〜4人の 1人 1機の ときは 'out'＝もう もどらない。番だけ 数えて とばす）
        const back = this.raid.comeBack(next);
        if (back !== 'back') {
          this.turnCount++;
          if (back === 'rest') this._emit('raidRest', { playerIndex: next });
          continue;
        }
      }
      // ダイオウケシ：弾いたあとの番は「ためる」お休み
      const nm = this.erasers[next];
      if (traitOf(nm).id === 'charge' && !nm.charged) {
        nm.charged = true;
        this.turnCount++;
        this._emit('trait', { type: 'charge', playerIndex: next, x: nm.body.position.x, y: nm.body.position.y });
        continue;
      }
      if (this.players[next].skipNext) {
        this.players[next].skipNext = false;
        this.erasers[next].happy = false; // はなまるの うれしさ おしまい
        this.turnCount++;
        this._emit('skipped', { playerIndex: next });
        continue;
      }
      break;
    }
    this.turnIndex = next;
    this.turnCount++;
    this.turn = this._newTurn();
    this.phase = 'aim';
    // かたむき・ていでん・ブラックホールの おわり
    if (this.tilt && this.turnCount >= this.tilt.untilTurn) this.tilt = null;
    if (this.blackout && this.turnCount >= this.blackout.untilTurn) this.blackout = null;
    this._maybeSpill();
    this._windDrift();
    this._bambooTick();
    if (this.blackHole && this.turnCount >= this.blackHole.untilTurn) {
      this.blackHole = null;
      this._emit('cardFx', { type: 'holeClose', playerIndex: next, x: 0, y: 0 });
    }
    this._startTurnFor(next);

    const sd = { ...GAME.suddenDeath, ...this.desk.suddenDeath, ...this.raid?.suddenDeath };
    if (this.turnCount >= sd.startTurn) {
      this.pendingShrink = shrinkShape(this.desk.shape, sd);
      if (this.pendingShrink) this._emit('shrinkWarn', { first: this.turnCount === sd.startTurn });
    }
    this._emit('turn', { turnIndex: next, turnCount: this.turnCount });
  }

  // 自分のターンが来たとき：カードの効果が切れる。とくせい（クリアン・パカッター）もここ
  _startTurnFor(i) {
    const e = this.erasers[i];
    if (!e.alive) return;
    if (e.anchored) {
      Body.setStatic(e.body, false);
      e.anchored = false;
      this._applyMass(e);
    }
    // 踏みとどまり（hold）は 使うまで ずっと 残る（ここでは 切らない）
    e.holdUntil = 0;
    e.grip = 0;
    if (e.sizeLeft > 0) {
      e.sizeLeft--;
      if (e.sizeLeft === 0) this._setCardSize(e, null); // カードが 切れたら、とくせいの 大きさ（雪・人形）に もどる
    }
    for (const pc of [e, ...this.extrasOf(i)]) {
      pc.clear = false;
      pc.camoHidden = false;
    }
    // パカッター：カードを 使った あとで メインを 切りかえると、効果が かけらの ほうに のこる → 同じように 進める
    for (const pc of this.extrasOf(i)) {
      pc.holdUntil = 0;
      pc.shield = false;
      if (pc.invisLeft > 0) pc.invisLeft--;
      if (pc.sizeLeft > 0) {
        pc.sizeLeft--;
        if (pc.sizeLeft === 0) this._setCardSize(pc, null);
      }
    }
    if (traitOf(e).id === 'dice') this._rollDice(e); // サイコロン：番のたびに サイコロ
    if (traitOf(e).id === 'curry') this._gather(e); // カレーライス：人気者で みんな 寄ってくる
    if (traitOf(e).id === 'yut') this._rollYut(e); // ユンノ：番の はじめに 棒を 投げる
    if (traitOf(e).id === 'shagai') this._rollShagai(e); // シャガイン：番の はじめに 面が かわる
    if (traitOf(e).id === 'snowball' && e.snow > (traitOf(e).minSize ?? 0.75)) {
      // ユキダマン：溶けて 小さくなる
      e.snow = Math.max(traitOf(e).minSize ?? 0.75, e.snow * (traitOf(e).melt ?? 0.94));
      this._applySnow(e);
    }
    if (traitOf(e).id === 'melt') {
      // レイトウミカン：番が来るたびに 溶ける
      e.meltTurns++;
      this._applyMelt(e);
    }
    // カードの効果：ふでばこは おしまい・とうめいは のこりを へらす・ためうちは パワー
    e.shield = false;
    if (e.invisLeft > 0) e.invisLeft--;
    if (e.powerNext) {
      this.turn.powerMul *= e.powerNext;
      e.powerNext = 0;
      this._emit('cardFx', { type: 'powerReady', playerIndex: i, x: e.body.position.x, y: e.body.position.y });
    }
    // まきもどし：ターンの はじめの場所を おぼえておく
    e.prevTurnPos = e.curTurnPos;
    e.curTurnPos = { x: e.body.position.x, y: e.body.position.y };
    this._trySplit(i);
  }

  // ---- オンライン：ゲームの状態をまるごと保存・復元 ----
  /** 番の区切りで、ゲームの状態を JSON にできる形で書き出す */
  exportState() {
    const pack = (e, extra) => ({
      pid: e.pid,
      pi: e.playerIndex,
      extra,
      defId: e.def.id,
      half: !!e.def.look.half,
      shape: e.def.look.half ? e.def.shape : null,
      x: e.alive ? e.body.position.x : 0,
      y: e.alive ? e.body.position.y : 0,
      angle: e.alive ? e.body.angle : 0,
      alive: e.alive,
      baseMass: e.baseMass,
      size: e.size,
      sizeLeft: e.sizeLeft,
      cardSize: e.cardSize,
      cardMass: e.cardMass,
      traitMass: e.traitMass,
      frictionMul: e.frictionMul,
      maxSpeed: e.maxSpeed,
      anchored: e.anchored,
      anchorPending: e.anchorPending,
      hold: e.hold,
      gripPending: e.gripPending,
      grip: e.grip,
      gripScale: e.gripScale || 0,
      covered: e.covered,
      parts: e.parts,
      gathered: e.gathered,
      confused: e.confused,
      clear: e.clear,
      splitDone: e.splitDone,
      dice: e.dice,
      defUsed: e.defUsed,
      ghost: e.ghost,
      ghostEnd: e.ghostEnd,
      blockUsed: e.blockUsed,
      charged: e.charged,
      cornerUsed: e.cornerUsed,
      hatched: e.hatched,
      camoHidden: e.camoHidden,
      stampUsed: e.stampUsed,
      meltTurns: e.meltTurns,
      jankenUsed: e.jankenUsed,
      wobbly: e.wobbly,
      inked: e.inked,
      topFlicks: e.topFlicks,
      menkoUsed: e.menkoUsed,
      kickUsed: e.kickUsed,
      dolls: e.dolls,
      pinataBroken: e.pinataBroken,
      yut: e.yut,
      yutPower: e.yutPower,
      snow: e.snow,
      shagai: e.shagai,
      takrawLeft: e.takrawLeft,
      dominoUsed: e.dominoUsed,
      bambooUsed: e.bambooUsed,
      happy: e.happy,
      powerNext: e.powerNext,
      invisLeft: e.invisLeft,
      shield: e.shield,
      extraLife: e.extraLife,
      reverseNext: e.reverseNext,
      curTurnPos: e.curTurnPos,
      prevTurnPos: e.prevTurnPos,
      spinLeft: e.spinLeft,
      frozen: e.frozen,
      frozenAt: e.frozenAt,
    });
    return {
      v: 1,
      deskShape: this.desk.shape,
      turnIndex: this.turnIndex,
      turnCount: this.turnCount,
      phase: this.phase,
      result: this.result,
      pendingShrink: this.pendingShrink,
      fallOrder: this.fallOrder,
      time: this.time,
      nextPid: this._nextPid,
      players: this.players.map((p) => ({
        cardId: p.card ? p.card.def.id : null,
        cardUsed: p.card ? p.card.used : false,
        queue: (p.cardQueue || []).map((c) => c.id),
        skipNext: p.skipNext,
      })),
      pieces: [
        ...this.erasers.map((e) => pack(e, false)),
        ...this.extras.filter((e) => e.alive).map((e) => pack(e, true)),
      ],
      pencils: this.pencils
        .filter((pc) => pc.alive)
        .map((pc) => ({
          x: pc.body.position.x,
          y: pc.body.position.y,
          angle: pc.body.angle,
          length: pc.length,
          width: pc.width,
          look: pc.look,
          color: pc.color,
        })),
      junk: this.junk.filter((j) => j.alive).map((j) => this._junkPack(j)),
      nextJid: this._nextJid,
      tilt: this.tilt,
      blackout: this.blackout,
      blackHole: this.blackHole,
      wind: this.wind,
      bamboo: this.bamboo,
      waxZones: this.waxZones,
      raid: this.raid?.export() ?? null,
    };
  }

  _junkPack(j) {
    return {
      jid: j.jid, kind: j.kind, w: j.w, h: j.h, color: j.color,
      x: j.body.position.x, y: j.body.position.y, angle: j.body.angle,
    };
  }

  /** exportState() で書き出した状態にする（ほかの人の番が終わったとき） */
  importState(st) {
    Composite.clear(this.engine.world, false);
    this.desk.shape = { ...st.deskShape };
    this.turnIndex = st.turnIndex;
    this.turnCount = st.turnCount;
    this.phase = st.phase === 'over' ? 'over' : 'aim';
    this.result = st.result || null;
    this.pendingShrink = st.pendingShrink || null;
    this.fallOrder = [...(st.fallOrder || [])];
    this.time = st.time || 0;
    this.turn = this._newTurn();
    this._stillFrames = 0;
    this._movingMs = 0;
    this.players.forEach((p, i) => {
      const sp = (st.players || [])[i] || {};
      const def = sp.cardId ? findCard(sp.cardId) : null;
      p.card = def ? { def, used: !!sp.cardUsed } : null;
      p.cardQueue = (sp.queue || []).map((id) => findCard(id)).filter(Boolean);
      p.skipNext = !!sp.skipNext;
    });

    this.raid?.import(st.raid); // ボスの 大きさは 体力で きまるので 駒より 先に
    const erasers = [];
    this.extras = [];
    this.debris = [];
    for (const pk of st.pieces || []) {
      let def = this.raid?.isBoss(pk.pi) ? this.players[pk.pi].eraser : findEraser(pk.defId);
      if (pk.half) def = { ...def, shape: pk.shape, look: { ...def.look, half: true } };
      const e = this._makePiece(def, pk.pi, pk.x, pk.y, pk.angle);
      e.pid = pk.pid;
      Object.assign(e, {
        baseMass: pk.baseMass,
        cardMass: pk.cardMass,
        traitMass: pk.traitMass,
        frictionMul: pk.frictionMul,
        maxSpeed: pk.maxSpeed ?? e.maxSpeed,
        sizeLeft: pk.sizeLeft,
        cardSize: pk.cardSize || null,
        anchorPending: pk.anchorPending,
        hold: pk.hold,
        gripPending: pk.gripPending,
        grip: pk.grip,
        gripScale: pk.gripScale,
        covered: pk.covered,
        parts: pk.parts,
        gathered: pk.gathered,
        confused: pk.confused,
        clear: pk.clear,
        splitDone: pk.splitDone,
        dice: pk.dice || 0,
        defUsed: !!pk.defUsed,
        ghost: !!pk.ghost,
        ghostEnd: !!pk.ghostEnd,
        blockUsed: !!pk.blockUsed,
        charged: pk.charged ?? true,
        cornerUsed: !!pk.cornerUsed,
        hatched: !!pk.hatched,
        camoHidden: !!pk.camoHidden,
        stampUsed: !!pk.stampUsed,
        meltTurns: pk.meltTurns || 0,
        jankenUsed: !!pk.jankenUsed,
        wobbly: !!pk.wobbly,
        inked: !!pk.inked,
        topFlicks: pk.topFlicks || 0,
        menkoUsed: !!pk.menkoUsed,
        kickUsed: !!pk.kickUsed,
        dolls: pk.dolls || 0,
        pinataBroken: !!pk.pinataBroken,
        yut: pk.yut || 0,
        yutPower: pk.yutPower ?? 1,
        snow: pk.snow ?? 1,
        shagai: pk.shagai || 0,
        takrawLeft: pk.takrawLeft ?? 0,
        dominoUsed: !!pk.dominoUsed,
        bambooUsed: !!pk.bambooUsed,
        happy: !!pk.happy,
        powerNext: pk.powerNext || 0,
        invisLeft: pk.invisLeft || 0,
        shield: !!pk.shield,
        extraLife: !!pk.extraLife,
        reverseNext: !!pk.reverseNext,
        curTurnPos: pk.curTurnPos || { x: pk.x, y: pk.y },
        prevTurnPos: pk.prevTurnPos || null,
        isExtra: pk.extra,
        spinLeft: pk.spinLeft ?? e.spinLeft,
        frozen: pk.frozen || 0,
        frozenAt: pk.frozenAt ?? -1,
      });
      this._spinState(e);
      if (e.dice) e.dicePower = traitOf(e).faces?.[e.dice - 1]?.power ?? 1;
      if (e.ghost) e.body.collisionFilter.mask = 0;
      this._refreshOutline(e); // カバー・パーツの 状態に 合った 形に
      if (pk.size && pk.size !== 1) {
        Body.scale(e.body, pk.size, pk.size);
        e.size = pk.size;
      }
      this._applyMass(e);
      if (pk.anchored) {
        Body.setStatic(e.body, true);
        e.anchored = true;
      }
      if (!pk.alive) {
        e.alive = false;
        e.fall = { t: GAME.fallAnimMs * 3, x: pk.x, y: pk.y, angle: pk.angle, vx: 0, vy: 0, av: 0 };
        Composite.remove(this.engine.world, e.body);
      }
      if (pk.extra) this.extras.push(e);
      else erasers[pk.pi] = e;
    }
    this.erasers = erasers;
    this._nextPid = st.nextPid || this._nextPid;

    this.pencils = [];
    for (const pc of st.pencils || []) this._addPencil(pc.x, pc.y, pc.angle, pc);
    for (const pc of this.pencils) if (pc.look === 'domino') pc.body.plugin = { domino: true }; // ドミノン
    this._dominoQueue = [];
    this.tilt = st.tilt || null;
    this.blackout = st.blackout || null;
    this.blackHole = st.blackHole || null;
    if (st.wind) this.wind = { ...st.wind };
    this.bamboo = st.bamboo ? { ...st.bamboo } : null;
    this.junk = [];
    this._junkQueue = [];
    this._hatchQueue = [];
    for (const j of st.junk || []) this._addJunk(j);
    this._nextJid = st.nextJid || this._nextJid;
    this.waxZones = (st.waxZones || []).map((z) => ({ ...z }));
    this.posts = [];
    this._addPosts(); // 机の しかけ（ガス栓）は 机の設定から つくりなおす
  }

  /** オンラインで通信が切れた人を脱落させる（いまの番ならつぎの人へ） */
  eliminate(i) {
    const main = this.erasers[i];
    if (!main.alive) return;
    for (const e of [main, ...this.extrasOf(i)]) {
      e.alive = false;
      e.fall = { t: 0, x: e.body.position.x, y: e.body.position.y, angle: e.body.angle, vx: 0, vy: 0, av: 0 };
      Composite.remove(this.engine.world, e.body);
    }
    this.extras = this.extras.filter((x) => x.playerIndex !== i);
    if (!this.fallOrder.includes(i)) this.fallOrder.push(i);
    this._emit('fall', { playerIndex: i, x: main.fall.x, y: main.fall.y, gone: true });
    if (this._checkOver()) return;
    if (this.turnIndex === i) {
      this._zeroAll();
      this._advance();
    }
  }

  // ---- 外から見るための情報 ----
  _pieceView(e) {
    const src = e.alive
      ? { x: e.body.position.x, y: e.body.position.y, angle: e.body.angle }
      : { x: e.fall.x, y: e.fall.y, angle: e.fall.angle };
    const t = traitOf(e);
    return {
      pid: e.pid,
      playerIndex: e.playerIndex,
      def: e.def,
      alive: e.alive,
      size: e.size,
      isExtra: e.isExtra,
      ...(this.raid?.isBoss(e.playerIndex) ? { boss: { worn: this.raid.worn } } : null),
      ...src,
      fallProgress: e.fall ? Math.min(1, e.fall.t / GAME.fallAnimMs) : 0,
      effects: {
        big: e.size > 1 && !this.raid?.isBoss(e.playerIndex),
        mini: e.size < 1 && !this.raid?.isBoss(e.playerIndex),
        anchor: e.anchored || e.anchorPending,
        hold: e.hold,
        grip: !!e.grip || e.gripPending,
        confused: e.confused,
        clear: e.clear,
        invisible: e.invisLeft > 0,
        shield: e.shield,
        extraLife: e.extraLife,
        reversed: e.reverseNext,
        airborne: e.airborne,
        ...this._flyView(e), // 空中の 見た目（flying・airT・landing）
        spin: e.alive ? Math.round(e.body.angularVelocity * 100) / 100 : 0, // 回転の 速さ（見た目の 回転の 線）
        power: e.powerNext > 0,
        steamy: this._steamy(e), // ミソシル：湯気で 見えにくい（CPU の ねらいも ズレる）
        inked: e.inked, // ハゴイタンの 墨（ねらいの線が 見えない）
      },
      // とくせいの見た目（描画用）
      trait: {
        id: t.id,
        covered: e.covered,
        parts: e.parts,
        gathered: e.gathered,
        clear: e.clear,
        clearAlpha: e.camoHidden ? 0 : t.alpha ?? 0.3,
        squish: Math.max(0, 1 - (this.time - e.squishAt) / 350),
        vibrating: t.id === 'vibrate',
        camo: !!t.camo && !e.camoHidden, // イロカワールで 完全に見えないときは クリアンと同じ
        dice: e.dice,
        boosting: e.boostUntil > this.time,
        ghost: e.ghost,
        defUsed: e.defUsed,
        charging: t.id === 'charge' && !e.charged,
        glowing: t.id === 'glow' && !!this.desk.dark,
        toppled: e.toppleUntil > this.time,
        happy: e.happy,
        steamy: this._steamy(e),
        melt: traitOf(e).id === 'melt' ? Math.min(1, Math.max(0, e.meltTurns - 1) / (traitOf(e).turns ?? 6)) : 0,
        wobbly: e.wobbly,
        jankenUsed: e.jankenUsed,
        topTired: traitOf(e).id === 'top' && e.topFlicks >= (traitOf(e).turns ?? 3),
        kite: e.kiteUntil > this.time,
        menkoUsed: e.menkoUsed,
        yut: e.yut,
        broken: e.pinataBroken,
        dolls: e.dolls,
        kickUsed: e.kickUsed,
        brushing: e.brushUntil > this.time,
        shagai: e.shagai,
        takrawLeft: e.takrawLeft,
        snow: e.snow,
        center: traitOf(e).id === 'petanque' && Math.hypot(e.body.position.x, e.body.position.y) < (traitOf(e).center ?? 95),
        spinning: this._spinning(e), // ハンドスピナー
        spinLeft: traitOf(e).endless ? -1 : e.spinLeft,
        frozen: !!e.frozen, // 白の スピナーに こおらされた
      },
    };
  }

  getState() {
    return {
      desk: this.desk,
      phase: this.phase,
      turnIndex: this.turnIndex,
      turnCount: this.turnCount,
      players: this.players,
      result: this.result,
      raid: this.raid?.view() ?? null,
      curling: this.curling?.view() ?? null,
      pendingShrink: this.pendingShrink,
      waxZones: this.waxZones,
      curveActive: this.canSteer(this.turnIndex),
      glare: this.phase === 'aim' ? this.glareFor(this.turnIndex) : 0, // キラリンで 矢印がゆれる
      tilt: this.tilt,
      blackout: this.isBlackout(),
      blackHole: this.blackHole,
      posts: this.posts.map((p) => ({ x: p.x, y: p.y, r: p.r, w: p.w, h: p.h, angle: p.angle ?? 0, kind: p.kind })),
      // バンブーの 竹（次の 番で 閉じるなら closing）
      bamboo: this.bamboo
        ? { ...this.bamboo, closing: (this.turnCount + 1 - this.bamboo.start) % this.bamboo.every === 0 && this.turnCount + 1 < this.bamboo.until }
        : null,
      // ナットウで くっついている 2つ（糸を かく）
      stuck: this.turn.stuck && this.turn.stuck.a.alive && this.turn.stuck.b.alive
        ? { ax: this.turn.stuck.a.body.position.x, ay: this.turn.stuck.a.body.position.y, bx: this.turn.stuck.b.body.position.x, by: this.turn.stuck.b.body.position.y }
        : null,
      time: this.time,
      pencils: this.pencils
        .filter((pc) => pc.alive || (pc.fall && pc.fall.t < GAME.fallAnimMs))
        .map((pc) => ({
          x: pc.body.position.x,
          y: pc.body.position.y,
          angle: pc.body.angle,
          length: pc.length,
          width: pc.width,
          look: pc.look,
          color: pc.color,
          alive: pc.alive,
          fallProgress: pc.fall ? Math.min(1, pc.fall.t / GAME.fallAnimMs) : 0,
        })),
      erasers: this.erasers.map((e) => this._pieceView(e)),
      extras: this.extras.filter((e) => e.alive).map((e) => this._pieceView(e)),
      debris: this.debris.map((e) => this._pieceView(e)),
      junk: this.junk.map((j) =>
        j.alive
          ? { ...this._junkPack(j), alive: true, fallProgress: 0 }
          : {
              jid: j.jid, kind: j.kind, w: j.w, h: j.h, color: j.color,
              x: j.fall.x, y: j.fall.y, angle: j.fall.angle,
              alive: false, fallProgress: Math.min(1, j.fall.t / GAME.fallAnimMs),
            },
      ),
    };
  }

  /**
   * 位置だけの 写し。battle.js が 物理の 1コマと 1コマの 間を なめらかに かく ために 使う。
   * えんぴつの 並びは getState() と 同じ（落ちている ものは null）。
   */
  motionSnap() {
    const pos = (b) => ({ x: b.position.x, y: b.position.y, angle: b.angle });
    const byPid = new Map();
    // 落ちている とちゅうの ものも 入れる（スロー演出の 主役なので、いちばん なめらかに 見せたい）
    const put = (e) => {
      if (e.alive) byPid.set(e.pid, pos(e.body));
      else if (e.fall && e.fall.t < GAME.fallAnimMs) byPid.set(e.pid, { x: e.fall.x, y: e.fall.y, angle: e.fall.angle, fall: e.fall.t / GAME.fallAnimMs });
    };
    this.erasers.forEach(put);
    this.extras.forEach(put);
    this.debris.forEach(put);
    return {
      byPid,
      pencils: this.pencils
        .filter((pc) => pc.alive || (pc.fall && pc.fall.t < GAME.fallAnimMs))
        .map((pc) => (pc.alive ? pos(pc.body) : null)),
      junk: new Map(this.junk.filter((j) => j.alive).map((j) => [j.jid, pos(j.body)])),
    };
  }

  /** ていでん中か */
  isBlackout() {
    return !!this.blackout && this.turnCount >= this.blackout.fromTurn && this.turnCount < this.blackout.untilTurn;
  }

  /** CPU が計算に使う物理の値 */
  getEraserPhysics(i) {
    const e = this.erasers[i];
    const t = traitOf(e);
    // 机とのこすれ（_applyDeskBrake と同じ倍率。ワックス・こおりなどの 場所の分は のぞく）
    let local = (e.grip || 1) * e.frictionMul;
    if (t.id === 'brake') local *= t.scale ?? 1;
    if (t.slide && t.id !== 'crown' && t.id !== 'glow') local *= t.slide;
    const fa = e.baseFrictionAir * local;
    const max = e.maxSpeed * (i === this.turnIndex ? this.turn.powerMul : 1);
    return {
      maxSpeed: max, // 全力の 速さ（前の まさつでの 数字。本当の 速さは speedOf）
      speedOf: (strength) => kickSpeed(strength * max), // 強さ（0〜1）で 弾いた ときの はじめの 速さ
      strengthOf: (v) => unkickSpeed(v) / max, // はじめの 速さ v を 出す ための 強さ
      frictionAir: fa,
      brake: local * (e.baseBrake ?? 1), // ブレーキの強さの倍率（PHYSICS.kineticDecel × 机の すべりやすさ に かける）
      roll: !!e.rolls, // 玉の 止まり方（rollEase）を する か
      mass: e.body.isStatic ? Infinity : e.body.mass,
      rest: e.body.plugin?.rest ?? e.body.restitution, // はね返り（素材）
      extent: this.extentOf(i),
    };
  }

  distanceToEdge(x, y, ux, uy) {
    return distanceToEdge(this.desk, x, y, ux, uy);
  }

  edgeClearance(x, y) {
    return edgeClearance(this.desk, x, y);
  }
}
