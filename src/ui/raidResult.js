// レイドの 結果画面（1台で 遊ぶ ときと オンラインで 同じ 見た目）
import { T } from '../i18n.js';
import { ic } from './icons.js';
import { plain } from './text.js';
import { resultActionsHTML, bindResultActions } from '../replay/replayUI.js';
import { drawEraserPreview } from '../render/drawEraser.js';

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** たおした ごほうび：はじめて → かけらが 手に入る／2回目から → 育った・あと 何回で 育つか */
export function raidPrizeHTML({ eraser, isNew, grew, toNext, unlocked }) {
  const line = isNew ? T('が 手に入った！') : grew ? T('が 育った！') : '';
  const sub = toNext ? T('あと {0}回で かけらが 育つ', toNext) : T('かけらは 最後まで 育った！');
  return `<div class="reward r-boss raid-prize ${isNew || grew ? 'fresh' : ''}">
       <canvas class="shard-pic"></canvas>
       <div>
         <div class="raid-prize-name"><b>${eraser.name}</b> <span class="nb">${line}</span></div>
         ${isNew ? `<div class="trait"><b>${ic('sparkle')} ${eraser.trait.name}</b> ${eraser.trait.desc}</div>` : `<div class="raid-prize-sub">${sub}</div>`}
       </div>
     </div>
     ${unlocked ? `<p class="raid-unlock" style="--boss:${unlocked.color}">${ic('crown')} ${T('新しい ボス「{0}」が 現れた！', unlocked.eraser.name)}</p>` : ''}`;
}

/**
 * @param result  試合の 結果（result.raid が レイドの 分）
 * @param players ボスも 入った ならび
 * @param opts { buttons: ボタンの HTML, extra: ごほうび などの HTML, myIndex: 自分の 番号（オンライン） }
 * @returns { html, bind(el, whenFonts) }
 */
export function raidResultView(result, players, { buttons, extra = '', myIndex = -1 }) {
  const R = result.raid;
  const team = players.filter((p) => !p.boss);
  const boss = players.find((p) => p.boss).eraser;
  const headline = R.win ? T('{0}を<br>たおした！', boss.name) : T('{0}に<br>やられた…', boss.name);
  const hp = Math.ceil(R.hp);
  const sub = R.win ? T('{0}周目で 机から 落とした！', R.lap) : hp > 0 ? T('あと {0} けずれば ボロボロだった', hp) : T('あとは 落とすだけだった！');
  const angle = R.win ? 0.35 : -0.06;
  const dmg = (i) => T('けずった {0}', Math.round(R.damage[i]));
  // けずった 量の 多い 順
  const order = team.map((_, i) => i).sort((a, b) => R.damage[b] - R.damage[a]);
  const html = `<div class="result ${R.win ? 'win' : 'lose'} raid-result">
       <div class="result-title">${headline}</div>
       <canvas class="result-eraser"></canvas>
       <p class="result-sub">${sub}</p>
       ${extra}
       <ol class="ranking">
         ${order
           .map(
             (pi) => `
           <li style="--c:${team[pi].color}">
             <span class="rname">${esc(team[pi].name)}${pi === myIndex ? T('（あなた）') : ''}${team.length > 1 && pi === R.mvp ? `<em class="raid-mvp">${ic('medal')}${T('大かつやく')}</em>` : ''}</span>
             <span class="reraser">${team[pi].eraser.name}</span>
             <span class="raid-dmg">${dmg(pi)}</span>
           </li>`,
           )
           .join('')}
       </ol>
       ${resultActionsHTML(result)}
       <div class="row">${buttons}</div>
     </div>`;
  const bind = (el, whenFonts) => {
    bindResultActions(el, result, players, {
      headline: plain(headline),
      sub: plain(sub),
      // シェア画像：まん中は ボス、下は けずった 量の 多い 順
      image: {
        players: team, ranking: order, winner: null, color: boss.look.sleeve,
        hero: boss, heroAngle: angle,
        notes: team.map((_, i) => dmg(i)),
      },
    });
    whenFonts(() => drawEraserPreview(el.querySelector('.result-eraser'), boss, angle));
  };
  return { html, bind };
}
