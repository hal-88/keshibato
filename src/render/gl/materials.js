// 消しゴムの 高さと 質感（見た目だけ。強さや 当たりとは かんけい ない）
//  h＝高さ（世界の 長さ） edge＝角の 丸み puff＝ふくらみ（0＝たいら・1＝まんまる）
//  gloss＝つや shin＝光の 点の するどさ metal＝金ぞく clear＝すけ具合 emboss＝絵の みぞの 深さ
//  push＝側面の 色を ふちから どれだけ 内がわで 取るか grain＝ざらざら
//  noLine＝りんかく線を かかない cut＝0.5 より 大きいと うすい 所を 形に 入れない
//  cut＝形を 切りとる こさ（すける 絵は 小さく。うすい ところも 形に 入れる）
//  autoMetal＝灰色の ところだけ 金ぞくに する live＝絵が 動く raise(x, y, d)＝場所ごとに 足す 高さ hole＝まん中の あな（半径の 何倍か。下の 机が 見える）

const RUBBER = { h: 11, edge: 2.4, puff: 0, gloss: 0.22, shin: 16, grain: 0.07, emboss: 0.25, push: 1.9 };
const PLUSH = { h: 14, edge: 5, puff: 0.6, gloss: 0.3, shin: 20, grain: 0.05, emboss: 0.35, push: 2.2 };
const PLASTIC = { h: 11, edge: 2.6, puff: 0, gloss: 0.75, shin: 60, grain: 0, emboss: 0.35, push: 2 };
const METAL = { h: 6, edge: 1.4, puff: 0, gloss: 0.9, shin: 50, metal: 1, grain: 0.02, emboss: 0.5, push: 1.8 };
const FOOD = { h: 13, edge: 4, puff: 0.5, gloss: 0.4, shin: 26, grain: 0.05, emboss: 0.5, push: 2 };
const PAPER = { h: 3, edge: 0.6, puff: 0, gloss: 0.12, shin: 10, grain: 0.05, emboss: 0.2, push: 1.6 };
const WOOD = { h: 11, edge: 2, puff: 0, gloss: 0.3, shin: 20, grain: 0.05, emboss: 0.5, push: 2 };

const M = (base, o) => ({ ...base, ...o });

