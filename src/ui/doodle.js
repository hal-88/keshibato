// 落書き風：ボタン・まど・タイルなどに「ペンで なぞった ふち」と「ペンの しゃせんの 影」を 描く。
// 絵は その部品の 背景（background-image）に する。中身を かきかえても 消えない・スクロールしても ずれない。
// 色は CSS の --dd-fill（色 か url(#dd-rainbow) など）、角の まるさは --dd-r、
// --dd-sh: none で 影なし、--dd-shape: underline で 下に 線だけ（上の 帯など）。
import { ic } from './icons.js';

// 消しゴム以外の 部品。ここに 入れると 落書き風に なる
export const DOODLE_SEL = [
  '.btn', '.om-tile', '.ttl-start', '.ttl-card', '.ttl-icon > span',
  '.modal', '.roulette-box', '.reward', '.streak-head', '.online-card', '.lobby-member', '.lobby-code',
  '.ranking li', '.zukan-cell', '.choice', '.slot', '.count-btn', '.tab.on', '.sfx-cat', '.sfx-opt', '.pick-detail',
  '.ebar-info', '.rate-result', '.ten-btn', '.ten-card', '.maint-box', '.pull-guide', '.rv-top', '.rv-bar',
  '.replay-mini', '.spin-ctl', '.stamp-btn', '.stamp-palette', '.stamp', '.key', '.code-display span', '.br-match',
  '.card-btn', '.hud', '.banner', '.hint', '.card', '.picker-item', '.desk-pick-btn', '.eraser-picker', '.gacha-info',
  '.invite-banner', '.test-badge', '.announce', '.secret-note', '.replay-box', '.share-modal', '.tab-arrow', '.gacha-arrow',
  '.sc-cell', '.ebar-chip', '.install-link', '.ttl-trophy', '.ttl-dot', '.om-rate', '.vs-box', '.champ-reward', '.tour-create',
].join(', ');

// いつも 落書き風に する もの（CSS で もとの 背景を 消して あるので 見た目で 決められない）
const ALWAYS = '.btn, .om-tile, .ttl-start, .ttl-card, .ttl-icon > span, .hud, .card, .card-btn, .choice, .zukan-cell, .hint, .tab.on';
const INK = '#3a3026';
const FILTER = `<filter id="w" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed="2" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.2" xChannelSelector="R" yChannelSelector="G"/></filter>`;
const HATCH = `<pattern id="h" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" stroke="${INK}" stroke-width="1.7"/></pattern>`;
// 特別な 色（レア など）。蛍光ペンを 何色か 重ねた 感じ
const GRADS = {
  'dd-rainbow': ['#ffd1dc', '#fff1b8', '#c9f2d9', '#cfe4ff', '#e6d5ff'],
  'dd-galaxy': ['#d9d2ff', '#c7dcff', '#f3d2ff'],
  'dd-legend': ['#fff0b3', '#ffd1b8', '#ffc2dc'],
  'dd-gold': ['#fff6cc', '#ffe08a'],
};

const rr = (x, y, w, h, r) => {
  r = Math.max(0, Math.min(r, h / 2, w / 2));
  return `M${x + r} ${y} H${x + w - r} Q${x + w} ${y} ${x + w} ${y + r} V${y + h - r} Q${x + w} ${y + h} ${x + w - r} ${y + h} H${x + r} Q${x} ${y + h} ${x} ${y + h - r} V${y + r} Q${x} ${y} ${x + r} ${y} Z`;
};

