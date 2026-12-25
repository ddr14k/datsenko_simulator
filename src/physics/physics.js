import { share } from '../engine/bridge.js';
/* physics.js — Globo Rush modular optimized build */
"use strict";
/* ---------- [6] Physics & gameplay update ---------- */
function update(dt){
  shiftT += dt;
  updateRain(dt);

  const locked = P.lockT > 0;
  if(locked) P.lockT = Math.max(0, P.lockT - dt);
  const dir = locked ? 0 : (right()?1:0) - (left()?1:0);
  P.accelerating = (dir !== 0);
  if(dir !== 0){
    P.facing = dir;
    P.vx += dir * (P.onGround ? ACCEL : AIR_ACCEL) * dt;
    if(Math.sign(P.vx) !== dir && P.onGround) P.vx += dir*BRAKE*dt;
  } else if(P.onGround){
    const f = FRICTION*dt;
    P.vx = Math.abs(P.vx) <= f ? 0 : P.vx - Math.sign(P.vx)*f;
  }
  const maxSpd = MAX_SPD * (rainActive ? RAIN_SPEED_FACTOR : 1);
  // Під час бусту дозволяємо короткочасно перевищити звичайну максимальну швидкість
  const speedCap = maxSpd * (P.boostT > 0 ? BOOST_MULT : 1.6);
  P.vx = Math.max(-speedCap, Math.min(speedCap, P.vx));
  if(P.boostT > 0) P.boostT = Math.max(0, P.boostT - dt);

  for(const pad of pads){
    const inside = P.onGround && P.x > pad.x && P.x < pad.x+pad.w;
    if(inside){
      // Прискорення спрацьовує один раз при заїзді на плиту, незалежно від
      // поточної швидкості (навіть якщо вона вже максимальна). Сила масштабується
      // від поточного ліміту швидкості, тож працює й під час дощу.
      if(!pad.wasInside){
        P.boostT = BOOST_TIME;
        P.vx = P.facing * maxSpd * BOOST_MULT;
        sfx.boost();
      }
      if(Math.random()<0.5) spawnParticle(P.x-25*P.facing, P.y-4, '#ffd54f', 60);
    }
    pad.wasInside = inside;
  }

  // Пряма перевірка клавіш/тачу для стрибка — використовує jump buffer і coyote time
  const jumpPressed = keys['w'] || keys['arrowup'] || keys[' '] || touchState.jump;
  // Jump if: pressed AND (on ground OR coyote time) OR jump buffer active AND (on ground OR coyote time)
  const canJump = (P.onGround || P.coyote > 0);
  /* fixpatch: стрибок лише по натисканню (+буфер), без авто-стрибків при утриманні */
  if(locked) P.jumpBuf = 0;
  if(P.jumpBuf > 0 && canJump){
    P.vy = -JUMP_V; P.jumpBuf = 0; P.coyote = 0; P.onGround = false; P.standOn = null;
    sfx.jump();
    for(let i=0;i<5;i++) spawnParticle(P.x, P.y, '#c9b18a', 80);
  }
  // Decrease jump buffer each frame
  if(P.jumpBuf > 0) P.jumpBuf -= dt;

  P.prevY = P.y;
  P.vy = Math.min(950, P.vy + GRAV*dt);
  P.x += P.vx*dt;  P.y += P.vy*dt;
  P.x = Math.max(30, Math.min(WORLD_W-30, P.x));

  const oldMX = mover.x;
  mover.x = mover.baseX + Math.sin(shiftT*mover.speed)*mover.range;
  mover.dx = mover.x - oldMX;

  const wasGround = P.onGround;
  P.onGround = false; P.standOn = null;
  // [OPT] Early-exit завдяки сортуванню collisionSurfaces за x
  for(const s of collisionSurfaces){
    if(s.x > P.x + 20) continue; // [FIXJUMP] mover рухається, сортування за x не гарантоване
    if(P.x + 20 < s.x || P.x - 20 > s.x + s.w) continue;
    if(P.vy >= 0 && P.prevY <= s.y + 6 && P.y >= s.y){
      P.y = s.y; P.vy = 0; P.onGround = true; P.standOn = (s===mover)?mover:null;
      break;
    }
  }
  if(P.standOn) P.x += P.standOn.dx;

  if(wasGround && !P.onGround && P.vy >= 0){
    P.coyote = COYOTE;
  } else if(P.onGround){
    P.coyote = 0;
  } else if(P.coyote > 0){
    P.coyote = Math.max(0, P.coyote - dt);
  }

  if(!wasGround && P.onGround){
    P.landT = 0.24; sfx.land();
    for(let i=0;i<8;i++) spawnParticle(P.x+(Math.random()*40-20), P.y, '#bfa87f', 90);
  }
  if(P.landT > 0) P.landT -= dt;

  // [OPT] Толерантне порівняння float
  if(P.onGround && !P.standOn && Math.abs(P.y - GROUND_Y) < 0.5) cp = {x:P.x, y:P.y};

  if(P.y > H + 200 || !isFinite(P.x) || !isFinite(P.y)){ // [FIXJUMP]
    sfx.fall();
    // Повертаємо на останній чекпойнт на землі й скидаємо фізичний стан,
    // щоб не було зайвого кадру падіння/приземлення після відродження
    // [FIXJUMP] безпечний респаун: відступаємо від краю ями, щоб був розбіг і не висіти на 1px землі
    /* respawn-start-patch */ // відродження в стартовій точці гравця
    P.x = 150; P.facing = 1;
    cp = {x: 150, y: GROUND_Y};
    P.y = GROUND_Y;
    P.vx = 0; P.vy = 0;
    P.onGround = true; P.standOn = null;
    P.prevY = P.y; P.coyote = 0; P.jumpBuf = 0; P.landT = 0; P.boostT = 0;
    P.lockT = 2;   // input lock after a pit respawn
    const lost = Math.min(earningsPLN, FALL_PENALTY_PLN);
    earningsPLN = Math.max(0, +(earningsPLN - FALL_PENALTY_PLN).toFixed(2));
    if(lost > 0){
      popups.push({x:P.x, y:P.y-100, txt:`-${lost.toFixed(2)} zł`, t:1.4, c:'#ff6b6b'});
    }
  }

  const speedRatio = Math.abs(P.vx) / MAX_SPD;
  if(Math.abs(shiftT - lastScooterSnd) >= 0.05){ lastScooterSnd = shiftT; updateScooterSound(speedRatio, P.onGround); }
  P.animT += dt * (1 + speedRatio * 1.6);

  exhaustTimer -= dt;
  if(exhaustTimer <= 0 && P.onGround && (dir!==0 || Math.random()<0.3)){
    exhaustTimer = dir!==0 ? 0.10 : 0.35;
    spawnParticle(P.x - 45*P.facing, P.y - 14, 'rgba(90,90,95,0.45)', 30, true);
  }

  updateEnemy(dt);
  updateOrders(dt);
  if(!running) return;
  updateParticles(dt);
  updateHUD();

  const maxCam = Math.max(0, WORLD_W - W);
  const target = P.x - W*0.42;
  camX += (Math.max(0, Math.min(maxCam, target)) - camX) * Math.min(1, 8*dt);
}

