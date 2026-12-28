// カーリング：番の 進み方・点の 数え方・落ちた ときと 線の 手前の ときの きまり・同点の ときの 決め方・カード（1エンドに 1回だけ）
// 使い方: node scripts/test-curling.mjs
import Matter from 'matter-js';
import { Game } from '../src/logic/Game.js';
import { findDesk } from '../src/config/desks.js';
import { ERASERS, findEraser } from '../src/config/erasers.js';
import { PHYSICS } from '../src/config/physics.js';
import { CURLING, stonePoints } from '../src/config/curling.js';
import { CARDS, findCard } from '../src/config/cards.js';
import { planCurlingShot, planCurlingTurn } from '../src/ai/cpu.js';

let ok = 0;
let ng = 0;
const check = (name, pass, note = '') => { pass ? ok++ : ng++; console.log(pass ? 'ok ' : 'NG ', name, note); };

const sheet = CURLING.desk.curling;
const withTrait = ERASERS.find((e) => e.trait);
function make(n, firstTurn = 0, eraser = findEraser('white-standard')) {
  const players = Array.from({ length: n }, (_, k) => ({ name: 'P' + k, type: 'human', color: '', eraser, card: null }));
  const g = new Game({ desk: CURLING.desk, players, curling: true, firstTurn });
  const log = { ends: [], outs: 0, falls: 0, shots: [], over: null };
  g.on('endOver', (e) => log.ends.push(e));
  g.on('curlOut', () => log.outs++);
  g.on('curlFall', () => log.falls++);
  g.on('curlShot', (e) => log.shots.push(e));
  g.on('over', (r) => (log.over = r));
  return { g, log, players };
}
const run = (g) => { for (let k = 0; k < 6000 && g.phase === 'moving'; k++) g.step(PHYSICS.timeStep); };
/** 今の 番の 人が、まっすぐ 強さ s で 弾く */
function shoot(g, s, dy = 0) {
  const i = g.turnIndex;
  g.flick(i, 1, dy, s, 0);
  run(g);
  return i;
}
/** 今の 番の 人の 消しゴムを (x, y) に 置いて「弾いて 止まった」ことに する */
function putAt(g, x, y) {
  const i = g.turnIndex;
  const e = g.erasers[i];
  Matter.Body.setPosition(e.body, { x, y });
  g.flick(i, 1, 0, 0.001, 0); // ほとんど 動かない
  Matter.Body.setVelocity(e.body, { x: 0, y: 0 });
  run(g);
  return e;
}

// ---- 点 ----
{
  const { x, y, r } = sheet.house;
  check('まん中は 3点', stonePoints(sheet, x, y) === 3);
  check('内がわの 輪の ふちは 3点', stonePoints(sheet, x + r[0], y) === 3);
  check('2つ目の 輪は 2点', stonePoints(sheet, x, y + r[0] + 5) === 2);
  check('外がわの 輪は 1点', stonePoints(sheet, x - r[1] - 5, y) === 1);
  check('輪の 外は 0点', stonePoints(sheet, x + r[2] + 1, y) === 0);
}

// ---- はじめ ----
{
  const { g } = make(2, 1);
  check('最初は ルーレットで 決めた 人から', g.turnIndex === 1 && g.phase === 'aim');
  check('机の 上には 弾く 人の 1こだけ', g._allPieces().filter((e) => e.alive).length === 1);
  const p = g.erasers[1].body.position;
  check('弾く 場所に 置かれる', Math.abs(p.x - sheet.hack.x) < 1 && Math.abs(p.y - sheet.hack.y) < 1);
  check('とくせいは 使わない', g.players.every((q) => q.eraser.trait == null));
  const st = g.getState();
  check('画面に 出す 情報が ある', st.curling?.left.join() === '4,4' && st.curling.totals.join() === '0,0');
}
{
  const { g, players } = make(2, 0, withTrait);
  check('もとの 消しゴムの 設定は 変えない', !!players[0].eraser.trait && g.players[0].eraser.trait == null, withTrait.name);
}

