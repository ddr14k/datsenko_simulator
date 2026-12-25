import { share } from '../engine/bridge.js';
/* state.js — Globo Rush modular optimized build */
"use strict";
/* ---------- [5] Game state & PLN payouts ---------- */
const STEP = 1/60, GRAV = 1500, JUMP_V = 650, MAX_SPD = 340,
      BOOST_MULT = 2.3, BOOST_TIME = 1.5,
      ACCEL = 900, BRAKE = 1500, FRICTION = 650, AIR_ACCEL = 520,
      COYOTE = 0.15, JUMP_BUFFER = 0.20, CAPACITY = 3, PATIENCE = 90,
      GOAL_DELIVERIES = 10,
      BASE_PAY_PLN = 7.5, MAX_TIP_PLN = 6.0, FALL_PENALTY_PLN = 2.5;

const P = { x: 150, y: GROUND_Y, vx: 0, vy: 0, facing: 1, onGround: true, standOn: null, animT: 0, coyote: 0, jumpBuf: 0, landT: 0, prevY: GROUND_Y, accelerating: false, boostT: 0 };
let shopsRT = shops.map(s => ({...s, pending:[]})); // Ініціалізація магазинів для рендеру на старті
let orders = [], particles = [], popups = [];
let earningsPLN = 0, delivered = 0, shiftT = 0, camX = 0, running=false, paused=false;
let orderTimer = 8, exhaustTimer = 0, cp = { x: 150, y: GROUND_Y };
let lastScooterSnd = 0;

// [RAIN] Стан дощу: активний, коли почнеться наступний, скільки триватиме
let rainActive = false, rainNextAt = 0, rainEndAt = 0, rainDrops = [];
let rainTransition = 0, rainTransitionDir = 0; // 0=none, 1=fade in, -1=fade out

// [ENEMY] Супротивник — появляється з правої сторони, переслідує гравця,
// атакує його і краде замовлення з ресторанів. Не зникає.
const ENEMY_SPD = 320, ENEMY_ATTACK_SPD = 420, ENEMY_PATROL_SPD = 220;
const enemy = {
  active: false, x: 0, y: 0, vx: 0, vy: 0, facing: 1, onGround: true, animT: 0,
  nextSpawnAt: 25, // перша поява через 25 с
  pushCooldown: 0, attackT: 0, targetShop: null,
  attackCooldown: 0, stealTimer: 0,
  state: 'spawning', // 'spawning' | 'chase' | 'attack' | 'steal' | 'patrol'
  lastAttackTime: 0,
  lastStealTime: 0
};

// [ENEMYRACE] Ворог змагається з гравцем: теж забирає та доставляє замовлення.
// Перемагає той, хто першим доставить GOAL_DELIVERIES. Перешкоджання збережено.
// Параметри балансу — можна сміливо міняти:
const ENEMY_CAPACITY = CAPACITY;   // скільки замовлень ворог несе одночасно (як гравець)
const ENEMY_RACE_SPD = 300;        // базова швидкість ворога по рівній землі (гравець: 340, у русі до ~540)
const ENEMY_RUBBER = 0.05;         // «гумка»: ±5% швидкості за кожне замовлення відставання/переваги
const ENEMY_RUBBER_MAX = 0.15;     // ...але не більше ±15%
const ENEMY_SABOTAGE_CD = 4;       // пауза між диверсіями (знищення замовлення в ресторані), с
const ENEMY_AGGRO_RANGE = 320;     // з якої відстані ворог кидається на гравця, що везе замовлення
const ENEMY_AGGRO_TIME = 2.5;      // скільки секунд триває такий наскок
const ENEMY_AGGRO_COOLDOWN = 9;    // пауза між наскоками, с
const ORDER_RESPAWN_RACE = 6;      // інтервал появи нових замовлень, с (було 8) — тепер кур'єрів двоє
const ORDERS_OUTSTANDING_MAX = 6;  // макс. активних замовлень одночасно (було 5)
let enemyDelivered = 0;
const enemyOrders = [];

sfx.lose = () => {
  tone(392, .16, 'triangle', .14, -60);
  setTimeout(() => tone(330, .16, 'triangle', .14, -60), 170);
  setTimeout(() => tone(262, .34, 'triangle', .16, -120), 340);
};
sfx.enemyDeliver = () => {
  tone(520, .09, 'triangle', .07);
  setTimeout(() => tone(390, .12, 'triangle', .07), 90);
};

// [OPT] Кешовані лічильники/множини
let totalPendingCount = 0;
let targetedCustomers = new Set();
let customerOrdersMap = new Map();

