// レイド：ボスの かけら（とくせい 2つ・ごほうび・育ち・次のボス）を 画面なしで ためす
// 使い方: node scripts/test-raid-shard.mjs
const store = {};
globalThis.localStorage = {
  getItem: (k) => store[k] ?? null,
  setItem: (k, v) => (store[k] = String(v)),
  removeItem: (k) => delete store[k],
};
const { default: Matter } = await import('matter-js');
const { Game } = await import('../src/logic/Game.js');
const { findDesk } = await import('../src/config/desks.js');
const { ERASERS, RAID_ERASERS, SHARD_STEPS, findEraser } = await import('../src/config/erasers.js');
const { PHYSICS } = await import('../src/config/physics.js');
const { BOSSES, RAID, withBoss } = await import('../src/config/raid.js');
const { collection } = await import('../src/progress/collection.js');

let ok = 0;
let ng = 0;
const check = (name, pass, note = '') => { pass ? ok++ : ng++; console.log(pass ? 'ok ' : 'NG ', name, note); };

// ── ごほうび ──
const [K, N, D, C] = BOSSES;
check('ボスごとに かけらが ある', BOSSES.every((b) => RAID_ERASERS.some((e) => e.id === b.shard)));
check('はじめは ケシキングだけ', collection.bossOpen(K.id) && !collection.bossOpen(N.id));
check('かけらは はじめ 持っていない', !collection.owns(K.shard) && !collection.owns(N.shard));
const r1 = collection.winRaid(K.id);
check('1回で 手に入る・次のボスが 出る', r1.isNew && r1.unlocked?.id === N.id && collection.owns(K.shard) && collection.bossOpen(N.id));
const grew = [];
for (let n = 2; n <= SHARD_STEPS.at(-1) + 2; n++) { const r = collection.winRaid(K.id); if (r.grew) grew.push(n); if (r.isNew || r.unlocked) grew.push('二重'); }
check('3・5・10回で 育つ', grew.join() === SHARD_STEPS.slice(1).join(), grew.join());
const base = findEraser(K.shard);
const mine = collection.mine(base);
check('育っても 強さは 同じ', JSON.stringify([mine.stats, mine.trait, mine.shape]) === JSON.stringify([base.stats, base.trait, base.shape]) && mine.look.grow === SHARD_STEPS.length - 1);
check('ほかの 消しゴムは そのまま', collection.mine(ERASERS[0]) === ERASERS[0]);
check('知らない ボスは 何も おきない', collection.winRaid('nani') === null);

// ── 倒したら 次の ボスが 現れる（画面に 出すのは openBosses だけ） ──
const opened = [collection.openBosses().map((b) => b.id).join()];
for (const b of [N, D, C]) { const w = collection.winRaid(b.id); opened.push(`${w.unlocked?.id ?? 'なし'}:${collection.openBosses().length}`); }
check('倒すと 次が 1体ずつ 現れる', opened.join(' ') === `${K.id},${N.id} ${D.id}:3 ${C.id}:4 なし:4`, opened.join(' '));

// ── オンライン：同じ 試合（gid）は 1回だけ 数える・部屋の 設定から ボスが わかる ──
const w0 = collection.bossWins(BOSSES[1].id);
const o1 = collection.winRaid(BOSSES[1].id, 'g1');
const o2 = collection.winRaid(BOSSES[1].id, 'g1');
const o3 = collection.winRaid(BOSSES[1].id, 'g2');
check('同じ 試合は 1回だけ', o1.wins === w0 + 1 && o2.wins === w0 + 1 && !o2.isNew && !o2.grew && o3.wins === w0 + 2, [o1.wins, o2.wins, o3.wins].join());
const { raidRoomId, bossOf, isRaidRoom } = await import('../src/online/room.js');
check('部屋の 設定 → ボス', BOSSES.every((b) => raidRoomId(b).length <= 20 && bossOf({ deskId: raidRoomId(b) }) === b) && raidRoomId() === 'raid');
check('ふつうの 机は レイドで ない', ['study', 'giant', undefined].every((d) => !isRaidRoom({ deskId: d })) && !isRaidRoom(null));

