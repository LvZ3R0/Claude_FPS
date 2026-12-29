// 경기 진행: 이동, 사격, 근접, 유틸, 어빌리티, 봇, 화면 표시, 조작
import { ROUND, BREAK, ITEMS, CLASSES, MAP, SPAWNS } from './data.js?v=3';
import { mul, T, RX, RY } from './render.js?v=3';
import { ICONS } from './icons.js?v=3';

const $ = id => document.getElementById(id);
const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text; // 닉네임은 항상 글자로만 표시 (코드 삽입 방지)
  if (cls) n.className = cls;
  return n;
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const show = (id, on) => { $(id).hidden = !on; };

let ctx;               // { net, R, settings, images, user(), onExit(message) }
let G = null;          // 경기 중일 때만 존재
const keys = new Set();
const input = { fire: false, pulled: false, ads: false, mx: 0, my: 0, sprint: false };
export const isTouch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1;
export const running = () => !!G;

// ═════════════ 충돌과 판정 ═════════════
const RADIUS = .4, HEIGHT = 1.8;
let SOLIDS = MAP; // 지도 + 설계자가 만든 발판
const overlaps = (p, b) =>
  p[0] + RADIUS > b.min[0] && p[0] - RADIUS < b.max[0] &&
  p[1] + HEIGHT > b.min[1] && p[1] < b.max[1] - 1e-4 &&
  p[2] + RADIUS > b.min[2] && p[2] - RADIUS < b.max[2];

function move(ent, dx, dz, dt) {
  const p = ent.pos;
  for (const [axis, delta] of [[0, dx], [2, dz]]) {
    p[axis] = clamp(p[axis] + delta, -20.1, 20.1); // 높이 올라가도 담장 밖으로는 못 나감
    for (const b of SOLIDS) if (overlaps(p, b)) {
      const top = b.max[1], rise = top - p[1]; // 낮은 턱은 자동으로 올라갑니다
      if (ent.ground && rise <= .6 && !SOLIDS.some(o => overlaps([p[0], top, p[2]], o))) p[1] = top;
      else p[axis] = delta > 0 ? b.min[axis] - RADIUS - 1e-4 : b.max[axis] + RADIUS + 1e-4;
    }
  }
  ent.vy -= 20 * dt;
  p[1] += ent.vy * dt;
  ent.ground = false;
  if (p[1] <= 0) { p[1] = 0; ent.vy = 0; ent.ground = true; }
  for (const b of SOLIDS) if (overlaps(p, b)) {
    if (ent.vy <= 0) { p[1] = b.max[1]; ent.ground = true; }
    else p[1] = b.min[1] - HEIGHT;
    ent.vy = 0;
  }
}
function rayBox(o, d, min, max) {
  let near = 0, far = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < min[i] || o[i] > max[i]) return Infinity; continue; }
    let a = (min[i] - o[i]) / d[i], b = (max[i] - o[i]) / d[i];
    if (a > b) [a, b] = [b, a];
    near = Math.max(near, a);
    far = Math.min(far, b);
    if (near > far) return Infinity;
  }
  return near;
}
function wallDistance(o, d) {
  let t = d[1] < 0 ? -o[1] / d[1] : 80;
  for (const b of SOLIDS) t = Math.min(t, rayBox(o, d, b.min, b.max));
  return Math.min(t, 80);
}
function hitTest(o, d, target, limit) {
  const p = target.pos, neck = target.crouch ? 1.02 : 1.42;
  const body = rayBox(o, d, [p[0] - .4, p[1], p[2] - .4], [p[0] + .4, p[1] + neck, p[2] + .4]);
  const head = rayBox(o, d, [p[0] - .28, p[1] + neck, p[2] - .28], [p[0] + .28, p[1] + neck + .52, p[2] + .28]);
  const t = Math.min(body, head);
  return t < limit ? { t, head: head <= body } : null;
}
function canSee(a, b) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(...d) || 1;
  return wallDistance(a, d.map(v => v / len)) >= len - .05;
}
// 연막이 두 점 사이를 가리는지
function smoked(a, b) {
  return G.smokes.some(s => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1;
    const t = clamp(((s.p[0] - a[0]) * d[0] + (s.p[1] + 1 - a[1]) * d[1] + (s.p[2] - a[2]) * d[2]) / len2, 0, 1);
    return Math.hypot(a[0] + d[0] * t - s.p[0], a[1] + d[1] * t - s.p[1] - 1, a[2] + d[2] * t - s.p[2]) < 2.4;
  });
}
const dirOf = (yaw, pitch) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
const eyeOf = m => [m.pos[0], m.pos[1] + (m.crouch ? 1.12 : 1.6), m.pos[2]];
const chest = p => [p.pos[0], p.pos[1] + (p.crouch ? .7 : 1.1), p.pos[2]];
const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

