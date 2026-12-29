// 絵に 高さを つけて、光・かげ・側面を GPU（WebGL2）で 描く。
// ・1まいの 裏の 画面（アトラス）に その コマの ものを まとめて 描き、2D の 画面へ 切りばり する
// ・WebGL2 が 使えない 端末・とちゅうで 切れた ときは null を 返す（呼ぶ がわは 今までの 2D の 描き方に もどる）

import { VERT, BODY, SHADE } from './shaders.js';
import { buildRelief } from './sdf.js';

const ATLAS_W = 2048;
const ATLAS_MAX_H = 4096;
const MAX_MODELS = 64;

let shared; // undefined＝まだ 作って いない・null＝使えない
let failedAt = 0;

/** 光の ふつうの 設定（教室の 昼。まどは 左おく） */
export const DAY = {
  light: [0.6, 0.8], // かげが のびる 向き（机の 座標）
  slope: 0.86, // かげの 長さ（高さ 1 あたり）
  sun: [1.0, 0.985, 0.95],
  sky: [0.98, 1.0, 1.03],
  bounce: [0.5, 0.42, 0.33],
  win: 1,
  shade: 0.5,
  tint: [0.1, 0.055, 0.025],
};

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) {
    throw new Error(gl.getShaderInfoLog(s));
  }
  return s;
}

function program(gl, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VERT));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.bindAttribLocation(p, 0, 'aP');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
  for (let i = 0; i < n; i++) {
    const name = gl.getActiveUniform(p, i).name;
    u[name] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}

let modelId = 0;

