import { share } from '../engine/bridge.js';
import { currentLevel } from './registry.js';
/* setup.js — Globo Rush modular optimized build */

"use strict";

/* ---------- [1] Setup & full-screen dynamic sizing ---------- */
const cvs = document.getElementById('c'), ctx = cvs.getContext('2d', { alpha: false });
const BASE_H = 540;
let W = 960, H = BASE_H;
let GROUND_Y = 460;
const level = currentLevel();
const { WORLD_W, PLAT_SPECS, MOVER_SPEC, CUSTOMER_SPECS, grounds, pads, shops } = level;

// center buildings on their platforms (drawing, frames, labels and drop-off zone all use x)
for(const c of CUSTOMER_SPECS){
  const p = c.dy && PLAT_SPECS.find(p => p.dy === c.dy && c.x >= p.x && c.x <= p.x + p.w);
  if(p) c.x = p.x + p.w / 2;
}

let plats = [];
let collisionSurfaces = [];
let mover = { ...MOVER_SPEC };
let customers = CUSTOMER_SPECS.map(c => ({ x: c.x, y: GROUND_Y - c.dy, dy: c.dy }));

function rebuildLevelHeights(){
  GROUND_Y = H - 80;
  plats = PLAT_SPECS.map(p => ({ x: p.x, y: GROUND_Y - p.dy, w: p.w }));
  mover.y = GROUND_Y - MOVER_SPEC.dy;
  collisionSurfaces = [...plats, mover, ...grounds.map(g => ({x:g.x, y:GROUND_Y, w:g.w, ground:true}))];
  // [OPT] Сортуємо поверхні за x для early-exit у колізіях
  collisionSurfaces.sort((a,b) => a.x - b.x);
  for (let i = 0; i < customers.length; i++) {
    customers[i].x = CUSTOMER_SPECS[i].x;
    customers[i].y = GROUND_Y - CUSTOMER_SPECS[i].dy;
  }
}

function fitCanvas(){
  const vw = Math.max(320, innerWidth);
  const vh = Math.max(240, innerHeight);
  const prevGround = GROUND_Y;

  const logicalH = vh > vw ? Math.min(720, Math.max(BASE_H, Math.round((vh / vw) * 440))) : BASE_H;
  const logicalW = Math.max(480, Math.round((vw / vh) * logicalH));

  const dpr = Math.min(window.devicePixelRatio || 1, (+new URLSearchParams(location.search).get('dpr')) || 1); // [FIXJUMP3]
  W = logicalW;
  H = logicalH;
  const nw = Math.round(W * dpr), nh = Math.round(H * dpr);
  if(cvs.width !== nw || cvs.height !== nh){ cvs.width = nw; cvs.height = nh; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // [OPT] Скидаємо кеш sky-градієнта при зміні H
  skyGrad = null;

  rebuildLevelHeights();

  if (typeof P !== 'undefined' && P.y !== undefined) {
    if (P.onGround) {
      P.y = P.standOn ? mover.y : (P.y === prevGround ? GROUND_Y : P.y + (GROUND_Y - prevGround));
    } else {
      P.y += (GROUND_Y - prevGround);
    }
    P.prevY = P.y;
  }
  /* fixpatch */ if (typeof enemy !== 'undefined' && enemy.active) { enemy.y += (GROUND_Y - prevGround); enemy.prevY = enemy.y; }
  // Чекпойнт завжди лежить на землі — оновлюємо його висоту разом із GROUND_Y
  if (typeof cp !== 'undefined' && cp) cp.y = GROUND_Y;

  // [OPT] Оновлюємо прямокутники touch-кнопок після зміни розміру
  if (typeof refreshBtnRects === 'function') refreshBtnRects();
}

/* ---------- [1.5] Sprite atlas (player + enemy) ---------- */
const ATLAS = {"ride":{"x":2,"y":2,"w":216,"h":223,"ax":110.0,"ay":220,"s":0.4305},"idle":{"x":220,"y":2,"w":138,"h":141,"ax":74.0,"ay":138,"s":0.7671},"move":{"x":143,"y":227,"w":139,"h":137,"ax":71.5,"ay":134,"s":0.7671},"wave0":{"x":360,"y":2,"w":139,"h":139,"ax":74.0,"ay":136,"s":0.7671},"wave1":{"x":2,"y":227,"w":139,"h":138,"ax":75.0,"ay":135,"s":0.7671}};
let atlasImg = null;
const rawAtlas = new Image();
rawAtlas.onload = () => { atlasImg = rawAtlas; };
rawAtlas.onerror = () => { rawAtlas.onerror = null; rawAtlas.src = 'assets/img/atlas.png'; };
rawAtlas.src = 'assets/img/atlas.webp';

// feet point is (0,0) in the current transform
function drawFrame(name, tilt, bob, sx, sy, who){ // [MP-PUSH]
  if(!atlasImg) return;
  const f = ATLAS[name];
  ctx.save();
  ctx.translate(0, 2 - bob);
  ctx.scale(sx, sy);
  ctx.translate(0, -45); ctx.rotate(tilt); ctx.translate(0, 45);
  ctx.drawImage(atlasImg, f.x, f.y, f.w, f.h, -f.ax * f.s, -f.ay * f.s, f.w * f.s, f.h * f.s);
  drawSantaHat(name, f, who);
  ctx.restore();
}

share({
  get cvs(){ return cvs; }, set cvs(v){ cvs = v; },
  get ctx(){ return ctx; }, set ctx(v){ ctx = v; },
  get W(){ return W; }, set W(v){ W = v; },
  get H(){ return H; }, set H(v){ H = v; },
  get GROUND_Y(){ return GROUND_Y; }, set GROUND_Y(v){ GROUND_Y = v; },
  get WORLD_W(){ return WORLD_W; }, set WORLD_W(v){ WORLD_W = v; },
  get PLAT_SPECS(){ return PLAT_SPECS; }, set PLAT_SPECS(v){ PLAT_SPECS = v; },
  get MOVER_SPEC(){ return MOVER_SPEC; }, set MOVER_SPEC(v){ MOVER_SPEC = v; },
  get CUSTOMER_SPECS(){ return CUSTOMER_SPECS; }, set CUSTOMER_SPECS(v){ CUSTOMER_SPECS = v; },
  get grounds(){ return grounds; }, set grounds(v){ grounds = v; },
  get pads(){ return pads; }, set pads(v){ pads = v; },
  get shops(){ return shops; }, set shops(v){ shops = v; },
  get plats(){ return plats; }, set plats(v){ plats = v; },
  get collisionSurfaces(){ return collisionSurfaces; }, set collisionSurfaces(v){ collisionSurfaces = v; },
  get mover(){ return mover; }, set mover(v){ mover = v; },
  get customers(){ return customers; }, set customers(v){ customers = v; },
  get rebuildLevelHeights(){ return rebuildLevelHeights; }, set rebuildLevelHeights(v){ rebuildLevelHeights = v; },
  get fitCanvas(){ return fitCanvas; }, set fitCanvas(v){ fitCanvas = v; },
  get ATLAS(){ return ATLAS; }, set ATLAS(v){ ATLAS = v; },
  get atlasImg(){ return atlasImg; }, set atlasImg(v){ atlasImg = v; },
  get drawFrame(){ return drawFrame; }, set drawFrame(v){ drawFrame = v; },
});