// ── とくせい ──
const plain = findEraser(ERASERS[0].id);
const human = (eraser, name) => ({ name, type: 'human', color: '', eraser, card: null });
const put = (g, i, x, y) => { Matter.Body.setPosition(g.erasers[i].body, { x, y }); Matter.Body.setAngle(g.erasers[i].body, 0); };
const run = (g) => { for (let k = 0; k < 3000 && ['moving', 'settling'].includes(g.phase); k++) g.step(PHYSICS.timeStep); };
/** 0番が 1番に 強く 当てる。2番（近く）・3番（遠く）が どれだけ 動いたか */
function quake(eraser, s) {
  const g = new Game({ desk: findDesk('giant'), players: [human(eraser, 'A'), human(plain, 'B'), human(plain, 'C'), human(plain, 'D')] });
  let n = 0;
  g.on('trait', (e) => { if (e.type === 'kingquake') n++; });
  const c = { x: 0, y: 0 };
  for (const e of g.erasers) { c.x += e.body.position.x / 4; c.y += e.body.position.y / 4; }
  put(g, 0, c.x, c.y + 130); put(g, 1, c.x, c.y); put(g, 2, c.x + 130, c.y - 10); put(g, 3, c.x + 330, c.y);
  const at = g.erasers.map((e) => ({ ...e.body.position }));
  g.turnIndex = 0; g.phase = 'aim';
  g.flick(0, 0, -1, s);
  run(g);
  return { n, moved: g.erasers.map((e, i) => Math.hypot(e.body.position.x - at[i].x, e.body.position.y - at[i].y)) };
}
const q = quake(base, 0.8);
const q0 = quake(plain, 0.8);
const qs = quake(base, 0.12);
check('強く 当てると まわりも ずれる', q.n === 1 && q.moved[2] > 5 && q0.moved[2] < 1, `${q.moved[2].toFixed(0)} / なし ${q0.moved[2].toFixed(0)}`);
check('遠くの 相手は 動かない', q.moved[3] < 1, q.moved[3].toFixed(1));
check('そっと 当てたら ゆれない', qs.n === 0 && qs.moved[2] < 1);

const neri = findEraser(N.shard);
const g = new Game({ desk: findDesk('giant'), players: [human(neri, 'A'), human(plain, 'B')] });
const spots = () => g.waxZones.filter((z) => z.kind === 'neri');
const counts = [];
for (let k = 0; k < 4; k++) {
  g.turnIndex = 0; g.phase = 'aim';
  g.flick(0, k % 2 ? 1 : -1, 0, 0.2);
  run(g);
  counts.push(spots().length);
}
check('止まった 所に ねばねば・2つまで', counts.join() === '1,2,2,2', counts.join());
const z = spots().at(-1);
put(g, 0, z.x, z.y); put(g, 1, z.x, z.y);
const mineF = g._localFriction(g.erasers[0]);
put(g, 0, z.x + 300, z.y);
const foeF = g._localFriction(g.erasers[1]);
check('相手だけ すべりにくい', foeF > mineF && mineF === 1, `自分 ${mineF}・相手 ${foeF}`);

// ギュイーンの かけら：当てた 相手が 右へ、自分は 左へ（上へ 弾く → 右は x が 大きい ほう）
const denki = findEraser(D.shard);
const duel = (eraser, s) => {
  const t = new Game({ desk: findDesk('giant'), players: [human(eraser, 'A'), human(plain, 'B')] });
  let n = 0;
  t.on('trait', (e) => { if (e.type === 'drillspin') n++; });
  put(t, 0, 0, 130); put(t, 1, 0, 0);
  t.turnIndex = 0; t.phase = 'aim';
  t.flick(0, 0, -1, s);
  run(t);
  return { n, me: t.erasers[0].body.position.x, foe: t.erasers[1].body.position.x };
};
const d1 = duel(denki, 0.7);
const d0 = duel(denki, 0.1);
const dp = duel(plain, 0.7);
check('強く 当てると 相手は 右・自分は 左', d1.n === 1 && d1.foe > dp.foe + 10 && d1.me < dp.me - 2, `相手 ${d1.foe.toFixed(0)}（なし ${dp.foe.toFixed(0)}）・自分 ${d1.me.toFixed(0)}`);
check('そっと 当てたら ずれない', d0.n === 0);

// コクバーンの かけら：粉は 相手だけ すべる・2つまで。ボスの 粉は ボスの 番には 効かない
const koku = findEraser(C.shard);
const h = new Game({ desk: findDesk('giant'), players: [human(koku, 'A'), human(plain, 'B')] });
const chalk = () => h.waxZones.filter((q2) => q2.kind === 'chalk');
const cc = [];
for (let k = 0; k < 4; k++) { h.turnIndex = 0; h.phase = 'aim'; h.flick(0, k % 2 ? 1 : -1, 0, 0.2); run(h); cc.push(chalk().length); }
check('止まった 所に 粉・2つまで', cc.join() === '1,2,2,2', cc.join());
const zc = chalk().at(-1);
put(h, 0, zc.x, zc.y); put(h, 1, zc.x, zc.y);
const meC = h._localFriction(h.erasers[0]);
put(h, 0, zc.x + 300, zc.y);
const foeC = h._localFriction(h.erasers[1]);
check('粉は 相手だけ すべる', foeC < meC && meC === 1, `自分 ${meC}・相手 ${foeC}`);

// ── ボスとの 対戦でも うごく（ボスは 味方の かけらで ずれない・エラーが 出ない） ──
for (const b of BOSSES) for (const s of RAID_ERASERS) {
  const gg = new Game({ desk: findDesk(RAID.deskId), players: withBoss([human(s, 'A'), human(plain, 'B')], b.id), raid: true });
  gg.turnIndex = 0; gg.phase = 'aim';
  gg.flick(0, 0, -1, 0.6);
  run(gg);
  check(`${b.eraser.name} × ${s.name}`, gg.erasers.every((e) => Number.isFinite(e.body.position.x)) && gg.raid.def.id === b.id);
}
console.log(`${ok} ok / ${ng} ng`);
process.exit(ng ? 1 : 0);
