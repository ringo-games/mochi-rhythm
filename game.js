/* ============================================================
   厳粛なる餅つき音頭 — 太鼓式・餅つきリズムゲーム
   - 赤（つく）／青（こねる）の2ボタン
   - 連打タイム＝餅のばしラッシュ
   - 音の時計（audio.currentTime）だけでノーツと判定を動かす
   ============================================================ */
(() => {
'use strict';

/* ---------------- 基本データ ---------------- */
const DATA = window.MOCHI_CHARTS;
const SONGS = DATA.songs;
const SITE_URL = 'https://ringo-games.github.io/mochi-rhythm/';
const SHARE_BASE = 'https://x.com/intent/post';
const OFUSE_URL = 'https://ofuse.me/b8cfc217';
const TITLE = '厳粛なる餅つき音頭';

const SONG_CREDITS = {
  catlife: {
    short: 'Cat life / GT-K（@gtkcatlife）',
    full: 'Cat life — GT-K（@gtkcatlife）／OpenTracks（旧DOVA-SYNDROME）',
  },
  shiningstar: {
    short: '音楽：魔王魂',
    full: 'シャイニングスター — 作詞・作曲：森田交一／歌：詩歩（音楽：魔王魂）',
  },
  fantasy15: {
    short: '音楽：魔王魂',
    full: '駆け抜ける戦場の嵐（ファンタジー15）— 作曲：森田交一（音楽：魔王魂）',
  },
};
function creditOf(song) { return SONG_CREDITS[song.id] || { short: '音楽：魔王魂', full: '音楽：魔王魂' }; }

/* ---------------- 保存（1項目1キー） ---------------- */
const LS = {
  offset: 'mochi_rhythm_offset',
  volume: 'mochi_rhythm_volume',
  sfx: 'mochi_rhythm_sfx',
  best: (songId, diffId) => 'mochi_rhythm_best_' + songId + '_' + diffId,
};
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, String(v)); } catch (e) {} },
};
const settings = { offset: 0, volume: 80, sfx: true };
(function loadSettings() {
  const o = parseFloat(store.get(LS.offset)); if (isFinite(o)) settings.offset = Math.max(-200, Math.min(200, Math.round(o)));
  const v = parseFloat(store.get(LS.volume)); if (isFinite(v)) settings.volume = Math.max(0, Math.min(100, Math.round(v)));
  const s = store.get(LS.sfx); if (s === '0') settings.sfx = false;
})();
function saveOffset() { store.set(LS.offset, settings.offset); }
function saveVolume() { store.set(LS.volume, settings.volume); }
function saveSfx() { store.set(LS.sfx, settings.sfx ? '1' : '0'); }
function loadBest(songId, diffId) {
  try { const o = JSON.parse(store.get(LS.best(songId, diffId)) || 'null'); return o && typeof o === 'object' ? o : null; } catch (e) { return null; }
}

/* ---------------- DOM ---------------- */
const $ = (id) => document.getElementById(id);
const el = {
  screens: {
    title: $('screen-title'), select: $('screen-select'), play: $('screen-play'), result: $('screen-result'),
  },
  btnStart: $('btnStart'), btnHow: $('btnHow'), btnCreditsTitle: $('btnCreditsTitle'), titleRecord: $('titleRecord'),
  btnSelectBack: $('btnSelectBack'), btnSettings: $('btnSettings'), songList: $('songList'),
  btnQuit: $('btnQuit'), btnMute: $('btnMute'), hudSong: $('hudSong'), hudDiff: $('hudDiff'), hudScore: $('hudScore'),
  hudCombo: $('hudCombo'), soulFill: $('soulFill'), soulBox: $('soulBox'),
  stageFrame: $('stageFrame'), stage: $('stage'), galleryCount: $('galleryCount'),
  stageBanner: $('stageBanner'), stageBannerMain: $('stageBannerMain'), stageBannerSub: $('stageBannerSub'),
  stageCaption: $('stageCaption'), lengthenTag: $('lengthenTag'), lengthenPct: $('lengthenPct'),
  countdown: $('countdown'), countdownMain: $('countdownMain'), countdownSub: $('countdownSub'),
  laneFrame: $('laneFrame'), lane: $('lane'), judge: $('judge'), laneTag: $('laneTag'),
  pad: $('pad'), btnDon: $('btnDon'), btnKa: $('btnKa'),
  pauseOverlay: $('pauseOverlay'), btnResume: $('btnResume'), btnQuitConfirm: $('btnQuitConfirm'), pauseText: $('pauseText'),
  resSong: $('resSong'), resRank: $('resRank'), resRankTitle: $('resRankTitle'), resAcc: $('resAcc'), resNew: $('resNew'),
  resBadge: $('resBadge'), resPerfect: $('resPerfect'), resGood: $('resGood'), resMiss: $('resMiss'),
  resCombo: $('resCombo'), resScore: $('resScore'), resMochi: $('resMochi'), resMochiCap: $('resMochiCap'),
  resCredit: $('resCredit'), btnRetry: $('btnRetry'), btnShareX: $('btnShareX'), btnResSelect: $('btnResSelect'),
  btnOfuse: $('btnOfuse'), btnCreditsRes: $('btnCreditsRes'), btnResTitle: $('btnResTitle'), resFooterCredits: $('resFooterCredits'),
  modal: $('modal'), modalTitle: $('modalTitle'), modalBody: $('modalBody'), modalClose: $('modalClose'),
};

/* ---------------- 画面 ---------------- */
let currentScreen = 'title';
function showScreen(name) {
  currentScreen = name;
  for (const k in el.screens) el.screens[k].classList.toggle('active', k === name);
  if (name === 'title') refreshTitleRecord();
  if (name === 'select') renderSongList();
  window.scrollTo(0, 0);
}

/* ---------------- 音（WebAudioで作る効果音） ---------------- */
let actx = null, sfxBus = null, noiseBuffer = null;
function masterVol() { return Math.max(0, Math.min(1, settings.volume / 100)) * (G.muted ? 0 : 1); }
function ensureAudioCtx() {
  if (actx) return actx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try { actx = new AC(); } catch (e) { actx = null; return null; }
  try {
    sfxBus = actx.createGain(); sfxBus.gain.value = 0.9;
    // 打音の芯を立てるため、コンプレッサーを通してから出力する
    let out = actx.destination;
    try {
      const comp = actx.createDynamicsCompressor();
      comp.threshold.value = -16; comp.knee.value = 18; comp.ratio.value = 5;
      comp.attack.value = 0.002; comp.release.value = 0.12;
      sfxBus.connect(comp); comp.connect(actx.destination); out = null;
    } catch (e) { out = actx.destination; }
    if (out) sfxBus.connect(out);
    const len = Math.floor(actx.sampleRate * 0.4);
    noiseBuffer = actx.createBuffer(1, len, actx.sampleRate);
    const d = noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  } catch (e) {}
  return actx;
}
function resumeAudioCtx() { if (actx && actx.state === 'suspended') { try { actx.resume(); } catch (e) {} } }
function sfxOn() { return settings.sfx && !G.muted; }
function tone(freq, dur, type, gain, slideTo, when, attack) {
  const ac = ensureAudioCtx(); if (!ac || !sfxOn()) return;
  try {
    const t0 = ac.currentTime + (when || 0);
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    const at = Math.max(0.001, attack == null ? 0.006 : attack);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain * masterVol()), t0 + at);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(sfxBus || ac.destination);
    o.start(t0); o.stop(t0 + dur + 0.03);
  } catch (e) {}
}
function noiseBurst(dur, freq, q, gain, type, when, attack) {
  const ac = ensureAudioCtx(); if (!ac || !sfxOn() || !noiseBuffer) return;
  try {
    const t0 = ac.currentTime + (when || 0);
    const src = ac.createBufferSource(); src.buffer = noiseBuffer;
    const f = ac.createBiquadFilter(); f.type = type || 'bandpass'; f.frequency.value = freq; f.Q.value = q || 1;
    const g = ac.createGain();
    const at = Math.max(0.001, attack == null ? 0.002 : attack);
    g.gain.setValueAtTime(0.0002, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain * masterVol()), t0 + at);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(sfxBus || ac.destination);
    src.start(t0); src.stop(t0 + dur + 0.02);
  } catch (e) {}
}
const SFX = {
  // つく（ドン）：短い低域アタック＋胴の芯＋軽いノイズスナップ
  don() {
    tone(196, 0.17, 'sine', 1.0, 46, 0, 0.004);
    tone(96, 0.24, 'triangle', 0.6, 40, 0, 0.005);
    tone(330, 0.06, 'triangle', 0.34, 140, 0, 0.003);
    noiseBurst(0.04, 3400, 0.7, 0.42, 'bandpass', 0, 0.001);
    noiseBurst(0.11, 420, 0.6, 0.45, 'lowpass', 0, 0.002);
  },
  // こねる（カッ）：鋭いスナップ＋中域の芯
  ka() {
    noiseBurst(0.035, 4300, 1.0, 0.5, 'bandpass', 0, 0.001);
    noiseBurst(0.06, 1800, 0.8, 0.32, 'bandpass', 0, 0.001);
    tone(820, 0.07, 'triangle', 0.44, 360, 0, 0.003);
    tone(240, 0.09, 'sine', 0.32, 130, 0, 0.004);
  },
  // 連打の一撃（少しずつ高い音程に上がって熱くなる）
  tick(kind, hits) {
    const step = Math.min(7, Math.floor((hits || 0) / 3));
    const base = 250 + step * 22;
    if (kind === 0) {
      tone(base * 0.8, 0.09, 'sine', 0.55, base * 0.35, 0, 0.003);
      noiseBurst(0.03, 2400 + step * 220, 0.8, 0.34, 'bandpass', 0, 0.001);
    } else {
      noiseBurst(0.028, 3600 + step * 250, 1.0, 0.42, 'bandpass', 0, 0.001);
      tone(base * 2.6, 0.05, 'triangle', 0.3, base * 1.3, 0, 0.002);
    }
  },
  miss() { tone(110, 0.2, 'sawtooth', 0.13, 68, 0, 0.01); },
  complete() { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.45, 'sine', 0.2, 0, i * 0.09)); },
  count() { tone(440, 0.07, 'triangle', 0.14, 440); },
  go() { tone(660, 0.12, 'triangle', 0.16, 660); },
};
function buzz(ms) {
  try { if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(ms); } catch (e) {}
}

/* ---------------- 音楽（原曲MP3をそのまま再生） ---------------- */
const bgm = new Audio();
bgm.preload = 'auto';
bgm.setAttribute('playsinline', '');
bgm.volume = Math.max(0, Math.min(1, settings.volume / 100));
let bgmFade = 1;   // 終盤のフェードアウト係数（1=通常）
function applyBgmVolume() {
  const base = G.muted ? 0 : Math.max(0, Math.min(1, settings.volume / 100));
  bgm.volume = Math.max(0, Math.min(1, base * bgmFade));
}
function setBgmFade(f) {
  if (Math.abs(f - bgmFade) > 0.002) { bgmFade = f; applyBgmVolume(); }
}

/* ---------------- ゲーム状態 ---------------- */
const LEAD_MS = 1400;        // ノーツが右端から的に届くまでの時間
const PERFECT_MS = 62;       // 良
const GOOD_MS = 126;         // 可
const COUNT_MS = 2400;       // 支度（三・二・一）
const COUNT_STEP = 800;
const ROLL_AFTER_MS = 900;   // 連打終了の余韻
const LEAD_IN_MS = 1600;     // 曲の頭を少し手前から鳴らし始める助走（最初のノーツが画面外から来る）
const FADE_MS = 2000;        // 終わり際のフェードアウト
const SPRING_K = 170;        // 餅のぷるん（バネ定数）
const SPRING_C = 15;         // 餅のぷるん（減衰）

const G = {
  screen: 'title',
  song: null, chart: null, diff: null,
  notes: [], nextIdx: 0,
  rolls: [],
  phase: 'idle',            // idle | count | play | paused | end
  score: 0, baseScore: 0, rollScore: 0, completeBonus: 0,
  combo: 0, maxCombo: 0,
  counts: { perfect: 0, good: 0, miss: 0 },
  soul: 0, soulFull: false, soulPerNote: 1,
  nowMs: 0,
  muted: store.get('mochi_rhythm_muted') === '1',
  countStart: 0, countStep: -1,
  hot: false, hotIdx: -1,
  rollActive: null, rollStretch: 0, rollHits: 0, rollReq: 1, rollBannerShown: false,
  kineK: 0, squish: 0, squishV: 0, turn: 0, pressFlash: { don: 0, ka: 0 }, pressKind: 0,
  gallery: [], nextSpot: 0,
  effects: [],
  lastMissFx: -99999,
  captionUntil: 0, bannerUntil: 0, spareRects: [],
  hitFx: [], laneFx: [], particles: [], partTs: 0,
  shake: 0, rollGlow: 0, targetPop: 0, flashUntil: 0,
  lastTs: 0, autoRollAcc: 0, audioToken: 0,
  result: null,
  goingEnd: false,
};

/* ---------------- 画像 ---------------- */
const IMG = { bg: null, mortar: null, mochi: null, faces: {} };
const FACE_FILES = {
  tsukite: 'assets/face_tsukite.png',
  kaeshite: 'assets/face_kaeshite.png',
  intruder_a: 'assets/face_intruder_a.png',
  intruder_b: 'assets/face_intruder_b.png',
  intruder_c: 'assets/face_intruder_c.png',
};
let imagesReady = false;
let mortarCanvas = null, bgLayer = null;

