import { share } from '../engine/bridge.js';
/* main.js — Globo Rush modular optimized build */
"use strict";
/* ---------- [8] HUD ---------- */
const elEarnings = document.getElementById('earnings'),
      elDel      = document.getElementById('delivered'),
      elTime     = document.getElementById('shiftTime');
// [OPT] DOM-слоти створюються один раз





const hudCache = {e:null, d:null, t:null};
function updateHUD(){
  const e = formatPLN(earningsPLN);
  if(e !== hudCache.e){ elEarnings.textContent = e; hudCache.e = e; }
  const d = `${delivered}/${GOAL_DELIVERIES}`;
  if(d !== hudCache.d){ elDel.textContent = d; hudCache.d = d; }
  const t = formatTime(shiftT);
  if(t !== hudCache.t){ elTime.textContent = t; hudCache.t = t; }
  updateRivalHUD(); // [ENEMYRACE]
}

/* ---------- [9] Main loop ---------- */
function togglePause(){
  paused = !paused;
  document.getElementById('pauseScreen').style.display = paused ? 'flex' : 'none';
}

// [AUTOPAUSE] pause on focus loss or minimize; resuming stays manual
function autoPause(){
  // running is false in the menu, countdown and win/lose screens
  if(running && !paused) togglePause();
}
addEventListener('blur', autoPause);
document.addEventListener('visibilitychange', () => { if(document.hidden) autoPause(); });

document.getElementById('fsBtn').onclick = () => {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch(err => console.log(err));
  } else {
    document.exitFullscreen();
  }
};

document.getElementById('pauseBtn').onclick = () => { if(running) togglePause(); };
document.getElementById('resumeBtn').onclick = togglePause;

let countdownInterval = null;
function startGameCountdown(){
  initAudio(); primeMp3();
  // Знімаємо фокус із кнопки, щоб стрілки/пробіл не натискали її повторно
  if(document.activeElement && document.activeElement.blur) document.activeElement.blur();
  if(countdownInterval !== null){ clearInterval(countdownInterval); countdownInterval = null; }
  running = false;
  paused = false;
  enemy.active = false;
  clearTouchButtons();
  document.getElementById('pauseScreen').style.display = 'none';
  document.getElementById('endScreen').style.display = 'none';
  document.getElementById('startScreen').style.display = 'none';
  document.getElementById('rotateWarning').style.display = 'none';

  const screen = document.getElementById('countdownScreen');
  const number = document.getElementById('countdownNumber');
  const caption = document.getElementById('countdownCaption');
  stagePlayer();
  let seconds = 3;
  number.textContent = seconds;
  caption.textContent = 'GET READY!';
  screen.style.display = 'flex';
  playMp3(Math.random() < 0.5 ? startMp3 : startMp3Alt);

  countdownInterval = setInterval(() => {
    seconds--;
    if(seconds > 0){
      number.textContent = seconds;
      return;
    }
    clearInterval(countdownInterval);
    countdownInterval = null;
    screen.style.display = 'none';
    launchFromCountdown();
    if(document.hidden || !document.hasFocus()) autoPause();
  }, 1000);
}

document.getElementById('restartBtn').onclick = startGameCountdown;
document.getElementById('playAgainBtn').onclick = startGameCountdown;
document.getElementById('startBtn').onclick = startGameCountdown;
/* [PATCH-FS-LAYOUT] fullscreen + landscape lock */
function lockLandscape(){
  try {
    const p = screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape');
    if(p && p.catch) p.catch(() => {});
  } catch(e) {}
}
document.getElementById('rotateSkipBtn').onclick = () => {
  document.getElementById('rotateWarning').style.display = 'none';
  const el = document.documentElement;
  const request = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
  if(document.fullscreenElement || document.webkitFullscreenElement || !request){
    lockLandscape();
    return;
  }
  try {
    const p = request.call(el);                 // синхронно, в межах жесту користувача
    if(p && p.then) p.then(lockLandscape, lockLandscape);
    else setTimeout(lockLandscape, 300);        // старий префіксний API без Promise
  } catch(e) { lockLandscape(); }
};
document.getElementById('fullScreenBtn').onclick = () => {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch(err => {
      console.log(`Error attempting to enable fullscreen: ${err.message}`);
    });
  } else {
    if (document.exitFullscreen) {
      document.exitFullscreen();
    }
  }
};

// [OPT] Дебаунс resize
let resizeTimer = null;
function scheduleFitCanvas(){
  if(resizeTimer !== null) clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { resizeTimer = null; fitCanvas(); }, 100);
}
addEventListener('resize', scheduleFitCanvas);
addEventListener('orientationchange', () => setTimeout(fitCanvas, 120));
fitCanvas();

