// Firebase Realtime Database の通信。localDb.js と同じ形で使える。
// Firebase のプログラムは大きいので、オンラインを使うときだけ読みこむ。

export async function createFirebaseDb(config) {
  const [{ initializeApp }, dbMod, authMod] = await Promise.all([
    import('firebase/app'),
    import('firebase/database'),
    import('firebase/auth'),
  ]);
  const { getDatabase, ref, get, set, update, push, remove, onValue, onChildAdded, onDisconnect, serverTimestamp, runTransaction, query, orderByChild, startAt, limitToFirst } = dbMod;
  const { getAuth, signInAnonymously, onAuthStateChanged, setPersistence, browserSessionPersistence } = authMod;

  const app = initializeApp(config);
  const db = getDatabase(app);
  const auth = getAuth(app);
  // テスト用：URL に ?sep をつけると、タブごとに べつの人になる（同じパソコンで2人分ためすため）
  if (new URLSearchParams(location.search).has('sep')) await setPersistence(auth, browserSessionPersistence);

  // 名前もメールもいらない「匿名ログイン」。データベースのルールで「ログインした人だけ」にするため
  const uid = await new Promise((resolve, reject) => {
    const stop = onAuthStateChanged(auth, (user) => {
      if (user) {
        stop();
        resolve(user.uid);
      }
    });
    signInAnonymously(auth).catch(reject);
  });

  // サーバーとの時計のずれ
  let offset = 0;
  onValue(ref(db, '.info/serverTimeOffset'), (snap) => {
    offset = snap.val() || 0;
  });

  const disconnectRefs = [];
  // つながっているか（.info/connected は Firebase が 自分で 書く 値）
  let connected = false;
  const presences = new Map(); // path → つながるたびに やること
  onValue(ref(db, '.info/connected'), (snap) => {
    connected = snap.val() === true;
    if (connected) for (const p of presences.values()) p();
  });
  // Firebase は「undefined（からっぽ）」の値を受けつけないので、送る前に取りのぞく
  const clean = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));

  return {
    kind: 'firebase',
    uid,
    async ready() {
      return uid;
    },
    async get(path) {
      const snap = await get(ref(db, path));
      return snap.exists() ? snap.val() : null;
    },
    set: (path, value) => set(ref(db, path), clean(value)),
    update: (path, obj) => update(ref(db, path), clean(obj)),
    async push(path, value) {
      const r = push(ref(db, path));
      await set(r, clean(value));
      return r.key;
    },
    remove: (path) => remove(ref(db, path)),
    /** 早い者勝ち：path が 空っぽの ときだけ value を 書く。書けたら true（ランダムマッチで 相手を とりあう ため） */
    async claim(path, value) {
      try {
        const res = await runTransaction(ref(db, path), (cur) => (cur == null ? value : undefined), { applyLocally: false });
        return res.committed && res.snapshot.val() === value;
      } catch {
        return false; // ルールで ことわられた（もう だれかが 書いた など）
      }
    },
    /** child が from 以上の 子を、小さい順に n こまで（待合リストを まるごと 読まない ため。ルールに .indexOn が いる） */
    async queryFrom(path, child, from, n) {
      const snap = await get(query(ref(db, path), orderByChild(child), startAt(from), limitToFirst(n)));
      return snap.exists() ? snap.val() : null;
    },
    listen(path, cb) {
      return onValue(ref(db, path), (snap) => cb(snap.exists() ? snap.val() : null));
    },
    listenChildAdded(path, cb) {
      return onChildAdded(ref(db, path), (snap) => cb(snap.key, snap.val()));
    },
    onDisconnectSet(path, value) {
      const od = onDisconnect(ref(db, path));
      od.set(value);
      disconnectRefs.push(od);
    },
    /**
     * 「いる・いない」を 書いておく。電波が 切れて つながり直した ときも、もう一度 on を 書く
     * （切れたときの 予約は 1回 使うと 消えるので、つながるたびに 予約し直す）
     */
    presence(path, on, off) {
      const r = ref(db, path);
      const od = onDisconnect(r);
      disconnectRefs.push(od);
      const mark = () => {
        od.set(off);
        set(r, on).catch(() => {});
      };
      presences.set(path, mark);
      if (connected) mark();
    },
    isConnected: () => connected,
    /**
     * 番が 終わった 状態を 書く。もう だれかが 先へ 進めていたら 書かない（オンラインの レイドで 使う）。
     * もどり値：{ ok, cur（いま サーバーに ある もの）}
     */
    async writeIfNewer(path, value) {
      const next = clean(value);
      const res = await runTransaction(
        ref(db, path),
        (cur) => {
          if (cur == null) return null; // まだ 手元に ない か、部屋が もう 待合室に もどった
          return cur.gid !== next.gid || cur.seq >= next.seq ? undefined : { ...cur, ...next };
        },
        { applyLocally: false },
      );
      return { ok: res.committed && res.snapshot.exists(), cur: res.snapshot.val() };
    },
    cancelOnDisconnect() {
      presences.clear();
      for (const od of disconnectRefs) od.cancel();
      disconnectRefs.length = 0;
    },
    serverTimestamp,
    now: () => Date.now() + offset,
  };
}