// ---- 番の 進み方（2人・4こずつ・2エンド） ----
{
  const { g, log } = make(2, 0);
  const order = [];
  let guard = 0;
  while (g.phase !== 'over' && guard++ < 100) {
    if (g.phase === 'endBreak') {
      check('エンドの あいだは 弾けない', g.flick(g.turnIndex, 1, 0, 0.6) === false);
      g.nextEnd();
      continue;
    }
    order.push(shoot(g, 0.62 + (order.length % 4) * 0.03, (order.length % 3 - 1) * 0.12));
  }
  check('ぜんぶで 16回 弾く', order.length === 16, String(order.length));
  check('1エンド目は 0 → 1 の くり返し', order.slice(0, 8).join('') === '01010101', order.slice(0, 8).join(''));
  check('2エンド目は 順番が 逆（1 → 0）', order.slice(8).join('') === '10101010', order.slice(8).join(''));
  check('エンドの おわりは 2回', log.ends.length === 2 && log.ends[1].last === true && log.ends[0].last === false);
  const R = log.over?.curling;
  check('合計は エンドの 点を 足した 数', !!R && R.totals.every((t, i) => t === R.ends[0][i] + R.ends[1][i]), JSON.stringify(R));
  check('エンドの 点は 机に 残った 消しゴムの 点', log.ends.every((e) => e.points.reduce((a, b) => a + b, 0) === e.stones.reduce((a, s) => a + s.points, 0)));
  check('順位は 点の 高い 順', R.totals[log.over.ranking[0]] >= R.totals[log.over.ranking[1]]);
}

// ---- 2エンド目は 机が 空から ----
{
  const { g } = make(2, 0);
  for (let k = 0; k < 8; k++) shoot(g, 0.64, (k % 3 - 1) * 0.15);
  check('8こ 弾いたら エンドの おわり', g.phase === 'endBreak');
  g.nextEnd();
  check('次の エンドは 弾く 人の 1こだけ', g.phase === 'aim' && g._allPieces().filter((e) => e.alive).length === 1 && g.extras.length === 0);
  check('エンドの 数が 進む', g.getState().curling.end === 1 && g.getState().curling.left.join() === '4,4');
}

// ---- 線の 手前・落ちた とき ----
{
  const { g, log } = make(2, 0);
  shoot(g, 0.2);
  check('線を こえないと 外される', log.outs === 1 && !g.erasers[0].alive && log.shots[0].points === 0);
  check('外されても 次の 人の 番に なる', g.turnIndex === 1 && g.phase === 'aim');
  shoot(g, 1);
  check('全力だと 机から 落ちる（0点）', log.falls === 1 && !g.erasers[1].alive);
  check('落ちても 負けに ならない（次の 番が 来る）', g.phase === 'aim' && g.turnIndex === 0 && g.result == null);
  check('のこりの 数が へる', g.getState().curling.left.join() === '3,3', g.getState().curling.left.join());
}

// ---- 机に 残る・はじき出せる・もう 弾けない ----
{
  const { g, log } = make(2, 0);
  const first = putAt(g, sheet.house.x, sheet.house.y);
  check('まん中に 止めたら 3点', log.shots[0].points === 3 && g.getState().curling.now.join() === '3,0');
  check('弾いた 消しゴムは 机に 残る', first.alive && g._allPieces().filter((e) => e.alive).length === 2);
  // 相手が まっすぐ 強く 当てる → まん中の 消しゴムが 動く
  shoot(g, 0.95);
  const moved = !first.alive || Math.hypot(first.body.position.x - sheet.house.x, first.body.position.y - sheet.house.y) > 20;
  check('ぶつけて 動かせる', moved);
  // 0 の 番：前に 弾いた 消しゴムは えらべない
  const before = g.erasers[0];
  if (first.alive) g.selectPiece(0, first);
  check('机に 残った 消しゴムは もう 弾けない', g.erasers[0] === before && Math.abs(g.erasers[0].body.position.x - sheet.hack.x) < 1);
}