/* ---------- [6.5] Enemy AI — [ENEMYRACE]: гонка доставок + перешкоджання ---------- */
/* Ворог (Володимир) грає за тими ж правилами, що й гравець: забирає замовлення в ресторанах
 * (до ENEMY_CAPACITY), везе клієнтам, а хто першим доставить GOAL_DELIVERIES — перемагає.
 * Перешкоджання збережено: штовхає гравця при дотику, наздоганяє його («наскок»), коли той
 * везе замовлення або коли ворогу нема чого робити, і знищує замовлення в ресторані,
 * якщо сам не може їх узяти (диверсія).
 * Навігація: граф поверхонь (земля/платформи) + стрибки, перевірені тією ж фізикою,
 * що й у грі (див. enemySimAir) — тож ворог доїжджає й до клієнтів на високих платформах. */

let enemyNav = null;

// Симуляція польоту/падіння: рівно та сама фізика, що й у updateEnemy
// (крок STEP, GRAV, межі світу). Рухома платформа не враховується.
function enemySimAir(x, y, vx, vy){
  const surfs = enemyNav.surfs, lim = H + 200;
  for(let i = 0; i < 240; i++){
    const prevY = y;
    vy = Math.min(950, vy + GRAV * STEP);
    x += vx * STEP; y += vy * STEP;
    if(x < 40) x = 40; else if(x > WORLD_W - 40) x = WORLD_W - 40;
    if(vy >= 0){
      for(let k = 0; k < surfs.length; k++){
        const s = surfs[k];
        if(x + 20 < s.x || x - 20 > s.x + s.w) continue;
        if(prevY <= s.y + 6 && y >= s.y) return { s, x, t: (i + 1) * STEP };
      }
    }
    if(y > lim) return null;
  }
  return null;
}

// Поверхня (опис із enemyNav.surfs) під точкою (x, y): земля або платформа з такою ж висотою
function enemySurfaceAt(x, y){
  if(!enemyNav) return null;
  for(const s of enemyNav.surfs){
    if(Math.abs(s.y - y) < 3 && x >= s.x - 5 && x <= s.x + s.w + 5) return s;
  }
  return null;
}
// Жива поверхня зі світу -> опис у навігаційному графі (рухома платформа -> null)
function enemyNavSurf(live){
  if(!live || live === mover || !enemyNav) return null;
  for(const s of enemyNav.surfs){
    if(s.x === live.x && s.y === live.y && s.w === live.w) return s;
  }
  return null;
}

