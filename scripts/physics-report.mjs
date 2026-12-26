// 物理の 動きを 数字で 見る（実物と くらべる ため）: node scripts/physics-report.mjs [slide|hit|posts|desks|erasers|all]
//   slide   … すべり方（速さの へり方・止まるまでの 時間・強さごとの きょり・回転）
//   hit     … 消しゴムどうしの ぶつかり（はね返りの 割合・押される きょり）
//   posts   … 机の 上の 置物に 当たった ときの はね返り
//   desks   … 机ごとの すべる きょり
//   erasers … 消しゴム 1こずつ（重さ・回りにくさ・きょり・時間）
import Matter from 'matter-js';
import { Game } from '../src/logic/Game.js';
import { DESKS, findDesk } from '../src/config/desks.js';
import { ERASERS, findEraser } from '../src/config/erasers.js';
import { PHYSICS } from '../src/config/physics.js';

const { Body, Composite } = Matter;
const STEP = PHYSICS.timeStep;
const main = process.argv[1]?.endsWith('physics-report.mjs'); // ほかの スクリプトから 読みこんだ ときは 何も 出さない
const what = process.argv[2] || 'all';
const want = (k) => main && (what === 'all' || what === k);
const f = (n, d = 0) => Number(n).toFixed(d);

/** 相手を いない ことに して、1人だけの 机を 作る */
export function solo(eraser, deskId = 'giant', x = -500, y = 0) {
  const g = new Game({
    desk: findDesk(deskId),
    players: [
      { name: 'a', type: 'cpu', eraser },
      { name: 'b', type: 'cpu', eraser: findEraser('white-standard') },
    ],
    firstTurn: 0,
  });
  const e = g.erasers[0];
  Body.setPosition(e.body, { x, y });
  Body.setAngle(e.body, 0);
  Composite.remove(g.engine.world, g.erasers[1].body);
  g.erasers[1].alive = false;
  g.erasers[1].fall = { t: 1e9, x: 0, y: 0, angle: 0, vx: 0, vy: 0, av: 0 };
  return g;
}

/** 弾いて 止まるまで。trace に 1コマごとの 速さ */
export function shoot(g, strength = 1, spin = 0, dir = [1, 0]) {
  const b = g.erasers[0].body;
  const from = { ...b.position };
  const a0 = b.angle;
  g.flick(0, dir[0], dir[1], strength, spin);
  const v0 = b.speed;
  const trace = [v0];
  let ms = 0;
  let turn = 0;
  let last = b.angle;
  while ((b.speed > 0.01 || Math.abs(b.angularVelocity) > 0.001) && ms < 20000 && g.erasers[0].alive) {
    g.step(STEP);
    ms += STEP;
    trace.push(b.speed);
    turn += Math.abs(b.angle - last);
    last = b.angle;
  }
  const moveFrames = trace.findIndex((v, i) => i > 0 && v <= 0.01);
  return {
    v0,
    dist: Math.hypot(b.position.x - from.x, b.position.y - from.y),
    fwd: b.position.x - from.x,
    side: b.position.y - from.y,
    frames: moveFrames < 0 ? trace.length : moveFrames,
    turns: turn / (Math.PI * 2),
    angle: b.angle - a0,
    trace,
    alive: g.erasers[0].alive,
  };
}