// Ініціалізація стану світу для рендеру під час таймера
rebuildLevelHeights();
Object.assign(P, {
  x: 150, y: GROUND_Y, vx: 0, vy: 0, facing: 1, onGround: true, standOn: null,
  animT: 0, coyote: 0, jumpBuf: 0, landT: 0, prevY: GROUND_Y, accelerating: false, boostT: 0
});
cp = {x: 150, y: GROUND_Y};
camX = 0;

/* fixpatch */
let fpsMode = 'max', fpsCapMs = 0, lastRenderT = 0, nextRenderT = 0; /* fixpatch3 */
let last = performance.now(), acc = 0;
// [FIXJUMP] після повернення у вкладку не накручуємо накопичений час
document.addEventListener('visibilitychange', () => { last = performance.now(); acc = 0; });
let renderCount = 0, lastFpsUpdate = performance.now();
const fpsEl = document.getElementById('fpsCounter');
function frame(t){
  requestAnimationFrame(frame);
  const ft = Math.min((t - last)/1000, 0.1); last = t;
  if(running && !paused){
    acc += ft;
    // [FIXJUMP] не більше 5 кроків за кадр; залишок відкидаємо (без спіралі смерті)
    let nSteps = 0;
    while(running && acc >= STEP && nSteps < 5){ update(STEP); acc -= STEP; nSteps++; }
    if(!running || acc >= STEP) acc = 0;
  } else if(countdownInterval !== null){
    countdownStep(ft);
  } else {
    muteScooterSound();
  }
  updateRainSound();
  const idle = (!running && countdownInterval === null) || paused;
  if(idle ? t - lastRenderT >= 100 : (fpsCapMs === 0 || t >= nextRenderT - 2)){
    if(!idle && fpsCapMs !== 0) nextRenderT = Math.max(nextRenderT + fpsCapMs, t);
    lastRenderT = t; render(); renderCount++;
  }
  if(t - lastFpsUpdate >= 1000){
    if(fpsEl) fpsEl.textContent = renderCount + ' fps';
    renderCount = 0; lastFpsUpdate = t;
  }
}
// Не викликаємо resetGame() тут — він викликається в кінці відліку
running = false;
const startScreen = document.getElementById('startScreen');
startScreen.style.display = 'grid';
setTimeout(() => startScreen.classList.add('dimmed'), 50);

// Request landscape orientation on mobile
function requestLandscape() {
  if (screen.orientation && screen.orientation.lock) {
    screen.orientation.lock('landscape').catch(() => {});
  }
}

// Try to lock orientation on first user interaction
['click', 'touchstart'].forEach(evt => {
  document.addEventListener(evt, requestLandscape, { once: true });
});

requestAnimationFrame(frame);

/* fixpatch-settings */
let resumeAfter = false;
function applyMute(m){
  muted = m; lsSet('gr_mute', m ? '1' : '0');
  [pickupMp3, startMp3, startMp3Alt, noOrdersMp3, fallMp3, rainMp3A, rainMp3B].forEach(a => { if(a) a.muted = m; });
  if(AC){ (m ? AC.suspend() : AC.resume()).catch(() => {}); }
  const st = document.getElementById('sndToggle');
  if(st){ st.textContent = m ? 'OFF' : 'ON'; st.classList.toggle('off', m); }
}
function applyShowFps(v){
  lsSet('gr_fpsvis', v ? '1' : '0');
  if(fpsEl) fpsEl.style.display = v ? 'block' : 'none';
  const ft = document.getElementById('fpsToggle');
  if(ft){ ft.textContent = v ? 'ON' : 'OFF'; ft.classList.toggle('off', !v); }
}
function applyFpsMode(m){
  if(m !== '60') m = 'max'; // лише MAX і 60; старі збережені 'auto'/'120' стають MAX
  fpsMode = m;
  fpsCapMs = (m === '60') ? (1000 / 60) : 0; // MAX — без ліміту (частота екрана)
  lsSet('gr_fps', m);
}
function refreshSettingsUI(){
  document.querySelectorAll('.seg-btn[data-fps]').forEach(b => b.classList.toggle('active', b.dataset.fps === fpsMode));
}
function openSettings(){
  if(running && !paused){ paused = true; resumeAfter = true; }
  const sc = document.getElementById('settingsScreen'); if(sc) sc.hidden = false;
  refreshSettingsUI();
}
function closeSettings(){
  const sc = document.getElementById('settingsScreen'); if(sc) sc.hidden = true;
  if(resumeAfter){ paused = false; resumeAfter = false; }
}
function bindClick(id, fn){ const el = document.getElementById(id); if(el) el.addEventListener('click', fn); }
bindClick('settingsBtn', openSettings);
bindClick('settingsBtnHud', openSettings);
bindClick('settingsClose', closeSettings);
bindClick('sndToggle', () => applyMute(!muted));
bindClick('fpsToggle', () => applyShowFps(lsGet('gr_fpsvis') !== '1'));
bindClick('settingsReset', () => { applyFpsMode('max'); applyMute(false); applyShowFps(false); applySeason('winter'); refreshSettingsUI(); });
document.querySelectorAll('.seg-btn[data-fps]').forEach(b => b.addEventListener('click', () => { applyFpsMode(b.dataset.fps); refreshSettingsUI(); }));
addEventListener('keydown', e => {
  if(e.key === 'Escape'){ const sc = document.getElementById('settingsScreen'); if(sc && !sc.hidden) closeSettings(); else if(running) togglePause(); /* [PAUSEMENU] Esc = пауза */ }
});
function applySeason(name){
  setSeason(name);
  lsSet('gr_season', season);
  document.documentElement.dataset.bg = season;
  document.querySelectorAll('[data-season]').forEach(b => b.classList.toggle('active', b.dataset.season === season));
}
document.querySelectorAll('[data-season]').forEach(b => b.addEventListener('click', () => applySeason(b.dataset.season)));
applySeason(lsGet('gr_season') || 'winter');
applyFpsMode(lsGet('gr_fps') || 'max');
applyMute(muted);
applyShowFps(lsGet('gr_fpsvis') === '1');
refreshSettingsUI();

