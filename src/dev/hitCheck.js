// 開発用の 道具：消しゴムの「絵」と「当たり判定の 形」を くらべる（ゲームには 入らない）
//
// 使い方（開発サーバーの ページで、ブラウザの コンソールから）：
//   const hc = await import('/src/dev/hitCheck.js');
//   hc.report()            … 119こを 測って、ずれが 大きい 順に 出す
//   hc.sheet(['usagi'])    … 絵の 上に 当たり判定を 重ねて 見る（赤の 点線＝もとの 形・青＝今の 当たり判定）
//   hc.table()             … src/config/hitShapes.js に 入れる 表を 作る
//
// 考え方：絵の いちばん 外がわを 輪ゴムで ぐるっと かこんだ 形（凸包）を 当たり判定に する。
// ひも・リボンの ような 細い ところ（THIN より 細い）は 当たらない ことに する。

import { drawEraser, shapePath } from '../render/drawEraser.js';
import { ERASERS } from '../config/erasers.js';
import { BOSSES } from '../config/raid.js';
import { outlineOf } from '../logic/geometry.js';

// 測る 相手：消しゴム 全部と レイドの ボス
const ALL = [...ERASERS, ...BOSSES.map((b) => b.eraser)];

export const THIN = 2.5; // これの 2倍より 細い ところは 当たり判定に 入れない（px）
export const LIMIT = 3; // もとの 形との ずれが これより 大きい ものだけ 表に 入れる（px）
const ALPHA = 70; // これより うすい ところは 絵が ない ことに する

function grid(def) {
  const s = def.shape;
  const ext = s.type === 'rect' ? Math.hypot(s.w, s.h) / 2 : s.radius;
  const half = ext * 1.9 + 16; // 絵が 形から はみ出して いても 入る 広さ
  const K = Math.max(1.5, Math.min(4, 380 / half)); // 1px を 何ますに するか
  const N = Math.ceil(half * K) * 2;
  return { K, N, C: N / 2 };
}

function maskOf(g, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = g.N;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.translate(g.C, g.C);
  x.scale(g.K, g.K);
  draw(x);
  const d = x.getImageData(0, 0, g.N, g.N).data;
  const m = new Uint8Array(g.N * g.N);
  for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > ALPHA ? 1 : 0;
  return m;
}

// m が 1 の ますまでの きょり（ます）
function dist(m, N) {
  const d = new Float32Array(N * N);
  for (let i = 0; i < d.length; i++) d[i] = m[i] ? 0 : 1e9;
  const a = 1;
  const b = Math.SQRT2;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      let v = d[i];
      if (x > 0) v = Math.min(v, d[i - 1] + a);
      if (y > 0) {
        v = Math.min(v, d[i - N] + a);
        if (x > 0) v = Math.min(v, d[i - N - 1] + b);
        if (x < N - 1) v = Math.min(v, d[i - N + 1] + b);
      }
      d[i] = v;
    }
  }
  for (let y = N - 1; y >= 0; y--) {
    for (let x = N - 1; x >= 0; x--) {
      const i = y * N + x;
      let v = d[i];
      if (x < N - 1) v = Math.min(v, d[i + 1] + a);
      if (y < N - 1) {
        v = Math.min(v, d[i + N] + a);
        if (x < N - 1) v = Math.min(v, d[i + N + 1] + b);
        if (x > 0) v = Math.min(v, d[i + N - 1] + b);
      }
      d[i] = v;
    }
  }
  return d;
}

const inv = (m) => m.map((v) => (v ? 0 : 1));

// 穴を うめる（クリップ・はさみの 持つ ところの ような 輪は、中まで つまった 形として あつかう）
function fill(m, N) {
  const out = new Uint8Array(m.length); // 外から たどれる ます
  const st = [];
  const push = (i) => {
    if (!m[i] && !out[i]) {
      out[i] = 1;
      st.push(i);
    }
  };
  for (let k = 0; k < N; k++) {
    push(k);
    push((N - 1) * N + k);
    push(k * N);
    push(k * N + N - 1);
  }
  while (st.length) {
    const i = st.pop();
    const x = i % N;
    if (x > 0) push(i - 1);
    if (x < N - 1) push(i + 1);
    if (i >= N) push(i - N);
    if (i < N * (N - 1)) push(i + N);
  }
  return out.map((v) => (v ? 0 : 1));
}