// Будуємо граф: вузли — поверхні, ребра — «зійти з краю» або «стрибнути» (з перевіреним приземленням)
function buildEnemyNav(){
  const surfs = [];
  for(const s of collisionSurfaces){
    if(s !== mover) surfs.push({ x: s.x, y: s.y, w: s.w, ground: !!s.ground });
  }
  const nav = { sig: GROUND_Y + '|' + H, surfs, edges: [], out: new Map(), shopSurf: [], reach: new Map() };
  enemyNav = nav;
  const edges = nav.edges;
  const SPEEDS = [250, 330, 420, 500, 540];   // не вище за швидкість, яку може набрати гравець (~544)
  const inside = (s, x, m) => x >= s.x + m && x <= s.x + s.w - m;

  for(const A of surfs){
    // 1) просто зійти з краю
    for(const dir of [-1, 1]){
      const r = enemySimAir(dir < 0 ? A.x - 21 : A.x + A.w + 21, A.y, dir * 330, 0);
      if(r && r.s !== A && inside(r.s, r.x, 24)){
        edges.push({ from: A, to: r.s, tx: dir < 0 ? A.x : A.x + A.w, dir, speed: 330, jump: false, lx: r.x, t: r.t });
      }
    }
    // 2) стрибок на іншу поверхню: беремо найменшу достатню швидкість і «середню» точку відриву.
    //    Спершу — з запасом на посадку; якщо інакше не вийшло (важкі стрибки на межі, як у гравця
    //    з coyote-time) — другий прохід: відрив у межах 18 px від краю (опора діє до 20 px) і запас 1 px.
    for(const B of surfs){
      if(B === A || B.y < A.y - 140) continue;                 // вище, ніж дістає стрибок
      const gap = Math.max(B.x - (A.x + A.w), A.x - (B.x + B.w), 0);
      if(gap > 520) continue;
      let found = null;
      for(const cfg of [{ m: 8, near: false }, { m: 1, near: true }]){
        const cand = [];
        if(!cfg.near){
          const lo = Math.max(A.x - 12, B.x - 540), hi = Math.min(A.x + A.w + 12, B.x + B.w + 540);
          for(let tx = lo; tx <= hi; tx += 10) cand.push(tx);
        } else {
          for(const edge of [A.x, A.x + A.w]){
            for(let tx = edge - 18; tx <= edge + 18; tx += 2) cand.push(tx);
          }
        }
        for(const sp of SPEEDS){
          const pos = [], neg = [];
          for(const tx of cand){
            let r = enemySimAir(tx, A.y, sp, -JUMP_V);
            if(r && r.s === B && inside(B, r.x, cfg.m)) pos.push({ tx, r });
            r = enemySimAir(tx, A.y, -sp, -JUMP_V);
            if(r && r.s === B && inside(B, r.x, cfg.m)) neg.push({ tx, r });
          }
          const dir = pos.length >= neg.length ? 1 : -1, list = dir > 0 ? pos : neg;
          if(list.length){
            const c = list[list.length >> 1];
            found = { from: A, to: B, tx: c.tx, dir, speed: sp, jump: true, lx: c.r.x, t: c.r.t };
            break;
          }
        }
        if(found) break;
      }
      if(found) edges.push(found);
    }
  }
  for(const s of surfs) nav.out.set(s, []);
  edges.forEach((e, i) => nav.out.get(e.from).push(i));

  // Які клієнти досяжні від яких ресторанів
  for(let si = 0; si < shopsRT.length; si++){
    const ss = enemySurfaceAt(shopsRT[si].x, GROUND_Y);
    nav.shopSurf[si] = ss;
    for(let ci = 0; ci < customers.length; ci++){
      const c = customers[ci], cs = enemySurfaceAt(c.x, c.y);
      nav.reach.set(si * 16 + ci, !!(ss && cs && enemyPlan(ss, shopsRT[si].x, cs, c.x)));
    }
  }
  return nav;
}

function enemyEnsureNav(){
  if(!enemyNav || enemyNav.sig !== GROUND_Y + '|' + H){
    enemyNav = null;
    buildEnemyNav();
    enemy.plan = null; enemy.planFrom = null; enemy.planTo = null; enemy.goal = null; enemy.ns = null;
  }
  return enemyNav;
}

// Найшвидший маршрут (Дейкстра по ребрах): повертає { edges, cost } або null
function enemyPlan(fromS, fromX, toS, toX){
  const N = enemyNav;
  if(!N || !fromS || !toS) return null;
  const spd = ENEMY_RACE_SPD;
  if(fromS === toS) return { edges: [], cost: Math.abs(toX - fromX) / spd };
  const E = N.edges, n = E.length;
  const dist = new Array(n).fill(Infinity), prev = new Array(n).fill(-1), done = new Array(n).fill(false);
  for(let i = 0; i < n; i++){
    if(E[i].from === fromS) dist[i] = Math.abs(fromX - E[i].tx) / spd + E[i].t;
  }
  let best = Infinity, bestI = -1;
  for(;;){
    let u = -1, du = Infinity;
    for(let i = 0; i < n; i++){ if(!done[i] && dist[i] < du){ du = dist[i]; u = i; } }
    if(u < 0 || du >= best) break;
    done[u] = true;
    const e = E[u];
    if(e.to === toS){
      const tot = du + Math.abs(toX - e.lx) / spd;
      if(tot < best){ best = tot; bestI = u; }
    }
    const nxt = N.out.get(e.to);
    for(let k = 0; k < nxt.length; k++){
      const j = nxt[k], f = E[j];
      const c = du + Math.abs(e.lx - f.tx) / spd + f.t;
      if(c < dist[j]){ dist[j] = c; prev[j] = u; }
    }
  }
  if(bestI < 0) return null;
  const list = [];
  for(let i = bestI; i >= 0; i = prev[i]) list.push(E[i]);
  list.reverse();
  return { edges: list, cost: best };
}

