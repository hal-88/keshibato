// 当たった ときの とくせい（_traitHit）の 点検：レイドの 味方・重りで 動かない 消しゴム・左右の ちがい
// 使い方: node scripts/test-traithit.mjs
import Matter from 'matter-js';
import { Game } from '../src/logic/Game.js';
import { findDesk } from '../src/config/desks.js';
import { ERASERS, findEraser } from '../src/config/erasers.js';
import { PHYSICS } from '../src/config/physics.js';
import { RAID, withBoss } from '../src/config/raid.js';
import { deskSize } from '../src/logic/geometry.js';

const { Body } = Matter;
let ok = 0;
let ng = 0;
const check = (name, pass, note = '') => { pass ? ok++ : ng++; console.log(pass ? 'ok ' : 'NG ', name, note ? ' … ' + note : ''); };
const byTrait = (id) => ERASERS.find((e) => e.trait?.id === id);
const plain = () => findEraser('white-standard') || ERASERS[0];
const run = (g) => { for (let k = 0; k < 6000 && ['moving', 'settling', 'shrinking'].includes(g.phase); k++) g.step(PHYSICS.timeStep); };
const player = (def, k) => ({ name: 'P' + k, type: 'human', color: '', eraser: def, card: null });
const put = (g, i, x, y, angle = 0) => {
  Body.setPosition(g.erasers[i].body, { x, y });
  Body.setAngle(g.erasers[i].body, angle);
  Body.setVelocity(g.erasers[i].body, { x: 0, y: 0 });
  Body.setAngularVelocity(g.erasers[i].body, 0);
};
/** i が (vx, vy) の 速さで まっすぐ 進む（弾いた ことに して、速さだけ 決めなおす） */
const shoot = (g, i, vx, vy) => {
  const l = Math.hypot(vx, vy);
  if (!g.flick(i, vx / l, vy / l, 0.5)) throw new Error('弾けない（番が ちがう）');
  Body.setVelocity(g.erasers[i].body, { x: vx, y: vy });
  Body.setAngularVelocity(g.erasers[i].body, 0);
};

// ---- 1. レイド：味方に 当てても とくせいは きかない（docs/raid.md「味方どうしは とくせいの 相手に ならない」）----
function raid(defs) {
  const g = new Game({ desk: findDesk(RAID.deskId), players: withBoss(defs.map(player)), raid: true });
  const ev = [];
  g.on('trait', (e) => ev.push(e.type));
  g.on('cardFx', (e) => ev.push(e.type));
  const { w, h } = deskSize(g.desk);
  const gap = g.pieceExtent(g.erasers[0]) + g.pieceExtent(g.erasers[1]) + 25;
  return { g, ev, x: -w / 2 + 260, y: h / 2 - 220, gap };
}
{
  // ハナマルン：味方に ポンと 当てても はなまるに ならない
  let hit = false;
  for (const v of [3, 4, 5, 6, 7]) {
    const { g, ev, x, y, gap } = raid([byTrait('hanamaru'), plain()]);
    put(g, 0, x, y);
    put(g, 1, x + gap, y);
    shoot(g, 0, v, 0);
    run(g);
    if (ev.includes('hanamaru') || g.players[1].skipNext || g.erasers[0].stampUsed) hit = true;
  }
  check('レイド：ハナマルンが 味方に 当てても はなまるに ならない', !hit);
}
{
  // フルーツン：味方に 当てても こんらん しない
  let hit = false;
  for (const v of [5, 8, 11]) {
    const { g, x, y, gap } = raid([byTrait('confuse'), plain()]);
    put(g, 0, x, y);
    put(g, 1, x + gap, y);
    shoot(g, 0, v, 0);
    run(g);
    if (g.erasers[1].confused) hit = true;
  }
  check('レイド：フルーツンが 味方に 当てても こんらん しない', !hit);
}
{
  // ニンジャ：味方に 当てられても 1回だけの 守りを 使わない
  let used = false;
  for (const v of [8, 11, 14]) {
    const { g, x, y, gap } = raid([plain(), byTrait('dodge')]);
    put(g, 0, x, y);
    put(g, 1, x + gap, y);
    shoot(g, 0, v, 0);
    run(g);
    if (g.erasers[1].defUsed) used = true;
  }
  check('レイド：ニンジャが 味方に 当てられても 守りを 使わない', !used);
}
{
  // ボスには 今までどおり きく（ハナマルン → ボスが 次の番 お休み）
  let hit = false;
  for (const v of [3, 4, 5, 6, 7]) {
    const { g, ev } = raid([byTrait('hanamaru'), plain()]);
    const b = g.raid.bossPiece;
    const ext = g.pieceExtent(b) + g.pieceExtent(g.erasers[0]);
    put(g, 0, b.body.position.x - ext - 30, b.body.position.y);
    put(g, 1, b.body.position.x, b.body.position.y + ext + 200);
    shoot(g, 0, v, 0);
    run(g);
    if (ev.includes('hanamaru')) hit = true;
  }
  check('レイド：ハナマルンは ボスには きく', hit);
}

