// 계정·통신 담당. 별도 서버나 가입 없이 동작합니다.
//  - 계정과 전적: 이 기기의 브라우저에 저장 (백업 코드로 다른 기기에 옮길 수 있음)
//  - 온라인 대전: PeerJS 를 이용한 브라우저끼리의 직접 연결(P2P)
//    방에 먼저 들어온 사람이 '방장'이 되어 다른 사람들의 정보를 전달합니다.

import { START_COINS, ITEMS, CLASSES } from './data.js?v=3';

const PEERJS_URL = 'https://unpkg.com/peerjs@1.5.5/dist/peerjs.min.js';
const PREFIX = 'blockarena-lvz3r0-v3-'; // 다른 PeerJS 프로그램과 방 이름이 겹치지 않게
const MAX_PLAYERS = 8;
const STALE_MS = 8000;

const readJSON = (store, key, fallback) => {
  try { return JSON.parse(store.getItem(key)) ?? fallback; } catch { return fallback; }
};
const STARTER = ['rifle', 'pistol', 'knife', 'frag'];
const DEFAULT_LOAD = { cls: 'acrobat', primary: 'rifle', secondary: 'pistol', melee: 'knife', util: 'frag' };
const blankProfile = nick => ({ nick, xp: 0, kills: 0, deaths: 0, matches: 0, wins: 0, coins: START_COINS, owned: [...STARTER], load: { ...DEFAULT_LOAD } });

// 예전 계정이나 가져온 계정에 빠진 항목을 채웁니다
function normalize(p) {
  p.coins = Number.isFinite(p.coins) ? Math.max(0, Math.floor(p.coins)) : START_COINS;
  p.owned = [...new Set([...STARTER, ...(Array.isArray(p.owned) ? p.owned : [])])].filter(id => Object.hasOwn(ITEMS, id));
  p.load = { ...DEFAULT_LOAD, ...p.load };
  if (!Object.hasOwn(CLASSES, p.load.cls)) p.load.cls = 'acrobat';
  for (const slot of ['primary', 'secondary', 'melee', 'util'])
    if (!p.owned.includes(p.load[slot]) || ITEMS[p.load[slot]].slot !== slot) p.load[slot] = DEFAULT_LOAD[slot];
  return p;
}
const wait = ms => new Promise(r => setTimeout(r, ms));
const count = v => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

export function checkInput(id, pw, nick, isRegister) {
  if (!/^[a-z0-9_]{3,16}$/.test(id)) throw new Error('아이디는 영문 소문자·숫자·_ 3~16자입니다.');
  if (pw.length < 6) throw new Error('비밀번호는 6자 이상이어야 합니다.');
  if (isRegister && (nick.length < 2 || nick.length > 12)) throw new Error('닉네임은 2~12자입니다.');
}

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// 상대가 보낸 값은 그대로 믿지 않고 형식을 맞춥니다
function cleanState(s) {
  if (!s || ![s.x, s.y, s.z, s.ry].every(Number.isFinite)) return null;
  return {
    n: String(s.n).slice(0, 12), x: s.x, y: s.y, z: s.z, ry: s.ry, al: !!s.al,
    w: String(s.w).slice(0, 10), c: String(s.c).slice(0, 10), cr: !!s.cr, sh: !!s.sh, st: !!s.st, hp: count(s.hp), k: count(s.k), d: count(s.d), r: Number(s.r),
    p: Array.isArray(s.p) ? s.p.slice(0, 3).map(count) : [0, 0, 0],
  };
}

let peerLoading;
function loadPeerJS() {
  if (window.Peer) return Promise.resolve();
  return peerLoading ??= new Promise((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = PEERJS_URL;
    tag.onload = resolve;
    tag.onerror = () => { peerLoading = null; tag.remove(); reject(new Error('연결 프로그램(PeerJS)을 불러오지 못했습니다. 인터넷을 확인해주세요.')); };
    document.head.append(tag);
  });
}

