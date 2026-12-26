// 消しゴムの設定。ここに1項目追加すれば、新しい消しゴムが増える。
//
// shape（形・当たり判定）
//   rect    … 長方形。w×h、chamfer は角の丸み
//   polygon … 正多角形。sides 角形、radius は中心から角までの長さ
//   circle  … 円。radius
// look（見た目）… body は本体の色、sleeve は紙ケースの色、sleeveText はケースの文字
//                  art があると、その名前の絵（render/stationeryArt.js・render/eraserArt.js）で描く
// stats（ステータス）… パワー・バランス・スピード（各1〜5、合計9）
// trait（とくせい）… その消しゴムだけの能力。id で種類、name と desc は画面に出す説明、
//                    ほかの数字は強さ（しくみは logic/Game.js の「とくせい」のところ）
// rarity … normal / rare / superrare / ultra（SSR）/ legend（UR）。強さは変わらない。
//          レアほど CPU が使うことが少なく、ガチャでも出にくい（ERASER_RARITY の weight）
// kind … 'chara' はキャラ消しゴム、'special' はガチャ限定の「とくべつ消しゴム」、'kyushoku' は給食シリーズ、'mukashi' は昔あそびシリーズ、'sekai' は世界の遊びシリーズ（図鑑で分けて表示）
// gacha … true ならガチャでしか手に入らない（文房具・とくべつ消しゴム）。
//         それ以外は、はじめから持っている（START_ERASER_IDS）か、CPUにかつと手に入る

// 消しゴムのレア度。weight は出やすさ（CPU が選ぶとき・ガチャ）
import { T } from '../i18n.js';
import { HIT_SHAPES } from './hitShapes.js';
export const ERASER_RARITY = {
  normal: { label: T('ノーマル'), weight: 3 },
  rare: { label: T('レア'), weight: 1.2 },
  superrare: { label: T('スーパーレア'), weight: 0.4 },
  ultra: { label: T('ウルトラレア'), weight: 0.15 }, // SSR
  legend: { label: T('レジェンド'), weight: 0.06 }, // UR
  champion: { label: T('チャンピオン'), weight: 0.01 }, // トーナメント優勝 限定（ガチャやCPUには出ない）
  boss: { label: T('ボス'), weight: 0.01 }, // レイドの ボスの かけら（ガチャやCPUには出ない）
};

/** レア度の重みで1つえらぶ */
export function pickByRarity(list) {
  const w = (e) => ERASER_RARITY[e.rarity || 'normal'].weight;
  const total = list.reduce((sum, e) => sum + w(e), 0);
  let r = Math.random() * total;
  for (const e of list) {
    r -= w(e);
    if (r < 0) return e;
  }
  return list[list.length - 1];
}

export const STAT_LABELS = {
  power: T('パワー'),
  balance: T('バランス'),
  speed: T('スピード'),
};

