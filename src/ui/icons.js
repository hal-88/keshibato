// らくがきアイコン（ノートに ペンで描いて、蛍光ペンで 少し ずらして ぬった 感じ）
// 絵文字の かわりに 使う。ic('trophy') で HTML に入れる <svg> の 文字列、iconImg('trophy') で canvas 用の 画像。
// 形は 48×48 の マスで 書く:
//   f  … ぬる形（ふちを ペンで なぞって、中を 蛍光ペンで ぬる）
//   h  … 蛍光ペンだけ（ふちは なし）
//   l  … 形の 一部の 線（ペン）
//   d  … 中の こまかい 線（少し 細い ペン）
//   k  … ペンで ぬりつぶす（目・点など）
// 円は 'C x y r'、点線は 'D ' を 先頭に つける。

const INK = '#3a3026';

function scallop(cx, cy, r, n, bump) {
  // はなまるの 花びら（ふちが なみなみの 円）
  let d = '';
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2;
    const a1 = ((i + 1) / n) * Math.PI * 2;
    const am = (a0 + a1) / 2;
    const p = (rr, a) => `${(cx + rr * Math.cos(a)).toFixed(1)} ${(cy + rr * Math.sin(a)).toFixed(1)}`;
    d += `${i ? '' : 'M' + p(r, a0)} Q${p(r + bump * 2, am)} ${p(r, a1)} `;
  }
  return d + 'Z';
}
function gear(cx = 24, cy = 24, ro = 15.5, ri = 11, n = 8) {
  let d = '';
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? ri : ro;
    const a0 = (i / (n * 2)) * Math.PI * 2 - 0.12;
    const a1 = a0 + Math.PI / n;
    const p = (a) => `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`;
    d += (i ? 'L' : 'M') + p(a0) + 'L' + p(a1);
  }
  return d + 'Z';
}
const rr = (x, y, w, h, r = 3) => `M${x + r} ${y} H${x + w - r} Q${x + w} ${y} ${x + w} ${y + r} V${y + h - r} Q${x + w} ${y + h} ${x + w - r} ${y + h} H${x + r} Q${x} ${y + h} ${x} ${y + h - r} V${y + r} Q${x} ${y} ${x + r} ${y} Z`;
const star = (cx, cy, R, r) => {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const q = i % 2 ? r : R;
    d += (i ? 'L' : 'M') + `${(cx + q * Math.cos(a)).toFixed(1)} ${(cy + q * Math.sin(a)).toFixed(1)}`;
  }
  return d + 'Z';
};
const asterisk = (x, y) => [`M${x - 4} ${y} H${x + 4}`, `M${x - 2} ${y - 3.5} L${x + 2} ${y + 3.5}`, `M${x + 2} ${y - 3.5} L${x - 2} ${y + 3.5}`];
const speaker = 'M7 19 H14 L24 11 V37 L14 29 H7 Z';
const kira = (x, y, r) => `M${x} ${y - r} Q${x + r * 0.15} ${y - r * 0.15} ${x + r} ${y} Q${x + r * 0.15} ${y + r * 0.15} ${x} ${y + r} Q${x - r * 0.15} ${y + r * 0.15} ${x - r} ${y} Q${x - r * 0.15} ${y - r * 0.15} ${x} ${y - r} Z`;
const heart = 'M24 41 Q6 29 6 18 Q6 9 15 9 Q21 9 24 15 Q27 9 33 9 Q42 9 42 18 Q42 29 24 41 Z';

