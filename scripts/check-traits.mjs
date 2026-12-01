// 消しゴムを 1こずつ 主役にして CPU戦を 回し、エラー・止まらない動き・おかしな 数（NaN）・勝率を しらべる
// 使い方: node scripts/check-traits.mjs [1こあたりの試合数] [人数]
// （対戦の 回し方は sim.mjs と 同じ）
import { Game } from '../src/logic/Game.js';
import { planCpuShot, planCpuCard, pickTarget, chooseCpuPiece } from '../src/ai/cpu.js';
import { DESKS } from '../src/config/desks.js';
import { ERASERS } from '../src/config/erasers.js';
import { drawRandomCard } from '../src/config/cards.js';
import { GAME } from '../src/config/game.js';
import { PHYSICS } from '../src/config/physics.js';

const N = Number(process.argv[2] || 6);
const NP = Number(process.argv[3] || 2);
const cfg = GAME.cpu.normal;
const rnd = () => ERASERS[Math.floor(Math.random() * ERASERS.length)];
let total = 0;
const bad = [];
const rates = [];

const only = process.argv[4] ? process.argv[4].split(',') : null; // 3つめ：調べる 消しゴムの id（カンマ区切り）
for (const hero of ERASERS) {
  if (only && !only.includes(hero.id)) continue;
  const r = { games: 0, wins: 0, errors: [], slow: 0, nan: 0, maxMs: 0, selfFalls: 0 };
  for (let m = 0; m < N; m++) {
    const desk = DESKS[total++ % DESKS.length];
    const ps = Array.from({ length: NP }, (_, k) => ({
      name: 'P' + k, type: 'cpu', eraser: k === 0 ? hero : rnd(), color: '', card: drawRandomCard(),
    }));
    try {
      const g = new Game({ desk, players: ps, firstTurn: m % NP });
      let shooter = -1;
      g.on('fall', ({ playerIndex }) => { if (playerIndex === 0 && shooter === 0 && g.phase === 'moving') r.selfFalls++; });
      let guard = 0;
      while (g.phase !== 'over' && g.turnCount < 60 && guard++ < 300) {
        shooter = g.turnIndex;
        for (let t = 0; t < 4 && g.phase === 'aim'; t++) {
          const c = planCpuCard(g, shooter, cfg);
          if (!c) break;
          const id = g.players[shooter].card.def.id;
          const res = g.useCard(shooter, c);
          if (!res.ok) throw new Error('card failed ' + id + ' ' + res.reason);
        }
        let ms = 0;
        const run = () => {
          while (g.phase === 'moving' || g.phase === 'settling' || g.phase === 'shrinking') {
            if (g.canSteer(shooter) && !g.turn.curve?.brush) {
              const t = pickTarget(g, shooter);
              if (t) {
                const me = g.getState().erasers[shooter];
                g.steer(shooter, t.t.x - me.x, t.t.y - me.y);
              }
            }
            g.step(PHYSICS.timeStep);
            ms += PHYSICS.timeStep;
            if (ms > 20000) throw new Error('stuck ' + g.phase);
          }
          for (const e of g.getState().erasers) {
            if (e && ![e.x, e.y, e.angle].every(Number.isFinite)) { r.nan++; throw new Error('NaN'); }
          }
        };
        run();
        if (g.phase !== 'aim' || g.turnIndex !== shooter) continue;
        chooseCpuPiece(g, shooter);
        const p = planCpuShot(g, shooter, cfg);
        g.flick(shooter, p.dirX, p.dirY, p.strength, p.spin);
        ms = 0;
        run();
        if (ms > r.maxMs) r.maxMs = Math.round(ms);
        if (ms > PHYSICS.maxTurnMs) r.slow++;
      }
      r.games++;
      if (g.result?.winner === 0) r.wins++;
    } catch (e) {
      r.errors.push(desk.id + ' ' + (e.stack || e.message).split('\n').slice(0, 2).join(' | '));
    }
  }
  const rate = Math.round((100 * r.wins) / Math.max(1, r.games));
  rates.push([hero.name, hero.trait?.id || '-', rate, r.selfFalls, r.maxMs]);
  if (r.errors.length || r.slow || r.nan) bad.push({ id: hero.id, name: hero.name, trait: hero.trait?.id, slow: r.slow, nan: r.nan, maxMs: r.maxMs, errors: [...new Set(r.errors)].slice(0, 3) });
}
console.log(`${ERASERS.length} こ × ${N} 試合（${NP}人）= ${total} 試合（${rates.length} こ）。エラーなどが 出た 消しゴム ${bad.length} こ`);
for (const b of bad) console.log(JSON.stringify(b));
rates.sort((a, b) => b[2] - a[2]);
const line = (x) => `${x[0]}(${x[1]}) ${x[2]}% 自滅${x[3]} 最長${x[4]}ms`;
console.log('勝率 高い 12こ:\n  ' + rates.slice(0, 12).map(line).join('\n  '));
console.log('勝率 低い 12こ:\n  ' + rates.slice(-12).map(line).join('\n  '));