// ═════════════ 소리 ═════════════
let audio;
export function unlockAudio() {
  try { audio ??= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch {}
}
function tone(freq, dur, vol = .12, type = 'square', delay = 0) {
  if (!audio || !ctx.settings.volume) return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + delay;
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * .3), t + dur);
  g.gain.setValueAtTime(vol * ctx.settings.volume, t);
  g.gain.exponentialRampToValueAtTime(.001, t + dur);
  o.connect(g).connect(audio.destination);
  o.start(t);
  o.stop(t + dur);
}
let noiseBuf;
function noise(dur, vol, cutoff = 2200) {
  if (!audio || !ctx.settings.volume || vol <= 0) return;
  if (!noiseBuf) {
    noiseBuf = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain(), t = audio.currentTime;
  s.buffer = noiseBuf;
  f.type = 'lowpass';
  f.frequency.value = cutoff;
  g.gain.setValueAtTime(vol * ctx.settings.volume, t);
  g.gain.exponentialRampToValueAtTime(.001, t + dur);
  s.connect(f).connect(g).connect(audio.destination);
  s.start(t, Math.random() * .4);
  s.stop(t + dur);
}
function gunSound(id, vol = 1) {
  const w = ITEMS[id];
  if (!w || w.melee) return noise(.12, .2 * vol, 900);
  const big = id === 'sniper' || id === 'shotgun' || id === 'revolver';
  noise(big ? .3 : .11, (big ? .5 : .28) * vol, big ? 1500 : 3200);
  tone(big ? 120 : 210, big ? .2 : .07, .12 * vol);
}

// ═════════════ 시작과 끝 ═════════════
const now = () => (G.room ? ctx.net.now() : Date.now());
const freshGun = id => ({ id, ammo: ITEMS[id].mag || 0 });

export function initMatch(context) { ctx = context; bindInput(); }

export function startMatch(room) {
  const load = ctx.user().profile.load;
  G = {
    room, start: room ? room.createdAt : Date.now(), joined: 0, round: -1, over: false, k: 0, d: 0, streak: 0,
    me: { pos: [0, 0, 0], vy: 0, vx: 0, vz: 0, ground: true, yaw: 0, pitch: 0, hp: 100, alive: true, respawn: 0, hurtAt: 0, safeUntil: 0, crouch: false, slide: 0, dash: 0 },
    load, cls: CLASSES[load.cls], guns: [], slot: 0, prevSlot: 0, util: 0,
    cooldown: 0, reloading: 0, kick: 0, punch: 0, bloom: 0, swing: 0, flashShot: 0, ads: 0, sway: [0, 0], bob: 0,
    abilityAt: 0, shieldUntil: 0, scanUntil: 0, rageUntil: 0, stealthUntil: 0, loudAt: 0, stealth: false, jump: false, airJump: true, pads: [], blind: 0, roll: 0,
    others: new Map(), bots: [], tracers: [], nades: [], smokes: [], booms: [], numbers: [], hitTime: 0, hurtDir: null,
    sendTimer: null, lastBoard: 0,
  };
  G.joined = now();
  if (!room) {
    const kinds = ['mirror', 'ghost', 'berserker', 'hunter'], guns = ['rifle', 'smg', 'shotgun', 'rifle'];
    for (let i = 0; i < 4; i++) {
      const bot = { id: 'bot' + i, n: `봇 ${i + 1}`, cls: kinds[i], w: guns[i], pos: [0, 0, 0], vy: 0, ground: true, yaw: 0, k: 0, d: 0, goal: [0, 0], think: 0, shootAt: 0, phase: 0, stun: 0, skillAt: 0, skill: 0 };
      respawnBot(bot);
      G.bots.push(bot);
    }
  } else {
    room.onEvent(onEvent);
    room.onStatus(feed);
    room.onLost(message => leaveMatch(message));
    G.sendTimer = setInterval(sendState, 80); // 1초에 약 12번 내 위치 전송
  }
  spawn();
  show('hud', true); show('touch', isTouch);
  $('feed').replaceChildren(); $('tags').replaceChildren(); $('banner').textContent = '';
  $('roomInfo').textContent = room ? (room.code.startsWith('PUB') ? '공개 방' : `방 코드 ${room.code}`) : '봇 연습';
  buildSlots();
  if (!isTouch) lockPointer();
}

export function leaveMatch(message = '') {
  if (!G) return;
  clearInterval(G.sendTimer);
  G.room?.leave();
  G = null;
  SOLIDS = MAP;
  input.fire = input.ads = input.sprint = false;
  input.mx = input.my = 0;
  keys.clear();
  document.exitPointerLock?.();
  for (const id of ['hud', 'touch', 'pause', 'board', 'stick']) show(id, false);
  ctx.onExit(message);
}

function sendState() {
  if (!G?.room) return;
  const m = G.me, r = v => Math.round(v * 100) / 100;
  G.room.send({
    n: ctx.user().profile.nick, x: r(m.pos[0]), y: r(m.pos[1]), z: r(m.pos[2]), ry: r(m.yaw),
    al: m.alive, w: G.guns[G.slot].id, c: G.load.cls, cr: m.crouch, sh: performance.now() < G.shieldUntil, st: G.stealth, hp: Math.ceil(m.hp),
    k: G.k, d: G.d, r: G.round, t: Math.floor(ctx.net.now()),
  });
}

const enemies = () => (G.room ? [...G.others.values()] : G.bots);

function safeSpot() {
  let best = SPAWNS[0], score = -1; // 다른 사람에게서 가장 먼 출발점
  for (const [x, z] of SPAWNS) {
    const s = Math.min(50, ...enemies().filter(e => e.alive !== false).map(e => Math.hypot(e.pos[0] - x, e.pos[2] - z))) + Math.random() * 8;
    if (s > score) { score = s; best = [x, z]; }
  }
  return best;
}
function spawn() {
  const m = G.me, [x, z] = safeSpot();
  G.cls = CLASSES[G.load.cls];
  Object.assign(m, { pos: [x, 0, z], vx: 0, vy: 0, vz: 0, yaw: Math.atan2(x, z), pitch: 0, hp: G.cls.hp, alive: true, safeUntil: performance.now() + 1500, crouch: false, slide: 0, dash: 0 });
  G.guns = [freshGun(G.load.primary), freshGun(G.load.secondary), freshGun(G.load.melee)];
  G.slot = G.prevSlot = 0;
  G.util = ITEMS[G.load.util].count;
  G.reloading = G.blind = G.punch = G.bloom = 0;
  G.shieldUntil = G.rageUntil = G.stealthUntil = 0;
  G.stealth = G.jump = false;
  input.ads = false;
}
function respawnBot(b) {
  const [x, z] = G.bots.length ? safeSpot() : SPAWNS[1 + Math.floor(Math.random() * 7)];
  Object.assign(b, { pos: [x, 0, z], vy: 0, hp: CLASSES[b.cls].hp, alive: true, respawn: 0, stun: 0, skill: 0, shield: false, stealth: false });
}

// ═════════════ 피해와 처치 ═════════════
function feed(text) {
  const line = el('div', text);
  $('feed').append(line);
  setTimeout(() => line.remove(), 4500);
}
let bannerTimer;
function banner(title, sub = '') {
  $('banner').replaceChildren(el('b', title), el('span', sub));
  $('banner').classList.remove('pop');
  void $('banner').offsetWidth;
  $('banner').classList.add('pop');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { $('banner').textContent = ''; }, 1800);
}

function hurtMe(dmg, fromId, fromName, head, fromPos, how) {
  const m = G.me, t = performance.now();
  if (!m.alive || G.over || t < m.safeUntil) return;
  if (G.load.cls === 'builder' && how === '수류탄') dmg = Math.round(dmg * .5);
  G.loudAt = t; // 맞으면 잠깐 모습이 드러남
  m.hp -= dmg;
  m.hurtAt = t;
  if (fromPos) G.hurtDir = { pos: fromPos, t: 1 };
  tone(95, .16, .2, 'sawtooth');
  navigator.vibrate?.(40);
  if (m.hp > 0) return;
  const myName = ctx.user().profile.nick, myId = ctx.user().uid;
  m.hp = 0;
  m.alive = false;
  m.respawn = 3;
  G.d++;
  G.streak = 0;
  input.ads = false;
  ctx.net.addStats({ deaths: 1 });
  feed(`${fromName}  ▸ ${how} ▸  ${myName}`);
  if (G.room) G.room.emit({ type: 'kill', from: myId, to: fromId, kn: fromName, vn: myName, head, how, t: Math.floor(now()) });
  else { const b = G.bots.find(x => x.id === fromId); if (b) b.k++; }
}

function gotKill(name, head, how) {
  G.k++;
  G.streak++;
  if (G.load.cls === 'berserker' && G.me.alive) G.me.hp = Math.min(G.cls.hp, G.me.hp + 50);
  const xp = G.room ? 100 : 20, coins = G.room ? 50 : 10; // 봇은 보상이 적습니다
  ctx.net.addStats({ kills: 1, xp, coins });
  tone(660, .1, .14, 'triangle');
  tone(990, .18, .14, 'triangle', .09);
  banner(G.streak > 1 ? `${G.streak}연속 처치` : head ? '헤드샷' : '처치', `${name}   +${xp} 경험치  +${coins} 코인`);
  feed(`${ctx.user().profile.nick}  ▸ ${how} ▸  ${name}`);
}

// 내가 상대를 맞혔을 때
function dealDamage(target, dmg, head) {
  if (target.shield && !current().melee) dmg = '반사';
  G.hitTime = head ? .2 : .13;
  G.numbers.push({ p: [target.pos[0], target.pos[1] + 2.05, target.pos[2]], v: dmg, head, t: .7 });
  tone(head ? 1900 : 1250, .05, .09, 'sine');
}
const reflecting = () => performance.now() < G.shieldUntil;
function damageBot(b, dmg, head, how, gun = false) {
  if (!b.alive) return;
  if (gun && b.shield) return hurtMe(Math.round(dmg * .5), b.id, b.n, false, b.pos, '반사');
  if (b.cls === 'mirror' && performance.now() > b.skillAt) { b.skillAt = performance.now() + 9000; b.skill = 2; b.shield = true; }
  b.hp -= dmg;
  if (b.hp <= 0) {
    b.alive = false;
    b.respawn = 3;
    b.d++;
    gotKill(b.n, head, how);
  }
}