/* ----- Вибір цілі ----- */
// Чи є для замовлення з цього ресторану вільний клієнт, до якого ворог доїде (ті ж правила відстані, що й у гравця)
function enemyServable(shop, si){
  for(let ci = 0; ci < customers.length; ci++){
    const c = customers[ci], d = Math.abs(c.x - shop.x);
    if(d < 600 || d > 2700) continue; // [SHARED-CUSTOMERS]
    if(enemyNav && enemyNav.reach.get(si * 16 + ci)) return true;
  }
  return false;
}
function enemyPickCustomer(shop, si){
  const list = [];
  for(let ci = 0; ci < customers.length; ci++){
    const c = customers[ci], d = Math.abs(c.x - shop.x);
    if(d < 600 || d > 2700) continue; // [SHARED-CUSTOMERS]
    if(enemyNav && enemyNav.reach.get(si * 16 + ci)) list.push(c);
  }
  return list.length ? list[(Math.random() * list.length) | 0] : null;
}

function enemyGoalValid(g){
  if(!g) return false;
  if(g.kind === 'deliver') return enemyOrders.indexOf(g.order) >= 0;
  if(g.kind === 'pickup')  return g.shop.pending.length > 0 && enemyOrders.length < ENEMY_CAPACITY &&
                                  enemyServable(g.shop, shopsRT.indexOf(g.shop));
  if(g.kind === 'chase')   return shiftT < g.until;
  return false;
}

function enemyChooseGoal(){
  const carrying = enemyOrders.length, here = enemy.ns, hx = enemy.x;
  // Наскок: гравець везе замовлення, він поруч і на тому ж рівні — іти на зіткнення
  if(enemy.aggroCD <= 0 && orders.length > 0 && carrying <= 1 &&
     Math.abs(P.x - enemy.x) < ENEMY_AGGRO_RANGE && Math.abs(P.y - enemy.y) < 90){
    enemy.aggroCD = ENEMY_AGGRO_COOLDOWN + ENEMY_AGGRO_TIME;
    return { kind: 'chase', until: shiftT + ENEMY_AGGRO_TIME };
  }
  let drop = null, dropCost = Infinity;
  for(const o of enemyOrders){
    const cs = enemySurfaceAt(o.target.x, o.target.y);
    const p = cs && enemyPlan(here, hx, cs, o.target.x);
    if(p && p.cost < dropCost){ dropCost = p.cost; drop = { kind: 'deliver', order: o, x: o.target.x, surf: cs }; }
  }
  let pick = null, pickCost = Infinity;
  if(carrying < ENEMY_CAPACITY){
    for(let si = 0; si < shopsRT.length; si++){
      const s = shopsRT[si];
      if(!s.pending.length || !enemyServable(s, si)) continue;
      const ss = enemyNav.shopSurf[si];
      const p = ss && enemyPlan(here, hx, ss, s.x);
      if(p && p.cost < pickCost){ pickCost = p.cost; pick = { kind: 'pickup', shop: s, x: s.x, surf: ss }; }
    }
  }
  if(drop && pick) return (pickCost < dropCost && pickCost <= 4) ? pick : drop;  // ресторан ближче — спершу беремо ще одне
  if(drop) return drop;
  if(pick) return pick;
  return { kind: 'chase', until: shiftT + 0.5 };    // роботи нема — дошкуляти гравцю
}

// Поверхня, на якій стоїть гравець (для переслідування); у повітрі/на рухомій платформі — остання відома
function enemyPlayerSurf(){
  if(P.onGround && !P.standOn){
    const s = enemySurfaceAt(P.x, P.y);
    if(s) enemy.chaseSurf = s;
  }
  return enemy.chaseSurf || enemy.ns;
}

function enemySpeed(){
  // «Гумка»: відстає — трохи швидший, веде — трохи повільніший. Дощ сповільнює так само, як і гравця.
  const diff = delivered - enemyDelivered;
  const rub = Math.max(-ENEMY_RUBBER_MAX, Math.min(ENEMY_RUBBER_MAX, diff * ENEMY_RUBBER));
  return ENEMY_RACE_SPD * (1 + rub) * (rainActive ? RAIN_SPEED_FACTOR : 1);
}

/* ----- Стан ворога ----- */
function enemyInitAI(){
  enemy.goal = null; enemy.plan = null; enemy.planFrom = null; enemy.planTo = null;
  enemy.surf = null; enemy.ns = null; enemy.chaseSurf = null;
  enemy.freezeT = 0; enemy.stunT = 0; enemy.stuckT = 0; enemy.stuckX = enemy.x;
  enemy.sabotageT = 0; enemy.aggroCD = 0; enemy.rethinkT = 0;
}
function enemyResetRace(){
  enemyDelivered = 0;
  enemyOrders.length = 0;
  enemyInitAI();
  enemy.cpX = null;
  recalcTargetedCustomers();
  enemyEnsureNav();
}

// Стартова точка ворога — правий край мапи (WORLD_W)
function enemyStartX(){
  const rightEdge = WORLD_W - 60;
  let spawnX = rightEdge;
  for(const g of grounds){
    if(g.x < rightEdge && g.x + g.w > rightEdge){
      spawnX = Math.max(g.x + 40, Math.min(g.x + g.w - 40, rightEdge));
      break;
    }
  }
  return spawnX;
}

function spawnEnemy(){
  const spawnX = enemyStartX();
  enemy.active = true;
  enemy.x = spawnX;
  enemy.y = GROUND_Y; enemy.prevY = GROUND_Y;
  enemy.vx = 0; enemy.vy = 0;
  enemy.facing = -1; // дивиться вліво (до гравця)
  enemy.onGround = true; enemy.animT = 0;
  enemy.pushCooldown = 0; enemy.attackT = 0;
  enemy.targetShop = null;
  enemy.nextSpawnAt = shiftT + 20;
  enemyInitAI();
  enemy.cpX = spawnX;
}

