// 消しゴムの 設定の ぬけもれを 調べる（とくせいの しくみ・絵・言葉・ステータス）
// 使い方: node scripts/check-erasers.mjs
import fs from 'node:fs';
import path from 'node:path';
import { ERASERS } from '../src/config/erasers.js';

const read = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
  const p = path.join(dir, d.name);
  return d.isDirectory() ? read(p) : p.endsWith('.js') ? [p] : [];
});
const files = read('src');
const src = (re) => files.filter((f) => re.test(f.replace(/\\/g, '/'))).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
const logic = src(/src\/(logic|ai)\//);
const render = src(/src\/render\//);
const has = (text, id) => text.includes(`'${id}'`) || new RegExp(`\\b${id.replace(/-/g, '\\-')}\\s*[:(]`).test(text);

let bad = 0;
const say = (e, msg) => { bad++; console.log(`✗ ${e.id}（${e.name}）: ${msg}`); };
const ids = new Set();
for (const e of ERASERS) {
  if (ids.has(e.id)) say(e, 'id が かぶっている');
  ids.add(e.id);
  const s = e.stats || {};
  const sum = (s.power || 0) + (s.balance || 0) + (s.speed || 0);
  if (sum !== 9) say(e, `ステータスの合計が ${sum}`);
  for (const k of ['power', 'balance', 'speed']) if (!(s[k] >= 1 && s[k] <= 5)) say(e, `${k} が ${s[k]}`);
  const sh = e.shape || {};
  if (sh.type === 'rect' && !(sh.w > 0 && sh.h > 0)) say(e, '形（rect）の 大きさが ない');
  if ((sh.type === 'circle' || sh.type === 'polygon') && !(sh.radius > 0)) say(e, '形の radius が ない');
  if (sh.type === 'polygon' && !(sh.sides >= 3)) say(e, 'sides が ない');
  if (!['rect', 'circle', 'polygon'].includes(sh.type)) say(e, `形 ${sh.type} は 知らない`);
  const t = e.trait;
  if (t) {
    if (!t.id) say(e, 'とくせいの id が ない');
    else if (!has(logic, t.id)) say(e, `とくせい ${t.id} の しくみが logic に 見つからない`);
    if (!t.name || !t.desc) say(e, 'とくせいの 名前か 説明が ない');
  }
  const art = e.look?.art;
  if (art && !has(render, art)) say(e, `絵 ${art} が render に 見つからない`);
  if (!e.name || !e.desc) say(e, '名前か 説明が ない');
}
console.log(`${ERASERS.length} こ 調べた。気になる所 ${bad} こ`);