function formatPLN(val){
  return `${val.toFixed(2)} zł`;
}

function formatTime(sec){
  const m = Math.floor(sec/60), s = Math.floor(sec%60).toString().padStart(2,'0');
  return `${m}:${s}`;
}

function recalcPendingCount(){
  let n = 0;
  for(const s of shopsRT) n += s.pending.length;
  totalPendingCount = n;
}

function recalcTargetedCustomers(){
  targetedCustomers.clear();
  for(const o of orders) if(o.target) targetedCustomers.add(o.target);
  for(const o of enemyOrders) if(o.target) targetedCustomers.add(o.target); // [ENEMYRACE] клієнти ворога теж зайняті
}

function recalcCustomerOrdersMap(){
  customerOrdersMap.clear();
  for(const o of orders){
    if(!o.target) continue;
    let arr = customerOrdersMap.get(o.target);
    if(!arr){ arr = []; customerOrdersMap.set(o.target, arr); }
    arr.push(o);
  }
}

function finishShift(winner){
  if(running && globalThis.MP) globalThis.MP.onFinish(winner); // [MP]
  if(!running) return; // [ENEMYRACE] гонку можна завершити лише раз; winner: undefined = гравець, 'enemy' = ворог
  running = false;
  paused = false;
  enemy.active = false;
  clearTouchButtons();

  document.getElementById('completionTime').textContent = formatTime(shiftT);
  document.getElementById('endSummary').textContent =
    `Successfully delivered ${delivered}/${GOAL_DELIVERIES} orders`;
  document.getElementById('finalEarnings').textContent = formatPLN(earningsPLN);
  // [OPT] Захист від ділення на 0
  document.getElementById('averageEarnings').textContent =
    formatPLN(earningsPLN / Math.max(1, delivered));

  document.getElementById('pauseScreen').style.display = 'none';
  applyRaceEndScreen(winner); // [ENEMYRACE]
  document.getElementById('endScreen').style.display = 'flex';

  if(winner === 'enemy') sfx.lose(); else sfx.finish(); // [ENEMYRACE]
  updateHUD();
}

function resetGame(keepInput){
  rebuildLevelHeights();
  if(!keepInput) clearTouchButtons();
  Object.assign(P, {
    x:150, y:GROUND_Y, vx:0, vy:0, facing:1, onGround:true, standOn:null,
    animT:0, coyote:0, jumpBuf:0, landT:0, prevY:GROUND_Y, accelerating:false, boostT:0, lockT:0
  });
  // shopsRT вже ініціалізовано при завантаженні сторінки
  orders = []; particles = []; popups = [];
  earningsPLN = 0; delivered = 0; shiftT = 0; camX = 0; orderTimer = 8; exhaustTimer = 0;
  cp = {x:150, y:GROUND_Y};
  for(const p of pads) p.wasInside = false;
  noOrdersSoundPlayed = false;
  noOrdersTimer = 0;
  rainActive = false; rainEndAt = 0;
  rainNextAt = 20 + Math.random() * 40; // перший дощ через 20–60 с гри
  rainDrops = [];
  rainTransition = 0; rainTransitionDir = 0;
  enemy.active = false; enemy.vx = 0; enemy.vy = 0; enemy.facing = 1; enemy.animT = 0;
  enemy.targetShop = null;
  enemy.pushCooldown = 0; enemy.attackT = 0; enemy.stealTimer = 0;
  enemy.nextSpawnAt = 0; // миттєва поява
  enemyResetRace(); // [ENEMYRACE] нова гонка: лічильник і вантаж ворога з нуля
  for(const sh of shopsRT) sh.pending.length = 0; // [ENEMYRACE] замовлення зі старої гри не переходять у нову
  recalcPendingCount();
  recalcTargetedCustomers();
  recalcCustomerOrdersMap();

  spawnOrder();
  spawnOrder(); // Два стартові замовлення для швидшого старту
  paused = false; running = true;
  document.getElementById('pauseScreen').style.display='none';
  document.getElementById('endScreen').style.display='none';
  updateHUD();
}

function spawnOrder(){
  if(totalPendingCount < 0) recalcPendingCount();
  const totalOutstanding = totalPendingCount + orders.length + enemyOrders.length; // [ENEMYRACE]
  if(totalOutstanding >= ORDERS_OUTSTANDING_MAX) return false; // [ENEMYRACE]

  slotPool.length = 0;
  for(const s of shopsRT) if(s.pending.length < 2) slotPool.push(s);
  if(!slotPool.length) return false;

  const s = slotPool[(Math.random()*slotPool.length)|0];
  s.pending.push({
    born: shiftT,
    color: ORDER_COLORS[(Math.random()*ORDER_COLORS.length)|0]
  });
  totalPendingCount++;
  return true;
}

