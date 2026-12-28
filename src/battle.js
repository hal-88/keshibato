// 対戦画面。ロジック(Game)・描画(CanvasRenderer)・操作(FlickInput)・CPU・効果音・演出をつなぐ。
//
// オンラインのとき（online を渡す）
//   ・自分の番：自分の端末で物理を計算し、動き（stream）を少しずつ送る。番が終わったら状態をまるごと送る
//   ・ほかの人の番：自分では計算せず、とどいた動きをそのまま見せる（だから全員の画面で同じ動き・同じ演出）
//   ・通信が切れた人の番は、残っている人のうち一番前の人が「脱落」にして先へ進める

import { Game } from './logic/Game.js';
import { CanvasRenderer } from './render/CanvasRenderer.js';
import { pace } from './render/gl/pace.js';
import { FlickInput } from './input/FlickInput.js';
import { planCpuShot, planCpuCard, chooseCpuPiece, cpuSteer, planCurlingShot, planCurlingTurn, cpuSteerTo } from './ai/cpu.js';
import { CURLING } from './config/curling.js';
import { GAME } from './config/game.js';
import { PHYSICS } from './config/physics.js';
import { ONLINE } from './config/online.js';
import { CARD_TYPES, drawChoiceCards } from './config/cards.js';
import { cardHTML, flipCardHTML } from './ui/cardView.js';
import { ic } from './ui/icons.js';
import { sfx, isMuted, setMuted } from './audio/sfx.js';
import { collection } from './progress/collection.js';
import { packView, unpackView, packEvent, unpackEvent } from './online/viewCodec.js';
import { createReplayRecorder } from './replay/replay.js';
import { drawEraserPic } from './render/eraserPic.js';
import { eraserExtent } from './logic/geometry.js';
import { T } from './i18n.js';
import { openHowTo, pullPicsHTML } from './ui/howTo.js';

// 名前を HTML に入れるときは、記号をそのまま文字として出す
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const PLACE_HINT = {
  pencil: T('鉛筆を置くところを触って、そのままぐるっと向きを決めよう'),
  circle: T('つるつるにしたいところを タップ！'),
  eraser: T('ワープしたいところを タップ！'),
};

// オンラインで、ほかの人の画面にも送る「できごと」（音や演出のため）
const STREAM_EVENTS = new Set([
  'flick', 'hit', 'fall', 'hold', 'card', 'split', 'pieceFall', 'trait', 'cardFx',
  'again', 'resume', 'skipped', 'shrinkWarn', 'shrink', 'newCard', 'nextCard', 'stageFx',
  'wear', 'bossAct', 'raidRest',
]);

/**
 * @param online オンラインのとき { session, myIndex, order, seq, state, cpuOwner, spectator }
 *               cpuOwner … この端末が CPU の番も 計算して 送る（トーナメントの 人と CPU の試合）
 *               spectator … 観戦（myIndex は -1。見ているだけ）
 *               gid, members … レイドだけ（試合の 番号・はじめの 参加者の 一覧）
 * @param curling カーリング（まとに 近い ところで 止める。desk は config/curling.js の 机）
 * @param raid   レイド（みんなで ボスを たおす）。players の いちばん 最後が ボス（config/raid.js の withBoss）
 */