function onEvent(e) {
  if (!G) return;
  const myId = ctx.user().uid, hit = e.hits?.[myId], dist = p => Math.hypot(p[0] - G.me.pos[0], p[2] - G.me.pos[2]);
  if (e.type === 'shot' && Array.isArray(e.o)) {
    if (!ITEMS[e.w]?.melee) addTracer(e.o, e.e);
    gunSound(e.w, clamp(1 - dist(e.o) / 45, 0, 1));
    if (hit && reflecting() && !ITEMS[e.w]?.melee) { // 총알을 쏜 사람에게 돌려보냅니다
      G.room.emit({ type: 'reflect', from: myId, n: ctx.user().profile.nick, to: e.from, dmg: Math.round(hit.dmg * .5), t: Math.floor(now()) });
      tone(1500, .12, .14, 'triangle');
    } else if (hit) hurtMe(clamp(hit.dmg, 0, 250), e.from, e.n, hit.head, e.o, ITEMS[e.w]?.name || '무기');
  } else if (e.type === 'throw' && Array.isArray(e.p) && Array.isArray(e.v) && ITEMS[e.kind]) {
    G.nades.push({ kind: e.kind, p: [...e.p], v: [...e.v], t: 1.6, mine: false });
  } else if (e.type === 'boom' && Array.isArray(e.p)) {
    detonate(e.kind, e.p);
    if (hit) hurtMe(clamp(hit.dmg, 0, 250), e.from, e.n, false, e.p, '수류탄');
  } else if (e.type === 'reflect') {
    if (e.to === myId) hurtMe(clamp(e.dmg, 0, 250), e.from, e.n, false, G.others.get(e.from)?.pos, '반사');
  } else if (e.type === 'pad' && Array.isArray(e.p) && e.p.every(Number.isFinite)) {
    addPad(e.p);
  } else if (e.type === 'kill') {
    if (e.to === myId && e.from !== myId) gotKill(e.vn, e.head, e.how);
    else feed(`${e.kn}  ▸ ${e.how} ▸  ${e.vn}`);
  }
}

const addTracer = (a, b) => G.tracers.push({ a, b, life: .08 });

// ═════════════ 무기 ═════════════
const current = () => ITEMS[G.guns[G.slot].id];
const spreadNow = () => {
  const w = current(), m = G.me, moving = Math.hypot(m.vx, m.vz) / 8;
  if (w.melee) return 0;
  return w.spread * (G.ads > .7 ? (w.scope ? 0 : .35) : 1) + G.bloom + (w.scope && G.ads > .7 ? 0 : moving * .012) + (m.ground ? 0 : .025) - (m.crouch ? w.spread * .2 : 0);
};

function attack() {
  const g = G.guns[G.slot], w = current(), m = G.me, me = ctx.user();
  input.sprint = false;
  m.safeUntil = 0; // 공격하면 무적 해제
  G.stealthUntil = 0;
  G.loudAt = performance.now();
  if (w.melee) return melee(w, g.id);
  if (g.ammo <= 0) return reload();
  g.ammo--;
  G.cooldown = w.gap;
  G.kick = 1;
  G.flashShot = .05;
  gunSound(g.id);

  const eye = eyeOf(m), hits = new Map(), spread = spreadNow();
  const aimYaw = m.yaw, aimPitch = m.pitch + G.punch;
  const muzzle = [eye[0] - Math.sin(m.yaw) * .6 + Math.cos(m.yaw) * .16 * (1 - G.ads), eye[1] - .14, eye[2] - Math.cos(m.yaw) * .6 - Math.sin(m.yaw) * .16 * (1 - G.ads)];
  let end = eye;
  for (let i = 0; i < (w.pellets || 1); i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread;
    const d = dirOf(aimYaw + Math.cos(a) * r, aimPitch + Math.sin(a) * r);
    let best = null, dist = Math.min(wallDistance(eye, d), w.range || 80);
    for (const t of enemies()) {
      if (t.alive === false) continue;
      const h = hitTest(eye, d, t, dist);
      if (h) { best = { t, head: h.head }; dist = h.t; }
    }
    end = eye.map((v, k) => v + d[k] * dist);
    if (best) {
      const h = hits.get(best.t.id) || { dmg: 0, head: false, target: best.t };
      h.dmg += Math.round(w.dmg * (best.head && best.t.cls !== 'mirror' ? (w.scope ? 2 : 1.6) : 1));
      h.head ||= best.head;
      hits.set(best.t.id, h);
    }
    if (i < 3) addTracer(muzzle, end);
  }
  // 반동과 탄퍼짐
  const steady = G.ads > .7 ? .65 : 1;
  G.punch += w.recoil * steady;
  m.pitch = clamp(m.pitch + w.recoil * .22 * steady, -1.5, 1.5);
  m.yaw += (Math.random() - .5) * w.recoil * .5;
  G.bloom = Math.min(w.spread * 2.5, G.bloom + w.spread * .4);

  const out = {};
  for (const [id, h] of hits) { out[id] = { dmg: h.dmg, head: h.head }; dealDamage(h.target, h.dmg, h.head); }
  if (G.room) G.room.emit({ type: 'shot', from: me.uid, n: me.profile.nick, w: g.id, o: muzzle, e: end, hits: out, t: Math.floor(now()) });
  else for (const h of hits.values()) damageBot(h.target, h.dmg, h.head, w.name, true);
  if (!g.ammo) reload();
}

function melee(w, id) {
  const m = G.me, me = ctx.user(), eye = eyeOf(m), fwd = dirOf(m.yaw, 0);
  const raging = performance.now() < G.rageUntil;
  G.cooldown = w.gap * (raging ? .8 : 1);
  G.swing = 1;
  gunSound(id);
  let best = null, near = w.range + .35;
  for (const t of enemies()) {
    if (t.alive === false) continue;
    const dx = t.pos[0] - m.pos[0], dz = t.pos[2] - m.pos[2], d = Math.hypot(dx, dz);
    if (d < near && Math.abs(t.pos[1] - m.pos[1]) < 1.6 && (dx * fwd[0] + dz * fwd[2]) / (d || 1) > .6 && canSee(eye, chest(t))) { best = t; near = d; }
  }
  const hits = {};
  if (best) {
    const theirs = dirOf(best.yaw, 0);
    const back = (theirs[0] * fwd[0] + theirs[2] * fwd[2]) > .5;
    const dmg = Math.round(w.dmg * (back ? 2 : 1) * (raging ? 1.5 : 1));
    hits[best.id] = { dmg, head: false };
    dealDamage(best, dmg, back);
  }
  if (G.room) G.room.emit({ type: 'shot', from: me.uid, n: me.profile.nick, w: id, o: eye, e: eye, hits, t: Math.floor(now()) });
  else if (best) damageBot(best, hits[best.id].dmg, false, w.name);
}

function reload() {
  const g = G.guns[G.slot], w = current();
  if (w.melee || G.reloading || !G.me.alive || g.ammo >= w.mag) return;
  G.reloading = w.reload;
  input.ads = false;
  tone(320, .06, .08);
  tone(440, .06, .08, 'square', w.reload * .75);
}
function swap(slot) {
  if (!G.me.alive || slot === G.slot || !G.guns[slot]) return;
  G.prevSlot = G.slot;
  G.slot = slot;
  G.reloading = 0;
  G.cooldown = .3;
  G.kick = 0;
  G.draw = 1;
  input.ads = false;
}

