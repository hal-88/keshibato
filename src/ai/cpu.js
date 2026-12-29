// CPU の考え方（ふつう）
// 弾く：
// 1. 相手ごとに「自分→相手」の向きで押したら、机のふちまでどれくらいか を調べる
// 2. 一番落としやすそうな相手をねらう
// 3. 相手をふちの外まで押し出せそうな強さを計算する
// 4. 少しだけ、向きと強さをずらす
// カード：ターンの最初に「使うと得しそうなら」使う

import { PHYSICS, rollEase, rollBrake } from '../config/physics.js';
import { CURLING, stonePoints } from '../config/curling.js';
import { nearestEdgeDir, eraserExtent, pointSegDist } from '../logic/geometry.js';

const rand = (a) => (Math.random() * 2 - 1) * a;

// 速さ v で弾いたとき、maxDist 進むまで（または止まるまで）をコマ送りで計算する
// roll＝玉（おそく なると ブレーキが ゆるむ。physics.js の rollEase）
function slide(v, fa, decel, maxDist, roll = false) {
  let dist = 0;
  while (v > 0 && dist < maxDist) {
    v = roll ? Math.max(0, v - rollBrake(decel, v)) * (1 - fa * rollEase(v)) : Math.max(0, v - decel) * (1 - fa);
    dist += v;
  }
  return { dist, speed: v };
}

// 線分 (x1,y1)-(x2,y2) と (x3,y3)-(x4,y4) が 交わるか
function segCross(x1, y1, x2, y2, x3, y3, x4, y4) {
  const d = (ax, ay, bx, by, cx, cy) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  return d(x1, y1, x2, y2, x3, y3) * d(x1, y1, x2, y2, x4, y4) < 0 && d(x3, y3, x4, y4, x1, y1) * d(x3, y3, x4, y4, x2, y2) < 0;
}

