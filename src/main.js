// 画面の流れ：タイトル → モード →（1台でみんなで：だれが遊ぶ？）→ 机 → 消しゴム → カード配布 → 対戦 → 結果

// 文字（M PLUS Rounded 1c）：ゲームの 中に 入れて、ネットが なくても すぐ 出るように（使う 文字の 分だけ 読みこむ）
import '@fontsource/m-plus-rounded-1c/500.css';
import '@fontsource/m-plus-rounded-1c/700.css';
import '@fontsource/m-plus-rounded-1c/800.css';
import './style.css';
import { DESKS, findDesk } from './config/desks.js';
import { ERASERS, REGULAR_ERASERS, GACHA_ERASERS, STATIONERY_ERASERS, SPECIAL_ERASERS, KYUSHOKU_ERASERS, MUKASHI_ERASERS, SEKAI_ERASERS, CHAMPION_ERASERS, RAID_ERASERS, SPINNER_ERASERS, STAT_LABELS, ERASER_RARITY, SHARD_STEPS, findEraser, pickByRarity } from './config/erasers.js';
import { CARDS, drawRandomCard } from './config/cards.js';
import { collection, isMukashiSeason, mukashiUntil, gachaModes } from './progress/collection.js';
import { rating, tierOf } from './progress/rating.js';
import { ic } from './ui/icons.js';
import { startTitleHero } from './ui/titleHero.js';
import { loginBonus } from './progress/loginBonus.js';
import { setupMaintenance } from './ui/maintenance.js';
import { setupAppBack } from './ui/appBack.js';
import { setupDoodle } from './ui/doodle.js';
import { resultActionsHTML, bindResultActions } from './replay/replayUI.js';
import { getLastReplay, openReplayViewer } from './replay/replayView.js';
import { plain } from './ui/text.js';
import { countryLine } from './ui/flags.js';
import { cardHTML } from './ui/cardView.js';
import { GAME } from './config/game.js';
import { RAID, BOSSES, findBoss, withBoss } from './config/raid.js';
import { CURLING } from './config/curling.js';
import { raidResultView, raidPrizeHTML } from './ui/raidResult.js';
import { createBattle } from './battle.js';
import { drawEraserPic, drawEraserPreview } from './render/eraserPic.js';
import { flipCardHTML } from './ui/cardView.js';
import { sfx, unlockAudio, isMuted, setMuted, setVolume, resetSound } from './audio/sfx.js';
import { setupOnline } from './onlineScreens.js';
import { ONLINE } from './config/online.js';
import { rewardsHTML } from './ui/rewardView.js';
import { setupPwa, isInstalled, showInstallGuide } from './ui/installApp.js';
import { watchFit, stopFit } from './ui/fitScreen.js';
import { getShake, setShake, SHAKE_LEVELS } from './ui/motion.js';
import { makeBracket, setWinner, readyMatches, matchOf, isOut, champion, roundName } from './tournament/bracket.js';
import { runAutoMatchAsync } from './tournament/autoMatch.js';
import { bracketHTML } from './ui/bracketView.js';
import { engraveHTML, winBadgeHTML, plateHTML, myPlayerName } from './ui/engraveView.js';
import { T, LANGS, getLang, setLang, LOGO, FONT } from './i18n.js';
import { isApp, isCrazyGames } from './platform.js';
import { openHowTo } from './ui/howTo.js';

setupPwa(); // アプリとしてホーム画面に置けるように（オフラインでも動く）

const MODES = [
  // icon・name・desc（1〜2行の 短い 説明）・cls（色）
  { id: 'cpu', icon: 'robot', name: T('連勝チャレンジ'), desc: T('CPUと 1対1<br>勝つと 消しゴム ゲット'), cls: 'om-cpu', enabled: true },
  { id: 'tournament', icon: 'trophy', name: T('トーナメント'), desc: T('CPUと 16人で<br>勝ち抜き戦'), cls: 'om-tour', enabled: true },
  { id: 'local', icon: 'friends', name: T('1台でみんなで'), desc: T('2〜4人で<br>交代で 遊ぶ'), cls: 'om-join', enabled: true },
  { id: 'online', icon: 'globe', name: T('オンライン'), desc: T('友だちや<br>だれかと 対戦'), cls: 'om-random', enabled: true },
  { id: 'raid', icon: 'crown', name: T('レイドバトル'), desc: T('1〜4人で 力を合わせて 巨大ボスに いどむ'), cls: 'om-raid', enabled: true },
  { id: 'curling', icon: 'curling', name: T('カーリング'), desc: T('2〜4人で まとの 中心を ねらって 弾く'), cls: 'om-curl', enabled: true },
];

const app = document.getElementById('app');
const setup = {
  mode: 'cpu',
  deskId: DESKS[0].id,
  eraserIds: [], // 何番目の人がどの消しゴムを選んだか（次に選ぶときのはじめの選択）
  // レイド（みんなで ボスを たおす）の 参加者。1台でみんなで とは べつに おぼえる
  raid: {
    bossId: BOSSES[0].id, // いま いどむ ボス
    count: 1, // 入口が「一人で レイド」なので はじめは 1人（人数は 次の 画面で 4人まで ふやせる）
    slots: GAME.playerNames.map((name, i) => ({ name, type: i < 2 ? 'human' : 'cpu', level: 'normal' })),
  },
  local: {
    count: 2,
    slots: GAME.playerNames.map((name, i) => ({ name, type: i < 2 ? 'human' : 'cpu', level: 'normal' })),
  },
  // カーリングの 参加者（1台でみんなで とは べつに おぼえる）
  curling: {
    count: 2,
    slots: GAME.playerNames.map((name, i) => ({ name, type: i < 2 ? 'human' : 'cpu', level: 'normal' })),
  },
};
let battle = null;
let lastPlayers = null;

// CPU の 強さの 名前（GAME.cpu.levels の 順）
const cpuLevelName = (lv) => ({ easy: T('よわい'), normal: T('ふつう'), hard: T('つよい') })[lv] || T('ふつう');
const cpuButtonHTML = (s) => `CPU${s.type === 'cpu' ? `<small class="cpu-lv lv-${s.level}">${cpuLevelName(s.level)}</small>` : ''}`;

// 名前を HTML に入れるときは、記号をそのまま文字として出す
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// iPad などは、画面を触ったあとでないと音が出せない
document.addEventListener('pointerdown', unlockAudio, { capture: true });
// ボタンを押したときの音
document.addEventListener('click', (e) => {
  if (e.target.closest('.btn, .choice, .count-btn, .seg button')) sfx.tap();
});

const muteLabel = () => (isMuted() ? T(`{0} 音なし`, ic('soundOff')) : T(`{0} 音あり`, ic('soundOn')));

// ---- 設定（効果音）----
// 弾く・ぶつかる・落ちる・勝ち の音を、それぞれ 6種類から えらべる（src/sfx.js の KeshiSfx）
function showSettings() {
  const K = window.KeshiSfx;
  const st = K.getSettings();
  const el = screen(
    `<h2 class="head">${T(`{0} 設定`, ic('gear'))}</h2>
     <h3 class="set-head">${ic('globe')} ${{ ja: '言葉', es: 'Idioma', zh: '语言' }[getLang()] || 'Language'}${getLang() === 'en' ? '' : ' / Language'}</h3>
     <div class="lang-opts">
       ${LANGS.map((l) => `<button class="sfx-opt ${getLang() === l.id ? 'on' : ''}" data-lang="${l.id}"><b lang="${l.id === 'zh' ? 'zh-CN' : l.id}">${l.name}</b></button>`).join('')}
     </div>
     <h3 class="set-head">${T(`{0} 効果音`, ic('soundOn'))}</h3>
     <p class="note">${T(`音を タップすると 試し聞き。えらんだ音が 対戦で 鳴るよ`)}</p>
     <div class="sfx-cats fit-scroll">
       ${K.CATS.map(
         (c) => `
         <div class="sfx-cat">
           <div class="sfx-cat-label">${c.label}</div>
           <div class="sfx-opts">
             ${c.opts
               .map(
                 (o) => `<button class="sfx-opt ${st.choice[c.key] === o.id ? 'on' : ''}" data-cat="${c.key}" data-id="${o.id}">
                   <b>${o.name}</b><small>${o.word}</small></button>`,
               )
               .join('')}
           </div>
         </div>`,
       ).join('')}
     </div>
     <div class="sfx-vol">
       <button class="btn small" data-act="mute">${muteLabel()}</button>
       <label>${T(`音量`)} <input type="range" min="0" max="100" step="5" value="${Math.round(st.volume * 100)}" data-act="vol"></label>
     </div>
     <div class="shake-set">
       <span class="shake-label">${T(`画面の ゆれ`)}</span>
       <div class="shake-opts">
         ${SHAKE_LEVELS.map((v) => `<button class="sfx-opt ${getShake() === v ? 'on' : ''}" data-shake="${v}"><b>${{ 1: T('ふつう'), 0.5: T('弱め'), 0: T('なし') }[v]}</b></button>`).join('')}
       </div>
     </div>
     <div class="row">
       <button class="btn ghost" data-act="back">${T(`戻る`)}</button>
       <button class="btn" data-act="reset">${T(`はじめにもどす`)}</button>
     </div>
     <div class="legal-links">${[
       ['privacy', T(`プライバシーポリシー`)],
       ['licenses', T(`ライセンス`)],
     ]
       .map(([p, label]) => `<a class="privacy-link" href="https://hal-88.github.io/keshibato/${p}.html?lang=${getLang() === 'ja' ? 'ja' : 'en'}"${isApp() ? '' : ' target="_blank" rel="noopener"'}>${label}</a>`)
       .join('')}</div>`,
    'settings-screen',
  );
  el.querySelectorAll('[data-lang]').forEach((b) => {
    b.onclick = () => b.dataset.lang !== getLang() && setLang(b.dataset.lang);
  });
  el.querySelectorAll('.sfx-opt[data-cat]').forEach((b) => {
    b.onclick = () => {
      const { cat, id } = b.dataset;
      K.preview(cat, id);
      K.setChoice(cat, id);
      el.querySelectorAll(`.sfx-opt[data-cat="${cat}"]`).forEach((x) => x.classList.toggle('on', x === b));
    };
  });
  el.querySelectorAll('[data-shake]').forEach((b) => {
    b.onclick = () => {
      setShake(Number(b.dataset.shake));
      sfx.tap();
      el.querySelectorAll('[data-shake]').forEach((x) => x.classList.toggle('on', x === b));
    };
  });
  const vol = el.querySelector('[data-act=vol]');
  vol.oninput = () => setVolume(Number(vol.value) / 100);
  vol.onchange = () => K.preview('hit', K.getSettings().choice.hit); // はなしたら 今の音量で 試し聞き
  el.querySelector('[data-act=mute]').onclick = (ev) => {
    setMuted(!isMuted());
    ev.currentTarget.innerHTML = muteLabel();
  };
  el.querySelector('[data-act=reset]').onclick = () => {
    resetSound();
    sfx.tap();
    showSettings();
  };
  el.querySelector('[data-act=back]').onclick = showTitle;
}

function screen(html, cls = '') {
  battle?.destroy();
  battle = null;
  // 中身は .screen-in に入れる（画面の大きさに 合わせて 小さくするため）
  app.innerHTML = `<div class="screen ${cls}"><div class="screen-in">${html}</div></div>`;
  const el = app.firstElementChild;
  if (html) watchFit(el);
  else stopFit(); // 対戦画面（中身なし）は 自分で 合わせる
  maint?.check(); // メンテナンス中なら おおう（対戦の とちゅうは じゃましない）
  return el;
}

// 🔧 メンテナンス中（遊べない 時間）。対戦中は 最後まで 遊べる。おわったら タイトルへ
let maint = null;

// 描画は Web フォントの読み込みと画面のレイアウトを待ってから
const fontsReady = document.fonts?.ready ?? Promise.resolve();
const whenFonts = (fn) => fontsReady.then(() => requestAnimationFrame(fn));