// ---- 同点の ときは、最後に 中心に 近かった 人 ----
{
  const { g, log } = make(2, 0);
  const C = g.curling;
  const { x, y, r } = sheet.house;
  // 1エンド目：0点ずつ（ぜんぶ 線の 手前）
  for (let k = 0; k < 8; k++) shoot(g, 0.2);
  g.nextEnd();
  // 2エンド目（1 → 0 の 順）：1は 2点の 輪の 外より、0は 2点の 輪の 内より。あとは 線の 手前
  putAt(g, x + r[1] - 6, y); // 1：2点（中心から 遠い）
  putAt(g, x - r[0] - 6, y + 20); // 0：2点（中心に 近い）
  for (let k = 0; k < 6; k++) shoot(g, 0.2);
  const R = log.over;
  check('同点に なった', !!R && R.curling.totals.join() === '2,2', JSON.stringify(R?.curling));
  check('中心に 近かった 人の 勝ち', R?.winner === 0 && R.curling.tiebreak === true);
  check('流れは おわり', g.phase === 'over' && C.thrown === C.total);
}
{
  const { g, log } = make(2, 0);
  for (let e = 0; e < 2; e++) {
    for (let k = 0; k < 8; k++) shoot(g, 0.2);
    if (g.phase === 'endBreak') g.nextEnd();
  }
  check('だれも 残って いなければ 引き分け', log.over?.winner === null && log.over.curling.tiebreak === false);
}

// ---- 3人・4人 ----
for (const n of [3, 4]) {
  const { g, log } = make(n, 2);
  const order = [];
  let guard = 0;
  while (g.phase !== 'over' && guard++ < 100) {
    if (g.phase === 'endBreak') { g.nextEnd(); continue; }
    order.push(shoot(g, 0.6 + (order.length % 5) * 0.03, (order.length % 3 - 1) * 0.15));
  }
  const per = CURLING.stones[n];
  check(`${n}人：1人 ${per}こ × 2エンド`, order.length === per * n * 2 && [...Array(n).keys()].every((i) => order.filter((o) => o === i).length === per * 2), order.join(''));
  check(`${n}人：最初は 決めた 人から、2エンド目は 逆から`, order[0] === 2 && order[per * n] === (2 + n - 1) % n, `${order[0]} ${order[per * n]}`);
  check(`${n}人：点が 出る`, log.over?.curling.totals.length === n);
}

// ---- CPU ----
{
  const { g } = make(2, 0);
  const p = planCurlingShot(g, 0, 'hard');
  check('CPU は まとの ほうへ 弾く', p.dirX > 0.9 && p.strength > 0.4 && p.strength < 0.9, JSON.stringify(p));
  g.flick(0, p.dirX, p.dirY, p.strength, 0);
  run(g);
  check('つよい CPU は 1こ目を まとに 入れる', g.getState().curling.now[0] >= 2, String(g.getState().curling.now[0]));
}