// 細い ところを 取る（けずって から ふくらませる）
function open(m, N, r) {
  const dOut = dist(inv(m), N); // 外までの きょり
  const core = new Uint8Array(m.length);
  for (let i = 0; i < m.length; i++) core[i] = m[i] && dOut[i] > r ? 1 : 0;
  const dCore = dist(core, N);
  const o = new Uint8Array(m.length);
  for (let i = 0; i < m.length; i++) o[i] = m[i] && dCore[i] <= r + 0.5 ? 1 : 0;
  return o;
}

// 凸包（輪ゴムで かこんだ 形）。画面の 時計回りで 返す
function hullOf(m, g) {
  const pts = [];
  for (let y = 0; y < g.N; y++) {
    let x0 = -1;
    let x1 = -1;
    for (let x = 0; x < g.N; x++) {
      if (m[y * g.N + x]) {
        if (x0 < 0) x0 = x;
        x1 = x;
      }
    }
    if (x0 >= 0) {
      // ますの 4すみを 入れる（ますの はしまでが 絵）
      pts.push([x0, y], [x0, y + 1], [x1 + 1, y], [x1 + 1, y + 1]);
    }
  }
  pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  const h = lower.slice(0, -1).concat(upper.slice(0, -1)).map(([x, y]) => [(x - g.C) / g.K, (y - g.C) / g.K]);
  return h;
}

// 角を へらす：となりどうしを 結んだ 線から ほとんど はなれて いない 角を、近い ものから 取る
function simplify(h, tol = 0.35, max = 18) {
  const pts = h.slice();
  const dev = (i) => {
    const n = pts.length;
    const a = pts[(i + n - 1) % n];
    const p = pts[i];
    const b = pts[(i + 1) % n];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / l;
  };
  for (;;) {
    if (pts.length <= 5) break;
    let bi = -1;
    let bd = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const d = dev(i);
      if (d < bd) {
        bd = d;
        bi = i;
      }
    }
    if (bd > tol && pts.length <= max) break;
    pts.splice(bi, 1);
  }
  return pts.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
}

function polyPath(ctx, pts) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

/** 今の 当たり判定の 形を なぞる（外形の 表に あれば それ・なければ もとの 形） */
export function hitPath(ctx, def, state = null) {
  const h = outlineOf(def, state);
  if (h) polyPath(ctx, h);
  else shapePath(ctx, def.shape);
}

// 状態で 絵が 変わる 消しゴム（カバーが 外れる・パーツが 取れる）：どの 状態が あるか
function statesOf(def) {
  const t = def.trait || {};
  if (t.id === 'cover') return { by: 'covered', list: [true, false] };
  if (t.id === 'parts' || t.id === 'daruma') {
    const n = t.count ?? 3;
    return { by: 'parts', list: Array.from({ length: n + 1 }, (_, i) => n - i) };
  }
  return null;
}

/** 1こ 測る。base＝もとの 形（hull を 見ない）、hull＝絵から 作った 形 */
export function measure(def, { thin = THIN, tv = null } = {}) {
  const g = grid(def);
  const base = { ...def.shape, hull: undefined };
  const A = maskOf(g, (x) => drawEraser(x, { ...def, shape: base }, 0, 0, 0, { shadow: false, tv }));
  const S = maskOf(g, (x) => {
    shapePath(x, base);
    x.fillStyle = '#000';
    x.fill();
  });
  const O = open(fill(A, g.N), g.N, thin * g.K);
  const hull = simplify(hullOf(O, g));
  const H = maskOf(g, (x) => {
    polyPath(x, hull);
    x.fillStyle = '#000';
    x.fill();
  });
  const cmp = (P, Q) => {
    // P＝くらべる 形、Q＝基準。out＝P が Q から はみ出す いちばん 大きい きょり、in＝Q の 中で P が とどかない きょり
    const dQ = dist(Q, g.N);
    const dP = dist(P, g.N);
    let out = 0;
    let inn = 0;
    for (let i = 0; i < P.length; i++) {
      if (P[i] && !Q[i] && dQ[i] > out) out = dQ[i];
      if (Q[i] && !P[i] && dP[i] > inn) inn = dP[i];
    }
    return [+(out / g.K).toFixed(1), +(inn / g.K).toFixed(1)];
  };
  const [artOut, shapeOver] = cmp(H, S); // 絵（の 凸包）が もとの 形から はみ出す・もとの 形が 絵より 大きい
  const now = outlineOf(def, tv);
  const cur = now
    ? maskOf(g, (x) => {
        polyPath(x, now);
        x.fillStyle = '#000';
        x.fill();
      })
    : S;
  const [nowOut, nowOver] = cmp(H, cur); // 今の 当たり判定との ずれ
  let cx = 0;
  let cy = 0;
  let n = 0;
  for (let y = 0; y < g.N; y++) {
    for (let x = 0; x < g.N; x++) {
      if (H[y * g.N + x]) {
        cx += x;
        cy += y;
        n++;
      }
    }
  }
  const nS = S.reduce((t, v) => t + v, 0);
  return {
    id: def.id,
    name: def.name,
    hull,
    artOut,
    shapeOver,
    nowOut,
    nowOver,
    area: +(n / nS).toFixed(2), // もとの 形の 何倍の 広さか
    centre: [+((cx / n - g.C) / g.K).toFixed(1), +((cy / n - g.C) / g.K).toFixed(1)],
  };
}