if (want('slide')) {
  console.log('== すべり方（シロカク・広い机）==');
  const e = findEraser('white-standard');
  const full = shoot(solo(e), 1);
  console.log(`全力：はじめの 速さ ${f(full.v0, 1)}／きょり ${f(full.dist)}／止まるまで ${full.frames}コマ（${f((full.frames * STEP) / 1000, 2)}秒）`);
  // 時間を 10に 分けた ときの 速さ（まっすぐ へると 実物に 近い。はじめ 急で あと だらだら だと 氷の 上の よう）
  const pts = [];
  for (let i = 0; i <= 10; i++) pts.push(f(full.trace[Math.min(full.trace.length - 1, Math.round((full.frames * i) / 10))] / full.v0, 2));
  console.log('時間 0→100% での 速さ（はじめを 1）：' + pts.join(' '));
  const slow = full.trace.filter((v, i) => i < full.frames && v < full.v0 * 0.2).length;
  console.log(`のろのろ（はじめの 2割より おそい）時間：${f((100 * slow) / full.frames)}%`);
  let last12 = 0;
  for (let i = Math.max(0, full.frames - 12); i < full.frames; i++) last12 += full.trace[i];
  console.log(`止まる 前の 0.2秒で 進む きょり：${f(last12)}（大きいほど ピタッと 止まる）`);
  console.log('強さごとの きょり：' + [0.25, 0.5, 0.75, 1].map((s) => `${s * 100}%→${f(shoot(solo(e), s).dist)}`).join('  '));
  const sp = shoot(solo(e), 1, 1);
  console.log(`全力＋回転いっぱい：前へ ${f(sp.fwd)}・よこへ ${f(sp.side)}・${f(sp.turns, 2)}回転・${sp.frames}コマ`);
  const sp2 = shoot(solo(e), 0.4, 1);
  console.log(`弱め(40%)＋回転いっぱい：前へ ${f(sp2.fwd)}・よこへ ${f(sp2.side)}・${f(sp2.turns, 2)}回転`);
  // その場で 回る だけ（進まない）とき、どれだけ 回るか
  const g = solo(e);
  const b = g.erasers[0].body;
  g.flick(0, 1, 0, 0.02, 0);
  Body.setVelocity(b, { x: 0, y: 0 });
  Body.setAngularVelocity(b, 0.5);
  let a = 0;
  let n = 0;
  let prev = b.angle;
  while (Math.abs(b.angularVelocity) > 0.001 && n < 2000) {
    g.step(STEP);
    a += Math.abs(b.angle - prev);
    prev = b.angle;
    n++;
  }
  console.log(`その場で 回す（回転 0.5）：${f(a / (2 * Math.PI), 2)}回転・${n}コマ`);
}

/** a（弾く）と b（止まっている）を 向かい合わせて、ぶつけた あとの 動きを 測る */
export function collide(idA, idB, strength = 1, gap = 120, offset = 0, deskId = 'giant') {
  const g = new Game({
    desk: findDesk(deskId),
    players: [
      { name: 'a', type: 'cpu', eraser: findEraser(idA) },
      { name: 'b', type: 'cpu', eraser: findEraser(idB) },
    ],
    firstTurn: 0,
  });
  const A = g.erasers[0].body;
  const B = g.erasers[1].body;
  Body.setPosition(A, { x: -gap, y: offset });
  Body.setAngle(A, 0);
  Body.setPosition(B, { x: 0, y: 0 });
  Body.setAngle(B, Math.PI / 2);
  g.flick(0, 1, 0, strength, 0);
  let ms = 0;
  let vBefore = 0;
  let after = null;
  let hit = false;
  g.on('hit', () => (hit = true));
  let sep = 0;
  while (ms < 20000 && (A.speed > 0.01 || B.speed > 0.01 || ms < 100)) {
    if (!hit) vBefore = A.speed;
    g.step(STEP);
    ms += STEP;
    if (hit && !after && ++sep >= 4) after = { a: A.velocity.x, b: B.velocity.x };
  }
  return { vBefore, after, aEnd: A.position.x + gap, bEnd: B.position.x, bSide: B.position.y, hit, ma: A.mass, mb: B.mass, bTurns: B.angle / (2 * Math.PI) - 0.25 };
}

if (want('hit')) {
  console.log('\n== 消しゴムどうしの ぶつかり（広い机。弾く 側 → 止まっている 側）==');
  const show = (label, r) => {
    if (!r.hit || !r.after) return console.log(label, '当たらず');
    const e = (r.after.b - r.after.a) / r.vBefore;
    console.log(`${label}：当たる 前 ${f(r.vBefore, 1)} → 自分 ${f(r.after.a, 1)}・相手 ${f(r.after.b, 1)}（はね返りの 割合 ${f(e, 2)}）／相手は ${f(r.bEnd)} 進む・自分は 当たった 所から ${f(r.aEnd - 120 + 48)} 進む`);
  };
  show('シロカク → シロカク 全力', collide('white-standard', 'white-standard', 1));
  show('シロカク → シロカク 50%', collide('white-standard', 'white-standard', 0.5));
  show('シロカク → ドッシリン 全力', collide('white-standard', 'jumbo', 1));
  show('エンピツボウシ → ダイオウケシ 全力', collide('cap', 'daioukeshi', 1));
  show('ダイオウケシ → エンピツボウシ 全力', collide('daioukeshi', 'cap', 1, 160));
  show('ころまる → ころまる 全力', collide('koromaru', 'koromaru', 1));
  const o = collide('white-standard', 'white-standard', 1, 120, 12);
  show('シロカク → シロカク 全力・12 ずらす', o);
  console.log(`  ずらすと 相手は ${f(o.bTurns, 2)}回転・よこへ ${f(o.bSide)}`);
}