// Впав у яму — повертаємось на останню безпечну землю (як гравець), невелика пауза замість штрафу
function enemyRespawn(){
  const sx = enemyStartX();
  enemy.cpX = sx;
  enemy.x = sx; enemy.facing = -1;
  enemy.y = GROUND_Y; enemy.prevY = GROUND_Y;
  enemy.vx = 0; enemy.vy = 0; enemy.onGround = true;
  enemy.surf = null; enemy.ns = null;
  enemy.plan = null; enemy.planFrom = null; enemy.planTo = null; enemy.goal = null;
  enemy.freezeT = 2;   // control lock after a pit respawn, same as P.lockT
  enemy.pushCooldown = 0; enemy.stuckT = 0;
  popups.push({ x: enemy.x, y: GROUND_Y - 110, txt: 'Vladimir fell!', t: 1.4, c: '#ffd54f' });
}

/* ----- Замовлення ворога: доставка, підбір, диверсія. Повертає true, якщо гонку завершено ----- */
function enemyHandleOrders(){
  // 1. Доставка (ті ж радіуси, що й у гравця)
  for(let i = enemyOrders.length - 1; i >= 0; i--){
    const t = enemyOrders[i].target;
    if(Math.abs(enemy.x - t.x) < 62 && Math.abs(enemy.y - t.y) < 48){
      enemyOrders.splice(i, 1);
      enemyDelivered++;
      recalcTargetedCustomers();
      enemy.goal = null;
      enemy.attackT = 0.35;
      popups.push({ x: t.x, y: t.y - 145, txt: `Vladimir ${Math.min(enemyDelivered, GOAL_DELIVERIES)}/${GOAL_DELIVERIES}`, t: 1.6, c: '#ff6b6b' });
      sfx.enemyDeliver();
      if(enemyDelivered >= GOAL_DELIVERIES){
        enemyDelivered = GOAL_DELIVERIES;
        finishShift('enemy');
        return true;
      }
    }
  }
  const nearGround = enemy.onGround && Math.abs(enemy.y - GROUND_Y) < 42;
  // 2. Забираємо замовлення в ресторані
  if(nearGround && enemyOrders.length < ENEMY_CAPACITY){
    for(let si = 0; si < shopsRT.length && enemyOrders.length < ENEMY_CAPACITY; si++){
      const s = shopsRT[si];
      if(!s.pending.length || Math.abs(enemy.x - s.x) >= 62) continue;
      const target = enemyPickCustomer(s, si);
      if(!target) continue;
      const o = s.pending.shift();
      totalPendingCount = Math.max(0, totalPendingCount - 1);
      o.target = target; o.takenAt = shiftT;
      enemyOrders.push(o);
      recalcTargetedCustomers();
      enemy.goal = null;
      enemy.attackT = 0.3;
      sfx.steal();
      popups.push({ x: s.x, y: GROUND_Y - 160, txt: `Vladimir took ORDER (${enemyOrders.length}/${ENEMY_CAPACITY})`, t: 1.3, c: '#ff6b6b' });
    }
  }
  // 3. Диверсія: не може взяти (повні руки / нема вільного клієнта) — знищує замовлення в ресторані
  if(nearGround && enemy.sabotageT <= 0){
    for(const s of shopsRT){
      if(!s.pending.length || Math.abs(enemy.x - s.x) >= 58) continue;
      s.pending.shift();
      totalPendingCount = Math.max(0, totalPendingCount - 1);
      enemy.sabotageT = ENEMY_SABOTAGE_CD;
      enemy.attackT = 0.45;
      sfx.steal();
      popups.push({ x: s.x, y: GROUND_Y - 160, txt: '💸 Stolen!', t: 1.2, c: '#ff6b6b' });
      break;
    }
  }
  return false;
}

const STOMP_TOP = 95;               // enemy head height above its feet, px
const STOMP_BOUNCE_V = JUMP_V * 0.75;

// Falling onto the enemy's head: put the player on top and launch upward
function stompBounce(){
  const top = enemy.y - STOMP_TOP;
  if(!(Math.abs(P.x - enemy.x) < 58 && P.vy > 0 && P.y >= top &&
       P.prevY - enemy.prevY <= -60)) return false;
  P.y = top; P.prevY = top;
  P.vy = -STOMP_BOUNCE_V;
  P.onGround = false; P.standOn = null; P.coyote = 0;
  sfx.bump();
  return true;
}

