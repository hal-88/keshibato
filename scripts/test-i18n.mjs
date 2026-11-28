// 画面の 文字（T('…')）に 英語・スペイン語・中国語が ぜんぶ あるか・{0} の 数が 合っているかを 確かめる
import { readFileSync, readdirSync, statSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { parseAst } from 'rolldown/parseAst';
import en from '../src/i18n/en.js';
import es from '../src/i18n/es.js';
import zh from '../src/i18n/zh.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const walk = (d) =>
  readdirSync(d).flatMap((f) => {
    const p = join(d, f);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.js') ? [p] : [];
  });
const keys = new Map();
const JA = /[぀-ヿ㐀-鿿]/;
let loose = 0;
for (const f of walk(root)) {
  if (f.includes(join('src', 'i18n'))) continue;
  const src = readFileSync(f, 'utf8');
  const visit = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(visit);
    if (n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === 'T') {
      const a = n.arguments[0];
      let k = null;
      if (a?.type === 'Literal') k = a.value;
      else if (a?.type === 'TemplateLiteral' && a.expressions.length === 0) k = a.quasis[0].value.cooked;
      if (k != null && !keys.has(k)) keys.set(k, f.slice(root.length + 1));
      n.arguments.slice(1).forEach(visit);
      return;
    }
    for (const k in n) if (k !== 'type') visit(n[k]);
  };
  visit(parseAst(src));
}
let ng = 0;
const holes = (s) => (s.match(/\{\d+\}/g) || []).sort().join('');
const tags = (s) => (s.match(/<\/?[a-z]+/g) || []).join('');
for (const [lang, dict] of Object.entries({ en, es, zh })) {
  let bad = 0;
  for (const [k, f] of keys) {
    if (!(k in dict)) {
      if (JA.test(k)) {
        bad++;
        console.log(`${lang} が ない:`, JSON.stringify(k), f);
      }
    } else if (holes(k) !== holes(dict[k])) {
      bad++;
      console.log(`${lang} {} が 合わない:`, JSON.stringify(k), '→', JSON.stringify(dict[k]));
    } else if (tags(k) !== tags(dict[k])) {
      bad++;
      console.log(`${lang} タグが 合わない:`, JSON.stringify(k), '→', JSON.stringify(dict[k]));
    } else if (lang !== 'zh' && /[぀-ヿ]/.test(dict[k])) {
      bad++;
      console.log(`${lang} に 日本語が のこっている:`, JSON.stringify(k), '→', JSON.stringify(dict[k]));
    } else if (lang === 'zh' && /[぀-ヿ]/.test(dict[k].replace(/<[^>]*>/g, ''))) {
      bad++;
      console.log(`zh に かなが のこっている:`, JSON.stringify(k), '→', JSON.stringify(dict[k]));
    }
  }
  const unused = Object.keys(dict).filter((k) => !keys.has(k));
  console.log(`${lang}: ${keys.size - bad} ok / ${bad} ng（使っていない ${unused.length}）`);
  ng += bad;
}
// スペイン語と 中国語の 表は 英語と 同じ 日本語を そろえて 持つ
for (const [lang, dict] of Object.entries({ es, zh })) {
  const extra = Object.keys(dict).filter((k) => !(k in en));
  const lack = Object.keys(en).filter((k) => !(k in dict));
  if (extra.length || lack.length) {
    ng += extra.length + lack.length;
    console.log(`${lang}: 英語に ない ${JSON.stringify(extra)} / 英語に ある のに ない ${JSON.stringify(lack)}`);
  }
}
if (ng) process.exitCode = 1;
