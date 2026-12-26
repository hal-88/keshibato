// レイド（みんなで 巨大な ボスを たおす モード）の 数字
//
// ・ボスは はじめ 大きくて 重い。当てるたびに けずれて、小さく・軽く なる。机から 落としたら みんなの 勝ち
// ・みんなが 1回ずつ 弾いたら ボスの 番。次の 技は 1つ前に 予告する
// ・2〜4人は 1人 1機（落ちたら その 試合は もどれない）。全員 落ちたら 負け。ひとりの ときは 1回だけ もどれる
// ・ボスを 足す ときは BOSSES に 1つ 足す（技の 動きは logic/raid.js、絵は render/raidArt.js）
import { T } from '../i18n.js';
import { HIT_SHAPES } from './hitShapes.js';

/**
 * ボスたち（この 順番に 出てくる。前の ボスを たおすと 次が えらべる）
 *   eraser … ボスの 消しゴム（図鑑や ガチャには 入らない）
 *   shard  … たおすと もらえる「かけら」（erasers.js の id）
 *   intro  … ボスえらびの 画面で 出す ひとこと
 *   hp     … 体力（けずれる 量）。1回 しっかり 当てると 10 くらい（全力で 15 くらい）。人数ごと。2026-12-26 に 2倍に した（ゆぐ「HPが 低すぎる」）
 *   size・mass … 体の 大きさ・重さ（元気 → ぜんぶ けずれた）
 *   pushCap … ボスの 番 以外で ボスが 出せる 速さの 上限（重さを 無視して 動かす とくせい・カードが あっても、元気な うちは 落とせない）
 *   force  … 体当たり 以外の 技の 強さの 倍率（人数ごと）
 *   first  … はじめに 出す 技
 *   moves  … 技。weight は 出やすさ
 */