function updateEnemy(dt){
  if(globalThis.MP && globalThis.MP.active) return; // [MP]
  if(!enemy.active){
    if(shiftT >= enemy.nextSpawnAt) spawnEnemy();
    return;
  }
  enemyEnsureNav();
  if(enemy.freezeT > 0) enemy.freezeT -= dt;
  if(enemy.stunT > 0){
    enemy.stunT -= dt;
    if(enemy.surf === mover) enemy.x += mover.dx;
    enemy.prevY = enemy.y;
    if(!enemy.onGround){
      enemy.vy = Math.min(950, enemy.vy + GRAV * dt);
      enemy.y += enemy.vy * dt;
      for(const s of collisionSurfaces){
        if(enemy.x + 20 < s.x || enemy.x - 20 > s.x + s.w) continue;
        if(enemy.prevY <= s.y + 6 && enemy.y >= s.y){
          enemy.y = s.y; enemy.vy = 0; enemy.onGround = true; enemy.surf = s;
          enemy.ns = enemyNavSurf(s); enemy.plan = null; enemy.planFrom = null;
          break;
        }
      }
      if(enemy.y > H + 200){ enemyRespawn(); return; }
    }
    if(stompBounce()){ enemy.stunT = 2; return; }   // re-stomp restarts the freeze
    // [HALF-KB-THAW] walking into a frozen enemy pushes him and thaws him
    const side = Math.sign(enemy.x - P.x) || Math.sign(P.vx);
    if(Math.abs(P.x - enemy.x) < 58 && Math.abs(P.y - enemy.y) < 85 &&
       P.y > enemy.y - 60 && Math.abs(P.vx) > 20 && Math.sign(P.vx) === side){
      enemy.stunT = 0; enemy.freezeT = 0;
      enemy.vx = side * Math.min(390, Math.max(190, Math.abs(P.vx) * 0.625));
      enemy.vy = -160; enemy.onGround = false; enemy.plan = null; enemy.planFrom = null;
      enemy.knockT = 0.5;
      enemy.pushCooldown = 0.8;
      P.vx *= 0.9;
      sfx.bump();
    }
    return;
  }
  enemy.animT += dt;
  enemy.pushCooldown = Math.max(0, enemy.pushCooldown - dt);
  enemy.sabotageT = Math.max(0, enemy.sabotageT - dt);
  enemy.aggroCD = Math.max(0, enemy.aggroCD - dt);
  enemy.rethinkT -= dt;
  if(enemy.attackT > 0) enemy.attackT -= dt;

  /* --- Рішення: куди йти і чи стрибати --- */
  let moveDir = 0, jumped = false;
  if(enemy.onGround && enemy.surf){
    if(!enemyGoalValid(enemy.goal) || (enemy.rethinkT <= 0 && enemy.goal.kind !== 'chase')){
      enemy.goal = enemyChooseGoal();
      enemy.rethinkT = 1.5;
    }
    const g = enemy.goal, cur = enemy.ns;
    let gx, gs;
    if(g.kind === 'chase'){ gx = P.x; gs = enemyPlayerSurf(); }
    else { gx = g.x; gs = g.surf; }

    if(enemy.freezeT <= 0){
      if(cur && gs && (enemy.planTo !== gs || enemy.planFrom !== cur)){
        const p = enemyPlan(cur, enemy.x, gs, gx);
        enemy.plan = p ? p.edges.slice() : null;
        enemy.planFrom = cur; enemy.planTo = gs;
        if(!p && g.kind !== 'chase'){ enemy.goal = null; enemy.rethinkT = 0; }
      }
      const e = (enemy.plan && enemy.plan.length) ? enemy.plan[0] : null;
      if(e && e.jump){
        const dx = e.tx - enemy.x;
        if(Math.abs(dx) <= Math.max(3, Math.abs(enemy.vx) * dt)){
          // Точка відриву: стрибок із заздалегідь перевіреною траєкторією
          enemy.x = e.tx;
          enemy.vx = e.dir * e.speed;
          enemy.vy = -JUMP_V;
          enemy.onGround = false;
          enemy.facing = e.dir;
          jumped = true;
          for(let i = 0; i < 4; i++) spawnParticle(enemy.x, enemy.y, '#c9b18a', 70);
        } else {
          moveDir = Math.sign(dx);
        }
      } else if(e){
        moveDir = e.dir;                                   // зійти з краю
      } else {
        // та сама поверхня (або шляху нема): іти до цілі, не виходячи за край поверхні
        let tx = gx;
        if(enemy.surf){ tx = Math.max(enemy.surf.x + 12, Math.min(enemy.surf.x + enemy.surf.w - 12, gx)); }
        if(enemy.surf === mover) tx = gx;                  // зійти з рухомої платформи будь-куди
        const dx = tx - enemy.x, stop = g.kind === 'chase' ? 46 : 12;
        moveDir = Math.abs(dx) > stop ? Math.sign(dx) : 0;
      }
    }
  }

  const spd = enemySpeed();
  if(enemy.knockT > 0) enemy.knockT -= dt;
  if(enemy.onGround && !jumped && !(enemy.knockT > 0)){
    const targetVx = enemy.freezeT > 0 ? 0 : moveDir * spd;
    enemy.vx += (targetVx - enemy.vx) * Math.min(1, 7 * dt);
    if(moveDir) enemy.facing = moveDir;
    else if(enemy.freezeT <= 0 && enemy.goal && enemy.goal.kind === 'chase') enemy.facing = Math.sign(P.x - enemy.x) || enemy.facing;
  } else if(!enemy.onGround && Math.abs(enemy.vx) > 20){
    enemy.facing = Math.sign(enemy.vx);
  }

  // Захист від зависання: біжить, але стоїть на місці — перепланувати й підстрибнути
  if(enemy.onGround && !jumped && moveDir !== 0 && enemy.freezeT <= 0){
    if(Math.abs(enemy.x - enemy.stuckX) < 1.2){
      enemy.stuckT += dt;
      if(enemy.stuckT > 1.6){
        enemy.stuckT = 0;
        enemy.plan = null; enemy.planFrom = null; enemy.planTo = null; enemy.goal = null;
        enemy.vy = -JUMP_V; enemy.onGround = false;
      }
    } else { enemy.stuckT = 0; enemy.stuckX = enemy.x; }
  } else if(!enemy.onGround){ enemy.stuckT = 0; enemy.stuckX = enemy.x; }

  /* --- Фізика (та сама, що й була) --- */
  enemy.prevY = enemy.y;
  enemy.vy = Math.min(950, enemy.vy + GRAV * dt);
  enemy.x += enemy.vx * dt;
  enemy.y += enemy.vy * dt;
  enemy.x = Math.max(40, Math.min(WORLD_W - 40, enemy.x));

  const wasGround = enemy.onGround;
  enemy.onGround = false;
  enemy.surf = null;
  if(enemy.vy >= 0){
    for(const s of collisionSurfaces){
      if(enemy.x + 20 < s.x || enemy.x - 20 > s.x + s.w) continue;
      if(enemy.prevY <= s.y + 6 && enemy.y >= s.y){
        enemy.y = s.y; enemy.vy = 0; enemy.onGround = true; enemy.surf = s;
        break;
      }
    }
  }
  if(enemy.surf === mover) enemy.x += mover.dx;          // їде разом із рухомою платформою
  enemy.ns = enemyNavSurf(enemy.surf);

  if(!wasGround && enemy.onGround){
    for(let i = 0; i < 5; i++) spawnParticle(enemy.x + (Math.random()*30 - 15), enemy.y, '#bfa87f', 70);
    // Приземлення: рухаємось далі по маршруту або перепланували
    if(enemy.plan && enemy.plan.length){
      if(enemy.ns === enemy.plan[0].to){ enemy.plan.shift(); enemy.planFrom = enemy.ns; }
      else { enemy.plan = null; enemy.planFrom = null; }
    }
  }
  if(enemy.onGround && enemy.surf && enemy.surf.ground) enemy.cpX = enemy.x;

  // Упав у яму — повернення на безпечну землю
  if(enemy.y > H + 200){
    enemyRespawn();
    return;
  }

  // Замовлення: доставка / підбір / диверсія
  if(enemyHandleOrders()) return;
  if(!running) return;

  // Зіткнення з гравцем — Володимир завжди атакує і відштовхує
  const nearX = Math.abs(P.x - enemy.x) < 58;
  const nearY = Math.abs(P.y - enemy.y) < 85;
  if(stompBounce()){
    enemy.stunT = 2;
    enemy.attackT = 0;
    enemy.pushCooldown = 0;
    return;
  }
  // [RIVAL-SPEED] a faster player is never pushed; ramming him knocks him away
  if(nearX && nearY && enemy.pushCooldown <= 0 && Math.abs(P.vx) > Math.abs(enemy.vx) + 20){
    const toHim = Math.sign(enemy.x - P.x) || Math.sign(P.vx);
    if(Math.sign(P.vx) === toHim){
      enemy.vx = toHim * Math.min(390, Math.max(190, Math.abs(P.vx) * 0.625));
      enemy.freezeT = 0;
      enemy.vy = -160; enemy.onGround = false; enemy.plan = null; enemy.planFrom = null;
      enemy.knockT = 0.5; // no steering, so the momentum is kept
      enemy.pushCooldown = 0.8;
      P.vx *= 0.9;
      sfx.bump();
      for(let i = 0; i < 8; i++) spawnParticle((P.x + enemy.x) / 2, P.y - 40, '#ffcc66', 120);
    }
    return;
  }
  if(nearX && nearY && enemy.pushCooldown <= 0){
    enemy.attackT = 0.5;
    const pushDir = Math.sign(P.x - enemy.x) || enemy.facing;
    P.vx = pushDir * 260;
    P.vy = Math.min(P.vy, -160);
    enemy.freezeT = 0;
    P.onGround = false; P.standOn = null;
    enemy.vx = -pushDir * 80;
    enemy.pushCooldown = 1.0;
    sfx.bump();
    for(let i = 0; i < 8; i++)
      spawnParticle((P.x + enemy.x) / 2, P.y - 40, '#ffcc66', 120);
  }
}

