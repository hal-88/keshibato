// 弱い 端末の ための ほけん：対戦中に コマが おそい 時間が つづいたら、消しゴムの 立体を あらく → それでも おそければ 前の 平らな 絵に する。
// 平らに しても 速く ならない ときは、立体の せいでは ないので もとに もどす（1回だけ しらべる）。数字は config/game.js の relief。
import { GAME } from '../../config/game.js';

export class Pace {
  constructor(conf = GAME.relief) {
    this.conf = conf;
    this.level = 0; // conf.quality の 何番目か（さいごの 0 は 平らな 絵）
    this.done = false;
    this.first = 0; // 立体が きれいな ままの ときの 間かく
    this.last = 0;
    this.gaps = [];
  }

  /** いまの こまかさ（1＝そのまま、0＝平らな 絵） */
  get quality() {
    return this.conf.quality[this.level];
  }

  /** 1コマごとに よぶ */
  tick(now) {
    const gap = now - this.last;
    this.last = now;
    const { slowMs, frames, skipMs, better, quality } = this.conf;
    // うらに 回って いた・画面を きりかえた ときの 長い 間は かぞえない
    if (this.done || !(gap > 0) || gap > skipMs) return;
    this.gaps.push(gap);
    if (this.gaps.length < frames) return;
    const mid = this.gaps.sort((a, b) => a - b)[frames >> 1]; // まん中の 値（たまに 1コマ だけ おそい のは 気に しない）
    this.gaps = [];
    if (this.level === 0) this.first = mid;
    if (this.level === quality.length - 1) {
      if (mid > this.first * better) this.level = 0;
      this.done = true;
    } else if (mid > slowMs) this.level++;
  }
}

/** 対戦の 画面で みんなで 使う（次の 試合でも おぼえて いる。ページを 読みなおすと はじめから） */
export const pace = new Pace();