export const MATERIALS = {
  '-': RUBBER,
  // 文房具
  knock: M(PLASTIC, { h: 13, puff: 0.85, edge: 5 }),
  stapler: M(PLASTIC, { h: 14, edge: 4, puff: 0.25, autoMetal: 0.8 }),
  pencil: M(WOOD, { h: 11, puff: 0.7, edge: 3, gloss: 0.55, shin: 40 }),
  mechpencil: M(PLASTIC, { h: 10, puff: 0.85, edge: 4, autoMetal: 0.8 }),
  scissors: M(METAL, { noLine: true, h: 5, metal: 0, autoMetal: 1, gloss: 0.8 }),
  clip: M(METAL, { h: 4, puff: 0.5, metal: 0.6 }),
  glue: M(PLASTIC, { h: 15, puff: 0.9, edge: 5 }),
  compass: M(METAL, { h: 7, edge: 2, puff: 0.4, metal: 0, autoMetal: 1, cut: 0.85 }),
  protractor: M(PLASTIC, { h: 3, edge: 0.7, clear: 0.6, cut: 0.1 }),
  tape: M(PLASTIC, { h: 13, edge: 1.2, gloss: 0.5, hole: 0.5 }),
  marker: M(PLASTIC, { h: 14, puff: 0.85, edge: 5 }),
  // とくせいの ある 消しゴム
  clear: M(PLASTIC, { h: 11, edge: 3, gloss: 1.1, shin: 90, clear: 1, emboss: 0, cut: 0.1 }),
  ball: M(RUBBER, { h: 19, puff: 1, edge: 8, gloss: 0.6, shin: 40 }),
  fruit: M(PLUSH, { h: 14 }),
  pakatter: M(RUBBER, { noLine: true }),
  cover: M(RUBBER, { gloss: 0.45, shin: 30 }),
  electric: M(PLASTIC, { h: 13, puff: 0.5, edge: 4 }),
  twotone: M(RUBBER, {}),
  parts: M(PLASTIC, { h: 11, edge: 1.6 }),
  // どうぶつ
  cat: PLUSH, dog: PLUSH, rabbit: PLUSH, penguin: PLUSH, panda: PLUSH, pig: PLUSH, frog: PLUSH, chick: PLUSH,
  dino: M(PLUSH, { h: 13 }),
  turtle: M(PLUSH, { h: 15, puff: 0.75, gloss: 0.45 }),
  // 特別
  glitter: M(PLASTIC, { gloss: 0.9, live: true }),
  coin: M(METAL, { h: 5, edge: 1 }),
  dice: M(PLASTIC, { h: 18, edge: 5, emboss: 0.7 }),
  sushi: M(FOOD, { h: 15 }),
  donut: M(FOOD, { h: 13, puff: 0.95, gloss: 0.6, hole: 0.3 }),
  brick: M(PLASTIC, { h: 13, edge: 1 }),
  rocket: M(PLASTIC, { h: 15, puff: 0.9, live: true }),
  ninja: M(PLUSH, { h: 13 }),
  glow: M(RUBBER, { live: true, puff: 0.3 }),
  thermo: M(RUBBER, { live: true, puff: 0.3 }),
  spiky: M(RUBBER, { h: 15, puff: 0.7, edge: 4, gloss: 0.5 }),
  magnet: M(PLASTIC, { h: 11 }),
  icecream: M(FOOD, { h: 16, puff: 0.9 }),
  egg: M(PLASTIC, { h: 17, puff: 1, gloss: 0.35, shin: 24 }),
  ghost: M(PLUSH, { h: 14, clear: 0.9, emboss: 0.1, cut: 0.15 }),
  mirror: M(METAL, { h: 5, edge: 1.2 }),
  dinokit: M(PLASTIC, { h: 7 }),
  emptycase: M(PAPER, { h: 11, edge: 0.7 }),
  brandnew: M(PLASTIC, { h: 11, gloss: 1, live: true }),
  petanque: M(METAL, { h: 19, puff: 1, edge: 8 }),
  jianzi: M(PLUSH, { h: 9, puff: 0.4 }),
  mancala: M(WOOD, { h: 9 }),
  kabaddi: M(PLUSH, { h: 12 }),
  knight: M(WOOD, { h: 13, gloss: 0.6, shin: 40 }),
  curling: M(PLASTIC, { h: 14, edge: 5, puff: 0.3, live: true }),
  yut: M(WOOD, { h: 9 }),
  boomerang: M(WOOD, { h: 5, edge: 2.5, puff: 0.4 }),
  pinata: M(PLUSH, { h: 13, grain: 0.1 }),
  matryoshka: M(WOOD, { h: 17, puff: 0.9, gloss: 0.8, shin: 60 }),
  hopscotch: M(RUBBER, { h: 7 }),
  snowball: M(PLUSH, { h: 18, puff: 1, edge: 7, gloss: 0.12, grain: 0.08 }),
  boccia: M(PLUSH, { h: 18, puff: 1, edge: 7 }),
  molkky: M(WOOD, { h: 14, puff: 0.9, edge: 5 }),
  shagai: M(PLUSH, { h: 13, gloss: 0.4 }),
  capoeira: M(PLUSH, { h: 13 }),
  domino: M(PLASTIC, { h: 10, edge: 2, emboss: 0.7 }),
  baseball: M(PLUSH, { h: 18, puff: 1, edge: 7 }),
  bamboo: M(WOOD, { h: 14, puff: 0.9, edge: 5, gloss: 0.5 }),
  takraw: M(WOOD, { h: 18, puff: 1, edge: 7, emboss: 0.8 }),
  otedama: M(PLUSH, { h: 13, puff: 0.8, gloss: 0.1 }),
  marble: M(PLASTIC, { h: 17, puff: 1, edge: 7, gloss: 1.2, shin: 120, clear: 0.6, emboss: 0, cut: 0.1 }),
  hagoita: M(WOOD, { h: 6 }),
  kite: M(PAPER, { h: 3, live: true }),
  koma: M(WOOD, { h: 13, puff: 0.6, gloss: 0.7, shin: 40, spin: true }),
  menko: M(PAPER, { h: 3 }),
  taketombo: M(WOOD, { h: 5, edge: 2, puff: 0.3 }),
  kendama: M(WOOD, { h: 14, puff: 0.7, gloss: 0.7, shin: 50 }),
  darumaotoshi: M(WOOD, { h: 15, edge: 3, puff: 0.2, gloss: 0.6, shin: 40 }),
  ohajiki: M(PLASTIC, { h: 6, puff: 0.7, edge: 3, gloss: 1.1, shin: 100, clear: 0.5, emboss: 0, cut: 0.1, live: true }),
  milkpack: M(PAPER, { h: 16, edge: 0.8 }),
  misosoup: M(PLASTIC, { h: 15, edge: 2, live: true }),
  chikuwa: M(FOOD, { h: 15, puff: 0.9 }),
  natto: M(FOOD, { h: 11, puff: 0.1, edge: 2 }),
  softmen: M(FOOD, { h: 12 }),
  karaage: M(FOOD, { h: 16, puff: 0.8, emboss: 0.9, grain: 0.12 }),
  frozenmikan: M(FOOD, { h: 17, puff: 0.95, gloss: 0.5 }),
  pudding: M(FOOD, { h: 16, puff: 0.3, edge: 5, gloss: 0.8, shin: 60, live: true }),
  curry: M(FOOD, { h: 8, puff: 0.1, edge: 3, gloss: 0.7 }),
  agepan: M(FOOD, { h: 16, puff: 0.9, grain: 0.12, live: true }),
  spinner: M(METAL, { h: 7, metal: 0, autoMetal: 1, gloss: 0.9, spin: true }),
  trophy: M(METAL, { h: 13, puff: 0.6, live: true }),
  medal: M(METAL, { h: 5, live: true }),
  crown: M(METAL, { h: 9 }),
  hanamaru: M(RUBBER, { h: 9 }),
  tube: M(PAPER, { h: 15, puff: 0.9, edge: 5, gloss: 0.3 }),
  keshiShard: M(RUBBER, {}),
  neriShard: M(PLUSH, { h: 14 }),
  denkiShard: M(PLASTIC, { h: 13, puff: 0.4 }),
  kokubanShard: M(PLUSH, { h: 12, puff: 0.2 }),
  // 大きい もの（ボスは 体が 大きいので、高さは ひかえめ）
  giant: M(RUBBER, { h: 13, edge: 3.4 }),
  raidBoss: M(RUBBER, { h: 11, edge: 3 }),
  neriBoss: M(PLUSH, { h: 13, puff: 0.7, edge: 7, gloss: 0.5, shin: 18, emboss: 0.5 }),
  denkiBoss: M(PLASTIC, { h: 11, edge: 4, puff: 0.35, autoMetal: 0.6 }),
  kokubanBoss: M(PLUSH, { h: 11, puff: 0.15, edge: 3, gloss: 0.15, grain: 0.1 }),
};