function pickCustomerForShop(shopX){
  candidatePool.length = 0;
  for(const c of customers){
    const dist = Math.abs(c.x - shopX);
    if(!targetedCustomers.has(c) && dist >= 600 && dist <= 2700) candidatePool.push(c);
  }
  if(!candidatePool.length) return null;
  return candidatePool[(Math.random()*candidatePool.length)|0];
}


/* ---------- [ENEMYRACE] Екран завершення: перемога гравця або ворога ---------- */
function applyRaceEndScreen(winner){
  const enemyWon = (winner === 'enemy');
  const h1 = document.querySelector('#endScreen h1');
  const lbl = document.querySelector('#endScreen .result-card > div');
  const sum = document.getElementById('endSummary');
  if(h1) h1.textContent = enemyWon ? '💀 VLADIMIR WINS' : '🏆 YOU WIN!';
  if(lbl) lbl.textContent = enemyWon
    ? `VLADIMIR DELIVERED ${GOAL_DELIVERIES} ORDERS IN`
    : `YOU DELIVERED ${GOAL_DELIVERIES} ORDERS IN`;
  if(sum) sum.textContent = enemyWon
    ? `You: ${delivered}/${GOAL_DELIVERIES}  ·  Vladimir: ${GOAL_DELIVERIES}/${GOAL_DELIVERIES}`
    : `You: ${GOAL_DELIVERIES}/${GOAL_DELIVERIES}  ·  Vladimir: ${enemyDelivered}/${GOAL_DELIVERIES}`;
}