function updateOrders(dt){
  if(!running) return; // [ENEMYRACE] ворог міг щойно виграти гонку
  // 1. Забираємо замовлення
  for(const s of shopsRT){
    const nearShopX = Math.abs(P.x - s.x) < 62;
    const nearGroundY = Math.abs(P.y - GROUND_Y) < 42;

    if(nearShopX && nearGroundY &&
       orders.length < CAPACITY && s.pending.length){
      const target = pickCustomerForShop(s.x);
      if(!target) continue;

      const o = s.pending.shift();
      totalPendingCount--;
      o.target = target;
      o.takenAt = shiftT;

      orders.push(o);
      recalcTargetedCustomers();
      recalcCustomerOrdersMap();

      orderTimer = Math.min(orderTimer, ORDER_RESPAWN_RACE); // [ENEMYRACE] підбір не гальмує появу нових замовлень
      sfx.pickup();
      popups.push({
        x:s.x,
        y:GROUND_Y-145,
        txt:`ORDER (${orders.length}/${CAPACITY})`,
        t:1.3,
        c:'#FFC107'
      });
    }
  }

  // 2. [OPT] Видаляємо прострочені замовлення без нових масивів
  for(const s of shopsRT){
    if(!s.pending.length) continue;
    for(let i = s.pending.length - 1; i >= 0; i--){
      if(shiftT - s.pending[i].born >= PATIENCE){
        s.pending.splice(i, 1);
        totalPendingCount--;
      }
    }
  }

  // 3. Обробка доставки
  for(let i = orders.length - 1; i >= 0; i--){
    const order = orders[i];
    const target = order.target;

    const nearCustomer = Math.abs(P.x - target.x) < 62;
    const sameHeight = Math.abs(P.y - target.y) < 48;

    if(nearCustomer && sameHeight){
      const elapsed = Math.max(0, shiftT - order.takenAt);
      const tip = MAX_TIP_PLN * Math.max(0, 1 - elapsed / PATIENCE);
      const payment = +(BASE_PAY_PLN + tip).toFixed(2);

      earningsPLN = +(earningsPLN + payment).toFixed(2);
      delivered++;

      popups.push({
        x: target.x,
        y: target.y - 145,
        txt: `+${payment.toFixed(2)} zł`,
        t: 1.6,
        c: '#7CFC90'
      });

      orders.splice(i, 1);
      recalcTargetedCustomers();
      recalcCustomerOrdersMap();
      sfx.deliver();

      if(delivered >= GOAL_DELIVERIES){
        delivered = GOAL_DELIVERIES;
        finishShift();
        return;
      }
    }
  }

  // Звук один раз, коли на мапі зовсім не залишилося замовлень
  const noOrdersAvailable = orders.length === 0 && totalPendingCount === 0;
  if(noOrdersAvailable){
    if(!noOrdersSoundPlayed){
      noOrdersTimer += dt;
      if(noOrdersTimer >= NO_ORDERS_DELAY){
        playMp3(noOrdersMp3);
        noOrdersSoundPlayed = true;
      }
    }
  } else {
    noOrdersTimer = 0;
    noOrdersSoundPlayed = false;
  }

  if(!running) return;

  orderTimer -= dt;
  if(orderTimer <= 0){
    const spawned = spawnOrder();
    orderTimer = spawned ? ORDER_RESPAWN_RACE : 2; // [ENEMYRACE]
  }
}

