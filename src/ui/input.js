import { share } from '../engine/bridge.js';
/* input.js — Globo Rush modular optimized build */
"use strict";
/* ---------- [3] Input (Keyboard + Mobile Touch) ---------- */
const keys = {};
const touchState = { left: false, right: false, jump: false };

addEventListener('pointerdown', () => { if(running && !paused) initAudio(); }, { passive: true });

const KEY_BY_CODE = { KeyA:'a', KeyD:'d', KeyW:'w', KeyR:'r', KeyP:'p' };
const keyName = e => {
  const raw = e.key.toLowerCase();
  return /^[a-z]$/.test(raw) ? raw : (KEY_BY_CODE[e.code] || raw);
};
addEventListener('keydown', e => {
  const k = keyName(e);
  /* fixpatch */ { const sc = document.getElementById('settingsScreen'); if(sc && !sc.hidden) return; }
  const isJumpKey = k==='w' || k==='arrowup' || k===' ' || e.code==='ArrowUp' || e.code==='KeyW' || e.code==='Space';
  if(['arrowup','arrowdown','arrowleft','arrowright',' '].includes(k) || e.code==='Space' || e.code==='ArrowUp') e.preventDefault();
  if(!keys[k] && isJumpKey && P && P.jumpBuf !== undefined) P.jumpBuf = JUMP_BUFFER;
  keys[k] = true;
  if(e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if(k==='r' && !(globalThis.MP && globalThis.MP.active) /* [MP] */ && (running || countdownInterval !== null ||
     document.getElementById('endScreen').style.display === 'flex')) startGameCountdown();
  if(k==='p' && running) togglePause();
});
addEventListener('keyup', e => {
  const k = keyName(e);
  keys[k] = false;
  const isJumpKey = k==='w' || k==='arrowup' || k===' ' || e.code==='ArrowUp' || e.code==='KeyW' || e.code==='Space';
  if(isJumpKey && P && P.vy < 0) P.vy *= 0.45;
});

/* ----- [OPT] Розумне touch-керування з великими зонами ----- */
const btnLeftEl  = document.getElementById('btnLeft');
const btnRightEl = document.getElementById('btnRight');
const btnJumpEl  = document.getElementById('btnJump');

// Наскільки далеко від центру кнопки ще реагуємо (CSS-пікселі).
const TOUCH_PAD = 70;
// Jump button gets extra sensitivity
const TOUCH_PAD_JUMP = 100;
// Гістерезис: бонус для поточної кнопки, щоб палець не «стрибав»
// між сусідніми кнопками при найменшому русі.
const HIT_HYSTERESIS = 18;

// Активні пальці: pointerId -> {x, y, btn}
const activePointers = new Map();

// Кеш прямокутників кнопок
let btnRects = null;
function refreshBtnRects(){
  btnRects = {
    left:  btnLeftEl  ? btnLeftEl.getBoundingClientRect()  : null,
    right: btnRightEl ? btnRightEl.getBoundingClientRect() : null,
    jump:  btnJumpEl  ? btnJumpEl.getBoundingClientRect()  : null,
  };
}
refreshBtnRects();
addEventListener('resize', refreshBtnRects, { passive: true });
addEventListener('orientationchange', () => setTimeout(refreshBtnRects, 150), { passive: true });
addEventListener('scroll', refreshBtnRects, { passive: true });

// Відстань від точки до прямокутника (0, якщо всередині)
function distToRect(rect, x, y){
  if(!rect) return Infinity;
  const dx = Math.max(rect.left - x, 0, x - rect.right);
  const dy = Math.max(rect.top  - y, 0, y - rect.bottom);
  return Math.hypot(dx, dy);
}

// Визначаємо, яку кнопку натискає точка.
// Вибираємо НАЙБЛИЖЧУ кнопку в межах TOUCH_PAD.
// Якщо палець уже на кнопці (prevBtn), тримаємо її, доки палець
// не стане ближче до іншої кнопки (гістерезис).
function hitTestButton(x, y, prevBtn){
  if(x >= window.innerWidth * 0.7) return { btn:'jump', exact:true }; // [JUMP-ZONE]
  candidatePool.length = 0;
  for(const name of BUTTON_NAMES){
    const rect = btnRects[name];
    if(!rect || name === 'jump') continue;
    const pad = name === 'jump' ? TOUCH_PAD_JUMP : TOUCH_PAD;
    const d = distToRect(rect, x, y);
    if(d <= pad){
      candidatePool.push({ name, d, rect });
    }
  }
  if(!candidatePool.length) return null;

  // Гістерезис: поточна кнопка отримує невеликий бонус за відстанню
  if(prevBtn){
    for(const c of candidatePool){
      if(c.name === prevBtn){
        c.d = Math.max(0, c.d - HIT_HYSTERESIS);
        break;
      }
    }
  }

  candidatePool.sort((a, b) => a.d - b.d);
  const best = candidatePool[0];
  const r = best.rect;
  const exact = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  return { btn: best.name, exact };
}

// Перерахувати стан touchState за всіма активними пальцями.
function recomputeTouchState(){
  const prevJump = touchState.jump;
  let l = false, r = false, j = false;
  const zoneHint = { left: false, right: false, jump: false };

  for(const ptr of activePointers.values()){
    const hit = hitTestButton(ptr.x, ptr.y, ptr.btn);
    ptr.btn = hit ? hit.btn : null;
    if(!hit) continue;
    if(hit.btn === 'left')       { l = true; if(!hit.exact) zoneHint.left  = true; }
    else if(hit.btn === 'right') { r = true; if(!hit.exact) zoneHint.right = true; }
    else if(hit.btn === 'jump')  { j = true; if(!hit.exact) zoneHint.jump  = true; }
  }

  if(j && !prevJump && P && P.jumpBuf !== undefined){
    P.jumpBuf = JUMP_BUFFER;
  }

  // Відпускання jump під час підйому — коротший стрибок
  if(!j && prevJump && P && P.vy < 0){
    P.vy *= 0.45;
  }

  touchState.left  = l;
  touchState.right = r;
  touchState.jump  = j;

  if(btnLeftEl){
    btnLeftEl.classList.toggle('active', l);
    btnLeftEl.classList.toggle('zone-hint', zoneHint.left);
  }
  if(btnRightEl){
    btnRightEl.classList.toggle('active', r);
    btnRightEl.classList.toggle('zone-hint', zoneHint.right);
  }
  if(btnJumpEl){
    btnJumpEl.classList.toggle('active', j);
    btnJumpEl.classList.toggle('zone-hint', zoneHint.jump);
  }
}

function onPointerDown(e){
  // Ігноруємо мишу — тільки touch/pen
  if(e.pointerType === 'mouse') return;
  // Ігноруємо кліки по UI-кнопках (пауза/рестарт тощо)
  if(e.target && e.target.closest && e.target.closest('button')) return;
  // fixpatch: тапи по панелі налаштувань не керують грою
  if(e.target && e.target.closest && e.target.closest('#settingsScreen')) return;

  e.preventDefault();
  initAudio();
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, btn: null });
  recomputeTouchState();
}

