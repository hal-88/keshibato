// 画面の ゆれの 強さ（設定で 選べる）。ゆれで 気分が 悪く なる 人の ため。
//   1＝ふつう／0.5＝弱め／0＝なし。端末の「視差効果を減らす」（prefers-reduced-motion）が オンなら はじめは 弱め。
// 保存は この 端末の localStorage（keshibato-shake）。

const KEY = 'keshibato-shake';
export const SHAKE_LEVELS = [1, 0.5, 0];

function initial() {
  try {
    const v = localStorage.getItem(KEY);
    if (v !== null && SHAKE_LEVELS.includes(Number(v))) return Number(v);
  } catch {
    /* 保存できない 環境でも 動く */
  }
  try {
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return 0.5;
  } catch {
    /* 無視 */
  }
  return 1;
}

let level = initial();

export const getShake = () => level;

export function setShake(v) {
  level = SHAKE_LEVELS.includes(v) ? v : 1;
  try {
    localStorage.setItem(KEY, String(level));
  } catch {
    /* 無視 */
  }
}