// ---------- 1. タイトル ----------
// ロゴの 文字（言葉ごとの 中身は i18n.js の LOGO。横に 長い 言葉は はばを そろえる）
const fit = (w) => (w ? ` textLength="${w}" lengthAdjust="spacingAndGlyphs"` : '');
const LOGO_V = { ...LOGO, fa: fit(LOGO.la), fb: fit(LOGO.lb), ff: FONT.replace(/"/g, "'") };

function showTitle() {
  const el = screen(
    `<div class="title-box">
       ${collection.tournamentWins() ? `<div class="ttl-trophy">${T(`{0} 優勝 {1}回`, ic('trophy'), collection.tournamentWins())}</div>` : ''}
       <canvas class="title-art"></canvas>
       <h1 class="ttl-logo" aria-label="${T(`消しゴムバトル`)}">
         <svg viewBox="0 0 320 172" aria-hidden="true">
           <g font-family="${LOGO_V.ff}" font-weight="800" text-anchor="middle">
             <text x="164" y="58" font-size="${LOGO_V.sa}" fill="#4a90d9" fill-opacity=".5" letter-spacing="2"${LOGO_V.fa}>${LOGO_V.a}</text>
             <text x="166" y="152" font-size="${LOGO_V.sb}" fill="#ff6b4a" fill-opacity=".62" letter-spacing="2"${LOGO_V.fb}>${LOGO_V.b}</text>
             <path d="M42 166 Q70 158 98 166 T154 166 T210 166 T266 166" fill="none" stroke="#ffd65a" stroke-width="9" stroke-linecap="round" opacity=".8" transform="translate(3 2)"/>
             <g filter="url(#kdl-wobble)" stroke="#3a3026" stroke-linejoin="round" stroke-linecap="round">
               <text x="160" y="54" font-size="${LOGO_V.sa}" fill="#fffdf7" stroke-width="2.6" letter-spacing="2" paint-order="stroke"${LOGO_V.fa}>${LOGO_V.a}</text>
               <text x="160" y="146" font-size="${LOGO_V.sb}" fill="#fffdf7" stroke-width="3.4" letter-spacing="2" paint-order="stroke"${LOGO_V.fb}>${LOGO_V.b}</text>
               <path d="M42 164 Q70 156 98 164 T154 164 T210 164 T266 164" fill="none" stroke-width="2.6"/>
               <path d="M283 74 L293 62 M290 86 L304 80 M286 98 L300 100" fill="none" stroke-width="2.6"/>
               <path d="M30 22 L33 30 L41 31 L35 36 L37 44 L30 40 L23 44 L25 36 L19 31 L27 30 Z" fill="#ffe066" stroke-width="2.2"/>
             </g>
           </g>
         </svg>
       </h1>
       <p class="ttl-tape">${T(`弾いて、ぶつけて、机から落とせ！`)}</p>
       <button class="ttl-start" data-act="start"><span class="ttl-play">${ic('play', '', { color: '#ffffff' })}</span>${T(`始める`)}</button>
       <div class="ttl-sub">
         <button class="ttl-card ttl-zukan" data-act="zukan">
           <span class="ttl-ic">${ic('book')}</span>
           <span class="ttl-txt"><b>${T(`図鑑`)}</b><small>${collection.ownedErasers().length} / ${ERASERS.length}</small>
             <i class="ttl-bar"><i style="width:${Math.round((collection.ownedErasers().length / ERASERS.length) * 100)}%"></i></i></span>
         </button>
         <button class="ttl-card ttl-gacha" data-act="gacha">
           <span class="ttl-ic">${ic(isMukashiSeason() ? 'koma' : 'gacha')}</span>
           <span class="ttl-txt"><b>${T(`ガチャ`)}</b><small>${collection.tickets() ? T(`チケット {0}枚`, collection.tickets()) : T('チケットで 引く')}</small></span>
           ${collection.tickets() ? `<span class="ttl-dot">${collection.tickets()}</span>` : ''}
         </button>
       </div>
       <div class="ttl-icons">
         <button class="ttl-icon" data-act="login"><span>${ic('calendar')}${loginBonus.canStamp() ? '<i class="ttl-new">!</i>' : ''}</span>${T(`出席`)}</button>
         ${getLastReplay() ? `<button class="ttl-icon" data-act="review"><span>${ic('film')}</span>${T(`ふりかえり`)}</button>` : ''}
         <button class="ttl-icon" data-act="howto"><span>${ic('help')}</span>${T(`遊び方`)}</button>
         <button class="ttl-icon" data-act="settings"><span>${ic('gear')}</span>${T(`設定`)}</button>
         ${isInstalled() || isCrazyGames() ? '' : `<button class="ttl-icon" data-act="install"><span>${ic('phone')}</span>${T(`アプリに`)}</button>`}
       </div>
     </div>`,
    'title-screen',
  );
  el.querySelector('[data-act=settings]').onclick = showSettings;
  el.querySelector('[data-act=howto]').onclick = () => openHowTo(el, { onCards: () => showZukan('card') });
  el.querySelector('[data-act=review]')?.addEventListener('click', () => openReplayViewer(getLastReplay(), { title: T('前回の 試合') }));
  el.querySelector('[data-act=install]')?.addEventListener('click', () => showInstallGuide(el));
  const cv = el.querySelector('.title-art');
  whenFonts(() => startTitleHero(cv)); // 消しゴムが 弾かれて ドン！（画面が かわると 止まる）
  el.querySelector('[data-act=start]').onclick = showModeSelect;
  el.querySelector('[data-act=zukan]').onclick = () => showZukan();
  el.querySelector('[data-act=gacha]').onclick = () => showGacha();
  el.querySelector('[data-act=login]').onclick = () => showLoginBonus(el);
  // きょう はじめて 開いたら、出席カードを 自動で 出す（ハンコ ポン！）
  if (loginBonus.canStamp()) setTimeout(() => el.isConnected && !el.querySelector('.stamp-card') && showLoginBonus(el), 700);
}

// ---------- 📅 出席カード（ログインボーナス） ----------
const LOGIN_PRIZE = (d) => (d.type === 'ticket' ? `${ic('ticket')}×${d.n}` : d.type === 'shard' ? `${ic('shard')}×${d.n}` : `${ic('spinner')}`);
// 手で 押した ハンコ（ふちが ゆれて、朱肉が ところどころ かすれる）
const HANKO = `<svg class="sc-hanko" viewBox="0 0 60 60" aria-hidden="true"><defs><filter id="sc-k" x="-15%" y="-15%" width="130%" height="130%"><feTurbulence type="fractalNoise" baseFrequency="0.55" numOctaves="1" seed="7" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -2.6 0 0 0 2.25" result="m"/><feComposite in="SourceGraphic" in2="m" operator="in" result="c"/><feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="2" seed="3" result="d"/><feDisplacementMap in="c" in2="d" scale="3.2" xChannelSelector="R" yChannelSelector="G"/></filter></defs><g filter="url(#sc-k)" fill="#e0463a"><path d="M30 5.5a24.5 24.5 0 1 1-.1 0Z" fill="none" stroke="#e0463a" stroke-width="3.6"/><text x="30" y="36" text-anchor="middle" font-size="16" font-weight="800">${T(`出席`)}</text></g></svg>`;
function showLoginBonus(el) {
  const res = loginBonus.stamp(); // きょう まだなら ハンコを 押す（もう 押していたら null）
  const card = loginBonus.card();
  const n = card.days.length;
  const cells = card.days
    .map((d, i) => {
      const done = i < card.stamped;
      const today = res && i === res.day - 1;
      return `<div class="sc-cell ${done ? 'done' : ''} ${today ? 'today' : ''} ${i === n - 1 ? 'last' : ''} ${d.type === 'spinner' ? 'spin' : ''}">
          <small>${T(`{0}日目`, i + 1)}</small>
          <span class="sc-prize">${LOGIN_PRIZE(d)}</span>
          ${done ? `<span class="sc-stamp">${i === n - 1 ? `${ic('hanamaru')}` : HANKO}</span>` : ''}
        </div>`;
    })
    .join('');
  let body = `<p class="note">${T(`きょうは もう 押したよ。また あした！`)}<br><small>${T(`休んでも だいじょうぶ。続きから 進むよ`)}</small></p>`;
  if (res) {
    const r = res.reward;
    if (r.type === 'spinner') {
      body = `<div class="sc-reward">
          <div class="sc-r-head">${T(`{0} ハンドスピナー！`, ic('spinner'))} <span data-el="color">${T(`何色かな…？`)}</span></div>
          <canvas class="sc-spinner"></canvas>
          <div class="sc-r-name hidden" data-el="name">${r.isNew ? '<span class="sc-new">NEW!</span>' : ''}${rarityTag(r.def)} <b>${r.def.name}</b></div>
          <div class="sc-r-trait hidden" data-el="trait">${ic('sparkle')} <b>${r.def.trait.name}</b>：${r.def.trait.desc}</div>
        </div>`;
    } else if (r.type === 'ticket') {
      body = `<div class="sc-reward"><div class="sc-big">${T(`{0} チケット ×{1}`, ic('ticket'), r.n)}</div>${r.allSpinners ? T('<p class="note">ハンドスピナーは 全部 そろっているから チケット！</p>') : ''}</div>`;
    } else {
      body = `<div class="sc-reward"><div class="sc-big">${T(`{0} きれはし ×{1}`, ic('shard'), r.n)}</div>${r.ticketBack ? `<p class="note">${T(`きれはしが {0}こ たまって、{1}チケット {2}枚に なった！`, GAME.collection.shardsPerTicket, ic('ticket'), r.ticketBack)}</p>` : `<p class="note">${T(`きれはし {0} / {1}（{2}こで チケット1枚）`, collection.shards(), GAME.collection.shardsPerTicket, GAME.collection.shardsPerTicket)}</p>`}</div>`;
    }
    if (res.day === n) body += `<p class="sc-done">${T(`{0} 1まい 完成！ あしたから {1}まいめ`, ic('hanamaru'), card.no + 1)}</p>`;
  }
  const ov = openModal(
    el,
    `<div class="modal stamp-card">
       <div class="sc-head">${T(`{0} 出席カード`, ic('calendar'))} <small>${T(`{0}まいめ・合計 {1}日`, card.no, loginBonus.total())}</small></div>
       <div class="sc-grid">${cells}</div>
       ${body}
       <button class="btn primary" data-act="close">${res ? T('やったね！') : T('とじる')}</button>
     </div>`,
  );
  ov.style.zIndex = '40';
  ov.addEventListener('click', (e) => {
    if (e.target === ov || e.target.closest('[data-act=close]')) {
      ov.remove();
      if (res) showTitle(); // チケットの 数などを 出しなおす
    }
  });
  if (!res) return;
  // ハンコ ポン！
  setTimeout(() => sfx.hit(9), 450);
  if (res.reward.type !== 'spinner') {
    setTimeout(() => sfx.rare(), 900);
    return;
  }
  // ハンドスピナー：はじめは 灰色で くるくる → 色が わかる
  const def = res.reward.def;
  const mystery = { ...def, look: { ...def.look, body: '#9e9e9e', spinColor: 'none' } };
  const cv = ov.querySelector('.sc-spinner');
  const t0 = performance.now();
  let shown = false;
  const draw = () => {
    if (!cv.isConnected) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = cv.clientWidth;
    const h = cv.clientHeight;
    // 大きさが かわったら かきなおす（はば だけでなく 高さも 見る。はじめの コマで 高さが まだ きまって いないことが ある）
    if (!w || !h) {
      requestAnimationFrame(draw);
      return;
    }
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const t = performance.now() - t0;
    const reveal = t > 1900;
    if (reveal && !shown) {
      shown = true;
      sfx.rare();
      if ((def.rarity || 'normal') !== 'normal') setTimeout(() => sfx.rare(), 300);
      ov.querySelector('[data-el=color]').textContent = '';
      ov.querySelector('[data-el=name]').classList.remove('hidden');
      ov.querySelector('[data-el=trait]').classList.remove('hidden');
      cv.classList.add('pop');
    }
    drawEraserPic(ctx, reveal ? def : mystery, w / 2, h / 2, 0, { scale: Math.min(w, h) / 70, tv: { spinning: true } });
    if (performance.now() - t0 < 30000) requestAnimationFrame(draw);
  };
  whenFonts(() => requestAnimationFrame(draw));
}

// ---------- 2. モード ----------
function showModeSelect() {
  const el = screen(
    `<h2 class="head">${T(`遊び方を 選ぼう`)}</h2>
     <div class="online-modes mode-grid">
       ${MODES.map((m) => {
         // 右上の 小さな 記録
         const pill =
           m.id === 'cpu' && collection.bestStreak()
             ? T(`ベスト {0}連勝`, collection.bestStreak())
             : m.id === 'tournament' && collection.tournamentWins()
               ? T(`優勝 {0}回`, collection.tournamentWins())
               : m.id === 'online' && rating.games()
                 ? `${ic(tierOf(rating.get()).icon)} ${rating.get()}`
                 : '';
         return `
         <button class="om-tile ${m.cls} ${m.enabled ? '' : 'disabled'}" data-id="${m.id}" ${m.enabled ? '' : 'disabled'}>
           ${pill ? `<span class="om-rate">${pill}</span>` : ''}
           <span class="om-icon">${ic(m.icon)}</span>
           <b>${m.name}</b>
           <small>${m.desc}</small>
           ${m.enabled ? '' : T('<div class="badge">準備中</div>')}
         </button>`;
       }).join('')}
     </div>
     <button class="btn ghost" data-act="back">${T(`戻る`)}</button>`,
  );
  el.querySelectorAll('.om-tile:not(.disabled)').forEach((b) => {
    b.onclick = () => {
      setup.mode = b.dataset.id;
      if (setup.mode === 'local' || setup.mode === 'curling') showPlayerSetup();
      else if (setup.mode === 'raid') showRaidMenu();
      else if (setup.mode === 'online') online.showMenu();
      else if (setup.mode === 'tournament') pickTournamentEraser();
      else showDeskSelect();
    };
  });
  el.querySelector('[data-act=back]').onclick = showTitle;
}

// ---------- 2.3 一人で？ みんなで？（レイド） ----------
/** 一人で＝1台版（ボスえらびへ）／みんなで＝オンラインの 部屋を 作る・合言葉で 入る 画面へ */
function showRaidMenu() {
  const el = screen(
    `<h2 class="head">${ic('crown')} ${T('レイドバトル')}</h2>
     <div class="online-modes mode-grid">
       <button class="om-tile om-cpu" data-act="solo">
         <span class="om-icon">${ic('solo')}</span>
         <b>${T('一人で レイド')}</b>
         <small>${T('この 1台で いどむ<br>CPUの 仲間も 呼べる')}</small>
       </button>
       <button class="om-tile om-random" data-act="team">
         <span class="om-icon">${ic('friends')}</span>
         <b>${T('みんなで レイド')}</b>
         <small>${T('オンラインで 2〜4人<br>部屋を 作る・参加する')}</small>
       </button>
     </div>
     <button class="btn ghost" data-act="back">${T(`戻る`)}</button>`,
  );
  el.querySelector('[data-act=solo]').onclick = () => {
    setup.mode = 'raid';
    showBossSelect();
  };
  el.querySelector('[data-act=team]').onclick = () => {
    setup.mode = 'online';
    online.showRaidMenu();
  };
  el.querySelector('[data-act=back]').onclick = showModeSelect;
}

// ---------- 2.4 どのボスに いどむ？（レイド） ----------
/** ボスの ごほうび（かけら）の ようす：まだ → たおすと 手に入る／ある → 回数と、あと 何回で 育つか */
function shardLine(boss) {
  const wins = collection.bossWins(boss.id);
  const shard = findEraser(boss.shard);
  if (!wins) return T('たおすと {0}が 手に入る', `<b>${shard.name}</b>`);
  const next = SHARD_STEPS.find((n) => n > wins);
  return `${T('たおした 回数：{0}回', wins)}<br>${next ? T('あと {0}回で かけらが 育つ', next - wins) : T('かけらは 最後まで 育った！')}`;
}

// 出ている ボスだけ ならべる（まだの ボスは 予告しない。たおすと 結果の 画面で 次の ボスが 現れる）
function showBossSelect() {
  const bosses = collection.openBosses();
  const el = screen(
    `<h2 class="head">${bosses.length > 1 ? T('どの ボスに いどむ？') : T('この ボスに いどむ？')}</h2>
     <div class="choices boss-choices n${bosses.length} fit-scroll">
       ${bosses.map((b) => `
         <button class="choice boss-choice" data-id="${b.id}" style="--boss:${b.color}">
           <canvas class="boss-choice-pic"></canvas>
           <div class="choice-name">${b.eraser.name}</div>
           <div class="choice-desc">${b.intro}</div>
           <div class="boss-shard"><canvas class="boss-shard-pic"></canvas><span>${shardLine(b)}</span></div>
         </button>`).join('')}
     </div>
     <button class="btn ghost" data-act="back">${T('戻る')}</button>`,
  );
  const cards = [...el.querySelectorAll('.boss-choice')];
  whenFonts(() =>
    cards.forEach((c, i) => {
      const b = bosses[i];
      drawEraserPreview(c.querySelector('.boss-choice-pic'), b.eraser, -0.08, { fit: 0.84, dy: 0.07 });
      const shard = findEraser(b.shard);
      const cv = c.querySelector('.boss-shard-pic');
      if (collection.owns(shard.id)) drawEraserPreview(cv, collection.mine(shard));
      else drawSilhouette(cv, shard);
    }),
  );
  cards.forEach((c) => {
    c.onclick = () => {
      setup.raid.bossId = c.dataset.id;
      showPlayerSetup();
    };
  });
  el.querySelector('[data-act=back]').onclick = showRaidMenu;
}

// ---------- 2.5 だれが遊ぶ？（1台でみんなで・レイド） ----------
function showPlayerSetup() {
  const isRaid = setup.mode === 'raid';
  const isCurling = setup.mode === 'curling';
  const L = isRaid ? setup.raid : isCurling ? setup.curling : setup.local;
  const counts = [];
  const [minP, maxP] = isRaid ? [RAID.minPlayers, RAID.maxPlayers] : isCurling ? [CURLING.minPlayers, CURLING.maxPlayers] : [GAME.minPlayers, GAME.maxPlayers];
  for (let n = minP; n <= maxP; n++) counts.push(n);
  // レイドは 1人でも 遊べる。だれも「人」が いないと 消しゴムを 選ぶ人が いなく なるので 1番目を 人に する
  if (isRaid && !L.slots.slice(0, L.count).some((s) => s.type === 'human')) L.slots[0].type = 'human';
  const el = screen(
    `<h2 class="head">${isRaid ? T(`だれが いどむ？`) : T(`だれが 遊ぶ？`)}</h2>
     ${isRaid ? `<p class="note">${T('みんなは 味方。力を 合わせて {0}を たおそう', findBoss(setup.raid.bossId).eraser.name)}</p>` : ''}
     ${isCurling ? `<p class="note">${T('消しゴムカーリング：順番に 弾いて、まとの 中心に 近い ところで 止めよう')}</p>` : ''}
     <div class="count-row">
       <span>${T(`人数`)}</span>
       ${counts.map((n) => `<button class="count-btn ${n === L.count ? 'on' : ''}" data-n="${n}">${T(`{0}人`, n)}</button>`).join('')}
     </div>
     <div class="slots">
       ${L.slots
         .slice(0, L.count)
         .map(
           (s, i) => `
         <div class="slot" style="--c:${GAME.playerColors[i]}">
           <span class="slot-num">${i + 1}</span>
           <input class="slot-name" data-i="${i}" maxlength="${GAME.nameMaxLength}" value="${esc(s.name)}"
             aria-label="${T(`{0}番目の名前`, i + 1)}" autocomplete="off" enterkeyhint="done">
           <div class="seg">
             <button class="${s.type === 'human' ? 'on' : ''}" data-i="${i}" data-type="human">${T(`人`)}</button>
             <button class="${s.type === 'cpu' ? 'on' : ''}" data-i="${i}" data-type="cpu">${cpuButtonHTML(s)}</button>
           </div>
         </div>`,
         )
         .join('')}
     </div>
     <p class="note">${T(`名前は ニックネームで（{0}文字まで）。順番は 上から`, GAME.nameMaxLength)}<br>${T('CPU を もう一度 タップすると 強さが かわるよ')}</p>
     <div class="row">
       <button class="btn ghost" data-act="back">${T(`戻る`)}</button>
       <button class="btn big primary" data-act="next">${T(`次へ`)}</button>
     </div>`,
  );
  el.querySelectorAll('.count-btn').forEach((b) => {
    b.onclick = () => {
      L.count = Number(b.dataset.n);
      showPlayerSetup();
    };
  });
  el.querySelectorAll('.slot-name').forEach((inp) => {
    inp.addEventListener('input', () => {
      L.slots[Number(inp.dataset.i)].name = inp.value;
    });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') inp.blur();
    });
  });
  el.querySelectorAll('.seg button').forEach((b) => {
    b.onclick = () => {
      const slot = L.slots[Number(b.dataset.i)];
      // CPU に なっている ときに もう一度 タップ → 強さを 切りかえ（よわい → ふつう → つよい → よわい）
      if (b.dataset.type === 'cpu' && slot.type === 'cpu') {
        const lv = GAME.cpu.levels;
        slot.level = lv[(lv.indexOf(slot.level) + 1) % lv.length];
      }
      slot.type = b.dataset.type;
      slot.level ||= 'normal';
      b.parentElement.querySelectorAll('button').forEach((x) => {
        x.classList.toggle('on', x === b);
        if (x.dataset.type === 'cpu') x.innerHTML = cpuButtonHTML(slot);
      });
    };
  });
  el.querySelector('[data-act=back]').onclick = isRaid ? showBossSelect : showModeSelect;
  el.querySelector('[data-act=next]').onclick = () => {
    if (isCurling) return pickErasers(makePlayers()); // カーリングの 机は いつも 同じ
    if (!isRaid) return showDeskSelect(); // レイドの 机は いつも「巨人の机」
    if (!L.slots.slice(0, L.count).some((s) => s.type === 'human')) return showPlayerSetup();
    pickErasers(makePlayers());
  };
}

