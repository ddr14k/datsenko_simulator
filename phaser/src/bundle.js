'use strict';
const WORLD_W = 6400;

const PLAT_SPECS = [
  {x:600,  dy:110, w:170},
  {x:900,  dy:192, w:150},

  {x:2050, dy:110, w:180}, // було 1900
  {x:2300, dy:198, w:170},

  {x:3250, dy:116, w:180}, // було 3400
  {x:3800, dy:208, w:160},

  {x:5200, dy:110, w:180}, // було 5000
  {x:5400, dy:198, w:170},
];

const MOVER_SPEC = {x:2600, baseX:2600, dy:82, w:120, range:130, speed:0.9, dx:0, y:378};
const CUSTOMER_SPECS = [
  {x:960,  dy:192},
  {x:2370, dy:198},
  {x:2880, dy:0},
  {x:3860, dy:208},
  {x:5460, dy:198},
  {x:6150, dy:0},
];

const grounds = [
  {x:-200, w:1700},
  {x:1650, w:1350},
  {x:3150, w:1450},
  {x:4750, w:1650},
];
const pads = [ {x:1180, w:110, wasInside:false}, {x:4180, w:110, wasInside:false} ];

const shops = [280, 1950, 3550, 5050].map(x => ({x, pending:[]}));


const G = 460, H = 540;
const fitW = () => Math.round(Math.min(1400, Math.max(480, H * innerWidth / innerHeight)));
let W = fitW();
for (const c of CUSTOMER_SPECS) {
  const p = c.dy && PLAT_SPECS.find(p => p.dy === c.dy && c.x >= p.x && c.x <= p.x + p.w);
  if (p) c.x = p.x + p.w / 2;
}
const style = (size, color = '#fff') => ({fontFamily:'Arial', fontSize:size + 'px', fontStyle:'bold', color, stroke:'#222', strokeThickness:3});
const button = (scene, x, y, label, fn) => scene.add.text(x, y, label, {...style(28), backgroundColor:'#b8860b', padding:{x:24, y:12}})
  .setOrigin(.5).setScrollFactor(0).setDepth(20).setInteractive({useHandCursor:true}).on('pointerup', fn);

class Menu extends Phaser.Scene {
  constructor() { super('menu'); }
  preload() {
    this.load.on('loaderror', f => report('Asset failed: ' + f.src));
    this.load.image('bg', 'assets/img/background_winter.jpeg');
    this.load.image('atlas', 'assets/img/atlas.webp');
  }
  create(result) {
    this.add.image(W / 2, H / 2, 'bg').setDisplaySize(W, H);
    if (result?.text) this.add.text(W / 2, 250, result.text, {...style(32, '#ffc107'), backgroundColor:'#000c', padding:{x:16, y:10}, align:'center'}).setOrigin(.5);
    const go = () => { initAudio(); primeMp3(); this.scene.start('play'); };
    if (best()) this.add.text(12, 12, `Best ${clock(best())}`, style(22, '#ffc107'));
    const snd = button(this, W - 100, 40, muted ? 'Sound OFF' : 'Sound ON', () => { setMuted(!muted); snd.setText(muted ? 'Sound OFF' : 'Sound ON'); });
    setMuted(muted);
    button(this, W / 2, 470, result?.text ? 'Play Again' : 'Start Delivery', go);
    this.input.keyboard.once('keydown-ENTER', go);
    if (result?.text) this.input.keyboard.once('keydown-R', go);
  }
}

