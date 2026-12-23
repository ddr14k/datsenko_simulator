import { share } from '../engine/bridge.js';
/* level.js — Globo Rush modular optimized build */
"use strict";
/* ---------- [4] Level data ---------- */
// [OPT] Pre-allocated arrays to avoid GC pressure in hot paths
const PARALLAX_REPS = [0, 2200, -2200];
const BUTTON_NAMES = ['jump', 'left', 'right'];
const PLATS_MOVER = [];
const candidatePool = [];
const objectivePool = [];
const slotPool = [];
const ORDER_COLORS = ['#e74c3c','#3498db','#9b59b6','#1abc9c','#e67e22','#f06292'];

function genLayer(seed, count, minH, maxH, colors){
  let s = seed, arr = [];
  const rnd = () => (s = (s*16807)%2147483647) / 2147483647;
  for(let i=0;i<count;i++){
    arr.push({ x: rnd()*2200, w: 70+rnd()*90, h: minH+rnd()*(maxH-minH),
               c: colors[(rnd()*colors.length)|0], win: rnd()>0.3 });
  }
  arr.sort((a,b)=>a.x-b.x);
  return arr;
}
const bldFar  = genLayer(1234, 16, 120, 260, ['#7fa8c9','#8fb4d2','#749dc0']);
const bldNear = genLayer(9876, 14, 160, 330, ['#5d7f9e','#6b8aa8','#527492','#75939f']);

share({
  get PARALLAX_REPS(){ return PARALLAX_REPS; }, set PARALLAX_REPS(v){ PARALLAX_REPS = v; },
  get BUTTON_NAMES(){ return BUTTON_NAMES; }, set BUTTON_NAMES(v){ BUTTON_NAMES = v; },
  get PLATS_MOVER(){ return PLATS_MOVER; }, set PLATS_MOVER(v){ PLATS_MOVER = v; },
  get candidatePool(){ return candidatePool; }, set candidatePool(v){ candidatePool = v; },
  get objectivePool(){ return objectivePool; }, set objectivePool(v){ objectivePool = v; },
  get slotPool(){ return slotPool; }, set slotPool(v){ slotPool = v; },
  get ORDER_COLORS(){ return ORDER_COLORS; }, set ORDER_COLORS(v){ ORDER_COLORS = v; },
  get bldFar(){ return bldFar; }, set bldFar(v){ bldFar = v; },
  get bldNear(){ return bldNear; }, set bldNear(v){ bldNear = v; },
});