// ---------- 3. 机 ----------
function deskThumb(d) {
  const s = d.shape;
  const round = s.type === 'circle';
  const ratio = round ? 1 : s.w / s.h;
  // 机どうしの大きさのちがいがわかるように、いちばん大きい机を 80% にそろえる
  const biggest = Math.max(...DESKS.map((x) => (x.shape.type === 'circle' ? x.shape.radius * 2 : x.shape.w)));
  // （そのままの比だと ふつうの机が 小さすぎるので、差を 少し ちぢめる）
  const width = ((round ? s.radius * 2 : s.w) / biggest) ** 0.6 * 88;
  return `<div class="desk-thumb ${d.look.style}" style="background:${d.look.top};border-color:${d.look.edge};
    aspect-ratio:${ratio};width:${width}%;border-radius:${round ? '50%' : '8px'}">${deskMarks(d)}</div>`;
}

// 机の しかけ（すき間・流し・本など）を、選ぶ画面の 小さな絵にも かく
function deskMarks(d) {
  const f = d.features;
  if (!f || d.shape.type !== 'rect') return '';
  const { w, h } = d.shape;
  const out = [];
  const rect = (z, attr) => `<rect x="${z.x - z.w / 2}" y="${z.y - z.h / 2}" width="${z.w}" height="${z.h}" ${attr}/>`;
  for (const z of f.zones || []) {
    if (z.kind === 'gap') out.push(rect({ ...z, w: Math.max(z.w, 22), h: Math.max(z.h, 22) }, 'fill="rgba(70,40,15,.55)"'));
    else if (z.kind === 'board') out.push(rect(z, 'fill="#f0ddb0" stroke="#b08a4e" stroke-width="8" rx="12"'));
    else if (z.kind === 'rim') out.push(rect(z, 'fill="rgba(255,255,255,.55)" stroke="#8b96a3" stroke-width="14" rx="16"'));
    else if (z.kind === 'paint') out.push(`<circle cx="${z.x}" cy="${z.y}" r="${z.r * 1.2}" fill="${z.color}"/>`);
  }
  for (const g of f.grooves || [])
    out.push(`<line x1="${g.x1}" y1="${g.y1}" x2="${g.x2}" y2="${g.y2}" stroke="rgba(60,30,10,.7)" stroke-width="16" stroke-linecap="round"/>`);
  for (const o of f.holes || []) out.push(rect(o, 'fill="#0b0d10" stroke="#9aa3ad" stroke-width="10" rx="14"'));
  if (f.spills) out.push('<circle cx="40" cy="20" r="46" fill="#fff"/><circle cx="85" cy="50" r="24" fill="#fff"/>');
  const postColor = { burner: '#f59e0b', tap: '#9ca3af', beaker: '#bfe3f2', flask: '#bfe3f2', knife: '#eef1f4', books: '#2e86c1', dict: '#a3293a', bottle: '#fbfaf5', bottleOpen: '#fbfaf5' };
  for (const p of f.posts || []) {
    const c = postColor[p.kind] || '#999';
    if (p.w != null) {
      const deg = ((p.angle || 0) * 180) / Math.PI;
      out.push(`<g transform="rotate(${deg} ${p.x} ${p.y})">${rect({ ...p, h: Math.max(p.h, 30) }, `fill="${c}" rx="6"`)}</g>`);
    } else out.push(`<circle cx="${p.x}" cy="${p.y}" r="${p.r * 1.5}" fill="${c}"${p.kind.startsWith('bottle') ? ' stroke="#7a62c9" stroke-width="12"' : ''}/>`);
  }
  return `<svg viewBox="${-w / 2} ${-h / 2} ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">${out.join('')}</svg>`;
}

function showDeskSelect() {
  const el = screen(
    `<h2 class="head">${T(`机を 選ぼう`)}</h2>
     <div class="choices desk-choices fit-scroll">
       ${DESKS.map(
         (d) => `
         <button class="choice desk-choice" data-id="${d.id}">
           ${d.badge ? `<div class="badge hot">${d.badge}</div>` : ''}
           <div class="desk-thumb-wrap">${deskThumb(d)}</div>
           <div class="choice-name">${d.name}</div>
           <div class="choice-desc">${d.desc}</div>
         </button>`,
       ).join('')}
     </div>
     <button class="btn ghost" data-act="back">${T(`戻る`)}</button>`,
  );
  el.querySelectorAll('.choice').forEach((b) => {
    b.onclick = () => {
      setup.deskId = b.dataset.id;
      pickErasers(makePlayers());
    };
  });
  el.querySelector('[data-act=back]').onclick = setup.mode === 'local' ? showPlayerSetup : showModeSelect;
}

// 遊ぶ人のリスト（消しゴムとカードはこのあと決める）
function makePlayers() {
  if (setup.mode === 'cpu') {
    return [
      { name: T('あなた'), type: 'human', color: GAME.playerColors[0] },
      { name: 'CPU', type: 'cpu', level: 'normal', color: GAME.playerColors[1] },
    ];
  }
  const L = setup.mode === 'raid' ? setup.raid : setup.mode === 'curling' ? setup.curling : setup.local;
  return L.slots.slice(0, L.count).map((s, i) => {
    const name = s.name.trim().slice(0, GAME.nameMaxLength) || GAME.playerNames[i];
    return {
      name: s.type === 'cpu' ? `${name}(CPU)` : name,
      type: s.type,
      level: s.type === 'cpu' ? s.level || 'normal' : 'normal',
      color: GAME.playerColors[i],
    };
  });
}

// CPU の消しゴム：まだ持っていない消しゴムを多めに選ぶ（たおすと手に入るので）
// exclude に入っている消しゴムは選ばない（連勝チャレンジで毎回ちがう相手にするため）
function cpuPickEraser(exclude = []) {
  const pick = pickByRarity; // レアな消しゴムほど出てきにくい
  let pool = REGULAR_ERASERS.filter((e) => !exclude.includes(e.id));
  if (!pool.length) pool = REGULAR_ERASERS.filter((e) => e.id !== exclude[exclude.length - 1]);
  const locked = pool.filter((e) => !collection.owns(e.id));
  if (locked.length && Math.random() < GAME.collection.cpuPickLockedChance) return pick(locked);
  return pick(pool);
}

// ---------- CPU 連勝チャレンジ ----------
// 「CPU：つよい」の しるし。強さが 上がった 試合は「強く なった！」も つける
function streakLevelTag(n) {
  const lv = streakLevel(n);
  const up = n > 1 && streakLevel(n - 1) !== lv;
  return ` <span class="cpu-lv lv-${lv}">${T('CPU：{0}', cpuLevelName(lv))}</span>${up ? ` <span class="cpu-up">${T('強く なった！')}</span>` : ''}`;
}
// 勝つたびに、つぎの相手（毎回ちがう消しゴム）が出てくる。負けたら記録が止まる
let streak = null; // { count: 何連勝中か, used: これまでの相手の消しゴム, newRecord }

// n 戦目の CPU の 強さ（GAME.cpu.streakLevels）
function streakLevel(n) {
  let lv = 'normal';
  for (const x of GAME.cpu.streakLevels) if (n >= x.from) lv = x.level;
  return lv;
}

function startStreak(humanEraser) {
  streak = { count: 0, used: [], newRecord: false };
  nextStreakBattle(humanEraser);
}

function nextStreakBattle(humanEraser) {
  // ひと回りしたら、使った相手のリストをリセット（直前の相手だけはさける）
  if (streak.used.length >= REGULAR_ERASERS.length) streak.used = streak.used.slice(-1);
  const cpuEraser = cpuPickEraser(streak.used);
  streak.used.push(cpuEraser.id);
  showCardDeal([
    { name: T('あなた'), type: 'human', eraser: humanEraser, color: GAME.playerColors[0] },
    { name: 'CPU', type: 'cpu', level: streakLevel(streak.count + 1), eraser: cpuEraser, color: GAME.playerColors[1] },
  ]);
}

