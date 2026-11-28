// 言葉（日本語 / English）。
// ・画面の 文字は 日本語の まま 書いて T('…') で つつむ。英語の ときは src/i18n/en.js の 表から さがす（なければ 日本語の まま）。
// ・{0} {1} … は あとの 引数で うめる：T('{0}の 勝ち！', name) → 'Alice wins!'
// ・言葉は URL の ?lang=en → 設定で えらんだ もの → 端末の 言葉（日本語なら 日本語、ほかは 英語）の じゅん。
// ・かえたら ページを 読みなおす（設定の 中身や 名前を 読みこむ ときに 決まるため）。
import en from './i18n/en.js';

const KEY = 'keshibato-lang';
export const LANGS = [
  { id: 'ja', name: '日本語' },
  { id: 'en', name: 'English' },
];
const OK = new Set(LANGS.map((l) => l.id));

function detect() {
  if (typeof window === 'undefined') return 'ja'; // node の テストは 日本語
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (OK.has(q)) return q;
  } catch {
    /* なし */
  }
  try {
    const s = localStorage.getItem(KEY);
    if (OK.has(s)) return s;
  } catch {
    /* 保存できない 端末 */
  }
  const nav = (navigator.languages && navigator.languages[0]) || navigator.language || 'ja';
  return /^ja\b/i.test(nav) ? 'ja' : 'en';
}

const lang = detect();
const dict = lang === 'en' ? en : null;
if (typeof document !== 'undefined') {
  document.documentElement.lang = lang;
  if (dict) document.title = dict['消しゴムバトル'] || document.title;
}

export const getLang = () => lang;
export const isJa = () => lang === 'ja';

/** 言葉を かえる（保存して 読みなおす） */
export function setLang(id) {
  if (!OK.has(id)) return;
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* 保存できなくても その場は かわる */
  }
  // ?lang=… だけ はずして 読みなおす（?local などは そのまま）
  const q = location.search.replace(/([?&])lang=[^&]*&?/, '$1').replace(/[?&]$/, '');
  location.replace(location.pathname + q + location.hash);
}

const missing = new Set();
/** 画面の 文字 */
export function T(key, ...args) {
  let s = key;
  if (dict) {
    const v = dict[key];
    if (v != null) s = v;
    else if (import.meta.env?.DEV && !missing.has(key)) {
      missing.add(key);
      console.warn('[i18n] 英語が ない:', key);
    }
  }
  if (args.length) s = s.replace(/\{(\d+)\}/g, (m, i) => (args[i] ?? ''));
  return dict ? youFix(s) : s;
}

// 英語で 名前が「You」の ときの 文法（You's → Your・You wins → You win など）
const YOU = { is: 'are', was: 'were', has: 'have', goes: 'go', wins: 'win', skips: 'skip', gets: 'get' };
const YOU_RE = /\bYou((?:<\/[a-z]+>)?)(?:'s\b|((?:<br>| )+)(is|was|has|goes|wins|skips|gets)\b)/g;
function youFix(s) {
  return s.indexOf('You') < 0 ? s : s.replace(YOU_RE, (m, tag, sp, v) => (v ? `You${tag}${sp}${YOU[v]}` : `Your${tag}`));
}