export const BOSSES = [
  {
    id: 'raid-boss',
    eraser: {
      id: 'raid-boss',
      boss: true,
      rarity: 'normal',
      name: T('ケシキング'),
      desc: T('巨大な消しゴムの王様。当てるたびにけずれて小さくなる'),
      shape: { type: 'rect', w: 88, h: 58, chamfer: 10 },
      look: { art: 'raidBoss', body: '#f4efe2', sleeve: '#7b3fa8', sleeveText: '' },
      stats: { power: 3, balance: 3, speed: 3 },
    },
    color: '#7b3fa8',
    shard: 'shard-keshiking',
    intro: T('体当たりと机ゆらしで落としにくる'),
    hp: { 1: 40, 2: 84, 3: 132, 4: 184 },
    size: { full: 2.7, worn: 1 },
    mass: { full: 13, worn: 1.0 },
    pushCap: { full: 2.2, worn: 26 },
    force: { 1: 0.95, 2: 0.95, 3: 1.08, 4: 1.2 },
    first: 'charge',
    moves: {
      // 体当たり：予告した 向きへ まっすぐ つっこむ。ふちの 手前（edgeRoom）で 止まる
      charge: { name: T('体当たり'), warn: T('赤い道からにげろ！'), weight: 38, edgeRoom: 75, maxDist: 620 },
      // 机ゆらし：机の まんなかから 外へ、みんなを push だけ すべらせる
      quake: { name: T('机ゆらし'), warn: T('ふちからはなれろ！'), weight: 31, push: 262 },
      // 消しカス ばらまき：ボスの まわり（体の 大きさ + range）に いる 人を ふきとばして、消しカスを 残す
      crumbs: { name: T('消しカスばくはつ'), warn: T('ボスからはなれろ！'), weight: 31, range: 295, push: 500, minPush: 215, count: 8, maxJunk: 14 },
    },
  },
  {
    id: 'raid-neri',
    eraser: {
      id: 'raid-neri',
      boss: true,
      rarity: 'normal',
      name: T('ネリゴン'),
      desc: T('巨大なねりけし。机にねばねばを残して、足を止めてくる'),
      shape: { type: 'circle', radius: 37 },
      look: { art: 'neriBoss', body: '#8fd0b4', sleeve: '#2f8f74', sleeveText: '' },
      stats: { power: 3, balance: 3, speed: 3 },
    },
    color: '#2f8f74',
    shard: 'shard-neri',
    intro: T('ねばねばをふむと止まってしまう'),
    hp: { 1: 40, 2: 84, 3: 132, 4: 184 },
    size: { full: 2.7, worn: 1 },
    mass: { full: 13, worn: 1.0 },
    pushCap: { full: 2.2, worn: 26 },
    // 3〜4人の 倍率は 1人 1機に した ときに 下げた（前は 1.25・1.45。もどれない ので、うで 6〜8本で 全員 とばされて 終わって いた）
    force: { 1: 1.1, 2: 1, 3: 1.1, 4: 1.15 },
    first: 'spit',
    // 机に 残す 床：scale … すべりにくさ（1 が ふつうの 机。大きいと 止まる・小さいと すべる）・max … 残る 数（こえたら 古い ものから きえる）
    floor: { kind: 'neri', scale: 3, max: 12 },
    moves: {
      // ねばねばダッシュ：体当たりの 通った あとに、ねばねばを 残す（every ごとに 半径 r）
      charge: { name: T('ねばねばダッシュ'), warn: T('赤い道からにげろ！'), weight: 32, edgeRoom: 75, maxDist: 620, trail: { every: 120, r: 46 } },
      // のびる うで：arms 本（人数で かわる）の うでを のばして、うでの 道に いる 人を 外へ push だけ とばす
      stretch: { name: T('のびるうで'), warn: T('うでの道からにげろ！'), weight: 52, arms: { 1: 4, 2: 4, 3: 6, 4: 8 }, reach: 470, half: 46, push: 500, minPush: 330 },
      // ねばねばとばし：みんなの いる ところ ＋ extra か所に ねばねばを おとす
      spit: { name: T('ねばねばとばし'), warn: T('丸いところからはなれろ！'), weight: 30, r: 66, extra: 3 },
    },
  },
  {
    id: 'raid-denki',
    eraser: {
      id: 'raid-denki',
      boss: true,
      rarity: 'normal',
      name: T('ギュイーン'),
      desc: T('巨大な電動消しゴム。モーター全開で近よるものをはじき飛ばす'),
      shape: { type: 'rect', w: 98, h: 46, chamfer: 18 },
      look: { art: 'denkiBoss', body: '#f6f3ea', sleeve: '#1f6fb5', sleeveText: '' },
      stats: { power: 3, balance: 3, speed: 3 },
    },
    color: '#1f6fb5',
    shard: 'shard-denki',
    intro: T('近づくか、はなれるか。技で安全な場所が変わる'),
    hp: { 1: 40, 2: 84, 3: 132, 4: 184 },
    size: { full: 2.7, worn: 1 },
    mass: { full: 13, worn: 1.0 },
    pushCap: { full: 2.2, worn: 26 },
    force: { 1: 1.05, 2: 0.88, 3: 1.05, 4: 1.2 },
    first: 'ring',
    moves: {
      charge: { name: T('ドリルダッシュ'), warn: T('赤い道からにげろ！'), weight: 32, edgeRoom: 75, maxDist: 680 },
      // 大回転：ボスの まわり（体の 大きさ + range）に いる 人を、まわる 向き（dir）の 横へ はじき飛ばす（side … 横向きの 強さ。1 で まっすぐ 横）
      spin: { name: T('大回転'), warn: T('ボスからはなれろ！'), weight: 34, range: 235, push: 560, minPush: 300, side: 0.75 },
      // ビリビリしんどう：ボスの まわりの 輪（体の 大きさ + inner から + outer まで）の 中だけ 外へ とばす。くっつくと 安全
      ring: { name: T('ビリビリしんどう'), warn: T('ボスにくっつくか、遠くへにげろ！'), weight: 34, inner: 58, outer: 400, push: 400 },
    },
  },
  {
    id: 'raid-kokuban',
    eraser: {
      id: 'raid-kokuban',
      boss: true,
      rarity: 'normal',
      name: T('コクバーン'),
      desc: T('巨大な黒板消し。粉をまいて、机ごとふきそうじする'),
      shape: { type: 'rect', w: 96, h: 54, chamfer: 9 },
      look: { art: 'kokubanBoss', body: '#3f4a5c', sleeve: '#b5642e', sleeveText: '' },
      stats: { power: 3, balance: 3, speed: 3 },
    },
    color: '#b5642e',
    shard: 'shard-kokuban',
    intro: T('粉の上にいると、ふかれて遠くまで飛ばされる'),
    hp: { 1: 48, 2: 78, 3: 132, 4: 184 },
    size: { full: 2.7, worn: 1 },
    mass: { full: 13, worn: 1.0 },
    pushCap: { full: 2.2, worn: 26 },
    force: { 1: 1.35, 2: 0.82, 3: 1.1, 4: 1.35 },
    first: 'powder',
    floor: { kind: 'chalk', scale: 0.45, max: 10 },
    moves: {
      charge: { name: T('粉まみれタックル'), warn: T('赤い道からにげろ！'), weight: 30, edgeRoom: 75, maxDist: 620, trail: { every: 150, r: 48 } },
      // ひとふき：机ぜんたいを 1つの 向きへ ふく。みんな push だけ すべる（粉の 上に いると push × slip）
      wipe: { name: T('ひとふき'), warn: T('矢印と反対のほうへにげろ！'), weight: 42, push: 360, slip: 1.7 },
      // 粉まき：みんなの いる ところ ＋ extra か所に よく すべる 粉を まく
      powder: { name: T('粉まき'), warn: T('丸いところからはなれろ！'), weight: 28, r: 70, extra: 3 },
    },
  },
];

