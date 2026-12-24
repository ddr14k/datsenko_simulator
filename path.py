#!/usr/bin/env python3
import json
import os
import sys
from pathlib import Path

JS = r"""/* Globo Rush P2P multiplayer (Trystero): host-authoritative race, throttled sync, auto-reconnect */
(() => {
'use strict';
const VER = '0.27.0';
const STRATEGIES = ['nostr', 'mqtt', 'torrent']; // joined in parallel: any one that works is enough
const APP_ID = 'globo-rush-p2p-race-v2';
const STUN = ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'];
const COLORS = ['#4fc3f7', '#ba68c8', '#ffb74d', '#81c784'];
const SEND_MS = 100, HEARTBEAT_MS = 1000, STALE_MS = 5000, DROP_MS = 30000;
const $ = id => document.getElementById(id);
const store = (s, k, v) => {
  try {
    if(v === undefined) return JSON.parse(window[s].getItem(k));
    window[s].setItem(k, JSON.stringify(v));
  } catch(e) { return null; }
};
const uid = store('sessionStorage', 'gr_uid') || Math.random().toString(36).slice(2, 10);
store('sessionStorage', 'gr_uid', uid);
const boot = Date.now();
const peers = new Map();
let links = [], code = '', isHost = false, gen = 0, seq = 0, lastSent = '', lastAt = 0;
let race = 0, finishT = 0, shown = false, hostState = null, decideAt = 0;
let lostSince = 0, hadLive = false, backoff = 1, busy = false, note = '';

const css = document.createElement('style');
css.textContent = `
#mpOpen{position:absolute;left:50%;bottom:max(10px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:5;padding:9px 22px;font-size:15px}
#mpScreen{position:fixed;inset:0;z-index:40;display:none;align-items:center;justify-content:center;background:rgba(8,10,16,.82);color:#fff;touch-action:pan-y;overflow:auto}
#mpBox{width:min(360px,92vw);max-height:94vh;overflow:auto;display:flex;flex-direction:column;gap:8px;text-align:center}
#mpBox input{padding:10px;border-radius:10px;border:2px solid #FFC107;background:#161a2b;color:#fff;font-size:16px;text-align:center;user-select:text;-webkit-user-select:text}
#mpBox button{padding:9px 16px;font-size:15px}
#mpList div{padding:2px;font-weight:700}
#mpStatus,#mpNet{font-size:12px;opacity:.85}
#mpHud{position:absolute;right:12px;top:calc(env(safe-area-inset-top,0px) + 72px);display:none;text-align:right;font:800 12px/1.5 sans-serif;text-shadow:0 0 3px #000,1px 1px 0 #000}
body.mp-on #rivalBar,body.mp-on #startBtn,body.mp-on #restartBtn,body.mp-on #playAgainBtn{display:none!important}
body.mp-on #mpHud{display:block}
#mpBack{display:none;margin-top:8px}
body.mp-on #mpBack{display:inline-block}`;
document.head.appendChild(css);

function el(tag, props, parent){
  const e = Object.assign(document.createElement(tag), props);
  if(parent) parent.appendChild(e);
  return e;
}
const column = 'display:flex;flex-direction:column;gap:8px';
const openBtn = el('button', {id:'mpOpen', textContent:'Multiplayer'}, $('startScreen'));
const screenEl = el('div', {id:'mpScreen'}, document.body);
const box = el('div', {id:'mpBox'}, screenEl);
el('h2', {textContent:'Online race'}, box);
const setup = el('div', {}, box);
setup.style.cssText = column;
const nameIn = el('input', {placeholder:'Your name', maxLength:16}, setup);
const createBtn = el('button', {textContent:'Create room'}, setup);
const codeIn = el('input', {placeholder:'Room code', maxLength:6, autocapitalize:'characters'}, setup);
const joinBtn = el('button', {textContent:'Join room'}, setup);
const lobby = el('div', {}, box);
lobby.style.cssText = column;
const title = el('h3', {}, lobby);
title.style.cssText = 'user-select:text;-webkit-user-select:text';
const list = el('div', {id:'mpList'}, lobby);
const startRace = el('button', {textContent:'Start race'}, lobby);
const retryBtn = el('button', {textContent:'Reconnect', className:'ghost'}, lobby);
const leaveBtn = el('button', {textContent:'Leave room', className:'ghost'}, lobby);
const status = el('div', {id:'mpStatus'}, box);
const net = el('div', {id:'mpNet'}, box);
const closeBtn = el('button', {textContent:'Close', className:'ghost'}, box);
const hud = el('div', {id:'mpHud'}, $('hud'));
const backBtn = el('button', {id:'mpBack', textContent:'Back to lobby'}, $('endScreen'));
nameIn.value = store('localStorage', 'gr_mpname') || '';
screenEl.addEventListener('keydown', e => e.stopPropagation()); // typing must not drive the game

const myName = () => nameIn.value.trim().slice(0, 16) || 'Rider';
const live = q => Date.now() - q.last < STALE_MS;
const gameReady = () => typeof P !== 'undefined' && !!$('startBtn').onclick && !$('startBtn').disabled;
const save = () => store('sessionStorage', 'gr_room', code ? {code, isHost, hostState} : null);
const show = () => { screenEl.style.display = 'flex'; refresh(); };
const hide = () => { screenEl.style.display = 'none'; };

function refresh(){
  setup.style.display = code ? 'none' : 'flex';
  lobby.style.display = code ? 'flex' : 'none';
  if(!code){ net.textContent = ''; status.textContent = note; return; }
  title.textContent = 'Room code: ' + code;
  const rows = [myName() + ' (you)' + (isHost ? ' - host' : '')];
  for(const q of peers.values()) rows.push(q.n + (q.h ? ' - host' : '') + (live(q) ? '' : ' - reconnecting...'));
  list.replaceChildren(...rows.map(t => el('div', {textContent:t})));
  const others = [...peers.values()].filter(live);
  startRace.style.display = isHost ? '' : 'none';
  startRace.disabled = !others.length || !gameReady();
  status.textContent = note || (!others.length ? 'Searching for players (can take up to 30 s)...'
    : isHost ? '' : others.some(q => q.h) ? 'Waiting for the host to start...' : 'Waiting for the host...');
  net.textContent = 'Signaling: ' + (links.map(l => l.name).join(', ') || 'connecting') +
    ' | TURN: ' + ((window.MP_TURN || []).length ? 'on' : 'off');
}

function updateHud(){
  const rows = [[myName(), delivered, '#7CFC90']];
  let i = 0;
  for(const q of peers.values()) rows.push([q.n + (live(q) ? '' : ' (lost)'), q.d, COLORS[i++ % COLORS.length]]);
  hud.replaceChildren(...rows.map(([n, d, color]) => {
    const row = el('div', {textContent: n + '  ' + d + '/10'});
    row.style.color = color;
    return row;
  }));
}

/* ---------- transport ---------- */
function connect(){
  const my = ++gen;
  const config = {
    appId: APP_ID,
    password: 'gr-' + code,
    rtcConfig: {iceServers: STUN.map(urls => ({urls}))},
    turnConfig: window.MP_TURN || []
  };
  let failed = 0;
  for(const name of STRATEGIES){
    import('https://esm.run/@trystero-p2p/' + name + '@' + VER).then(({joinRoom}) => {
      if(my !== gen) return;
      const room = joinRoom(config, code);
      const state = room.makeAction('s');
      state.onMessage(m => { if(my === gen) receive(m); });
      room.onPeerJoin(({peerId}) => { lastSent = ''; if(gameReady()) state.send(packet(), {target:peerId}).catch(() => {}); });
      room.onError(err => {
        console.warn('mp', name, err);
        if(err.code === 'handshake-failed') note = 'A direct connection failed. A TURN server may be required.';
      });
      links.push({name, room, state});
    }).catch(err => {
      console.warn('mp', name, err);
      if(my === gen && ++failed === STRATEGIES.length) note = 'Signaling is unreachable. Check the internet connection.';
    });
  }
}

async function disconnect(){
  gen++;
  const old = links;
  links = [];
  await Promise.allSettled(old.map(l => l.room.leave()));
}

async function rejoin(){
  if(!code || busy) return;
  busy = true;
  await disconnect();
  if(code) connect();
  busy = false;
}

function packet(){
  return { u:uid, b:boot, q:++seq, n:myName(), h:isHost, r:race, t:finishT,
           x:Math.round(P.x), y:Math.round(P.y), f:P.facing, d:delivered,
           on:$('startScreen').style.display === 'none', g:isHost ? hostState : null };
}

// send on change (max 10 Hz), otherwise a heartbeat
function broadcast(){
  const p = packet();
  const sig = JSON.stringify({...p, q:0});
  if(sig === lastSent && Date.now() - lastAt < HEARTBEAT_MS) return;
  lastSent = sig; lastAt = Date.now();
  for(const l of links) l.state.send(p).catch(err => console.warn('mp send', err));
}

function receive(m){
  if(!m || typeof m.u !== 'string' || m.u === uid || !Number.isFinite(m.x) || !Number.isFinite(m.y)) return;
  let q = peers.get(m.u);
  if(!q){
    if(peers.size >= 7) return;
    q = {b:0, q:0, sx:null, sy:0};
    peers.set(m.u, q);
  }
  // the same packet arrives once per strategy: keep only the newest
  if(m.b < q.b || (m.b === q.b && m.q <= q.q)) return;
  Object.assign(q, { b:m.b, q:m.q, n:String(m.n).slice(0, 16), h:!!m.h, r:Number(m.r) || 0, t:Number(m.t) || 0,
                     x:m.x, y:m.y, f:m.f < 0 ? -1 : 1, d:Number(m.d) || 0, on:!!m.on, last:Date.now() });
  if(q.h && !isHost) follow(m.g);
}

/* ---------- race state (the host is the authority) ---------- */
function follow(g){
  if(!g || !Number.isFinite(g.r) || !Array.isArray(g.m) || !g.m.includes(uid)) return;
  if(g.r !== race && !g.w && gameReady()) begin(g.r);
  if(g.r === race && g.w) applyWinner(g.w);
}

function referee(){
  const g = hostState;
  if(!g) return;
  if(!g.w){
    const done = [];
    if(race === g.r && finishT) done.push({u:uid, n:myName(), t:finishT});
    for(const [u, q] of peers) if(q.r === g.r && q.t > 0 && g.m.includes(u)) done.push({u, n:q.n, t:q.t});
    if(!done.length) return;
    decideAt = decideAt || Date.now() + 1000; // grace period for near-simultaneous finishes
    if(Date.now() < decideAt) return;
    g.w = done.sort((a, b) => a.t - b.t)[0];
    save();
  }
  if(race === g.r) applyWinner(g.w);
}

function begin(id){
  race = id; finishT = 0; shown = false; note = '';
  for(const q of peers.values()){ q.d = 0; q.sx = null; }
  hide();
  if(!$('settingsScreen').hidden) $('settingsClose').click();
  $('startBtn').click(); // the game's own countdown
}

function endText(head, label, time){
  setTimeout(() => {
    document.querySelector('#endScreen h1').textContent = head;
    document.querySelector('#endScreen .result-card > div').textContent = label;
    $('endSummary').textContent = 'You delivered ' + delivered + '/10';
    $('completionTime').textContent = formatTime(time);
  }, 0);
}

function applyWinner(w){
  if(shown || !w || !Number.isFinite(w.t)) return;
  shown = true;
  if(running) finishShift('enemy');
  const name = String(w.n).slice(0, 16);
  if(w.u === uid) endText('YOU WIN!', 'YOU FINISHED IN', w.t);
  else endText(name + ' WINS', name.toUpperCase() + ' FINISHED IN', w.t);
}

const MP = window.MP = {
  active: false,
  onFinish(winner){
    if(!this.active || winner === 'enemy') return;
    finishT = shiftT;
    if(!shown) endText('FINISHED', 'WAITING FOR THE HOST. YOUR TIME', shiftT);
  },
  draw(ctx, drawFrame){
    if(!this.active) return;
    let i = 0;
    for(const q of peers.values()){
      const color = COLORS[i++ % COLORS.length];
      if(!q.on || q.r !== race || !live(q)) continue;
      if(q.sx === null || Math.abs(q.x - q.sx) > 300){ q.sx = q.x; q.sy = q.y; }
      q.sx += (q.x - q.sx) * 0.2;
      q.sy += (q.y - q.sy) * 0.2;
      ctx.save();
      ctx.globalAlpha = 0.65;
      ctx.translate(q.sx, q.sy);
      ctx.save();
      ctx.scale(q.f, 1);
      drawFrame('ride', 0, 0, 1, 1);
      ctx.restore();
      ctx.globalAlpha = 1;
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#000';
      ctx.strokeText(q.n, 0, -108);
      ctx.fillStyle = color;
      ctx.fillText(q.n, 0, -108);
      ctx.restore();
    }
  }
};

/* ---------- room lifecycle ---------- */
function enter(roomCode, host, restored){
  if(code || busy) return;
  if(!window.isSecureContext){ note = 'Open the game via https or http://localhost.'; refresh(); return; }
  code = roomCode; isHost = host; hostState = restored || null;
  race = 0; finishT = 0; note = ''; lostSince = 0; hadLive = false; backoff = 1;
  store('localStorage', 'gr_mpname', myName());
  document.body.classList.add('mp-on');
  MP.active = true;
  save();
  connect();
  refresh();
}

function leave(){
  if($('startScreen').style.display === 'none') $('menuBtn').click();
  code = ''; isHost = false; hostState = null; race = 0; note = '';
  save();
  peers.clear();
  MP.active = false;
  document.body.classList.remove('mp-on');
  busy = true;
  disconnect().finally(() => { busy = false; refresh(); });
  refresh();
}

let ticks = 0;
setInterval(() => {
  if(!code || !gameReady() && !race) return;
  const now = Date.now();
  for(const [u, q] of peers) if(now - q.last > DROP_MS) peers.delete(u);
  if(isHost){
    referee();
    // a reloaded host resumes the race it was running
    if(hostState && !hostState.w && race !== hostState.r && gameReady()) begin(hostState.r);
  }
  broadcast();
  if([...peers.values()].some(live)){
    hadLive = true; lostSince = 0; backoff = 1;
    if(note.startsWith('Signaling')) note = '';
  } else {
    lostSince = lostSince || now;
    if(now - lostSince > (hadLive ? 8000 : 30000) * backoff){
      lostSince = now; backoff = Math.min(backoff * 2, 4);
      rejoin();
    }
  }
  if(++ticks % 5 === 0){ updateHud(); if(screenEl.style.display === 'flex') refresh(); }
}, SEND_MS);
addEventListener('online', rejoin);
addEventListener('pagehide', () => { for(const l of links) l.room.leave(); });
addEventListener('pageshow', e => { if(e.persisted) rejoin(); });

openBtn.onclick = show;
closeBtn.onclick = hide;
leaveBtn.onclick = leave;
retryBtn.onclick = () => { note = ''; rejoin(); };
createBtn.onclick = () => {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  enter([...crypto.getRandomValues(new Uint8Array(6))].map(v => abc[v % abc.length]).join(''), true);
};
joinBtn.onclick = () => {
  const c = codeIn.value.trim().toUpperCase();
  if(c.length === 6) return enter(c, false);
  note = 'Enter the 6-character code.';
  refresh();
};
startRace.onclick = () => {
  const others = [...peers].filter(([, q]) => live(q)).map(([u]) => u);
  if(!isHost || !others.length || !gameReady()) return;
  hostState = {r:Date.now(), m:[uid, ...others], w:null};
  decideAt = 0;
  save();
  begin(hostState.r);
};
backBtn.onclick = () => { $('menuBtn').click(); show(); };

// rejoin the same room after a page reload
const old = store('sessionStorage', 'gr_room');
if(old && old.code) enter(old.code, !!old.isHost, old.hostState);
})();
"""