export const ICONS = {
  // ---- メニュー ----
  book: { c: '#4a90d9', f: ['M7 12 Q15 8 24 13 Q33 8 41 12 V38 Q33 34 24 39 Q15 34 7 38 Z'], d: ['M24 13 V39', 'M11 18 L20 19.5', 'M11 24 L20 25.5', 'M28 19.5 L37 18', 'M28 25.5 L37 24'] },
  help: { c: '#2fae7a', f: ['C24 24 17'], l: ['M18.5 19.5 Q18.5 13 24 13 Q29.5 13 29.5 18.5 Q29.5 22.5 24 24.5 V28.5'], k: ['C24 34.5 2.2'] },
  gacha: { c: '#ff6b4a', f: ['M11 22 A13 13 0 0 1 37 22 Z', 'M12 25 H36 V41 Q36 43 34 43 H14 Q12 43 12 41 Z'], d: ['C19 15 3', 'C28 17 3', 'C24 34 3.5', 'M24 34 L26.5 31.5'] },
  calendar: { c: '#2fae7a', f: [rr(7, 12, 34, 29, 2.5)], l: ['M16 7 V15', 'M32 7 V15'], d: ['M7 20 H41', 'M16 30 L21 35 L32 24'] },
  gear: { c: '#9a8f82', f: [gear()], d: ['C24 24 4.5'] },
  film: { c: '#7a5cd6', f: [rr(6, 13, 36, 24, 2.5)], d: ['M20 19 L31 25 L20 31 Z', 'M10 16.5 H13', 'M17 16.5 H20', 'M28 16.5 H31', 'M35 16.5 H38', 'M10 33.5 H13', 'M17 33.5 H20', 'M28 33.5 H31', 'M35 33.5 H38'] },
  phone: { c: '#2fa7c9', f: [rr(12, 5, 24, 38, 4)], d: ['M21 38 H27', 'M24 13 V27', 'M19 22 L24 27 L29 22'] },
  trophy: { c: '#f2b632', f: ['M15 9 H33 V19 Q33 29 24 29 Q15 29 15 19 Z', 'M21 29 H27 V34 H21 Z', 'M14 34 H34 V40 H14 Z'], l: ['M15 12 H9.5 Q9.5 21 16 22.5', 'M33 12 H38.5 Q38.5 21 32 22.5'], d: ['M19.5 13 V19 Q19.5 23 22 24.5'] },
  robot: { c: '#5b8bd0', f: [rr(11, 17, 26, 21, 3), 'C24 9 2.8'], l: ['M24 11.5 V17', 'M11 25 H7.5', 'M37 25 H40.5'], k: ['C19 25 2.6', 'C29 25 2.6'], d: ['M19.5 32 H28.5'] },
  solo: { c: '#f2a65a', f: ['C24 15 6.5', 'M11 40 Q11 25 24 25 Q37 25 37 40 Z'] },
  friends: { c: '#ef7aa0', f: ['C16.5 16 5.5', 'C31.5 16 5.5', 'M6.5 40 Q6.5 25 16.5 25 Q26.5 25 26.5 40 Z', 'M21.5 40 Q21.5 25 31.5 25 Q41.5 25 41.5 40 Z'] },
  globe: { c: '#2fa7c9', f: ['C24 24 15'], d: ['M24 9 Q14 24 24 39', 'M24 9 Q34 24 24 39', 'M9.5 20 H38.5', 'M9.5 28 H38.5'] },
  world: { c: '#5cb85c', f: ['C24 24 15'], d: ['M13 15 Q18 14 19 19 Q17 24 21 26 Q24 29 21 34', 'M30 11 Q27 16 31 19 Q36 20 38 25', 'M30 31 Q33 29 35 32'] },
  dice: { c: '#ff6b4a', f: [rr(9, 9, 30, 30, 4)], k: ['C17 17 2.6', 'C31 17 2.6', 'C24 24 2.6', 'C17 31 2.6', 'C31 31 2.6'] },
  house: { c: '#f2b632', f: ['M10 22 L24 10 L38 22 V40 H10 Z'], l: ['M6 25 L24 9 L42 25'], d: ['M20 40 V30 H28 V40'] },
  keys: { c: '#7a5cd6', f: [rr(6, 13, 36, 24, 3)], d: [...asterisk(15, 25), ...asterisk(24, 25), ...asterisk(33, 25)] },
  soundOn: { c: '#2fae7a', f: [speaker], l: ['M29 18 Q33 24 29 30', 'M34 13 Q41 24 34 35'] },
  soundOff: { c: '#b4aa9c', f: [speaker], l: ['M30 19 L39 28', 'M39 19 L30 28'] },
  ticket: { c: '#f2b632', f: ['M6 14 H42 V20 Q38 20 38 24 Q38 28 42 28 V34 H6 V28 Q10 28 10 24 Q10 20 6 20 Z'], d: ['D M31 15.5 V32.5', 'M15 21 H25', 'M15 27 H22'] },
  shard: { c: '#5bc0de', f: ['M9 16 H18 Q17 9 22.5 9 Q28 9 27 16 H36 V24 Q43 23 43 28.5 Q43 34 36 33 V41 H9 Z'] },
  star: { c: '#f2b632', f: [star(24, 25, 18, 7.6)] },
  starOff: { c: '#ffffff', f: [star(24, 25, 18, 7.6)] },
  lock: { c: '#b4aa9c', f: [rr(10, 21, 28, 20, 3)], l: ['M16 21 V16 Q16 8 24 8 Q32 8 32 16 V21'], d: ['M24 28 V34'] },
  flame: { c: '#ff6b4a', f: ['M24 5 Q30 13 32 19 Q36 15 35.5 11 Q42 19 41 28 Q40 42 24 42 Q8 42 8 29 Q8 20 15 14 Q15 20 19 22 Q16 12 24 5 Z'], d: ['M24 39 Q17 38.5 18 32 Q19 27 23 24.5 Q23 30 27 30 Q30 29.5 29 26 Q32 30 31 34 Q30 39 24 39'] },
  gift: { c: '#ef7aa0', f: ['M9 21 H39 V41 H9 Z', 'M7 15 H41 V21 H7 Z'], d: ['M24 15 V41'], l: ['M24 15 Q16 4 12.5 10.5 Q11 15 24 15 Q37 15 35.5 10.5 Q32 4 24 15'] },
  crown: { c: '#f2b632', f: ['M7 16 L15 26 L24 11 L33 26 L41 16 L38 37 H10 Z'], d: ['M11.5 31.5 H36.5'] },
  medal: { c: '#f2b632', l: ['M16 5 L21 19', 'M32 5 L27 19'], f: ['C24 29 11'], d: ['C24 29 6'] },
  diamond: { c: '#5bc0de', f: ['M15 10 H33 L41 20 L24 40 L7 20 Z'], d: ['M7 20 H41', 'M15 10 L19.5 20 L24 40', 'M33 10 L28.5 20 L24 40'] },
  mail: { c: '#ef7aa0', f: [rr(6, 12, 36, 25, 2.5)], d: ['M7 14 L24 27 L41 14'] },
  share: { c: '#2fa7c9', h: ['M11 20 H37 V40 H11 Z'], l: ['M17 20 H11 V40 H37 V20 H31', 'M24 31 V7', 'M17 14 L24 7 L31 14'] },
  save: { c: '#2fae7a', h: ['M8 31 H40 V40 H8 Z'], l: ['M8 30 V40 H40 V30', 'M24 7 V28', 'M16 20 L24 28 L32 20'] },
  eye: { c: '#5bc0de', f: ['M5 24 Q24 6 43 24 Q24 42 5 24 Z'], d: ['C24 24 7'], k: ['C24 24 3'] },
  wrench: { c: '#9a8f82', f: ['M30 6 Q38 5 41.5 12 L36 15.5 L34.5 19.5 L38 21.5 L43 18.5 Q43.5 27 35.5 28.5 Q31.5 29 29.5 27.5 L14 42 Q10.5 45 7.5 42 Q4.5 39 7.5 35.5 L22 20.5 Q20 16 22.5 11 Q25.5 7 30 6 Z'], d: ['C10.5 39 1'] },
  spinner: { c: '#81d4fa', f: ['C24 11 7', 'C12.7 30.5 7', 'C35.3 30.5 7', 'C24 24 5.5'], d: ['C24 11 2.6', 'C12.7 30.5 2.6', 'C35.3 30.5 2.6'], k: ['C24 24 1.8'] },
  sparkle: { c: '#f2b632', f: ['M22 6 Q24 20 38 24 Q24 28 22 42 Q20 28 6 24 Q20 20 22 6 Z', 'M37 5 Q37.8 9.7 42.5 10.5 Q37.8 11.3 37 16 Q36.2 11.3 31.5 10.5 Q36.2 9.7 37 5 Z'] },
  hanamaru: { c: '#ff8fa3', l: [scallop(24, 24, 15, 9, 2.6), 'M25.5 24.5 Q25 21 22 22 Q19 24 21.5 28 Q26 31.5 30 27 Q33.5 20 27 16.5 Q18 13.5 15 21.5 Q13 30 20 34.5'], h: ['C24 24 16'] },
  koma: { c: '#e0484a', f: ['M24 13 Q38 14 41.5 23 Q36 32 24 42 Q12 32 6.5 23 Q10 14 24 13 Z'], l: ['M24 13 V5'], d: ['M8 25 Q24 30 40 25'] },
  bento: { c: '#f2b632', f: [rr(6, 13, 36, 25, 3)], d: ['M24 13 V38', 'M24 25.5 H42', 'C15 25.5 4.5'], k: ['C15 25.5 1.6'] },
  chat: { c: '#5bc0de', f: ['M9 9 H39 Q43 9 43 13 V29 Q43 33 39 33 H22 L13 40 V33 H9 Q5 33 5 29 V13 Q5 9 9 9 Z'], k: ['C15.5 21 2', 'C24 21 2', 'C32.5 21 2'] },
  warn: { c: '#f2b632', f: ['M24 7 L42 39 H6 Z'], l: ['M24 18 V28'], k: ['C24 33.5 1.8'] },
  // ---- 再生 ----
  play: { c: '#ff6b4a', f: ['M15 9 L38 24 L15 39 Z'] },
  pause: { c: '#ff6b4a', f: [rr(12, 9, 8, 30, 2), rr(28, 9, 8, 30, 2)] },
  prev: { c: '#ff6b4a', f: ['M37 10 L17 24 L37 38 Z'], l: ['M11 10 V38'] },
  next: { c: '#ff6b4a', f: ['M11 10 L31 24 L11 38 Z'], l: ['M37 10 V38'] },
  close: { c: '#ff6b4a', l: ['M12 12 L36 36', 'M36 12 L12 36'] },
  // ---- カード ----
  rapid: { c: '#ff6b4a', f: ['M19 44 V20 Q19 15 23.5 15 Q28 15 28 20 V30 L35 31 Q39 32 38.5 36 L37 44 Z'], l: ['M23.5 10 V5', 'M15 12 L11.5 8.5', 'M32 12 L35.5 8.5'] },
  big: { c: '#ff6b4a', f: [rr(13, 15, 22, 18, 3)], d: ['M21 15 V33'], l: ['M10 12 L5 7', 'M5 12 V7 H10', 'M38 36 L43 41', 'M43 36 V41 H38'] },
  curve: { c: '#ff6b4a', f: [rr(5, 31, 16, 10, 2)], l: ['M15 28 Q19 11 38 12', 'M32 6.5 L39 12 L32.5 17.5'] },
  magnet: { c: '#e0484a', f: ['M10 8 H20 V24 Q20 28 24 28 Q28 28 28 24 V8 H38 V24 Q38 38 24 38 Q10 38 10 24 Z'], d: ['M10 15 H20', 'M28 15 H38'] },
  fullpower: { c: '#ff6b4a', f: ['M27 4 L11 27 H22 L19 44 L37 19 H26 Z'] },
  anchor: { c: '#4a90d9', f: ['C24 8.5 4'], l: ['M24 12.5 V41', 'M16 19 H32', 'M9 29 Q10 41 24 41 Q38 41 39 29', 'M5 32 L9 28 L13 32', 'M35 32 L39 28 L43 32'] },
  barrier: { c: '#f2b632', f: ['M5 20 H34 L43 24 L34 28 H5 Z'], d: ['M34 20 V28', 'M10 20 V28'], k: ['M40.3 22.8 L43 24 L40.3 25.2 Z'] },
  hold: { c: '#4a90d9', f: ['M6 33 Q5 24 13 23 L21 21 Q23 14 30 16 L39 26 Q44 30 42 35 H6 Z'], d: ['M6 30 H43', 'M24 21 L27 24', 'M28 18.5 L31 21.5'], l: ['M3 41 H45'] },
  mini: { c: '#4a90d9', f: [rr(17, 18, 14, 11, 2.5)], l: ['M5 6 L12 13', 'M7 13 H12 V8', 'M43 42 L36 35', 'M41 35 H36 V40'] },
  grip: { c: '#f39c4a', f: ['M14 44 V27 L9 19 Q7 15 10.5 13.5 Q13.5 12.5 15.5 16 L18 20 V10 Q18 7 21 7 Q24 7 24 10 V8 Q24 5 27 5 Q30 5 30 8 V10 Q30 7 33 7 Q36 7 36 10 V31 Q36 39 33 44 Z'], d: ['M15 37 H35', 'M24 10 V20', 'M30 10 V20'] },
  ruler: { c: '#f2b632', f: ['M4 17 H44 V31 H4 Z'], d: ['M10 17 V23', 'M16 17 V21', 'M22 17 V23', 'M28 17 V21', 'M34 17 V23', 'M40 17 V21'] },
  skip: { c: '#a98be0', h: ['C27 23 15'], l: ['M9 27 H20 L9 40 H20', 'M25 13 H34 L25 23 H34', 'M37 5 H43 L37 11 H43'] },
  wax: { c: '#5bc0de', f: ['M4 33 H44 V41 H4 Z', kira(15, 20, 8), kira(33, 13, 5.5)], d: ['M10 37 H18', 'M26 37 H38'] },
  swap: { c: '#a98be0', h: ['C24 24 14'], l: ['M8 17 H36', 'M30 11 L36 17 L30 23', 'M40 31 H12', 'M18 25 L12 31 L18 37'] },
  fan: { c: '#5bc0de', f: ['C22 20 13'], d: ['M22 20 Q26 8 32 13', 'M22 20 Q33 26 27 31', 'M22 20 Q10 26 12 15'], l: ['M22 33 V42', 'M14 42 H30', 'M38 14 Q42 13 44 15', 'M38 21 H45', 'M38 28 Q42 29 44 27'] },
  teleport: { c: '#a98be0', f: [rr(17, 19, 14, 10, 2.5), kira(39, 9, 5)], d: ['D C24 24 16'] },
  quake: { c: '#d08a50', f: ['M4 27 H44 V42 H4 Z'], d: ['M24 27 L20 32 L26 36 L22 42'], l: ['M9 11 L13 20', 'M39 11 L35 20', 'M24 6 V16'] },
  guruguru: { c: '#f2b632', f: ['C24 24 17'], d: ['M18 22 Q18 19 15.5 20 Q13.5 22 15.5 24.5 Q19 26 20.5 22', 'M30 22 Q30 19 32.5 20 Q34.5 22 32.5 24.5 Q29 26 27.5 22', 'M17 33 Q20.5 30 24 33 Q27.5 36 31 33'] },
  okawari: { c: '#ef7aa0', f: ['M9 21 H39 V41 H9 Z', 'M7 15 H41 V21 H7 Z'], d: ['M24 15 V41'], l: ['M24 15 Q16 4 12.5 10.5 Q11 15 24 15 Q37 15 35.5 10.5 Q32 4 24 15'] },
  hazure: { c: '#b4aa9c', f: [rr(11, 6, 26, 36, 3)], d: ['M18 18 L30 30', 'M30 18 L18 30'] },
  tameuchi: { c: '#2fae7a', f: [rr(5, 15, 35, 18, 3), 'M40 20 H44 V28 H40 Z'], d: ['M12 20 V28', 'M19 20 V28', 'M26 20 V28'] },
  cushion: { c: '#ff6b4a', h: ['M4 39 H44 V44 H4 Z'], l: ['M7 9 L22 35 L39 11', 'M32.5 10 L39 11 L40 17.5', 'M4 39 H44'] },
  pierce: { c: '#ff6b4a', f: [rr(17, 14, 14, 20, 3)], l: ['M4 24 H44', 'M38 18 L44 24 L38 30'] },
  bowling: { c: '#ffffff', f: ['M24 4 Q29 4 29 10 Q29 14 27 17 Q33 24 32 33 Q31 43 24 43 Q17 43 16 33 Q15 24 21 17 Q19 14 19 10 Q19 4 24 4 Z'], l: ['M20.5 19.5 Q24 21.5 27.5 19.5'] },
  invisible: { c: '#c9d6e2', h: [rr(10, 14, 28, 20, 3)], d: ['D ' + rr(10, 14, 28, 20, 3)], f: [kira(39, 9, 4.5)] },
  pencase: { c: '#4a90d9', f: [rr(4, 15, 40, 19, 6)], d: ['D M9 21 H39'], k: ['M37 19.5 H41 V26 H37 Z'] },
  extralife: { c: '#ef7aa0', f: [heart], d: ['M24 18 V30', 'M18 24 H30'] },
  crumbs: { c: '#d8c3a5', f: ['C13 31 4.5', 'C25 35 5.5', 'C36 28 3.8', 'C20 20 3.2', 'C34 40 3', 'C11 41 2.4'] },
  reverse: { c: '#a98be0', l: ['M11 19 Q24 5 37 19', 'M37 11.5 V19 H29.5', 'M37 29 Q24 43 11 29', 'M11 36.5 V29 H18.5'] },
  shrinkbeam: { c: '#f2b632', f: ['M4 19 H24 L33 12 V36 L24 29 H4 Z'], l: ['M38 16 L44 12', 'M38 24 H45', 'M38 32 L44 36'] },
  thief: { c: '#a98be0', f: ['M5 22 Q5 14 14 15 Q20 16 24 19 Q28 16 34 15 Q43 14 43 22 Q43 31 33 31 Q27 31 24 26 Q21 31 15 31 Q5 31 5 22 Z'], k: ['C15 23 3', 'C33 23 3'] },
  jump: { c: '#2fae7a', f: [rr(15, 8, 18, 13, 2.5)], d: ['M15 13 H33'], l: ['M18 26 V33', 'M24 26 V39', 'M30 26 V33'] },
  curling: { c: '#4aa3d8', f: ['C24 24 17'], d: ['C24 24 11'], k: ['C24 24 4.5'] },
  center: { c: '#ff6b4a', f: ['C24 24 17'], d: ['C24 24 11', 'C24 24 5'], k: ['C24 24 1.8'] },
  rewind: { c: '#a98be0', f: ['M24 10 L6 24 L24 38 Z', 'M42 10 L24 24 L42 38 Z'] },
  tilt: { c: '#5bc0de', f: ['M6 41 L42 41 L6 7 Z'], d: ['M12.5 35 H27 L12.5 21 Z'] },
  blackout: { c: '#9a8f82', f: ['M14 16 H34 V25 Q34 33 24 33 Q14 33 14 25 Z'], l: ['M19 16 V7', 'M29 16 V7', 'M24 33 V39 Q24 44 30 44 H36'] },
  roulette: { c: '#ef7aa0', f: ['C24 26 16'], d: ['M24 10 V42', 'M8 26 H40', 'M12.7 14.7 L35.3 37.3', 'M35.3 14.7 L12.7 37.3'], k: ['C24 26 3', 'M20 2 H28 L24 8 Z'] },
  choice: { c: '#ef7aa0', f: ['M5 15 L20 12 L25 38 L10 41 Z', 'M25 9 H42 V37 H25 Z'], d: ['M29 23 L33 28 L39 17'] },
  shuffle: { c: '#a98be0', l: ['M5 14 H13 Q21 14 25 24 Q29 34 37 34 H43', 'M5 34 H13 Q21 34 25 24 Q29 14 37 14 H43', 'M38 9 L43 14 L38 19', 'M38 29 L43 34 L38 39'] },
  blackhole: { c: '#6b4ea8', f: ['C24 24 17'], d: ['M24 24 Q28 22 27 19 Q24 14 18 18 Q12 24 18 31 Q25 37 33 31 Q40 24 36 14'], k: ['C24 24 2.6'] },
  seating: { c: '#d08a50', f: [rr(14, 5, 20, 13, 2), rr(10, 22, 28, 6, 2)], l: ['M16 18 V22', 'M32 18 V22', 'M13 28 V42', 'M35 28 V42'] },
  // ---- 対戦中の しるし・スタンプ ----
  berry: { c: '#e0484a', f: ['M24 44 Q8 34 10 21 Q12 14 24 15 Q36 14 38 21 Q40 34 24 44 Z'], l: ['M15 15 L24 10 L33 15', 'M24 10 V5'], k: ['C19 24 1.3', 'C29 24 1.3', 'C24 30 1.3', 'C18 33 1.3', 'C30 33 1.3', 'C24 38 1.3'] },
  snow: { c: '#81d4fa', h: ['C24 24 15'], l: ['M24 6 V42', 'M8.4 15 L39.6 33', 'M39.6 15 L8.4 33', 'M19 9 L24 13 L29 9', 'M19 39 L24 35 L29 39', 'M8 22 L12.5 19 L10.5 13.5', 'M40 26 L35.5 29 L37.5 34.5', 'M40 22 L35.5 19 L37.5 13.5', 'M8 26 L12.5 29 L10.5 34.5'] },
  ghost: { c: '#c9d6e2', f: ['M10 42 V22 Q10 8 24 8 Q38 8 38 22 V42 L33 38 L29 42 L24 38 L19 42 L15 38 Z'], k: ['C19 22 2.4', 'C29 22 2.4'] },
  heart: { c: '#ef7aa0', f: [heart] },
  thumb: { c: '#f2b632', f: ['M15 22 H20 L26 8 Q31 8 30 15 L29 20 H38 Q42 21 41 25 L38 38 Q37 41 33 41 H15 Z', rr(6, 21, 9, 21, 2)] },
  megaphone: { c: '#ff6b4a', f: ['M8 19 H16 L36 9 V39 L16 29 H8 Z'], l: ['M13 29 L16 40 H21 L19 30'], d: ['M40 18 Q44 24 40 30'] },
  smile: { c: '#f2b632', f: ['C24 24 17'], k: ['C18 21 2.3', 'C30 21 2.3'], d: ['M16 28 Q24 36 32 28'] },
};