/* fixpatch2: FPS-лічильник за замовчуванням вимкнено (ключ gr_fpsvis) */


/* ---------- [ENEMYRACE] HUD: прогрес гонки (ти vs Володимир) ---------- */
var rvEls = null;
(function(){
  const hud = document.getElementById('hud');
  if(!hud) return;
  const css = document.createElement('style');
  css.textContent =
    '#rivalBar{position:absolute;right:max(12px, env(safe-area-inset-right));' +
    'top:calc(max(12px, env(safe-area-inset-top)) + 72px);' +
    'width:clamp(118px,19vw,148px);display:flex;flex-direction:column;gap:3px;' +
    'background:none;border:none;border-radius:0;padding:0;' +
    'font-size:10px;font-weight:800;letter-spacing:.3px;line-height:1.2;' +
    'text-shadow:0 0 3px #000,0 0 6px #000,1px 1px 0 #000;}' +
    '#rivalBar .rv-row{display:flex;align-items:center;gap:6px;}' +
    '#rivalBar .rv-name{width:46px;flex:none;white-space:nowrap;}' +
    '#rivalBar .rv-track{flex:1;height:5px;background:rgba(255,255,255,.25);border-radius:4px;overflow:hidden;}' +
    '#rivalBar .rv-fill{display:block;height:100%;width:0;border-radius:4px;transition:width .25s;}' +
    '#rivalBar .rv-you{background:#7CFC90;}#rivalBar .rv-foe{background:#ff6b6b;}' +
    '#rivalBar .rv-num{width:28px;flex:none;text-align:right;font-variant-numeric:tabular-nums;}';
  document.head.appendChild(css);
  const box = document.createElement('div');
  box.className = 'panel';
  box.id = 'rivalBar';
  box.innerHTML =
    '<div class="rv-row"><span class="rv-name">You</span><div class="rv-track"><i class="rv-fill rv-you" id="rvYou"></i></div><b class="rv-num" id="rvYouN"></b></div>' +
    '<div class="rv-row"><span class="rv-name">Vladimir</span><div class="rv-track"><i class="rv-fill rv-foe" id="rvFoe"></i></div><b class="rv-num" id="rvFoeN"></b></div>';
  hud.appendChild(box);
  rvEls = {
    you: document.getElementById('rvYou'), youN: document.getElementById('rvYouN'),
    foe: document.getElementById('rvFoe'), foeN: document.getElementById('rvFoeN'),
    y: -1, e: -1
  };
})();
function updateRivalHUD(){
  if(!rvEls) return;
  const y = Math.min(delivered, GOAL_DELIVERIES), e = Math.min(enemyDelivered, GOAL_DELIVERIES);
  if(y !== rvEls.y){
    rvEls.y = y;
    rvEls.you.style.width = (100 * y / GOAL_DELIVERIES) + '%';
    rvEls.youN.textContent = y + '/' + GOAL_DELIVERIES;
  }
  if(e !== rvEls.e){
    rvEls.e = e;
    rvEls.foe.style.width = (100 * e / GOAL_DELIVERIES) + '%';
    rvEls.foeN.textContent = e + '/' + GOAL_DELIVERIES;
  }
}
// Граф маршрутів будуємо наперед, поки гравець на стартовому екрані
try { enemyEnsureNav(); } catch (err) { console.warn('enemy nav prewarm failed', err); }
updateRivalHUD();

