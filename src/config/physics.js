// 物理まわりの数値。遊びながらここを変えて調整する。
// 速さの単位は「1コマ（1/60秒）あたりに進む距離」。机の大きさは desks.js を参照。

export const PHYSICS = {
  // 弾く強さ全体の倍率。飛びすぎ・飛ばなすぎはまずここで調整する
  // （1 のとき全力で平均 約366 飛ぶ。いまの値で約8割）
  flickSpeedScale: 0.83,

  // パワー → 弾いたときの最大の速さ
  powerToMaxSpeed: { 1: 15.5, 2: 17.5, 3: 19, 4: 20.5, 5: 22 },

  // バランス → 重さ。大きいほど当てられても動きにくい
  // 消しゴムの大きさには関係なく、この数字で重さが決まる（大きさで強さがかたよらないように）
  balanceToMass: { 1: 3.9, 2: 4.25, 3: 4.6, 4: 4.95, 5: 5.3 },

  // ---- 机との まさつ（2026-12-26 見直し：実物の ゴムに 近づけた）----
  // 実物の 消しゴムは「速さに 関係なく 同じ 強さの ブレーキ」が かかる（かわいた まさつ）。
  // だから 氷の 上の ように すーっと 長く すべらず、すっと 進んで ピタッと 止まる。
  //   kineticDecel … その ブレーキ（1コマごとに 速さから 引く）。これが 主役
  //   frictionAir  … 速い ときだけ 少し きく ぶん（ゴムの ねばり）。速さに 比例
  // 全力で 飛ぶ きょりは 前（kineticDecel 0.06・frictionAir 0.04）と 同じに してある（シロカクで 約291）。
  // かわったのは 止まり方：止まる 前の 0.2秒で 進む きょり 5 → 18、止まるまで 1.02秒 → 0.73秒、
  // 弱く 弾いた ときは 前より 進まない（50%で 123 → 89）。測るのは node scripts/physics-report.mjs slide
  kineticDecel: 0.25,
  frictionAir: 0.0169,

  // ---- 玉の 止まり方（2026-12-29）----
  // 丸い 玉は すべるのでは なく 転がるので、ピタッと 止まらず、最後に ゆっくり コロコロ 進んで 止まる。
  //   ids   … 玉の 消しゴム（絵が 転がる ものと 同じ 7つ。絵の ほうは render/roll.js の ROLLERS）
  //   below … この 速さより おそく なったら 玉の 止まり方に する（1コマに 進む きょり）
  //   tail  … 止まる 直前の ブレーキの 倍率（小さいほど 長く コロコロ する）
  // below より 速い ところから 止まるまでの きょりは ふつうの 消しゴムと 同じ（とちゅうで 少し 強く ブレーキを かけて 合わせる。
  // 強さは 下の rollEase が 自動で 計算）。かわるのは 止まり方：全力で 止まるまで 44 → 54コマ、最後の 15 を 進むのに 12 → 21コマ（ユキダマン）。
  // 弱く 押された ときだけ ふつうより 少し 遠くまで 転がる（速さ 5 で +3・3 で +7・2 で +6。よく すべる 机では もう少し）。
  // 外から 押され つづけて いる 間（傾きの カード など）は ゆるめない（Game.js の _applyDeskBrake。いつまでも 止まらなく なる ため）。
  // 強さ（CPU どうし。なし → あり）：2人 平均 51.4 → 50.7%・4人 平均 17.4 → 16.1%。
  // below 9・tail 0.1 に すると もっと 長く 転がるが、コロビー 65 → 60%・ペタン 53 → 48% と 弱く なる。below 5・tail 0.1 なら 強さは 変わらない
  rolling: {
    ids: ['koromaru', 'petan', 'yukidaman', 'boccia', 'takuro', 'reitoumikan', 'korobee'],
    below: 7,
    tail: 0.12,
    minBrake: 0.02, // ブレーキの 下限（1コマごとに 速さから 引く）。ワックス・こおりの 上で いつまでも 止まらない のを ふせぐ
  },

  // スピード → まさつの 倍率（小さいほど よく すべる）。kineticDecel と frictionAir の 両方に かける
  speedToFriction: { 1: 1.104, 2: 1.052, 3: 1, 4: 0.958, 5: 0.927 },

  // 前の まさつの 数字。この ゲームの「速さ」の 数字（弾く 速さ powerToMaxSpeed・とくせいや カードの 押す 速さ）は
  // 前の まさつで 決めた もの。ゲームの 中で「前と 同じ きょりだけ 進む 速さ」に 換算して 使う（下の kickSpeed）。
  // だから 引いた 長さ → 飛ぶ きょり、押される きょりは 前と 同じで、かわるのは 進み方（すっと 進んで ピタッと 止まる）だけ
  legacy: { kineticDecel: 0.06, frictionAir: 0.04 },
  // 貫き（カード・ショウジョウヅツ）が いきおいを たもつ 時間の 倍率。
  // 新しい まさつでは 同じ きょりを 約8割の 時間で 進むので、たもつ 時間も 同じだけ 短く する
  holdTime: 0.8,

  // 回転（消しゴムの中心からずらして弾く）
  spin: {
    maxAngular: 0.6, // いちばん端を弾いたときの回転の速さ（2026-11-16：0.45 → 0.6）
    minPowerShare: 0.4, // 弱く 弾いても、回転は この割合まで かかる（のこりは 弾く 強さに 比例）
    deadZone: 0.15, // 中心のこの割合の範囲なら回転なし（まっすぐ）
    curve: 0.025, // 回転しているとき、進む向きが曲がる強さ
    // ---- 回転と すべりは 机の まさつを 分け合う（2026-12-26：実物と 同じ しくみに）----
    //   速く すべって いる 間は 回転が 止まりにくい／速く 回って いると よく すべる／止まる ときは だいたい いっしょ。
    //   「回る ふちの 速さ」＝ 回転の 速さ × 消しゴムの 大きさ（形から 計算。Game.js の _spinRadius）
    friction: 0.015, // その場で 回って いる ときの 回転の ブレーキ（1コマごとに 回転から 引く。大きさ sizeRef の 消しゴムで）
    sizeRef: 29, // ↑の 基準の 大きさ（シロカク）。小さい 消しゴムほど 回転が 早く 止まり、大きいほど 長く 回る
    sizeMin: 20, // 大きさの 差が ききすぎない ように、この 間に おさめて 計算する
    sizeMax: 45,
    slideEase: 5.5, // すべって いる 間は 回転の ブレーキが 弱まる（大きいほど 弱まる。実物は 2 くらいだが、飛んで いる 間 ずっと 回る 持ち味を 残す ため 大きめ）
    glide: 0.3, // 回って いると 机の ブレーキが へる（大きいほど よく すべる。実物は 1 くらいだが、ぶつかって 回った だけで 遠くへ 行きすぎるので 弱め）
    // 測った 数字（シロカク・全力＋回転いっぱい）：前へ 320（まっすぐ 295）・よこへ 74・4.1回転・1.2秒。その場で 回すと 1.3回転
    hitKick: 0.25, // ぶつかったとき、くるっと回る強さ。当たった 場所が まん中から ずれているほど 大きい（まん中なら 回らない）
    hitDeflect: 0.1, // 回りながら ぶつかると、自分が よこへ それる 強さ（回転の 速さ × 大きさ × これ）
    hitSpinKeep: 0.5, // ぶつかった あとに のこる 回転の 割合
  },

  // 当たり方による 威力の 差（2026-11-16。Game.js の _hitTransfer）
  //   まん中を まっすぐ つく → 押す 力が いちばん 強い／はしに 当たる → 弱い／
  //   回転を かけて 当てる → 押す 力は 弱く なるが、相手が 回って よこへ それる
  hit: {
    centerPower: 1.03, // まん中を まっすぐ ついた ときの 押す 力の 倍率（相手の 速さに かける）
    edgePower: 0.86, // いちばん はしに 当たった ときの 倍率（まん中との 間は なめらかに かわる）
    spinPushLoss: 0.55, // 回転いっぱいで 当てた ときに へる 押す 力の 割合（回転の 速さに 比例）
    spinTransfer: 0.9, // 当てた 側の 回転が 相手に うつる 割合（相手は 逆向きに 回る。歯車と 同じ）
    spinThrow: 0.12, // 回転で 相手を よこへ はじく 強さ（回転の 速さ × 大きさ × これ）
    spinDelayMs: 100, // 回転が うつるまでの 時間（ぶつかった しゅんかんは くっついているので、はなれてから）
    minScale: 0.5, // 倍率の 下限・上限（1回の ぶつかりで）
    maxScale: 1.15,
    justCenter: 0.9, // 「ジャスト！」と 出す まん中の 近さ（1 が ど真ん中）
    justPower: 6, // 「ジャスト！」と 出す ぶつかる 強さ
  },

  // ぶつかったときのはね返り（0〜1）。ふつうの 消しゴム（プラスチック消しゴム）の 数字。
  // 2つが ぶつかった ときは「やわらかい ほう」（小さい ほう）で きまる
  restitution: 0.45,
  // 素材ごとの はね返り。soft＝ねりけし・布・食べ物の ように やわらかい もの（ぶつかっても あまり はねない）、
  // hard＝金ぞく・ガラス・木・かたい プラスチック（かたい もの どうしだと カチンと よく はねる）
  materials: { soft: 0.3, hard: 0.6 },
  // どの 消しゴムが どの 素材か（書いて いない ものは ふつうの 消しゴム）。erasers.js に material: 'soft' と 書いても よい
  materialOf: {
    // やわらかい
    nerikeshi: 'soft', 'shard-neri': 'soft', otedama: 'soft', purin: 'soft', yukidaman: 'soft', softmen: 'soft', agepan: 'soft', 'shard-kokuban': 'soft',
    // かたい：文房具
    stapler: 'hard', enpitsu: 'hard', sharpen: 'hard', hasami: 'hard', clip: 'hard', nori: 'hard', compass: 'hard', bundoki: 'hard', tape: 'hard', marker: 'hard', cap: 'hard', kachikochi: 'hard',
    // かたい：金ぞく・ガラス・こおり
    korocoin: 'hard', kinmedal: 'hard', torophin: 'hard', oukan: 'hard', korobee: 'hard', hajiking: 'hard', kagamin: 'hard', icekeshi: 'hard', reitoumikan: 'hard', petan: 'hard', kaarin: 'hard',
    // かたい：木・プラスチックの おもちゃ
    saikoron: 'hard', blocken: 'hard', dominon: 'hard', komawaru: 'hard', kendaman: 'hard', mollucky: 'hard', banbuu: 'hard', homerun: 'hard', shagain: 'hard', yunno: 'hard', mancalan: 'hard', matoryo: 'hard', 'shard-denki': 'hard',
    'spinner-red': 'hard', 'spinner-blue': 'hard', 'spinner-yellow': 'hard', 'spinner-green': 'hard', 'spinner-white': 'hard', 'spinner-black': 'hard', 'spinner-silver': 'hard', 'spinner-gold': 'hard',
  },
  friction: 0.4, // 消しゴムどうしがこすれるときのまさつ（大きいと、こすれて回りやすい）

  // 止まったとみなす速さ。これより遅い状態が stopFrames コマ続いたらターン終了
  stopSpeed: 0.08,
  stopAngularSpeed: 0.012,
  stopFrames: 15,
  maxTurnMs: 9000, // 念のための上限。これを過ぎたら強制的にターン終了

  // すりぬけ防止（Game.js の _guardTunnel）。確かめるのは node scripts/test-tunnel.mjs
  tunnel: {
    minSpeed: 8, // 1コマに これより 進む 消しゴムだけ 調べる（ふつうの 全力は 13〜18）
    probe: 4, // 進む 先を 調べる 細かさ（px）
    overlap: 1, // 引きもどした あと、相手と 重ねる 深さ（px。重なって いないと 当たりに ならない）
  },

  timeStep: 1000 / 60,
};

