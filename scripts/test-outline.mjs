// 当たり判定の 外形（src/config/hitShapes.js）を 画面なしで ためす
// 使い方: node scripts/test-outline.mjs
import { Game } from '../src/logic/Game.js';
import { findDesk } from '../src/config/desks.js';
import { findEraser, ERASERS } from '../src/config/erasers.js';
import { BOSSES } from '../src/config/raid.js';
import { HIT_SHAPES } from '../src/config/hitShapes.js';
import { outlineOf } from '../src/logic/geometry.js';
import Matter from 'matter-js';

const { Body, Vertices } = Matter;
let ok = 0;
let ng = 0;
const check = (name, cond, info = '') => {
  if (cond) ok++;
  else ng++;
  if (!cond || process.env.V) console.log(`${cond ? '○' : '×'} ${name} ${info}`);
};
const game = (ids) =>
  new Game({
    desk: findDesk('giant'),
    players: ids.map((id) => ({ name: 'P', type: 'human', eraser: findEraser(id), color: '' })),
    firstTurn: 0,
  });
const run = (g, n = 600) => {
  for (let i = 0; i < n; i++) g.step(1000 / 60);
};
// 体の 頂点を、体の 中の 座標（回転と 大きさを もどした もの）に 直す
const local = (e) => {
  const b = e.body;
  const c = Math.cos(-b.angle);
  const s = Math.sin(-b.angle);
  return b.vertices.map((v) => {
    const dx = (v.x - b.position.x) / e.size;
    const dy = (v.y - b.position.y) / e.size;
    return [dx * c - dy * s, dx * s + dy * c];
  });
};
// 2つの 点の 集まりが 同じ 形か（順番は 回って いても よい）
const same = (a, b, tol = 0.05) => a.length === b.length && a.every((p) => b.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < tol));

// 1. 表の 形：消しゴムか ボスに ある id・へこみが ない・時計回り・まん中を かこんで いる
const all = [...ERASERS, ...BOSSES.map((b) => b.eraser)];
for (const [id, h] of Object.entries(HIT_SHAPES)) {
  const def = all.find((e) => e.id === id);
  check(`${id} は ある`, !!def);
  const list = Array.isArray(h) ? [h] : Object.values(h.states);
  if (!Array.isArray(h)) check(`${id} の はじめの 状態が ある`, !!h.states[h.first]);
  for (const pts of list) {
    const v = pts.map(([x, y]) => ({ x, y }));
    check(`${id} へこみなし`, Vertices.isConvex(v) !== false);
    check(`${id} 時計回り`, Vertices.area(v, true) > 0, `${Vertices.area(v, true)}`);
    check(`${id} まん中を かこむ`, Vertices.contains(v, { x: 0, y: 0 }));
    check(`${id} 角の 数`, pts.length >= 5 && pts.length <= 20, `${pts.length}`);
  }
}

// 2. 体が 外形どおりに できる・体の 中心は 絵の まん中の まま・重さは 前と 同じ 決め方
for (const id of ['usagi', 'kame', 'spinner-red', 'rocketter', 'hasami']) {
  const g = game([id, 'white-standard']);
  const e = g.erasers[0];
  check(`${id} 体の 形＝外形`, same(local(e), outlineOf(e.def, e)));
  check(`${id} 重さ`, Math.abs(e.body.mass - e.baseMass) < 1e-9, `${e.body.mass} ${e.baseMass}`);
  // 表に ない 消しゴムは 今まで どおり
  {
    const w = g.erasers[1];
    const b = w.body.bounds;
    const sh = w.def.shape;
    check('シロカクは 四角の まま', !sh.hull && Math.abs(Math.max(b.max.x - b.min.x, b.max.y - b.min.y) - Math.max(sh.w, sh.h)) < 0.01);
  }
  // はじいて 止まるまで：変な 数字に ならない・形は そのまま
  g.flick(0, 1, 0.2, 0.9, 0.5);
  run(g);
  check(`${id} はじいた あと`, Number.isFinite(e.body.position.x) && Number.isFinite(e.body.angle) && same(local(e), outlineOf(e.def, e), 0.1), `${e.body.position.x}`);
}

// 3. 大きさを 変えても 形は 同じ（ビッグ・ちびっこ）
{
  const g = game(['usagi', 'white-standard']);
  const e = g.erasers[0];
  g._setCardSize(e, { sizeScale: 1.5, massScale: 1.5 }, 2);
  check('大きく しても 形は 同じ', e.size === 1.5 && same(local(e), outlineOf(e.def, e), 0.1));
  g._setCardSize(e, null);
  check('もどしても 形は 同じ', e.size === 1 && same(local(e), outlineOf(e.def, e), 0.1));
}

// 4. 状態で 変わる：ダルマンの 段・ガッタインの パーツ・ガードンの カバー
for (const [id, key, steps] of [['daruman', 'parts', [2, 1, 0]], ['gattain', 'parts', [2, 1, 0]], ['gardon', 'covered', [false]], ['sushikeshi', 'covered', [false]]]) {
  const g = game([id, 'white-standard']);
  const e = g.erasers[0];
  Body.setAngle(e.body, 0.7);
  check(`${id} はじめの 形`, same(local(e), outlineOf(e.def, e), 0.1));
  const first = outlineOf(e.def, e);
  for (const v of steps) {
    e[key] = v;
    e.outlineDirty = true;
    run(g, 2);
    check(`${id} ${key}=${v} の 形`, same(local(e), outlineOf(e.def, e), 0.1) && !e.outlineDirty);
    check(`${id} ${key}=${v} 重さは そのまま`, Math.abs(e.body.mass - e.baseMass * e.traitMass * e.cardMass) < 1e-9);
  }
  check(`${id} 形が 変わった`, outlineOf(e.def, e) !== first);
  // 巻き戻し・オンラインの やり直し：状態を 入れ直しても 同じ 形
  {
    g.importState(g.exportState());
    const e2 = g.erasers[0];
    check(`${id} 入れ直しても 同じ 形`, same(local(e2), outlineOf(e2.def, e2), 0.1), `${e2[key]}`);
  }
}

// 5. 半分に 割れた かけらは 外形を 持たない（パカッター）
{
  const g = game(['pakatter', 'white-standard']);
  const e = g.erasers[0];
  check('パカッターは 表に ない', !e.def.shape.hull);
}

// 6. ボス：王かんの 先まで 当たり判定が ある
{
  const b = BOSSES[0].eraser;
  const h = outlineOf(b);
  check('ケシキングの 外形が ある', !!h && Math.min(...h.map((p) => p[1])) < -b.shape.h / 2 - 5);
}

console.log(`${ok} ok / ${ng} NG`);
process.exit(ng ? 1 : 0);