class Play extends Phaser.Scene {
  constructor() { super('play'); }
  create() {
    const atlas = this.textures.get('atlas');
    if (!atlas.has('ride')) atlas.add('ride', 0, 2, 2, 216, 223);
    Object.assign(this, {t:0, money:0, done:0, carry:[], orderT:6, jumpBuf:0, coyote:0, boost:0, lock:0, facing:1});
    this.physics.world.setBounds(10, -2000, WORLD_W - 20, 5000);
    this.cameras.main.setBounds(0, 0, WORLD_W, H).setBackgroundColor('#9ab4cc');
    for (let x = 0; x < WORLD_W / 3; x += 170)
      this.add.rectangle(x, G, 130, 180 + x % 7 * 28, 0x7f97ad).setOrigin(0, 1).setScrollFactor(.35, 1);

    const solids = this.physics.add.staticGroup();
    const oneWay = o => Object.assign(o.body.checkCollision, {down:false, left:false, right:false});
    const surface = (x, y, w, h, color) => {
      const r = this.add.rectangle(x + w / 2, y + h / 2, w, h, color);
      solids.add(r); oneWay(r);
    };
    grounds.forEach(g => surface(g.x, G, g.w, H - G, 0x6b737d));
    PLAT_SPECS.forEach(p => surface(p.x, G - p.dy, p.w, 20, 0x8a5a3b));
    const m = MOVER_SPEC;
    this.mover = this.add.rectangle(m.x + m.w / 2, G - m.dy + 10, m.w, 20, 0x4a6c8c);
    this.physics.add.existing(this.mover);
    this.mover.body.setAllowGravity(false).setImmovable(true);
    oneWay(this.mover);

    this.pads = pads.map(p => ({...p, inside:false}));
    this.pads.forEach(p => this.add.text(p.x + p.w / 2, G + 10, '>>>>', style(22, '#ffd54f')).setOrigin(.5));
    this.shops = shops.map(s => {
      this.add.rectangle(s.x, G - 55, 110, 110, 0x4a6c8c);
      return {x:s.x, pending:1, label:this.add.text(s.x, G - 130, '', style(16, '#ffc107')).setOrigin(.5)};
    });
    this.customers = CUSTOMER_SPECS.map(c => {
      const y = G - c.dy;
      this.add.circle(c.x, y - 42, 10, 0xf1c27d);
      this.add.rectangle(c.x, y - 16, 20, 32, 0xc0504d);
      return {x:c.x, y, label:this.add.text(c.x, y - 75, 'DROP-OFF', style(14, '#7cfc90')).setOrigin(.5).setVisible(false)};
    });

    this.player = this.add.zone(150, G - 30, 40, 60);
    this.physics.add.existing(this.player);
    this.player.body.setCollideWorldBounds(true).setMaxVelocityY(950);
    this.physics.add.collider(this.player, solids);
    this.physics.add.collider(this.player, this.mover);
    this.sprite = this.add.image(150, G, 'atlas', 'ride').setOrigin(110 / 216, 220 / 223).setScale(.4305);
    this.cameras.main.startFollow(this.player, false, .12, 1, -80, 0);

    this.hud = this.add.text(12, 12, '', {...style(18), backgroundColor:'#14161ccc', padding:{x:10, y:8}}).setScrollFactor(0).setDepth(10);
    this.input.addPointer(2);
    this.touch = [['←', 60], ['→', 160], ['JUMP', W - 80]].map(([s, x]) =>
      this.add.text(x, H - 50, s, {...style(26), backgroundColor:'#14161caa', fixedWidth:84, fixedHeight:68, align:'center', padding:{y:18}})
        .setOrigin(.5).setScrollFactor(0).setDepth(10).setVisible(this.sys.game.device.input.touch));
    this.keys = this.input.keyboard.addKeys('A,D,W,LEFT,RIGHT,UP,SPACE,R');

    this.physics.world.on('worldstep', dt => this.step(dt));
    this.art();
    this.controls();
    this.rival();
    this.fx();
  }
  step(dt) {
    const b = this.player.body, k = this.keys, {JustDown} = Phaser.Input.Keyboard;
    
    this.t += dt;
    const touch = this.readTouch();
    const released = [k.W, k.UP, k.SPACE].map(key => Phaser.Input.Keyboard.JustUp(key)).some(Boolean);
    const touchUp = this.wasTouch && !touch[2];
    const jump = [JustDown(k.W), JustDown(k.UP), JustDown(k.SPACE), touch[2] && !this.wasTouch].some(Boolean);
    this.wasTouch = touch[2];
    if (jump) this.jumpBuf = .2;

    const on = b.blocked.down || b.touching.down;
    if (this.wasOn && !on && b.velocity.y >= 0) this.coyote = .15;
    else this.coyote = on ? 0 : this.coyote - dt;
    this.wasOn = on;
    this.lock -= dt;
    const dir = this.lock > 0 ? 0 : (k.D.isDown || k.RIGHT.isDown || touch[1] ? 1 : 0) - (k.A.isDown || k.LEFT.isDown || touch[0] ? 1 : 0);
    let vx = b.velocity.x;
    if (dir) {
      this.facing = dir;
      vx += dir * (on ? 900 : 520) * dt;
      if (on && Math.sign(vx) !== dir) vx += dir * 1500 * dt;
    } else if (on) vx = Math.sign(vx) * Math.max(0, Math.abs(vx) - 650 * dt);
    const cap = 340 * (rainActive ? .9 : 1) * (this.boost > 0 ? 2.3 : 1.6);
    vx = Phaser.Math.Clamp(vx, -cap, cap);
    this.boost -= dt;
    for (const p of this.pads) {
      const inside = on && this.player.x > p.x && this.player.x < p.x + p.w;
      if (inside && !p.inside) { this.boost = 1.5; vx = this.facing * 340 * 2.3 * (rainActive ? .9 : 1); sfx.boost(); }
      p.inside = inside;
    }
    b.setVelocityX(vx);
    if (this.lock > 0) this.jumpBuf = 0;
    if (this.jumpBuf > 0 && (on || this.coyote > 0)) { sfx.jump(); b.setVelocityY(-650); this.jumpBuf = this.coyote = 0; this.wasOn = false; }
    // releasing jump early gives a short hop
    if ((released || touchUp) && b.velocity.y < 0) b.setVelocityY(b.velocity.y * .45);
    this.jumpBuf -= dt;

    const m = MOVER_SPEC;
    this.mover.body.setVelocityX((m.baseX + Math.sin(this.t * m.speed) * m.range + m.w / 2 - this.mover.body.center.x) / dt);

    if (b.bottom > H + 200) {
      const lost = Math.min(this.money, 2.5);
      this.money -= lost;
      sfx.fall(); b.reset(150, G - 30);
      this.lock = 2; this.boost = this.coyote = 0; this.facing = 1;
      if (lost) this.popup(150, G - 100, `-${lost.toFixed(2)} zł`, '#ff6b6b');
    }
    this.stepFx(dt, on);
    this.stepRival(dt);
    if (lostRace) sfx.lose();
    if (lostRace) return this.scene.start('menu', {text:`VLADIMIR WINS\nYou ${this.done}/10  ·  ${this.time2()}`});
    this.orders();
    if ((this.orderT -= dt) <= 0) {
      const open = this.shops.filter(s => s.pending < 2);
      if (open.length && this.carry.length + enemyOrders.length + this.shops.reduce((n, s) => n + s.pending, 0) < 6) Phaser.Utils.Array.GetRandom(open).pending++;
      this.orderT = 6;
    }
  }
  orders() {
    const x = this.player.x, y = this.player.body.bottom;
    for (const s of this.shops) {
      if (!s.pending || this.carry.length >= 3 || Math.abs(x - s.x) >= 62 || Math.abs(y - G) >= 42) continue;
      const free = this.customers.filter(c => Math.abs(c.x - s.x) >= 600 && Math.abs(c.x - s.x) <= 2700 && !this.carry.some(o => o.to === c) && !enemyOrders.some(o => o.target === c));
      if (!free.length) continue;
      s.pending--;
      this.carry.push({to:Phaser.Utils.Array.GetRandom(free), at:this.t});
      this.popup(s.x, G - 145, `ORDER (${this.carry.length}/3)`, '#ffc107'); sfx.pickup(); this.orderT = Math.min(this.orderT, 6);
    }
    this.carry = this.carry.filter(o => {
      if (Math.abs(x - o.to.x) >= 62 || Math.abs(y - o.to.y) >= 48) return true;
      const pay = 7.5 + 6 * Math.max(0, 1 - (this.t - o.at) / 90);
      this.money += pay; this.done++; sfx.deliver();
      this.popup(o.to.x, o.to.y - 145, `+${pay.toFixed(2)} zł`, '#7cfc90');
      return false;
    });
    if (this.done >= 10) { sfx.finish(); this.saveBest(); }
    if (this.done >= 10) this.scene.start('menu', {text:`YOU WIN!\nVladimir ${enemyDelivered}/10\n${this.time2()}  ·  ${this.money.toFixed(2)} zł`});
  }
  popup(x, y, text, color) {
    const o = this.add.text(x, y, text, style(18, color)).setOrigin(.5);
    this.tweens.add({targets:o, y:y - 40, alpha:0, duration:1400, onComplete:() => o.destroy()});
  }
  time2() { return `${this.t / 60 | 0}:${String(this.t % 60 | 0).padStart(2, '0')}`; }
  update() {
    this.drawRival();
    this.sprite.setPosition(this.player.body.center.x, this.player.body.bottom).setFlipX(this.facing < 0);
    this.animate();
    this.paintArt();
    this.shops.forEach(s => s.label.setText(s.pending ? `PICKUP x${s.pending}` : ''));
    this.customers.forEach(c => c.label.setVisible(this.carry.some(o => o.to === c)));
    this.hud.setText(`Earned ${this.money.toFixed(2)} zł\nYou ${this.done}/10 · Vladimir ${enemyDelivered}/10 | Shift ${this.time2()}\nCarrying ${this.carry.length}/3`);
  }
}

