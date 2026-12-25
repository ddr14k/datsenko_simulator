import { share } from '../engine/bridge.js';
/* render.js — Globo Rush modular optimized build */
"use strict";
/* ---------- [7] Rendering ---------- */
// [OPT] Кешований sky-градієнт
let skyGrad = null;

/* ----- Season themes ----- */
const SEASONS = {
  summer: { sky:['#9ec8e6','#d9e8f2','#efe6d8'], sun:'rgba(255,244,200,0.9)', road:'#54585f', roadTop:'#7d838c', mark:'#e8e4d8', leaf:'#4e9e4e', bld:{} },
  winter: { sky:['#8ea9c4','#c9d8e6','#eef3f8'], sun:'rgba(245,248,255,0.8)', road:'#6b7580', roadTop:'#f4f8fc', mark:'#c5d3df', leaf:'#d6e8f2',
            bld:{'#7fa8c9':'#a9bfd2','#8fb4d2':'#b9ccdc','#749dc0':'#9db4c9','#5d7f9e':'#6f86a0','#6b8aa8':'#7d93ab','#527492':'#647c97','#75939f':'#8a9fad'} }
};
let season = 'winter', seasonPal = SEASONS.winter;
function setSeason(name){
  season = SEASONS[name] ? name : 'winter';
  seasonPal = SEASONS[season];
  skyGrad = null;
}
function snowCap(x, y, w, h){
  if(season !== 'winter') return;
  ctx.fillStyle = '#f7fbff';
  ctx.fillRect(x, y, w, h);
}
// stateless flakes: positions follow shiftT, so they freeze on pause
function drawSnow(count, speed, wind, alpha){
  ctx.fillStyle = `rgba(255,255,255,${alpha})`;
  ctx.beginPath();
  for(let i = 0; i < count; i++){
    const r = 1.2 + (i % 4) * 0.6;
    const y = (i * 97.3 + shiftT * speed * (0.7 + (i % 5) * 0.15)) % (H + 20) - 10;
    const x = ((i * 193.7 - shiftT * wind - camX * 0.3 + Math.sin(shiftT * 1.5 + i) * 14) % (W + 40) + W + 40) % (W + 40) - 20;
    ctx.moveTo(x + r, y);
    ctx.arc(x, y, r, 0, Math.PI * 2);
  }
  ctx.fill();
}

function render(){
  ctx.clearRect(0,0,W,H);
  drawSky();
  drawParallax(bldFar, 0.15, GROUND_Y - 130);
  drawParallax(bldNear, 0.4, GROUND_Y - 60);
  ctx.save();
  ctx.translate(-camX, 0);
  drawStreetProps();
  drawWorld();
  drawGroundShadows();
  drawParticles();
  if(globalThis.MP) globalThis.MP.draw(ctx, drawFrame); // [MP]
  drawRider();
  drawPlayerSlots();
  drawEnemy();
  drawEnemySlots(); // [ENEMYRACE]
  drawStunStars();
  drawPopups();
  drawIndicator();
  ctx.restore();
  drawEnemyArrow(); /* enemy-arrow-patch v2 */ // до дощу, щоб затемнювалась як решта
  drawRain();
}

