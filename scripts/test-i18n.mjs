// 画面の 文字（T('…')）に 英語が ぜんぶ あるか・{0} の 数が 合っているかを 確かめる
import { readFileSync, readdirSync, statSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { parseAst } from 'rolldown/parseAst';
import en from '../src/i18n/en.js';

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
for (const [k, f] of keys) {
  if (!(k in en)) {
    if (JA.test(k)) {
      ng++;
      console.log('英語が ない:', JSON.stringify(k), f);
    }
  } else if (holes(k) !== holes(en[k])) {
    ng++;
    console.log('{} が 合わない:', JSON.stringify(k), '→', JSON.stringify(en[k]));
  }
}
const unused = Object.keys(en).filter((k) => !keys.has(k));
console.log(`使っていない 英語: ${unused.length}`);
console.log(`${keys.size - ng} ok / ${ng} ng`);