// ---------- 4. 消しゴム（ひとの人数ぶん、じゅんばんに） ----------
function pickErasers(players, k = 0) {
  const humans = players.map((p, i) => i).filter((i) => players[i].type === 'human');
  if (k >= humans.length) {
    if (setup.mode === 'cpu') {
      startStreak(players[0].eraser);
      return;
    }
    for (const p of players) {
      if (p.type === 'cpu') p.eraser = cpuPickEraser();
    }
    if (setup.mode === 'curling') return startBattle(players); // カーリングは カードなし
    showCardDeal(players);
    return;
  }
  const i = humans[k];
  const p = players[i];
  const last = k === humans.length - 1;
  showEraserSelect({
    title: setup.mode === 'local' || setup.mode === 'raid' || setup.mode === 'curling' ? `<span style="color:${p.color}">${esc(p.name)}</span>${T(`の 消しゴムを 選ぼう`)}` : T('消しゴムを 選ぼう'),
    selectedId: collection.owns(setup.eraserIds[i]) ? setup.eraserIds[i] : collection.ownedErasers()[0].id,
    goLabel: last ? T('これで戦う！') : T('次の人へ →'),
    onPick: (id) => {
      setup.eraserIds[i] = id;
      p.eraser = findEraser(id);
      pickErasers(players, k + 1);
    },
    onBack: () => (k === 0 ? (setup.mode === 'raid' || setup.mode === 'curling' ? showPlayerSetup() : showDeskSelect()) : pickErasers(players, k - 1)),
  });
}

function statMeters(stats) {
  return Object.entries(STAT_LABELS)
    .map(
      ([key, label]) => `
      <div class="stat stat-${key}">
        <span class="stat-label">${label}</span>
        <span class="meter"><i style="--v:${stats[key] / 5}"></i></span>
        <span class="stat-num">${stats[key]}</span>
      </div>`,
    )
    .join('');
}

// 図鑑で「まだ持っていない」ものは、黒いシルエットにする
function drawSilhouette(canvas, def, angle, opt) {
  drawEraserPreview(canvas, def, angle, { ...opt, flat: true });
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = '#5b5147';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
}

// とくせいの説明（とくせいがない消しゴムは何も出さない）
// レア度のしるし（ノーマルは何も出さない）と、光るわくのクラス
function rarityTag(def) {
  const r = def.rarity || 'normal';
  return r === 'normal' ? '' : `<div class="rarity-tag r-${r}">${ERASER_RARITY[r].label}</div>`;
}
const rarityClass = (def) => `r-${def.rarity || 'normal'}`;

function traitLine(def) {
  const t = def.trait;
  // 世界の遊びは「○○で 生まれた 遊び」と 国旗も
  return `${countryLine(def)}${t ? `<div class="trait"><b>${ic('sparkle')} ${t.name}</b> ${t.desc}</div>` : ''}`;
}

// 消しゴムを 選ぶ 画面の シリーズ（図鑑と 同じ わけかた。持っている ものが ある シリーズだけ）
function pickerTabs() {
  const own = (list) => list.filter((e) => collection.owns(e.id));
  const favs = collection.favorites().map(findEraser).filter((e) => e && collection.owns(e.id));
  return [
    { id: 'fav', label: T(`{0}お気に入り`, ic('star')), items: favs },
    { id: 'eraser', label: T('消しゴム'), items: own(REGULAR_ERASERS.filter((e) => e.kind !== 'chara')) },
    { id: 'chara', label: T('キャラ'), items: own(REGULAR_ERASERS.filter((e) => e.kind === 'chara')) },
    { id: 'special', label: T('特別'), items: own(SPECIAL_ERASERS) },
    { id: 'kyushoku', label: T(`{0}給食`, ic('bento')), items: own(KYUSHOKU_ERASERS) },
    { id: 'mukashi', label: T(`{0}昔あそび`, ic('koma')), items: own(MUKASHI_ERASERS) },
    { id: 'sekai', label: T(`{0}世界`, ic('world')), items: own(SEKAI_ERASERS) },
    { id: 'gacha', label: T('文房具'), items: own(STATIONERY_ERASERS) },
    { id: 'spinner', label: T(`{0}スピナー`, ic('spinner')), items: own(SPINNER_ERASERS) },
    { id: 'champion', label: T(`{0}優勝`, ic('trophy')), items: own(CHAMPION_ERASERS) },
    { id: 'raid', label: T(`{0}ボス`, ic('crown')), items: own(RAID_ERASERS) },
  ].filter((t) => t.items.length);
}

/** シリーズの タブ（◀ ▶ つき）。いまの タブが 見えるように よこに スクロール */
function tabNavHTML(tabs, cur, extra = () => '') {
  const i = tabs.findIndex((t) => t.id === cur);
  return `<div class="tab-nav">
      <button class="tab-arrow" data-go="-1" ${i > 0 ? '' : 'disabled'} aria-label="${T(`前の シリーズ`)}">◀</button>
      <div class="tabs">${tabs
        .map((t) => `<button class="tab ${t.id === cur ? 'on' : ''}" data-tab="${t.id}">${t.label}${extra(t)}</button>`)
        .join('')}</div>
      <button class="tab-arrow" data-go="1" ${i < tabs.length - 1 ? '' : 'disabled'} aria-label="${T(`次の シリーズ`)}">▶</button>
    </div>`;
}

/** タブ・◀ ▶・左右スワイプで シリーズを かえる。go(id, 向き) を よぶ */
function bindTabNav(el, tabs, cur, go) {
  const i = tabs.findIndex((t) => t.id === cur);
  const move = (d) => {
    const next = tabs[i + d];
    if (next) {
      sfx.tap();
      go(next.id, d);
    }
  };
  el.querySelectorAll('.tab-nav [data-go]').forEach((b) => (b.onclick = () => move(Number(b.dataset.go))));
  el.querySelectorAll('.tab-nav [data-tab]').forEach((b) => (b.onclick = () => b.dataset.tab !== cur && go(b.dataset.tab, tabs.findIndex((t) => t.id === b.dataset.tab) - i)));
  el.querySelector('.tab-nav .tab.on')?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  // 一覧の上で 左右に スワイプ
  const area = el.querySelector('.fit-scroll') || el;
  let sx = null;
  let sy = 0;
  area.addEventListener('pointerdown', (e) => {
    sx = e.clientX;
    sy = e.clientY;
  });
  area.addEventListener('pointerup', (e) => {
    if (sx == null) return;
    const dx = e.clientX - sx;
    const dy = e.clientY - sy;
    sx = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      // スワイプの あとの タップで 消しゴムを えらばないように
      area.addEventListener('click', (ev) => ev.stopPropagation(), { capture: true, once: true });
      move(dx < 0 ? 1 : -1);
    }
  });
  area.addEventListener('pointercancel', () => (sx = null));
}

function showEraserSelect(opts) {
  const { title, selectedId, goLabel, onPick, onBack } = opts;
  let selected = selectedId;
  // 持っている消しゴム・文房具だけ出す（持っていないものは図鑑で見られる）。シリーズごとに わける
  const tabs = pickerTabs();
  const tabOf = (id) => tabs.find((t) => t.id !== 'fav' && t.items.some((e) => e.id === id))?.id;
  let tab = opts.tab && tabs.some((t) => t.id === opts.tab) ? opts.tab : tabs[0]?.id === 'fav' ? 'fav' : tabOf(selected) || tabs[0]?.id;
  const list = tabs.find((t) => t.id === tab)?.items || [];
  const lockedCount = REGULAR_ERASERS.filter((e) => !collection.owns(e.id)).length;
  const el = screen(
    `<h2 class="head">${title}</h2>
     <p class="note tip">${T(`2回タップで 決定　お気に入りは 下の ☆ で`)}</p>
     ${tabNavHTML(tabs, tab, (t) => `<small>${t.items.length}</small>`)}
     <div class="choices eraser-choices fit-scroll ${opts.slide > 0 ? 'slide-l' : opts.slide < 0 ? 'slide-r' : ''}">
       ${list
         .map(
           (e) => `
         <button class="choice eraser-choice tile ${rarityClass(e)} ${e.id === selected ? 'selected' : ''} ${collection.isFavorite(e.id) ? 'fav' : ''}" data-id="${e.id}">
           ${collection.isFavorite(e.id) ? T('<span class="fav-mark" aria-label="お気に入り">★</span>') : ''}
           ${winBadgeHTML(e.id)}
           <canvas class="eraser-thumb"></canvas>
           <div class="choice-name">${collection.isKira(e.id) ? `${ic('sparkle')}` : ''}${e.name}</div>
         </button>`,
         )
         .join('')}
     </div>
     <div class="pick-detail" data-el="detail"></div>
     <p class="note small-note">${T(`消しゴム {0} / {1} 個 集めた{2}`, collection.ownedErasers().length, ERASERS.length, lockedCount ? `　${T(`{0} あと{1}個は CPUに勝つと 手に入るよ`, ic('lock'), lockedCount)}` : '')}</p>
     <div class="row">
       <button class="btn ghost" data-act="back">${T(`戻る`)}</button>
       <span class="picked-name" data-el="picked">${selected && findEraser(selected) ? `${T(`いま：`)}<b>${findEraser(selected).name}</b>` : ''}</span>
       <button class="btn big primary" data-act="go">${goLabel}</button>
     </div>`,
  );
  bindTabNav(el, tabs, tab, (id, d) => showEraserSelect({ ...opts, selectedId: selected, tab: id, slide: d }));
  // えらんだ 消しゴムの くわしい ところ（能力・メーター）
  const showDetail = () => {
    const def = findEraser(selected);
    const box = el.querySelector('[data-el=detail]');
    if (!def) {
      box.innerHTML = '';
      return;
    }
    const fav = collection.isFavorite(def.id);
    box.innerHTML = `<div class="pick-detail-top">
        <canvas class="pick-detail-pic"></canvas>
        <div class="pick-detail-head">${rarityTag(def)}<b>${collection.isKira(def.id) ? `${ic('sparkle')}` : ''}${def.name}</b><span>${def.desc}</span></div>
        <button class="pick-fav ${fav ? 'on' : ''}" data-act="fav">${fav ? T('★ お気に入り') : T('☆ お気に入りに する')}</button>
      </div>
      ${traitLine(def)}
      <div class="stats">${statMeters(def.stats)}</div>`;
    whenFonts(() => drawEraserPreview(box.querySelector('.pick-detail-pic'), collection.mine(def), -0.18, { kira: collection.isKira(def.id) }));
    // ☆：お気に入りに 入れる／はずす（タイルで まちがえて おさないように、ここだけに した）
    box.querySelector('[data-act=fav]').onclick = () => {
      const r = collection.toggleFavorite(def.id);
      if (!r.ok) {
        miniToast(el, r.reason);
        return;
      }
      sfx.tap();
      showEraserSelect({ ...opts, selectedId: selected, tab, slide: 0 }); // ならびかえて 出しなおす
    };
  };
  showDetail();
  const cards = [...el.querySelectorAll('.eraser-choice')];
  whenFonts(() =>
    cards.forEach((c) => {
      const def = findEraser(c.dataset.id);
      if (c.classList.contains('locked')) drawSilhouette(c.querySelector('canvas'), def);
      else drawEraserPreview(c.querySelector('canvas'), collection.mine(def), -0.18, { kira: collection.isKira(def.id) });
    }),
  );
  // メーターがのびるアニメーション
  requestAnimationFrame(() => el.classList.add('meters-in'));
  const choosable = cards.filter((c) => !c.classList.contains('locked'));
  // 同じ消しゴムを すばやく2回タップしたら、そのまま たたかう（iPad でも動くように自分で数える）
  let lastTap = { id: null, at: 0 };
  choosable.forEach((c) => {
    c.onclick = () => {
      const now = performance.now();
      if (lastTap.id === c.dataset.id && now - lastTap.at < 450) {
        onPick(c.dataset.id);
        return;
      }
      lastTap = { id: c.dataset.id, at: now };
      selected = c.dataset.id;
      choosable.forEach((x) => x.classList.toggle('selected', x === c));
      el.querySelector('[data-el=picked]').innerHTML = `${T(`いま：`)}<b>${findEraser(selected).name}</b>`;
      showDetail();
    };
  });
  el.querySelector('[data-act=back]').onclick = onBack;
  el.querySelector('[data-act=go]').onclick = () => onPick(selected);
}

/** 画面の下に 少しだけ出る おしらせ */
function miniToast(el, text) {
  el.querySelector('.mini-toast')?.remove();
  const t = document.createElement('div');
  t.className = 'mini-toast';
  t.textContent = text;
  el.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}

