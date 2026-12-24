import { share } from '../engine/bridge.js';
/* audio.js — Globo Rush modular optimized build */
"use strict";
/* ---------- [2] Web Audio synth SFX ---------- */
/* fixpatch */
let AC = null;
function lsGet(k){ try{ return localStorage.getItem(k); }catch(e){ return null; } }
function lsSet(k,v){ try{ localStorage.setItem(k,v); }catch(e){} }
let muted = lsGet('gr_mute') === '1';
let lastResumeTry = 0;
function resumeAudio(){
  if(!AC || muted || document.hidden || AC.state === 'running' || AC.state === 'closed') return;
  const now = performance.now();
  if(now - lastResumeTry < 250) return;   // one attempt at a time
  lastResumeTry = now;
  AC.resume().catch(()=>{});
}
function initAudio(){
  if(AC && AC.state === 'closed'){ AC = null; scooterSound = null; rainSound = null; rainSoundOn = false; }
  if(!AC){
    try{ AC = new (window.AudioContext||window.webkitAudioContext)(); }catch(e){}
    if(AC && muted) AC.suspend().catch(()=>{});
  }
  resumeAudio();
  if(AC) preloadMp3Buffers(); // [FIXJUMP]
}
function tone(freq, dur, type='square', vol=0.12, slide=0){
  if(!AC || muted || AC.state !== 'running') return; // [FIXJUMP] не копичимо вузли, поки контекст призупинений
  const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if(slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq+slide), t+dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t+dur);
  o.connect(g).connect(AC.destination); o.start(t); o.stop(t+dur+0.02);
}

const pickupMp3 = new Audio('assets/audio/opa_zakaz.mp3');
pickupMp3.preload = 'auto';
const startMp3 = new Audio('assets/audio/do_pracy_wszystko.mp3');
startMp3.preload = 'auto';
const startMp3Alt = new Audio('assets/audio/glovo_sila.mp3');
startMp3Alt.preload = 'auto';
const noOrdersMp3 = new Audio('assets/audio/nu_ego_nahuj.mp3');
noOrdersMp3.preload = 'auto';
const fallMp3 = new Audio('assets/audio/gandony.mp3');
fallMp3.preload = 'auto';
const rainMp3A = new Audio('assets/audio/jebany_doszcz.mp3');
rainMp3A.preload = 'auto';
const rainMp3B = new Audio('assets/audio/gospadi_szo_delaetsa.mp3');
rainMp3B.preload = 'auto';
const RAIN_SPEED_FACTOR = 0.9; // під час дощу швидкість на 10% менша
let noOrdersSoundPlayed = false;
let noOrdersTimer = 0;
const NO_ORDERS_DELAY = 3; // секунд без замовлень до звуку

// [OPT] Зупиняємо попередній MP3, щоб уникнути накладання
// [FIXJUMP] mp3 через Web Audio: без pause()/currentTime=0/play() на <audio>, які підвішували браузер
let currentMp3 = null, currentMp3Node = null, mp3PreloadStarted = false;
const mp3Buffers = new Map(); // Audio-елемент -> AudioBuffer
function preloadMp3Buffers(){
  if(!AC || mp3PreloadStarted) return;
  mp3PreloadStarted = true;
  for(const a of [pickupMp3, startMp3, startMp3Alt, noOrdersMp3, fallMp3, rainMp3A, rainMp3B]){
    try {
      fetch(a.currentSrc || a.src)
        .then(r => { if(!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); })
        .then(ab => new Promise((res, rej) => AC.decodeAudioData(ab, res, rej)))
        .then(buf => mp3Buffers.set(a, buf))
        .catch(err => console.warn('mp3 decode fallback:', err));
    } catch(err) { console.warn('mp3 preload error:', err); }
  }
}
function stopMp3(){
  if(currentMp3){ try{ currentMp3.pause(); currentMp3.currentTime = 0; }catch(e){} currentMp3 = null; }
  if(currentMp3Node){ try{ currentMp3Node.stop(); }catch(e){} currentMp3Node = null; }
}
function playMp3(audio){
  try {
    stopMp3();
    const buf = mp3Buffers.get(audio);
    if(AC && buf && !(typeof muted !== 'undefined' && muted) && AC.state === 'running'){
      const src = AC.createBufferSource();
      src.buffer = buf;
      src.connect(AC.destination);
      src.onended = () => { if(currentMp3Node === src) currentMp3Node = null; };
      src.start();
      currentMp3Node = src;
      return;
    }
    // запасний варіант (буфер ще не декодований / file://)
    audio.pause();
    audio.currentTime = 0;
    currentMp3 = audio;
    const result = audio.play();
    if(result && typeof result.catch === 'function') result.catch(err => console.warn('Не вдалося відтворити MP3:', err));
  } catch(err) { console.warn('Помилка відтворення MP3:', err); }
}

