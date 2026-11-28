// Android の「戻る」（画面の 下の ◀ や スワイプ）。アプリの 中だけ。
// 上に 出ている ものから 順に しめる → 画面の「戻る」ボタン → 対戦中は「やめる」（2回 押しで やめる）→ タイトルなら アプリを とじる

import { isApp } from '../platform.js';

const visible = (el) => !!el && el.offsetParent !== null;

/** いま いちばん 上に ある「しめる」ボタンを 押す。押せたら true */
function closeTopmost() {
  // 1) 上に 重なっている まど（くわしい 画面・出席カード・シェア・設定など）
  const layers = [...document.querySelectorAll('.overlay.show, .overlay.fixed, .ten-stage, .replay-viewer')].filter((o) => o.isConnected);
  for (const layer of layers.reverse()) {
    const btn = [...layer.querySelectorAll('[data-act=close], [data-act=tenOk], [data-act=cancel], .rv-close, [data-a=close]')].find(visible);
    if (btn) {
      btn.click();
      return true;
    }
  }
  return false;
}

export async function setupAppBack({ isTitle }) {
  if (!isApp()) return;
  const { App } = await import('@capacitor/app');
  App.addListener('backButton', () => {
    if (closeTopmost()) return;
    // 2) 画面の「戻る」ボタン
    const back = [...document.querySelectorAll('[data-act=back]')].find(visible);
    if (back) {
      back.click();
      return;
    }
    // 3) 対戦中：「やめる」（まちがえないように 2回 押しで やめる。1回目は「もう一回押すとやめる」）
    const quit = document.querySelector('[data-el=quit]');
    if (visible(quit)) {
      quit.click();
      return;
    }
    // 4) タイトル：アプリを とじる（ほかの 画面は なにも しない）
    if (isTitle()) App.exitApp();
  });
}