// ふち の 色を かえて 使う（ランクの メダル など）
const TINT = {
  bronze: ['medal', '#d08a50'],
  silver: ['medal', '#b8c2cc'],
  gold: ['medal', '#f2b632'],
};

function shape(s, attrs) {
  let dash = '';
  if (s.startsWith('D ')) {
    s = s.slice(2);
    dash = ' stroke-dasharray="3.2 3.6"';
  }
  if (/^C\s?\d/.test(s)) {
    const [x, y, r] = s.slice(1).trim().split(/\s+/);
    return `<circle cx="${x}" cy="${y}" r="${r}" ${attrs}${dash}/>`;
  }
  return `<path d="${s}" ${attrs}${dash}/>`;
}

function defOf(name) {
  if (TINT[name]) return { ...ICONS[TINT[name][0]], c: TINT[name][1] };
  return ICONS[name];
}

const FILTER_ID = 'kdl-wobble';
const FILTER = `<filter id="${FILTER_ID}" x="-15%" y="-15%" width="130%" height="130%"><feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed="2" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.2" xChannelSelector="R" yChannelSelector="G"/></filter>`;

function body(def, { color, ink = INK } = {}) {
  const c = color || def.c;
  const f = def.f || [];
  const hl = `<g transform="translate(2.4 2.4)" fill="${c}" fill-opacity="${c === '#ffffff' ? 1 : 0.45}">${[...f, ...(def.h || [])].map((s) => shape(s, '')).join('')}</g>`;
  const pen = (w) => `fill="none" stroke="${ink}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;
  const lines =
    `<g filter="url(#${FILTER_ID})">` +
    f.map((s) => shape(s, pen(2.6))).join('') +
    (def.l || []).map((s) => shape(s, pen(2.6))).join('') +
    (def.d || []).map((s) => shape(s, pen(2.1))).join('') +
    (def.k || []).map((s) => shape(s, `fill="${ink}"`)).join('') +
    '</g>';
  return hl + lines;
}

// HTML 用（文字の 大きさに あわせる）。cls で 大きさを かえられる
let defsReady = false;
function ensureDefs() {
  if (defsReady || typeof document === 'undefined') return;
  defsReady = true;
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('width', '0');
  s.setAttribute('height', '0');
  s.setAttribute('aria-hidden', 'true');
  s.style.position = 'absolute';
  s.innerHTML = `<defs>${FILTER}</defs>`;
  (document.body || document.documentElement).appendChild(s);
}

export function ic(name, cls = '', opts) {
  const def = defOf(name);
  if (!def) return '';
  ensureDefs();
  return `<svg class="ic ${cls}" viewBox="0 0 48 48" aria-hidden="true">${body(def, opts)}</svg>`;
}

// canvas 用。読みこみ前は null（毎フレーム 描く ところでは 次の フレームで 出る）
const imgCache = new Map();
export function iconImg(name, opts) {
  const key = name + JSON.stringify(opts || {});
  let img = imgCache.get(key);
  if (!img) {
    const def = defOf(name);
    if (!def || typeof Image === 'undefined') return null;
    img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="-2 -2 52 52"><defs>${FILTER}</defs>${body(def, opts)}</svg>`);
    imgCache.set(key, img);
  }
  return img.complete && img.naturalWidth ? img : null;
}
/** 1回だけ 描く 画像（結果の 画像 など）は これで 読みこみを まつ */
export function loadIcon(name, opts) {
  iconImg(name, opts);
  const img = imgCache.get(name + JSON.stringify(opts || {}));
  if (!img) return Promise.resolve(null);
  if (img.complete && img.naturalWidth) return Promise.resolve(img);
  return new Promise((res) => {
    img.onload = () => res(img);
    img.onerror = () => res(null);
  });
}
/** canvas に まん中を あわせて 描く */
export function drawIcon(ctx, name, x, y, size, opts) {
  const img = iconImg(name, opts);
  if (!img) return false;
  ctx.drawImage(img, x - size / 2, y - size / 2, size, size);
  return true;
}