/* ---------- [PAUSEMENU] Єдине меню паузи ---------- */
// Повернення на головний екран: зупиняє гру, ховає всі оверлеї, показує стартовий екран
function goToMainMenu(){
  if(countdownInterval !== null){ clearInterval(countdownInterval); countdownInterval = null; }
  running = false; paused = false; resumeAfter = false;
  stopMp3();
  enemy.active = false;
  clearTouchButtons();
  for(const id of ['pauseScreen', 'endScreen', 'countdownScreen']){
    const el = document.getElementById(id);
    if(el) el.style.display = 'none';
  }
  const sc = document.getElementById('settingsScreen'); if(sc) sc.hidden = true;
  const st = document.getElementById('startScreen'); if(st) st.style.display = 'grid';
}
bindClick('pauseSettingsBtn', openSettings);   // з меню паузи: після «Done» повертаємось у меню паузи
bindClick('menuBtn', goToMainMenu);
document.addEventListener('fullscreenchange', () => {
  const b = document.getElementById('fsBtn');
  if(b) b.textContent = document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen';
});


/* ---------- [HUDFIT] Автопідгонка інтерфейсу під реальні розміри в браузері ---------- */
(function(){
  const css = document.createElement('style');
  css.textContent =
    'html{-webkit-text-size-adjust:100%;-moz-text-size-adjust:100%;text-size-adjust:100%;}' +
    ':root{--hs:1;--ts:1;}' +
    '#stats{transform:scale(var(--hs));transform-origin:top left;}' +
    '#btns{transform:scale(var(--hs));transform-origin:top right;}' +
    '#rivalBar{transform:scale(var(--hs));transform-origin:top right;}' +
    '.touch-left{transform:scale(var(--ts));transform-origin:bottom left;}' +
    '.touch-right{transform:scale(var(--ts));transform-origin:bottom right;}';
  document.head.appendChild(css);

  const root = document.documentElement;
  const q = (s) => document.querySelector(s);
  const byId = (s) => document.getElementById(s);
  const PAD = 4; // мінімальний зазор між панелями, px

  function rectOf(el){
    if(!el) return null;
    const r = el.getBoundingClientRect();
    return (r.width > 0 && r.height > 0) ? r : null;   // сховані елементи (display:none) ігноруємо
  }
  function hit(a, b){
    return a && b && a.left < b.right + PAD && a.right + PAD > b.left && a.top < b.bottom + PAD && a.bottom + PAD > b.top;
  }

  function fitHud(){
    const stats = byId('stats'), btns = byId('btns'), rival = byId('rivalBar');
    const tl = q('.touch-left'), tr = q('.touch-right');
    let hs = 1, ts = 1;

    function apply(){
      root.style.setProperty('--hs', hs.toFixed(3));
      root.style.setProperty('--ts', ts.toFixed(3));
      if(rival && btns){                       // панель гонки — одразу під блоком кнопок
        rival.style.top = '';
        const b = btns.getBoundingClientRect();
        if(b.height > 0) rival.style.top = Math.round(b.bottom + 6) + 'px';
      }
    }
    function overlaps(){
      const top = [rectOf(stats), rectOf(btns), rectOf(rival)];
      const bot = [rectOf(tl), rectOf(tr)];
      for(let i = 0; i < top.length; i++){
        for(let j = i + 1; j < top.length; j++) if(hit(top[i], top[j])) return true;
        for(let j = 0; j < bot.length; j++) if(hit(top[i], bot[j])) return true;
      }
      return hit(bot[0], bot[1]);
    }

    apply();
    while(overlaps() && hs > 0.5){ hs = Math.round((hs - 0.05) * 100) / 100; apply(); }  // 1) стискаємо верхні панелі
    while(overlaps() && ts > 0.7){ ts = Math.round((ts - 0.05) * 100) / 100; apply(); }  // 2) за потреби — кнопки керування
    if(typeof refreshBtnRects === 'function') refreshBtnRects();                          // touch-зони за новими розмірами
    return { hs, ts };
  }

  let fitTimer = null;
  function scheduleFit(){
    if(fitTimer !== null) clearTimeout(fitTimer);
    fitTimer = setTimeout(() => { fitTimer = null; fitHud(); }, 120);
  }
  addEventListener('resize', scheduleFit);
  addEventListener('orientationchange', () => setTimeout(scheduleFit, 200));
  document.addEventListener('fullscreenchange', scheduleFit);
  if(window.visualViewport) window.visualViewport.addEventListener('resize', scheduleFit); // панель Firefox показалась/сховалась
  window.fitHud = fitHud;
  fitHud();
  setTimeout(fitHud, 400);   // після остаточного розкладу сторінки
})();


