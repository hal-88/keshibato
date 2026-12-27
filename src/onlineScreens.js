// オンラインの画面：メニュー（なまえ・消しゴム）→ へやをつくる／あいことばで入る → まちあい室 → カード → 対戦 → 結果
// 画面の部品（screen など）は main.js からもらう。

import { DESKS, findDesk } from './config/desks.js';
import { findEraser, REGULAR_ERASERS } from './config/erasers.js';
import { drawRandomCard, findCard } from './config/cards.js';
import { GAME } from './config/game.js';
import { ONLINE } from './config/online.js';
import { RAID, BOSSES, findBoss, withBoss } from './config/raid.js';
import { raidResultView, raidPrizeHTML } from './ui/raidResult.js';
import { Game } from './logic/Game.js';
import { createBattle } from './battle.js';
import { drawEraserPreview } from './render/eraserPic.js';
import { ic } from './ui/icons.js';
import { flipCardHTML } from './ui/cardView.js';
import { collection } from './progress/collection.js';
import { sfx } from './audio/sfx.js';
import { resultActionsHTML, bindResultActions } from './replay/replayUI.js';
import { plain } from './ui/text.js';
import { rewardsHTML } from './ui/rewardView.js';
import { RoomSession, createRoom, joinRoom, getDb, isTestMode, sortedMembers, roomCapacity, hostOf, playersIn, raidRoomId, bossOf, isRaidRoom } from './online/room.js';
import { startRandomMatch } from './online/matchQueue.js';
import { rating, tierOf, ratingLabel } from './progress/rating.js';
import { makeBracket, bracketSize } from './tournament/bracket.js';
import { setupTourScreens } from './tourScreens.js';
import { isCrazyGames } from './platform.js';
import { T } from './i18n.js';


const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/**
 * @param ui main.js の部品 { screen, whenFonts, showTitle, showModeSelect, showRaidMenu, showEraserSelect, confetti, setBattle }
 */