// ═════════════ 유틸과 어빌리티 ═════════════
function useUtil() {
  const m = G.me, id = G.load.util;
  if (!m.alive || G.over || G.util <= 0 || G.cooldown > 0) return;
  if (id === 'medkit') {
    if (m.hp >= G.cls.hp) return;
    G.util--;
    m.hp = Math.min(G.cls.hp, m.hp + 70);
    tone(520, .15, .12, 'sine'); tone(780, .2, .12, 'sine', .1);
    return;
  }
  G.util--;
  G.cooldown = .6;
  m.safeUntil = G.stealthUntil = 0;
  G.loudAt = performance.now();
  const d = dirOf(m.yaw, m.pitch), p = eyeOf(m), v = [d[0] * 15 + m.vx * .5, d[1] * 15 + 3.5, d[2] * 15 + m.vz * .5];
  G.nades.push({ kind: id, p: [...p], v: [...v], t: 1.6, mine: true });
  noise(.15, .2, 700);
  G.room?.emit({ type: 'throw', from: ctx.user().uid, kind: id, p, v, t: Math.floor(now()) });
}

function stepNade(n, dt) {
  n.v[1] -= 18 * dt;
  for (let i = 0; i < 3; i++) {
    const old = n.p[i];
    n.p[i] += n.v[i] * dt;
    const inside = n.p[1] < .1 || SOLIDS.some(b => [0, 1, 2].every(k => n.p[k] > b.min[k] - .1 && n.p[k] < b.max[k] + .1));
    if (inside) { n.p[i] = old; n.v[i] *= -.4; n.v = n.v.map((v, k) => (k === i ? v : v * .6)); }
  }
}

// 터지는 효과 (모든 플레이어의 화면에서 실행)
function detonate(kind, p) {
  const eye = eyeOf(G.me), dist = Math.hypot(p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]);
  const above = [p[0], p[1] + .4, p[2]];
  if (kind === 'frag') {
    G.booms.push({ p, t: .45 });
    noise(.8, clamp(1 - dist / 50, .1, 1) * .8, 700);
    tone(70, .5, clamp(1 - dist / 40, 0, 1) * .3, 'sawtooth');
  } else if (kind === 'smoke') {
    G.smokes.push({ p, t: 10 });
    noise(1.2, clamp(1 - dist / 30, 0, 1) * .25, 1200);
  } else if (kind === 'flash') {
    G.booms.push({ p, t: .2, white: true });
    tone(2400, .5, clamp(1 - dist / 30, 0, 1) * .12, 'sine');
    if (G.me.alive && dist < 24 && canSee(above, eye)) {
      const d = dirOf(G.me.yaw, G.me.pitch);
      const facing = ((p[0] - eye[0]) * d[0] + (p[1] - eye[1]) * d[1] + (p[2] - eye[2]) * d[2]) / (dist || 1);
      G.blind = facing > .35 ? 2.8 : .8;
    }
    for (const b of G.bots) if (b.alive && Math.hypot(b.pos[0] - p[0], b.pos[2] - p[2]) < 24 && canSee(above, chest(b))) b.stun = 2.5;
  }
}

function updateNades(dt) {
  for (const n of G.nades) {
    for (let i = 0; i < 2; i++) stepNade(n, dt / 2);
    n.t -= dt;
    if (n.t > 0 || !n.mine) continue;
    const me = ctx.user(), hits = {}, from = [n.p[0], n.p[1] + .4, n.p[2]];
    if (n.kind === 'frag') {
      const blast = t => {
        const c = chest(t), d = Math.hypot(c[0] - from[0], c[1] - from[1], c[2] - from[2]);
        return d < 6 && canSee(from, c) ? Math.round(clamp(150 * (1 - d / 6.5), 0, 120)) : 0;
      };
      for (const t of enemies()) {
        const dmg = t.alive === false ? 0 : blast(t);
        if (!dmg) continue;
        hits[t.id] = { dmg };
        dealDamage(t, dmg, false);
        if (!G.room) damageBot(t, dmg, false, '수류탄');
      }
      const self = G.me.alive ? Math.round(blast(G.me) * .5) : 0;
      if (self) hurtMe(self, me.uid, me.profile.nick, false, n.p, '수류탄');
    }
    detonate(n.kind, n.p);
    G.room?.emit({ type: 'boom', from: me.uid, n: me.profile.nick, kind: n.kind, p: n.p, hits, t: Math.floor(now()) });
  }
  G.nades = G.nades.filter(n => n.t > 0);
}

function addPad(p) {
  G.pads.push({ min: [p[0] - 1.3, p[1] - .25, p[2] - 1.3], max: [p[0] + 1.3, p[1], p[2] + 1.3], t: CLASSES.builder.time });
  SOLIDS = [...MAP, ...G.pads];
  tone(300, .25, .12, 'triangle');
}
// 발밑에 발판을 만듭니다. 땅에서 쓰면 2.4m 위로 올라섭니다
function placePad() {
  const m = G.me;
  const top = m.ground ? m.pos[1] + 2.4 : Math.max(.3, m.pos[1] - .02);
  const spot = [m.pos[0], top, m.pos[2]];
  if (SOLIDS.some(b => overlaps(spot, b))) return false;
  m.pos[1] = top;
  m.vy = 0;
  addPad(spot);
  G.room?.emit({ type: 'pad', from: ctx.user().uid, p: spot, t: Math.floor(now()) });
  return true;
}

function useAbility() {
  const m = G.me, t = performance.now();
  if (!m.alive || G.over || t < G.abilityAt) return;
  const c = G.cls;
  if (c.icon === 'pad' && !placePad()) return banner('여기엔 만들 수 없습니다');
  G.abilityAt = t + c.cd * 1000;
  if (c.icon === 'dash') {
    const [f, s] = moveInput(), sin = Math.sin(m.yaw), cos = Math.cos(m.yaw);
    let x = -sin * f + cos * s, z = -cos * f - sin * s;
    if (!x && !z) { x = -sin; z = -cos; }
    const len = Math.hypot(x, z);
    m.vx = x / len * 26; m.vz = z / len * 26;
    m.vy = Math.max(m.vy, 2.5);
    m.dash = .18;
    noise(.25, .3, 1800);
  } else if (c.icon === 'mirror') { G.shieldUntil = t + c.time * 1000; tone(900, .4, .14, 'sine'); }
  else if (c.icon === 'scan') { G.scanUntil = t + c.time * 1000; tone(1100, .3, .12, 'sine'); tone(1100, .3, .08, 'sine', .25); }
  else if (c.icon === 'rage') { G.rageUntil = t + c.time * 1000; tone(130, .5, .2, 'sawtooth'); }
  else if (c.icon === 'ghost') { G.stealthUntil = t + c.time * 1000; G.loudAt = 0; tone(500, .5, .08, 'sine'); }
  banner(c.ability);
}

