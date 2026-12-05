// すりぬけテスト：いちばん 速い 弾き方で、いちばん うすい かべ（鉛筆カード＝太さ 14）に まっすぐ 当てて、
// むこうがわへ 通りぬけないかを 調べる（Matter.js は 1コマごとに 当たりを 見るので、速すぎると 通りぬける ことが ある）。
//   node scripts/test-tunnel.mjs            … ぜんぶの 消しゴム × 3つの 条件（ふつう・ちびっこ・パワー1.5倍）
//   node scripts/test-tunnel.mjs 2          … 物理を 1コマ 2回に 分けて 進めた ばあい（くらべる用）
// 当たる しゅんかんの ずれを 変える ため、はじめの 場所を 1px ずつ 18通り ためす。
import Matter from 'matter-js';
import { Game } from '../src/logic/Game.js';
import { findDesk } from '../src/config/desks.js';
import { ERASERS } from '../src/config/erasers.js';
import { PHYSICS } from '../src/config/physics.js';

const SUB = Number(process.argv[2]) || 1;
const WALL = 14; // 鉛筆カードの 太さ

function shot(eraser, { size = 1, power = 1, offset = 0, foe = false }) {
  const g = new Game({
    desk: findDesk('giant'),
    players: [
      { name: 'a', type: 'cpu', eraser },
      { name: 'b', type: 'cpu', eraser: foe ? ERASERS[0] : eraser }, // 相手は とくせいの ない シロカク
    ],
  });
  const e = g.erasers[0];
  const o = g.erasers[1];
  if (foe) {
    // かべの かわりに、小さく なった 相手（縮めビーム・ちびっこ）を 置く
    g._setCardSize(o, { sizeScale: 0.45, massScale: 1 }, 9);
    Matter.Body.setPosition(o.body, { x: 0, y: 0 });
    Matter.Body.setAngle(o.body, Math.PI / 2);
  } else {
    Matter.Composite.remove(g.engine.world, o.body);
    o.alive = false;
    o.fall = { t: 1e9, x: 0, y: 0, angle: 0, vx: 0, vy: 0, av: 0 };
  }
  if (size !== 1) g._setCardSize(e, { sizeScale: size, massScale: 1 }, 9);
  Matter.Body.setPosition(e.body, { x: -90 - offset, y: 0 });
  Matter.Body.setAngle(e.body, 0);
  if (!foe) g._addPencil(0, 0, Math.PI / 2, { length: 300, width: WALL });
  g.turn.powerMul = power;
  g.flick(0, 1, 0, 1, 0);
  let ms = 0;
  let maxX = -Infinity;
  while (ms < 4000) {
    for (let i = 0; i < SUB; i++) g.step(PHYSICS.timeStep / SUB);
    ms += PHYSICS.timeStep;
    if (!e.alive) break;
    maxX = Math.max(maxX, e.body.position.x);
    if (foe && Math.hypot(o.body.position.x, o.body.position.y) > 1) return false; // 相手が 動いた＝ちゃんと 当たった
    if (e.body.speed < 0.01 && ms > 200) break;
  }
  return maxX > WALL; // 中心が かべの むこうがわへ 出た
}

const cases = [
  { name: 'ふつう', size: 1, power: 1 },
  { name: 'ちびっこ（0.45倍）', size: 0.45, power: 1 },
  { name: 'パワー1.5倍', size: 1, power: 1.5 },
  { name: 'ちびっこ＋パワー1.5倍', size: 0.45, power: 1.5 },
  { name: '小さい 相手に 当てる', size: 1, power: 1, foe: true },
  { name: '小さい 相手に パワー1.5倍', size: 1, power: 1.5, foe: true },
];
// わざと 飛びこえる・ねらった 向きに 進まない とくせいは 数えない（ケンパー＝ケンケンで 飛びこえる／ショウジョウヅツ＝転がる 向きにしか 進まないので 的に 当たらない）
const SKIP = new Set(['hopscotch', 'tube']);
let bad = 0;
for (const c of cases) {
  const through = [];
  for (const er of ERASERS) {
    if (SKIP.has(er.trait?.id)) continue;
    let n = 0;
    for (let offset = 0; offset < 18; offset++) if (shot(er, { ...c, offset })) n++;
    if (n) through.push(`${er.name}(${n}/18)`);
  }
  bad += through.length;
  console.log(`${c.name}: 通りぬけた 消しゴム ${through.length} / ${ERASERS.length}`);
  if (through.length) console.log('   ' + through.slice(0, 40).join(' '));
}
console.log(bad ? `NG：通りぬけ あり（1コマを ${SUB} 回に 分けた）` : `ok：通りぬけ なし（1コマを ${SUB} 回に 分けた）`);
process.exit(bad ? 1 : 0);