export class Relief {
  constructor() {
    const canvas = document.createElement('canvas');
    canvas.width = ATLAS_W;
    canvas.height = 512;
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      failIfMajorPerformanceCaveat: true,
    });
    if (!gl) throw new Error('no webgl2');
    this.canvas = canvas;
    this.gl = gl;
    this.lost = false;
    this.models = new Map();
    this.jobs = [];
    canvas.addEventListener('webglcontextlost', (ev) => {
      ev.preventDefault();
      this.lost = true;
      this.models.clear();
      failedAt = Date.now();
      if (shared === this) shared = null;
    });
    this.body = program(gl, BODY);
    this.shade = program(gl, SHADE);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
    for (const pr of [this.body, this.shade]) {
      gl.useProgram(pr.p);
      gl.uniform1i(pr.u.uAlb, 0);
      gl.uniform1i(pr.u.uDat, 1);
    }
  }

  /**
   * 形と 色の もとを 作る（おぼえて おく）。
   * key＝もの（消しゴムの 設定など）、state＝見た目が 変わる ときの しるし
   * spec＝{ half, res, draw(ctx), shape(ctx)?, mat, live?, fine? }
   *  draw＝上から 見た 絵、shape＝形だけを 決める 絵（なければ draw と 同じ）、live＝true なら 絵が 動く、fine＝true なら 形を 細かく 計算する（長い もの）
   */
  model(key, state, spec, now = 0) {
    let m = this.models.get(key);
    if (m && m.state === state) {
      this.models.delete(key);
      this.models.set(key, m); // 新しく 使った 順
      if (m.live && now - m.at > 66) this._paint(m, now);
      return m;
    }
    if (m) this._drop(key, m);
    m = this._build(state, spec(), now);
    this.models.set(key, m);
    if (this.models.size > MAX_MODELS) {
      for (const [k, v] of this.models) {
        if (this.jobs.some((j) => j.m === v)) continue;
        this._drop(k, v);
        break;
      }
    }
    return m;
  }

  _drop(key, m) {
    this.gl.deleteTexture(m.alb);
    this.gl.deleteTexture(m.dat);
    this.models.delete(key);
  }

  /** 絵だけ かき直す（形は そのまま。転がる 玉の もよう） */
  repaint(m, now) {
    this._paint(m, now);
  }

  _paint(m, now) {
    const { gl } = this;
    const { half, res, draw } = m.spec;
    const px = m.px;
    const c = m.cv.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, px, px);
    c.setTransform(res, 0, 0, res, half * res, half * res);
    // noLine＝りんかく線（うすい こげ茶）を かかない。とがった 先が 線の 色だけに なる 形の ため
    if (m.mat.noLine) {
      c.stroke = function stroke(...a) {
        if (this.strokeStyle !== 'rgba(40, 30, 20, 0.45)') CanvasRenderingContext2D.prototype.stroke.apply(this, a);
      };
    }
    draw(c);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, m.alb);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, m.cv);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    m.at = now;
  }

  _build(state, spec, now) {
    const { gl } = this;
    const { half, mat } = spec;
    const px = Math.ceil(half * 2 * spec.res);
    const cv = document.createElement('canvas');
    cv.width = cv.height = px;
    const m = { id: ++modelId, state, spec, half, px, cv, mat, live: !!spec.live, at: now, alb: gl.createTexture(), dat: gl.createTexture() };
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, m.alb);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this._paint(m, now);

    // 形：小さく した 絵の すきとおり具合から
    const n = Math.max(64, Math.min(spec.fine ? 320 : 200, Math.ceil(half * 2 * 2.4)));
    const sc = document.createElement('canvas');
    sc.width = sc.height = n;
    const c = sc.getContext('2d', { willReadFrequently: true });
    c.imageSmoothingQuality = 'high';
    if (spec.shape) {
      const k = n / (half * 2);
      c.setTransform(k, 0, 0, k, n / 2, n / 2);
      spec.shape(c);
    } else c.drawImage(cv, 0, 0, n, n);
    const img = c.getImageData(0, 0, n, n).data;
    const alpha = new Uint8Array(n * n);
    const cut = mat.cut || 0.5; // すけて いる 絵は 低い ところで 切る
    let x0 = n;
    let y0 = n;
    let x1 = 0;
    let y1 = 0;
    for (let i = 0; i < n * n; i++) {
      // cut が 大きい とき＝うすい 所は 形に 入れない
      const v = img[i * 4 + 3] / 255;
      const a = cut > 0.5 ? Math.max(0, Math.min(255, (0.5 + (v - cut) / (2 - cut * 2)) * 255)) : Math.min(255, (v * 127.5) / cut);
      alpha[i] = a;
      if (a >= 100) {
        const x = i % n;
        const y = (i / n) | 0;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
    const unit = (half * 2) / n;
    const { data, maxH, edge } = buildRelief(alpha, n, unit, mat, spec.raise);
    m.H = mat.ball ? Math.max(maxH, mat.ball * 2) : maxH; // 玉（本当の 球）：机から てっぺんまで 半径の 2倍
    m.edge = edge;
    m.unit = unit;
    m.box = x1 >= x0 ? [x0 * unit - half, y0 * unit - half, (x1 + 1) * unit - half, (y1 + 1) * unit - half] : [0, 0, 0, 0];
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, m.dat);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, n, n, 0, gl.RGBA, gl.FLOAT, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return m;
  }

  /**
   * 描く ものを 1つ たのむ。返り値の slot は flush() の あとで 使える。
   * p＝{ x, y（画面の ピクセル）, th（画面での 向き）, s（1の 長さ＝何ピクセル）, sq:[x,y], v:[x,y], env, rot（机の 向き）, lift, flash }
   */
  add(m, p, kind = 'body') {
    const env = p.env || DAY;
    const c = Math.cos(p.th);
    const sn = Math.sin(p.th);
    const sq = p.sq || [1, 1];
    const lift = p.lift || 0;
    // 画面で 何ピクセルの 四角に 入るか
    let ax = Infinity;
    let ay = Infinity;
    let bx = -Infinity;
    let by = -Infinity;
    const sl = env.slope;
    const cr = Math.cos(p.rot || 0);
    const sr = Math.sin(p.rot || 0);
    const lx = (env.light[0] * cr - env.light[1] * sr) * sl;
    const ly = (env.light[0] * sr + env.light[1] * cr) * sl;
    const grow = (x, y) => {
      if (x < ax) ax = x;
      if (x > bx) bx = x;
      if (y < ay) ay = y;
      if (y > by) by = y;
    };
    const pad = kind === 'shade' ? 4 + m.H * 0.6 + lift * 0.3 : 0.8;
    const shifts =
      kind === 'shade'
        ? [
            [p.v[0] * (m.H + lift) + lx * lift, p.v[1] * (m.H + lift) + ly * lift],
            [p.v[0] * (m.H + lift) + lx * (m.H + lift), p.v[1] * (m.H + lift) + ly * (m.H + lift)],
            [p.v[0] * (m.H + lift), p.v[1] * (m.H + lift)],
          ]
        : [
            [0, 0],
            [p.v[0] * m.H, p.v[1] * m.H],
          ];
    for (const X of [m.box[0], m.box[2]]) {
      for (const Y of [m.box[1], m.box[3]]) {
        const qx = X * sq[0] * c - Y * sq[1] * sn;
        const qy = X * sq[0] * sn + Y * sq[1] * c;
        for (const [ox, oy] of shifts) grow(qx + ox, qy + oy);
      }
    }
    const res = kind === 'shade' ? 0.5 : 1; // かげは ぼけて いるので 半分の こまかさ
    const s = p.s;
    const dx = Math.floor(p.x + (ax - pad) * s);
    const dy = Math.floor(p.y + (ay - pad) * s);
    const dw = Math.ceil(p.x + (bx + pad) * s) - dx;
    const dh = Math.ceil(p.y + (by + pad) * s) - dy;
    const L = [-lx, -ly, 1];
    const ln = Math.hypot(...L);
    const job = {
      m, kind, env, res, lift, pad,
      dx, dy, dw, dh,
      cx: p.x - dx, cy: p.y - dy,
      s, c, sn, sq, v: p.v,
      L: [L[0] / ln, L[1] / ln, L[2] / ln],
      flash: p.flash || 0,
      sx: 0, sy: 0, sw: 0, sh: 0,
    };
    this.jobs.push(job);
    return job;
  }

  /** たのまれた ものを まとめて 描く。target（2D の 裏の 画面）に 写す。quality＝こまかさ（1＝そのまま） */
  flush(target, quality = 1) {
    const { gl, jobs } = this;
    this.jobs = [];
    if (this.lost || gl.isContextLost()) return false;
    if (!jobs.length) return true;
    // 棚に つめる（入らない ときは ぜんたいを あらく する）
    let k = quality;
    let H = 0;
    for (let tries = 0; tries < 6; tries++) {
      let x = 0;
      let y = 0;
      let row = 0;
      let ok = true;
      const order = jobs.slice().sort((a, b) => b.dh * b.res - a.dh * a.res);
      for (const j of order) {
        const w = Math.max(1, Math.ceil(j.dw * j.res * k));
        const h = Math.max(1, Math.ceil(j.dh * j.res * k));
        if (w > ATLAS_W) ok = false;
        if (x + w > ATLAS_W) {
          x = 0;
          y += row + 1;
          row = 0;
        }
        j.sx = x;
        j.sy = y;
        j.sw = w;
        j.sh = h;
        j.k = j.res * k;
        x += w + 1;
        row = Math.max(row, h);
      }
      H = y + row;
      if (ok && H <= ATLAS_MAX_H) break;
      k *= 0.7;
    }
    const need = Math.min(ATLAS_MAX_H, Math.ceil(H / 256) * 256);
    if (this.canvas.height < need) this.canvas.height = need;
    const AH = this.canvas.height;
    gl.viewport(0, 0, ATLAS_W, AH);
    gl.clear(gl.COLOR_BUFFER_BIT);
    let cur = null;
    for (const kind of ['shade', 'body']) {
      const pr = kind === 'shade' ? this.shade : this.body;
      const u = pr.u;
      let used = false;
      for (const j of jobs) {
        if (j.kind !== kind) continue;
        if (!used) {
          gl.useProgram(pr.p);
          gl.uniform2f(u.uAtlas, ATLAS_W, AH);
          used = true;
          cur = null;
        }
        const { m, env } = j;
        if (cur !== m) {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, m.alb);
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, m.dat);
          cur = m;
        }
        gl.uniform4f(u.uRect, j.sx, j.sy, j.sw, j.sh);
        gl.uniform2f(u.uC, j.cx * j.k, j.cy * j.k);
        gl.uniform1f(u.uS, j.s * j.k);
        gl.uniform2f(u.uR, j.c, j.sn);
        gl.uniform2f(u.uSq, j.sq[0], j.sq[1]);
        gl.uniform1f(u.uHalf, m.half);
        gl.uniform1f(u.uH, m.H);
        gl.uniform2f(u.uV, j.v[0], j.v[1]);
        gl.uniform3f(u.uL, j.L[0], j.L[1], j.L[2]);
        const t = m.mat;
        gl.uniform3f(u.uShp, t.h, m.edge, t.puff || 0);
        gl.uniform1f(u.uBall, t.ball || 0);
        if (kind === 'body') {
          gl.uniform4f(u.uM0, t.gloss ?? 0.3, t.shin ?? 24, t.metal ?? 0, t.emboss ?? 0.5);
          gl.uniform4f(u.uM1, t.push ?? 1.7, t.grain ?? 0.08, t.clear ?? 0, m.unit * 0.9);
          gl.uniform3fv(u.uSun, env.sun);
          gl.uniform3fv(u.uSky, env.sky);
          gl.uniform3fv(u.uBnc, env.bounce);
          gl.uniform1f(u.uAuto, t.autoMetal || 0);
          gl.uniform1f(u.uWin, env.win);
          gl.uniform1f(u.uFlash, j.flash);
        } else {
          gl.uniform4f(u.uSh, env.shade, j.lift, t.clear ?? 0, 0.2);
          gl.uniform3fv(u.uTint, env.tint);
        }
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }
    if (target) {
      if (target.width < ATLAS_W) target.width = ATLAS_W;
      if (target.height < H) target.height = Math.min(ATLAS_MAX_H, Math.ceil(H / 256) * 256);
      const c = target.getContext('2d');
      c.globalCompositeOperation = 'copy';
      c.drawImage(this.canvas, 0, 0, ATLAS_W, H, 0, 0, ATLAS_W, H);
    }
    return true;
  }
}

/** 描いた ものを 2D の 画面へ はる（ctx の 変換は 使わず、ピクセルの まま） */
export function stamp(ctx, src, j, alpha = 1) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha *= alpha;
  ctx.drawImage(src, j.sx, j.sy, j.sw, j.sh, j.dx, j.dy, j.dw, j.dh);
  ctx.restore();
}

/** みんなで 使う 描き手。使えない ときは null */
export function getRelief() {
  if (typeof document === 'undefined') return null;
  if (shared) return shared;
  if (shared === null && (!failedAt || Date.now() - failedAt < 1500)) return null;
  try {
    shared = new Relief();
    failedAt = 0;
  } catch (e) {
    shared = null;
    failedAt = 0;
    if (import.meta.env?.DEV) console.warn('[relief]', e);
  }
  return shared;
}
