// 계정·통신 담당. 별도 서버나 가입 없이 동작합니다.
//  - 계정과 전적: 이 기기의 브라우저에 저장 (백업 코드로 다른 기기에 옮길 수 있음)
//  - 온라인 대전: PeerJS 를 이용한 브라우저끼리의 직접 연결(P2P)
//    방에 먼저 들어온 사람이 '방장'이 되어 다른 사람들의 정보를 전달합니다.

import { START_COINS, ITEMS, CLASSES, MAPS, BOT_LEVELS, CAMOS } from './data.js?v=12';
import { openVault } from './vault.js?v=12';
import { cleanStats, earnedTitles, camosFor } from './feats.js?v=12';

const MODE_IDS = ['round', 'team', 'wave']; // 그 밖은 데스매치
const PEERJS_URL = 'https://unpkg.com/peerjs@1.5.5/dist/peerjs.min.js';
export const PREFIX = 'blockarena-lvz3r0-v8-'; // 다른 PeerJS 프로그램과 방 이름이 겹치지 않게
export const MAX_PLAYERS = 8;
// 공개 방 자리. 서버가 없으므로 정해진 자리들을 하나씩 두드려 보고 목록을 만듭니다
export const PUBLIC_CODES = Array.from({ length: 12 }, (_, i) => 'PB' + String(i + 1).padStart(2, '0'));
const FROM_GUEST = ['shot', 'throw', 'boom', 'kill', 'reflect', 'pad', 'wall', 'mine', 'wave', 'hook', 'chat', 'ping']; // 방장이 그대로 전달하는 것
const FOR_HOST = ['take', 'drop', 'vote', 'team']; // 방장(심판)만 받는 것
const cleanInfo = i => {
  const mode = MODE_IDS.includes(i?.mode) ? i.mode : 'dm';
  const max = Math.min(MAX_PLAYERS, Math.max(2, Math.floor(i?.max) || MAX_PLAYERS));
  return { mode, max, name: String(i?.name ?? '').slice(0, 16), listed: !!i?.listed };
};

