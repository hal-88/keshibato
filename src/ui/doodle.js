// 落書き風：ボタン・まど・タイルなどに「ペンで なぞった ふち」と「ペンの しゃせんの 影」を 描く。
// 絵は その部品の 背景（background-image）に する。中身を かきかえても 消えない・スクロールしても ずれない。
// 色は CSS の --dd-fill（色 か dd-rainbow などの 名前）、角の まるさは --dd-r、
// --dd-sh: none で 影なし、--dd-shape: underline で 下に 線だけ（上の 帯など）。
// --dd-grid: 1 で 方眼の 紙、--dd-dash: 1 で ふちを 点線に、--dd-ink で ふちの 色。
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
  // ガチャの 機械と カプセル
  '.gacha-dome', '.gacha-body', '.gacha-handle', '.gacha-handle > span', '.gacha-out', '.gacha-label', '.capsule', '.cap-top', '.cap-bot',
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
  // カプセル用の 濃い色（スーパーレア・ウルトラ）
  'dd-vivid': ['#ff6b6b', '#ffd54f', '#6fcf97', '#5aa9ef', '#b98ae6'],
  'dd-space': ['#5b3fd6', '#3f8fe0', '#c25be8'],
};

// 角ごとに まるさが ちがう 四角（[左上, 右上, 右下, 左下]）。角は 円の 弧で
const rr = (x, y, w, h, r) => {
  let [tl, tr, br, bl] = (Array.isArray(r) ? r : [r, r, r, r]).map((v) => Math.max(0, v));
  const f = Math.min(1, w / (tl + tr || 1), w / (bl + br || 1), h / (tl + bl || 1), h / (tr + br || 1));
  [tl, tr, br, bl] = [tl, tr, br, bl].map((v) => v * f);
  const a = (rad, ex, ey) => (rad ? `A${rad} ${rad} 0 0 1 ${ex} ${ey}` : `L${ex} ${ey}`);
  return `M${x + tl} ${y} H${x + w - tr} ${a(tr, x + w, y + tr)} V${y + h - br} ${a(br, x + w - br, y + h)} H${x + bl} ${a(bl, x, y + h - bl)} V${y + tl} ${a(tl, x + tl, y)} Z`;
};