// ok(v) が成り立つ一番小さい v を二分探索で探す（上限 60）
function search(ok) {
  let lo = 0;
  let hi = 60;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (ok(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** ねらえる相手 ぜんぶ（ねらいやすい 順。分かれたパカッターのかけらもねらう） */
function targetList(game, me, from = null) {
  const st = game.getState();
  const my = from || st.erasers[me];
  const list = [];
  for (const t of [...st.erasers, ...st.extras]) {
    if (!t.alive || !game.isFoe(t.playerIndex, me)) continue;
    const dx = t.x - my.x;
    const dy = t.y - my.y;
    const D = Math.hypot(dx, dy) || 1;
    const ux = dx / D;
    const uy = dy / D;
    const edge = game.distanceToEdge(t.x, t.y, ux, uy);
    // ふちに近くて、自分からも近い相手ほどねらい目。動かない相手（おもり）は後回し
    const score = edge + D * 0.25 + (t.effects.anchor ? 1000 : 0);
    list.push({ t, ux, uy, D, edge, score });
  }
  return list.sort((a, b) => a.score - b.score);
}

/** 一番ねらいやすい相手 */
export function pickTarget(game, me, from = null) {
  return targetList(game, me, from)[0] || null;
}

/**
 * 相手を ふちの 外へ (edge + margin) 押し出す ための 強さ（ずらす 前）と、
 * そのとき 自分が 落ちそうか（fall：ぶつかった あとに すべる きょり − ふちまで。0 より 大きいと 落ちる）
 */
function shotFor(game, me, best, margin) {
  const my = game.getState().erasers[me];
  const myPhys = game.getEraserPhysics(me);
  const tPhys = game.getEraserPhysics(best.t.playerIndex);
  const decel = PHYSICS.kineticDecel * game.desk.frictionScale;
  const myDecel = decel * (myPhys.brake ?? 1);
  // 相手を (edge + margin) すべらせるのに必要な、相手の初速
  const need = best.edge + margin;
  const vTarget = search((v) => slide(v, tPhys.frictionAir, decel * (tPhys.brake ?? 1), Infinity, tPhys.roll).dist >= need);
  // ぶつかったときの勢いの受け渡し（重さとはね返りから計算）
  const rest = Math.min(myPhys.rest ?? PHYSICS.restitution, tPhys.rest ?? PHYSICS.restitution); // はね返りは やわらかい ほうで きまる
  const vHit = (vTarget * (myPhys.mass + tPhys.mass)) / (myPhys.mass * (1 + rest));
  // ぶつかるまでに進む距離ぶん、減速を見こんで足す
  const gap = (myPhys.extent + eraserExtent(best.t.def) * best.t.size) * 0.6;
  const travel = Math.max(0, best.D - gap);
  const v0 = search((v) => slide(v, myPhys.frictionAir, myDecel, travel, myPhys.roll).speed >= vHit);
  const strength = myPhys.strengthOf(v0);

  // 自分が 落ちないか（まっすぐ 当たった として 計算）
  const fallAt = (s) => {
    const v = myPhys.speedOf(Math.min(1, s));
    const at = slide(v, myPhys.frictionAir, myDecel, travel, myPhys.roll);
    const m1 = myPhys.mass;
    const m2 = tPhys.mass;
    // ぶつかった あとの 自分の 速さ（重い 相手なら はね返る＝0）
    const after = m2 === Infinity ? 0 : Math.max(0, (at.speed * (m1 - rest * m2)) / (m1 + m2));
    const hx = my.x + best.ux * travel;
    const hy = my.y + best.uy * travel;
    const room = game.distanceToEdge(hx, hy, best.ux, best.uy);
    const coast = slide(after, myPhys.frictionAir, myDecel, Infinity, myPhys.roll).dist; // ぶつかった あとに すべる きょり（上の rest＝はね返り とは 別）
    const hitFall = coast - room;
    // 止まった 場所から 一番 近い ふちまで（近いと 次の 番に 押し出されやすい）
    const endClear = game.edgeClearance(hx + best.ux * Math.min(coast, room), hy + best.uy * Math.min(coast, room));
    // はずれた とき（相手に 当たらず そのまま すべる）
    const missFall = slide(v, myPhys.frictionAir, myDecel, Infinity, myPhys.roll).dist - game.distanceToEdge(my.x, my.y, best.ux, best.uy);
    return { hitFall, missFall, endClear };
  };
  return { strength, fallAt };
}

/**
 * つよい CPU：相手ごと・押し出す 強さ ごとに ためして、自分が 落ちにくい 手を えらぶ。
 * 安全な 手が ない ときは、落ちない ところまで 弱めて 弾く
 */
function pickSafeShot(game, me, cfg) {
  const safe = cfg.safeRoom ?? 30;
  let pick = null;
  for (const cand of targetList(game, me)) {
    for (const margin of [cfg.pushMargin, 10]) {
      const s = shotFor(game, me, cand, margin);
      const f = s.fallAt(s.strength);
      // 落ちる 手は 大きく 後回し・はずれたら 落ちる 手も 少し 後回し
      const cost = cand.score + (f.hitFall > -safe ? 2000 + f.hitFall : 0) + (f.missFall > 0 ? 150 : 0) + (margin < cfg.pushMargin ? 20 : 0)
        + (cfg.endWeight ?? 0) * Math.max(0, (cfg.endSafe ?? 150) - f.endClear); // 止まる 場所が ふちに 近い 手も 後回し
      if (!pick || cost < pick.cost) pick = { cand, s, cost, f };
    }
  }
  if (!pick) return null;
  let strength = pick.s.strength;
  // それでも 落ちそうなら、落ちない ところまで 弱める（相手は 落ちなくても いい）
  if (pick.f.hitFall > -safe) {
    let lo = 0.25;
    let hi = Math.min(1, strength);
    for (let k = 0; k < 14; k++) {
      const mid = (lo + hi) / 2;
      if (pick.s.fallAt(mid).hitFall > -safe) hi = mid;
      else lo = mid;
    }
    strength = lo;
  }
  return { best: pick.cand, strength };
}

/**
 * レイド：予告された 技に まきこまれる 場所に いたら、安全な 場所へ 逃げる 弾き方（逃げない ときは null）。
 * 気づくか どうかは cfg.dodge の 確率
 */
function raidDodge(game, me, cfg) {
  const raid = game.raid;
  if (!raid || raid.isBoss(me)) return null;
  const my = game.erasers[me].body.position;
  const ph = game.getEraserPhysics(me);
  if (!raid.inDanger(my.x, my.y, ph.extent) || Math.random() > (cfg.dodge ?? 0.6)) return null;
  const decel = PHYSICS.kineticDecel * game.desk.frictionScale * (ph.brake ?? 1);
  const walls = game.getState().erasers.filter((e) => e.alive && e.playerIndex !== me);
  let pick = null;
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    for (const st of [0.3, 0.4, 0.5, 0.65, 0.8, 1]) {
      const d = slide(ph.speedOf(st), ph.frictionAir, decel, Infinity, ph.roll).dist;
      const x = my.x + ux * d;
      const y = my.y + uy * d;
      if (game.distanceToEdge(my.x, my.y, ux, uy) < d + 50 || raid.inDanger(x, y, ph.extent + 12)) continue;
      // とちゅうで だれかに ぶつかる 道は だめ
      if (walls.some((o) => pointSegDist(o.x, o.y, my.x, my.y, x, y) < ph.extent + eraserExtent(o.def) * o.size)) continue;
      const cost = d - Math.min(140, game.edgeClearance(x, y)); // 近くて、ふちから はなれた 所
      if (!pick || cost < pick.cost) pick = { ux, uy, st, cost };
    }
  }
  if (!pick) return null;
  const ang = Math.atan2(pick.uy, pick.ux) + (rand(cfg.angleErrorDeg) * Math.PI) / 180;
  const rev = game.isReversed(me) ? -1 : 1;
  return { dirX: Math.cos(ang) * rev, dirY: Math.sin(ang) * rev, strength: pick.st, spin: 0, target: -1 };
}

/**
 * カーブ（動いている あいだに 曲げる）の CPU の 曲げ方。動いている あいだ 毎コマ 呼ぶ
 *   カードの カーブ：当たるまでは 向きだけ 相手へ 合わせる（加速は しない）。
 *                    当たった あと・通りすぎた あとは、落ちそうなら ブレーキ（前は 追いかけ続けて 自分が 落ちていた）
 *   とくせいの カーブ（ソフトメン・カーリン）：ねらった 相手の ほうへ（前と 同じ）
 */
export function cpuSteer(game, me, targetIndex = -1) {
  if (!game.canSteer(me)) return;
  const st = game.getState();
  const aimed = targetIndex >= 0 && st.erasers[targetIndex]?.alive ? st.erasers[targetIndex] : null;
  const t = aimed || pickTarget(game, me)?.t;
  const p = game.erasers[me].body.position;
  if (game.turn.curve.turnsLeft != null || game.turn.curve.brush) {
    if (t) game.steer(me, t.x - p.x, t.y - p.y);
    return;
  }
  const v = game.erasers[me].body.velocity;
  const sp = Math.hypot(v.x, v.y);
  if (sp < 0.3) return game.steer(me, 0, 0);
  const ux = v.x / sp;
  const uy = v.y / sp;
  const dx = t ? t.x - p.x : 0;
  const dy = t ? t.y - p.y : 0;
  const D = Math.hypot(dx, dy) || 1;
  if (game.turn.hitFoe || !t || dx * ux + dy * uy <= 0) {
    // 止まるまでに 進む きょりが ふちまでより 長い → 進む 向きと 逆に ブレーキ
    const room = game.distanceToEdge(p.x, p.y, ux, uy);
    const stop = (sp * sp) / (2 * PHYSICS.kineticDecel * game.desk.frictionScale);
    return stop > room - 50 ? game.steer(me, -ux, -uy) : game.steer(me, 0, 0);
  }
  // 進む 向きと 相手の 向きの ずれ（外積）。ほぼ まっすぐなら 何も しない
  const cross = (ux * dy - uy * dx) / D;
  if (Math.abs(cross) < 0.04) return game.steer(me, 0, 0);
  const s = Math.sign(cross);
  game.steer(me, -uy * s, ux * s);
}

export function planCpuShot(game, me, cfg) {
  const away = raidDodge(game, me, cfg);
  if (away) return away;
  let best;
  let strength;
  if (cfg.safe) {
    const p = pickSafeShot(game, me, cfg);
    if (!p) return { dirX: 1, dirY: 0, strength: 0.3 };
    ({ best, strength } = p);
  } else {
    best = pickTarget(game, me);
    if (!best) return { dirX: 1, dirY: 0, strength: 0.3 };
    strength = shotFor(game, me, best, cfg.pushMargin).strength;
  }
  strength *= 1 + rand(cfg.powerError);
  strength = Math.max(0.25, Math.min(1, strength));

  // クリアン（すけすけ）は見えにくいので、ねらいがズレる
  // 見えにくい相手は ねらいが ズレる（完全に 見えないときは もっと）
  let blur = best.t.effects.clear ? (best.t.trait?.clearAlpha === 0 ? 22 : best.t.def.trait?.aimErrorDeg ?? 14) : 0;
  if (best.t.effects.invisible) blur = Math.max(blur, 22); // とうめい（カード）
  if (best.t.effects.steamy) blur = Math.max(blur, best.t.def.trait?.aimErrorDeg ?? 12); // ミソシルの 湯気
  if (game.isBlackout()) blur += 18; // ていでんで くらい
  if (game.erasers[me].inked) blur += 10; // ハゴイタンの 墨で ねらいの線が 見えない
  const ang = Math.atan2(best.uy, best.ux) + (rand(cfg.angleErrorDeg + blur) * Math.PI) / 180;
  // さかさま：反対に飛ぶと わかっているので、反対に ひっぱる
  const rev = game.isReversed(me) ? -1 : 1;
  let dirX = Math.cos(ang) * rev;
  let dirY = Math.sin(ang) * rev;
  // ショウジョウヅツ：ねらった向きに 進めないときは、そっと弾いて 向きを かえる
  if (game.erasers[me].def.trait?.id === 'tube') {
    const [ax, ay] = game.aimDir(me, dirX, dirY);
    const cos = (ax * dirX + ay * dirY) / ((Math.hypot(ax, ay) * Math.hypot(dirX, dirY)) || 1);
    if (cos < 0.97) strength = Math.min(strength, 0.28);
  }
  let spin = rand(cfg.spin ?? 0);
  // ナイトン（L字）・ブーメ（弧）：曲がって 当たるように ねらいなおす
  const mt = game.erasers[me].def.trait;
  if ((mt?.id === 'knight' || mt?.id === 'boomerang') && !game.isReversed(me)) {
    const err = ang - Math.atan2(best.uy, best.ux); // ねらいの ずれは そのまま
    const mp = game.erasers[me].body.position;
    const tx = best.t.x - mp.x;
    const ty = best.t.y - mp.y;
    const D = Math.hypot(tx, ty) || 1;
    const base = Math.atan2(ty, tx);
    // 曲がる向き：机の まんなかに 近い ほうを とおる
    const sideScore = (sd, off) => {
      const a = base - sd * off;
      const cx = mp.x + Math.cos(a) * Math.min(D, mt.leg ?? 110);
      const cy = mp.y + Math.sin(a) * Math.min(D, mt.leg ?? 110);
      return -Math.hypot(cx, cy);
    };
    if (mt.id === 'knight') {
      const leg = mt.leg ?? 110;
      if (D > leg + 10) {
        const b = Math.sqrt(D * D - leg * leg);
        const off = Math.atan2(b, leg);
        const sd = sideScore(1, off) >= sideScore(-1, off) ? 1 : -1;
        const a = base - sd * off + err;
        dirX = Math.cos(a);
        dirY = Math.sin(a);
        strength = Math.min(1, strength * ((leg + b) / D) * 1.05);
        spin = sd * 0.3;
      }
    } else {
      // 円の 直径が 相手までの きょりより 少し 大きくなる 強さを さがす
      let lo = 0.25;
      let hi = 1;
      for (let k = 0; k < 14; k++) {
        const mid = (lo + hi) / 2;
        if (game.boomRadius(me, mid) * 2 >= D * 1.15) hi = mid;
        else lo = mid;
      }
      strength = hi;
      const R = game.boomRadius(me, strength);
      const off = Math.asin(Math.min(1, D / (2 * R)));
      const sd = sideScore(1, off) >= sideScore(-1, off) ? 1 : -1;
      const a = base - sd * off + err;
      dirX = Math.cos(a);
      dirY = Math.sin(a);
      spin = sd * 0.3;
    }
  }
  return { dirX, dirY, strength, spin, target: best.t.playerIndex };
}

/**
 * せきがえ（CPU）：自分は まんなか、相手は ふちの近く（ゆるされる ぎりぎり）に ならべる
 * @returns {{ seats: Array<{pid, x, y}> } | null}
 */
function planSeats(game, me) {
  const margin = (game.players[me].card.def.params?.edgeMargin ?? 60) + 6;
  const seats = [];
  const tryPlace = (pid, cands) => {
    for (const q of cands) {
      if (game.validateSeat(pid, q.x, q.y, seats, margin - 6).ok) {
        seats.push({ pid, x: q.x, y: q.y });
        return true;
      }
    }
    return false;
  };
  const ring = (r, n, off = 0) => Array.from({ length: n }, (_, k) => {
    const a = off + (k / n) * Math.PI * 2;
    return { x: Math.cos(a) * r, y: Math.sin(a) * r };
  });
  // 机の上の、ふちから margin くらいの点（ぐるっと）
  const nearEdge = [];
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    for (let r = 600; r > 0; r -= 6) {
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (game.edgeClearance(x, y) >= margin) {
        nearEdge.push({ x, y });
        break;
      }
    }
  }
  nearEdge.sort(() => Math.random() - 0.5);
  for (const pid of game.seatOrder(me)) {
    const piece = game.pieceByPid(pid);
    const mine = piece.playerIndex === me;
    const ok = mine
      ? tryPlace(pid, [{ x: 0, y: 0 }, ...ring(70, 8), ...ring(130, 12)])
      : tryPlace(pid, nearEdge);
    if (!ok) return null;
  }
  return { seats };
}

/** パカッターが分かれているとき、どっちのかけらで弾くか決める（えらんだほうがメインになる） */
export function chooseCpuPiece(game, me) {
  const extras = game.extrasOf(me);
  if (!extras.length) return;
  let bestPiece = null;
  let bestScore = Infinity;
  for (const piece of [game.erasers[me], ...extras]) {
    const from = { x: piece.body.position.x, y: piece.body.position.y };
    const t = pickTarget(game, me, from);
    if (t && t.score < bestScore) {
      bestScore = t.score;
      bestPiece = piece;
    }
  }
  if (bestPiece && bestPiece !== game.erasers[me]) game.selectPiece(me, bestPiece);
}

/**
 * このターンにカードを使うか決める。使わないなら null、使うなら useCard に渡す params
 */
export function planCpuCard(game, me, cfg) {
  if (!game.canUseCard(me)) return null;
  const def = game.players[me].card.def;
  const st = game.getState();
  const my = st.erasers[me];
  const best = pickTarget(game, me);
  if (!best) return null;
  const opp = best.t;
  const myEdge = game.edgeClearance(my.x, my.y);
  const oppEdge = game.edgeClearance(opp.x, opp.y);
  const chance = () => Math.random() < cfg.cardChance;
  const ok = (params) => (game.validatePlacement(def.place, params, me, def).ok ? params : null);

  if (game.raid && def.id === 'quake') return null; // レイド：味方まで ゆらして しまう

  switch (def.id) {
    case 'hold':
      return {}; // 使うまで ずっと 残るので、すぐ 使う
    case 'anchor':
    case 'grip':
      // 自分がふちに近いときに守る
      return myEdge < 110 ? {} : null;
    case 'okawari':
      return {}; // いつ使っても得
    case 'fan': {
      // 近くに、ふちぎわの相手がいるときに ふきとばす
      const range = def.params?.range ?? 380;
      const hit = st.erasers.some(
        (t) => t.alive && game.isFoe(t.playerIndex, me) &&
          Math.hypot(t.x - my.x, t.y - my.y) < range * 0.7 && game.edgeClearance(t.x, t.y) < 130,
      );
      return hit ? {} : null;
    }
    case 'swap': {
      // 自分のほうがふちに近いときだけ入れかえる（クロケシのガードには使えない）
      const ok2 = game.opponentsOf(me, 'swap').includes(opp.playerIndex);
      return ok2 && myEdge < oppEdge - 40 ? { target: opp.playerIndex } : null;
    }
    case 'skip': {
      const opps = game.opponentsOf(me, 'skip');
      if (!opps.length) return null;
      return chance() ? { target: opps.includes(opp.playerIndex) ? opp.playerIndex : opps[0] } : null;
    }
    case 'barrier':
    case 'ruler': {
      if (myEdge > 140 && !chance()) return null;
      // 自分の「一番近いふち」側にえんぴつを置いて落ちにくくする
      const d = nearestEdgeDir(game.desk, my.x, my.y);
      const off = game.extentOf(me) + (def.params?.width ?? 14) / 2 + 15;
      return ok({ x: my.x + d.x * off, y: my.y + d.y * off, angle: Math.atan2(d.y, d.x) + Math.PI / 2 });
    }
    case 'wax':
      // 相手の足もとをつるつるに
      return chance() ? ok({ x: opp.x, y: opp.y }) : null;
    case 'teleport': {
      // 相手の「ふちと反対側」にワープして、ふちに向かって押し出す
      const d = nearestEdgeDir(game.desk, opp.x, opp.y);
      for (const back of [70, 50, 95, 120]) {
        const dist = game.extentOf(me) + game.extentOf(opp.playerIndex) + back;
        const p = ok({ x: opp.x - d.x * dist, y: opp.y - d.y * dist });
        if (p) return p;
      }
      return null;
    }
    // ---- 2026-11-08 のカード ----
    case 'cushion':
    case 'pencase':
      // 自分が ふちに近いときに使う
      return myEdge < 130 || chance() ? {} : null;
    case 'extralife':
    case 'roulette':
      return {}; // いつ使っても得
    case 'center':
      return myEdge < 120 ? {} : null;
    case 'rewind': {
      // いまの場所が あぶなくて、まえの場所が 安全なとき
      const q = game.erasers[me].prevTurnPos;
      if (!q || myEdge > 110 || game.edgeClearance(q.x, q.y) < myEdge + 40) return null;
      return game.validatePlacement('eraser', q, me, { params: { edgeMargin: 1 } }).ok ? {} : null;
    }
    case 'crumbs':
      // 自分のまわりに まいて、ぶつかってくる相手を おそくする
      return myEdge < 160 || chance() ? ok({ x: my.x, y: my.y }) : null;
    case 'reverse':
    case 'shrinkbeam': {
      const opps = game.opponentsOf(me, def.id);
      if (!opps.length || !chance()) return null;
      return { target: opps.includes(opp.playerIndex) ? opp.playerIndex : opps[0] };
    }
    case 'thief': {
      const opps = game.opponentsOf(me, 'thief');
      return opps.length ? { target: opps[0] } : null;
    }
    case 'shuffle':
      return myEdge < oppEdge - 40 ? {} : null;
    case 'blackhole': {
      // 相手が まんなかの近くにいて、自分は はなれているとき
      const R = def.params?.range ?? 190;
      const meFar = Math.hypot(my.x, my.y) > R + 40;
      const oppNear = st.erasers.some((t) => t.alive && game.isFoe(t.playerIndex, me) && Math.hypot(t.x, t.y) < R * 0.8);
      return meFar && oppNear ? {} : null;
    }
    case 'seating':
      return planSeats(game, me);
    case 'tameuchi':
      // ねらえる相手が遠いときに ためる
      return best.D > 260 && chance() ? {} : null;
    case 'jump': {
      // 手前に 飛びこえる ものが あって、ねらう 相手は 着地より 先に いるときだけ（前は 相手まで 飛びこえていた）
      const shot = planCpuShot(game, me, cfg);
      const ph = game.getEraserPhysics(me);
      const decel = PHYSICS.kineticDecel * game.desk.frictionScale * (ph.brake ?? 1);
      let v = ph.speedOf(shot.strength);
      let fly = 0;
      for (let ms = 0; ms < (def.params?.airMs ?? 420) && v > 0; ms += PHYSICS.timeStep) {
        v = Math.max(0, v - decel) * (1 - ph.frictionAir);
        fly += v;
      }
      const oppExt = eraserExtent(opp.def) * opp.size;
      if (best.D - ph.extent - oppExt < fly + 8) return null;
      const meE = game.erasers[me];
      const inWay = (x, y, ext) => {
        const along = (x - my.x) * best.ux + (y - my.y) * best.uy;
        const side = Math.abs((x - my.x) * best.uy - (y - my.y) * best.ux);
        return along > 0 && along < fly && side < ph.extent + ext;
      };
      const blocked =
        [...game.erasers, ...game.extras].some((o) => o.alive && o !== meE && Math.hypot(o.body.position.x - opp.x, o.body.position.y - opp.y) > 2 &&
          inWay(o.body.position.x, o.body.position.y, game.pieceExtent(o))) ||
        game.junk.some((j) => j.alive && j.body && inWay(j.body.position.x, j.body.position.y, Math.hypot(j.w, j.h) / 2)) ||
        game.pencils.some((pc) => {
          if (!pc.alive) return false;
          const [a, b] = game._pencilEnds(pc);
          return pointSegDist(a.x, a.y, my.x, my.y, my.x + best.ux * fly, my.y + best.uy * fly) < ph.extent ||
            pointSegDist(b.x, b.y, my.x, my.y, my.x + best.ux * fly, my.y + best.uy * fly) < ph.extent ||
            pointSegDist(my.x + best.ux * fly * 0.5, my.y + best.uy * fly * 0.5, a.x, a.y, b.x, b.y) < fly * 0.5 && segCross(my.x, my.y, my.x + best.ux * fly, my.y + best.uy * fly, a.x, a.y, b.x, b.y);
        });
      return blocked ? {} : null;
    }
    case 'curve':
    case 'rapid':
    case 'big':
    case 'quake':
    case 'hazure':
    default:
      return chance() ? {} : null;
  }
}

/**
 * カーリングの CPU：どこへ どの 強さで 弾くか。
 * 1. 相手の 消しゴムが 高い 点の ところに いて、道が あいて いれば、はじき出す（強さごとの 確率 takeout）
 * 2. そうで なければ、まとの 中で「道が あいて いて・だれも いない」いちばん 点の 高い 場所へ 止める
 * 3. 少しだけ、向きと 強さを ずらす（config/curling.js の cpu）
 */
export function planCurlingShot(game, me, level = 'normal', { jump = false } = {}) {
  const C = CURLING.cpu[level] || CURLING.cpu.normal;
  const sheet = game.desk.curling;
  const my = game.erasers[me].body.position;
  const phys = game.getEraserPhysics(me);
  const decel = PHYSICS.kineticDecel * game.desk.frictionScale * (phys.brake ?? 1);
  const speedFor = (d) => search((v) => slide(v, phys.frictionAir, decel, Infinity, phys.roll).dist >= d);
  const stones = game.curling.stones().map((e) => ({
    x: e.body.position.x, y: e.body.position.y, pi: e.playerIndex, r: game.pieceExtent(e), pts: game.curling.pointsOf(e),
  }));
  const R = phys.extent;
  // (tx, ty) まで、とちゅうで だれにも 当たらずに 行けるか（skip は 数えない。ジャンプの カードを 使う ときは 手前の 消しゴムを 飛びこえる）
  const over = jump ? CURLING.cpu.jumpOver ?? 30 : -Infinity;
  const open = (tx, ty, skip = null) => stones.every((o) => o === skip || o.x < over || pointSegDist(o.x, o.y, my.x, my.y, tx, ty) > (o.r + R) * 0.8);
  const { x: cx, y: cy } = sheet.house;

  let tx = cx;
  let ty = cy;
  let dist;
  let takeout = false;
  let value = 0; // ねらった 場所の 点（カードを 使うか 決める ときに くらべる）
  // 1. 相手を はじき出す
  const foe = stones
    .filter((o) => o.pi !== me && o.pts >= 2 && open(o.x, o.y, o))
    .sort((a, b) => b.pts - a.pts || Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))[0];
  if (foe && Math.random() < C.takeout) {
    tx = foe.x;
    ty = foe.y;
    takeout = true;
    value = foe.pts;
    dist = Math.hypot(tx - my.x, ty - my.y) + 230; // 当たった あとも 相手を 外へ 出す いきおいを 残す
  } else {
    // 2. 止める 場所：まん中から 外へ、順に さがす
    const spots = [[0, 0]];
    for (const rad of [30, 62, 96, 128]) for (let k = 0; k < 8; k++) spots.push([Math.cos((k * Math.PI) / 4) * rad, Math.sin((k * Math.PI) / 4) * rad]);
    let best = null;
    for (const [dx, dy] of spots) {
      const x = cx + dx;
      const y = cy + dy;
      const free = stones.every((o) => Math.hypot(o.x - x, o.y - y) > (o.r + R) * 0.9);
      if (!free || !open(x, y)) continue;
      // 点が 高い 場所を。同じ 点なら、輪の まん中に 近い ほう（少し ずれても 点が 下がりにくい）
      const score = stonePoints(sheet, x, y) * 100 - Math.hypot(dx, dy) * 0.3;
      if (!best || score > best.score) best = { x, y, score };
    }
    if (best) {
      tx = best.x;
      ty = best.y;
      value = stonePoints(sheet, tx, ty);
    }
    dist = Math.hypot(tx - my.x, ty - my.y);
  }
  const ang = Math.atan2(ty - my.y, tx - my.x) + (rand(C.angleDeg) * Math.PI) / 180;
  const strength = Math.max(0.2, Math.min(1, phys.strengthOf(speedFor(dist)) * (1 + rand(C.power))));
  return { dirX: Math.cos(ang), dirY: Math.sin(ang), strength, spin: 0, tx, ty, takeout, value };
}

