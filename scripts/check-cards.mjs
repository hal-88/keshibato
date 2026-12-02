// カードを 1枚ずつ 主役に 持たせて CPU戦を 回し、エラー・使った 割合・勝率を しらべる
// 使い方: node scripts/check-cards.mjs [1枚あたりの試合数] [人数] [id,id]
//   主役（1人目）だけ その カード、ほかは ハズレ。消しゴムは 全員 同じ もの（毎試合 ランダム）
//   → ハズレの 勝率が 基準（2人なら 50% くらい）。それより 高いほど 強い カード
//   ※ CPU が 使うので、人が ねらう カード（カーブ・瞬間移動 など）は 低めに 出る
import { Game } from '../src/logic/Game.js';
import { planCpuShot, planCpuCard, chooseCpuPiece, cpuSteer } from '../src/ai/cpu.js';
import { DESKS } from '../src/config/desks.js';
import { ERASERS } from '../src/config/erasers.js';
import { CARDS, findCard, drawRandomCard } from '../src/config/cards.js';
import { GAME } from '../src/config/game.js';
import { PHYSICS } from '../src/config/physics.js';

const N = Number(process.argv[2] || 40);
const NP = Number(process.argv[3] || 2);
const only = process.argv[4] ? process.argv[4].split(',') : null;
const cfg = GAME.cpu.normal;
const hazure = findCard('hazure');
// 数字を 変えて ためす：SET="mini.massScale=1,pierce.ms=350" node scripts/check-cards.mjs ...（ファイルは 変えない）
for (const s of (process.env.SET || '').split(',').filter(Boolean)) {
  const [path, v] = s.split('=');
  const [id, key] = path.split('.');
  const c = findCard(id);
  c.params = { ...(c.params || {}), [key]: Number(v) };
}
// 相手の カード：OPP=random で ランダム（どろぼう などを 見る とき）。何も なければ ハズレ
const oppCard = () => (process.env.OPP === 'random' ? drawRandomCard() : hazure);
let total = 0;
const rows = [];
const bad = [];

for (const card of CARDS) {
  if (only && !only.includes(card.id)) continue;
  const r = { games: 0, wins: 0, used: 0, errors: [], selfFalls: 0, turns: 0 };
  for (let m = 0; m < N; m++) {
    const desk = DESKS[total++ % DESKS.length];
    const er = ERASERS[Math.floor(Math.random() * ERASERS.length)];
    const ps = Array.from({ length: NP }, (_, k) => ({
      name: 'P' + k, type: 'cpu', eraser: er, color: '', card: k === 0 ? card : oppCard(),
    }));
    try {
      const g = new Game({ desk, players: ps, firstTurn: m % NP });
      let shooter = -1;
      let used = false;
      g.on('card', ({ playerIndex }) => { if (playerIndex === 0) used = true; });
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
            if (g.canSteer(shooter) && !g.turn.curve?.brush) cpuSteer(g, shooter);
            g.step(PHYSICS.timeStep);
            ms += PHYSICS.timeStep;
            if (ms > 20000) throw new Error('stuck ' + g.phase);
          }
          for (const e of g.getState().erasers) {
            if (e && ![e.x, e.y, e.angle].every(Number.isFinite)) throw new Error('NaN');
          }
        };
        run();
        if (g.phase !== 'aim' || g.turnIndex !== shooter) continue;
        chooseCpuPiece(g, shooter);
        const p = planCpuShot(g, shooter, cfg);
        g.flick(shooter, p.dirX, p.dirY, p.strength, p.spin);
        ms = 0;
        run();
      }
      r.games++;
      r.turns += g.turnCount;
      if (used) r.used++;
      if (g.result?.winner === 0) r.wins++;
    } catch (e) {
      r.errors.push(desk.id + ' ' + er.id + ' ' + (e.stack || e.message).split('\n').slice(0, 2).join(' | '));
    }
  }
  const pct = (a) => Math.round((100 * a) / Math.max(1, r.games));
  rows.push({ id: card.id, name: card.name, rarity: card.rarity, win: pct(r.wins), used: pct(r.used), self: pct(r.selfFalls), turns: (r.turns / Math.max(1, r.games)).toFixed(1) });
  if (r.errors.length) bad.push({ id: card.id, n: r.errors.length, errors: [...new Set(r.errors)].slice(0, 3) });
}
console.log(`${rows.length} 枚 × ${N} 試合（${NP}人）。エラーが 出た カード ${bad.length} 枚`);
for (const b of bad) console.log(JSON.stringify(b));
rows.sort((a, b) => b.win - a.win);
for (const x of rows) console.log(`${String(x.win).padStart(3)}%  使用${String(x.used).padStart(3)}%  自滅${String(x.self).padStart(3)}%  ${x.turns}ターン  ${x.id}（${x.name}・${x.rarity}）`);
