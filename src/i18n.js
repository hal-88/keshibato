// 言葉（日本語 / English / Español / 中文）。
// ・画面の 文字は 日本語の まま 書いて T('…') で つつむ。ほかの 言葉の ときは src/i18n/<言葉>.js の 表から さがす（なければ 日本語の まま）。
// ・{0} {1} … は あとの 引数で うめる：T('{0}の 勝ち！', name) → 'Alice wins!'
// ・言葉は URL の ?lang=en → 設定で えらんだ もの → 端末の 言葉（ja/es/zh は その 言葉、ほかは 英語）の じゅん。
// ・かえたら ページを 読みなおす（設定の 中身や 名前を 読みこむ ときに 決まるため）。
import en from './i18n/en.js';
import es from './i18n/es.js';
import zh from './i18n/zh.js';

const KEY = 'keshibato-lang';
export const LANGS = [
  { id: 'ja', name: '日本語' },
  { id: 'en', name: 'English' },
  { id: 'es', name: 'Español' },
  { id: 'zh', name: '简体中文' },
];
const DICTS = { en, es, zh };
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
  const m = /^(ja|es|zh)\b/i.exec(nav);
  return m ? m[1].toLowerCase() : 'en';
}

const lang = detect();
const dict = DICTS[lang] || null;
if (typeof document !== 'undefined') {
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : lang;
  if (dict) document.title = dict['消しゴムバトル'] || document.title;
}

export const getLang = () => lang;
export const isJa = () => lang === 'ja';

/** canvas で 使う 文字の 形（中国語は 日本語の 字形が まざらないよう 端末の 中国語の 文字） */
export const FONT =
  lang === 'zh'
    ? '"PingFang SC", "Noto Sans SC", "Noto Sans CJK SC", "Source Han Sans SC", "Microsoft YaHei", sans-serif'
    : '"M PLUS Rounded 1c", sans-serif';

/** タイトルの ロゴ（a＝上の 小さい 行・b＝下の 大きい 行。sa/sb＝文字の 大きさ、la/lb＝はば（横に 長い 言葉だけ）） */
export const LOGO = {
  ja: { a: '消しゴム', b: 'バトル', sa: 46, sb: 98 },
  en: { a: 'ERASER', b: 'BATTLE', sa: 46, sb: 88, la: 188, lb: 268 },
  es: { a: 'BATALLA DE', b: 'GOMAS', sa: 40, sb: 88, la: 236, lb: 268 },
  zh: { a: '橡皮擦', b: '大战', sa: 46, sb: 100 },
}[lang];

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
      console.warn(`[i18n] ${lang} が ない:`, key);
    }
  }
  if (args.length) s = s.replace(/\{(\d+)\}/g, (m, i) => (args[i] ?? ''));
  return lang === 'en' ? youFix(s) : lang === 'es' ? tuFix(s) : s;
}

// 英語で 名前が「You」の ときの 文法（You's → Your・You wins → You win など）
const YOU = { is: 'are', was: 'were', has: 'have', goes: 'go', wins: 'win', skips: 'skip', gets: 'get' };
const YOU_RE = /\bYou((?:<\/[a-z]+>)?)(?:'s\b|((?:<br>| )+)(is|was|has|goes|wins|skips|gets)\b)/g;
function youFix(s) {
  return s.indexOf('You') < 0 ? s : s.replace(YOU_RE, (m, tag, sp, v) => (v ? `You${tag}${sp}${YOU[v]}` : `Your${tag}`));
}

// スペイン語で 名前が「Tú」の ときの 文法（Turno de Tú → Tu turno・Tú se cayó → Tú te caíste など）
// （es.js では 名前の すぐ あとに 下の 動詞を 使う ように 書いて ある）
const TU = {
  'se cayó': 'te caíste',
  'usó': 'usaste',
  'tiró a': 'tiraste a',
  'se dividió': 'te dividiste',
  'descansa': 'descansas',
  'sale': 'sales',
  'está': 'estás',
  'gana': 'ganas',
  'ganó': 'ganaste',
  'robó': 'robaste',
  'eligió': 'elegiste',
  'es': 'eres',
  'va': 'vas',
  'tiene': 'tienes',
  'se volteó': 'te volteaste',
  'quedó': 'quedaste',
  'recibió': 'recibiste',
  'se desconectó': 'te desconectaste',
  'sigue': 'sigues',
};
const W = 'A-Za-zÀ-ÿ0-9_';
const TU_RE = new RegExp(
  `(^|[^${W}])Tú((?:</[a-z]+>)?)((?:<br>| )+)(${Object.keys(TU)
    .sort((a, b) => b.length - a.length)
    .join('|')})(?![${W}])`,
  'g',
);
function tuFix(s) {
  if (s.indexOf('Tú') < 0) return s;
  return s
    .replace(new RegExp(`Turno de ((?:<[^>]+>)*)Tú(?![${W}])`, 'g'), '$1Tu turno')
    .replace(new RegExp(`tiró a ((?:<[^>]+>)*)Tú((?:</[a-z]+>)*)(?![${W}])`, 'g'), 'te tiró')
    .replace(new RegExp(`la carta de ((?:<[^>]+>)*)Tú((?:</[a-z]+>)*)(?![${W}])`, 'g'), '$1tu carta$2')
    .replace(new RegExp(`(\\b(?:a|para|de|con)) ((?:<[^>]+>)*)Tú(?![${W}])`, 'g'), '$1 $2ti')
    .replace(TU_RE, (m, pre, tag, sp, v) => `${pre}Tú${tag}${sp}${TU[v]}`);
}
