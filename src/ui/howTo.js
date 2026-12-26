// 遊び方（タイトルの「遊び方」と 対戦中の「？」から 開く。はじめての ガイドの 絵も ここ）
import { T } from '../i18n.js';
import { ic } from './icons.js';
import { GAME } from '../config/game.js';
import { RAID } from '../config/raid.js';
import { STAT_LABELS } from '../config/erasers.js';
import { sfx } from '../audio/sfx.js';

// はじき方の 絵 2つ（まっすぐ・カーブ）
export function pullPicsHTML() {
  return `
    <div class="pg-item">
      <svg viewBox="0 0 220 90" class="pg-pic" aria-hidden="true">
        <line x1="26" y1="45" x2="10" y2="45" stroke="#9a8b78" stroke-width="3.5" stroke-dasharray="5 5" stroke-linecap="round"/>
        <circle cx="10" cy="45" r="9" fill="#ffd8c8" stroke="#c98b74" stroke-width="2.5"/>
        <rect x="26" y="33" width="30" height="24" rx="5" fill="#fff" stroke="#3a7bd5" stroke-width="3"/>
        <rect x="26" y="33" width="12" height="24" rx="3" fill="#3a7bd5"/>
        <path d="M66 45 L180 45" stroke="#fff" stroke-width="14" stroke-linecap="round"/>
        <path d="M66 45 L180 45" stroke="url(#pgGrad1)" stroke-width="8" stroke-linecap="round"/>
        <path d="M200 45 L178 32 L178 58 Z" fill="#e53935" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/>
        <defs><linearGradient id="pgGrad1" gradientUnits="userSpaceOnUse" x1="66" y1="0" x2="190" y2="0"><stop offset="0" stop-color="#43a047"/><stop offset="0.5" stop-color="#fbc02d"/><stop offset="1" stop-color="#e53935"/></linearGradient></defs>
      </svg>
      <p>${T(`ひっぱって はなすと とぶよ`)}</p>
    </div>
    <div class="pg-item">
      <svg viewBox="0 0 220 90" class="pg-pic" aria-hidden="true">
        <line x1="27" y1="54" x2="27" y2="76" stroke="#9a8b78" stroke-width="3.5" stroke-dasharray="5 5" stroke-linecap="round"/>
        <circle cx="27" cy="79" r="9" fill="#ffd8c8" stroke="#c98b74" stroke-width="2.5"/>
        <rect x="12" y="30" width="30" height="24" rx="5" fill="#fff" stroke="#3a7bd5" stroke-width="3"/>
        <rect x="12" y="30" width="12" height="24" rx="3" fill="#3a7bd5"/>
        <path d="M52 42 Q140 44 182 12" fill="none" stroke="#fff" stroke-width="14" stroke-linecap="round"/>
        <path d="M52 42 Q140 44 182 12" fill="none" stroke="url(#pgGrad2)" stroke-width="8" stroke-linecap="round"/>
        <defs><linearGradient id="pgGrad2" gradientUnits="userSpaceOnUse" x1="52" y1="0" x2="190" y2="0"><stop offset="0" stop-color="#43a047"/><stop offset="0.5" stop-color="#fbc02d"/><stop offset="1" stop-color="#e53935"/></linearGradient></defs>
        <path d="M199 0 L171 7 L188 26 Z" fill="#e53935" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/>
      </svg>
      <p>${T(`消しゴムの 横を ひっぱると`)}<br>${T(`カーブするよ`)}</p>
    </div>`;
}

/**
 * 遊び方の まどを 開く（parent＝今の 画面の 上に かさねる）
 * raid … レイドの 人数（わたすと ボスと たたかう ルールに かえる）
 * boss … その ボスの 消しゴム（raid の とき いっしょに わたす）
 * onCards … わたすと「カードの 説明を 見る」ボタンを 出す（図鑑の カードへ）
 */
export function openHowTo(parent, { onCards, raid = 0, boss = null } = {}) {
  const goal = raid
    ? [
        T(`当てると けずれて、小さく 軽くなる`),
        T(`みんなの あとは {0}の番。赤い ところから にげよう`, boss.name),
        T(`最後は 机から 落とせば 勝ち！`),
        raid === 1
          ? T(`落ちても {0}回まで もどれる。そのあと 落ちたら 負け`, RAID.soloRetries)
          : RAID.teamRevive
            ? T(`落ちたら 1周 お休みして もどる。全員 落ちたら 負け`)
            : T(`落ちたら その 試合は もどれない。全員 落ちたら 負け`),
      ]
    : [
        T(`消しゴムを はじいて、相手を 机から 落とそう`),
        T(`消しゴムの まん中が 机の 外に 出たら 落ちる。自分で 落ちても 負け`),
        T(`最後まで 机に 残った 人の 勝ち`),
      ];
  const shrink = raid
    ? T(`{0}周目から 机の ふちが 少しずつ けずれる（ボスは 内側へ よけて 落ちない）`, RAID.suddenDeath.startLap)
    : T(`{0}ターン目から 机の ふちが 少しずつ けずれる`, GAME.suddenDeath.startTurn);
  const ov = document.createElement('div');
  ov.className = 'overlay fixed show';
  ov.innerHTML = `
    <div class="modal how-to">
      <div class="pg-title">${T(`{0} 遊び方`, ic('help'))}</div>
      <div class="ht-pics">${pullPicsHTML()}</div>
      <ul class="ht-rules">
        ${goal.map((t) => `<li>${t}</li>`).join('')}
        <li>${T(`強く ひっぱりすぎると 自分も 落ちやすい。強さは ％で 見えるよ`)}</li>
        <li>${shrink}</li>
        <li>${T(`カードは 1人 1枚。自分の 番に カードを 押すと 説明が 出て、使うか 選べる`)}</li>
        <li>${T(`{0}＝遠くまで とばせる／{1}＝押されにくい／{2}＝よく すべる（止まりにくい）`, `<b>${STAT_LABELS.power}</b>`, `<b>${STAT_LABELS.balance}</b>`, `<b>${STAT_LABELS.speed}</b>`)}</li>
      </ul>
      <div class="row">
        ${onCards ? `<button class="btn ghost" data-act="cards">${T(`{0} カードの 説明`, ic('book'))}</button>` : ''}
        <button class="btn primary" data-act="close">${T(`閉じる`)}</button>
      </div>
    </div>`;
  parent.appendChild(ov);
  const close = () => ov.remove();
  ov.querySelector('[data-act=close]').onclick = () => {
    sfx.tap();
    close();
  };
  ov.querySelector('[data-act=cards]')?.addEventListener('click', () => {
    sfx.tap();
    close();
    onCards();
  });
  ov.addEventListener('click', (e) => e.target === ov && close()); // まどの 外を 押しても 閉じる
  return close;
}