// 色（dd-… の 名前の ときは 蛍光ペンを 重ねた グラデーション）
// CSS に url(#dd-…) と 書かない こと：読み出した 形が ブラウザで ちがい（Safari は url(\#dd-…) に なる ことが ある）、色が 見つからないと 背景が まっ黒に なる（2026-12-24）
function paint(fill, id, defs) {
  const cs = GRADS[fill];
  if (cs) {
    defs.push(`<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">${cs.map((c, i) => `<stop offset="${i / (cs.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient>`);
    return `url(#${id})`;
  }
  return fill;
}

function svgFor(w, h, { fill, fill2, r, shadow, shape, lw, shine, grid, dash, ink = INK }) {
  const defs = [FILTER];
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
  if (shadow) defs.push(HATCH);
  const top = paint(fill, 'g1', defs);
  let inside = `<path d="${body}" fill="${top}"/>`;
  if (fill2) {
    // カプセル：上は 色、下は 紙の 色（まん中で 分ける）
    const bottom = paint(fill2, 'g2', defs);
    defs.push(`<clipPath id="c"><path d="${body}"/></clipPath>`);
    inside += `<rect x="0" y="${1.5 + bh / 2}" width="${w}" height="${h}" fill="${bottom}" clip-path="url(#c)"/><path d="M1.5 ${1.5 + bh / 2} H${1.5 + bw}" stroke="${INK}" stroke-width="${lw * 0.8}" filter="url(#w)"/>`;
  }
  if (grid) {
    // 方眼の ノート（20px ごとの うすい 線）
    defs.push(`<pattern id="gr" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0 V20 M0 20 H20" fill="none" stroke="#ece2cf" stroke-width="1"/></pattern>`);
    inside += `<path d="${body}" fill="url(#gr)"/>`;
  }
  if (shape === 'hole') {
    // 取り出し口：中を しゃせんで 暗く
    if (!shadow) defs.push(HATCH);
    inside += `<path d="${body}" fill="url(#h)" opacity=".45"/>`;
  }
  let gloss = '';
  if (shine) {
    // 左上に 白い ひかりの 線（丸い ものに）
    const s = Math.min(bw, bh);
    const cx = 1.5 + bw / 2;
    const cy = 1.5 + s / 2;
    const rad = s * 0.34;
    const p = (deg) => `${(cx + rad * Math.cos((deg * Math.PI) / 180)).toFixed(1)} ${(cy + rad * Math.sin((deg * Math.PI) / 180)).toFixed(1)}`;
    gloss = `<path d="M${p(200)} A${rad} ${rad} 0 0 1 ${p(250)}" fill="none" stroke="#fff" stroke-width="${Math.max(2, s * 0.07)}" stroke-linecap="round" opacity=".9"/>`;
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs>${defs.join('')}</defs>` +
    (shadow ? `<path d="${rr(1.5 + sx, 1.5 + sy, bw, bh, r)}" fill="url(#h)" opacity=".7"/>` : '') +
    inside +
    gloss +
    `<path d="${body}" fill="none" stroke="${ink}" stroke-width="${lw}" stroke-linejoin="round"${dash ? ' stroke-dasharray="7 6" stroke-linecap="round"' : ''} filter="url(#w)"/></svg>`
  );
}

// 色の 文字（color-mix など）を 「rgb(…)」に して SVG で 使えるように する
let probe = null;
function resolveColor(c, el) {
  if (/^(#|rgb)/.test(c) || GRADS[c]) return c;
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
  for (const k of ['backgroundColor', 'backgroundImage', 'backgroundSize', 'backgroundPosition', 'backgroundOrigin', 'backgroundClip', 'backgroundRepeat', 'backgroundAttachment', 'boxShadow', 'borderColor']) el.style[k] = '';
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
  // --dd-* は 受けつがれない ように 登録してある（setupDoodle）。登録できない 古い 端末だけ、
  // 親と 同じ 値なら 「この部品には 書いていない」と みなす
  const pcs = !registered && el.parentElement ? getComputedStyle(el.parentElement) : null;
  const v = (k) => {
    const mine = cs.getPropertyValue(k).trim();
    return pcs && mine === pcs.getPropertyValue(k).trim() ? '' : mine;
  };
  const fill = resolveColor(v('--dd-fill') || '#fffdf7', el);
  const f2 = v('--dd-fill2');
  const fill2 = f2 ? resolveColor(f2, el) : '';
  // 角の まるさ：--dd-r が なければ CSS の border-radius（角ごと・％も）
  const corner = (k) => {
    const t = (cs[`border${k}Radius`] || '0').split(' ')[0];
    const n = parseFloat(t) || 0;
    return t.endsWith('%') ? Math.min((n / 100) * w, h) : Math.min(n, 400);
  };
  const r = v('--dd-r') ? parseFloat(v('--dd-r')) : ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map(corner);
  const shine = v('--dd-shine') === '1';
  const small = Math.min(w, h) < 40;
  const shadow = v('--dd-sh') !== 'none' && !small;
  const shape = v('--dd-shape');
  const lw = small ? 2 : 2.5;
  const grid = v('--dd-grid') === '1';
  const dash = v('--dd-dash') === '1';
  const ink = v('--dd-ink') ? resolveColor(v('--dd-ink'), el) : INK;
  if (shadow && shape !== 'underline') makeRoom(el, cs);
  const key = `${w}x${h}|${fill}|${fill2}|${r}|${shadow}|${shape}|${shine}|${grid}|${dash}|${ink}`;
  if (el.__ddKey === key) return;
  el.__ddKey = key;
  const svg = svgFor(w, h, { fill, fill2, r, shadow, shape, lw, shine, grid, dash, ink });
  const st = el.style;
  st.backgroundColor = 'transparent';
  st.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  st.backgroundSize = `${w}px ${h}px`;
  st.backgroundPosition = '0 0';
  st.backgroundOrigin = 'border-box'; // もとの ふちの 太さで ずれないように
  st.backgroundClip = 'border-box';
  st.backgroundRepeat = 'no-repeat';
  st.backgroundAttachment = 'local' === v('--dd-attach') ? 'local' : 'scroll';
  st.boxShadow = 'none';
  if (shape !== 'underline' && v('--dd-keep-border') !== '1') st.borderColor = 'transparent';
}

let registered = false;
export function setupDoodle(root) {
  if (typeof document === 'undefined' || !root) return;
  // 色などの 設定が 中の 部品に 受けつがれないように
  registered = typeof CSS !== 'undefined' && typeof CSS.registerProperty === 'function';
  if (registered) {
    for (const name of ['--dd-fill', '--dd-fill2', '--dd-r', '--dd-sh', '--dd-shape', '--dd-shine', '--dd-attach', '--dd-keep-border', '--dd-grid', '--dd-dash', '--dd-ink']) {
      try {
        CSS.registerProperty({ name, syntax: '*', inherits: false });
      } catch (e) {
        if (e?.name !== 'InvalidModificationError') registered = false; // もう 登録ずみ なら そのまま
      }
    }
  }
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