// オンラインの 名前に 入れられない 文字：数字・@・URL の 記号（電話番号・SNS・サイトを 名前に 書いて 連絡先を 知らせない ため）
const NAME_BLOCK = /[0-9０-９@＠:：/／.．。#＃]/g;
export const cleanOnlineName = (s) => String(s || '').replace(NAME_BLOCK, '');

export function setupOnline(ui) {
  const { screen, whenFonts } = ui;
  const st = {
    name: '',
    eraserId: null,
    deskId: DESKS[0].id,
    raidOnly: false, // 「みんなで レイド」から 来た とき：メニューは レイドの 部屋を 作る・合言葉で 入る だけ
  };
  try {
    st.name = cleanOnlineName(localStorage.getItem('keshigomu-online-name'));
  } catch {
    /* なくてもよい */
  }

  // トーナメントの画面（待合室から スタートしたら こちらへ）
  const tours = setupTourScreens(ui, {
    showLobby: (session) => showLobby(session),
    showMenu: (msg) => showMenu(msg),
  });

  // ---------- 招待リンク（LINE などで 送る。タップすると その部屋に 入れる） ----------
  function inviteUrl(code) {
    const u = new URL(location.href);
    const keep = u.searchParams.has('local'); // テストモードは そのまま
    u.search = '';
    u.hash = '';
    u.searchParams.set('room', code);
    if (keep) u.searchParams.set('local', '');
    return u.toString().replace('local=', 'local');
  }
  async function shareInvite(code, el) {
    const url = inviteUrl(code);
    const text = T(`消しゴムバトルで あそぼう！ 合言葉は {0}。リンクを タップすると 部屋に 入れるよ`, code);
    if (navigator.share) {
      try {
        await navigator.share({ title: T('消しゴムバトル'), text, url });
        return;
      } catch (e) {
        if (e?.name === 'AbortError') return;
      }
    }
    // 共有メニューが ない 端末：リンクを コピー
    const ov = document.createElement('div');
    ov.className = 'overlay fixed show';
    ov.innerHTML = `<div class="modal invite-modal">
        <div class="invite-head">${T(`{0} 友だちを さそう`, ic('mail'))}</div>
        <p class="note">${T(`このリンクを 送ると、タップするだけで 部屋に 入れるよ`)}</p>
        <input class="invite-url" readonly value="${esc(url)}">
        <div class="row">
          <button class="btn primary" data-act="copy">${T(`リンクを コピー`)}</button>
          <button class="btn ghost" data-act="close">${T(`閉じる`)}</button>
        </div>
      </div>`;
    el.appendChild(ov);
    ov.addEventListener('click', (e) => {
      if (e.target === ov || e.target.closest('[data-act=close]')) ov.remove();
    });
    ov.querySelector('[data-act=copy]').onclick = async (e) => {
      const btn = e.currentTarget;
      try {
        await navigator.clipboard.writeText(`${text}\n${url}`);
      } catch {
        const inp = ov.querySelector('.invite-url');
        inp.select();
        document.execCommand?.('copy');
      }
      btn.textContent = T('コピーしたよ！');
    };
  }

  const testBadge = () =>
    isTestMode()
      ? T('<p class="test-badge">テストモード：このパソコンの 別のタブと 対戦できるよ（Firebase の設定前）</p>')
      : '';

  // ---------- メニュー ----------
  function showMenu(message = '', opts = {}) {
    const owned = collection.ownedErasers();
    if (!st.eraserId || !collection.owns(st.eraserId)) st.eraserId = owned[0].id;
    const eraser = findEraser(st.eraserId);
    const invite = st.inviteCode;
    const raidOnly = st.raidOnly && !invite;
    const el = screen(
      `<h2 class="head">${raidOnly ? `${ic('crown')} ${T('みんなで レイド')}` : T(`{0} オンライン`, ic('globe'))}</h2>
       ${testBadge()}
       ${invite ? `<div class="invite-banner">${T(`{0} 合言葉`, ic('mail'))} <b>${esc(invite)}</b> ${T(`の 部屋に さそわれたよ！`)}<br><small>${T(`名前を 入れて「この部屋に 入る」を 押してね`)}</small></div>` : ''}
       <div class="online-card">
         <label class="online-label">${T(`名前（ニックネーム・{0}文字まで）`, ONLINE.nameMaxLength)}
           <input class="slot-name online-name" maxlength="${ONLINE.nameMaxLength}" value="${esc(st.name)}" autocomplete="off" enterkeyhint="done">
         </label>
         <p class="note warn">${T(`{0} 本当の名前（本名）は 入れないでね`, ic('warn'))}</p>
         <div class="online-eraser">
           <canvas class="online-eraser-cv"></canvas>
           <div><small>${T(`使う消しゴム`)}</small><br><b>${eraser.name}</b></div>
           <button class="btn small" data-act="eraser">${T(`変える`)}</button>
         </div>
       </div>
       ${message ? `<p class="error-msg">${esc(message)}</p>` : ''}
       ${opts.offerCpu ? `<button class="btn big primary" data-act="toCpu">${T(`{0} CPUと 対戦する`, ic('robot'))}</button>` : ''}
       ${invite
           ? `<div class="row">
                <button class="btn big primary" data-act="joinInvite">${T(`この部屋に 入る`)}</button>
              </div>
              <button class="btn ghost" data-act="noInvite">${T(`ほかの 遊び方`)}</button>`
           : raidOnly
             ? `<div class="online-modes">
                <button class="om-tile om-create" data-act="createRaid"><span class="om-icon">${ic('house')}</span><b>${T(`部屋を 作る`)}</b><small>${T(`友だちと 2〜4人`)}</small></button>
                <button class="om-tile om-join" data-act="join"><span class="om-icon">${ic('keys')}</span><b>${T(`合言葉で 入る`)}</b><small>${T(`数字を 入れる`)}</small></button>
              </div>
              <button class="btn ghost" data-act="back">${T(`戻る`)}</button>`
             : `<div class="online-modes">
                <button class="om-tile om-random" data-act="random"><span class="om-rate">${ic(tierOf(rating.get()).icon)} ${rating.get()}</span><span class="om-icon">${ic('dice')}</span><b>${T(`ランダムマッチ`)}</b><small>${T(`だれかと 1対1`)}</small></button>
                <button class="om-tile om-create" data-act="create"><span class="om-icon">${ic('house')}</span><b>${T(`部屋を 作る`)}</b><small>${T(`友だちと 2〜4人`)}</small></button>
                <button class="om-tile om-join" data-act="join"><span class="om-icon">${ic('keys')}</span><b>${T(`合言葉で 入る`)}</b><small>${T(`数字を 入れる`)}</small></button>
                <button class="om-tile om-tour" data-act="createTour"><span class="om-icon">${ic('trophy')}</span><b>${T(`トーナメント`)}</b><small>${T(`16人まで（CPUも）`)}</small></button>
                <button class="om-tile om-raid" data-act="createRaid"><span class="om-icon">${ic('crown')}</span><span class="om-text"><b>${T(`レイドの 部屋を 作る`)}</b><small>${T(`2〜4人で 力を合わせて 巨大ボスに いどむ`)}</small></span></button>
              </div>
              <button class="btn ghost" data-act="back">${T(`戻る`)}</button>`}`,
    );
    whenFonts(() => drawEraserPreview(el.querySelector('.online-eraser-cv'), eraser));
    // ランダムマッチで 相手が 来なかった とき：その まま CPU戦へ（待たせない）
    el.querySelector('[data-act=toCpu]')?.addEventListener('click', () => ui.startCpu());
    const nameInput = el.querySelector('.online-name');
    const onName = (e) => {
      if (e?.isComposing) return; // 日本語の 変換中は さわらない（変換が おわってから 直す）
      const clean = cleanOnlineName(nameInput.value);
      if (clean !== nameInput.value) nameInput.value = clean; // 数字・@ などは 入らない
      st.name = clean;
      try {
        localStorage.setItem('keshigomu-online-name', st.name);
      } catch {
        /* なくてもよい */
      }
    };
    nameInput.addEventListener('input', onName);
    nameInput.addEventListener('compositionend', () => onName());
    nameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') nameInput.blur();
    });
    const needName = () => {
      if (st.name.trim()) return true;
      showMenu(T('名前を 入れてね'));
      return false;
    };
    el.querySelector('[data-act=eraser]').onclick = () =>
      ui.showEraserSelect({
        title: T('オンラインで 使う消しゴム'),
        selectedId: st.eraserId,
        goLabel: T('これにする'),
        onPick: (id) => {
          st.eraserId = id;
          showMenu();
        },
        onBack: () => showMenu(),
      });
    // さそわれた 部屋に 入る
    el.querySelector('[data-act=joinInvite]')?.addEventListener('click', async () => {
      if (!needName()) return;
      const code = st.inviteCode;
      try {
        loading(T('部屋を 探しているよ…'));
        await joinRoom(code, { name: st.name, eraserId: st.eraserId, wins: collection.tournamentWins() });
        st.inviteCode = null;
        await openLobby(code);
      } catch (err) {
        st.inviteCode = null;
        showMenu(T(`{0}（合言葉 {1}）`, errorText(err), code));
      }
    });
    el.querySelector('[data-act=noInvite]')?.addEventListener('click', () => {
      st.inviteCode = null;
      showMenu();
    });
    if (invite) return;
    const makeRoom = async (deskId) => {
      if (!needName()) return;
      try {
        loading(T('部屋を 作っているよ…'));
        const code = await createRoom({ name: st.name, eraserId: st.eraserId, deskId, wins: collection.tournamentWins() });
        await openLobby(code);
      } catch (err) {
        showMenu(errorText(err));
      }
    };
    el.querySelector('[data-act=createRaid]').onclick = () => makeRoom(raidRoomId());
    el.querySelector('[data-act=join]').onclick = () => {
      if (needName()) showJoin();
    };
    el.querySelector('[data-act=back]').onclick = raidOnly ? ui.showRaidMenu : ui.showModeSelect;
    if (raidOnly) return;
    el.querySelector('[data-act=create]').onclick = () => makeRoom(st.deskId);
    el.querySelector('[data-act=createTour]').onclick = async () => {
      if (!needName()) return;
      try {
        loading(T('トーナメントの 部屋を 作っているよ…'));
        const code = await createRoom({ name: st.name, eraserId: st.eraserId, deskId: st.deskId, mode: 'tournament', wins: collection.tournamentWins() });
        await openLobby(code);
      } catch (err) {
        showMenu(errorText(err));
      }
    };
    // ランダムマッチは 名前なしでも OK（相手には「相手」としか 出ない ので）
    el.querySelector('[data-act=random]').onclick = () => showRandomSearch();
  }

  function errorText(err) {
    const m = String(err?.message || err);
    if (/permission|PERMISSION/i.test(m)) return T('通信が 許されていないよ（Firebase のルールを 確かめてね）');
    if (/network|offline|Failed to fetch/i.test(m)) return T('インターネットに つながっていないみたい');
    return m;
  }

  function loading(text) {
    screen(`<div class="loading"><div class="spinner"></div><p>${text}</p></div>`);
  }

  // ---------- あいことばを入れる ----------
  function showJoin(message = '') {
    let code = '';
    const el = screen(
      `<h2 class="head">${T(`合言葉を 入れてね`)}</h2>
       ${testBadge()}
       <div class="code-display" data-el="code"></div>
       ${message ? `<p class="error-msg">${esc(message)}</p>` : ''}
       <div class="keypad">
         ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 'del', 0, 'OK']
           .map((k) => `<button class="key ${typeof k === 'number' ? '' : 'fn'}" data-k="${k}">${k === 'del' ? T('消す') : k}</button>`)
           .join('')}
       </div>
       <button class="btn ghost" data-act="back">${T(`戻る`)}</button>`,
    );
    const disp = el.querySelector('[data-el=code]');
    const render = () => {
      disp.innerHTML = Array.from({ length: ONLINE.codeDigits }, (_, i) => `<span>${code[i] ?? ''}</span>`).join('');
    };
    render();
    const submit = async () => {
      if (code.length !== ONLINE.codeDigits) return;
      try {
        loading(T('部屋を 探しているよ…'));
        await joinRoom(code, { name: st.name, eraserId: st.eraserId, wins: collection.tournamentWins() });
        await openLobby(code);
      } catch (err) {
        showJoin(errorText(err));
      }
    };
    el.querySelectorAll('.key').forEach((b) => {
      b.onclick = () => {
        const k = b.dataset.k;
        if (k === 'del') code = code.slice(0, -1);
        else if (k === 'OK') return submit();
        else if (code.length < ONLINE.codeDigits) code += k;
        render();
        if (code.length === ONLINE.codeDigits) submit();
      };
    });
    el.querySelector('[data-act=back]').onclick = () => showMenu();
  }

  // ---------- まちあい室 ----------
  async function openLobby(code) {
    const session = await RoomSession.open(code);
    showLobby(session);
  }

  function showLobby(session) {
    tours.leaveAll(); // トーナメントから もどったとき
    const el = screen(
      `<h2 class="head" data-el="title">${T(`待合室`)}</h2>
       ${testBadge()}
       <div class="lobby-code">
         <small>${T(`合言葉`)}</small>
         <div class="big-code">${session.code}</div>
         <small>${T(`この 数字を 友だちに 教えてね`)}</small>
       </div>
       <div class="lobby-members" data-el="members"></div>
       <div class="lobby-desk" data-el="desk"></div>
       <p class="note" data-el="status"></p>
       <div class="row">
         <button class="btn ghost" data-act="leave">${T(`部屋を 出る`)}</button>
         <button class="btn" data-act="changeEraser">${T(`消しゴムを 変える`)}</button>
         ${isCrazyGames() ? '' : `<button class="btn" data-act="invite">${T(`{0} 友だちを さそう`, ic('mail'))}</button>`}
         <button class="btn big primary hidden" data-act="start">${T(`スタート！`)}</button>
       </div>`,
      'lobby-screen',
    );
    const $ = (n) => el.querySelector(`[data-el=${n}]`);
    el.querySelector('[data-act=invite]')?.addEventListener('click', () => shareInvite(session.code, el)); // CrazyGames 版は さそう ボタンなし（リンクが サイトの 中の 住所に なって 開けない）
    let room = null;
    let gone = false;
    let starting = false;

    const stopWatch = session.watchRoom((r) => {
      if (gone) return;
      room = r;
      if (!room || !room.meta) {
        gone = true;
        session.stopAll();
        showMenu(T('部屋が なくなったよ'));
        return;
      }
      // トーナメントが はじまったら、トーナメント表へ
      if (room.meta.status === 'tournament' && room.tour?.tid && room.tour.tid !== session.lastTid) {
        gone = true;
        stopWatch();
        session.lastTid = room.tour.tid;
        tours.enter(session);
        return;
      }
      // 対戦がはじまったら、カードの画面へ（前の試合とまちがえないように gid でたしかめる）
      if (room.meta.status === 'playing' && room.game?.gid && room.game.gid !== session.lastGid) {
        gone = true;
        stopWatch();
        session.lastGid = room.game.gid;
        showDeal(session, room);
        return;
      }
      renderLobby();
    });

    function renderLobby() {
      const members = sortedMembers(room);
      const hostUid = hostOf(room)?.uid;
      const amHost = hostUid === session.uid;
      const isTour = room.meta.mode === 'tournament';
      const boss = bossOf(room.meta); // レイドの 部屋なら ボス
      const cap = roomCapacity(room.meta);
      el.classList.toggle('tour-lobby', isTour);
      $('title').textContent = isTour ? T('トーナメントの 待合室') : boss ? T('レイドの 待合室') : T('待合室');
      $('members').innerHTML = members
        .map(
          (m, i) => `
          <div class="lobby-member ${m.online === false ? 'offline' : ''}" style="--c:${GAME.playerColors[i] || '#999'}">
            <canvas data-id="${esc(m.eraserId)}"></canvas>
            <div class="lm-name">${m.uid === hostUid ? `${ic('crown')} ` : ''}${esc(m.name)}${m.wins ? ` <span class="name-trophy">${ic('trophy')}${m.wins}</span>` : ''}${m.uid === session.uid ? T(' <small>（あなた）</small>') : ''}</div>
            <div class="lm-eraser">${esc(findEraser(m.eraserId)?.name || '')}</div>
          </div>`,
        )
        .join('') + Array.from({ length: Math.max(0, (isTour ? Math.min(cap, members.length <= 8 ? 8 : 16) : cap) - members.length) }, () => `<div class="lobby-member empty">${isTour ? `${ic('robot')} CPU` : T('空き')}</div>`).join('');
      whenFonts(() =>
        $('members').querySelectorAll('canvas').forEach((c) => {
          const d = findEraser(c.dataset.id);
          if (d) drawEraserPreview(c, d);
        }),
      );
      const deskId = room.meta.deskId;
      if (isTour) {
        const size = bracketSize(members.length);
        $('desk').innerHTML = `<b>${T(`{0}人`, members.length)}</b> → <b>${T(`{0}人制`, size)}</b> ${T(`トーナメント（CPU {0}人）`, size - members.length)}<br><small>${T(`机は 試合ごとに ランダム。9人から 16人制になるよ`)}</small>`;
      } else if (boss) {
        // 机は えらべない（巨人の机）。だれと 戦うかと、人数で かわる 体力を 見せる。
        // 王かんの人は、自分が もう 出している ボスの 中から えらべる
        const picks = amHost ? BOSSES.filter((b) => b.id === boss.id || collection.bossOpen(b.id)) : [];
        const n = Math.max(playersIn(room).length, ONLINE.minPlayers);
        $('desk').innerHTML = `<div class="lobby-boss"><canvas></canvas><div><small>${T(`みんなで いどむ 相手`)}</small><b>${boss.eraser.name}</b><span>${T(`体力 {0}（{1}人の とき）`, boss.hp[n], n)}</span></div></div>
          ${picks.length > 1 ? `<small>${T(`ボス（タップで 変えられる）`)}</small><div class="desk-pick">${picks.map(
            (b) => `<button class="desk-pick-btn ${b.id === boss.id ? 'on' : ''}" data-id="${raidRoomId(b)}">${b.eraser.name}</button>`,
          ).join('')}</div>` : ''}`;
        whenFonts(() => drawEraserPreview($('desk').querySelector('canvas'), boss.eraser, -0.06));
      } else $('desk').innerHTML = amHost
        ? `<small>${T(`机（タップで 変えられる）`)}</small><div class="desk-pick">${DESKS.map(
            (d) => `<button class="desk-pick-btn ${d.id === deskId ? 'on' : ''}" data-id="${d.id}">${d.name}</button>`,
          ).join('')}</div>`
        : `<small>${T(`机`)}</small><div><b>${findDesk(deskId)?.name || ''}</b></div>`;
      $('desk').querySelectorAll('.desk-pick-btn').forEach((b) => {
        b.onclick = () => !starting && session.setDesk(b.dataset.id);
      });
      const ready = playersIn(room).length;
      const enough = ready >= ONLINE.minPlayers;
      void cap;
      const startBtn = el.querySelector('[data-act=start]');
      startBtn.classList.toggle('hidden', !amHost);
      startBtn.disabled = !enough || starting;
      $('status').textContent = amHost
        ? enough
          ? ready < members.length
            ? T('通信が 切れている人は 入らずに 始まるよ')
            : T('みんな そろったら スタートを 押してね')
          : T('友だちが 入ってくるのを 待ってね')
        : T('王かんの人が スタートを 押すのを 待ってね');
    }

    el.querySelector('[data-act=start]').onclick = async () => {
      if (!room || starting) return;
      starting = true;
      renderLobby();
      try {
        if (room.meta.mode === 'tournament') {
          await startTournament(session, room);
          return;
        }
        await startMatch(session, room);
      } catch (err) {
        starting = false;
        $('status').textContent = errorText(err);
      }
    };
    el.querySelector('[data-act=leave]').onclick = async () => {
      gone = true;
      await session.leave();
      showMenu();
    };

    // まちあい室のまま、消しゴムをえらびなおす（スタートされたら、そのままカードの画面へ進む）
    el.querySelector('[data-act=changeEraser]').onclick = () => {
      const owned = collection.ownedErasers();
      const ov = document.createElement('div');
      ov.className = 'overlay fixed show';
      ov.innerHTML = `
        <div class="modal eraser-picker">
          <div class="detail-name">${T(`使う消しゴムを 選んでね`)}</div>
          <div class="picker-grid">
            ${owned
              .map(
                (e) => `
              <button class="picker-item r-${e.rarity || 'normal'} ${e.id === st.eraserId ? 'on' : ''}" data-id="${e.id}">
                <canvas></canvas>
                <span>${collection.isFavorite(e.id) ? '★' : ''}${e.name}</span>
              </button>`,
              )
              .join('')}
          </div>
          <button class="btn" data-act="close">${T(`閉じる`)}</button>
        </div>`;
      el.appendChild(ov);
      whenFonts(() =>
        ov.querySelectorAll('.picker-item').forEach((b) => drawEraserPreview(b.querySelector('canvas'), findEraser(b.dataset.id))),
      );
      ov.addEventListener('click', (ev) => {
        const item = ev.target.closest('.picker-item');
        if (item) {
          st.eraserId = item.dataset.id;
          session.updateMe({ eraserId: st.eraserId }); // みんなの まちあい室にも すぐ反映される
          sfx.tap();
          ov.remove();
          return;
        }
        if (ev.target === ov || ev.target.closest('[data-act=close]')) ov.remove();
      });
    };
  }

  /** 対戦を はじめる（部屋を 作った人）：ならび順・カード・最初の状態を 部屋に 書く */
  async function startMatch(session, room) {
    const boss = bossOf(room.meta);
    const raid = !!boss;
    const members = playersIn(room).slice(0, ONLINE.maxPlayers);
    const order = members.map((m) => m.uid);
    const players = members.map((m, i) => ({
      name: m.name,
      type: 'remote',
      eraser: findEraser(m.eraserId) || findEraser('white-standard'),
      color: GAME.playerColors[i],
      card: drawRandomCard(raid ? RAID.bannedCards : [], members.length),
    }));
    // 先攻は へやを作った人の端末で決めて、みんなに送る（ルーレットは みんな同じ結果になる）
    // レイドは 部屋に 入った 順で、最後に ボス（order に ボスは 入れない。番号は order.length）
    const firstTurn = raid ? 0 : Math.floor(Math.random() * players.length);
    const game = raid
      ? new Game({ desk: findDesk(RAID.deskId), players: withBoss(players, boss.id), firstTurn, raid })
      : new Game({ desk: findDesk(room.meta.deskId), players, firstTurn });
    await session.start(order, game.exportState());
  }

  // ---------- 🎲 ランダムマッチ ----------
  let searching = null; // さがしている 間の { cancel }
  function showRandomSearch() {
    searching?.cancel(); // 前の 相手さがしが 残って いたら やめる（2つ 同時に 動かさない）
    const el = screen(
      `<h2 class="head">${T(`{0} ランダムマッチ`, ic('dice'))}</h2>
       ${testBadge()}
       <div class="loading random-search"><div class="spinner"></div>
         <p>${T(`相手を さがしているよ…`)}</p>
         <p class="random-left" data-el="left">${ONLINE.randomWaitSec}</p>
       </div>
       <p class="rate-now">${T(`あなたの レート：`)}<b>${ratingLabel(rating.get())}</b></p>
       <p class="note">${T(`相手の 名前は 出ないよ（「相手」と 出る）。スタンプだけ 送れるよ`)}<br>${T(`対戦の とちゅうで やめると 負けに なるよ`)}</p>
       <button class="btn ghost" data-act="cancel">${T(`やめる`)}</button>`,
    );
    const left = el.querySelector('[data-el=left]');
    searching = startRandomMatch({
      name: st.name.trim() || T('ゲスト').slice(0, ONLINE.nameMaxLength), // 名前が 空なら「ゲスト」（ルールで 1文字 以上 いる）
      eraserId: st.eraserId,
      wins: collection.tournamentWins(),
      onTick: (sec) => {
        left.textContent = sec;
      },
      onMatched: ({ code, host }) => {
        searching = null;
        openRandomRoom(code, host);
      },
      onTimeout: () => {
        searching = null;
        showMenu(T('今は 相手が いないよ。また ためしてね'), { offerCpu: true });
      },
      onError: (err) => {
        searching = null;
        showMenu(errorText(err));
      },
    });
    el.querySelector('[data-act=cancel]').onclick = async () => {
      const s = searching;
      searching = null;
      showMenu();
      await s?.cancel();
    };
  }

  /** 相手が 見つかった：少し 見せてから 自動で はじめる（部屋を 作った人が スタートする） */
  async function openRandomRoom(code, host) {
    const session = await RoomSession.open(code);
    session.random = true;
    session.updateMe({ rating: rating.get() }).catch(() => {});
    const el = screen(
      `<h2 class="head">${T(`{0} 相手が 見つかった！`, ic('dice'))}</h2>
       <div class="vs online-vs random-vs" data-el="vs"></div>
       <p class="note" data-el="status">${T(`まもなく スタート！`)}</p>`,
    );
    const $ = (n) => el.querySelector(`[data-el=${n}]`);
    let done = false;
    let drawn = false;
    let started = false;
    const startAt = Date.now() + ONLINE.randomStartMs;
    const finish = (msg) => {
      if (done) return;
      done = true;
      clearTimeout(giveUp);
      session.leave();
      showMenu(msg);
    };
    // 相手が いなくなって はじまらない ときは あきらめる
    const giveUp = setTimeout(
      () => finish(T('相手が いなくなったよ。もう一度 さがしてね')),
      ONLINE.randomStartMs + ONLINE.randomJoinWaitSec * 1000,
    );
    session.watchRoom(async (room) => {
      if (done) return;
      if (!room?.meta) {
        finish(T('相手が いなくなったよ。もう一度 さがしてね'));
        return;
      }
      if (room.meta.status === 'playing' && room.game?.gid && room.game.gid !== session.lastGid) {
        done = true;
        clearTimeout(giveUp);
        session.stopAll();
        session.lastGid = room.game.gid;
        showDeal(session, room);
        return;
      }
      const members = sortedMembers(room);
      const vsKey = members.map((m) => `${m.uid}:${m.rating ?? ''}`).join(',');
      if (members.length >= 2 && drawn !== vsKey) {
        drawn = vsKey; // 相手の レートが あとから とどいたら かきなおす
        $('vs').innerHTML = members
          .slice(0, 2)
          .map(
            (m, i) => `${i ? '<div class="vs-mark">VS</div>' : ''}
            <div class="vs-side">
              <canvas class="vs-eraser small" data-id="${esc(m.eraserId)}"></canvas>
              <div class="vs-name"><b style="color:${GAME.playerColors[i]}">${m.uid === session.uid ? esc(m.name) + T('（あなた）') : T('相手')}</b><br>${esc(findEraser(m.eraserId)?.name || '')}<br><span class="vs-rate">${ratingLabel(m.uid === session.uid ? rating.get() : typeof m.rating === 'number' ? m.rating : ONLINE.rating.start)}</span></div>
            </div>`,
          )
          .join('');
        whenFonts(() =>
          $('vs').querySelectorAll('canvas').forEach((c) => drawEraserPreview(c, findEraser(c.dataset.id) || findEraser('white-standard'))),
        );
      }
      // 部屋を 作った人が、少し 待ってから スタート
      if (host && !started && members.length >= 2 && room.meta.status === 'lobby') {
        started = true;
        await new Promise((r) => setTimeout(r, Math.max(0, startAt - Date.now())));
        if (done) return;
        try {
          // 待っている 間に 相手が ぬけていたら はじめない（1人だけの 対戦に ならないように）
          const now = await session.db.get(`rooms/${session.code}`);
          if (done) return;
          if (sortedMembers(now).length < 2) {
            finish(T('相手が いなくなったよ。もう一度 さがしてね'));
            return;
          }
          await startMatch(session, now);
        } catch (err) {
          finish(errorText(err));
        }
      }
    });
  }

  /** トーナメントを はじめる（まとめ役）：表を作って 部屋に書く */
  async function startTournament(session, room) {
    const members = sortedMembers(room).slice(0, ONLINE.tournamentMaxPlayers);
    const humans = members.map((m) => ({
      name: m.name,
      type: 'human',
      uid: m.uid,
      wins: m.wins || 0,
      eraserId: findEraser(m.eraserId) ? m.eraserId : 'white-standard',
    }));
    // CPU は みんな ちがう消しゴム（人と同じものも さける）
    const used = new Set(humans.map((h) => h.eraserId));
    const pool = REGULAR_ERASERS.filter((e) => !used.has(e.id));
    const makeCpu = (k) => {
      const e = pool.splice(Math.floor(Math.random() * pool.length), 1)[0] || REGULAR_ERASERS[k % REGULAR_ERASERS.length];
      return { name: `CPU${k + 1}`, type: 'cpu', eraserId: e.id };
    };
    const br = makeBracket(humans, makeCpu, bracketSize(humans.length));
    const tid = Math.random().toString(36).slice(2, 10);
    const cup = T(`{0}杯`, members[0]?.name || T('オンライン')); // 大会の名前（部屋を作った人の名前）
    await session.startTournament({ tid, cup, size: br.size, entries: br.entries, rounds: br.rounds, at: session.db.now() });
  }

  // ---------- カードをくばる（自分のカードだけ見える） ----------
  function playersFrom(session, room, g) {
    const members = room.members || {};
    const players = g.order.map((uid, i) => {
      const piece = g.state.pieces.find((p) => p.pi === i && !p.extra);
      return {
        // ランダムマッチでは 相手の 名前は 出さない（知らない人なので）
        name: room.meta?.random && uid !== session.uid ? T('相手') : members[uid]?.name || '？',
        type: uid === session.uid ? 'human' : 'remote',
        eraser: findEraser(piece?.defId) || findEraser('white-standard'),
        color: GAME.playerColors[i],
        card: findCard(g.state.players[i]?.cardId) || null,
      };
    });
    if (!isRaidRoom(room.meta)) return players;
    // ボスは 試合の 中身から 見る（待合室の 設定が あとで 変わっても ずれない）
    const boss = findBoss(g.state.pieces.find((p) => p.pi === g.order.length && !p.extra)?.defId) || bossOf(room.meta);
    return withBoss(players, boss.id);
  }

  /** ランダムマッチの レート：先に「負け」で 計算（rating.begin は 同じ 試合なら 何もしない） */
  function beginRating(session, room, g) {
    if (!g?.gid) return;
    const opp = g.order.find((u) => u !== session.uid);
    rating.begin(g.gid, room.members?.[opp]?.rating);
  }

  function showDeal(session, room) {
    const g = room.game;
    const myIndex = g.order.indexOf(session.uid);
    if (myIndex < 0) {
      showMenu(T('この 対戦には 入れなかったよ（間に合わなかった）'));
      return;
    }
    const players = playersFrom(session, room, g);
    // ランダムマッチ：カードの 画面に 来た ときから「負け」で 計算しておく（ここで やめても 負け。レートから にげられない ように）
    if (session.random) beginRating(session, room, g);
    const raid = isRaidRoom(room.meta);
    collection.markSeen(players.filter((p) => !p.boss).map((p) => p.eraser.id));
    const mine = players[myIndex];
    const isNew = mine.card && !collection.hasSeenCard(mine.card.id);
    if (mine.card) collection.markCardsSeen([mine.card.id]);

    const el = screen(
      `<div class="streak-head">
         <span class="streak-round">${raid ? `${ic('crown')} ${T('レイドバトル')}` : T(`{0} オンライン 対戦`, ic('globe'))}</span>
         <div class="vs online-vs">
           ${players
             .map(
               (p, i) => `
             ${raid ? (p.boss ? '<div class="vs-mark">VS</div>' : '') : i ? '<div class="vs-mark">VS</div>' : ''}
             <div class="vs-side">
               <canvas class="vs-eraser small" data-id="${p.eraser.id}"></canvas>
               <div class="vs-name" style="color:${p.color}"><b style="color:${p.color}">${esc(p.name)}</b>${p.boss ? '' : `<br>${p.eraser.name}`}</div>
             </div>`,
             )
             .join('')}
         </div>
       </div>
       <h2 class="head">${T(`能力カード`)}</h2>
       <p class="deal-note">${raid ? T('ボスを けずったり、仲間を 助けたり できるよ') : T(`相手のカードは 内緒。使うまで 分からないよ`)}</p>
       <div class="deal n2">
         <div class="deal-slot">
           <div class="deal-name" style="background:${mine.color}">${T(`あなた`)}</div>
           ${mine.card ? flipCardHTML(mine.card, '', { isNew }) : ''}
         </div>
       </div>
       <button class="btn big primary hidden" data-act="go">${T(`戦う！`)}</button>`,
      'deal-screen',
    );
    whenFonts(() => el.querySelectorAll('.vs-eraser').forEach((c) => drawEraserPreview(c, findBoss(c.dataset.id)?.eraser || findEraser(c.dataset.id))));
    const flip = el.querySelector('.flip');
    const go = el.querySelector('[data-act=go]');
    const open = () => {
      if (!flip || flip.classList.contains('open')) return;
      flip.classList.add('open');
      sfx.flip();
      if (mine.card.rarity !== 'normal') setTimeout(() => sfx.rare(), 350);
      if (isNew) setTimeout(() => sfx.card(), 450);
      go.classList.remove('hidden');
    };
    flip?.addEventListener('click', open);
    const t = setTimeout(open, 900);
    if (!flip) go.classList.remove('hidden');
    go.onclick = async () => {
      clearTimeout(t);
      // おしたときの いちばん新しい状態から はじめる（もう だれかが弾いているかもしれない）
      const latest = (await session.db.get(`rooms/${session.code}/game`)) || g;
      const r2 = (await session.db.get(`rooms/${session.code}`)) || room;
      startBattle(session, r2, latest, myIndex);
    };
  }

  // ---------- 対戦 ----------
  function startBattle(session, room, g, myIndex) {
    const players = playersFrom(session, room, g);
    if (session.random) beginRating(session, room, g); // カードの 画面で もう 始めている（同じ 試合は 2回 数えない）
    const raid = isRaidRoom(room.meta);
    const el = screen('', 'battle-screen');
    ui.setBattle(
      createBattle(el, {
        desk: findDesk(raid ? RAID.deskId : room.meta.deskId),
        players,
        raid,
        label: `${ic('globe')}`,
        online: { session, myIndex, order: g.order, seq: g.seq, state: g.state, gid: g.gid, members: room.members },
        onEnd: (result, ps) => showResult(session, result, ps, myIndex),
        onQuit: async () => {
          await session.leave();
          ui.showTitle();
        },
      }),
    );
  }

  // ---------- 結果 ----------
  function showRaidResult(session, result, players, myIndex) {
    const R = result.raid;
    const reward = collection.finishMatch({ won: R.win }); // ふつうの オンラインと 同じ：5戦ごとの チケットに 数える
    // 勝ったら みんなの 端末に かけら（同じ 試合を 2回 見ても 1回だけ 数える）
    const prize = R.win ? collection.winRaid(players.find((p) => p.boss).eraser.id, session.lastGid) : null;
    const view = raidResultView(result, players, {
      myIndex,
      extra: (prize ? raidPrizeHTML(prize) : '') + rewardsHTML(reward),
      buttons: `${T('<button class="btn big primary" data-act="lobby">部屋に 戻る</button>')}
           <button class="btn ghost" data-act="leave">${T(`出る`)}</button>`,
    });
    const el = screen(view.html);
    view.bind(el, whenFonts);
    if (prize) whenFonts(() => drawEraserPreview(el.querySelector('.shard-pic'), prize.eraser));
    if (R.win) ui.confetti(el);
    bindRoomButtons(session, el);
  }

  function showResult(session, result, players, myIndex) {
    if (result.raid) {
      showRaidResult(session, result, players, myIndex);
      return;
    }
    const w = result.winner;
    let headline;
    let cls;
    if (w == null) {
      headline = T('引き分け！');
      cls = 'draw';
    } else if (w === myIndex) {
      headline = T('勝ち！');
      cls = 'win';
    } else {
      headline = T(`{0}の<br>勝ち！`, esc(players[w].name));
      cls = 'lose named';
    }
    // ごほうび：オンラインも「5戦するごとに かならずチケット」に数える（消しゴムは手に入らない）
    const reward = collection.finishMatch({ won: w === myIndex });
    const random = !!session.random;
    const rated = random ? rating.finish(session.lastGid, w == null ? 0.5 : w === myIndex ? 1 : 0) : null;
    const rateHTML = rated
      ? `<div class="rate-result ${rated.delta > 0 ? 'plus' : rated.delta < 0 ? 'minus' : ''}">
           <div class="rate-tier" style="color:${tierOf(rated.after).color}">${ic(tierOf(rated.after).icon)} ${tierOf(rated.after).name}</div>
           <div class="rate-num">${T(`レート {0} →`, rated.before)} <b>${rated.after}</b> <span class="rate-delta">${rated.delta > 0 ? '+' : ''}${rated.delta}</span></div>
           ${rated.up ? `<div class="rate-up">${T(`{0} {1}に 上がった！`, ic(tierOf(rated.after).icon), tierOf(rated.after).name)}</div>` : ''}
         </div>`
      : '';
    const el = screen(
      `<div class="result ${cls}">
         <div class="result-title" ${w != null && w !== myIndex ? `style="color:${players[w].color}"` : ''}>${headline}</div>
         ${w != null ? '<canvas class="result-eraser"></canvas>' : ''}
         ${rateHTML}
         ${rewardsHTML(reward)}
         <ol class="ranking">
           ${result.ranking
             .map(
               (pi, r) => `
             <li style="--c:${players[pi].color}">
               <span class="rank">${T(`{0}位`, r + 1)}</span>
               <span class="rname">${esc(players[pi].name)}${pi === myIndex ? T('（あなた）') : ''}</span>
               <span class="reraser">${players[pi].eraser.name}</span>
             </li>`,
             )
             .join('')}
         </ol>
         ${resultActionsHTML(result)}
         <div class="row">
           ${random
               ? `<button class="btn big primary" data-act="again">${T(`{0} もう一回 さがす`, ic('dice'))}</button>`
               : T('<button class="btn big primary" data-act="lobby">部屋に 戻る</button>')}
           <button class="btn ghost" data-act="leave">${T(`出る`)}</button>
         </div>
       </div>`,
    );
    if (w != null) whenFonts(() => drawEraserPreview(el.querySelector('.result-eraser'), players[w].eraser));
    bindResultActions(el, result, players, { headline: plain(headline) }); // 📤 結果をシェア・🎬 ふりかえる
    // 1回だけ（すばやく 2回 押すと、相手さがしが 2つ 同時に 動いて しまうので）
    el.querySelector('[data-act=again]')?.addEventListener(
      'click',
      async () => {
        await session.leave();
        showRandomSearch();
      },
      { once: true },
    );
    bindRoomButtons(session, el);
  }

  /** 結果の 画面の「部屋に 戻る」「出る」 */
  function bindRoomButtons(session, el) {
    el.querySelector('[data-act=lobby]')?.addEventListener('click', async () => {
      // 👑 の人がもどったら、へやを まちあい室にもどす
      const room = await session.db.get(`rooms/${session.code}`);
      if (hostOf(room)?.uid === session.uid && room?.meta?.status === 'playing') await session.backToLobby();
      session.keepPresence();
      showLobby(session);
    });
    el.querySelector('[data-act=leave]').onclick = async () => {
      await session.leave();
      ui.showTitle();
    };
  }

  // 通信のじゅんびだけ先にしておく（Firebase のときはログインに少し時間がかかる）
  return {
    showMenu: () => {
      getDb().catch(() => {});
      st.raidOnly = false;
      showMenu();
    },
    /** レイドの「みんなで」：部屋を 作る・合言葉で 入る だけの メニュー（部屋から 出た ときも ここに もどる） */
    showRaidMenu: () => {
      getDb().catch(() => {});
      st.raidOnly = true;
      showMenu();
    },
    /** 招待リンク（?room=1234）から 来たとき */
    joinInvite: (code) => {
      getDb().catch(() => {});
      st.inviteCode = code;
      showMenu();
    },
  };
}