// ---------- 5. カード配布 ----------
function showCardDeal(basePlayers) {
  const players = basePlayers.map((p) => ({ ...p, card: drawRandomCard(setup.mode === 'raid' ? RAID.bannedCards : [], basePlayers.length) }));
  // ひとが はじめて手に入れたカードには NEW をつける（図鑑に入れる前に調べる）
  // CPU のカードは NEW にならず、図鑑にも入らない
  const isNew = players.map((p) => p.type === 'human' && !collection.hasSeenCard(p.card.id));
  collection.markCardsSeen(players.filter((p) => p.type === 'human').map((p) => p.card.id));
  const cpu = players.find((p) => p.type === 'cpu');
  // CPU モードでは、CPU のカードは「使うまで ないしょ」（裏のまま。中身は画面に出さない）
  const vsCpuMode = setup.mode === 'cpu' || setup.mode === 'tournament';
  const secret = players.map((p) => vsCpuMode && p.type === 'cpu');
  const roundLabel =
    setup.mode === 'tournament' && tour?.current
      ? T(`{0} {1}（机：{2}）`, ic('trophy'), roundName(tour.br.size, tour.current.r), findDesk(setup.deskId).name)
      : setup.mode === 'cpu' && streak
        ? T(`{0} {1}戦目`, ic('flame'), streak.count + 1) + streakLevelTag(streak.count + 1)
        : '';
  const streakHead =
    roundLabel && cpu
      ? `<div class="streak-head">
           <span class="streak-round">${roundLabel}</span>
           <div class="vs">
             <div class="vs-side me">
               <canvas class="vs-eraser" data-id="${players[0].eraser.id}"></canvas>
               <div class="vs-name">${T(`あなた`)}<br><b>${players[0].eraser.name}</b></div>
             </div>
             <div class="vs-mark">VS</div>
             <div class="vs-side cpu ${rarityClass(cpu.eraser)}">
               ${rarityTag(cpu.eraser)}
               <canvas class="vs-eraser" data-id="${cpu.eraser.id}"></canvas>
               <div class="vs-name">${T(`相手`)}<br><b>${cpu.eraser.name}</b></div>
             </div>
           </div>
           ${cpu.eraser.trait ? `<div class="trait vs-trait"><b>${ic('sparkle')} ${cpu.eraser.trait.name}</b> ${cpu.eraser.trait.desc}</div>` : ''}
           ${collection.owns(cpu.eraser.id) || setup.mode === 'tournament' ? '' : T('<small class="vs-get">勝つと この消しゴムが 手に入る！</small>')}
         </div>`
      : '';
  const el = screen(
    `${streakHead}
     <h2 class="head">${T(`能力カードを 配るよ`)}</h2>
     <p class="deal-note">${T(`1試合に1回、自分の番の 初めに 使える`)}</p>
     <div class="deal n${players.length}">
       ${players
         .map(
           (p, i) => `
         <div class="deal-slot" style="--delay:${i * 0.15}s">
           <div class="deal-name" style="background:${p.color}">${esc(p.name)}</div>
           ${
             secret[i]
               ? `<div class="flip secret"><div class="card-back"><span>?</span></div></div>
                  <div class="secret-note">${T(`使うまで 内緒`)}</div>`
               : flipCardHTML(p.card, '', { isNew: isNew[i] })
           }
         </div>`,
         )
         .join('')}
     </div>
     <button class="btn big primary hidden" data-act="go">${T(`戦う！`)}</button>`,
    'deal-screen',
  );
  // めくるのは、ないしょではないカードだけ
  const shown = players.map((p, i) => i).filter((i) => !secret[i]);
  // VS の消しゴムの絵（向かいあうように、すこし反対にかたむける）
  whenFonts(() =>
    el.querySelectorAll('.vs-eraser').forEach((c, k) => drawEraserPreview(c, findEraser(c.dataset.id), k ? 0.18 : -0.18)),
  );
  const flips = [...el.querySelectorAll('.flip:not(.secret)')];
  const go = el.querySelector('[data-act=go]');
  const timers = [];
  const gap = players.length > 2 ? 650 : 900;
  const openCard = (k) => {
    const f = flips[k];
    const i = shown[k];
    if (f.classList.contains('open')) return;
    f.classList.add('open');
    sfx.flip();
    const r = players[i].card.rarity;
    if (r !== 'normal') setTimeout(() => sfx.rare(), 350);
    if (r === 'superrare') setTimeout(() => sfx.rare(), 750); // スーパーレアは2回キラキラ
    if (isNew[i]) setTimeout(() => sfx.card(), 450);
    if (flips.every((x) => x.classList.contains('open'))) go.classList.remove('hidden');
  };
  flips.forEach((f, k) => {
    f.addEventListener('click', () => openCard(k));
    timers.push(setTimeout(() => openCard(k), 900 + k * gap));
  });
  go.onclick = () => {
    timers.forEach(clearTimeout);
    startBattle(players);
  };
}

// ---------- 6. 対戦 ----------
function startBattle(players) {
  // キラ（ガチャで 2回出た）の消しゴムは 対戦でも 光る（この端末の ひとだけ）
  for (const p of players) {
    p.kira = p.type === 'human' && collection.isKira(p.eraser.id);
    if (p.type === 'human') p.eraser = collection.mine(p.eraser); // ボスの かけらは 育った 見た目で
  }
  lastPlayers = players;
  collection.markSeen(players.map((p) => p.eraser.id)); // 図鑑：出会った消しゴム
  const el = screen('', 'battle-screen');
  if (setup.mode === 'raid') {
    battle = createBattle(el, {
      desk: findDesk(RAID.deskId),
      players: withBoss(players, setup.raid.bossId),
      raid: true,
      onEnd: showRaidResult,
      onQuit: showTitle,
    });
    return;
  }
  if (setup.mode === 'curling') {
    battle = createBattle(el, {
      desk: CURLING.desk,
      players,
      curling: true,
      firstTurn: Math.floor(Math.random() * players.length), // 1エンド目に 最初に 弾く 人（ルーレットで 見せる）
      onEnd: showCurlingResult,
      onQuit: showTitle,
    });
    return;
  }
  battle = createBattle(el, {
    desk: findDesk(setup.deskId),
    players,
    label:
      setup.mode === 'tournament' && tour?.current
        ? `${ic('trophy')}${roundName(tour.br.size, tour.current.r)}`
        : setup.mode === 'cpu' && streak
          ? T(`{0}{1}戦目`, ic('flame'), streak.count + 1)
          : '',
    hideCpuCards: setup.mode === 'cpu' || setup.mode === 'tournament', // CPU のカードは使うまで ないしょ
    firstTurn: Math.floor(Math.random() * players.length), // 先攻はルーレットで（結果はここで決める）
    onEnd: showResult,
    onQuit: showTitle,
  });
}

// ---------- 7. 結果 ----------
function confetti(el) {
  const colors = ['#ff6b4a', '#3b82f6', '#22c55e', '#facc15', '#a855f7', '#f472b6'];
  const box = document.createElement('div');
  box.className = 'confetti';
  for (let i = 0; i < 40; i++) {
    const s = document.createElement('i');
    s.style.left = `${Math.random() * 100}%`;
    s.style.background = colors[i % colors.length];
    s.style.animationDelay = `${Math.random() * 0.8}s`;
    s.style.animationDuration = `${2 + Math.random() * 1.5}s`;
    s.style.setProperty('--r', `${Math.random() * 720 - 360}deg`);
    box.appendChild(s);
  }
  el.appendChild(box);
}

function showResult(result, players) {
  const w = result.winner;
  const inTour = setup.mode === 'tournament' && tour?.current;
  const vsCpu = setup.mode === 'cpu' || inTour;
  const inStreak = setup.mode === 'cpu' && streak;
  let headline;
  let sub;
  let cls;
  let color = '';
  if (w == null) {
    headline = T('引き分け！');
    sub = T('みんな落ちちゃった');
    cls = 'draw';
  } else if (vsCpu) {
    const human = players[w].type === 'human';
    headline = human ? T('勝ち！') : T('負け…');
    sub = human ? T(`{0}で勝った！`, players[w].eraser.name) : T(`{0}の{1}が勝った`, players[w].name, players[w].eraser.name);
    cls = human ? 'win' : 'lose';
  } else {
    headline = T(`{0}の<br>勝ち！`, esc(players[w].name));
    sub = T(`{0}で 最後まで 残った！`, players[w].eraser.name);
    cls = 'win named';
    color = players[w].color;
  }
  const ranking =
    !vsCpu && w != null && players.length > 2
      ? `<ol class="ranking">
          ${result.ranking
            .map(
              (pi, r) => `
            <li style="--c:${players[pi].color}">
              <span class="rank">${T(`{0}位`, r + 1)}</span>
              <span class="rname">${esc(players[pi].name)}</span>
              <span class="reraser">${players[pi].eraser.name}</span>
            </li>`,
            )
            .join('')}
         </ol>`
      : '';
  // 図鑑のごほうび（CPU がいる試合だけ）
  //   CPU にかったら CPU の消しゴムが手に入る＋20%でチケット。勝っても負けても5戦ごとにチケット。
  //   れんしょうチャレンジは3連勝ごとにボーナスのチケット
  const cpus = players.filter((p) => p.type === 'cpu');
  const humanWon = w != null && players[w].type === 'human';
  let reward = null;
  if (cpus.length) {
    reward = collection.finishMatch({
      won: humanWon,
      cpuWin: humanWon,
      defeatedIds: inTour ? [] : cpus.map((p) => p.eraser.id), // トーナメントでは 相手の消しゴムは もらえない
      streak: inStreak && humanWon ? streak.count + 1 : 0,
    });
  }
  const rewardHTML = rewardsHTML(reward);
  // CPU 連勝チャレンジ：勝ったら つぎの相手へ、負けたら記録が止まる
  let streakHTML = '';
  let buttons = `
       <button class="btn big primary" data-act="again">${T(`もう一度`)}</button>
       <button class="btn ghost" data-act="title">${T(`タイトルへ`)}</button>`;
  if (inTour) {
    if (w == null) {
      // 引き分けは もう一度（同じ相手・同じ机）
      streakHTML = T('<div class="streak-box"><div class="streak-count">引き分けなので もう一度！</div></div>');
      buttons = `<button class="btn big primary" data-act="again">${T(`もう一度 たたかう`)}</button>`;
    } else {
      const { r, m } = tour.current;
      const match = tour.br.rounds[r][m];
      setWinner(tour.br, r, m, humanWon ? tour.me : match.a === tour.me ? match.b : match.a);
      tour.fresh = new Set([`${r}-${m}`]);
      tour.current = null;
      const final = r === tour.br.rounds.length - 1;
      streakHTML = `<div class="streak-box"><div class="streak-count">${
        humanWon ? (final ? T(`{0} 優勝！`, ic('trophy')) : T(`{0} 突破！`, roundName(tour.br.size, r))) : T(`{0}で 敗退…`, roundName(tour.br.size, r))
      }</div></div>`;
      buttons = `<button class="btn big primary" data-act="bracket">${final && humanWon ? T(`{0} 表彰式へ`, ic('trophy')) : T('トーナメント表へ →')}</button>`;
    }
  } else if (inStreak) {
    if (humanWon) {
      streak.count++;
      if (collection.recordStreak(streak.count)) streak.newRecord = true;
      streakHTML = `
        <div class="streak-box">
          <div class="streak-count">${T(`{0} {1}連勝！`, ic('flame'), streak.count)}</div>
          <div class="streak-best">${streak.newRecord ? T('<span class="new-record">ベスト更新中！</span>') : T(`ベスト {0}連勝`, collection.bestStreak())}</div>
        </div>`;
      buttons = `
       <button class="btn big primary" data-act="next">${T(`次の相手へ →`)}</button>
       <button class="btn ghost" data-act="title">${T(`ここで終わる`)}</button>`;
    } else {
      const n = streak.count;
      streakHTML = `
        <div class="streak-box">
          <div class="streak-count">${n ? T(`{0}連勝で ストップ`, n) : T('連勝 ならず…')}</div>
          <div class="streak-best">${streak.newRecord ? `<span class="new-record">${T(`ベスト記録！ {0}連勝`, n)}</span>` : T(`ベスト {0}連勝`, collection.bestStreak())}</div>
        </div>`;
      buttons = `
       <button class="btn big primary" data-act="retry">${T(`もう一度 チャレンジ`)}</button>
       <button class="btn" data-act="change">${T(`消しゴムを変える`)}</button>
       <button class="btn ghost" data-act="title">${T(`タイトルへ`)}</button>`;
    }
  }

  const el = screen(
    `<div class="result ${cls}">
       <div class="result-title" ${color ? `style="color:${color}"` : ''}>${headline}</div>
       ${w != null ? '<canvas class="result-eraser"></canvas>' : ''}
       <p class="result-sub">${sub}</p>
       ${streakHTML}
       ${rewardHTML}
       ${ranking}
       ${resultActionsHTML(result)}
       <div class="row">${buttons}</div>
     </div>`,
  );
  bindResultActions(el, result, players, { headline: plain(headline), sub: plain(sub) }); // 📤 結果をシェア・🎬 ふりかえる
  if (w != null && players[w].type === 'human') confetti(el);
  if (w != null) whenFonts(() => drawEraserPreview(el.querySelector('.result-eraser'), players[w].eraser));
  if (reward) {
    whenFonts(() =>
      el.querySelectorAll('.reward-eraser').forEach((c) => drawEraserPreview(c, findEraser(c.dataset.id))),
    );
    if (reward.unlocked.length || reward.ticket) setTimeout(() => sfx.rare(), 900);
  }
  // もう一回：同じ人・同じ消しゴムで、カードは配りなおし
  const me = players.find((p) => p.type === 'human')?.eraser;
  const on = (act, fn) => el.querySelector(`[data-act=${act}]`)?.addEventListener('click', fn);
  on('again', () => showCardDeal(lastPlayers));
  on('next', () => nextStreakBattle(me)); // 連勝チャレンジ：つぎの相手（毎回ちがう消しゴム）
  on('retry', () => startStreak(me)); // 0 からもういちど
  on('change', () => pickErasers(makePlayers()));
  on('title', showTitle);
  on('bracket', () => (tour && champion(tour.br) != null ? showChampion() : showBracket()));
}

// ---------- カーリングの 結果（エンドごとの 点と 合計） ----------
function showCurlingResult(result, players) {
  const C = result.curling;
  const w = result.winner;
  const headline = w == null ? T('引き分け！') : T(`{0}の<br>勝ち！`, esc(players[w].name));
  const sub = w == null ? T('点が 同じ！') : C.tiebreak ? T('同点！ 最後に まとの 中心に いちばん 近かった') : T('合計 {0}点で 勝った！', C.totals[w]);
  // 引き分けの ときは、同じ 点の 人は みんな 1位
  const rankOf = (r) => (w == null && C.totals[result.ranking[r]] === C.totals[result.ranking[0]] ? 1 : r + 1);
  const el = screen(
    `<div class="result ${w == null ? 'draw' : 'win named'}">
       <div class="result-title" ${w != null ? `style="color:${players[w].color}"` : ''}>${headline}</div>
       ${w != null ? '<canvas class="result-eraser"></canvas>' : ''}
       <p class="result-sub">${sub}</p>
       <ol class="ranking curl-ranking">
         ${result.ranking
           .map(
             (pi, r) => `
           <li style="--c:${players[pi].color}">
             <span class="rank">${T(`{0}位`, rankOf(r))}</span>
             <span class="rname">${esc(players[pi].name)}</span>
             <span class="reraser">${C.ends.map((e) => e[pi]).join(' ＋ ')}</span>
             <b class="rpts">${T('{0}点', C.totals[pi])}</b>
           </li>`,
           )
           .join('')}
       </ol>
       ${resultActionsHTML(result)}
       <div class="row">
         <button class="btn big primary" data-act="again">${T(`もう一度`)}</button>
         <button class="btn" data-act="change">${T(`消しゴムを変える`)}</button>
         <button class="btn ghost" data-act="title">${T(`タイトルへ`)}</button>
       </div>
     </div>`,
  );
  bindResultActions(el, result, players, { headline: plain(headline), sub: plain(sub) });
  if (w != null && players[w].type === 'human') confetti(el);
  if (w != null) whenFonts(() => drawEraserPreview(el.querySelector('.result-eraser'), players[w].eraser));
  el.querySelector('[data-act=again]').onclick = () => startBattle(lastPlayers);
  el.querySelector('[data-act=change]').onclick = () => pickErasers(makePlayers());
  el.querySelector('[data-act=title]').onclick = showTitle;
}

