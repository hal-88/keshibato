// カーリングを CPU どうしで 何試合も 回して、点の 出方と 流れを たしかめる: node scripts/sim-curling.mjs [試合数]
// カード 1枚ずつの 強さ（1人目だけ 毎エンド その カード・2人目は カードなし）: node scripts/sim-curling.mjs [試合数] cards
import { Game } from '../src/logic/Game.js';
import { CURLING } from '../src/config/curling.js';
import { REGULAR_ERASERS } from '../src/config/erasers.js';
import { PHYSICS } from '../src/config/physics.js';
import { findCard } from '../src/config/cards.js';
import { planCurlingShot, planCurlingTurn, cpuSteerTo } from '../src/ai/cpu.js';

// 数字を ためす：CURL_SET='{"cardParams":{"magnet":{"accel":0.2}}}' node scripts/sim-curling.mjs 400 cards magnet
if (process.env.CURL_SET) {
  const merge = (to, from) => {
    for (const [k, v] of Object.entries(from)) {
      if (v && typeof v === 'object' && !Array.isArray(v)) merge((to[k] ||= {}), v);
      else to[k] = v;
    }
  };
  merge(CURLING, JSON.parse(process.env.CURL_SET));
}

const pick = () => REGULAR_ERASERS[Math.floor(Math.random() * REGULAR_ERASERS.length)];

/**
 * 1試合。levels は 人ごとの 強さ
 * cards … false で カードなし（前の きまり）
 * force … { 人の 番号: カードの id か null } その人は 毎エンド その カード（null は カードなし）
 */
export function playCurling(levels, erasers = levels.map(pick), { cards = true, force = null } = {}) {
  const players = levels.map((level, i) => ({ name: `P${i + 1}`, type: 'cpu', level, eraser: erasers[i] }));
  const g = new Game({ desk: CURLING.desk, players, curling: true, firstTurn: Math.floor(Math.random() * players.length) });
  const log = { shots: 0, falls: 0, outs: 0, shotPts: levels.map(() => 0), shotN: levels.map(() => 0), ends: 0, order: [], used: {}, dealt: {} };
  // 配られた カードを、ためす 形に 入れかえる（エンドの はじめごと）
  const fixCards = () =>
    g.players.forEach((p, i) => {
      if (!cards) p.card = null;
      else if (force && i in force) p.card = force[i] ? { def: findCard(force[i]), used: false } : null;
      if (p.card) log.dealt[p.card.def.id] = (log.dealt[p.card.def.id] || 0) + 1;
    });
  fixCards();
  g.on('curlFall', () => log.falls++);
  g.on('curlOut', () => log.outs++);
  g.on('curlShot', ({ playerIndex, points }) => {
    log.shotPts[playerIndex] += points;
    log.shotN[playerIndex]++;
  });
  g.on('endOver', () => log.ends++);
  let guard = 0;
  while (g.phase !== 'over' && guard++ < 400) {
    if (g.phase === 'endBreak') {
      g.nextEnd();
      fixCards();
      continue;
    }
    if (g.phase !== 'aim') throw new Error(`phase ${g.phase}`);
    const i = g.turnIndex;
    log.order.push(i);
    const turn = cards ? planCurlingTurn(g, i, players[i].level) : { card: false, shot: planCurlingShot(g, i, players[i].level) };
    const p = turn.shot;
    if (turn.card) {
      const id = g.players[i].card.def.id;
      const r = g.useCard(i, {});
      if (!r.ok) throw new Error(`card refused: ${id} ${r.reason}`);
      if (g.canUseCard(i)) throw new Error(`card still usable: ${id}`);
      if (g.phase !== 'aim') throw new Error(`card moved the desk: ${id} ${g.phase}`);
      log.used[id] = (log.used[id] || 0) + 1;
    }
    if (!g.flick(i, p.dirX, p.dirY, p.strength, p.spin)) throw new Error('flick refused');
    log.shots++;
    let ms = 0;
    while (g.phase === 'moving' && ms < 40000) {
      if (g.canSteer(i)) cpuSteerTo(g, i, p.tx, p.ty, !p.takeout); // カーブの カード（画面では battle.js が 毎コマ 呼ぶ）
      g.step(PHYSICS.timeStep);
      ms += PHYSICS.timeStep;
    }
    if (g.phase === 'moving') throw new Error('never stopped');
  }
  if (g.phase !== 'over') throw new Error('did not finish');
  return { g, log, result: g.result };
}

if (process.argv[1]?.endsWith('sim-curling.mjs')) {
  const N = Number(process.argv[2]) || 200;
  const run = (levels, opts = {}, label = levels.join(' / ')) => {
    const wins = levels.map(() => 0);
    const total = levels.map(() => 0);
    let draws = 0;
    let falls = 0;
    let outs = 0;
    let shots = 0;
    const perShot = levels.map(() => 0);
    const shotN = levels.map(() => 0);
    for (let k = 0; k < N; k++) {
      const { log, result } = playCurling(levels, undefined, opts);
      if (result.winner == null) draws++;
      else wins[result.winner]++;
      result.curling.totals.forEach((t, i) => (total[i] += t));
      falls += log.falls;
      outs += log.outs;
      shots += log.shots;
      log.shotPts.forEach((p, i) => (perShot[i] += p));
      log.shotN.forEach((n, i) => (shotN[i] += n));
    }
    console.log(
      label.padEnd(30),
      '勝ち', wins.map((w) => `${Math.round((w / N) * 100)}%`).join(' '),
      ' 引き分け', `${Math.round((draws / N) * 100)}%`,
      ' 平均の 点', total.map((t) => (t / N).toFixed(1)).join(' '),
      ' 止まった ときの 点/1こ', perShot.map((p, i) => (p / shotN[i]).toFixed(2)).join(' '),
      ` 落ちた ${((falls / shots) * 100).toFixed(0)}% 線の 手前 ${((outs / shots) * 100).toFixed(0)}%`,
    );
  };
  if (process.argv[3] === 'cards') {
    // カード 1枚ずつ：1人目だけ 毎エンド その カード・2人目は カードなし（50% より どれだけ 上か）
    for (const level of ['normal', 'hard']) {
      run([level, level], { cards: false }, `${level}：カードなし`);
      for (const id of process.argv[4] ? process.argv[4].split(',') : CURLING.cards) run([level, level], { force: { 0: id, 1: null } }, `${level}：${findCard(id).name}`);
    }
    process.exit(0);
  }
  run(['normal', 'normal'], { cards: false }, 'normal / normal（カードなし）');
  run(['normal', 'normal']);
  run(['easy', 'normal']);
  run(['normal', 'hard']);
  run(['easy', 'hard']);
  run(['easy', 'easy']);
  run(['hard', 'hard']);
  run(['normal', 'normal', 'normal']);
  run(['easy', 'normal', 'hard', 'normal']);
}