// ═════════════ 봇 ═════════════
function updateBots(dt) {
  const m = G.me, t = performance.now();
  for (const b of G.bots) {
    if (!b.alive) { if ((b.respawn -= dt) <= 0) respawnBot(b); continue; }
    if (b.skill > 0 && (b.skill -= dt) <= 0) b.shield = b.stealth = false;
    if (b.cls === 'ghost' && t > b.skillAt) { b.skillAt = t + 11000; b.skill = 4; b.stealth = true; }
    if ((b.stun -= dt) > 0) { b.yaw += dt * 5; b.shootAt = t + 700; continue; }
    const from = [b.pos[0], b.pos[1] + 1.5, b.pos[2]];
    const see = m.alive && !G.stealth && canSee(from, eyeOf(m)) && !smoked(from, eyeOf(m));
    if ((b.think -= dt) <= 0 || Math.hypot(b.goal[0] - b.pos[0], b.goal[1] - b.pos[2]) < 1) {
      b.think = 2 + Math.random() * 3;
      b.goal = [Math.random() * 36 - 18, Math.random() * 36 - 18];
    }
    const gx = b.goal[0] - b.pos[0], gz = b.goal[1] - b.pos[2], len = Math.hypot(gx, gz) || 1;
    const bx = b.pos[0], bz = b.pos[2];
    move(b, gx / len * 3 * dt, gz / len * 3 * dt, dt);
    b.phase += dt * 9;
    if (b.ground && Math.hypot(b.pos[0] - bx, b.pos[2] - bz) < dt) { b.vy = 6.5; b.think = Math.min(b.think, .8); }
    b.yaw = see ? Math.atan2(b.pos[0] - m.pos[0], b.pos[2] - m.pos[2]) : Math.atan2(-gx, -gz);
    if (!see) b.shootAt = t + 700; // 발견 후 잠깐 뜸을 들입니다
    else if (t > b.shootAt && !G.over) {
      b.shootAt = t + 500 + Math.random() * 500;
      b.stealth = false;
      const dist = Math.hypot(m.pos[0] - b.pos[0], m.pos[2] - b.pos[2]);
      const hit = Math.random() < clamp(.72 - dist / 50 - Math.hypot(m.vx, m.vz) / 30, .08, .6);
      addTracer([b.pos[0], b.pos[1] + 1.3, b.pos[2]], [m.pos[0] + (hit ? 0 : 1.2), m.pos[1] + 1.2, m.pos[2]]);
      gunSound(b.w, clamp(1 - dist / 45, 0, 1) * .7);
      if (hit && reflecting()) damageBot(b, 5, false, '반사');
      else if (hit) hurtMe(9, b.id, b.n, false, b.pos, ITEMS[b.w].name);
    }
  }
}

function syncOthers(dt) {
  const list = G.room.players();
  for (const [id, s] of list) {
    let o = G.others.get(id);
    if (!o) G.others.set(id, o = { id, pos: [s.x, s.y, s.z], yaw: s.ry, phase: 0 });
    const k = Math.min(1, dt * 12), bx = o.pos[0], bz = o.pos[2];
    [s.x, s.y, s.z].forEach((v, i) => { o.pos[i] += (v - o.pos[i]) * (Math.abs(v - o.pos[i]) > 6 ? 1 : k); });
    o.yaw += angleDiff(s.ry, o.yaw) * k;
    const moved = Math.hypot(o.pos[0] - bx, o.pos[2] - bz);
    o.phase = moved > dt ? o.phase + Math.min(moved, 1) * 2.2 : 0;
    Object.assign(o, { n: s.n, alive: s.al, w: s.w, cls: s.c, crouch: s.cr, shield: s.sh, stealth: s.st, hp: s.hp, k: s.r === G.round ? s.k : 0, d: s.r === G.round ? s.d : 0 });
  }
  for (const id of G.others.keys()) if (!list.has(id)) G.others.delete(id);
}

// ═════════════ 점수와 시간 ═════════════
const standings = () => [
  { n: ctx.user().profile.nick, k: G.k, d: G.d, mine: true },
  ...enemies().map(e => ({ n: e.n, k: e.k || 0, d: e.d || 0 })),
].sort((a, b) => b.k - a.k || a.d - b.d);

function renderBoard(title) {
  const table = el('table'), head = el('tr');
  head.append(...['', '닉네임', '처치', '사망'].map(t => el('th', t)));
  table.append(head, ...standings().map((s, i) => {
    const tr = el('tr', null, s.mine ? 'me' : '');
    tr.append(el('td', i + 1), el('td', s.n), el('td', s.k), el('td', s.d));
    return tr;
  }));
  $('board').replaceChildren(el('h2', title), table);
}

function updateRound() {
  if (G.room) G.start = G.room.createdAt; // 모두가 같은 시계를 봅니다
  const elapsed = Math.max(0, (now() - G.start) / 1000);
  const round = Math.floor(elapsed / (ROUND + BREAK)), t = elapsed % (ROUND + BREAK);
  if (round !== G.round) {
    G.round = round;
    G.over = false;
    G.k = G.d = G.streak = 0;
    for (const b of G.bots) b.k = b.d = 0;
    G.smokes = [];
    G.pads = [];
    SOLIDS = MAP;
    G.nades = [];
    spawn();
  }
  if (t >= ROUND && !G.over) {
    G.over = true;
    input.ads = false;
    const table = standings();
    const played = (now() - Math.max(G.joined, G.start + round * (ROUND + BREAK) * 1000)) / 1000;
    if (played >= 60 && (G.k || G.d)) {
      const won = enemies().length > 0 && G.k > 0 && table[0].k === G.k;
      const xp = G.room ? 50 + (won ? 200 : 0) : 20, coins = G.room ? 30 + (won ? 100 : 0) : 20;
      ctx.net.addStats({ matches: 1, wins: won ? 1 : 0, xp, coins });
      banner(won ? '승리' : '경기 종료', `+${xp} 경험치  +${coins} 코인`);
    }
  }
  const left = Math.max(0, Math.ceil((t < ROUND ? ROUND : ROUND + BREAK) - t));
  $('clock').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
}

// ═════════════ 매 프레임 ═════════════
function moveInput() {
  let f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0) - input.my;
  let s = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) + input.mx;
  const len = Math.max(1, Math.hypot(f, s));
  return [f / len, s / len];
}

const scanning = () => performance.now() < G.scanUntil;
const hidden = p => p.stealth && !scanning(); // 은신 중이고 탐지되지 않음

// 조준선에서 가장 가까운, 보이는 적
function aimTarget() {
  const m = G.me, eye = eyeOf(m);
  let best = null, score = .13;
  for (const t of enemies()) {
    if (t.alive === false || hidden(t)) continue;
    const c = chest(t), dx = c[0] - eye[0], dy = c[1] - eye[1], dz = c[2] - eye[2], flat = Math.hypot(dx, dz);
    const yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(dy, flat);
    const off = Math.hypot(angleDiff(yaw, m.yaw), pitch - m.pitch);
    if (off < score && flat < 45 && canSee(eye, c) && !smoked(eye, c)) { score = off; best = { t, yaw, pitch, off, flat }; }
  }
  return best;
}