/* ---------- [HUDMERGE] Єдина панель статусу, менші кнопки керування, більший верх ---------- */
(function(){
  const css = document.createElement('style');
  css.textContent =
    /* верхня панель: гроші + час, нижче — два рядки гонки */
    '#stats{height:auto;min-width:min(260px,46vw);padding:9px 13px;display:flex;flex-direction:column;justify-content:flex-start;' +
    'gap:6px;font-size:15px;line-height:1.2;background:rgba(20,22,30,.5);border-color:rgba(255,255,255,.12);}' +
    '#stats .sr-top{display:flex;align-items:baseline;justify-content:space-between;gap:16px;}' +
    '#stats .sr-top b{font-size:23px;color:#FFC107;font-variant-numeric:tabular-nums;}' +
    '#stats .sr-time{font-size:14px;opacity:.92;font-variant-numeric:tabular-nums;}' +
    '#stats .rv-row{display:flex;align-items:center;gap:9px;font-size:14px;font-weight:800;letter-spacing:.2px;}' +
    '#stats .rv-name{width:68px;flex:none;white-space:nowrap;}' +
    '#stats .rv-track{flex:1;height:8px;background:rgba(255,255,255,.22);border-radius:5px;overflow:hidden;}' +
    '#stats .rv-fill{display:block;height:100%;width:0;border-radius:5px;transition:width .25s;}' +
    '#stats .rv-you{background:#7CFC90;}#stats .rv-foe{background:#ff6b6b;}' +
    '#stats .rv-num{width:38px;flex:none;text-align:right;font-variant-numeric:tabular-nums;}' +
    /* кнопка паузи більша */
    '#btns{padding:7px;}#pauseBtn{width:58px;height:58px;}#pauseBtn svg{width:34px;height:34px;}' +
    /* кнопки керування меншi */
    '.touch-group{gap:14px;bottom:max(26px, env(safe-area-inset-bottom));}' +
    '.touch-left{left:max(36px, env(safe-area-inset-left));}.touch-right{right:max(36px, env(safe-area-inset-right));}' +
    '.tbtn,.tbtn.jump-btn{width:52px;height:52px;border-radius:14px;font-size:22px;}' +
    '.tbtn.jump-btn{font-size:13px;}' +
    '@media (max-height:440px) and (pointer:coarse){' +
    '.tbtn,.tbtn.jump-btn{width:46px;height:46px;border-radius:12px;font-size:20px;}.tbtn.jump-btn{font-size:12px;}' +
    '.touch-group{gap:12px;bottom:max(22px, env(safe-area-inset-bottom));}}';
  document.head.appendChild(css);

  const stats = document.getElementById('stats');
  const earn = document.getElementById('earnings'), time = document.getElementById('shiftTime');
  const rival = document.getElementById('rivalBar');
  if(stats && earn && time){
    // Рядок 1: «Earned <сума>» і «Shift <час>» — ті самі елементи, тож updateHUD() працює як раніше
    const top = document.createElement('div');
    top.className = 'sr-top';
    const left = document.createElement('span');
    left.appendChild(document.createTextNode('Earned '));
    left.appendChild(earn);
    const right = document.createElement('span');
    right.className = 'sr-time';
    right.appendChild(document.createTextNode('Shift '));
    right.appendChild(time);
    top.appendChild(left);
    top.appendChild(right);
    while(stats.firstChild) stats.removeChild(stats.firstChild);   // старі два рядки (рядок «Delivered» більше не потрібен)
    stats.appendChild(top);
    // Рядки гонки з окремої панелі переїжджають сюди (ті самі елементи: updateRivalHUD() не міняється)
    if(rival){
      const rows = rival.querySelectorAll('.rv-row');
      for(let i = 0; i < rows.length; i++) stats.appendChild(rows[i]);
      if(rival.parentNode) rival.parentNode.removeChild(rival);
    }
  }
  if(typeof window.fitHud === 'function') window.fitHud();       // перерахувати підгонку під нові розміри
  else if(typeof refreshBtnRects === 'function') refreshBtnRects();
})();
/* ===== UIFIX BEGIN (apply_uifix.js) ===== */
/* uifix.js — кнопки керування, панель статусу, пауза, висота дороги (підключається після main.js) */
(function(){
  'use strict';
  var ROAD_MIN = 80, ROAD_MAX = 190;   /* висота «дороги» знизу в логічних одиницях гри (було 80) */
  var GAP_PX = 16;                    /* запас між верхом кнопок і лінією землі, екранних px */
  var HEAD = 118, TOP_MARGIN = 26;    /* висота персонажа зі скутером; мінімальний відступ голови від верху екрана */

  var css = document.createElement('style');
  css.id = 'uifix-css';
  css.textContent = [
    /* ---------- кнопки керування ---------- */
    ':root{--tb:clamp(54px,16vh,76px);}',
    '#touchControls .touch-left,#touchControls .touch-right{transform:none !important;}',
    '#touchControls .touch-group{gap:16px;bottom:max(20px,env(safe-area-inset-bottom));}',
    '#touchControls .touch-left{left:max(30px,env(safe-area-inset-left));}',
    '#touchControls .touch-right{right:max(30px,env(safe-area-inset-right));}',
    '#touchControls .tbtn,#touchControls .tbtn.jump-btn{width:var(--tb);height:var(--tb);' +
      'border-radius:calc(var(--tb)*.26);font-size:calc(var(--tb)*.42);}',
    '#touchControls .tbtn.jump-btn{width:min(calc(var(--tb)*1.5),calc(100vw - var(--tb)*2 - 28px' +
      ' - max(30px,env(safe-area-inset-left)) - max(30px,env(safe-area-inset-right))));' +
      'font-size:calc(var(--tb)*.24);}',

    /* ---------- панель статусу: один шрифт, компактно ---------- */
    '#hud #stats{font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;' +
      'font-size:13px;line-height:1.2;font-weight:700;letter-spacing:0;' +
      'padding:6px 10px;gap:4px;min-width:min(190px,40vw);border-radius:8px;' +
      'top:max(10px,env(safe-area-inset-top));left:max(10px,env(safe-area-inset-left));}',
    '#hud #stats b,#hud #stats .sr-top b{font-size:inherit;font-weight:800;color:#FFC107;' +
      'font-variant-numeric:tabular-nums;}',
    '#hud #stats .sr-top{gap:12px;align-items:center;}',
    '#hud #stats .sr-time{font-size:inherit;font-weight:700;opacity:1;font-variant-numeric:tabular-nums;}',
    '#hud #stats .rv-row{font-size:inherit;font-weight:700;letter-spacing:0;gap:7px;}',
    '#hud #stats .rv-name{width:4.6em;}',
    '#hud #stats .rv-num{width:2.7em;font-size:inherit;font-weight:800;}',
    '#hud #stats .rv-track{height:6px;border-radius:4px;}',
    '#hud #stats .rv-fill{border-radius:4px;}',

    /* ---------- кнопка паузи: той самий вигляд і висота, що в панелі статусу ---------- */
    '#hud #btns{top:max(10px,env(safe-area-inset-top));right:max(10px,env(safe-area-inset-right));' +
      'padding:0;display:flex;align-items:center;justify-content:center;border-radius:8px;' +
      'background:rgba(20,22,30,.5);border:1px solid rgba(255,255,255,.12);}',
    '#hud #btns #pauseBtn{padding:0 !important;border-radius:6px;}',
    '#hud #btns #pauseBtn svg{width:62%;height:62%;}'
  ].join('\n');
  document.head.appendChild(css);

  /* ---------- пауза: висота = висоті панелі статусу ---------- */
  function syncTop(){
    var s = document.getElementById('stats'), b = document.getElementById('btns'), p = document.getElementById('pauseBtn');
    if(!s || !b || !p) return;
    var h = s.offsetHeight;
    if(!h) return;
    b.style.height = h + 'px';
    b.style.width = h + 'px';
    var inner = (h - 12) + 'px';
    p.style.width = inner;
    p.style.height = inner;
  }

  /* ---------- дорога вище: верх кнопок керування має бути нижче землі ---------- */
  function roadHeight(){
    try{
      var tc = document.getElementById('btnLeft');
      var r = tc && tc.getBoundingClientRect();
      if(!r || !r.height) return ROAD_MIN;                 /* кнопок немає (ПК) — як було */
      var cr = cvs.getBoundingClientRect();
      if(!cr.height) return ROAD_MIN;
      var scale = cr.height / H;                           /* екранних px на одну логічну одиницю */
      var need = Math.ceil((cr.bottom - r.top + GAP_PX) / scale);
      return Math.max(ROAD_MIN, Math.min(ROAD_MAX, need));
    }catch(e){ return ROAD_MIN; }
  }

  if(typeof rebuildLevelHeights === 'function'){
    rebuildLevelHeights = function(){
      GROUND_Y = H - roadHeight();
      plats = PLAT_SPECS.map(function(p){ return { x: p.x, y: GROUND_Y - p.dy, w: p.w }; });
      mover.y = GROUND_Y - MOVER_SPEC.dy;
      collisionSurfaces = plats.concat([mover], grounds.map(function(g){ return { x: g.x, y: GROUND_Y, w: g.w, ground: true }; }));
      collisionSurfaces.sort(function(a, b){ return a.x - b.x; });
      for(var i = 0; i < customers.length; i++){
        customers[i].x = CUSTOMER_SPECS[i].x;
        customers[i].y = GROUND_Y - CUSTOMER_SPECS[i].dy;
      }
    };
  }

  /* ---------- замовлення: друге замовлення в ресторані більше не «застрягає» ---------- */
  /* Раніше замовлення брало клієнта лише з тих, хто далі 600 і ближче 2700 від ресторану та ще не зайнятий.
     Коли таких не лишалося (зайняті гравцем/суперником), замовлення мовчки не забиралося.
     Тепер: спершу стара логіка, потім будь-який вільний клієнт далі 600, потім будь-який клієнт далі 600. */
  if(typeof pickCustomerForShop === 'function'){
    var origPick = pickCustomerForShop;
    pickCustomerForShop = function(shopX){
      var t = origPick(shopX);
      if(t) return t;
      var free = [], far = [];
      for(var i = 0; i < customers.length; i++){
        var c = customers[i];
        if(Math.abs(c.x - shopX) < 600) continue;
        far.push(c);
        if(!targetedCustomers.has(c)) free.push(c);
      }
      var pool = free.length ? free : far;
      return pool.length ? pool[(Math.random() * pool.length) | 0] : null;
    };
  }

  /* ---------- камера: їздить угору-вниз за персонажем ---------- */
  /* дорога піднята на «lift»; коли персонаж високо (платформа, стрибок), світ опускається назад,
     щоб голова не виходила за верх екрана; на землі камера повертається у базове положення */
  var camTy = 0, camLast = 0;
  if(typeof render === 'function'){
    var origRender = render;
    render = function(){
      var now = performance.now();
      var dt = camLast ? Math.min(0.1, (now - camLast) / 1000) : 0.016;
      camLast = now;
      var lift = Math.max(0, (H - GROUND_Y) - ROAD_MIN);
      var target = 0;
      if(lift > 0 && typeof P !== 'undefined'){
        var yAhead = P.y + Math.min(0, P.vy || 0) * 0.18;   /* випередження: у стрибку вгору камера рухається раніше */
        target = Math.max(0, Math.min(lift, TOP_MARGIN + HEAD - yAhead));
      }
      var k = 1 - Math.exp(-dt * (target > camTy ? 18 : 7));   /* вгору — швидко, вниз — плавніше */
      camTy += (target - camTy) * k;
      if(camTy < 0.3 && target === 0) camTy = 0;
      if(camTy === 0){ origRender(); return; }
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = seasonPal.sky[0];                       /* верхня смуга, яку відкриває зсув, — небо */
      ctx.fillRect(0, 0, W, Math.ceil(camTy) + 2);
      ctx.save();
      ctx.translate(0, camTy);
      origRender();
      ctx.restore();
    };
  }

  /* дощ і його затемнення — у координатах екрана: компенсуємо зсув камери, щоб вони покривали весь кадр */
  if(typeof drawRain === 'function'){
    var origRain = drawRain;
    drawRain = function(){
      if(camTy === 0){ origRain(); return; }
      ctx.save();
      ctx.translate(0, -camTy);
      origRain();
      ctx.restore();
    };
  }

  window.uifixCamY = function(){ return camTy; };   /* для діагностики */

  /* перерахувати все під нові розміри */
  function refit(){
    try{ syncTop(); }catch(e){}
    try{ if(typeof fitCanvas === 'function') fitCanvas(); }catch(e){}   /* перебудує дорогу й підсуне гравця */
    try{ if(typeof window.fitHud === 'function') window.fitHud(); }catch(e){}
    try{ if(typeof refreshBtnRects === 'function') refreshBtnRects(); }catch(e){}
  }
  refit();
  setTimeout(refit, 150);
  setTimeout(refit, 600);
  addEventListener('load', refit);
})();
/* ===== UIFIX END ===== */

