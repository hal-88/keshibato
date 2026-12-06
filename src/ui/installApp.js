// アプリとしてホーム画面に置く（PWA）ためのしくみ
// ・オフラインでも動くように、サービスワーカー（public/sw.js）を登録する
// ・タイトル画面の「📲 アプリにする」で、端末ごとのやり方を見せる

import { isApp, isCrazyGames } from '../platform.js';
import { ic } from './icons.js';
import { T } from '../i18n.js';

let deferredPrompt = null; // Chrome・Chromebook・Android の「インストール」の合図

export function setupPwa() {
  // 開発中（npm run dev）は登録しない（プログラムを直してもすぐ反映されるように）
  // Android アプリの 中では いらない（プログラムは アプリの 中に 入っている）
  // CrazyGames の 中（iframe）でも 使わない（サイトの 中では うまく 動かない ことが ある）
  if (import.meta.env.PROD && 'serviceWorker' in navigator && !isApp() && !isCrazyGames()) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
  });
}

/** もうアプリとして開いているか（ホーム画面のアイコンから開いたか） */
export const isInstalled = () =>
  isApp() || window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;

const isIos = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** 「アプリにする」の説明を出す（el の上にかさねる） */
export function showInstallGuide(el) {
  const ov = document.createElement('div');
  ov.className = 'overlay fixed show';
  let body;
  if (deferredPrompt) {
    body = `
      <p>${T(`ボタンを 押すと、この ゲームが アプリとして ホーム画面（デスクトップ）に入るよ。`)}</p>
      <button class="btn big primary" data-act="install">${T(`{0} インストール`, ic('phone'))}</button>`;
  } else if (isIos()) {
    body = `
      <ol class="install-steps">
        <li>${T(`Safari の 上か下にある`)} <b>${T(`共有ボタン`)}</b>${T(`（四角から ↑ が出ている マーク）を 押す`)}</li>
        <li><b>${T(`「ホーム画面に追加」`)}</b>${T(`を 選ぶ（見つからないときは、下にスクロール）`)}</li>
        <li>${T(`右上の`)} <b>${T(`「追加」`)}</b>${T(`を 押す`)}</li>
      </ol>
      <p class="note">${T(`ホーム画面の 消しゴムの アイコンから 開くと、全部の画面で 遊べるよ。`)}</p>`;
  } else {
    body = `
      <ol class="install-steps">
        <li>${T(`Chrome の 右上の`)} <b>︙</b>${T(`（メニュー）を 押す`)}</li>
        <li><b>${T(`「アプリをインストール」`)}</b> ${T(`または`)} <b>${T(`「ホーム画面に追加」`)}</b>${T(`を 選ぶ`)}</li>
      </ol>
      <p class="note">${T(`アドレスバーの右端に インストールの マークが 出ていることも あるよ。`)}</p>`;
  }
  ov.innerHTML = `
    <div class="modal detail install-guide">
      <img src="./icons/icon-192.png" alt="" class="install-icon">
      <div class="detail-name">${T(`アプリにする`)}</div>
      ${body}
      <p class="note">${T(`一度開いておけば、インターネットが なくても CPU戦や「1台でみんなで」が 遊べるよ（オンラインは インターネットが いるよ）。`)}</p>
      <button class="btn" data-act="close">${T(`閉じる`)}</button>
    </div>`;
  el.appendChild(ov);
  ov.addEventListener('click', async (e) => {
    if (e.target.closest('[data-act=install]') && deferredPrompt) {
      deferredPrompt.prompt();
      await deferredPrompt.userChoice.catch(() => {});
      deferredPrompt = null;
      ov.remove();
      return;
    }
    if (e.target === ov || e.target.closest('[data-act=close]')) ov.remove();
  });
}