// part2
Object.assign(Play.prototype, {
  controls() {
    this.paused = this.wasOn = this.wasTouch = false;
    this.overlay = [];
    this.physics.resume(); this.tweens.resumeAll();
    this.input.keyboard.on('keydown-P', e => e.repeat || this.togglePause());
    this.input.keyboard.on('keydown-R', e => e.repeat || this.scene.restart());
    
    const away = () => { this.input.keyboard.resetKeys(); if (!this.paused) this.togglePause(); };
    this.game.events.on('blur', away).on('hidden', away);
    this.events.once('shutdown', () => this.game.events.off('blur', away).off('hidden', away));
  },
  togglePause() {
    if (this.counting) return;
    this.paused = paused = !this.paused;
    muteScooterSound(); updateRainSound();
    this.input.keyboard.resetKeys();
    if (this.paused) {
      this.physics.pause(); this.tweens.pauseAll();
      this.overlay = [
        this.add.rectangle(W / 2, H / 2, W, H, 0x0c0e14, .75).setScrollFactor(0).setDepth(19).setInteractive(),
        button(this, W / 2, 170, 'Resume', () => this.togglePause()),
        button(this, W / 2, 250, 'Restart', () => this.scene.restart()),
        button(this, W / 2, 330, 'Fullscreen', () => this.scale.toggleFullscreen()),
        button(this, W / 2, 410, 'Main menu', () => this.scene.start('menu'))
      ];
    } else {
      this.overlay.forEach(o => o.destroy());
      this.physics.resume(); this.tweens.resumeAll();
    }
  },
  readTouch() {
    const held = [false, false, false];
    for (const p of this.input.manager.pointers) {
      let best = -1, min = Infinity;
      if (p.isDown && p.wasTouch) this.touch.forEach((o, i) => {
        if (!o.visible) return;
        const r = o.getBounds();
        let d = Math.hypot(Math.max(r.left - p.x, 0, p.x - r.right), Math.max(r.top - p.y, 0, p.y - r.bottom));
        if (d > (i === 2 ? 100 : 70)) return;
        if (i === p.btn) d -= 18;
        if (d < min) { min = d; best = i; }
      });
      p.btn = best;
      if (best >= 0) held[best] = true;
    }
    return held;
  }
});

