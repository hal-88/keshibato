// オンラインの部屋（へや）。あいことば（数字）を知っている人だけが入れる。
//
// データの形（rooms/あいことば）
//   meta    … { createdAt, host, status: 'lobby' | 'playing' | 'tournament', deskId, mode: 'battle' | 'tournament' }
//   members … { uid: { name, eraserId, joinedAt, online, left } }
//   game    … { seq, order: [uid...], state }   ← 番が終わるたびに、弾いた人が書く
//   stream  … 弾いている間の動き（{ seq, k, view, ev }）。番ごとに消す
//   stamps  … スタンプ（{ uid, id, at }）
//   tour    … トーナメント表（{ tid, size, entries, rounds }）。トーナメントの部屋だけ
//   matches … トーナメントの 人どうしの試合（matches/回戦-番号/game・stream）
//   （ランダムマッチの 部屋は meta.random: true。待合リストは queue/uid … { code, at, claim }。matchQueue.js）

import { FIREBASE_CONFIG, ONLINE } from '../config/online.js';
import { BOSSES, findBoss } from '../config/raid.js';
import { T } from '../i18n.js';

let dbPromise = null;

// テスト用：URL に ?local をつけると、Firebase を使わずに このパソコンの タブどうしで ためせる
const forceLocal = typeof location !== 'undefined' && new URLSearchParams(location.search).has('local');

/** 通信をはじめる（Firebase の設定がなければテストモード） */
export function getDb() {
  if (!dbPromise) {
    dbPromise = FIREBASE_CONFIG && !forceLocal
      ? import('./firebaseDb.js').then((m) => m.createFirebaseDb(FIREBASE_CONFIG))
      : import('./localDb.js').then((m) => m.createLocalDb());
    dbPromise.catch(() => {
      dbPromise = null; // しっぱいしたら、つぎにもう一度ためす
    });
  }
  return dbPromise;
}

/**
 * レイドの 部屋：meta の deskId に、机の かわりに どの ボスかを 書く（1体目は 'raid'、ほかは ボスの id。20字まで）
 * （meta に 新しい 項目を 足すと database.rules.json を 貼り直さないと いけないので、机の 名前の 所を 使う）
 */
export const raidRoomId = (boss = BOSSES[0]) => (boss.id === BOSSES[0].id ? 'raid' : boss.id);
/** その部屋の ボス。レイドの 部屋で なければ null */
export const bossOf = (meta) => (meta?.deskId === 'raid' ? BOSSES[0] : findBoss(meta?.deskId));
export const isRaidRoom = (meta) => !!bossOf(meta);

export const isTestMode = () => !FIREBASE_CONFIG || forceLocal;

/** その部屋に 入れる人数（ランダムマッチは 1対1） */
export const roomCapacity = (meta) =>
  meta?.mode === 'tournament' ? ONLINE.tournamentMaxPlayers : meta?.random ? 2 : ONLINE.maxPlayers;

const P = (code, sub = '') => `rooms/${code}${sub ? '/' + sub : ''}`;

const cleanName = (name) => String(name || '').trim().slice(0, ONLINE.nameMaxLength) || T('名前');

function randomCode() {
  const min = 10 ** (ONLINE.codeDigits - 1);
  return String(min + Math.floor(Math.random() * (9 * min)));
}

/** 部屋の参加者を、入った順にならべる */
export function sortedMembers(room) {
  return Object.entries(room?.members || {})
    .map(([uid, m]) => ({ uid, ...m }))
    .filter((m) => !m.left)
    .sort((a, b) => a.joinedAt - b.joinedAt || (a.uid < b.uid ? -1 : 1));
}

/**
 * スタートを 押す人（王かんの人）。ふつうは いちばん はじめに 入った人。
 * レイドは 通信が 切れても 部屋に 残れるので、つながっている 人の 中で いちばん はじめの人
 */
export function hostOf(room) {
  const members = sortedMembers(room);
  return (isRaidRoom(room?.meta) && members.find((m) => m.online !== false)) || members[0];
}