// ---- カード：エンドの はじめに 1枚・その エンドの 間に 1回だけ ----
/** i 番の 人の カードを id に 入れかえる（まだ 使って いない） */
const give = (g, i, id) => (g.players[i].card = { def: findCard(id), used: false });
{
  const { g } = make(2, 0);
  const ids = g.players.map((q) => q.card?.def.id);
  check('はじめに みんなへ カードを 1枚ずつ', ids.every((id) => CURLING.cards.includes(id)) && g.players.every((q) => q.card.used === false), ids.join());
  check('画面に 出す 情報に カードが ある', g.getState().curling.cards.every((c, i) => c.id === ids[i] && c.used === false));
  check('使えるのは 自分の 番だけ', g.canUseCard(0) && !g.canUseCard(1));
  give(g, 0, 'cushion');
  check('カードを 使える', g.useCard(0, {}).ok === true && g.players[0].card.used === true && g.phase === 'aim');
  check('同じ 番に もう 1回は 使えない', g.useCard(0, {}).ok === false);
  check('画面に 出す 情報も「使った」に なる', g.getState().curling.cards[0].used === true && g.getState().curling.cards[1].used === false);
  shoot(g, 0.64);
  check('まだ 使って いない 人は 使える', g.turnIndex === 1 && g.canUseCard(1));
  shoot(g, 0.64, 0.2);
  check('同じ エンドの 次の 番でも もう 使えない', g.turnIndex === 0 && !g.canUseCard(0) && g.useCard(0, {}).ok === false);
  shoot(g, 0.2);
  check('1こ目で 使わなくても、あとの 番で 使える', g.turnIndex === 1 && g.canUseCard(1) && g.useCard(1, {}).ok === true);
  let guard = 0;
  while (g.phase === 'aim' && guard++ < 20) shoot(g, 0.2);
  check('エンドの あいだは 使えない', g.phase === 'endBreak' && !g.canUseCard(0) && !g.canUseCard(1));
  const before = g.players.map((q) => q.card.def.id);
  g.nextEnd();
  check('次の エンドで 新しい カード（また 1回 使える）', g.players.every((q) => !q.card.used && CURLING.cards.includes(q.card.def.id)), g.players.map((q) => q.card.def.id).join());
  check('前の エンドと ちがう カード', g.players.every((q, i) => q.card.def.id !== before[i]));
  check('次の エンドでは また 使える', g.canUseCard(g.turnIndex) && g.useCard(g.turnIndex, {}).ok === true);
}
{
  // 配るのは えらんだ カードだけ（ぜんぶ 出る）
  const seen = new Set();
  for (let k = 0; k < 120; k++) {
    const { g } = make(4, 0);
    g.players.forEach((q) => seen.add(q.card.def.id));
  }
  check('配るのは カーリング用の カードだけ', [...seen].every((id) => CURLING.cards.includes(id)), [...seen].join());
  check('えらんだ カードは ぜんぶ 出る', CURLING.cards.every((id) => seen.has(id)), `${seen.size}/${CURLING.cards.length}`);
  check('場所・相手を えらぶ カードは 入って いない', CURLING.cards.every((id) => !findCard(id).place && !findCard(id).target));
  check('ふつうの カードの 数は 変わらない', CARDS.length === 40, String(CARDS.length));
}
{
  // クッション：全力でも ふちで 1回 はね返って 落ちない
  const { g, log } = make(2, 0);
  give(g, 0, 'cushion');
  g.useCard(0, {});
  shoot(g, 1);
  check('クッション：全力でも 落ちない', log.falls === 0 && g.erasers[0].alive);
}
{
  // ジャンプ：手前の 消しゴムを 飛びこえる（使わないと ぶつかって 動かす）
  for (const jump of [false, true]) {
    const { g } = make(2, 0);
    const guardStone = putAt(g, 0, 0); // 0：まとの 手前の まっすぐ 前
    putAt(g, 250, 170); // 1：じゃまに ならない すみ
    if (jump) {
      give(g, 0, 'jump');
      g.useCard(0, {});
    }
    shoot(g, 0.64);
    const moved = !guardStone.alive || Math.hypot(guardStone.body.position.x, guardStone.body.position.y) > 3;
    const shot = g.erasers[0];
    if (jump) check('ジャンプ：手前の 消しゴムに 当たらず、まとの 中まで とどく', !moved && shot.alive && shot.body.position.x > 100, `x=${Math.round(shot.body.position.x)}`);
    else check('ジャンプなし：手前の 消しゴムに ぶつかる', moved);
  }
}
{
  // ビッグ：自分の 番 2回分（弾いた 番と 次の 番）。その あとの 自分の 番で もとに もどる
  const { g } = make(2, 0);
  give(g, 0, 'big');
  g.useCard(0, {});
  const big = g.erasers[0];
  check('ビッグ：大きく なる', big.cardSize?.sizeScale === findCard('big').params.sizeScale);
  putAt(g, sheet.house.x, sheet.house.y);
  shoot(g, 0.2); // 1
  check('ビッグ：次の 自分の 番は まだ 大きい', g.turnIndex === 0 && big.alive && !!big.cardSize);
  shoot(g, 0.2); // 0
  shoot(g, 0.2); // 1
  check('ビッグ：その 次の 自分の 番で もとに もどる', g.turnIndex === 0 && big.alive && big.cardSize == null);
}
{
  // ちびっこ・貫き・カーブは 弾く 前に きく
  const { g } = make(2, 0);
  give(g, 0, 'mini');
  g.useCard(0, {});
  check('ちびっこ：小さく なる', g.erasers[0].cardSize?.sizeScale === findCard('mini').params.sizeScale);
  shoot(g, 0.64);
  give(g, 1, 'pierce');
  g.useCard(1, {});
  check('貫き：この 番に きく', g.turn.pierce === true);
  shoot(g, 0.64, 0.3);
  check('貫き：次の 番には 残らない', !g.turn.pierce);
}
{
  const { g } = make(2, 0);
  give(g, 0, 'curve');
  g.useCard(0, {});
  g.flick(0, 1, 0, 0.64, 0);
  check('カーブ：すべって いる 間に 曲げられる', g.canSteer(0));
  for (let k = 0; k < 40 && g.phase === 'moving'; k++) {
    g.steer(0, 0, 1);
    g.step(PHYSICS.timeStep);
  }
  g.steer(0, 0, 0);
  run(g);
  check('カーブ：なぞった ほうへ 曲がる', g.erasers[0].alive ? g.erasers[0].body.position.y > 20 : g.erasers[0].fall.y > 20);
}
{
  // 滑り止め・筆箱：弾いた あと、次の 自分の 番まで
  for (const id of ['grip', 'pencase']) {
    const { g } = make(2, 0);
    give(g, 0, id);
    g.useCard(0, {});
    const st = putAt(g, sheet.house.x, sheet.house.y);
    const on = () => (id === 'grip' ? st.grip > 1 : st.shield === true);
    check(`${findCard(id).name}：相手の 番の 間 きいて いる`, g.turnIndex === 1 && on());
    shoot(g, 0.2);
    check(`${findCard(id).name}：次の 自分の 番で 切れる`, g.turnIndex === 0 && st.alive && !on());
  }
}
{
  // 筆箱：相手の 当たりを 1回 防ぐ（まん中から ほとんど 動かない）
  const far = (id) => {
    const { g } = make(2, 0);
    if (id) {
      give(g, 0, id);
      g.useCard(0, {});
    }
    const st = putAt(g, sheet.house.x, sheet.house.y);
    shoot(g, 0.95);
    return st.alive ? Math.hypot(st.body.position.x - sheet.house.x, st.body.position.y - sheet.house.y) : 999;
  };
  const plain = far(null);
  const guarded = far('pencase');
  check('筆箱：当てられても ほとんど 動かない', guarded < 12 && plain > 20, `${Math.round(guarded)} / ${Math.round(plain)}`);
}
{
  // CPU：その エンドの 最後の 1こ では かならず 使う・はじき出す 手で ない ときは 貫きを とって おく
  const { g } = make(2, 0);
  give(g, 0, 'pierce');
  check('CPU：はじき出す 相手が いない ときは 貫きを とって おく', planCurlingTurn(g, 0, 'hard').card === false);
  for (let k = 0; k < 6; k++) shoot(g, 0.2);
  give(g, 0, 'curve');
  const t = planCurlingTurn(g, 0, 'hard');
  check('CPU：最後の 1こ では かならず 使う', g.turnIndex === 0 && g.curling.left(0) === 1 && t.card === true && t.shot.strength > 0.3);
  g.useCard(0, {});
  check('CPU：もう 使った あとは 使わない', planCurlingTurn(g, 0, 'hard').card === false);
}

// ---- ふつうの 対戦は 変わらない ----
{
  const e = findEraser('white-standard');
  const g = new Game({ desk: findDesk('study'), players: [{ name: 'a', type: 'human', eraser: withTrait }, { name: 'b', type: 'cpu', eraser: e }] });
  check('ふつうの 対戦に カーリングは ない', g.curling === null && g.getState().curling === null && !!g.players[0].eraser.trait);
  check('ふつうの 対戦は 2こ とも 机の 上', g.erasers.every((x) => x.alive));
  check('ふつうの 対戦では カードを 配らない', g.players.every((q) => q.card == null));
}

console.log(`\n${ok} ok / ${ng} ng`);
process.exit(ng ? 1 : 0);
