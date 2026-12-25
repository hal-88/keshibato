// 効果音。音のファイルは使わず、ブラウザの中で音を作る（Web Audio）。
// iPad などは「画面を触ったあと」でないと音が出せないので、最初のタッチで unlockAudio() を呼ぶ。
//
// 弾く・ぶつかる（消しゴムどうし）・落ちる・勝ち の4つは src/sfx.js（KeshiSfx）で鳴らす。
// 設定画面で それぞれ 6種類から えらべる。音量・ミュートも KeshiSfx と いっしょに かわる。
import '../sfx.js';

const K = window.KeshiSfx;

let ctx = null;
let master = null;
let muted = false;
try {
  muted = localStorage.getItem('keshigomu-muted') === '1';
} catch {
  /* 保存できない環境でも動く */
}
K.setMuted(muted); // 右上のスピーカーと そろえる

export function unlockAudio() {
  K.unlock(); // KeshiSfx も 最初のタッチで 音が出せるように
  if (!ctx) {
    if (!(window.AudioContext || window.webkitAudioContext)) return;
    // KeshiSfx と 同じ 出口から 出す（音の 土台は 1つ。重なって 大きく なりすぎた ときは 出口で 丸める）
    const bus = K.bus();
    ctx = bus.ctx;
    master = ctx.createGain();
    master.gain.value = K.gainOf(K.getSettings().volume); // 音量は 設定画面の スライダーと同じ
    master.connect(bus.out);
  }
  if (ctx.state === 'suspended') ctx.resume();
}

export const isMuted = () => muted;
export function setMuted(m) {
  muted = m;
  K.setMuted(m);
  try {
    localStorage.setItem('keshigomu-muted', m ? '1' : '0');
  } catch {
    /* 無視 */
  }
}

/** 音量（0〜1）。ほかの効果音（カード・ガチャなど）も いっしょに かわる */
export function setVolume(v) {
  K.setVolume(v);
  if (master) master.gain.value = K.gainOf(v);
}
/** 効果音の設定を はじめに もどす */
export function resetSound() {
  K.reset();
  if (master) master.gain.value = K.gainOf(K.getSettings().volume);
  K.setMuted(muted); // ミュートは 右上の スピーカーの まま
}

function ready() {
  return ctx && !muted && ctx.state === 'running';
}

function tone({ freq, freqEnd, dur = 0.1, type = 'sine', gain = 0.2, delay = 0 }) {
  if (!ready()) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

let noiseBuf = null;
function noise({ dur = 0.1, gain = 0.2, freq = 2000, freqEnd, q = 1, type = 'bandpass', delay = 0 }) {
  if (!ready()) return;
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t);
  src.stop(t + dur + 0.02);
}

let lastHit = 0;

export const sfx = {
  tap() {
    tone({ freq: 660, dur: 0.05, type: 'triangle', gain: 0.12 });
  },
  flick(strength = 0.8) {
    K.play('flick', { strength }); // 強く 弾くほど 少し 高く・大きく
  },
  hit(power = 5, pencil = false) {
    if (pencil) {
      // えんぴつ・置物に 当たったときは 前の かたい音
      const now = performance.now();
      if (now - lastHit < 60) return; // 鳴らしすぎない
      lastHit = now;
      const p = Math.min(1, power / 14);
      const v = 0.94 + Math.random() * 0.12; // 1回ごとに 高さを 少し 変える
      tone({ freq: 900 * v, freqEnd: 700 * v, dur: 0.08, type: 'square', gain: 0.05 + 0.08 * p });
      return;
    }
    // 消しゴムどうし：ぶつかった速さを 0.3〜1 に して KeshiSfx へ
    const strength = 0.3 + 0.7 * Math.min(1, Math.max(0, power / 14));
    K.play('hit', { strength });
  },
  fall() {
    K.play('fall');
  },
  hold() {
    tone({ freq: 220, freqEnd: 520, dur: 0.18, type: 'triangle', gain: 0.22 });
    tone({ freq: 660, dur: 0.12, type: 'triangle', gain: 0.15, delay: 0.16 });
  },
  flip() {
    noise({ dur: 0.18, gain: 0.15, freq: 900, freqEnd: 3000, q: 0.7 });
  },
  rare() {
    [1047, 1319, 1568, 2093].forEach((f, i) =>
      tone({ freq: f, dur: 0.22, type: 'triangle', gain: 0.12, delay: i * 0.07 }),
    );
  },
  card() {
    tone({ freq: 400, freqEnd: 1200, dur: 0.22, type: 'sine', gain: 0.18 });
    tone({ freq: 1600, dur: 0.15, type: 'triangle', gain: 0.08, delay: 0.18 });
  },
  whoosh() {
    noise({ dur: 0.35, gain: 0.25, freq: 400, freqEnd: 4000, q: 1.5 });
  },
  quake() {
    noise({ dur: 1.0, gain: 0.45, freq: 140, q: 0.7, type: 'lowpass' });
    tone({ freq: 55, freqEnd: 40, dur: 1.0, type: 'sawtooth', gain: 0.08 });
  },
  boing() {
    tone({ freq: 380, freqEnd: 120, dur: 0.35, type: 'sawtooth', gain: 0.12 });
    tone({ freq: 300, freqEnd: 90, dur: 0.5, type: 'sawtooth', gain: 0.1, delay: 0.3 });
  },
  big() {
    tone({ freq: 120, freqEnd: 60, dur: 0.4, type: 'triangle', gain: 0.35 });
  },
  warn() {
    tone({ freq: 880, dur: 0.12, type: 'square', gain: 0.07 });
    tone({ freq: 880, dur: 0.12, type: 'square', gain: 0.07, delay: 0.2 });
  },
  // べちゃっ（ねばねばが 机に おちる）
  splat() {
    noise({ dur: 0.16, gain: 0.4, freq: 900, freqEnd: 180, q: 0.9, type: 'lowpass' });
    tone({ freq: 210, freqEnd: 70, dur: 0.2, type: 'sine', gain: 0.22 });
  },
  crumble() {
    noise({ dur: 0.45, gain: 0.3, freq: 600, freqEnd: 200, q: 0.8 });
  },
  // 電動消しゴムの モーター
  motor() {
    tone({ freq: 90, freqEnd: 310, dur: 0.35, type: 'sawtooth', gain: 0.13 });
    tone({ freq: 310, freqEnd: 120, dur: 0.4, type: 'sawtooth', gain: 0.1, delay: 0.33 });
  },
  zap() {
    [0, 0.09, 0.18, 0.3].forEach((delay, i) => tone({ freq: 1500 - i * 230, freqEnd: 170, dur: 0.1, type: 'square', gain: 0.09, delay }));
    noise({ dur: 0.4, gain: 0.2, freq: 3200, freqEnd: 900, q: 1.2 });
  },
  // 黒板を ふく「シューッ」と、粉の「ポフッ」
  wipe() {
    noise({ dur: 0.75, gain: 0.42, freq: 700, freqEnd: 2600, q: 0.7 });
  },
  puff() {
    noise({ dur: 0.3, gain: 0.35, freq: 700, freqEnd: 240, q: 0.6, type: 'lowpass' });
  },
  win() {
    K.play('win');
  },
  lose() {
    [392, 349, 311, 262].forEach((f, i) => tone({ freq: f, dur: 0.3, type: 'triangle', gain: 0.16, delay: i * 0.18 }));
  },
  draw() {
    [440, 440, 330].forEach((f, i) => tone({ freq: f, dur: 0.2, type: 'triangle', gain: 0.14, delay: i * 0.16 }));
  },
};
