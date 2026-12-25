// オンライン対戦の設定

// Firebase の設定。Firebase コンソールの「プロジェクトの設定 → マイアプリ」に出る firebaseConfig を
// ここに貼る。null のあいだは「テストモード」（同じパソコンの別のタブどうしだけで対戦できる）。
// ※ この値はパスワードではなく、公開して使うもの。安全は database.rules.json のルールで守る。
import { T } from '../i18n.js';
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyB3Z-2PAPhBdwPVcXxgE8PRH5gI-9TmM-U',
  authDomain: 'keshigomu-battle.firebaseapp.com',
  databaseURL: 'https://keshigomu-battle-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'keshigomu-battle',
  storageBucket: 'keshigomu-battle.firebasestorage.app',
  messagingSenderId: '491293764169',
  appId: '1:491293764169:web:67506df0a97c98d53ead98',
};

export const ONLINE = {
  minPlayers: 2,
  maxPlayers: 4,
  tournamentMaxPlayers: 16, // トーナメントの部屋に 入れる人数
  tourAbsentSec: 30, // トーナメントで、試合の人が この秒数 いなかったら 負け
  codeDigits: 6, // あいことば（部屋の番号）のけた数（2026-12-05 4→6。4けたは 1万通りで 総当たりで 部屋が 見つかった）
  nameMaxLength: 6,
  frameMs: 150, // 弾いた人が動きを送る間かく（ミリ秒）。2026-12-05 100→150（相手側で コマの 間を つなぐ ように したので）
  remoteDelayMs: 320, // 相手の 画面は この ぶん おくらせて、コマと コマの 間を つなぐ（とどく 間かくの ばらつきを 吸収）
  disconnectSec: 15, // 自分の番で、通信が切れたままこの秒数たつと脱落
  idleTurnSec: 90, // 自分の番で、なにもしないままこの秒数たつと脱落
  // みんなで レイド（だれも 脱落しない ので、いない 人・弾かない 人の 番は CPU が 代わりに 弾く）
  raidIntroMs: 9000, // はじめての 人に 見せる ルールの まどが 自動で 閉じるまで
  raidIdleSec: 45, // 自分の番で、なにもしないまま この秒数 たつと CPU が 1回 代わりに 弾く
  raidIdleWarnSec: 10, // その 何秒 前に 知らせるか
  raidIdleTakeoverSec: 60, // その人の 端末が 動いていない（画面を 閉じた など）とき、ほかの 端末が 引きつぐまで
  raidStallSec: 8, // ボスの番・代わりの番で、動きが 来なくなってから ほかの 端末が 引きつぐまで
  raidStallGoneSec: 3, // 同じ。動かしていた 端末の 通信が 切れているとき
  raidStallStepSec: 4, // 引きつぐ 順番が 1つ うしろの 端末は この ぶん おそく（2台が いっしょに しないように）
  roomExpireHours: 6, // これより古い部屋は、同じあいことばで作りなおせる
  randomWaitSec: 60, // ランダムマッチで 相手を 待つ 時間（これを すぎたら「今は 相手が いないよ」）
  randomJoinWaitSec: 12, // 相手が「組む」と 書いてから 部屋に 入ってくるまで 待つ 時間
  randomScanMs: 2000, // 待っている 間に 待合リストを 見なおす 間かく
  randomQueryMax: 10, // 待合リストを 1回に 読む 人数（古い順）
  randomStartMs: 3000, // 相手が 見つかってから 対戦が はじまるまで
  // ランダムマッチの レート（src/progress/rating.js）
  rating: {
    start: 1000,
    min: 100, // これより 下がらない
    kNew: 40, // はじめの 10試合は 大きく 動く
    newGames: 10,
    k: 24,
    // 段位（min 以上で その段位）
    tiers: [
      { id: 'bronze', name: T('ブロンズ'), icon: 'bronze', color: '#b8733d', min: 0 },
      { id: 'silver', name: T('シルバー'), icon: 'silver', color: '#8d99a6', min: 1100 },
      { id: 'gold', name: T('ゴールド'), icon: 'gold', color: '#e0a400', min: 1250 },
      { id: 'diamond', name: T('ダイヤ'), icon: 'diamond', color: '#2fa6d8', min: 1400 },
      { id: 'master', name: T('マスター'), icon: 'crown', color: '#9b4dd6', min: 1600 },
    ],
  },
  stampCooldownMs: 1500, // スタンプを続けて送れない時間
  // 送れるスタンプ（チャットのかわり。決まったことばだけ）
  stamps: [
    { id: 'nice', text: T('ナイス！'), icon: 'thumb' },
    { id: 'yarareta', text: T('やられた〜'), icon: 'guruguru' },
    { id: 'ganbare', text: T('がんばれ！'), icon: 'megaphone' },
    { id: 'sugoi', text: T('すごい！'), icon: 'sparkle' },
    { id: 'donmai', text: T('ドンマイ'), icon: 'heart' },
    { id: 'arigato', text: T('ありがとう'), icon: 'smile' },
  ],
};