function openPeer(id) {
  return new Promise((resolve, reject) => {
    const peer = id ? new window.Peer(id) : new window.Peer();
    let opened = false; // 접속한 뒤의 오류는 여기서 처리하지 않습니다
    const fail = type => { if (opened) return; clearTimeout(timer); peer.destroy(); reject(Object.assign(new Error('연결 서버에 접속하지 못했습니다. 잠시 후 다시 해주세요.'), { type })); };
    const timer = setTimeout(() => fail('timeout'), 10000);
    peer.once('open', () => { opened = true; clearTimeout(timer); resolve(peer); });
    peer.once('error', e => fail(e.type));
  });
}

// ───────────────────────── 방(P2P) ─────────────────────────
class Room {
  players_ = new Map(); // uid -> { s: 상태, at: 받은 시각 }
  conns = new Map();    // 방장일 때: uid -> 연결
  createdAt = 0;
  isHost = false;
  closed = false;
  busy = false;
  peer = null;
  host = null;          // 손님일 때: 방장과의 연결
  mine = null;
  onEventCb = () => {};
  onStatusCb = () => {};
  onLostCb = () => {};

  constructor(net, code, uid) { this.net = net; this.code = code; this.uid = uid; }

  // 방에 들어갑니다. 방장이 없으면 내가 방장이 됩니다.
  async connect(mustExist, tries) {
    await loadPeerJS();
    for (let i = 0; i < tries && !this.closed; i++) {
      const guest = await openPeer();
      const result = await this.tryGuest(guest);
      if (result === 'ok') return;
      guest.destroy();
      if (result === 'full') throw Object.assign(new Error('방이 가득 찼습니다.'), { type: 'full' });
      if (result === 'nohost' && mustExist) throw new Error('그 코드의 방이 없습니다.');
      try {
        this.becomeHost(await openPeer(PREFIX + this.code));
        return;
      } catch (e) {
        if (e.type !== 'unavailable-id') throw e; // 누군가 방장이면 다시 손님으로 시도
      }
      await wait(1000 + Math.random() * 1000);
    }
    throw new Error('방에 연결하지 못했습니다. 다른 Wi-Fi나 데이터에서 다시 해보세요.');
  }

  tryGuest(peer) {
    return new Promise(resolve => {
      const conn = peer.connect(PREFIX + this.code, { reliable: true, serialization: 'json' });
      let done = false;
      const finish = r => { if (!done) { done = true; clearTimeout(timer); resolve(r); } };
      const timer = setTimeout(() => finish('timeout'), 8000);
      peer.on('error', e => finish(e.type === 'peer-unavailable' ? 'nohost' : 'timeout'));
      conn.on('open', () => conn.send({ type: 'hello', uid: this.uid }));
      conn.on('data', m => {
        if (m.type === 'full') return finish('full');
        if (m.type === 'welcome') {
          if (this.closed) return finish('timeout');
          this.peer = peer;
          this.host = conn;
          this.isHost = false;
          this.heard = Date.now();
          this.createdAt = m.createdAt;
          this.net.offset = m.now - Date.now(); // 방장의 시계에 맞춥니다
          this.players_.clear();
          for (const [uid, s] of m.players) this.store(uid, s);
          return finish('ok');
        }
        if (this.host !== conn) return;
        this.heard = Date.now();
        if (m.type === 'state') this.store(m.uid, m.s);
        else if (m.type === 'leave') this.players_.delete(m.uid);
        else if (m.type === 'event') this.onEventCb(m.e);
      });
      conn.on('close', () => { finish('timeout'); if (this.host === conn) this.reconnect(); });
    });
  }

  becomeHost(peer) {
    if (this.closed) return peer.destroy();
    this.peer = peer;
    this.host = null;
    this.isHost = true;
    this.createdAt ||= this.net.now();
    this.conns.clear();
    peer.on('connection', conn => {
      conn.on('data', m => this.fromGuest(conn, m));
      conn.on('close', () => this.drop(conn));
    });
    peer.on('disconnected', () => { if (!this.closed && this.peer === peer && !peer.destroyed) peer.reconnect(); });
    peer.on('error', e => { if (e.type === 'unavailable-id' && this.peer === peer) this.reconnect(); });
  }