/** 全部 測る。状態で 絵が 変わる ものは 状態ごとに 1行（state に 入る） */
export function measureAll(opt, list = ALL) {
  const rows = [];
  for (const def of list) {
    const st = statesOf(def);
    if (!st) rows.push(measure(def, opt));
    else for (const v of st.list) rows.push({ ...measure(def, { ...opt, tv: { [st.by]: v } }), by: st.by, state: v });
  }
  return rows;
}

/** ずれが 大きい 順の 一覧（文字） */
export function report(opt) {
  const rows = measureAll(opt).sort((a, b) => Math.max(b.nowOut, b.nowOver) - Math.max(a.nowOut, a.nowOver));
  return rows
    .map((r) => `${r.id}${r.by ? `（${r.by}=${r.state}）` : ''} ${r.name}: 今の ずれ 外${r.nowOut} 内${r.nowOver}（もとの 形とは 外${r.artOut} 内${r.shapeOver}）広さ×${r.area} 角${r.hull.length}`)
    .join('\n');
}

/** hitShapes.js に 入れる 表（もとの 形との ずれが LIMIT より 大きい ものだけ。skip の id は 入れない） */
export function table({ skip = [], limit = LIMIT, ...opt } = {}) {
  const all = measureAll(opt).filter((r) => !skip.includes(r.id));
  const over = new Set(all.filter((r) => Math.max(r.artOut, r.shapeOver) > limit).map((r) => r.id));
  const pts = (h) => `[${h.map(([x, y]) => `[${x}, ${y}]`).join(', ')}]`;
  const out = [];
  for (const id of over) {
    const rows = all.filter((r) => r.id === id);
    if (!rows[0].by) out.push(`  '${id}': ${pts(rows[0].hull)},`);
    else {
      out.push(`  '${id}': {\n    by: '${rows[0].by}',\n    first: '${rows[0].state}',\n    states: {\n${rows.map((r) => `      '${r.state}': ${pts(r.hull)},`).join('\n')}\n    },\n  },`);
    }
  }
  return out.join('\n');
}

/** 絵の 上に 当たり判定を 重ねて 見る */
export function sheet(ids, { scale = 1.5, cols = 6, cell = 150, hulls = null, tvs = null } = {}) {
  document.getElementById('__sheet')?.remove();
  const W = innerWidth;
  const cw = Math.floor(W / cols);
  const rowsN = Math.ceil(ids.length / cols);
  const c = document.createElement('canvas');
  c.id = '__sheet';
  c.width = W * 2;
  c.height = rowsN * cell * 2;
  c.style.cssText = `position:fixed;left:0;top:0;width:${W}px;height:${rowsN * cell}px;z-index:99999;background:#f4efe4`;
  document.body.appendChild(c);
  const x = c.getContext('2d');
  x.scale(2, 2);
  ids.forEach((id, i) => {
    const def = ALL.find((e) => e.id === id);
    if (!def) return;
    const cx = (i % cols) * cw + cw / 2;
    const cy = Math.floor(i / cols) * cell + cell / 2 + 8;
    x.save();
    x.translate(cx, cy);
    x.scale(scale, scale);
    const tv = tvs?.[i] ?? null;
    drawEraser(x, def, 0, 0, 0, { shadow: false, tv });
    shapePath(x, { ...def.shape, hull: undefined });
    x.lineWidth = 1;
    x.strokeStyle = 'rgba(255,0,60,0.9)';
    x.setLineDash([3, 2]);
    x.stroke();
    const h = hulls?.[id] ?? outlineOf(def, tv);
    if (h) {
      polyPath(x, h);
      x.setLineDash([]);
      x.lineWidth = 1.3;
      x.strokeStyle = 'rgba(0,90,255,0.95)';
      x.stroke();
    }
    x.restore();
    x.fillStyle = '#333';
    x.font = '12px sans-serif';
    x.textAlign = 'center';
    x.fillText(`${i + 1} ${def.name}`, cx, Math.floor(i / cols) * cell + 14);
  });
  return `${ids.length}こ`;
}
