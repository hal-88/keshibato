// 図鑑のデータ（持っている消しゴム・見たもの・ガチャチケット）。
// この端末のブラウザの中だけに保存する（1台に1つ）。保存できない環境でもゲームは動く。

import { ERASERS, START_ERASER_IDS, GACHA_ERASERS, REGULAR_ERASERS, CHAMPION_ERASERS, MUKASHI_ERASERS, SHARD_STEPS, findEraser, grownEraser, pickByRarity, shardStage } from '../config/erasers.js';
import { BOSSES } from '../config/raid.js';
import { GAME } from '../config/game.js';
import { T } from '../i18n.js';

const KEY = 'keshigomu-collection-v1';

/** お正月（昔あそびガチャの 期間）か。URL に ?newyear が あれば いつでも（ためす用） */
export function isMukashiSeason(date = new Date()) {
  try {
    if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('newyear')) return true;
  } catch {
    /* 無視 */
  }
  const { from, to } = GAME.collection.mukashi;
  const md = (date.getMonth() + 1) * 100 + date.getDate();
  const a = from[0] * 100 + from[1];
  const b = to[0] * 100 + to[1];
  return a <= b ? md >= a && md <= b : md >= a || md <= b; // 年を またぐ
}
/** 昔あそびガチャが 終わる日（画面に 出す） */
export const mukashiUntil = () => `${GAME.collection.mukashi.to[0]}/${GAME.collection.mukashi.to[1]}`;
const isMukashi = (e) => e.kind === 'mukashi';
/** あそびシリーズ（世界の遊び・昔あそび）は「あそびガチャ」から 出る */
const isAsobi = (e) => e.kind === 'sekai' || e.kind === 'mukashi';
/** ガチャの 種類（スワイプで えらぶ）。お正月は 昔あそびガチャも */
export const gachaModes = () => (isMukashiSeason() ? ['mukashi', 'normal', 'asobi'] : ['normal', 'asobi']);

const fresh = () => ({
  owned: [...START_ERASER_IDS], // 使える消しゴム・文房具
  seen: [...START_ERASER_IDS], // 見たことがある（図鑑にシルエットが出る）
  cardsSeen: [], // 見たことがあるカード
  tickets: 0,
  matchesSinceTicket: 0, // 天井（5戦でかならず1枚）までのカウント
  matches: 0,
  wins: 0,
  pulls: 0,
  bestStreak: 0, // CPU 連勝チャレンジのベスト記録
  kira: [], // ガチャで 2回出た「キラ」（見た目だけ キラキラ）
  shards: 0, // ガチャで 3回目からの ダブりで たまる きれはし
  bossWins: {}, // レイドで ボスを たおした 回数 { ボスの id: 回数 }
  raidGid: '', // さいごに 数えた オンラインの レイドの 番号（同じ 試合を 2回 数えない）
  pullsSinceNew: 0, // 持っていないものが 出なかった 回数（ガチャの 新しいもの保証）
  favorites: [], // お気に入りの消しゴム（3つまで。選ぶ画面で いちばん上に出る）
  trophies: [], // トーナメントで優勝した記録 [{ date, size, cup, name, usedEraserId, eraserId }]
});

function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && Array.isArray(d.owned)) {
      const f = fresh();
      return {
        ...f,
        ...d,
        owned: [...new Set([...f.owned, ...d.owned])],
        seen: [...new Set([...f.seen, ...(d.seen || [])])],
      };
    }
  } catch {
    /* 読めなければ はじめから */
  }
  return fresh();
}

let data = load();
// ほかの タブが 保存したら 読みなおす。書きこむ 前にも 読みなおす（タブ 2つで 手に 入れた ものが 消えない・チケットを 2重に 使えない ように。2026-12-05）
const reload = () => {
  data = load();
};
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === KEY || e.key === null) reload();
  });
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    /* 保存できなくても遊べる */
  }
}

const addUnique = (list, ids) => {
  let added = false;
  for (const id of ids) {
    if (!list.includes(id)) {
      list.push(id);
      added = true;
    }
  }
  return added;
};