share({
  get STEP(){ return STEP; }, set STEP(v){ STEP = v; },
  get GRAV(){ return GRAV; }, set GRAV(v){ GRAV = v; },
  get JUMP_V(){ return JUMP_V; }, set JUMP_V(v){ JUMP_V = v; },
  get MAX_SPD(){ return MAX_SPD; }, set MAX_SPD(v){ MAX_SPD = v; },
  get BOOST_MULT(){ return BOOST_MULT; }, set BOOST_MULT(v){ BOOST_MULT = v; },
  get BOOST_TIME(){ return BOOST_TIME; }, set BOOST_TIME(v){ BOOST_TIME = v; },
  get ACCEL(){ return ACCEL; }, set ACCEL(v){ ACCEL = v; },
  get BRAKE(){ return BRAKE; }, set BRAKE(v){ BRAKE = v; },
  get FRICTION(){ return FRICTION; }, set FRICTION(v){ FRICTION = v; },
  get AIR_ACCEL(){ return AIR_ACCEL; }, set AIR_ACCEL(v){ AIR_ACCEL = v; },
  get COYOTE(){ return COYOTE; }, set COYOTE(v){ COYOTE = v; },
  get JUMP_BUFFER(){ return JUMP_BUFFER; }, set JUMP_BUFFER(v){ JUMP_BUFFER = v; },
  get CAPACITY(){ return CAPACITY; }, set CAPACITY(v){ CAPACITY = v; },
  get PATIENCE(){ return PATIENCE; }, set PATIENCE(v){ PATIENCE = v; },
  get GOAL_DELIVERIES(){ return GOAL_DELIVERIES; }, set GOAL_DELIVERIES(v){ GOAL_DELIVERIES = v; },
  get BASE_PAY_PLN(){ return BASE_PAY_PLN; }, set BASE_PAY_PLN(v){ BASE_PAY_PLN = v; },
  get MAX_TIP_PLN(){ return MAX_TIP_PLN; }, set MAX_TIP_PLN(v){ MAX_TIP_PLN = v; },
  get FALL_PENALTY_PLN(){ return FALL_PENALTY_PLN; }, set FALL_PENALTY_PLN(v){ FALL_PENALTY_PLN = v; },
  get P(){ return P; }, set P(v){ P = v; },
  get shopsRT(){ return shopsRT; }, set shopsRT(v){ shopsRT = v; },
  get orders(){ return orders; }, set orders(v){ orders = v; },
  get particles(){ return particles; }, set particles(v){ particles = v; },
  get popups(){ return popups; }, set popups(v){ popups = v; },
  get earningsPLN(){ return earningsPLN; }, set earningsPLN(v){ earningsPLN = v; },
  get delivered(){ return delivered; }, set delivered(v){ delivered = v; },
  get shiftT(){ return shiftT; }, set shiftT(v){ shiftT = v; },
  get camX(){ return camX; }, set camX(v){ camX = v; },
  get running(){ return running; }, set running(v){ running = v; },
  get paused(){ return paused; }, set paused(v){ paused = v; },
  get orderTimer(){ return orderTimer; }, set orderTimer(v){ orderTimer = v; },
  get exhaustTimer(){ return exhaustTimer; }, set exhaustTimer(v){ exhaustTimer = v; },
  get cp(){ return cp; }, set cp(v){ cp = v; },
  get lastScooterSnd(){ return lastScooterSnd; }, set lastScooterSnd(v){ lastScooterSnd = v; },
  get rainActive(){ return rainActive; }, set rainActive(v){ rainActive = v; },
  get rainNextAt(){ return rainNextAt; }, set rainNextAt(v){ rainNextAt = v; },
  get rainEndAt(){ return rainEndAt; }, set rainEndAt(v){ rainEndAt = v; },
  get rainDrops(){ return rainDrops; }, set rainDrops(v){ rainDrops = v; },
  get rainTransition(){ return rainTransition; }, set rainTransition(v){ rainTransition = v; },
  get rainTransitionDir(){ return rainTransitionDir; }, set rainTransitionDir(v){ rainTransitionDir = v; },
  get enemy(){ return enemy; }, set enemy(v){ enemy = v; },
  get ENEMY_CAPACITY(){ return ENEMY_CAPACITY; }, set ENEMY_CAPACITY(v){ ENEMY_CAPACITY = v; },
  get ENEMY_RACE_SPD(){ return ENEMY_RACE_SPD; }, set ENEMY_RACE_SPD(v){ ENEMY_RACE_SPD = v; },
  get ENEMY_RUBBER(){ return ENEMY_RUBBER; }, set ENEMY_RUBBER(v){ ENEMY_RUBBER = v; },
  get ENEMY_RUBBER_MAX(){ return ENEMY_RUBBER_MAX; }, set ENEMY_RUBBER_MAX(v){ ENEMY_RUBBER_MAX = v; },
  get ENEMY_SABOTAGE_CD(){ return ENEMY_SABOTAGE_CD; }, set ENEMY_SABOTAGE_CD(v){ ENEMY_SABOTAGE_CD = v; },
  get ENEMY_AGGRO_RANGE(){ return ENEMY_AGGRO_RANGE; }, set ENEMY_AGGRO_RANGE(v){ ENEMY_AGGRO_RANGE = v; },
  get ENEMY_AGGRO_TIME(){ return ENEMY_AGGRO_TIME; }, set ENEMY_AGGRO_TIME(v){ ENEMY_AGGRO_TIME = v; },
  get ENEMY_AGGRO_COOLDOWN(){ return ENEMY_AGGRO_COOLDOWN; }, set ENEMY_AGGRO_COOLDOWN(v){ ENEMY_AGGRO_COOLDOWN = v; },
  get ORDER_RESPAWN_RACE(){ return ORDER_RESPAWN_RACE; }, set ORDER_RESPAWN_RACE(v){ ORDER_RESPAWN_RACE = v; },
  get enemyDelivered(){ return enemyDelivered; }, set enemyDelivered(v){ enemyDelivered = v; },
  get enemyOrders(){ return enemyOrders; }, set enemyOrders(v){ enemyOrders = v; },
  get totalPendingCount(){ return totalPendingCount; }, set totalPendingCount(v){ totalPendingCount = v; },
  get targetedCustomers(){ return targetedCustomers; }, set targetedCustomers(v){ targetedCustomers = v; },
  get customerOrdersMap(){ return customerOrdersMap; }, set customerOrdersMap(v){ customerOrdersMap = v; },
  get formatPLN(){ return formatPLN; }, set formatPLN(v){ formatPLN = v; },
  get formatTime(){ return formatTime; }, set formatTime(v){ formatTime = v; },
  get recalcTargetedCustomers(){ return recalcTargetedCustomers; }, set recalcTargetedCustomers(v){ recalcTargetedCustomers = v; },
  get recalcCustomerOrdersMap(){ return recalcCustomerOrdersMap; }, set recalcCustomerOrdersMap(v){ recalcCustomerOrdersMap = v; },
  get finishShift(){ return finishShift; }, set finishShift(v){ finishShift = v; },
  get resetGame(){ return resetGame; }, set resetGame(v){ resetGame = v; },
  get spawnOrder(){ return spawnOrder; }, set spawnOrder(v){ spawnOrder = v; },
  get pickCustomerForShop(){ return pickCustomerForShop; }, set pickCustomerForShop(v){ pickCustomerForShop = v; },
});