/* ----- Червона стрілка до ворога (екранні координати) ----- */
function drawEnemyArrow(){
  if(!running || !enemy.active) return;
  const sx = enemy.x - camX;
  if(sx >= -10 && sx <= W + 10) return;    // ворога видно — стрілка не потрібна

  const dir = sx > W ? 1 : -1;
  const ax = dir > 0 ? W - 38 : 38;
  const ay = Math.max(95, Math.min(H - 150, enemy.y - 45));
  const camY = (typeof window.uifixCamY === 'function') ? window.uifixCamY() : 0;

  ctx.save();
  ctx.translate(0, -camY);                 // компенсуємо вертикальний зсув камери
  ctx.fillStyle = '#e53935';
  ctx.strokeStyle = '#181a20';             // такий самий контур, як в інших стрілок
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(ax + dir * 14, ay);
  ctx.lineTo(ax - dir * 6, ay - 10);
  ctx.lineTo(ax - dir * 6, ay + 10);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/* ----- Rain effect (screen space) ----- */
function makeRainDrops(){
  rainDrops.length = 0;
  const count = Math.round(W / 4); // Більше крапель (було W/6)
  for(let i = 0; i < count; i++){
    rainDrops.push({
      x: Math.random() * (W + 120) - 60,
      y: Math.random() * H,
      len: 12 + Math.random() * 18, // Довші краплі
      spd: 700 + Math.random() * 500 // Швидші
    });
  }
}
function updateRain(dt){
  const TRANSITION_DUR = 3.0; // 3 секунди на появу/зникнення
  
  // Оновлення переходу появи (працює і при старті, і коли активний)
  if(rainTransitionDir === 1){
    rainTransition = Math.min(1, rainTransition + dt / TRANSITION_DUR);
    if(rainTransition >= 1) rainTransitionDir = 0;
  }
  
  if(!rainActive){
    if(shiftT >= rainNextAt){
      // Початок переходу появи
      rainActive = true;
      rainEndAt = shiftT + 15 + Math.random() * 25;
      makeRainDrops();
      rainTransition = 0;
      rainTransitionDir = 1; // fade in
      // Під час дощу скутер їде на 10% повільніше
      if(typeof P.vx === 'number') P.vx *= RAIN_SPEED_FACTOR;
      playMp3(Math.random() < 0.5 ? rainMp3A : rainMp3B);
    }
    return;
  }
  
  // Rain active - перевірка кінця
  if(shiftT >= rainEndAt && rainTransitionDir !== -1){
    rainTransitionDir = -1; // fade out
  }
  
  // Оновлення переходу зникнення
  if(rainTransitionDir === -1){
    rainTransition = Math.max(0, rainTransition - dt / TRANSITION_DUR);
    if(rainTransition <= 0){
      rainActive = false;
      rainNextAt = shiftT + 35 + Math.random() * 70;
      rainDrops = [];
      rainTransitionDir = 0;
      return;
    }
  }
  
  for(const d of rainDrops){
    d.y += d.spd * dt;
    d.x -= d.spd * 0.16 * dt;
    if(d.y > H + 20){
      d.y = -20 - Math.random() * 40;
      d.x = Math.random() * (W + 120);
    }
    if(d.x < -40) d.x += W + 80;
  }
}
function drawRain(){
  if(season === 'winter'){
    ctx.save();
    const storm = rainActive || rainTransition > 0 ? rainTransition : 0;
    if(storm > 0){
      ctx.fillStyle = `rgba(190,205,225,${0.25 * storm})`;
      ctx.fillRect(0, 0, W, H);
      drawSnow(Math.round(W / 3), 260, 170, 0.9 * storm);
    }
    drawSnow(Math.round(W / 14), 55, 15, 0.85);
    ctx.restore();
    return;
  }
  if(!rainActive && rainTransition <= 0) return;
  ctx.save();
  // Плавне затемнення/розсвічування
  const darkAlpha = 0.45 * rainTransition;
  ctx.fillStyle = `rgba(15,25,45,${darkAlpha})`;
  ctx.fillRect(0, 0, W, H);
  // Падаючі краплі з плавною прозорістю
  const dropAlpha = 0.85 * rainTransition;
  ctx.strokeStyle = `rgba(200,230,255,${dropAlpha})`;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  for(const d of rainDrops){
    ctx.moveTo(d.x, d.y);
    ctx.lineTo(d.x - d.len * 0.16, d.y + d.len);
  }
  ctx.stroke();
  ctx.restore();
}

function drawSky(){
  if(!skyGrad){
    skyGrad = ctx.createLinearGradient(0,0,0,H);
    skyGrad.addColorStop(0,seasonPal.sky[0]);
    skyGrad.addColorStop(0.72,seasonPal.sky[1]);
    skyGrad.addColorStop(1,seasonPal.sky[2]);
  }
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0,-H,W,3*H); // [SKY-FILL]
  ctx.fillStyle = seasonPal.sun;
  ctx.beginPath(); ctx.arc(W-110, 80, 38, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  const co = (camX*0.05)%400;
  for(let i=0;i<5;i++){
    const cx = ((i*260 - co) % (W+300)) - 150, cy = 55 + (i%3)*38;
    ctx.beginPath();
    ctx.ellipse(cx,cy,46,15,0,0,Math.PI*2); ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx+30,cy-8,30,13,0,0,Math.PI*2); ctx.fill();
  }
}

