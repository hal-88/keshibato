// レイド：弱い 当たりでも 少し けずれるか・こすれて 何回も へらないかを 調べる
// 使い方: node scripts/test-raid-touch.mjs
import Matter from 'matter-js';
import { Game } from '../src/logic/Game.js';
import { findDesk } from '../src/config/desks.js';
import { ERASERS, findEraser } from '../src/config/erasers.js';
import { PHYSICS } from '../src/config/physics.js';
import { RAID, withBoss } from '../src/config/raid.js';

let ok = 0;
let ng = 0;
const check = (name, pass, note = '') => { pass ? ok++ : ng++; console.log(pass ? 'ok ' : 'NG ', name, note); };

/** 自分を ボスの 下に gap だけ あけて 置き、(dx,dy) へ s の 強さで 弾く。けずれた 量を 1つずつ 返す。
 *  stuck：先に そっと 当てて、ボスに くっついて 止まった ところから 弾く */
function shoot(gap, dx, dy, s, stuck = false) {
  const g = new Game({ desk: findDesk(RAID.deskId), players: withBoss([{ name: 'A', type: 'human', color: '', eraser: findEraser(ERASERS[0].id), card: null }]), raid: true });
  const wear = [];
  g.on('wear', (e) => wear.push(+e.amount.toFixed(2)));
  const me = g.erasers[0].body;
  const boss = g.raid.bossPiece.body;
  Matter.Body.setAngle(me, 0);
  Matter.Body.setAngle(boss, 0);
  // ボスの 下の はしと 自分の 上の はしの 間を gap に する（王かんが ある ので、ボスは 上下で 長さが ちがう）
  Matter.Body.setPosition(me, { x: boss.position.x, y: boss.bounds.max.y + (me.position.y - me.bounds.min.y) + gap });
  const run = () => { for (let k = 0; k < 2000 && ['moving', 'settling'].includes(g.phase); k++) g.step(PHYSICS.timeStep); };
  if (stuck) {
    g.raid.hp = g.raid.max = 1e5; // ボスが 小さく ならない ように（小さく なると すきまが できる）
    g.flick(0, 0, -1, 0.09);
    run();
    if (!g.engine.pairs.list.some((p) => p.isActive && [p.bodyA, p.bodyB].includes(boss))) wear.push(NaN); // くっついて いない＝テストに ならない
    else wear.length = 0;
    g.turnIndex = 0;
    g.phase = 'aim';
  }
  g.flick(0, dx, dy, s);
  run();
  return wear;
}
const sum = (a) => a.reduce((x, y) => x + y, 0);

const soft = shoot(5, 0, -1, 0.1);
check('そっと 当てても へる（1回だけ）', soft.length === 1 && soft[0] >= RAID.wear.touch && soft[0] < 3, soft.join());
const steps = [0.1, 0.2, 0.3, 0.5, 0.7, 1].map((s) => sum(shoot(5, 0, -1, s)));
check('強く 当てるほど たくさん へる', steps.every((v, i) => !i || v > steps[i - 1]), steps.map((v) => v.toFixed(1)).join(' < '));
const stuck = shoot(6, 0, -1, 1, true);
check('くっついた まま 強く 押しても へる', sum(stuck) > 8, stuck.join());
const away = shoot(6, 0, 1, 1, true);
check('くっついた ところから はなれる ときは へらない', away.length === 0, away.join());
const side = shoot(5, 1, 0, 1);
check('当たって いなければ へらない', side.length === 0, side.join());

console.log(`\n${ok} ok / ${ng} ng`);
process.exit(ng ? 1 : 0);
