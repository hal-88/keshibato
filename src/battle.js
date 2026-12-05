// 対戦画面。ロジック(Game)・描画(CanvasRenderer)・操作(FlickInput)・CPU・効果音・演出をつなぐ。
//
// オンラインのとき（online を渡す）
//   ・自分の番：自分の端末で物理を計算し、動き（stream）を少しずつ送る。番が終わったら状態をまるごと送る
//   ・ほかの人の番：自分では計算せず、とどいた動きをそのまま見せる（だから全員の画面で同じ動き・同じ演出）
//   ・通信が切れた人の番は、残っている人のうち一番前の人が「脱落」にして先へ進める

import { Game } from './logic/Game.js';
import { CanvasRenderer } from './render/CanvasRenderer.js';
import { FlickInput } from './input/FlickInput.js';
import { planCpuShot, planCpuCard, chooseCpuPiece, cpuSteer } from './ai/cpu.js';
import { GAME } from './config/game.js';
import { PHYSICS } from './config/physics.js';
import { ONLINE } from './config/online.js';
import { CARD_TYPES } from './config/cards.js';
import { cardHTML, flipCardHTML } from './ui/cardView.js';
import { ic } from './ui/icons.js';
import { sfx, isMuted, setMuted } from './audio/sfx.js';
import { collection } from './progress/collection.js';
import { packView, unpackView, packEvent, unpackEvent } from './online/viewCodec.js';
import { createReplayRecorder } from './replay/replay.js';
import { drawEraser } from './render/drawEraser.js';
import { eraserExtent } from './logic/geometry.js';
import { T } from './i18n.js';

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
]);

/**
 * @param online オンラインのとき { session, myIndex, order, seq, state, cpuOwner, spectator }
 *               cpuOwner … この端末が CPU の番も 計算して 送る（トーナメントの 人と CPU の試合）
 *               spectator … 観戦（myIndex は -1。見ているだけ）
 */