const bldSprites = new Map();
function buildingSprite(b, baseY, dpr){
  let s = bldSprites.get(b);
  if(s && s.season === season && s.H === H && s.baseY === baseY && s.dpr === dpr) return s;
  const h = H - (baseY - b.h);
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(b.w * dpr); cv.height = Math.ceil(h * dpr);
  const g = cv.getContext('2d');
  g.scale(dpr, dpr);
  g.fillStyle = seasonPal.bld[b.c] || b.c;
  g.fillRect(0, 0, b.w, h);
  if(season === 'winter'){ g.fillStyle = '#f7fbff'; g.fillRect(0, 0, b.w, 5); }
  if(b.win){
    g.fillStyle = 'rgba(255,240,180,0.35)';
    for(let wy = 18; wy < h - 18; wy += 26)
      for(let wx = 10; wx < b.w - 12; wx += 22) g.fillRect(wx, wy, 10, 13);
  }
  s = { cv, season, H, baseY, dpr };
  bldSprites.set(b, s);
  return s;
}
function drawParallax(layer, factor, baseY){
  const off = (camX*factor) % 2200;
  const dpr = cvs.width / W;
  for(const b of layer){
    for(const rep of PARALLAX_REPS){
      const x = b.x - off + rep;
      if(x + b.w < -50 || x > W+50) continue;
      const cv = buildingSprite(b, baseY, dpr).cv;
      ctx.drawImage(cv, x, baseY - b.h, cv.width / dpr, cv.height / dpr);
    }
  }
}

function drawTree(x, k){
  ctx.save(); ctx.translate(x, GROUND_Y); ctx.scale(k, k);
  ctx.fillStyle='#6b4a32'; ctx.fillRect(-4, -46, 8, 46);
  ctx.fillStyle=seasonPal.leaf;
  for(const [cx, cy, r] of [[0,-62,26], [-18,-50,18], [18,-50,18]]){
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI*2); ctx.fill();
  }
  ctx.restore();
}

function drawStreetProps(lamps){
  for(const g of grounds){
    // [OPT] Обчислюємо видимий діапазон і не ітеруємо зайве
    const visStart = Math.max(g.x + 80, camX - 100);
    const visEnd   = Math.min(g.x + g.w - 40, camX + W + 100);
    if(visStart >= visEnd) continue;
    const tx = g.x + 830;
    if(!lamps && tx < g.x + g.w - 40 && tx > camX - 100 && tx < camX + W + 100) drawTree(tx, 1.35);
    const firstIdx = Math.ceil((visStart - (g.x + 80)) / 300);
    for(let idx = firstIdx, x = g.x + 80 + firstIdx*300; x < visEnd; idx++, x += 300){
      if((idx % 2 === 0) !== !!lamps) continue;
      if(idx % 2 === 0){
        ctx.fillStyle='#3a3f47'; ctx.fillRect(x-3, GROUND_Y-110, 6, 110);
        ctx.fillRect(x-3, GROUND_Y-110, 34, 6);
        snowCap(x-3, GROUND_Y-113, 34, 4);
        ctx.fillStyle='#ffe9a0'; ctx.beginPath(); ctx.ellipse(x+28, GROUND_Y-100, 9, 6, 0,0,7); ctx.fill();
      } else {
        drawTree(x, [1, 1.35, 1.8, 2.3][((idx >> 1) + (Math.abs(g.x) / 50 | 0)) % 4]);
      }
    }
  }
}

/* ----- Ground shadows ----- */
const SHADOW_FADE = 0.2;   // seconds for a full fade in or out
function drawGroundShadow(c, rx){
  // same +-20 px foot tolerance as the collision code
  const over = s => c.x + 20 >= s.x && c.x - 20 <= s.x + s.w;
  // hidden on (or above) a platform / mover, over a gap or below the road
  const hidden = plats.some(s => over(s) && c.y <= s.y + 6) || (over(mover) && c.y <= mover.y + 6)
    || c.y > GROUND_Y + 1 || !grounds.some(over);
  const target = hidden ? 0 : 1;
  // timed by shiftT, so the fade freezes on pause; a new shift starts without one
  const dt = shiftT - c.shadowT;
  c.shadowT = shiftT;
  if(dt >= 0 && dt < 0.25){
    const step = dt / SHADOW_FADE;
    c.shadowA += Math.max(-step, Math.min(step, target - c.shadowA));
  } else {
    c.shadowA = target;
  }
  if(c.shadowA <= 0) return;
  const k = Math.max(0.45, Math.min(1, 1 - (GROUND_Y - c.y) / 300)); // smaller and lighter in a jump
  ctx.fillStyle = `rgba(0,0,0,${0.175 * k * c.shadowA})`;
  ctx.beginPath();
  ctx.ellipse(c.x, GROUND_Y + 7 * k, rx * k, 7 * k, 0, 0, Math.PI * 2);
  ctx.fill();
}
function drawGroundShadows(){
  ctx.save();
  // clip shadows to road segments so nothing is painted over pits
  ctx.beginPath();
  for(const g of grounds) ctx.rect(g.x, GROUND_Y, g.w, 20);
  ctx.clip();
  drawGroundShadow(P, 44);
  if(enemy.active) drawGroundShadow(enemy, 38);
  ctx.restore();
}