/**
 * カーリングの CPU の 1回の 番：カードを 使うか と、どう 弾くか。
 * カードは 1エンドに 1回だけ なので、きく 場面まで とって おく（その エンドの 最後の 1こでは かならず 使う）
 *   貫き・クッション … 相手を はじき出す 手の とき
 *   ジャンプ … 手前の 消しゴムを 飛びこえると、もっと 点の 高い 場所へ とどく とき（はじき出す 手では 使わない。相手まで 飛びこえて しまう）
 *   ほか（カーブ・ビッグ・ちびっこ・滑り止め・筆箱）… いつ 使っても 同じ なので、のこりの 中から 同じ 確率で
 * @returns {{ card: boolean, shot: object }} shot は planCurlingShot の 答え
 */
export function planCurlingTurn(game, me, level = 'normal') {
  const shot = planCurlingShot(game, me, level);
  if (!game.canUseCard(me)) return { card: false, shot };
  const id = game.players[me].card.def.id;
  const left = game.curling.left(me); // この 1こも 入れた のこり
  const last = left <= 1;
  if (id === 'jump') {
    const over = planCurlingShot(game, me, level, { jump: true });
    if (!over.takeout && over.value > (shot.takeout ? 0 : shot.value)) return { card: true, shot: over };
    return { card: last && !shot.takeout, shot };
  }
  if (id === 'pierce' || id === 'cushion') return { card: shot.takeout || last, shot };
  return { card: last || Math.random() < 1 / left, shot };
}