export function createBattle(root, { desk, players, onEnd, onQuit, label = '', hideCpuCards = false, online = null, firstTurn = 0 }) {
  root.innerHTML = `
    <div class="hud">
      <div class="turn-badge" data-el="turn"></div>
      <div class="hud-mid">
        <span class="turn-count" data-el="count"></span>
        <span class="sd-badge" data-el="sd">${T(`サドンデス`)}</span>
      </div>
      <div class="hud-right">
        <button class="btn small ghost" data-el="sound" aria-label="${T(`音`)}"></button>
        <button class="btn small ghost" data-el="quit">${T(`やめる`)}</button>
      </div>
    </div>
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

  const game = new Game({ desk, players, firstTurn });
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
  let slow = null; // スロー演出 { start, idx }
  let hitStopUntil = 0; // ヒットストップ：強く ぶつかった しゅんかん、この 時間まで 物理を 止める
  let prevSnap = null; // 物理の 1コマ前の 位置（コマの 間を なめらかに かく ため）
  let overlayOpen = false;
  let overShown = false;
  const flickedOnce = new Set(); // 一度でも弾いた人（はじめての人にだけ説明を出す）
  const timers = new Set();
  const later = (ms, fn) => {
    const id = setTimeout(() => {
      timers.delete(id);
      if (!destroyed) fn();
    }, ms);
    timers.add(id);
  };

  // ---- オンラインの準備 ----
  const isMyTurn = () =>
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

  // ---- 画面サイズ ----
  const ro = new ResizeObserver(() => renderer.resize(desk));
  ro.observe(canvas);
  renderer.resize(desk);

  // ---- 表示 ----
  function updateHud(text) {
    const p = game.players[game.turnIndex];
    $('turn').textContent = text || T(`{0}の番`, p.name);
    $('turn').style.background = p.color;
    $('count').innerHTML = T(`{0}ターン {1}`, label ? label + ' ' : '', game.turnCount); // label は アイコン入りの HTML
    $('sd').classList.toggle('show', game.turnCount >= GAME.suddenDeath.startTurn);
    updateEbar();
  }

  // 上の 帯：みんなの 消しゴムと 能力（タップで くわしく）
  function updateEbar() {
    $('ebar').innerHTML = game.players
      .map((p, i) => {
        const e = game.erasers[i];
        const def = e?.def || p.eraser;
        const t = def.trait;
        return `<button class="ebar-chip ${i === game.turnIndex ? 'now' : ''} ${e && !e.alive ? 'out' : ''}" data-i="${i}" style="--c:${p.color}">
            <canvas class="ebar-pic" width="76" height="56"></canvas>
            <b>${esc(p.name)}</b><span>${esc(def.name)}</span><small>${t ? `${ic('sparkle')}${esc(t.name)}` : T('とくせい なし')}</small>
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
      drawEraser(ctx, def, cv.width / 2, cv.height / 2, -0.15, { scale: k, shadow: false });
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
    box.innerHTML = `<b>${esc(def.name)}</b>${t ? `　${ic('sparkle')}${esc(t.name)}<br>${esc(t.desc)}` : T('　とくせい なし')}`;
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
    $('overlay').classList.remove('show');
    $('overlay').innerHTML = '';
  }

  // CPU（ないしょのとき）とオンラインの相手のカードは、使うまで見せない
  const isSecret = (p) => (hideCpuCards && p.type === 'cpu') || p.type === 'remote';

  // ---- ターンの始まり ----
  function onTurnStart({ again = false } = {}) {
    const p = game.players[game.turnIndex];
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
    } else if (game.extrasOf(game.turnIndex).length) {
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
      p.type === 'human' && game.canUseCard(i) && !input.placement && !input.targeting &&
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
    else {
      const r = game.useCard(i, {});
      if (!r.ok) toast(r.reason, '#ffd54f'); // たとえば「相手はガードしているよ」
    }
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
    later(cfg.thinkMs, () => {
      if (allowCard) {
        const params = planCpuCard(game, idx, cfg);
        if (params) {
          announceCard(idx, () => {
            game.useCard(idx, params);
            // じしん・せんぷうき・ぐるぐるは止まってから（resume で続き）
            if (game.phase !== 'aim' || game.turnIndex !== idx) return;
            // おかわりで新しいカードが来たら、もう一度考える（新しいカードを見せてから）
            if (game.canUseCard(idx)) later(params && game.players[idx].cardQueue?.length ? 2500 : 1200, () => runCpu(idx, p, true));
            else later(500, () => cpuShoot(idx, cfg));
          });
          return;
        }
      }
      cpuShoot(idx, cfg);
    });
  }

  function cpuShoot(idx, cfg) {
    if (game.phase !== 'aim' || game.turnIndex !== idx) return;
    chooseCpuPiece(game, idx); // パカッターが分かれていたら、弾くほうをえらぶ
    const plan = planCpuShot(game, idx, cfg);
    cpuSteerTarget = plan.target ?? -1;
    const start = performance.now();
    cpuAim = { playerIndex: idx, dirX: plan.dirX, dirY: plan.dirY, strength: 0, spin: plan.spin || 0 };
    const tick = () => {
      if (destroyed) return;
      const t = Math.min(1, (performance.now() - start) / cfg.aimShowMs);
      cpuAim.strength = plan.strength * (1 - (1 - t) * (1 - t));
      cpuAim.power = game.aimPower(idx, cpuAim.strength, plan.spin || 0);
      if (t < 1) {
        requestAnimationFrame(tick);
      } else {
        later(150, () => {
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
      say(T(`{0} もう一回！`, p.name), '#f59e0b', 24, 1600, 'extralife');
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
              ? T(`{0} ルーレット！ {1}に 出たのは…`, ic('roulette'), esc(p.name))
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
    updateHud();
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
    later(500, () => {
      if (w == null) sfx.draw();
      else if (game.players[w].type === 'human') sfx.win();
      else sfx.lose();
    });
    later(GAME.resultDelayMs, () => {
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
    online.session.writeState(online.seq, game.exportState());
    lastActivity = performance.now();
  }

  // とどいた状態（ほかの人の番が終わった）
  function applyRemoteState(g) {
    if (!g || !g.state || g.seq <= online.seq) return;
    // まだ 見せていない コマが あれば、見せ終わってから 入れる（最後に 落ちる ところが 切れないように）
    if (frameBuf.length && !document.hidden) {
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
    if (game.phase === 'over') {
      showOver(game.result);
      return;
    }
    updateHud();
    onTurnStart();
  }

  // とどいた動き（ほかの人の番）
  function applyFrame(f) {
    if (!f || isMyTurn()) return;
    // 前の 番の 状態を まだ 入れていない うちに 次の 番の コマが 来たら、先に 入れる
    if (pendingState && f.seq === pendingState.seq) {
      frameBuf = [];
      applyRemoteState(pendingState);
      if (isMyTurn()) return;
    }
    if (f.seq !== online.seq) return;
    lastActivity = performance.now();
    const at = f.at ?? Date.now();
    const off = Date.now() - at;
    if (clockOff === null || off < clockOff) clockOff = off;    frameBuf.push({ at, view: unpackView(f.view, game.getState()), ev: f.ev || [] });
  }

  // コマの できごと（音・演出）を 出す
  function playRemoteFrame(fr) {
    remoteView = fr.view;
    remoteAt = fr.at;
    for (const e of fr.ev) {
      const [name, data] = unpackEvent(e);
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
  let members = {};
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

  if (online) {
    online.session.watchGame(applyRemoteState);
    online.session.watchFrames(applyFrame);
    online.session.watchStamps(showStamp);
    // 参加者だけ見る（部屋ぜんぶを見ると、トーナメントでは ほかの試合の動きまで とどいてしまう）
    online.session.watchMembers((m) => {
      members = m || {};
    });
    const iv = setInterval(checkTimeouts, 1000);
    timers.add(iv);
  }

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
    if (cur.type === 'cpu' && game.canSteer(game.turnIndex) && cpuSteerTarget >= 0) cpuSteer(game, game.turnIndex, cpuSteerTarget);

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
    const passes = 16 + Math.floor(Math.random() * n); // 何面 ころがるか（毎回 少し ちがう）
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
    const ROLL_MS = 1400; // ころがっている 時間（止まって 結果を 見せる 0.7秒と 合わせて 約2秒）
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
      later(700, () => {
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
        </div>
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

  updateHud();
  const begin = () => {
    if (game.turnCount === 1 && game.time === 0 && game.players.length > 1) {
      // ルーレットが止まるまで、左上の「○○のばん」で答えがわからないようにする
      $('turn').textContent = T('だれが 先？');
      $('turn').style.background = '#888';
      showRoulette(() => {
        updateHud();
        onTurnStart();
      });
    } else onTurnStart();
  };
  if (game.phase === 'over') showOver(game.result);
  else if (game.turnCount === 1 && game.time === 0 && needGuide()) {
    $('turn').textContent = T('だれが 先？');
    $('turn').style.background = '#888';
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
