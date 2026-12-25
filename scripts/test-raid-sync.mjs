// レイド：番の おわりの 状態を 送って（Firebase は null と 空の 配列を 消す）、ほかの 端末で 同じに なるか
// 使い方: node scripts/test-raid-sync.mjs [試合数] [ボスの id（raid-boss・raid-neri）]
//   1つ目の Game で 遊び、番ごとに 2つ目の Game に 入れて、もう一度 書き出した ものと くらべる。
//   番ごとに 役を 入れかえる（番の 人の 端末が 計算する のと 同じ）ので、入れた 状態から ちゃんと 続きが できるかも わかる
import { Game } from '../src/logic/Game.js';
import { planCpuShot, planCpuCard, cpuSteer } from '../src/ai/cpu.js';
import { findDesk } from '../src/config/desks.js';
import { ERASERS } from '../src/config/erasers.js';
import { drawRandomCard } from '../src/config/cards.js';
import { GAME } from '../src/config/game.js';
import { PHYSICS } from '../src/config/physics.js';
import { RAID, BOSSES, findBoss, withBoss } from '../src/config/raid.js';

const N = Number(process.argv[2] || 40);
const BOSS = findBoss(process.argv[3]) || BOSSES[0];
/** Firebase と 同じ：null・undefined・空の 配列や もの は 消える */
const wire = (v) => {
  if (Array.isArray(v)) { const a = v.map(wire); return a.some((x) => x !== undefined) ? a : undefined; }
  if (v && typeof v === 'object') { const o = {}; for (const k in v) { const x = wire(v[k]); if (x !== undefined) o[k] = x; } return Object.keys(o).length ? o : undefined; }
  return v === null || v === undefined || (typeof v === 'number' && !Number.isFinite(v)) ? undefined : v;
};
const near = (a, b, path, out) => {
  if (typeof a === 'number' && typeof b === 'number') { if (Math.abs(a - b) > 1e-6) out.push(`${path}: ${a} → ${b}`); return; }
  if (a && b && typeof a === 'object' && typeof b === 'object') { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) near(a[k], b[k], path + '.' + k, out); return; }
  if ((a ?? false) !== (b ?? false) && !(a === undefined && !b) && !(b === undefined && !a)) out.push(`${path}: ${JSON.stringify(a)} → ${JSON.stringify(b)}`);
};

let turns = 0, bad = 0, wins = 0, over = 0;
const seen = new Map();
for (let m = 0; m < N; m++) {
  const n = 2 + (m % 3);
  const team = () => Array.from({ length: n }, (_, k) => ({ name: 'P' + k, type: 'cpu', color: '', eraser: ERASERS[(m * 7 + k * 13) % ERASERS.length], card: null }));
  const make = () => new Game({ desk: findDesk(RAID.deskId), players: withBoss(team(), BOSS.id), raid: true });
  let a = make(), b = make();
  a.players.forEach((p, i) => { if (!a.raid.isBoss(i)) p.card = { def: drawRandomCard(RAID.bannedCards, n + 1), used: false }; });
  b.importState(wire(a.exportState()));
  for (let guard = 0; a.phase !== 'over' && guard < 300; guard++) {
    const me = a.turnIndex;
    // 引きつぎ：見ている 端末が 番を とちゅうまで 動かしてから、番の はじめに もどす（このあと 番の 終わりの 状態を 入れて くらべる）
    const begin = JSON.stringify(wire(b.exportState()));
    if (b.raid.isBoss(me)) b.bossAct(); else { const s = planCpuShot(b, me, GAME.cpu.normal); b.flick(me, s.dirX, s.dirY, s.strength, s.spin); }
    for (let k = 0, stop = (guard * 37) % 180; k < stop && b.phase !== 'aim' && b.phase !== 'over' && b.turnIndex === me; k++) b.step(PHYSICS.timeStep);
    b.importState(JSON.parse(begin));
    const back = [];
    near(JSON.parse(begin), wire(b.exportState()), 'もどす', back);
    near(wire(b.raid.view()).hp, JSON.parse(begin).raid?.hp ?? wire(b.raid.view()).hp, 'もどす.hp', back);
    if (back.length) { bad++; for (const o of back) { const k = o.replace(/\.\d+/g, '.n').replace(/: .*/, ''); if (!seen.has(k)) seen.set(k, o); } }
    const run = () => { let ms = 0; while (['moving', 'settling', 'shrinking'].includes(a.phase)) { if (!a.raid.isBoss(me) && a.canSteer(me) && !a.turn.curve?.brush) cpuSteer(a, me); a.step(PHYSICS.timeStep); ms += PHYSICS.timeStep; if (ms > 25000) throw new Error('stuck'); } };
    if (a.raid.isBoss(me)) { a.bossAct(); run(); } else {
      const c = planCpuCard?.(a, me, GAME.cpu.normal);
      if (c && a.canUseCard(me)) { try { a.useCard(me, c); run(); } catch { /* カードの 使い方は ここでは 見ない */ } }
      for (let k = 0; k < 3 && a.turnIndex === me && a.phase === 'aim'; k++) { const s = planCpuShot(a, me, GAME.cpu.normal); a.flick(me, s.dirX, s.dirY, s.strength, s.spin); run(); }
    }
    if (a.turnIndex === me && a.phase === 'aim') break; // ねらいを えらぶ カードなど：ここでは 追わない
    turns++;
    const sent = wire(a.exportState());
    b.importState(JSON.parse(JSON.stringify(sent)));
    const out = [];
    near(sent, wire(b.exportState()), '', out);
    near(wire(a.raid.view()), wire(b.raid.view()), 'view', out);
    const ab = a.raid.bossPiece.body, bb = b.raid.bossPiece.body;
    if (a.raid.bossPiece.alive) { near(ab.mass, bb.mass, 'boss.mass', out); near(ab.area, bb.area, 'boss.area', out); }
    if (out.length) { bad++; for (const o of out) { const k = o.replace(/\.\d+/g, '.n').replace(/: .*/, ''); if (!seen.has(k)) seen.set(k, o); } }
    [a, b] = [b, a]; // 次の 番は 相手の 端末が 計算する
  }
  if (a.phase === 'over') { over++; if (a.result.raid.win) wins++; }
}
for (const [, o] of seen) console.log('  ちがう', o.slice(0, 160));
console.log(`${bad ? 'NG' : 'ok'}：${BOSS.eraser.name}・${N}試合・${turns}番・ちがった番 ${bad}・決着 ${over}（勝ち ${wins}）`);
process.exit(bad ? 1 : 0);