// ---------- レイドの 結果（みんなで 勝つか、みんなで 負けるか） ----------
function showRaidResult(result, players) {
  const R = result.raid;
  const prize = R.win ? collection.winRaid(setup.raid.bossId) : null;
  const next = prize?.unlocked; // はじめて たおして 出てきた 次の ボス
  const pickBoss = !next && collection.openBosses().length > 1;
  const view = raidResultView(result, players, {
    extra: prize ? raidPrizeHTML(prize) : '',
    buttons: `
         ${next ? `<button class="btn big primary" data-act="next">${T('{0}に いどむ', next.eraser.name)}</button>` : ''}
         <button class="btn ${next ? '' : 'big primary'}" data-act="again">${R.win ? T('もう一度') : T('もう一度 いどむ')}</button>
         <button class="btn" data-act="change">${T('消しゴムを変える')}</button>
         ${pickBoss ? `<button class="btn" data-act="boss">${T('ボスを 選ぶ')}</button>` : ''}
         <button class="btn ghost" data-act="title">${T('タイトルへ')}</button>`,
  });
  const el = screen(view.html);
  view.bind(el, whenFonts);
  if (prize) whenFonts(() => drawEraserPreview(el.querySelector('.shard-pic'), prize.eraser));
  if (R.win) confetti(el);
  const on = (act, fn) => el.querySelector(`[data-act=${act}]`)?.addEventListener('click', fn);
  on('next', () => {
    setup.raid.bossId = next.id;
    pickErasers(makePlayers());
  });
  on('boss', showBossSelect);
  el.querySelector('[data-act=again]').onclick = () => showCardDeal(lastPlayers);
  el.querySelector('[data-act=change]').onclick = () => pickErasers(makePlayers());
  el.querySelector('[data-act=title]').onclick = showTitle;
}

// ---------- 🏆 トーナメント（1人で 16人制。CPU 15人と 勝ち抜き戦） ----------
let tour = null; // { br, me, eraserId, current: {r, m}, fresh, rewarded, runId }

function pickTournamentEraser() {
  const owned = collection.ownedErasers();
  showEraserSelect({
    title: T(`{0} トーナメントで 使う消しゴムを 選ぼう`, ic('trophy')),
    selectedId: collection.owns(setup.eraserIds[0]) ? setup.eraserIds[0] : owned[0].id,
    goLabel: T('エントリー！'),
    onPick: (id) => {
      setup.eraserIds[0] = id;
      startTournament(id);
    },
    onBack: showModeSelect,
  });
}

function startTournament(eraserId) {
  const used = [eraserId]; // CPU は 自分と ちがう消しゴム
  const br = makeBracket(
    [{ name: T('あなた'), type: 'human', eraserId }],
    (k) => {
      const e = cpuPickEraser(used); // CPU は みんな ちがう消しゴム
      used.push(e.id);
      return { name: `CPU${k + 1}`, type: 'cpu', eraserId: e.id };
    },
    16, // 1人で遊ぶときは 16人制（CPU 15人）
  );
  tour = { br, me: br.entries.findIndex((x) => x.type === 'human'), eraserId, current: null, fresh: new Set(), rewarded: false, runId: 0 };
  showBracket();
}

function showBracket() {
  const { br, me } = tour;
  const runId = ++tour.runId;
  const mine = matchOf(br, me);
  const out = isOut(br, me);
  const champ = champion(br);
  // まだ終わっていない CPU どうしの試合（自分の つぎの試合より 前の回戦のもの。回戦は ぜんぶ 終わってから つぎへ）
  const pending = () => {
    const my = matchOf(br, me);
    return readyMatches(br).filter(({ r, match }) => match.a !== me && match.b !== me && (!my || r < my.r));
  };
  const waiting = pending().length > 0;

  const head = champ != null
    ? T(`{0} 優勝が 決まった！`, ic('trophy'))
    : mine && !waiting
      ? T(`つぎは {0}！`, roundName(br.size, mine.r))
      : out
        ? T('ざんねん… でも 最後まで 見よう')
        : T('ほかの試合を 待っているよ…');
  const el = screen(
    `<h2 class="head">${T(`{0} トーナメント`, ic('trophy'))}</h2>
     <p class="note">${head}</p>
     <div class="bracket-wrap">${bracketHTML(br, { me, fresh: tour.fresh, now: mine ? `${mine.r}-${mine.m}` : null })}</div>
     <div class="row bracket-buttons"></div>`,
    'bracket-screen',
  );
  whenFonts(() => el.querySelectorAll('.br-eraser').forEach((c) => drawEraserPreview(c, findEraser(c.dataset.id))));
  const row = el.querySelector('.bracket-buttons');
  const button = (label, cls, fn) => {
    const b = document.createElement('button');
    b.className = `btn ${cls}`;
    b.innerHTML = label;
    b.onclick = fn;
    row.appendChild(b);
  };

  if (champ != null) {
    button(T(`{0} 表彰式へ`, ic('trophy')), 'big primary', showChampion);
    return;
  }
  if (mine && !waiting) {
    button(T('やめる'), 'ghost', showTitle);
    button(T(`{0}へ！`, roundName(br.size, mine.r)), 'big primary', () => playTournamentMatch(mine));
    return;
  }
  // 自分の試合がないあいだは、CPU どうしの試合を 1つずつ すすめる（負けたあとは ボタンで）
  const runOthers = async () => {
    row.innerHTML = T('<span class="note">試合中…</span>');
    while (tour.runId === runId) {
      const next = pending()[0];
      if (!next) break;
      const { r, m, match } = next;
      const ea = br.entries[match.a];
      const eb = br.entries[match.b];
      const w = await runAutoMatchAsync(match.deskId, ea.eraserId, eb.eraserId);
      if (tour.runId !== runId) return; // 画面が かわった
      setWinner(br, r, m, w === 0 ? match.a : match.b);
      tour.fresh = new Set([`${r}-${m}`]);
      sfx.hit(4);
      await new Promise((res) => setTimeout(res, 550));
      if (tour.runId !== runId) return;
      showBracket(); // 表を かきなおして、つぎへ
      return;
    }
  };
  if (out && !tour.watchAll) {
    button(T('タイトルへ'), 'ghost', showTitle);
    button(T('最後まで 見る'), 'big primary', () => {
      tour.watchAll = true; // このあとは 最後まで つづけて すすめる
      runOthers();
    });
  } else {
    runOthers();
  }
}

function playTournamentMatch({ r, m, match }) {
  const { br, me } = tour;
  const oppIdx = match.a === me ? match.b : match.a;
  const opp = br.entries[oppIdx];
  tour.current = { r, m };
  tour.fresh = new Set();
  setup.mode = 'tournament';
  setup.deskId = match.deskId; // 机は 試合ごとに ランダム
  showCardDeal([
    { name: T('あなた'), type: 'human', eraser: findEraser(tour.eraserId), color: GAME.playerColors[0] },
    { name: opp.name, type: 'cpu', level: 'normal', eraser: findEraser(opp.eraserId), color: GAME.playerColors[1] },
  ]);
}

function showChampion() {
  const { br, me } = tour;
  const c = champion(br);
  const winner = br.entries[c];
  const isMe = c === me;
  let reward = null;
  if (isMe && !tour.rewarded) {
    tour.rewarded = true;
    reward = collection.winTournament({ size: br.size, cup: T('CPU杯'), name: myPlayerName(), usedEraserId: winner.eraserId });
  }
  const def = findEraser(winner.eraserId);
  const lastTrophy = isMe ? collection.engravings(winner.eraserId).find((t) => t.kind === 'win') : null;
  const el = screen(
    `<div class="result champion-result ${isMe ? 'win' : ''}">
       <div class="champ-trophy">${ic('trophy')}</div>
       <div class="result-title">${isMe ? T('優勝！') : T(`優勝は {0}`, esc(winner.name))}</div>
       <canvas class="result-eraser"></canvas>
       <p class="result-sub">${T(`{0}で 優勝！`, def.name)}</p>
       ${lastTrophy ? `<div class="engrave-note">${T(`{0}に 刻まれた！`, def.name)}</div>${plateHTML(lastTrophy)}` : ''}
       ${reward?.eraser
           ? `<div class="reward champ-reward">
                <div class="reward-title">${T(`{0} 優勝の ごほうび！ 限定消しゴム`, ic('gift'))}</div>
                <canvas class="reward-eraser big" data-id="${reward.eraser.id}"></canvas>
                <div><span class="rarity-tag r-champion">${T(`チャンピオン`)}</span> <b>${reward.eraser.name}</b> ${T(`が 手に入った！`)}</div>
                <div class="trait"><b>${ic('sparkle')} ${reward.eraser.trait.name}</b> ${reward.eraser.trait.desc}</div>
              </div>`
           : isMe
             ? `<div class="reward champ-reward"><div class="reward-title">${T(`{0} 限定消しゴムは ぜんぶ持っているよ！ すごい！`, ic('trophy'))}</div></div>`
             : ''}
       ${isMe ? `<p class="note">${T(`{0} これまでの 優勝：{1}回`, ic('trophy'), collection.tournamentWins())}</p>` : ''}
       <div class="row">
         <button class="btn ghost" data-act="title">${T(`タイトルへ`)}</button>
         <button class="btn big primary" data-act="again">${T(`もう一度 トーナメント`)}</button>
       </div>
     </div>`,
  );
  if (isMe) {
    confetti(el);
    sfx.win();
    if (reward?.eraser) setTimeout(() => sfx.rare(), 900);
  }
  whenFonts(() => {
    drawEraserPreview(el.querySelector('.result-eraser'), def);
    el.querySelectorAll('.reward-eraser').forEach((cv) => drawEraserPreview(cv, findEraser(cv.dataset.id)));
  });
  el.querySelector('[data-act=title]').onclick = showTitle;
  el.querySelector('[data-act=again]').onclick = () => startTournament(tour.eraserId);
}

// ---------- 図鑑 ----------
// 画面の上に重ねる小さなまど
function openModal(el, html) {
  const ov = document.createElement('div');
  ov.className = 'overlay fixed show';
  ov.innerHTML = html;
  el.appendChild(ov);
  ov.addEventListener('click', (e) => {
    if (e.target === ov || e.target.closest('[data-act=close]')) ov.remove();
  });
  return ov;
}

function eraserDetail(el, def, onFavChange = null) {
  const ov = openModal(
    el,
    `<div class="modal detail ${rarityClass(def)}">
       ${rarityTag(def)}
       ${def.gacha ? T('<div class="badge gacha static">ガチャ</div>') : ''}
       <canvas class="detail-eraser"></canvas>
       <div class="detail-name">${collection.isKira(def.id) ? `<span class="kira-mark">${T(`{0}キラ`, ic('sparkle'))}</span>` : ''}${def.name}</div>
       <div class="detail-desc">${def.desc}</div>
       ${traitLine(def)}
       <div class="stats">${statMeters(def.stats)}</div>
       ${engraveHTML(def.id)}
       <div class="row">
         <button class="btn ${collection.isFavorite(def.id) ? 'fav-on' : ''}" data-act="fav">${collection.isFavorite(def.id) ? T('★ お気に入り') : T('☆ お気に入りに する')}</button>
         <button class="btn" data-act="close">${T(`閉じる`)}</button>
       </div>
     </div>`,
  );
  ov.querySelector('.modal').classList.add('meters-in');
  whenFonts(() => drawEraserPreview(ov.querySelector('canvas'), collection.mine(def), -0.18, { kira: collection.isKira(def.id) }));
  const favBtn = ov.querySelector('[data-act=fav]');
  favBtn.onclick = (ev) => {
    ev.stopPropagation();
    const r = collection.toggleFavorite(def.id);
    if (!r.ok) {
      miniToast(el, r.reason);
      return;
    }
    favBtn.classList.toggle('fav-on', r.on);
    favBtn.textContent = r.on ? T('★ お気に入り') : T('☆ お気に入りに する');
    changed = true;
  };
  // まどを 閉じたら（お気に入りが かわっていれば）ページを 出しなおす
  let changed = false;
  if (onFavChange) {
    ov.addEventListener('click', (e) => {
      if (changed && (e.target === ov || e.target.closest('[data-act=close]'))) onFavChange();
    });
  }
}

