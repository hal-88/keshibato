// 世界の遊びシリーズの とくせいが はたらくか、画面なしで ためす（確認用）
// 使い方: node scripts/test-sekai.mjs
import { Game } from '../src/logic/Game.js';
import { findDesk } from '../src/config/desks.js';
import { findEraser } from '../src/config/erasers.js';
import { PHYSICS } from '../src/config/physics.js';
import { isInsideDesk } from '../src/logic/geometry.js';
import Matter from 'matter-js';

const { Body } = Matter;

const make = (a, b, desk = 'study', firstTurn = 0) => {
  const players = [a, b].map((id, i) => ({ name: 'P' + i, type: 'cpu', eraser: findEraser(id), color: '' }));
  return new Game({ desk: findDesk(desk), players, firstTurn });
};
const place = (g, gap = 130) => {
  Body.setPosition(g.erasers[0].body, { x: -gap / 2, y: 0 });
  Body.setPosition(g.erasers[1].body, { x: gap / 2, y: 0 });
  Body.setAngle(g.erasers[0].body, 0);
  Body.setAngle(g.erasers[1].body, 0);
};
const run = (g) => {
  let ms = 0;
  while (g.phase === 'moving' || g.phase === 'settling') {
    g.step(PHYSICS.timeStep);
    ms += PHYSICS.timeStep;
    if (ms > 20000) break;
  }
};
// 0番が 1番に向かって 弾く
const shoot = (g, strength = 1, gap = 130) => {
  place(g, gap);
  g.flick(0, 1, 0, strength);
  run(g);
};
const events = (g) => {
  const list = [];
  g.on('trait', (t) => list.push(t.type));
  g.on('stageFx', (t) => list.push('stage:' + t.type));
  return list;
};
let ok = 0;
let ng = 0;
const check = (name, cond, info = '') => {
  if (cond) ok++;
  else ng++;
  console.log(`${cond ? '○' : '×'} ${name} ${info}`);
};
const out = (g, i) => Body.setPosition(g.erasers[i].body, { x: 0, y: 2000 });
const drop = (g, i) => { Body.setPosition(g.erasers[i].body, { x: 0, y: 9999 }); g._checkFalls(); };