export function updateMatch(dt) {
  if (!G) return;
  const m = G.me, t = performance.now();
  if (G.room) syncOthers(dt);
  updateRound();
  G.cooldown -= dt;
  G.kick = Math.max(0, G.kick - dt * 9);
  G.punch *= Math.exp(-dt * 8);
  G.bloom *= Math.exp(-dt * 6);
  G.swing = Math.max(0, G.swing - dt / Math.min(.45, current().gap || .45));
  G.draw = Math.max(0, (G.draw || 0) - dt * 5);
  G.flashShot -= dt;
  G.hitTime -= dt;
  G.blind -= dt;
  if (G.hurtDir && (G.hurtDir.t -= dt) <= 0) G.hurtDir = null;
  G.tracers = G.tracers.filter(x => (x.life -= dt) > 0);
  G.booms = G.booms.filter(x => (x.t -= dt) > 0);
  G.smokes = G.smokes.filter(x => (x.t -= dt) > 0);
  G.numbers = G.numbers.filter(x => { x.p[1] += dt * 1.2; return (x.t -= dt) > 0; });
  G.sway = G.sway.map(v => v * Math.exp(-dt * 10));
  updateNades(dt);
  if (G.pads.some(p => p.t <= dt)) { G.pads = G.pads.filter(p => p.t > dt); SOLIDS = [...MAP, ...G.pads]; }
  for (const p of G.pads) p.t -= dt;

  if (!m.alive) {
    if ((m.respawn -= dt) <= 0) spawn();
  } else {
    const max = G.cls.hp;
    if (m.hp < max && t - m.hurtAt > 5000) m.hp = Math.min(max, m.hp + 15 * dt);

    const w = current(), [f, s] = moveInput(), moving = Math.hypot(f, s);
    const wantSprint = (keys.has('ShiftLeft') || input.sprint) && f > .5 && !m.crouch && !input.fire && !input.ads && !G.reloading;
    m.sprinting = wantSprint && m.ground;
    const raging = t < G.rageUntil;
    let speed = 5.6 * G.cls.speed * (raging ? 1.35 : 1) * (w.speed || 1) * (m.sprinting ? 1.45 : 1) * (m.crouch ? .55 : 1) * (input.ads ? .6 : 1);
    const sin = Math.sin(m.yaw), cos = Math.cos(m.yaw);
    const tx = (-sin * f + cos * s) * speed, tz = (-cos * f - sin * s) * speed;
    // 가속과 감속을 두어 미끄러지듯 움직이게 합니다
    const grip = m.dash > 0 ? 0 : m.slide > 0 ? 1.6 : m.ground ? 13 : 3;
    const a = Math.min(1, grip * dt);
    m.vx += (tx - m.vx) * a;
    m.vz += (tz - m.vz) * a;
    m.dash -= dt;
    if (m.slide > 0 && (m.slide -= dt) <= 0) m.crouch = false; // 슬라이딩이 끝나면 일어섭니다
    move(m, m.vx * dt, m.vz * dt, dt);
    if (m.ground) G.airJump = G.load.cls === 'acrobat';
    if (G.jump && (m.ground || G.airJump)) {
      if (!m.ground) { G.airJump = false; noise(.18, .2, 2600); }
      m.vy = 7.3; m.crouch = false; m.slide = 0; m.ground = false;
    }
    G.jump = false;
    // 유령: 능력을 쓰는 중이거나, 앉아서 가만히 있으면 투명
    const still = m.crouch && m.slide <= 0 && moving < .1 && t - G.loudAt > 1200;
    G.stealth = G.load.cls === 'ghost' && (t < G.stealthUntil || still);
    if (m.ground && moving > .1 && m.slide <= 0) G.bob += dt * speed * 1.7;

    const g = G.guns[G.slot];
    if (G.reloading && (G.reloading -= dt) <= 0) { G.reloading = 0; g.ammo = w.mag; }
    G.ads += ((input.ads && !w.melee && !G.reloading ? 1 : 0) - G.ads) * Math.min(1, dt * 14);

    // 터치 조작 보조
    const target = isTouch && (ctx.settings.assist || ctx.settings.autofire) && G.blind <= 0 ? aimTarget() : null;
    if (target && ctx.settings.assist && (input.fire || input.ads)) {
      const pull = Math.min(1, dt * 3.5);
      m.yaw += angleDiff(target.yaw, m.yaw) * pull;
      m.pitch += (target.pitch - m.pitch) * pull * .6;
    }
    G.assistNear = target && ctx.settings.assist;
    const auto = isTouch && ctx.settings.autofire && target && (w.melee ? target.flat < w.range : target.off < .05 && target.flat < (w.range || 60));
    if ((input.fire || auto) && !G.over && !G.reloading && G.cooldown <= 0 && (w.auto || w.melee || !input.pulled || auto)) {
      input.pulled = true;
      attack();
    }
  }
  if (G.bots.length && !G.over) updateBots(dt);
}

// ═════════════ 그리기와 HUD ═════════════
export function drawMatch() {
  if (!G) return;
  const m = G.me, R = ctx.R, t = performance.now(), g = G.guns[G.slot], w = current();
  const ads = G.ads;
  const zoom = 1 + (w.zoom ? (w.zoom - 1) * ads : 0);
  const base = Math.tan(40 * Math.PI / 180) * (R.aspect < 1 ? 1.25 : 1) * (m.sprinting || m.dash > 0 ? 1.07 : 1);
  const tanHalf = base / zoom;
  const bobY = m.alive && m.ground ? Math.sin(G.bob) * .035 * (1 - ads) : 0;
  const eyeH = m.alive ? (m.crouch ? 1.12 : 1.6) : .5;
  G.eyeH = G.eyeH === undefined ? eyeH : G.eyeH + (eyeH - G.eyeH) * .25;
  const eye = [m.pos[0], m.pos[1] + G.eyeH + bobY, m.pos[2]];
  G.roll += ((m.slide > 0 ? .07 : m.alive ? -input.mx * .012 : .35) - G.roll) * .15;
  const vp = R.scene({ eye, yaw: m.yaw, pitch: m.pitch + G.punch, fov: 2 * Math.atan(tanHalf), roll: G.roll });

  for (const p of enemies()) if (p.alive !== false && !hidden(p)) R.player(p);
  for (const p of G.pads) { // 발판
    const size = p.max.map((v, i) => v - p.min[i]), at = p.min.map((v, i) => v + size[i] / 2);
    R.box(T(...at), size, p.t < 2 && Math.floor(p.t * 8) % 2 ? [1, .9, .6] : [.98, .7, .18], { edge: .07 });
  }
  for (const n of G.nades) R.parts(mul(T(...n.p), RY(n.t * 9), RX(n.t * 13)), n.kind);
  for (const x of G.tracers) {
    const d = x.b.map((v, i) => v - x.a[i]), len = Math.hypot(...d) || 1;
    const mid = x.a.map((v, i) => v + d[i] / 2);
    R.box(mul(T(...mid), RY(Math.atan2(-d[0], -d[2])), RX(Math.asin(d[1] / len))), [.02, .02, len], [1, .86, .4], { flat: 1, alpha: .85 });
  }
  for (const b of G.booms) {
    const k = 1 - b.t / .45;
    for (let i = 0; i < (b.white ? 1 : 14); i++) {
      const a = i * 2.4, r = b.white ? 0 : k * 3.2 * (1 - (i % 3) * .2);
      R.box(mul(T(b.p[0] + Math.cos(a) * r, b.p[1] + .4 + (i % 5) * k * .6, b.p[2] + Math.sin(a) * r), RY(a), RX(a)),
        [1, 1, 1].map(() => (b.white ? 1.4 : .75 * (1 - k) + .1)), b.white ? [1, 1, 1] : [[1, .8, .25], [1, .45, .2], [.35, .3, .32]][i % 3], { flat: 1 });
    }
  }
  // 반투명한 것은 마지막에
  for (const p of enemies()) if (p.alive !== false && hidden(p)) R.player({ ...p, alpha: .07 });
  for (const p of enemies()) if (p.alive !== false && p.shield) R.box(T(p.pos[0], p.pos[1] + 1, p.pos[2]), [1.3, 2.2, 1.3], [.75, .88, 1], { alpha: .4, flat: 1, edge: .04 });
  for (const s of G.smokes) {
    const grow = Math.min(1, (10 - s.t) * 2), alpha = Math.min(.62, s.t / 3);
    for (let i = 0; i < 12; i++) {
      const a = i * 2.39 + s.t * .15, r = 1.5 * grow * (.3 + (i % 4) * .23), size = (1.3 + (i % 3) * .5) * grow;
      R.box(mul(T(s.p[0] + Math.cos(a) * r, s.p[1] + .7 + (i % 3) * .55, s.p[2] + Math.sin(a) * r), RY(a)), [size, size, size], [.82, .8, .83], { alpha, flat: 1 });
    }
  }

  const scoped = ads > .85 && w.scope;
  if (m.alive && !scoped) {
    const sprint = m.sprinting ? 1 : 0;
    G.sprintPose = (G.sprintPose || 0) + (sprint - (G.sprintPose || 0)) * .2;
    const sp = G.sprintPose, sw = G.swing, rl = G.reloading ? Math.sin(Math.min(1, (1 - G.reloading / w.reload)) * Math.PI) : 0;
    const side = Math.min(.29, .24 * R.aspect);
    const bx = Math.cos(G.bob / 2) * .016 * (1 - ads), by = -Math.abs(Math.sin(G.bob / 2)) * .016 * (1 - ads);
    const slash = sw > 0 ? Math.sin(sw * Math.PI) : 0;
    R.viewmodel({
      id: g.id, color: G.cls.color, flash: w.melee ? 0 : G.flashShot,
      x: side * (1 - ads) + bx + G.sway[0] - slash * (g.id === 'hammer' ? .15 : .42),
      y: -.25 + ads * (g.id === 'sniper' ? .12 : .1) + by + G.sway[1] - rl * .16 - G.draw * .35 + (w.melee ? .03 : 0),
      z: -.54 - (R.aspect < 1 ? .22 : 0) + G.kick * .07 - (w.melee ? slash * .14 : 0),
      rx: G.kick * .09 - rl * .7 - G.draw * .6 + (g.id === 'hammer' ? .9 - slash * 1.6 : w.melee ? .35 - slash * .7 : 0),
      ry: (w.melee ? .25 + slash * .9 : .05 * (1 - ads)) + sp * .75 + G.sway[0] * .5,
      rz: rl * .5 + sp * .2 + (w.melee ? -.2 + slash * .9 : 0),
    });
  }
  drawHud(vp, eye, tanHalf, scoped);
}