/* ---------------- 人物の定義（前作『餅をつく』から継承） ---------------- */
const PEOPLE = {
  tsukite: { id: 'tsukite', face: 'tsukite', skin: '#9a7569', hair: '#2c2a29', style: 'short', shirt: '#7d7b76', pants: '#3d3c3c', sway: 1.6 },
  kaeshite: { id: 'kaeshite', face: 'kaeshite', skin: '#8d7166', hair: '#1e1d1e', style: 'long', shirt: '#a1937c', apron: '#6c6254', pants: '#494339', sway: 1.4 },
  intruder_a: { id: 'intruder_a', face: 'intruder_a', skin: '#967166', hair: '#8f8d89', style: 'bald', shirt: '#56678b', pants: '#3c3f48', sway: 1.35 },
  intruder_b: { id: 'intruder_b', face: 'intruder_b', skin: '#9c796c', hair: '#232221', style: 'short', shirt: '#55555b', pants: '#35353a', sway: 1.9 },
  intruder_c: { id: 'intruder_c', face: 'intruder_c', skin: '#8f7163', hair: '#4b4947', style: 'perm', shirt: '#7f6e69', apron: '#8a7b70', pants: '#4a4038', sway: 1.25 },
};
const CROWD_FACES = ['tsukite', 'kaeshite', 'intruder_a', 'intruder_b', 'intruder_c'];
const CROWD_PALETTES = [
  { shirt: '#6c6a62', pants: '#3f3d39' }, { shirt: '#4f5872', pants: '#2f3442' }, { shirt: '#7a6d5f', pants: '#443b32' },
  { shirt: '#6f6259', pants: '#3d3632' }, { shirt: '#5c6148', pants: '#34382c' }, { shirt: '#736a63', pants: '#433d39' },
  { shirt: '#5a5560', pants: '#37333c' }, { shirt: '#837a6a', pants: '#464136' }, { shirt: '#4c5654', pants: '#2d3331' },
  { shirt: '#6b5f58', pants: '#3c332f' }, { shirt: '#8a7f74', apron: '#6a6055', pants: '#403a33' }, { shirt: '#5b6470', apron: '#4b5259', pants: '#33363c' },
];
const GALLERY_SPOTS = [
  { x: 0.085, g: 0.645, sc: 0.60 }, { x: 0.915, g: 0.645, sc: 0.60 },
  { x: 0.245, g: 0.590, sc: 0.54 }, { x: 0.760, g: 0.590, sc: 0.54 },
  { x: 0.055, g: 0.560, sc: 0.50 }, { x: 0.945, g: 0.560, sc: 0.50 },
  { x: 0.420, g: 0.545, sc: 0.48 }, { x: 0.590, g: 0.545, sc: 0.48 },
  { x: 0.160, g: 0.520, sc: 0.44 }, { x: 0.840, g: 0.520, sc: 0.44 },
  { x: 0.300, g: 0.505, sc: 0.42 }, { x: 0.700, g: 0.505, sc: 0.42 },
  { x: 0.500, g: 0.492, sc: 0.40 }, { x: 0.025, g: 0.492, sc: 0.38 },
  { x: 0.975, g: 0.492, sc: 0.38 }, { x: 0.365, g: 0.472, sc: 0.36 },
];
const GALLERY_MAX = GALLERY_SPOTS.length;
const MISS_ITEMS = [
  { id: 'key', name: '鍵' }, { id: 'sock', name: '靴下' }, { id: 'phone', name: 'スマホ' },
  { id: 'glasses', name: 'めがね' }, { id: 'brush', name: '歯ブラシ' }, { id: 'mikan', name: 'みかん' },
];

