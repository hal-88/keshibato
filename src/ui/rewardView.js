// 結果画面の「ごほうび」（新しい消しゴム・ガチャチケット）の表示。CPU戦とオンラインで使う。

import { ERASER_RARITY } from '../config/erasers.js';
import { GAME } from '../config/game.js';
import { collection } from '../progress/collection.js';
import { ic } from './icons.js';
import { T } from '../i18n.js';

const rarityTag = (def) => {
  const r = def.rarity || 'normal';
  return r === 'normal' ? '' : `<div class="rarity-tag r-${r}">${ERASER_RARITY[r].label}</div>`;
};

/** collection.finishMatch() のもどり値を HTML にする（canvas.reward-eraser には あとで絵を描く） */
export function rewardsHTML(reward) {
  if (!reward) return '';
  const unlocked = reward.unlocked
    .map(
      (e) => `
      <div class="reward new-eraser r-${e.rarity || 'normal'}">
        <canvas class="reward-eraser" data-id="${e.id}"></canvas>
        <div><b class="new">NEW!</b> ${rarityTag(e)} <b>${e.name}</b> ${T(`が 使えるようになった！`)}</div>
      </div>`,
    )
    .join('');
  const tickets = collection.tickets();
  const ticket = reward.ticket
    ? `<div class="reward ticket"><span class="big-ticket">${ic('ticket')}</span><div><b>${T(`ガチャチケット ゲット！`)}</b><br>${T(`持っているチケット：{0}枚`, tickets)}</div></div>`
    : '';
  const bonus = reward.bonus
    ? `<div class="reward ticket bonus"><span class="big-ticket">${ic('flame')}</span><div><b>${T(`{0}連勝 ボーナス！`, GAME.collection.streakBonusEvery)}</b><br>${T(`チケットを もう1枚（持っているチケット：{0}枚）`, tickets)}</div></div>`
    : '';
  const hint =
    !reward.ticket && collection.canGetTicket()
      ? `<div class="reward hint-ticket">${T(`{0} あと`, ic('ticket'))} <b>${collection.matchesToPity()}</b> ${T(`戦で チケット確定！`)}</div>`
      : '';
  return `<div class="rewards">${unlocked}${ticket}${bonus}${hint}</div>`;
}
