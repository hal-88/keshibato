// 能力カードの設定。ここに1項目追加すれば、カードが増える（効果のしくみは logic/Game.js の useCard）。
//
// type   … attack(攻め) / defense(守り) / hinder(妨害) / move(移動) / fun(おたのしみ)
// rarity … normal / rare / superrare / ultra / legend（RARITY の weight の比で出やすさが決まる）
// place  … 使うときに机の上の場所を選ぶカード（pencil / circle / eraser / seat＝せきがえ）
// placeHint … 場所を選ぶときに出す説明（なければ battle.js の PLACE_HINT）
// target … 相手を1人選ぶカード
// params … 効果の強さなどの数値
import { T } from '../i18n.js';

export const CARD_TYPES = {
  attack: { label: T('攻め'), color: '#ef5350' },
  defense: { label: T('守り'), color: '#3b82f6' },
  hinder: { label: T('妨害'), color: '#8b5cf6' },
  move: { label: T('移動'), color: '#10b981' },
  fun: { label: T('お楽しみ'), color: '#f59e0b' },
};

export const RARITY = {
  normal: { label: T('ノーマル'), weight: 3 },
  rare: { label: T('レア'), weight: 1 },
  superrare: { label: T('スーパーレア'), weight: 0.35 },
  ultra: { label: T('ウルトラレア'), weight: 0.15 }, // SSR
  legend: { label: T('レジェンド'), weight: 0.06 }, // UR
};

