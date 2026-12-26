// レイド（みんな 対 ボス）を 画面なしで CPU だけで 遊ばせて、勝率・周の数・こわれないかを 調べる
// 使い方: node scripts/sim-raid.mjs [試合数] [人数 1〜4 か all] [強さ easy/normal/hard] [消しゴムid か all] [カードid]
//   ボスを えらぶ：BOSS=raid-neri node scripts/sim-raid.mjs …（なければ ケシキング）
//   数字を かえて ためす：RAID='{"hp":{"1":30}}' node scripts/sim-raid.mjs …（ボスの 数字は その ボスに 入る）
//   消しゴムid を all に すると 全部の 消しゴムを 順番に 1人目で 使う
//   人の つもりで 測る：HUMAN=1（しんちょう）か HUMAN=2（せめる） node scripts/sim-raid.mjs …（下の humanShot）
//   体力を 何倍かに して ためす：HPX=2.5
import { Game } from '../src/logic/Game.js';
import { planCpuShot, planCpuCard, chooseCpuPiece, cpuSteer } from '../src/ai/cpu.js';
import { findDesk } from '../src/config/desks.js';
import { ERASERS, findEraser } from '../src/config/erasers.js';
import { drawRandomCard, findCard } from '../src/config/cards.js';
import { GAME } from '../src/config/game.js';
import { PHYSICS } from '../src/config/physics.js';
import { RAID, BOSSES, findBoss, withBoss } from '../src/config/raid.js';

const patch = (o, p) => { for (const k in p) if (p[k] && typeof p[k] === 'object' && !Array.isArray(p[k]) && o[k]) patch(o[k], p[k]); else o[k] = p[k]; };
const boss = findBoss(process.env.BOSS || BOSSES[0].id);
if (process.env.RAID) for (const [k, v] of Object.entries(JSON.parse(process.env.RAID))) patch(k in RAID ? RAID : boss, { [k]: v });

const N = Number(process.argv[2] || 200);
const counts = !process.argv[3] || process.argv[3] === 'all' ? [1, 2, 3, 4] : [Number(process.argv[3])];
const cfg = GAME.cpu[process.argv[4] || 'normal'];
const eid = process.argv[5];
const cid = process.argv[6];
const POOL = ERASERS.filter((e) => !e.raid); // ボスの かけらは まだ 持って いない 人の つもり
const random = () => POOL[Math.floor(Math.random() * POOL.length)];
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

// 人の つもり：CPU は ボスに 2割ほど しか 当てない ので、人の 手ごたえに 近い 数字を 見る ため
//   HUMAN=1 しんちょう … あぶない 場所に いる ときは にげる。そうで なければ ボスへ まっすぐ 強く
//   HUMAN=2 せめる     … とどく ときは いつも ボスへ まっすぐ 強く。とどかない ときだけ にげる・近づく
// けずりきったら CPU（つよい）の ねらい方で 落としに いく。本当の 人は この 2つの あいだ
const HUMAN = Number(process.env.HUMAN || 0);
function humanShot(g, me) {
  const my = g.getState().erasers[me];
  const ph = g.getEraserPhysics(me);
  const dodge = () => planCpuShot(g, me, { ...GAME.cpu.hard, dodge: 0.9 });
  if (g.raid.hp <= 0) return dodge();
  const b = g.raid.bossPiece.body.position;
  const gap = Math.hypot(b.x - my.x, b.y - my.y) - g.pieceExtent(g.raid.bossPiece) - ph.extent;
  const danger = g.raid.inDanger(my.x, my.y, ph.extent);
  if (danger && (HUMAN === 1 || gap > 200)) return dodge();
  const a = Math.atan2(b.y - my.y, b.x - my.x) + ((Math.random() - 0.5) * 6 * Math.PI) / 180;
  return { dirX: Math.cos(a), dirY: Math.sin(a), strength: 0.85 + Math.random() * 0.15, spin: 0 };
}

// 体力を まとめて 何倍かに して ためす：HPX=2.5
if (process.env.HPX) for (const k in boss.hp) boss.hp[k] = Math.round(boss.hp[k] * Number(process.env.HPX));

