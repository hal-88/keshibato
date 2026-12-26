// レイド：落ちた あとの きまり（ひとりは 1回 もどれる・2〜4人は 1人 1機）と、ボスが 元気な うちは 自分の 番に 落ちない こと
// 使い方: node scripts/test-raid-lives.mjs
import Matter from 'matter-js';
import { Game } from '../src/logic/Game.js';
import { findDesk } from '../src/config/desks.js';
import { ERASERS, findEraser } from '../src/config/erasers.js';
import { PHYSICS } from '../src/config/physics.js';
import { RAID, withBoss } from '../src/config/raid.js';
import { deskSize, edgeClearance } from '../src/logic/geometry.js';

let ok = 0;
let ng = 0;
const check = (name, pass, note = '') => { pass ? ok++ : ng++; console.log(pass ? 'ok ' : 'NG ', name, note); };

function make(n) {
  const team = Array.from({ length: n }, (_, k) => ({ name: 'P' + k, type: 'human', color: '', eraser: findEraser(ERASERS[0].id), card: null }));
  const g = new Game({ desk: findDesk(RAID.deskId), players: withBoss(team), raid: true });
  const log = [];
  g.on('raidRest', (e) => log.push('rest' + e.playerIndex));
  g.on('cardFx', (e) => e.type === 'revive' && log.push('back' + e.playerIndex));
  return { g, log };
}
const run = (g) => { for (let k = 0; k < 4000 && ['moving', 'settling', 'shrinking'].includes(g.phase); k++) g.step(PHYSICS.timeStep); };
/** i を 机の 手前の ふちに 置いて、外へ 全力で 弾く（自分で 落ちる） */
function fall(g, i) {
  const { h } = deskSize(g.desk);
  Matter.Body.setPosition(g.erasers[i].body, { x: 0, y: h / 2 - 30 });
  g.flick(i, 0, 1, 1);
  run(g);
}
/** i を ボスの 技が とどかない 場所に 置く */
function hide(g, i) {
  const { w, h } = deskSize(g.desk);
  for (let k = 0; k < 400; k++) {
    const x = (Math.random() - 0.5) * w * 0.8;
    const y = (Math.random() - 0.5) * h * 0.8;
    const b = g.raid.bossPiece.body.position;
    if (edgeClearance(g.desk, x, y) < 150 || Math.hypot(x - b.x, y - b.y) < 260 || g.raid.inDanger(x, y, 70)) continue;
    Matter.Body.setPosition(g.erasers[i].body, { x, y });
    return true;
  }
  return false;
}
/** だれも 落ちない ように しながら 番を 進めて、laps 周ぶん 回す。回って きた 番の 人を 返す */
function play(g, laps) {
  const turns = [];
  const end = g.raid.lap + laps;
  for (let guard = 0; guard < 60 && g.phase !== 'over' && g.raid.lap < end; guard++) {
    const me = g.turnIndex;
    turns.push(me);
    if (g.raid.isBoss(me)) {
      g.erasers.forEach((e, i) => e.alive && !g.raid.isBoss(i) && hide(g, i));
      g.bossAct();
    } else {
      hide(g, me);
      g.flick(me, 1, 0, 0.03); // その場で ちょっと 動く だけ
    }
    run(g);
  }
  return turns;
}

// ---- 2人：1人 1機 ----
{
  const { g, log } = make(2);
  const t0 = g.turnCount;
  fall(g, 0);
  check('2人：落ちた', !g.erasers[0].alive && g.phase !== 'over');
  const turns = play(g, 3);
  check('2人：落ちた 人は もどって こない（3周）', !g.erasers[0].alive && !turns.includes(0) && !log.length, `番 ${turns.join('')}・${log.join()}`);
  check('2人：のこった 人と ボスで つづく', g.phase !== 'over' && turns.filter((i) => i === 1).length === 3 && turns.filter((i) => i === 2).length === 3, `番 ${turns.join('')}`);
  // 3周（3番 × 3）が すんで、4周目の 2人目の 番に いる ＝ はじめから 3×3+1 番 進んで いる
  check('2人：番の 数は 落ちた 人の 分も 数える（サドンデスの 周が ずれない）', g.turnIndex === 1 && g.turnCount - t0 === 3 * 3 + 1, `${g.turnCount - t0}`);
  check('2人：画面に「もどれない」と つたわる', g.raid.view().noRevive === true);
  fall(g, 1);
  check('2人：全員 落ちたら 負け', g.phase === 'over' && g.result?.raid.win === false);
}