function spawnParticle(x,y,color,spd,exhaust=false){
  particles.push({ x, y, vx:(Math.random()-0.5)*spd, vy:-Math.random()*spd*0.7-(exhaust?25:10),
    life:0.5+Math.random()*0.4, maxLife:0.9, color, r: exhaust?4+Math.random()*4:2+Math.random()*3, exhaust });
}
function updateParticles(dt){
  for(let i=particles.length-1;i>=0;i--){
    const p = particles[i];
    p.life -= dt; p.x += p.vx*dt; p.y += p.vy*dt;
    if(p.exhaust){ p.vy -= 30*dt; p.r += 6*dt; } else p.vy += 300*dt;
    if(p.life<=0){ particles[i] = particles[particles.length-1]; particles.pop(); }
  }
  for(let i=popups.length-1;i>=0;i--){
    const t = popups[i]; t.t -= dt; t.y -= 40*dt;
    if(t.t<=0){ popups[i] = popups[popups.length-1]; popups.pop(); }
  }
}

share({
  get update(){ return update; }, set update(v){ update = v; },
  get enemyEnsureNav(){ return enemyEnsureNav; }, set enemyEnsureNav(v){ enemyEnsureNav = v; },
  get enemyResetRace(){ return enemyResetRace; }, set enemyResetRace(v){ enemyResetRace = v; },
});

/* [COUNTDOWN-INPUT] */
function stagePlayer(){              // put the rider on the start line
  rebuildLevelHeights();
  Object.assign(P, { x:150, y:GROUND_Y, prevY:GROUND_Y, vx:0, vy:0, facing:1, onGround:true,
    standOn:null, animT:0, coyote:0, jumpBuf:0, landT:0, boostT:0, lockT:0, revT:0, revving:false });
  camX = 0; exhaustTimer = 0; particles = []; popups = []; orders = [];
  recalcTargetedCustomers(); recalcCustomerOrdersMap();
}
function countdownStep(dt){          // never changes P.x / P.y
  const dir = (right() ? 1 : 0) - (left() ? 1 : 0);
  if(dir) P.facing = dir;
  P.revving = dir !== 0;
  P.revT += dt;
  P.animT += dt * (dir ? 2.6 : 1);
  if(P.jumpBuf === JUMP_BUFFER) P.landT = 0.24;      // fresh press: crouch
  if(P.jumpBuf > 0) P.jumpBuf -= dt;                 // a late press still jumps at GO
  if(P.landT > 0) P.landT -= dt;
  exhaustTimer -= dt;
  if(exhaustTimer <= 0){
    exhaustTimer = dir ? 0.06 : 0.35;
    spawnParticle(P.x - 45 * P.facing, P.y - 14, 'rgba(90,90,95,0.45)', dir ? 60 : 30, true);
  }
  updateParticles(dt);
  updateScooterSound(dir ? 0.6 : 0, true);
}
function launchFromCountdown(){
  const facing = P.facing, jumpBuf = P.jumpBuf;
  resetGame(true);                   // keeps fingers that are already down
  P.facing = facing; P.jumpBuf = Math.max(0, jumpBuf); P.revT = 0; P.revving = false;
}
share({
  get stagePlayer(){ return stagePlayer; },
  get countdownStep(){ return countdownStep; },
  get launchFromCountdown(){ return launchFromCountdown; },
});