/** 試合に 出る人。レイドは 通信が 切れている人を ぬかして はじめる（CPUで うめると ボスだけ 強くなるので） */
export function playersIn(room) {
  const members = sortedMembers(room);
  return isRaidRoom(room?.meta) ? members.filter((m) => m.online !== false) : members;
}

/** 部屋をつくる。あいことばを返す */
export async function createRoom({ name, eraserId, deskId, mode = 'battle', wins = 0, random = false }) {
  const db = await getDb();
  for (let tries = 0; tries < 30; tries++) {
    const code = randomCode();
    const meta = await db.get(P(code, 'meta'));
    if (meta && db.now() - meta.createdAt < ONLINE.roomExpireHours * 3600e3) continue; // 使われている
    await db.set(P(code), {
      meta: { createdAt: db.now(), host: db.uid, status: 'lobby', deskId, mode, ...(random ? { random: true } : {}) },
      members: { [db.uid]: { name: cleanName(name), eraserId, joinedAt: db.now(), online: true, wins } },
    });
    return code;
  }
  throw new Error(T('今は 部屋を作れないよ。少し待ってね'));
}

/** あいことばで部屋に入る */
export async function joinRoom(code, { name, eraserId, wins = 0, random = false }) {
  const db = await getDb();
  code = String(code).trim();
  const room = await db.get(P(code));
  if (!room || !room.meta) throw new Error(T('その合言葉の 部屋は ないよ'));
  if (db.now() - room.meta.createdAt > ONLINE.roomExpireHours * 3600e3) throw new Error(T('その部屋は もう 終わっているよ'));
  const already = room.members?.[db.uid] && !room.members[db.uid].left;
  if (room.meta.status !== 'lobby' && !already) throw new Error(T('その部屋は もう 対戦中だよ'));
  // ランダムマッチの 部屋は、組んだ 人しか 入れない（合言葉では 入れない。ルールでも ことわる）
  if (room.meta.random && !random && !already) throw new Error(T('その部屋は ランダムマッチの 部屋だよ'));
  if (!already && sortedMembers(room).length >= roomCapacity(room.meta)) throw new Error(T('その部屋は 満員だよ'));
  await db.set(P(code, `members/${db.uid}`), {
    name: cleanName(name),
    eraserId,
    joinedAt: already ? room.members[db.uid].joinedAt : db.now(),
    online: true,
    wins, // トーナメントで 優勝した回数（名前の横に 🏆）
  });
  return code;
}

/** 部屋の中でのやりとり */
export class RoomSession {
  /** prefix … トーナメントの試合なら 'matches/1-2/'（その試合の game・stream を使う） */
  constructor(db, code, prefix = '') {
    this.db = db;
    this.code = code;
    this.uid = db.uid;
    this.prefix = prefix;
    this.stops = [];
  }

  /** トーナメントの1試合ぶんの やりとり（game・stream が その試合の場所になる） */
  forMatch(key) {
    return new RoomSession(this.db, this.code, `matches/${key}/`);
  }

  static async open(code) {
    const db = await getDb();
    const s = new RoomSession(db, code);
    s.keepPresence();
    return s;
  }

  // 通信が切れたら online: false に、つながり直したら また true に なるようにしておく
  keepPresence() {
    this.db.presence(P(this.code, `members/${this.uid}/online`), true, false);
  }

  /** この端末が いま つながっているか */
  get connected() {
    return this.db.isConnected();
  }

  watchRoom(cb) {
    const stop = this.db.listen(P(this.code), cb);
    this.stops.push(stop);
    return stop;
  }

  /** 部屋の一部だけ見る（トーナメントでは 部屋ぜんぶを見ると データが多すぎるので） */
  watchPart(sub, cb) {
    const stop = this.db.listen(P(this.code, sub), cb);
    this.stops.push(stop);
    return stop;
  }

  watchMembers(cb) {
    return this.watchPart('members', cb);
  }

  updateMe(fields) {
    return this.db.update(P(this.code, `members/${this.uid}`), fields);
  }

  setDesk(deskId) {
    return this.db.update(P(this.code, 'meta'), { deskId });
  }