  fromGuest(conn, m) {
    if (m?.type === 'hello') {
      const uid = String(m.uid).slice(0, 20);
      if (uid === this.uid || (!this.conns.has(uid) && this.conns.size >= MAX_PLAYERS - 1)) {
        conn.send({ type: 'full' });
        return setTimeout(() => conn.close(), 500);
      }
      const old = this.conns.get(uid);
      conn.uid = uid;
      conn.heard = Date.now();
      this.conns.set(uid, conn);
      if (old && old !== conn) old.close();
      const players = [...this.players_].map(([k, v]) => [k, v.s]);
      if (this.mine) players.push([this.uid, this.mine]);
      return conn.send({ type: 'welcome', createdAt: this.createdAt, now: this.net.now(), players });
    }
    if (!conn.uid || this.conns.get(conn.uid) !== conn) return;
    conn.heard = Date.now();
    if (m.type === 'state') {
      this.store(conn.uid, m.s);
      this.broadcast({ type: 'state', uid: conn.uid, s: m.s }, conn.uid);
    } else if (m.type === 'event' && m.e) {
      const e = { ...m.e, from: conn.uid };
      this.broadcast({ type: 'event', e }, conn.uid);
      this.onEventCb(e);
    }
  }

  drop(conn) {
    if (!conn.uid || this.conns.get(conn.uid) !== conn) return;
    this.conns.delete(conn.uid);
    this.players_.delete(conn.uid);
    this.broadcast({ type: 'leave', uid: conn.uid });
  }

  broadcast(msg, except) {
    for (const [uid, c] of this.conns) if (uid !== except && c.open) c.send(msg);
  }

  store(uid, raw) {
    const s = cleanState(raw);
    if (!s || uid === this.uid) return;
    this.players_.set(uid, { s, at: Date.now() });
    this.net.remember(uid, s);
  }

  // 방장이 나가면 남은 사람 중 한 명이 새 방장이 됩니다
  async reconnect() {
    if (this.closed || this.busy) return;
    this.busy = true;
    this.onStatusCb('연결이 끊겨 다시 연결하는 중…');
    const old = this.peer;
    this.peer = this.host = null;
    old?.destroy();
    this.players_.clear();
    try {
      await wait(300 + Math.random() * 1500);
      await this.connect(false, 10);
      this.onStatusCb(this.isHost ? '이제 내가 방장입니다' : '다시 연결됐습니다');
    } catch (e) {
      if (!this.closed) this.onLostCb(e.message);
    }
    this.busy = false;
  }

  watch() {
    let tick = Date.now();
    this.timer = setInterval(() => {
      const t = Date.now(), slept = t - tick > 5000;
      tick = t;
      if (slept) { // 화면이 잠들었다 깨어난 경우
        this.heard = t;
        for (const c of this.conns.values()) c.heard = t;
      } else if (this.isHost) {
        for (const c of this.conns.values()) if (t - c.heard > 20000) { this.drop(c); c.close(); }
      } else if (this.host && t - this.heard > 10000) {
        this.reconnect();
      }
    }, 1000);
  }

  // ── 게임에서 사용하는 기능 ──
  players() {
    const out = new Map();
    for (const [uid, v] of this.players_) if (Date.now() - v.at < STALE_MS) out.set(uid, v.s);
    return out;
  }
  send(state) {
    const me = this.net.user()?.profile;
    this.mine = { ...state, p: me ? [me.xp, me.kills, me.wins] : [0, 0, 0] };
    if (this.isHost) this.broadcast({ type: 'state', uid: this.uid, s: this.mine });
    else if (this.host?.open) this.host.send({ type: 'state', s: this.mine });
  }
  emit(e) {
    if (this.isHost) this.broadcast({ type: 'event', e });
    else if (this.host?.open) this.host.send({ type: 'event', e });
  }
  onEvent(cb) { this.onEventCb = cb; }
  onStatus(cb) { this.onStatusCb = cb; }
  onLost(cb) { this.onLostCb = cb; }
  leave() {
    this.closed = true;
    clearInterval(this.timer);
    this.peer?.destroy();
    this.net.offset = 0;
  }
}

// ───────────────────────── 계정 ─────────────────────────
class Backend {
  id = null;
  offset = 0;
  listener = () => {};