// ---- 2. 重りで 動かない 消しゴムに、当たった ときの「押す・吸う」が たまったまま 残らない ----
const duel = (a, b) => new Game({ desk: findDesk('study'), players: [a, b].map(player), firstTurn: 0 });
/** 0 番が 重りで 動かなく なる → 1 番が (vx, vy) で 当てる → 0 番の 番に なった ところで 返す */
function anchoredHit(def0, def1, from, v) {
  const g = duel(def0, def1);
  g._ev = [];
  g.on('trait', (e) => g._ev.push(e.type));
  put(g, 0, -150, 0);
  put(g, 1, 200, 120);
  g.erasers[0].anchorPending = true;
  shoot(g, 0, 0.6, 0); // そっと 弾いて 番を おわる（ここで 動かなく なる）
  run(g);
  if (!g.erasers[0].anchored || g.turnIndex !== 1) throw new Error('重りの 準備が できていない');
  const p = g.erasers[0].body.position;
  put(g, 1, p.x + from.x, p.y + from.y);
  shoot(g, 1, v.x, v.y);
  run(g);
  return g;
}
{
  // トロフィン：重りの 間に 横から 当てられる → 自分の 番が 来た とたんに 勝手に 動かない
  let side = 0; // 横から 当たった（倒れる）回数
  let worst = 0;
  let left = '';
  for (const dx of [-30, -20, -10, 0, 10, 20, 30]) {
    const g = anchoredHit(byTrait('topple'), plain(), { x: dx, y: -110 }, { x: 0, y: 12 });
    const e = g.erasers[0];
    if (g._ev.includes('topple')) side++;
    if (g.turnIndex !== 0 || g.phase !== 'aim' || e.anchored) throw new Error('番の 準備が できていない');
    if (e.pushNext || e.absorbNext) left = '力が たまったまま';
    const p0 = { x: e.body.position.x, y: e.body.position.y };
    for (let k = 0; k < 120; k++) g.step(PHYSICS.timeStep); // ねらって いる 間（画面では ずっと コマが 進む）
    worst = Math.max(worst, Math.hypot(e.body.position.x - p0.x, e.body.position.y - p0.y));
  }
  check('重り＋トロフィン：横から 当たる 形を ためせて いる', side > 0, `${side}回`);
  check('重り＋トロフィン：番が 来ても 勝手に 動かない', worst < 0.5 && !left, `動いた きょり ${worst.toFixed(1)}px ${left}`);
}
{
  // グニャット：重りの 間に 当てられる → 次に 自分が 弾く 強さは そのまま（画面なしの 自動の 試合）
  const base = duel(byTrait('absorb'), plain());
  put(base, 0, -150, 0);
  put(base, 1, 200, 120);
  shoot(base, 0, 8, 0);
  base.step(PHYSICS.timeStep);
  base.step(PHYSICS.timeStep);
  const want = base.erasers[0].body.speed;
  const g = anchoredHit(byTrait('absorb'), plain(), { x: 0, y: -110 }, { x: 0, y: 12 });
  put(g, 1, 200, 120);
  shoot(g, 0, 8, 0);
  g.step(PHYSICS.timeStep);
  g.step(PHYSICS.timeStep);
  const got = g.erasers[0].body.speed;
  check('重り＋グニャット：次に 弾く 強さが へらない', Math.abs(got - want) < 0.05, `速さ ${got.toFixed(2)}（ふつうは ${want.toFixed(2)}）`);
}

// ---- 3. どちらが 先に 作られた 消しゴムか（1人目・2人目）で 結果が 変わらない ----
{
  // ソフトメン（当てる 力が 弱い）が カレーライス（強く 当てられると よく 飛ぶ）に 当てる
  const dist = (noodleFirst) => {
    const defs = noodleFirst ? [byTrait('noodle'), byTrait('curry')] : [byTrait('curry'), byTrait('noodle')];
    const g = new Game({ desk: findDesk('study'), players: defs.map(player), firstTurn: noodleFirst ? 0 : 1 });
    const n = noodleFirst ? 0 : 1;
    put(g, n, -100, 0);
    put(g, 1 - n, 0, 0);
    shoot(g, n, 14, 0);
    run(g);
    return g.erasers[1 - n].body.position.x;
  };
  const a = dist(true);
  const b = dist(false);
  check('ソフトメンが 1人目でも 2人目でも、当てた 相手は 同じ きょり 飛ぶ', Math.abs(a - b) < Math.max(3, a * 0.05), `1人目 ${a.toFixed(1)}px・2人目 ${b.toFixed(1)}px`);
}

console.log(`\n${ok} ok / ${ng} NG`);
process.exit(ng ? 1 : 0);