// ---- 4人：3人 落ちても 1人で つづく ----
{
  const { g, log } = make(4);
  fall(g, 0);
  fall(g, 1);
  fall(g, 2);
  const turns = play(g, 2);
  check('4人：3人 落ちても のこりの 1人で つづく', g.phase !== 'over' && turns.join('') === '3434' && !log.length, `番 ${turns.join('')}`);
  fall(g, 3);
  check('4人：最後の 1人が 落ちたら 負け', g.phase === 'over' && g.result?.raid.win === false);
}

// ---- 1人：1回だけ もどれる ----
{
  const { g, log } = make(1);
  check('1人：はじめは あと 1回', g.raid.retries === 1 && RAID.soloRetries === 1, `${g.raid.retries}`);
  fall(g, 0);
  check('1人：落ちても 負けに ならない', g.phase !== 'over');
  play(g, 1);
  check('1人：ボスの 番の あと もどって くる', g.erasers[0].alive && g.raid.retries === 0 && log.join() === 'back0', `${log.join()}・あと ${g.raid.retries}`);
  fall(g, 0);
  check('1人：2回目に 落ちたら 負け', g.phase === 'over' && g.result?.raid.win === false);
}

// ---- 前の 形（teamRevive: true）にも もどせる ----
{
  RAID.teamRevive = true;
  const { g, log } = make(2);
  fall(g, 0);
  play(g, 2);
  check('前の 形：1周 休んで もどる', g.erasers[0].alive && log.join() === 'rest0,back0', log.join());
  RAID.teamRevive = false;
}

// ---- ボスは 元気な うち、自分の 番に 落ちない ----
/** ボスを 右の ふちの 近くに 置いて、ボスの 番に 外へ 速く すべらせる。落ちたら false */
function bossSlide(hp) {
  const { g } = make(2);
  play(g, 0.5); // 2人が 弾いて ボスの 番に
  while (!g.raid.isBoss(g.turnIndex) && g.phase !== 'over') { const me = g.turnIndex; hide(g, me); g.flick(me, 1, 0, 0.03); run(g); }
  const { w } = deskSize(g.desk);
  const b = g.raid.bossPiece;
  if (hp === 0) { g.raid.hp = 0; g.raid.body(); }
  Matter.Body.setPosition(b.body, { x: w / 2 - 120, y: 0 });
  g.erasers.forEach((e, i) => !g.raid.isBoss(i) && Matter.Body.setPosition(e.body, { x: -w / 4, y: i ? 200 : -200 }));
  g.raid.next = { type: 'charge', x: -1, y: 0 };
  g.bossAct();
  Matter.Body.setVelocity(b.body, { x: 30, y: 0 }); // はね返された つもり
  run(g);
  return { alive: b.alive, room: edgeClearance(g.desk, b.body.position.x, b.body.position.y), g };
}
{
  const a = bossSlide(1);
  check('元気な ボスは 自分の 番に 机から 出ない', a.alive && a.room > 0 && a.g.phase !== 'over', `ふちまで ${a.room.toFixed(0)}`);
  const z = bossSlide(0);
  check('けずりきった ボスは 落ちる（勝ち）', !z.alive && z.g.result?.raid.win === true);
}

console.log(`\n${ok} ok / ${ng} ng`);
process.exit(ng ? 1 : 0);