/** 速さ v で すべりはじめた ときに 進む きょり（まさつの 倍率 1・机の 上。frictionAir k・kineticDecel c） */
function slideDist(v, k, c) {
  return v <= 0 ? 0 : v / k - (c / (k * k)) * Math.log(1 + (k * v) / c);
}

/**
 * 押す 速さの 換算。とくせい・カードの「押す 速さ」（前の まさつで 決めた 数字）p を、
 * 今の まさつで 同じ きょりだけ 進む 速さに 直す。
 * @param p    押す 速さ（前の まさつでの 数字）
 * @param from 押される 前の 速さ（もう 動いて いる 相手を 押す とき。止まって いれば 0）
 * @returns    足す 速さ
 */
export function kickSpeed(p, from = 0) {
  if (!(p > 0)) return p;
  const L = PHYSICS.legacy;
  const k = PHYSICS.frictionAir;
  const c = PHYSICS.kineticDecel;
  const want = slideDist(from, k, c) + slideDist(from + p, L.frictionAir, L.kineticDecel) - slideDist(from, L.frictionAir, L.kineticDecel);
  // slideDist(x) = want に なる x を さがす（ニュートン法。かたむきは x / (c + k x)）
  let x = Math.max(from + p, Math.sqrt(2 * c * want));
  for (let i = 0; i < 8; i++) x -= ((slideDist(x, k, c) - want) * (c + k * x)) / x;
  return Math.max(0, x - from);
}