/* [WARMUP-UI] */
(function(){
  const btn = document.getElementById('startBtn'), screenEl = document.getElementById('startScreen');
  const label = btn.textContent, keep = [], TIMEOUT = 10000;
  let ready = false, failed = 0;

  const css = document.createElement('style');
  css.textContent =
    '#warmBox{position:absolute;z-index:5;left:50%;transform:translateX(-50%);' +
    'bottom:max(18px,env(safe-area-inset-bottom));width:min(360px,80vw);padding:10px 14px;' +
    'border-radius:10px;background:rgba(20,22,30,.82);border:1px solid rgba(255,255,255,.18);' +
    'color:#fff;font:700 13px/1.3 system-ui,Arial,sans-serif;transition:opacity .4s;pointer-events:none}' +
    '#warmBox .wb-row{display:flex;justify-content:space-between;gap:12px;margin-bottom:7px}' +
    '#warmBox .wb-track{height:8px;border-radius:5px;background:rgba(255,255,255,.2);overflow:hidden}' +
    '#warmBox .wb-fill{height:100%;width:0;background:#FFC107;transition:width .2s}' +
    '#startScreen #startBtn:disabled{cursor:wait;filter:grayscale(1) brightness(.75)}';
  document.head.appendChild(css);

  const box = document.createElement('div');
  box.id = 'warmBox';
  box.innerHTML = '<div class="wb-row"><span class="wb-status" aria-live="polite">Preparing…</span><span class="wb-pct">0%</span></div>' +
    '<div class="wb-track" role="progressbar" aria-label="Loading game" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div class="wb-fill"></div></div>';
  screenEl.appendChild(box);
  const part = c => box.querySelector(c);
  function show(status, pct){
    part('.wb-status').textContent = status;
    if(pct === undefined) return;
    part('.wb-pct').textContent = pct + '%';
    part('.wb-fill').style.width = pct + '%';
    part('.wb-track').setAttribute('aria-valuenow', pct);
  }

  btn.disabled = true; btn.textContent = 'Loading…';
  const start = startGameCountdown;
  startGameCountdown = function(){
    if(!ready) return;
    start();
    // synth buffers need the live AudioContext: build them during the countdown
    try{ initScooterSound(); initRainSound(); }catch(e){ console.warn('warmup synth', e); }
  };
  for(const id of ['startBtn', 'restartBtn', 'playAgainBtn'])
    document.getElementById(id).onclick = () => startGameCountdown();

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  function limit(promise){
    let timer;
    const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error('timeout')), TIMEOUT); });
    return Promise.race([promise, late]).finally(() => clearTimeout(timer));
  }
  function image(src){
    const img = new Image();
    img.src = src; keep.push(img);
    return img.decode();
  }
  async function atlas(){
    for(let t = 0; !atlasImg && t < TIMEOUT; t += 50) await sleep(50);
    if(!atlasImg) throw new Error('atlas unavailable');
    await atlasImg.decode();
  }
  // OfflineAudioContext decodes without waiting for a user gesture
  async function sound(el){
    const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const res = await fetch(el.src);
    if(!res.ok) throw new Error(res.status + ' ' + el.src);
    const data = await res.arrayBuffer();
    const buf = await new Promise((ok, no) => new Ctx(1, 1, 44100).decodeAudioData(data, ok, no));
    mp3Buffers.set(el, buf);
  }

  function warmText(){
    ctx.save();
    for(const f of ['12px Arial', 'bold 11px Arial', 'bold 17px Arial']){
      ctx.font = f;
      ctx.fillText('0123456789 PICKUP DROP-OFF ORDER Vladimir zł +-/x 💸', 0, 40);
    }
    ctx.restore();
  }
  function warmSprites(){
    if(atlasImg) for(const f of Object.values(ATLAS))
      ctx.drawImage(atlasImg, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
    if(typeof buildingSprite !== 'function') return;   // cache patch not installed
    const dpr = cvs.width / W;
    for(const [layer, baseY] of [[bldFar, GROUND_Y - 130], [bldNear, GROUND_Y - 60]])
      for(const b of layer) ctx.drawImage(buildingSprite(b, baseY, dpr).cv, 0, 0);
  }

  async function warmup(){
    const sounds = [pickupMp3, startMp3, startMp3Alt, noOrdersMp3, fallMp3, rainMp3A, rainMp3B];
    const bg = season === 'winter' ? 'assets/img/background_winter.jpeg' : 'assets/img/background.jpeg';
    const loads = [
      ['images', atlas], ['images', () => image('assets/img/logo.png')], ['images', () => image(bg)],
      ['fonts', () => document.fonts ? document.fonts.ready : Promise.resolve()],
      ...sounds.map(a => ['audio', () => sound(a)])
    ];
    const draws = [
      ['Building routes', enemyEnsureNav], ['Preparing text', warmText],
      ['Preparing sprites', warmSprites], ['Drawing first frame', render]
    ];
    const total = loads.length + draws.length;
    const left = {};
    for(const [kind] of loads) left[kind] = (left[kind] || 0) + 1;
    let done = 0;
    const status = () => 'Loading ' + Object.keys(left).filter(k => left[k]).join(', ');
    const pct = () => Math.round(100 * done / total);
    show(status(), 0);

    await Promise.all(loads.map(async ([kind, job]) => {
      try{ await limit(job()); }
      catch(e){ failed++; console.warn('warmup:', e); }
      left[kind]--; done++;
      show(status(), pct());
    }));
    if(sounds.every(a => mp3Buffers.has(a))) mp3PreloadStarted = true;

    if(document.readyState !== 'complete')
      await limit(new Promise(r => addEventListener('load', r, { once: true }))).catch(() => {});
    await sleep(650);                    // let the delayed layout refits finish

    for(const [name, job] of draws){
      show(name, pct());
      await sleep(30);                   // let the bar repaint
      try{ job(); }catch(e){ console.warn('warmup:', e); }
      done++;
    }
  }

  warmup()
    .catch(e => console.warn('warmup failed', e))
    .finally(() => {
      ready = true; btn.disabled = false; btn.textContent = label;
      show(failed ? 'Ready (' + failed + ' files unavailable)' : 'Ready', 100);
      setTimeout(() => { box.style.opacity = '0'; setTimeout(() => box.remove(), 500); }, failed ? 2500 : 600);
    });
})();
/* [/WARMUP-UI] */

share({
  get updateHUD(){ return updateHUD; }, set updateHUD(v){ updateHUD = v; },
  get togglePause(){ return togglePause; }, set togglePause(v){ togglePause = v; },
  get countdownInterval(){ return countdownInterval; }, set countdownInterval(v){ countdownInterval = v; },
  get startGameCountdown(){ return startGameCountdown; }, set startGameCountdown(v){ startGameCountdown = v; },
});