function svgFor(w, h, { fill, r, shadow, shape, lw }) {
  let defs = FILTER;
  const g = /^url\(#(dd-[a-z]+)\)$/.exec(fill);
  if (g && GRADS[g[1]]) {
    const cs = GRADS[g[1]];
    defs += `<linearGradient id="g" x1="0" y1="0" x2="1" y2="1">${cs.map((c, i) => `<stop offset="${i / (cs.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient>`;
    fill = 'url(#g)';
  }
  if (shape === 'underline') {
    // 上の 帯：紙の 色で ぬって、下に ゆれた 線
    // まっすぐな 線は ゆれの 範囲が 0に なるので、範囲を 画面の 大きさで きめる
    const fu = `<filter id="wu" filterUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${h}"><feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed="2" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.2" xChannelSelector="R" yChannelSelector="G"/></filter>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs>${fu}</defs><rect width="${w}" height="${h}" fill="${fill}"/><path d="M-4 ${h - 2.5} H${w + 4}" stroke="${INK}" stroke-width="${lw}" filter="url(#wu)"/></svg>`;
  }
  const sx = shadow ? 4 : 0;
  const sy = shadow ? 5 : 0;
  const bw = w - 3 - sx;
  const bh = h - 3 - sy;
  const body = rr(1.5, 1.5, bw, bh, r);
  if (shadow) defs += HATCH;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs>${defs}</defs>` +
    (shadow ? `<path d="${rr(1.5 + sx, 1.5 + sy, bw, bh, r)}" fill="url(#h)" opacity=".7"/>` : '') +
    `<path d="${body}" fill="${fill}"/>` +
    `<path d="${body}" fill="none" stroke="${INK}" stroke-width="${lw}" stroke-linejoin="round" filter="url(#w)"/></svg>`
  );
}

// 色の 文字（color-mix など）を 「rgb(…)」に して SVG で 使えるように する
let probe = null;
function resolveColor(c, el) {
  if (/^(#|rgb|url\()/.test(c)) return c;
  probe ||= Object.assign(document.createElement('i'), { hidden: true });
  el.appendChild(probe);
  probe.style.color = '';
  probe.style.color = c;
  const out = probe.style.color ? getComputedStyle(probe).color : '#fffdf7';
  probe.remove();
  return out;
}

// 落書き風を やめる（.on が とれた タブ など）
function undraw(el) {
  el.__dd = false;
  el.__ddKey = null;
  for (const k of ['backgroundColor', 'backgroundImage', 'backgroundSize', 'backgroundPosition', 'backgroundRepeat', 'backgroundAttachment', 'boxShadow', 'borderColor']) el.style[k] = '';
}

// もともと「四角い 部品」に 見えているか（色・影・ふちの どれかが ある）
function looksLikeBox(el) {
  const cs = getComputedStyle(el);
  const bg = cs.backgroundColor;
  const hasBg = bg && bg !== 'transparent' && !/rgba\([^)]*,\s*0\)$/.test(bg);
  const hasImg = cs.backgroundImage && cs.backgroundImage !== 'none';
  const hasShadow = cs.boxShadow && cs.boxShadow !== 'none';
  const hasBorder = ['Top', 'Right', 'Bottom', 'Left'].some((k) => parseFloat(cs[`border${k}Width`]) > 0 && !/rgba\([^)]*,\s*0\)$|transparent/.test(cs[`border${k}Color`]));
  return hasBg || hasImg || hasShadow || hasBorder;
}

// 影の ぶん（右と 下）、中の すき間を 少し ふやして 文字が ふちに かからないように
function makeRoom(el, cs) {
  if (el.__ddRoom) return;
  el.__ddRoom = true;
  const need = { Top: 4, Left: 6, Right: 13, Bottom: 11 };
  for (const k of Object.keys(need)) {
    const now = parseFloat(cs[`padding${k}`]) || 0;
    if (now < need[k]) el.style[`padding${k}`] = `${need[k]}px`;
  }
}

function draw(el) {
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  if (!w || !h) return;
  const cs = getComputedStyle(el);
  // --dd-* は 親から 受けつがれて しまうので、親と 同じ 値なら 「この部品には 書いていない」と みなす
  const pcs = el.parentElement ? getComputedStyle(el.parentElement) : null;
  const v = (k) => {
    const mine = cs.getPropertyValue(k).trim();
    return pcs && mine === pcs.getPropertyValue(k).trim() ? '' : mine;
  };
  const fill = resolveColor(v('--dd-fill') || '#fffdf7', el);
  const r = v('--dd-r') ? parseFloat(v('--dd-r')) : Math.min(parseFloat(cs.borderTopLeftRadius) || 12, 40);
  const small = Math.min(w, h) < 40;
  const shadow = v('--dd-sh') !== 'none' && !small;
  const shape = v('--dd-shape');
  const lw = small ? 2 : 2.5;
  if (shadow && shape !== 'underline') makeRoom(el, cs);
  const key = `${w}x${h}|${fill}|${r}|${shadow}|${shape}`;
  if (el.__ddKey === key) return;
  el.__ddKey = key;
  const svg = svgFor(w, h, { fill, r, shadow, shape, lw });
  const st = el.style;
  st.backgroundColor = 'transparent';
  st.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  st.backgroundSize = `${w}px ${h}px`;
  st.backgroundPosition = '0 0';
  st.backgroundRepeat = 'no-repeat';
  st.backgroundAttachment = 'local' === v('--dd-attach') ? 'local' : 'scroll';
  st.boxShadow = 'none';
  if (shape !== 'underline' && v('--dd-keep-border') !== '1') st.borderColor = 'transparent';
}

export function setupDoodle(root) {
  if (typeof document === 'undefined' || !root) return;
  ic('star'); // ロゴの ゆれる ペン（icons.js の フィルター）も 用意
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver((es) => es.forEach((e) => draw(e.target))) : null;
  const add = (el) => {
    if (el.__dd) return;
    if (!el.matches(ALWAYS) && !looksLikeBox(el)) return; // ただの 入れもの（色も ふちも ない）は そのまま
    el.__dd = true;
    if (ro) ro.observe(el);
    draw(el);
  };
  const scan = (node) => {
    if (node.matches?.(DOODLE_SEL)) add(node);
    node.querySelectorAll?.(DOODLE_SEL).forEach(add);
  };
  scan(root);
  new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.type === 'attributes') {
        // .on / .selected / .primary など：色が かわったら 描きなおす
        const t = m.target;
        const match = t.matches?.(DOODLE_SEL);
        if (t.__dd && !match) {
          for (const k of ['Top', 'Left', 'Right', 'Bottom']) t.style[`padding${k}`] = '';
          t.__ddRoom = false;
          undraw(t);
          ro?.unobserve(t);
        } else if (t.__dd) draw(t);
        else if (match) add(t);
        continue;
      }
      for (const n of m.addedNodes) if (n.nodeType === 1) scan(n);
    }
  }).observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  document.fonts?.ready.then(() => root.querySelectorAll(DOODLE_SEL).forEach((el) => el.__dd && draw(el)));
}
