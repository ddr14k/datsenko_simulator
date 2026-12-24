#!/usr/bin/env python3
import json
import os
import re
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
css.textContent = `
#mpOpen{position:absolute;left:50%;bottom:max(10px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:5;padding:9px 22px;font-size:15px}
#mpScreen{position:fixed;inset:0;z-index:40;display:none;align-items:center;justify-content:center;background:rgba(8,10,16,.82);color:#fff;touch-action:pan-y;overflow:auto}
#mpBox{width:min(360px,92vw);max-height:94vh;overflow:auto;display:flex;flex-direction:column;gap:8px;text-align:center}
#mpBox input{padding:10px;border-radius:10px;border:2px solid #FFC107;background:#161a2b;color:#fff;font-size:16px;text-align:center;user-select:text;-webkit-user-select:text}
#mpBox button{padding:9px 16px;font-size:15px}
#mpList div{padding:2px;font-weight:700}
#mpStatus{font-size:13px;color:#ffd54f}
#mpNet{font:11px/1.5 ui-monospace,monospace;text-align:left;white-space:pre-wrap;background:#0d1020;border-radius:8px;padding:6px 8px;display:none}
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
const linkBtn = el('button', {textContent:'Copy invite link', className:'ghost'}, lobby);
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
  if(!code){ status.textContent = note; return; }
  title.textContent = 'Room code: ' + code;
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
  const rows = [[myName(), delivered, '#7CFC90']];
  let i = 0;
  for(const q of peers.values()) rows.push([q.n + ' [' + route(q) + ']', q.d, COLORS[i++ % COLORS.length]]);
  const up = [...peers.values()].filter(live).length;
  rows.push([!navigator.onLine ? 'OFFLINE' : up ? 'connected: ' + up : 'reconnecting...', null, up ? '#fff' : '#ff8a80']);
  hud.replaceChildren(...rows.map(([n, d, color]) => {
    const row = el('div', {textContent: d === null ? n : n + '  ' + d + '/10'});
    row.style.color = color;
    return row;
  }));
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
  return { u:uid, b:boot, q:++seq, n:myName(), h:isHost, r:race, t:finishT,
           x:Math.round(P.x), y:Math.round(P.y), f:P.facing, d:delivered,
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
  Object.assign(q, { b:m.b, q:m.q, n:String(m.n).slice(0, 16), h:!!m.h, r:Number(m.r) || 0, t:Number(m.t) || 0,
                     x:m.x, y:m.y, f:m.f < 0 ? -1 : 1, d:Number(m.d) || 0, on:!!m.on, nr:!!m.nr });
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
  race = 0; finishT = 0; note = ''; lostSince = 0; hadLive = false; backoff = 1; events.length = 0;
  store('localStorage', 'gr_mpname', myName());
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
addEventListener('pageshow', e => { if(e.persisted) rejoin(); });

openBtn.onclick = show;
closeBtn.onclick = hide;
leaveBtn.onclick = leave;
retryBtn.onclick = () => { note = ''; startRelay(); rejoin(); };
linkBtn.onclick = () => {
  const url = new URL(location.href);
  for(const k of ['turn', 'turnuser', 'turnpass', 'turnapi']) url.searchParams.delete(k);
  url.searchParams.set('room', code);
  if(setting('relay')) url.searchParams.set('relay', setting('relay'));
  navigator.clipboard.writeText(url.href).then(() => { linkBtn.textContent = 'Copied'; }, () => { note = url.href; refresh(); });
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

// rejoin the same room after a page reload
const old = store('sessionStorage', 'gr_room');
if(old && old.code) enter(old.code, !!old.isHost, old.hostState);
else if(query.get('room')){ codeIn.value = query.get('room').toUpperCase().slice(0, 6); show(); }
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


def env_config():
    values = {}
    urls = [u.strip() for u in os.environ.get('TURN_URL', '').split(',') if u.strip()]
    if urls:
        user, password = os.environ.get('TURN_USER'), os.environ.get('TURN_PASS')
        if not user or not password:
            sys.exit('TURN_URL needs TURN_USER and TURN_PASS, nothing changed')
        values['MP_TURN'] = [{'urls': urls, 'username': user, 'credential': password}]
    api = os.environ.get('TURN_API_URL', '').strip()
    if api:
        if not api.startswith('https://'):
            sys.exit('TURN_API_URL must start with https://, nothing changed')
        values['MP_TURN_API'] = api
    relays = [u.strip() for u in os.environ.get('MP_RELAY_URL', '').split(',') if u.strip()]
    if relays:
        if not all(u.startswith('wss://') for u in relays):
            sys.exit('MP_RELAY_URL must contain wss:// MQTT broker URLs, nothing changed')
        values['MP_RELAY'] = relays
    return values


def main():
    root = Path.cwd()
    env = env_config()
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
    settings = {'MP_TURN': [], 'MP_TURN_API': '', 'MP_RELAY': []}
    if turn_file.exists():
        for key, value in re.findall(r'window\.(\w+) = (.*);', turn_file.read_text(encoding='utf-8')):
            settings[key] = json.loads(value)
    settings.update(env)
    # these values are readable by anyone who can load the game
    turn_file.write_text(''.join(f'window.{k} = {json.dumps(v)};\n' for k, v in settings.items()), encoding='utf-8')
    if not settings['MP_TURN'] and not settings['MP_TURN_API']:
        print('No TURN configured: if WebRTC fails, the game switches to the WebSocket relay (public test brokers).')
        print('TURN: TURN_URL, TURN_USER, TURN_PASS or TURN_API_URL env, or ?turn=&turnuser=&turnpass= / ?turnapi= in the URL.')
        print('Own relay (MQTT over WSS): MP_RELAY_URL env or ?relay=wss://host:port/mqtt (all players the same).')
    print('Every player needs the patched game: serve this folder from an HTTPS static host.')


if __name__ == '__main__':
    main()