/** その 消しゴムの 質感。見た目の 設定（look）だけで 決まる */
export function materialOf(def, tv) {
  const { look, shape: s } = def;
  const base = MATERIALS[look.art || '-'] || RUBBER;
  const min = s.type === 'rect' ? Math.min(s.w, s.h) : s.radius * 2;
  const m = { ...base };
  // 小さい ものは ひくく、大きい ものは 高く（ボス）
  m.h *= Math.max(0.7, Math.min(2, min / 32)) ** 0.5;
  if (look.art) return m;

  if (look.blob) Object.assign(m, { h: 14, puff: 0.75, edge: 5, gloss: 0.42, shin: 14, grain: 0.05, emboss: 0.5 });
  if (look.speckle) Object.assign(m, { grain: 0.26, gloss: 0.08, emboss: 0.6 });
  if ((s.chamfer || 0) >= 7) Object.assign(m, { edge: 4.5, puff: 0.35, gloss: 0.3 });
  if (s.type === 'rect' && s.w === s.h) Object.assign(m, { h: 17, edge: 4 });
  if (s.type === 'polygon' && look.facet) {
    // 宝石の ように 面で けずれて いる：ふちへ 向かって ななめに 下がる
    const inr = s.radius * Math.cos(Math.PI / s.sides);
    const top = inr * 0.45;
    Object.assign(m, { h: 14, edge: 0.6, gloss: 0.5, shin: 40, emboss: 0.05 });
    m.raise = (x, y, d) => -Math.max(0, 1 - d / top) * 7;
  }
  if (look.sleeve && s.type === 'rect') {
    // 紙ケース：少し だけ 高い 段。紙なので 角が するどく、つやが ある
    const long = s.w >= s.h;
    const bw = (long ? s.w : s.h) * (look.sleeveRatio ?? 0.58);
    const on = (x, y) => Math.max(0, Math.min(1, (bw / 2 - Math.abs(long ? x : y)) / 0.6 + 0.5));
    m.raise = (x, y) => on(x, y) * 1.1;
    m.glossAt = (x, y) => 1 + on(x, y) * 1.6;
  }
  return m;
}

/** 絵が 変わる ときの しるし（同じ なら 前に 作った ものを 使う） */
const KEYS = ['covered', 'parts', 'broken', 'brushing', 'center', 'dice', 'dolls', 'jankenUsed', 'kickUsed', 'kite', 'shagai', 'spinning', 'steamy', 'takrawLeft', 'toppled', 'topTired', 'wobbly', 'yut', 'boosting', 'glowing', 'ghost', 'defUsed', 'gathered'];
export function stateOf(tv) {
  if (!tv) return '-';
  let k = '';
  for (const n of KEYS) {
    const v = tv[n];
    k += v === undefined ? '_' : v === true ? 'T' : v === false ? 'F' : v === null ? 'n' : typeof v === 'object' ? 'o' : v;
    k += ',';
  }
  return `${k}${Math.round((tv.melt || 0) * 12)},${Math.round((tv.worn || 0) * 16)}`;
}