/* ---------------- 小さなヘルパー ---------------- */
function rgbOf(col) {
  if (col && col.charAt(0) === '#') { const n = parseInt(col.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  const m = String(col || '').match(/\d+/g);
  return m && m.length >= 3 ? [+m[0], +m[1], +m[2]] : [128, 128, 128];
}
function shade(hex, f) {
  const c = rgbOf(hex);
  return 'rgb(' + Math.max(0, Math.min(255, Math.round(c[0] * f))) + ',' + Math.max(0, Math.min(255, Math.round(c[1] * f))) + ',' + Math.max(0, Math.min(255, Math.round(c[2] * f))) + ')';
}
function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}
function fmt(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

/* ---------------- 画像の読み込み ---------------- */
function loadImages() {
  const list = [['bg', 'assets/bg_garden.jpg'], ['mortar', 'assets/usu_mochi.jpg'], ['mochi', 'assets/mochi.jpg']];
  for (const id in FACE_FILES) list.push(['face_' + id, FACE_FILES[id]]);
  let left = list.length;
  const finish = () => { left--; if (left > 0) return; imagesReady = true; if (G.screen === 'play') { buildStageLayer(); } };
  for (const pair of list) {
    const key = pair[0], src = pair[1];
    const im = new Image();
    im.onload = () => {
      try {
        if (key.indexOf('face_') === 0) {
          const id = key.slice(5);
          const c = document.createElement('canvas'); c.width = 256; c.height = 256;
          const g = c.getContext('2d');
          try { g.imageSmoothingQuality = 'high'; } catch (e) {}
          g.drawImage(im, 0, 0, 256, 256);
          IMG.faces[id] = c;
        } else {
          IMG[key] = im;
          if (key === 'mortar') buildMortarCanvas(im);
        }
      } catch (e) { console.warn('image prep failed', src, e); }
      finish();
    };
    im.onerror = () => { console.warn('image error', src); finish(); };
    im.src = src;
  }
}
function buildMortarCanvas(im) {
  const c = document.createElement('canvas'); c.width = 360; c.height = 270;
  const g = c.getContext('2d');
  g.save();
  g.translate(360 * 0.501, 270 * 0.482);
  g.scale(360 * 0.345, 270 * 0.372);
  const gr = g.createRadialGradient(0, 0, 0.84, 0, 0, 1.04);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.78, 'rgba(0,0,0,0.98)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1.2, 0, 6.2832); g.fill();
  g.restore();
  g.globalCompositeOperation = 'source-in';
  g.drawImage(im, 0, 0, 360, 270);
  mortarCanvas = c;
}
function buildStageLayer() {
  if (!stageW || !stageH) return;
  const pw = stageW + 24, ph = stageH + 24;
  const c = document.createElement('canvas');
  c.width = Math.ceil(pw * stageDpr); c.height = Math.ceil(ph * stageDpr);
  const g = c.getContext('2d');
  g.setTransform(stageDpr, 0, 0, stageDpr, 0, 0);
  const im = IMG.bg;
  if (im) {
    const iw = im.naturalWidth || 720, ih = im.naturalHeight || 960;
    const s = Math.max(pw / iw, ph / ih) * 1.03;
    const sw = iw * s, sh = ih * s;
    g.drawImage(im, (pw - sw) * 0.45, (ph - sh) * 0.5, sw, sh);
  } else { g.fillStyle = '#c9c5b7'; g.fillRect(0, 0, pw, ph); }
  const gr = g.createLinearGradient(0, ph * 0.62, 0, ph);
  gr.addColorStop(0, 'rgba(30,26,20,0)'); gr.addColorStop(1, 'rgba(30,26,20,0.30)');
  g.fillStyle = gr; g.fillRect(0, 0, pw, ph);
  const vg = g.createRadialGradient(pw / 2, ph * 0.48, ph * 0.30, pw / 2, ph * 0.48, ph * 0.74);
  vg.addColorStop(0, 'rgba(20,18,14,0)'); vg.addColorStop(1, 'rgba(20,18,14,0.22)');
  g.fillStyle = vg; g.fillRect(0, 0, pw, ph);
  bgLayer = c;
}

/* ---------------- キャンバスのサイズ ---------------- */
let stageW = 0, stageH = 0, stageDpr = 1;
let laneW = 0, laneH = 0, laneDpr = 1;
let stageCtx = null, laneCtx = null;
function resizeCanvases() {
  if (G.screen !== 'play') return;
  stageCtx = el.stage.getContext('2d');
  laneCtx = el.lane.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = el.stageFrame.clientWidth, h = el.stageFrame.clientHeight;
  if (w && h && (w !== stageW || h !== stageH || dpr !== stageDpr)) {
    stageW = w; stageH = h; stageDpr = dpr;
    el.stage.width = Math.round(w * dpr); el.stage.height = Math.round(h * dpr);
    buildStageLayer();
  }
  const lw = el.laneFrame.clientWidth, lh = el.laneFrame.clientHeight;
  if (lw && lh && (lw !== laneW || lh !== laneH || dpr !== laneDpr)) {
    laneW = lw; laneH = lh; laneDpr = dpr;
    el.lane.width = Math.round(lw * dpr); el.lane.height = Math.round(lh * dpr);
  }
}
window.addEventListener('resize', () => { if (G.screen === 'play') resizeCanvases(); });

/* ---------------- ステージのレイアウト ---------------- */
function stageLayout() {
  const W = stageW, H = stageH, u = W / 390;
  const chH = Math.min(H * 0.62, W * 0.86);
  const unit = chH / 100;
  const ground = H * 0.995;
  const mx = W * 0.50;
  const mw = Math.min(W * 0.46, 190 * u);
  const mh = mw * 0.75;
  const mBottom = H * 0.975;
  const mTop = mBottom - mh;
  const tsukiteX = Math.max(mx - mw * 0.74, -mw * 0.12);
  return { W, H, u, unit, ground, mx, mw, mh, mTop, mBottom, tsukiteX };
}

/* ============================================================
   人物の描画（前作『餅をつく』から継承・簡略化）
   ============================================================ */
function drawHeadShape(ctx, def) {
  ctx.fillStyle = def.hair;
  if (def.style === 'long') { ctx.beginPath(); ctx.ellipse(0, 2.0, 13.6, 15.2, 0, 0, 6.2832); ctx.fill(); }
  else if (def.style === 'perm') { ctx.beginPath(); ctx.ellipse(0, 0.5, 13.4, 14.0, 0, 0, 6.2832); ctx.fill(); }
  if (def.style === 'short' || def.style === 'long') { ctx.beginPath(); ctx.ellipse(0, -4.2, 11.8, 11.2, 0, 0, 6.2832); ctx.fill(); }
  else if (def.style === 'perm') {
    const curls = [[-9.6, -8.2, 4.8], [0, -10.0, 5.2], [9.6, -8.2, 4.8], [-5.4, -6.4, 5.8], [5.4, -6.4, 5.8]];
    for (const c of curls) { ctx.beginPath(); ctx.arc(c[0], c[1], c[2], 0, 6.2832); ctx.fill(); }
  }
  if (def.crowd) { ctx.fillStyle = def.skin; }
  else {
    const g = ctx.createLinearGradient(-11, 0, 11, 0);
    g.addColorStop(0, shade(def.skin, 1.12)); g.addColorStop(0.6, def.skin); g.addColorStop(1, shade(def.skin, 0.80));
    ctx.fillStyle = g;
  }
  ctx.beginPath(); ctx.ellipse(0, 0, 10.6, 13.6, 0, 0, 6.2832); ctx.fill();
  ctx.fillStyle = def.skin;
  ctx.beginPath(); ctx.ellipse(-10.5, 0.8, 1.6, 3.1, 0, 0, 6.2832); ctx.fill();
  ctx.beginPath(); ctx.ellipse(10.5, 0.8, 1.6, 3.1, 0, 0, 6.2832); ctx.fill();
  ctx.fillStyle = def.hair;
  if (def.style === 'long') { rr(ctx, -13.2, -6.5, 4.2, 19.5, 2.0); ctx.fill(); rr(ctx, 9.0, -6.5, 4.2, 19.5, 2.0); ctx.fill(); }
  else if (def.style === 'bald') {
    ctx.beginPath(); ctx.ellipse(-10.8, -1.2, 2.5, 5.2, 0, 0, 6.2832); ctx.fill();
    ctx.beginPath(); ctx.ellipse(10.8, -1.2, 2.5, 5.2, 0, 0, 6.2832); ctx.fill();
  } else if (def.style === 'perm') {
    const side = [[-11.8, -3.0, 3.8], [11.8, -3.0, 3.8], [-11.2, 3.2, 3.2], [11.2, 3.2, 3.2]];
    for (const c of side) { ctx.beginPath(); ctx.arc(c[0], c[1], c[2], 0, 6.2832); ctx.fill(); }
  }
  const fc = IMG.faces[def.face || def.id];
  const zf = def.faceZoom || 1;
  ctx.save();
  ctx.beginPath(); ctx.ellipse(0, -0.3, 10.1, 13.0, 0, 0, 6.2832); ctx.clip();
  if (fc) ctx.drawImage(fc, -10.9 * zf, -13.9 * zf, 21.8 * zf, 27.4 * zf);
  else { ctx.fillStyle = shade(def.skin, 1.05); ctx.fillRect(-11, -14, 22, 28); }
  if (!def.crowd) {
    const sg = ctx.createLinearGradient(0, 4, 0, 13);
    sg.addColorStop(0, 'rgba(40,30,24,0)'); sg.addColorStop(1, 'rgba(40,30,24,0.22)');
    ctx.fillStyle = sg; ctx.fillRect(-11, 4, 22, 10);
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(40,32,27,0.35)'; ctx.lineWidth = 0.55;
  ctx.beginPath(); ctx.ellipse(0, -0.3, 10.1, 13.0, 0, 0, 6.2832); ctx.stroke();
}
function buildHeadSprite(def) {
  const PX = 4;
  const c = document.createElement('canvas'); c.width = 32 * PX; c.height = 36 * PX;
  const g = c.getContext('2d');
  g.setTransform(PX, 0, 0, PX, 16 * PX, 18 * PX);
  drawHeadShape(g, def);
  return c;
}
function drawBody(ctx, def, t, ph, opts) {
  const opts2 = opts || {};
  const sway = Math.sin(t * (def.sway || 1.6) + ph) * 0.5;
  // 脚
  ctx.fillStyle = def.pants;
  rr(ctx, -6.6, -33, 5.9, 33, 2.4); ctx.fill();
  rr(ctx, 0.7, -33, 5.9, 33, 2.4); ctx.fill();
  // 胴
  if (def.crowd) { ctx.fillStyle = def.shirt; }
  else {
    const tg = ctx.createLinearGradient(-10.8, 0, 10.8, 0);
    tg.addColorStop(0, shade(def.shirt, 1.10)); tg.addColorStop(0.55, def.shirt); tg.addColorStop(1, shade(def.shirt, 0.84));
    ctx.fillStyle = tg;
  }
  rr(ctx, -10.8, -70 + sway * 0.2, 21.6, 43, 10.2); ctx.fill();
  if (def.apron) { ctx.fillStyle = def.apron; rr(ctx, -7.8, -64, 15.6, 28, 2.2); ctx.fill(); ctx.fillRect(-5.8, -74, 2.8, 11); ctx.fillRect(3.0, -74, 2.8, 11); }
  // 腕（下ろした両腕）
  if (!opts2.noArms) {
    ctx.fillStyle = def.shirt;
    rr(ctx, -13.4, -66 + sway * 0.2, 5.2, 29, 2.6); ctx.fill();
    rr(ctx, 8.2, -66 - sway * 0.2, 5.2, 29, 2.6); ctx.fill();
    ctx.fillStyle = def.skin;
    ctx.beginPath(); ctx.arc(-10.8, -37.5 + sway * 0.2, 2.5, 0, 6.2832); ctx.fill();
    ctx.beginPath(); ctx.arc(10.8, -37.5 - sway * 0.2, 2.5, 0, 6.2832); ctx.fill();
  }
  // 首
  ctx.fillStyle = def.skin; rr(ctx, -2.9, -79, 5.8, 10, 1.6); ctx.fill();
  // 頭
  ctx.save();
  ctx.translate(0, -86.5 + sway);
  if (def.flip) ctx.scale(-1, 1);
  ctx.rotate(Math.sin(t * 0.85 + ph) * 0.04);
  if (def.crowd) {
    if (!def.headSprite) def.headSprite = buildHeadSprite(def);
    ctx.drawImage(def.headSprite, -16, -18, 32, 36);
  } else drawHeadShape(ctx, def);
  ctx.restore();
}
function drawFigure(ctx, def, x, y, unit, t, ph, alpha, opts) {
  ctx.save();
  if (alpha != null) ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  const bw = def.bw || 1, bh = def.bh || 1;
  ctx.scale(unit * bw, unit * bh);
  drawBody(ctx, def, t, ph, opts);
  ctx.restore();
}

/* ---------------- ギャラリー（見物人） ---------------- */
let crowdSeq = 0;
function makeGalleryMember(spotIdx, now) {
  const pal = CROWD_PALETTES[crowdSeq % CROWD_PALETTES.length];
  const def = {
    id: 'g' + crowdSeq, crowd: true, face: CROWD_FACES[(crowdSeq * 2 + 3) % CROWD_FACES.length],
    skin: ['#9a7569', '#8d7166', '#967166', '#9c796c', '#8f7163'][crowdSeq % 5],
    hair: ['#2c2a29', '#232221', '#4b4947', '#8f8d89', '#1e1d1e'][crowdSeq % 5],
    style: ['short', 'long', 'bald', 'short', 'perm'][crowdSeq % 5],
    shirt: pal.shirt, pants: pal.pants, apron: pal.apron,
    flip: (crowdSeq % 2) === 1, bw: 0.95 + ((crowdSeq * 37) % 11) / 100, bh: 0.93 + ((crowdSeq * 53) % 14) / 100,
    sway: 1.2 + ((crowdSeq * 17) % 10) / 10,
  };
  crowdSeq++;
  const spot = GALLERY_SPOTS[spotIdx % GALLERY_SPOTS.length];
  return { def, spot, spotIdx, arriveAt: now, leaveAt: null, ph: (crowdSeq * 1.7) % 6.28 };
}
function addGallery(n, now) {
  for (let i = 0; i < n; i++) {
    if (G.gallery.length >= GALLERY_MAX) return;
    // 空いているスポットを探す
    let idx = -1;
    for (let k = 0; k < GALLERY_MAX; k++) {
      const cand = (G.nextSpot + k) % GALLERY_MAX;
      if (!G.gallery.some(m => m.spotIdx === cand && m.leaveAt == null)) { idx = cand; break; }
    }
    if (idx < 0) return;
    G.nextSpot = (idx + 1) % GALLERY_MAX;
    G.gallery.push(makeGalleryMember(idx, now));
  }
}
function galleryLeaveOne(now) {
  const living = G.gallery.filter(m => m.leaveAt == null);
  if (living.length <= 2) return false;
  const m = living[living.length - 1];
  m.leaveAt = now;
  return true;
}
function livingGalleryCount() { return G.gallery.filter(m => m.leaveAt == null).length; }

/* ---------------- ステージの描画 ---------------- */
function drawStage(ts) {
  const ctx = stageCtx;
  if (!ctx || !stageW || !stageH) return;
  const L = stageLayout();
  const t = ts / 1000;
  ctx.setTransform(stageDpr, 0, 0, stageDpr, 0, 0);
  ctx.globalAlpha = 1;
  ctx.clearRect(0, 0, stageW, stageH);

  // 背景
  if (bgLayer) ctx.drawImage(bgLayer, -12, -12, stageW + 24, stageH + 24);
  else { ctx.fillStyle = '#c9c5b7'; ctx.fillRect(0, 0, stageW, stageH); }

  // サビ：暖かい光
  if (G.hot) {
    const hg = ctx.createRadialGradient(L.mx, L.mTop, L.mw * 0.2, L.mx, L.mTop, L.H * 0.9);
    const pulse = 0.16 + 0.05 * Math.sin(t * 6.0);
    hg.addColorStop(0, 'rgba(236, 176, 78, ' + pulse.toFixed(3) + ')');
    hg.addColorStop(1, 'rgba(236, 176, 78, 0)');
    ctx.fillStyle = hg; ctx.fillRect(0, 0, stageW, stageH);
  }
  // 連打中：舞台が熱く赤らむ
  if (G.rollActive || G.rollGlow > 0.01) {
    const glow = Math.min(1, G.rollGlow + (G.rollActive ? 0.12 + 0.04 * Math.sin(t * 9) : 0));
    const rgg = ctx.createRadialGradient(L.mx, L.mTop + L.mh * 0.4, L.mw * 0.1, L.mx, L.mTop + L.mh * 0.4, L.H * 0.95);
    rgg.addColorStop(0, 'rgba(255, 168, 66, ' + (0.10 + 0.26 * glow).toFixed(3) + ')');
    rgg.addColorStop(0.55, 'rgba(255, 110, 40, ' + (0.05 + 0.14 * glow).toFixed(3) + ')');
    rgg.addColorStop(1, 'rgba(255, 80, 20, 0)');
    ctx.fillStyle = rgg; ctx.fillRect(0, 0, stageW, stageH);
  }

  // ギャラリー（奥）
  const now = ts;
  for (const m of G.gallery) {
    const sp = m.spot;
    let x = L.W * sp.x, y = L.H * sp.g, alpha = 1;
    const sc = sp.sc;
    const unit = L.unit * sc;
    if (m.arriveAt != null && now - m.arriveAt < 520) {
      const e = Math.max(0, (now - m.arriveAt) / 520);
      const es = 1 - Math.pow(1 - e, 3);
      const fromLeft = sp.x < 0.5;
      x += (fromLeft ? -1 : 1) * (1 - es) * (L.W * 0.35 + 40);
      alpha = Math.min(1, 0.1 + e * 2.5);
    }
    if (m.leaveAt != null) {
      const e = Math.max(0, (now - m.leaveAt) / 520);
      if (e >= 1) continue;
      const fromLeft = sp.x < 0.5;
      x += (fromLeft ? -1 : 1) * e * (L.W * 0.4 + 40);
      alpha = 1 - e * 0.9;
    }
    // 控えめな影
    ctx.save();
    ctx.globalAlpha = alpha * 0.35;
    ctx.fillStyle = 'rgba(20,16,12,0.5)';
    ctx.beginPath(); ctx.ellipse(x, y, 20 * unit * 0.5, 5 * unit * 0.5, 0, 0, 6.2832); ctx.fill();
    ctx.restore();
    drawFigure(ctx, m.def, x, y, unit, t, m.ph, alpha);
  }
  // 帰った人を片付け
  if (G.gallery.some(m => m.leaveAt != null && now - m.leaveAt >= 520)) {
    G.gallery = G.gallery.filter(m => !(m.leaveAt != null && now - m.leaveAt >= 520));
  }

  // つき手（メインの人物・臼の左）
  const tsuDef = PEOPLE.tsukite;
  const tsuX = L.tsukiteX, tsuY = L.ground;
  drawFigure(ctx, tsuDef, tsuX, tsuY, L.unit, t, 0.7, 1, { noArms: false });

  // 臼
  const mcX = L.mx, mcY = L.mTop + 0.43 * L.mh;
  drawMortar(ctx, L, t);
  drawMochi(ctx, L, mcX, mcY, t);
  drawRollMochi(ctx, L, mcX, mcY, t);
  drawMissFx(ctx, L, mcX, mcY, t, now);
  drawMallet(ctx, L, tsuX, tsuY, mcX, mcY, t);
  drawHitFx(ctx, L, mcX, mcY, now);
  if (G.hot) drawHotSparkle(ctx, L, t, now);
  // お餅完成の金色フラッシュ
  if (G.flashUntil > now) {
    const fa = Math.max(0, (G.flashUntil - now) / 900);
    ctx.save(); ctx.globalAlpha = fa * 0.5; ctx.fillStyle = '#ffe9a8';
    ctx.fillRect(0, 0, stageW, stageH); ctx.restore();
  }
  // 粒子（餅つぶ・花びら・金スパーク）
  const pdt = Math.min(0.05, Math.max(0, (now - (G.partTs || now)) / 1000));
  G.partTs = now;
  drawParticles(ctx, now, pdt);
}

function drawMortar(ctx, L, t) {
  if (!mortarCanvas) return;
  const sq = G.squish;
  // 影
  ctx.save(); ctx.globalAlpha = 0.8; ctx.fillStyle = 'rgba(16,14,11,0.45)';
  ctx.beginPath(); ctx.ellipse(L.mx, L.mBottom - L.mh * 0.06, L.mw * 0.5, L.mh * 0.12, 0, 0, 6.2832); ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.translate(L.mx, L.mBottom);
  ctx.scale(1 + 0.03 * sq, 1 - 0.05 * sq);
  ctx.drawImage(mortarCanvas, -L.mw / 2, -L.mh, L.mw, L.mh);
  ctx.restore();
}

function mochiEllipse(ctx, cx, cy, rx, ry, rot, alpha) {
  ctx.save();
  ctx.translate(cx, cy);
  if (rot) ctx.rotate(rot);
  ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, 6.2832); ctx.clip();
  ctx.globalAlpha = alpha == null ? 1 : alpha;
  if (IMG.mochi) ctx.drawImage(IMG.mochi, -rx * 1.05, -ry * 1.15, rx * 2.1, ry * 2.3);
  else { ctx.fillStyle = '#efece2'; ctx.fillRect(-rx * 1.1, -ry * 1.2, rx * 2.2, ry * 2.4); }
  const hg = ctx.createRadialGradient(-rx * 0.25, -ry * 0.4, ry * 0.1, 0, 0, rx * 1.05);
  hg.addColorStop(0, 'rgba(255,255,250,0.45)');
  hg.addColorStop(0.6, 'rgba(245,243,236,0.04)');
  hg.addColorStop(1, 'rgba(110,102,88,0.36)');
  ctx.fillStyle = hg; ctx.fillRect(-rx * 1.1, -ry * 1.2, rx * 2.2, ry * 2.4);
  ctx.restore();
  ctx.save();
  ctx.translate(cx, cy);
  if (rot) ctx.rotate(rot);
  ctx.strokeStyle = 'rgba(70,62,50,0.35)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, 6.2832); ctx.stroke();
  ctx.restore();
}

function drawMochi(ctx, L, mcX, mcY, t) {
  const rx = L.mw * (125 / 720), ry = L.mh * (82 / 540);
  const sq = G.squish, tn = G.turn;
  // ついた瞬間のへこみ
  if (sq > 0.02) {
    ctx.save();
    ctx.translate(mcX, mcY + ry * 0.2);
    ctx.scale(1, 0.55);
    const dg = ctx.createRadialGradient(0, 0, 1, 0, 0, rx * 0.9);
    dg.addColorStop(0, 'rgba(88,82,68,' + (0.42 * sq).toFixed(3) + ')');
    dg.addColorStop(1, 'rgba(88,82,68,0)');
    ctx.fillStyle = dg; ctx.beginPath(); ctx.arc(0, 0, rx * 0.9, 0, 6.2832); ctx.fill();
    ctx.restore();
  }
  // 本体
  ctx.save();
  ctx.translate(mcX - tn * 1.2 * L.u, mcY - tn * 3.2 * L.u);
  ctx.rotate(-0.08 * tn);
  ctx.scale(1 + 0.05 * tn - 0.10 * sq, 1 + 0.20 * tn - 0.26 * sq);
  mochiEllipse(ctx, 0, 0, rx, ry, 0, 1);
  ctx.restore();
}

function drawRollMochi(ctx, L, mcX, mcY, t) {
  if (G.rollActive == null) {
    // 余韻で縮む
    if (G.rollStretch > 0.01) G.rollStretch = Math.max(0, G.rollStretch - 0.04);
    else return;
  }
  const s = G.rollStretch; // 0..2
  if (s <= 0.01) return;
  const rx0 = L.mw * (125 / 720), ry0 = L.mh * (82 / 540);
  const wob = Math.sin(t * 22) * 0.03 * s;
  const rx = rx0 * (1 + s * 2.1) * (1 + wob);
  const ry = ry0 * (1 - 0.22 * Math.min(1, s));
  const rot = -0.30 - 0.06 * s;
  mochiEllipse(ctx, mcX + Math.cos(rot) * rx * 0.55, mcY + Math.sin(rot) * rx * 0.55, rx, ry, rot, 1);
  // 伸びた先の照り
  const tipX = mcX + Math.cos(rot) * rx * 1.5, tipY = mcY + Math.sin(rot) * rx * 1.5;
  ctx.save();
  const g = ctx.createRadialGradient(tipX, tipY, 1, tipX, tipY, ry * 0.9);
  g.addColorStop(0, 'rgba(255,255,248,0.5)'); g.addColorStop(1, 'rgba(255,255,248,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(tipX, tipY, ry * 0.9, 0, 6.2832); ctx.fill();
  ctx.restore();
}

function drawMallet(ctx, L, tsuX, tsuY, mcX, mcY, t) {
  const unit = L.unit;
  const out = 1; // 臼は右側
  const shX = tsuX + out * 9.5 * unit;
  const shY = tsuY - 63 * unit;
  const strikeX = mcX - L.mw * 0.05, strikeY = mcY - 2;
  const len = Math.max(24 * unit, Math.hypot(strikeX - shX, strikeY - shY));
  const downAng = Math.atan2(strikeY - shY, strikeX - shX);
  const upAng = -Math.PI * 0.30; // 振りかぶった位置（右上）
  const k = Math.max(0, Math.min(1, G.kineK));
  const rest = Math.sin(t * 1.4) * 0.04 * (1 - k);
  const ang = upAng + (downAng - upAng) * k + rest;
  const dx = Math.cos(ang), dy = Math.sin(ang);
  const tipX = shX + dx * (len + 10 * unit), tipY = shY + dy * (len + 10 * unit);
  const handX = shX + dx * len * 0.62, handY = shY + dy * len * 0.62;

  // 腕（肩 → 握り手）
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = PEOPLE.tsukite.shirt;
  ctx.lineWidth = 5.0 * unit;
  ctx.beginPath(); ctx.moveTo(shX, shY + 2 * unit);
  ctx.quadraticCurveTo((shX + handX) / 2 + 3 * unit, (shY + handY) / 2 + 5 * unit, handX, handY);
  ctx.stroke();
  // 杵の柄
  ctx.strokeStyle = '#8a7054';
  ctx.lineWidth = 2.0 * unit;
  ctx.beginPath(); ctx.moveTo(shX - dx * 4 * unit, shY - dy * 4 * unit); ctx.lineTo(tipX, tipY); ctx.stroke();
  ctx.strokeStyle = 'rgba(220,196,158,0.55)';
  ctx.lineWidth = 0.6 * unit;
  ctx.beginPath(); ctx.moveTo(shX, shY); ctx.lineTo(tipX, tipY); ctx.stroke();
  // 杵の頭
  ctx.save();
  ctx.translate(tipX, tipY);
  ctx.rotate(ang + Math.PI / 2);
  const hw = 7.2 * unit, hl = 11.5 * unit;
  const wg = ctx.createLinearGradient(-hw, 0, hw, 0);
  wg.addColorStop(0, '#9a7e5c'); wg.addColorStop(0.5, '#7a6248'); wg.addColorStop(1, '#5c4835');
  ctx.fillStyle = wg;
  rr(ctx, -hw, -hl, hw * 2, hl * 2, 4 * unit); ctx.fill();
  ctx.strokeStyle = 'rgba(40,28,18,0.5)'; ctx.lineWidth = 0.7 * unit;
  rr(ctx, -hw, -hl, hw * 2, hl * 2, 4 * unit); ctx.stroke();
  ctx.restore();
  // 握り手（手のひら）
  ctx.fillStyle = PEOPLE.tsukite.skin;
  ctx.beginPath(); ctx.arc(handX, handY, 2.8 * unit, 0, 6.2832); ctx.fill();
  ctx.restore();
}

/* ---------------- ミスの演出 ---------------- */
function triggerMissFx(ts) {
  if (ts - G.lastMissFx < 650) return;
  const now = ts;
  const types = [];
  if (livingGalleryCount() > 2) types.push('leave');
  types.push('hand', 'item');
  const type = types[Math.floor(Math.random() * types.length)];
  if (type === 'leave') {
    if (!galleryLeaveOne(now)) { triggerMissFxItem(now); return; }
    G.effects.push({ type: 'leave', start: now });
    showCaption('見物人が一人、帰った');
  } else if (type === 'hand') {
    G.effects.push({ type: 'hand', start: now });
    showCaption('手が挟まった');
  } else {
    triggerMissFxItem(now);
  }
  G.lastMissFx = ts;
}
function triggerMissFxItem(now) {
  const item = MISS_ITEMS[Math.floor(Math.random() * MISS_ITEMS.length)];
  G.effects.push({ type: 'item', start: now, item, tilt: Math.random() * 0.8 - 0.4 });
  showCaption('餅に' + item.name + 'が混ざった');
}
function drawMissFx(ctx, L, mcX, mcY, t, now) {
  const keep = [];
  for (const fx of G.effects) {
    const age = now - fx.start;
    if (fx.type === 'hand') {
      if (age > 1700) continue;
      keep.push(fx);
      const a = age < 140 ? age / 140 : (age > 1400 ? Math.max(0, 1 - (age - 1400) / 300) : 1);
      drawHandFx(ctx, L, mcX, mcY, t, a, fx.start);
    } else if (fx.type === 'item') {
      if (age > 2200) continue;
      keep.push(fx);
      const a = age < 160 ? age / 160 : (age > 1900 ? Math.max(0, 1 - (age - 1900) / 300) : 1);
      drawItemFx(ctx, L, mcX, mcY, t, a, age, fx);
    }
  }
  G.effects = keep;
}
function drawHandFx(ctx, L, mcX, mcY, t, alpha, start) {
  const age = performance.now() - start;
  const shake = Math.sin(t * 40) * 1.5 * L.u;
  const s = L.u * 1.15;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(mcX + L.mw * 0.04 + shake, mcY - L.mh * 0.05);
  ctx.rotate(-0.35);
  // 手のひら
  ctx.fillStyle = '#a67f6b';
  rr(ctx, -11 * s, -16 * s, 22 * s, 34 * s, 8 * s); ctx.fill();
  // 指（杵の下に挟まれている形）
  ctx.fillStyle = '#b28a75';
  for (let i = 0; i < 4; i++) { rr(ctx, (-12 + i * 6.3) * s, 10 * s, 5.4 * s, 14 * s, 2.6 * s); ctx.fill(); }
  ctx.fillStyle = '#c79c86';
  rr(ctx, -18 * s, -8 * s, 8 * s, 16 * s, 4 * s); ctx.fill(); // 親指
  ctx.strokeStyle = 'rgba(60,40,30,0.55)'; ctx.lineWidth = 1.2 * s;
  rr(ctx, -11 * s, -16 * s, 22 * s, 34 * s, 8 * s); ctx.stroke();
  // 痛みの線
  ctx.strokeStyle = 'rgba(150,40,30,0.75)'; ctx.lineWidth = 1.6 * s;
  for (let i = 0; i < 3; i++) {
    const a = -1.9 + i * 0.6;
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * 22 * s, Math.sin(a) * 20 * s - 14 * s);
    ctx.lineTo(Math.cos(a) * 30 * s, Math.sin(a) * 28 * s - 16 * s); ctx.stroke();
  }
  ctx.restore();
}
function drawItemFx(ctx, L, mcX, mcY, t, alpha, age, fx) {
  const s = L.u * 1.05;
  const sink = Math.min(1, age / 1500) * 6 * s;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(mcX + L.mw * 0.04 * (fx.tilt > 0 ? 1 : -1), mcY - 4 * s + sink);
  ctx.rotate(fx.tilt + Math.sin(t * 2.4) * 0.08);
  ctx.scale(s, s);
  drawItem(ctx, fx.item.id);
  ctx.restore();
}
function drawItem(ctx, id) {
  if (id === 'key') {
    ctx.strokeStyle = '#b58f2e'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(-14, -2, 8, 0, 6.2832); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-6, 2); ctx.lineTo(20, 6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(14, 5); ctx.lineTo(14, 13); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(20, 6); ctx.lineTo(20, 12); ctx.stroke();
  } else if (id === 'sock') {
    ctx.fillStyle = '#7e8896'; rr(ctx, -12, -20, 14, 30, 4); ctx.fill();
    rr(ctx, -12, 2, 26, 14, 6); ctx.fill();
    ctx.fillStyle = '#c9c9c2'; ctx.fillRect(-12, -20, 14, 5);
  } else if (id === 'phone') {
    ctx.fillStyle = '#26262a'; rr(ctx, -11, -19, 22, 38, 5); ctx.fill();
    ctx.fillStyle = '#b9c6c4'; rr(ctx, -8.5, -15, 17, 28, 2); ctx.fill();
    ctx.fillStyle = 'rgba(40,40,44,0.6)'; ctx.fillRect(-8.5, -2, 17, 1.5);
  } else if (id === 'glasses') {
    ctx.strokeStyle = '#3b3630'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(-11, 0, 8, 0, 6.2832); ctx.stroke();
    ctx.beginPath(); ctx.arc(11, 0, 8, 0, 6.2832); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-3, 0); ctx.lineTo(3, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-19, -2); ctx.lineTo(-24, -6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(19, -2); ctx.lineTo(24, -6); ctx.stroke();
  } else if (id === 'brush') {
    ctx.fillStyle = '#d9d4c6'; rr(ctx, -22, -3, 34, 6, 3); ctx.fill();
    ctx.fillStyle = '#4f7c9a'; rr(ctx, -14, -3, 12, 6, 2); ctx.fill();
    ctx.fillStyle = '#e9e5da';
    for (let i = 0; i < 4; i++) ctx.fillRect(12 + i * 2.4, -8, 1.6, 8);
  } else if (id === 'mikan') {
    ctx.fillStyle = '#d98a2b'; ctx.beginPath(); ctx.arc(0, 0, 13, 0, 6.2832); ctx.fill();
    ctx.fillStyle = '#5f7f3f'; ctx.beginPath(); ctx.ellipse(6, -12, 6, 2.6, -0.5, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = 'rgba(120,66,10,0.6)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, 13, 0, 6.2832); ctx.stroke();
  }
}

/* ---------------- ヒットの火花・衝撃波・粒子 ---------------- */
function drawHitFx(ctx, L, mcX, mcY, now) {
  const keep = [];
  for (const h of G.hitFx) {
    const life = h.res === 'roll' ? 260 : 500;
    const age = now - h.ts;
    if (age > life) continue;
    keep.push(h);
    const e = age / life, a = 1 - e;
    ctx.save();
    if (h.res === 'perfect') {
      const r = (14 + e * 56) * L.u;
      // 色別の衝撃波（赤＝つく／青＝こねる）
      ctx.globalAlpha = a;
      ctx.strokeStyle = h.k === 0 ? '#f2a45c' : '#8fbdf0';
      ctx.lineWidth = 5.5 * a * L.u;
      ctx.beginPath(); ctx.arc(h.x, h.y, r, 0, 6.2832); ctx.stroke();
      // 金色の二重リング
      ctx.strokeStyle = '#ffe08a'; ctx.lineWidth = 2.6 * a * L.u;
      ctx.beginPath(); ctx.arc(h.x, h.y, r * 0.62, 0, 6.2832); ctx.stroke();
      // 金色の光
      const g = ctx.createRadialGradient(h.x, h.y, 1, h.x, h.y, r * 1.2);
      g.addColorStop(0, 'rgba(255,236,170,' + (0.6 * a).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(255,220,120,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(h.x, h.y, r * 1.2, 0, 6.2832); ctx.fill();
    } else if (h.res === 'good') {
      // 控えめな白リング
      const r = (10 + e * 30) * L.u;
      ctx.globalAlpha = a * 0.8;
      ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = 3 * a * L.u;
      ctx.beginPath(); ctx.arc(h.x, h.y, r, 0, 6.2832); ctx.stroke();
    } else if (h.res === 'miss') {
      // 赤くブレる
      const r = (10 + e * 28) * L.u;
      const jit = Math.sin(now * 0.11) * 4.5 * a * L.u;
      ctx.globalAlpha = a * 0.9;
      ctx.strokeStyle = '#c8382a'; ctx.lineWidth = 3.4 * a * L.u;
      ctx.beginPath(); ctx.arc(h.x + jit, h.y, r, 0, 6.2832); ctx.stroke();
      ctx.globalAlpha = a * 0.55;
      ctx.beginPath(); ctx.arc(h.x - jit * 0.8, h.y + jit * 0.35, r * 0.72, 0, 6.2832); ctx.stroke();
    } else {
      // 連打の一撃：小さな波
      const r = (6 + e * 22) * L.u;
      ctx.globalAlpha = a * 0.75;
      ctx.strokeStyle = h.k === 0 ? '#ffcf8a' : '#a9d0ff';
      ctx.lineWidth = 2.6 * a * L.u;
      ctx.beginPath(); ctx.arc(h.x, h.y, r, 0, 6.2832); ctx.stroke();
    }
    ctx.restore();
  }
  G.hitFx = keep;
}
function pushParticle(p) {
  if (G.particles.length > 220) G.particles.shift();
  G.particles.push(p);
}
function spawnBurst(L, mcX, mcY, kind, res) {
  if (!L) return;
  const crumbCols = ['#f8f5ea', '#efeade', '#e6e0d0', '#fffdf4'];
  const petalCols = ['#f3d6d3', '#f7e6d8', '#ecd2c6', '#f5e2c2', '#f0d9dc'];
  const nCrumb = res === 'perfect' ? 12 : res === 'good' ? 4 : res === 'roll' ? 2 : 0;
  for (let i = 0; i < nCrumb; i++) {
    const a = -Math.PI * (0.12 + Math.random() * 0.76); // 上向きに扇状
    const sp = (res === 'perfect' ? 150 : 110) + Math.random() * 190;
    pushParticle({
      kind: 'crumb', x: mcX + (Math.random() - 0.5) * L.mw * 0.35, y: mcY - 2 * L.u,
      vx: Math.cos(a) * sp * L.u, vy: Math.sin(a) * sp * L.u,
      g: 900 * L.u, age: 0, life: 0.45 + Math.random() * 0.35,
      size: (1.6 + Math.random() * 2.2) * L.u, color: crumbCols[Math.floor(Math.random() * crumbCols.length)],
    });
  }
  if (res === 'perfect') {
    // 金のスパーク
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 170 + Math.random() * 260;
      pushParticle({
        kind: 'spark', x: mcX, y: mcY, vx: Math.cos(a) * sp * L.u, vy: Math.sin(a) * sp * L.u - 30 * L.u,
        g: 220 * L.u, age: 0, life: 0.24 + Math.random() * 0.26,
        size: (1.5 + Math.random() * 1.8) * L.u, rot: a, color: Math.random() < 0.5 ? '#ffe08a' : '#f7c95c',
      });
    }
    // 花びら
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI * (0.05 + Math.random() * 0.9);
      const sp = 90 + Math.random() * 150;
      pushParticle({
        kind: 'petal', x: mcX + (Math.random() - 0.5) * L.mw * 0.4, y: mcY - L.mh * 0.05,
        vx: Math.cos(a) * sp * L.u, vy: Math.sin(a) * sp * L.u,
        g: 380 * L.u, age: 0, life: 0.8 + Math.random() * 0.5, ph: Math.random() * 6.28,
        rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 9,
        size: (2.4 + Math.random() * 1.6) * L.u, color: petalCols[Math.floor(Math.random() * petalCols.length)],
      });
    }
  }
}
function drawParticles(ctx, now, dt) {
  if (!G.particles.length) return;
  const keep = [];
  for (const p of G.particles) {
    p.age += dt;
    if (p.age >= p.life) continue;
    p.vy += p.g * dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.kind === 'petal') { p.vx += Math.sin(p.age * 9 + p.ph) * 36 * dt; p.vy *= Math.exp(-dt * 1.2); p.rot += p.vr * dt; }
    const k = 1 - p.age / p.life;
    ctx.save();
    ctx.globalAlpha = Math.min(1, k * 1.7);
    if (p.kind === 'crumb') {
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.55 + 0.45 * k), 0, 6.2832); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath(); ctx.arc(p.x - p.size * 0.28, p.y - p.size * 0.28, p.size * 0.3, 0, 6.2832); ctx.fill();
    } else if (p.kind === 'spark') {
      const len = p.size * 3.4 * (0.4 + k);
      ctx.strokeStyle = p.color; ctx.lineWidth = p.size * k; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.x - Math.cos(p.rot) * len, p.y - Math.sin(p.rot) * len);
      ctx.lineTo(p.x + Math.cos(p.rot) * len, p.y + Math.sin(p.rot) * len);
      ctx.stroke();
    } else if (p.kind === 'petal') {
      ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.ellipse(0, 0, p.size * 1.7, p.size * 0.8, 0, 0, 6.2832); ctx.fill();
    }
    ctx.restore();
    keep.push(p);
  }
  G.particles = keep;
}
function drawHotSparkle(ctx, L, t, now) {
  ctx.save();
  for (let i = 0; i < 6; i++) {
    const ph = (t * 0.7 + i * 0.37) % 1;
    const x = L.W * (0.15 + ((i * 0.173) % 0.7));
    const y = L.H * (0.25 + ((i * 0.27) % 0.5)) - ph * 30;
    ctx.globalAlpha = (1 - ph) * 0.8;
    ctx.fillStyle = '#f4dc8c';
    ctx.beginPath(); ctx.arc(x, y, 2.2 * L.u, 0, 6.2832); ctx.fill();
  }
  ctx.restore();
}