function showZukan(tab = 'eraser') {
  const favs = collection.favorites().map(findEraser).filter((e) => e && collection.owns(e.id));
  const TABS = [
    { id: 'fav', label: T(`{0}お気に入り`, ic('star')), items: favs },
    { id: 'eraser', label: T('消しゴム'), items: REGULAR_ERASERS.filter((e) => e.kind !== 'chara') },
    { id: 'chara', label: T('キャラ'), items: REGULAR_ERASERS.filter((e) => e.kind === 'chara') },
    { id: 'special', label: T('特別'), items: SPECIAL_ERASERS },
    { id: 'kyushoku', label: T(`{0}給食`, ic('bento')), items: KYUSHOKU_ERASERS },
    { id: 'mukashi', label: T(`{0}昔あそび`, ic('koma')), items: MUKASHI_ERASERS },
    { id: 'sekai', label: T(`{0}世界`, ic('world')), items: SEKAI_ERASERS },
    { id: 'gacha', label: T('文房具'), items: STATIONERY_ERASERS },
    { id: 'spinner', label: T(`{0}スピナー`, ic('spinner')), items: SPINNER_ERASERS },
    { id: 'champion', label: T(`{0}優勝`, ic('trophy')), items: CHAMPION_ERASERS },
    { id: 'raid', label: T(`{0}ボス`, ic('crown')), items: collection.openBosses().map((b) => findEraser(b.shard)) }, // まだ 出ていない ボスの 分は 見せない
    { id: 'card', label: T('カード'), items: CARDS },
  ];
  const count = (t) =>
    t.id === 'card'
      ? t.items.filter((c) => collection.hasSeenCard(c.id)).length
      : t.items.filter((e) => collection.owns(e.id)).length;
  const total = (t) => (t.id === 'fav' ? GAME.collection.maxFavorites : t.items.length);
  // それぞれの ページで レア度の じゅん（ノーマル → レジェンド）。同じ レア度は 今までの じゅん。お気に入りは 登録した じゅん
  const RANK = { normal: 0, rare: 1, superrare: 2, ultra: 3, legend: 4, champion: 5, boss: 5 };
  for (const t of TABS) {
    if (t.id === 'fav') continue;
    t.items = t.items
      .map((item, i) => ({ item, i }))
      .sort((a, b) => (RANK[a.item.rarity || 'normal'] ?? 0) - (RANK[b.item.rarity || 'normal'] ?? 0) || a.i - b.i)
      .map((x) => x.item);
  }
  const cur = TABS.find((t) => t.id === tab);

  const cell = (item) => {
    if (cur.id === 'card') {
      return collection.hasSeenCard(item.id)
        ? `<button class="zukan-card" data-id="${item.id}">${cardHTML(item)}</button>`
        : `<div class="zukan-card unknown"><div class="card-back"><span>?</span></div></div>`;
    }
    const own = collection.owns(item.id);
    const seen = collection.hasSeen(item.id);
    const how = item.raid ? T('レイドで ボスを たおすと 手に入る') : item.bonus ? T('出席カードで 手に入る') : item.champion ? T('トーナメントで 優勝すると 手に入る') : item.gacha ? T('ガチャで手に入る') : T('CPUで 倒すと手に入る');
    return `
      <button class="zukan-cell ${own ? 'own ' + rarityClass(item) : 'locked'}" data-id="${item.id}" ${own ? '' : 'disabled'}>
        ${rarityTag(item)}
        <canvas></canvas>
        <div class="zukan-name">${own && collection.isKira(item.id) ? `${ic('sparkle')}` : ''}${own || seen ? item.name : '？？？'}</div>
        ${own ? '' : `<div class="zukan-how">${how}</div>`}
      </button>`;
  };

  let note = T('CPUが使っている消しゴムを 倒すと、自分も使えるようになるよ');
  if (cur.id === 'chara') note = T('キャラ消しゴムも、CPUが使っているのを 倒すと手に入るよ');
  if (cur.id === 'gacha' || cur.id === 'special' || cur.id === 'kyushoku' || cur.id === 'mukashi' || cur.id === 'sekai') note = T(`{0} チケット {1}枚。ガチャで手に入るよ（CPUに勝つと チケットが もらえることがあるよ）`, ic('ticket'), collection.tickets());
  if (cur.id === 'champion') note = T(`{0} トーナメントで 優勝すると、この中から 1つ もらえるよ（これまでの 優勝：{1}回）`, ic('trophy'), collection.tournamentWins());
  if (cur.id === 'raid') note = T(`{0} レイドバトルで ボスを たおすと かけらが 手に入るよ。何回も たおすと 見た目が 育つ（強さは 同じ）`, ic('crown'));
  if (cur.id === 'spinner') note = T(`{0} 出席カードの 1日目に、どれか 1つ（色は ランダム）。色で 能力が ちがうよ`, ic('calendar'));
  if (cur.id === 'card') note = T('対戦で 配られたカードが 埋まっていくよ');
  if (cur.id === 'fav') note = T(`{0} お気に入りは {1}つまで。消しゴムを選ぶ画面で いちばん上に 出るよ（はずすときは 消しゴムを タップ）`, ic('star'), GAME.collection.maxFavorites);

  const el = screen(
    `<h2 class="head">${T(`{0} 図鑑`, ic('book'))}</h2>
     ${tabNavHTML(TABS, tab, (t) => `<small>${count(t)}/${total(t)}</small>`)}
     <div class="zukan-grid fit-scroll ${cur.id === 'card' ? 'cards' : ''} ${cur.id === 'fav' ? 'favs' : ''}">${cur.id === 'fav' && !cur.items.length
         ? T('<div class="fav-empty">まだ お気に入りが ないよ。<br>消しゴムを選ぶ画面の ☆ か、図鑑で 消しゴムを タップして「☆ お気に入りに する」を 押してね</div>')
         : cur.items.map(cell).join('')}</div>
     <p class="note">${note}</p>
     <div class="row">
       <button class="btn ghost" data-act="back">${T(`戻る`)}</button>
       ${cur.id === 'gacha' || cur.id === 'special' || cur.id === 'kyushoku' || cur.id === 'mukashi' || cur.id === 'sekai' ? `<button class="btn primary" data-act="gacha">${T(`{0} ガチャへ`, ic('gacha'))}</button>` : ''}
     </div>`,
    'zukan-screen',
  );

  bindTabNav(el, TABS, tab, (id) => showZukan(id)); // タブ・◀ ▶・スワイプで ページを かえる
  if (cur.id !== 'card') {
    const cells = [...el.querySelectorAll('.zukan-cell')];
    whenFonts(() =>
      cells.forEach((c) => {
        const def = findEraser(c.dataset.id);
        const cv = c.querySelector('canvas');
        if (c.classList.contains('own')) drawEraserPreview(cv, collection.mine(def), -0.18, { kira: collection.isKira(def.id) });
        else drawSilhouette(cv, def);
      }),
    );
    cells.forEach((c) => {
      // お気に入りのページでは、はずしたら 出しなおす
      if (c.classList.contains('own')) c.onclick = () => eraserDetail(el, findEraser(c.dataset.id), cur.id === 'fav' ? () => showZukan('fav') : null);
    });
  } else {
    el.querySelectorAll('button.zukan-card').forEach((b) => {
      b.onclick = () => {
        const def = CARDS.find((c) => c.id === b.dataset.id);
        openModal(el, `<div class="modal">${cardHTML(def, 'big')}<button class="btn" data-act="close">${T(`閉じる`)}</button></div>`);
      };
    });
  }
  el.querySelector('[data-act=back]').onclick = showTitle;
  el.querySelector('[data-act=gacha]')?.addEventListener('click', () =>
    showGacha(cur.id === 'sekai' ? 'asobi' : cur.id === 'mukashi' ? (isMukashiSeason() ? 'mukashi' : 'asobi') : 'normal'),
  );
}

// ---------- ガチャ ----------
const CAPSULE_COLORS = ['#ff6b6b', '#ffd166', '#4fc3f7', '#81c784', '#ba68c8', '#ff8a65'];
// カプセルが出てきたときの ひとこと（中身のレア度の ヒント）
const CAPSULE_HINT = {
  rare: `${T(`{0} 金色！ {1}`, ic('sparkle'), ic('sparkle'))}<br>`,
  superrare: `${T(`{0} 虹色！？ {1}`, ic('sparkle'), ic('sparkle'))}<br>`,
  ultra: `${T(`{0} ギャラクシー！？ {1}`, ic('sparkle'), ic('sparkle'))}<br>`,
  legend: `${T(`{0} ま、まさか…レジェンド！？ {1}`, ic('crown'), ic('crown'))}<br>`,
};

// ガチャの 種類ごとの 名前・色（スワイプで えらぶ）
const GACHA_INFO = {
  normal: { title: T(`{0} 特別ガチャ`, ic('gacha')), label: T('特別'), zukan: 'special', note: T(`文房具・特別な消しゴム・{0}給食シリーズが出るよ。ウルトラレア・レジェンドも…！？`, ic('bento')) },
  asobi: { title: T(`{0} あそびガチャ`, ic('world')), label: T('あそび'), zukan: 'sekai', note: T(`{0}世界の遊びシリーズが出るよ（{1}昔あそびシリーズも まれに）。いろいろな国の 遊びを 集めよう！`, ic('world'), ic('koma')) },
  mukashi: { title: T(`{0} 昔あそびガチャ`, ic('koma')), label: T('昔あそび'), zukan: 'mukashi', note: T(`{0} お正月だけの ガチャ！ お手玉・こま・けん玉…昔あそびシリーズだけが 出るよ`, ic('koma')) },
};
let lastGachaMode = null;

