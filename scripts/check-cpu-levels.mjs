// CPU の 強さ（よわい・ふつう・つよい）どうしを 戦わせて、勝率と 自滅（自分の 番で 自分が 落ちた）を 数える
// 使い方: node scripts/check-cpu-levels.mjs [試合数] [強さA] [強さB]
//   例: node scripts/check-cpu-levels.mjs 400 hard normal
// （対戦の 回し方は check-traits.mjs と 同じ。先攻は かわりばんこ）
import { Game } from '../src/logic/Game.js';
import { planCpuShot, planCpuCard, chooseCpuPiece, cpuSteer } from '../src/ai/cpu.js';
import { DESKS } from '../src/config/desks.js';
import { REGULAR_ERASERS } from '../src/config/erasers.js';
import { drawRandomCard } from '../src/config/cards.js';
import { GAME } from '../src/config/game.js';
import { PHYSICS } from '../src/config/physics.js';

const N = Number(process.argv[2] || 200);
const LV = [process.argv[3] || 'hard', process.argv[4] || 'normal'];
// 4つめ：強さA の 数字を ためしに 変える（JSON。例 '{"pushMargin":60}'）
const over = process.argv[5] ? JSON.parse(process.argv[5]) : {};
const cfgs = LV.map((l, k) => (k === 0 ? { ...GAME.cpu[l], ...over } : GAME.cpu[l]));
const rnd = () => REGULAR_ERASERS[Math.floor(Math.random() * REGULAR_ERASERS.length)];
const wins = [0, 0];
const selfFalls = [0, 0];
const shots = [0, 0];
const knocks = [0, 0]; // 自分の 番で 相手を 落とした
let draws = 0;
let errors = 0;

for (let m = 0; m < N; m++) {
  const desk = DESKS[m % DESKS.length];
  const ps = [0, 1].map((k) => ({ name: 'P' + k, type: 'cpu', level: LV[k], eraser: rnd(), color: '', card: drawRandomCard([], 2) }));
  try {
    const g = new Game({ desk, players: ps, firstTurn: m % 2 });
    let shooter = -1;
    g.on('fall', ({ playerIndex }) => {
      if (playerIndex === shooter && g.phase === 'moving') selfFalls[shooter]++;
      else if (shooter >= 0 && playerIndex !== shooter) knocks[shooter]++;
    });
    const run = () => {
      let ms = 0;
      while (g.phase === 'moving' || g.phase === 'settling' || g.phase === 'shrinking') {
        if (g.canSteer(shooter) && !g.turn.curve?.brush) cpuSteer(g, shooter);
        g.step(PHYSICS.timeStep);
        if ((ms += PHYSICS.timeStep) > 20000) throw new Error('stuck');
      }
    };
    let guard = 0;
    while (g.phase !== 'over' && g.turnCount < 60 && guard++ < 300) {
      shooter = g.turnIndex;
      const cfg = cfgs[shooter];
      for (let t = 0; t < 4 && g.phase === 'aim' && g.turnIndex === shooter; t++) {
        const c = planCpuCard(g, shooter, cfg);
        if (!c || !g.useCard(shooter, c).ok) break;
      }
      run();
      if (g.phase !== 'aim' || g.turnIndex !== shooter) continue;
      chooseCpuPiece(g, shooter);
      const p = planCpuShot(g, shooter, cfg);
      if (![p.dirX, p.dirY, p.strength].every(Number.isFinite)) throw new Error('NaN plan');
      shots[shooter]++;
      g.flick(shooter, p.dirX, p.dirY, p.strength, p.spin);
      run();
    }
    const w = g.result?.winner;
    if (w === 0 || w === 1) wins[w]++;
    else draws++;
  } catch (e) {
    errors++;
    if (errors <= 3) console.log('エラー', desk.id, e.message);
  }
}
const pct = (a, b) => Math.round((100 * a) / Math.max(1, b));
console.log(`${N} 試合  ${LV[0]} 対 ${LV[1]}  引き分け ${draws}  エラー ${errors}`);
for (const k of [0, 1]) {
  console.log(`  ${LV[k]}: 勝率 ${pct(wins[k], N)}%  自滅 ${selfFalls[k]}回（弾いた ${shots[k]}回の ${pct(selfFalls[k], shots[k])}%）  落とした ${pct(knocks[k], shots[k])}%`);
}