const sfx = {
  jump:   () => tone(300, .18, 'square', .10, +260),
  land:   () => tone(120, .12, 'triangle', .16, -60),
  pickup: () => playMp3(pickupMp3),
  deliver:() => { tone(660,.10,'square',.11); setTimeout(()=>tone(880,.10,'square',.11),100); setTimeout(()=>tone(1100,.16,'square',.11),200); },
  finish: () => { tone(523,.12,'triangle',.14); setTimeout(()=>tone(659,.12,'triangle',.14),120); setTimeout(()=>tone(784,.14,'triangle',.14),240); setTimeout(()=>tone(1046,.28,'triangle',.16),380); },
  boost:  () => tone(200, .3, 'sawtooth', .08, +700),
  fall:   () => playMp3(fallMp3),
  bump:   () => tone(90, .16, 'triangle', .18, -30),
  steal:  () => { tone(300, .12, 'square', .12, -120); setTimeout(() => tone(200, .18, 'sawtooth', .10, -80), 110); },
};

/* ---------- [2.5] Scooter engine sound (50cc single) ---------- */
// Firing frequency = rpm / 60. A buzzy harmonic tone, a half-order burble,
// and exhaust noise chopped once per firing.
let scooterSound = null, scooterMuted = true;
function makeNoise(seconds){
  const buf = AC.createBuffer(1, Math.floor(AC.sampleRate * seconds), AC.sampleRate);
  const d = buf.getChannelData(0);
  for(let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = AC.createBufferSource();
  src.buffer = buf; src.loop = true;
  return src;
}
function initScooterSound(){
  if(scooterSound || !AC) return scooterSound;
  try {
    const gain = v => { const g = AC.createGain(); g.gain.value = v; return g; };
    const filt = (type, freq, q) => { const f = AC.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; return f; };
    const master = gain(0);
    master.connect(AC.destination);
    const body = filt('peaking', 750, 1.1); body.gain.value = 7;   // muffler resonance
    const low = filt('lowpass', 1400, 0.8);
    const high = filt('highpass', 55, 0.7);
    high.connect(body).connect(low).connect(master);

    const amp = [0, 1, .8, .9, .55, .6, .35, .4, .22, .25, .16, .18, .1, .11, .07, .08];
    const tone = AC.createOscillator();
    tone.setPeriodicWave(AC.createPeriodicWave(new Float32Array(amp.length), new Float32Array(amp)));
    const toneGain = gain(0.7);
    tone.connect(toneGain).connect(high);

    const sub = AC.createOscillator();
    sub.type = 'triangle';
    const subGain = gain(0.3);
    sub.connect(subGain).connect(high);

    // exhaust: band-passed noise, its level pulsed at the firing rate
    const noise = makeNoise(2);
    const pipe = filt('bandpass', 500, 0.9);
    const chop = gain(0.5);
    const pulse = AC.createOscillator();
    pulse.type = 'sawtooth';
    const pulseDepth = gain(-0.5);
    pulse.connect(pulseDepth).connect(chop.gain);
    const noiseGain = gain(0.6);
    noise.connect(pipe).connect(chop).connect(noiseGain).connect(high);

    // uneven firing: slow random pitch wander, strongest at idle
    const wander = makeNoise(3);
    const wanderGain = gain(1500);
    wander.connect(filt('lowpass', 12, 0.5)).connect(wanderGain);
    wanderGain.connect(tone.detune);
    wanderGain.connect(sub.detune);

    [tone, sub, noise, pulse, wander].forEach(n => n.start());
    scooterSound = { master, low, pipe, tone, sub, subGain, pulse, noiseGain, wanderGain };
    updateScooterFreq(scooterSound, 1700, 0);
  } catch (err) {
    console.warn('Не вдалося створити звук скутера:', err);
  }
  return scooterSound;
}
function updateScooterFreq(s, rpm, t){
  const f = rpm / 60;
  s.tone.frequency.setTargetAtTime(f, t, 0.09);
  s.pulse.frequency.setTargetAtTime(f, t, 0.09);
  s.sub.frequency.setTargetAtTime(f / 2, t, 0.09);
}
function updateScooterSound(speedRatio, onGround){
  if(!AC || muted) return;
  if(AC.state !== 'running'){ resumeAudio(); return; }
  const s = initScooterSound();
  if(!s) return;
  const t = AC.currentTime;
  const spd = Math.min(1.6, Math.abs(speedRatio) || 0);
  // CVT: revs climb quickly and then hold; the wheel spins freely in the air
  const rpm = 1700 + 5600 * Math.pow(Math.min(1, spd), 0.6) + 1400 * Math.max(0, spd - 1) + (onGround ? 0 : 700);
  const load = Math.min(1, spd);
  updateScooterFreq(s, rpm, t);
  s.low.frequency.setTargetAtTime(900 + rpm * 0.28, t, 0.1);
  s.pipe.frequency.setTargetAtTime(350 + rpm * 0.11, t, 0.1);
  s.subGain.gain.setTargetAtTime(0.45 - 0.3 * load, t, 0.1);
  s.noiseGain.gain.setTargetAtTime(0.7 - 0.25 * load, t, 0.1);
  s.wanderGain.gain.setTargetAtTime(1500 - 1150 * load, t, 0.15);
  s.master.gain.setTargetAtTime(0.04 + 0.05 * load, t, 0.08);
  scooterMuted = false;
}
function muteScooterSound(){
  // called every idle frame, so schedule the fade only once
  if(scooterMuted || !scooterSound || !AC) return;
  scooterMuted = true;
  scooterSound.master.gain.setTargetAtTime(0, AC.currentTime, 0.05);
}

/* ---------- [2.6] Rain ambience sound (random, rare) ---------- */
let rainSound = null, rainSoundOn = false;
function initRainSound(){
  if(rainSound || !AC) return rainSound;
  try {
    const len = Math.floor(AC.sampleRate * 2);
    const buf = AC.createBuffer(1, len, AC.sampleRate);
    const data = buf.getChannelData(0);
    for(let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    const src = AC.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const hp = AC.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 400;

    const filter = AC.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1800;
    filter.Q.value = 0.5;

    const gain = AC.createGain();
    gain.gain.value = 0;

    src.connect(hp).connect(filter).connect(gain).connect(AC.destination);
    src.start();
    rainSound = { gain };
  } catch (err) {
    console.warn('Не вдалося створити звук дощу:', err);
  }
  return rainSound;
}
function updateRainSound(){
  const should = rainActive && running && !paused;
  if(should === rainSoundOn) return;
  rainSoundOn = should;
  if(!AC) initAudio();
  if(!AC) return;
  const r = initRainSound();
  if(!r) return;
  r.gain.gain.setTargetAtTime(should ? 0.07 : 0, AC.currentTime, should ? 0.8 : 1.2);
}



/* fixpatch: розблокування mp3 для iOS/Safari (потрібен жест користувача) */
let mp3Primed = false;
function primeMp3(){
  if(mp3Primed) return; mp3Primed = true;
  [pickupMp3, noOrdersMp3, fallMp3, rainMp3A, rainMp3B].forEach(a => {
    try{
      a.muted = true;
      const pr = a.play();
      if(pr && pr.then) pr.then(() => { a.pause(); a.currentTime = 0; a.muted = muted; })
                          .catch(() => { a.muted = muted; });
      else { a.pause(); a.muted = muted; }
    }catch(e){ a.muted = muted; }
  });
}

// keep audio unlocked: any gesture or return to the tab resumes the context
for(const ev of ['pointerdown', 'pointerup', 'touchend', 'keydown']){
  addEventListener(ev, () => resumeAudio(), { capture: true, passive: true });
}
addEventListener('focus', resumeAudio);
addEventListener('pageshow', resumeAudio);
document.addEventListener('visibilitychange', resumeAudio);

share({
  get AC(){ return AC; }, set AC(v){ AC = v; },
  get lsGet(){ return lsGet; }, set lsGet(v){ lsGet = v; },
  get lsSet(){ return lsSet; }, set lsSet(v){ lsSet = v; },
  get muted(){ return muted; }, set muted(v){ muted = v; },
  get initAudio(){ return initAudio; }, set initAudio(v){ initAudio = v; },
  get tone(){ return tone; }, set tone(v){ tone = v; },
  get pickupMp3(){ return pickupMp3; }, set pickupMp3(v){ pickupMp3 = v; },
  get startMp3(){ return startMp3; }, set startMp3(v){ startMp3 = v; },
  get startMp3Alt(){ return startMp3Alt; }, set startMp3Alt(v){ startMp3Alt = v; },
  get noOrdersMp3(){ return noOrdersMp3; }, set noOrdersMp3(v){ noOrdersMp3 = v; },
  get fallMp3(){ return fallMp3; }, set fallMp3(v){ fallMp3 = v; },
  get rainMp3A(){ return rainMp3A; }, set rainMp3A(v){ rainMp3A = v; },
  get rainMp3B(){ return rainMp3B; }, set rainMp3B(v){ rainMp3B = v; },
  get RAIN_SPEED_FACTOR(){ return RAIN_SPEED_FACTOR; }, set RAIN_SPEED_FACTOR(v){ RAIN_SPEED_FACTOR = v; },
  get noOrdersSoundPlayed(){ return noOrdersSoundPlayed; }, set noOrdersSoundPlayed(v){ noOrdersSoundPlayed = v; },
  get noOrdersTimer(){ return noOrdersTimer; }, set noOrdersTimer(v){ noOrdersTimer = v; },
  get NO_ORDERS_DELAY(){ return NO_ORDERS_DELAY; }, set NO_ORDERS_DELAY(v){ NO_ORDERS_DELAY = v; },
  get mp3PreloadStarted(){ return mp3PreloadStarted; }, set mp3PreloadStarted(v){ mp3PreloadStarted = v; },
  get mp3Buffers(){ return mp3Buffers; }, set mp3Buffers(v){ mp3Buffers = v; },
  get stopMp3(){ return stopMp3; }, set stopMp3(v){ stopMp3 = v; },
  get playMp3(){ return playMp3; }, set playMp3(v){ playMp3 = v; },
  get sfx(){ return sfx; }, set sfx(v){ sfx = v; },
  get initScooterSound(){ return initScooterSound; }, set initScooterSound(v){ initScooterSound = v; },
  get updateScooterSound(){ return updateScooterSound; }, set updateScooterSound(v){ updateScooterSound = v; },
  get muteScooterSound(){ return muteScooterSound; }, set muteScooterSound(v){ muteScooterSound = v; },
  get initRainSound(){ return initRainSound; }, set initRainSound(v){ initRainSound = v; },
  get updateRainSound(){ return updateRainSound; }, set updateRainSound(v){ updateRainSound = v; },
  get primeMp3(){ return primeMp3; }, set primeMp3(v){ primeMp3 = v; },
});