// ペタン：まんなかから 弾くと パワーアップ
{
  const g = make('petan', 'white-standard');
  const ev = events(g);
  Body.setPosition(g.erasers[0].body, { x: 0, y: 0 });
  Body.setPosition(g.erasers[1].body, { x: 0, y: 160 });
  g.flick(0, 1, 0, 0.5);
  check('ペタン まんなか ボーナス', ev.includes('petanque') && g.turn.powerMul > 1.2, JSON.stringify(ev));
  run(g);
}
// ケリハネ：1回だけ 落ちない
{
  const g = make('kerihane', 'white-standard');
  const ev = events(g);
  Body.setPosition(g.erasers[0].body, { x: 0, y: 300 });
  g._checkFalls();
  const k0 = g.erasers[0];
  check('ケリハネ けり上げで ふわっと 浮く', k0.alive && ev.includes('kickback') && k0.airborne && !!k0.float);
  check('ケリハネ もどった 次の番は お休み', g.players[0].skipNext === true && g.players[1].skipNext === false);
  let top = 0;
  for (let i = 0; i < 400 && k0.airborne; i++) {
    g.step(PHYSICS.timeStep);
    top = Math.max(top, g.getState().erasers[0].effects.flying ? 1 : 0);
  }
  const kp = k0.body.position;
  check('ケリハネ 机の上に おりて 止まる', k0.alive && !k0.airborne && !k0.float && isInsideDesk(g.desk, kp.x, kp.y) && k0.body.speed < 0.5 && top === 1, `${kp.x.toFixed(0)},${kp.y.toFixed(0)} sp=${k0.body.speed.toFixed(2)}`);
  // おりる 場所は 毎回 ちがう（ランダム）
  const spots = new Set();
  for (let n = 0; n < 12; n++) {
    const g3 = make('kerihane', 'white-standard');
    Body.setPosition(g3.erasers[0].body, { x: 0, y: 300 });
    g3._checkFalls();
    for (let i = 0; i < 400 && g3.erasers[0].airborne; i++) g3.step(PHYSICS.timeStep);
    const q = g3.erasers[0].body.position;
    if (g3.erasers[0].alive && isInsideDesk(g3.desk, q.x, q.y)) spots.add(`${Math.round(q.x / 30)},${Math.round(q.y / 30)}`);
  }
  check('ケリハネ おりる 場所が ランダム', spots.size >= 6, `${spots.size} か所`);
  Body.setPosition(g.erasers[0].body, { x: 0, y: 300 });
  g._checkFalls();
  check('ケリハネ 2回目は 落ちる', !g.erasers[0].alive);
}
// マンカラン：小石を 3つ
{
  const g = make('mancalan', 'white-standard');
  place(g, 600);
  Body.setPosition(g.erasers[1].body, { x: 0, y: 180 });
  g.flick(0, 1, 0, 0.8);
  run(g);
  const n = g.waxZones.filter((z) => z.kind === 'pebble').length;
  check('マンカラン 小石 3つ', n === 3, `小石${n}`);
}
// カバディン：2回 弾ける。2回目のあと もどる
{
  const g = make('kabaddin', 'white-standard');
  const ev = events(g);
  place(g, 500);
  g.flick(0, 1, 0, 0.4);
  run(g);
  const again = g.turnIndex === 0 && g.phase === 'aim';
  g.flick(0, 0, 1, 0.4);
  run(g);
  check('カバディン 2回 弾ける', again && ev.includes('kabaddi'), JSON.stringify(ev));
  check('カバディン 2回目の あと もどる', ev.includes('kabaddiBack') && g.turnIndex === 1);
}
// ナイトン：直角に 曲がる
{
  const g = make('naiton', 'white-standard');
  const ev = events(g);
  Body.setPosition(g.erasers[0].body, { x: -250, y: 0 });
  Body.setPosition(g.erasers[1].body, { x: 250, y: 150 });
  g.flick(0, 1, 0, 0.7, 0.5);
  run(g);
  const p = g.erasers[0].body.position;
  check('ナイトン L字に 曲がる', ev.includes('knight') && p.y > 40, `(${p.x.toFixed(0)},${p.y.toFixed(0)})`);
}
// カーリン：ブラシで のびる。弱いと 動かない
{
  const dist = (brush) => {
    const g = make('kaarin', 'white-standard');
    Body.setPosition(g.erasers[0].body, { x: -280, y: 0 });
    Body.setPosition(g.erasers[1].body, { x: 0, y: 180 });
    g.flick(0, 1, 0, 0.6);
    g.step(PHYSICS.timeStep);
    if (brush) g.steer(0, 1, 0);
    run(g);
    return g.erasers[0].alive ? g.erasers[0].body.position.x + 280 : 9999;
  };
  const a = dist(false);
  const b = dist(true);
  check('カーリン ブラシで のびる', b > a + 15, `${a.toFixed(0)} → ${b.toFixed(0)}`);
}
// ユンノ：番の はじめに 棒を 投げる
{
  const g = make('yunno', 'white-standard', 'study', 1);
  const ev = events(g);
  place(g, 300);
  g.flick(1, -1, 0, 0.3);
  run(g);
  check('ユンノ 棒を 投げる', ev.includes('yut') && g.erasers[0].yut >= 1 && g.erasers[0].yutPower > 0, JSON.stringify(ev));
}
// ブーメ：もどってくる
{
  const g = make('bume', 'white-standard');
  Body.setPosition(g.erasers[0].body, { x: -100, y: 0 });
  Body.setPosition(g.erasers[1].body, { x: 300, y: 190 });
  g.flick(0, 1, 0, 0.5, 0.3);
  let far = 0;
  let ms = 0;
  while (g.phase === 'moving' || g.phase === 'settling') {
    g.step(PHYSICS.timeStep);
    const p = g.erasers[0].body.position;
    far = Math.max(far, Math.hypot(p.x + 100, p.y));
    if ((ms += 16.7) > 20000) break;
  }
  const p = g.erasers[0].body.position;
  const back = Math.hypot(p.x + 100, p.y);
  check('ブーメ もどってくる', g.erasers[0].alive && back < far * 0.7, `いちばん遠く${far.toFixed(0)} 最後${back.toFixed(0)}`);
}
// ピニャ：割れて カード
{
  const g = make('white-standard', 'pinya');
  const ev = events(g);
  g.players[1].card = { def: g.players[1].card?.def, used: true };
  shoot(g, 1, 90);
  check('ピニャ 割れて カード', ev.includes('pinata') && g.erasers[1].pinataBroken && g.players[1].card && !g.players[1].card.used, JSON.stringify(ev));
}
// マトリョ：2回 復活して 小さくなる
{
  const g = make('matoryo', 'white-standard');
  const ev = events(g);
  drop(g, 0);
  const s1 = g.erasers[0].size;
  drop(g, 0);
  const alive2 = g.erasers[0].alive;
  drop(g, 0);
  check('マトリョ 2回 復活', alive2 && ev.filter((x) => x === 'doll').length === 2 && s1 < 1, `size ${s1}`);
  check('マトリョ 3回目は 落ちる', !g.erasers[0].alive);
}
// オンライン：書き出して 読みこんでも 同じ
{
  const g = make('matoryo', 'yunno');
  drop(g, 0);
  g.erasers[1].yut = 5;
  g.erasers[1].yutPower = 1.65;
  const st = g.exportState();
  const g2 = make('matoryo', 'yunno');
  g2.importState(st);
  check('オンライン：人形・ユンノの目', g2.erasers[0].dolls === 1 && Math.abs(g2.erasers[0].size - g.erasers[0].size) < 1e-6 && g2.erasers[1].yutPower === 1.65);
}