// part3
const GROUND_Y = G, STEP = 1/60, GRAV = 1500, JUMP_V = 650, CAPACITY = 3, GOAL_DELIVERIES = 10;
let rainActive = false, running = true, shiftT = 0, delivered = 0, totalPendingCount = 0, lostRace = false;
let scene, P, mover, collisionSurfaces, shopsRT, customers, orders, popups;
const targetedCustomers = new Set();
const spawnParticle = (x, y, color) => scene.dust(x, y, color);
const finishShift = () => { running = false; lostRace = true; };
function recalcTargetedCustomers() {
  targetedCustomers.clear();
  for (const o of orders) targetedCustomers.add(o.target);
  for (const o of enemyOrders) targetedCustomers.add(o.target);
}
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
    if(targetedCustomers.has(c) || d < 600 || d > 2700) continue;
    if(enemyNav && enemyNav.reach.get(si * 16 + ci)) return true;
  }
  return false;
}
function enemyPickCustomer(shop, si){
  const list = [];
  for(let ci = 0; ci < customers.length; ci++){
    const c = customers[ci], d = Math.abs(c.x - shop.x);
    if(targetedCustomers.has(c) || d < 600 || d > 2700) continue;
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
    if(stompBounce()) enemy.stunT = 2;   // re-stomp restarts the freeze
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
  if(enemy.onGround && !jumped){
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
  if(nearX && nearY && enemy.pushCooldown <= 0){
    enemy.attackT = 0.5;
    const pushDir = Math.sign(P.x - enemy.x) || enemy.facing;
    P.vx = pushDir * 520;
    P.vy = Math.min(P.vy, -320);
    P.onGround = false; P.standOn = null;
    enemy.vx = -pushDir * 160;
    enemy.pushCooldown = 1.0;
    sfx.bump();
    for(let i = 0; i < 8; i++)
      spawnParticle((P.x + enemy.x) / 2, P.y - 40, '#ffcc66', 120);
  }
}


const FRAMES = {idle:[220,2,138,141,74,138], move:[143,227,139,137,71.5,134], wave0:[360,2,139,139,74,136], wave1:[2,227,139,138,75,135]};
Object.assign(Play.prototype, {
  rival() {
    scene = this;
    const atlas = this.textures.get('atlas');
    for (const [name, f] of Object.entries(FRAMES)) if (!atlas.has(name)) atlas.add(name, 0, f[0], f[1], f[2], f[3]);
    running = true; lostRace = false; shiftT = delivered = 0;
    const m = MOVER_SPEC;
    mover = {x:m.x, y:G - m.dy, w:m.w, dx:0};
    collisionSurfaces = [...PLAT_SPECS.map(p => ({x:p.x, y:G - p.dy, w:p.w})), mover,
      ...grounds.map(g => ({x:g.x, y:G, w:g.w, ground:true}))].sort((a, b) => a.x - b.x);
    shopsRT = this.shops.map(s => ({x:s.x, pending:{get length() { return s.pending; }, shift() { s.pending--; return {}; }}}));
    customers = this.customers;
    orders = [];
    popups = {push: p => this.popup(p.x, p.y, p.txt, p.c)};
    Object.assign(enemy, {active:false, nextSpawnAt:0, vx:0, vy:0, animT:0, attackT:0, pushCooldown:0});
    enemyResetRace();
    this.foe = this.add.image(0, 0, 'atlas', 'idle').setScale(.7671).setVisible(false);
  },
  stepRival(dt) {
    const b = this.player.body, y = b.bottom;
    shiftT = this.t; delivered = this.done;
    const x = b.x;
    mover.dx = this.mover.body.x - mover.x;
    mover.x = this.mover.body.x;
    orders = this.carry.map(o => ({target:o.to}));
    totalPendingCount = this.shops.reduce((n, s) => n + s.pending, 0);
    recalcTargetedCustomers();
    P = {x:this.player.x, y, prevY:b.prev.y + b.height, vx:b.velocity.x, vy:b.velocity.y, onGround:this.wasOn, standOn:null};
    updateEnemy(dt);
    if (P.hit) {
      b.position.y += P.y - y;
      b.setVelocity(P.vx, P.vy);
      this.wasOn = false; this.coyote = 0;
    }
  },
  drawRival() {
    const e = enemy;
    let name = 'idle';
    if (e.attackT > 0) name = Math.floor(e.animT * 8) % 2 ? 'wave1' : 'wave0';
    else if (!e.onGround || Math.abs(e.vx) > 25) name = 'move';
    const f = FRAMES[name];
    this.foe.setVisible(e.active).setFrame(name).setOrigin(f[4] / f[2], f[5] / f[3]).setPosition(e.x, e.y + 2)
      .setFlipX(e.facing < 0).setRotation(e.onGround ? 0 : Phaser.Math.Clamp(e.vy / 2600, -.22, .18) * e.facing);
  }
});

// part4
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

let paused = false;
const bumpSound = sfx.bump;
sfx.bump = () => { P.hit = true; bumpSound(); };
const best = () => +lsGet('gr_best') || 0;
const clock = t => `${t / 60 | 0}:${String(t % 60 | 0).padStart(2, '0')}`;
function setMuted(m) {
  muted = m; lsSet('gr_mute', m ? '1' : '0');
  [pickupMp3, startMp3, startMp3Alt, noOrdersMp3, fallMp3, rainMp3A, rainMp3B].forEach(a => a.muted = m);
  if (AC) (m ? AC.suspend() : AC.resume()).catch(() => {});
}
Object.assign(Play.prototype, {
  fx() {
    if (!this.textures.exists('dot')) {
      const c = this.textures.createCanvas('dot', 8, 8);
      c.context.fillStyle = '#fff'; c.context.beginPath(); c.context.arc(4, 4, 4, 0, 7); c.context.fill(); c.refresh();
    }
    this.dusts = {};
    this.dim = this.add.rectangle(W / 2, H / 2, W, H, 0x1c2a44).setScrollFactor(0).setDepth(7).setAlpha(0);
    this.rain = this.add.particles(0, 0, 'dot', {x:{min:0, max:1520}, y:-10, speedY:{min:600, max:800}, speedX:-110,
      scaleX:.25, scaleY:2, alpha:.6, tint:0xaecbff, lifespan:950, quantity:3, frequency:16, emitting:false}).setScrollFactor(0).setDepth(8);
    Object.assign(this, {rainAt:20 + Math.random() * 40, rainEnd:0, rainLevel:0, noneT:0, nonePlayed:false,
      exhaustT:0, soundT:0, animT:0, landT:0, airborne:false, counting:true});
    rainActive = paused = false;
    stopMp3();
    playMp3(Math.random() < .5 ? startMp3 : startMp3Alt);
    this.physics.pause();
    let n = 3;
    const label = this.add.text(W / 2, H / 2, '3\nGET READY!', {...style(56, '#ffc107'), align:'center'}).setOrigin(.5).setScrollFactor(0).setDepth(18);
    this.time.addEvent({delay:1000, repeat:2, callback:() => {
      if (--n) return label.setText(n + '\nGET READY!');
      label.destroy(); this.counting = false; this.physics.resume();
    }});
    this.events.once('shutdown', () => { rainActive = false; updateRainSound(); muteScooterSound(); });
  },
  dust(x, y, color) {
    const tint = color.startsWith('#') ? parseInt(color.slice(1), 16) : 0x5a5a5f;
    this.dusts[tint] ??= this.add.particles(0, 0, 'dot', {tint, speed:{min:15, max:70}, angle:{min:200, max:340},
      scale:{start:1, end:.3}, alpha:{start:.8, end:0}, lifespan:600, emitting:false}).setDepth(6);
    this.dusts[tint].emitParticleAt(x, y);
  },
  stepFx(dt, on) {
    const b = this.player.body, speed = Math.abs(b.velocity.x) / 340;
    if (!rainActive && this.t >= this.rainAt) {
      rainActive = true; this.rainEnd = this.t + 15 + Math.random() * 25;
      b.velocity.x *= .9;
      this.rain.start();
      playMp3(Math.random() < .5 ? rainMp3A : rainMp3B);
    }
    if (rainActive) {
      const ending = this.t >= this.rainEnd;
      this.rainLevel = Phaser.Math.Clamp(this.rainLevel + (ending ? -dt : dt) / 3, 0, 1);
      if (ending && !this.rainLevel) { rainActive = false; this.rain.stop(); this.rainAt = this.t + 35 + Math.random() * 70; }
    }
    this.dim.setAlpha(this.rainLevel * .3);
    updateRainSound();
    if (on && this.airborne) {
      sfx.land(); this.landT = .24;
      for (let i = 0; i < 8; i++) this.dust(this.player.x + Math.random() * 40 - 20, b.bottom, '#bfa87f');
    }
    this.airborne = !on;
    if (on && (this.exhaustT -= dt) <= 0) {
      this.exhaustT = speed > .05 ? .1 : .35;
      this.dust(this.player.x - 45 * this.facing, b.bottom - 14, 'gray');
    }
    if (this.boost > 0 && Math.random() < .5) this.dust(this.player.x - 25 * this.facing, b.bottom - 4, '#ffd54f');
    if (this.carry.length || this.shops.some(s => s.pending)) { this.noneT = 0; this.nonePlayed = false; }
    else if (!this.nonePlayed && (this.noneT += dt) >= 3) { playMp3(noOrdersMp3); this.nonePlayed = true; }
    if ((this.soundT -= dt) <= 0) { this.soundT = .05; updateScooterSound(speed, on); }
    this.animT += dt * (1 + speed * 1.6);
    this.landT -= dt;
  },
  animate() {
    const b = this.player.body, squash = Math.max(0, this.landT) / .24;
    const bob = this.airborne ? 0 : Math.abs(Math.sin(this.animT * 14)) * Math.min(1.5, Math.abs(b.velocity.x) / 100);
    this.sprite.y += 2 - bob;
    this.sprite.setScale(.4305 * (1 + .12 * squash), .4305 * (1 - .12 * squash))
      .setRotation(this.airborne ? Phaser.Math.Clamp(b.velocity.y / 2600, -.22, .18) * this.facing : 0);
  },
  saveBest() { if (!best() || this.t < best()) lsSet('gr_best', this.t.toFixed(1)); }
});

// art
function buildArt(scene) {
  if (scene.textures.exists('sky')) return;

  let ctx, camX = 0, W = 960, mover = {x:-9999, y:-99, w:0}, plats = PLAT_SPECS.map(p => ({x:p.x, y:G - p.dy, w:p.w}));
  const H = 540, GROUND_Y = G, shiftT = 0, MAX_SPD = 340, CAPACITY = 3, P = {vx:0, facing:1, animT:0}, enemy = P;
  const PARALLAX_REPS = [0, 2200, -2200], PLATS_MOVER = [], enemyOrders = [], customerOrdersMap = new Map(), cvs = {width:960};
  const customers = CUSTOMER_SPECS.map(c => ({x:c.x, y:G - c.dy}));
  const shopsRT = shops.map(s => ({x:s.x, pending:[]}));
  const theme = lsGet('gr_season') || 'winter';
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

function drawSky(){
  if(!skyGrad){
    skyGrad = ctx.createLinearGradient(0,0,0,H);
    skyGrad.addColorStop(0,seasonPal.sky[0]);
    skyGrad.addColorStop(0.72,seasonPal.sky[1]);
    skyGrad.addColorStop(1,seasonPal.sky[2]);
  }
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0,0,W,H);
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
  if (s.pending.length > 0) drawZoneFrame(s.x, y, 146, 156, 10, ZONE_YELLOW);
  ctx.fillStyle='#c0563b'; ctx.fillRect(s.x-70, y-150, 140, 150);
  ctx.strokeStyle='#7c3320'; ctx.lineWidth=3; ctx.strokeRect(s.x-70, y-150, 140, 150);
  ctx.fillStyle='#f5e9d5'; ctx.fillRect(s.x-50, y-95, 44, 60); ctx.fillRect(s.x+8, y-95, 44, 60);
  ctx.fillStyle='#5a3324'; ctx.fillRect(s.x-18, y-70, 36, 70);
  for(let i=0;i<7;i++){ ctx.fillStyle = i%2 ? '#f2f2f2' : '#d84b2f';
    ctx.fillRect(s.x-70+i*20, y-150, 20, 22); }
  snowCap(s.x-73, y-156, 146, 7);
  if (s.pending.length > 0) {
    drawZoneLabel('PICKUP', s.x, y, 168, ZONE_YELLOW);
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
function drawSantaHat(name, f){
  const h = HAT_POS[name];
  if(season !== 'winter' || !h) return;
  const w = h[2];
  // hat tail sway: lifts with speed, flutters at the same rate as the riding bob
  const c = name === 'ride' ? P : enemy;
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
const ATLAS = {"ride":{"x":2,"y":2,"w":216,"h":223,"ax":110.0,"ay":220,"s":0.4305},"idle":{"x":220,"y":2,"w":138,"h":141,"ax":74.0,"ay":138,"s":0.7671},"move":{"x":143,"y":227,"w":139,"h":137,"ax":71.5,"ay":134,"s":0.7671},"wave0":{"x":360,"y":2,"w":139,"h":139,"ax":74.0,"ay":136,"s":0.7671},"wave1":{"x":2,"y":227,"w":139,"h":138,"ax":75.0,"ay":135,"s":0.7671}};

  const bake = (key, w, h, draw) => {
    const t = scene.textures.createCanvas(key, w, h);
    ctx = t.context; draw(); t.refresh();
  };
  setSeason(theme);
  bake('sky', 960, H, () => { ctx.ellipse = () => {}; drawSky(); });
  bake('cloud', 100, 45, () => { ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.beginPath(); ctx.ellipse(46, 28, 46, 15, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.ellipse(70, 18, 30, 13, 0, 0, 7); ctx.fill(); });
  bake('flake', 8, 8, () => { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(4, 4, 4, 0, 7); ctx.fill(); });
  W = cvs.width = 2200;
  bake('far', 2200, H, () => drawParallax(bldFar, .15, G - 130));
  bake('near', 2200, H, () => drawParallax(bldNear, .4, G - 60));
  W = 1024;
  for (let i = 0; i * 1024 < WORLD_W; i++) bake('world' + i, 1024, H, () => {
    camX = i * 1024; ctx.translate(-camX, 0); drawStreetProps(); drawWorld();
  });
  camX = -1e6;
  const all = plats;
  plats = []; mover = {x:2, y:4, w:MOVER_SPEC.w};
  bake('mover', MOVER_SPEC.w + 4, 22, drawWorld);
  plats = all;
  for (const [key, bw, bh, rgb] of [['zshop', 146, 156, ZONE_YELLOW], ['zmine', 112, 131, ZONE_GREEN], ['zfoe', 112, 131, ZONE_RED]])
    bake(key, bw + 62, bh + 34, () => { ctx.translate(bw / 2 + 31, bh + 32); drawZoneFrame(0, 0, bw, bh, 10, rgb); });
  for (const [key, text, rgb] of [['lshop', 'PICKUP', ZONE_YELLOW], ['lmine', 'DROP-OFF', ZONE_GREEN], ['lfoe', 'VLADIMIR DROP-OFF', ZONE_RED]])
    bake(key, 180, 22, () => { ctx.translate(90, 26); drawZoneLabel(text, 0, 0, 0, rgb); });
  const atlas = scene.textures.get('atlas').getSourceImage();
  for (const [name, f] of Object.entries(ATLAS)) bake('hat_' + name, f.w, f.h + 60, () => {
    ctx.translate(f.ax, f.ay + 60); ctx.scale(1 / f.s, 1 / f.s); drawSantaHat(name, f);
  });
}
Object.assign(Play.prototype, {
  art() {
    buildArt(this);
    // hide the placeholder shapes; their physics bodies stay
    for (const o of this.children.list) if (o.type === 'Rectangle' || o.type === 'Arc' || o.text === '>>>>') o.setVisible(false);
    [...this.shops, ...this.customers].forEach(o => o.label.setAlpha(0));
    const fixed = key => this.add.image(0, 0, key).setOrigin(0).setScrollFactor(0).setDepth(-10);
    fixed('sky');
    this.layers = [['far', .15], ['near', .4]].map(([key, f]) =>
      ({f, s:this.add.tileSprite(0, 0, W, H, key).setOrigin(0).setScrollFactor(0).setDepth(-9)}));
    for (let i = 0; i * 1024 < WORLD_W; i++) this.add.image(i * 1024, 0, 'world' + i).setOrigin(0).setDepth(-5);
    this.moverArt = this.add.image(0, 0, 'mover').setOrigin(0).setDepth(-4);
    const zone = (key, x, y) => this.add.image(x, y + 2, key).setOrigin(.5, 1).setDepth(-6).setVisible(false);
    const tag = (key, x, y, h) => this.add.image(x, y - h - 26, key).setOrigin(.5, 0).setDepth(-3).setVisible(false);
    this.shopArt = this.shops.map(s => [zone('zshop', s.x, G), tag('lshop', s.x, G, 168)]);
    this.dropArt = this.customers.map(c => [zone('zmine', c.x, c.y), tag('lmine', c.x, c.y, 143), zone('zfoe', c.x, c.y), tag('lfoe', c.x, c.y, 165)]);
    this.hats = [this.add.image(0, 0, 'hat_ride'), this.add.image(0, 0, 'hat_idle').setVisible(false)];
    this.add.particles(0, 0, 'flake', {x:{min:0, max:1600}, y:-10, speedY:{min:35, max:80}, speedX:{min:-35, max:-10},
      scale:{min:.25, max:.7}, alpha:.8, lifespan:11000, frequency:120, advance:11000}).setScrollFactor(0).setDepth(5).setVisible((lsGet('gr_season') || 'winter') === 'winter');
  },
  paintArt() {
    const cam = this.cameras.main.scrollX;
    this.layers.forEach(l => l.s.tilePositionX = cam * l.f);
    this.moverArt.setPosition(this.mover.x - MOVER_SPEC.w / 2 - 2, this.mover.y - 14);
    const alpha = .85 + .15 * Math.sin(this.t * 4);
    this.shops.forEach((s, i) => this.shopArt[i].forEach(o => o.setVisible(s.pending > 0).setAlpha(alpha)));
    this.customers.forEach((c, i) => {
      const mine = this.carry.some(o => o.to === c), theirs = enemyOrders.some(o => o.target === c);
      this.dropArt[i].forEach((o, j) => o.setVisible(j < 2 ? mine : theirs).setAlpha(alpha));
    });
    const wear = (hat, sprite, name) => {
      const f = sprite.frame;
      hat.setTexture('hat_' + name).setOrigin(sprite.originX, (sprite.originY * f.height + 60) / (f.height + 60))
        .setPosition(sprite.x, sprite.y).setScale(sprite.scaleX, sprite.scaleY).setRotation(sprite.rotation)
        .setFlipX(sprite.flipX).setVisible(sprite.visible);
    };
    wear(this.hats[0], this.sprite, 'ride');
    if (this.foe) wear(this.hats[1], this.foe, this.foe.frame.name);
  }
});

// ui
const $ = id => document.getElementById(id);
let touches = [], resume = false;
for (const e of ['touchstart', 'touchmove', 'touchend', 'touchcancel'])
  addEventListener(e, ev => { touches = [...ev.touches]; }, {passive:true});
function show(id) {
  for (const s of ['startScreen', 'countdownScreen', 'pauseScreen', 'endScreen']) $(s).style.display = s !== id ? 'none' : s === 'startScreen' ? 'grid' : 'flex';
  const playing = id !== 'startScreen' && id !== 'endScreen';
  $('pauseBtn').style.display = playing ? '' : 'none';
  $('touchControls').style.display = playing && navigator.maxTouchPoints ? 'flex' : 'none';
  document.activeElement?.blur();
}
const scenes = () => globoGame.scene;
const playScene = () => scenes().getScene('play');
const startGame = () => { initAudio(); primeMp3(); scenes().getScene(scenes().isActive('play') ? 'play' : 'menu').scene.start('play'); };
const fullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch?.(() => {});
function refresh() {
  const season = lsGet('gr_season') || 'winter', fps = lsGet('gr_fps') === '60' ? '60' : 'max';
  document.documentElement.dataset.bg = season;
  document.querySelectorAll('[data-season]').forEach(b => b.classList.toggle('active', b.dataset.season === season));
  document.querySelectorAll('[data-fps]').forEach(b => b.classList.toggle('active', b.dataset.fps === fps));
  for (const [id, on] of [['sndToggle', !muted], ['fpsToggle', lsGet('gr_fpsvis') === '1']]) {
    $(id).textContent = on ? 'ON' : 'OFF'; $(id).classList.toggle('off', !on);
  }
}
function setSeasonChoice(name) {
  if (name === (lsGet('gr_season') || 'winter')) return;
  lsSet('gr_season', name); refresh();
  // drop the baked textures so they are redrawn in the new theme; a shift in progress restarts
  const t = globoGame.textures;
  t.getTextureKeys().filter(k => /^(sky|cloud|flake|far|near|world\d+|mover|[zl](shop|mine|foe)|hat_\w+)$/.test(k)).forEach(k => t.remove(k));
  if (scenes().isActive('play')) { $('settingsScreen').hidden = true; playScene().scene.restart(); }
}
function settings(open) {
  if (open && scenes().isActive('play') && !playScene().paused && !playScene().counting) { playScene().togglePause(); resume = true; }
  $('settingsScreen').hidden = !open;
  if (!open && resume) { resume = false; playScene().togglePause(); }
  refresh();
}
const on = (id, fn) => $(id)?.addEventListener('click', fn);
on('startBtn', startGame); on('playAgainBtn', startGame);
on('pauseBtn', () => playScene().togglePause()); on('resumeBtn', () => playScene().togglePause());
on('restartBtn', () => playScene().scene.restart()); on('menuBtn', () => playScene().scene.start('menu'));
on('fullScreenBtn', fullscreen); on('fsBtn', fullscreen);
on('settingsBtn', () => settings(true)); on('pauseSettingsBtn', () => settings(true)); on('settingsClose', () => settings(false));
on('sndToggle', () => { setMuted(!muted); refresh(); });
on('fpsToggle', () => { lsSet('gr_fpsvis', lsGet('gr_fpsvis') === '1' ? '0' : '1'); refresh(); });
on('settingsReset', () => { setMuted(false); lsSet('gr_fpsvis', '0'); setSeasonChoice('winter'); const capped = lsGet('gr_fps') === '60'; lsSet('gr_fps', 'max'); refresh(); if (capped) location.reload(); });
on('rotateSkipBtn', () => { $('rotateWarning').style.display = 'none'; });
document.querySelectorAll('[data-season]').forEach(b => b.onclick = () => setSeasonChoice(b.dataset.season));
document.querySelectorAll('[data-fps]').forEach(b => b.onclick = () => { if (!b.classList.contains('active')) { lsSet('gr_fps', b.dataset.fps); location.reload(); } });
addEventListener('keydown', e => {
  if (e.code === 'Escape') {
    if (!$('settingsScreen').hidden) settings(false);
    else if (scenes().isActive('play')) playScene().togglePause();
  } else if (scenes().isActive('menu') && $('settingsScreen').hidden && (e.code === 'Enter' || (e.code === 'KeyR' && $('endScreen').style.display === 'flex'))) {
    e.preventDefault(); startGame();
  }
});
setInterval(() => { $('fps').textContent = lsGet('gr_fpsvis') === '1' && window.globoGame ? Math.round(globoGame.loop.actualFps) + ' FPS' : ''; }, 500);
setTimeout(() => $('startScreen').classList.add('dimmed'), 50);
refresh(); setMuted(muted);

Menu.prototype.create = function () {
  $('settingsScreen').hidden = true;
  const s = this.scene.get('play');
  if (!(s.done >= 10 || lostRace)) return show('startScreen');
  const won = s.done >= 10;
  $('endScreen').querySelector('h1').textContent = won ? '🏁 SHIFT COMPLETE' : '🏁 VLADIMIR WINS';
  $('completionTime').textContent = clock(s.t);
  $('endSummary').textContent = `Delivered: ${s.done}/10 · Vladimir: ${enemyDelivered}/10` + (best() ? ` · Best: ${clock(best())}` : '');
  $('finalEarnings').textContent = `${s.money.toFixed(2)} zł`;
  $('averageEarnings').textContent = `${(s.done ? s.money / s.done : 0).toFixed(2)} zł`;
  show('endScreen');
};
const baseFx = Play.prototype.fx;
Play.prototype.fx = function () {
  this.time.paused = false;
  baseFx.call(this);
  this.children.list.at(-1).setVisible(false); // the plain canvas countdown
  show('countdownScreen');
  let n = 3;
  $('countdownNumber').textContent = n;
  this.time.addEvent({delay:1000, repeat:2, callback:() => { if (--n) $('countdownNumber').textContent = n; else show(); }});
  this.touch.forEach(o => o.setVisible(false));
  const fit = () => {
    this.children.list.find(o => o.texture?.key === 'sky')?.setDisplaySize(W, H);
    this.layers.forEach(l => l.s.setSize(W, H));
    this.dim.setPosition(W / 2, H / 2).setSize(W, H);
    this.cameras.main.setFollowOffset(-.08 * W, 0);
  };
  fit();
  this.scale.on('resize', fit);
  this.events.once('shutdown', () => this.scale.off('resize', fit));
};
Play.prototype.togglePause = function () {
  if (this.counting) return;
  this.paused = paused = !this.paused;
  muteScooterSound(); updateRainSound();
  this.input.keyboard.resetKeys();
  if (this.paused) { this.physics.pause(); this.tweens.pauseAll(); this.time.paused = true; show('pauseScreen'); }
  else { this.physics.resume(); this.tweens.resumeAll(); this.time.paused = false; show(); }
};
Play.prototype.readTouch = function () {
  const held = [false, false, false], els = ['btnLeft', 'btnRight', 'btnJump'].map($), seen = {};
  for (const t of touches) {
    let found = -1, min = Infinity;
    els.forEach((el, i) => {
      const r = el.getBoundingClientRect();
      let d = Math.hypot(Math.max(r.left - t.clientX, 0, t.clientX - r.right), Math.max(r.top - t.clientY, 0, t.clientY - r.bottom));
      if (!r.width || d > (i === 2 ? 100 : 70)) return;
      if (this.lastTouch?.[t.identifier] === i) d -= 18;
      if (d < min) { min = d; found = i; }
    });
    if (found >= 0) { held[found] = true; seen[t.identifier] = found; }
  }
  this.lastTouch = seen;
  els.forEach((el, i) => el.classList.toggle('pressed', held[i]));
  return held;
};
addEventListener('resize', () => { W = fitW(); window.globoGame?.scale.setGameSize(W, H); });

// gap
(() => { const hud = $('hud');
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
})();
const baseShow = show;
show = id => { baseShow(id); $('hud').style.display = id === 'startScreen' || id === 'endScreen' ? 'none' : 'block'; };
addEventListener('pointerdown', e => {
  if (e.pointerType !== 'touch') return;
  Promise.resolve(document.documentElement.requestFullscreen?.()).then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
}, {once:true});
const baseCreate = Play.prototype.create, baseStep = Play.prototype.step, baseUpdate = Play.prototype.update;
Play.prototype.create = function () {
  baseCreate.call(this);
  this.hud.setVisible(false);
  this.shops.forEach(s => { s.pending = 0; s.born = []; });
  for (let i = 0; i < 2; i++) Phaser.Utils.Array.GetRandom(this.shops.filter(s => s.pending < 2)).pending++;
  this.orderT = 8;
  this.padG = this.add.graphics().setDepth(-2);
  this.overG = this.add.graphics().setDepth(3);
  this.tags = [];
  this.clouds = [0, 1, 2, 3, 4].map(i => this.add.image(0, 55 + i % 3 * 38, 'cloud').setOrigin(.5).setScrollFactor(0).setDepth(-9.5));
};
Play.prototype.step = function (dt) {
  baseStep.call(this, dt);
  // uncollected orders expire after 90 s
  for (const s of this.shops) {
    if (!s.born) return;
    while (s.born.length < s.pending) s.born.push(this.t);
    while (s.born.length > s.pending) s.born.shift();
    while (s.born.length && this.t - s.born[0] >= 90) { s.born.shift(); s.pending--; }
  }
};
Play.prototype.update = function (...args) {
  baseUpdate.apply(this, args);
  const px = this.sprite.x, py = this.player.body.bottom, cam = this.cameras.main.scrollX, t = this.t, g = this.overG, b = this.player.body;
  setText('earnings', `${this.money.toFixed(2)} zł`);
  setText('delivered', `${this.done}/10`);
  setText('shiftTime', this.time2());
  for (const [bar, num, n] of [['rvYou', 'rvYouN', this.done], ['rvFoe', 'rvFoeN', enemyDelivered]]) {
    if ($(bar)) $(bar).style.width = n * 10 + '%';
    setText(num, `${n}/10`);
  }
  this.clouds.forEach((c, i) => c.x = (i * 260 - (cam * .05) % 400) % (W + 300) - 135);
  if (this.lock > 0) this.sprite.setAlpha(Math.floor(t * 8) % 2 ? .45 : .85); else this.sprite.setAlpha(1);
  if (!this.airborne && Math.abs(b.velocity.x) <= 15) this.sprite.y -= (Math.sin(t * 16) + 1) * .4;
  this.hats[0].setAlpha(this.sprite.alpha).setY(this.sprite.y);

  const pg = this.padG.clear(), dir = this.facing < 0 ? -1 : 1, lit = Math.floor(t * 6) % 4;
  for (const p of pads) {
    pg.fillStyle(0x383c43).fillRect(p.x, G - 5, p.w, 10).lineStyle(1, 0xc9ccd1).strokeRect(p.x, G - 5, p.w, 10);
    for (let i = 0; i < 4; i++) {
      const x = p.x + p.w / 4 * (i + .5);
      pg.lineStyle(3, (dir > 0 ? i : 3 - i) === lit ? 0xfcff57 : 0xd4d27b)
        .beginPath().moveTo(x - dir * 3, G - 3).lineTo(x + dir * 3, G).lineTo(x - dir * 3, G + 3).strokePath();
    }
  }
  g.clear();
  if (Math.abs(b.velocity.x) > 300) for (let i = 0; i < 4; i++) {
    const x = px - this.facing * (55 + (t * 600 + i * 37) % 45), y = py - 15 - i * 16;
    g.lineStyle(2, 0xffffff, .5).lineBetween(x, y, x - this.facing * 30, y);
  }
  const slots = (x, y, full, color) => {
    for (let i = 0; i < 3; i++) {
      const sx = x - 31 + i * 22, on = i < full;
      g.fillStyle(on ? color : 0x14161e, on ? .85 : .6).fillRoundedRect(sx, y - 135, 18, 18, 4)
        .lineStyle(1.5, on ? color : 0xffffff, on ? 1 : .3).strokeRoundedRect(sx, y - 135, 18, 18, 4);
    }
  };
  slots(px, py, this.carry.length, 0x7cfc90);
  if (enemy.active) {
    slots(enemy.x, enemy.y, enemyOrders.length, 0xff6b6b);
    if (enemy.stunT > 0) for (let i = 0; i < 3; i++) {
      const a = t * 6 + i * Math.PI * 2 / 3, x = enemy.x + Math.cos(a) * 28, y = enemy.y - 104 + Math.sin(a) * 7;
      g.fillStyle(0xffd54f).fillPoints(Array.from({length:10}, (_, k) => {
        const r = k % 2 ? 3 : 7, q = t * 9 + k * Math.PI / 5;
        return {x:x + Math.cos(q) * r, y:y + Math.sin(q) * r};
      }), true);
    }
    const sx = enemy.x - cam;
    if (sx < -10 || sx > W + 10) {
      const d = sx > W ? 1 : -1, x = cam + (d > 0 ? W - 38 : 38), y = Phaser.Math.Clamp(enemy.y - 45, 95, H - 150);
      g.fillStyle(0xe53935).fillTriangle(x + d * 14, y, x - d * 6, y - 10, x - d * 6, y + 10);
    }
  }
  // arrows to drop-offs and waiting pickups
  const goals = this.carry.filter(o => Math.abs(o.to.x - px) >= 150).map(o => ({x:o.to.x, y:o.to.y, label:'DROP', color:0x7cfc90}));
  if (this.carry.length < 3) this.shops.forEach(s => s.pending && goals.push({x:s.x, y:G, label:s.pending > 1 ? `PICKUP x${s.pending}` : 'PICKUP', color:0xffc107}));
  const stack = {};
  goals.forEach((o, n) => {
    const dx = o.x - px, side = Math.abs(dx) <= 90 ? 0 : Math.sign(dx), i = stack[side] = (stack[side] ?? -1) + 1;
    const bob = Math.sin(t * 5 + i * .7) * 3, x = side ? px + side * 72 : o.x, y = (side ? py - 115 - i * 29 : o.y - 135 - i * 27) + bob;
    g.fillStyle(o.color);
    if (side) g.fillTriangle(x + side * 14, y, x - side * 6, y - 10, x - side * 6, y + 10);
    else g.fillTriangle(x, y + 12, x - 10, y - 4, x + 10, y - 4);
    this.tags[n] ??= this.add.text(0, 0, '', style(11)).setOrigin(.5).setDepth(4);
    this.tags[n].setText(o.label).setPosition(x, y - 17).setVisible(true);
  });
  this.tags.slice(goals.length).forEach(o => o.setVisible(false));
};

// audit
const setText = (id, v) => { const el = $(id); if (el && el.textContent !== v) el.textContent = v; };
const settingsOpen = () => !$('settingsScreen').hidden;
const prevCreate = Play.prototype.create, prevStep = Play.prototype.step, prevUpdate = Play.prototype.update,
  prevPause = Play.prototype.togglePause;
Play.prototype.create = function () {
  this.over = false;
  prevCreate.call(this);
  this.hud.setText = () => this.hud; // hidden canvas HUD: skip its texture redraws
  this.input.keyboard.off('keydown-R');
  this.input.keyboard.on('keydown-R', e => e.repeat || settingsOpen() || this.scene.restart());
};
// several fixed physics steps can run in one frame: end the shift only once
Play.prototype.step = function (dt) {
  if (this.over) return;
  prevStep.call(this, dt);
  if (this.done >= 10 || lostRace) { this.over = true; this.physics.pause(); }
};
Play.prototype.update = function (time, delta) {
  this.cameras.main.setLerp(1 - Math.exp(-8 * delta / 1000), 1);
  prevUpdate.call(this, time, delta);
};
Play.prototype.togglePause = function () {
  if (settingsOpen()) return;
  prevPause.call(this);
  for (const o of this.children.list) if (o.type === 'ParticleEmitter') this.paused ? o.pause() : o.resume();
};
const dropInput = () => { touches = []; };
addEventListener('blur', dropInput);
document.addEventListener('visibilitychange', () => { if (document.hidden) { dropInput(); stopMp3(); muteScooterSound(); } });

window.globoGame ??= new Phaser.Game({
  fps: {limit: localStorage.getItem('gr_fps') === '60' ? 60 : 0},
  type: location.protocol === 'file:' ? Phaser.CANVAS : Phaser.AUTO,
  parent: 'game', width: W, height: H,
  scale: {mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH},
  physics: {default:'arcade', arcade:{gravity:{x:0, y:1500}, fps:60}},
  loader: {imageLoadType:'HTMLImageElement'}, audio: {noAudio:true},
  scene: [Menu, Play]
});
