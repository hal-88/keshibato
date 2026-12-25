// レイド（みんなで 巨大な ボスを たおす モード）の 数字
//
// ・ボスは はじめ 大きくて 重い。当てるたびに けずれて、小さく・軽く なる。机から 落としたら みんなの 勝ち
// ・みんなが 1回ずつ 弾いたら ボスの 番。次の 技は 1つ前に 予告する
// ・落ちた人は 1回 休んで もどってくる。全員が 同時に 落ちていたら 負け
import { T } from '../i18n.js';

export const RAID = {
  deskId: 'giant',
  minPlayers: 1,
  maxPlayers: 4,

  // ボスの 消しゴム（図鑑や ガチャには 入らない）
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

  // 体力（けずれる 量）。1回 しっかり 当てると 10 くらい。人数ごと
  hp: { 1: 20, 2: 42, 3: 66, 4: 92 },
  size: { full: 2.7, worn: 1 }, // 体の 大きさ（元気 → ぜんぶ けずれた）
  mass: { full: 13, worn: 1.0 }, // 重さ
  // ボスの 番 以外で ボスが 出せる 速さの 上限（重さを 無視して 動かす とくせい・カードが あっても、元気な うちは 落とせない）
  pushCap: { full: 2.2, worn: 26 },

  // けずれる 量＝当たった 速さ × 重さの 差 × ジャスト
  wear: { minPower: 2, justMul: 1.3, sameHitMs: 150, maxPerHit: 22 },

  // 落ちた人が 休む 回数／ひとりで 遊ぶ ときに もどれる 回数
  restTurns: 1,
  soloRetries: 2,

  // はじめの 席（机の 広さに 対する 場所）。角度は 90 が 手前
  seat: { w: 0.31, h: 0.34, angles: { 1: [90], 2: [135, 45], 3: [90, 210, 330], 4: [135, 225, 315, 45] } },

  // ボスの 技。weight は 出やすさ
  force: { 1: 0.95, 2: 0.95, 3: 1.08, 4: 1.2 }, // 机ゆらし・消しカスばくはつの 強さの 倍率（人数ごと）
  moves: {
    // 体当たり：予告した 向きへ まっすぐ つっこむ。ふちの 手前（edgeRoom）で 止まる
    charge: { name: T('体当たり'), warn: T('赤い道からにげろ！'), weight: 38, edgeRoom: 75, maxDist: 620 },
    // 机ゆらし：机の まんなかから 外へ、みんなを push だけ すべらせる
    quake: { name: T('机ゆらし'), warn: T('ふちからはなれろ！'), weight: 31, push: 262 },
    // 消しカス ばらまき：ボスの まわり（体の 大きさ + range）に いる 人を ふきとばして、消しカスを 残す
    crumbs: { name: T('消しカスばくはつ'), warn: T('ボスからはなれろ！'), weight: 31, range: 295, push: 500, minPush: 215, count: 8, maxJunk: 14 },
  },

  // 長引いたら 机が けずれはじめる（この 周から）
  suddenDeath: { startLap: 8, shrinkPerLap: 100 },

  // レイドでは 配らない カード（ボスを いきなり 落とせる・味方が こまる・きかない もの）
  bannedCards: [
    'swap', 'shuffle', 'seating', 'thief', 'blackhole', 'teleport', 'rewind', 'reverse',
    'hazure', 'roulette', 'okawari', 'blackout', 'tilt',
  ],
};

/** レイドの 人（または CPU の 仲間）の うしろに ボスを 足す */
export function withBoss(players) {
  return [...players, { name: RAID.eraser.name, type: 'boss', eraser: RAID.eraser, color: RAID.color, card: null, boss: true }];
}