  accounts() { return readJSON(localStorage, 'fps.accounts', {}); }
  save(all) { localStorage.setItem('fps.accounts', JSON.stringify(all)); }
  find(id) { const all = this.accounts(); return Object.hasOwn(all, id) ? all[id] : null; }
  user() {
    const a = this.find(this.id);
    return a ? { uid: a.uid, profile: normalize(a.profile) } : null;
  }
  onUser(cb) {
    this.listener = cb;
    this.id = readJSON(sessionStorage, 'fps.session', null) ?? readJSON(localStorage, 'fps.last', null);
    cb(this.user());
  }
  signIn(id) {
    this.id = id;
    sessionStorage.setItem('fps.session', JSON.stringify(id));
    localStorage.setItem('fps.last', JSON.stringify(id)); // 다시 열었을 때 로그인 유지
    this.listener(this.user());
  }
  async register(id, pw, nick) {
    checkInput(id, pw, nick, true);
    if (this.find(id)) throw new Error('이 기기에 이미 있는 아이디입니다.');
    const salt = crypto.getRandomValues(new Uint32Array(2)).join('-');
    const hash = await sha256(salt + pw);
    const uid = 'u' + [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(36)).join('').slice(0, 12);
    const all = this.accounts();
    all[id] = { uid, salt, hash, profile: blankProfile(nick) };
    this.save(all);
    this.signIn(id);
  }
  async login(id, pw) {
    checkInput(id, pw, '', false);
    const a = this.find(id);
    if (!a || a.hash !== await sha256(a.salt + pw)) throw new Error('아이디 또는 비밀번호가 틀립니다. (계정은 가입한 기기에만 있습니다)');
    this.signIn(id);
  }
  async logout() {
    sessionStorage.removeItem('fps.session');
    localStorage.removeItem('fps.last');
    this.id = null;
    this.listener(null);
  }
  update(change) {
    const all = this.accounts(), a = all[this.id];
    if (!a) return;
    change(normalize(a.profile));
    this.save(all);
    this.listener(this.user(), true);
  }
  addStats(delta) {
    this.update(p => { for (const k in delta) p[k] += delta[k]; });
  }

  // 계정을 다른 기기로 옮기기
  backupCode() {
    const json = JSON.stringify({ id: this.id, account: this.find(this.id) });
    return btoa(String.fromCharCode(...new TextEncoder().encode(json)));
  }
  restore(code) {
    let data;
    try { data = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(code.trim()), c => c.charCodeAt(0)))); }
    catch { throw new Error('백업 코드가 올바르지 않습니다.'); }
    const { id, account: a } = data || {}, p = a?.profile;
    if (!/^[a-z0-9_]{3,16}$/.test(id) || ![a?.uid, a?.salt, a?.hash, p?.nick].every(v => typeof v === 'string'))
      throw new Error('백업 코드가 올바르지 않습니다.');
    const old = this.find(id);
    if (old && old.hash !== a.hash) throw new Error('이 기기에 같은 아이디의 다른 계정이 있습니다.');
    const profile = blankProfile(p.nick.slice(0, 12));
    for (const k of ['xp', 'kills', 'deaths', 'matches', 'wins']) profile[k] = count(p[k]);
    const all = this.accounts();
    Object.assign(profile, { coins: p.coins, owned: p.owned, load: p.load });
    all[id] = { uid: a.uid.slice(0, 20), salt: a.salt, hash: a.hash, profile: normalize(profile) };
    this.save(all);
    return id;
  }

  // 순위표: 이 기기의 계정 + 방에서 만난 친구
  remember(uid, s) {
    const friends = readJSON(localStorage, 'fps.friends', {});
    const next = { nick: s.n, xp: s.p[0], kills: s.p[1], wins: s.p[2] };
    if (JSON.stringify(friends[uid]) === JSON.stringify(next)) return;
    friends[uid] = next;
    localStorage.setItem('fps.friends', JSON.stringify(friends));
  }
  async top() {
    const list = new Map(Object.entries(readJSON(localStorage, 'fps.friends', {})));
    for (const a of Object.values(this.accounts())) list.set(a.uid, a.profile);
    return [...list.values()].sort((a, b) => b.xp - a.xp).slice(0, 10);
  }
  now() { return Date.now() + this.offset; }

  async join(code, mustExist = false) {
    const room = new Room(this, code, this.user().uid);
    try { await room.connect(mustExist, 3); }
    catch (e) { room.leave(); throw e; }
    room.watch();
    return room;
  }
}

export const createBackend = () => new Backend();