// ---- 玉の 止まり方（PHYSICS.rolling）----
/** 速さ v から 止まるまでに 進む きょり（1コマずつ。Game.js の _applyDeskBrake と 同じ 順）。grip が あれば 玉の 止まり方 */
function rollDist(v, grip = null) {
  const R = PHYSICS.rolling;
  let d = 0;
  for (let n = 0; n < 3000 && v > 0; n++) {
    let g = 1;
    if (grip !== null && v < R.below) {
      const x = v / R.below;
      g = R.tail + (1 - R.tail) * x + 4 * grip * x * (1 - x);
    }
    v = Math.max(0, v - PHYSICS.kineticDecel * g) * (1 - PHYSICS.frictionAir * g);
    d += v;
  }
  return d;
}
let gripMemo = { key: '', grip: 0 };
/** とちゅうで 強める ブレーキの 大きさ：below から 止まるまでの きょりが ふつうと 同じに なる 値を さがす */
function rollGrip() {
  const R = PHYSICS.rolling;
  const key = `${R.below},${R.tail},${PHYSICS.kineticDecel},${PHYSICS.frictionAir}`;
  if (gripMemo.key !== key) {
    const want = rollDist(R.below);
    let lo = 0;
    let hi = 4;
    for (let i = 0; i < 40; i++) {
      const m = (lo + hi) / 2;
      if (rollDist(R.below, m) > want) lo = m;
      else hi = m;
    }
    gripMemo = { key, grip: (lo + hi) / 2 };
  }
  return gripMemo.grip;
}

