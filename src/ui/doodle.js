// 落書き風の ふち：ボタンや タイルに「ペンで なぞった ふち」と「ペンの しゃせんの 影」を 描く。
// 色・角の まるさは CSS で きめる（--dd-fill・--dd-r）。大きさが かわったら 描きなおす。
import { ic } from './icons.js';

const SEL = '.btn, .om-tile, .ttl-start, .ttl-card, .ttl-icon > span';
const INK = '#3a3026';
const P = 4; // ふちの 外の よゆう

const rr = (x, y, w, h, r) => {
  r = Math.min(r, h / 2, w / 2);
  return `M${x + r} ${y} H${x + w - r} Q${x + w} ${y} ${x + w} ${y + r} V${y + h - r} Q${x + w} ${y + h} ${x + w - r} ${y + h} H${x + r} Q${x} ${y + h} ${x} ${y + h - r} V${y + r} Q${x} ${y} ${x + r} ${y} Z`;
};

function draw(el) {
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  if (!w || !h) return;
  const cs = getComputedStyle(el);
  const fill = cs.getPropertyValue('--dd-fill').trim() || '#fffdf7';
  const r = parseFloat(cs.getPropertyValue('--dd-r')) || 16;
  const key = `${w}x${h}|${fill}|${r}`;
  if (el.__ddKey === key) return;
  el.__ddKey = key;
  el.querySelector(':scope > svg.dd-frame')?.remove();
  const body = rr(P, P, w, h, r);
  el.insertAdjacentHTML(
    'afterbegin',
    `<svg class="dd-frame" width="${w + P * 2 + 6}" height="${h + P * 2 + 7}" aria-hidden="true">
      <path class="dd-sh" d="${rr(P + 4, P + 5, w, h, r)}" fill="url(#dd-hatch)" opacity=".7"/>
      <path d="${body}" fill="${fill}"/>
      <path d="${body}" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round" filter="url(#kdl-wobble)"/>
    </svg>`,
  );
}

export function setupDoodle(root) {
  if (typeof document === 'undefined' || !root) return;
  ic('star'); // ゆれる ペンの フィルターを 用意（icons.js）
  const defs = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  defs.setAttribute('width', '0');
  defs.setAttribute('height', '0');
  defs.setAttribute('aria-hidden', 'true');
  defs.style.position = 'absolute';
  defs.innerHTML = `<defs><pattern id="dd-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" stroke="${INK}" stroke-width="1.7"/></pattern></defs>`;
  document.body.appendChild(defs);

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver((es) => es.forEach((e) => draw(e.target))) : null;
  const add = (el) => {
    if (el.__dd) return;
    el.__dd = true;
    if (ro) ro.observe(el);
    draw(el);
  };
  const scan = (node) => {
    if (node.matches?.(SEL)) add(node);
    node.querySelectorAll?.(SEL).forEach(add);
  };
  scan(root);
  const redraw = (el) => {
    el.__ddKey = null;
    draw(el);
  };
  new MutationObserver((ms) => {
    for (const m of ms) {
      const t = m.target;
      if (m.type === 'attributes') {
        // primary に なった など：色が かわったら 描きなおす
        if (t.__dd) draw(t);
        continue;
      }
      for (const n of m.addedNodes) if (n.nodeType === 1 && !n.classList?.contains('dd-frame')) scan(n);
      // ボタンの 中身を innerHTML で かえると ふちも 消えるので 描きなおす
      if (t.__dd && !t.querySelector(':scope > svg.dd-frame')) redraw(t);
    }
  }).observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  // 文字が 読みこまれて 大きさが かわったときも
  document.fonts?.ready.then(() => root.querySelectorAll(SEL).forEach(draw));
}