  /** ホストがスタート：ならび順・最初の状態を書く */
  async start(order, state) {
    await this.db.remove(P(this.code, this.prefix + 'stream'));
    const gid = Math.random().toString(36).slice(2, 10); // この試合の番号（前の試合とまちがえないため）
    await this.db.set(P(this.code, this.prefix + 'game'), { gid, seq: 1, order, state, at: this.db.now() });
    if (!this.prefix) await this.db.update(P(this.code, 'meta'), { status: 'playing' });
    return gid;
  }

  /** 番が終わったときの状態を書く */
  async writeState(seq, state) {
    await this.db.update(P(this.code, this.prefix + 'game'), { seq, state, at: this.db.now() });
  }

  /** 番が終わったときの状態を書く（レイド用：先に だれかが 進めていたら 書かない）。{ ok, cur } */
  commitState(gid, seq, state) {
    return this.db.writeIfNewer(P(this.code, this.prefix + 'game'), { gid, seq, state, at: this.db.now() });
  }

  watchGame(cb) {
    const stop = this.db.listen(P(this.code, this.prefix + 'game'), cb);
    this.stops.push(stop);
    return stop;
  }

  pushFrame(frame) {
    return this.db.push(P(this.code, this.prefix + 'stream'), frame);
  }

  clearStream() {
    return this.db.remove(P(this.code, this.prefix + 'stream'));
  }

  watchFrames(cb) {
    const stop = this.db.listenChildAdded(P(this.code, this.prefix + 'stream'), (key, value) => cb(value));
    this.stops.push(stop);
    return stop;
  }

  sendStamp(id) {
    return this.db.push(P(this.code, 'stamps'), { uid: this.uid, id, at: this.db.now() });
  }

  watchStamps(cb) {
    const since = this.db.now() - 2000;
    const stop = this.db.listenChildAdded(P(this.code, 'stamps'), (key, v) => {
      if (v && v.at >= since) cb(v);
    });
    this.stops.push(stop);
    return stop;
  }

  /** ホスト：もう一回（待合室にもどる） */
  async backToLobby() {
    await this.db.remove(P(this.code, 'game'));
    await this.db.remove(P(this.code, 'stream'));
    await this.db.remove(P(this.code, 'stamps'));
    await this.db.remove(P(this.code, 'tour'));
    await this.db.remove(P(this.code, 'matches'));
    await this.db.update(P(this.code, 'meta'), { status: 'lobby' });
  }

  // ---- トーナメント ----
  /** ホストが トーナメントを はじめる（表を書く） */
  async startTournament(tour) {
    await this.db.remove(P(this.code, 'matches'));
    await this.db.set(P(this.code, 'tour'), tour);
    await this.db.update(P(this.code, 'meta'), { status: 'tournament' });
  }

  /**
   * 試合の結果を書く（勝った人を つぎの回戦へ）。1回の書きこみで まとめて書くので、
   * 2人が同時に書いても 表が くいちがわない
   */
  reportWinner(r, m, winner) {
    const upd = { [`tour/rounds/${r}/${m}/winner`]: winner };
    upd[`tour/rounds/${r + 1}/${Math.floor(m / 2)}/${m % 2 === 0 ? 'a' : 'b'}`] = winner;
    return this.db.update(P(this.code), upd);
  }

  /** 決勝の結果（つぎの回戦は ない） */
  reportFinal(r, m, winner) {
    return this.db.update(P(this.code), { [`tour/rounds/${r}/${m}/winner`]: winner });
  }

  /** トーナメントの試合を やりなおす（引き分けのとき）：その試合の game・stream を消す */
  clearMatch(key) {
    return this.db.remove(P(this.code, `matches/${key}`));
  }

  /** 部屋を出る */
  async leave() {
    this.stopAll();
    this.db.cancelOnDisconnect();
    await this.db.update(P(this.code, `members/${this.uid}`), { online: false, left: true });
  }

  stopAll() {
    this.stops.forEach((s) => s && s());
    this.stops = [];
  }
}