const idList = v => (Array.isArray(v) ? v.slice(0, 16).map(x => String(x).slice(0, 20)) : []);
// 대기방 설정. 방장이 보낸 것도 모양을 맞춰서 씁니다
export function cleanSetup(s) {
  if (!s || typeof s !== 'object') return null;
  const teams = {};
  for (const [k, v] of Object.entries(s.teams ?? {}).slice(0, 16)) teams[String(k).slice(0, 20)] = v === 1 ? 1 : 0;
  const bots = (Array.isArray(s.bots) ? s.bots : []).slice(0, MAX_PLAYERS - 1)
    .filter(b => /^bot[0-9]{1,2}$/.test(b?.id) && Object.hasOwn(CLASSES, b.cls) && ITEMS[b.w]?.slot === 'primary')
    .map(b => ({ id: b.id, cls: b.cls, w: b.w, level: Object.hasOwn(BOT_LEVELS, b.level) ? b.level : 'normal' }));
  return {
    state: s.state === 'play' ? 'play' : 'wait',
    mode: MODE_IDS.includes(s.mode) ? s.mode : 'dm',
    map: Object.hasOwn(MAPS, s.map) ? s.map : 'yard',
    level: Object.hasOwn(BOT_LEVELS, s.level) ? s.level : 'normal',
    max: Math.min(MAX_PLAYERS, Math.max(2, Math.floor(s.max) || MAX_PLAYERS)),
    bots, teams, host: String(s.host ?? '').slice(0, 20), order: idList(s.order), run: Math.max(0, Math.floor(s.run) || 0),
  };
}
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
  p.unlock = { kills: quarters(p.unlock?.kills), shards: quarters(p.unlock?.shards), dmg: quarters(p.unlock?.dmg) };
  // 조건형 무기는 기록이 채워진 만큼만 가질 수 있습니다
  // (미니건을 예전 조건인 30번 처치로 연 사람은 그대로 둡니다)
  const earned = id => !ITEMS[id].special || p.unlock[ITEMS[id].special.stat] >= ITEMS[id].special.need || (id === 'minigun' && p.unlock.kills >= 30);
  p.owned = [...new Set([...p.owned.filter(earned), ...Object.keys(ITEMS).filter(id => ITEMS[id].special && earned(id))])];
  p.load = { ...DEFAULT_LOAD, ...p.load };
  const isCode = c => typeof c === 'string' && /^[A-Z2-9]{8}$/.test(c);
  p.buddies = (Array.isArray(p.buddies) ? p.buddies : []).filter(b => isCode(b?.code)).slice(0, 50);
  // 끊었다는 것을 아직 상대에게 알리지 못한 친구
  p.unfriended = (Array.isArray(p.unfriended) ? p.unfriended : []).filter(isCode).slice(-50);
  // 친구와 나눈 대화 (친구마다 최근 100개)
  const chats = {};
  for (const b of p.buddies) {
    const list = Array.isArray(p.chats?.[b.code]) ? p.chats[b.code] : [];
    if (list.length) chats[b.code] = list.filter(m => typeof m?.t === 'string').slice(-100);
  }
  p.chats = chats;
  if (!Object.hasOwn(CLASSES, p.load.cls)) p.load.cls = 'acrobat';
  // 도전 과제 기록. 기록이 생기기 전부터 하던 계정은 처치·승리·경기 수를 이어받습니다
  const fresh = !p.stats;
  p.stats = cleanStats(p.stats);
  if (fresh) for (const k of ['kills', 'wins', 'matches']) p.stats[k] = count(p[k]);
  if (!earnedTitles(p.stats).includes(p.title)) p.title = '';
  // 산 무늬와, 무기마다 고른 무늬 (쓸 수 없게 된 것은 지웁니다)
  p.camos = [...new Set(Array.isArray(p.camos) ? p.camos : [])].filter(id => Object.hasOwn(CAMOS, id) && CAMOS[id].price);
  p.camo = Object.fromEntries(Object.entries(p.camo ?? {}).filter(([w, c]) => Object.hasOwn(ITEMS, w) && camosFor(p, w).includes(c)));
  if (p.daily && !(typeof p.daily.day === 'string' && p.daily.prog && Array.isArray(p.daily.done))) delete p.daily;
  for (const slot of ['primary', 'secondary', 'melee', 'util'])
    if (!p.owned.includes(p.load[slot]) || ITEMS[p.load[slot]].slot !== slot) p.load[slot] = DEFAULT_LOAD[slot];
  return p;
}
const wait = ms => new Promise(r => setTimeout(r, ms));
const count = v => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
const quarters = v => count(v * 4) / 4; // 해금 기록은 0.25 단위 (봇 연습)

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
    n: String(s.n).slice(0, 12), x: s.x, y: s.y, z: s.z, ry: s.ry, al: !!s.al, fc: String(s.fc ?? '').slice(0, 8),
    lb: !!s.lb, rd: !!s.rd, ai: !!s.ai, rg: !!s.rg, ti: String(s.ti ?? '').slice(0, 12),
    g: Array.isArray(s.g) ? [!!s.g[0], !!s.g[1]] : [false, false], pr: !!s.pr,
    w: String(s.w).slice(0, 10), c: String(s.c).slice(0, 10), cr: !!s.cr, sh: !!s.sh, st: !!s.st, hp: count(s.hp), k: count(s.k), d: count(s.d), dm: Math.min(99999, count(s.dm)), r: Number(s.r),
    cm: Object.hasOwn(CAMOS, s.cm) ? s.cm : '', sz: Math.min(2, Math.max(0, Number(s.sz) || 0)),
    p: Array.isArray(s.p) ? s.p.slice(0, 3).map(count) : [0, 0, 0],
  };
}