function onPointerMove(e){
  if(!activePointers.has(e.pointerId)) return;
  const ptr = activePointers.get(e.pointerId);
  ptr.x = e.clientX;
  ptr.y = e.clientY;
  recomputeTouchState();
}

function onPointerUp(e){
  if(!activePointers.has(e.pointerId)) return;
  activePointers.delete(e.pointerId);
  recomputeTouchState();
}

// Слухаємо на window, щоб палець міг вийти за межі кнопки/контейнера
addEventListener('pointerdown', onPointerDown, { passive: false });
addEventListener('pointermove', onPointerMove, { passive: true });
addEventListener('pointerup', onPointerUp, { passive: true });
addEventListener('pointercancel', onPointerUp, { passive: true });

// При втраті фокуса/згортанні — скидаємо всі натискання
addEventListener('blur', () => { for(const k in keys) keys[k] = false; activePointers.clear(); recomputeTouchState(); });
document.addEventListener('visibilitychange', () => {
  if(document.hidden){ activePointers.clear(); recomputeTouchState(); }
});

// [OPT] clearTouchButtons тепер очищає і activePointers
function clearTouchButtons(){
  activePointers.clear();
  touchState.left = false;
  touchState.right = false;
  touchState.jump = false;
  if(btnLeftEl){  btnLeftEl.classList.remove('active');  btnLeftEl.classList.remove('zone-hint'); }
  if(btnRightEl){ btnRightEl.classList.remove('active'); btnRightEl.classList.remove('zone-hint'); }
  if(btnJumpEl){  btnJumpEl.classList.remove('active');  btnJumpEl.classList.remove('zone-hint'); }
}

const left  = () => keys['a'] || keys['arrowleft'] || touchState.left;
const right = () => keys['d'] || keys['arrowright'] || touchState.right;

/* [FIXJUMP] Захист від застряглих пальців і довгого утримання кнопок */
(function(){
  // Звіряємо activePointers зі справжніми дотиками: якщо pointerup/pointercancel не дійшов,
  // «привид» пальця залишав left/right/jump натиснутими і ламав наступні стрибки.
  function reconcile(e){
    const touches = e.touches || [];
    let changed = false;
    for(const [id, p] of activePointers){
      let alive = false;
      for(let i = 0; i < touches.length; i++){
        if(Math.hypot(touches[i].clientX - p.x, touches[i].clientY - p.y) < 80){ alive = true; break; }
      }
      if(!alive){ activePointers.delete(id); changed = true; }
    }
    if(changed) recomputeTouchState();
  }
  addEventListener('touchstart',  reconcile, { passive: true });
  addEventListener('touchend',    reconcile, { passive: true });
  addEventListener('touchcancel', reconcile, { passive: true });
  // Довге утримання кнопки не повинно відкривати меню/виділення
  addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('pagehide', () => { activePointers.clear(); recomputeTouchState(); });
})();

