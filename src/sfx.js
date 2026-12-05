// sfx.js — 消しバトの効果音（Web Audioで生成）
// 弾く・ぶつかる・落ちるの「リアル」だけは 録音の 音（public/sfx/*.wav。Kenney「Impact Sounds」CC0）。
// 読みこみが まだの ときは 前の 電子音（_synth）で 鳴らす
// 使い方：
//   KeshiSfx.unlock()                 … 最初のタップで1回呼ぶ（iPadで音を出すため）
//   KeshiSfx.play('flick')            … 弾いたとき
//   KeshiSfx.play('hit', {strength})  … ぶつかったとき（strengthは0.3〜1）
//   KeshiSfx.play('fall')             … 机から落ちたとき
//   KeshiSfx.play('win')              … 勝ったとき
//   KeshiSfx.preview(cat, id)         … 設定画面での試し聞き
//   KeshiSfx.setChoice(cat, id) / setVolume(0〜1) / setMuted(true/false) / getSettings()
// 設定はこの端末のlocalStorageに自動で保存されます。
import { T } from './i18n.js';

const KeshiSfx = (() => {
  const CATS = [
    {key:'flick', label:T('弾く'), opts:[
      {id:'real',  name:T('リアル'),   word:T('ペチッ')},
      {id:'real2', name:T('デコピン'), word:T('パチン')},
      {id:'soft',  name:T('やわらか'), word:T('ピッ')},
      {id:'chip',  name:T('ピコピコ'), word:T('ピッ')},
      {id:'game',  name:T('ゲーム'),   word:T('シュッ')},
      {id:'weird', name:T('へんてこ'), word:T('ビヨ〜ン')}]},
    {key:'hit', label:T('ぶつかる'), opts:[
      {id:'real',  name:T('リアル'),   word:T('コツン')},
      {id:'real2', name:T('かため'),   word:T('カツン')},
      {id:'soft',  name:T('やわらか'), word:T('ポコッ')},
      {id:'chip',  name:T('ピコピコ'), word:T('コッ')},
      {id:'game',  name:T('ゲーム'),   word:T('ドカッ')},
      {id:'weird', name:T('へんてこ'), word:T('プキュッ')}]},
    {key:'fall', label:T('落ちる'), opts:[
      {id:'real',  name:T('リアル'),   word:T('ヒュ〜…コトン')},
      {id:'real2', name:T('バウンド'), word:T('コトン…コロコロ')},
      {id:'soft',  name:T('やわらか'), word:T('ひゅ〜ん')},
      {id:'chip',  name:T('ピコピコ'), word:T('ピュ〜ン')},
      {id:'game',  name:T('ゲーム'),   word:T('ヒューン…ドーン')},
      {id:'weird', name:T('へんてこ'), word:T('あ〜れ〜')}]},
    {key:'win', label:T('勝ち'), opts:[
      {id:'real2', name:T('拍手'),         word:T('パチパチ')},
      {id:'real',  name:T('ベル'),         word:T('キラッ')},
      {id:'soft',  name:T('ファンファーレ'), word:T('パパーン')},
      {id:'chip',  name:T('ピコピコ'),     word:T('ピロリン')},
      {id:'game',  name:T('ゲーム'),       word:T('ジャジャーン')},
      {id:'weird', name:T('へんてこ'),     word:T('プピ〜♪')}]}
  ];

  const KEY = 'keshibato-sfx-settings';
  const DEFAULTS = {choice:{flick:'real', hit:'real', fall:'real', win:'real'}, volume:0.8, muted:false};
  let settings = load();

  function load(){
    try{
      const s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if(s) return {choice:{...DEFAULTS.choice, ...(s.choice||{})},
        volume: typeof s.volume === 'number' ? s.volume : DEFAULTS.volume, muted: !!s.muted};
    }catch(e){}
    return structuredClone(DEFAULTS);
  }
  function save(){ try{ localStorage.setItem(KEY, JSON.stringify(settings)); }catch(e){} }

  // ---------- 音のエンジン ----------
  let ctx, master, out, noiseBuf;
  // 音量の スライダー（0〜1）→ 実際の 大きさ。2乗に すると、スライダーの 動きと 聞こえ方が 合う
  // （そのままだと 下の ほうで 急に 小さく なる）。はじめの 0.8 は 前と 同じ 大きさに なる ように 0.8 で わる
  const gainOf = (v) => v * v / 0.8;
  let vary = 1;    // 音の 高さの ゆらぎ（1回ごとに 少し 変える。同じ 音の くり返しに 聞こえない ように）
  let loud = 1;    // 音の 大きさの ゆらぎ
  function ac(){
    if(!ctx){
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      // 出口：ぜんぶの 音を ここに 集めて、大きすぎる ときだけ 丸める（音が 重なっても バリッと 割れない ための 安全ネット）
      out = ctx.createWaveShaper();
      const curve = new Float32Array(1025);
      for(let i=0;i<1025;i++){ const x = (i/512 - 1) * 3; curve[i] = Math.abs(x) < .6 ? x : Math.sign(x) * (.6 + .4*Math.tanh((Math.abs(x) - .6)/.4)); }
      out.curve = curve;
      const pre = ctx.createGain(); pre.gain.value = 1/3; // カーブは -3〜3 の 入力を 受ける
      pre.connect(out); out.connect(ctx.destination); out = pre;
      const comp = ctx.createDynamicsCompressor();
      master = ctx.createGain();
      master.gain.value = gainOf(settings.volume);
      master.connect(comp).connect(out);
      const len = ctx.sampleRate;
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for(let i=0;i<len;i++) d[i] = Math.random()*2-1;
      loadSamples();
    }
    if(ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function env(g, t, a, peak, dec){
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak,0.0002), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
  }
  function tone({type='sine', f0, f1, t, a=0.003, dec, peak, glide}){
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0 * vary, t);
    if(f1) o.frequency.exponentialRampToValueAtTime(f1 * vary, t + (glide || a + dec));
    const g = ctx.createGain(); env(g, t, a, peak * loud, dec);
    o.connect(g).connect(master); o.start(t); o.stop(t + a + dec + 0.05);
    return o;
  }
  function noise({t, a=0.002, dec, peak, filter='bandpass', f0, f1, q=1}){
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const fl = ctx.createBiquadFilter(); fl.type = filter;
    fl.frequency.setValueAtTime(f0 * vary, t);
    if(f1) fl.frequency.exponentialRampToValueAtTime(f1 * vary, t + a + dec);
    fl.Q.value = q;
    const g = ctx.createGain(); env(g, t, a, peak * loud, dec);
    s.connect(fl).connect(g).connect(master); s.start(t); s.stop(t + a + dec + 0.05);
  }
  // ---------- 録音の 音 ----------
  // flick＝弾く（Generic_light）・hit＝ぶつかる（Wood_light）・hitHard＝強く ぶつかる（Wood_medium）・land＝床に 落ちる（Wood_heavy）。5こずつ
  const SAMPLE_KINDS = ['flick', 'hit', 'hitHard', 'land'];
  const samples = {};
  function loadSamples(){
    SAMPLE_KINDS.forEach((k) => {
      samples[k] = [];
      for(let i=0;i<5;i++){
        fetch(`sfx/${k}_${i}.wav`).then((r) => r.ok ? r.arrayBuffer() : Promise.reject())
          .then((a) => new Promise((ok, ng) => ctx.decodeAudioData(a, ok, ng))) // 古い Safari は Promise を 返さないので こう書く
          .then((b) => samples[k].push(b)).catch(() => {});
      }
    });
  }
  // 5この うち 1つを 鳴らす。高さは vary（1回ごとの ゆらぎ）×rate。まだ 読めていなければ false
  let lastPick = {};
  function smp(kind, t, peak, rate = 1){
    const list = samples[kind];
    if(!list || !list.length) return false;
    let i = Math.floor(Math.random() * list.length);
    if(list.length > 1 && i === lastPick[kind]) i = (i + 1) % list.length; // 同じ 音が 2回 つづかない ように
    lastPick[kind] = i;
    const src = ctx.createBufferSource(); src.buffer = list[i];
    src.playbackRate.value = vary * rate;
    const g = ctx.createGain(); g.gain.value = peak * loud;
    src.connect(g).connect(master); src.start(t);
    return true;
  }

  function vib(o, t, rate, depth, dur){
    const l = ctx.createOscillator(); l.frequency.value = rate;
    const g = ctx.createGain(); g.gain.value = depth;
    l.connect(g).connect(o.frequency); l.start(t); l.stop(t + dur);
  }

  // ---------- 効果音 ----------
  const SFX = {
    flick:{
      real(t){ smp('flick', t, .75) || SFX.flick._synth(t); },
      _synth(t){ noise({t, dec:.03, peak:.55, f0:3200, q:.9}); tone({f0:2400, f1:1500, t, dec:.035, peak:.18}); },
      real2(t){ noise({t, dec:.045, peak:.7, f0:2000, q:1.2}); tone({f0:1400, f1:600, t, dec:.05, peak:.22}); },
      soft(t){ tone({f0:1150, f1:1750, t, a:.004, dec:.07, peak:.4}); },
      chip(t){ tone({type:'square', f0:1050, t, dec:.05, peak:.12}); },
      game(t){ noise({t, a:.01, dec:.12, peak:.35, f0:1200, f1:4500, q:3}); tone({f0:600, f1:1400, t, a:.01, dec:.1, peak:.08}); },
      weird(t){ const o = tone({type:'triangle', f0:220, f1:440, t, a:.005, dec:.45, peak:.35, glide:.1}); vib(o, t, 18, 70, .5); }
    },
    hit:{
      // 強く 当たったら 重い 音。強さで 大きさも 変える
      real(t, s){ smp(s > .7 ? 'hitHard' : 'hit', t, .35 + .55*s, .96 + .08*s) || SFX.hit._synth(t, s); },
      _synth(t, s){ const k = .92 + .16*s;
        tone({f0:980*k, f1:780*k, t, dec:.09, peak:.55*s});
        tone({type:'triangle', f0:2150*k, f1:1950*k, t, dec:.035, peak:.16*s});
        noise({t, dec:.012, peak:.4*s, f0:1900, q:2}); },
      real2(t, s){ tone({f0:1700, f1:1500, t, dec:.05, peak:.4*s}); tone({type:'triangle', f0:3400, t, dec:.02, peak:.15*s}); noise({t, dec:.01, peak:.45*s, f0:3500, q:3}); },
      soft(t, s){ tone({f0:540, f1:300, t, dec:.13, peak:.55*s}); noise({t, dec:.02, peak:.15*s, filter:'lowpass', f0:900}); },
      chip(t, s){ tone({type:'square', f0:330, f1:220, t, dec:.05, peak:.14*s}); },
      game(t, s){ noise({t, dec:.12, peak:.7*s, filter:'lowpass', f0:1500, f1:300}); tone({f0:140, f1:60, t, dec:.15, peak:.6*s}); tone({type:'square', f0:200, f1:80, t, dec:.06, peak:.08*s}); },
      weird(t, s){ const a = tone({type:'triangle', f0:900, f1:1900, t, a:.01, dec:.08, peak:.3*s, glide:.06}); vib(a, t, 30, 80, .1); tone({type:'triangle', f0:1900, f1:1200, t:t+.07, a:.005, dec:.09, peak:.25*s}); }
    },
    fall:{
      // ヒュ〜（電子音のまま）→ 床に コトン（録音）→ 小さく もう1回 はねる
      real(t){
        noise({t, a:.06, dec:.55, peak:.28, f0:2600, f1:380, q:5});
        tone({f0:1300, f1:340, t, a:.03, dec:.55, peak:.05});
        const l = t + .78;
        if(smp('land', t + .78, .9)){ smp('hit', l + .2, .22, 1.1); return; }
        tone({f0:170, f1:105, t:l, dec:.2, peak:.7});
        noise({t:l, dec:.07, peak:.45, filter:'lowpass', f0:600});
        tone({f0:190, f1:140, t:l+.2, dec:.08, peak:.22});
        noise({t:l+.2, dec:.04, peak:.15, filter:'lowpass', f0:600}); },
      real2(t){
        noise({t, a:.05, dec:.4, peak:.22, f0:2200, f1:450, q:5});
        const l = t + .6;
        [[0,.6],[.2,.3],[.34,.16],[.44,.09],[.51,.05]].forEach(([d,p])=>{
          tone({f0:260, f1:200, t:l+d, dec:.06, peak:p}); noise({t:l+d, dec:.03, peak:p*.7, f0:1400, q:2}); }); },
      soft(t){ const o = tone({f0:1000, f1:170, t, a:.02, dec:.75, peak:.35, glide:.75}); vib(o, t, 9, 30, .8); },
      chip(t){
        const o = ctx.createOscillator(); o.type = 'square';
        for(let i=0;i<10;i++) o.frequency.setValueAtTime(900*Math.pow(.8,i), t + i*.06);
        const g = ctx.createGain(); env(g, t, .003, .11, .6);
        o.connect(g).connect(master); o.start(t); o.stop(t + .7); },
      game(t){
        tone({f0:1200, f1:150, t, a:.02, dec:.8, peak:.25, glide:.8});
        const l = t + .85;
        noise({t:l, dec:.55, peak:.65, filter:'lowpass', f0:900, f1:90});
        tone({f0:90, f1:38, t:l, dec:.5, peak:.6}); },
      weird(t){
        const o = ctx.createOscillator(); o.type = 'sawtooth';
        o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(130, t + 1.1);
        const fl = ctx.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = 850; fl.Q.value = 3;
        const g = ctx.createGain(); env(g, t, .05, .45, 1.05);
        o.connect(fl).connect(g).connect(master); o.start(t); o.stop(t + 1.2); vib(o, t, 6, 18, 1.2); }
    },
    win:{
      real(t){
        [1568, 2093, 2637].forEach((f,i)=>{ const s = t + i*.075;
          tone({f0:f, t:s, dec:i===2 ? .7 : .35, peak:.22}); tone({f0:f*2.01, t:s, dec:.2, peak:.05}); });
        noise({t:t+.15, a:.01, dec:.35, peak:.05, filter:'highpass', f0:6500}); },
      real2(t){
        const clap = (s, p, f)=>{
          [0, .006, .013].forEach((d,i)=> noise({t:s+d, a:.0008, dec:.005, peak:p*(1-i*.2), f0:f, q:.7}));
          noise({t:s+.016, a:.001, dec:.05, peak:p*.35, filter:'highpass', f0:f*.8, q:.7});
        };
        for(let c=0;c<10;c++){
          const rate = 5 + Math.random()*1.5, f = 2000 + Math.random()*1800;
          let s = t + Math.random()*.1;
          while(s < t + 1.4){
            const p = .5*(1 - (s-t)/1.8) * (.7 + Math.random()*.3);
            clap(s, p, f);
            s += 1/rate + (Math.random()-.5)*.03;
          }
        } },
      soft(t){
        [523, 659, 784].forEach((f,i)=> tone({type:'triangle', f0:f, t:t+i*.1, dec:.12, peak:.3}));
        tone({type:'triangle', f0:1047, t:t+.3, dec:.7, peak:.32}); tone({f0:2094, t:t+.3, dec:.4, peak:.06}); },
      chip(t){
        [784, 988, 1175, 1568].forEach((f,i)=> tone({type:'square', f0:f, t:t+i*.055, dec:i===3 ? .3 : .07, peak:.1})); },
      game(t){
        [784, 1047, 1319, 1568].forEach((f,i)=> tone({type:'square', f0:f, t:t+i*.06, dec:.06, peak:.07}));
        [1047, 1319, 1568].forEach(f=>{ tone({type:'triangle', f0:f, t:t+.3, a:.01, dec:.8, peak:.2}); tone({type:'square', f0:f, t:t+.3, a:.01, dec:.4, peak:.03}); }); },
      weird(t){
        const o = ctx.createOscillator(); o.type = 'sawtooth';
        o.frequency.setValueAtTime(480, t); o.frequency.linearRampToValueAtTime(720, t + .12); o.frequency.setValueAtTime(720, t + .7);
        const fl = ctx.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = 1400; fl.Q.value = 2;
        const g = ctx.createGain(); env(g, t, .03, .35, .75);
        o.connect(fl).connect(g).connect(master); o.start(t); o.stop(t + .9); vib(o, t+.15, 12, 25, .7);
        tone({f0:900, f1:1400, t:t+.8, dec:.12, peak:.15}); }
    }
  };

  // ---------- 公開する関数 ----------
  let lastHit = 0;
  function play(cat, {id, strength = .8, force = false} = {}){
    if(settings.muted && !force) return;
    ac();
    const now = ctx.currentTime;
    if(cat === 'hit' && !force){
      if(now - lastHit < .05) return; // 一瞬で何回もぶつかったときに鳴りすぎないように
      lastHit = now;
    }
    const s = Math.min(1, Math.max(.3, strength));
    const fn = SFX[cat] && SFX[cat][id || settings.choice[cat]];
    if(!fn) return;
    // 弾く・ぶつかる：1回ごとに 高さ（±半音）と 大きさ（±1割）を 少し 変える。試し聞きは いつも 同じ 音
    if(!force && (cat === 'hit' || cat === 'flick')){
      vary = Math.pow(2, (Math.random()*2 - 1) / 12);
      loud = .9 + Math.random()*.2;
      if(cat === 'flick'){ vary *= .93 + .12*s; loud *= .55 + .45*s; } // 強く 弾くほど 少し 高く・大きく
    }
    try{ fn(now + .01, s); } finally { vary = 1; loud = 1; }
  }
  return {
    CATS,
    unlock(){ ac(); },
    play,
    preview(cat, id){ play(cat, {id, force:true}); },
    setChoice(cat, id){ settings.choice[cat] = id; save(); },
    setVolume(v){ settings.volume = v; if(master) master.gain.value = gainOf(v); save(); },
    gainOf,
    bus(){ ac(); return {ctx, out}; }, // ほかの 効果音（audio/sfx.js）も 同じ 出口から 出す
    setMuted(m){ settings.muted = !!m; save(); },
    getSettings(){ return structuredClone(settings); },
    reset(){ settings = structuredClone(DEFAULTS); if(master) master.gain.value = gainOf(settings.volume); save(); }
  };
})();

window.KeshiSfx = KeshiSfx;