function project(vp, p) {
  const c = [0, 1, 3].map(r => vp[r] * p[0] + vp[4 + r] * p[1] + vp[8 + r] * p[2] + vp[12 + r]);
  return c[2] <= 0 ? null : [(c[0] / c[2] + 1) * 50, (1 - c[1] / c[2]) * 50];
}

function setText(id, value) {
  const n = $(id);
  if (n.textContent !== value) n.textContent = value;
}

function drawHud(vp, eye, tanHalf, scoped) {
  const m = G.me, g = G.guns[G.slot], w = current(), t = performance.now();
  show('scope', scoped);
  // 지금 누르면 무엇이 되는지 버튼에 표시
  const pose = m.slide > 0 || (m.sprinting && !m.crouch) ? 'slide' : m.crouch ? 'stand' : 'crouch';
  const button = $('tCrouch');
  if (button.dataset.pose !== pose) {
    button.dataset.pose = pose;
    button.innerHTML = `${ICONS[pose]}<small>${{ slide: '슬라이드', stand: '일어서기', crouch: '앉기' }[pose]}</small>`;
    button.setAttribute('aria-label', button.textContent);
  }
  const cross = $('cross');
  cross.hidden = !m.alive || G.over || scoped;
  cross.style.setProperty('--gap', `${w.melee ? 3 : clamp(spreadNow() / tanHalf * innerHeight / 2 + 3, 3, 90)}px`);
  cross.classList.toggle('dot', w.melee || G.ads > .7);
  cross.classList.toggle('on', !!G.assistNear);
  $('hitmark').style.opacity = G.hitTime > 0 ? 1 : 0;
  $('hitmark').classList.toggle('head', G.hitTime > .14);

  const hp = Math.ceil(m.hp);
  setText('hpText', String(hp));
  setText('clsName', `${G.cls.name}  ${G.k}처치 ${G.d}사망`);
  $('hpBar').style.width = `${100 * hp / G.cls.hp}%`;
  $('hpBar').classList.toggle('low', hp < G.cls.hp * .35);
  setText('ammoText', w.melee ? '∞' : G.reloading ? '장전 중' : String(g.ammo));
  setText('magText', w.melee || G.reloading ? '' : `/ ${w.mag}`);
  setText('gunName', w.name);
  $('reloadRing').style.width = G.reloading ? `${100 * (1 - G.reloading / w.reload)}%` : '0';

  const cd = Math.max(0, (G.abilityAt - t) / 1000);
  for (const id of ['abilityBtn', 'abilitySlot']) {
    $(id).classList.toggle('ready', cd <= 0);
    $(id).style.setProperty('--cd', `${100 * cd / G.cls.cd}%`);
    $(id).dataset.left = cd > 0 ? Math.ceil(cd) : '';
  }
  for (const id of ['utilBtn', 'utilSlot']) {
    $(id).dataset.left = G.util;
    $(id).classList.toggle('empty', !G.util);
  }
  [...$('slots').querySelectorAll('[data-slot]')].forEach((b, i) => b.classList.toggle('on', i === G.slot));

  $('hurt').style.opacity = m.alive ? clamp(.75 - hp / G.cls.hp + Math.max(0, .55 - (t - m.hurtAt) / 500), 0, .9) : .7;
  if (G.hurtDir && m.alive) {
    const a = angleDiff(Math.atan2(-(G.hurtDir.pos[0] - m.pos[0]), -(G.hurtDir.pos[2] - m.pos[2])), m.yaw);
    $('hurtDir').style.cssText = `opacity:${G.hurtDir.t};transform:rotate(${-a}rad)`;
  } else $('hurtDir').style.opacity = 0;
  $('blind').style.opacity = clamp(G.blind / 1.4, 0, 1);
  $('shieldFx').style.opacity = t < G.shieldUntil ? 1 : 0;
  $('rageFx').style.opacity = t < G.rageUntil ? 1 : 0;
  $('ghostFx').style.opacity = G.stealth ? 1 : 0;
  setText('center', G.over ? '' : !m.alive ? `${Math.ceil(m.respawn)}초 후 다시 출격` : !w.melee && !g.ammo && !G.reloading ? '장전하세요' : '');

  const showBoard = G.over || keys.has('Tab');
  show('board', showBoard);
  if (showBoard && t - G.lastBoard > 200) { G.lastBoard = t; renderBoard(G.over ? '경기 종료. 곧 다음 경기' : '점수판'); }

  // 이름표, 레이더 표시, 피해 숫자
  const marks = [], scan = scanning(), from = eyeOf(m);
  for (const p of enemies()) {
    if (p.alive === false) continue;
    if (hidden(p)) continue;
    const visible = canSee(from, chest(p)) && !smoked(from, chest(p));
    const wounded = G.load.cls === 'hunter' && p.hp <= CLASSES[p.cls]?.hp / 2;
    const marked = scan || wounded;
    if (!visible && !marked) continue;
    const at = project(vp, [p.pos[0], p.pos[1] + (marked && !visible ? 1.1 : 2.25), p.pos[2]]);
    if (!at) continue;
    const tag = el('div', marked && !visible ? '' : p.n, marked ? 'tag scan' : 'tag');
    tag.style.left = `${at[0]}%`;
    tag.style.top = `${at[1]}%`;
    marks.push(tag);
  }
  for (const n of G.numbers) {
    const at = project(vp, n.p);
    if (!at) continue;
    const d = el('div', n.v, n.head ? 'num head' : 'num');
    d.style.cssText = `left:${at[0]}%;top:${at[1]}%;opacity:${Math.min(1, n.t * 3)}`;
    marks.push(d);
  }
  $('tags').replaceChildren(...marks);
}

function buildSlots() {
  const items = [G.load.primary, G.load.secondary, G.load.melee].map((id, i) => {
    const b = el('button', null, 'slot');
    b.dataset.slot = i;
    const img = el('img');
    img.src = ctx.images[id];
    img.alt = ITEMS[id].name;
    b.append(el('kbd', i + 1), img);
    return b;
  });
  const util = el('button', null, 'slot small');
  util.id = 'utilSlot';
  const uimg = el('img');
  uimg.src = ctx.images[G.load.util];
  uimg.alt = ITEMS[G.load.util].name;
  util.append(el('kbd', 'G'), uimg);
  const ab = el('button', null, 'slot small ability');
  ab.id = 'abilitySlot';
  ab.innerHTML = ICONS[G.cls.icon];
  ab.append(el('kbd', 'E'));
  $('slots').replaceChildren(...items, util, ab);
  $('abilityBtn').innerHTML = ICONS[G.cls.icon];
  const bimg = el('img');
  bimg.src = ctx.images[G.load.util];
  bimg.alt = ITEMS[G.load.util].name;
  $('utilBtn').replaceChildren(bimg);
}

