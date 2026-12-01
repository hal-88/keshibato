// とくせいと カードが 重なったときに おかしく ならないか、画面なしで ためす（確認用）
// 使い方: node scripts/test-overlap.mjs
import { Game } from '../src/logic/Game.js';
import { findDesk } from '../src/config/desks.js';
import { findEraser, ERASERS } from '../src/config/erasers.js';
import { findCard } from '../src/config/cards.js';
import { PHYSICS } from '../src/config/physics.js';
import Matter from 'matter-js';

const { Body } = Matter;
let ok = 0;
let ng = 0;
const check = (name, cond, note = '') => {
  if (cond) ok++;
  else ng++;
  console.log(`${cond ? 'ok' : 'NG'}  ${name}${note ? '  … ' + note : ''}`);
};
const card = (id) => findCard(id);
const make = (a, b, cards = [], desk = 'study', firstTurn = 0) => {
  const players = [a, b].map((id, i) => ({ name: 'P' + i, type: 'cpu', eraser: findEraser(id), color: '', card: cards[i] ? card(cards[i]) : null }));
  return new Game({ desk: findDesk(desk), players, firstTurn });
};
const run = (g) => {
  let ms = 0;
  while (g.phase === 'moving' || g.phase === 'settling' || g.phase === 'shrinking') {
    g.step(PHYSICS.timeStep);
    ms += PHYSICS.timeStep;
    if (ms > 20000) break;
  }
};
// はなれた所に おいて、当たらない 向きに そっと 弾く（番を 進めるだけ）
const far = (g) => {
  Body.setPosition(g.erasers[0].body, { x: -200, y: -60 });
  Body.setPosition(g.erasers[1].body, { x: 200, y: 60 });
};
const pass = (g) => {
  const i = g.turnIndex;
  far(g);
  g.flick(i, 0, i === 0 ? 1 : -1, 0.12);
  run(g);
};
const f2 = (n) => n.toFixed(2);

