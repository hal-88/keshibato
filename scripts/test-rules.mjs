// database.rules.json の テスト。本物の Firebase には つながず、このパソコンの中の にせもの（エミュレーター）で ためす。
//
// 使い方（Java が いる。Android Studio の Java を 使う）：
//   PATH="/c/Program Files/Android/Android Studio/jbr/bin:$PATH" npx -y firebase-tools emulators:exec \
//     --config firebase.emu.json --project demo-keshibato --only auth,database "node scripts/test-rules.mjs"
//
// 「アプリが する 書きこみは 通る」「いたずらの 書きこみは ことわられる」の 両方を 見る。

import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInAnonymously } from 'firebase/auth';
import { getDatabase, connectDatabaseEmulator, ref, get, set, update, push, remove, runTransaction } from 'firebase/database';

const PROJECT = 'demo-keshibato';
const NS = `${PROJECT}-default-rtdb`;
const DB_URL = `http://127.0.0.1:9000`;

async function user(label) {
  const app = initializeApp({ apiKey: 'fake-key', projectId: PROJECT, databaseURL: `${DB_URL}?ns=${NS}` }, label);
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = getDatabase(app);
  connectDatabaseEmulator(db, '127.0.0.1', 9000);
  const cred = await signInAnonymously(auth);
  const uid = cred.user.uid;
  const r = (p) => ref(db, p);
  return {
    label,
    uid,
    get: (p) => get(r(p)).then((s) => s.val()),
    set: (p, v) => set(r(p), v),
    update: (p, v) => update(r(p), v),
    push: (p, v) => set(push(r(p)), v),
    remove: (p) => remove(r(p)),
    claim: async (p, v) => {
      try {
        const res = await runTransaction(r(p), (cur) => (cur == null ? v : undefined), { applyLocally: false });
        if (!(res.committed && res.snapshot.val() === v)) throw new Error('not committed');
      } catch (e) {
        throw new Error('PERMISSION_DENIED (claim)');
      }
    },
  };
}

/** ルールを 無視して 書く（古い 部屋を 用意する ため。エミュレーターだけの 管理者の 書きこみ） */
async function adminSet(path, value) {
  const res = await fetch(`${DB_URL}/${path}.json?ns=${NS}`, {
    method: 'PUT',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify(value),
  });
  if (!res.ok) throw new Error(`adminSet ${path}: ${res.status}`);
}

let pass = 0;
const fails = [];
async function ok(label, p) {
  try {
    await p;
    pass++;
  } catch (e) {
    fails.push(`通るはずが ことわられた：${label}（${String(e.message).slice(0, 60)}）`);
  }
}
async function deny(label, p) {
  try {
    await p;
    fails.push(`ことわるはずが 通った：${label}`);
  } catch {
    pass++;
  }
}

const now = () => Date.now();
const member = (name, extra = {}) => ({ name, eraserId: 'shirokaku', joinedAt: now(), online: true, wins: 0, ...extra });
const room = (u, extra = {}) => ({
  meta: { createdAt: now(), host: u.uid, status: 'lobby', deskId: 'gakushu', mode: 'battle', ...extra },
  members: { [u.uid]: member('ほすと') },
});

const [A, B, C] = await Promise.all([user('A'), user('B'), user('C')]);

// ---- ルールが 読みこまれているか（ログインなしでは 読めない）----
{
  const res = await fetch(`${DB_URL}/rooms/123456.json?ns=${NS}`);
  if (res.status === 200) fails.push('ルールが 読みこまれていない（ログインなしで 読めた）');
  else pass++;
}