// ═════════════ 조작 ═════════════
function lockPointer() {
  const c = $('view');
  try {
    // 가능하면 마우스 가속을 끕니다
    c.requestPointerLock({ unadjustedMovement: true })?.catch?.(() => c.requestPointerLock()?.catch?.(() => {}));
  } catch { try { c.requestPointerLock(); } catch {} }
}
export function openMenu(open) {
  if (!G) return;
  show('pause', open);
  if (open) { input.fire = input.ads = input.sprint = false; input.mx = input.my = 0; keys.clear(); document.exitPointerLock?.(); }
  else if (!isTouch) lockPointer();
}
function look(dx, dy, sens) {
  if (!G?.me.alive) return;
  const zoom = 1 + ((current().zoom || 1) - 1) * G.ads;
  const k = sens * ctx.settings.sens / zoom * (G.assistNear ? .65 : 1);
  G.me.yaw -= dx * k;
  G.me.pitch = clamp(G.me.pitch - dy * k, -1.5, 1.5);
  G.sway = [clamp(G.sway[0] - dx * .00025, -.05, .05), clamp(G.sway[1] + dy * .00025, -.04, .04)];
}
function toggleCrouch() {
  const m = G.me;
  if (!m.alive) return;
  if (m.slide > 0) { m.slide = 0; m.crouch = false; return; } // 슬라이딩 중에 누르면 바로 일어섬
  if (!m.crouch && m.sprinting) { // 달리다가 누르면 슬라이딩. 끝나면 다시 달립니다
    m.vx *= 1.5; m.vz *= 1.5;
    m.slide = .55;
    m.crouch = true;
    m.sprinting = false;
    noise(.35, .2, 900);
    return;
  }
  m.crouch = !m.crouch;
  input.sprint = false;
}

function bindInput() {
  const canvas = $('view');
  addEventListener('keydown', e => {
    if (!G) return;
    if (['Tab', 'Space', 'F5'].includes(e.code) || ((e.ctrlKey || e.metaKey) && ['KeyR', 'KeyS', 'KeyD', 'KeyW'].includes(e.code))) e.preventDefault();
    if (e.code === 'Escape') return openMenu($('pause').hidden);
    if (!$('pause').hidden || e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Space') G.jump = true;
    if (e.code === 'KeyR') reload();
    if (e.code.startsWith('Digit')) swap(+e.code.slice(5) - 1);
    if (e.code === 'KeyQ') swap(G.prevSlot);
    if (e.code === 'KeyG') useUtil();
    if (e.code === 'KeyE') useAbility();
    if (e.code === 'KeyC') toggleCrouch();
    if (e.code === 'KeyF') { swap(2); G.cooldown = .1; input.fire = true; input.pulled = false; setTimeout(() => { input.fire = false; }, 160); }
  });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); input.fire = false; });
  canvas.addEventListener('mousedown', e => {
    if (!G || isTouch || !$('pause').hidden) return;
    unlockAudio();
    if (document.pointerLockElement !== canvas) return lockPointer();
    if (e.button === 0) { input.fire = true; input.pulled = false; }
    if (e.button === 2) input.ads = true;
  });
  addEventListener('mouseup', e => {
    if (e.button === 0) input.fire = false;
    if (e.button === 2 && !isTouch) input.ads = false;
  });
  addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('wheel', e => { if (G && $('pause').hidden) swap((G.slot + (e.deltaY > 0 ? 1 : 2)) % 3); }, { passive: true });
  addEventListener('mousemove', e => {
    if (document.pointerLockElement === canvas) look(clamp(e.movementX, -250, 250), clamp(e.movementY, -250, 250), .0022);
  });
  document.addEventListener('pointerlockchange', () => { if (G && !isTouch && !document.pointerLockElement) openMenu(true); });

  // 터치: 왼쪽 = 이동 스틱(위로 끝까지 밀면 달리기), 나머지 = 시점
  const touches = new Map(), knob = $('stick').firstElementChild;
  canvas.addEventListener('pointerdown', e => {
    if (!G || !isTouch) return;
    unlockAudio();
    const stick = e.clientX < innerWidth * .42 && ![...touches.values()].some(x => x.stick);
    touches.set(e.pointerId, { stick, x: e.clientX, y: e.clientY });
    canvas.setPointerCapture(e.pointerId);
    if (stick) {
      input.sprint = false;
      show('stick', true);
      Object.assign($('stick').style, { left: e.clientX + 'px', top: e.clientY + 'px' });
      knob.style.transform = '';
    }
  });
  canvas.addEventListener('pointermove', e => {
    const p = touches.get(e.pointerId);
    if (!p || !G) return;
    if (p.stick) {
      const dx = (e.clientX - p.x) / 48, dy = (e.clientY - p.y) / 48, len = Math.max(1, Math.hypot(dx, dy));
      input.mx = dx / len;
      input.my = dy / len;
      input.sprint = dy < -1.5 && Math.abs(dx) < 1;
      knob.style.transform = `translate(${input.mx * 40}px, ${input.my * 40}px)`;
      $('stick').classList.toggle('sprint', input.sprint);
    } else {
      look(e.clientX - p.x, e.clientY - p.y, .0058);
      p.x = e.clientX; p.y = e.clientY;
    }
  });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, e => {
    const p = touches.get(e.pointerId);
    touches.delete(e.pointerId);
    if (p?.stick) {
      input.mx = input.my = 0;
      show('stick', false);
    }
  });

  const press = (node, down, up = () => {}, drag = false) => {
    let at = null;
    node.addEventListener('pointerdown', e => {
      e.preventDefault();
      e.stopPropagation();
      unlockAudio();
      node.setPointerCapture(e.pointerId);
      at = [e.clientX, e.clientY];
      node.classList.add('down');
      if (G) down();
    });
    if (drag) node.addEventListener('pointermove', e => { // 버튼을 누른 채 끌면 조준
      if (!at) return;
      look(e.clientX - at[0], e.clientY - at[1], .0058);
      at = [e.clientX, e.clientY];
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) node.addEventListener(type, () => {
      if (!at) return;
      at = null;
      node.classList.remove('down');
      if (G) up();
    });
  };
  const fireOn = () => { input.fire = true; input.pulled = false; }, fireOff = () => { input.fire = false; };
  press($('tFire'), fireOn, fireOff, true);
  press($('tFire2'), fireOn, fireOff, true);
  press($('tJump'), () => { G.jump = true; }, () => {}, true);
  press($('tAds'), () => { input.ads = !input.ads; input.sprint = false; }, () => {}, true);
  press($('tCrouch'), toggleCrouch);
  press($('tReload'), reload);
  press($('abilityBtn'), useAbility);
  press($('utilBtn'), useUtil);
  $('slots').addEventListener('pointerdown', e => {
    const b = e.target.closest('button');
    if (!b || !G) return;
    e.preventDefault();
    if (b.dataset.slot) swap(+b.dataset.slot);
    else if (b.id === 'utilSlot') useUtil();
    else useAbility();
  });
  press($('menuBtn'), () => openMenu(true));
}

// 내 컴퓨터에서 시험할 때만 쓰는 확인용 창구
export const debug = { get game() { return G; }, input, swap, useUtil, useAbility, toggleCrouch };