export function createBattle(root, { desk, players, onEnd, onQuit, label = '', hideCpuCards = false, online = null, firstTurn = 0, raid = false, curling = false }) {
  root.innerHTML = `
    <div class="hud">
      <div class="turn-badge" data-el="turn"></div>
      <div class="hud-mid">
        <span class="turn-count" data-el="count"></span>
        <span class="sd-badge" data-el="sd">${T(`サドンデス`)}</span>
      </div>
      <div class="hud-right">
        <button class="btn small ghost hud-help" data-el="help" aria-label="${T(`遊び方`)}">?</button>
        <button class="btn small ghost" data-el="sound" aria-label="${T(`音`)}"></button>
        <button class="btn small ghost" data-el="quit">${T(`やめる`)}</button>
      </div>
    </div>
    ${raid ? '<div class="raid-bar" data-el="raidBar"></div>' : ''}
    <div class="stage">
      <canvas class="board"></canvas>
      <div class="eraser-bar" data-el="ebar"></div>
      <div class="ebar-info" data-el="ebarInfo"></div>
      <div class="toast" data-el="toast"></div>
      <div class="hint" data-el="hint"></div>
      <button class="card-btn" data-el="cardBtn"></button>
      ${online ? `<button class="stamp-btn" data-el="stampBtn" aria-label="${T(`スタンプ`)}">${ic('chat')}</button><div class="stamp-palette" data-el="stamps"></div>` : ''}
      <div class="banner" data-el="banner">
        <span data-el="bannerText"></span>
        <button class="btn small ghost" data-el="bannerCancel">${T(`やめる`)}</button>
      </div>
      <div class="overlay" data-el="overlay"></div>
    </div>`;
  const $ = (name) => root.querySelector(`[data-el="${name}"]`);
  const canvas = root.querySelector('canvas.board');
  const stageEl = root.querySelector('.stage');

  const game = new Game({ desk, players, firstTurn, raid, curling });
  if (online?.state) game.importState(online.state);
  const renderer = new CanvasRenderer(canvas);
  // 名場面リプレイ：画面の様子と 演出を 記録しておく（落ちた場面を あとで 動画に できる）
  const replay = createReplayRecorder();
  {
    const addFx = renderer.addEffect.bind(renderer);
    renderer.addEffect = (fx) => {
      replay.effect(performance.now(), 'fx', fx);
      addFx(fx);
    };
    const shake = renderer.shake.bind(renderer);
    renderer.shake = (ms, power) => {
      replay.effect(performance.now(), 'shake', [ms, power]);
      shake(ms, power);
    };
  }
  const input = new FlickInput(canvas, renderer, game);
  if (import.meta.env.DEV) Object.assign(window, { __game: game, __renderer: renderer }); // 開発中の確認用

  let destroyed = false;
  let raf = 0;
  let cpuAim = null;
  let cpuSteerTarget = -1;
  let cpuCurlAim = null; // カーリングの CPU が ねらった 場所（カーブの カードで 寄せる）
  let curlDealPending = false; // カーリング：次の エンドの カードを 見せてから 番を はじめる
  let slow = null; // スロー演出 { start, idx }
  let hitStopUntil = 0; // ヒットストップ：強く ぶつかった しゅんかん、この 時間まで 物理を 止める
  let prevSnap = null; // 物理の 1コマ前の 位置（コマの 間を なめらかに かく ため）
  let overlayOpen = false;
  let overShown = false;
  let hideWaiting = false; // カーリング：だれが 先か 決まるまで、弾く 場所の 消しゴムを かくす
  const flickedOnce = new Set(); // 一度でも弾いた人（はじめての人にだけ説明を出す）
  const timers = new Set();
  const later = (ms, fn) => {
    const id = setTimeout(() => {
      timers.delete(id);
      if (!destroyed) fn();
    }, ms);
    timers.add(id);
  };
  // 番が 変わったり、ほかの 端末に 引きついだり したら 動かさない 予約
  let turnToken = 0;
  const laterTurn = (ms, fn) => {
    const k = turnToken;
    later(ms, () => {
      if (k === turnToken) fn();
    });
  };

  // ---- オンラインの準備 ----
  // オンラインの レイド：ボスの番や、いない 人の 番も だれかの 端末が 計算する。
  // drive … この番を 動かす 係。by＝係の 番号・try＝引きついだ 回数・mine＝自分が 係・auto＝人の 代わりに CPU が 弾く・
  //         seen＝いま 見せている 動きを 送った 係（2台が 同時に 動かした とき、強い ほうだけ 見せる）
  const raidOnline = !!online && raid;
  let drive = { by: -1, try: 0, mine: false, auto: false, seen: null };
  const isMyTurn = () =>
    raidOnline ? drive.mine :
    !online || game.turnIndex === online.myIndex || (!!online.cpuOwner && game.players[game.turnIndex]?.type === 'cpu');
  const spectator = !!online?.spectator;
  // この画面を見ている人（オンラインは自分。ひとが1人だけなら その人。みんなで1台なら -1）
  const humans = players.map((p, i) => (p.type === 'human' ? i : -1)).filter((i) => i >= 0);
  const viewerIndex = online ? online.myIndex : humans.length === 1 ? humans[0] : -1;
  let remoteView = null; // ほかの人の番に、とどいた動きで作る「見た目の状態」（いま 見せている コマ）
  // とどいた コマを ためておき、少し おくれた 時間で コマと コマの 間を つないで 見せる（2026-12-05）
  let frameBuf = []; // まだ 見せていない コマ { at（送った人の 時計）, view, ev }
  let remoteAt = 0; // いま 見せている コマの 時間
  let clockOff = null; // 自分の 時計 − 送った人の 時計（いちばん 早く とどいた ときの 値）
  let pendingState = null; // コマを 見せ終わってから 入れる「番が 終わった 状態」
  let playT = null; // 見せている 時間（送った人の 時計で）
  let playReal = 0;
  let raidSeen = null; // レイド：とどいた 動きから わかった ボスの 体力・次の技（番の 終わりの 状態が 来るまで 重ねて 見せる）
  // 画面に出す状態（ほかの人の番は、とどいた動き）
  const currentState = () => (online && !isMyTurn() && remoteView ? remoteView : game.getState());
  const posOf = (i) => currentState().erasers[i];

  // ゲームのできごと：音や演出を出す。オンラインで自分が動かしているときは、みんなにも送る
  const remoteHandlers = {};
  const evQueue = [];
  function on(name, fn) {
    game.on(name, (data) => {
      fn(data);
      if (online && STREAM_EVENTS.has(name)) evQueue.push(packEvent(name, data));
    });
    (remoteHandlers[name] ||= []).push(fn);
  }
  /** ゲームの 外の できごとを、自分と みんなの 画面に 出す */
  function announce(name, data) {
    remoteHandlers[name].forEach((fn) => fn(data));
    evQueue.push(packEvent(name, data));
  }

  // ---- 画面サイズ ----
  const ro = new ResizeObserver(() => renderer.resize(desk));
  ro.observe(canvas);
  renderer.resize(desk);

  // ---- 表示 ----
  function updateHud(text) {
    const p = game.players[game.turnIndex];
    $('turn').textContent = text || T(`{0}の番`, p.name);
    $('turn').style.background = p.color;
    $('count').innerHTML = game.curling
      ? `<span class="end-frac">${T('エンド {0}', `<b>${game.curling.end + 1}</b><i>/${CURLING.ends}</i>`)}</span>` // エンド 1/2
      : game.raid ? T('{0}周目', game.raid.lap) : T(`{0}ターン {1}`, label ? label + ' ' : '', game.turnCount); // label は アイコン入りの HTML
    $('sd').classList.toggle('show', !game.curling && game.turnCount >= (game.raid ? game.raid.suddenDeath : GAME.suddenDeath).startTurn);
    updateEbar();
    updateRaidBar();
  }

  // レイド：ボスの 体力と、次の 技の 予告（上の 帯の すぐ 下）
  function updateRaidBar() {
    if (!game.raid) return;
    const v = { ...game.raid.view(), ...raidSeen };
    const boss = game.raid.def;
    const M = boss.moves[v.next];
    const bar = $('raidBar');
    if (!bar.firstChild) {
      bar.innerHTML = `
        <span class="rb-name">${ic('crown')}<b>${esc(boss.eraser.name)}</b></span>
        <span class="rb-hp"><i></i><em></em></span>
        <span class="rb-next"></span>
        <span class="rb-lives"></span>`;
    }
    const hp = Math.ceil(v.hp);
    bar.querySelector('.rb-hp i').style.width = `${(v.hp / v.max) * 100}%`;
    bar.querySelector('.rb-hp em').textContent = hp > 0 ? `${hp} / ${v.max}` : T('今だ！ 机から 落とせ！');
    bar.classList.toggle('broken', hp <= 0);
    const next = bar.querySelector('.rb-next');
    next.innerHTML = M ? `${ic('warn')}<b>${T('次は {0}', M.name)}</b><small>${M.warn}</small>` : '';
    next.classList.toggle('hidden', !M);
    // ひとりの ときは、落ちても もどれる 回数
    const lives = bar.querySelector('.rb-lives');
    const solo = game.raid.humans === 1;
    lives.classList.toggle('hidden', !solo);
    if (solo) lives.innerHTML = `${ic('heart')}${T('あと{0}回 もどれる', v.retries)}`;
  }

  // レイド：ボスの 番。技の 名前を 見せてから 動く
  function runBoss() {
    setHint('');
    const boss = game.raid.def;
    const M = boss.moves[game.raid.next?.type];
    laterTurn(350, () => {
      sfx.warn();
      openOverlay(`
        <div class="announce raid-act">
          <div class="announce-title">${ic('crown')}${M ? M.name : esc(boss.eraser.name)}</div>
        </div>`);
    });
    laterTurn(1350, () => {
      closeOverlay();
      // オンラインでは 技の 名前は みんなの 画面に 出して、動かすのは 係の 端末だけ
      if (isMyTurn() && game.phase === 'aim' && game.raid.isBoss(game.turnIndex)) game.bossAct();
    });
  }

  // 上の 帯：みんなの 消しゴムと 能力（タップで くわしく）
  const curlScore = []; // カーリング：前に 出した 点（変わったら 数字を はねさせる）
  const curlBumpAt = [];
  function updateEbar() {
    const cv = game.curling?.view(); // カーリング：のこりの 数（丸）と、今の 点（合計 ＋ この エンドで 今 まとに 入って いる 点）
    $('ebar').classList.toggle('curl', !!cv);
    $('ebar').classList.toggle('many', !!cv && game.players.length >= 4); // 4人：せまい 画面では 絵を はぶく
    $('ebar').innerHTML = game.players
      .map((p, i) => {
        if (game.raid?.isBoss(i)) return ''; // ボスは 体力の 帯に 出る
        const e = game.erasers[i];
        const def = e?.def || p.eraser;
        const t = def.trait;
        if (cv) {
          const score = cv.totals[i] + cv.now[i]; // 今 エンドが 終わったら 何点に なるか
          if (curlScore[i] != null && curlScore[i] !== score) curlBumpAt[i] = performance.now();
          curlScore[i] = score;
          const since = performance.now() - (curlBumpAt[i] ?? -1e9); // かき直しても、はねる 動きは 続きから
          const dots = Array.from({ length: cv.per }, (_, k) => `<i class="${k < cv.left[i] ? 'on' : ''}"></i>`).join('');
          // この エンドの カード（もう 使ったら うすく）
          const cd = p.card ? `<span class="cs-card ${p.card.used ? 'used' : ''}" style="--type:${CARD_TYPES[p.card.def.type].color}">${ic(p.card.def.icon)}</span>` : '';
          return `<button class="ebar-chip curl ${i === game.turnIndex && !hideWaiting ? 'now' : ''}" data-i="${i}" style="--c:${p.color}">
            <canvas class="ebar-pic" width="76" height="56"></canvas>
            <span class="cs-who"><b>${esc(p.name)}</b><span class="cs-left"><span class="cs-dots">${dots}</span><em>${T('のこり {0}こ', cv.left[i])}</em>${cd}</span></span>
            <strong class="cs-score ${since < 500 ? 'bump' : ''}" style="--d:-${Math.max(0, Math.round(since))}ms">${T('{0}点', `<b>${score}</b>`)}</strong>
          </button>`;
        }
        return `<button class="ebar-chip ${i === game.turnIndex ? 'now' : ''} ${e && !e.alive ? 'out' : ''}" data-i="${i}" style="--c:${p.color}">
            <canvas class="ebar-pic" width="76" height="56"></canvas>
            <b>${esc(p.name)}</b><span>${esc(def.name)}</span><small>${game.raid && e && !e.alive ? (game.raid.noRevive ? T('脱落') : T('お休み中')) : t ? `${ic('sparkle')}${esc(t.name)}` : T('とくせい なし')}</small>
          </button>`;
      })
      .join('');
    // 小さな 消しゴムの 絵
    $('ebar').querySelectorAll('.ebar-chip').forEach((chip) => {
      const i = Number(chip.dataset.i);
      const def = game.erasers[i]?.def || game.players[i].eraser;
      const cv = chip.querySelector('canvas');
      const ctx = cv.getContext('2d');
      const k = Math.min(1.4, 24 / (eraserExtent(def) || 20));
      ctx.clearRect(0, 0, cv.width, cv.height);
      drawEraserPic(ctx, def, cv.width / 2, cv.height / 2, -0.15, { scale: k, shadow: false });
    });
  }
  $('ebar').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-i]');
    if (!b) return;
    const i = Number(b.dataset.i);
    const def = game.erasers[i]?.def || game.players[i].eraser;
    const t = def.trait;
    // くわしい 説明は 帯の 下に 小さく（数秒で 消える。もう一度 タップでも 消える）
    const box = $('ebarInfo');
    if (box.classList.contains('show') && box.dataset.i === String(i)) {
      box.classList.remove('show');
      return;
    }
    box.dataset.i = String(i);
    box.style.top = `${$('ebar').offsetTop + $('ebar').offsetHeight + 4}px`; // 帯の すぐ下
    box.style.setProperty('--c', game.players[i].color);
    const pc = game.players[i].card; // カーリング：この エンドの カード
    const cardLine = game.curling && pc ? `<br>${ic(pc.def.icon)}<b>${esc(pc.def.name)}</b>${pc.used ? T('（もう 使った）') : ''}　${esc(pc.def.desc)}` : '';
    box.innerHTML = game.curling ? `<b>${esc(def.name)}</b>　${T('カーリングでは とくせいは お休み')}${cardLine}` : `<b>${esc(def.name)}</b>${t ? `　${ic('sparkle')}${esc(t.name)}<br>${esc(t.desc)}` : T('　とくせい なし')}`;
    box.classList.add('show');
    clearTimeout(box._t);
    box._t = setTimeout(() => box.classList.remove('show'), 5000);
  });

  function toast(text, color = '#fff', icon = '') {
    const el = $('toast');
    el.innerHTML = (icon ? ic(icon) + ' ' : '') + esc(text);
    el.style.color = color;
    el.classList.remove('show');
    void el.offsetWidth; // アニメーションをやり直すため
    el.classList.add('show');
  }

  function setHint(text, kind = '', icon = '') {
    $('hint').innerHTML = text ? (icon ? ic(icon) + ' ' : '') + esc(text) : '';
    $('hint').classList.toggle('show', !!text);
    $('hint').classList.toggle('pull', kind === 'pull');
  }

  function updateSoundBtn() {
    $('sound').innerHTML = ic(isMuted() ? 'soundOff' : 'soundOn');
  }
  updateSoundBtn();
  $('sound').addEventListener('click', () => {
    setMuted(!isMuted());
    updateSoundBtn();
  });

  function openOverlay(html) {
    overlayOpen = true;
    $('overlay').innerHTML = html;
    $('overlay').classList.add('show');
    return $('overlay');
  }
  function closeOverlay() {
    overlayOpen = false;
    $('overlay').classList.remove('show', 'side');
    $('overlay').innerHTML = '';
  }

  // CPU（ないしょのとき）とオンラインの相手のカードは、使うまで見せない
  const isSecret = (p) => (hideCpuCards && p.type === 'cpu') || p.type === 'remote';

  // ---- ターンの始まり ----
  function onTurnStart({ again = false } = {}) {
    const p = game.players[game.turnIndex];
    if (game.raid?.isBoss(game.turnIndex)) {
      runBoss();
      return;
    }
    if (raidOnline && isMyTurn() && drive.auto) {
      // いない 人・弾かない 人の 代わり（カードは 使わない。もどってきた ときに 使えるように）
      if (!again) announce('takeover', { playerIndex: game.turnIndex });
      setHint('');
      runCpu(game.turnIndex, p, false);
      return;
    }
    if (p.type === 'cpu') {
      // カードが使えるかどうかは Game が判断する（じしんのあとも、おかわりの残りが使える）
      runCpu(game.turnIndex, p, true);
      return;
    }
    if (p.type === 'remote') {
      // オンラインの相手の番：見ているだけ
      if (!again) toast(T(`{0}の番！`, p.name), '#fff');
      setHint(spectator ? T('観戦中（スタンプで 応援できるよ）') : '', '', 'eye');
      return;
    }
    if (!again) toast(online ? T('あなたの番！') : T(`{0}の番！`, p.name), '#fff');
    if (game.isReversed(game.turnIndex)) {
      setHint(T('逆さま！ 引っぱる向きが 反対になるよ（矢印のほうに飛ぶ）'), '', 'reverse');
    } else if (game.turn.powerMul >= 2) {
      setHint(T('パワーが たまった！ 2倍の強さで 弾けるよ'), '', 'tameuchi');
    } else if (game.isConfused(game.turnIndex)) {
      setHint(T('混乱中！ 5回に1回くらい、反対に 弱く 飛んじゃうよ'), '', 'berry');
    } else if (game.spinStopped(game.turnIndex)) {
      setHint(T('回転が 止まっている！ 横から 引いて 弾くと 回し直せるよ'), '', 'spinner');
    } else if (!game.curling && game.extrasOf(game.turnIndex).length) {
      setHint(T('2つに分かれているよ。弾くほうを 触ってね'));
    } else {
      setHint(flickedOnce.has(game.turnIndex) ? '' : T('ひっぱれ！'), 'pull'); // 試合の 最初の 自分の番だけ、この1語（説明は 初回ガイドで）
    }
  }

  // ---- カード（人） ----
  function refreshCardBtn() {
    const i = game.turnIndex;
    const p = game.players[i];
    const show =
      p.type === 'human' && !input.locked && game.canUseCard(i) && !input.placement && !input.targeting &&
      !overlayOpen && !input.drag;
    const btn = $('cardBtn');
    const key = show ? `${i}:${p.card.def.id}` : '';
    if (show && btn.dataset.pi !== key) {
      const def = p.card.def;
      btn.dataset.pi = key;
      btn.style.setProperty('--type', CARD_TYPES[def.type].color);
      btn.innerHTML = `<span class="card-btn-icon">${ic(def.icon)}</span>
        <span class="card-btn-text"><small>${T(`カードを使う`)}</small>${def.name}</span>`;
    }
    if (!show) btn.dataset.pi = '';
    btn.classList.toggle('show', show);
  }


  $('cardBtn').addEventListener('click', () => {
    const i = game.turnIndex;
    if (!game.canUseCard(i)) return;
    const def = game.players[i].card.def;
    sfx.tap();
    const ov = openOverlay(`
      <div class="modal">
        ${cardHTML(def, 'big')}
        <div class="row">
          <button class="btn ghost" data-act="cancel">${T(`やめる`)}</button>
          <button class="btn primary" data-act="use">${T(`使う！`)}</button>
        </div>
      </div>`);
    ov.querySelector('[data-act=cancel]').onclick = closeOverlay;
    ov.querySelector('[data-act=use]').onclick = () => {
      closeOverlay();
      beginUse(i, def);
    };
  });

  // カードを使う（場所や 相手を えらぶものは、えらんでから）
  function beginUse(i, def) {
    const opps = game.opponentsOf(i, def.id); // クロケシのガードは えらべない
    if (def.place === 'seat') startSeating(i, def);
    else if (def.place) startPlacement(i, def);
    else if (def.target && opps.length > 1) startTargeting(i, def, opps);
    else if (def.id === 'roulette') startChoice(i);
    else {
      const r = game.useCard(i, {});
      if (!r.ok) toast(r.reason, '#ffd54f'); // たとえば「相手はガードしているよ」
    }
  }

  // チョイス（id は roulette）：2枚が めくれて、タップした ほうを 持つ
  let justChose = false; // 自分で えらんだ ときは、もう一度 カードを 見せない
  function startChoice(i) {
    const p = game.players[i];
    const two = drawChoiceCards(game.players.length);
    const fresh = two.map((c) => !collection.hasSeenCard(c.id));
    collection.markCardsSeen(two.map((c) => c.id));
    let chosen = false;
    const ov = openOverlay(`
      <div class="announce choice">
        <div class="announce-title" style="color:${p.color}">${T(`{0} チョイス！ どっちに する？`, ic('choice'))}</div>
        <div class="deal n2">${two.map((c, k) => flipCardHTML(c, 'pickable', { isNew: fresh[k] })).join('')}</div>
        <div class="announce-note">${T('好きなほうを タップしてね')}</div>
      </div>`);
    const flips = [...ov.querySelectorAll('.flip')];
    flips.forEach((f, k) => {
      later(300 + k * 350, () => {
        f.classList.add('open');
        sfx.flip();
        if (two[k].rarity !== 'normal') later(350, () => sfx.rare());
      });
      f.onclick = () => {
        if (chosen || !f.classList.contains('open')) return;
        chosen = true;
        sfx.tap();
        f.classList.add('chosen');
        flips.forEach((g) => g !== f && g.classList.add('not-chosen'));
        later(550, () => {
          closeOverlay();
          justChose = true;
          const r = game.useCard(i, { pick: two[k].id });
          justChose = false;
          if (!r.ok) toast(r.reason, '#ffd54f');
          else setHint(T(`{0}も 使えるよ！ カードを押してね`, two[k].name), '', two[k].icon);
        });
      };
    });
  }

  // 相手が2人以上いるとき：だれに使うか、消しゴムをタップしてえらぶ
  function startTargeting(i, def, candidates) {
    input.setTargeting({
      candidates,
      onPick: (target) => {
        endPlacement();
        game.useCard(i, { target });
      },
    });
    $('bannerText').textContent = T(`{0}：だれに 使う？ 相手の消しゴムを タップ！`, def.name);
    $('banner').classList.add('show');
    setHint('');
  }

  function startPlacement(i, def) {
    input.setPlacement({
      kind: def.place,
      def,
      playerIndex: i,
      onPlace: (params) => {
        const r = game.useCard(i, params);
        if (r.ok) endPlacement();
        else toast(r.reason, '#ffd54f');
      },
      onInvalid: (reason) => toast(reason || T('そこには置けないよ'), '#ffd54f'),
    });
    $('bannerText').textContent = def.placeHint || PLACE_HINT[def.place];
    $('banner').classList.add('show');
    setHint('');
  }
  // せきがえ：ぜんぶの消しゴムを、1こずつ タップで ならべなおす
  function startSeating(i, def) {
    const order = game.seatOrder(i);
    const chosen = [];
    const next = () => {
      const k = chosen.length;
      if (k >= order.length) {
        endPlacement();
        const r = game.useCard(i, { seats: chosen });
        if (!r.ok) toast(r.reason, '#ffd54f');
        return;
      }
      const piece = game.pieceByPid(order[k]);
      const owner = game.players[piece.playerIndex];
      input.setPlacement({
        kind: 'seat',
        def,
        pid: order[k],
        chosen,
        playerIndex: i,
        onPlace: ({ x, y }) => {
          chosen.push({ pid: order[k], x, y });
          sfx.tap();
          next();
        },
        onInvalid: (reason) => toast(reason || T('そこには置けないよ'), '#ffd54f'),
      });
      const who = piece.playerIndex === i ? T('自分') : owner.name;
      $('bannerText').textContent = T(`席替え（{0}/{1}）：{2}の {3}を 置くところを タップ！`, k + 1, order.length, who, piece.def.name);
      $('banner').classList.add('show');
      setHint('');
    };
    next();
  }

  function endPlacement() {
    input.setPlacement(null);
    input.setTargeting(null);
    $('banner').classList.remove('show');
  }
  $('bannerCancel').addEventListener('click', endPlacement);

  // ---- CPU ----
  function runCpu(idx, p, allowCard) {
    const cfg = GAME.cpu[p.level || 'normal'];
    laterTurn(cfg.thinkMs, () => {
      if (game.curling) {
        // カーリング：どう 弾くかを 先に 決めて、その 手に 合う ときだけ カードを 使う（1エンドに 1回だけ なので）
        if (game.phase !== 'aim' || game.turnIndex !== idx) return;
        const plan = allowCard ? planCurlingTurn(game, idx, p.level) : { card: false, shot: planCurlingShot(game, idx, p.level) };
        if (!plan.card) return cpuShoot(idx, cfg, plan.shot);
        announceCard(idx, () => {
          game.useCard(idx, {});
          if (game.phase !== 'aim' || game.turnIndex !== idx) return;
          laterTurn(500, () => cpuShoot(idx, cfg, plan.shot));
        });
        return;
      }
      if (allowCard) {
        const params = planCpuCard(game, idx, cfg);
        if (params) {
          announceCard(idx, () => {
            game.useCard(idx, params);
            // じしん・せんぷうき・ぐるぐるは止まってから（resume で続き）
            if (game.phase !== 'aim' || game.turnIndex !== idx) return;
            // おかわりで新しいカードが来たら、もう一度考える（新しいカードを見せてから）
            if (game.canUseCard(idx)) laterTurn(params && game.players[idx].cardQueue?.length ? 2500 : 1200, () => runCpu(idx, p, true));
            else laterTurn(500, () => cpuShoot(idx, cfg));
          });
          return;
        }
      }
      cpuShoot(idx, cfg);
    });
  }

  function cpuShoot(idx, cfg, given = null) {
    if (game.phase !== 'aim' || game.turnIndex !== idx) return;
    if (!game.curling) chooseCpuPiece(game, idx); // パカッターが分かれていたら、弾くほうをえらぶ
    const plan = given || (game.curling ? planCurlingShot(game, idx, game.players[idx].level) : planCpuShot(game, idx, cfg));
    cpuSteerTarget = plan.target ?? -1;
    cpuCurlAim = game.curling ? plan : null;
    const start = performance.now();
    const token = turnToken;
    cpuAim = { playerIndex: idx, dirX: plan.dirX, dirY: plan.dirY, strength: 0, spin: plan.spin || 0 };
    const tick = () => {
      if (destroyed || token !== turnToken) return;
      const t = Math.min(1, (performance.now() - start) / cfg.aimShowMs);
      cpuAim.strength = plan.strength * (1 - (1 - t) * (1 - t));
      cpuAim.power = game.aimPower(idx, cpuAim.strength, plan.spin || 0);
      if (t < 1) {
        requestAnimationFrame(tick);
      } else {
        laterTurn(150, () => {
          cpuAim = null;
          game.flick(idx, plan.dirX, plan.dirY, plan.strength, plan.spin || 0);
        });
      }
    };
    requestAnimationFrame(tick);
  }

  // CPU がカードを使うとき、めくれるカードで見せる
  function announceCard(idx, done) {
    const p = game.players[idx];
    const ov = openOverlay(`
      <div class="announce">
        <div class="announce-title" style="color:${p.color}">${T(`{0}が カードを使った！`, esc(p.name))}</div>
        ${flipCardHTML(p.card.def)}
      </div>`);
    later(250, () => {
      ov.querySelector('.flip')?.classList.add('open');
      sfx.flip();
    });
    later(1700, () => {
      closeOverlay();
      done();
    });
  }

  // ---- ゲームからの知らせ ----
  on('flick', ({ playerIndex, strength, backfire }) => {
    sfx.flick(strength);
    // 弾いた しゅんかん：自分の 消しゴムが ぷにっと なる（強く 弾くほど 大きく）
    const me = posOf(playerIndex);
    if (me) renderer.addEffect({ type: 'pop', x: me.x, y: me.y, amp: GAME.feel.flickPop * Math.min(1, strength), dur: GAME.feel.popMs, reach: 0 });
    if (backfire) {
      sfx.boing();
      toast(T('あっ！ 反対に 飛んじゃった！'), '#ff6f91', 'berry');
    }
    if (game.players[playerIndex].type === 'human') {
      flickedOnce.add(playerIndex);
      setHint(
        game.turn.curve?.brush
            ? T('動いている間に 画面を さわると ブラシで のびるよ！')
            : game.turn.curve
              ? T('画面をなぞると 曲がるよ！')
              : '',
      );
    }
  });

  on('hit', ({ x, y, power, pencil, just }) => {
    sfx.hit(power, pencil);
    renderer.addEffect({ type: 'burst', x, y, power, dur: 300 });
    // 手ごたえ：当たりの 強さに 合わせて、ゆれる・ぷにっと ふくらむ・一瞬 止まる（数値は GAME.feel）
    const F = GAME.feel;
    if (power >= F.from) {
      const k = Math.min(1, (power - F.from) / (F.full - F.from)) * (pencil ? F.pencilScale : 1); // 0＝弱い 〜 1＝全力
      const mix = ([a, b]) => a + (b - a) * k;
      renderer.shake(mix(F.shakeMs), mix(F.shake));
      renderer.addEffect({ type: 'pop', x, y, amp: mix(F.pop), dur: F.popMs });
      const t = performance.now();
      if (k >= F.stopFrom && t > hitStopUntil + F.stopGapMs) {
        hitStopUntil = t + mix(F.stopMs) + (just ? F.justStopMs : 0);
        if (k > 0.8) renderer.addEffect({ type: 'ring', x, y, color: '#ffffff', dur: 260, r: 10, grow: 30 + 30 * k }); // 全力に 近い 当たり：白い 輪
      }
    }
    // 当たり方：まん中を 強く ついた ときだけ 小さく 出す
    // （回転で 当てた ときの「回転！」は 2026-12-05 に やめた。ゆぐ「いらない かも」。回っている 様子は 回転の 線で 見える）
    if (just) {
      renderer.addEffect({ type: 'ring', x, y, color: '#ffd54f', dur: 380, r: 12, grow: 46 });
      renderer.addEffect({ type: 'text', x, y, text: T('ジャスト！'), color: '#ffd54f', stroke: true, size: 18, dur: 800 });
    }
  });

  // ---- レイド ----
  on('wear', ({ x, y, amount, broken }) => {
    sfx.crumble();
    renderer.addEffect({ type: 'text', x, y: y - 26, text: `-${Math.max(1, Math.round(amount))}`, color: '#ff5252', stroke: true, size: 26, dur: 900 });
    renderer.addEffect({ type: 'ring', x, y, color: '#f4efe2', dur: 420, r: 16, grow: 50 });
    updateRaidBar();
    if (broken) {
      sfx.rare();
      renderer.shake(420, 6);
      later(500, () => toast(T('ボロボロだ！ 机から 落とせ！'), '#ffd54f', 'crown'));
    }
  });
  on('bossAct', ({ type, x, y, r, a, arms, len, half, dir, r1, r2, ux, uy, at = [] }) => { // at が 空だと 通信で 消える
    updateRaidBar();
    const goo = game.raid.def.color;
    if (type === 'charge') {
      sfx.whoosh();
      renderer.shake(260, 5);
    } else if (type === 'quake') {
      sfx.crumble();
      renderer.shake(700, 11);
      renderer.addEffect({ type: 'ring', x: 0, y: 0, color: '#c08a3e', dur: 700, r: 60, grow: 420 });
    } else if (type === 'stretch') {
      // のびるうで：ねんどの うでが びよーんと のびて もどる
      sfx.boing();
      sfx.whoosh();
      renderer.shake(320, 7);
      renderer.addEffect({ type: 'arms', x, y, a, arms, len, half, from: r || 0, dur: 620 });
    } else if (type === 'spit') {
      // ねばねばとばし：ボスから 飛んで、落ちた 所に べちゃっと 広がる
      sfx.whoosh();
      at.forEach((p) => renderer.addEffect({ type: 'glob', x, y, tx: p.x, ty: p.y, r, dur: 300 }));
      later(300, () => {
        sfx.splat();
        renderer.shake(260, 5);
        at.forEach((p) => renderer.addEffect({ type: 'ring', x: p.x, y: p.y, color: goo, dur: 460, r: r * 0.5, grow: r * 0.8 }));
      });
    } else if (type === 'spin') {
      // 大回転：その場で ぐるぐる 回って、まわりを はじき飛ばす
      sfx.motor();
      sfx.whoosh();
      renderer.shake(460, 8);
      renderer.addEffect({ type: 'gale', x, y, r, dir, dur: 760 });
    } else if (type === 'ring') {
      // ビリビリしんどう：電気の 輪が 外へ ひろがる
      sfx.zap();
      renderer.shake(560, 9);
      renderer.addEffect({ type: 'zap', x, y, r1, r2, dur: 720 });
    } else if (type === 'wipe') {
      // ひとふき：机 ぜんぶを ふく
      sfx.wipe();
      renderer.shake(520, 8);
      renderer.addEffect({ type: 'blow', x: 0, y: 0, ux, uy, dur: 820 });
    } else if (type === 'powder') {
      // 粉まき：粉の 玉が 飛んで、落ちた 所で もくもく
      sfx.whoosh();
      at.forEach((p) => renderer.addEffect({ type: 'glob', x, y, tx: p.x, ty: p.y, r, dur: 300, fill: '#fbf8f0', edge: '#cfc6b4' }));
      later(300, () => {
        sfx.puff();
        renderer.shake(220, 4);
        at.forEach((p) => renderer.addEffect({ type: 'puff', x: p.x, y: p.y, r, dur: 700 }));
      });
    } else {
      sfx.crumble();
      sfx.whoosh();
      renderer.shake(380, 8);
      renderer.addEffect({ type: 'ring', x, y, color: '#e8dfca', dur: 520, r: r * 0.3, grow: r * 0.7 });
      renderer.addEffect({ type: 'ring', x, y, color: '#ffffff', dur: 380, r: r * 0.2, grow: r * 0.6 });
    }
  });
  on('raidNext', () => updateRaidBar());
  // いない 人・弾かない 人の 番を、CPU が 代わりに 弾く（announce で みんなの 画面に 出す）
  on('takeover', ({ playerIndex }) => {
    const p = game.players[playerIndex];
    const me = playerIndex === viewerIndex;
    toast(me ? T('あなたの 代わりに CPUが 弾くよ') : T('{0}の 代わりに CPUが 弾くよ', p.name), p.color, 'robot');
  });
  on('raidRest', ({ playerIndex }) => {
    const p = game.players[playerIndex];
    toast(T(`{0}は お休み…`, p.name), p.color, 'skip');
  });

  // ---- カーリング ----
  // 弾いた 消しゴムが 止まった：入った 点を その 場に 出す（エンドの 最後の 1こは、すぐ あとの 点の 発表に まかせる）
  on('curlShot', ({ playerIndex, alive, points, x, y }) => {
    updateEbar();
    if (!alive || game.curling.thrown >= game.curling.total) return;
    const p = game.players[playerIndex];
    if (points > 0) {
      sfx.card();
      renderer.addEffect({ type: 'text', x, y: y - 30, text: T('{0}点！', points), color: p.color, stroke: true, size: 30, dur: 1300 });
    } else {
      renderer.addEffect({ type: 'text', x, y: y - 30, text: T('まとの 外…'), color: '#fff', stroke: true, size: 22, dur: 1200 });
    }
  });
  // 線を こえずに 止まった 消しゴムを 外した
  on('curlOut', ({ x, y }) => {
    sfx.puff();
    renderer.addEffect({ type: 'ring', x, y, color: '#fff', dur: 500, r: 16, grow: 40 });
    renderer.addEffect({ type: 'text', x, y, text: T('とどかず…'), color: '#fff', stroke: true, size: 22, dur: 1200 });
  });
  on('curlFall', ({ playerIndex, shooter }) => {
    const p = game.players[playerIndex];
    const sp = game.players[shooter];
    sfx.fall();
    const text = shooter === playerIndex || !sp ? T('{0}の 消しゴムが 落ちた', p.name) : T('{0}が {1}の 消しゴムを 落とした', sp.name, p.name);
    toast(text, p.color);
    replay.knockout(performance.now(), { text, fallen: playerIndex, shooter, color: p.color });
    updateEbar();
  });
  on('endOver', (info) => showEndOver(info));

  // エンドの おわり：まとの 中の 消しゴムに 点を 出してから、みんなの 点の 表（最後の エンドは そのまま 結果へ）
  function showEndOver({ end, points, totals, stones, last }) {
    updateEbar();
    setHint('');
    stones.forEach((st, k) =>
      later(300 + k * 200, () => {
        sfx.tap();
        renderer.addEffect({ type: 'text', x: st.x, y: st.y - 28, text: `+${st.points}`, color: game.players[st.playerIndex].color, stroke: true, size: 30, dur: 1600 });
      }),
    );
    if (last) return;
    $('turn').textContent = T('第{0}エンド おわり', end + 1);
    $('turn').style.background = '#444';
    later(300 + stones.length * 200 + 900, () => {
      $('overlay').classList.add('side'); // まとが 見える ように、表は 弾く 場所の がわ（あいて いる ほう）に 出す
      const ov = openOverlay(`
        <div class="announce curl-end">
          <div class="announce-title">${T('第{0}エンド おわり', end + 1)}</div>
          <table class="curl-table">
            ${game.players
              .map(
                (p, i) => `<tr style="--c:${p.color}"><th>${esc(p.name)}</th><td class="ce-now">＋${points[i]}</td><td class="ce-total">${T('合計 {0}点', totals[i])}</td></tr>`,
              )
              .join('')}
          </table>
          <p class="raid-intro-note">${T('次は 弾く 順番が 逆に なるよ')}</p>
          <button class="btn big primary" data-act="ok">${T('第{0}エンドへ', end + 2)}</button>
        </div>`);
      sfx.card();
      ov.querySelector('[data-act=ok]').onclick = () => {
        sfx.tap();
        closeOverlay();
        curlDealPending = true; // 次の エンドの カードを 見せてから（下の 'turn'）
        game.nextEnd();
      };
    });
  }

  // エンドの はじめ：この エンドの カードを 見せる（1人 1枚・この エンドの 間に 1回だけ 使える）
  function showCurlDeal(done) {
    const cards = game.players.map((p) => p.card?.def || null);
    if (!cards.some(Boolean)) return done();
    // ひとが はじめて 手に 入れた カードは NEW＋図鑑へ（CPU の カードは 対象外）
    const human = game.players.map((p) => p.type === 'human');
    const fresh = cards.map((c, i) => !!c && human[i] && !collection.hasSeenCard(c.id));
    collection.markCardsSeen(cards.filter((c, i) => c && human[i]).map((c) => c.id));
    const ov = openOverlay(`
      <div class="announce curl-deal">
        <div class="announce-title">${T('第{0}エンドの カード', game.curling.end + 1)}</div>
        <div class="deal n${cards.length}">${game.players
          .map(
            (p, i) => `<div class="deal-slot" style="--delay:${i * 0.12}s">
              <div class="deal-name" style="background:${p.color}">${esc(p.name)}</div>
              ${cards[i] ? flipCardHTML(cards[i], '', { isNew: fresh[i] }) : ''}
            </div>`,
          )
          .join('')}</div>
        <div class="announce-note">${T('この エンドの 間に 1回だけ 使えるよ')}</div>
        <button class="btn big primary" data-act="ok">${T('はじめる')}</button>
      </div>`);
    ov.querySelectorAll('.flip').forEach((f, k) =>
      later(450 + k * 300, () => {
        f.classList.add('open');
        sfx.flip();
      }),
    );
    ov.querySelector('[data-act=ok]').onclick = () => {
      sfx.tap();
      closeOverlay();
      done();
    };
  }

  on('fall', ({ playerIndex, gone }) => {
    const p = game.players[playerIndex];
    if (gone) {
      // オンラインで通信が切れて脱落
      toast(T(`{0}は 通信が切れたので 脱落…`, p.name), p.color);
      return;
    }
    sfx.fall();
    toast(T(`{0}が 落ちた！`, p.name), p.color);
    updateEbar();
    // ふりかえり：落ちた ときを しるしに
    {
      const shooter = game.turnIndex;
      const sp = game.players[shooter];
      const text = shooter === playerIndex || !sp ? T(`{0}が 落ちた`, p.name) : T(`{0}が {1}を 落とした`, sp.name, p.name);
      replay.knockout(performance.now(), { text, fallen: playerIndex, shooter, color: p.color });
    }
    slow = { start: performance.now(), idx: playerIndex };
  });

  // ---- とくせい ----
  on('split', ({ playerIndex, x, y, x2, y2 }) => {
    const p = game.players[playerIndex];
    sfx.crumble();
    later(120, () => sfx.whoosh());
    renderer.shake(250, 5);
    renderer.addEffect({ type: 'ring', x, y, color: p.color, dur: 600, r: 20, grow: 50 });
    renderer.addEffect({ type: 'ring', x: x2, y: y2, color: p.color, dur: 600, r: 20, grow: 50 });
    renderer.addEffect({ type: 'text', x: (x + x2) / 2, y: (y + y2) / 2, text: T('パカッ！'), color: '#ff9f43', stroke: true, size: 30, dur: 1300 });
    toast(T(`{0}が 2つに分かれた！`, p.name), p.color);
    if (p.type === 'human') setHint(T('どっちを弾くか、触って選べるよ'));
  });
  on('pieceFall', ({ playerIndex, x, y }) => {
    const p = game.players[playerIndex];
    sfx.fall();
    renderer.addEffect({ type: 'text', x, y, text: T('セーフ！'), color: '#4fc3f7', stroke: true, size: 26, dur: 1300 });
    later(300, () => toast(T(`かけらが落ちた！ でも {0}は まだ残ってる`, p.name), p.color));
  });
  on('trait', ({ type, playerIndex, x, y, left, look, value, name, x2, y2 }) => {
    const p = game.players[playerIndex];
    const say = (text, color, size = 22, dur = 1300, icon) => renderer.addEffect({ type: 'text', x, y, text, icon, color, stroke: true, size, dur });
    const ring = (color, r = 20, grow = 40, dur = 500, at = { x, y }) => renderer.addEffect({ type: 'ring', x: at.x, y: at.y, color, dur, r, grow });
    if (type === 'coverOff' && look === 'neta') {
      sfx.whoosh();
      say(T('ネタが 飛んだ！'), '#ff7043');
      ring('#ff8a65');
    } else if (type === 'coverOff') {
      sfx.whoosh();
      renderer.addEffect({ type: 'text', x, y, text: T('カバーが 取れた！'), color: '#26a69a', stroke: true, size: 22, dur: 1300 });
      renderer.addEffect({ type: 'ring', x, y, color: '#26a69a', dur: 500, r: 20, grow: 40 });
    } else if (type === 'dice') {
      sfx.tap();
      say(`${value}「${name}」`, '#455a64', 20, 1500, 'dice');
    } else if (type === 'boost') {
      sfx.whoosh();
      say(T('ブースト！'), '#ff6d00', 24);
    } else if (type === 'block') {
      sfx.hit(4, true);
      say(T('ブロック！'), '#1e88e5', 20);
    } else if (type === 'dodge') {
      sfx.whoosh();
      renderer.addEffect({ type: 'burst', x, y, color: '#b0bec5', dur: 450 });
      say(T('ドロン！'), '#455a64', 26, 1400);
      ring('#90a4ae', 14, 30, 400, { x: x2, y: y2 });
    } else if (type === 'ghost') {
      sfx.whoosh();
      say(T('すり抜け！'), '#7986cb', 26, 1400, 'ghost');
    } else if (type === 'mirror') {
      sfx.boing();
      ring('#eceff1', 24, 50, 500);
      say(T('はねかえし！'), '#78909c', 26, 1400);
    } else if (type === 'tail') {
      sfx.hit(7);
      say(T('しっぽ ペシッ！'), '#43a047', 22);
    } else if (type === 'corner') {
      sfx.hit(10);
      renderer.shake(250, 7);
      say(T('角アタック！'), '#1565c0', 26, 1400, 'sparkle');
    } else if (type === 'hatch') {
      sfx.rare();
      ring('#ffe082', 20, 60, 600);
      say(T(`パカッ！ {0}が 出てきた！`, name), '#f57f17', 22, 1800);
    } else if (type === 'topple') {
      sfx.boing();
      say(T('ゴロン！ 倒れた！'), '#b8860b', 22, 1300, 'trophy');
    } else if (type === 'hop') {
      say([T('ケン！'), T('ケン！'), T('パ！')][Math.min(2, (value || 1) - 1)], '#1565c0', 18, 700);
    } else if (type === 'snowGrow') {
      say(T('大きくなった！'), '#4fc3f7', 18, 1100);
    } else if (type === 'molkky') {
      if (value) sfx.hit(6);
      say(value ? T(`まとめて ドン！（{0}こ）`, value) : T('ドン'), '#8d6e63', 18, 1100);
    } else if (type === 'shagai') {
      sfx.flip();
      say(`${name}！`, '#fff', 22, 1300);
      if (p.type === 'human') later(300, () => toast(T(`シャガイ：{0}{1}`, name, { 0: T('（速い）'), 1: T('（重い）'), 2: T('（やわらか）'), 3: T('（はね返す）') }[value] || ''), '#f3e5c8'));
    } else if (type === 'kingquake') {
      sfx.hit(12);
      renderer.addEffect({ type: 'ring', x, y, color: '#b07ad6', dur: 620, r: 30, grow: 160 });
      say(T('ズシン！'), '#7b3fa8', 22);
    } else if (type === 'nebaspot') {
      sfx.splat();
      say(T('ネトッ'), '#2f8f74', 18, 1000);
    } else if (type === 'chalkspot') {
      sfx.puff();
      renderer.addEffect({ type: 'puff', x, y, r: 46, dur: 600 });
      say(T('ポフッ'), '#8a6a4a', 18, 1000);
    } else if (type === 'drillspin') {
      sfx.motor();
      renderer.addEffect({ type: 'gale', x, y, r: 62, dir: 1, dur: 420, small: true });
      say(T('ギュルッ！'), '#1f6fb5', 20, 1000);
    } else if (type === 'capoeira') {
      sfx.whoosh();
      renderer.addEffect({ type: 'ring', x, y, color: '#ffd600', dur: 600, r: 30, grow: 110 });
      say(T('回しげり！'), '#009c3b', 22, 1300, 'hold');
    } else if (type === 'dominoSet') {
      say(T('ドミノ 準備OK'), '#fafafa', 16, 1000);
    } else if (type === 'domino') {
      sfx.hit(4, true);
      say(T('パタッ'), '#fafafa', 16, 600);
    } else if (type === 'homerun') {
      sfx.hit(12);
      renderer.shake(300, 7);
      say(T('カキーン！ ホームラン！'), '#e53935', 26, 1700);
    } else if (type === 'bambooSet') {
      say(T('竹を 置いた！'), '#8bc34a', 18, 1100);
    } else if (type === 'bamboo') {
      sfx.hit(8, true);
      say(value ? T(`カチャン！ {0}が はさまれた！`, name) : T('カチャン！'), '#558b2f', 20, 1600);
    } else if (type === 'takraw') {
      say(T(`宙返り キック！（あと{0}回）`, value), '#ffb300', 20, 1200);
    } else if (type === 'takrawHit') {
      sfx.hit(12);
      say(T('ドーン！ 2倍！'), '#ff7043', 24, 1200);
    } else if (type === 'petanque') {
      sfx.rare();
      say(T('まんなか！ パワーアップ'), '#ffb300', 20, 1300, 'center');
    } else if (type === 'kabaddi') {
      say(T('カバディ！ カバディ！'), '#ff9933', 24, 1400);
      // その国の 遊び方：「カバディ」と 声に 出す（音あり のときだけ）
      if (!isMuted() && 'speechSynthesis' in window) {
        try {
          const u = new SpeechSynthesisUtterance('カバディ、カバディ');
          u.lang = 'ja-JP';
          u.rate = 1.4;
          u.pitch = 1.3;
          speechSynthesis.cancel();
          speechSynthesis.speak(u);
        } catch {
          /* 声が 出せない 端末 */
        }
      }
      if (p.type === 'human') setHint(T('カバディ！ もう1回 弾けるよ'));
    } else if (type === 'kabaddiBack') {
      say(T('あっ もどった…'), '#ff9933', 16, 1000);
    } else if (type === 'knight') {
      sfx.whoosh();
      say(T('カクッ！'), '#eceff1', 20, 900);
    } else if (type === 'brush') {
      sfx.whoosh();
      say(T('ゴシゴシ！'), '#90caf9', 22, 1100);
    } else if (type === 'yut') {
      sfx.flip();
      const strong = value >= 4;
      say(`${name}！`, strong ? '#ffd54f' : value <= 1 ? '#bdbdbd' : '#fff', strong ? 28 : 22, 1600);
      if (p.type === 'human') later(300, () => toast(T(`ユンノリ：{0}{1}`, name, value === 5 ? T(' ものすごく 強い！') : value === 4 ? T(' 強い！') : value === 1 ? T(' 弱い…') : ''), strong ? '#ffd54f' : '#fff'));
    } else if (type === 'kickback') {
      sfx.boing();
      later(260, () => sfx.whoosh()); // ふわっと 浮いて、机の どこかへ
      say(T('けり上げ！'), '#e53935', 22, 1300);
    } else if (type === 'doll') {
      sfx.rare();
      say(T(`中から もう1人！（あと{0}人）`, left), '#d32f2f', 20, 1600);
    } else if (type === 'pinata') {
      sfx.rare();
      renderer.shake(250, 5);
      say(T('割れた！ お菓子と カード！'), '#ec407a', 22, 1600);
    } else if (type === 'ink') {
      sfx.whoosh();
      say(T('墨で ×！'), '#212121', 22);
      if (p.type === 'human') later(400, () => toast(T(`{0}は 顔に 墨！ 次は ねらいの線が 見えないよ`, p.name), '#424242'));
    } else if (type === 'kite') {
      say(T('風に 乗った！'), '#29b6f6', 18, 1000);
    } else if (type === 'wind') {
      say(T('ひゅ〜'), '#81d4fa', 16, 800);
    } else if (type === 'respin') {
      sfx.whoosh();
      renderer.addEffect({ type: 'ring', x, y, color: '#80d8ff', dur: 500, r: 20, grow: 50 });
      say(T('シュッ！ 回し直した！'), '#4fc3f7', 22, 1200, 'spinner');
    } else if (type === 'spinStop') {
      say(T('回転が 止まった…（次は 横から 引いて 弾くと 回し直せる）'), '#90a4ae', 16, 1800, 'spinner');
    } else if (type === 'freeze') {
      sfx.boing();
      renderer.addEffect({ type: 'ring', x, y, color: '#b3e5fc', dur: 600, r: 24, grow: 40 });
      say(T('カチコチ！'), '#81d4fa', 22, 1200, 'snow');
    } else if (type === 'topTired') {
      say(T('回転が 止まった…'), '#8d6e63', 18, 1200);
    } else if (type === 'menko') {
      sfx.hit(10);
      say(T('バシッ！ ひっくり返った！'), '#1565c0', 22, 1500);
      later(400, () => toast(T(`{0}は ひっくり返って 次の番 お休み！`, p.name), '#1565c0'));
    } else if (type === 'kendama') {
      sfx.hit(6);
      say(T('もう1回 カツン！'), '#c62828', 20);
    } else if (type === 'darumaOff') {
      sfx.hit(8, true);
      say(T(`段が 抜けた！（残り{0}）`, left), '#d32f2f', 20);
    } else if (type === 'jiggle') {
      say(T('ぷるん'), '#ffb300', 18, 700);
    } else if (type === 'wobble') {
      sfx.boing();
      say(T('ぷるぷる〜！'), '#ffb300', 22);
      if (p.type === 'human') later(400, () => toast(T(`{0}の プリンが ゆれてる！ 次は ねらいが ブレるかも`, p.name), '#ffb300'));
    } else if (type === 'janken') {
      sfx.rare();
      say(value ? T('じゃんけん…勝ち！') : T('じゃんけん…負け〜'), value ? '#43a047' : '#e53935', 22, 1600);
    } else if (type === 'sticky') {
      say(T('ネバ〜ッ'), '#c99a52', 22);
    } else if (type === 'gather') {
      say(T('みんな 集まってきた！'), '#e65100', 20, 1400);
    } else if (type === 'hanamaru') {
      sfx.rare();
      renderer.addEffect({ type: 'text', x, y, text: '', icon: 'hanamaru', size: 56, dur: 1600 });
      later(500, () => toast(T(`{0}に はなまる！ うれしくて 次の番 動けない`, p.name), '#e53935', 'hanamaru'));
    } else if (type === 'charge') {
      sfx.warn();
      toast(T(`{0}の ダイオウケシは ためている…`, p.name), '#fff', 'skip');
    } else if (type === 'partOff') {
      sfx.hit(9, true);
      renderer.addEffect({ type: 'text', x, y, text: T(`パーツが 取れた！（残り{0}）`, left), color: '#ffca28', stroke: true, size: 20, dur: 1300 });
    } else if (type === 'confuse') {
      sfx.boing();
      renderer.addEffect({ type: 'text', x, y, text: T('混乱！'), icon: 'berry', color: '#ff6f91', stroke: true, size: 24, dur: 1400 });
      if (p.type === 'human') later(400, () => toast(T(`{0}は 混乱！ 次は 反対に飛んじゃうかも`, p.name), '#ff6f91'));
    }
  });

  // 机の しかけ（給食の時間：牛乳が こぼれた）
  on('stageFx', ({ type, x, y }) => {
    if (type !== 'spill') return;
    sfx.boing();
    renderer.addEffect({ type: 'text', x, y, text: T('こぼれた！'), color: '#ffffff', stroke: true, size: 24, dur: 1400 });
  });

  on('cardFx', ({ type, playerIndex, x, y }) => {
    const p = game.players[playerIndex];
    const say = (text, color, size = 22, dur = 1300, icon) => renderer.addEffect({ type: 'text', x, y, text, icon, color, stroke: true, size, dur });
    if (type === 'charging') {
      say(T('ためている…'), '#ef5350', 22, 1300, 'tameuchi');
    } else if (type === 'powerReady') {
      sfx.big();
      say(T('パワー2倍！'), '#ef5350', 24, 1300, 'tameuchi');
    } else if (type === 'jump') {
      sfx.whoosh();
      say(T('ジャンプ！'), '#10b981', 22, 1300, 'jump');
    } else if (type === 'land') {
      later(220, () => sfx.hit(3)); // 見た目は 少し おくれて ふわっと 着地する（ほこりは CanvasRenderer）
    } else if (type === 'cushion') {
      sfx.boing();
      say(T('ポヨン！'), '#ef5350');
    } else if (type === 'pierce') {
      say(T('貫き！'), '#ef5350', 22, 1300, 'pierce');
    } else if (type === 'bowling') {
      sfx.hit(8);
      say(T('ストライク！'), '#ef5350', 22, 1300, 'bowling');
    } else if (type === 'shield') {
      sfx.hold();
      renderer.addEffect({ type: 'ring', x, y, color: '#3b82f6', dur: 500, r: 30, grow: 30 });
      say(T('筆箱で ガード！'), '#3b82f6', 22, 1400, 'pencase');
    } else if (type === 'revive') {
      sfx.rare();
      renderer.addEffect({ type: 'ring', x, y, color: '#ffd54f', dur: 700, r: 20, grow: 60 });
      say(game.raid ? T('{0} 復活！', p.name) : T(`{0} もう一回！`, p.name), '#f59e0b', 24, 1600, 'extralife');
    } else if (type === 'holeClose') {
      toast(T('ブラックホールが 閉じた'), '#b39ddb');
    }
  });

  on('hold', ({ x, y }) => {
    sfx.hold();
    renderer.addEffect({ type: 'ring', x, y, color: '#4fc3f7', dur: 600, r: 30 });
    renderer.addEffect({ type: 'text', x, y, text: T('踏みとどまった！'), color: '#4fc3f7', stroke: true, size: 24, dur: 1400 });
  });

  on('card', ({ playerIndex, card, params, target }) => {
    if (game.curling) updateEbar(); // 上の 帯の カードの しるしを「使った」に
    const me = posOf(playerIndex);
    const color = CARD_TYPES[card.type].color;
    sfx.card();
    toast(`${card.name}！`, color, card.icon);
    switch (card.id) {
      case 'big':
        sfx.big();
        renderer.addEffect({ type: 'ring', x: me.x, y: me.y, color, dur: 600, r: 40 });
        renderer.shake(250, 4);
        break;
      case 'curve':
        if (game.players[playerIndex].type === 'human') setHint(T('弾いたあと、画面をなぞると 曲がるよ！'));
        break;
      case 'barrier':
      case 'wax':
        renderer.addEffect({ type: 'ring', x: params.x, y: params.y, color: '#fff', dur: 500, r: 30, grow: 80 });
        if (card.id === 'wax') sfx.whoosh();
        break;
      case 'skip':
        later(900, () => toast(T(`{0}は 次は お休み！`, game.players[target].name), '#b39ddb'));
        break;
      case 'swap':
      case 'teleport': {
        sfx.whoosh();
        const pts = card.id === 'swap' ? [me, posOf(target)] : [me];
        pts.forEach((q) => renderer.addEffect({ type: 'ring', x: q.x, y: q.y, color, dur: 600, r: 20, grow: 50 }));
        break;
      }
      case 'quake':
        sfx.quake();
        renderer.shake(1100, 7);
        break;
      case 'fan':
        sfx.whoosh();
        later(150, () => sfx.whoosh());
        renderer.addEffect({ type: 'ring', x: me.x, y: me.y, color: '#b3e5fc', dur: 700, r: 30, grow: 300 });
        break;
      case 'guruguru':
        sfx.whoosh();
        currentState().erasers.forEach((q) => {
          if (q.alive) renderer.addEffect({ type: 'text', x: q.x, y: q.y, text: '', icon: 'guruguru', size: 30, dur: 1200 });
        });
        break;
      case 'fullpower':
        sfx.big();
        renderer.shake(250, 4);
        renderer.addEffect({ type: 'ring', x: me.x, y: me.y, color, dur: 600, r: 30, grow: 70 });
        break;
      case 'mini':
        sfx.whoosh();
        renderer.addEffect({ type: 'ring', x: me.x, y: me.y, color, dur: 500, r: 50, grow: -40 });
        break;
      case 'ruler':
        renderer.addEffect({ type: 'ring', x: params.x, y: params.y, color: '#fff', dur: 500, r: 40, grow: 120 });
        break;
      case 'okawari':
      case 'roulette':
      case 'thief':
        // 新しいカードは newCard で見せる
        break;
      case 'tameuchi':
        sfx.big();
        renderer.addEffect({ type: 'ring', x: me.x, y: me.y, color, dur: 900, r: 50, grow: -40 });
        break;
      case 'invisible':
        sfx.whoosh();
        renderer.addEffect({ type: 'text', x: me.x, y: me.y, text: '', icon: 'invisible', size: 50, dur: 1200 });
        break;
      case 'pencase':
      case 'extralife':
        renderer.addEffect({ type: 'ring', x: me.x, y: me.y, color, dur: 700, r: 20, grow: 40 });
        break;
      case 'crumbs':
        sfx.crumble();
        renderer.addEffect({ type: 'ring', x: params.x, y: params.y, color: '#a1887f', dur: 500, r: 30, grow: 60 });
        break;
      case 'reverse':
        later(900, () => toast(T(`{0}は 次は 逆さま！`, game.players[target].name), '#b39ddb'));
        break;
      case 'shrinkbeam': {
        sfx.whoosh();
        const t = posOf(target);
        renderer.addEffect({ type: 'ring', x: t.x, y: t.y, color, dur: 500, r: 50, grow: -40 });
        break;
      }
      case 'tilt':
        sfx.quake();
        renderer.shake(500, 3);
        break;
      case 'blackout':
        sfx.warn();
        later(900, () => toast(T('次の ターンは 停電…'), '#ffe082', 'blackout'));
        break;
      case 'shuffle':
      case 'seating':
        sfx.whoosh();
        later(150, () => sfx.whoosh());
        renderer.shake(300, 3);
        break;
      case 'blackhole':
        sfx.quake();
        renderer.addEffect({ type: 'ring', x: 0, y: 0, color: '#311b92', dur: 900, r: 200, grow: -180 });
        break;
      case 'hazure':
        later(150, () => sfx.boing());
        renderer.addEffect({ type: 'text', x: me.x, y: me.y, text: '', icon: 'hazure', size: 60, dur: 1600 });
        later(900, () => toast(T('残念…'), '#ffcc80'));
        break;
      default:
        renderer.addEffect({ type: 'ring', x: me.x, y: me.y, color, dur: 600, r: 30 });
    }
  });

  // おかわり：新しいカードが何枚かめくれる
  on('newCard', ({ playerIndex, cards, from, roulette }) => {
    if (roulette && justChose) return; // 自分で えらんだ チョイスは もう見た
    const p = game.players[playerIndex];
    // ひとが はじめて手に入れたカードは NEW＋図鑑へ（CPU・オンラインの相手のおかわりは対象外）
    const human = p.type === 'human';
    const fresh = cards.map((c) => human && !collection.hasSeenCard(c.id));
    if (human) collection.markCardsSeen(cards.map((c) => c.id));
    // 相手のカードがないしょのときは、裏のまま見せる（使うときにめくれる）
    const secret = isSecret(p);
    const ov = openOverlay(`
      <div class="announce">
        <div class="announce-title" style="color:${p.color}">${
          from != null
            ? T(`{0} {1}が {2}の カードを 奪った！`, ic('thief'), esc(p.name), esc(game.players[from].name))
            : roulette
              ? T(`{0} チョイス！ {1}が 選んだのは…`, ic('choice'), esc(p.name))
              : T(`{0} {1}に カード{2}枚！`, ic('okawari'), esc(p.name), cards.length)
        }</div>
        <div class="deal n${cards.length}">${cards
          .map((c, k) =>
            secret
              ? '<div class="flip secret"><div class="card-back"><span>?</span></div></div>'
              : flipCardHTML(c, '', { isNew: fresh[k] }),
          )
          .join('')}</div>
        <div class="announce-note">${secret ? T('何が出たかは 内緒…') : cards.length > 1 ? T('2枚 いっしょに 使うよ！') : T('すぐに 使えるよ（あとで 使ってもいい）')}</div>
      </div>`);
    ov.querySelectorAll('.flip:not(.secret)').forEach((f, k) => {
      later(350 + k * 450, () => {
        f.classList.add('open');
        sfx.flip();
        if (cards[k].rarity !== 'normal') later(350, () => sfx.rare());
      });
    });
    later(1400 + cards.length * 450, closeOverlay);
  });

  // おかわりの2枚目以降：1枚使うと次のカードが出てくる
  on('nextCard', ({ playerIndex, card, pick }) => {
    const p = game.players[playerIndex];
    // おかわりで 場所や 相手を えらぶカードが 出たら、カードが めくれたあと そのまま えらぶ
    if (pick) {
      if (p.type === 'human' && isMyTurn()) {
        later(2500, () => {
          if (game.canUseCard(playerIndex) && game.players[playerIndex].card.def.id === card.id) beginUse(playerIndex, card);
          else if (game.players[playerIndex].card && !game.players[playerIndex].card.used) setHint(T(`{0}も 使えるよ！ カードを押してね`, card.name), '', card.icon);
        });
      }
      return;
    }
    if (!isSecret(p)) later(1000, () => toast(T(`次のカード：{0}`, card.name), CARD_TYPES[card.type].color, card.icon));
    if (p.type === 'human') setHint(T('もう1枚カードが使えるよ！'));
  });

  on('again', () => {
    updateHud(T(`{0}：もう1回！`, game.players[game.turnIndex].name));
    toast(T('もう1回！'), '#ffeb3b');
    if (isMyTurn()) onTurnStart({ again: true });
  });
  on('resume', () => {
    updateHud();
    if (isMyTurn()) onTurnStart({ again: true });
  });
  on('skipped', ({ playerIndex }) => {
    toast(T(`{0}は お休み…`, game.players[playerIndex].name), '#b39ddb', 'skip');
  });
  on('shrinkWarn', ({ first }) => {
    sfx.warn();
    if (first) {
      later(700, () => toast(T('サドンデス！ 机が削れるぞ'), '#ff5252'));
    }
  });
  on('shrink', () => {
    sfx.crumble();
    renderer.shake(300, 4);
  });

  // 番が終わった（ここは自分の端末で計算したときだけ来る）
  game.on('turn', () => {
    if (online) commitState();
    if (raidOnline) beginDrive();
    updateHud();
    if (curlDealPending) {
      curlDealPending = false;
      showCurlDeal(() => onTurnStart());
      return;
    }
    onTurnStart();
  });
  game.on('over', (result) => {
    if (online) commitState();
    showOver(result);
  });

  function showOver(result) {
    if (overShown) return;
    overShown = true;
    $('turn').textContent = T('勝負あり！');
    $('turn').style.background = '#444';
    setHint('');
    const w = result.winner;
    laterTurn(500, () => {
      if (result.raid) result.raid.win ? sfx.win() : sfx.lose();
      else if (w == null) sfx.draw();
      else if (game.players[w].type === 'human') sfx.win();
      else sfx.lose();
    });
    // カーリング：最後の エンドの 点が 出おわるのを 待つ
    laterTurn(result.curling ? GAME.resultDelayMs + 2200 : GAME.resultDelayMs, () => {
      result.replay = replay.finish(); // 試合の ふりかえり（結果画面から 見られる）
      result.turns = game.turnCount;
      result.deskName = desk.name;
      onEnd(result, game.players);
    });
  }

  // ---- オンライン：送る・受けとる ----
  let frameNo = 0;
  let lastFrameAt = 0;
  let streamCleared = false;
  let lastActivity = performance.now(); // さいごに だれかが動いた時間（なにもしない人を見つけるため）

  function sendFrame() {
    if (!online) return;
    const ev = evQueue.splice(0);
    const frame = { seq: online.seq, k: frameNo++, view: packView(game.getState()), ev, at: Date.now() };
    if (raidOnline) Object.assign(frame, { by: online.myIndex, try: drive.try });
    if (!streamCleared) {
      // 自分の番のはじめに、前の人の動きを消してから送る
      streamCleared = true;
      online.session.clearStream().then(() => online.session.pushFrame(frame));
    } else {
      online.session.pushFrame(frame);
    }
  }

  // 番が終わった状態を、みんなに送る
  function commitState() {
    sendFrame();
    online.seq += 1;
    frameNo = 0;
    streamCleared = false;
    lastActivity = performance.now();
    if (!raidOnline) {
      online.session.writeState(online.seq, game.exportState());
      return;
    }
    // レイド：2台が 同じ番を 動かした ときは、先に 書いた ほうに そろえる
    online.session.commitState(online.gid, online.seq, game.exportState()).then(({ ok, cur }) => {
      if (!ok && !destroyed && cur?.gid === online.gid) applyRemoteState(cur, true);
    }, () => {}); // 書けなかった（電波が 切れた など）：ほかの 端末が 引きつぐ
  }

  // とどいた状態（ほかの人の番が終わった）
  // force … 自分の 計算を すてて、サーバーの 状態に そろえる（レイドだけ）
  function applyRemoteState(g, force = false) {
    if (!g || !g.state || (force ? g.seq < online.seq : g.seq <= online.seq)) return;
    // まだ 見せていない コマが あれば、見せ終わってから 入れる（最後に 落ちる ところが 切れないように）
    if (!force && frameBuf.length && !document.hidden) {
      pendingState = g;
      return;
    }
    pendingState = null;
    online.seq = g.seq;
    game.importState(g.state);
    remoteView = null;
    frameBuf = [];
    clockOff = null; // 次の 番は ちがう 人（時計も ちがう）
    playT = null;
    remoteAt = 0;
    frameNo = 0;
    streamCleared = false;
    lastActivity = performance.now();
    endPlacement();
    if (raidOnline) stopTurn();
    if (game.phase === 'over') {
      showOver(game.result);
      return;
    }
    if (raidOnline) beginDrive();
    updateHud();
    onTurnStart();
  }

  // とどいた動き（ほかの人の番）
  function applyFrame(f) {
    if (!f) return;
    if (raidOnline) {
      if (typeof f.hi === 'number') asleep.delete(f.hi); // 画面に もどってきた 知らせ
      if (!f.view || (f.seq === online.seq && !acceptDriver(f))) return;
    }
    if (isMyTurn()) return;
    // 前の 番の 状態を まだ 入れていない うちに 次の 番の コマが 来たら、先に 入れる
    if (pendingState && f.seq === pendingState.seq) {
      frameBuf = [];
      applyRemoteState(pendingState);
      if (raidOnline && !acceptDriver(f)) return;
      if (isMyTurn()) return;
    }
    if (f.seq !== online.seq) return;
    lastActivity = performance.now();
    const at = f.at ?? Date.now();
    const off = Date.now() - at;
    if (clockOff === null || off < clockOff) clockOff = off;
    frameBuf.push({ at, view: unpackView(f.view, game.getState()), ev: f.ev || [] });
  }

  // コマの できごと（音・演出）を 出す
  function playRemoteFrame(fr) {
    remoteView = fr.view;
    remoteAt = fr.at;
    for (const e of fr.ev) {
      const [name, data] = unpackEvent(e);
      if (name === 'wear') raidSeen = { ...raidSeen, hp: data.hp };
      if (name === 'bossAct') raidSeen = { ...raidSeen, next: null };
      if (name === 'flick' || name === 'again') cpuAim = null;
      (remoteHandlers[name] || []).forEach((fn) => fn(data));
    }
  }

  // 毎コマ よぶ：送った人より 少し おくれた 時間の 様子を、前後の コマを つないで 作る
  // 見せる 時間。ねらう 時間（相手の 時計 − おくれ）が とんでも、急に とばさず 0.6〜1.6倍の 速さで 追いつく
  function remoteClock() {
    const target = Date.now() - (clockOff ?? 0) - ONLINE.remoteDelayMs;
    const nowR = performance.now();
    if (playT === null || Math.abs(target - playT) > 3000) playT = target;
    else playT += Math.min(100, nowR - playReal) * Math.min(1.6, Math.max(0.6, 1 + (target - playT) / 400));
    // コマが とぎれたら（電波が ゆれた など）、とどいている ところで 待つ。来たら 早送りで 追いつく（ワープ しない）
    playT = Math.min(playT, frameBuf.length ? frameBuf[frameBuf.length - 1].at : remoteAt || playT);
    playReal = nowR;
    return playT;
  }

  function advanceRemote() {
    const t = remoteClock();
    // 時間が 来た コマを 進める
    while (frameBuf.length && frameBuf[0].at <= t) playRemoteFrame(frameBuf.shift());
    if (!frameBuf.length && pendingState) {
      applyRemoteState(pendingState);
      return game.getState();
    }
    const next = frameBuf[0];
    // はじめの コマの 前は、番の はじめの 状態から つなぐ（動き出しで 止まって ポンと 動かない ように）
    const base = remoteView || game.getState();
    const baseAt = remoteView ? remoteAt : next ? next.at - 33 : 0; // 1コマ目は 弾いた すぐ あと（音と ずれない ように 短く）
    if (!next || next.at <= baseAt) return base;
    return lerpView(base, next.view, Math.min(1, Math.max(0, (t - baseAt) / (next.at - baseAt))));
  }

  // 2つの コマの 間（k＝0〜1）。位置・向き・落ちぐあい だけ つなぐ（ほかは 前の コマの まま）
  function lerpView(a, b, k) {
    const lerpAngle = (p, q) => p + Math.atan2(Math.sin(q - p), Math.cos(q - p)) * k;
    const mix = (list, nextList, keyOf) => {
      const byKey = new Map(nextList.map((n, i) => [keyOf(n, i), n]));
      return list.map((e, i) => {
        const n = byKey.get(keyOf(e, i));
        if (!n || !e.alive || !n.alive) return e;
        return {
          ...e,
          x: e.x + (n.x - e.x) * k,
          y: e.y + (n.y - e.y) * k,
          angle: lerpAngle(e.angle, n.angle),
          fallProgress: (e.fallProgress || 0) + ((n.fallProgress || 0) - (e.fallProgress || 0)) * k,
        };
      });
    };
    const byPid = (e) => e.pid;
    return {
      ...a,
      erasers: mix(a.erasers, b.erasers, byPid),
      extras: mix(a.extras, b.extras, byPid),
      junk: mix(a.junk || [], b.junk || [], (j) => 'j' + j.jid),
      pencils: mix(a.pencils || [], b.pencils || [], (_, i) => i),
    };
  }

  // ---- オンライン：スタンプ ----
  let lastStampAt = 0;
  if (online) {
    $('stamps').innerHTML = ONLINE.stamps
      .map((s) => `<button class="stamp" data-id="${s.id}">${ic(s.icon)}<span>${s.text}</span></button>`)
      .join('');
    $('stampBtn').addEventListener('click', () => $('stamps').classList.toggle('show'));
    $('stamps').addEventListener('click', (e) => {
      const b = e.target.closest('.stamp');
      if (!b) return;
      $('stamps').classList.remove('show');
      const now = performance.now();
      if (now - lastStampAt < ONLINE.stampCooldownMs) return;
      lastStampAt = now;
      online.session.sendStamp(b.dataset.id);
    });
  }
  function showStamp({ uid, id }) {
    const s = ONLINE.stamps.find((x) => x.id === id);
    const i = online.order.indexOf(uid);
    if (!s) return;
    if (i < 0) {
      // 観戦している人からの 応援
      if (uid !== online.session.uid || spectator) toast(T(`観客：{0}`, s.text), '#fff', s.icon);
      return;
    }
    const p = game.players[i];
    const e = posOf(i);
    sfx.tap();
    if (e && e.alive) {
      renderer.addEffect({ type: 'text', x: e.x, y: e.y - 30, text: s.text, icon: s.icon, color: p.color, stroke: true, size: 22, dur: 1800 });
    } else {
      toast(`${p.name}：${s.text}`, p.color, s.icon);
    }
  }

  // ---- オンライン：通信が切れた人・なにもしない人 ----
  let members = online?.members || {};
  let offlineSince = 0;
  function checkTimeouts() {
    if (!online || game.phase === 'over' || overShown || isMyTurn()) return;
    const cur = game.turnIndex;
    const m = members[online.order[cur]];
    const gone = !m || m.left || m.online === false;
    const now = performance.now();
    if (gone && !offlineSince) offlineSince = now;
    if (!gone) offlineSince = 0;
    const tooLongOffline = gone && now - offlineSince > (m?.left ? 0 : ONLINE.disconnectSec * 1000);
    const idle = now - lastActivity > ONLINE.idleTurnSec * 1000;
    if (!tooLongOffline && !idle) return;
    // 残っている人のうち、一番前の人が脱落の手つづきをする（2人がいっしょにしないように）
    const manager = online.order.findIndex(
      (uid, i) => i !== cur && game.erasers[i].alive && members[uid] && !members[uid].left && members[uid].online !== false,
    );
    if (manager < 0 || manager !== online.myIndex) return; // 観戦している人（myIndex -1）は なにもしない
    offlineSince = 0;
    lastActivity = now;
    game.eliminate(cur); // → 'turn' か 'over' が来て、状態がみんなに送られる
  }

  // ---- オンラインの レイド：番を 動かす 係 ----
  // ・人の番は 本人の 端末。ボスの番と いない 人の番は、つながっている 人の うち いちばん 前（部屋を 作った 人が 先頭）。
  // ・係は 番の はじめに 決めて、とちゅうで 変えない。動きが 来なくなったら、ほかの 端末が 番の はじめから やり直す（引きつぎ）。
  // ・2台が 同じ番を 動かして しまったら、引きついだ 回数が 多い ほう（同じなら 前の 人）が 勝ち、もう1台は 見る側に まわる。
  const goneSince = []; // その人の 通信が 切れた 時間（つながっている 間は 0）。15秒 待つのは 切れた さいしょの 1回だけ
  const asleep = new Set(); // つながっているのに 端末が 動いていない 人（画面を 閉じて いる など）
  let turnState = null; // 番の はじめの 状態（引きつぐ とき ここから やり直す）
  let idleWarned = false;

  // 自分は いつも「いる」
  const isGone = (i) => {
    const m = members[online.order[i]];
    return i !== online.myIndex && (!m || !!m.left || m.online === false);
  };
  const isAbsent = (i) =>
    i !== online.myIndex &&
    (asleep.has(i) || (isGone(i) && (!!members[online.order[i]]?.left || performance.now() - (goneSince[i] || Infinity) > ONLINE.disconnectSec * 1000)));
  function noteGone() {
    online.order.forEach((_, i) => {
      if (!isGone(i)) goneSince[i] = 0;
      else goneSince[i] ||= performance.now();
    });
  }
  // 代わりに 動かせる 人（前から。自分は かならず 入る）
  const helpers = () => online.order.map((_, i) => i).filter((i) => !isGone(i) && (i === online.myIndex || !asleep.has(i)));

  function setDrive(d) {
    drive = { try: 0, mine: false, auto: false, seen: null, ...d };
    lockInput();
  }
  function lockInput() {
    input.locked = !drive.mine || drive.auto || game.turnIndex !== online.myIndex;
  }

  /** 番の はじめ：だれの 端末が 動かすかを 決める */
  function beginDrive() {
    turnToken++;
    raidSeen = null;
    idleWarned = false;
    noteGone();
    const t = game.turnIndex;
    const human = !game.raid.isBoss(t);
    const by = human && !isAbsent(t) ? t : helpers()[0];
    // 動いていない 人を 飛ばして 係に なる ときは、その人が 急に もどってきても 勝てる ように 1回目の 引きつぎ と 同じ 強さに
    const first = human ? t : online.order.findIndex((_, i) => !isGone(i));
    setDrive({ by, mine: by === online.myIndex, auto: human && by !== t, try: by !== first && asleep.has(first) ? 1 : 0 });
    turnState = JSON.stringify(game.exportState());
    lastActivity = performance.now();
  }

  /** とちゅうの 動きを ぜんぶ 止める（引っぱり・まど・CPU の ねらい・まだ 送っていない できごと） */
  function stopTurn() {
    turnToken++;
    input.steerDrag = null;
    endPlacement();
    closeOverlay();
    cpuAim = null;
    cpuSteerTarget = -1;
    cpuCurlAim = null;
    slow = null;
    prevSnap = null;
    raidSeen = null;
    overShown = false;
    evQueue.length = 0;
  }
  /** 番の はじめの 状態に もどす */
  function rewindTurn() {
    stopTurn();
    game.importState(JSON.parse(turnState));
    clearRemote();
  }
  function clearRemote() {
    remoteView = null;
    frameBuf = [];
    clockOff = null;
    playT = null;
    remoteAt = 0;
    raidSeen = null;
    frameNo = 0;
    streamCleared = false;
  }

  /** 引きつぐ：番の はじめから、この端末が 動かす */
  function takeOver() {
    const n = Math.max(drive.try, drive.seen?.try ?? 0) + 1;
    markAsleep(drive.seen?.by ?? drive.by);
    rewindTurn();
    const t = game.turnIndex;
    setDrive({ by: online.myIndex, try: n, mine: true, auto: !game.raid.isBoss(t) });
    lastActivity = performance.now();
    updateHud();
    onTurnStart();
    sendFrame(); // すぐに 知らせる（ほかの 端末が 重ねて 引きつがない ように）
  }
  function markAsleep(i) {
    if (i >= 0 && !isGone(i)) asleep.add(i);
  }

  /** とどいた 動きを 見せるか。強い 係の 動きなら 乗りかえる */
  function acceptDriver(f) {
    const mine = { try: drive.try, by: online.myIndex };
    const cur = drive.mine ? mine : drive.seen;
    const power = (d) => d.try * 10 - d.by;
    if (f.by === online.myIndex) return false; // 自分が 送った もの
    if (cur && power(f) < power(cur)) return false;
    if (cur && f.by === cur.by && f.try === cur.try) return true; // いま 見ている 係の つづき
    if (f.try > 0 && !drive.seen) markAsleep(drive.by); // 引きつがれた ＝ もとの 係は 動いていない
    if (drive.mine) {
      // ほかの 端末が 引きついでいた：自分の 分は すてて 見る側に
      rewindTurn();
      setDrive({ by: f.by, seen: { try: f.try, by: f.by } });
      setHint('');
      updateHud();
    } else {
      if (cur) clearRemote(); // 見ていた 動きを すてて、番の はじめから 見せ直す
      cpuAim = null;
      drive.seen = { try: f.try, by: f.by };
    }
    asleep.delete(f.by);
    return true;
  }

  let wasHidden = online?.seq > 1; // 途中から 入った・画面を 閉じて いた → 「もどってきたよ」を 送る

  function checkRaid() {
    noteGone();
    const now = performance.now();
    const me = online.myIndex;
    if (!online.session.connected) lastActivity = now; // 自分の 電波が 切れている 間は、ほかの 人の 番を 引きつがない
    if (document.hidden) {
      wasHidden = true;
      return;
    }
    if (game.phase === 'over' || overShown || pendingState) return;
    if (asleep.delete(me) || wasHidden) {
      wasHidden = false;
      online.session.pushFrame({ seq: online.seq, hi: me }); // 「もどってきたよ」
    }
    const quiet = now - lastActivity;
    if (drive.mine) {
      // 自分の 番で 弾かない まま：CPU が 1回だけ 代わりに 弾く
      if (drive.auto || game.turnIndex !== me || game.phase !== 'aim' || input.drag) return;
      if (quiet > ONLINE.raidIdleSec * 1000) {
        stopTurn();
        drive.auto = true;
        lockInput();
        onTurnStart();
      } else if (quiet > (ONLINE.raidIdleSec - ONLINE.raidIdleWarnSec) * 1000 && !idleWarned) {
        idleWarned = true;
        toast(T('あと{0}秒で CPUが 代わりに 弾くよ', ONLINE.raidIdleWarnSec), '#ffd54f', 'warn');
      }
      return;
    }
    const by = drive.seen?.by ?? drive.by;
    const own = by === game.turnIndex; // 本人が 弾く 番
    const wait = own ? (isAbsent(by) ? 0 : ONLINE.raidIdleTakeoverSec) : isGone(by) ? ONLINE.raidStallGoneSec : ONLINE.raidStallSec;
    const rank = helpers().filter((i) => i !== by).indexOf(me);
    if (quiet > (wait + rank * ONLINE.raidStallStepSec) * 1000) takeOver();
  }

  if (raidOnline && game.phase !== 'over') beginDrive();

  if (online) {
    online.session.watchGame((g) => applyRemoteState(g));
    online.session.watchFrames(applyFrame);
    online.session.watchStamps(showStamp);
    // 参加者だけ見る（部屋ぜんぶを見ると、トーナメントでは ほかの試合の動きまで とどいてしまう）
    online.session.watchMembers((m) => {
      members = m || {};
    });
    const iv = setInterval(raidOnline ? checkRaid : checkTimeouts, 1000);
    timers.add(iv);
  }

  // ---- ？＝遊び方（試合は 止めない） ----
  $('help').addEventListener('click', () => {
    sfx.tap();
    openHowTo(root, { raid: game.raid?.humans || 0, boss: game.raid?.def.eraser });
  });

  // ---- やめるボタン（まちがえて押さないように2回押し） ----
  let quitArmed = false;
  $('quit').addEventListener('click', () => {
    if (quitArmed) return onQuit();
    quitArmed = true;
    $('quit').textContent = T('もう一回押すとやめる');
    later(2500, () => {
      quitArmed = false;
      $('quit').textContent = T('やめる');
    });
  });

  // ---- カメラ：大きい机の自動ズーム ＋ 落ちたときのスロー＆ズーム ----
  const ease = (t) => t * t * (3 - 2 * t);
  let baseCam = { x: 0, y: 0, zoom: 1 };

  function updateBaseCam() {
    if (!desk.autoCamera) return;
    if (input.drag || input.steerDrag) return; // 指で操作している間は動かさない
    const ac = GAME.autoCamera;
    let target = { x: 0, y: 0, zoom: 1 }; // 置く場所・相手をえらぶときは机ぜんたい
    if (!input.placement && !input.targeting) {
      const alive = currentState().erasers.filter((e) => e.alive);
      if (alive.length) {
        const xs = alive.map((e) => e.x);
        const ys = alive.map((e) => e.y);
        const m = ac.margin;
        target = renderer.fitCamera(
          Math.min(...xs) - m, Math.min(...ys) - m, Math.max(...xs) + m, Math.max(...ys) + m, ac.maxZoom,
        );
      }
    }
    const k = ac.follow;
    baseCam = {
      x: baseCam.x + (target.x - baseCam.x) * k,
      y: baseCam.y + (target.y - baseCam.y) * k,
      zoom: baseCam.zoom + (target.zoom - baseCam.zoom) * k,
    };
  }

  function updateCamera(now) {
    updateBaseCam();
    if (slow && now - slow.start > GAME.slowmo.durationMs) slow = null;
    if (!slow) {
      renderer.setCamera(baseCam.x, baseCam.y, baseCam.zoom);
      return 1;
    }
    const { durationMs: D, zoom, timeScale } = GAME.slowmo;
    const t = now - slow.start;
    const f = t < 250 ? ease(t / 250) : t > D - 300 ? ease((D - t) / 300) : 1;
    const e = posOf(slow.idx);
    const z = Math.max(zoom, baseCam.zoom * 1.4);
    renderer.setCamera(
      baseCam.x + (e.x - baseCam.x) * f,
      baseCam.y + (e.y - baseCam.y) * f,
      baseCam.zoom + (z - baseCam.zoom) * f,
    );
    return timeScale;
  }

  // ---- 物理の 1コマ（1/60秒）と 1コマの 間を なめらかに かく ----
  // 物理は 1/60秒ごとに 進むので、スロー演出（4倍スロー）では 4フレームに 1回しか 動かず カクカク して 見える。
  // 1コマ前の 位置と 今の 位置の 間を、たまった 時間の 割合（a＝0〜1）で かく。120Hz の 画面でも なめらかに なる。
  // 見せ方 だけ（物理・オンラインで 送る 中身は 変わらない）。
  function blendState(st, a) {
    if (!prevSnap || a >= 1 || a < 0) return st;
    const mix = (e, p) => {
      if (!p) return;
      if (!e.alive) {
        // 落ちている とちゅう：小さく なる 進み方も 間を うめる（1コマ前が まだ 机の 上なら 0 から）
        if (e.fallProgress == null || e.fallProgress >= 1) return;
        e.fallProgress = (p.fall ?? 0) + (e.fallProgress - (p.fall ?? 0)) * a;
      }
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      if (dx * dx + dy * dy > 6400) return; // 入れ替え・席替えなどで 一気に 動いた ときは そのまま（80px より 遠い）
      let da = e.angle - p.angle;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      e.x = p.x + dx * a;
      e.y = p.y + dy * a;
      e.angle = p.angle + da * a;
    };
    for (const e of st.erasers) mix(e, prevSnap.byPid.get(e.pid));
    for (const e of st.extras) mix(e, prevSnap.byPid.get(e.pid));
    for (const e of st.debris) mix(e, prevSnap.byPid.get(e.pid));
    if (st.pencils.length === prevSnap.pencils.length) st.pencils.forEach((pc, i) => mix(pc, prevSnap.pencils[i]));
    for (const j of st.junk) mix(j, prevSnap.junk.get(j.jid));
    return st;
  }

  // ---- ループ ----
  const STEP = PHYSICS.timeStep;
  let last = performance.now();
  let acc = 0;
  function frame(now) {
    if (destroyed) return;
    const timeScale = updateCamera(now);
    // ヒットストップの 間は 時間を ためない（止まって 見える。ゆれや 文字の 演出は ふつうの 時間で 進む）
    if (now >= hitStopUntil) acc += Math.min(now - last, 250) * timeScale;
    last = now;

    // CPU のカーブ：ねらった相手のほうへ曲げる
    const cur = game.players[game.turnIndex];
    if ((cur.type === 'cpu' || (raidOnline && isMyTurn() && drive.auto)) && game.canSteer(game.turnIndex) && cpuSteerTarget >= 0) cpuSteer(game, game.turnIndex, cpuSteerTarget);
    // カーリングの CPU の カーブ：ねらった 場所へ 寄せる（まとに 置く 手なら、行きすぎる 前に ブレーキ）
    if (cur.type === 'cpu' && cpuCurlAim && game.canSteer(game.turnIndex)) cpuSteerTo(game, game.turnIndex, cpuCurlAim.tx, cpuCurlAim.ty, !cpuCurlAim.takeout);

    if (isMyTurn()) {
      // 自分で計算する（オンラインでは、自分の番のときだけ）
      let n = 0;
      while (acc >= STEP && n < 10) {
        if (acc < STEP * 2 || n === 9) prevSnap = game.motionSnap(); // この フレームで 最後の 1コマの 前の 位置
        game.step(STEP);
        acc -= STEP;
        n++;
      }
      // オンライン：動いている間・できごとがあったときは、みんなに送る
      if (online && game.phase !== 'over') {
        const moving = game.phase !== 'aim' || evQueue.length;
        if (moving && now - lastFrameAt >= ONLINE.frameMs) {
          lastFrameAt = now;
          lastActivity = now;
          sendFrame();
        }
      }
    } else {
      acc = 0;
    }

    refreshCardBtn();
    $('hint').classList.toggle('dragging', !!input.drag); // 引っぱっている間は「ひっぱれ！」を かくす
    stageEl.classList.toggle('aiming', !!input.drag); // 引っぱっている間は 下の ボタンを かくす（強さバーと 重ならないように）
    const st = online && !isMyTurn() && (remoteView || frameBuf.length || pendingState) ? advanceRemote() : blendState(game.getState(), isMyTurn() ? acc / STEP : 1);
    if (hideWaiting) {
      // 見た目だけ（ゲームの 中身は 変えない）：弾く 場所で 待って いる 消しゴムを「いない」ことに する
      const cur = st.erasers[st.turnIndex];
      if (cur) Object.assign(cur, { alive: false, fallProgress: 1 });
    }
    st.viewer = viewerIndex; // とうめい（カード）：自分のは うすく見える
    st.online = !!online;
    // せきがえ中は、もう決めた場所を いつも見せる（さわっていないときも）
    let preview = input.preview;
    const seat = input.placement?.kind === 'seat' ? input.placement : null;
    if (seat && !preview) {
      preview = {
        kind: 'eraser', chosenOnly: true,
        chosen: seat.chosen.map((c) => {
          const o = game.pieceByPid(c.pid);
          return { x: c.x, y: c.y, angle: o.body.angle, def: o.def, size: o.size };
        }),
      };
    }
    if (seat) st.seatMoved = seat.chosen.map((c) => c.pid); // 元の場所は うすくする
    pace.tick(now); // コマが おそい 端末では 消しゴムの 立体を 軽く する
    renderer.draw(st, input.aim || cpuAim, now, preview, input.targeting?.candidates);
    replay.frame(now, st, input.aim || cpuAim, renderer.cam, renderer.flip);
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  // ---- 先攻・後攻のルーレット ----
  function showRoulette(done) {
    // 先攻・後攻：六角えんぴつを ノートの上で ころがす。まん中（上）の 面に 出た 名前が 先攻
    const ps = game.players;
    const n = ps.length;
    const winner = game.turnIndex; // ころがす前に 決まっている（オンラインでは みんな同じ）
    const nameOf = (p, i) => (online && i === online.myIndex ? T('あなた') : p.name);
    const FACE = 24; // 面 1つの 高さ（見えるのは 3面）
    // 面の ならび：0,1,2…（人数で くりかえし）。止まる面は winner の 面
    const stopIdx = n * 2 + winner;
    const passes = 11 + Math.floor(Math.random() * n); // 何面 ころがるか（毎回 少し ちがう）
    const startIdx = stopIdx + passes;
    const faces = Array.from({ length: startIdx + 3 }, (_, k) => k % n);
    const ov = openOverlay(`
      <div class="roulette-box pencil-roll">
        <div class="roulette-title">${n === 2 ? T('どっちが 先？') : T('だれが 先？')}</div>
        <div class="pr-paper">
          <div class="pr-pencil">
            <div class="pr-shadow"></div>
            <div class="pr-tip"><i></i></div>
            <div class="pr-body">
              <div class="pr-strip">${faces
                .map((i) => `<div class="pr-face" style="--c:${ps[i].color}"><span>${esc(nameOf(ps[i], i))}</span></div>`)
                .join('')}</div>
              <div class="pr-shade"></div>
            </div>
            <div class="pr-band"></div>
            <div class="pr-eraser"></div>
          </div>
        </div>
        <div class="roulette-result"></div>
      </div>`);
    const pencil = ov.querySelector('.pr-pencil');
    const strip = ov.querySelector('.pr-strip');
    const paperH = ov.querySelector('.pr-paper').clientHeight || 170;
    const endY = (paperH - FACE * 3) / 2; // まん中で 止まる
    const startY = -FACE * 3 - 10; // ノートの 上の 外から ころがってくる
    const ROLL_MS = 900; // ころがっている 時間（止まって 結果を 見せる 0.5秒と 合わせて 約1.4秒。2026-12-05 1400→900）
    // 止まる まぎわに 少し 行きすぎて もどる（えんぴつが ゆれて 止まる 感じ）
    const ease = (t) => {
      const c = 0.9;
      return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
    };
    const place = (e) => {
      const center = startIdx - passes * e; // まん中に 見えている 面
      strip.style.transform = `translateY(${-(center - 1) * FACE}px)`;
      pencil.style.transform = `translateY(${startY + (endY - startY) * Math.min(1, e)}px) rotate(${(1 - Math.min(1, e)) * -5}deg)`;
      return Math.round(center);
    };
    place(0);
    let finished = false;
    let lastFace = startIdx;
    const t0 = performance.now();
    const finish = () => {
      if (finished) return;
      finished = true;
      place(1);
      pencil.classList.add('win');
      const p = ps[winner];
      const res = ov.querySelector('.roulette-result');
      res.innerHTML = T(`{0} の 先攻！`, `<b style="color:${p.color}">${esc(nameOf(p, winner))}</b>`);
      res.classList.add('show');
      sfx.rare();
      later(500, () => {
        closeOverlay();
        done();
      });
    };
    const step = (now) => {
      if (finished) return;
      const t = Math.min(1, (now - t0) / ROLL_MS);
      const f = place(ease(t));
      if (f !== lastFace) {
        sfx.tap(); // 面が かわるたびに コトッ
        lastFace = f;
      }
      if (t < 1) requestAnimationFrame(step);
      else finish();
    };
    requestAnimationFrame(step);
    later(ROLL_MS + 300, finish); // 画面が かくれていて 動かないときも すすむ
  }

  // オンラインで、自分の席が むこうがわなら 机を180度回して、自分を手前（画面の下）にする
  if (online && online.myIndex >= 0 && game.isFarSeat(online.myIndex)) {
    renderer.flip = true;
    renderer.resize(desk);
  }

  // ---- はじめての人に 1回だけ：弾き方の ガイド（閉じたら 二度と 出さない） ----
  const GUIDE_KEY = 'keshigomu-guide-pull';
  function needGuide() {
    if (online) return false; // オンラインは 相手を 待たせないように 出さない（ほかの モードで 1回 見る）
    if (!game.players.some((p) => p.type === 'human')) return false;
    try {
      return !localStorage.getItem(GUIDE_KEY);
    } catch {
      return false;
    }
  }
  function showGuide(done) {
    const ov = openOverlay(`
      <div class="modal pull-guide">
        <div class="pg-title">${T(`はじく ときは…`)}</div>
        ${pullPicsHTML()}
        <p class="note">${T(`あとで 上の 「?」で また 見られるよ`)}</p>
        <button class="btn primary" data-act="ok">${T(`わかった！`)}</button>
      </div>`);
    ov.querySelector('[data-act=ok]').onclick = () => {
      try {
        localStorage.setItem(GUIDE_KEY, '1');
      } catch {}
      sfx.tap();
      closeOverlay();
      done();
    };
  }

  // ---- カーリングの はじめ：ルールを 3つ 読んでから ----
  function showCurlingIntro(done) {
    const steps = [
      ['curling', T('まとの 中心に 近いほど 高い 点（{0}点・{1}点・{2}点）', ...CURLING.points)],
      ['warn', T('机から 落ちたら 0点。相手のを はじき出しても いい')],
      ['trophy', T('1人 {0}こずつ 弾いて、{1}エンドの 合計で 勝負', game.curling.per, CURLING.ends)],
    ];
    const ov = openOverlay(`
      <div class="announce raid-intro curl-intro">
        <div class="announce-title">${T('消しゴムカーリング')}</div>
        <ol class="raid-steps">${steps.map(([i, t]) => `<li>${ic(i)}<span>${t}</span></li>`).join('')}</ol>
        <p class="raid-intro-note">${T('とくせいは お休み。カードは 1エンドに 1回だけ！')}</p>
        <button class="btn big primary" data-act="ok">${T('はじめる')}</button>
      </div>`);
    ov.querySelector('[data-act=ok]').onclick = () => {
      sfx.tap();
      closeOverlay();
      done();
    };
  }

  // ---- レイドの はじめ：1回目は ルールを 3つだけ 読む。2回目からは 名前だけ ----
  const RAID_KEY = 'keshigomu-guide-raid';
  function showRaidIntro(done) {
    const boss = game.raid.def;
    let first = true;
    let closed = false;
    try {
      first = !localStorage.getItem(RAID_KEY);
    } catch {}
    const steps = [
      ['fullpower', T('当てると けずれて、小さく 軽くなる')],
      ['warn', T('みんなの あとは {0}の番。赤い ところから にげよう', boss.eraser.name)],
      ['crown', T('最後は 机から 落とせば 勝ち！')],
    ];
    const ov = openOverlay(`
      <div class="announce raid-intro" style="--boss:${boss.color}">
        <canvas class="raid-boss-pic" width="540" height="375"></canvas>
        <div class="announce-title">${T('{0}が 現れた！', boss.eraser.name)}</div>
        <p class="raid-intro-note">${boss.intro}</p>
        ${
          first
            ? `<ol class="raid-steps">${steps.map(([i, t]) => `<li>${ic(i)}<span>${t}</span></li>`).join('')}</ol>
               <button class="btn big primary" data-act="ok">${T('たおしに 行く！')}</button>`
            : ''
        }
      </div>`);
    const cv = ov.querySelector('canvas');
    drawEraserPic(cv.getContext('2d'), boss.eraser, cv.width / 2, cv.height / 2 + 18, -0.08, { scale: 4.35, shadow: false });
    sfx.warn();
    // オンラインでは、読みおわるのを みんなが 待たない ように 自動で 閉じる
    if (!first || raidOnline) {
      laterTurn(first ? ONLINE.raidIntroMs : 2000, () => {
        if (closed) return; // もう ボタンで 閉じた
        closed = true;
        closeOverlay();
        done();
      });
      if (!first) return;
    }
    ov.querySelector('[data-act=ok]').onclick = () => {
      try {
        localStorage.setItem(RAID_KEY, '1');
      } catch {}
      sfx.tap();
      closed = true;
      closeOverlay();
      done();
    };
  }

  // カーリング：はじめの 説明・だれが 先かの ルーレットが 終わるまで、弾く 場所の 消しゴムは 見せない（だれが 先か わかって しまう）
  const curlFresh = !!game.curling && game.turnCount === 1 && game.time === 0;
  hideWaiting = curlFresh && game.players.length > 1;
  updateHud();
  const begin = () => {
    if (game.raid) {
      if (raidOnline && online.seq > 1) return onTurnStart(); // とちゅうから もどってきた
      showRaidIntro(() => onTurnStart());
      return;
    }
    const start = () => {
      // （説明を 読んで いる 間も ゲームの 時計は 進むので、カーリングは「はじめてか」を 先に おぼえた curlFresh で 見る）
      if (((game.turnCount === 1 && game.time === 0) || curlFresh) && game.players.length > 1) {
        // ルーレットが止まるまで、左上の「○○のばん」で答えがわからないようにする
        $('turn').textContent = T('だれが 先？');
        $('turn').style.background = '#888';
        showRoulette(() => {
          hideWaiting = false;
          updateHud();
          if (curlFresh) showCurlDeal(() => onTurnStart()); // カーリング：1エンド目の カードを 見せてから
          else onTurnStart();
        });
      } else {
        hideWaiting = false;
        onTurnStart();
      }
    };
    if (curlFresh) {
      $('turn').textContent = T('だれが 先？');
      $('turn').style.background = '#888';
      showCurlingIntro(start);
    } else start();
  };
  if (game.phase === 'over') showOver(game.result);
  else if (game.turnCount === 1 && game.time === 0 && needGuide()) {
    if (!game.raid) {
      $('turn').textContent = T('だれが 先？');
      $('turn').style.background = '#888';
    }
    showGuide(begin);
  } else begin();

  return {
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      timers.forEach((t) => {
        clearTimeout(t);
        clearInterval(t);
      });
      timers.clear();
      ro.disconnect();
      input.detach();
      online?.session.stopAll();
    },
  };
}
