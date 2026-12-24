#!/usr/bin/env python3
import sys
from pathlib import Path

JS = r"""/* Globo Rush P2P multiplayer (Trystero) */
(() => {
'use strict';
const LIB = 'https://esm.run/trystero@0.27.0';
const APP_ID = 'globo-rush-p2p-race-v1';
const COLORS = ['#4fc3f7', '#ba68c8', '#ffb74d', '#81c784'];
const $ = id => document.getElementById(id);
const peers = new Map();
let room = null, acts = null, code = '', isHost = false, race = 0, result = null, busy = false, timer = 0;

const css = document.createElement('style');
css.textContent = `
#mpOpen{position:absolute;left:50%;bottom:max(10px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:5;padding:9px 22px;font-size:15px}
#mpScreen{position:fixed;inset:0;z-index:40;display:none;align-items:center;justify-content:center;background:rgba(8,10,16,.82);color:#fff;touch-action:pan-y;overflow:auto}
#mpBox{width:min(360px,92vw);max-height:94vh;overflow:auto;display:flex;flex-direction:column;gap:8px;text-align:center}
#mpBox input{padding:10px;border-radius:10px;border:2px solid #FFC107;background:#161a2b;color:#fff;font-size:16px;text-align:center;user-select:text;-webkit-user-select:text}
#mpBox button{padding:9px 16px;font-size:15px}
#mpList div{padding:2px;font-weight:700}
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

const openBtn = el('button', {id:'mpOpen', textContent:'Multiplayer'}, $('startScreen'));
const screenEl = el('div', {id:'mpScreen'}, document.body);
const box = el('div', {id:'mpBox'}, screenEl);
el('h2', {textContent:'Online race'}, box);
const setup = el('div', {}, box);
setup.style.cssText = 'display:flex;flex-direction:column;gap:8px';
const nameIn = el('input', {placeholder:'Your name', maxLength:16}, setup);
const createBtn = el('button', {textContent:'Create room'}, setup);
const codeIn = el('input', {placeholder:'Room code', maxLength:5, autocapitalize:'characters'}, setup);
const joinBtn = el('button', {textContent:'Join room'}, setup);
const lobby = el('div', {}, box);
lobby.style.cssText = 'display:none;flex-direction:column;gap:8px';
const title = el('h3', {}, lobby);
title.style.cssText = 'user-select:text;-webkit-user-select:text';
const list = el('div', {id:'mpList'}, lobby);
const startRace = el('button', {textContent:'Start race'}, lobby);
const leaveBtn = el('button', {textContent:'Leave room', className:'ghost'}, lobby);
const status = el('div', {}, box);
const closeBtn = el('button', {textContent:'Close', className:'ghost'}, box);
const hud = el('div', {id:'mpHud'}, $('hud'));
const backBtn = el('button', {id:'mpBack', textContent:'Back to lobby'}, $('endScreen'));

try { nameIn.value = localStorage.getItem('gr_mpname') || ''; } catch(e) {}
// typing must not drive the game
screenEl.addEventListener('keydown', e => e.stopPropagation());

const myName = () => nameIn.value.trim().slice(0, 16) || 'Rider';
const show = () => { screenEl.style.display = 'flex'; refresh(); };
const hide = () => { screenEl.style.display = 'none'; };

function packet(){
  return { n:myName(), h:isHost, r:race, x:P.x, y:P.y, f:P.facing, d:delivered,
           on:$('startScreen').style.display === 'none' };
}
function send(action, data, target){
  if(!acts) return;
  acts[action].send(data, target ? {target} : undefined).catch(err => console.warn('mp send', err));
}

function refresh(){
  setup.style.display = room ? 'none' : 'flex';
  lobby.style.display = room ? 'flex' : 'none';
  if(!room) return;
  title.textContent = 'Room code: ' + code;
  const rows = [myName() + ' (you)' + (isHost ? ' - host' : '')];
  for(const q of peers.values()) rows.push(q.n + (q.h ? ' - host' : ''));
  list.replaceChildren(...rows.map(t => el('div', {textContent:t})));
  startRace.style.display = isHost ? '' : 'none';
  startRace.disabled = !peers.size;
  const hasHost = isHost || [...peers.values()].some(q => q.h);
  status.textContent = !peers.size ? 'Waiting for players...'
    : isHost ? '' : hasHost ? 'Waiting for the host to start...' : 'Host is not in the room.';
}

function updateHud(){
  const rows = [[myName(), delivered, '#7CFC90']];
  let i = 0;
  for(const q of peers.values()) rows.push([q.n, q.d, COLORS[i++ % COLORS.length]]);
  hud.replaceChildren(...rows.map(([n, d, color]) => {
    const row = el('div', {textContent: n + '  ' + d + '/10'});
    row.style.color = color;
    return row;
  }));
}

function addPeer(id){
  if(!peers.has(id)) peers.set(id, {n:'Rider', h:false, r:0, x:150, y:0, sx:null, sy:0, f:1, d:0, on:false});
  return peers.get(id);
}

async function enter(roomCode, host){
  if(room || busy) return;
  if(!window.isSecureContext){ status.textContent = 'Open the game via http://localhost or https.'; return; }
  busy = true;
  status.textContent = 'Connecting...';
  try {
    const { joinRoom } = await import(LIB);
    room = joinRoom({appId:APP_ID}, roomCode);
    code = roomCode; isHost = host; race = 0; result = null;
    acts = { pos:room.makeAction('pos'), start:room.makeAction('start'), win:room.makeAction('win') };
    acts.pos.onMessage((m, {peerId}) => {
      if(!m || !Number.isFinite(m.x) || !Number.isFinite(m.y)) return;
      const q = addPeer(peerId);
      const changed = q.n !== String(m.n).slice(0, 16) || q.h !== !!m.h;
      Object.assign(q, { n:String(m.n).slice(0, 16), h:!!m.h, r:Number(m.r) || 0, x:m.x, y:m.y,
                         f:m.f < 0 ? -1 : 1, d:Number(m.d) || 0, on:!!m.on });
      if(changed) refresh();
    });
    acts.start.onMessage((m, {peerId}) => {
      const q = peers.get(peerId);
      if(q && q.h && m && Number.isFinite(m.r)) begin(m.r);
    });
    acts.win.onMessage((m, {peerId}) => {
      const q = peers.get(peerId);
      if(q && m && m.r === race && Number.isFinite(m.t)) lose(q.n, m.t);
    });
    room.onPeerJoin(({peerId}) => { addPeer(peerId); send('pos', packet(), peerId); refresh(); });
    room.onPeerLeave(({peerId}) => { peers.delete(peerId); refresh(); });
    document.body.classList.add('mp-on');
    MP.active = true;
    try { localStorage.setItem('gr_mpname', myName()); } catch(e) {}
    timer = setInterval(() => { send('pos', packet()); updateHud(); }, 66);
    refresh();
  } catch(err) {
    console.error(err);
    if(room) leave();
    status.textContent = 'Could not connect: ' + err.message;
  } finally {
    busy = false;
  }
}

function leave(){
  clearInterval(timer);
  if(room) Promise.resolve(room.leave()).catch(() => {});
  room = null; acts = null; code = ''; isHost = false; race = 0; result = null;
  peers.clear();
  MP.active = false;
  document.body.classList.remove('mp-on');
  status.textContent = '';
  refresh();
}

function begin(id){
  race = id; result = null;
  for(const q of peers.values()){ q.d = 0; q.sx = null; }
  hide();
  if(!$('settingsScreen').hidden) $('settingsClose').click();
  launch(id);
}

// the game keeps Start disabled until its assets are loaded
function launch(id){
  if(race !== id) return;
  if($('startBtn').disabled) setTimeout(() => launch(id), 200);
  else $('startBtn').click();   // runs the game's own countdown
}

function endText(head, label){
  setTimeout(() => {
    document.querySelector('#endScreen h1').textContent = head;
    document.querySelector('#endScreen .result-card > div').textContent = label;
    $('endSummary').textContent = 'You delivered ' + delivered + '/10';
  }, 0);
}

function lose(name, time){
  // near-simultaneous finishes: the shorter shift time wins
  if(result && time >= result.t) return;
  result = {t:time};
  if(running) finishShift('enemy');
  endText(name + ' WINS', name.toUpperCase() + ' FINISHED IN');
  setTimeout(() => { $('completionTime').textContent = formatTime(time); }, 0);
}

const MP = window.MP = {
  active: false,
  onFinish(winner){
    if(!this.active || winner === 'enemy') return;
    result = {t:shiftT};
    send('win', {r:race, t:shiftT});
    endText('YOU WIN!', 'YOU FINISHED IN');
  },
  draw(ctx, drawFrame){
    if(!this.active) return;
    let i = 0;
    for(const q of peers.values()){
      const color = COLORS[i++ % COLORS.length];
      if(!q.on || q.r !== race) continue;
      if(q.sx === null || Math.abs(q.x - q.sx) > 300){ q.sx = q.x; q.sy = q.y; }
      q.sx += (q.x - q.sx) * 0.3;
      q.sy += (q.y - q.sy) * 0.3;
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

openBtn.onclick = show;
closeBtn.onclick = hide;
leaveBtn.onclick = leave;
createBtn.onclick = () => {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  enter([...crypto.getRandomValues(new Uint8Array(5))].map(v => abc[v % abc.length]).join(''), true);
};
joinBtn.onclick = () => {
  const c = codeIn.value.trim().toUpperCase();
  if(c.length === 5) enter(c, false); else status.textContent = 'Enter the 5-character code.';
};
startRace.onclick = () => {
  if(!isHost || !peers.size) return;
  const id = Date.now();
  send('start', {r:id});
  begin(id);
};
backBtn.onclick = () => { $('menuBtn').click(); show(); };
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
]


def main():
    root = Path.cwd()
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


if __name__ == '__main__':
    main()