// 当たり判定の 外形（王かん・つのも 当たる。表は hitShapes.js）
for (const b of BOSSES) if (HIT_SHAPES[b.eraser.id]) b.eraser.shape.hull = HIT_SHAPES[b.eraser.id];

export const findBoss = (id) => BOSSES.find((b) => b.id === id) || null;

export const RAID = {
  deskId: 'giant',
  minPlayers: 1,
  maxPlayers: 4,


  // けずれる 量＝当たった 速さ × 重さの 差 × ジャスト
  // minPower より 弱い 当たり（そっと ふれた）は、1つの 消しゴムで 1番に 1回だけ。どんなに 弱くても touch は けずれる
  wear: { minPower: 2, touch: 1, justMul: 1.3, sameHitMs: 150, maxPerHit: 22 },

  // 落ちた あと（2026-12-26 ゆぐ「ひとりは 1回 もどれる・2〜4人は 1人 1機」）
  //   ひとりの とき … soloRetries 回 もどれる（休まずに すぐ）
  //   2〜4人の とき … teamRevive が false なら 1人 1機（落ちたら その 試合は もどれない）。
  //                    true に すると 前の 形（restTurns 周 休んで、何度でも もどる）
  soloRetries: 1,
  teamRevive: false,
  restTurns: 1,

  // ボスは 元気な うち（体力が 残って いる あいだ）、自分の 番に 机から 出ない：
  // ふちまで edgeHold より 近づいたら その場で ふんばる（体当たりが はね返されたり すべりすぎたり して、自分で 落ちて いた）
  edgeHold: 18,

  // はじめの 席（机の 広さに 対する 場所）。角度は 90 が 手前
  seat: { w: 0.31, h: 0.34, angles: { 1: [90], 2: [135, 45], 3: [90, 210, 330], 4: [135, 225, 315, 45] } },

  // 長引いたら 机が けずれはじめる（この 周から）。けずれても ボスは 自分では 落ちない：
  // 縁から bossMargin より 外に なったら、slideMs かけて 内がわへ ずれる
  suddenDeath: { startLap: 12, shrinkPerLap: 100, bossMargin: 15, slideMs: 320 },

  // レイドでは 配らない カード（ボスを いきなり 落とせる・味方が こまる・きかない もの）
  bannedCards: [
    'swap', 'shuffle', 'seating', 'thief', 'blackhole', 'teleport', 'rewind', 'reverse',
    'hazure', 'roulette', 'okawari', 'blackout', 'tilt',
  ],
};

/** レイドの 人（または CPU の 仲間）の うしろに ボスを 足す */
export function withBoss(players, bossId = BOSSES[0].id) {
  const b = findBoss(bossId) || BOSSES[0];
  return [...players, { name: b.eraser.name, type: 'boss', eraser: b.eraser, color: b.color, card: null, boss: true }];
}