// ==== 1. ふつうの 部屋（アプリが する こと）====
const R = 'rooms/123456';
await ok('部屋を 作る', A.set(R, room(A)));
await ok('部屋を 読む', B.get(R));
await ok('待合室に 入る', B.set(`${R}/members/${B.uid}`, member('びー')));
await ok('オンラインの 印', B.set(`${R}/members/${B.uid}/online`, true));
await ok('ホストが 机を かえる', A.update(`${R}/meta`, { deskId: 'wax' }));
await ok('消しゴムを かえる', B.update(`${R}/members/${B.uid}`, { eraserId: 'kurokeshi' }));
await ok('スタート：stream を 消す', A.remove(`${R}/stream`));
await ok('スタート：game を 書く', A.set(`${R}/game`, { gid: 'g1', seq: 1, order: [A.uid, B.uid], state: { t: 1 }, at: now() }));
await ok('スタート：対戦中に する', A.update(`${R}/meta`, { status: 'playing' }));
await ok('動きを 送る', B.push(`${R}/stream`, { seq: 1, k: 0, view: 'abc' }));
await ok('番の 終わりを 書く', B.update(`${R}/game`, { seq: 2, state: { t: 2 }, at: now() }));
await ok('stream を 消す', B.remove(`${R}/stream`));
await ok('スタンプ', B.push(`${R}/stamps`, { uid: B.uid, id: 'nice', at: now() }));
await ok('レートを 書く', B.update(`${R}/members/${B.uid}`, { rating: 1012 }));
await ok('優勝の 数を 書く', B.update(`${R}/members/${B.uid}`, { wins: 3 }));

// ==== 2. 対戦中の いたずら ====
await deny('入っていない 人が 部屋の 設定を かえる', C.update(`${R}/meta`, { deskId: 'x' }));
await deny('入っていない 人が 作った 時刻を 0 に', C.set(`${R}/meta/createdAt`, 0));
await deny('入っていない 人が 設定を 消す', C.remove(`${R}/meta`));
await deny('入っていない 人が 部屋を まるごと 上書き', C.set(R, room(C)));
await deny('入っていない 人が 部屋を まるごと 消す', C.remove(R));
await deny('入っていない 人が game を 書く', C.set(`${R}/game/state`, { hack: 1 }));
await deny('対戦中の 部屋に 入りこむ', C.set(`${R}/members/${C.uid}`, member('わるい')));
await deny('ほかの 人の 名前を かえる', C.set(`${R}/members/${B.uid}/name`, 'へん'));
await deny('入っている 人が 設定を 消す', B.remove(`${R}/meta`));
await deny('入っている 人が 作った 時刻を 0 に', B.update(`${R}/meta`, { createdAt: 0 }));
await deny('入っている 人が 作った 時刻を 未来に', B.update(`${R}/meta`, { createdAt: now() + 365 * 86400e3 }));
await deny('設定に 知らない 項目', B.update(`${R}/meta`, { junk: 'x'.repeat(1000) }));
await deny('部屋に 知らない 項目', B.set(`${R}/junk`, { a: 1 }));
await deny('入った 時刻を 0 に（👑 を うばう）', B.update(`${R}/members/${B.uid}`, { joinedAt: 0 }));
await deny('名前 7文字', B.update(`${R}/members/${B.uid}`, { name: '1234567' }));
await deny('参加者に 知らない 項目', B.update(`${R}/members/${B.uid}`, { junk: 1 }));
await deny('決まっていない スタンプ', B.push(`${R}/stamps`, { uid: B.uid, id: 'baka', at: now() }));
await deny('スタンプに よけいな 項目', B.push(`${R}/stamps`, { uid: B.uid, id: 'nice', at: now(), msg: 'やあ' }));
await deny('ほかの 人の ふりで スタンプ', B.push(`${R}/stamps`, { uid: A.uid, id: 'nice', at: now() }));
await deny('入っていない 人が スタンプ', C.push(`${R}/stamps`, { uid: C.uid, id: 'nice', at: now() }));

// ==== 3. ぬける・戻る・もう一回・トーナメント ====
await ok('ぬける', B.update(`${R}/members/${B.uid}`, { online: false, left: true }));
{
  const old = await B.get(`${R}/members/${B.uid}/joinedAt`);
  await ok('対戦中に 戻る（前から いた 人）', B.set(`${R}/members/${B.uid}`, member('びー', { joinedAt: old })));
}
await ok('もう一回：game を 消す', A.remove(`${R}/game`));
await ok('もう一回：stamps を 消す', A.remove(`${R}/stamps`));
await ok('もう一回：tour を 消す', A.remove(`${R}/tour`));
await ok('もう一回：matches を 消す', A.remove(`${R}/matches`));
await ok('もう一回：待合室に 戻す', A.update(`${R}/meta`, { status: 'lobby' }));
await ok('待合室なら あとから 入れる', C.set(`${R}/members/${C.uid}`, member('しー')));
await deny('入るとき 入った 時刻を 0 に', C.set(`${R}/members/${C.uid}`, member('しー', { joinedAt: 0 })));
await ok('2番目の 人が スタート（ホストが ぬけた とき）', B.update(`${R}/meta`, { status: 'playing' }));
await ok('トーナメント：表を 書く', A.set(`${R}/tour`, { tid: 't1', size: 4, entries: [{ uid: A.uid }], rounds: [[{ a: 0, b: 1 }]], at: now() }));
await ok('トーナメント：はじめる', A.update(`${R}/meta`, { status: 'tournament' }));
await ok('トーナメント：試合を はじめる', B.set(`${R}/matches/0-0/game`, { gid: 'm1', seq: 1, order: [A.uid, B.uid], state: {}, at: now() }));
await ok('トーナメント：試合の 動き', B.push(`${R}/matches/0-0/stream`, { seq: 1, k: 0 }));
await ok('トーナメント：結果を 書く', B.update(R, { 'tour/rounds/0/0/winner': 0, 'tour/rounds/1/0/a': 0 }));
await ok('トーナメント：試合を やりなおす', B.remove(`${R}/matches/0-0`));

