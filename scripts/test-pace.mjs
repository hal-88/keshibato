// 立体の 重さの ほけん（src/render/gl/pace.js）の テスト：node scripts/test-pace.mjs
import { Pace } from '../src/render/gl/pace.js';
let ok = 0;
let ng = 0;
const check = (name, v) => { v ? ok++ : ng++; if (!v) console.log('NG', name); };
// ms(quality)＝その こまかさの ときの 1コマの 時間。n コマ すすめる
const run = (ms, n = 1200) => {
  const p = new Pace();
  let t = 1000;
  for (let i = 0; i < n; i++) { t += ms(p.quality, i); p.tick(t); }
  return p;
};
check('60コマ：そのまま', run(() => 16.7).quality === 1);
check('省電力の 30コマ：そのまま', run(() => 33.4).quality === 1);
check('たまに 引っかかる だけ：そのまま', run((q, i) => (i % 5 ? 16.7 : 120)).quality === 1);
check('うらに 回って いた：そのまま', run((q, i) => (i % 2 ? 1000 : 16.7)).quality === 1);
check('あらくで 間に合う', run((q) => (q === 1 ? 60 : 30)).quality === 0.6);
check('平らで 間に合う', run((q) => (q ? 70 : 20)).quality === 0);
check('立体の せいでは ない → 立体に もどす', run(() => 60).quality === 1);
check('もどした あとは もう 変えない', run(() => 60).done);
console.log(`${ok} ok / ${ng} ng`);
process.exit(ng ? 1 : 0);