/**
 * カーリングの CPU の カーブ：ねらった 場所 (tx, ty) へ 寄せる。
 * stop（そこで 止めたい＝まとに 置く 手）の ときは、行きすぎそうなら ブレーキを かける。毎コマ 呼ぶ
 */
export function cpuSteerTo(game, me, tx, ty, stop = true) {
  if (!game.canSteer(me)) return;
  const b = game.erasers[me].body;
  const sp = Math.hypot(b.velocity.x, b.velocity.y);
  if (sp < 0.3) return game.steer(me, 0, 0);
  const ux = b.velocity.x / sp;
  const uy = b.velocity.y / sp;
  const dx = tx - b.position.x;
  const dy = ty - b.position.y;
  const D = Math.hypot(dx, dy) || 1;
  const ahead = dx * ux + dy * uy; // ねらった 場所まで、あと どれだけ 前か
  if (ahead <= 0) return stop ? game.steer(me, -ux, -uy) : game.steer(me, 0, 0); // 通りすぎた
  const cross = (ux * dy - uy * dx) / D; // 進む 向きと ねらいの ずれ
  if (Math.abs(cross) > 0.04) {
    const s = Math.sign(cross);
    return game.steer(me, -uy * s, ux * s);
  }
  if (!stop) return game.steer(me, 0, 0);
  const phys = game.getEraserPhysics(me);
  const room = slide(sp, phys.frictionAir, PHYSICS.kineticDecel * game.desk.frictionScale * (phys.brake ?? 1), Infinity, phys.roll).dist; // この まま すべる きょり
  return room > ahead + 6 ? game.steer(me, -ux, -uy) : game.steer(me, 0, 0);
}