// ---- 後半 ----
// ケンパー：はねる
{
  const g = make('kenpa', 'white-standard');
  const ev = events(g);
  Body.setPosition(g.erasers[0].body, { x: -280, y: 0 });
  Body.setPosition(g.erasers[1].body, { x: 0, y: 180 });
  g.flick(0, 1, 0, 1);
  run(g);
  check('ケンパー はねる', ev.filter((x) => x === 'hop').length >= 2, JSON.stringify(ev));
}
// ユキダマン：転がると 大きく、番が 来ると 溶ける
{
  const g = make('yukidaman', 'white-standard');
  Body.setPosition(g.erasers[0].body, { x: -280, y: 0 });
  Body.setPosition(g.erasers[1].body, { x: 0, y: 180 });
  g.flick(0, 1, 0, 0.9);
  run(g);
  const big = g.erasers[0].snow;
  check('ユキダマン 大きくなる', big > 1.05 && g.erasers[0].size > 1.05, `snow ${big.toFixed(2)}`);
  g.flick(1, 0, -1, 0.2);
  run(g);
  check('ユキダマン 溶ける', g.erasers[0].snow < big, `${big.toFixed(2)} → ${g.erasers[0].snow.toFixed(2)}`);
}
// ボッチャ：いつも 同じ 強さ
{
  const d = (st) => {
    const g = make('boccia', 'white-standard');
    Body.setPosition(g.erasers[0].body, { x: -250, y: 0 });
    Body.setPosition(g.erasers[1].body, { x: 0, y: 180 });
    g.flick(0, 1, 0, st);
    run(g);
    return g.erasers[0].body.position.x;
  };
  check('ボッチャ 強さが かわらない', Math.abs(d(0.2) - d(1)) < 3);
}
// モルッキー：止まるとき まわりを 押す
{
  const g = make('mollucky', 'white-standard');
  const ev = events(g);
  Body.setPosition(g.erasers[0].body, { x: -200, y: 0 });
  Body.setPosition(g.erasers[1].body, { x: -60, y: 70 });
  g.flick(0, 1, 0, 0.35);
  run(g);
  check('モルッキー まとめて ドン', ev.includes('molkky'), JSON.stringify(ev));
}
// シャガイン：面が かわる
{
  const g = make('shagain', 'white-standard', 'study', 1);
  const ev = events(g);
  place(g, 300);
  g.flick(1, -1, 0, 0.3);
  run(g);
  check('シャガイン 面が 出る', ev.includes('shagai') && g.erasers[0].shagai >= 0 && g.erasers[0].shagai <= 3, JSON.stringify(ev));
}
// カポエ：回しげり
{
  const players = ['kapoe', 'white-standard', 'white-standard'].map((id, i) => ({ name: 'P' + i, type: 'cpu', eraser: findEraser(id), color: '' }));
  const g = new Game({ desk: findDesk('study'), players, firstTurn: 0 });
  const ev = events(g);
  Body.setPosition(g.erasers[0].body, { x: -120, y: 0 });
  Body.setPosition(g.erasers[1].body, { x: 0, y: 0 });
  Body.setPosition(g.erasers[2].body, { x: -20, y: 75 });
  g.flick(0, 1, 0, 0.7);
  run(g);
  check('カポエ 回しげり', ev.includes('capoeira') && g.erasers[0].wobbly, JSON.stringify(ev));
}
// ドミノン：ドミノを 立てて、当たると 倒れる
{
  const g = make('dominon', 'white-standard');
  const ev = events(g);
  Body.setPosition(g.erasers[0].body, { x: 0, y: 0 });
  Body.setPosition(g.erasers[1].body, { x: 0, y: 190 });
  g.flick(0, 1, 0, 0.3);
  run(g);
  const n = g.pencils.filter((p) => p.alive && p.look === 'domino').length;
  check('ドミノン ドミノを 立てる', n === 3 && ev.includes('dominoSet'), `ドミノ${n}`);
  Body.setPosition(g.erasers[1].body, { x: -190, y: 0 });
  g.flick(1, 1, 0, 0.8);
  run(g);
  check('ドミノン 当たると 倒れる', ev.includes('domino') && g.pencils.filter((p) => p.alive && p.look === 'domino').length < 3, JSON.stringify(ev));
}
// ホームラン：打ち返す
{
  const g = make('white-standard', 'homerun');
  const ev = events(g);
  shoot(g, 0.8);
  check('ホームラン 打ち返す', ev.includes('homerun'), JSON.stringify(ev));
}
// バンブー：竹で はさむ
{
  const g = make('banbuu', 'white-standard');
  const ev = events(g);
  Body.setPosition(g.erasers[0].body, { x: -150, y: 0 });
  Body.setPosition(g.erasers[1].body, { x: 100, y: 150 });
  g.flick(0, 1, 0, 0.4);
  run(g);
  const b = g.bamboo;
  check('バンブー 竹を 置く', !!b && ev.includes('bambooSet'));
  // 相手を 竹の 間に 置いて、竹が 閉じるまで すすめる
  Body.setPosition(g.erasers[1].body, { x: b.x, y: b.y });
  for (let k = 0; k < 3 && !ev.includes('bamboo'); k++) {
    const i = g.turnIndex;
    g.flick(i, 0, i ? -1 : 1, 0.05);
    run(g);
  }
  check('バンブー 閉じて はさむ', ev.includes('bamboo'), JSON.stringify(ev));
}
// タクロー：宙返りで 2倍・3回まで
{
  const g = make('takuro', 'white-standard');
  const ev = events(g);
  shoot(g, 0.6);
  check('タクロー 宙返り キック', ev.includes('takraw') && ev.includes('takrawHit') && g.erasers[0].takrawLeft === 2, JSON.stringify(ev));
}
// オンライン：書き出して 読みこんでも 同じ
{
  const g = make('yukidaman', 'takuro');
  g.erasers[0].snow = 1.2;
  g._applySnow(g.erasers[0]);
  g.erasers[1].takrawLeft = 1;
  g.bamboo = { x: 0, y: 0, angle: 0, len: 170, gap: 64, start: 0, every: 2, until: 6, owner: 0 };
  const st = g.exportState();
  const g2 = make('yukidaman', 'takuro');
  g2.importState(st);
  check('オンライン：雪玉・タクロー・竹', Math.abs(g2.erasers[0].snow - 1.2) < 1e-6 && g2.erasers[1].takrawLeft === 1 && !!g2.bamboo);
}
console.log(`\n${ok} ok / ${ng} ng`);