// ── ユキダマン × ビッグ：2ターン 大きいまま、切れたら 雪の 大きさに もどる
{
  const g = make('yukidaman', 'white-standard', ['big']);
  const e = g.erasers[0];
  far(g);
  const r = g.useCard(0, {});
  check('ユキダマン＋ビッグ 使える', r.ok, r.reason || '');
  check('ユキダマン＋ビッグ すぐ 大きい', e.size > 1.9, `size ${f2(e.size)}`);
  pass(g); // 自分（1回目）
  check('ユキダマン＋ビッグ 弾いたあとも 大きい', e.size > 1.9, `size ${f2(e.size)} snow ${f2(e.snow)}`);
  pass(g); // 相手
  check('ユキダマン＋ビッグ 2回目の 番も 大きい', g.turnIndex === 0 && e.size > 1.8, `size ${f2(e.size)} snow ${f2(e.snow)} のこり ${e.sizeLeft}`);
  pass(g); // 自分（2回目）
  pass(g); // 相手
  check('ユキダマン＋ビッグ 切れたら 雪の 大きさ', Math.abs(e.size - e.snow) < 0.02, `size ${f2(e.size)} snow ${f2(e.snow)}`);
}
// ── ユキダマン × 縮めビーム：相手の 番 2回分 小さいまま
{
  const g = make('white-standard', 'yukidaman', ['shrinkbeam']);
  const e = g.erasers[1];
  far(g);
  const r = g.useCard(0, { target: 1 });
  check('縮めビーム→ユキダマン 使える', r.ok, r.reason || '');
  check('縮めビーム→ユキダマン 小さい', e.size < 0.7, `size ${f2(e.size)}`);
  pass(g); // 0
  check('縮めビーム→ユキダマン 自分の番でも 小さい', g.turnIndex === 1 && e.size < 0.7, `size ${f2(e.size)} snow ${f2(e.snow)}`);
  pass(g); // 1
  check('縮めビーム→ユキダマン 弾いたあとも 小さい', e.size < 0.75, `size ${f2(e.size)} snow ${f2(e.snow)}`);
  pass(g); // 0
  pass(g); // 1（ここで 切れる）
  pass(g); // 0
  check('縮めビーム→ユキダマン 切れたら 雪の 大きさ', Math.abs(e.size - e.snow) < 0.02, `size ${f2(e.size)} snow ${f2(e.snow)}`);
}
// ── マトリョ × ビッグ：人形が 小さくなった あとに ビッグ → 切れても 元の 大きさ（1.0）に もどらない
{
  const g = make('matoryo', 'white-standard', ['big']);
  const e = g.erasers[0];
  const t = e.def.trait;
  e.dolls = 1;
  g._setSize(e, { sizeScale: t.shrink ?? 0.8, massScale: t.lighter ?? 0.72 });
  const small = e.size;
  const smallMass = e.body.mass;
  far(g);
  const r = g.useCard(0, {});
  check('マトリョ＋ビッグ 使える', r.ok, r.reason || '');
  check('マトリョ＋ビッグ 大きい', e.size > small * 1.9, `size ${f2(e.size)}`);
  pass(g); pass(g); pass(g); pass(g); pass(g);
  check('マトリョ＋ビッグ 切れたら 人形の 大きさ', Math.abs(e.size - small) < 0.02, `size ${f2(e.size)}（人形は ${f2(small)}）`);
  check('マトリョ＋ビッグ 切れたら 人形の 重さ', Math.abs(e.body.mass - smallMass) < 0.01 * smallMass, `${e.body.mass.toFixed(3)} / ${smallMass.toFixed(3)}`);
}
// ── オンライン：カードの 大きさが 写しても 同じ
{
  const g = make('yukidaman', 'white-standard', ['big']);
  far(g);
  g.erasers[0].snow = 1.2;
  g._applySnow(g.erasers[0]);
  g.useCard(0, {});
  const g2 = make('yukidaman', 'white-standard');
  g2.importState(JSON.parse(JSON.stringify(g.exportState())));
  const a = g.erasers[0];
  const b = g2.erasers[0];
  check('オンライン：大きさ・重さが 同じ', Math.abs(a.size - b.size) < 1e-6 && Math.abs(a.body.mass - b.body.mass) < 1e-6 && b.sizeLeft === a.sizeLeft, `${f2(a.size)} / ${f2(b.size)}`);
  // 写した 先でも 切れたら 雪の 大きさに もどる
  const turn = (x) => { const i = x.turnIndex; Body.setPosition(x.erasers[0].body, { x: -200, y: -60 }); Body.setPosition(x.erasers[1].body, { x: 200, y: 60 }); x.flick(i, 0, i === 0 ? 1 : -1, 0.12); run(x); };
  for (let k = 0; k < 4; k++) turn(g2);
  check('オンライン：写した 先でも 切れたら 雪の 大きさ', Math.abs(b.size - b.snow) < 0.02, `size ${f2(b.size)} snow ${f2(b.snow)}`);
}