function drawWorld(){
  for(const g of grounds){
    if(g.x + g.w < camX - 80 || g.x > camX + W + 80) continue;
    ctx.fillStyle=seasonPal.road; ctx.fillRect(g.x, GROUND_Y, g.w, H-GROUND_Y);
    ctx.fillStyle=seasonPal.roadTop; ctx.fillRect(g.x, GROUND_Y, g.w, 10);
    ctx.fillStyle=seasonPal.mark;
    const markStart = Math.max(g.x+20, Math.floor((camX- g.x)/70)*70 + g.x + 20);
    for(let x=markStart; x<Math.min(g.x+g.w-30, camX+W+80); x+=70) ctx.fillRect(x, GROUND_Y+36, 36, 6);
    // [OPT] Прибрано дорогий strokeRect на всю висоту екрана
  }
  customers.forEach(drawCustomer);
  drawStreetProps(true);
  PLATS_MOVER.length = 0; for(let i=0;i<plats.length;i++) PLATS_MOVER[i]=plats[i]; PLATS_MOVER[plats.length]=mover; for(const s of PLATS_MOVER){
    ctx.fillStyle='#8a6a4f'; ctx.fillRect(s.x, s.y, s.w, 14);
    ctx.fillStyle='#a8825f'; ctx.fillRect(s.x, s.y, s.w, 5);
    ctx.strokeStyle='#4c3826'; ctx.lineWidth=2.5; ctx.strokeRect(s.x, s.y, s.w, 14);
    snowCap(s.x - 2, s.y - 3, s.w + 4, 5);
    if(s===mover){ /* mover-detail */
      ctx.fillStyle='#4c3826';
      ctx.fillRect(s.x+8, s.y+5, 4, 9); ctx.fillRect(s.x+s.w-12, s.y+5, 4, 9);
      ctx.fillRect(s.x+18, s.y+9, s.w-36, 1);
      ctx.fillStyle='#c9a47e';
      ctx.fillRect(s.x+9, s.y+8, 2, 2); ctx.fillRect(s.x+s.w-11, s.y+8, 2, 2);
    }
  }
  /* [PATCH-BOOST] пласка панель у рівень з бордюром; шеврони за напрямком бусту (P.facing) */
  for(const p of pads){
    if(p.x + p.w < camX - 80 || p.x > camX + W + 80) continue;
    const top = GROUND_Y - 5, h = 10, n = 4, gap = p.w / n;
    const d = P.facing < 0 ? -1 : 1;
    const lit = Math.floor(shiftT * 6) % n;   // м'яка "хвиля" по шевронах
    ctx.save();
    ctx.fillStyle = '#383c43'; ctx.fillRect(p.x, top, p.w, h);
    ctx.strokeStyle = '#c9ccd1'; ctx.lineWidth = 1; ctx.strokeRect(p.x + .5, top + .5, p.w - 1, h - 1);
    ctx.lineWidth = 3; ctx.lineJoin = 'miter'; ctx.lineCap = 'butt';
    for(let i = 0; i < n; i++){
      const x = p.x + gap * (i + .5), k = d > 0 ? i : n - 1 - i;
      ctx.strokeStyle = k === lit ? '#fcff57' : '#d4d27b';
      ctx.beginPath();
      ctx.moveTo(x - d*3, top + 2); ctx.lineTo(x + d*3, top + h/2); ctx.lineTo(x - d*3, top + h - 2);
      ctx.stroke();
    }
    ctx.restore();
  }
  shopsRT.forEach(drawShop);
  if(Math.abs(P.vx) > 300){
    ctx.strokeStyle='rgba(255,255,255,0.5)'; ctx.lineWidth=2;
    for(let i=0;i<4;i++){
      const ly = P.y - 15 - i*16, lx = P.x - P.facing*(55+((shiftT*600+i*37)%45));
      ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx - P.facing*30, ly); ctx.stroke();
    }
  }
}

