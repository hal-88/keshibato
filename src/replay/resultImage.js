// 対戦結果の シェア画像（1080×1080。SNS で 見やすい 正方形）。
// 勝った 消しゴムを 大きく、みんなの 順位と 消しゴム、机・ターン数・日付、ロゴを のせる。

import { drawEraserPic } from '../render/eraserPic.js';
import { eraserExtent } from '../logic/geometry.js';
import { loadIcon } from '../ui/icons.js';
import { T, LOGO, FONT, isJa } from '../i18n.js';
import { isCrazyGames } from '../platform.js';

// 横文字は 2つの あいだに すきま
const LOGO_A = isJa() || /^[^A-Z]/.test(LOGO.a) ? LOGO.a : `${LOGO.a} `;
const LOGO_B = LOGO.b;
const S = 1080;

/**
 * @param {object} d
 *   headline … 「赤の 勝ち！」など（文字だけ）
 *   sub      … 下の 一言
 *   players  … [{ name, color, eraser }]
 *   ranking  … 順位の じゅんの プレイヤー番号（なければ そのまま）
 *   winner   … 勝った プレイヤー番号（引き分けは null）
 *   hero / heroAngle / color / notes … レイド用：まん中の 絵・かたむき・見出しの 色・「1位」の かわりに 出す 文字（人ごと）
 *   deskName・turns
 * @returns {Promise<Blob>}
 */
export async function makeResultImage(d) {
  await document.fonts?.ready;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d');

  // 方眼の ノート
  ctx.fillStyle = '#fbf6ec';
  ctx.fillRect(0, 0, S, S);
  ctx.strokeStyle = '#efe4d0';
  ctx.lineWidth = 2;
  for (let x = 0; x <= S; x += 45) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, S);
    ctx.stroke();
  }
  for (let y = 0; y <= S; y += 45) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(S, y);
    ctx.stroke();
  }

  const text = (str, x, y, size, color, { align = 'center', weight = 800, stroke = 0, max = 0 } = {}) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    // はみ出す ときだけ 小さく する
    const wide = max ? ctx.measureText(str).width : 0;
    if (wide > max) ctx.font = `${weight} ${Math.floor((size * max) / wide)}px ${FONT}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    if (stroke) {
      ctx.lineWidth = stroke;
      ctx.strokeStyle = '#fff';
      ctx.lineJoin = 'round';
      ctx.strokeText(str, x, y);
    }
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  };
  const eraser = (def, x, y, size, angle = -0.15) => {
    const k = size / (eraserExtent(def) * 2 || 40);
    drawEraserPic(ctx, def, x, y, angle, { scale: k, shadow: true });
  };

  // ロゴ
  ctx.font = `800 66px ${FONT}`;
  const w1 = ctx.measureText(LOGO_A).width;
  const w2 = ctx.measureText(LOGO_B).width;
  const lx = S / 2 - (w1 + w2) / 2;
  text(LOGO_A, lx, 78, 66, '#3b2f22', { align: 'left', stroke: 10 });
  text(LOGO_B, lx + w1, 78, 66, '#ff6b4a', { align: 'left', stroke: 10 });

  // 結果
  const winColor = d.winner != null ? d.players[d.winner]?.color || '#3b2f22' : d.color || '#3b2f22';
  text(d.headline || '', S / 2, 190, 92, winColor, { stroke: 14, max: S - 120 });
  if (d.winner != null || d.hero) {
    // 光の 輪
    const g = ctx.createRadialGradient(S / 2, 400, 30, S / 2, 400, 230);
    g.addColorStop(0, 'rgba(255,230,120,0.85)');
    g.addColorStop(1, 'rgba(255,230,120,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(S / 2, 400, 230, 0, Math.PI * 2);
    ctx.fill();
    if (d.hero) eraser(d.hero, S / 2, 425, 270, d.heroAngle);
    else eraser(d.players[d.winner].eraser, S / 2, 420, 262);
    const crown = d.hero ? null : await loadIcon('crown');
    if (crown) ctx.drawImage(crown, S / 2 - 40, 215, 80, 80);
  }
  if (d.sub) text(d.sub, S / 2, 600, 40, '#6d5d49', { stroke: 8 });

  // みんなの 順位
  const order = d.ranking?.length ? d.ranking : d.players.map((_, i) => i);
  const n = order.length;
  const cw = Math.min(240, (S - 80) / n - 16);
  const total = n * cw + (n - 1) * 16;
  order.forEach((pi, r) => {
    const p = d.players[pi];
    if (!p) return;
    const x = S / 2 - total / 2 + r * (cw + 16);
    const y = 660;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect?.(x, y, cw, 250, 26);
    ctx.fill();
    ctx.stroke();
    if (d.notes) text(d.notes[pi], x + cw / 2, y + 34, 30, '#7b3fa8', { max: cw - 20 });
    else text(T(`{0}位`, r + 1), x + cw / 2, y + 34, 34, r === 0 && d.winner != null ? '#e0a800' : '#8a7a66');
    eraser(p.eraser, x + cw / 2, y + 107, Math.min(82, cw * 0.43));
    text(p.name, x + cw / 2, y + 182, 34, p.color, { max: cw - 20 });
    ctx.font = `700 24px ${FONT}`;
    text(p.eraser.name, x + cw / 2, y + 222, 24, '#6d5d49', { weight: 700, max: cw - 20 });
  });

  // 机・ターン・日付・URL
  const dt = new Date();
  const date = `${dt.getFullYear()}/${dt.getMonth() + 1}/${dt.getDate()}`;
  text(`${d.deskName ? `${T(`机：{0}`, d.deskName)}　` : ''}${d.turns ? `${T(`{0}ターン`, d.turns)}　` : ''}${date}`, S / 2, 960, 32, '#6d5d49');
  // いま 開いている ページの URL（リポジトリの 名前を かえても そのまま 合う）
  // CrazyGames 版は iframe の 住所に なるので サイトの 名前を 出す
  const here = isCrazyGames() ? 'crazygames.com' : typeof location !== 'undefined' ? `${location.host}${location.pathname.replace(/\/[^/]*$/, '')}` : '';
  text(here || 'hal-88.github.io/keshibato', S / 2, 1022, 30, '#ff6b4a');

  return new Promise((res) => cv.toBlob((b) => res(b), 'image/png'));
}

/** シェア（スマホ・タブレット）。できなければ 保存 */
export async function shareOrSaveFile(blob, name, title) {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title, text: T(`{0} #消しゴムバトル`, title) });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancel';
    }
  }
  saveFile(blob, name);
  return 'saved';
}

export function saveFile(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