# (files, anchor, replacement)
PATCHES = [
    (['src/engine/state.js', 'src/bundle.js'], "function finishShift(winner){\n",
     "function finishShift(winner){\n  if(running && globalThis.MP) globalThis.MP.onFinish(winner); // [MP]\n"),
    (['src/physics/physics.js', 'src/bundle.js'], "function updateEnemy(dt){\n",
     "function updateEnemy(dt){\n  if(globalThis.MP && globalThis.MP.active) return; // [MP]\n"),
    (['src/render/render.js', 'src/bundle.js'], "  drawRider();\n",
     "  if(globalThis.MP) globalThis.MP.draw(ctx, drawFrame); // [MP]\n  drawRider();\n"),
    (['src/ui/input.js', 'src/bundle.js'], "if(k==='r' && (running",
     "if(k==='r' && !(globalThis.MP && globalThis.MP.active) /* [MP] */ && (running"),
    (['index.html'], "</body>",
     '<script src="src/mp/multiplayer.js"></script>\n</body>'),
    (['index.html'], '<script src="src/mp/multiplayer.js"></script>',
     '<script src="src/mp/turn.js"></script>\n<script src="src/mp/multiplayer.js"></script>'),
]


def turn_config():
    urls = [u.strip() for u in os.environ.get('TURN_URL', '').split(',') if u.strip()]
    if not urls:
        return None
    user, password = os.environ.get('TURN_USER'), os.environ.get('TURN_PASS')
    if not user or not password:
        sys.exit('TURN_URL needs TURN_USER and TURN_PASS, nothing changed')
    return [{'urls': urls, 'username': user, 'credential': password}]