/**
 * 玉の 止まり方：速さ v の ときに、机の ブレーキ（kineticDecel・frictionAir の 両方）へ かける 倍率。
 * below より 速ければ 1（ふつうと 同じ）。おそく なると いったん 少し 強く（1.2倍 くらい）、止まる 直前は tail まで 弱く なる
 */
export function rollEase(v) {
  const R = PHYSICS.rolling;
  if (!(v < R.below)) return 1;
  const x = Math.max(0, v) / R.below;
  return R.tail + (1 - R.tail) * x + 4 * rollGrip() * x * (1 - x);
}

/**
 * 玉の、速さに 関係なく かかる ブレーキ（1コマごとに 速さから 引く 量）。decel＝ふつうの 消しゴムなら かかる 量、k＝1コマの 長さの 倍率。
 * rollEase で ゆるめるが、minBrake より 下には しない（もとから それより 小さい ときは もとの まま）
 */
export function rollBrake(decel, v, k = 1) {
  return Math.max(decel * rollEase(v), Math.min(decel, PHYSICS.rolling.minBrake * k));
}

/** kickSpeed の 逆：今の まさつでの 速さ v を、前の まさつでの 数字に もどす（CPU が 弾く 強さを 決める ときに 使う） */
export function unkickSpeed(v) {
  if (!(v > 0)) return 0;
  const L = PHYSICS.legacy;
  const want = slideDist(v, PHYSICS.frictionAir, PHYSICS.kineticDecel);
  let x = v;
  for (let i = 0; i < 8; i++) x -= ((slideDist(x, L.frictionAir, L.kineticDecel) - want) * (L.kineticDecel + L.frictionAir * x)) / x;
  return Math.max(0, x);
}