let peerLoading;
export function loadPeerJS() {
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
  setup = null;        // 대기방 설정 (방장이 정하고 모두가 받음)
  isHost = false;
  closed = false;
  busy = false;
  peer = null;
  host = null;          // 손님일 때: 방장과의 연결
  mine = null;
  onEventCb = () => {};
  onStatusCb = () => {};
  onLostCb = () => {};

  constructor(net, code, uid, info) { this.net = net; this.code = code; this.uid = uid; this.info = cleanInfo(info); }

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
          this.info = cleanInfo(m.info);
          this.setup = cleanSetup(m.setup);
          this.net.offset = m.now - Date.now(); // 방장의 시계에 맞춥니다
          this.players_.clear();
          for (const [uid, s] of m.players) this.store(uid, s);
          return finish('ok');
        }
        if (this.host !== conn) return;
        this.heard = Date.now();
        if (m.type === 'state') this.store(m.uid, m.s);
        else if (m.type === 'leave') this.players_.delete(m.uid);
        else if (m.type === 'event') {
          if (m.e?.type === 'setup' && !m.e.from) { // 방장만 보낼 수 있습니다
            this.setup = cleanSetup(m.e.setup) ?? this.setup;
            if (m.e.info) this.info = cleanInfo(m.e.info);
          } else this.onEventCb(m.e);
        }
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
    if (m?.type === 'info') { // 방 목록을 만드는 사람에게 알려 줍니다
      return conn.send({ type: 'info', info: this.info, n: this.conns.size + 1, host: this.mine?.n ?? '', playing: this.setup?.state === 'play' });
    }
    if (m?.type === 'hello') {
      const uid = String(m.uid).slice(0, 20);
      if (uid === this.uid || (!this.conns.has(uid) && this.conns.size >= this.info.max - 1)) {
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
      return conn.send({ type: 'welcome', createdAt: this.createdAt, now: this.net.now(), info: this.info, setup: this.setup, players });
    }
    if (!conn.uid || this.conns.get(conn.uid) !== conn) return;
    const t = conn.heard = Date.now();
    if (t - (conn.since ?? 0) > 1000) { conn.since = t; conn.count = 0; }
    if (++conn.count > 90) return; // 너무 많이 보내면 버립니다
    if (m.type === 'state') {
      this.store(conn.uid, m.s);
      this.broadcast({ type: 'state', uid: conn.uid, s: m.s }, conn.uid);
    } else if (m.type === 'event' && m.e) {
      const e = { ...m.e, from: conn.uid }; // 보낸 사람은 방장이 적습니다
      if (FROM_GUEST.includes(e.type)) this.broadcast({ type: 'event', e }, conn.uid);
      else if (!FOR_HOST.includes(e.type)) return;
      this.onEventCb(e);
    }
  }

  // 방장이 AI 의 상태를 대신 보냅니다
  sendAs(uid, state) {
    if (this.isHost) this.broadcast({ type: 'state', uid, s: { ...state, p: [0, 0, 0] } });
  }

  dropAs(uid) {
    if (this.isHost) this.broadcast({ type: 'leave', uid });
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
    if (!s.ai) this.net.remember(uid, s);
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
  publish() { // 방장: 대기방 설정을 모두에게 알립니다
    if (this.isHost && this.setup) this.broadcast({ type: 'event', e: { type: 'setup', setup: this.setup, info: this.info } });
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
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
// 백업 코드에 도장을 찍는 열쇠. 비밀번호에서 만듭니다
async function backupKey(pw, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', iterations: 100000, salt: new TextEncoder().encode('blockarena-backup:' + salt) },
    base, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
const BAD_CODE = '백업 코드가 올바르지 않습니다.';

class Backend {
  id = null;
  offset = 0;
  listener = () => {};
  queue = Promise.resolve();
  ready = openVault().then(v => (this.vault = v));

  accounts() { return this.vault?.accounts ?? {}; }
  find(id) { const all = this.accounts(); return Object.hasOwn(all, id) ? all[id] : null; }
  persist(id) {
    const copy = structuredClone(this.find(id));
    this.queue = this.queue.then(() => this.vault.put(id, copy)).catch(e => console.error('저장 실패', e));
    return this.queue;
  }
  user() {
    const a = this.find(this.id);
    return a ? { uid: a.uid, profile: normalize(structuredClone(a.profile)) } : null;
  }
  async onUser(cb) {
    this.listener = cb;
    await this.ready;
    this.vault.onChange(id => { if (id === this.id) this.listener(this.user(), true); });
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
    await this.ready;
    if (this.find(id)) throw new Error('이 기기에 이미 있는 아이디입니다.');
    const salt = crypto.getRandomValues(new Uint32Array(2)).join('-');
    const hash = await sha256(salt + pw);
    const uid = 'u' + [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(36)).join('').slice(0, 12);
    this.accounts()[id] = { uid, salt, hash, profile: blankProfile(nick) };
    await this.vault.setKey(id, await backupKey(pw, salt));
    await this.persist(id);
    this.signIn(id);
  }
  async login(id, pw) {
    checkInput(id, pw, '', false);
    await this.ready;
    const a = this.find(id);
    if (!a || a.hash !== await sha256(a.salt + pw)) throw new Error('아이디 또는 비밀번호가 틀립니다. (계정은 가입한 기기에만 있습니다)');
    await this.vault.setKey(id, await backupKey(pw, a.salt));
    this.signIn(id);
  }
  async logout() {
    sessionStorage.removeItem('fps.session');
    localStorage.removeItem('fps.last');
    this.id = null;
    this.listener(null);
  }
  update(change) {
    const a = this.find(this.id);
    if (!a) return;
    change(normalize(a.profile));
    this.persist(this.id);
    this.listener(this.user(), true);
  }
  addStats(delta) {
    this.update(p => { for (const k in delta) if (delta[k] > 0) p[k] += Math.min(1000, delta[k]); });
  }

  // 계정을 다른 기기로 옮기기
  async backupCode() {
    const key = await this.vault.getKey(this.id);
    if (!key) throw new Error('로그아웃한 뒤 다시 로그인하면 백업 코드를 만들 수 있습니다.');
    const account = structuredClone(this.find(this.id));
    delete account.profile.chats; // 대화는 길어서 백업 코드에 넣지 않습니다
    const body = new TextEncoder().encode(JSON.stringify({ id: this.id, account }));
    return `v2.${b64(body)}.${b64(await crypto.subtle.sign('HMAC', key, body))}`;
  }
  async restore(code, pw) {
    await this.ready;
    const signed = code.trim().startsWith('v2.');
    let data, body, sig;
    try {
      const parts = code.trim().split('.');
      body = unb64(signed ? parts[1] : parts[0]);
      if (signed) sig = unb64(parts[2]);
      data = JSON.parse(new TextDecoder().decode(body));
    } catch { throw new Error(BAD_CODE); }
    const { id, account: a } = data || {}, p = a?.profile;
    if (!/^[a-z0-9_]{3,16}$/.test(id) || ![a?.uid, a?.salt, a?.hash, p?.nick].every(v => typeof v === 'string'))
      throw new Error(BAD_CODE);
    if (a.hash !== await sha256(a.salt + pw)) throw new Error('비밀번호가 틀립니다.');
    const key = await backupKey(pw, a.salt);
    if (signed && !await crypto.subtle.verify('HMAC', key, sig, body)) throw new Error('백업 코드의 내용이 바뀌어 있어 가져올 수 없습니다.');
    const old = this.find(id);
    if (old && old.hash !== a.hash) throw new Error('이 기기에 같은 아이디의 다른 계정이 있습니다.');
    const profile = blankProfile(p.nick.slice(0, 12));
    if (signed) { // 도장이 없는 예전 코드는 전적과 코인을 가져오지 않습니다
      for (const k of ['xp', 'kills', 'deaths', 'matches', 'wins']) profile[k] = count(p[k]);
      Object.assign(profile, { coins: p.coins, owned: p.owned, load: p.load, buddies: p.buddies, unfriended: p.unfriended, identity: p.identity, daily: p.daily, unlock: p.unlock, stats: p.stats, title: p.title, camos: p.camos, camo: p.camo });
    }
    this.accounts()[id] = { uid: a.uid.slice(0, 20), salt: a.salt, hash: a.hash, profile: normalize(profile) };
    await this.vault.setKey(id, key);
    await this.persist(id);
    return { id, signed };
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

  async join(code, mustExist = false, info) {
    const room = new Room(this, code, this.user().uid, info);
    try { await room.connect(mustExist, 3); }
    catch (e) { room.leave(); throw e; }
    room.watch();
    return room;
  }
  async createPublic(info) {
    await loadPeerJS();
    for (const code of [...PUBLIC_CODES].sort(() => Math.random() - .5)) {
      const room = new Room(this, code, this.user().uid, { ...info, listed: true });
      try {
        room.becomeHost(await openPeer(PREFIX + code));
        room.watch();
        return room;
      } catch (e) { if (e.type !== 'unavailable-id') throw e; }
    }
    throw new Error('공개 방 자리가 모두 찼습니다. 목록에서 골라 들어가 주세요.');
  }
  // 열려 있는 공개 방 목록. 연결이 빠른(가까운) 순서
  async browse() {
    await loadPeerJS();
    const peer = await openPeer(), found = [], waiting = new Map();
    peer.on('error', e => { // 비어 있는 자리는 바로 넘어갑니다
      if (e.type === 'peer-unavailable') for (const [code, finish] of waiting) if (String(e.message).includes(PREFIX + code)) finish();
    });
    await Promise.all(PUBLIC_CODES.map(code => new Promise(done => {
      const conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
      let sent = 0;
      const finish = () => { if (!waiting.delete(code)) return; clearTimeout(timer); conn.close(); done(); };
      const timer = setTimeout(finish, 3500);
      waiting.set(code, finish);
      conn.on('open', () => { sent = performance.now(); conn.send({ type: 'info' }); });
      conn.on('data', m => {
        if (m?.type === 'info' && waiting.has(code))
          found.push({ code, ...cleanInfo(m.info), n: count(m.n), host: String(m.host).slice(0, 12), playing: !!m.playing, ping: Math.round(performance.now() - sent) });
        finish();
      });
    })));
    peer.destroy();
    return found.sort((a, b) => a.ping - b.ping);
  }
}

// 게임이 시작할 때 한 번만 만듭니다. 콘솔에서 새로 만들어 코인을 고치는 것을 막습니다
let made = false;
export const createBackend = () => {
  if (made) throw new Error('이미 만들었습니다.');
  made = true;
  return new Backend();
};