if (want('posts')) {
  console.log('\n== 置物に 当たった ときの はね返り（シロカクを 全力で まっすぐ）==');
  for (const d of DESKS) {
    for (const p of d.features?.posts || []) {
      const g = solo(findEraser('white-standard'), d.id);
      const b = g.erasers[0].body;
      // 丸は 左から。四角は 長い 面に まっすぐ（机の 外に 出る ときは 反対がわから）
      const ang = p.angle ?? 0;
      let n = p.w != null ? { x: -Math.sin(ang), y: Math.cos(ang) } : { x: 1, y: 0 };
      const reach = (p.w != null ? p.h / 2 : p.r) + 110;
      const inside = (q) => Math.abs(q.x) < d.shape.w / 2 - 20 && Math.abs(q.y) < d.shape.h / 2 - 20;
      let from = { x: p.x - n.x * reach, y: p.y - n.y * reach };
      if (!inside(from)) {
        n = { x: -n.x, y: -n.y };
        from = { x: p.x - n.x * reach, y: p.y - n.y * reach };
      }
      Body.setPosition(b, from);
      Body.setAngle(b, Math.atan2(n.y, n.x));
      g.flick(0, n.x, n.y, 1, 0);
      let vIn = 0;
      let vOut = null;
      let hit = false;
      g.on('hit', () => (hit = true));
      let fr = 0;
      let since = 0;
      while (fr++ < 600 && b.speed > 0.01 && g.erasers[0].alive) {
        if (!hit) vIn = b.speed;
        g.step(STEP);
        if (hit && vOut == null && ++since >= 3) vOut = -(b.velocity.x * n.x + b.velocity.y * n.y);
      }
      console.log(`${d.name}・${p.kind}（設定 ${p.bounce}）：${f(vIn, 1)} で 当たって ${vOut == null ? '—' : f(vOut, 1)} で はね返る（${vOut == null ? '—' : f(vOut / vIn, 2)}）`);
    }
  }
}

if (want('desks')) {
  console.log('\n== 机ごとの すべる きょり（シロカク・全力・机の まん中あたりから 右へ。落ちたら ×）==');
  for (const d of DESKS) {
    const w = d.shape.w ?? d.shape.radius * 2;
    const g = solo(findEraser('white-standard'), d.id, -w / 2 + 50, d.id === 'han' ? 60 : d.id === 'rika' ? 150 : 0);
    const r = shoot(g, 1);
    console.log(`${d.name}（すべりやすさ ${d.frictionScale}・よこ ${w}）：${f(r.dist)}${r.alive ? '' : ' ×落ちた'}・${r.frames}コマ`);
  }
}

if (want('erasers')) {
  console.log('\n== 消しゴム 1こずつ（広い机・全力）==');
  console.log('名前 | 形 | 重さ | 回りにくさ(√(I/m)) | きょり | コマ | 全力+回転の 回転数');
  for (const e of ERASERS) {
    const g = solo(e);
    const b = g.erasers[0].body;
    const s = e.shape;
    const dim = s.type === 'rect' ? `${s.w}x${s.h}` : s.type === 'polygon' ? `${s.sides}角r${s.radius}` : `丸r${s.radius}`;
    const mass = b.mass;
    const gyr = Math.sqrt(b.inertia / b.mass);
    const r = shoot(g, 1);
    const r2 = shoot(solo(e), 1, 1);
    console.log(`${e.name} | ${dim} | ${f(mass, 2)} | ${f(gyr, 1)} | ${f(r.dist)} | ${r.frames} | ${f(r2.turns, 1)}`);
  }
}