export const collection = {
  owns: (id) => data.owned.includes(id),
  /** 持っている消しゴム（お気に入りが 先。お気に入りどうしは 登録した順） */
  ownedErasers: () => {
    const fav = (data.favorites || []).filter((id) => data.owned.includes(id));
    const owned = ERASERS.filter((e) => data.owned.includes(e.id));
    return [...fav.map((id) => owned.find((e) => e.id === id)), ...owned.filter((e) => !fav.includes(e.id))];
  },
  isFavorite: (id) => (data.favorites || []).includes(id),
  favorites: () => [...(data.favorites || [])],
  /**
   * お気に入りに 入れる／はずす（3つまで）
   * @returns {{ ok: boolean, on: boolean, reason?: string }}
   */
  toggleFavorite(id) {
    reload();
    const fav = data.favorites || [];
    if (fav.includes(id)) {
      data.favorites = fav.filter((x) => x !== id);
      save();
      return { ok: true, on: false };
    }
    if (fav.length >= GAME.collection.maxFavorites) {
      return { ok: false, on: false, reason: T(`お気に入りは {0}つまで。どれかを はずしてね`, GAME.collection.maxFavorites) };
    }
    data.favorites = [...fav, id];
    save();
    return { ok: true, on: true };
  },
  hasSeen: (id) => data.seen.includes(id),
  hasSeenCard: (id) => data.cardsSeen.includes(id),
  tickets: () => data.tickets,
  /** チケットを もらう（出席カードなど） */
  addTickets(n) {
    reload();
    data.tickets += n;
    save();
  },
  /** きれはしを もらう（5こで チケット1枚に 自動で かわる）。かわった 枚数を かえす */
  addShards(n) {
    reload();
    const per = GAME.collection.shardsPerTicket;
    data.shards = (data.shards || 0) + n;
    let back = 0;
    while (data.shards >= per) {
      data.shards -= per;
      data.tickets++;
      back++;
    }
    save();
    return back;
  },
  /** 消しゴムを もらう（出席カードの ハンドスピナーなど）。はじめてなら true */
  grantEraser(id) {
    reload();
    if (data.owned.includes(id)) return false;
    data.owned.push(id);
    addUnique(data.seen, [id]);
    save();
    return true;
  },
  wins: () => data.wins,
  /** あと何回たたかうと、チケットがかならずもらえるか */
  matchesToPity: () => Math.max(1, GAME.collection.pityMatches - (data.matchesSinceTicket || 0)),
  /**
   * いまガチャから出るもの（まだ持っていないものだけ）。
   * まずはガチャ限定（文房具・とくべつ消しゴム）。ぜんぶ集めたら、ふつうの消しゴム（CPU戦で手に入るもの）が出る
   */
  /**
   * ガチャの中身。ガチャ限定（文房具・特別）は ダブっても出る。
   * ガチャ限定を ぜんぶ集めたら、まだ持っていない ふつうの消しゴムも まざる
   * fresh … まだ持っていないもの（新しいもの保証で 出る）
   */
  gachaPool(mode = 'normal') {
    const own = (e) => data.owned.includes(e.id);
    if (mode === 'mukashi') {
      // 🎍昔あそびガチャ：昔あそびシリーズだけ
      const fresh = MUKASHI_ERASERS.filter((e) => !own(e));
      return { kind: 'mukashi', items: [...MUKASHI_ERASERS], fresh, total: MUKASHI_ERASERS.length, owned: MUKASHI_ERASERS.filter(own).length };
    }
    if (mode === 'asobi') {
      // 🌏あそびガチャ：世界の遊び・昔あそび（昔あそびは ふだん まれ）
      const list = GACHA_ERASERS.filter(isAsobi);
      const fresh = list.filter((e) => !own(e));
      return { kind: fresh.length ? 'asobi' : 'done', items: list, fresh, total: list.length, owned: list.filter(own).length };
    }
    // 🎰特別ガチャ：文房具・特別・給食。ぜんぶ 集めたら まだ 持っていない ふつうの 消しゴムも まざる
    const limited = GACHA_ERASERS.filter((e) => !isAsobi(e));
    const newLimited = limited.filter((e) => !own(e));
    const newRegular = newLimited.length ? [] : REGULAR_ERASERS.filter((e) => !own(e));
    return {
      kind: newLimited.length ? 'gacha' : newRegular.length ? 'eraser' : 'done',
      items: [...limited, ...newRegular],
      fresh: [...newLimited, ...newRegular],
      total: limited.length,
      owned: limited.filter(own).length,
    };
  },
  isKira: (id) => (data.kira || []).includes(id),
  /** この ボスを たおした 回数 */
  bossWins: (bossId) => data.bossWins?.[bossId] || 0,
  /** 次に 戦える ボスか（はじめの ボスは いつでも。次からは 1つ前の ボスを たおすと 出てくる） */
  bossOpen(bossId) {
    const i = BOSSES.findIndex((b) => b.id === bossId);
    return i === 0 || collection.bossWins(bossId) > 0 || (i > 0 && collection.bossWins(BOSSES[i - 1].id) > 0);
  },
  /** いま 戦える ボスたち（まだ 出ていない ボスは 予告も しない） */
  openBosses: () => BOSSES.filter((b) => collection.bossOpen(b.id)),
  /** 持ち主に 見せる 消しゴム（ボスの かけらは たおした 回数で 見た目が 育つ） */
  mine(def) {
    const boss = def?.raid && BOSSES.find((b) => b.shard === def.id);
    return boss ? grownEraser(def, collection.bossWins(boss.id)) : def;
  },
  shards: () => data.shards || 0,
  /** あと何回で 新しいものが かくてい（持っていないものが もうないときは null） */
  pullsToNew(mode = 'normal') {
    if (!collection.gachaPool(mode).fresh.length) return null;
    return Math.max(1, GAME.collection.gachaNewEvery - (data.pullsSinceNew || 0));
  },
  gachaLeft: () => collection.gachaPool().items.length,
  /** チケットは いつでも もらえて、いくらでも ためておける（新しい消しゴムが出たときに引けるように） */
  canGetTicket: () => true,

  markSeen(ids) {
    reload();
    if (addUnique(data.seen, ids)) save();
  },
  markCardsSeen(ids) {
    reload();
    if (addUnique(data.cardsSeen, ids)) save();
  },

  /**
   * 試合が終わったときに呼ぶ（CPU戦・オンライン）。
   * ・CPU にかったら、たおした相手の消しゴムが手に入り、20%でチケット
   * ・勝っても負けても5戦ごとに、かならずチケット（天井）
   * ・れんしょうチャレンジで3連勝ごとに、ボーナスでチケット
   * @param won         かったか
   * @param cpuWin      CPU にかったか（消しゴムと 20% のチケットはこのときだけ）
   * @param defeatedIds たおした CPU の消しゴムの id
   * @param streak      いまの連勝数（れんしょうチャレンジのとき）
   * @returns {{ unlocked: object[], ticket: boolean, bonus: boolean }}
   */
  finishMatch({ won = false, cpuWin = false, defeatedIds = [], streak = 0 } = {}) {
    reload();
    const c = GAME.collection;
    data.matches = (data.matches || 0) + 1;
    if (won) data.wins++;
    const unlocked = [];
    if (cpuWin) {
      for (const id of defeatedIds) {
        const def = findEraser(id);
        if (def && !def.gacha && !data.owned.includes(id)) {
          data.owned.push(id);
          unlocked.push(def);
        }
      }
      addUnique(data.seen, defeatedIds);
    }

    // チケット（ぜんぶ集めたあとも もらえる。ためておける）
    let ticket = false;
    if (collection.canGetTicket()) {
      data.matchesSinceTicket = (data.matchesSinceTicket || 0) + 1;
      if ((cpuWin && Math.random() < c.ticketChance) || data.matchesSinceTicket >= c.pityMatches) {
        data.tickets++;
        data.matchesSinceTicket = 0;
        ticket = true;
      }
    }
    let bonus = false;
    if (streak > 0 && streak % c.streakBonusEvery === 0 && collection.canGetTicket()) {
      data.tickets++;
      bonus = true;
    }
    save();
    return { unlocked, ticket, bonus };
  },

  /**
   * ガチャを1回まわす。持っていないものだけが出る（ダブりなし。レアほど出にくい）。
   * ガチャ限定をぜんぶ集めたら、ふつうの消しゴムが出る。引けないときは null（チケットは へらない）
   */
  /**
   * ガチャを 1回 引く
   * @returns {{ def, kind: 'new'|'kira'|'shard', shards: number, ticketBack: boolean, forced: boolean } | null}
   *   new … はじめて／kira … 2回目（キラに なった）／shard … 3回目から（きれはし +1。5こで チケット1枚）
   */
  pullGacha(mode = 'normal', { rareUp = false } = {}) {
    reload();
    const c = GAME.collection;
    const pool = collection.gachaPool(mode);
    if (data.tickets < 1 || !pool.items.length) return null;
    // ダブりが つづいたら、かならず 持っていないものを
    const forced = pool.fresh.length > 0 && (data.pullsSinceNew || 0) >= c.gachaNewEvery - 1;
    let list = forced ? pool.fresh : pool.items;
    if (mode !== 'mukashi') {
      // 昔あそびシリーズは ふだんの ガチャでは まれに（お正月は 昔あそびガチャで）
      const muk = list.filter(isMukashi);
      const rest = list.filter((e) => !isMukashi(e));
      if (muk.length && rest.length) list = Math.random() < c.mukashi.offChance ? muk : rest;
    }
    // 10連の さいごの 1回：レア以上 かくてい（それまでに 出ていなければ）
    if (rareUp) {
      const up = list.filter((e) => (e.rarity || 'normal') !== 'normal');
      const upAll = (forced ? pool.fresh : pool.items).filter((e) => (e.rarity || 'normal') !== 'normal');
      if (up.length) list = up;
      else if (upAll.length) list = upAll;
    }
    const def = pickByRarity(list);
    data.tickets--;
    data.pulls++;
    let kind;
    let ticketBack = false;
    if (!data.owned.includes(def.id)) {
      kind = 'new';
      data.owned.push(def.id);
      addUnique(data.seen, [def.id]);
      data.pullsSinceNew = 0;
    } else {
      data.pullsSinceNew = (data.pullsSinceNew || 0) + 1;
      data.kira = data.kira || [];
      if (!data.kira.includes(def.id)) {
        kind = 'kira';
        data.kira.push(def.id);
      } else {
        kind = 'shard';
        data.shards = (data.shards || 0) + 1;
        if (data.shards >= c.shardsPerTicket) {
          data.shards -= c.shardsPerTicket;
          data.tickets++;
          ticketBack = true;
        }
      }
    }
    save();
    return { def, kind, shards: data.shards || 0, ticketBack, forced };
  },

  /**
   * 10連ガチャ：チケット10枚で 10回。レア以上が 1こも 出なければ、さいごの 1回は レア以上 かくてい
   * @returns 10この pullGacha の 結果（チケットが たりなければ null）
   */
  pullGacha10(mode = 'normal') {
    reload();
    const n = GAME.collection.tenPull;
    if (data.tickets < n || !collection.gachaPool(mode).items.length) return null;
    const out = [];
    for (let i = 0; i < n; i++) {
      const rareUp = i === n - 1 && !out.some((r) => (r.def.rarity || 'normal') !== 'normal');
      const r = collection.pullGacha(mode, { rareUp });
      if (!r) break;
      out.push(r);
    }
    return out;
  },

  bestStreak: () => data.bestStreak || 0,
  /** 連勝の記録をつける。ベストを更新したら true */
  recordStreak(n) {
    reload();
    if (n <= (data.bestStreak || 0)) return false;
    data.bestStreak = n;
    save();
    return true;
  },

  /**
   * トーナメントで優勝したとき：優勝限定の消しゴムを ランダムで1つ（まだ持っていないもの）
   * @returns {{ eraser: object|null, wins: number }} eraser は もらえた消しゴム（ぜんぶ持っていたら null）
   */
  /**
   * レイドで ボスを たおした。はじめてなら かけらが 手に入る。2回目からは 見た目が 育つ
   * { eraser, isNew, grew, wins, toNext, unlocked } を かえす（toNext＝あと 何回で 育つか。もう 育たない なら 0）
   * gid＝オンラインの 試合の 番号。もう 数えた 試合なら 回数は ふやさない
   */
  winRaid(bossId, gid = '') {
    reload();
    const i = BOSSES.findIndex((b) => b.id === bossId);
    if (i < 0) return null;
    const def = findEraser(BOSSES[i].shard);
    const next = BOSSES[i + 1];
    const wasOpen = next && collection.bossOpen(next.id);
    const before = collection.bossWins(bossId);
    const wins = before + (gid && data.raidGid === gid ? 0 : 1);
    if (gid) data.raidGid = gid;
    data.bossWins = { ...data.bossWins, [bossId]: wins };
    const isNew = addUnique(data.owned, [def.id]);
    addUnique(data.seen, [def.id]);
    save();
    return {
      eraser: grownEraser(def, wins),
      isNew,
      grew: !isNew && shardStage(wins) > shardStage(before),
      wins,
      toNext: Math.max(0, (SHARD_STEPS.find((n) => n > wins) || wins) - wins),
      unlocked: next && !wasOpen ? next : null,
    };
  },
  winTournament({ size = 8, cup = T('CPU杯'), name = T('あなた'), usedEraserId = null } = {}) {
    reload();
    const left = CHAMPION_ERASERS.filter((e) => !data.owned.includes(e.id));
    const eraser = left.length ? left[Math.floor(Math.random() * left.length)] : null;
    if (eraser) {
      data.owned.push(eraser.id);
      addUnique(data.seen, [eraser.id]);
    }
    const d = new Date();
    const date = `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
    // 優勝した記録（消しゴムに 刻まれる：大会名・名前・日付）
    data.trophies = [...(data.trophies || []), { date, size, cup, name, usedEraserId, eraserId: eraser?.id || null }];
    save();
    return { eraser, wins: data.trophies.length };
  },
  /**
   * 消しゴムに 刻まれた 記録（新しいものから）
   * kind: 'win'（その消しゴムで 優勝）/ 'reward'（優勝の ごほうびで もらった）
   */
  engravings(eraserId) {
    return (data.trophies || [])
      .flatMap((t) => [
        ...(t.usedEraserId === eraserId ? [{ ...t, kind: 'win' }] : []),
        ...(t.eraserId === eraserId ? [{ ...t, kind: 'reward' }] : []),
      ])
      .reverse();
  },
  /** トーナメントで優勝した回数 */
  tournamentWins: () => (data.trophies || []).length,

  /** データをぜんぶ消して、はじめからにする */
  reset() {
    data = fresh();
    save();
  },
};