/* ----- Pickup / drop-off highlight frames ----- */
const ZONE_GREEN = '124,252,144', ZONE_RED = '255,107,107', ZONE_YELLOW = '255,193,7';
// bw x bh is the building; equal padding left, right and top, gentle pulse with shiftT
function drawZoneFrame(cx, base, bw, bh, pad, rgb){
  const p = 0.5 + 0.5 * Math.sin(shiftT * 4);
  const g = pad + 2 * p;
  const x = cx - bw / 2 - g, y = base - bh - g, w = bw + g * 2;
  const h = bh + g + 30;   // open bottom: the lower edge lies below the clip
  ctx.save();
  ctx.beginPath();
  ctx.rect(x - 20, y - 20, w + 40, base - y + 20);   // nothing is painted below the base
  ctx.clip();
  ctx.fillStyle = `rgba(${rgb},${0.42 + 0.16 * p})`;   // averages 0.5
  roundRect(x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = `rgba(${rgb},${0.12 + 0.08 * p})`;  // outer glow
  ctx.lineWidth = 7 + 3 * p;
  roundRect(x, y, w, h, 12); ctx.stroke();
  ctx.strokeStyle = `rgba(${rgb},${0.7 + 0.2 * p})`;
  ctx.lineWidth = 2.5 + p;
  roundRect(x, y, w, h, 12); ctx.stroke();
  ctx.restore();
}
// dark pill centred right above a frame of height h
function drawZoneLabel(text, cx, base, h, rgb){
  ctx.save();
  ctx.font = 'bold 11px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const w = ctx.measureText(text).width + 18, top = base - h - 24;
  ctx.fillStyle = 'rgba(20,24,34,0.85)';
  roundRect(cx - w / 2, top, w, 18, 9); ctx.fill();
  ctx.strokeStyle = `rgb(${rgb})`; ctx.lineWidth = 1.5;
  roundRect(cx - w / 2, top, w, 18, 9); ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.fillText(text, cx, top + 9.5);
  ctx.restore();
}

function drawShop(s){
  if(s.x + 90 < camX - 60 || s.x - 90 > camX + W + 60) return;
  const y = GROUND_Y;
  const glow = orders.length < CAPACITY ? 1 : 0.25; // [FULL-HALF-YELLOW] dimmed while the bag is full
  if (s.pending.length > 0) {
    ctx.save(); ctx.globalAlpha *= glow;
    drawZoneFrame(s.x, y, 146, 156, 10, ZONE_YELLOW);
    ctx.restore();
  }
  ctx.fillStyle='#c0563b'; ctx.fillRect(s.x-70, y-150, 140, 150);
  ctx.strokeStyle='#7c3320'; ctx.lineWidth=3; ctx.strokeRect(s.x-70, y-150, 140, 150);
  ctx.fillStyle='#f5e9d5'; ctx.fillRect(s.x-50, y-95, 44, 60); ctx.fillRect(s.x+8, y-95, 44, 60);
  ctx.fillStyle='#5a3324'; ctx.fillRect(s.x-18, y-70, 36, 70);
  for(let i=0;i<7;i++){ ctx.fillStyle = i%2 ? '#f2f2f2' : '#d84b2f';
    ctx.fillRect(s.x-70+i*20, y-150, 20, 22); }
  snowCap(s.x-73, y-156, 146, 7);
  if (s.pending.length > 0) {
    ctx.save(); ctx.globalAlpha *= glow;
    drawZoneLabel('PICKUP', s.x, y, 168, ZONE_YELLOW);
    ctx.restore();
  }
}

const DROP_W = 100, DROP_H = 111;

function drawDropBuilding(x, y){
  const box = (bx, by, w, h, fill) => {
    ctx.fillStyle = fill; ctx.fillRect(bx, by, w, h);
    ctx.strokeRect(bx, by, w, h);
  };
  ctx.strokeStyle = '#2c4258'; ctx.lineWidth = 3;
  box(x - DROP_W/2, y - DROP_H, DROP_W, DROP_H, '#4a6b8a');          // body
  box(x - DROP_W/2 - 6, y - DROP_H - 9, DROP_W + 12, 9, '#5d7f9e'); // cornice
  box(x - DROP_W/2 + 3, y - DROP_H - 15, DROP_W - 6, 6, '#4a6b8a');   // parapet
  ctx.fillStyle = '#2c4258';
  ctx.fillRect(x - 20, y - 68, 40, 68);                              // door
  box(x - 25, y - 76, 50, 6, '#5d7f9e');                            // door lintel
  ctx.fillStyle = '#97a8a6';
  ctx.fillRect(x + 11, y - 35, 4, 4);                                // handle
  snowCap(x - DROP_W/2 + 1, y - DROP_H - 20, DROP_W - 2, 6);
}

function drawCustomer(c){
  if(c.x + DROP_W < camX - 60 || c.x - DROP_W > camX + W + 60) return;
  // [OPT] Кешований Map замість filter щокадру
  const mine = (customerOrdersMap.get(c) || []).length;
  // [ENEMYRACE] Замовлення ворога у цього клієнта — червона рамка (у гравця — зелена)
  let theirs = 0;
  for(let i = 0; i < enemyOrders.length; i++) if(enemyOrders[i].target === c) theirs++;

  // when both wait at one door, the enemy frame goes around the player's
  const both = mine && theirs;
  const count = n => n > 1 ? ` x${n}` : '';
  // frames go behind the building
  if(theirs) drawZoneFrame(c.x, c.y, 112, 131, both ? 22 : 10, ZONE_RED);   // equal padding on all four sides
  if(mine) drawZoneFrame(c.x, c.y, 112, 131, 10, ZONE_GREEN);
  drawDropBuilding(c.x, c.y);
  if(theirs) drawZoneLabel('VLADIMIR DROP-OFF' + count(theirs), c.x, c.y, both ? 165 : 143, ZONE_RED);
  if(mine) drawZoneLabel('DROP-OFF' + count(mine), c.x, c.y, 143, ZONE_GREEN);
}

function drawParticles(){
  for(const p of particles){
    const a = p.life / p.maxLife;
    if(a <= 0) continue;
    ctx.globalAlpha = a;
    ctx.fillStyle = season === 'winter' && (p.color === '#c9b18a' || p.color === '#bfa87f') ? '#ffffff' : p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawPopups(){
  ctx.textAlign='center'; ctx.font='bold 17px Arial';
  for(const t of popups){
    ctx.globalAlpha = Math.min(1, t.t);
    ctx.fillStyle='#000'; ctx.fillText(t.txt, t.x+1, t.y+1);
    ctx.fillStyle=t.c; ctx.fillText(t.txt, t.x, t.y);
  }
  ctx.globalAlpha=1;
}

function roundRect(x,y,w,h,r){
  ctx.beginPath();
  ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r);
  ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath();
}

/* ----- Santa hats (winter only) ----- */
// head position in atlas-frame pixels: brim center x/y, brim width, angle
const HAT_POS = {   // enemy hat angle flipped
  ride:  [107, 17, 46, -0.27],   // pushed back on the helmet dome
  idle:  [62, 8, 30, -0.12],
  move:  [71, 8, 30, -0.24],      // head leans forward
  wave0: [66, 8, 30, -0.15],
  wave1: [66, 8, 30, -0.15]
};
// called from drawFrame, so the hat follows facing, tilt, bob, squash and alpha
function drawSantaHat(name, f, who){ // [MP-PUSH]
  const h = HAT_POS[name];
  if(season !== 'winter' || !h) return;
  const w = h[2];
  // hat tail sway: lifts with speed, flutters at the same rate as the riding bob
  const c = who || (name === 'ride' ? P : enemy);
  const v = Math.min(1, Math.abs(c.vx) / MAX_SPD);
  const lift = v * (-0.28 + 0.06 * Math.sin(c.animT * 14));
  ctx.save();
  ctx.translate((h[0] - f.ax) * f.s, (h[1] - f.ay) * f.s);
  ctx.scale(f.s * w, f.s * w);   // 1 unit = brim width
  ctx.rotate(h[3]);
  ctx.lineWidth = 0.06;
  ctx.strokeStyle = '#5c1010';
  ctx.fillStyle = '#d32f2f';
  ctx.beginPath();
  ctx.moveTo(0.5, 0);
  ctx.quadraticCurveTo(0.2, -0.85, -0.3, -0.7);
  ctx.quadraticCurveTo(-0.7, -0.6 + lift * 0.3, -0.82, -0.15 + lift);
  ctx.lineTo(-0.62, -0.12 + lift * 0.8);
  ctx.quadraticCurveTo(-0.55, -0.35, -0.5, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#9fb3c4';
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-0.73, -0.08 + lift, 0.16, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  roundRect(-0.58, -0.1, 1.16, 0.26, 0.12);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/* ----- Sprite Sheet Rider Renderer ----- */
function drawRider(){
  const spd = Math.abs(P.vx);
  let tilt = 0, bob = 0, sx = 1, sy = 1;
  if(!P.onGround){
    tilt = P.vy < 0 ? Math.max(-0.22, P.vy / 2600)    // rising: unchanged
                    : Math.min(0.06, P.vy / 9000);    // falling: subtle, about 3.4 deg max
  } else if(P.landT > 0){
    const k = P.landT / 0.24;
    sx = 1 + 0.05 * k; sy = 1 - 0.1 * k;
  } else if(spd > 15){
    bob = Math.abs(Math.sin(P.animT * 14)) * 1.5;
    if(spd > 210) tilt = 0.03;
  } else {
    bob = (Math.sin((P.revT || shiftT) * (P.revving ? 40 : 16)) + 1) * (P.revving ? 1.1 : 0.4);
  }
  ctx.save();
  if(P.lockT > 0) ctx.globalAlpha = Math.floor(shiftT * 8) % 2 ? 0.45 : 0.85;
  ctx.translate(P.x, P.y);
  ctx.scale(P.facing, 1);
  // [CHAR-PICK]
  const vlad = !!(globalThis.MP && globalThis.MP.active && globalThis.MP.char === 'vlad');
  const frame = !vlad ? 'ride' : (!P.onGround || spd > 15) ? 'move' : 'idle';
  drawFrame(frame, tilt, bob, sx, sy, P);
  ctx.restore();
}

/* ----- Enemy renderer (vladimir_x_sprite.png) ----- */

/* ----- Enemy renderer (vladimir_x_sprite.png) ----- */

/* ----- Enemy renderer (vladimir_x_sprite.png) ----- */

function drawStunStars(){
  if(!enemy.active || !(enemy.stunT > 0)) return;
  const spin = shiftT * 6;
  ctx.save();
  ctx.fillStyle = '#ffd54f';
  ctx.strokeStyle = '#8a6100';
  ctx.lineWidth = 1;
  for(let i = 0; i < 3; i++){
    const a = spin + i * Math.PI * 2 / 3;
    const x = enemy.x + Math.cos(a) * 28;
    const y = enemy.y - 104 + Math.sin(a) * 7;
    ctx.beginPath();
    for(let k = 0; k < 10; k++){
      const r = k % 2 ? 3 : 7;
      const t = spin * 1.5 + k * Math.PI / 5;
      ctx.lineTo(x + Math.cos(t) * r, y + Math.sin(t) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawEnemy() {
  if (!enemy.active) return;
  let name = 'idle', tilt = 0, bob = 0;
  if(enemy.attackT > 0){
    name = Math.floor(enemy.animT * 8) % 2 ? 'wave1' : 'wave0';
  } else if(!enemy.onGround){
    name = 'move';
    tilt = Math.max(-0.22, Math.min(0.18, enemy.vy / 2600));
  } else if(Math.abs(enemy.vx) > 25){
    name = 'move';
    bob = Math.abs(Math.sin(enemy.animT * 14)) * 1.5;
  } else {
    bob = (Math.sin(enemy.animT * 4) + 1) * 0.5;
  }
  ctx.save();
  ctx.translate(enemy.x, enemy.y);
  ctx.scale(enemy.facing, 1);
  drawFrame(name, tilt, bob, 1, 1);
  ctx.restore();
}


/* ----- Directional indicators for all active objectives ----- */
function drawPlayerSlots(){
  const slotW = 18;
  const gap = 4;
  const totalW = CAPACITY * slotW + (CAPACITY - 1) * gap;
  const startX = P.x - totalW / 2;
  const startY = P.y - 135;

  ctx.save();
  for (let i = 0; i < CAPACITY; i++) {
    const isFull = i < orders.length;
    ctx.fillStyle = isFull ? 'rgba(124,252,144,0.85)' : 'rgba(20,22,30,0.6)';
    ctx.strokeStyle = isFull ? '#7CFC90' : 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 1.5;
    
    ctx.beginPath();
    roundRect(startX + i * (slotW + gap), startY, slotW, slotW, 4);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawIndicator(){
  objectivePool.length = 0;

  orders.forEach((order, index) => {
    if(order.target){
      // Приховуємо індикатор, якщо ми вже знаходимося біля клієнта (в радіусі 150)
      if (Math.abs(order.target.x - P.x) < 150) return;

      objectivePool.push({
        x: order.target.x,
        y: order.target.y,
        label: `DROP`,
        color: '#7CFC90',
        type: 'drop'
      });
    }
  });

  if(orders.length < CAPACITY){
    shopsRT.forEach((shop, index) => {
      if(shop.pending.length){
        objectivePool.push({
          x: shop.x,
          y: GROUND_Y,
          label: shop.pending.length > 1 ? `PICKUP x${shop.pending.length}` : 'PICKUP',
          color: '#FFC107',
          type: 'pickup',
          shopIndex: index
        });
      }
    });
  }

  if(!objectivePool.length) return;

  const groups = { left: [], right: [], near: [] };
  for(const objective of objectivePool){
    const dx = objective.x - P.x;
    const group = Math.abs(dx) <= 90 ? groups.near : (dx < 0 ? groups.left : groups.right);
    group.push(objective);
  }

  const drawArrow = (objective, stackIndex, groupName) => {
    const dx = objective.x - P.x;
    const dir = dx === 0 ? 1 : Math.sign(dx);
    const bob = Math.sin(shiftT * 5 + stackIndex * 0.7) * 3;
    ctx.save();
    ctx.fillStyle = objective.color;
    ctx.strokeStyle = '#181a20';
    ctx.lineWidth = 2;

    if(groupName === 'near'){
      const ax = objective.x;
      const ay = objective.y - 135 - stackIndex * 27 + bob;
      ctx.beginPath();
      ctx.moveTo(ax, ay + 12);
      ctx.lineTo(ax - 10, ay - 4);
      ctx.lineTo(ax + 10, ay - 4);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 3;
      ctx.font = 'bold 11px Arial';
      ctx.textAlign = 'center';
      ctx.strokeText(objective.label, ax, ay - 15);
      ctx.fillText(objective.label, ax, ay - 15);
    } else {
      const ax = P.x + dir * 72;
      const ay = P.y - 115 - stackIndex * 29 + bob;
      ctx.beginPath();
      ctx.moveTo(ax + dir * 14, ay);
      ctx.lineTo(ax - dir * 6, ay - 10);
      ctx.lineTo(ax - dir * 6, ay + 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 3;
      ctx.font = 'bold 11px Arial';
      ctx.textAlign = 'center';
      ctx.strokeText(objective.label, ax, ay - 15);
      ctx.fillText(objective.label, ax, ay - 15);
    }
    ctx.restore();
  };

  for(const side of ['left', 'right', 'near']){
    groups[side].forEach((objective, index) => drawArrow(objective, index, side));
  }
}


/* ----- [ENEMYRACE] Слоти замовлень над головою ворога (червоні) ----- */
function drawEnemySlots(){
  if(!enemy.active) return;
  const slotW = 18, gap = 4;
  const totalW = ENEMY_CAPACITY * slotW + (ENEMY_CAPACITY - 1) * gap;
  const startX = enemy.x - totalW / 2;
  const startY = enemy.y - 135;
  ctx.save();
  for(let i = 0; i < ENEMY_CAPACITY; i++){
    const isFull = i < enemyOrders.length;
    ctx.fillStyle = isFull ? 'rgba(255,107,107,0.85)' : 'rgba(20,22,30,0.6)';
    ctx.strokeStyle = isFull ? '#ff6b6b' : 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    roundRect(startX + i * (slotW + gap), startY, slotW, slotW, 4);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

share({
  get skyGrad(){ return skyGrad; }, set skyGrad(v){ skyGrad = v; },
  get season(){ return season; }, set season(v){ season = v; },
  get seasonPal(){ return seasonPal; }, set seasonPal(v){ seasonPal = v; },
  get setSeason(){ return setSeason; }, set setSeason(v){ setSeason = v; },
  get render(){ return render; }, set render(v){ render = v; },
  get updateRain(){ return updateRain; }, set updateRain(v){ updateRain = v; },
  get drawRain(){ return drawRain; }, set drawRain(v){ drawRain = v; },
  get drawSantaHat(){ return drawSantaHat; }, set drawSantaHat(v){ drawSantaHat = v; },
  get buildingSprite(){ return buildingSprite; }, set buildingSprite(v){ buildingSprite = v; },
});