// ==== 4. 部屋を 作るときの いたずら ====
await deny('未来の 時刻で 部屋を 作る（合言葉を ふさぐ）', C.set('rooms/555555', room(C, { createdAt: now() + 365 * 86400e3 })));
await deny('大むかしの 時刻で 部屋を 作る', C.set('rooms/555555', room(C, { createdAt: 1 })));
await deny('ほかの 人を ホストに して 作る', C.set('rooms/555555', room(C, { host: A.uid })));
await deny('設定なしで 部屋を 作る', C.set('rooms/555555', { members: { [C.uid]: member('しー') } }));
await deny('知らない 項目つきで 部屋を 作る', C.set('rooms/555555', { ...room(C), junk: 1 }));
await deny('6けたでない 合言葉', C.set('rooms/abc', room(C)));
await deny('4けたの 合言葉（前の 形）', C.set('rooms/1234', room(C)));
await deny('ない 部屋に 印だけ 書く（ゆうれい）', C.set(`rooms/555556/members/${C.uid}/online`, false));

// ==== 5. 6時間 すぎた 部屋は 作りなおせる ====
await adminSet('rooms/333333', {
  meta: { createdAt: now() - 7 * 3600e3, host: 'old-host', status: 'playing', deskId: 'gakushu', mode: 'battle', random: true },
  members: { 'old-host': member('むかし', { joinedAt: now() - 7 * 3600e3 }), [A.uid]: member('えー', { joinedAt: now() - 7 * 3600e3 }) },
  game: { seq: 9 },
});
await ok('古い 部屋を 作りなおす', A.set('rooms/333333', room(A)));
await deny('作りなおした 部屋は もう 上書きできない', C.set('rooms/333333', room(C)));

// ==== 6. ランダムマッチ ====
const Q = 'queue';
await ok('ランダム：部屋を 作る', A.set('rooms/222222', room(A, { random: true })));
await ok('ランダム：待合リストに 書く', A.set(`${Q}/${A.uid}`, { code: '222222', at: now() }));
await deny('ランダム：組んでいない 人は 入れない', B.set(`rooms/222222/members/${B.uid}`, member('びー')));
await ok('ランダム：組む（早い者勝ち）', C.claim(`${Q}/${A.uid}/claim`, C.uid));
await deny('ランダム：2人目は 組めない', B.claim(`${Q}/${A.uid}/claim`, B.uid));
await ok('ランダム：組んだ 人が 入る', C.set(`rooms/222222/members/${C.uid}`, member('しー')));
await ok('ランダム：待合リストから 消す', A.remove(`${Q}/${A.uid}`));
await ok('ランダム：スタート', A.update('rooms/222222/meta', { status: 'playing' }));
await ok('ランダム：待つ人が 自分の 札を ふさいで 外す', (async () => {
  await B.set(`${Q}/${B.uid}`, { code: '222223', at: now() });
  await B.claim(`${Q}/${B.uid}/claim`, B.uid);
  await B.set(`${Q}/${B.uid}/claim`, null);
  await B.remove(`${Q}/${B.uid}`);
})());
await deny('ランダム：ほかの 人の 札を 消す', C.remove(`${Q}/${A.uid}`));

console.log(`\nルールの テスト：${pass} こ OK・${fails.length} こ NG`);
for (const f of fails) console.log('  NG ' + f);
process.exit(fails.length ? 1 : 0);