function showGacha(mode = lastGachaMode || (isMukashiSeason() ? 'mukashi' : 'normal'), slide = 0) {
  const modes = gachaModes();
  if (!modes.includes(mode)) mode = 'normal';
  lastGachaMode = mode;
  const info = GACHA_INFO[mode];
  const tickets = collection.tickets();
  // ガチャ限定（文房具・とくべつ消しゴム）をぜんぶ集めたら、ふつうの消しゴムのガチャになる
  const pool = collection.gachaPool(mode);
  const isEraserGacha = pool.kind === 'eraser';
  const isMukashiGacha = mode === 'mukashi';
  const mi = modes.indexOf(mode);
  const switcher = `<div class="gacha-switch">
       <button class="gacha-arrow" data-go="-1" ${mi > 0 ? '' : 'disabled'} aria-label="${T(`前の ガチャ`)}">◀</button>
       <div class="gacha-dots">${modes
         .map((m) => `<button class="gacha-dot ${m === mode ? 'on' : ''}" data-mode="${m}">${GACHA_INFO[m].title}${m === 'mukashi' ? `<small>${T(`{0}まで`, mukashiUntil())}</small>` : ''}</button>`)
         .join('')}</div>
       <button class="gacha-arrow" data-go="1" ${mi < modes.length - 1 ? '' : 'disabled'} aria-label="${T(`次の ガチャ`)}">▶</button>
     </div>`;
  const canPull = tickets > 0 && pool.items.length > 0;
  const TEN = GAME.collection.tenPull;
  const canPull10 = tickets >= TEN && pool.items.length > 0;
  const toNew = collection.pullsToNew(mode);
  const capsules = Array.from({ length: 16 }, (_, i) => {
    // 下からつみあがるように、少しずつずらして並べる
    const row = Math.floor(i / 4);
    // いちばん上の 段は ドームが せまいので つめて ならべる
    let x = row === 3 ? 17 + (i % 4) * 17 + ((i * 7) % 4) : 10 + (i % 4) * 20 + (row % 2) * 9 + ((i * 7) % 5);
    let y = 68 - row * 20 + ((i * 5) % 6);
    // ドームの 上は まるいので、ふちに かからないように 内側へ よせる（カプセルの まん中で 見る）
    const cx = x + 6.5 - 50;
    const cy = y + 7.5 - 50;
    if (cy < 0) {
      const d = Math.hypot(cx / 40, cy / 38);
      if (d > 1) {
        x = 50 + cx / d - 6.5;
        y = 50 + cy / d - 7.5;
      }
    }
    // まわすときに ガチャガチャ うごく向き・大きさ（1こずつ ちがう）
    const mix = `--mx:${((i * 37) % 21) - 10}px;--my:${-8 - ((i * 13) % 14)}px;--mr:${((i * 53) % 120) - 60}deg;--d:${((i * 7) % 10) * 0.03}s`;
    return `<span class="capsule" style="left:${x}%;top:${y}%;--c:${CAPSULE_COLORS[i % CAPSULE_COLORS.length]};${mix}"></span>`;
  }).join('');
  let msg = T('チケットが ないよ。CPUと 戦おう！');
  if (canPull) msg = T('ハンドルを タップして 回そう！');
  if (canPull && pool.kind === 'done') msg = T('全部 集めた！ すごい！ ダブると キラや きれはしに なるよ');

  const el = screen(
    `<h2 class="head">${isEraserGacha ? T(`{0} 消しゴムガチャ`, ic('gacha')) : info.title}</h2>
     ${switcher}
     <p class="note gacha-phase">${isEraserGacha ? T('ガチャ限定を 全部集めたから、まだ持っていない 普通の消しゴムも まざるよ') : info.note}</p>
     <p class="note">${T(`同じものが 出ることも あるよ。2回目は {0}キラ（光る色ちがい）、3回目からは きれはし（{1}こで チケット1枚）`, ic('sparkle'), GAME.collection.shardsPerTicket)}<br>
       ${T(`チケットは CPUに勝つと もらえることがあるよ（{0}戦ごとに 必ず1枚）。お金は いらないよ`, GAME.collection.pityMatches)}</p>
     <div class="gacha-machine mode-${mode} ${slide > 0 ? 'slide-l' : slide < 0 ? 'slide-r' : ''}">
       <div class="gacha-dome">${capsules || T('<span class="gacha-empty">空っぽ！</span>')}</div>
       <div class="gacha-body">
         <div class="gacha-label">${isEraserGacha ? T('消しゴム') : info.label}</div>
         <button class="gacha-handle" data-act="pull" ${canPull ? '' : 'disabled'} aria-label="${T(`回す`)}"><span></span></button>
         <div class="gacha-out"></div>
       </div>
     </div>
     <div class="gacha-info">
       <span>${T(`{0} チケット`, ic('ticket'))} <b>${tickets}</b>${T(`枚`)}</span>
       <span>${T(`集めた`)} <b>${pool.owned}</b> / ${pool.total}</span>
       <span>${T(`{0} きれはし`, ic('shard'))} <b>${collection.shards()}</b> / ${GAME.collection.shardsPerTicket}</span>
     </div>
     ${toNew != null ? `<p class="note gacha-pity">${toNew === 1 ? T(`{0} つぎは かならず 新しいのが出る！`, ic('sparkle')) : T(`あと {0}回で かならず 新しいのが出る`, toNew)}</p>` : ''}
     <p class="note gacha-msg">${msg}</p>
     <button class="ten-btn" data-act="pull10" ${canPull10 ? '' : 'disabled'}>
       <b>${T(`{0} 10連ガチャ`, ic('gacha'))}</b>
       <small>${canPull10 ? T(`{0}{1}枚で {2}回・レア以上 1こ かくてい！`, ic('ticket'), TEN, TEN) : T(`{0} チケット {1}枚で 引けるよ（あと {2}枚）`, ic('ticket'), TEN, TEN - tickets)}</small>
     </button>
     <div class="row">
       <button class="btn ghost" data-act="back">${T(`戻る`)}</button>
       <button class="btn" data-act="zukan">${T(`{0} 図鑑`, ic('book'))}</button>
     </div>`,
    'gacha-screen',
  );
  el.querySelector('[data-act=back]').onclick = showTitle;
  el.querySelector('[data-act=zukan]').onclick = () => showZukan(isEraserGacha ? 'eraser' : info.zukan);
  // ガチャを かえる：◀ ▶・名前を タップ・左右に スワイプ
  let busy = false; // 回している 間は かえない
  const go = (d) => {
    const next = modes[mi + d];
    if (!next || busy) return;
    sfx.tap();
    showGacha(next, d);
  };
  el.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => go(Number(b.dataset.go))));
  el.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => b.dataset.mode !== mode && go(modes.indexOf(b.dataset.mode) - mi)));
  {
    let sx = null;
    let sy = 0;
    el.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      sx = e.clientX;
      sy = e.clientY;
    });
    el.addEventListener('pointerup', (e) => {
      if (sx == null) return;
      const dx = e.clientX - sx;
      const dy = e.clientY - sy;
      sx = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3) go(dx < 0 ? 1 : -1);
    });
    el.addEventListener('pointercancel', () => (sx = null));
  }

  const handle = el.querySelector('[data-act=pull]');
  handle.onclick = () => {
    const res = collection.pullGacha(mode);
    if (!res) return;
    busy = true;
    const def = res.def;
    handle.disabled = true;
    el.querySelector('[data-act=back]').disabled = true;
    el.querySelector('[data-act=zukan]').disabled = true;
    const rarity = def.rarity || 'normal';
    // カプセルの色：レアは金色、スーパーレアは にじ色（中身のヒント）
    const normalColors = CAPSULE_COLORS.filter((c) => c !== '#ffd166');
    const color = normalColors[Math.floor(Math.random() * normalColors.length)];
    const msg = el.querySelector('.gacha-msg');
    const machine = el.querySelector('.gacha-machine');
    const dome = el.querySelector('.gacha-dome');

    // 1) ハンドルを ぐるっと2回まわす。中のカプセルが ガチャガチャ うごく
    handle.classList.add('spin');
    dome.classList.add('mixing');
    machine.classList.add('shaking');
    msg.textContent = T('ガチャ… ガチャ…');
    for (let k = 0; k < 8; k++) setTimeout(() => sfx.tap(), k * 200);
    setTimeout(() => sfx.whoosh(), 300);

    // 2) カプセルが ゴトンと 出てくる
    setTimeout(() => {
      dome.classList.remove('mixing');
      machine.classList.remove('shaking');
      const out = el.querySelector('.gacha-out');
      out.innerHTML = `<span class="capsule big drop r-${rarity}" style="--c:${color}"></span>`;
      sfx.hit(8);
      msg.textContent = T('ゴトン！');
      if (rarity !== 'normal') setTimeout(() => sfx.rare(), 250);
    }, 1700);

    // 3) カプセルが 画面のまん中へ ころがってくる → タップで あける
    setTimeout(() => {
      el.querySelector('.gacha-out').innerHTML = '';
      const stage = document.createElement('div');
      stage.className = `cap-stage r-${rarity}`;
      stage.innerHTML = `
        <div class="cap-rays"></div>
        <div class="cap-flash"></div>
        <button class="cap-big r-${rarity}" style="--c:${color}" aria-label="${T(`開ける`)}">
          <i class="cap-top"></i><i class="cap-bot"></i>
        </button>
        <p class="cap-msg">${T(`{0}タップして 開けよう！`, CAPSULE_HINT[rarity] || '')}</p>`;
      el.appendChild(stage);
      sfx.whoosh();
      const cap = stage.querySelector('.cap-big');
      let opened = false;
      const open = () => {
        if (opened) return;
        opened = true;
        stage.querySelector('.cap-msg').textContent = '';
        cap.classList.add('shake');
        sfx.hit(5);
        setTimeout(() => sfx.hit(6), 180);
        setTimeout(() => {
          cap.classList.remove('shake');
          cap.classList.add('open');
          stage.classList.add('open');
          sfx.flip();
          sfx.rare();
          setTimeout(() => {
            stage.remove();
            reveal(res);
          }, 700);
        }, 520);
      };
      cap.onclick = open;
      setTimeout(open, 4000); // さわらなくても開く
    }, 2500);
  };

  // ---- 🎰 10連ガチャ ----
  el.querySelector('[data-act=pull10]').onclick = () => {
    const results = collection.pullGacha10(mode);
    if (!results?.length) return;
    busy = true;
    handle.disabled = true;
    el.querySelectorAll('button').forEach((b) => (b.disabled = true));
    const msg = el.querySelector('.gacha-msg');
    const machine = el.querySelector('.gacha-machine');
    const dome = el.querySelector('.gacha-dome');
    // 1) ハンドルを まわす（1回より はやく・はげしく）
    handle.classList.add('spin');
    dome.classList.add('mixing');
    machine.classList.add('shaking');
    msg.textContent = T('ガチャガチャガチャ…！');
    for (let k = 0; k < 10; k++) setTimeout(() => sfx.tap(), k * 140);
    setTimeout(() => sfx.whoosh(), 300);
    // 2) カプセルが 10こ ならぶ
    setTimeout(() => showTen(results), 1500);
  };

  const RANK = { normal: 0, rare: 1, superrare: 2, ultra: 3, legend: 4 };
  function showTen(results) {
    const normalColors = CAPSULE_COLORS.filter((c) => c !== '#ffd166');
    const best = results.reduce((a, r) => Math.max(a, RANK[r.def.rarity || 'normal'] || 0), 0);
    const bestR = Object.keys(RANK).find((k) => RANK[k] === best);
    const stage = document.createElement('div');
    stage.className = `cap-stage ten-stage r-${bestR}`;
    stage.innerHTML = `
      <div class="cap-rays"></div>
      <div class="ten-title">${T(`{0} 10連ガチャ！`, ic('gacha'))}</div>
      <div class="ten-grid">
        ${results
          .map((r, i) => {
            const rr = r.def.rarity || 'normal';
            return `<div class="ten-cell" style="--i:${i}">
              <button class="cap-big cap-mini r-${rr}" style="--c:${normalColors[i % normalColors.length]}" aria-label="${T(`開ける`)}"><i class="cap-top"></i><i class="cap-bot"></i></button>
            </div>`;
          })
          .join('')}
      </div>
      <p class="cap-msg ten-msg">${T(`{0}タップで 全部 開ける！`, CAPSULE_HINT[bestR] || '')}</p>
      <div class="ten-sum"></div>
      <button class="btn primary ten-ok hidden" data-act="tenOk">OK</button>`;
    el.appendChild(stage);
    sfx.whoosh();
    if (best > 0) setTimeout(() => sfx.rare(), 400);
    // 開く：1こずつ 順番に。開いている とちゅうで タップしたら のこりを 一気に（とばす）
    let opening = false;
    let finished = false;
    const timers = [];
    const shown = new Set();
    const cells = [...stage.querySelectorAll('.ten-cell')];
    const showCard = (i) => {
      if (shown.has(i)) return;
      shown.add(i);
      const r = results[i];
      const def = r.def;
      const badge = { new: '<span class="ten-badge new">NEW!</span>', kira: `<span class="ten-badge kira">${T(`{0}キラ`, ic('sparkle'))}</span>`, shard: `<span class="ten-badge shard">${ic('shard')}</span>` }[r.kind];
      cells[i].innerHTML = `<button class="ten-card ${rarityClass(def)}" data-i="${i}">
          ${badge}
          <canvas></canvas>
          <span class="ten-name">${r.kind === 'kira' ? `${ic('sparkle')}` : ''}${def.name}</span>
        </button>`;
      whenFonts(() => drawEraserPreview(cells[i].querySelector('canvas'), def, -0.18, { kira: r.kind === 'kira' }));
    };
    const finish = () => {
      if (finished) return;
      finished = true;
      timers.forEach(clearTimeout);
      results.forEach((_, i) => showCard(i));
      const count = (k) => results.filter((r) => r.kind === k).length;
      const back = results.filter((r) => r.ticketBack).length;
      stage.querySelector('.ten-sum').innerHTML =
        `<span>NEW <b>${count('new')}</b></span><span>${T(`{0}キラ`, ic('sparkle'))} <b>${count('kira')}</b></span><span>${T(`{0}きれはし`, ic('shard'))} <b>${count('shard')}</b></span>` +
        (back ? `<span class="ten-back">${T(`{0} きれはしで チケット +{1}`, ic('ticket'), back)}</span>` : '');
      stage.querySelector('.ten-ok').classList.remove('hidden');
      stage.querySelector('.ten-msg').textContent = T('さわると くわしく 見られるよ');
      if (count('new')) sfx.rare();
    };
    const openAll = () => {
      if (opening) return;
      opening = true;
      stage.querySelector('.ten-msg').textContent = T('タップで とばせるよ');
      cells.forEach((cell, i) => {
        timers.push(
          setTimeout(() => {
            const rr = results[i].def.rarity || 'normal';
            cell.querySelector('.cap-mini')?.classList.add('open');
            sfx.flip();
            if (rr !== 'normal') timers.push(setTimeout(() => sfx.rare(), 120));
            timers.push(setTimeout(() => showCard(i), 280));
          }, i * 220),
        );
      });
      timers.push(setTimeout(finish, results.length * 220 + 500)); // 3) まとめ
    };
    stage.addEventListener('click', (e) => {
      if (!opening) {
        openAll();
        return;
      }
      if (!finished) {
        finish(); // とちゅうで タップ：のこりを 一気に（カードの くわしい 画面は 全部 開いてから）
        return;
      }
      const card = e.target.closest('.ten-card');
      if (card) {
        reveal(results[Number(card.dataset.i)], () => {}); // くわしく（とじたら 10連の 画面に もどる）
        return;
      }
      if (e.target.closest('[data-act=tenOk]')) {
        stage.remove();
        showGacha(mode);
        return;
      }
      openAll();
    });
    setTimeout(openAll, 3500); // さわらなくても 開く
  }

  function reveal({ def, kind, shards, ticketBack }, onClose = () => showGacha(mode)) {
    setTimeout(() => sfx.rare(), 300);
    const extra = { superrare: 1, ultra: 2, legend: 3 }[def.rarity] || 0; // レアなほど キラキラが ふえる
    for (let k = 0; k < extra; k++) setTimeout(() => sfx.rare(), 700 + k * 380);
    if (kind === 'kira') setTimeout(() => sfx.rare(), 500);
    const head = { new: '<div class="reveal-new">NEW!</div>', kira: `<div class="reveal-new kira">${T(`{0} キラに なった！ {1}`, ic('sparkle'), ic('sparkle'))}</div>`, shard: `<div class="reveal-new shard">${T(`{0} きれはし ゲット！`, ic('shard'))}</div>` }[kind];
    const note = {
      new: T('対戦で 使えるようになったよ！'),
      kira: T('2回目だから キラ（光る色ちがい）に なったよ！ 強さは 同じ。キラは 対戦でも 光るよ'),
      shard: ticketBack
        ? T(`{0} きれはしが {1}こ たまって、チケット1枚に なった！`, ic('ticket'), GAME.collection.shardsPerTicket)
        : T(`きれはし {0} / {1}（{2}こで チケット1枚）`, shards, GAME.collection.shardsPerTicket, GAME.collection.shardsPerTicket),
    }[kind];
    // その 回で 出た 見た目（10連で あとから キラに なっても、NEW の ときは ふつうに 見せる）
    const kiraLook = kind !== 'new' && collection.isKira(def.id);
    const ov = openModal(
      el,
      `<div class="modal detail reveal ${rarityClass(def)}">
         ${rarityTag(def)}
         ${head}
         <canvas class="detail-eraser"></canvas>
         <div class="detail-name">${kiraLook ? `${ic('sparkle')}` : ''}${def.name}</div>
         <div class="detail-desc">${def.desc}</div>
         ${kind === 'new' ? traitLine(def) : ''}
         ${kind === 'new' ? `<div class="stats">${statMeters(def.stats)}</div>` : ''}
         <p class="note">${note}</p>
         <button class="btn primary" data-act="close">${kind === 'shard' ? 'OK' : T('やったね！')}</button>
       </div>`,
    );
    ov.querySelector('.modal').classList.add('meters-in');
    ov.style.zIndex = '40'; // 10連の 画面より 前に
    const cv = ov.querySelector('canvas');
    whenFonts(() => drawEraserPreview(cv, def, -0.18, { kira: kiraLook }));
    // キラは キラキラが うごくように 少しのあいだ かきなおす
    if (kiraLook) {
      const t0 = performance.now();
      const loop = () => {
        if (!cv.isConnected || performance.now() - t0 > 20000) return;
        drawEraserPreview(cv, def, -0.18, { kira: true });
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    }
    ov.addEventListener('click', (e) => {
      if (e.target === ov || e.target.closest('[data-act=close]')) {
        ov.remove();
        onClose();
      }
    });
  }
}

// オンラインの画面（onlineScreens.js）に、ここの部品をわたす
const online = setupOnline({
  screen,
  whenFonts,
  showTitle,
  showModeSelect,
  showRaidMenu,
  showEraserSelect,
  confetti,
  // 相手が 来ない ときの CPU戦（CPUと 1対1 と 同じ 入口）
  startCpu: () => {
    setup.mode = 'cpu';
    showDeskSelect();
  },
  setBattle: (b) => {
    battle = b;
  },
});

// Android アプリ：画面の 下の「戻る」
setupAppBack({ isTitle: () => !!app.querySelector('.title-screen') });
// 落書き風の ふち（タイトル・遊び方の タイル）
setupDoodle(document.body); // 画面の 外に 出る まど（シェアなど）の ボタンも

maint = setupMaintenance({
  inBattle: () => !!app.querySelector('.screen.battle-screen'),
  onEnd: () => showTitle(),
});

// 招待リンク（?room=1234）から 来たら、その部屋に 入る 画面へ
{
  const params = new URLSearchParams(location.search);
  const code = params.get('room');
  if (code && new RegExp(`^\\d{${ONLINE.codeDigits}}$`).test(code)) {
    params.delete('room'); // 読みこみなおしても もう一度 入らないように
    const q = params.toString().replace(/=(&|$)/g, '$1');
    history.replaceState(null, '', `${location.pathname}${q ? `?${q}` : ''}`);
    setup.mode = 'online';
    online.joinInvite(code);
  } else showTitle();
}