export const ERASERS = [
  // ---- ふつうの消しゴム ----
  {
    id: 'white-standard', rarity: 'normal',
    name: T('シロカク'),
    desc: T('普通の白い角消し。バランス型で、初めての人におすすめ'),
    shape: { type: 'rect', w: 64, h: 32, chamfer: 4 },
    look: { body: '#f8f8f3', sleeve: '#3d8be0', sleeveText: T('けしごむ') },
    stats: { power: 3, balance: 3, speed: 3 },
  },
  {
    id: 'jumbo', rarity: 'normal',
    name: T('ドッシリン'),
    desc: T('大きくて重いジャンボ消しゴム。弾きにくいけど落ちにくい'),
    shape: { type: 'rect', w: 80, h: 42, chamfer: 5 },
    look: { body: '#fbfbf5', sleeve: '#2fae63', sleeveText: T('ドッシリ') },
    stats: { power: 3, balance: 5, speed: 1 },
  },
  {
    id: 'chibikeshi', rarity: 'normal',
    name: T('チビケシ'),
    desc: T('使い切る寸前の小さいやつ。当たりにくいけど飛ばされやすい'),
    shape: { type: 'rect', w: 34, h: 22, chamfer: 9 },
    look: { body: '#efece2', smudge: true },
    stats: { power: 3, balance: 2, speed: 4 },
  },
  {
    id: 'hosokeshi', rarity: 'normal',
    name: T('スティッカー'),
    desc: T('ペン型・ノック式。細長くて、角度で戦うタイプ'),
    shape: { type: 'rect', w: 86, h: 18, chamfer: 6 },
    look: { art: 'knock', body: '#7e57c2' },
    stats: { power: 5, balance: 1, speed: 3 },
    trait: { id: 'spinny', name: T('くるくる'), desc: T('回転がかかりやすく、長く回る'), spinScale: 1.7, spinFriction: 1.2 },
  },
  {
    id: 'sunakeshi', rarity: 'normal',
    name: T('ザラボン'),
    desc: T('ざらざらの砂消し。滑らずピタッと止まる'),
    shape: { type: 'rect', w: 66, h: 30, chamfer: 3 },
    look: { body: '#8d99a8', speckle: '#5d6876', sleeve: '#d9534f', sleeveText: T('ザラ'), sleeveRatio: 0.45 },
    stats: { power: 4, balance: 4, speed: 1 },
    trait: { id: 'brake', name: T('ピタッ'), desc: T('ブレーキが強く、すぐ止まる'), scale: 1.2 },
  },
  {
    id: 'nerikeshi', rarity: 'rare',
    name: T('グニャット'),
    desc: T('ぐにゃぐにゃの練り消し。ぶつかると変形して衝撃を吸収'),
    shape: { type: 'circle', radius: 24 },
    look: { body: '#98a3b3', blob: true },
    stats: { power: 1, balance: 4, speed: 4 },
    trait: { id: 'absorb', name: T('ぐにゃっ'), desc: T('当てられると、勢いを少し吸い込む'), keep: 0.7 },
  },
  {
    id: 'kadodarake', rarity: 'rare',
    name: T('カクカクン'),
    desc: T('角がたくさんある多面体。机の端で粘る'),
    shape: { type: 'polygon', sides: 7, radius: 31 },
    look: { body: '#fff1b8', facet: '#f2d77a' },
    stats: { power: 4, balance: 3, speed: 2 },
    trait: { id: 'edgeGrip', name: T('踏ん張り'), desc: T('縁の近くでは、角が引っかかって止まりやすい'), range: 45, scale: 3.5 },
  },
  {
    id: 'matomaru', rarity: 'rare',
    name: T('マトマール'),
    desc: T('カスがまとまるタイプ。当てるたびに少しずつ重くなる'),
    shape: { type: 'rect', w: 60, h: 30, chamfer: 6 },
    look: { body: '#dff0ff', sleeve: '#4aa3df', sleeveText: T('まとまる'), crumbs: true },
    stats: { power: 2, balance: 3, speed: 4 },
    trait: { id: 'gather', name: T('まとまる'), desc: T('ぶつかるたびに重くなる（最大1.6倍）'), perHit: 0.1, max: 1.6 },
  },
  {
    id: 'clear', rarity: 'superrare',
    name: T('クリアン'),
    desc: T('透き通った透明消しゴム'),
    shape: { type: 'rect', w: 58, h: 30, chamfer: 6 },
    look: { art: 'clear', body: '#bfe6ff' },
    stats: { power: 3, balance: 2, speed: 4 },
    trait: { id: 'clear', name: T('すけすけ'), desc: T('弾いて止まると、次の自分の番まで 完全に見えなくなる（CPUの狙いもズレる）'), aimErrorDeg: 22, alpha: 0 },
  },
  {
    id: 'kurokeshi', rarity: 'rare',
    name: T('クロケシ'),
    desc: T('黒くて渋い消しゴム。汚れも作戦も気にしない'),
    shape: { type: 'rect', w: 62, h: 30, chamfer: 4 },
    look: { body: '#2b2b30', sleeve: '#e6e6e6', sleeveText: T('クロ'), sleeveTextColor: '#2b2b30' },
    stats: { power: 3, balance: 4, speed: 2 },
    trait: { id: 'guard', name: T('ガード'), desc: T('相手のカードの効果を受けない（スキップ・入れ替え・扇風機・地震・ぐるぐる・ワックスがけ・消しくず・逆さま・縮めビーム・傾き・シャッフル）') },
  },
  {
    id: 'koromaru', rarity: 'normal',
    name: T('ころまる'),
    desc: T('真ん丸のボール型。よく転がる'),
    shape: { type: 'circle', radius: 21 },
    look: { art: 'ball', body: '#ffd7e6' },
    stats: { power: 3, balance: 2, speed: 4 },
    trait: { id: 'brake', name: T('ころころ'), desc: T('止まりにくい。遠くまで転がる'), scale: 0.9 },
  },
  {
    id: 'fruit', rarity: 'rare',
    name: T('フルーツン'),
    desc: T('イチゴの匂いつき消しゴム'),
    shape: { type: 'rect', w: 52, h: 32, chamfer: 10 },
    look: { art: 'fruit', body: '#ffd1dc' },
    stats: { power: 2, balance: 3, speed: 4 },
    trait: {
      id: 'confuse', name: T('甘い香り'),
      desc: T('当たった相手は 混乱する。次に弾くとき、5回に1回くらい 反対の向きに 弱く飛んでしまう'),
      backChance: 0.2, backPower: 0.3, // 反対に飛ぶ確率と、そのときの強さ
    },
  },
  {
    id: 'pakatter', rarity: 'superrare',
    name: T('パカッター'),
    desc: T('半分に割れたやつ。ピンチになると2つに分かれる'),
    shape: { type: 'rect', w: 60, h: 30, chamfer: 4 },
    look: { art: 'pakatter', body: '#f6f6f0', sleeve: '#ff9f43' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: {
      id: 'split', name: T('分裂'),
      desc: T('縁の近くで自分の番が来ると、2つに分かれる。どっちかが残っていればセーフ'),
      pinch: 75, pieceScale: 0.62, massScale: 0.6,
    },
  },
  {
    id: 'gardon', rarity: 'rare',
    name: T('ガードン'),
    desc: T('カバー（スリーブ）つき。初めはカバーで守られている'),
    shape: { type: 'rect', w: 62, h: 32, chamfer: 4 },
    look: { art: 'cover', body: '#f8f8f3', sleeve: '#26a69a' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: {
      id: 'cover', name: T('カバー'),
      desc: T('カバーがある間は重い。強く当たるとカバーが外れて、軽く滑りやすくなる。外れたカバーは机に転がる'),
      massScale: 1.3, breakPower: 7, afterMass: 0.95, afterFriction: 0.95,
      drop: { w: 50, h: 16, color: '#26a69a' }, // 外れたカバー（机の上にころがる）
    },
  },
  {
    id: 'buruburu', rarity: 'rare',
    name: T('ブルブル'),
    desc: T('電動消しゴム。ブルブル震えている'),
    shape: { type: 'rect', w: 66, h: 22, chamfer: 8 },
    look: { art: 'electric', body: '#455a64' },
    stats: { power: 2, balance: 3, speed: 4 },
    trait: { id: 'vibrate', name: T('振動'), desc: T('止まりかけても、震えて少し前に進む'), accel: 0.12, ms: 600 },
  },
  {
    id: 'kachikochi', rarity: 'normal',
    name: T('カチコチ'),
    desc: T('硬めの製図用。よく滑って遠くまで飛ぶ'),
    shape: { type: 'rect', w: 64, h: 24, chamfer: 2 },
    look: { body: '#eef3f7', sleeve: '#1f3b57', sleeveText: T('カチコチ') },
    stats: { power: 4, balance: 1, speed: 4 },
    trait: { id: 'brake', name: T('つるーん'), desc: T('止まりにくい。遠くまで滑る'), scale: 0.95 },
  },
  {
    id: 'fuwakaru', rarity: 'normal',
    name: T('ポヨン'),
    desc: T('柔らかタイプ。ぽよんと 跳ねる'),
    shape: { type: 'rect', w: 50, h: 28, chamfer: 10 },
    look: { body: '#ffe6ee', sleeve: '#f48fb1', sleeveText: T('ポヨン') },
    stats: { power: 2, balance: 3, speed: 4 },
    trait: { id: 'bouncy', name: T('ぽよーん'), desc: T('当たった相手を、大きくはね返す'), push: 0.17, max: 3.5 },
  },
  {
    id: 'twotone', rarity: 'rare',
    name: T('ツートン'),
    desc: T('鉛筆用（赤）とインク用（青）の2色'),
    shape: { type: 'rect', w: 66, h: 28, chamfer: 4 },
    look: { art: 'twotone', front: '#ef5350', back: '#42a5f5' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: {
      id: 'twoTone', name: T('前と後ろ'),
      desc: T('赤い側で当てると相手を強く押す。青い側は当てられても動きにくい'),
      attack: 0.2, defend: 0.8, max: 4,
    },
  },
  {
    id: 'gattain', rarity: 'superrare',
    name: T('ガッタイン'),
    desc: T('組み立て式の面白消しゴム'),
    shape: { type: 'rect', w: 64, h: 34, chamfer: 3 },
    look: { art: 'parts', body: '#fff3e0' },
    stats: { power: 2, balance: 5, speed: 2 },
    trait: {
      id: 'parts', name: T('パーツ'),
      desc: T('強く当たるとパーツが外れて、軽く・速く・強くなる（3回まで）。外れたパーツは机に転がる'),
      count: 3, breakPower: 7, massStep: 0.93, frictionStep: 0.97, speedStep: 1.08,
      // 外れたパーツ（のこりの数の番号のものが外れる：ぼうし→右うで→左うで）
      drops: [
        { w: 10, h: 22, color: '#42a5f5' },
        { w: 10, h: 22, color: '#ef5350' },
        { w: 22, h: 10, color: '#ffca28' },
      ],
    },
  },
  {
    id: 'cap', rarity: 'normal',
    name: T('エンピツボウシ'),
    desc: T('鉛筆のおしりの消しゴム。超小型・超軽量。当たれば強いけど扱いが難しい'),
    shape: { type: 'rect', w: 24, h: 24, chamfer: 8 },
    look: { body: '#ff9cc0', sleeve: '#c9ccd1', sleeveRatio: 0.32 },
    stats: { power: 5, balance: 1, speed: 3 },
  },
  {
    id: 'sankaku', rarity: 'normal',
    name: T('三角消し'),
    desc: T('とがった三角。当たるとくるくる回る'),
    shape: { type: 'polygon', sides: 3, radius: 34 },
    look: { body: '#c9f2d9', facet: '#8fd8ad' },
    stats: { power: 5, balance: 2, speed: 2 },
  },
  {
    id: 'cube', rarity: 'normal',
    name: T('キューブ消し'),
    desc: T('真四角。どこから当たっても安定'),
    shape: { type: 'rect', w: 42, h: 42, chamfer: 5 },
    look: { body: '#fbfbf4', sleeve: '#ff8a3d', sleeveText: T('かく'), sleeveRatio: 0.6 },
    stats: { power: 2, balance: 4, speed: 3 },
  },

  // ---- キャラ消しゴム（オリジナルの動物） ----
  {
    id: 'neko', rarity: 'normal', kind: 'chara',
    name: T('ねこまる'),
    desc: T('気まぐれな 猫の消しゴム。すばしっこい'),
    shape: { type: 'circle', radius: 24 },
    look: { art: 'cat', body: '#ffb74d' },
    stats: { power: 3, balance: 2, speed: 4 },
  },
  {
    id: 'inu', rarity: 'normal', kind: 'chara',
    name: T('わんけし'),
    desc: T('元気な 犬の消しゴム。体当たりが得意'),
    shape: { type: 'circle', radius: 25 },
    look: { art: 'dog', body: '#c8a27a' },
    stats: { power: 4, balance: 3, speed: 2 },
  },
  {
    id: 'dino', rarity: 'rare', kind: 'chara',
    name: T('ガオザウルス'),
    desc: T('恐竜の消しゴム。どっしり強い'),
    shape: { type: 'rect', w: 66, h: 34, chamfer: 12 },
    look: { art: 'dino', body: '#66bb6a' },
    stats: { power: 4, balance: 4, speed: 1 },
  },
  {
    id: 'usagi', rarity: 'rare', kind: 'chara',
    name: T('ぴょんうさ'),
    desc: T('ウサギの消しゴム。ぴょんぴょん よく滑る'),
    shape: { type: 'circle', radius: 22 },
    look: { art: 'rabbit', body: '#fafafa' },
    stats: { power: 3, balance: 2, speed: 4 },
  },
  {
    id: 'penguin', rarity: 'normal', kind: 'chara',
    name: T('ペンペン'),
    desc: T('ペンギンの消しゴム。氷の上みたいに すーっと'),
    shape: { type: 'circle', radius: 23 },
    look: { art: 'penguin', body: '#37474f' },
    stats: { power: 2, balance: 4, speed: 3 },
  },
  {
    id: 'panda', rarity: 'rare', kind: 'chara',
    name: T('パンダン'),
    desc: T('パンダの消しゴム。のんびり どっしり'),
    shape: { type: 'circle', radius: 26 },
    look: { art: 'panda', body: '#ffffff' },
    stats: { power: 2, balance: 5, speed: 2 },
  },
  {
    id: 'buta', rarity: 'normal', kind: 'chara',
    name: T('こぶたん'),
    desc: T('子ぶたの消しゴム。丸くて 踏ん張る'),
    shape: { type: 'circle', radius: 25 },
    look: { art: 'pig', body: '#f8bbd0' },
    stats: { power: 3, balance: 4, speed: 2 },
  },
  {
    id: 'kaeru', rarity: 'rare', kind: 'chara',
    name: T('ケロッパ'),
    desc: T('カエルの消しゴム。ジャンプ力（パワー）自慢'),
    shape: { type: 'circle', radius: 23 },
    look: { art: 'frog', body: '#8bc34a' },
    stats: { power: 4, balance: 1, speed: 4 },
  },
  {
    id: 'kame', rarity: 'rare', kind: 'chara',
    name: T('カメノスケ'),
    desc: T('カメの消しゴム。甲羅で 守りはバッチリ'),
    shape: { type: 'polygon', sides: 6, radius: 30 },
    look: { art: 'turtle', body: '#8d6e63' },
    stats: { power: 1, balance: 5, speed: 3 },
  },
  {
    id: 'hiyoko', rarity: 'normal', kind: 'chara',
    name: T('ヒヨピヨ'),
    desc: T('ひよこの消しゴム。小さくて ちょこまか'),
    shape: { type: 'circle', radius: 20 },
    look: { art: 'chick', body: '#ffe082' },
    stats: { power: 4, balance: 1, speed: 4 },
  },

  // ---- ここからガチャ限定の文房具 ----
  {
    id: 'stapler', rarity: 'rare', gacha: true,
    name: T('ホッチキス'),
    desc: T('がっしり重い。ガチャンと当てる'),
    shape: { type: 'rect', w: 70, h: 26, chamfer: 6 },
    look: { art: 'stapler', body: '#2f4a7a' },
    stats: { power: 3, balance: 4, speed: 2 },
  },
  {
    id: 'enpitsu', rarity: 'normal', gacha: true,
    name: T('鉛筆'),
    desc: T('細長くて、すーっとよく走る'),
    shape: { type: 'rect', w: 78, h: 14, chamfer: 4 },
    look: { art: 'pencil', body: '#f6c445' },
    stats: { power: 4, balance: 1, speed: 4 },
  },
  {
    id: 'sharpen', rarity: 'rare', gacha: true,
    name: T('シャーペン'),
    desc: T('鋭い一撃。パワー自慢'),
    shape: { type: 'rect', w: 84, h: 12, chamfer: 4 },
    look: { art: 'mechpencil', body: '#6aa8ff' },
    stats: { power: 5, balance: 2, speed: 2 },
  },
  {
    id: 'hasami', rarity: 'rare', gacha: true,
    name: T('はさみ'),
    desc: T('チョキッと切り込む。バランスがいい'),
    shape: { type: 'rect', w: 64, h: 30, chamfer: 8 },
    look: { art: 'scissors', body: '#e53935' },
    stats: { power: 4, balance: 2, speed: 3 },
  },
  {
    id: 'clip', rarity: 'normal', gacha: true,
    name: T('クリップ'),
    desc: T('小さくて すばしっこい'),
    shape: { type: 'rect', w: 48, h: 18, chamfer: 9 },
    look: { art: 'clip', body: '#26a69a' },
    stats: { power: 3, balance: 2, speed: 4 },
  },
  {
    id: 'nori', rarity: 'normal', gacha: true,
    name: T('スティックのり'),
    desc: T('ぺたっと 踏ん張る。なかなか動かない'),
    shape: { type: 'rect', w: 60, h: 22, chamfer: 6 },
    look: { art: 'glue', body: '#f5f5f5', label: '#8e6bd6' },
    stats: { power: 1, balance: 5, speed: 3 },
  },
  {
    id: 'compass', rarity: 'superrare', gacha: true,
    name: T('コンパス'),
    desc: T('三本足（？）の名人。くるっと回る'),
    shape: { type: 'polygon', sides: 3, radius: 32 },
    look: { art: 'compass', body: '#b0bec5' },
    stats: { power: 4, balance: 3, speed: 2 },
  },
  {
    id: 'bundoki', rarity: 'rare', gacha: true,
    name: T('分度器'),
    desc: T('真ん丸の 透ける板。ころころ滑る'),
    shape: { type: 'circle', radius: 30 },
    look: { art: 'protractor', body: '#bfe3ff' },
    stats: { power: 3, balance: 3, speed: 3 },
  },
  {
    id: 'tape', rarity: 'normal', gacha: true,
    name: T('セロハンテープ'),
    desc: T('どっしり ずっしり。守りの王様'),
    shape: { type: 'circle', radius: 27 },
    look: { art: 'tape', body: '#e3f2fd' },
    stats: { power: 2, balance: 5, speed: 2 },
  },
  {
    id: 'marker', rarity: 'normal', gacha: true,
    name: T('蛍光ペン'),
    desc: T('ピカッと目立つ。スピードとパワーのバランス型'),
    shape: { type: 'rect', w: 74, h: 20, chamfer: 8 },
    look: { art: 'marker', body: '#ffe94d' },
    stats: { power: 3, balance: 2, speed: 4 },
  },

  // ---- ここからガチャ限定の「とくべつ消しゴム」（強さより クセと見た目で勝負。ステータスの合計は9のまま） ----
  {
    id: 'kirarin', rarity: 'rare', gacha: true, kind: 'special',
    name: T('キラリン'),
    desc: T('ラメ入りの キラキラ消しゴム'),
    shape: { type: 'rect', w: 56, h: 30, chamfer: 6 },
    look: { art: 'glitter', body: '#f8bbd0' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: { id: 'glare', name: T('まぶしい'), desc: T('まぶしくて、相手が弾く向きが 少し ブレる（矢印も揺れる）'), spread: 0.09 },
  },
  {
    id: 'korocoin', rarity: 'rare', gacha: true, kind: 'special',
    name: T('コロコイン'),
    desc: T('平たい 円盤型'),
    shape: { type: 'circle', radius: 27 },
    look: { art: 'coin', body: '#ffd54f' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: { id: 'brake', name: T('スーッ'), desc: T('机の上を スーッと 長く滑る'), scale: 0.86 },
  },
  {
    id: 'saikoron', rarity: 'rare', gacha: true, kind: 'special',
    name: T('サイコロン'),
    desc: T('サイコロの形の 消しゴム'),
    shape: { type: 'rect', w: 38, h: 38, chamfer: 7 },
    look: { art: 'dice', body: '#ffffff' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: {
      id: 'dice', name: T('サイコロ'),
      desc: T('自分の番が来るたびに サイコロを振って、出た目で その番の能力が 変わる'),
      // 出た目ごとの能力（mass＝重さ、brake＝ブレーキ、power＝弾く力の倍率）
      faces: [
        { name: T('ずっしり'), mass: 1.5 },
        { name: T('ふわふわ'), mass: 0.7, power: 1.1 },
        { name: T('パワー'), power: 1.2 },
        { name: T('すべすべ'), brake: 0.75 },
        { name: T('ピタッ'), brake: 1.6 },
        { name: T('ラッキー'), mass: 1.2, power: 1.12 },
      ],
    },
  },
  {
    id: 'sushikeshi', rarity: 'rare', gacha: true, kind: 'special',
    name: T('スシケシ'),
    desc: T('お寿司の形の 消しゴム（サーモン）'),
    shape: { type: 'rect', w: 58, h: 28, chamfer: 11 },
    look: { art: 'sushi', body: '#fffaf0', neta: '#ff8a65' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: {
      id: 'cover', name: T('ネタ飛び'),
      desc: T('初めはネタが乗っていて重い。強く当たると ネタが飛んで、シャリだけ 軽くなる（ネタは机に転がる）'),
      massScale: 1.3, breakPower: 7, afterMass: 0.9, afterFriction: 0.95,
      drop: { w: 46, h: 14, color: '#ff8a65', look: 'neta' },
    },
  },
  {
    id: 'donut', rarity: 'rare', gacha: true, kind: 'special',
    name: T('ドーナッツ'),
    desc: T('穴あきの ドーナツ型'),
    shape: { type: 'circle', radius: 26 },
    look: { art: 'donut', body: '#e0a96d', icing: '#f48fb1' },
    stats: { power: 3, balance: 2, speed: 4 },
    trait: { id: 'spinny', name: T('くるりん'), desc: T('軽くて、いつも くるくる回りながら ぶつかる'), spinScale: 1.5, spinFriction: 0.78, autoSpin: 0.2 },
  },
  {
    id: 'blocken', rarity: 'superrare', gacha: true, kind: 'special',
    name: T('ブロッケン'),
    desc: T('積み重ねられる ブロック型'),
    shape: { type: 'rect', w: 56, h: 28, chamfer: 2 },
    look: { art: 'brick', body: '#42a5f5' },
    stats: { power: 3, balance: 4, speed: 2 },
    trait: { id: 'block', name: T('分身ブロック'), desc: T('初めて弾いたとき、後ろに ブロックを1個 残して 壁にする（1回だけ）'), length: 58, width: 24 },
  },
  {
    id: 'rocketter', rarity: 'superrare', gacha: true, kind: 'special',
    name: T('ロケッター'),
    desc: T('ロケットの形の 消しゴム'),
    shape: { type: 'rect', w: 66, h: 24, chamfer: 10 },
    look: { art: 'rocket', body: '#eceff1' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: { id: 'rocket', name: T('ブースト'), desc: T('ぐーっと強く 引っぱって弾くと（8割以上）、真っすぐ ロケット突進'), minPower: 0.8, accel: 0.1, ms: 380 },
  },
  {
    id: 'ninjakeshi', rarity: 'superrare', gacha: true, kind: 'special',
    name: T('ニンジャケシ'),
    desc: T('忍者の 組み立て消しゴム'),
    shape: { type: 'rect', w: 44, h: 34, chamfer: 7 },
    look: { art: 'ninja', body: '#37474f' },
    stats: { power: 3, balance: 2, speed: 4 },
    trait: { id: 'dodge', name: T('分身の術'), desc: T('1回だけ、当てられた 瞬間に ドロンと 横へ 避ける'), minPower: 3 },
  },
  {
    id: 'hikarun', rarity: 'superrare', gacha: true, kind: 'special',
    name: T('ヒカルン'),
    desc: T('暗いところで光る 蓄光消しゴム'),
    shape: { type: 'rect', w: 54, h: 30, chamfer: 8 },
    look: { art: 'glow', body: '#d7ffd9', glow: '#76ff03' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: { id: 'glow', name: T('蓄光'), desc: T('暗い「夜の教室」の机では、パワー・重さ・滑りが 全部 アップ'), mass: 1.2, power: 1.12, slide: 0.9 },
  },
  {
    id: 'irokawaru', rarity: 'superrare', gacha: true, kind: 'special',
    name: T('イロカワール'),
    desc: T('温かさで 色が変わる消しゴム'),
    shape: { type: 'rect', w: 56, h: 30, chamfer: 8 },
    look: { art: 'thermo', body: '#ba68c8' },
    stats: { power: 3, balance: 2, speed: 4 },
    trait: {
      id: 'clear', camo: true, name: T('カメレオン'),
      desc: T('弾いて止まると こっそり 少し動いて、次の自分の番まで 机の色に 溶け込む。2回に1回は 完全に 見えなくなる'),
      aimErrorDeg: 12, alpha: 0.2, hideChance: 0.5, shift: 40,
    },
  },
  {
    id: 'togetogen', rarity: 'superrare', gacha: true, kind: 'special',
    name: T('トゲトゲン'),
    desc: T('トゲトゲの形の 消しゴム'),
    shape: { type: 'polygon', sides: 8, radius: 27 },
    look: { art: 'spiky', body: '#9ccc65' },
    stats: { power: 3, balance: 4, speed: 2 },
    trait: { id: 'bouncy', name: T('トゲトゲ'), desc: T('触った相手を、小さく はね返す（ゆっくり当たっても）'), push: 0.15, min: 1.2, max: 3 },
  },
  {
    id: 'jishakun', rarity: 'superrare', gacha: true, kind: 'special',
    name: T('ジシャクン'),
    desc: T('磁石入り（という 設定）'),
    shape: { type: 'rect', w: 52, h: 30, chamfer: 4 },
    look: { art: 'magnet', body: '#ef5350' },
    stats: { power: 3, balance: 4, speed: 2 },
    trait: { id: 'magnet', name: T('磁力'), desc: T('近くを通る 相手の消しゴムを、少し 引き寄せる'), range: 140, accel: 0.09 },
  },
  {
    id: 'icekeshi', rarity: 'superrare', gacha: true, kind: 'special',
    name: T('アイスケシ'),
    desc: T('アイスクリームの形の 消しゴム'),
    shape: { type: 'circle', radius: 25 },
    look: { art: 'icecream', body: '#b3e5fc', scoop: '#f8bbd0' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: {
      id: 'ice', name: T('氷の道'),
      desc: T('自分が弾いて 通ったところが 凍って、相手が 滑りやすくなる（自分は 平気。古いところから 溶ける）'),
      radius: 30, scale: 0.45, spacing: 34, max: 14,
    },
  },
  {
    id: 'tamagon', rarity: 'ultra', gacha: true, kind: 'special',
    name: T('タマゴン'),
    desc: T('卵の形の 消しゴム。中に 何かいる…？'),
    shape: { type: 'circle', radius: 26 },
    look: { art: 'egg', body: '#fff8e1' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: { id: 'egg', name: T('何が出るかな'), desc: T('強く当たると 殻が 割れて、中から ランダムで 他の消しゴムが 出てくる'), breakPower: 6 },
  },
  {
    id: 'yureikeshi', rarity: 'ultra', gacha: true, kind: 'special',
    name: T('ユウレイケシ'),
    desc: T('半透明の おばけ消しゴム'),
    shape: { type: 'rect', w: 50, h: 34, chamfer: 15 },
    look: { art: 'ghost', body: '#eef2ff' },
    stats: { power: 3, balance: 2, speed: 4 },
    trait: { id: 'ghost', name: T('すり抜け'), desc: T('1回だけ、当てられた番の間 相手が スーッと すり抜ける'), minPower: 2.5 },
  },
  {
    id: 'kagamin', rarity: 'ultra', gacha: true, kind: 'special',
    name: T('カガミン'),
    desc: T('鏡のような ケースつき'),
    shape: { type: 'rect', w: 56, h: 32, chamfer: 4 },
    look: { art: 'mirror', body: '#cfd8dc' },
    stats: { power: 2, balance: 4, speed: 3 },
    trait: { id: 'mirror', name: T('はね返し'), desc: T('1回だけ、当てられた力を そのまま相手に はね返す'), minPower: 2.5, reflect: 1 },
  },
  {
    id: 'kyoryu', rarity: 'ultra', gacha: true, kind: 'special',
    name: T('キョウリュウ'),
    desc: T('恐竜の 組み立て消しゴム'),
    shape: { type: 'rect', w: 62, h: 34, chamfer: 8 },
    look: { art: 'dinokit', body: '#66bb6a' },
    stats: { power: 4, balance: 3, speed: 2 },
    trait: { id: 'tail', name: T('しっぽアタック'), desc: T('自分の番に 相手に当てると、しっぽで もう1回 ペシッと押す'), push: 2.6, delayMs: 220 },
  },
  {
    id: 'karappo', rarity: 'ultra', gacha: true, kind: 'special',
    name: T('カラッポ'),
    desc: T('中身のない ケースだけ（ネタ枠）'),
    shape: { type: 'rect', w: 82, h: 42, chamfer: 4 },
    look: { art: 'emptycase', body: '#4fc3f7' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: { id: 'light', name: T('空っぽ'), desc: T('中身がないので 軽い。でも 大きくて 結構 邪魔'), weight: 0.92 },
  },
  {
    id: 'daioukeshi', rarity: 'legend', gacha: true, kind: 'special',
    name: T('ダイオウケシ'),
    desc: T('記念品サイズの 超巨大消しゴム'),
    shape: { type: 'rect', w: 112, h: 62, chamfer: 8 },
    look: { art: 'giant', body: '#fafafa', sleeve: '#7b1fa2' },
    stats: { power: 3, balance: 5, speed: 1 },
    trait: { id: 'charge', name: T('ため打ち'), desc: T('超巨大で、ほぼ落ちない。その代わり 1回弾くと、次の自分の番は「ためる」お休みになる'), weight: 1.6 },
  },
  {
    id: 'massara', rarity: 'legend', gacha: true, kind: 'special',
    name: T('マッサラ'),
    desc: T('新品 未使用。角が ピンピン'),
    shape: { type: 'rect', w: 58, h: 30, chamfer: 0 },
    look: { art: 'brandnew', body: '#ffffff', sleeve: '#1565c0' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: { id: 'corner', name: T('角アタック'), desc: T('全部の力が 少し高い。最初に 相手に当てた 一撃だけ 超強力'), allUp: 1.06, push: 0.8, max: 9 },
  },

  // ---- 世界の遊びシリーズ（ガチャ限定。country … 生まれた 国・地域と 国旗。flag は ui/flags.js） ----
  {
    id: 'petan', rarity: 'normal', gacha: true, kind: 'sekai',
    name: T('ペタン'),
    desc: T('鉄の 玉を 投げる ペタンク'),
    country: { name: T('フランス'), flag: 'fr' },
    shape: { type: 'circle', radius: 23 },
    look: { art: 'petanque', body: '#b0bec5' },
    stats: { power: 3, balance: 4, speed: 2 },
    trait: { id: 'petanque', name: T('まんなか ボーナス'), desc: T('机の まんなか 近くから 弾くと、弾く力が アップ（1.3倍）。でも 重い玉なので、あまり 遠くまで 進まない'), center: 95, boost: 1.3, ownSlide: 1.3 },
  },
  {
    id: 'kerihane', rarity: 'normal', gacha: true, kind: 'sekai',
    name: T('ケリハネ'),
    desc: T('羽根を けって 遊ぶ ジエンズ（毽子）'),
    country: { name: T('中国'), flag: 'cn' },
    shape: { type: 'circle', radius: 22 },
    look: { art: 'jianzi', body: '#e53935' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: { id: 'kickback', name: T('けり上げ'), desc: T('1試合に1回、落ちる 直前に 羽根を けり上げて、ふわっと 浮いて 机の どこかに もどる（場所は ランダム）。でも もどった 次の番は お休みで、羽根なので 軽くて 飛ばされやすい'), weight: 0.8, rest: true },
  },
  {
    id: 'mancalan', rarity: 'normal', gacha: true, kind: 'sekai',
    name: T('マンカラン'),
    desc: T('小石を 動かして 遊ぶ マンカラ'),
    country: { name: T('アフリカの国々'), flag: 'af' },
    shape: { type: 'rect', w: 60, h: 30, chamfer: 12 },
    look: { art: 'mancala', body: '#a1663a' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: { id: 'pebbles', name: T('小石まき'), desc: T('弾いて 通った 道に 小石を 3つ 落とす。小石の 上に 来た 相手は そこで 止まる。でも 次の番からは 自分も 止まってしまう'), perShot: 3, max: 6, spacing: 55, radius: 17, scale: 5 },
  },
  {
    id: 'kabaddin', rarity: 'normal', gacha: true, kind: 'sekai',
    name: T('カバディン'),
    desc: T('「カバディ」と 言いながら せめる カバディ'),
    country: { name: T('インド'), flag: 'in' },
    shape: { type: 'rect', w: 48, h: 34, chamfer: 8 },
    look: { art: 'kabaddi', body: '#ff9933' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: { id: 'kabaddi', name: T('カバディ！'), desc: T('「カバディ！」で 自分の番に 2回 つづけて 弾ける（2回目は 弱め）。でも 2回目の あと、スタート地点の ほうへ 少し もどってしまう'), second: 0.45, back: 0.45 },
  },
  {
    id: 'naiton', rarity: 'rare', gacha: true, kind: 'sekai',
    name: T('ナイトン'),
    desc: T('チェスの 駒「ナイト（騎士）」'),
    country: { name: T('ヨーロッパ'), flag: 'eu' },
    shape: { type: 'circle', radius: 24 },
    look: { art: 'knight', body: '#37474f' },
    stats: { power: 4, balance: 3, speed: 2 },
    trait: { id: 'knight', name: T('L字ジャンプ'), desc: T('弾くと 少し 進んでから 直角に 曲がって、相手の 横から 当たる（つかむ 場所で 曲がる 向きが かわる。矢印に 道が 出るよ）。でも まっすぐ 進めない'), leg: 110, keep: 0.95 },
  },
  {
    id: 'kaarin', rarity: 'rare', gacha: true, kind: 'sekai',
    name: T('カーリン'),
    desc: T('氷の上を すべらせる カーリングの 石'),
    country: { name: T('スコットランド'), flag: 'sc' },
    shape: { type: 'circle', radius: 25 },
    look: { art: 'curling', body: '#9e9e9e' },
    stats: { power: 3, balance: 4, speed: 2 },
    trait: { id: 'curling', name: T('ブラシ'), desc: T('弾いて 動いている 間に 画面を さわると、ブラシで こすって 1回だけ 進む きょりを のばせる。でも 重い石なので、半分より 弱く 弾くと あまり 動かない'), brushMs: 800, brushSlide: 0.35, minPower: 0.45, weak: 0.7 },
  },
  {
    id: 'yunno', rarity: 'rare', gacha: true, kind: 'sekai',
    name: T('ユンノ'),
    desc: T('4本の 棒を 投げる ユンノリ'),
    country: { name: T('韓国'), flag: 'kr' },
    shape: { type: 'rect', w: 52, h: 34, chamfer: 6 },
    look: { art: 'yut', body: '#f5deb3' },
    stats: { power: 4, balance: 3, speed: 2 },
    trait: {
      id: 'yut', name: T('ユンノリ'),
      desc: T('自分の番の はじめに 4本の 棒を 投げて、出た目で 弾く 強さが 決まる。最高の「モ」なら ものすごく 強い。でも 運まかせで、「ト」だと ほとんど 進まない'),
      // 目（出やすさは 本物の ユンノリと だいたい 同じ）
      faces: [
        { name: T('ト'), animal: T('ブタ'), power: 0.6, weight: 4 },
        { name: T('ケ'), animal: T('イヌ'), power: 0.85, weight: 6 },
        { name: T('コル'), animal: T('ヒツジ'), power: 1.05, weight: 4 },
        { name: T('ユッ'), animal: T('ウシ'), power: 1.3, weight: 1 },
        { name: T('モ'), animal: T('ウマ'), power: 1.65, weight: 1 },
      ],
    },
  },
  {
    id: 'bume', rarity: 'superrare', gacha: true, kind: 'sekai',
    name: T('ブーメ'),
    desc: T('投げると もどってくる ブーメラン'),
    country: { name: T('オーストラリア'), flag: 'au' },
    shape: { type: 'rect', w: 60, h: 26, chamfer: 12 },
    look: { art: 'boomerang', body: '#c68642' },
    stats: { power: 4, balance: 2, speed: 3 },
    trait: { id: 'boomerang', name: T('もどってくる'), desc: T('弾くと 弧を えがいて、元の 場所の 近くに もどってくる（つかむ 場所で 曲がる 向きが かわる）。当てても 自分は 落ちにくい。でも 遠くの 相手は 押し切れない'), travel: 0.9, loop: 0.85, ms: 3000, push: 0.3, max: 4 },
  },
  {
    id: 'pinya', rarity: 'superrare', gacha: true, kind: 'sekai',
    name: T('ピニャ'),
    desc: T('お祭りで 割る ピニャータ'),
    country: { name: T('メキシコ'), flag: 'mx' },
    shape: { type: 'rect', w: 50, h: 40, chamfer: 10 },
    look: { art: 'pinata', body: '#ec407a' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: {
      id: 'pinata', name: T('おかしと カード'),
      desc: T('1試合に1回、強く 当てられると 割れて、お菓子と いっしょに 能力カードが 1枚 出てくる（自分の ものに なる）。でも 割れたあとは 軽くなる'),
      breakPower: 5, afterMass: 0.92,
      drops: [
        { w: 12, h: 12, color: '#ffeb3b' },
        { w: 12, h: 12, color: '#29b6f6' },
        { w: 12, h: 12, color: '#66bb6a' },
      ],
    },
  },
  {
    id: 'matoryo', rarity: 'ultra', gacha: true, kind: 'sekai',
    name: T('マトリョ'),
    desc: T('中に 小さい 人形が 入った マトリョーシカ'),
    country: { name: T('ロシア'), flag: 'ru' },
    shape: { type: 'rect', w: 40, h: 50, chamfer: 18 },
    look: { art: 'matryoshka', body: '#d32f2f' },
    stats: { power: 3, balance: 2, speed: 4 },
    trait: { id: 'matryoshka', name: T('中から もう1人'), desc: T('落ちても、中から 一回り 小さい 人形が 出てきて 机の まんなかで 復活（2回まで）。でも 復活する たびに 小さく 軽くなって、人形を 開けている 次の番は お休み'), lives: 2, shrink: 0.75, lighter: 0.6 },
  },

  // （世界の遊び 後半）
  {
    id: 'kenpa', rarity: 'normal', gacha: true, kind: 'sekai',
    name: T('ケンパー'),
    desc: T('地面の マスを とんで いく ホップスコッチ'),
    country: { name: T('イギリス'), flag: 'gb' },
    shape: { type: 'rect', w: 40, h: 40, chamfer: 4 },
    look: { art: 'hopscotch', body: '#fffde7' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: { id: 'hopscotch', name: T('ケン・ケン・パ'), desc: T('弾くと ぴょんぴょん 3回 はねて 進み、はねている 間は ほかの 消しゴムを 飛び越える。でも 着地の たびに 勢いが 落ちる'), first: 70, step: 80, air: 45, hops: 3, landKeep: 0.8 },
  },
  {
    id: 'yukidaman', rarity: 'normal', gacha: true, kind: 'sekai',
    name: T('ユキダマン'),
    desc: T('転がして 大きくする 雪玉'),
    country: { name: T('カナダ'), flag: 'ca' },
    shape: { type: 'circle', radius: 22 },
    look: { art: 'snowball', body: '#f5fbff' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: { id: 'snowball', name: T('ころころ 大きく'), desc: T('自分で 弾いて 転がるほど 大きく 重くなる（1.25倍まで）。でも 自分の 番が 来るたびに 溶けて 小さくなる'), grow: 0.0006, maxSize: 1.25, melt: 0.94, minSize: 0.75 },
  },
  {
    id: 'boccia', rarity: 'normal', gacha: true, kind: 'sekai',
    name: T('ボッチャ'),
    desc: T('白い ボールに 近づける ボッチャの ボール'),
    country: { name: T('イタリア'), flag: 'it' },
    shape: { type: 'circle', radius: 22 },
    look: { art: 'boccia', body: '#e53935' },
    stats: { power: 4, balance: 3, speed: 2 },
    trait: { id: 'boccia', name: T('いつも 同じ'), desc: T('向きを 決めるだけで、いつも 同じ 強さで 正確に 進む（回転も ブレも なし）。でも 強さを 変えられない'), fixed: 0.85 },
  },
  {
    id: 'mollucky', rarity: 'normal', gacha: true, kind: 'sekai',
    name: T('モルッキー'),
    desc: T('木の 棒を 投げて ピンを 倒す モルック'),
    country: { name: T('フィンランド'), flag: 'fi' },
    shape: { type: 'rect', w: 58, h: 20, chamfer: 9 },
    look: { art: 'molkky', body: '#d7b07c' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: { id: 'molkky', name: T('まとめて ドン'), desc: T('くるくる 回りながら 進み、止まる ときに まわりの 相手を まとめて 少し 押す。でも 回転の せいで 止まる 場所が 少し ずれる'), autoSpin: 0.3, range: 95, push: 2.2, nudge: 1.0 },
  },
  {
    id: 'shagain', rarity: 'rare', gacha: true, kind: 'sekai',
    name: T('シャガイン'),
    desc: T('羊の 骨で 遊ぶ シャガイ'),
    country: { name: T('モンゴル'), flag: 'mn' },
    shape: { type: 'rect', w: 44, h: 34, chamfer: 12 },
    look: { art: 'shagai', body: '#f3e5c8' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: {
      id: 'shagai', name: T('4つの 動物'),
      desc: T('自分の 番の たびに 出た面の 動物で 性格が 変わる（馬は 速い・ラクダは 重い・羊は やわらかくて 押されにくい・ヤギは 当たった 相手を はね返す）。でも 運まかせ'),
      faces: [
        { name: T('馬'), icon: '🐎', power: 1.12, brake: 0.75 },
        { name: T('ラクダ'), icon: '🐫', mass: 1.5, power: 0.95 },
        { name: T('羊'), icon: '🐑', soft: 0.55 },
        { name: T('ヤギ'), icon: '🐐', bounce: 0.3 },
      ],
    },
  },
  {
    id: 'kapoe', rarity: 'rare', gacha: true, kind: 'sekai',
    name: T('カポエ'),
    desc: T('ダンスのような 格闘技 カポエイラ'),
    country: { name: T('ブラジル'), flag: 'br' },
    shape: { type: 'circle', radius: 24 },
    look: { art: 'capoeira', body: '#ffd600' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: { id: 'capoeira', name: T('回しげり'), desc: T('自分の 番に 相手に 当たると、回しげりで まわりの 相手 全員を 少しずつ 押し出す。でも 回ったあと ふらついて、次の番 ねらいが ブレる'), range: 120, push: 2.0, wobble: 0.14 },
  },
  {
    id: 'dominon', rarity: 'rare', gacha: true, kind: 'sekai',
    name: T('ドミノン'),
    desc: T('並べて 倒す ドミノ'),
    country: { name: T('ヨーロッパ'), flag: 'eu' },
    shape: { type: 'rect', w: 30, h: 50, chamfer: 4 },
    look: { art: 'domino', body: '#fafafa' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: { id: 'domino', name: T('ドミノ倒し'), desc: T('はじめて 弾いたとき、うしろに ドミノを 3枚 立てる。相手が 当たると 連鎖して 倒れて 押し返す。でも ドミノの ぶん、自分も 動きにくくなる'), count: 3, gap: 24, length: 32, width: 9, push: 3, chainMs: 130 },
  },
  {
    id: 'homerun', rarity: 'superrare', gacha: true, kind: 'sekai',
    name: T('ホームラン'),
    desc: T('バットを 持った 野球の ボール'),
    country: { name: T('アメリカ'), flag: 'us' },
    shape: { type: 'circle', radius: 24 },
    look: { art: 'baseball', body: '#ffffff' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: { id: 'homerun', name: T('打ち返し'), desc: T('1試合に1回、当てられた 瞬間に バットで 打ち返す（相手は 強く はね返る）。でも バットの ぶん 重くて 遅い'), minPower: 3, reflect: 0.95, ownSlide: 1.3 },
  },
  {
    id: 'banbuu', rarity: 'superrare', gacha: true, kind: 'sekai',
    name: T('バンブー'),
    desc: T('竹の 間を とぶ バンブーダンス（ティニクリン）'),
    country: { name: T('フィリピン'), flag: 'ph' },
    shape: { type: 'rect', w: 54, h: 26, chamfer: 8 },
    look: { art: 'bamboo', body: '#9ccc65' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: { id: 'bamboo', name: T('竹で はさむ'), desc: T('はじめて 弾いたとき、元の 場所に 竹を 2本 置く。竹は 2ターンごとに リズムで 閉じて、間に いる 消しゴムは 次の番 動けない（6ターンで おしまい）。でも 竹は 自分も はさむ'), len: 170, gap: 64, every: 2, turns: 6 },
  },
  {
    id: 'takuro', rarity: 'ultra', gacha: true, kind: 'sekai',
    name: T('タクロー'),
    desc: T('足で ボールを ける セパタクロー'),
    country: { name: T('タイ・マレーシアなど'), flag: 'th' },
    shape: { type: 'circle', radius: 21 },
    look: { art: 'takraw', body: '#ffb300' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: { id: 'takraw', name: T('宙返り キック'), desc: T('宙返り キックで、手前の 消しゴムを 飛び越えて 上から 当たる。最初に 当てた 相手は 2倍の 力で 押す。でも 足が 疲れるので 1試合 3回まで'), uses: 3, reach: 320, push: 0.4, max: 4 },
  },

  // ---- 昔あそびシリーズ（ガチャ限定。お正月は「🎍昔あそびガチャ」、ふだんは 特別ガチャから まれに 出る） ----
  {
    id: 'otedama', rarity: 'normal', gacha: true, kind: 'mukashi',
    name: T('オテダマ'),
    desc: T('中に 豆が入った お手玉'),
    shape: { type: 'rect', w: 42, h: 36, chamfer: 14 },
    look: { art: 'otedama', body: '#e57373' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: { id: 'beanbag', name: T('ポテッ'), desc: T('中が 豆で ぐにゃっとしていて、当てられても ポテッと その場で 止まる。でも 重くて あまり 遠くまで 進めない'), catch: 0.8, ownSlide: 1.6 },
  },
  {
    id: 'korobee', rarity: 'normal', gacha: true, kind: 'mukashi',
    name: T('コロビー'),
    desc: T('すきとおった ビー玉'),
    shape: { type: 'circle', radius: 19 },
    look: { art: 'marble', body: '#4fc3f7' },
    stats: { power: 4, balance: 2, speed: 3 },
    trait: { id: 'marble', name: T('まっすぐ'), desc: T('当てた相手を まっすぐ 強く はじく。でも 丸いので 自分も 止まらずに 転がっていく'), push: 0.3, max: 5, slide: 0.72 },
  },
  {
    id: 'hagoitan', rarity: 'normal', gacha: true, kind: 'mukashi',
    name: T('ハゴイタン'),
    desc: T('羽根つきの 羽子板'),
    shape: { type: 'rect', w: 60, h: 30, chamfer: 8 },
    look: { art: 'hagoita', body: '#f3d9a4' },
    stats: { power: 4, balance: 2, speed: 3 },
    trait: { id: 'ink', name: T('墨で ×'), desc: T('自分の番に 当てた相手の 顔に 墨で ×。相手は 次の番、ねらいの線が 見えない。でも 板が 平たくて 軽く、飛ばされやすい'), weight: 0.82, minPower: 2 },
  },
  {
    id: 'kazedako', rarity: 'normal', gacha: true, kind: 'mukashi',
    name: T('カゼダコ'),
    desc: T('空を 飛ぶ 凧'),
    shape: { type: 'rect', w: 46, h: 46, chamfer: 3 },
    look: { art: 'kite', body: '#fff3e0' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: { id: 'kite', name: T('風に乗る'), desc: T('弱く 弾くと（半分 くらいまで）風に乗って、思ったより 遠くまで ふわっと 進む。でも 毎ターン 風で 少し 流される'), softMax: 0.5, glide: 0.55, ms: 1600, wind: 10 },
  },
  {
    id: 'komawaru', rarity: 'rare', gacha: true, kind: 'mukashi',
    name: T('コマワール'),
    desc: T('くるくる回る こま'),
    shape: { type: 'circle', radius: 24 },
    look: { art: 'koma', body: '#c62828' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: { id: 'top', name: T('回転アタック'), desc: T('回りながら 進んで、当たった相手を はじき飛ばす。でも 3回 弾くと 回転が 止まって、ふらついて 弱くなる'), turns: 3, push: 0.35, max: 5, autoSpin: 0.3, tiredPower: 0.85, tiredWobble: 0.1 },
  },
  {
    id: 'menkon', rarity: 'rare', gacha: true, kind: 'mukashi',
    name: T('メンコン'),
    desc: T('武者絵の めんこ'),
    shape: { type: 'circle', radius: 26 },
    look: { art: 'menko', body: '#1565c0' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: { id: 'menko', name: T('ひっくり返し'), desc: T('1試合に1回、自分の番に 強く当てた相手を ひっくり返す。ひっくり返った相手は 次の番 弾けない。でも ペラペラなので、当てられると 飛ばされやすい'), minPower: 6, front: 1.3 },
  },
  {
    id: 'tonbon', rarity: 'rare', gacha: true, kind: 'mukashi',
    name: T('トンボン'),
    desc: T('くるくる飛ぶ 竹とんぼ'),
    shape: { type: 'rect', w: 64, h: 18, chamfer: 9 },
    look: { art: 'taketombo', body: '#d7b56d' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: { id: 'copter', name: T('ふわっと飛ぶ'), desc: T('強く 弾くと くるくる 浮いて、すぐ前の 消しゴムを 飛び越えて、奥の 相手に 当たる。でも 着地する 場所が 少し ランダム'), minPower: 0.6, reach: 320, drift: 1.0 },
  },
  {
    id: 'kendaman', rarity: 'superrare', gacha: true, kind: 'mukashi',
    name: T('ケンダマン'),
    desc: T('糸で 玉が つながった けん玉'),
    shape: { type: 'rect', w: 52, h: 34, chamfer: 10 },
    look: { art: 'kendama', body: '#a1887f' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: { id: 'kendama', name: T('2回ヒット'), desc: T('自分の番に 当てると、糸で つながった 玉が 少し おくれて もう1回 当たる。でも 縁の近くでは 玉に 引っぱられて 落ちやすい'), push: 2.4, delayMs: 200, edge: 30, pull: 0.28 },
  },
  {
    id: 'daruman', rarity: 'superrare', gacha: true, kind: 'mukashi',
    name: T('ダルマン'),
    desc: T('だるま落とし'),
    shape: { type: 'circle', radius: 27 },
    look: { art: 'darumaotoshi', body: '#d32f2f' },
    stats: { power: 2, balance: 4, speed: 3 },
    trait: {
      id: 'daruma', name: T('段が 飛ぶ'),
      desc: T('強く 当てられると 段が 1つ 抜けて、相手のほうへ 飛んでいく（3段まで）。でも 段が 減るたびに 軽くなる'),
      count: 3, breakPower: 5, massScale: 1.3, massStep: 0.85, shoot: 4,
      drops: [
        { w: 30, h: 14, color: '#43a047' },
        { w: 30, h: 14, color: '#fdd835' },
        { w: 30, h: 14, color: '#1e88e5' },
      ],
    },
  },
  {
    id: 'hajiking', rarity: 'ultra', gacha: true, kind: 'mukashi',
    name: T('ハジキング'),
    desc: T('おはじき。消しバトの ルーツ（ご先祖さま）！'),
    shape: { type: 'circle', radius: 22 },
    look: { art: 'ohajiki', body: '#80deea' },
    stats: { power: 4, balance: 2, speed: 3 },
    trait: { id: 'hajiki', name: T('元祖 弾く'), desc: T('「弾く」遊びの 元祖。ねらいの線で、当てた相手が どっちに 飛ぶかまで 見える。回転も ブレもなく ねらい通りに まっすぐ 進む。でも 平たくて 軽いので、当てられると 弱い'), weight: 0.9, weak: 1.1 },
  },

  // ---- 給食シリーズ（ガチャ限定。毎日出るものほど ノーマル、たまにしか出ない 人気メニューほど レア） ----
  {
    id: 'gyunyu', rarity: 'normal', gacha: true, kind: 'kyushoku',
    name: T('ギュウニュウ'),
    desc: T('毎日 必ず出る 牛乳パック'),
    shape: { type: 'rect', w: 40, h: 40, chamfer: 3 },
    look: { art: 'milkpack', body: '#ffffff' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: {
      id: 'milkpack', name: T('こぼれる牛乳'),
      desc: T('当てられると 牛乳が こぼれて、まわりが つるつるに なる。でも 四角くて 背が高いので、当てられると 倒れて 転がりやすい'),
      minPower: 3.5, r: 50, scale: 0.35, max: 2, ms: 700, rollSlide: 0.8,
    },
  },
  {
    id: 'misoshiru', rarity: 'normal', gacha: true, kind: 'kyushoku',
    name: T('ミソシル'),
    desc: T('おわんに入った 定番の みそ汁'),
    shape: { type: 'circle', radius: 26 },
    look: { art: 'misosoup', body: '#8d5a3b' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: {
      id: 'steam', name: T('湯気'),
      desc: T('近くに 相手がいると、湯気で 見えにくくなる（ねらいが ズレる）。でも おわんが丸くて、縁の近くでは くるくる回って 滑りやすい'),
      range: 170, aimErrorDeg: 12, edge: 55, edgeSlide: 0.75, edgeSpin: 0.01,
    },
  },
  {
    id: 'chikuwa', rarity: 'normal', gacha: true, kind: 'kyushoku',
    name: T('チクワ'),
    desc: T('穴の あいた ちくわ'),
    shape: { type: 'rect', w: 64, h: 22, chamfer: 11 },
    look: { art: 'chikuwa', body: '#f6e0b5' },
    stats: { power: 4, balance: 2, speed: 3 },
    trait: {
      id: 'scope', name: T('のぞき穴'),
      desc: T('穴から のぞいて、ねらいの線が ほかより 長く見える。細くて 軽いので 飛ばされやすい'),
      weight: 0.85, guide: 260,
    },
  },
  {
    id: 'natto', rarity: 'normal', gacha: true, kind: 'kyushoku',
    name: T('ナットウ'),
    desc: T('パックに入った 納豆（好き嫌いが 分かれる）'),
    shape: { type: 'rect', w: 46, h: 40, chamfer: 6 },
    look: { art: 'natto', body: '#c99a52' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: {
      id: 'sticky', name: T('ネバネバ'),
      desc: T('自分の番に 当てた相手と くっついて、その番の間 いっしょに 動く。自分も いっしょに 落ちることが ある'),
      minPower: 2,
    },
  },
  {
    id: 'softmen', rarity: 'rare', gacha: true, kind: 'kyushoku',
    name: T('ソフトメン'),
    desc: T('長くて くねくねの ソフト麺'),
    shape: { type: 'rect', w: 70, h: 20, chamfer: 10 },
    look: { art: 'softmen', body: '#fff1c1' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: {
      id: 'noodle', name: T('くねくね'),
      desc: T('弾いたあと、指で なぞって 2回まで 曲がれる。でも 細いので 当てる力が 弱い'),
      turns: 2, accel: 0.4, ms: 1100, hitScale: 0.88,
    },
  },
  {
    id: 'karaage', rarity: 'rare', gacha: true, kind: 'kyushoku',
    name: T('カラアゲ'),
    desc: T('人気おかずの からあげ'),
    shape: { type: 'polygon', sides: 7, radius: 26 },
    look: { art: 'karaage', body: '#c47a32' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: {
      id: 'janken', name: T('おかわりじゃんけん'),
      desc: T('当てられたとき、1試合に1回だけ じゃんけん。勝つと びくとも しない。負けると いつもより 遠くまで 飛ばされる'),
      minPower: 3, lose: 1.6,
    },
  },
  {
    id: 'reitoumikan', rarity: 'rare', gacha: true, kind: 'kyushoku',
    name: T('レイトウミカン'),
    desc: T('凍った みかん（季節限定っぽい）'),
    shape: { type: 'circle', radius: 25 },
    look: { art: 'frozenmikan', body: '#ff9800' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: {
      id: 'melt', name: T('溶ける'),
      desc: T('最初は かたくて よく滑る。自分の番が 来るたびに 溶けて、滑りにくく 遅くなる'),
      startSlide: 0.7, endSlide: 1.5, startPower: 1.08, endPower: 0.88, turns: 6,
    },
  },
  {
    id: 'purin', rarity: 'superrare', gacha: true, kind: 'kyushoku',
    name: T('プリン'),
    desc: T('デザートの日の ぷるぷる プリン'),
    shape: { type: 'circle', radius: 25 },
    look: { art: 'pudding', body: '#ffd54f' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: {
      id: 'jiggle', name: T('ぷるぷる'),
      desc: T('いつも ぷるぷる ゆれていて、相手が 弾くと ぷるんと 少し ずれる（当てにくい）。でも 当てられると 大きく ゆれて、次の番 ねらいが ブレる'),
      shift: 16, wobble: 0.14, minPower: 2.5,
    },
  },
  {
    id: 'curry', rarity: 'superrare', gacha: true, kind: 'kyushoku',
    name: T('カレーライス'),
    desc: T('給食の 人気ナンバーワン'),
    shape: { type: 'rect', w: 62, h: 42, chamfer: 18 },
    look: { art: 'curry', body: '#ffffff' },
    stats: { power: 3, balance: 4, speed: 2 },
    trait: {
      id: 'curry', name: T('人気者'),
      desc: T('みんなの 人気者。自分の番が 来ると、近くの相手が 少し 寄ってくる（当てやすい）。でも お皿が 平たくて、強く 当てられると 飛ばされやすい'),
      range: 220, pull: 25, minPower: 6, fly: 1.25,
    },
  },
  {
    id: 'agepan', rarity: 'ultra', gacha: true, kind: 'kyushoku',
    name: T('アゲパン'),
    desc: T('たまにしか出ない 伝説の 人気メニュー'),
    shape: { type: 'rect', w: 64, h: 34, chamfer: 16 },
    look: { art: 'agepan', body: '#d99a52' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: {
      id: 'sugar', name: T('砂糖の道'),
      desc: T('自分が 弾いて 通ったところに 砂糖が 落ちて、滑りにくい 道が できる（相手が 止まりやすい）。でも 自分も 次の番からは その道で 止まりやすい'),
      radius: 30, scale: 1.9, spacing: 34, max: 14,
    },
  },

  // ---- ハンドスピナー（ログインボーナス 限定。しゅっせきカードの 1日目に ランダムで 1つ。色で 能力が ちがう） ----
  // 全色 共通：回っている 間は 当たった 相手を はじく。回転は 自分の 番 3回で 止まる。
  //            止まったら、横から 引いて（回転を かけて）弾くと 回し直せる（Game.js の 'spinner'）
  ...[
    {
      color: 'red', name: T('ホノオスピナー'), rarity: 'normal', body: '#e53935', img: T('ほのお'),
      stats: { power: 3, balance: 2, speed: 4 },
      tname: T('ほのおの 回転'), tdesc: T('回っている 間は 当てる 力が 強い（相手を 大きく はじく）。でも 回転が 早く 止まる（2回）'),
      p: { turns: 2, push: 0.3, max: 4.5 },
    },
    {
      color: 'blue', name: T('ミズスピナー'), rarity: 'normal', body: '#1e88e5', img: T('みず'),
      stats: { power: 3, balance: 2, speed: 4 },
      tname: T('みずの 回転'), tdesc: T('回っている 間は よく すべって 遠くまで 進む。でも 止まりにくい'),
      p: { spinSlide: 0.72 },
    },
    {
      color: 'yellow', name: T('カミナリスピナー'), rarity: 'normal', body: '#fdd835', img: T('かみなり'),
      stats: { power: 3, balance: 2, speed: 4 },
      tname: T('かみなりの 回転'), tdesc: T('回っている 間は、弾いた 直後だけ 一瞬 すごく 速い。でも すぐに 遅くなる'),
      p: { dash: 1.15, dashMs: 260, afterBrake: 1.25 },
    },
    {
      color: 'green', name: T('カゼスピナー'), rarity: 'normal', body: '#43a047', img: T('かぜ'),
      stats: { power: 3, balance: 2, speed: 4 },
      tname: T('かぜの 回転'), tdesc: T('回りながら 動くと、風で 近くの 相手を 少しずつ 押す。でも 軽くて 飛ばされやすい'),
      p: { range: 110, wind: 0.065, weight: 0.85, fly: 1.15 },
    },
    {
      color: 'white', name: T('コオリスピナー'), rarity: 'rare', body: '#e3f2fd', img: T('こおり'),
      stats: { power: 3, balance: 3, speed: 3 },
      tname: T('こおりの 回転'), tdesc: T('自分の 番に 当てた 相手を こおらせる（相手の 次の 番が おわるまで すべりやすい）。でも 回転が ゆっくりで はじく 力が 弱い'),
      p: { push: 0.12, max: 2.5, freezeMin: 2, freezeSlide: 0.75, slowSpin: true },
    },
    {
      color: 'black', name: T('ドッシリスピナー'), rarity: 'rare', body: '#37474f', img: T('どっしり'),
      stats: { power: 2, balance: 5, speed: 2 },
      tname: T('どっしり 回転'), tdesc: T('重くて、回転が 長もち（5回）。でも 動きが おそい'),
      p: { turns: 5, push: 0.15 },
    },
    {
      color: 'silver', name: T('メタルスピナー'), rarity: 'superrare', body: '#b0bec5', img: T('メタル'),
      stats: { power: 3, balance: 2, speed: 4 },
      tname: T('メタルの 回転'), tdesc: T('回っている 間は 当てられても ほとんど 動かない。でも 回転が 止まると ただの 重り（重くて 弱い）'),
      p: { hold: 0.85, stopMass: 1.35, stopPower: 0.7 },
    },
    {
      color: 'gold', name: T('ヒカリスピナー'), rarity: 'ultra', body: '#ffc107', img: T('ひかり'),
      stats: { power: 3, balance: 3, speed: 3 },
      tname: T('ひかりの 回転'), tdesc: T('回転が ずっと 止まらない。でも 回転が 強すぎて、まっすぐ 進めず カーブしがち'),
      p: { endless: true, autoSpin: 0.38 },
    },
  ].map((c) => ({
    id: `spinner-${c.color}`,
    rarity: c.rarity,
    bonus: true,
    kind: 'spinner',
    name: c.name,
    desc: T(`{0}の ハンドスピナー。くるくる 回る`, c.img),
    shape: { type: 'circle', radius: 27 },
    look: { art: 'spinner', body: c.body, spinColor: c.color },
    stats: c.stats,
    trait: { id: 'spinner', color: c.color, name: c.tname, desc: c.tdesc, turns: 3, ...c.p },
  })),

  // ---- ここから トーナメント優勝 限定（優勝すると 1つ もらえる。どれも 弱点つき。ステータスの合計は9） ----
  {
    id: 'torophin', rarity: 'champion', champion: true,
    name: T('トロフィン'),
    desc: T('金のトロフィー型。背が高くて どっしり'),
    shape: { type: 'rect', w: 46, h: 36, chamfer: 8 },
    look: { art: 'trophy', body: '#ffc107' },
    stats: { power: 2, balance: 5, speed: 2 },
    trait: {
      id: 'topple', name: T('重心が高い'),
      desc: T('前と後ろから当てられても 押されにくい。でも 横から当てられると 倒れて 転がりやすい'),
      weight: 1.2, front: 0.55, sidePush: 0.25, sideMax: 4, ms: 1200, rollSlide: 0.55,
    },
  },
  {
    id: 'kinmedal', rarity: 'champion', champion: true,
    name: T('キンメダル'),
    desc: T('金メダル型。平たい円ばん'),
    shape: { type: 'circle', radius: 25 },
    look: { art: 'medal', body: '#ffd54f' },
    stats: { power: 4, balance: 1, speed: 4 },
    trait: { id: 'medal', name: T('くるっとメダル'), desc: T('机を スーッと滑って、当てた相手を くるっと 回す。軽いので 当てられると 遠くまで飛ぶ'), slide: 0.85, spinKick: 0.45 },
  },
  {
    id: 'oukan', rarity: 'champion', champion: true,
    name: T('オウカン'),
    desc: T('王冠型。トゲが5つ'),
    shape: { type: 'polygon', sides: 5, radius: 28 },
    look: { art: 'crown', body: '#ffca28' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: { id: 'crown', name: T('王冠のトゲ'), desc: T('縁の近くでは トゲが引っかかって 粘る。でも それ以外では よく転がって 止まりにくい'), range: 50, grip: 4, slide: 0.8 },
  },
  {
    id: 'hanamarun', rarity: 'champion', champion: true,
    name: T('ハナマルン'),
    desc: T('先生の「はなまる」スタンプ型'),
    shape: { type: 'circle', radius: 26 },
    look: { art: 'hanamaru', body: '#ff8a80' },
    stats: { power: 2, balance: 4, speed: 3 },
    trait: { id: 'hanamaru', name: T('はなまる'), desc: T('1試合に1回、自分の番に ポンと やさしく当てた相手に はなまる。その相手は うれしくて 次の番 動けない。スタンプ面が下なので 滑りにくく 飛ぶきょりが短い'), slide: 1.9, maxPower: 6 },
  },
  {
    id: 'shoujoudutsu', rarity: 'champion', champion: true,
    name: T('ショウジョウヅツ'),
    desc: T('賞状を入れる 筒（つつ）型'),
    shape: { type: 'rect', w: 74, h: 20, chamfer: 10 },
    look: { art: 'tube', body: '#283593' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: { id: 'tube', name: T('ゴロゴロ'), desc: T('横に転がって 長く進み、通り道の相手を まとめて押す。でも 転がる向きにしか 進めない（指で 少しだけ 向きを変えられる。曲がれない）'), slide: 0.9, keep: 0.6, ms: 280, maxTurnDeg: 35 },
  },
  // ---- ボスの かけら（レイドで たおすと もらえる。どのボスの ものかは raid.js の shard）----
  // とくせいは ボスの 技の 小さい版。何回も たおすと 見た目だけ 育つ（grownEraser）
  {
    id: 'shard-keshiking', rarity: 'boss', raid: true,
    name: T('ケシキングのかけら'),
    desc: T('消しゴムの王様 ケシキングの かけら'),
    shape: { type: 'rect', w: 58, h: 38, chamfer: 7 },
    look: { art: 'keshiShard', body: '#f4efe2', sleeve: '#7b3fa8', sleeveText: '' },
    stats: { power: 4, balance: 3, speed: 2 },
    trait: { id: 'kingquake', name: T('小さな 机ゆらし'), desc: T('自分の 番に 強く 当てると、机が ゆれて まわりの 相手も 少し ずれる。でも 反動で 自分も 後ろへ ずれる'), minPower: 5, range: 190, push: 3.5, hit: 0.7, recoil: 1.6 },
  },
  {
    id: 'shard-neri', rarity: 'boss', raid: true,
    name: T('ネリゴンのかけら'),
    desc: T('ねりけしの怪獣 ネリゴンの かけら'),
    shape: { type: 'circle', radius: 24 },
    look: { art: 'neriShard', body: '#8fd0b4', sleeve: '#2f8f74', sleeveText: '' },
    stats: { power: 3, balance: 4, speed: 2 },
    trait: { id: 'nebaspot', name: T('ねばねばの あと'), desc: T('自分の 番に 止まった ところに、ねばねばを 残す（2つまで）。相手が ふむと 止まりやすい。でも やわらかいので 当てる力は 少し 弱い'), r: 50, scale: 3, max: 2, hitScale: 0.96 },
  },
  {
    id: 'shard-denki', rarity: 'boss', raid: true,
    name: T('ギュイーンのかけら'),
    desc: T('電動消しゴム ギュイーンの かけら'),
    shape: { type: 'rect', w: 60, h: 30, chamfer: 12 },
    look: { art: 'denkiShard', body: '#f6f3ea', sleeve: '#1f6fb5', sleeveText: '' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: { id: 'drillspin', name: T('ギュルッと回転'), desc: T('自分の 番に 強く 当てると、相手が 進む向きの 右へ ぐいっと ずれる。でも 反動で 自分も 左へ ずれる'), minPower: 4, push: 3.8, recoil: 0.9 },
  },
  {
    id: 'shard-kokuban', rarity: 'boss', raid: true,
    name: T('コクバーンのかけら'),
    desc: T('黒板消し コクバーンの かけら'),
    shape: { type: 'rect', w: 56, h: 34, chamfer: 6 },
    look: { art: 'kokubanShard', body: '#3f4a5c', sleeve: '#b5642e', sleeveText: '' },
    stats: { power: 3, balance: 3, speed: 3 },
    trait: { id: 'chalkspot', name: T('粉の あと'), desc: T('自分の 番に 止まった ところに、チョークの 粉を 残す（2つまで）。相手が ふむと よく すべる。でも フェルトが やわらかいので 当てる力は 少し 弱い'), r: 50, scale: 0.45, max: 2, hitScale: 0.96 },
  },
];

// はじめから持っている消しゴム（図鑑）
export const START_ERASER_IDS = ['white-standard'];
// トーナメント優勝 限定の消しゴム
export const CHAMPION_ERASERS = ERASERS.filter((e) => e.champion);
// ふつうの消しゴム（キャラもふくむ。CPU もこの中から選ぶ）と、ガチャ限定の文房具
export const REGULAR_ERASERS = ERASERS.filter((e) => !e.gacha && !e.champion && !e.bonus && !e.raid);
// ボスの かけら（レイドで たおすと もらえる）
export const RAID_ERASERS = ERASERS.filter((e) => e.raid);
// ハンドスピナー（ログインボーナス 限定）
export const SPINNER_ERASERS = ERASERS.filter((e) => e.kind === 'spinner');
export const GACHA_ERASERS = ERASERS.filter((e) => e.gacha);
// ガチャの中の、文房具と とくべつ消しゴム（図鑑のページ分け）
export const STATIONERY_ERASERS = GACHA_ERASERS.filter((e) => !e.kind);
// 給食シリーズ（ガチャ限定）
export const KYUSHOKU_ERASERS = GACHA_ERASERS.filter((e) => e.kind === 'kyushoku');
// 昔あそびシリーズ（ガチャ限定。お正月は 昔あそびガチャ）
export const MUKASHI_ERASERS = GACHA_ERASERS.filter((e) => e.kind === 'mukashi');
// 世界の遊びシリーズ（ガチャ限定）
export const SEKAI_ERASERS = GACHA_ERASERS.filter((e) => e.kind === 'sekai');
export const SPECIAL_ERASERS = GACHA_ERASERS.filter((e) => e.kind === 'special');

export const findEraser = (id) => ERASERS.find((e) => e.id === id);

// 当たり判定の 外形（絵に 合わせた 形。hitShapes.js の 表に ある ものだけ。ない ものは shape が そのまま 当たり判定）
for (const e of ERASERS) if (HIT_SHAPES[e.id]) e.shape.hull = HIT_SHAPES[e.id];

// ボスの かけらの 育ち方：たおした 回数が この数に なると、見た目が 1つ 育つ（強さは 同じ）
export const SHARD_STEPS = [1, 3, 5, 10];
/** たおした 回数 → 育ちぐあい（0〜3） */
export const shardStage = (wins) => Math.max(0, SHARD_STEPS.filter((n) => wins >= n).length - 1);
const grown = new Map(); // 絵を おぼえる しくみ（solidSprites）が 使い回せるように、同じ 育ちぐあいは 同じ ものを かえす
/** 育った 見た目の 消しゴム（かけらで なければ そのまま） */
export function grownEraser(def, wins) {
  const g = def?.raid ? shardStage(wins || 0) : 0;
  if (!g) return def;
  const key = `${def.id}/${g}`;
  if (!grown.has(key)) grown.set(key, { ...def, look: { ...def.look, grow: g } });
  return grown.get(key);
}