// ── パカッター × もういっかい：分かれても、かけらに 交代しても、もういっかい が のこる
{
  const g = make('pakatter', 'white-standard', ['extralife']);
  far(g);
  const r = g.useCard(0, {});
  check('パカッター＋もういっかい 使える', r.ok && g.erasers[0].extraLife, r.reason || '');
  pass(g); // 0
  // 相手の 番の あいだに、ふちの 近くへ（次の 自分の番で 分かれる）
  const i = g.turnIndex;
  Body.setPosition(g.erasers[0].body, { x: -280, y: 0 });
  Body.setPosition(g.erasers[1].body, { x: 200, y: 60 });
  g.flick(i, 0, -1, 0.12);
  run(g);
  check('パカッター 分かれた', g.extras.length === 1 && g.turnIndex === 0, `かけら ${g.extras.length}`);
  check('パカッター 分かれても もういっかい あり', g.erasers[0].extraLife === true);
  // メインを 机の外へ → かけらに 交代
  const main = g.erasers[0];
  g.flick(0, 1, 0, 0.05);
  Body.setPosition(main.body, { x: -400, y: 0 });
  run(g);
  check('パカッター かけらに 交代', g.erasers[0] !== main && g.erasers[0].alive && g.extras.length === 0);
  check('パカッター 交代しても もういっかい あり', g.erasers[0].extraLife === true);
  // のこった 1つも 落ちる → もういっかい で もどる
  const fx = [];
  g.on('cardFx', (t) => fx.push(t.type));
  const last = g.erasers[0];
  g.flick(g.turnIndex, 0, 1, 0.05);
  Body.setPosition(last.body, { x: -400, y: 0 });
  run(g);
  check('パカッター さいごは もういっかい で 復活', last.alive && fx.includes('revive') && g.phase !== 'over', JSON.stringify(fx));
}
// ── マトリョ × ふみとどまり：ふみとどまり が きいている あいだは 人形を 使わない
{
  const g = make('matoryo', 'white-standard', ['hold']);
  far(g);
  const r = g.useCard(0, {});
  check('マトリョ＋ふみとどまり 使える', r.ok, r.reason || '');
  pass(g); // 0
  const e = g.erasers[0];
  const ev = [];
  g.on('hold', () => ev.push('hold'));
  g.on('trait', (t) => ev.push(t.type));
  g.flick(1, 0, -1, 0.3);
  Body.setPosition(e.body, { x: -330, y: 0 }); // ふちの 外へ 押し出された ことに する
  run(g);
  check('マトリョ＋ふみとどまり 人形は へらない', e.alive && e.dolls === 0 && ev.includes('hold') && !ev.includes('doll'), `dolls ${e.dolls} ${JSON.stringify(ev)}`);
  check('マトリョ＋ふみとどまり お休みに ならない', !g.players[0].skipNext && g.turnIndex === 0);
}
// ── ケリハネ × ふみとどまり：けり上げ（1試合に1回）を 使わない
{
  const kick = ERASERS.find((x) => x.trait?.id === 'kickback');
  const g = make(kick.id, 'white-standard', ['hold']);
  far(g);
  g.useCard(0, {});
  pass(g);
  const e = g.erasers[0];
  g.flick(1, 0, -1, 0.3);
  Body.setPosition(e.body, { x: -330, y: 0 });
  run(g);
  check('ケリハネ＋ふみとどまり けり上げを とっておく', e.alive && !e.kickUsed, `kickUsed ${e.kickUsed}`);
}
// ── パカッター × ビッグ：大きくした あとで もう1つの かけらに 切りかえても、2ターンで 元に もどる
for (const id of ['big', 'invisible', 'hold']) {
  const g = make('pakatter', 'white-standard', [id]);
  far(g);
  pass(g); // 0
  const i = g.turnIndex;
  Body.setPosition(g.erasers[0].body, { x: -280, y: 0 });
  Body.setPosition(g.erasers[1].body, { x: 200, y: 60 });
  g.flick(i, 0, -1, 0.12);
  run(g);
  if (g.extras.length !== 1) { check(`パカッター(${id}) 分かれた`, false); continue; }
  const a = g.erasers[0]; // カードを 使う 駒
  const b = g.extras[0];
  const place = () => {
    Body.setPosition(a.body, { x: -200, y: -150 });
    Body.setPosition(b.body, { x: -60, y: 120 });
    Body.setPosition(g.erasers[1].body, { x: 220, y: 0 });
  };
  place();
  const r = g.useCard(0, {});
  check(`パカッター＋${id} 使える`, r.ok, r.reason || '');
  g.selectPiece(0, b); // もう1つの かけらに 切りかえて 弾く
  for (let k = 0; k < 6; k++) {
    place();
    const t = g.turnIndex;
    g.flick(t, 0, t === 0 ? 1 : -1, 0.1);
    run(g);
  }
  if (id === 'big') check('パカッター＋ビッグ 切りかえても 元の 大きさに もどる', Math.abs(a.size - 1) < 0.02 && a.sizeLeft === 0, `size ${f2(a.size)} のこり ${a.sizeLeft}`);
  if (id === 'invisible') check('パカッター＋とうめい 切りかえても 切れる', a.invisLeft === 0, `のこり ${a.invisLeft}`);
  if (id === 'hold') check('パカッター＋ふみとどまり 切りかえても 切れる', !a.hold, `hold ${a.hold}`);
}

console.log(`\n${ok} ok / ${ng} NG`);
process.exit(ng ? 1 : 0);