/* [FIXJUMP2] Прямокутники кнопок завжди свіжі + необов'язкова діагностика */
(function(){
  const origHit = hitTestButton;
  let rectsAt = -1e9;
  hitTestButton = function(x, y, prevBtn){
    const now = performance.now();
    if(now - rectsAt > 250){ rectsAt = now; refreshBtnRects(); }
    return origHit(x, y, prevBtn);
  };
  let againT = null;
  const again = () => { refreshBtnRects(); if(againT) return; againT = setTimeout(() => { againT = null; refreshBtnRects(); setTimeout(refreshBtnRects, 600); }, 150); };
  document.addEventListener('fullscreenchange', again);
  document.addEventListener('webkitfullscreenchange', again);
  addEventListener('orientationchange', again);
  addEventListener('resize', again, { passive: true });
  if(window.visualViewport) visualViewport.addEventListener('resize', again, { passive: true });

  if(/[?&]debug\b/.test(location.search)){
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;left:0;top:28px;z-index:9999;pointer-events:none;color:#0f0;font:12px/1.3 monospace;background:rgba(0,0,0,.55);padding:4px 6px;white-space:pre';
    document.body.appendChild(d);
    setInterval(() => {
      refreshBtnRects();
      const j = btnRects && btnRects.jump;
      d.textContent = 'ptrs:' + activePointers.size + ' L:' + +touchState.left + ' R:' + +touchState.right + ' J:' + +touchState.jump +
        '\nwin:' + innerWidth + 'x' + innerHeight + (j ? '\njumpBtn:' + (j.left|0) + ',' + (j.top|0) + ' ' + (j.width|0) + 'x' + (j.height|0) : '');
    }, 200);
  }
})();

/* [FIXJUMP3] Діагностика продуктивності: відкрий гру з ?debug */
addEventListener('load', function(){
  if(!/[?&]debug\b/.test(location.search)) return;
  try {
    const st = { r:0, rmax:0, u:0, umax:0, n:0, long:0, gapmax:0, resizes:0 };
    let lastT = performance.now();
    const _r = render, _u = update;
    render = function(){
      const t = performance.now(); _r(); const d = performance.now() - t;
      st.r += d; if(d > st.rmax) st.rmax = d;
      const gap = t - lastT; lastT = t; if(gap > st.gapmax) st.gapmax = gap; if(gap > 50) st.long++;
      st.n++;
    };
    update = function(dt){
      const t = performance.now(); _u(dt); const d = performance.now() - t;
      st.u += d; if(d > st.umax) st.umax = d;
    };
    addEventListener('resize', () => st.resizes++);
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:0;top:130px;z-index:9999;pointer-events:none;color:#ff0;font:12px/1.3 monospace;background:rgba(0,0,0,.6);padding:4px 6px;white-space:pre';
    document.body.appendChild(el);
    setInterval(() => {
      const n = Math.max(1, st.n);
      el.textContent =
        'render avg ' + (st.r/n).toFixed(1) + ' max ' + st.rmax.toFixed(0) + ' ms\n' +
        'update avg ' + (st.u/n).toFixed(1) + ' max ' + st.umax.toFixed(0) + ' ms/frame\n' +
        'frame gap max ' + st.gapmax.toFixed(0) + ' ms, >50ms: ' + st.long + '\n' +
        'canvas ' + cvs.width + 'x' + cvs.height + '  resizes ' + st.resizes + '\n' +
        'particles ' + particles.length + '  popups ' + popups.length +
        (performance.memory ? '\nheap ' + (performance.memory.usedJSHeapSize/1048576).toFixed(0) + ' MB' : '');
      st.r = st.rmax = st.u = st.umax = st.n = st.long = st.gapmax = 0;
    }, 2000);
  } catch(e) { console.warn('debug overlay failed', e); }
});

share({
  get keys(){ return keys; }, set keys(v){ keys = v; },
  get touchState(){ return touchState; }, set touchState(v){ touchState = v; },
  get refreshBtnRects(){ return refreshBtnRects; }, set refreshBtnRects(v){ refreshBtnRects = v; },
  get clearTouchButtons(){ return clearTouchButtons; }, set clearTouchButtons(v){ clearTouchButtons = v; },
  get left(){ return left; }, set left(v){ left = v; },
  get right(){ return right; }, set right(v){ right = v; },
});