for (const n of counts) {
  const S = { win: 0, laps: [], winLaps: [], left: [], acts: {}, caught: {}, falls: 0, self: 0, err: 0, unfinished: 0, shrinks: 0, bossByOwn: 0, own: {}, brokenLeft: 0, ms: [], shots: 0, hits: 0, dmg: 0, broke: [], after: [] };
  for (let m = 0; m < N; m++) {
    const team = Array.from({ length: n }, (_, k) => ({
      name: 'P' + k, type: 'cpu', color: '',
      eraser: k === 0 && eid ? (eid === 'all' ? ERASERS[m % ERASERS.length] : findEraser(eid)) : random(),
      card: k === 0 && cid ? findCard(cid) : drawRandomCard(RAID.bannedCards, n + 1),
    }));
    const g = new Game({ desk: findDesk(RAID.deskId), players: withBoss(team, boss.id), raid: true });
    let act = null;
    g.on('bossAct', ({ type }) => { act = type; S.acts[type] = (S.acts[type] || 0) + 1; });
    g.on('fall', ({ playerIndex }) => {
      if (playerIndex === g.raid.boss) { if (g.turnIndex === g.raid.boss) { S.bossByOwn++; const k = g.phase + '/' + act + (g.raid.hp === 0 ? '/0' : ''); S.own[k] = (S.own[k] || 0) + 1; } return; }
      S.falls++;
      if (g.turnIndex === g.raid.boss) S.caught[act] = (S.caught[act] || 0) + 1;
      else if (g.turnIndex === playerIndex) S.self++;
    });
    g.on('shrink', () => S.shrinks++);
    let hitNow = false;
    let brokeAt = 0;
    g.on('wear', ({ amount, broken }) => { S.dmg += amount; if (!hitNow) S.hits++; hitNow = true; if (broken) { brokeAt = g.raid.lap; S.broke.push(brokeAt); } });
    try {
      for (let guard = 0; g.phase !== 'over' && guard < 400 && g.raid.lap < 40; guard++) {
        const me = g.turnIndex;
        let ms = 0;
        const run = () => {
          while (['moving', 'settling', 'shrinking'].includes(g.phase)) {
            if (!g.raid.isBoss(me) && g.canSteer(me) && !g.turn.curve?.brush) cpuSteer(g, me);
            g.step(PHYSICS.timeStep);
            ms += PHYSICS.timeStep;
            if (ms > 20000) throw new Error('stuck ' + g.phase);
          }
          for (const e of g.erasers) if (!Number.isFinite(e.body.position.x + e.body.velocity.x + e.body.angle)) throw new Error('NaN ' + e.def.id);
        };
        if (g.raid.isBoss(me)) {
          if (!g.bossAct()) throw new Error('bossAct failed ' + g.phase);
          run();
          S.ms.push(ms);
          continue;
        }
        const c = planCpuCard(g, me, cfg);
        if (c) {
          const r = g.useCard(me, c);
          if (!r.ok) throw new Error('card ' + g.players[me].card?.def.id + ' ' + r.reason);
        }
        run();
        if (g.phase !== 'aim' || g.turnIndex !== me) continue;
        chooseCpuPiece(g, me);
        const p = HUMAN ? humanShot(g, me) : planCpuShot(g, me, cfg);
        S.shots++;
        hitNow = false;
        g.flick(me, p.dirX, p.dirY, p.strength, p.spin);
        ms = 0;
        run();
      }
    } catch (err) {
      S.err++;
      if (S.err <= 5) console.log('ERROR', team.map((p) => p.eraser.id + '/' + p.card?.id).join(' '), err.message, err.stack?.split('\n')[1]);
    }
    if (g.phase !== 'over') S.unfinished++;
    S.laps.push(g.raid.lap);
    if (g.result?.raid.win) { S.win++; S.winLaps.push(g.raid.lap); if (g.raid.hp === 0) { S.brokenLeft++; S.after.push(g.raid.lap - brokeAt); } } else S.left.push(Math.round((100 * g.raid.hp) / g.raid.max));
  }
  const dist = [...S.winLaps].sort((a, b) => a - b);
  const q = (p) => dist[Math.floor(dist.length * p)] ?? '-';
  console.log(`${n}人 勝率 ${Math.round((100 * S.win) / N)}%  周 平均${avg(S.laps).toFixed(1)}（勝ちの 10%/50%/90%：${q(0.1)}/${q(0.5)}/${q(0.9)}） けずりきって 勝ち ${S.brokenLeft}/${S.win} ボスの 自滅 ${S.bossByOwn}`
    + `\n   落ちた 1試合 ${(S.falls / N).toFixed(1)}回（自滅 ${(S.self / N).toFixed(1)}・技で ${JSON.stringify(S.caught)}） 技 ${JSON.stringify(S.acts)} 負けの 残り体力 ${avg(S.left).toFixed(0)}% ボスの番 ${avg(S.ms).toFixed(0)}ms エラー ${S.err} 決着なし ${S.unfinished}`
    + `\n   弾いた うち 当たり ${Math.round((100 * S.hits) / S.shots)}%・当たり 1回の けずり ${(S.dmg / Math.max(1, S.hits)).toFixed(1)}・けずりきった 周 ${avg(S.broke).toFixed(1)}・そこから 落とすまで ${avg(S.after).toFixed(1)}周・ボスが 自分の 番に 落ちた ${JSON.stringify(S.own)}・机けずれ ${(S.shrinks / N).toFixed(1)}回`);
}