def main():
    root = Path.cwd()
    turn = turn_config()
    originals, patched = {}, {}
    for files, anchor, new in PATCHES:
        for name in files:
            if name not in patched:
                path = root / name
                if not path.is_file():
                    sys.exit(f'Missing {name}: run this in the game root directory')
                originals[name] = patched[name] = path.read_bytes().decode('utf-8')
            text = patched[name]
            crlf = '\r\n' in text
            old = anchor.replace('\n', '\r\n') if crlf else anchor
            rep = new.replace('\n', '\r\n') if crlf else new
            if rep in text:
                continue
            if text.count(old) != 1:
                sys.exit(f'{name}: expected one match for {anchor.strip()!r}, nothing changed')
            patched[name] = text.replace(old, rep)

    for name, text in patched.items():
        if text != originals[name]:
            backup = root / (name + '.premp.bak')
            if not backup.exists():
                backup.write_bytes(originals[name].encode('utf-8'))
            (root / name).write_bytes(text.encode('utf-8'))
            print('patched', name)

    target = root / 'src/mp/multiplayer.js'
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(JS, encoding='utf-8')
    print('written', target.relative_to(root))

    turn_file = target.with_name('turn.js')
    if turn is not None or not turn_file.exists():
        # these credentials are readable by anyone who can load the game
        turn_file.write_text(f'window.MP_TURN = {json.dumps(turn or [])};\n', encoding='utf-8')
    if 'turn:' not in turn_file.read_text(encoding='utf-8') and 'turns:' not in turn_file.read_text(encoding='utf-8'):
        print('TURN is off: players behind strict NAT/CGNAT may fail to connect.')
        print('Enable: TURN_URL="turn:host:3478,turns:host:5349" TURN_USER=u TURN_PASS=p python3 <this script>')
    print('Every player needs the patched game: serve this folder from an HTTPS static host.')


if __name__ == '__main__':
    main()