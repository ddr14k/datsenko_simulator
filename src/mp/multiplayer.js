/* Globo Rush P2P multiplayer (Trystero): host-authoritative race, throttled sync, auto-reconnect */
(() => {
'use strict';
const VER = '0.27.0';
const STRATEGIES = ['nostr', 'mqtt', 'torrent']; // joined in parallel: any one that works is enough
const APP_ID = 'globo-rush-p2p-race-v2';
const STUN = ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'];
const COLORS = ['#4fc3f7', '#ba68c8', '#ffb74d', '#81c784'];
const SEND_MS = 100, HEARTBEAT_MS = 1000, STALE_MS = 5000, DROP_MS = 30000;
const MQTT_LIB = ['https://cdn.jsdelivr.net/npm/mqtt@5.16.1/dist/mqtt.min.js', 'https://unpkg.com/mqtt@5.16.1/dist/mqtt.min.js'];
// public test brokers, used only to carry encrypted game state when WebRTC cannot connect
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081'];
const $ = id => document.getElementById(id);
const store = (s, k, v) => {
  try {
    if(v === undefined) return JSON.parse(window[s].getItem(k));
    window[s].setItem(k, JSON.stringify(v));
  } catch(e) { return null; }
};
const uid = store('sessionStorage', 'gr_uid') || Math.random().toString(36).slice(2, 10);
store('sessionStorage', 'gr_uid', uid);
const query = new URLSearchParams(location.search);
// URL settings survive reloads of the same tab
const setting = name => {
  const value = query.get(name);
  if(value !== null) store('sessionStorage', 'gr_q_' + name, value);
  return value !== null ? value : store('sessionStorage', 'gr_q_' + name) || '';
};
const csv = text => text.split(',').map(x => x.trim()).filter(Boolean);
const okRelay = url => /^wss:\/\/|^ws:\/\/(localhost|127\.0\.0\.1)[:/]/.test(url);
function relayUrls(){
  const mine = setting('relay');
  if(mine === 'off') return [];
  const list = mine ? csv(mine) : (window.MP_RELAY || []).length ? window.MP_RELAY : BROKERS;
  return list.filter(okRelay);
}
function queryTurn(){
  const urls = csv(setting('turn')).filter(u => /^turns?:/i.test(u));
  return urls.length ? [{urls, username:setting('turnuser'), credential:setting('turnpass')}] : [];
}
const boot = Date.now();
const peers = new Map();
let links = [], code = '', isHost = false, gen = 0, seq = 0, lastSent = '', lastAt = 0;
let race = 0, finishT = 0, shown = false, hostState = null, decideAt = 0;
let lostSince = 0, hadLive = false, backoff = 1, busy = false, note = '';

const css = document.createElement('style');
css.textContent = `/* [MP-UI] */
#mpScreen{position:fixed;z-index:60;display:none}
/* [MP-SETTINGS-UI] */
#mpBox input{box-sizing:border-box;min-width:0;width:150px;padding:8px 12px;border:none;border-radius:9px;background:transparent;color:#e8eaf0;font:800 13px/1 ui-monospace,monospace;text-align:center;user-select:text;-webkit-user-select:text}
#mpBox .set-label{text-align:left}
#mpCode{padding:8px 12px;color:#FFC107;font:800 13px/1 ui-monospace,monospace;letter-spacing:2px;user-select:text;-webkit-user-select:text}
#mpBox .settings-actions{flex-wrap:wrap}
#mpBox button{flex:none}
#mpBox button:disabled{opacity:.45;cursor:default}
#mpList div{padding:2px;text-align:left;color:#e8eaf0;font:600 15px/1.3 "Segoe UI",Arial,sans-serif}
#mpStatus{color:#9aa0ad;font:400 12px/1.3 "Segoe UI",Arial,sans-serif}
#mpStatus:empty{display:none}
#mpNet{font:11px/1.5 ui-monospace,monospace;text-align:left;white-space:pre-wrap;background:#262a35;border-radius:12px;padding:8px 10px;display:none}
body.mp-on #rivalBar,body.mp-on #startBtn,body.mp-on #restartBtn,body.mp-on #playAgainBtn,body.mp-on #stats .rv-row:has(#rvFoe){display:none!important}
body:not(.mp-on) .mp-row{display:none!important}
#stats .mp-row .rv-name{overflow:hidden;text-overflow:ellipsis}
#mpBack{display:none;margin-top:8px}
body.mp-on #mpBack{display:inline-block}`;
document.head.appendChild(css);

function el(tag, props, parent){
  const e = Object.assign(document.createElement(tag), props);
  if(parent) parent.appendChild(e);
  return e;
}
const column = 'display:flex;flex-direction:column;gap:16px';
const openBtn = el('button', {id:'mpOpen', textContent:'Multiplayer'}, $('startBottomHalf'));
const screenEl = el('div', {id:'mpScreen', className:'screen'}, document.body);
el('div', {className:'dim-overlay'}, screenEl);
const panel = el('div', {id:'mpBox', className:'settings-panel'}, screenEl);
const box = el('div', {className:'settings-scroll'}, panel);
el('h2', {textContent:'\u{1F310} Online race'}, box);
const setup = el('div', {}, box);
setup.style.cssText = column;
const row = label => {
  const r = el('div', {className:'set-row'}, setup);
  el('div', {className:'set-label', textContent:label}, r);
  return r;
};
const seg = parent => el('div', {className:'seg'}, parent);
const nameIn = el('input', {placeholder:'Your name', maxLength:16}, seg(row('Name')));
const createBtn = el('button', {textContent:'Create room', className:'btn-primary'});
const joinSeg = seg(row('Room code'));
const codeIn = el('input', {placeholder:'Room code', maxLength:6, autocapitalize:'characters'}, joinSeg);
const joinBtn = el('button', {textContent:'JOIN', className:'seg-btn active'}, joinSeg);
codeIn.style.width = '110px';
/* [CHAR-PICK] */
let char = (store('sessionStorage', 'gr_char') || store('localStorage', 'gr_char')) === 'vlad' ? 'vlad' : 'dan';
const charRow = el('div', {className:'set-row'}, box);
el('div', {className:'set-label', textContent:'Character'}, charRow);
const charSeg = el('div', {className:'seg'}, charRow);
const charBtns = [['dan', 'DAN'], ['vlad', 'VLADIMIR X']].map(([id, label]) => {
  const b = el('button', {type:'button', textContent:label, className:'seg-btn'}, charSeg);
  const mark = () => { b.classList.toggle('active', char === id); b.setAttribute('aria-pressed', String(char === id)); };
  b.onclick = () => {
    char = id;
    store('sessionStorage', 'gr_char', id); store('localStorage', 'gr_char', id);
    charBtns.forEach(m => m());
  };
  return mark;
});
charBtns.forEach(m => m());
const lobby = el('div', {}, box);
lobby.style.cssText = column;
const lobbyRow = label => {
  const r = el('div', {className:'set-row'}, lobby);
  el('div', {className:'set-label', textContent:label}, r);
  return seg(r);
};
const title = el('div', {id:'mpCode'}, lobbyRow('Room code'));
const linkBtn = el('button', {textContent:'COPY', className:'seg-btn active'}, lobbyRow('Invite link'));
const retryBtn = el('button', {textContent:'RECONNECT', className:'seg-btn active'}, lobbyRow('Connection'));
const list = el('div', {id:'mpList'}, lobby);
const startRace = el('button', {textContent:'Start race', className:'btn-primary'});
const leaveBtn = el('button', {textContent:'Leave room', className:'btn-ghost'});
const status = el('div', {id:'mpStatus'}, box);
const net = el('div', {id:'mpNet'}, box);
const actions = el('div', {className:'settings-actions'}, box);
const closeBtn = el('button', {textContent:'Close', className:'btn-ghost'}, actions);
actions.append(leaveBtn, createBtn, startRace);
const backBtn = el('button', {id:'mpBack', textContent:'Back to lobby'}, $('endScreen'));
/* [MP-NAME] */
const readName = () => {
  try {
    const hit = document.cookie.match(/(?:^|;\s*)gr_mpname=([^;]*)/);
    if(hit) return decodeURIComponent(hit[1]).slice(0, 16);
  } catch(e) {}
  return location.protocol === 'file:' ? store('localStorage', 'gr_mpname') || '' : '';
};
const saveName = () => {
  const name = nameIn.value.trim().slice(0, 16);
  document.cookie = 'gr_mpname=' + encodeURIComponent(name) + '; path=/; SameSite=Lax; max-age=' + (name ? 31536000 : 0);
  if(location.protocol === 'file:') store('localStorage', 'gr_mpname', name);
};
nameIn.value = readName();
nameIn.addEventListener('input', saveName);
// modal events must not reach the game's window handlers (they block focus, typing and paste)
for(const type of ['pointerdown', 'touchstart', 'keydown', 'contextmenu'])
  screenEl.addEventListener(type, e => e.stopPropagation());

const myName = () => nameIn.value.trim().slice(0, 16) || 'Rider';
const fresh = at => Date.now() - at < STALE_MS;
const live = q => fresh(q.last);
const route = q => fresh(q.p2pAt) ? 'P2P' : fresh(q.relayAt) ? 'WS relay' : 'reconnecting';
const gameReady = () => typeof P !== 'undefined' && !!$('startBtn').onclick && !$('startBtn').disabled;
const save = () => store('sessionStorage', 'gr_room', code ? {code, isHost, hostState} : null);
const show = () => { screenEl.style.display = 'flex'; refresh(); };
const hide = () => { screenEl.style.display = 'none'; };

function refresh(){
  setup.style.display = code ? 'none' : 'flex';
  lobby.style.display = code ? 'flex' : 'none';
  net.style.display = code ? 'block' : 'none';
  createBtn.style.display = code ? 'none' : '';
  leaveBtn.style.display = code ? '' : 'none';
  if(!code) startRace.style.display = 'none';
  if(!code){ status.textContent = note; return; }
  title.textContent = code;
  const rows = [myName() + ' (you)' + (isHost ? ' - host' : '')];
  for(const q of peers.values()) rows.push(q.n + (q.h ? ' - host' : '') + ' - ' + route(q));
  list.replaceChildren(...rows.map(t => el('div', {textContent:t})));
  const others = [...peers.values()].filter(live);
  startRace.style.display = isHost ? '' : 'none';
  startRace.disabled = !others.length || !gameReady();
  status.textContent = note || (!others.length ? 'Searching for players (can take up to 30 s)...'
    : isHost ? '' : others.some(q => q.h) ? 'Waiting for the host to start...' : 'Waiting for the host...');
  renderDiag();
}

function updateHud(){
  const stats = $('stats');
  const old = stats.querySelectorAll('.mp-row');
  let i = 0;
  const rows = [...peers.values()].map(q => {
    const color = COLORS[i++ % COLORS.length];
    const line = el('div', {className:'rv-row mp-row'});
    line.style.opacity = live(q) ? 1 : 0.5;
    el('span', {className:'rv-name', textContent:q.n}, line);
    const fill = el('i', {className:'rv-fill'}, el('div', {className:'rv-track'}, line));
    fill.style.cssText = 'width:' + Math.min(100, q.d * 10) + '%;background:' + color;
    el('b', {className:'rv-num', textContent:Math.min(q.d, 10) + '/10'}, line);
    return line;
  });
  old.forEach(line => line.remove());
  stats.append(...rows);
  if(old.length !== rows.length && window.fitHud) window.fitHud();
}

/* ---------- diagnostics ---------- */
const events = [], signal = {}, peerStats = new Map();
let ice = 'not checked', turnList = [], turnCache = [], turnAt = 0;

function log(text){
  if(events.length && events[events.length - 1].text === text) return;
  events.push({text, at:new Date().toLocaleTimeString()});
  if(events.length > 5) events.shift();
  console.warn('mp', text);
}

const ERRORS = {
  'peer-connect-failed': 'ICE failed, no network path to a peer',
  'handshake-failed': 'peer handshake failed',
  'decrypt-failed': 'room code mismatch with a peer',
  'relay-failed': 'all signaling relays failed',
  'peer-error': 'peer connection error',
  'room-full': 'room is full'
};

function renderDiag(){
  const lines = ['Internet: ' + (navigator.onLine ? 'online' : 'OFFLINE')];
  for(const name of STRATEGIES){
    const s = signal[name] || {state:'loading'};
    let text = s.state;
    if(s.sockets){
      const all = Object.values(s.sockets() || {});
      text = all.filter(w => w.readyState === 1).length + '/' + all.length + ' relays open';
    }
    lines.push('Signaling ' + name + ': ' + text);
  }
  lines.push('ICE: ' + ice);
  for(const [u, q] of peers){
    const info = fresh(q.p2pAt) && peerStats.get(u);
    lines.push('Peer ' + q.n + ': ' + route(q) + (info ? ', ' + info : ''));
  }
  if(!relayUrls().length) lines.push('WS relay: off');
  for(const r of relays) lines.push('WS relay ' + r.host + ': ' + r.state);
  for(const e of events) lines.push(e.at + ' ' + e.text);
  net.textContent = lines.join('\n');
}

// gathers candidates once to show whether STUN and TURN answer from this network
async function probe(iceServers, my){
  const found = new Set(), errors = new Set();
  const hasTurn = turnList.length > 0;
  try {
    const pc = new RTCPeerConnection({iceServers});
    pc.createDataChannel('probe');
    const done = new Promise(resolve => {
      pc.onicecandidate = e => {
        if(!e.candidate) return resolve();
        const type = / typ (\w+)/.exec(e.candidate.candidate);
        if(type) found.add(type[1]);
      };
      pc.onicecandidateerror = e => errors.add(e.errorCode);
      setTimeout(resolve, 8000);
    });
    ice = 'checking...';
    await pc.setLocalDescription(await pc.createOffer());
    await done;
    pc.close();
    if(my !== gen) return;
    ice = 'STUN ' + (found.has('srflx') ? 'ok' : 'no answer') +
      ', TURN ' + (!hasTurn ? 'not configured' : found.has('relay') ? 'ok' : 'FAILED') +
      (errors.size && hasTurn && !found.has('relay') ? ' (error ' + [...errors].join(', ') + ')' : '');
  } catch(err) {
    ice = 'error: ' + err.message;
  }
}

async function pollPeers(){
  for(const l of links){
    let connected = {};
    try { connected = l.room.getPeers(); } catch(e) { continue; }
    for(const [peerId, info] of Object.entries(connected)){
      const u = l.ids.get(peerId), pc = info.connection;
      if(!u || !pc) continue;
      try {
        const stats = await pc.getStats();
        let pair = null;
        stats.forEach(r => { if(r.type === 'transport' && r.selectedCandidatePairId) pair = stats.get(r.selectedCandidatePairId); });
        if(!pair) stats.forEach(r => { if(r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded') pair = r; });
        const relayed = pair && [pair.localCandidateId, pair.remoteCandidateId].some(id => stats.get(id)?.candidateType === 'relay');
        const rtt = pair && pair.currentRoundTripTime;
        peerStats.set(u, 'ICE ' + pc.iceConnectionState + (pair ? (relayed ? ', relayed' : ', direct') : '') +
          (rtt ? ', ' + Math.round(rtt * 1000) + ' ms' : ''));
      } catch(e) {}
    }
  }
}

/* ---------- transport ---------- */
async function loadTurn(){
  const fixed = (window.MP_TURN || []).concat(queryTurn());
  const api = setting('turnapi') || window.MP_TURN_API;
  if(!api || !api.startsWith('https://')) return fixed;
  if(turnCache.length && Date.now() - turnAt < 600000) return fixed.concat(turnCache);
  try {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 6000);
    const res = await fetch(api, {signal:abort.signal});
    clearTimeout(timer);
    if(!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    const servers = (Array.isArray(data) ? data : [].concat(data.iceServers || []))
      .filter(s => [].concat(s.urls || []).some(u => /^turns?:/i.test(u)));
    if(!servers.length) throw new Error('no TURN servers in the response');
    turnCache = servers; turnAt = Date.now();
    return fixed.concat(servers);
  } catch(err) {
    log('TURN API failed: ' + err.message);
    return fixed;
  }
}

/* ---------- WebSocket relay fallback (MQTT over WSS, AES-GCM encrypted) ---------- */
let relays = [], relayKey = null, relayTopic = '', relayGen = 0, relaySig = '', relayLast = 0, mqttLoading = null;

function addScript(src){
  return new Promise((ok, no) => {
    const tag = el('script', {src, onload:ok, onerror:() => { tag.remove(); no(new Error('cannot load ' + src)); }}, document.head);
  });
}

function loadMqtt(){
  if(window.mqtt) return Promise.resolve();
  mqttLoading = mqttLoading || addScript(MQTT_LIB[0]).catch(() => addScript(MQTT_LIB[1]))
    .catch(err => { mqttLoading = null; throw err; });
  return mqttLoading;
}

async function startRelay(){
  stopRelay();
  const my = relayGen, urls = relayUrls();
  if(!urls.length) return;
  try {
    const bytes = text => new TextEncoder().encode(text);
    await loadMqtt();
    const base = await crypto.subtle.importKey('raw', bytes(code), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({name:'PBKDF2', salt:bytes(APP_ID), iterations:100000, hash:'SHA-256'},
      base, {name:'AES-GCM', length:256}, false, ['encrypt', 'decrypt']);
    const hash = await crypto.subtle.digest('SHA-256', bytes(APP_ID + ':' + code));
    if(my !== relayGen) return;
    relayKey = key;
    relayTopic = 'globorush/' + [...new Uint8Array(hash)].slice(0, 16).map(v => v.toString(16).padStart(2, '0')).join('');
    for(const url of urls){
      const client = window.mqtt.connect(url, {clientId:'gr_' + Math.random().toString(36).slice(2, 12),
        clean:true, reconnectPeriod:3000, connectTimeout:8000});
      const relay = {client, host:url.split('/')[2], state:'connecting'};
      client.on('connect', () => { relay.state = 'open'; client.subscribe(relayTopic); relaySig = ''; });
      client.on('close', () => { relay.state = 'closed, retrying'; });
      client.on('error', err => log('relay ' + relay.host + ': ' + err.message));
      client.on('message', async (topic, payload) => {
        try {
          const raw = Uint8Array.from(atob(payload.toString()), c => c.charCodeAt(0));
          const plain = await crypto.subtle.decrypt({name:'AES-GCM', iv:raw.slice(0, 12)}, key, raw.slice(12));
          if(my === relayGen) receive(JSON.parse(new TextDecoder().decode(plain)), 'relay');
        } catch(e) {} // foreign or damaged message
      });
      relays.push(relay);
    }
  } catch(err) {
    log('WS relay failed: ' + err.message);
  }
}

function stopRelay(){
  relayGen++;
  for(const r of relays) r.client.end(true);
  relays = [];
}

async function relaySend(p){
  const open = relays.filter(r => r.state === 'open');
  if(!open.length) return;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM', iv}, relayKey, new TextEncoder().encode(JSON.stringify(p))));
  const text = btoa(String.fromCharCode(...iv, ...data));
  for(const r of open) r.client.publish(relayTopic, text);
}

// second CDN is used when the first one is blocked or down
async function loadStrategy(name){
  const pkg = '@trystero-p2p/' + name + '@' + VER;
  const retry = gen > 1 ? '?retry=' + gen : '';
  try { return await import('https://esm.run/' + pkg + retry); }
  catch(e) { return await import('https://cdn.jsdelivr.net/npm/' + pkg + '/+esm' + retry); }
}

async function connect(){
  const my = ++gen;
  for(const name of STRATEGIES) signal[name] = {state:'loading'};
  turnList = await loadTurn();
  if(my !== gen) return;
  const iceServers = STUN.map(urls => ({urls})).concat(turnList);
  const config = {appId: APP_ID, password: 'gr-' + code, rtcConfig: {iceServers}};
  probe(iceServers, my);
  let failed = 0;
  for(const name of STRATEGIES){
    loadStrategy(name).then(mod => {
      if(my !== gen) return;
      const room = mod.joinRoom(config, code);
      const state = room.makeAction('s');
      const link = {name, room, state, ids:new Map()};
      state.onMessage((m, ctx) => {
        if(my !== gen || !m) return;
        link.ids.set(ctx.peerId, m.u);
        receive(m, 'p2p');
      });
      room.onPeerJoin(({peerId}) => {
        log('peer link up via ' + name);
        lastSent = '';
        if(gameReady()) state.send(packet(), {target:peerId}).catch(() => {});
      });
      room.onPeerLeave(({peerId}) => { link.ids.delete(peerId); log('peer link lost via ' + name); });
      room.onError(err => {
        const text = (ERRORS[err.code] || err.code || 'error') + ' (' + name + ')';
        log(text);
        if(err.code === 'peer-connect-failed')
          note = relayUrls().length ? 'Direct connection failed. Using the WebSocket relay.' : 'Direct connection failed. Add a TURN server.';
      });
      signal[name] = {state:'joined', sockets:mod.getRelaySockets};
      links.push(link);
    }).catch(err => {
      if(my !== gen) return;
      signal[name] = {state:'failed'};
      log(name + ' failed: ' + err.message);
      if(++failed === STRATEGIES.length) note = 'Signaling is unreachable. Check the internet connection.';
    });
  }
}

async function disconnect(){
  gen++;
  const old = links;
  links = [];
  peerStats.clear();
  await Promise.allSettled(old.map(l => l.room.leave()));
}

async function rejoin(){
  if(!code || busy) return;
  busy = true;
  log('reconnecting');
  await disconnect();
  if(code && !relays.length) startRelay();
  if(code) await connect();
  busy = false;
}

function packet(){
  return { u:uid, b:boot, q:++seq, c:char, n:myName(), h:isHost, r:race, t:finishT,
           x:Math.round(P.x), y:Math.max(0, Math.round(GROUND_Y - P.y)), f:P.facing, d:delivered, vx:Math.round(P.vx),
           gd:!!P.onGround, mx:P.standOn ? Math.round(P.x - mover.x) : null,
           on:$('startScreen').style.display === 'none', g:isHost ? hostState : null };
}

// P2P: on change (max 10 Hz) or heartbeat. Relay: 1 Hz presence, full rate only when someone lacks P2P.
function broadcast(){
  const p = packet(), now = Date.now();
  p.nr = [...peers.values()].some(q => !fresh(q.p2pAt));
  const sig = JSON.stringify({...p, q:0});
  if(sig !== lastSent || now - lastAt >= HEARTBEAT_MS){
    lastSent = sig; lastAt = now;
    for(const l of links) l.state.send(p).catch(err => console.warn('mp send', err));
  }
  const needed = p.nr || [...peers.values()].some(q => q.nr);
  if((needed && sig !== relaySig) || now - relayLast >= HEARTBEAT_MS){
    relaySig = sig; relayLast = now;
    relaySend(p).catch(err => console.warn('mp relay', err));
  }
}

function receive(m, via){
  if(!m || typeof m.u !== 'string' || m.u === uid || !Number.isFinite(m.x) || !Number.isFinite(m.y)) return;
  let q = peers.get(m.u);
  if(!q){
    if(peers.size >= 7) return;
    q = {b:0, q:0, sx:null, sy:0, p2pAt:0, relayAt:0, last:0};
    peers.set(m.u, q);
  }
  q.last = Date.now();
  q[via === 'relay' ? 'relayAt' : 'p2pAt'] = q.last;
  // the same packet arrives once per path: keep only the newest
  if(m.b < q.b || (m.b === q.b && m.q <= q.q)) return;
  Object.assign(q, { c:m.c === 'vlad' ? 'vlad' : 'dan', b:m.b, q:m.q, n:String(m.n).slice(0, 16), h:!!m.h, r:Number(m.r) || 0, t:Number(m.t) || 0,
                     x:m.x, y:Math.max(0, m.y), gd:!!m.gd, mx:Number.isFinite(m.mx) ? m.mx : null, at:Date.now(), f:m.f < 0 ? -1 : 1, d:Number(m.d) || 0, on:!!m.on, nr:!!m.nr, u:m.u, vx:Number(m.vx) || 0 });
  q.seenAt = Date.now();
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
  get char(){ return char; },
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
      const x = q.mx === null ? q.x : mover.x + q.mx;
      if(q.sx === null || Math.abs(x - q.sx) > 300){ q.sx = x; q.sy = q.y; }
      q.sx = q.mx === null ? q.sx + (x - q.sx) * 0.2 : x;
      let alt = q.y;
      // no fresh airborne update: drop to the surface below instead of hanging
      if(!q.gd && Date.now() - q.at > 300)
        alt = Math.max(0, ...plats.concat(mover).filter(p => q.sx >= p.x && q.sx <= p.x + p.w && GROUND_Y - p.y <= q.sy + 1).map(p => GROUND_Y - p.y));
      q.sy = q.gd ? alt : Math.max(0, q.sy + (alt - q.sy) * 0.3);
      ctx.save();
      ctx.globalAlpha = 0.65;
      ctx.translate(q.sx, GROUND_Y - q.sy);
      ctx.save();
      ctx.scale(q.f, 1);
      const vlad = q.c === 'vlad', moving = !q.gd || Math.abs(q.vx) > 25;
      drawFrame(vlad ? (moving ? 'move' : 'idle') : 'ride', 0,
                vlad && q.gd && moving ? Math.abs(Math.sin(Date.now() / 1000 * 14)) * 1.5 : 0, 1, 1,
                {vx:q.vx, animT:Date.now() / 1000});
      ctx.restore();
      ctx.globalAlpha = 1;
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#000';
      const labelY = vlad ? -126 : -108;
      ctx.strokeText(q.n, 0, labelY);
      ctx.fillStyle = color;
      ctx.fillText(q.n, 0, labelY);
      ctx.restore();
    }
  }
};

/* ---------- room lifecycle ---------- */
function enter(roomCode, host, restored){
  if(code || busy) return;
  if(!window.isSecureContext){ note = 'Open the game via https or http://localhost.'; refresh(); return; }
  code = roomCode; isHost = host; hostState = restored || null;
  race = 0; finishT = 0; note = ''; lostSince = 0; hadLive = false; backoff = 1; events.length = 0;
  saveName();
  document.body.classList.add('mp-on');
  MP.active = true;
  save();
  startRelay();
  connect();
  refresh();
}

function leave(){
  if($('startScreen').style.display === 'none') $('menuBtn').click();
  code = ''; isHost = false; hostState = null; race = 0; note = '';
  finishT = 0; shown = false; decideAt = 0; lostSince = 0; hadLive = false; backoff = 1;
  lastSent = ''; relaySig = ''; relayKey = null; relayTopic = ''; ice = 'not checked'; events.length = 0;
  codeIn.value = ''; linkBtn.textContent = 'COPY';
  for(const name in signal) delete signal[name];
  document.querySelectorAll('.mp-row').forEach(row => row.remove());
  save();
  peers.clear();
  peerStats.clear();
  stopRelay();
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
    note = '';
  } else {
    lostSince = lostSince || now;
    if(now - lostSince > (hadLive ? 8000 : 30000) * backoff){
      lostSince = now; backoff = Math.min(backoff * 2, 4);
      rejoin();
    }
  }
  if(++ticks % 10 === 0) pollPeers();
  if(ticks % 5 === 0){ updateHud(); if(screenEl.style.display === 'flex') refresh(); }
}, SEND_MS);
addEventListener('online', () => { log('network is back'); rejoin(); });
addEventListener('offline', () => log('network lost'));
document.addEventListener('visibilitychange', () => { if(!document.hidden && ![...peers.values()].some(live)) rejoin(); });
addEventListener('pagehide', () => { for(const l of links) l.room.leave(); });
addEventListener('pageshow', e => { if(e.persisted) location.reload(); });

openBtn.onclick = show;
closeBtn.onclick = () => { /* [MP-CLOSE] */ if(code) leave(); note = ''; hide(); };
leaveBtn.onclick = leave;
retryBtn.onclick = () => { note = ''; startRelay(); rejoin(); };
linkBtn.onclick = () => {
  const url = new URL(location.href);
  for(const k of ['turn', 'turnuser', 'turnpass', 'turnapi']) url.searchParams.delete(k);
  url.searchParams.set('room', code);
  if(setting('relay')) url.searchParams.set('relay', setting('relay'));
  navigator.clipboard.writeText(url.href).then(() => { linkBtn.textContent = 'COPIED'; }, () => { note = url.href; refresh(); });
};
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

/* [MP-REJOIN] after a reload, go back into the room, but only once the game has finished loading */
const saved = store('sessionStorage', 'gr_room');
document.body.classList.remove('mp-on');
hide();
refresh();
const invite = (query.get('room') || '').trim().toUpperCase();
if(invite){ // the parameter is removed, so a later reload relies on the saved room
  const url = new URL(location.href);
  url.searchParams.delete('room');
  history.replaceState(null, '', url.href);
}
if(saved && typeof saved.code === 'string' && saved.code.length === 6 && (!invite || invite === saved.code)){
  const wait = setInterval(() => {
    if(code){ clearInterval(wait); return; }   // the player already made or joined a room
    if(!gameReady() || busy) return;
    clearInterval(wait);
    show();
    enter(saved.code, !!saved.isHost, saved.hostState);
  }, 100);
} else if(invite){
  codeIn.value = invite.slice(0, 6);
  show();
  joinBtn.onclick();
}
})();