/* ---------------- レーンの描画 ---------------- */
function hitXOf(W, H) { return Math.max(52, Math.min(W * 0.17, H * 0.52)); }
function drawLane(nowMs, ts) {
  const ctx = laneCtx;
  if (!ctx || !laneW || !laneH) return;
  const W = laneW, H = laneH;
  ctx.setTransform(laneDpr, 0, 0, laneDpr, 0, 0);
  ctx.globalAlpha = 1;
  // 和紙の帯
  ctx.fillStyle = '#efe8da'; ctx.fillRect(0, 0, W, H);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(120,110,90,0.10)'); g.addColorStop(0.18, 'rgba(120,110,90,0)');
  g.addColorStop(0.82, 'rgba(120,110,90,0)'); g.addColorStop(1, 'rgba(120,110,90,0.12)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  const hitX = hitXOf(W, H);
  const cy = H * 0.54;
  const pxPerMs = (W - hitX) / LEAD_MS;

  // レールの線
  ctx.strokeStyle = 'rgba(58,51,42,0.30)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(hitX, cy - 31); ctx.lineTo(W, cy - 31); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(hitX, cy + 31); ctx.lineTo(W, cy + 31); ctx.stroke();

  // 連打の帯
  for (const r of G.rolls) {
    if (nowMs < r.start - LEAD_MS - 200 || nowMs > r.end + 300) continue;
    const x0 = hitX + (r.start - nowMs) * pxPerMs;
    const x1 = hitX + (r.end - nowMs) * pxPerMs;
    const a = Math.max(hitX, x0), b = Math.min(W, x1);
    if (b <= a) continue;
    ctx.save();
    const bandOn = nowMs >= r.start && nowMs <= r.end;
    const bandA = bandOn ? Math.min(0.72, 0.42 + 0.3 * G.rollGlow) : 0.24;
    ctx.fillStyle = 'rgba(224,166,58,' + bandA.toFixed(3) + ')';
    ctx.fillRect(a, cy - 22, b - a, 44);
    ctx.strokeStyle = 'rgba(150,110,36,0.75)'; ctx.lineWidth = 1.2;
    ctx.strokeRect(a + 0.5, cy - 21.5, b - a - 1, 43);
    // 斜めの縞
    ctx.beginPath(); ctx.rect(a, cy - 22, b - a, 44); ctx.clip();
    ctx.strokeStyle = 'rgba(150,110,36,0.35)'; ctx.lineWidth = 5;
    const off = (nowMs * 0.12) % 22;
    for (let x = a - 30 + off; x < b + 30; x += 22) {
      ctx.beginPath(); ctx.moveTo(x, cy + 22); ctx.lineTo(x + 22, cy - 22); ctx.stroke();
    }
    ctx.restore();
  }

  // ノーツ
  const R = Math.min(19, H * 0.19);
  for (let i = G.nextIdx; i < G.notes.length; i++) {
    const n = G.notes[i];
    if (n.judged) continue;
    const dt = n.t - nowMs;
    if (dt > LEAD_MS + 60) break;
    if (dt < -GOOD_MS - 40) continue;
    const x = hitX + dt * pxPerMs;
    if (x < hitX - 26) continue;
    const pass = dt < 0 ? Math.max(0, 1 + dt / (GOOD_MS + 30)) : 1;
    ctx.save();
    ctx.globalAlpha = 0.35 + 0.65 * pass;
    // 影
    ctx.fillStyle = 'rgba(40,32,24,0.18)';
    ctx.beginPath(); ctx.arc(x + 1.5, cy + 2.5, R, 0, 6.2832); ctx.fill();
    // 本体
    const col = n.k === 0 ? '#a63d2b' : '#2e527e';
    const colHi = n.k === 0 ? '#c9583f' : '#48709f';
    const rg = ctx.createRadialGradient(x - R * 0.35, cy - R * 0.4, R * 0.15, x, cy, R);
    rg.addColorStop(0, colHi); rg.addColorStop(1, col);
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(x, cy, R, 0, 6.2832); ctx.fill();
    // 縁取り（和紙色）
    ctx.strokeStyle = '#f4efe1'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, cy, R - 1.5, 0, 6.2832); ctx.stroke();
    ctx.strokeStyle = 'rgba(40,30,22,0.55)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(x, cy, R + 0.5, 0, 6.2832); ctx.stroke();
    // 中身の印（赤は丸い粒、青は渦）
    ctx.fillStyle = 'rgba(250,244,228,0.92)';
    if (n.k === 0) {
      ctx.beginPath(); ctx.arc(x, cy, R * 0.34, 0, 6.2832); ctx.fill();
    } else {
      ctx.strokeStyle = 'rgba(250,244,228,0.92)'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(x, cy, R * 0.36, 0.4, 4.6); ctx.stroke();
    }
    ctx.restore();
  }

  // 判定リングへのヒット演出（リングが弾ける波）
  if (G.laneFx.length) {
    const keepFx = [];
    for (const fx of G.laneFx) {
      const life = fx.res === 'perfect' ? 480 : fx.res === 'roll' ? 240 : 400;
      const age = ts - fx.ts;
      if (age > life) continue;
      keepFx.push(fx);
      const e = age / life, a = 1 - e;
      ctx.save();
      if (fx.res === 'perfect') {
        const r = 24 + e * 40;
        ctx.globalAlpha = a;
        ctx.strokeStyle = fx.k === 0 ? '#e8774a' : '#5b93d6';
        ctx.lineWidth = 5 * a;
        ctx.beginPath(); ctx.arc(hitX, cy, r, 0, 6.2832); ctx.stroke();
        ctx.strokeStyle = '#ffe08a'; ctx.lineWidth = 2.4 * a;
        ctx.beginPath(); ctx.arc(hitX, cy, r * 0.7, 0, 6.2832); ctx.stroke();
        // 金のスパーク
        ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 2 * a; ctx.lineCap = 'round';
        for (let i = 0; i < 8; i++) {
          const ang = i * Math.PI / 4 + 0.3;
          const r0 = 27 + e * 16, r1 = r0 + 8 * (1 - e * 0.6);
          ctx.beginPath();
          ctx.moveTo(hitX + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
          ctx.lineTo(hitX + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
          ctx.stroke();
        }
      } else if (fx.res === 'good') {
        ctx.globalAlpha = a * 0.85;
        ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = 3 * a;
        ctx.beginPath(); ctx.arc(hitX, cy, 24 + e * 24, 0, 6.2832); ctx.stroke();
      } else if (fx.res === 'miss') {
        const jit = Math.sin(ts * 0.11) * 4 * a;
        ctx.globalAlpha = a * 0.9;
        ctx.strokeStyle = '#c8382a'; ctx.lineWidth = 3.2 * a;
        ctx.beginPath(); ctx.arc(hitX + jit, cy, 24 + e * 20, 0, 6.2832); ctx.stroke();
        ctx.beginPath(); ctx.arc(hitX - jit, cy + jit * 0.4, 24 + e * 20, 0, 6.2832); ctx.stroke();
      } else if (fx.res === 'roll') {
        ctx.globalAlpha = a * 0.8;
        ctx.strokeStyle = fx.k === 0 ? '#ffb066' : '#8fc0f5'; ctx.lineWidth = 2.6 * a;
        ctx.beginPath(); ctx.arc(hitX, cy, 22 + e * 18, 0, 6.2832); ctx.stroke();
      } else {
        // 空振り・押しただけの反応
        ctx.globalAlpha = a * 0.5;
        ctx.strokeStyle = fx.k === 0 ? '#e8a37c' : '#9dbce0'; ctx.lineWidth = 2 * a;
        ctx.beginPath(); ctx.arc(hitX, cy, 20 + e * 12, 0, 6.2832); ctx.stroke();
      }
      ctx.restore();
    }
    G.laneFx = keepFx;
  }

  // 的（左）
  const flashDon = G.pressFlash.don, flashKa = G.pressFlash.ka;
  const pop = G.targetPop;
  const tScale = 1 + 0.24 * pop;
  const tCol = G.pressKind === 0 ? '226,110,70' : '96,148,214';
  ctx.save();
  // 弾ける光（押した瞬間）
  if (pop > 0.04) {
    const g = ctx.createRadialGradient(hitX, cy, 8, hitX, cy, 46 * tScale);
    g.addColorStop(0, 'rgba(' + tCol + ',' + (0.5 * pop).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(' + tCol + ',0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(hitX, cy, 46 * tScale, 0, 6.2832); ctx.fill();
  }
  // 外枠
  ctx.fillStyle = 'rgba(240,237,226,0.95)';
  ctx.beginPath(); ctx.arc(hitX, cy, 29 * tScale, 0, 6.2832); ctx.fill();
  ctx.strokeStyle = pop > 0.04 ? 'rgba(' + tCol + ',' + (0.55 + 0.45 * pop).toFixed(3) + ')' : 'rgba(58,51,42,0.85)';
  ctx.lineWidth = 2 + 2.2 * pop;
  ctx.beginPath(); ctx.arc(hitX, cy, 29 * tScale, 0, 6.2832); ctx.stroke();
  // 内側の輪（押すと赤/青に光る）
  const innerCol = flashDon > 0.25 ? 'rgba(166,61,43,' + (0.35 + 0.45 * flashDon).toFixed(3) + ')'
    : flashKa > 0.25 ? 'rgba(46,82,126,' + (0.35 + 0.45 * flashKa).toFixed(3) + ')'
      : 'rgba(91,70,54,0.16)';
  ctx.fillStyle = innerCol;
  ctx.beginPath(); ctx.arc(hitX, cy, 22 * tScale, 0, 6.2832); ctx.fill();
  ctx.strokeStyle = 'rgba(91,70,54,0.85)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(hitX, cy, 22 * tScale, 0, 6.2832); ctx.stroke();
  // 中心の点
  ctx.fillStyle = 'rgba(91,70,54,0.55)';
  ctx.beginPath(); ctx.arc(hitX, cy, 3 * (1 + 0.4 * pop), 0, 6.2832); ctx.fill();
  ctx.restore();
}

/* ============================================================
   サウンド＆進行ロジック
   ============================================================ */
function showJudge(text, cls) {
  const j = el.judge;
  j.textContent = text;
  j.className = 'judge ' + cls;
  j.hidden = false;
  // アニメーションをやり直す
  j.style.animation = 'none';
  void j.offsetWidth;
  j.style.animation = '';
  clearTimeout(showJudge._t);
  showJudge._t = setTimeout(() => { j.hidden = true; }, 470);
}
let captionTimer = 0;
function showCaption(text, ms) {
  el.stageCaption.textContent = text;
  el.stageCaption.hidden = false;
  el.stageCaption.style.animation = 'none'; void el.stageCaption.offsetWidth; el.stageCaption.style.animation = '';
  clearTimeout(captionTimer);
  captionTimer = setTimeout(() => { el.stageCaption.hidden = true; }, ms || 1700);
}
function showBanner(main, sub, ms) {
  el.stageBannerMain.textContent = main;
  el.stageBannerSub.textContent = sub || '';
  el.stageBannerSub.hidden = !sub;
  el.stageBanner.hidden = false;
  el.stageBanner.style.animation = 'none'; void el.stageBanner.offsetWidth; el.stageBanner.style.animation = '';
  G.bannerUntil = performance.now() + (ms || 1600);
  clearTimeout(showBanner._t);
  showBanner._t = setTimeout(() => { el.stageBanner.hidden = true; }, ms || 1600);
}
function updateHud(bump) {
  el.hudScore.textContent = fmt(G.score);
  const cb = el.hudCombo.querySelector('b');
  if (cb) cb.textContent = String(G.combo);
  if (bump) {
    el.hudCombo.classList.remove('bump'); void el.hudCombo.offsetWidth; el.hudCombo.classList.add('bump');
    setTimeout(() => el.hudCombo.classList.remove('bump'), 90);
  }
  el.soulFill.style.width = Math.max(0, Math.min(100, G.soul)) + '%';
  el.soulBox.querySelector('.soul-bar').classList.toggle('full', G.soulFull);
  el.galleryCount.textContent = '見物人 ' + livingGalleryCount();
}

function addScorePerfect() {
  G.counts.perfect++;
  G.baseScore += 500;
  G.combo++;
  if (G.combo > G.maxCombo) G.maxCombo = G.combo;
  addSoul(G.soulPerNote);
  if (G.combo > 0 && G.combo % 25 === 0) addGallery(1, performance.now());
  G.score = G.baseScore + G.rollScore + G.completeBonus;
}
function addScoreGood() {
  G.counts.good++;
  G.baseScore += 200;
  G.combo++;
  if (G.combo > G.maxCombo) G.maxCombo = G.combo;
  addSoul(G.soulPerNote * 0.42);
  G.score = G.baseScore + G.rollScore + G.completeBonus;
}
function addSoul(v) {
  if (G.soulFull) return;
  G.soul = Math.max(0, Math.min(100, G.soul + v));
  if (G.soul >= 100) {
    G.soulFull = true;
    G.completeBonus = 3000;
    G.score = G.baseScore + G.rollScore + G.completeBonus;
    showBanner('お餅完成！', '臼いっぱいに、つきあがった');
    SFX.complete();
    G.flashUntil = performance.now() + 900;
  }
}
function loseSoul(v) { if (!G.soulFull) G.soul = Math.max(0, G.soul - v); }

function registerHit(note, result, ts) {
  note.judged = result;
  if (result === 'perfect') { addScorePerfect(); showJudge('良', 'j-perfect'); }
  else if (result === 'good') { addScoreGood(); showJudge('可', 'j-good'); }
  else {
    G.counts.miss++; G.combo = 0; loseSoul(G.soulPerNote * 1.6);
    showJudge('不可', 'j-miss'); SFX.miss();
    const L = stageLayout();
    G.laneFx.push({ ts: ts, k: note.k, res: 'miss' });
    G.hitFx.push({ ts: ts, x: L.mx, y: L.mTop + 0.43 * L.mh, k: note.k, res: 'miss' });
    triggerMissFx(ts);
  }
  updateHud(result !== 'miss');
}

function pressPad(btn) {
  btn.classList.remove('is-down');
  void btn.offsetWidth;          // アニメーションをやり直す
  btn.classList.add('is-down');
  clearTimeout(btn._downT);
  btn._downT = setTimeout(() => btn.classList.remove('is-down'), 110);
}

function onPress(kind, ts) {
  if (G.phase !== 'play') return;
  ensureAudioCtx(); resumeAudioCtx();
  // 押した瞬間の見た目（即応）
  const btn = kind === 0 ? el.btnDon : el.btnKa;
  pressPad(btn);
  if (kind === 0) G.pressFlash.don = 1; else G.pressFlash.ka = 1;
  G.pressKind = kind;
  G.targetPop = 1;
  G.kineK = 1;                   // 杵は空振りでも即座に振り下ろす
  const L = stageLayout();
  const mcX = L.mx, mcY = L.mTop + 0.43 * L.mh;

  const t = G.nowMs;

  // 連打タイム中？
  if (G.rollActive && t >= G.rollActive.start - 20 && t <= G.rollActive.end) {
    G.rollHits++;
    G.rollStretch = Math.min(2, G.rollHits / G.rollReq);
    el.lengthenPct.textContent = String(Math.round(G.rollStretch * 100));
    G.rollScore += 10;
    G.score = G.baseScore + G.rollScore + G.completeBonus;
    updateHud(false);
    // 連打の一撃ごとに餅が跳ねて舞台が熱くなる
    G.rollGlow = Math.min(1, G.rollGlow + 0.42);
    G.squish = Math.min(1.5, G.squish + 0.42 + 0.16 * G.rollStretch);
    G.shake = Math.max(G.shake, 1.3 + 1.4 * G.rollStretch);
    G.laneFx.push({ ts: ts, k: kind, res: 'roll' });
    G.hitFx.push({ ts: ts, x: mcX, y: mcY, k: kind, res: 'roll' });
    spawnBurst(L, mcX, mcY, kind, 'roll');
    SFX.tick(kind, G.rollHits);
    buzz(8);
    return;
  }

  // 一番近い未判定ノーツを探す
  let best = -1, bestAbs = Infinity;
  for (let i = G.nextIdx; i < G.notes.length && i < G.nextIdx + 3; i++) {
    const n = G.notes[i];
    if (n.judged) continue;
    const d = t - n.t;
    if (d > GOOD_MS) continue;
    if (d < -GOOD_MS) break;
    if (Math.abs(d) < bestAbs) { bestAbs = Math.abs(d); best = i; }
  }
  if (best < 0) {
    // 空打ち：杵は振り下ろし、打音と小さな波だけ出す
    if (kind === 0) SFX.don(); else SFX.ka();
    G.laneFx.push({ ts: ts, k: kind, res: 'press' });
    return;
  }
  // 間のノーツは見逃し
  for (let i = G.nextIdx; i < best; i++) {
    if (!G.notes[i].judged) { registerHit(G.notes[i], 'miss', ts); }
  }
  const n = G.notes[best];
  const d = Math.abs(t - n.t);
  if (n.k !== kind) {
    registerHit(n, 'miss', ts);
  } else {
    const res = d <= PERFECT_MS ? 'perfect' : 'good';
    registerHit(n, res, ts);
    G.laneFx.push({ ts: ts, k: kind, res: res });
    G.hitFx.push({ ts: ts, x: mcX, y: mcY, k: kind, res: res });
    if (kind === 0) { SFX.don(); }
    else { G.turn = 1; SFX.ka(); }
    if (res === 'perfect') {
      // 良：強めのぷるん＋画面が軽く揺れる＋金スパーク・花びら・餅つぶ
      G.squish = Math.min(1.5, G.squish + (kind === 0 ? 1.15 : 0.62));
      G.shake = Math.max(G.shake, kind === 0 ? 4.4 : 3.1);
      spawnBurst(L, mcX, mcY, kind, 'perfect');
      buzz(12);
    } else {
      G.squish = Math.min(1.5, G.squish + (kind === 0 ? 0.5 : 0.28));
      G.shake = Math.max(G.shake, 1.6);
      spawnBurst(L, mcX, mcY, kind, 'good');
      buzz(6);
    }
  }
  G.nextIdx = Math.max(G.nextIdx, best + 1);
  // 先頭の判定済みを進める
  while (G.nextIdx < G.notes.length && G.notes[G.nextIdx].judged) G.nextIdx++;
  updateHud(false);
}

function processMisses(t, ts) {
  while (G.nextIdx < G.notes.length) {
    const n = G.notes[G.nextIdx];
    if (n.judged) { G.nextIdx++; continue; }
    if (t > n.t + GOOD_MS) {
      registerHit(n, 'miss', ts);
      G.nextIdx++;
    } else break;
  }
}

function processRolls(t, ts) {
  for (const r of G.rolls) {
    if (!r.started && t >= r.start && t <= r.end) {
      r.started = true; r.ended = false;
      G.rollActive = r; G.rollHits = 0; G.rollStretch = 0;
      G.rollReq = Math.max(6, (r.end - r.start) / 1000 * 8);
      el.lengthenTag.hidden = false; el.laneTag.hidden = false; el.lengthenPct.textContent = '0';
      el.stageFrame.classList.add('is-rolling');
      G.rollGlow = Math.max(G.rollGlow, 0.5);
      showBanner('餅のばしラッシュ！', '連打！ 赤でも青でも押す', 1500);
    }
    if (r.started && !r.ended && t > r.end) {
      r.ended = true; r.hits = G.rollHits;
      G.rollActive = null;
      el.stageFrame.classList.remove('is-rolling');
      el.laneTag.hidden = true;
      showBanner('のびた！', '連打 ' + G.rollHits + '回', 1400);
      setTimeout(() => { if (!G.rollActive) el.lengthenTag.hidden = true; }, 1200);
    }
    if (r.started && !r.ended && G.rollActive === r) { /* 継続中 */ }
  }
}

function processHot(t, ts) {
  let inHot = false;
  for (let i = 0; i < (G.song.hot || []).length; i++) {
    const h = G.song.hot[i];
    if (t >= h[0] && t < h[1]) {
      inHot = true;
      if (G.hotIdx !== i) {
        G.hotIdx = i;
        addGallery(2, ts);
        // 連打開始とサビ開始が重なるときは、連打の告知を優先する
        if (performance.now() >= G.bannerUntil) showBanner('囃子が入った', '見物人が増えた', 1300);
        updateHud(false);
      }
      break;
    }
  }
  if (inHot !== G.hot) {
    G.hot = inHot;
    el.stageFrame.classList.toggle('is-hot', inHot);
  }
  if (!inHot && G.hotIdx >= 0) {
    // 次のサビまでリセットしない（同じサビで二重に増やさない）
  }
}

/* ============================================================
   曲の開始・終了・結果
   ============================================================ */
function beginSong(song, chart) {
  ensureAudioCtx(); resumeAudioCtx();
  G.song = song; G.chart = chart; G.diff = chart;
  G.notes = chart.notes.map(n => ({ t: n.t, k: n.k, judged: null }));
  G.rolls = chart.rolls.map(r => ({ start: r.start, end: r.end, started: false, ended: false, hits: 0 }));
  G.nextIdx = 0; G.score = 0; G.baseScore = 0; G.rollScore = 0; G.completeBonus = 0;
  G.combo = 0; G.maxCombo = 0; G.counts = { perfect: 0, good: 0, miss: 0 };
  G.soul = 0; G.soulFull = false; G.soulPerNote = 100 / Math.max(1, G.notes.length * 0.72);
  G.phase = 'count'; G.countStart = performance.now(); G.countStep = -1;
  G.nowMs = -1; G.hot = false; G.hotIdx = -1; G.rollActive = null; G.rollStretch = 0; G.rollHits = 0;
  G.kineK = 0; G.squish = 0; G.squishV = 0; G.turn = 0; G.pressFlash = { don: 0, ka: 0 }; G.pressKind = 0;
  G.effects = []; G.hitFx = []; G.laneFx = []; G.particles = []; G.partTs = 0;
  G.shake = 0; G.rollGlow = 0; G.targetPop = 0; G.flashUntil = 0;
  G.lastMissFx = -99999; G.result = null; G.goingEnd = false;
  G.gallery = []; G.nextSpot = 0; crowdSeq = 0;
  addGallery(2, performance.now());
  el.stageFrame.classList.remove('is-hot');
  el.stageFrame.classList.remove('is-rolling');
  el.stageFrame.style.transform = '';
  bgmFade = 1; applyBgmVolume();
  el.stageBanner.hidden = true; el.stageCaption.hidden = true; el.lengthenTag.hidden = true; el.laneTag.hidden = true;
  el.judge.hidden = true;
  el.hudSong.textContent = song.title;
  el.hudDiff.textContent = chart.label;
  showScreen('play');
  G.screen = 'play';
  updateHud(false);
  resizeCanvases();
  // 音の準備（ユーザーの操作の中で一度鳴らして解錠しておく）
  try { bgm.pause(); } catch (e) {}
  bgm.src = song.audio;
  bgm.currentTime = 0;
  applyBgmVolume();
  try { bgm.load(); } catch (e) {}
  el.countdown.hidden = false;
  el.countdownMain.textContent = '三';
  el.countdownSub.textContent = '構えて';
  if (AUTOPLAY) { try { bgm.playbackRate = AUTOPLAY_RATE; } catch (e) {} } else { try { bgm.playbackRate = 1; } catch (e) {} }
  // 解錠：このハンドラ（タップ）の中で一度 play → すぐ止める
  const token = ++G.audioToken;
  try {
    const p = bgm.play();
    if (p && p.then) p.then(() => { if (G.audioToken === token && G.phase === 'count') { try { bgm.pause(); bgm.currentTime = 0; } catch (e) {} } }).catch(() => {});
    else { try { bgm.pause(); bgm.currentTime = 0; } catch (e) {} }
  } catch (e) {}
}

function beginPlayback() {
  G.phase = 'play';
  el.countdown.hidden = true;
  G.audioToken++;
  ensureAudioCtx(); resumeAudioCtx();
  // 選曲区間の頭（playFrom）より LEAD_IN_MS 手前から鳴らして、最初のノーツが右端から流れてくるようにする
  const seekMs = Math.max(0, (G.song.playFrom || 0) - LEAD_IN_MS);
  try { bgm.currentTime = seekMs / 1000; } catch (e) {}
  bgmFade = 1; applyBgmVolume();
  const go = () => {
    const p = bgm.play();
    if (p && p.catch) p.catch(() => { retryAudio(); });
  };
  go();
  lastTs = performance.now();
}
function retryAudio() {
  // 自動再生が止められたときの逃げ道：オーバーレイで「タップではじめる」
  G.phase = 'paused';
  el.pauseOverlay.hidden = false;
  el.pauseText.textContent = '音を鳴らすために、もう一度タップしてください。';
  el.btnResume.textContent = '再開する';
  el.btnQuitConfirm.textContent = 'やめる';
}

function pauseGame() {
  if (G.phase !== 'play') return;
  G.phase = 'paused';
  try { bgm.pause(); } catch (e) {}
  el.pauseText.textContent = 'つづきから再開できます。';
  el.btnResume.textContent = 'つづける';
  el.btnQuitConfirm.textContent = 'やめる';
  el.pauseOverlay.hidden = false;
}
function resumeGame() {
  if (G.phase !== 'paused') return;
  el.pauseOverlay.hidden = true;
  ensureAudioCtx(); resumeAudioCtx();
  const t0 = bgm.currentTime;
  const p = bgm.play();
  if (p && p.then) p.then(() => { G.phase = 'play'; }).catch(() => { G.phase = 'play'; });
  else G.phase = 'play';
  // 念のため時刻がずれていたら合わせる
  if (Math.abs(bgm.currentTime - t0) > 0.25) { try { bgm.currentTime = t0; } catch (e) {} }
}
function quitToSelect() {
  G.phase = 'idle';
  try { bgm.pause(); } catch (e) {}
  el.pauseOverlay.hidden = true;
  el.stageFrame.style.transform = '';
  el.stageFrame.classList.remove('is-rolling');
  bgmFade = 1; applyBgmVolume();
  G.screen = 'select';
  showScreen('select');
}

function endGame() {
  if (G.phase === 'end' || G.goingEnd) return;
  G.goingEnd = true;
  G.phase = 'end';
  try { bgm.pause(); } catch (e) {}
  el.stageFrame.style.transform = '';
  el.stageFrame.classList.remove('is-rolling');
  bgmFade = 1; applyBgmVolume();
  processMisses(1e9, performance.now());
  buildResult();
  G.screen = 'result';
  showScreen('result');
}

const MOCHI_STEPS = [
  { min: 0, img: 'assets/mochi_0.jpg', cap: 'まだ、米のまま' },
  { min: 20, img: 'assets/mochi_1.jpg', cap: '少しつぶが残っている' },
  { min: 40, img: 'assets/mochi_2.jpg', cap: 'つきたての餅' },
  { min: 56, img: 'assets/mochi_3.jpg', cap: 'よく伸びる、いい餅だ' },
  { min: 70, img: 'assets/mochi_4.jpg', cap: '妙に、きれいに丸まった' },
  { min: 80, img: 'assets/mochi_5.jpg', cap: 'もう、鏡餅になった' },
  { min: 90, img: 'assets/mochi_6.jpg', cap: 'もう、餅ではない気がする' },
  { min: 96, img: 'assets/mochi_7.jpg', cap: '餅ではなかった' },
];
function rankOf(acc) {
  if (acc >= 95) return { rank: 'S', title: '餅つき名人' };
  if (acc >= 88) return { rank: 'A', title: 'つき手' };
  if (acc >= 75) return { rank: 'B', title: '見習い' };
  if (acc >= 50) return { rank: 'C', title: '返し手' };
  return { rank: 'D', title: 'まだ米のまま' };
}
function buildResult() {
  const total = G.notes.length;
  const acc = total ? Math.max(0, Math.min(100, G.baseScore / (total * 500) * 100)) : 0;
  const rk = rankOf(acc);
  const prev = loadBest(G.song.id, G.diff.id);
  const isNew = !prev || G.score > (prev.score || 0);
  if (isNew) {
    try { store.set(LS.best(G.song.id, G.diff.id), JSON.stringify({ score: G.score, acc: Math.round(acc * 10) / 10, rank: rk.rank, combo: G.maxCombo })); } catch (e) {}
  }
  G.result = { acc, rank: rk.rank, rankTitle: rk.title, isNew, total };

  el.resSong.textContent = G.song.title + ' ／ ' + G.diff.label;
  el.resRank.textContent = rk.rank;
  el.resRank.className = 'rank-stamp rank-' + rk.rank.toLowerCase();
  el.resRankTitle.textContent = rk.title;
  el.resAcc.textContent = '達成率 ' + acc.toFixed(1) + '%';
  el.resNew.hidden = !isNew;
  el.resBadge.hidden = !G.soulFull;
  el.resPerfect.textContent = String(G.counts.perfect);
  el.resGood.textContent = String(G.counts.good);
  el.resMiss.textContent = String(G.counts.miss);
  el.resCombo.textContent = String(G.maxCombo);
  el.resScore.textContent = fmt(G.score);
  let step = MOCHI_STEPS[0];
  for (const s of MOCHI_STEPS) if (acc >= s.min) step = s;
  el.resMochi.src = step.img;
  el.resMochiCap.textContent = step.cap;
  const cr = creditOf(G.song);
  el.resCredit.textContent = cr.full;
  el.resFooterCredits.textContent = '音楽：魔王魂 ／ Cat life / GT-K（@gtkcatlife）';
  // Xシェア
  const text = '『' + TITLE + '』\n「' + G.song.title + '／' + G.diff.label + '」\nスコア ' + fmt(G.score) + ' ／ 達成率 ' + acc.toFixed(1) + '% ／ ランク ' + rk.rank + '「' + rk.title + '」\n良 ' + G.counts.perfect + '・可 ' + G.counts.good + '・不可 ' + G.counts.miss + ' ／ 最大コンボ ' + G.maxCombo + '\n' + SITE_URL;
  el.btnShareX.href = SHARE_BASE + '?text=' + encodeURIComponent(text);
}

/* ============================================================
   メインループ
   ============================================================ */
let lastTs = 0;
function frame(ts) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (ts - lastTs) / 1000 || 0.016);
  lastTs = ts;
  // アニメーションの減衰
  G.kineK = Math.max(0, G.kineK - dt * 8.5);
  if (G.kineK < 0.01) G.kineK = 0;
  // 餅のぷるん（バネ：縮んでから跳ね返って揺れる）
  G.squishV += (-SPRING_K * G.squish - SPRING_C * G.squishV) * dt;
  G.squish += G.squishV * dt;
  if (Math.abs(G.squish) < 0.0015 && Math.abs(G.squishV) < 0.006) { G.squish = 0; G.squishV = 0; }
  G.turn *= Math.exp(-dt * 8); if (G.turn < 0.002) G.turn = 0;
  G.pressFlash.don = Math.max(0, G.pressFlash.don - dt * 6.5);
  G.pressFlash.ka = Math.max(0, G.pressFlash.ka - dt * 6.5);
  G.targetPop *= Math.exp(-dt * 11); if (G.targetPop < 0.002) G.targetPop = 0;
  G.rollGlow *= Math.exp(-dt * 3.6); if (G.rollGlow < 0.004) G.rollGlow = 0;
  G.shake *= Math.exp(-dt * 9.5); if (G.shake < 0.05) G.shake = 0;

  if (currentScreen !== 'play') return;
  // 画面の軽い揺れ（舞台全体を数pxだけ揺らす）
  if (G.shake > 0.05 && G.phase === 'play') {
    const a = G.shake;
    const dx = (Math.random() * 2 - 1) * a + Math.sin(ts * 0.09) * a * 0.4;
    const dy = (Math.random() * 2 - 1) * a * 0.8 + Math.cos(ts * 0.11) * a * 0.3;
    el.stageFrame.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
  } else if (el.stageFrame.style.transform) {
    el.stageFrame.style.transform = '';
  }

  if (G.phase === 'count') {
    const e = ts - G.countStart;
    const step = Math.min(3, Math.floor(e / COUNT_STEP));
    if (step !== G.countStep) {
      G.countStep = step;
      const labels = ['三', '二', '一', 'はじめ'];
      const subs = ['構えて', '手を添えて', '息をとめて', 'つく！'];
      el.countdownMain.textContent = labels[step];
      el.countdownSub.textContent = subs[step];
      if (step < 3) SFX.count(); else SFX.go();
      el.countdown.style.animation = 'none'; void el.countdown.offsetWidth; el.countdown.style.animation = '';
    }
    if (e >= COUNT_MS + COUNT_STEP * 0.6) beginPlayback();
    drawStage(ts); G.nowMs = -1; drawLane(-99999, ts);
    return;
  }

  if (G.phase === 'play') {
    const audioMs = bgm.currentTime * 1000;
    const t = audioMs + settings.offset;
    G.nowMs = t;
    if (AUTOPLAY) autoPlay(t, ts);
    processMisses(t, ts);
    processRolls(t, ts);
    processHot(t, ts);
    drawStage(ts);
    drawLane(t, ts);
    // 終盤のフェードアウト（playTo の2秒前から滑らかに絞って、playTo で0に）
    const endAt = G.song.playTo || G.song.durationMs;
    const remain = endAt - audioMs;
    let fade = 1;
    if (remain < FADE_MS) fade = Math.max(0, remain / FADE_MS);
    fade = fade * fade * (3 - 2 * fade);
    setBgmFade(fade);
    // 終了：フェードが終わる playTo に達したら結果へ
    if (bgm.ended || t >= endAt) {
      endGame();
    }
    return;
  }
  // paused / end / その他
  drawStage(ts);
  drawLane(G.nowMs, ts);
}

/* ---------------- 自動プレイ（検証用 ?autoplay=1） ---------------- */
const QS = new URLSearchParams(location.search);
const AUTOPLAY = QS.get('autoplay') === '1';
const AUTOPLAY_RATE = Math.max(1, Math.min(16, parseFloat(QS.get('rate') || '1')));
function autoPlay(t, ts) {
  // ノーツの時刻ちょうどで押す
  for (let guard = 0; guard < 4; guard++) {
    const n = G.notes[G.nextIdx];
    if (!n || n.judged) break;
    if (t >= n.t - 24) { onPress(n.k, ts); } else break;
  }
  // 連打中は 80ms ごとに押す
  if (G.rollActive && t >= G.rollActive.start && t <= G.rollActive.end) {
    if (t - G.autoRollAcc >= 80) { G.autoRollAcc = t; onPress(Math.floor(t / 80) % 2, ts); }
  }
}

/* ============================================================
   選曲画面・表紙
   ============================================================ */
function renderSongList() {
  const box = el.songList;
  box.innerHTML = '';
  for (const song of SONGS) {
    const cr = creditOf(song);
    const card = document.createElement('article');
    card.className = 'song-card';
    card.dataset.song = song.id;
    const head = document.createElement('div'); head.className = 'song-head';
    const h = document.createElement('h3'); h.className = 'song-title'; h.textContent = song.title;
    const meta = document.createElement('span'); meta.className = 'song-meta';
    meta.textContent = song.bpm + ' BPM ／ ' + fmt(Math.max(1, Math.round((song.playTo - song.playFrom) / 1000))) + '秒';
    head.appendChild(h); head.appendChild(meta);
    const credit = document.createElement('p'); credit.className = 'song-credit'; credit.textContent = cr.full;
    card.appendChild(head); card.appendChild(credit);
    const row = document.createElement('div'); row.className = 'diff-row';
    for (const chart of song.charts) {
      const best = loadBest(song.id, chart.id);
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'diff-btn'; b.dataset.diff = chart.id;
      b.setAttribute('aria-label', song.title + ' ' + chart.label + ' ではじめる');
      const l = document.createElement('span'); l.className = 'd-label'; l.textContent = chart.label;
      const st = document.createElement('span'); st.className = 'd-stars'; st.textContent = '★★★★★'.slice(0, chart.stars) + '☆☆☆☆☆'.slice(0, 5 - chart.stars);
      const bs = document.createElement('span'); bs.className = 'd-best';
      bs.textContent = best ? ('最高 ' + fmt(best.score || 0) + ' ・ ' + (best.rank || '-')) : '最高 —';
      b.appendChild(l); b.appendChild(st); b.appendChild(bs);
      b.addEventListener('click', (ev) => { ev.preventDefault(); beginSong(song, chart); });
      row.appendChild(b);
    }
    card.appendChild(row);
    box.appendChild(card);
  }
}
function refreshTitleRecord() {
  let best = null;
  for (const song of SONGS) for (const chart of song.charts) {
    const b = loadBest(song.id, chart.id);
    if (b && (!best || (b.score || 0) > (best.score || 0))) best = Object.assign({ song: song.title, diff: chart.label }, b);
  }
  el.titleRecord.textContent = best ? ('最高記録　' + fmt(best.score) + '点 ／ 達成率 ' + (best.acc != null ? best.acc.toFixed(1) : '—') + '% ／ ' + best.song + '（' + best.diff + '）') : '最高記録　—';
}

/* ============================================================
   モーダル（あそびかた・クレジット・設定）
   ============================================================ */
let modalOpen = false;
function openModal(title, setup) {
  el.modalTitle.textContent = title;
  el.modalBody.innerHTML = '';
  setup(el.modalBody);
  el.modal.hidden = false; modalOpen = true;
  el.modalBody.scrollTop = 0;
}
function closeModal() { el.modal.hidden = true; modalOpen = false; }

function openHowto() {
  openModal('あそびかた', (body) => {
    body.innerHTML = [
      '<h4>流れ</h4>',
      '<p>右から左へ流れる印が、左の的に重なる瞬間に押す。赤い印は「つく」、青い印は「こねる」。</p>',
      '<h4>操作</h4>',
      '<ul>',
      '<li><b>赤（つく）</b>　画面下の赤いボタン／ <b>F</b>・<b>J</b> キー</li>',
      '<li><b>青（こねる）</b>　画面下の青いボタン／ <b>D</b>・<b>K</b> キー</li>',
      '</ul>',
      '<h4>判定</h4>',
      '<p>タイミングが合えば <b>良</b>、少しずれても <b>可</b>、外すと <b>不可</b>。色ちがいのボタンを押しても不可になる。</p>',
      '<h4>連打タイム「餅のばしラッシュ」</h4>',
      '<p>レーンに金色の帯が出ているあいだは、赤でも青でも、どんどん押す。押したぶんだけ餅が異常に伸びる。</p>',
      '<h4>魂ゲージ</h4>',
      '<p>良と可で魂がたまる。満タンになると「お餅完成！」。減っても途中で終わりにはならない。</p>',
      '<h4>見どころ</h4>',
      '<p>外すと、手が挟まったり、餅に変なものが混ざったり、見物人が帰ったりする。コンボが伸びる・サビに入ると、見物人が増える。</p>',
      '<h4>タイミング調整</h4>',
      '<p>ずれて感じるときは、選曲画面の「設定」で ±ms 調整できる。</p>',
      '<p class="muted">音が鳴らないときは、端末の音量を確認してください。</p>',
    ].join('');
  });
}

function openCredits() {
  openModal('クレジット・利用規約', (body) => {
    body.innerHTML = [
      '<h4>音楽</h4>',
      '<ul>',
      '<li><span class="credit-line">シャイニングスター</span><br>作詞・作曲：森田交一／歌：詩歩　（ショート版）<br>音楽：魔王魂　<a href="https://maou.audio/14_shining_star/" target="_blank" rel="noopener noreferrer">maou.audio/14_shining_star/</a></li>',
      '<li><span class="credit-line">駆け抜ける戦場の嵐（ファンタジー15）</span><br>作曲：森田交一<br>音楽：魔王魂　<a href="https://maou.audio/bgm_fantasy15/" target="_blank" rel="noopener noreferrer">maou.audio/bgm_fantasy15/</a></li>',
      '<li><span class="credit-line">Cat life</span><br>Cat life / GT-K（@gtkcatlife）<br>OpenTracks（旧DOVA-SYNDROME）　<a href="https://opentracks.com/bgm/detail/2551" target="_blank" rel="noopener noreferrer">opentracks.com/bgm/detail/2551</a></li>',
      '</ul>',
      '<h4>利用規約</h4>',
      '<ul>',
      '<li>本ゲームに収録している音源は、各配布元の規約に基づいて、原曲のまま使用しています（魔王魂 <a href="https://maou.audio/rule/" target="_blank" rel="noopener noreferrer">利用規約</a>／OpenTracks <a href="https://opentracks.com/help/articles/game_trpg/" target="_blank" rel="noopener noreferrer">ゲーム・TRPGでの利用</a>）。</li>',
      '<li class="warn">音源ファイルの抽出・別用途利用は禁止です。</li>',
      '<li>ゲーム内の音源を、ダウンロード・保存・転載・配布・二次利用しないでください。</li>',
      '<li>音源の著作権は、各作曲者・各配布元に帰属します。</li>',
      '<li>効果音（打音など）の一部は、ブラウザ上で生成しています。</li>',
      '<li>画像・写真素材は前作『餅をつく』のものを使用しています。</li>',
      '</ul>',
      '<h4>このゲームについて</h4>',
      '<p>『餅をつく』の姉妹作にあたる、太鼓式の餅つきリズムゲームです。<br>公開URL：<a href="' + SITE_URL + '" target="_blank" rel="noopener noreferrer">' + SITE_URL.replace(/^https:\/\//, '') + '</a></p>',
    ].join('');
  });
}

function openSettings() {
  openModal('設定', (body) => {
    const wrap = document.createElement('div');

    // ---- タイミング調整 ----
    const row1 = document.createElement('div'); row1.className = 'setting-row';
    const l1 = document.createElement('div');
    l1.innerHTML = '<span class="setting-label">タイミング調整</span><span class="setting-sub">＋でノーツが早く届きます（±5ms）</span>';
    const st = document.createElement('div'); st.className = 'stepper';
    const dec = document.createElement('button'); dec.type = 'button'; dec.textContent = '−'; dec.setAttribute('aria-label', 'タイミングを5ms早める（マイナス）');
    const out = document.createElement('output'); out.textContent = settings.offset + 'ms';
    const inc = document.createElement('button'); inc.type = 'button'; inc.textContent = '＋'; inc.setAttribute('aria-label', 'タイミングを5ms遅らせる（プラス）');
    function setOff(v) { settings.offset = Math.max(-200, Math.min(200, Math.round(v))); out.textContent = settings.offset + 'ms'; saveOffset(); }
    dec.addEventListener('click', () => setOff(settings.offset - 5));
    inc.addEventListener('click', () => setOff(settings.offset + 5));
    st.appendChild(dec); st.appendChild(out); st.appendChild(inc);
    row1.appendChild(l1); row1.appendChild(st);
    wrap.appendChild(row1);

    // ---- 音量 ----
    const row2 = document.createElement('div'); row2.className = 'setting-row';
    const l2 = document.createElement('div');
    l2.innerHTML = '<span class="setting-label">音量</span><span class="setting-sub">音楽と効果音の大きさ</span>';
    const rng = document.createElement('input'); rng.type = 'range'; rng.className = 'setting-range'; rng.min = '0'; rng.max = '100'; rng.step = '5'; rng.value = String(settings.volume);
    rng.setAttribute('aria-label', '音量');
    rng.addEventListener('input', () => { settings.volume = parseInt(rng.value, 10) || 0; saveVolume(); applyBgmVolume(); });
    row2.appendChild(l2); row2.appendChild(rng);
    wrap.appendChild(row2);

    // ---- 効果音 ----
    const row3 = document.createElement('div'); row3.className = 'setting-row';
    const l3 = document.createElement('div');
    l3.innerHTML = '<span class="setting-label">打音などの効果音</span><span class="setting-sub">オフにすると音楽だけ鳴ります</span>';
    const tog = document.createElement('button'); tog.type = 'button'; tog.className = 'setting-toggle';
    tog.setAttribute('aria-pressed', settings.sfx ? 'true' : 'false');
    tog.textContent = settings.sfx ? 'オン' : 'オフ';
    tog.addEventListener('click', () => {
      settings.sfx = !settings.sfx; saveSfx();
      tog.setAttribute('aria-pressed', settings.sfx ? 'true' : 'false');
      tog.textContent = settings.sfx ? 'オン' : 'オフ';
      if (settings.sfx) SFX.ka();
    });
    row3.appendChild(l3); row3.appendChild(tog);
    wrap.appendChild(row3);

    const reset = document.createElement('button'); reset.type = 'button'; reset.className = 'setting-reset'; reset.textContent = 'タイミングを 0ms に戻す';
    reset.addEventListener('click', () => setOff(0));
    wrap.appendChild(reset);

    const note = document.createElement('p'); note.className = 'muted'; note.style.marginTop = '12px';
    note.textContent = '設定はこの端末に保存されます。';
    wrap.appendChild(note);
    body.appendChild(wrap);
  });
}

/* ============================================================
   イベントの配線
   ============================================================ */
el.btnStart.addEventListener('click', () => { ensureAudioCtx(); resumeAudioCtx(); G.screen = 'select'; showScreen('select'); });
el.btnHow.addEventListener('click', openHowto);
el.btnCreditsTitle.addEventListener('click', openCredits);
el.btnSelectBack.addEventListener('click', () => { G.screen = 'title'; showScreen('title'); });
el.btnSettings.addEventListener('click', openSettings);
el.btnCreditsRes.addEventListener('click', openCredits);
el.modalClose.addEventListener('click', closeModal);
el.modal.addEventListener('click', (e) => { if (e.target === el.modal) closeModal(); });

el.btnQuit.addEventListener('click', pauseGame);
el.btnResume.addEventListener('click', resumeGame);
el.btnQuitConfirm.addEventListener('click', quitToSelect);
el.btnMute.addEventListener('click', () => {
  G.muted = !G.muted; store.set('mochi_rhythm_muted', G.muted ? '1' : '0');
  applyBgmVolume(); el.btnMute.textContent = G.muted ? '消音' : '音';
  el.btnMute.classList.toggle('is-muted', G.muted);
});
el.btnMute.textContent = G.muted ? '消音' : '音';

el.btnRetry.addEventListener('click', () => { if (G.song && G.diff) beginSong(G.song, G.diff); });
el.btnResSelect.addEventListener('click', () => { G.screen = 'select'; showScreen('select'); });
el.btnResTitle.addEventListener('click', () => { G.screen = 'title'; showScreen('title'); });

// パッド（ポインタ）
function bindPad(btn, kind) {
  btn.addEventListener('pointerdown', (ev) => {
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    ev.preventDefault();
    try { btn.setPointerCapture(ev.pointerId); } catch (e) {}
    onPress(kind, performance.now());
  });
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}
bindPad(el.btnDon, 0);
bindPad(el.btnKa, 1);

// キーボード（F/J = 赤、D/K = 青）
const KEYMAP = { f: 0, j: 0, d: 1, k: 1 };
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const k = e.key.toLowerCase();
  if (k === 'escape') {
    if (modalOpen) { closeModal(); return; }
    if (currentScreen === 'play' && G.phase === 'play') { pauseGame(); return; }
    return;
  }
  if (currentScreen !== 'play') return;
  if (G.phase === 'play' && (k in KEYMAP)) { e.preventDefault(); onPress(KEYMAP[k], performance.now()); }
});

// 画面が見えなくなったら一時停止
document.addEventListener('visibilitychange', () => { if (document.hidden && G.phase === 'play') pauseGame(); });
window.addEventListener('blur', () => { /* フォーカスが外れても止めない（PCのキー操作性を優先） */ });

/* ============================================================
   起動
   ============================================================ */
loadImages();
refreshTitleRecord();
requestAnimationFrame(frame);

// 検証用の読み取り口（画面には出さない）
window.__mochiRhythm = { state: G, settings: settings, songs: SONGS, audio: bgm, fade: () => bgmFade };

})();