export const CARDS = [
  {
    id: 'rapid', name: T('連打'), icon: 'rapid', type: 'attack', rarity: 'normal',
    desc: T('このターン、2回続けて弾ける（2回目は 弱め）'),
    params: { extraFlicks: 1, secondPower: 0.6 }, // secondPower：2回目の 強さ。1 だと 2人戦で 勝率 68%（2026-12-02）
  },
  {
    id: 'big', name: T('ビッグ'), icon: 'big', type: 'attack', rarity: 'normal',
    desc: T('自分のターン2回分、すごく大きく重くなる'),
    params: { sizeScale: 2.1, massScale: 1.5, turns: 2 }, // 重さ 2.5 だと 2人戦で 勝率 72%（2026-12-02）
  },
  {
    id: 'curve', name: T('カーブ'), icon: 'curve', type: 'attack', rarity: 'normal',
    desc: T('弾いたあと、指でなぞった方へ曲がる'),
    params: { accel: 0.45, maxMs: 1600 },
  },
  {
    id: 'magnet', name: T('磁石'), icon: 'magnet', type: 'attack', rarity: 'normal',
    desc: T('弾いたら、一番近い相手に 吸い寄せられる'),
    params: { accel: 0.3, maxMs: 1300 },
  },
  {
    id: 'fullpower', name: T('フルパワー'), icon: 'fullpower', type: 'attack', rarity: 'normal',
    desc: T('このターン、いつもの1.5倍の強さで弾ける'),
    params: { powerScale: 1.5 },
  },
  {
    id: 'anchor', name: T('重り'), icon: 'anchor', type: 'defense', rarity: 'rare', // 2人戦で 勝率 73% → レアに（2026-12-02）
    desc: T('次の自分のターンまで、当てられても動かない'),
  },
  {
    id: 'barrier', name: T('バリア'), icon: 'barrier', type: 'defense', rarity: 'normal',
    desc: T('鉛筆を1本置いて壁にする（最後まで残る）'),
    place: 'pencil',
    params: { length: 150, width: 14 },
  },
  {
    id: 'hold', name: T('踏みとどまり'), icon: 'hold', type: 'defense', rarity: 'rare',
    desc: T('落ちそうになっても、1回だけ縁で止まる（使うまで ずっと 残る）'), // 次の番までだと ハズレと 同じ → 使うまで ずっとで 2人 69%・4人 33%（2026-12-02）
    params: { graceMs: 500 },
  },
  {
    id: 'mini', name: T('ちびっこ'), icon: 'mini', type: 'defense', rarity: 'normal',
    desc: T('自分のターン2回分、すごく小さくなって 当たりにくい（少し 重くなる）'),
    params: { sizeScale: 0.45, massScale: 1.15, turns: 2 }, // 軽いと ハズレより 弱く、同じ重さだと ハズレと 同じ → 1.15 で 57%（2026-12-02）
  },
  {
    id: 'grip', name: T('滑り止め'), icon: 'grip', type: 'defense', rarity: 'normal',
    desc: T('弾いたあと、次の自分のターンまで 滑りにくくなる'),
    params: { scale: 3 },
  },
  {
    id: 'ruler', name: T('定規'), icon: 'ruler', type: 'defense', rarity: 'normal', // バリアと 同じ強さ（長くしても 変わらず）→ ノーマルに（2026-12-02）
    desc: T('長い定規を1本置いて壁にする（最後まで残る）'),
    place: 'pencil',
    params: { length: 260, width: 20, look: 'ruler' },
  },
  {
    id: 'skip', name: T('スキップ'), icon: 'skip', type: 'hinder', rarity: 'rare', // 2人戦で 勝率 67% → レアに（2026-12-02）
    desc: T('相手の次のターンを飛ばす'),
    target: 'opponent',
  },
  {
    id: 'wax', name: T('ワックスがけ'), icon: 'wax', type: 'hinder', rarity: 'normal',
    desc: T('机の一部をつるつるにする（最後まで）'),
    place: 'circle',
    params: { radius: 90, frictionScale: 0.3 },
  },
  {
    id: 'swap', name: T('入れ替え'), icon: 'swap', type: 'hinder', rarity: 'rare',
    desc: T('相手と場所を入れ替える'),
    target: 'opponent',
  },
  {
    id: 'fan', name: T('扇風機'), icon: 'fan', type: 'hinder', rarity: 'normal',
    desc: T('周りの相手を 吹き飛ばす（近いほど強い）'),
    params: { range: 380, minSpeed: 1.5, maxSpeed: 7.5 },
  },
  {
    id: 'teleport', name: T('瞬間移動'), icon: 'teleport', type: 'move', rarity: 'rare',
    desc: T('好きな場所にワープしてから弾ける（縁の近くはダメ）'),
    place: 'eraser',
    params: { edgeMargin: 60 },
  },
  {
    id: 'quake', name: T('地震'), icon: 'quake', type: 'fun', rarity: 'normal',
    desc: T('机が揺れて、みんな（自分も）少し動く'),
    params: { minSpeed: 2, maxSpeed: 5.5 },
  },
  {
    id: 'guruguru', name: T('ぐるぐる'), icon: 'guruguru', type: 'fun', rarity: 'normal',
    desc: T('みんなの消しゴムが くるくる回る'),
    params: { minSpin: 0.25, maxSpin: 0.5 },
  },
  {
    id: 'okawari', name: T('おかわり'), icon: 'okawari', type: 'fun', rarity: 'superrare',
    desc: T('ちがうカードを2枚引いて、2枚とも いっしょに使う（能力が2つ乗る！）'),
    params: { draw: 2 },
  },
  {
    id: 'hazure', name: T('ハズレ'), icon: 'hazure', type: 'fun', rarity: 'normal',
    desc: T('何も起きない…'),
  },

  // ---- 2026-11-08 に ふやしたカード ----
  {
    id: 'tameuchi', name: T('ため打ち'), icon: 'tameuchi', type: 'attack', rarity: 'normal',
    desc: T('このターンは弾かずに パワーをためる。次の自分のターン 2倍の強さで弾ける'),
    params: { powerScale: 2 },
  },
  {
    id: 'cushion', name: T('クッション'), icon: 'cushion', type: 'attack', rarity: 'normal',
    desc: T('弾いたあと、机の縁で1回だけ はね返れる（落ちない）'),
    params: { bounce: 0.75 },
  },
  {
    id: 'pierce', name: T('貫き'), icon: 'pierce', type: 'attack', rarity: 'normal',
    desc: T('当てた相手を 押したまま、止まらずに 進み続ける'),
    params: { keep: 0.9, ms: 600, edgeStop: 110 }, // edgeStop：ふちの この手前で 止まれる 速さまで（自分も 落ちる のを ふせぐ）
  },
  {
    id: 'bowling', name: T('ボウリング'), icon: 'bowling', type: 'attack', rarity: 'normal', // 4人戦でも ハズレ並み → ノーマルに（2026-12-02）
    minPlayers: 3, // 2人戦では 何も 起きないので 配らない
    desc: T('当てた相手が 他の相手に当たったとき、力が弱まらない'),
  },
  {
    id: 'invisible', name: T('透明'), icon: 'invisible', type: 'defense', rarity: 'rare',
    desc: T('自分のターン2回分、相手から見えなくなる（ぶつかることはできる）。クリアンが使うと3回分'),
    params: { turns: 2, clearTurns: 3 },
  },
  {
    id: 'pencase', name: T('筆箱'), icon: 'pencase', type: 'defense', rarity: 'normal',
    desc: T('次の自分のターンまで、筆箱で 守る。1回だけ 当たりを防ぐ'),
    params: { bounce: 0.35 },
  },
  {
    id: 'extralife', name: T('もう一回'), icon: 'extralife', type: 'defense', rarity: 'ultra',
    desc: T('このゲーム中、落ちても1回だけ 机の真ん中に 戻ってくる'),
  },
  {
    id: 'crumbs', name: T('消しくず'), icon: 'crumbs', type: 'hinder', rarity: 'normal',
    desc: T('机に消しカスをまく。通ると スピードが落ちる（最後まで）'),
    place: 'circle',
    placeHint: T('消しカスを まきたいところを タップ！'),
    params: { radius: 80, frictionScale: 2.4 },
  },
  {
    id: 'reverse', name: T('逆さま'), icon: 'reverse', type: 'hinder', rarity: 'normal',
    desc: T('相手の次のターン、弾く向きが 反対になる'),
    target: 'opponent',
  },
  {
    id: 'shrinkbeam', name: T('縮めビーム'), icon: 'shrinkbeam', type: 'hinder', rarity: 'normal',
    desc: T('相手1人を、相手のターン2回分 小さく軽くして 飛ばされやすくする'),
    target: 'opponent',
    params: { sizeScale: 0.6, massScale: 0.6, turns: 2 },
  },
  {
    id: 'thief', name: T('カード泥棒'), icon: 'thief', type: 'hinder', rarity: 'superrare',
    desc: T('相手の まだ使っていないカードを1枚奪って、自分のものにする'),
    target: 'opponent',
  },
  {
    id: 'jump', name: T('ジャンプ'), icon: 'jump', type: 'move', rarity: 'normal',
    desc: T('弾いたとき、途中で 他の消しゴムや 壁を 飛び越える'),
    params: { airMs: 420 },
  },
  {
    id: 'center', name: T('真ん中へ'), icon: 'center', type: 'move', rarity: 'normal',
    desc: T('机の真ん中の方へ 少し 戻ってから弾ける'),
    params: { ratio: 0.5, maxDist: 170 },
  },
  {
    id: 'rewind', name: T('巻き戻し'), icon: 'rewind', type: 'move', rarity: 'rare',
    desc: T('自分の場所を、1つ前の自分のターンの初めの場所に 戻す'),
  },
  {
    id: 'tilt', name: T('傾き'), icon: 'tilt', type: 'fun', rarity: 'normal',
    desc: T('机が 一番落ちそうな相手のほうへ 傾く（2ターン）。みんな少しずつ 滑る'),
    params: { turns: 2, push: 2.6, drift: 0.045 },
  },
  {
    id: 'blackout', name: T('停電'), icon: 'blackout', type: 'fun', rarity: 'normal',
    desc: T('次の人のターンの間 画面が真っ暗になって、みんな見えにくい'),
  },
  {
    // id は 前の「ルーレット」の まま（図鑑の 保存データを そのまま 使うため）
    id: 'roulette', name: T('チョイス'), icon: 'choice', type: 'fun', rarity: 'normal',
    desc: T('他のカードが 2枚出て、好きなほうを 1枚 選べる。すぐに使える'),
  },
  {
    id: 'shuffle', name: T('シャッフル'), icon: 'shuffle', type: 'fun', rarity: 'rare',
    desc: T('みんなの場所が ランダムに入れ替わる（縁の近くには行かない）'),
    params: { edgeMargin: 60 },
  },
  {
    id: 'blackhole', name: T('ブラックホール'), icon: 'blackhole', type: 'fun', rarity: 'ultra',
    desc: T('机の真ん中に2ターン 穴が開く。近くの消しゴムを 吸い込む（自分も！）'),
    params: { turns: 2, radius: 24, range: 190, pull: 0.27, push: 3.5 },
  },
  {
    id: 'seating', name: T('席替え'), icon: 'seating', type: 'fun', rarity: 'legend',
    desc: T('机の上の消しゴムを 全部 好きな場所に 並べ直せる（縁の近くはダメ）'),
    place: 'seat',
    params: { edgeMargin: 60 },
  },
];

export const findCard = (id) => CARDS.find((c) => c.id === id);

/**
 * レア度の重みで1枚ひく（exclude に入れた id のカードは出ない）
 * numPlayers を わたすと、その人数では 意味のない カード（minPlayers）は 出ない
 */
/** チョイスの カードで 出る 2枚（ちがう カード。チョイス・おかわりは 出ない） */
export function drawChoiceCards(numPlayers = 0) {
  const no = ['roulette', 'okawari'];
  const a = drawRandomCard(no, numPlayers);
  return [a, drawRandomCard([...no, a.id], numPlayers)];
}

export function drawRandomCard(exclude = [], numPlayers = 0) {
  const pool = CARDS.filter((c) => !exclude.includes(c.id) && !(numPlayers && c.minPlayers > numPlayers));
  const total = pool.reduce((s, c) => s + RARITY[c.rarity].weight, 0);
  let r = Math.random() * total;
  for (const c of pool) {
    r -= RARITY[c.rarity].weight;
    if (r < 0) return c;
  }
  return pool[pool.length - 1];
}
