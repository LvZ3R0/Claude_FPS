// 경기 진행: 이동, 사격, 근접, 아이템, 어빌리티, 봇, 화면 표시, 조작
import { STEALTH, SHARD, streakBonus, ITEMS, CLASSES, DROPS, HALF, ZONE, SHIELD_MS, REFLECT, FIRE, MINE, WALL, WAVE, HOOK, REWIND, BOT_LEVELS, SLIDE, MOVE, SURVIVAL, PERKS, armorOf, mapOf } from './data.js?v=12';
import { progress, titleName } from './feats.js?v=12';
import { createReferee, sideOf, isBot, WIN_SCORE, ROUND_LIMIT } from './world.js?v=12';
import { newGear, cycle, canTake, equip, spend, spoils, absorb, BAG_SIZE } from './inventory.js?v=12';
import { makeOffer, renderPicks, renderPerks, renderResult } from './results.js?v=12';
import { advance, unlock } from './missions.js?v=12';
import { applyLayout, closeEditor } from './layout.js?v=12';
import { createGuard } from './guard.js?v=12';
import { createChat, cleanText } from './chat.js?v=12';
import { mul, T, RX, RY } from './render.js?v=12';
import { ICONS } from './icons.js?v=12';

const $ = id => document.getElementById(id);
const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text; // 닉네임은 항상 글자로만 표시 (코드 삽입 방지)
  if (cls) n.className = cls;
  return n;
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const show = (id, on) => { $(id).hidden = !on; };

let ctx;               // { net, R, settings, images, user(), onExit(message), onRoom(room) }
let G = null;          // 경기 중일 때만 존재
let chat;
const keys = new Set();
const input = { fire: false, pulled: false, ads: false, mx: 0, my: 0, sprint: false };
export const isTouch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1;
export const running = () => !!G;

// ═════════════ 충돌과 판정 ═════════════
const RADIUS = .4, HEIGHT = 1.8;
let BASE = mapOf('yard').boxes; // 지금 맵
let SOLIDS = BASE; // 지도 + 만든 발판과 방벽
const overlaps = (p, b) =>
  p[0] + RADIUS > b.min[0] && p[0] - RADIUS < b.max[0] &&
  p[1] + HEIGHT > b.min[1] && p[1] < b.max[1] - 1e-4 &&
  p[2] + RADIUS > b.min[2] && p[2] - RADIUS < b.max[2];

function move(ent, dx, dz, dt) {
  const p = ent.pos;
  for (const [axis, delta] of [[0, dx], [2, dz]]) {
    p[axis] = clamp(p[axis] + delta, -(HALF - .4), HALF - .4); // 높이 올라가도 담장 밖으로는 못 나감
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
  let t = d[1] < 0 ? -o[1] / d[1] : 100;
  for (const b of SOLIDS) t = Math.min(t, rayBox(o, d, b.min, b.max));
  return Math.min(t, 100);
}
// 레일건은 얇은 벽(두께 1 이하) 하나를 뚫고 그 뒤의 첫 벽에서 멈춥니다
const thin = b => Math.min(b.max[0] - b.min[0], b.max[2] - b.min[2]) <= 1;
function pierceDistance(o, d) {
  const floor = d[1] < 0 ? -o[1] / d[1] : 100;
  const hits = SOLIDS.map(b => ({ b, t: rayBox(o, d, b.min, b.max) })).filter(h => h.t < floor).sort((a, b) => a.t - b.t);
  if (hits[0] && thin(hits[0].b)) hits.shift();
  return Math.min(hits[0]?.t ?? floor, 100);
}
function canPierce(a, b) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(...d) || 1;
  return pierceDistance(a, d.map(v => v / len)) >= len - .05;
}
function hitTest(o, d, target, limit) {
  const p = target.pos, k = target.sz || 1, neck = (target.crouch ? 1.02 : 1.42) * k;
  const body = rayBox(o, d, [p[0] - .4 * k, p[1], p[2] - .4 * k], [p[0] + .4 * k, p[1] + neck, p[2] + .4 * k]);
  const head = rayBox(o, d, [p[0] - .28 * k, p[1] + neck, p[2] - .28 * k], [p[0] + .28 * k, p[1] + neck + .52 * k, p[2] + .28 * k]);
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
function speaker(pan) { // pan: -1 왼쪽 ~ 1 오른쪽
  if (!pan || !audio.createStereoPanner) return audio.destination;
  const p = audio.createStereoPanner();
  p.pan.value = pan;
  p.connect(audio.destination);
  return p;
}
function tone(freq, dur, vol = .12, type = 'square', delay = 0, pan = 0) {
  if (!audio || !ctx.settings.volume) return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + delay;
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * .3), t + dur);
  g.gain.setValueAtTime(vol * ctx.settings.volume, t);
  g.gain.exponentialRampToValueAtTime(.001, t + dur);
  o.connect(g).connect(speaker(pan));
  o.start(t);
  o.stop(t + dur);
}
let noiseBuf;
function noise(dur, vol, cutoff = 2200, pan = 0) {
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
  s.connect(f).connect(g).connect(speaker(pan));
  s.start(t, Math.random() * .4);
  s.stop(t + dur);
}
function gunSound(id, vol = 1, pan = 0, muffled = false) {
  const w = ITEMS[id];
  if (!w || w.melee) return noise(.12, .2 * vol, 900, pan);
  if (id === 'flamer') return noise(.16, .26 * vol, muffled ? 450 : 900, pan);
  if (id === 'launcher') { noise(.22, .4 * vol, 600, pan); return tone(110, .18, .2 * vol, 'sine', 0, pan); }
  const big = ['sniper', 'shotgun', 'revolver', 'railgun', 'dmr', 'sawed'].includes(id);
  noise(big ? .3 : .11, (big ? .5 : .28) * vol, (big ? 1500 : 3200) * (muffled ? .45 : 1), pan);
  tone(big ? 120 : 210, big ? .2 : .07, .12 * vol, 'square', 0, pan);
}
// 어떤 위치의 소리가 내 귀에 어느 쪽에서, 얼마나 크게 들리는지
function spatial(pos, range) {
  const m = G.me, dx = pos[0] - m.pos[0], dz = pos[2] - m.pos[2], d = Math.hypot(dx, dz) || 1;
  const right = (dx * Math.cos(m.yaw) - dz * Math.sin(m.yaw)) / d, front = -(dx * Math.sin(m.yaw) + dz * Math.cos(m.yaw)) / d;
  return { vol: clamp(1 - d / range, 0, 1), pan: clamp(right * Math.min(1, d / 4), -1, 1) * .9, muffled: front < -.3 };
}
// 발소리. 앉아서 걷거나 은신 중이면 나지 않습니다
function footsteps() {
  for (const p of everyone()) {
    const last = p.step ??= { x: p.pos[0], y: p.pos[1], z: p.pos[2], walked: 0 };
    const moved = Math.hypot(p.pos[0] - last.x, p.pos[2] - last.z), level = Math.abs(p.pos[1] - last.y) < .12;
    [last.x, last.y, last.z] = p.pos;
    if (p.alive === false || p.crouch || p.stealth || !level || moved > 2) continue;
    if ((last.walked += moved) < 2.1) continue;
    last.walked = 0;
    const s = spatial(p.pos, 24), k = s.vol * (mate(p.id) ? .3 : 1);
    if (k <= 0) continue;
    noise(.07, .34 * k, s.muffled ? 420 : 850, s.pan);
    tone(85, .07, .1 * k, 'sine', 0, s.pan);
  }
}

// ═════════════ 시작과 끝 ═════════════
const now = () => (G.room ? ctx.net.now() : Date.now());
const wave = () => G.mode === 'wave'; // 생존 모드
// 생존 모드에서 고른 강화. 다른 방식에서는 늘 0
const perk = k => G.perks[k] || 0;
const maxHp = () => G.cls.hp + 25 * perk('hp');
const magOf = id => Math.round((ITEMS[id].mag || 0) * (1 + .3 * perk('mag')));
const power = () => 1 + .15 * perk('dmg');
const cooldownOf = c => c.cd * .8 ** perk('cd');
const freshGun = id => ({ id, ammo: magOf(id) });

export function initMatch(context) {
  if (ctx) return; // 한 번만
  ctx = context;
  chat = createChat({ send: sendChat, onClose: () => closeOverlay() });
  bindInput();
}

const MODE_NAMES = { dm: '데스매치', round: `${WIN_SCORE}점 내기`, team: `팀전 ${WIN_SCORE}점`, wave: '생존' };
// setup = 대기방에서 정한 것 { mode, map, level, bots, teams, order, run }
export function startMatch(room, setup) {
  if (G) return;
  const load = ctx.user().profile.load;
  const mode = setup.mode, map = mapOf(setup.map);
  BASE = SOLIDS = map.boxes;
  G = {
    room, mode, setup, map, run: setup.run, hold: null, publishedAt: 0, ref: null, world: { loot: [], match: null }, inv: newGear(load.util), guard: createGuard(canSee, canPierce, mode === 'wave' ? 12 : 1), // 생존 모드는 상대가 AI 뿐이라 강화를 감안해 넉넉히
    perks: {}, perkOffer: null, lives: 1, earned: { xp: 0, coins: 0 }, burst: null, spawnAt: 0, botSeq: Math.random() * 100 | 0, bossAt: '', matchShards: 0, shardId: 0, spin: 0, charge: 0, opened: [], titlesWon: [],
    aimed: new Map(), credited: new Map(), pending: new Map(), rejected: new Map(), phaseKey: '', speedUntil: 0, overlay: false, pick: null, worldAt: 0, shown: false, joined: 0, liveFrom: 0, game: null, over: false, k: 0, d: 0, dmg: 0, streak: 0,
    showResult: null, voted: false, votedAt: 0, offer: null, choice: 0, death: null, pings: [], pingAt: 0, zoneTick: 0, zoned: false, todo: {}, flushAt: 0, feats: {}, killAt: -1e9, multi: 0, nemesis: '', shots: 0, hits: 0, heads: 0, best: 0, slidAt: -1e9, groundAt: 0, slideAt: 0, itemSig: '', gearSig: '',
    me: { pos: [0, 0, 0], vy: 0, vx: 0, vz: 0, ground: true, yaw: 0, pitch: 0, hp: 100, alive: true, respawn: 0, hurtAt: 0, safeUntil: 0, crouch: false, slide: 0, dash: 0 },
    load, cls: CLASSES[load.cls], guns: [], slot: 0, prevSlot: 0, util: 0,
    cooldown: 0, dt: 0, reloading: 0, reloadTime: 1, kick: 0, punch: 0, bloom: 0, swing: 0, flashShot: 0, ads: 0, sway: [0, 0], bob: 0, heat: 0, hot: false,
    abilityAt: 0, shieldUntil: 0, scanUntil: 0, rageUntil: 0, stealthUntil: 0, slowUntil: 0, loudAt: 0, stealth: false, jump: false, airJump: true, pads: [], blind: 0, roll: 0,
    past: [], pastAt: 0, hook: null, hooks: [], lunge: null, waves: [], mines: [], fires: [],
    others: new Map(), botSeen: new Map(), bots: [], tracers: [], nades: [], smokes: [], booms: [], numbers: [], hitTime: 0, hurtDir: null,
    sendTimer: null, lastBoard: 0,
  };
  G.joined = G.liveFrom = now();
  if (!room) {
    if (mode !== 'wave') { // 생존 모드의 AI 는 웨이브마다 나옵니다
      for (const b of setup.bots) G.bots.push(makeBot(b));
      for (const b of G.bots) respawnBot(b);
    }
  } else {
    room.onEvent(onEvent);
    room.onStatus(feed);
    room.onLost(message => leaveMatch(message));
    // 대기방에서 함께 출발한 사람이 모두 들어올 때까지 방장은 잠깐 기다립니다
    if (room.isHost) G.hold = { ids: setup.order.filter(id => id !== myId() && room.players().has(id)), until: performance.now() + 5000 };
  }
  G.sendTimer = setInterval(netTick, 80); // 1초에 약 12번 내 위치 전송
  spawn();
  if (mode !== 'dm' && room && !room.isHost) sitOut(); // 진행 중인 라운드에는 다음부터 참여
  hostTick();
  show('hud', true); show('touch', isTouch);
  show('pingBtn', !!room || mode === 'team');
  applyLayout();
  $('feed').replaceChildren(); $('tags').replaceChildren(); $('banner').textContent = '';
  chat.clear();
  const where = !room ? (mode === 'wave' ? '혼자 하기' : '봇 연습') : room.info.max === 2 ? '1:1 대결' : room.info.listed ? `공개 방 ${room.code}` : `방 코드 ${room.code}`;
  $('roomInfo').textContent = `${where}  ${MODE_NAMES[mode]}  ${map.name}`;
  buildSlots();
  if (!isTouch) lockPointer();
}

// 경기 화면만 정리합니다. 방에는 남습니다
function endMatch() {
  closeEditor();
  flushTally();
  if (G.mode === 'wave') for (const b of G.bots) G.room?.dropAs(b.id);
  clearInterval(G.sendTimer);
  G = null;
  chat.clear();
  SOLIDS = BASE;
  input.fire = input.ads = input.sprint = false;
  input.mx = input.my = 0;
  keys.clear();
  document.exitPointerLock?.();
  for (const id of ['hud', 'touch', 'pause', 'board', 'stick', 'pickBtn', 'result', 'picks', 'deathInfo']) show(id, false);
}
export function leaveMatch(message = '') {
  if (!G) return;
  G.room?.leave();
  endMatch();
  ctx.onExit(message);
}
// 모두 대기방으로. 방장이 부르면 손님들도 따라옵니다
function toRoom() {
  if (!G) return;
  const room = G.room;
  if (room?.isHost && room.setup) { room.setup.state = 'wait'; room.publish(); }
  endMatch();
  ctx.onRoom(room);
}

// ═════════════ AI ═════════════
const botName = id => `AI ${+id.slice(3) + 1}`;
function makeBot(b, old) {
  const bot = { id: b.id, n: botName(b.id), cls: b.cls, w: b.w, level: b.level, pos: [0, 0, 0], vy: 0, ground: true, yaw: 0, k: 0, d: 0, dmg: 0, goal: [0, 0], think: 0, shootAt: 0, phase: 0, stun: 0, skillAt: 0, skill: 0, rage: 0, slow: 0, scan: 0, push: null, seed: Math.random() * 9 };
  if (old) Object.assign(bot, { k: old.k, d: old.d, dmg: old.dmg, pos: [...old.pos], hp: old.hp, alive: old.alive, respawn: old.alive ? 0 : 1, safeUntil: 0 });
  return bot;
}
// 방장이 AI 를 맡습니다. 방장이 바뀌면 이어받고, 사람이 들어와 자리가 모자라면 뺍니다
function manageBots() {
  const setup = G.room.setup ?? G.setup;
  G.setup = setup;
  const people = 1 + [...G.room.players().values()].filter(s => !s.ai).length;
  const keep = setup.bots.slice(0, Math.max(0, setup.max - people));
  if (keep.length !== setup.bots.length) {
    for (const b of setup.bots) if (!keep.includes(b)) G.room.dropAs(b.id);
    setup.bots = keep;
    G.room.publish();
  }
  if (G.bots.length === keep.length && keep.every((b, i) => G.bots[i].id === b.id)) return;
  G.bots = keep.map(b => {
    const have = G.bots.find(x => x.id === b.id);
    if (have) return have;
    const old = G.botSeen.get(b.id), bot = makeBot(b, old);
    if (!old) respawnBot(bot);
    return bot;
  });
  for (const b of keep) G.others.delete(b.id);
}
const pick = list => list[Math.random() * list.length | 0];
// 생존 모드: [처음 나오는 웨이브, 종류]
const WAVE_CLASSES = [[1, 'acrobat'], [1, 'builder'], [3, 'berserker'], [6, 'ghost'], [8, 'shock'], [8, 'grappler'], [11, 'mirror'], [11, 'hunter'], [11, 'chrono']];
const WAVE_GUNS = [[1, 'rifle'], [1, 'smg'], [3, 'lmg'], [5, 'burst'], [7, 'dmr']];
// 웨이브가 높을수록 튼튼하고 아프게 때립니다. 돌격병·중장갑·보스가 섞입니다
function waveBot(x) {
  const n = x.wave, open = list => list.filter(([from]) => n >= from).map(([, k]) => k);
  const boss = n % SURVIVAL.boss === 0 && G.bossAt !== `${x.game}:${n}`;
  if (boss) G.bossAt = `${x.game}:${n}`;
  const roll = Math.random(), hp = 55 + n * 7;
  const kind = boss ? { w: 'lmg', cls: 'shock', name: 'AI 보스', hp: (350 + n * 60) * (.7 + .3 * humans()), sz: 1.7, mul: 1.3 }
    : n >= 4 && roll < .15 ? { w: 'lmg', name: 'AI 중장갑', hp: hp * 2.5, sz: 1.25 }
    : n >= 2 && roll < .38 ? { w: 'knife', name: 'AI 돌격', hp: hp * .8 }
    : { w: pick(open(WAVE_GUNS)), name: 'AI 병사', hp };
  const bot = makeBot({ id: `bot${G.botSeq++ % 100}`, cls: kind.cls ?? pick(open(WAVE_CLASSES)), w: kind.w, level: G.setup.level });
  Object.assign(bot, { n: kind.name ?? bot.n, max: Math.round(kind.hp), sz: kind.sz || 1, mul: (.55 + Math.min(.6, n * .04)) * (kind.mul || 1), diedAt: 0 });
  respawnBot(bot);
  return bot;
}
// 방장이 웨이브에 맞춰 AI 를 내보내고, 쓰러진 AI 는 잠깐 뒤에 치웁니다
function waveTick() {
  const x = G.world.match, t = performance.now();
  if (!x) return;
  const gone = b => x.phase === 'count' || x.phase === 'wait' || (!b.alive && t - b.diedAt > 900);
  for (const b of G.bots) if (gone(b)) { G.room?.dropAs(b.id); G.others.delete(b.id); }
  G.bots = G.bots.filter(b => !gone(b));
  if (x.phase !== 'live' || t < G.spawnAt) return;
  const together = Math.min(7, 2 + Math.floor((x.wave + 1) / 2) + humans() - 1); // 한꺼번에 나와 있는 수
  if (G.bots.filter(b => b.alive).length >= Math.min(together, x.left)) return;
  G.spawnAt = t + 900;
  G.bots.push(waveBot(x));
}
function botState(b) {
  const r = v => Math.round(v * 100) / 100, t = performance.now();
  return {
    n: b.n, x: r(b.pos[0]), y: r(b.pos[1]), z: r(b.pos[2]), ry: r(b.yaw), al: b.alive, pr: b.alive && t < b.safeUntil, w: b.w, fc: '', g: [false, false], c: b.cls,
    cr: false, sh: !!b.shield, st: !!b.stealth, rg: t < b.rage, sz: b.sz || 0, ai: true, hp: Math.max(0, Math.ceil(b.hp)), k: b.k, d: b.d, dm: Math.round(b.dmg), r: G.game ?? 0, t: Math.floor(ctx.net.now()),
  };
}

function sendState() {
  if (!G?.room) return;
  const m = G.me, r = v => Math.round(v * 100) / 100;
  G.room.send({
    n: ctx.user().profile.nick, x: r(m.pos[0]), y: r(m.pos[1]), z: r(m.pos[2]), ry: r(m.yaw),
    ti: ctx.user().profile.title ?? '', al: m.alive, cm: ctx.user().profile.camo?.[G.guns[G.slot].id] ?? '', pr: m.alive && performance.now() < m.safeUntil, rg: performance.now() < G.rageUntil, w: G.guns[G.slot].id, fc: ctx.user().profile.identity?.code ?? '', g: [G.inv.head > 0, G.inv.body > 0], c: G.load.cls, cr: m.crouch, sh: performance.now() < G.shieldUntil, st: G.stealth, hp: Math.ceil(m.hp),
    k: G.k, d: G.d, dm: Math.round(G.dmg), r: G.game ?? 0, t: Math.floor(ctx.net.now()),
  });
}

// 나를 뺀 모두 (다른 사람 + AI). G.bots 는 내가 직접 움직이는 AI
const everyone = () => (G.room ? [...G.others.values(), ...G.bots] : G.bots);
const humans = () => 1 + (G.room ? [...G.others.values()].filter(o => !o.ai).length : 0);
const myId = () => ctx.user().uid;
const match = () => G.world.match;
const teamOf = id => match()?.teams?.[id];
// 생존 모드에서는 사람끼리 한편, AI 끼리 한편
const mate = id => id !== myId() && (G.mode === 'wave' ? !isBot(id) : G.mode === 'team' && teamOf(id) !== undefined && teamOf(id) === teamOf(myId()));
const foes = () => everyone().filter(p => !mate(p.id));
const rounds = () => G.mode === 'round' || G.mode === 'team'; // 라운드로 겨루는 방식
// 라운드 방식에서는 '진행 중'과 '상대 대기'일 때만 다칠 수 있습니다
const fighting = () => !G.over && (!rounds() || ['wait', 'live'].includes(match()?.phase));
const frozen = () => rounds() && match()?.phase === 'count';

function players() {
  const me = { id: ctx.user().uid, alive: G.me.alive, hp: Math.ceil(G.me.hp), pos: G.me.pos };
  const bots = G.bots.map(b => ({ id: b.id, alive: b.alive, hp: b.hp, pos: b.pos }));
  if (!G.room) return [me, ...bots];
  return [me, ...[...G.room.players()].filter(([id, x]) => !x.lb && !(G.bots.length && isBot(id))).map(([id, x]) => ({ id, alive: x.al, hp: x.hp, pos: [x.x, x.y, x.z] })), ...bots];
}
function hostTick() {
  if (!G) return;
  if (G.room && !G.room.isHost) { G.ref = null; G.bots = []; return; }
  if (G.room) {
    if (wave()) G.setup = G.room.setup ?? G.setup;
    else manageBots();
  }
  if (G.hold) {
    if (performance.now() < G.hold.until && G.hold.ids.some(id => G.room.players().get(id)?.lb !== false)) return;
    G.hold = null;
  }
  G.ref ??= createReferee(G.mode, G.world.match ? G.world : null, { solo: !G.room, map: G.setup.map, teams: G.setup.teams }); // 방장이 바뀌면 이어받습니다
  const changed = G.ref.tick(G.room ? ctx.net.now() : Date.now(), players());
  G.world = G.ref.state;
  if (wave()) waveTick();
  if (G.room && (changed || performance.now() - G.worldAt > 1000)) {
    G.worldAt = performance.now();
    G.room.emit({ type: 'world', loot: G.world.loot, match: G.world.match });
  }
}
function netTick() {
  hostTick();
  sendState();
  sendVote();
  if (!G) return;
  if (performance.now() - G.flushAt > 3000) { G.flushAt = performance.now(); flushTally(); }
  const room = G.room;
  if (!room) return;
  if (room.isHost) {
    for (const b of G.bots) room.sendAs(b.id, botState(b));
    if (performance.now() - G.publishedAt > 2000) { G.publishedAt = performance.now(); room.publish(); }
    const x = match(); // 리매치가 모이지 않으면 모두 대기방으로
    if (x?.phase === 'over' && now() >= x.until) toRoom();
  } else if (room.setup && (room.setup.state === 'wait' || room.setup.run !== G.run)) toRoom();
}

// 방장이 보낸 내용도 모양을 확인합니다
function readWorld(e) {
  const x = e.match;
  if (!Array.isArray(e.loot) || !x || !['wait', 'count', 'live', 'end', 'over'].includes(x.phase)) return;
  const ids = a => (Array.isArray(a) ? a.slice(0, 16).map(String) : []), num = v => Number(v) || 0;
  G.world = {
    loot: e.loot.slice(0, 60).filter(i => Object.hasOwn(DROPS, i?.k) && Array.isArray(i.p) && i.p.every(Number.isFinite)),
    match: { phase: x.phase, game: num(x.game), round: num(x.round), scores: { ...x.scores }, until: num(x.until), winner: x.winner ?? null,
      roster: ids(x.roster), teams: { ...x.teams }, seats: ids(x.seats), votes: ids(x.votes), wave: num(x.wave), left: num(x.left) },
  };
}

// ═════════════ 아이템 ═════════════
function sendDrop(kinds) {
  if (!kinds.length) return;
  const p = G.me.pos.map(v => Math.round(v * 100) / 100);
  if (G.ref) G.ref.drop(ctx.user().uid, kinds, p);
  else G.room?.emit({ type: 'drop', kinds, p });
}
function requestTake(item) {
  const t = performance.now();
  if (t - (G.pending.get(item.id) ?? -1e9) < 500) return;
  G.pending.set(item.id, t);
  if (G.ref) {
    const k = G.ref.take({ id: ctx.user().uid, alive: G.me.alive, pos: G.me.pos }, item.id);
    if (k) receive(k);
  } else G.room?.emit({ type: 'take', iid: item.id });
}
const SLOT_ORDER = ['primary', 'secondary', 'melee'];
// AI 를 상대로 한 것과, 사람이 나 혼자일 때 얻는 것은 AI 난이도에 따라 셉니다 (AI 가 아예 없으면 가장 낮은 비율)
const aiLevel = () => BOT_LEVELS[wave() || everyone().some(p => isBot(p.id)) ? G.setup.level : 'easy'] ?? BOT_LEVELS.normal;
const rate = victim => (!wave() && G.room && humans() > 1 && !(victim && isBot(victim)) ? 1 : aiLevel().reward);
// 조건형 무기: 기록이 계정에 쌓이고, 채우면 해금됩니다
const wantShard = () => G.matchShards < SHARD.perMatch && !ctx.user().profile.owned.includes('railgun');
function record(stat, n) {
  let opened = [];
  ctx.net.update(p => { opened = unlock(p, stat, n); });
  for (const id of opened) {
    const need = ITEMS[id].special.need;
    G.opened.push(id);
    banner(`${ITEMS[id].name} 해금`, `${stat === 'shards' ? `조각 ${need}개를 모았습니다` : `누적 피해 ${need}을 채웠습니다`}  상점에서 장착하세요`, 2600);
    feed(`${ITEMS[id].name} 해금! 상점에서 장착하세요`);
    tone(520, .12, .14, 'triangle'); tone(780, .12, .14, 'triangle', .1); tone(1180, .25, .14, 'triangle', .2);
  }
}
function receive(k, reward = false) {
  const d = DROPS[k];
  if (!d || !G.me.alive) return;
  if (d.type === 'shard') {
    tone(880, .1, .1, 'sine'); tone(1320, .16, .1, 'sine', .08);
    feed(`조각 획득  ${Math.min(ctx.user().profile.unlock.shards + rate(), ITEMS.railgun.special.need)}/${ITEMS.railgun.special.need}`);
    tally('loot', 1);
    G.matchShards++;
    return record('shards', rate());
  }
  if (d.type === 'weapon') {
    const slot = ITEMS[k].slot, i = ['primary', 'secondary', 'melee'].indexOf(slot), old = G.inv.weapons[slot];
    G.guns[i] = freshGun(k);
    G.inv.weapons[slot] = k;
    if (i === G.slot) { G.reloading = 0; G.draw = 1; G.cooldown = .25; input.ads = false; }
    if (old) sendDrop([old]);
    buildSlots();
  } else sendDrop(equip(G.inv, k));
  tone(720, .08, .1, 'triangle'); tone(1080, .12, .1, 'triangle', .06);
  feed(`획득: ${d.name}`);
  if (!reward) tally('loot', 1);
}
// 가까이 있는 아이템 줍기
function announceShard() {
  const shard = G.world.loot.find(i => i.k === 'shard');
  if (!shard || shard.id === G.shardId || G.over) return;
  G.shardId = shard.id;
  feed('가운데에 조각이 나타났습니다');
  tone(660, .12, .09, 'sine'); tone(880, .12, .09, 'sine', .12); tone(1320, .2, .09, 'sine', .24);
  for (const b of G.bots) { b.goal = [shard.p[0], shard.p[2] - 2]; b.think = 5; } // AI 도 가운데로 모입니다
}
function updateLoot() {
  announceShard();
  let ask = null;
  const m = G.me;
  if (m.alive && !G.over && !frozen()) for (const item of G.world.loot) {
    if (Math.hypot(item.p[0] - m.pos[0], item.p[2] - m.pos[2]) > 1.3 || Math.abs(item.p[1] - m.pos[1]) > 1.6) continue;
    const how = canTake(G.inv, item.k, G.guns, wantShard());
    if (how === 'auto') requestTake(item);
    else if (how === 'ask') ask ??= item;
  }
  G.pick = ask;
  show('pickBtn', !!ask);
  if (!ask) return;
  const bar = $('slots').getBoundingClientRect();
  if (bar.height) Object.assign($('pickBtn').style, { bottom: 'auto', top: `${bar.top > 100 ? bar.top - 50 : bar.bottom + 8}px` });
  const d = DROPS[ask.k];
  setText('pickBtn', d.type === 'use' ? `${DROPS[G.inv.bag[G.inv.sel].k].name} → ${d.name} 바꾸기` : `${d.name} ${d.type === 'feet' ? '바꿔 신기' : '줍기'}`);
}

// ═════════════ 채팅 ═════════════
function sendChat(text) {
  if (!G) return;
  chat.add(ctx.user().profile.nick, text, true);
  G.room?.emit({ type: 'chat', from: myId(), text });
}
function openOverlay() {
  G.overlay = true;
  input.fire = input.ads = input.sprint = false;
  input.mx = input.my = 0;
  keys.clear();
  show('stick', false);
  if (!isTouch) document.exitPointerLock?.();
}
function closeOverlay() {
  if (!G) return;
  G.overlay = !!G.showResult; // 결과 화면이 떠 있으면 마우스를 놓아 둡니다
  if (!G.overlay && !isTouch && $('pause').hidden) lockPointer();
}
function openChat() {
  if (!G || !$('pause').hidden) return;
  openOverlay();
  chat.open(!isTouch);
}

// ═════════════ 일일 미션 ═════════════
function tally(kind, n, victim) { G.todo[kind] = (G.todo[kind] || 0) + n * rate(victim); }
// 도전 과제 기록. AI 상대로 한 것은 난이도 비율
function feat(key, n = 1, victim) { G.feats[key] = (G.feats[key] || 0) + n * rate(victim); }
function flushFeats() {
  if (!Object.keys(G.feats).length) return;
  const deltas = G.feats;
  let done = [];
  G.feats = {};
  ctx.net.update(p => { done = progress(p, deltas); });
  for (const d of done) {
    feed(d.camo ? `${d.name} ${d.goal}처치  +${d.coins} 코인, '${d.camo}' 무늬` : `도전 과제 달성: ${d.name} ${d.goal}  +${d.coins} 코인`);
    if (d.camo) banner(`${d.name} 단계 달성`, `'${d.camo}' 무늬와 ${d.coins} 코인. 상점에서 바꿀 수 있습니다`, 2000);
    if (d.title) G.titlesWon.push(d.title);
    if (d.title) banner(`칭호 '${d.title}' 획득`, '로비의 도전 탭에서 달 수 있습니다', 2200);
  }
}
function flushTally() {
  if (G) flushFeats();
  if (!G || !Object.keys(G.todo).length) return;
  const deltas = G.todo;
  let finished = [];
  G.todo = {};
  ctx.net.update(p => { finished = advance(p, deltas); });
  for (const m of finished) feed(`일일 미션 완료: ${m.name}  +${m.coins} 코인`);
  if (deltas.dmg) record('dmg', deltas.dmg);
}

// ═════════════ 핑 ═════════════
function addPing(p, n, foe) {
  G.pings = G.pings.filter(x => x.n !== n);
  G.pings.push({ p, n, foe, t: 5 });
  const { pan } = spatial(p, 80);
  tone(foe ? 1400 : 980, .1, .1, 'sine', 0, pan); tone(foe ? 1400 : 1300, .14, .1, 'sine', .1, pan);
}
function ping() {
  if (!G || !G.me.alive || G.over || (!G.room && G.mode !== 'team') || performance.now() - G.pingAt < 1200) return;
  G.pingAt = performance.now();
  const m = G.me, eye = eyeOf(m), d = dirOf(m.yaw, m.pitch), aimed = aimTarget();
  const reach = Math.min(wallDistance(eye, d), 60) - .2;
  const p = (aimed ? aimed.t.pos : eye.map((v, k) => (k === 1 ? Math.max(0, v + d[k] * reach) : v + d[k] * reach))).map(v => Math.round(v * 10) / 10);
  const nick = ctx.user().profile.nick;
  addPing(p, nick, !!aimed);
  G.room?.emit({ type: 'ping', from: myId(), n: nick, p, foe: !!aimed });
  for (const b of G.bots) if (mate(b.id)) { b.goal = [p[0], p[2]]; b.think = 4; } // 연습에서는 내 편 봇이 그곳으로 옵니다
}


function safeSpot() {
  let best = G.map.spawns[0], score = -1; // 다른 사람에게서 가장 먼 출발점
  for (const [x, z] of G.map.spawns) {
    const s = Math.min(50, ...foes().filter(e => e.alive !== false).map(e => Math.hypot(e.pos[0] - x, e.pos[2] - z))) + Math.random() * 8;
    if (s > score) { score = s; best = [x, z]; }
  }
  return best;
}
function roundSpot(id) {
  const round = match()?.round ?? 0, ids = [myId(), ...everyone().map(e => e.id)].sort();
  if (G.mode !== 'team') return G.map.spawns[(round * 2 + ids.indexOf(id)) % G.map.spawns.length];
  const t = teamOf(id) ?? 0, ours = ids.filter(x => (teamOf(x) ?? 0) === t);
  return G.map.teamSpawns[(t + round) % 2][Math.max(0, ours.indexOf(id)) % 4];
}
function sitOut() {
  G.me.alive = false;
  G.me.hp = 0;
  G.me.respawn = Infinity;
}
// 생존 모드의 AI 는 사람에게서 떨어진 곳에 나타납니다
function botSpot() {
  const people = [G.me, ...(G.room ? G.others.values() : [])].filter(p => p.alive !== false);
  const ranked = G.map.spawns.map(([x, z]) => ({ x, z, d: Math.min(99, ...people.map(p => Math.hypot(p.pos[0] - x, p.pos[2] - z))) })).sort((a, b) => b.d - a.d);
  const far = ranked.filter(s => s.d > 18), s = far.length ? pick(far) : ranked[0];
  return [s.x + Math.random() - .5, s.z + Math.random() - .5];
}
function spawn() {
  const m = G.me, [x, z] = rounds() && match() && match().phase !== 'wait' ? roundSpot(myId()) : safeSpot();
  G.cls = CLASSES[G.load.cls];
  Object.assign(m, { pos: [x, 0, z], vx: 0, vy: 0, vz: 0, yaw: Math.atan2(x, z), pitch: 0, hp: maxHp(), alive: true, safeUntil: performance.now() + (rounds() ? 1500 : SHIELD_MS), crouch: false, slide: 0, dash: 0 });
  G.guns = SLOT_ORDER.map(slot => freshGun(G.load[slot]));
  G.slot = G.prevSlot = 0;
  G.inv = newGear(G.load.util);
  G.speedUntil = 0;
  G.death = null;
  G.reloading = G.blind = G.punch = G.bloom = G.charge = G.spin = G.heat = 0;
  G.shieldUntil = G.rageUntil = G.stealthUntil = G.slowUntil = 0;
  G.stealth = G.jump = G.hot = false;
  G.hook = G.lunge = G.burst = null;
  G.past = [];
  input.ads = false;
  if (G.shown) buildSlots();
}
function respawnBot(b) {
  const [x, z] = wave() ? botSpot() : rounds() && match() && match().phase !== 'wait' ? roundSpot(b.id) : safeSpot();
  Object.assign(b, { pos: [x, 0, z], vy: 0, hp: b.max ?? CLASSES[b.cls].hp, alive: true, respawn: 0, stun: 0, skill: 0, shield: false, stealth: false, rage: 0, slow: 0, push: null, safeUntil: G.mode === 'dm' ? performance.now() + SHIELD_MS : 0 });
}

// ═════════════ 피해와 처치 ═════════════
function feed(text) {
  const line = el('div', text);
  $('feed').append(line);
  setTimeout(() => line.remove(), 4500);
}
let bannerTimer, bannerHeld = 0, bannerNext = null;
// hold(ms) = 해금처럼 놓치면 안 되는 알림. 그동안 온 알림은 끝난 뒤에 보여 줍니다
function banner(title, sub = '', hold = 0) {
  if (!hold && performance.now() < bannerHeld) { bannerNext = [title, sub]; return; }
  if (hold) {
    bannerHeld = performance.now() + hold;
    setTimeout(() => {
      if (performance.now() < bannerHeld) return;
      const next = bannerNext;
      bannerNext = null;
      if (next && G) banner(...next);
    }, hold + 20);
  }
  $('banner').replaceChildren(el('b', title), el('span', sub));
  $('banner').classList.remove('pop');
  void $('banner').offsetWidth;
  $('banner').classList.add('pop');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { $('banner').textContent = ''; }, hold || 1800);
}

const story = (...parts) => parts.filter(Boolean).join('  ▸ ');
// raw = 구역 피해. 장비와 무적을 무시합니다
function hurtMe(dmg, fromId, fromName, head, fromPos, how, raw = false) {
  const m = G.me, t = performance.now();
  if (!m.alive || !fighting() || (!raw && t < m.safeUntil)) return;
  if (!raw) {
    if (G.load.cls === 'builder' && BOOM_HOW.includes(how)) dmg = Math.round(dmg * .5);
    dmg = Math.round(dmg * armorOf(G.load.cls, G.guns[G.slot].id, t < G.rageUntil) * .9 ** perk('armor'));
    dmg = absorb(G.inv, dmg, head);
    G.loudAt = t; // 맞으면 잠깐 모습이 드러남
    navigator.vibrate?.(40);
  }
  m.hp -= dmg;
  m.hurtAt = t;
  if (fromPos) G.hurtDir = { pos: fromPos, t: 1 };
  tone(95, .16, raw ? .08 : .2, 'sawtooth');
  if (m.hp > 0) return;
  if (wave() && G.lives > 0) { // 예비 목숨
    G.lives--;
    m.hp = Math.round(maxHp() * .6);
    m.safeUntil = t + 3000;
    banner('다시 일어섰습니다', G.lives ? `남은 목숨 ${G.lives}` : '남은 목숨이 없습니다');
    tone(330, .3, .16, 'triangle'); tone(660, .3, .14, 'triangle', .15);
    return;
  }
  const myName = ctx.user().profile.nick;
  const foe = fromId && fromId !== myId() ? everyone().find(p => p.id === fromId) : null;
  G.death = foe
    ? { title: `${fromName}에게 쓰러짐`, info: `${how}   거리 ${Math.round(Math.hypot(foe.pos[0] - m.pos[0], foe.pos[2] - m.pos[2]))}m   상대 남은 체력 ${Math.max(0, Math.ceil(foe.hp))}` }
    : { title: raw ? '구역 밖에서 쓰러짐' : `내 ${how}에 쓰러짐`, info: '' };
  m.hp = 0;
  m.alive = false;
  if (foe) G.nemesis = fromId;
  G.charge = G.spin = 0;
  G.hook = G.lunge = G.burst = null;
  m.respawn = (rounds() && match()?.phase !== 'wait') || (wave() && match()?.phase === 'live') ? Infinity : 3;
  sendDrop(spoils(G.inv)); // 주운 것은 그 자리에 떨어집니다
  G.inv = newGear(G.load.util);
  G.d++;
  G.streak = 0;
  input.ads = false;
  ctx.net.addStats({ deaths: 1 });
  feed(story(fromName, head ? `${how} (헤드샷)` : how, myName));
  G.room?.emit({ type: 'kill', from: myId(), to: fromId || '', kn: fromName, vn: myName, head, how, t: Math.floor(now()) });
  const b = G.bots.find(x => x.id === fromId); // 내가 움직이는 AI 가 처치
  if (b) b.k++;
}

const BLAST_HOW = { frag: '수류탄', mine: '지뢰', shell: ITEMS.launcher.name };
const BOOM_HOW = [...Object.values(BLAST_HOW), '화염병'];
// 처치한 방법(무기 이름)에서 숙련도를 쌓을 무기를 찾습니다
const WEAPON_BY_NAME = Object.fromEntries(Object.entries(ITEMS).filter(([, w]) => w.slot !== 'util').map(([id, w]) => [w.name, id]));
const MELEE_HOW = Object.values(ITEMS).filter(w => w.melee).map(w => w.name);
const MULTI = ['더블 킬', '트리플 킬', '쿼드라 킬', '학살'];
// 이번 처치가 어떤 처치였는지 (칭호·도전 과제와 알림에 씁니다)
function killStory(head, how, victim) {
  const m = G.me, t = performance.now(), foe = everyone().find(p => p.id === victim);
  const boom = BOOM_HOW.includes(how), melee = MELEE_HOW.includes(how), gun = !boom && !melee && how !== '반사';
  const far = foe ? Math.round(Math.hypot(foe.pos[0] - m.pos[0], foe.pos[2] - m.pos[2])) : 0;
  G.multi = t - G.killAt < 4000 ? G.multi + 1 : 1;
  G.killAt = t;
  const k = {
    boom, melee, far,
    slide: m.alive && !boom && (m.slide > 0 || t - G.slidAt < 300),
    air: m.alive && !boom && t - G.groundAt > 150,
    long: m.alive && gun && far >= 25,
    revenge: victim === G.nemesis,
    first: G.k === 1 && everyone().every(p => !p.k),
  };
  if (k.revenge) G.nemesis = '';
  if (head) G.heads++;
  G.best = Math.max(G.best, G.streak);
  for (const key of ['kills', head && 'heads', melee && 'melee', boom && 'boom', k.slide && 'slide', k.air && 'air', k.long && 'long', k.revenge && 'revenge', G.multi >= 2 && 'multi']) if (key) feat(key, 1, victim);
  G.feats.streak = Math.max(G.feats.streak || 0, Math.floor(G.streak * rate(victim)));
  G.feats.top = G.best;
  (G.feats.cls ??= []).push(G.load.cls);
  return k;
}

function gotKill(name, head, how, victim) {
  G.k++;
  G.streak++;
  const k = killStory(head, how, victim);
  tally('kills', 1, victim);
  if (head) tally('heads', 1, victim);
  const weapon = WEAPON_BY_NAME[how];
  if (weapon) { const gun = G.feats.gun ??= {}; gun[weapon] = (gun[weapon] || 0) + rate(victim); }
  const heal = (G.load.cls === 'berserker' ? 50 : 0) + 10 * perk('leech');
  if (heal && G.me.alive) G.me.hp = Math.min(maxHp(), G.me.hp + heal);
  const bonus = streakBonus(G.streak), r = rate(victim) * (wave() ? SURVIVAL.reward : 1), xp = Math.round(100 * bonus * r), coins = Math.round(50 * bonus * r);
  G.earned.xp += xp; G.earned.coins += coins;
  ctx.net.addStats({ kills: 1, xp, coins });
  tone(660, .1, .14, 'triangle');
  tone(990, .18, .14, 'triangle', .09);
  const multi = G.multi >= 2 ? MULTI[Math.min(G.multi - 2, MULTI.length - 1)] : '';
  const medals = [k.first && '첫 처치', k.revenge && '복수', head && multi && '헤드샷', k.slide && '슬라이딩 처치', k.air && '공중 처치', k.long && `원거리 ${k.far}m`, G.streak > 1 && `${G.streak}연속 (보상 ${bonus}배)`].filter(Boolean);
  if (multi) tone(1320, .22, .14, 'triangle', .2);
  banner(multi || (head ? '헤드샷' : '처치'), `${name}   +${xp} 경험치  +${coins} 코인${medals.length ? `\n${medals.join('   ')}` : ''}`);
  feed(story(ctx.user().profile.nick, head ? `${how} (헤드샷)` : how, name));
}

// 내가 상대를 맞혔을 때
function dealDamage(target, dmg, head, gun = false) {
  const t = performance.now();
  const guarded = target.safe || t < target.safeUntil; // 출격 보호막
  if (guarded) dmg = '보호';
  else {
    if (gun && target.shield) dmg -= Math.round(dmg * REFLECT);
    dmg = Math.round(dmg * armorOf(target.cls, target.w, target.rg || t < target.rage));
  }
  G.aimed.set(target.id, t);
  if (typeof dmg === 'number') {
    const done = Math.min(dmg, Math.max(0, target.hp ?? dmg)); // 남은 체력까지만 셉니다
    G.dmg += done;
    tally('dmg', done, target.id);
  }
  G.hitTime = head ? .2 : .13;
  G.numbers.push({ p: [target.pos[0], target.pos[1] + 2.05, target.pos[2]], v: dmg, head, t: .7 });
  tone(head ? 1900 : 1250, .05, .09, 'sine');
}
const reflecting = () => performance.now() < G.shieldUntil;
const sameTeam = (a, b) => (G.mode === 'wave' ? isBot(a) === isBot(b) : G.mode === 'team' && teamOf(a) !== undefined && teamOf(a) === teamOf(b));
function botDown(b) {
  b.alive = false;
  b.respawn = rounds() || wave() ? Infinity : 3;
  b.diedAt = performance.now();
  b.d++;
  if (wave()) G.ref?.killed();
}
// 내가 움직이는 AI 가 사람(from)에게 맞았을 때
function damageBot(b, dmg, head, how, gun = false, from = myId()) {
  if (!b.alive || !fighting() || sameTeam(from, b.id)) return;
  if (performance.now() < b.safeUntil) return;
  const mine = from === myId(), attacker = mine ? null : G.others.get(from);
  if (gun && b.shield) {
    const back = Math.round(dmg * REFLECT);
    dmg -= back;
    if (mine) hurtMe(back, b.id, b.n, false, b.pos, '반사');
    else G.room?.emit({ type: 'reflect', from: b.id, n: b.n, to: from, dmg: back, t: Math.floor(now()) });
  }
  if (b.cls === 'mirror' && performance.now() > b.skillAt) { b.skillAt = performance.now() + 9000; b.skill = 2; b.shield = true; }
  b.hp -= Math.round(dmg * armorOf(b.cls, b.w, performance.now() < b.rage));
  if (b.hp > 0) return;
  botDown(b);
  const name = mine ? ctx.user().profile.nick : attacker?.n ?? '상대';
  G.room?.emit({ type: 'kill', from: b.id, to: from, kn: name, vn: b.n, head, how, t: Math.floor(now()) });
  if (mine) gotKill(b.n, head, how, b.id);
  else feed(story(name, how, b.n));
}
// AI 끼리, 또는 구역에 의한 피해 (내 보상은 없습니다)
function hurtBot(b, dmg, killer, how) {
  if (!b.alive || !fighting() || performance.now() < b.safeUntil) return;
  if (killer) killer.dmg += Math.min(dmg, b.hp);
  b.hp -= dmg;
  if (b.hp > 0) return;
  botDown(b);
  if (killer) killer.k++;
  G.room?.emit({ type: 'kill', from: b.id, to: killer?.id ?? '', kn: killer?.n ?? '', vn: b.n, head: false, how, t: Math.floor(now()) });
  feed(story(killer?.n, how, b.n));
}

// 말이 안 되는 공격을 보낸 상대를 알려 줍니다
function suspicious(id) {
  const n = (G.rejected.get(id) ?? 0) + 1;
  G.rejected.set(id, n);
  if (n === 4) feed(`${G.others.get(id)?.n ?? '상대'}의 수상한 공격을 무시하고 있습니다`);
}
const finite3 = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const word = v => String(v ?? '').slice(0, 12);

function onEvent(e) {
  if (!G || !e || typeof e !== 'object') return;
  if (!e.from) { // 방장만 보낼 수 있는 것
    if (e.type === 'world' && !G.room.isHost) readWorld(e);
    else if (e.type === 'got' && e.to === myId()) receive(e.k);
    if (e.type === 'world' || e.type === 'got') return;
  }
  const me = myId(), friendly = mate(e.from), hit = friendly ? undefined : e.hits?.[me], sender = G.others.get(e.from);
  const near = (p, far) => sender && finite3(p) && Math.hypot(p[0] - sender.pos[0], p[2] - sender.pos[2]) < far;
  // 다른 사람이 내가 움직이는 AI 를 맞혔다고 알려 온 것
  const botHits = check => {
    if (!G.bots.length || !sender || typeof e.hits !== 'object') return;
    for (const b of G.bots) { const h = e.hits?.[b.id]; if (h) check(b, h); }
  };
  if (e.type === 'shot') {
    if (!G.guard.shot(e, hit, sender, G.me)) return hit && suspicious(e.from);
    if (!ITEMS[e.w].melee) addTracer(e.o, e.e, e.w);
    const heard = spatial(e.o, 45);
    gunSound(e.w, heard.vol, heard.pan, heard.muffled);
    botHits((b, h) => { if (G.guard.reaches(e, h, sender, b)) damageBot(b, h.dmg, !!h.head, ITEMS[e.w].name, !ITEMS[e.w].melee, e.from); });
    if (hit && reflecting() && !ITEMS[e.w].melee && G.me.alive && performance.now() >= G.me.safeUntil) { // 일부를 쏜 사람에게 돌려보냅니다
      const back = Math.round(hit.dmg * REFLECT);
      G.aimed.set(e.from, performance.now());
      G.room.emit({ type: 'reflect', from: me, n: ctx.user().profile.nick, to: e.from, dmg: back, t: Math.floor(now()) });
      tone(1500, .12, .14, 'triangle');
      hurtMe(hit.dmg - back, e.from, word(e.n), !!hit.head, e.o, ITEMS[e.w].name);
    } else if (hit) hurtMe(hit.dmg, e.from, word(e.n), !!hit.head, e.o, ITEMS[e.w].name);
  } else if (e.type === 'throw') {
    if (THROWN.includes(e.kind) && finite3(e.p) && finite3(e.v) && G.guard.noteThrow(e.from)) {
      G.nades.push({ kind: e.kind, p: [...e.p], v: [...e.v], t: e.kind === 'shell' ? 3 : 1.6, mine: false, owner: e.from, name: sender?.n ?? '상대' });
      if (e.kind === 'shell') { const s = spatial(e.p, 45); gunSound('launcher', s.vol, s.pan); }
    }
  } else if (e.type === 'boom') {
    if (!BOOMS.includes(e.kind) || !G.guard.boom(e, hit, G.me)) return hit && suspicious(e.from);
    if (e.kind === 'mine') { const i = G.mines.findIndex(x => x.owner === e.from && Math.hypot(x.p[0] - e.p[0], x.p[2] - e.p[2]) < 1.5); if (i >= 0) G.mines.splice(i, 1); }
    else if (e.kind === 'molotov' || e.kind === 'shell') G.nades = G.nades.filter(n => !(n.owner === e.from && n.kind === e.kind));
    detonate(e.kind, e.p, e.from, word(e.n));
    const how = BLAST_HOW[e.kind];
    if (hit && how) hurtMe(hit.dmg, e.from, word(e.n), false, e.p, how);
    if (how) botHits((b, h) => {
      if (Number.isFinite(h.dmg) && h.dmg >= 0 && h.dmg <= 121 * (wave() ? 12 : 1) && Math.hypot(b.pos[0] - e.p[0], b.pos[2] - e.p[2]) < 9) damageBot(b, h.dmg, false, how, false, e.from);
    });
  } else if (e.type === 'reflect') {
    const bot = G.bots.find(x => x.id === e.to);
    if (bot) { // 거울병을 쏜 AI 가 돌려받음
      if (sender?.cls === 'mirror' && e.dmg >= 0 && e.dmg <= 150 && G.guard.paced(`${e.from}:reflect`, .05, 8)) damageBot(bot, e.dmg, false, '반사', false, e.from);
      return;
    }
    const mine = performance.now() - (G.aimed.get(e.from) ?? -1e9) < 2500; // 내가 정말 쏜 상대만
    if (e.to === me && mine && !friendly && e.dmg >= 0 && e.dmg <= 150 && G.guard.paced(`${e.from}:reflect`, .05, 8))
      hurtMe(e.dmg, e.from, word(e.n), false, sender?.pos, '반사');
  } else if (e.type === 'pad') {
    if (sender?.cls === 'builder' && near(e.p, 6) && G.guard.paced(`${e.from}:pad`, 8, 2)) addPad(e.p);
  } else if (e.type === 'wall') {
    if (near(e.p, 6) && G.guard.paced(`${e.from}:wall`, 1, 3)) {
      const ax = e.ax === 1 ? 1 : 0;
      addWall(e.p, ax);
      for (const who of [G.me, ...G.bots]) shoveOut(who, ax);
    }
  } else if (e.type === 'mine') {
    if (near(e.p, 6) && G.guard.noteMine(e.from, e.p)) addMine(e.p, e.from, sender.n);
  } else if (e.type === 'wave') {
    if (sender?.cls === 'shock' && near(e.p, 6) && G.guard.paced(`${e.from}:wave`, 8, 2)) waveAt(e.p, e.from, sender.n);
  } else if (e.type === 'hook') {
    if (sender?.cls === 'grappler' && near(e.p, HOOK.reach + 8) && G.guard.paced(`${e.from}:hook`, 4, 2)) G.hooks.push({ from: e.from, p: e.p, t: .6 });
  } else if (e.type === 'chat') {
    if (sender && G.guard.paced(`${e.from}:chat`, 1.2, 4)) { chat.add(sender.n, cleanText(e.text)); tone(880, .06, .06, 'sine'); }
  } else if (e.type === 'ping') {
    if (sender && (G.mode !== 'team' || friendly) && finite3(e.p) && G.guard.paced(`${e.from}:ping`, 1.2, 3)) addPing(e.p, word(e.n), !!e.foe);
  } else if (e.type === 'vote') {
    if (G.ref && sender) G.ref.vote(e.from, e.game);
  } else if (e.type === 'take') {
    if (!G.ref || !sender) return;
    const x = G.room.players().get(e.from);
    const k = x && G.ref.take({ id: e.from, alive: x.al, pos: [x.x, x.y, x.z] }, e.iid);
    if (k) G.room.emit({ type: 'got', to: e.from, k });
  } else if (e.type === 'drop') {
    const x = G.ref && G.room.players().get(e.from);
    if (x && finite3(e.p) && Math.hypot(e.p[0] - x.x, e.p[2] - x.z) < 8) G.ref.drop(e.from, e.kinds, e.p);
  } else if (e.type === 'kill') {
    const bot = G.bots.find(x => x.id === e.to); // 내가 움직이는 AI 의 처치
    if (bot) bot.k++;
    if (e.to === me && e.from !== me) {
      // 내가 때린 적이 없는 상대의 '처치' 알림은 인정하지 않습니다
      const t = performance.now();
      if (t - (G.aimed.get(e.from) ?? -1e9) > 8000 || t - (G.credited.get(e.from) ?? -1e9) < 2500) return;
      G.credited.set(e.from, t);
      gotKill(word(e.vn), !!e.head, word(e.how), e.from);
    } else feed(story(word(e.kn), e.head ? `${word(e.how)} (헤드샷)` : word(e.how), word(e.vn)));
  }
}

const THROWN = ['frag', 'smoke', 'flash', 'molotov', 'shell'], BOOMS = [...THROWN, 'mine']; // shell = 유탄
const addTracer = (a, b, w) => G.tracers.push({ a, b, rail: w === 'railgun', flame: w === 'flamer', life: w === 'railgun' ? .25 : w === 'flamer' ? .11 : .08 });

// ═════════════ 무기 ═════════════
const current = () => ITEMS[G.guns[G.slot].id];
const spreadNow = () => {
  const w = current(), m = G.me, moving = Math.hypot(m.vx, m.vz) / 8;
  if (w.melee) return 0;
  return w.spread * (G.ads > .7 ? (w.scope ? 0 : .35) : 1) + G.bloom + (w.scope && G.ads > .7 ? 0 : moving * .012) + (m.ground ? 0 : .025) - (m.crouch ? w.spread * .2 : 0);
};

// 실제로 공격이 나갈 때만 보호막과 은신이 풀립니다
function breakCover() {
  G.me.safeUntil = G.stealthUntil = 0;
  G.loudAt = performance.now();
  G.stealth = false;
}
function attack() {
  const g = G.guns[G.slot], w = current();
  input.sprint = false;
  if (!w.melee && g.ammo <= 0) return reload(); // 빈 총은 장전만 합니다
  breakCover();
  if (w.melee) return melee(w, g.id);
  G.cooldown = w.gap + Math.max(G.cooldown, -G.dt); // 화면이 느려도 연사 속도가 같게
  G.burst = w.burst ? { left: w.burst - 1, t: w.burstGap, id: g.id } : null; // 점사는 나머지 발이 뒤따라 나갑니다
  fire();
}
// 총알 한 번 (점사는 여러 번)
function fire() {
  const g = G.guns[G.slot], w = current(), m = G.me, me = ctx.user();
  g.ammo--;
  G.kick = 1;
  G.flashShot = .05;
  gunSound(g.id);

  const eye = eyeOf(m), hits = new Map(), spread = spreadNow();
  const aimYaw = m.yaw, aimPitch = m.pitch + G.punch;
  const muzzle = [eye[0] - Math.sin(m.yaw) * .6 + Math.cos(m.yaw) * .16 * (1 - G.ads), eye[1] - .14, eye[2] - Math.cos(m.yaw) * .6 - Math.sin(m.yaw) * .16 * (1 - G.ads)];
  let end = eye;
  for (let i = 0; i < (w.projectile ? 0 : w.pellets || 1); i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread;
    const d = dirOf(aimYaw + Math.cos(a) * r, aimPitch + Math.sin(a) * r);
    let best = null, dist = Math.min(w.pierce ? pierceDistance(eye, d) : wallDistance(eye, d), w.range || 80);
    for (const t of foes()) {
      if (t.alive === false) continue;
      const h = hitTest(eye, d, t, dist);
      if (h) { best = { t, head: h.head }; dist = h.t; }
    }
    end = eye.map((v, k) => v + d[k] * dist);
    if (best) {
      const h = hits.get(best.t.id) || { dmg: 0, head: false, target: best.t };
      h.dmg += Math.round(w.dmg * power() * (best.head && best.t.cls !== 'mirror' ? (w.head ?? (w.scope ? 2 : 1.6)) * (1 + .25 * perk('head')) : 1));
      h.head ||= best.head;
      hits.set(best.t.id, h);
    }
    if (i < 3) addTracer(muzzle, end, g.id);
  }
  // 반동과 탄퍼짐
  const steady = G.ads > .7 ? .65 : 1;
  G.punch += w.recoil * steady;
  m.pitch = clamp(m.pitch + w.recoil * .22 * steady, -1.5, 1.5);
  m.yaw += (Math.random() - .5) * w.recoil * .5;
  G.bloom = Math.min(w.spread * 2.5, G.bloom + w.spread * .4 * (w.bloom ?? 1));

  if (w.heat && (G.heat = Math.min(1, G.heat + 1 / w.heat)) >= 1) { // 과열
    G.hot = true;
    feed('과열! 식을 때까지 쏠 수 없습니다');
    noise(.6, .25, 5000);
  }
  G.shots++;
  feat('shots');
  if (hits.size) { G.hits++; feat('hits'); }
  if (w.projectile) launch(w, eye, dirOf(aimYaw, aimPitch));
  else {
    const out = {};
    for (const [id, h] of hits) { out[id] = { dmg: h.dmg, head: h.head }; dealDamage(h.target, h.dmg, h.head, true); }
    G.room?.emit({ type: 'shot', from: me.uid, n: me.profile.nick, w: g.id, o: muzzle, e: end, hits: out, t: Math.floor(now()) });
    for (const h of hits.values()) if (G.bots.includes(h.target)) damageBot(h.target, h.dmg, h.head, w.name, true);
  }
  if (!g.ammo) reload();
}
// 유탄: 날아가다가 부딪히면 터집니다
function launch(w, eye, d) {
  const p = eye.map((v, k) => v + d[k] * .3), v = d.map(x => x * w.projectile);
  G.nades.push({ kind: 'shell', p: [...p], v: [...v], t: 3, mine: true, owner: myId() });
  G.room?.emit({ type: 'throw', from: myId(), kind: 'shell', p, v, t: Math.floor(now()) });
}

// 앞쪽에 있는 가장 가까운 적. cone = 정면에서 벗어날 수 있는 정도
function meleeTarget(range, cone) {
  const m = G.me, eye = eyeOf(m), fwd = dirOf(m.yaw, 0);
  let best = null, near = range;
  for (const t of foes()) {
    if (t.alive === false || hidden(t)) continue;
    const dx = t.pos[0] - m.pos[0], dz = t.pos[2] - m.pos[2], d = Math.hypot(dx, dz);
    if (d < near && Math.abs(t.pos[1] - m.pos[1]) < 1.6 && (dx * fwd[0] + dz * fwd[2]) / (d || 1) > cone && canSee(eye, chest(t))) { best = t; near = d; }
  }
  return best && { t: best, d: near };
}
function melee(w, id, lunged = false) {
  const m = G.me, me = ctx.user(), eye = eyeOf(m), fwd = dirOf(m.yaw, 0);
  const raging = performance.now() < G.rageUntil;
  const found = meleeTarget(w.range + .35, .6);
  if (!found && raging && !lunged) { // 광폭화: 조금 먼 적에게 달려들어 칩니다
    const far = meleeTarget(8, .82);
    if (far) {
      const dx = far.t.pos[0] - m.pos[0], dz = far.t.pos[2] - m.pos[2], len = Math.hypot(dx, dz) || 1, go = Math.max(0, len - 1.6);
      const time = Math.min(.24, go / 30);
      m.vx = dx / len * 30; m.vz = dz / len * 30;
      m.vy = Math.max(m.vy, 1.5);
      m.dash = time;
      G.lunge = { t: time, id };
      G.cooldown = time + .02;
      noise(.25, .3, 1500);
      return;
    }
  }
  G.cooldown = w.gap * (raging ? .8 : 1);
  G.swing = 1;
  gunSound(id);
  const best = found?.t;
  const hits = {};
  if (best) {
    const theirs = dirOf(best.yaw, 0);
    const back = (theirs[0] * fwd[0] + theirs[2] * fwd[2]) > .5;
    const dmg = Math.round(w.dmg * power() * (back ? 2 : 1) * (raging ? 1.5 : 1));
    hits[best.id] = { dmg, head: false };
    dealDamage(best, dmg, back);
  }
  G.room?.emit({ type: 'shot', from: me.uid, n: me.profile.nick, w: id, o: eye, e: eye, hits, t: Math.floor(now()) });
  if (best && G.bots.includes(best)) damageBot(best, hits[best.id].dmg, false, w.name);
}

function reload() {
  const g = G.guns[G.slot], w = current();
  if (w.melee || G.reloading || !G.me.alive || g.ammo >= magOf(g.id)) return;
  G.reloading = G.reloadTime = w.reload * (G.load.cls === 'chrono' ? .7 : 1) * .8 ** perk('reload');
  G.charge = 0;
  input.ads = false;
  tone(320, .06, .08);
  tone(440, .06, .08, 'square', G.reloadTime * .75);
}
function swap(slot) {
  if (!G.me.alive || slot === G.slot || !G.guns[slot]) return;
  G.prevSlot = G.slot;
  G.slot = slot;
  G.reloading = G.charge = G.spin = 0;
  G.lunge = G.burst = null;
  G.cooldown = G.load.cls === 'grappler' ? .15 : .3;
  G.kick = 0;
  G.draw = G.load.cls === 'grappler' ? .5 : 1;
  input.ads = false;
}

// ═════════════ 유틸과 어빌리티 ═════════════
// i = 아이템 칸 번호. 비워 두면 마지막에 쓴 칸
function useUtil(i = G.inv.bag[G.inv.sel] ? G.inv.sel : G.inv.bag.findIndex(Boolean)) {
  const m = G.me, id = G.inv.bag[i]?.k;
  if (!m.alive || G.over || frozen() || !id || G.cooldown > 0) return;
  G.inv.sel = i;
  if (id === 'medkit' || id === 'bandage') {
    if (m.hp >= maxHp()) return feed('체력이 가득 차 있습니다');
    m.hp = Math.min(maxHp(), m.hp + (id === 'medkit' ? 70 : 35));
    G.cooldown = .4;
    tone(520, .15, .12, 'sine'); tone(780, .2, .12, 'sine', .1);
    return spend(G.inv, i);
  }
  if (id === 'drink') {
    G.speedUntil = performance.now() + 8000;
    G.cooldown = .4;
    tone(400, .3, .12, 'sawtooth'); tone(900, .2, .1, 'square', .1);
    return spend(G.inv, i);
  }
  if (id === 'wall') {
    if (!placeWall()) return banner('여기엔 세울 수 없습니다');
    G.cooldown = .4;
    return spend(G.inv, i);
  }
  if (id === 'mine') {
    if (!m.ground) return feed('땅에 서서 설치하세요');
    const at = [...m.pos].map(v => Math.round(v * 100) / 100);
    addMine(at, myId(), ctx.user().profile.nick);
    G.room?.emit({ type: 'mine', from: myId(), p: at, t: Math.floor(now()) });
    G.cooldown = .6;
    return spend(G.inv, i);
  }
  spend(G.inv, i);
  G.cooldown = .6;
  breakCover();
  const d = dirOf(m.yaw, m.pitch), p = eyeOf(m), v = [d[0] * 15 + m.vx * .5, d[1] * 15 + 3.5, d[2] * 15 + m.vz * .5];
  G.nades.push({ kind: id, p: [...p], v: [...v], t: 1.6, mine: true });
  noise(.15, .2, 700);
  G.room?.emit({ type: 'throw', from: ctx.user().uid, kind: id, p, v, t: Math.floor(now()) });
}

function stepNade(n, dt, gravity = 18) {
  n.v[1] -= gravity * dt;
  let hit = false;
  for (let i = 0; i < 3; i++) {
    const old = n.p[i];
    n.p[i] += n.v[i] * dt;
    const inside = n.p[1] < .1 || SOLIDS.some(b => [0, 1, 2].every(k => n.p[k] > b.min[k] - .1 && n.p[k] < b.max[k] + .1));
    if (inside) { hit = true; n.p[i] = old; n.v[i] *= -.4; n.v = n.v.map((v, k) => (k === i ? v : v * .6)); }
  }
  return hit;
}
// 그 자리 바로 아래의 바닥 높이
const floorUnder = p => SOLIDS.reduce((y, b) => (p[0] > b.min[0] && p[0] < b.max[0] && p[2] > b.min[2] && p[2] < b.max[2] && b.max[1] <= p[1] + .2 ? Math.max(y, b.max[1]) : y), 0);

// 터지는 효과 (모든 플레이어의 화면에서 실행)
function detonate(kind, p, owner = myId(), name = ctx.user().profile.nick) {
  const eye = eyeOf(G.me), dist = Math.hypot(p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]);
  const above = [p[0], p[1] + .4, p[2]];
  if (BLAST_HOW[kind]) {
    G.booms.push({ p, t: .45 });
    noise(.8, clamp(1 - dist / 50, .1, 1) * .8, 700);
    tone(70, .5, clamp(1 - dist / 40, 0, 1) * .3, 'sawtooth');
  } else if (kind === 'smoke') {
    G.smokes.push({ p, t: 10 });
    noise(1.2, clamp(1 - dist / 30, 0, 1) * .25, 1200);
  } else if (kind === 'molotov') {
    G.fires.push({ p: [p[0], floorUnder(p), p[2]], t: FIRE.time, tick: .25, owner, name });
    noise(.9, clamp(1 - dist / 35, .05, 1) * .4, 2600);
  } else if (kind === 'flash') {
    G.booms.push({ p, t: .2, white: true });
    tone(2400, .5, clamp(1 - dist / 30, 0, 1) * .12, 'sine');
    if (G.me.alive && G.load.cls !== 'shock' && dist < 24 && canSee(above, eye)) {
      const d = dirOf(G.me.yaw, G.me.pitch);
      const facing = ((p[0] - eye[0]) * d[0] + (p[1] - eye[1]) * d[1] + (p[2] - eye[2]) * d[2]) / (dist || 1);
      G.blind = facing > .35 ? 2.8 : .8;
    }
    for (const b of G.bots) if (b.alive && b.cls !== 'shock' && Math.hypot(b.pos[0] - p[0], b.pos[2] - p[2]) < 24 && canSee(above, chest(b))) b.stun = 2.5;
  }
}
// 폭발이 그 몸에 주는 피해
function blastAt(from, t, max, radius) {
  const c = chest(t), d = Math.hypot(c[0] - from[0], c[1] - from[1], c[2] - from[2]);
  return d < radius && canSee(from, c) ? Math.round(clamp(150 * (1 - d / (radius + .5)), 0, max)) : 0;
}

function updateNades(dt) {
  for (const n of G.nades) {
    let touched = false;
    if (n.kind === 'shell') { // 빠르므로 잘게 나눠 움직이고, 몸에 닿아도 터집니다
      const targets = (n.mine ? foes() : [G.me, ...everyone().filter(p => p.id !== n.owner)]).filter(p => p.alive !== false);
      for (let i = 0; i < 6 && !touched; i++)
        touched = stepNade(n, dt / 6, 6) || targets.some(p => { const c = chest(p); return Math.hypot(c[0] - n.p[0], c[1] - n.p[1], c[2] - n.p[2]) < .9 * (p.sz || 1); });
      if (touched) n.t = 0;
    } else for (let i = 0; i < 2; i++) touched = stepNade(n, dt / 2) || touched;
    n.t -= dt;
    if (n.kind === 'molotov' && touched) n.t = 0; // 화염병은 닿으면 깨집니다
    if (n.t > 0 || !n.mine) continue;
    const me = ctx.user(), hits = {}, from = [n.p[0], n.p[1] + .4, n.p[2]];
    if (n.kind === 'frag' || n.kind === 'shell') {
      const how = BLAST_HOW[n.kind], [max, radius] = n.kind === 'shell' ? [ITEMS.launcher.dmg, ITEMS.launcher.radius] : [120, 6];
      for (const t of foes()) {
        const dmg = t.alive === false ? 0 : Math.round(blastAt(from, t, max, radius) * power());
        if (!dmg) continue;
        hits[t.id] = { dmg };
        dealDamage(t, dmg, false);
        if (G.bots.includes(t)) damageBot(t, dmg, false, how);
      }
      if (n.kind === 'shell' && Object.keys(hits).length) { G.hits++; feat('hits'); }
      const self = G.me.alive ? Math.round(blastAt(from, G.me, max, radius) * .5) : 0;
      if (self) hurtMe(self, me.uid, me.profile.nick, false, n.p, how);
    }
    detonate(n.kind, n.p);
    G.room?.emit({ type: 'boom', from: me.uid, n: me.profile.nick, kind: n.kind, p: n.p, hits, t: Math.floor(now()) });
  }
  G.nades = G.nades.filter(n => n.t > 0);
}

// ── 감지 지뢰: 놓은 사람의 기기가 터뜨립니다 ──
function addMine(p, owner, name) {
  const own = G.mines.filter(x => x.owner === owner);
  if (own.length >= MINE.limit) G.mines.splice(G.mines.indexOf(own[0]), 1);
  G.mines.push({ p, owner, name, armAt: performance.now() + MINE.arm });
  if (owner === myId()) tone(500, .1, .1, 'square');
}
function updateMines() {
  const me = myId(), t = performance.now();
  G.mines = G.mines.filter(x => {
    if (x.owner !== me || t < x.armAt || G.over) return true;
    const near = foes().some(f => f.alive !== false && Math.hypot(f.pos[0] - x.p[0], f.pos[2] - x.p[2]) < MINE.radius && Math.abs(f.pos[1] - x.p[1]) < 1.6);
    if (!near || !fighting()) return true;
    const from = [x.p[0], x.p[1] + .4, x.p[2]], hits = {};
    for (const f of foes()) {
      const dmg = f.alive === false ? 0 : Math.round(blastAt(from, f, MINE.max, 4.5) * power());
      if (!dmg) continue;
      hits[f.id] = { dmg };
      dealDamage(f, dmg, false);
      if (G.bots.includes(f)) damageBot(f, dmg, false, '지뢰');
    }
    detonate('mine', x.p);
    G.room?.emit({ type: 'boom', from: me, n: ctx.user().profile.nick, kind: 'mine', p: x.p, hits, t: Math.floor(now()) });
    return false;
  });
}

// ── 불길: 맞는 쪽의 기기가 피해를 계산합니다 ──
function burn(f) {
  const me = myId(), m = G.me, dmg = Math.round(FIRE.dps / 2);
  const inside = p => Math.hypot(p[0] - f.p[0], p[2] - f.p[2]) < FIRE.radius && Math.abs(p[1] - f.p[1]) < 1.2;
  if (m.alive && !mate(f.owner) && inside(m.pos)) hurtMe(f.owner === me ? Math.round(dmg / 2) : dmg, f.owner, f.name, false, f.p, '화염병');
  if (f.owner === me) for (const t of foes()) if (t.alive !== false && inside(t.pos)) dealDamage(t, dmg, false);
  if (!isBot(f.owner)) for (const b of G.bots) if (b.alive && inside(b.pos)) damageBot(b, dmg, false, '화염병', false, f.owner);
}
function updateFires(dt) {
  G.fires = G.fires.filter(f => {
    if ((f.tick -= dt) <= 0) { f.tick += .5; if (!G.over) burn(f); }
    return (f.t -= dt) > 0;
  });
}

// ── 발판과 방벽 ──
function addSolid(box) {
  G.pads.push(box);
  SOLIDS = [...BASE, ...G.pads];
  tone(300, .25, .12, 'triangle');
}
const addPad = p => addSolid({ min: [p[0] - 1.3, p[1] - .25, p[2] - 1.3], max: [p[0] + 1.3, p[1], p[2] + 1.3], t: CLASSES.builder.time });
// ax 0 = x 방향으로 긴 벽, 1 = z 방향으로 긴 벽
function addWall(p, ax) {
  const sx = (ax ? WALL.thick : WALL.width) / 2, sz = (ax ? WALL.width : WALL.thick) / 2;
  addSolid({ min: [p[0] - sx, p[1], p[2] - sz], max: [p[0] + sx, p[1] + WALL.height, p[2] + sz], t: WALL.time, wall: true });
}
// 다른 사람의 방벽이 몸에 겹쳐 생기면 가까운 쪽 옆으로 비켜 줍니다
function shoveOut(ent, ax) {
  const box = G.pads.at(-1), a = ax ? 0 : 2;
  if (!overlaps(ent.pos, box)) return;
  ent.pos[a] = ent.pos[a] < (box.min[a] + box.max[a]) / 2 ? box.min[a] - RADIUS - 1e-3 : box.max[a] + RADIUS + 1e-3;
}
function placeWall() {
  const m = G.me, d = dirOf(m.yaw, 0), ax = Math.abs(d[2]) >= Math.abs(d[0]) ? 0 : 1;
  const p = [m.pos[0] + d[0] * WALL.ahead, m.pos[1], m.pos[2] + d[2] * WALL.ahead].map(v => Math.round(v * 100) / 100);
  if (Math.max(Math.abs(p[0]), Math.abs(p[2])) > HALF - .5) return false;
  addWall(p, ax);
  if (overlaps(m.pos, G.pads.at(-1))) { G.pads.pop(); SOLIDS = [...BASE, ...G.pads]; return false; }
  for (const b of G.bots) shoveOut(b, ax);
  G.room?.emit({ type: 'wall', from: myId(), p, ax, t: Math.floor(now()) });
  return true;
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

// 충격파: 주변의 적을 밀쳐냅니다. 맞는 쪽의 기기가 피해와 밀림을 계산합니다
function waveAt(p, owner, name) {
  G.waves.push({ p: [...p], t: .4 });
  const s = spatial(p, 40), t = performance.now(), m = G.me, me = myId();
  noise(.45, .2 + .4 * s.vol, 600, s.pan);
  tone(180, .35, .1 + .15 * s.vol, 'sine', 0, s.pan);
  const from = [p[0], p[1] + 1, p[2]];
  const push = e => {
    const dx = e.pos[0] - p[0], dz = e.pos[2] - p[2], d = Math.hypot(dx, dz);
    return d < WAVE.radius && Math.abs(e.pos[1] - p[1]) < 3 && canSee(from, chest(e)) ? [dx / (d || 1) * WAVE.push, dz / (d || 1) * WAVE.push] : null;
  };
  const mineShove = owner !== me && !mate(owner) && m.alive && push(m);
  if (mineShove) {
    [m.vx, m.vz] = mineShove;
    m.vy = 5; m.dash = .2; m.slide = 0; m.crouch = false;
    G.hook = G.lunge = null;
    G.slowUntil = t + WAVE.slow;
    G.stealthUntil = 0;
    G.loudAt = t;
    hurtMe(WAVE.dmg, owner, name, false, p, '충격파');
  }
  const botCaster = G.bots.find(b => b.id === owner);
  for (const b of G.bots) {
    const shove = b.alive && b.id !== owner && !sameTeam(owner, b.id) && push(b);
    if (!shove) continue;
    b.push = [...shove, .2]; b.vy = 5; b.slow = t + WAVE.slow; b.stealth = false; b.skill = 0;
    if (isBot(owner)) hurtBot(b, WAVE.dmg, botCaster, '충격파');
    else damageBot(b, WAVE.dmg, false, '충격파', false, owner);
  }
}
function shockwave() {
  const m = G.me, p = m.pos.map(v => Math.round(v * 100) / 100), from = [p[0], p[1] + 1, p[2]];
  for (const t of foes()) if (t.alive !== false && Math.hypot(t.pos[0] - p[0], t.pos[2] - p[2]) < WAVE.radius && Math.abs(t.pos[1] - p[1]) < 3 && canSee(from, chest(t))) dealDamage(t, WAVE.dmg, false);
  m.safeUntil = 0;
  waveAt(p, myId(), ctx.user().profile.nick);
  G.room?.emit({ type: 'wave', from: myId(), n: ctx.user().profile.nick, p, t: Math.floor(now()) });
}
// 시간술사: 조금 전의 자리와 체력으로
function rewind() {
  const t = performance.now(), m = G.me;
  const past = [...G.past].reverse().find(x => t - x.at >= REWIND) ?? G.past[0];
  if (!past) return false;
  G.waves.push({ p: [...m.pos], t: .4 });
  m.pos = [...past.pos];
  m.vx = m.vy = m.vz = 0;
  m.hp = Math.max(m.hp, past.hp);
  m.slide = 0; m.crouch = false;
  G.hook = G.lunge = null;
  G.past = [];
  tone(1400, .3, .14, 'sine'); tone(700, .35, .12, 'sine', .1);
  return true;
}
// 갈고리꾼: 조준한 곳으로 날아갑니다
function throwHook() {
  const m = G.me, eye = eyeOf(m), d = dirOf(m.yaw, m.pitch), far = wallDistance(eye, d);
  if (far >= HOOK.reach) return false;
  const p = eye.map((v, k) => Math.round((v + d[k] * Math.max(0, far - .5)) * 100) / 100);
  G.hook = { to: p, t: HOOK.time };
  m.crouch = false; m.slide = 0;
  G.hooks.push({ from: myId(), p, t: .6 });
  noise(.2, .3, 3000); tone(600, .2, .1, 'square');
  G.room?.emit({ type: 'hook', from: myId(), p, t: Math.floor(now()) });
  return true;
}

function useAbility() {
  const m = G.me, t = performance.now();
  if (!m.alive || G.over || frozen() || t < G.abilityAt) return;
  const c = G.cls;
  if (c.icon === 'pad' && !placePad()) return banner('여기엔 만들 수 없습니다');
  if (c.icon === 'hook' && !throwHook()) return banner('걸 곳이 없습니다', '28m 안의 벽이나 바닥을 조준하세요');
  if (c.icon === 'rewind' && !rewind()) return;
  G.abilityAt = t + cooldownOf(c) * 1000;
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
  else if (c.icon === 'rage') { G.rageUntil = t + c.time * 1000; G.slowUntil = 0; tone(130, .5, .2, 'sawtooth'); }
  else if (c.icon === 'ghost') { G.stealthUntil = t + c.time * 1000; G.loudAt = 0; tone(500, .5, .08, 'sine'); }
  else if (c.icon === 'wave') shockwave();
  banner(c.ability);
}

// ═════════════ AI 움직임 ═════════════
function updateBots(dt) {
  const m = G.me, t = performance.now(), zone = zoneHalf();
  const self = { id: myId(), pos: m.pos, crouch: m.crouch, alive: m.alive, mine: true };
  const people = G.room ? [...G.others.values()].filter(o => !o.ai) : [];
  const everybody = [self, ...people, ...G.bots];
  const hiddenNow = x => (x.mine ? G.stealth : x.stealth);
  for (const b of G.bots) {
    if (!b.alive) { if ((b.respawn -= dt) <= 0) respawnBot(b); continue; }
    if (frozen()) continue;
    const lvl = BOT_LEVELS[b.level] ?? BOT_LEVELS.normal, max = b.max ?? CLASSES[b.cls].hp;
    const hitDmg = Math.round(lvl.dmg * (b.mul ?? 1)), blade = !!ITEMS[b.w].melee; // 돌격병은 칼을 듭니다
    if (b.skill > 0 && (b.skill -= dt) <= 0) b.shield = b.stealth = false;
    b.safe = t < b.safeUntil;
    if (b.cls === 'ghost' && t > b.skillAt) { b.skillAt = t + 11000; b.skill = 4; b.stealth = true; }
    if (b.cls === 'hunter' && t > b.skillAt) { b.skillAt = t + 18000; b.scan = t + 4000; }
    if (outside(b.pos, zone)) hurtBot(b, ZONE.dps * dt, null, '구역');
    if (!b.alive) continue;
    if (b.push) { move(b, b.push[0] * dt, b.push[1] * dt, 0); if ((b.push[2] -= dt) <= 0) b.push = null; }
    if ((b.stun -= dt) > 0) { b.yaw += dt * 5; b.shootAt = t + 700; move(b, 0, 0, dt); continue; }
    const from = [b.pos[0], b.pos[1] + 1.5, b.pos[2]];
    const targets = everybody.filter(x => x.id !== b.id && x.alive !== false && !sameTeam(x.id, b.id));
    let target = null, near = Infinity;
    for (const x of targets) {
      if (hiddenNow(x) && t > b.scan) continue;
      const to = eyeOf(x), d = Math.hypot(to[0] - from[0], to[2] - from[2]);
      if (d < near && d < 55 && canSee(from, to) && !smoked(from, to)) { target = x; near = d; }
    }
    // 클래스 능력
    if (target && t > b.skillAt) {
      if (b.cls === 'berserker' && near < 14) { b.skillAt = t + 13000; b.rage = t + 6000; }
      else if (b.cls === 'shock' && near < 6) {
        b.skillAt = t + 13000;
        const p = b.pos.map(v => Math.round(v * 100) / 100);
        waveAt(p, b.id, b.n);
        G.room?.emit({ type: 'wave', from: b.id, n: b.n, p, t: Math.floor(now()) });
      } else if (b.cls === 'chrono' && b.hp < max * .45) { b.skillAt = t + 14000; G.waves.push({ p: [...b.pos], t: .4 }); b.hp = Math.min(max, b.hp + 45); }
      else if (b.cls === 'grappler' && near > 14) { b.skillAt = t + 9000; b.push = [(target.pos[0] - b.pos[0]) / near * 20, (target.pos[2] - b.pos[2]) / near * 20, .35]; b.vy = 8; }
      else if (b.cls === 'acrobat' && near < 25) { b.skillAt = t + 4000; if (b.ground) b.vy = 7.3; }
    }
    if ((b.think -= dt) <= 0 || Math.hypot(b.goal[0] - b.pos[0], b.goal[1] - b.pos[2]) < 1) {
      b.think = wave() ? 1 + Math.random() : 2 + Math.random() * 3;
      // 가끔은 상대 쪽으로 찾아갑니다
      const chase = targets[Math.random() * targets.length | 0];
      b.goal = chase && Math.random() < (wave() ? .85 : rounds() ? .7 : .4) ? [chase.pos[0] + Math.random() * 8 - 4, chase.pos[2] + Math.random() * 8 - 4] : [Math.random() * 60 - 30, Math.random() * 60 - 30];
    }
    if (zone) b.goal = b.goal.map(v => clamp(v, 1 - zone, zone - 1));
    let gx = b.goal[0] - b.pos[0], gz = b.goal[1] - b.pos[2];
    const len = Math.hypot(gx, gz) || 1;
    gx /= len; gz /= len;
    const raging = t < b.rage;
    // 적이 보이면 좌우로 흔들며 움직입니다. 광폭화 중에는 곧장 달려듭니다
    if (target && (raging || blade)) { gx = (target.pos[0] - b.pos[0]) / (near || 1); gz = (target.pos[2] - b.pos[2]) / (near || 1); }
    else if (target && b.level !== 'easy') {
      const side = Math.sin(t / 650 + b.seed) * (b.level === 'hard' ? 1.2 : .7);
      gx += -(target.pos[2] - b.pos[2]) / (near || 1) * side; gz += (target.pos[0] - b.pos[0]) / (near || 1) * side;
      const l = Math.hypot(gx, gz) || 1;
      gx /= l; gz /= l;
    }
    const bx = b.pos[0], bz = b.pos[2];
    const pace = lvl.pace * (b.stealth ? STEALTH.speed : 1) * (raging ? 1.6 : blade ? 1.5 : 1) * (t < b.slow ? WAVE.factor : 1);
    if (b.stealth) b.hp = Math.min(max, b.hp + STEALTH.heal * dt);
    move(b, gx * pace * dt, gz * pace * dt, dt);
    if (wave()) for (const other of G.bots) { // 한 점에 겹치지 않게 서로 밀어냅니다
      const dx = b.pos[0] - other.pos[0], dz = b.pos[2] - other.pos[2], d = Math.hypot(dx, dz);
      if (other !== b && other.alive && d < 1 && d > .01) move(b, dx / d * (1 - d) * .3, dz / d * (1 - d) * .3, 0);
    }
    b.phase += dt * 9;
    if (b.ground && !b.push && Math.hypot(b.pos[0] - bx, b.pos[2] - bz) < dt) { b.vy = 6.5; b.think = Math.min(b.think, .8); }
    b.yaw = target ? Math.atan2(b.pos[0] - target.pos[0], b.pos[2] - target.pos[2]) : Math.atan2(-gx, -gz);
    if (!target) b.shootAt = t + lvl.react; // 발견 후 잠깐 뜸을 들입니다
    else if (t > b.shootAt && fighting() && (!blade || (near < 2.6 && Math.abs(target.pos[1] - b.pos[1]) < 1.6))) {
      b.shootAt = t + (blade ? 900 : (lvl.gap[0] + Math.random() * (lvl.gap[1] - lvl.gap[0])) * 1000);
      b.stealth = false;
      b.safeUntil = 0; // 쏘면 보호막 해제
      const moving = target.mine ? Math.hypot(m.vx, m.vz) / 30 : target.phase ? .2 : .08;
      const hit = blade || Math.random() < clamp((.72 - near / 50 - moving) * lvl.acc, .08, .75);
      const o = [b.pos[0], b.pos[1] + 1.4, b.pos[2]], end = [target.pos[0] + (hit ? 0 : 1.2), target.pos[1] + 1.2, target.pos[2]];
      if (!blade) addTracer(o, end);
      const heard = spatial(b.pos, 45);
      gunSound(b.w, heard.vol * .7, heard.pan, heard.muffled);
      const remote = !target.mine && !G.bots.includes(target);
      G.room?.emit({ type: 'shot', from: b.id, n: b.n, w: b.w, o, e: end, hits: hit && remote ? { [target.id]: { dmg: hitDmg, head: false } } : {}, t: Math.floor(now()) });
      if (remote && hit) b.dmg += Math.min(hitDmg, target.hp ?? hitDmg); // 다른 사람에게 준 피해도 점수판에
      if (!hit || remote) continue;
      if (!target.mine) hurtBot(target, m.alive || G.room ? hitDmg : 22, b, ITEMS[b.w].name); // 혼자 연습 중 내가 쓰러지면 빨리 끝나도록
      else {
        const back = !blade && reflecting() && performance.now() >= m.safeUntil ? Math.round(hitDmg * REFLECT) : 0;
        if (back) damageBot(b, back, false, '반사');
        b.dmg += hitDmg - back;
        hurtMe(hitDmg - back, b.id, b.n, false, b.pos, ITEMS[b.w].name);
      }
    }
  }
}

function syncOthers(dt) {
  const list = G.room.players(), seen = new Set();
  for (const [id, s] of list) {
    if (s.lb || (G.room.isHost && isBot(id))) continue; // 대기방에 있거나, 내가 움직이는 AI
    seen.add(id);
    let o = G.others.get(id);
    if (!o) G.others.set(id, o = { id, pos: [s.x, s.y, s.z], yaw: s.ry, phase: 0 });
    const k = Math.min(1, dt * 12), bx = o.pos[0], bz = o.pos[2];
    [s.x, s.y, s.z].forEach((v, i) => { o.pos[i] += (v - o.pos[i]) * (Math.abs(v - o.pos[i]) > 6 ? 1 : k); });
    o.yaw += angleDiff(s.ry, o.yaw) * k;
    const moved = Math.hypot(o.pos[0] - bx, o.pos[2] - bz);
    o.phase = moved > dt ? o.phase + Math.min(moved, 1) * 2.2 : 0;
    if (s.ai) G.botSeen.set(id, o); // 방장이 바뀌면 AI 의 점수를 이어받기 위해
    Object.assign(o, { n: s.n, ti: s.ti, fc: s.fc, ai: s.ai, rg: s.rg, gear: s.g, dmg: s.r === G.game ? s.dm : 0, alive: s.al, safe: s.pr, w: s.w, cm: s.cm, sz: s.sz || 1, cls: s.c, crouch: s.cr, shield: s.sh, stealth: s.st, hp: s.hp, k: s.r === G.game ? s.k : 0, d: s.r === G.game ? s.d : 0 });
  }
  for (const id of G.others.keys()) if (!seen.has(id)) G.others.delete(id);
}

// ═════════════ 점수와 시간 ═════════════
const standings = () => {
  const scores = match()?.scores ?? {};
  return [
    { id: myId(), n: ctx.user().profile.nick, title: titleName(ctx.user().profile.title), k: G.k, d: G.d, dmg: Math.round(G.dmg), mine: true },
    ...everyone().filter(e => !wave() || !isBot(e.id)).map(e => ({ id: e.id, n: e.n, title: titleName(e.ti), k: e.k || 0, d: e.d || 0, dmg: Math.round(e.dmg || 0), mate: mate(e.id) })),
  ].map(x => ({ ...x, w: scores[sideOf(G.mode, match(), x.id)] || 0 })).sort((a, b) => b.w - a.w || b.k - a.k || a.d - b.d);
};

function renderBoard(title) {
  const table = el('table'), head = el('tr');
  head.append(...['', '닉네임', ...(rounds() ? ['승점'] : []), '처치', '사망'].map(t => el('th', t)));
  table.append(head, ...standings().map((s, i) => {
    const tr = el('tr', null, s.mine ? 'me' : s.mate ? 'mate' : '');
    const who = el('td', s.n);
    if (s.title) who.append(el('small', s.title, 'title'));
    tr.append(el('td', i + 1), who, ...(rounds() ? [el('td', s.w)] : []), el('td', s.k), el('td', s.d));
    return tr;
  }));
  $('board').replaceChildren(el('h2', title), table);
}

function clearField() {
  G.smokes = [];
  G.pads = [];
  G.pings = [];
  SOLIDS = BASE;
  G.nades = [];
  G.mines = [];
  G.fires = [];
  G.waves = [];
  G.hooks = [];
  G.past = [];
}
function winnerName(w) {
  if (G.mode === 'team') return w === sideOf(G.mode, match(), myId()) ? '우리 팀' : '상대 팀';
  return w === myId() ? ctx.user().profile.nick : everyone().find(e => e.id === w)?.n ?? '상대';
}

// 지금 구역의 절반 크기. 아직 좁아지지 않았으면 null
function zoneHalf() {
  const x = match();
  if (!rounds() || x?.phase !== 'live') return null;
  const t = ROUND_LIMIT - (x.until - now()) / 1000;
  return t < ZONE.from ? null : HALF - (HALF - ZONE.half) * clamp((t - ZONE.from) / (ZONE.to - ZONE.from), 0, 1);
}
const outside = (pos, half) => !!half && Math.max(Math.abs(pos[0]), Math.abs(pos[2])) > half;

// ── 라운드 사이 보상 ──
function offerPicks() {
  const x = match(), mine = sideOf(G.mode, x, myId());
  const best = Math.max(0, ...everyone().map(p => sideOf(G.mode, x, p.id)).filter(s => s !== mine).map(s => x.scores[s] || 0));
  G.offer = makeOffer(best - (x.scores[mine] || 0), [G.load.primary, G.load.secondary, G.load.melee], ctx.user().profile.owned);
  G.choice = 0;
  drawPicks();
  show('picks', true);
}
const drawPicks = () => renderPicks($('picks'), G.offer, G.choice, ctx.images, choose);
function choose(i) {
  if (!G?.offer?.[i]) return;
  G.choice = i;
  drawPicks();
}
function applyPick() {
  if (!G.offer) return;
  const [k, n] = G.offer[G.choice];
  for (let i = 0; i < n; i++) receive(k, true);
  G.offer = null;
}

// ── 생존 모드: 웨이브 사이 ──
// 탄과 유틸을 다시 채웁니다
function refill() {
  for (const g of G.guns) g.ammo = magOf(g.id);
  G.reloading = G.heat = 0;
  G.hot = false;
  const id = G.load.util, have = G.inv.bag.find(e => e?.k === id), free = G.inv.bag.indexOf(null);
  if (have) have.n = Math.max(have.n, ITEMS[id].count);
  else if (free >= 0) G.inv.bag[free] = { k: id, n: ITEMS[id].count, found: 0 };
}
function waveBreak(x) {
  clearField();
  G.perkOffer = null;
  const cleared = x.wave - 1;
  if (!cleared) { spawn(); return banner('생존', '웨이브를 넘길 때마다 강화를 하나 고릅니다'); }
  if (!G.me.alive) spawn();
  else { G.me.hp = maxHp(); refill(); }
  let headline = '강화를 하나 고르세요';
  if (x.roster.includes(myId())) {
    const r = rate(), xp = Math.round(SURVIVAL.clear.xp * cleared * r), coins = Math.round(SURVIVAL.clear.coins * cleared * r);
    G.earned.xp += xp; G.earned.coins += coins;
    ctx.net.addStats({ xp, coins });
    G.feats.wave = Math.max(G.feats.wave || 0, cleared);
    flushTally();
    headline = `웨이브 ${cleared} 통과 (+${xp} 경험치, +${coins} 코인)  강화를 하나 고르세요`;
    tone(523, .15, .14, 'triangle'); tone(784, .25, .14, 'triangle', .12);
  }
  G.perkOffer = Object.keys(PERKS).map(k => [Math.random(), k]).sort().slice(0, 3).map(v => v[1]);
  renderPerks($('picks'), G.perkOffer, G.perks, choosePerk, headline);
  show('picks', true);
}
function choosePerk(i) {
  const k = G?.perkOffer?.[i];
  if (!k) return;
  G.perkOffer = null;
  show('picks', false);
  G.perks[k] = perk(k) + 1;
  if (k === 'hp') G.me.hp = maxHp();
  if (k === 'life') G.lives++;
  if (k === 'mag') refill();
  feed(`강화: ${PERKS[k].name}`);
  tone(880, .1, .12, 'triangle');
}

// ── 경기 결과와 리매치 ──
function finishGame(x) {
  input.ads = input.fire = false;
  show('picks', false);
  G.offer = null;
  if (!x.seats.includes(myId())) return banner('경기 종료', '다음 경기를 기다리는 중');
  const rows = standings();
  let won, title, xp = 0, coins = 0;
  if (wave()) {
    // 보상은 처치하고 웨이브를 넘길 때마다 이미 받았습니다
    title = `웨이브 ${x.wave}에서 쓰러짐`;
    if (x.wave >= 3 && x.roster.includes(myId())) { ctx.net.addStats({ matches: 1 }); tally('matches', 1); feat('matches'); }
  } else if (!rounds()) {
    won = rows.length > 1 && G.k > 0 && rows[0].k === G.k;
    if ((now() - G.liveFrom) / 1000 >= 60 && (G.k || G.d)) { xp = 50 + (won ? 200 : 0); coins = 30 + (won ? 100 : 0); }
    title = won ? '승리' : '경기 종료';
  } else {
    won = x.winner === sideOf(G.mode, x, myId());
    if (x.roster.includes(myId())) { xp = won ? 300 : 80; coins = won ? 150 : 50; }
    title = won ? '승리' : '패배';
  }
  const r = rate();
  xp = Math.round(xp * r);
  coins = Math.round(coins * r);
  if (xp) {
    ctx.net.addStats({ matches: 1, wins: won ? 1 : 0, xp, coins });
    tally('matches', 1);
    feat('matches');
    if (won) { tally('wins', 1); feat('wins'); }
  }
  flushTally();
  $('banner').textContent = '';
  openOverlay();
  const mine = [wave() && `넘긴 웨이브 ${x.wave - 1}`, `명중률 ${G.shots ? `${Math.round(100 * Math.min(G.hits, G.shots) / G.shots)}%` : '-'}`, `헤드샷 처치 ${G.heads}`, `최고 연속 ${G.best}`].filter(Boolean).join('     ');
  const got = wave() ? G.earned : { xp, coins };
  G.showResult = renderResult($('result'), { title, rows, mine, rounds: rounds(), reward: (got.xp ? `+${got.xp} 경험치   +${got.coins} 코인${r < 1 ? `  (AI ${aiLevel().name}: ${r * 100}%)` : ''}` : '이번 경기는 보상이 없습니다') + G.opened.map(id => `   ${ITEMS[id].name} 해금!`).join('') + G.titlesWon.map(t => `   칭호 '${t}' 획득!`).join('') },
    { onRematch: vote, onLeave: () => leaveMatch(), onRoom: !G.room || G.room.isHost ? toRoom : null });
  show('pause', false);
  show('result', true);
}
function closeResult() {
  if (!G.showResult) return;
  G.showResult = null;
  show('result', false);
  chat.close();
  closeOverlay();
}
function vote() {
  if (!G || match()?.phase !== 'over') return;
  G.voted = true;
  G.votedAt = 0;
  sendVote();
}
// 방장이 바뀌어도 전해지도록, 반영될 때까지 다시 보냅니다
function sendVote() {
  const x = G && match();
  if (!G?.voted || x?.phase !== 'over' || x.votes.includes(myId()) || performance.now() - G.votedAt < 500) return;
  G.votedAt = performance.now();
  if (G.ref) G.ref.vote(myId(), x.game);
  else G.room?.emit({ type: 'vote', game: x.game });
}
function updateResult() {
  const x = match();
  if (!G.showResult || x?.phase !== 'over') return;
  const others = everyone().filter(p => x.seats.includes(p.id)), left = Math.max(0, Math.ceil((x.until - now()) / 1000));
  const agreed = x.votes.filter(v => v !== myId()).length;
  let text, able = true;
  const rivals = others.filter(p => !p.ai && !isBot(p.id));
  if (!G.room) text = '리매치를 누르면 바로 다시 시작합니다';
  else if (rounds() && !everyone().length) { text = '상대가 나갔습니다'; able = false; }
  else if (agreed && !G.voted) text = `${rivals.length === 1 ? '상대가' : `${agreed}명이`} 리매치를 원해요 (${left}초 뒤 대기방)`;
  else text = `리매치 ${x.votes.length}/${rivals.length + 1}명 (${left}초 뒤 대기방)`;
  G.showResult({ text, voted: G.voted, able });
}

// 심판이 알려 준 단계에 맞춰 화면과 내 상태를 바꿉니다
function updateState() {
  const x = match();
  if (!x) { setText('clock', '대기'); setText('score', ''); return; }
  const me = myId();
  if (x.game !== G.game) {
    const again = G.game !== null;
    G.game = x.game;
    G.k = G.d = G.streak = G.dmg = G.matchShards = G.shots = G.hits = G.heads = G.best = G.multi = 0;
    G.nemesis = '';
    G.killAt = -1e9;
    G.opened = [];
    G.titlesWon = [];
    G.perks = {};
    G.perkOffer = null;
    G.lives = 1;
    G.earned = { xp: 0, coins: 0 };
    for (const b of G.bots) b.k = b.d = b.dmg = 0;
    G.voted = false;
    G.liveFrom = now();
    closeResult();
    if (again && G.mode === 'dm') { clearField(); spawn(); banner('새 경기'); }
  }
  const key = `${x.game}:${x.phase}:${x.round}:${x.wave}`;
  if (key !== G.phaseKey) {
    G.phaseKey = key;
    G.over = x.phase === 'over';
    if (x.phase !== 'end') show('picks', false);
    if (x.phase !== 'over') closeResult();
    if (x.phase === 'wait') {
      G.offer = null;
      clearField();
      if (!G.me.alive) spawn();
    } else if (x.phase === 'count' && wave()) {
      waveBreak(x);
    } else if (x.phase === 'live' && wave()) {
      if (G.perkOffer) choosePerk(0); // 고르지 않았으면 첫 번째 것
      if (G.me.alive) { banner(`웨이브 ${x.wave}`, x.wave % SURVIVAL.boss === 0 ? '보스가 옵니다' : `적 ${x.left}`); tone(220, .4, .16, 'sawtooth'); }
    } else if (x.phase === 'count') {
      clearField();
      spawn();
      for (const b of G.bots) respawnBot(b);
      applyPick();
      banner(`라운드 ${x.round}`, `먼저 ${WIN_SCORE}점을 따면 승리`);
    } else if (x.phase === 'live') {
      if (rounds() && G.me.alive) { banner('시작'); tone(880, .2, .15, 'triangle'); }
    } else if (x.phase === 'end') {
      const won = x.winner === sideOf(G.mode, x, me);
      if (won && x.roster.includes(me)) ctx.net.addStats({ xp: Math.round(30 * rate()), coins: Math.round(20 * rate()) });
      banner(!x.winner ? '무승부' : won ? '라운드 승리' : `${winnerName(x.winner)} 승리`);
      if (!x.winner || x.scores[x.winner] < WIN_SCORE) offerPicks();
    } else finishGame(x);
  }
  const left = Math.max(0, Math.ceil((x.until - now()) / 1000));
  if (wave()) {
    setText('clock', x.phase === 'wait' ? '대기' : `웨이브 ${x.wave}`);
    return setText('score', x.phase === 'count' ? `${left}초 뒤 시작` : x.phase === 'live' ? `남은 적 ${x.left}` : x.phase === 'over' ? '종료' : '');
  }
  if (!rounds()) {
    setText('clock', x.phase === 'live' ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : x.phase === 'over' ? '종료' : '대기');
    return setText('score', '');
  }
  setText('clock', x.phase === 'wait' ? '대기' : `라운드 ${x.round}`);
  if (x.phase === 'wait') return setText('score', '상대를 기다리는 중');
  const dots = n => '●'.repeat(Math.min(WIN_SCORE, n || 0)).padEnd(WIN_SCORE, '○');
  const time = x.phase === 'live' || x.phase === 'count' ? left : '', mine = sideOf(G.mode, x, me);
  if (G.mode === 'team') return setText('score', `우리 ${dots(x.scores[mine])}  ${time}  ${dots(x.scores[mine === 't0' ? 't1' : 't0'])} 상대`);
  const rival = standings().find(v => !v.mine);
  setText('score', `나 ${dots(x.scores[me])}  ${time}  ${rival ? `${dots(x.scores[rival.id])} ${rival.n}` : ''}`);
}

// ═════════════ 매 프레임 ═════════════
function moveInput() {
  let f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0) - input.my;
  let s = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) + input.mx;
  const len = Math.max(1, Math.hypot(f, s));
  return [f / len, s / len];
}

const scanning = () => performance.now() < G.scanUntil;
const hidden = p => p.stealth && !scanning() && !mate(p.id); // 은신 중이고 탐지되지 않음

// 조준선에서 가장 가까운, 보이는 적
function aimTarget() {
  const m = G.me, eye = eyeOf(m);
  let best = null, score = .13;
  for (const t of foes()) {
    if (t.alive === false || hidden(t)) continue;
    const c = chest(t), dx = c[0] - eye[0], dy = c[1] - eye[1], dz = c[2] - eye[2], flat = Math.hypot(dx, dz);
    const yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(dy, flat);
    const off = Math.hypot(angleDiff(yaw, m.yaw), pitch - m.pitch);
    if (off < score && flat < 45 && canSee(eye, c) && !smoked(eye, c)) { score = off; best = { t, yaw, pitch, off, flat }; }
  }
  return best;
}

// 관성 있는 이동: 속도가 서서히 붙고, 손을 떼도 조금 미끄러지며, 공중에서는 힘이 남습니다
function glide(m, tx, tz, moving, speed, dt) {
  if (m.dash > 0) return;
  const have = Math.hypot(m.vx, m.vz);
  if (m.slide > 0) {
    const left = have * Math.exp(-SLIDE.drag * dt);
    if (moving > .1 && have > .1) { // 누르고 있는 쪽으로 조금씩 꺾을 수 있습니다
      const a = Math.min(1, 1.6 * dt), len = Math.hypot(tx, tz) || 1;
      m.vx += (tx / len * have - m.vx) * a;
      m.vz += (tz / len * have - m.vz) * a;
    }
    const now = Math.hypot(m.vx, m.vz) || 1;
    m.vx *= left / now; m.vz *= left / now;
    return;
  }
  const grip = m.ground ? (moving > .05 ? MOVE.accel : MOVE.brake) : moving > .05 ? MOVE.air : .3;
  const a = Math.min(1, grip * dt), forward = tx * m.vx + tz * m.vz > 0;
  m.vx += (tx - m.vx) * a;
  m.vz += (tz - m.vz) * a;
  if (m.ground || have <= speed) return;
  // 공중: 달리기·슬라이딩으로 얻은 속도는 천천히 줄어듭니다. 대시처럼 아주 빠른 것은 금방 한계로 내려옵니다
  const keep = have > MOVE.airMax ? Math.max(MOVE.airMax, have * Math.exp(-6 * dt)) : have * Math.exp(-.4 * dt);
  const now = Math.hypot(m.vx, m.vz);
  if (now > .1 && (forward || moving <= .05) && (now < keep || have > MOVE.airMax)) { m.vx *= keep / now; m.vz *= keep / now; }
}

export function updateMatch(dt) {
  if (!G) return;
  const m = G.me, t = performance.now();
  if (G.room) syncOthers(dt);
  G.guard.track(m.pos);
  updateState();
  updateResult();
  footsteps();
  G.pings = G.pings.filter(x => (x.t -= dt) > 0);
  const zone = zoneHalf();
  if (zone && !G.zoned) banner('구역이 좁아집니다', '바깥에 있으면 체력이 줄어듭니다');
  G.zoned = !!zone;
  if (m.alive && outside(m.pos, zone)) {
    if ((G.zoneTick += dt) >= .5) { G.zoneTick = 0; hurtMe(ZONE.dps / 2, null, '', false, null, '구역', true); }
  } else G.zoneTick = 0;
  G.cooldown -= dt;
  G.dt = dt;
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
  updateMines();
  updateFires(dt);
  G.waves = G.waves.filter(w => (w.t -= dt) > 0);
  G.hooks = G.hooks.filter(h => (h.t -= dt) > 0);
  if (G.pads.some(p => p.t <= dt)) { G.pads = G.pads.filter(p => p.t > dt); SOLIDS = [...BASE, ...G.pads]; }
  for (const p of G.pads) p.t -= dt;

  updateLoot();
  if (!m.alive) {
    if ((m.respawn -= dt) <= 0) spawn();
    G.jump = false;
  } else {
    const max = maxHp();
    if (m.hp < max && t - m.hurtAt > 5000) m.hp = Math.min(max, m.hp + 15 * dt);
    if (G.stealth) m.hp = Math.min(max, m.hp + STEALTH.heal * dt); // 은신 중에는 맞은 직후에도 회복

    const w = current(), [f, s] = frozen() || G.overlay ? [0, 0] : moveInput(), moving = Math.hypot(f, s);
    if (frozen() || G.overlay) G.jump = false;
    // 자동 달리기를 켜면 앞으로 갈 때 저절로 달립니다 (PC에서는 Shift 가 걷기)
    const wantSprint = (ctx.settings.autorun ? !keys.has('ShiftLeft') : keys.has('ShiftLeft') || input.sprint) && f > .5 && !m.crouch && !input.fire && !input.ads && !G.reloading;
    m.sprinting = wantSprint && m.ground;
    const raging = t < G.rageUntil;
    let speed = 5.6 * G.cls.speed * (raging ? 1.35 : 1) * (w.speed || 1) * (m.sprinting ? 1.45 : 1) * (m.crouch ? .55 : 1) * (input.ads ? .6 : 1) * (G.inv.feet === 'boots' ? 1.12 : 1) * (t < G.speedUntil ? 1.25 : 1) * (G.stealth ? STEALTH.speed : 1)
      * (G.load.cls === 'berserker' && w.melee ? 1.12 : 1) * (w.fireSlow && G.spin > 0 ? w.fireSlow : 1) * (t < G.slowUntil ? WAVE.factor : 1) * (1 + .08 * perk('speed'));
    const sin = Math.sin(m.yaw), cos = Math.cos(m.yaw);
    const tx = (-sin * f + cos * s) * speed, tz = (-cos * f - sin * s) * speed;
    glide(m, tx, tz, moving, speed, dt);
    m.dash -= dt;
    if (m.slide > 0 && (m.slide -= dt) <= 0) m.crouch = false; // 슬라이딩이 끝나면 일어섭니다
    if (G.hook) { // 갈고리에 끌려갑니다
      const h = G.hook, dx = h.to[0] - m.pos[0], dy = h.to[1] - (m.pos[1] + 1), dz = h.to[2] - m.pos[2], len = Math.hypot(dx, dy, dz);
      if ((h.t -= dt) <= 0 || len < 1.3 || G.jump) { G.hook = null; m.vy = Math.max(m.vy, 6); }
      else {
        m.vx = dx / len * HOOK.speed; m.vz = dz / len * HOOK.speed;
        m.vy = dy / len * HOOK.speed + 20 * dt;
        m.dash = .08;
      }
    }
    const bx = m.pos[0], bz = m.pos[2];
    move(m, m.vx * dt, m.vz * dt, dt);
    if (m.dash <= 0) { // 벽에 막힌 방향의 속도는 남기지 않습니다
      if (Math.abs(m.pos[0] - bx) < Math.abs(m.vx) * dt * .3) m.vx = 0;
      if (Math.abs(m.pos[2] - bz) < Math.abs(m.vz) * dt * .3) m.vz = 0;
    }
    if (m.slide > 0) {
      G.slidAt = t;
      const gone = Math.hypot(m.pos[0] - bx, m.pos[2] - bz);
      feat('slid', gone);
      if (gone < 2.5 * dt) { m.slide = 0; m.crouch = false; } // 벽에 박으면 바로 일어섭니다
    }
    if (m.ground) G.groundAt = t;
    if (G.lunge && (G.lunge.t -= dt) <= 0) { // 달려든 끝에 칩니다
      const { id } = G.lunge;
      G.lunge = null;
      if (!G.over && !frozen() && G.guns[G.slot].id === id) { m.vx *= .2; m.vz *= .2; melee(ITEMS[id], id, true); }
    }
    if (t - G.pastAt > 200) { // 시간술사가 되돌아갈 자리
      G.pastAt = t;
      G.past.push({ at: t, pos: [...m.pos], hp: m.hp });
      while (G.past.length && t - G.past[0].at > REWIND + 800) G.past.shift();
    }
    if (m.ground) G.airJump = G.load.cls === 'acrobat';
    if (G.jump && (m.ground || G.airJump)) {
      if (!m.ground) { G.airJump = false; noise(.18, .2, 2600); }
      m.vy = G.inv.feet === 'springs' ? 9.4 : 7.3; m.crouch = false; m.slide = 0; m.ground = false;
    }
    G.jump = false;
    // 유령: 능력을 쓰는 중이거나, 앉아서 가만히 있으면 투명
    const still = m.crouch && m.slide <= 0 && moving < .1 && t - G.loudAt > 1200;
    G.stealth = G.load.cls === 'ghost' && (t < G.stealthUntil || still);
    if (m.ground && moving > .1 && m.slide <= 0) G.bob += dt * speed * 1.7;

    const g = G.guns[G.slot];
    if (!w.charge) G.charge = 0;
    if (G.reloading && (G.reloading -= dt) <= 0) { G.reloading = 0; g.ammo = magOf(g.id); }
    if (G.burst) { // 점사의 나머지 발
      if (G.burst.id !== g.id || !g.ammo || G.reloading || G.over || frozen()) G.burst = null;
      else if ((G.burst.t -= dt) <= 0) {
        G.burst.t += w.burstGap;
        if (--G.burst.left <= 0) G.burst = null;
        breakCover();
        fire();
      }
    }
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
    const trigger = (input.fire || auto) && !G.over && !frozen() && !G.reloading && !(w.heat && G.hot) && !G.lunge;
    // 과열은 쏘지 않는 동안 식습니다. 무기를 바꿔도 남아 있습니다
    if (G.heat > 0 && (!trigger || G.hot || !w.heat)) {
      G.heat = Math.max(0, G.heat - dt / (ITEMS[G.guns[0].id].cool || ITEMS.minigun.cool));
      if (!G.heat) G.hot = false;
    }
    if (w.spinUp && trigger && !G.spin) { tone(90, .5, .07, 'sawtooth'); noise(.45, .07, 500); }
    G.spin = w.spinUp ? clamp(G.spin + (trigger ? dt / w.spinUp : -dt), 0, 1) : 0;
    if (trigger && G.cooldown <= 0 && (!w.spinUp || G.spin >= 1) && (w.auto || w.melee || !input.pulled || auto)) {
      input.pulled = true;
      if (!w.charge || !g.ammo) attack();
      else if (!G.charge) { // 누르면 모으기 시작하고, 다 모이면 저절로 나갑니다. 은신은 나가는 순간에 풀립니다
        G.charge = 1e-6;
        tone(500, .12, .06, 'sine'); tone(800, .12, .07, 'sine', .13); tone(1200, .14, .08, 'sine', .26);
      }
    }
    if (G.charge && (G.charge += dt) >= w.charge) {
      G.charge = 0;
      if (!G.over && !frozen()) attack();
    }
  }
  if (G.bots.length && !G.over) updateBots(dt);
  G.shown = true;
}

// ═════════════ 그리기와 HUD ═════════════
export function drawMatch() {
  if (!G) return;
  const m = G.me, R = ctx.R, t = performance.now(), g = G.guns[G.slot], w = current();
  const ads = G.ads;
  const zoom = 1 + (w.zoom ? (w.zoom - 1) * ads : 0);
  const base = Math.tan(40 * Math.PI / 180) * ctx.settings.fov * (R.aspect < 1 ? 1.25 : 1) * (m.slide > 0 ? 1.1 : m.sprinting || m.dash > 0 ? 1.07 : 1);
  const tanHalf = base / zoom;
  const bobY = m.alive && m.ground ? Math.sin(G.bob) * .035 * (1 - ads) : 0;
  // 라운드 중에 쓰러지면 살아 있는 사람의 시점으로 지켜봅니다
  const seen = !m.alive && m.respawn === Infinity ? everyone().filter(p => p.alive !== false && !hidden(p)) : [];
  const watch = seen.find(p => mate(p.id)) ?? (wave() ? null : seen[0] ?? null);
  const eyeH = m.alive ? (m.crouch ? 1.12 : 1.6) : .5;
  G.eyeH = G.eyeH === undefined ? eyeH : G.eyeH + (eyeH - G.eyeH) * .25;
  const eye = watch ? [watch.pos[0], watch.pos[1] + (watch.crouch ? 1.12 : 1.6), watch.pos[2]] : [m.pos[0], m.pos[1] + G.eyeH + bobY, m.pos[2]];
  G.roll += ((m.slide > 0 ? .07 : m.alive ? -input.mx * .012 : .35) - G.roll) * .15;
  const vp = R.scene({ eye, yaw: watch ? watch.yaw : m.yaw, pitch: watch ? 0 : m.pitch + G.punch, fov: 2 * Math.atan(tanHalf), roll: watch ? 0 : G.roll, map: G.map });

  // AI 의 광폭화 여부는 시각으로 가지고 있어 여기서 표시용으로 바꿉니다
  const marked = p => ({ ...p, rg: p.rg || t < p.rage, ...(G.mode === 'team' || (wave() && mate(p.id)) ? { mark: mate(p.id) ? [.18, .84, .76] : [1, .35, .3] } : null) });
  for (const p of everyone()) if (p.alive !== false && !hidden(p) && p !== watch) R.player(marked(p));
  for (const item of G.world.loot) R.loot(item, t / 1000);
  for (const p of G.pads) { // 발판과 방벽. 사라지기 전에 깜빡입니다
    const size = p.max.map((v, i) => v - p.min[i]), at = p.min.map((v, i) => v + size[i] / 2);
    const blink = p.t < 2 && Math.floor(p.t * 8) % 2;
    R.box(T(...at), size, p.wall ? (blink ? [.7, .85, 1] : [.3, .55, .8]) : blink ? [1, .9, .6] : [.98, .7, .18], { edge: .07 });
  }
  for (const x of G.mines) {
    const armed = t >= x.armAt, mine = x.owner === myId() || mate(x.owner);
    R.parts(T(x.p[0], x.p[1] + .06, x.p[2]), 'mine');
    if (armed && Math.floor(t / 450) % 2) R.box(T(x.p[0], x.p[1] + .2, x.p[2]), [.07, .07, .07], mine ? [.3, 1, .8] : [1, .2, .15], { flat: 1 });
  }
  for (const h of G.hooks) { // 갈고리 줄
    const who = h.from === myId() ? m : everyone().find(p => p.id === h.from);
    if (!who) continue;
    const a = [who.pos[0], who.pos[1] + 1.1, who.pos[2]], d = h.p.map((v, i) => v - a[i]), len = Math.hypot(...d) || 1;
    R.box(mul(T(...a.map((v, i) => v + d[i] / 2)), RY(Math.atan2(-d[0], -d[2])), RX(Math.asin(d[1] / len))), [.04, .04, len], [.85, .87, .9], { flat: 1 });
    R.box(T(...h.p), [.18, .18, .18], [1, .72, .18], { flat: 1 });
  }
  for (const n of G.nades) R.parts(mul(T(...n.p), RY(n.t * 9), RX(n.t * 13)), n.kind);
  for (const x of G.tracers) {
    const d = x.b.map((v, i) => v - x.a[i]), len = Math.hypot(...d) || 1;
    const mid = x.a.map((v, i) => v + d[i] / 2);
    if (x.flame) { // 화염방사기: 앞으로 갈수록 커지는 불덩이
      for (let i = 0; i < 5; i++) {
        const k = (i + Math.random()) / 5, size = .05 + k * .45;
        R.box(mul(T(...x.a.map((v, j) => v + d[j] * k + (Math.random() - .5) * k * .5)), RY(k * 9), RX(k * 7)), [size, size, size], [[1, .85, .25], [1, .52, .08], [.95, .26, .05]][Math.min(2, k * 3 | 0)], { flat: 1, alpha: .7 });
      }
      continue;
    }
    R.box(mul(T(...mid), RY(Math.atan2(-d[0], -d[2])), RX(Math.asin(d[1] / len))), x.rail ? [.09, .09, len] : [.02, .02, len], x.rail ? [.75, .55, 1] : [1, .86, .4], { flat: 1, alpha: .85 });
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
  // 은신한 적은 그리지 않습니다. 몸이 닿을 만큼 가까울 때만 희미하게 보입니다
  for (const p of everyone()) if (p.alive !== false && hidden(p) && Math.hypot(p.pos[0] - eye[0], p.pos[2] - eye[2]) < STEALTH.near) R.player({ ...p, alpha: .05 });
  for (const p of everyone()) if (p.alive !== false && !hidden(p) && p.safe) R.box(T(p.pos[0], p.pos[1] + 1, p.pos[2]), [1.35, 2.25, 1.35], [1, .82, .3], { alpha: .35, flat: 1, edge: .04 });
  for (const p of everyone()) if (p.alive !== false && !hidden(p) && p.shield) R.box(T(p.pos[0], p.pos[1] + 1, p.pos[2]), [1.3, 2.2, 1.3], [.75, .88, 1], { alpha: .4, flat: 1, edge: .04 });
  for (const f of G.fires) { // 불길
    const fade = Math.min(1, f.t);
    R.box(T(f.p[0], f.p[1] + .03, f.p[2]), [FIRE.radius * 1.5, .04, FIRE.radius * 1.5], [1, .35, .05], { flat: 1, alpha: .35 * fade });
    for (let i = 0; i < 26; i++) {
      const a = i * 2.39, r = FIRE.radius * Math.sqrt((i % 13 + .5) / 13), h = (.2 + .55 * Math.abs(Math.sin(t / 110 + i * 1.7))) * fade;
      R.box(mul(T(f.p[0] + Math.cos(a) * r, f.p[1] + h / 2, f.p[2] + Math.sin(a) * r), RY(a)), [.24, h, .24], [[1, .82, .2], [1, .5, .08], [.95, .25, .05]][i % 3], { flat: 1, alpha: .75 });
    }
  }
  for (const w of G.waves) { // 충격파 고리
    const k = 1 - w.t / .4, r = .5 + k * (WAVE.radius - .5);
    for (let i = 0; i < 36; i++) {
      const a = i / 36 * Math.PI * 2;
      R.box(mul(T(w.p[0] + Math.cos(a) * r, w.p[1] + .7, w.p[2] + Math.sin(a) * r), RY(-a)), [.14, .5, r * .18], [.65, .92, 1], { flat: 1, alpha: .7 * (1 - k) });
    }
  }
  for (const s of G.smokes) {
    const grow = Math.min(1, (10 - s.t) * 2), alpha = Math.min(.62, s.t / 3);
    for (let i = 0; i < 12; i++) {
      const a = i * 2.39 + s.t * .15, r = 1.5 * grow * (.3 + (i % 4) * .23), size = (1.3 + (i % 3) * .5) * grow;
      R.box(mul(T(s.p[0] + Math.cos(a) * r, s.p[1] + .7 + (i % 3) * .55, s.p[2] + Math.sin(a) * r), RY(a)), [size, size, size], [.82, .8, .83], { alpha, flat: 1 });
    }
  }

  for (const x of G.pings) R.box(T(x.p[0], x.p[1] + 1.6, x.p[2]), [.08, 3.2, .08], x.foe ? [1, .35, .3] : [1, .72, .18], { alpha: .7, flat: 1 });
  const zone = zoneHalf();
  if (zone) for (const [x, z, sx, sz] of [[0, -zone, 2 * zone, .15], [0, zone, 2 * zone, .15], [-zone, 0, .15, 2 * zone], [zone, 0, .15, 2 * zone]])
    R.box(T(x, 2.6, z), [sx, 5.2, sz], [.66, .3, .95], { alpha: .28, flat: 1 });

  const scoped = ads > .85 && w.scope;
  if (m.alive && !scoped) {
    const sprint = m.sprinting ? 1 : 0;
    G.sprintPose = (G.sprintPose || 0) + (sprint - (G.sprintPose || 0)) * .2;
    const sp = G.sprintPose, sw = G.swing, rl = G.reloading ? Math.sin(Math.min(1, (1 - G.reloading / G.reloadTime)) * Math.PI) : 0;
    const side = Math.min(.29, .24 * R.aspect);
    const bx = Math.cos(G.bob / 2) * .016 * (1 - ads), by = -Math.abs(Math.sin(G.bob / 2)) * .016 * (1 - ads);
    const slash = sw > 0 ? Math.sin(sw * Math.PI) : 0;
    R.viewmodel({
      id: g.id, color: G.cls.color, flash: w.melee ? 0 : G.flashShot, camo: ctx.user().profile.camo?.[g.id],
      x: side * (1 - ads) + bx + G.sway[0] - slash * (g.id === 'hammer' ? .15 : g.id === 'spear' ? .12 : .42),
      y: -.25 + ads * (g.id === 'sniper' ? .12 : .1) + by + G.sway[1] - rl * .16 - G.draw * .35 + (w.melee ? .03 : 0),
      z: -.54 - (R.aspect < 1 ? .22 : 0) + G.kick * .07 - (w.melee ? slash * (g.id === 'spear' ? .55 : .14) : 0), // 창은 앞으로 찌릅니다
      rx: G.kick * .09 - rl * .7 - G.draw * .6 + (g.id === 'hammer' ? .9 - slash * 1.6 : g.id === 'spear' ? .06 : w.melee ? .35 - slash * .7 : 0),
      ry: (g.id === 'spear' ? .14 - slash * .1 : w.melee ? .25 + slash * .9 : .05 * (1 - ads)) + sp * .75 + G.sway[0] * .5,
      rz: rl * .5 + sp * .2 + (w.melee && g.id !== 'spear' ? -.2 + slash * .9 : 0) + Math.sin(performance.now() / 17) * .025 * G.spin,
    });
  }
  drawHud(vp, eye, tanHalf, scoped, watch);
}

function project(vp, p) {
  const c = [0, 1, 3].map(r => vp[r] * p[0] + vp[4 + r] * p[1] + vp[8 + r] * p[2] + vp[12 + r]);
  return c[2] <= 0 ? null : [(c[0] / c[2] + 1) * 50, (1 - c[1] / c[2]) * 50];
}

function setText(id, value) {
  const n = $(id);
  if (n.textContent !== value) n.textContent = value;
}

function drawHud(vp, eye, tanHalf, scoped, watch) {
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
  cross.style.setProperty('--cross', ctx.settings.cross);
  $('hitmark').style.opacity = G.hitTime > 0 ? 1 : 0;
  $('hitmark').classList.toggle('head', G.hitTime > .14);

  const hp = Math.ceil(m.hp);
  setText('hpText', String(hp));
  setText('clsName', wave() ? `${G.cls.name}  ${G.k}처치  예비 목숨 ${G.lives}` : `${G.cls.name}  ${G.k}처치 ${G.d}사망`);
  const account = ctx.user().profile, locked = ['railgun', 'minigun'].filter(id => !account.owned.includes(id));
  setText('quest', locked.map(id => {
    const c = ITEMS[id].special;
    const have = Math.min(c.need, Math.floor((account.unlock[c.stat] + (c.stat === 'dmg' ? G.todo.dmg || 0 : 0)) * 4) / 4);
    return `${c.label} ${have}/${c.need}${c.stat === 'shards' ? ` (이번 판 ${G.matchShards}/${SHARD.perMatch})` : ''}`;
  }).join('   '));
  $('hpBar').style.width = `${100 * hp / maxHp()}%`;
  $('hpBar').classList.toggle('low', hp < maxHp() * .35);
  setText('ammoText', w.melee ? '∞' : G.reloading ? '장전 중' : w.heat && G.hot ? '과열' : String(g.ammo));
  setText('magText', w.melee || G.reloading ? '' : `/ ${magOf(g.id)}`);
  setText('gunName', w.name);
  const heat = w.heat && !G.reloading ? G.heat : 0;
  $('reloadRing').classList.toggle('hot', !!heat);
  $('reloadRing').style.width = `${100 * (G.reloading ? 1 - G.reloading / G.reloadTime : G.charge ? Math.min(1, G.charge / w.charge) : heat || (G.spin < 1 ? G.spin : 0))}%`;

  const cd = Math.max(0, (G.abilityAt - t) / 1000);
  for (const id of ['abilityBtn', 'abilitySlot']) {
    $(id).classList.toggle('ready', cd <= 0);
    $(id).style.setProperty('--cd', `${100 * cd / cooldownOf(G.cls)}%`);
    $(id).dataset.left = cd > 0 ? Math.ceil(cd) : '';
  }
  const itemSig = G.inv.bag.map(e => (e ? e.k + e.n : '-')).join() + G.inv.sel;
  if (itemSig !== G.itemSig) { G.itemSig = itemSig; drawItems(); }
  const drink = t < G.speedUntil ? Math.ceil((G.speedUntil - t) / 1000) : 0;
  const worn = [G.inv.head && ['helmet', G.inv.head], G.inv.body && ['vest', G.inv.body], G.inv.feet && [G.inv.feet, ''], drink && ['drink', drink]].filter(Boolean);
  if (worn.join() !== G.gearSig) {
    G.gearSig = worn.join();
    $('gear').replaceChildren(...worn.map(([k, n]) => {
      const chip = el('span');
      chip.append(Object.assign(el('img'), { src: ctx.images[k], alt: DROPS[k].name }), el('b', n));
      return chip;
    }));
  }
  [...$('slots').querySelectorAll('[data-slot]')].forEach((b, i) => b.classList.toggle('on', i === G.slot));

  $('hurt').style.opacity = m.alive ? clamp(.75 - hp / maxHp() + Math.max(0, .55 - (t - m.hurtAt) / 500), 0, .9) : .7;
  if (G.hurtDir && m.alive) {
    const a = angleDiff(Math.atan2(-(G.hurtDir.pos[0] - m.pos[0]), -(G.hurtDir.pos[2] - m.pos[2])), m.yaw);
    $('hurtDir').style.cssText = `opacity:${G.hurtDir.t};transform:rotate(${-a}rad)`;
  } else $('hurtDir').style.opacity = 0;
  $('blind').style.opacity = clamp(G.blind / 1.4, 0, 1);
  $('shieldFx').style.opacity = t < G.shieldUntil ? 1 : 0;
  $('rageFx').style.opacity = t < G.rageUntil ? 1 : 0;
  $('ghostFx').style.opacity = G.stealth ? 1 : 0;
  setText('center', G.over ? '' : !m.alive ? (m.respawn === Infinity ? (watch ? `${watch.n} 관전 중` : wave() ? '다음 웨이브에 다시 나옵니다' : '다음 라운드를 기다리는 중') : `${Math.ceil(m.respawn)}초 후 다시 출격`)
    : outside(m.pos, zoneHalf()) ? '구역 밖입니다. 안으로!' : frozen() ? '준비'
    : G.mode === 'dm' && t < m.safeUntil ? `보호막 ${Math.ceil((m.safeUntil - t) / 1000)}초` : !w.melee && !g.ammo && !G.reloading ? '장전하세요' : '');
  const fallen = !m.alive && !G.over && !!G.death;
  show('deathInfo', fallen);
  if (fallen) { setText('deathTitle', G.death.title); setText('deathMore', G.death.info); }

  const showBoard = !G.over && keys.has('Tab');
  show('board', showBoard);
  if (showBoard && t - G.lastBoard > 200) { G.lastBoard = t; renderBoard('점수판'); }

  // 이름표, 레이더 표시, 피해 숫자
  const late = G.mode === 'round' && match()?.phase === 'live' && match().until - (G.room ? ctx.net.now() : Date.now()) < 30000;
  const last = wave() && match()?.phase === 'live' && match().left <= 2; // 생존: 마지막 둘은 벽 너머에도 표시
  const marks = [], scan = scanning() || late || last, from = eyeOf(m); // 막판 30초에는 위치가 드러납니다
  const tagAt = (at, text, cls, title) => {
    const tag = el('div', text, cls);
    if (title && text) tag.prepend(el('i', title));
    tag.style.left = `${at[0]}%`;
    tag.style.top = `${at[1]}%`;
    marks.push(tag);
  };
  for (const p of everyone()) {
    if (p.alive === false || hidden(p)) continue;
    if (mate(p.id)) { // 내 편은 벽 너머에서도 보입니다
      const at = project(vp, [p.pos[0], p.pos[1] + 2.45 * (p.sz || 1), p.pos[2]]);
      if (at) tagAt(at, p.n, 'tag mate', titleName(p.ti));
      continue;
    }
    const visible = canSee(from, chest(p)) && !smoked(from, chest(p));
    const wounded = G.load.cls === 'hunter' && p.hp <= CLASSES[p.cls]?.hp / 2;
    const marked = scan || wounded;
    if (!visible && !marked) continue;
    const at = project(vp, [p.pos[0], p.pos[1] + (marked && !visible ? 1.1 : 2.45) * (p.sz || 1), p.pos[2]]);
    if (at) tagAt(at, marked && !visible ? '' : p.n, marked ? 'tag scan' : G.mode === 'team' ? 'tag foe' : 'tag', titleName(p.ti));
  }
  for (const x of G.pings) {
    const far = Math.round(Math.hypot(x.p[0] - m.pos[0], x.p[2] - m.pos[2]));
    let at = project(vp, [x.p[0], x.p[1] + 3.4, x.p[2]]);
    if (!at || at[0] < 6 || at[0] > 94) at = [spatial(x.p, 1).pan < 0 ? 8 : 92, 40]; // 화면 밖이면 가장자리에
    tagAt([at[0], clamp(at[1], 18, 75)], `${x.n}  ${x.foe ? '적 발견' : '여기'}  ${far}m`, x.foe ? 'tag ping foe' : 'tag ping');
  }
  for (const item of G.world.loot) { // 조각은 멀리서도 방향을 알려 줍니다
    const far = Math.hypot(item.p[0] - m.pos[0], item.p[2] - m.pos[2]);
    if (item.k !== 'shard' || far <= 8 || !wantShard()) continue;
    const at = project(vp, [item.p[0], item.p[1] + 2.2, item.p[2]]);
    if (at) tagAt(at, `조각 ${Math.round(far)}m`, 'tag shard');
  }
  for (const item of G.world.loot) { // 가까운 아이템 이름
    if (Math.hypot(item.p[0] - eye[0], item.p[2] - eye[2]) > 8 || !canSee(from, [item.p[0], item.p[1] + .6, item.p[2]])) continue;
    const at = project(vp, [item.p[0], item.p[1] + 1.15, item.p[2]]);
    if (!at) continue;
    const tag = el('div', DROPS[item.k].name, 'tag loot');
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

function drawItems() {
  for (const node of $('slots').querySelectorAll('[data-item]')) {
    const i = +node.dataset.item, e = G.inv.bag[i];
    node.classList.toggle('empty', !e);
    node.classList.toggle('sel', !!e && G.inv.sel === i);
    node.querySelector('img')?.remove();
    node.querySelector('b').textContent = e ? e.n : '';
    node.setAttribute('aria-label', e ? `${DROPS[e.k].name} ${e.n}개 사용` : '빈 아이템 칸');
    if (e) node.append(Object.assign(el('img'), { src: ctx.images[e.k], alt: '', draggable: false }));
  }
}
function buildSlots() {
  const items = G.guns.map(({ id }, i) => {
    const b = el('button', null, 'slot');
    b.dataset.slot = i;
    const img = el('img');
    img.src = ctx.images[id];
    img.alt = ITEMS[id].name;
    b.append(el('kbd', i + 1), img);
    return b;
  });
  const bag = Array.from({ length: BAG_SIZE }, (_, i) => {
    const b = el('button', null, 'slot item');
    b.dataset.item = i;
    b.append(el('kbd', i + 4), el('b'));
    return b;
  });
  const ab = el('button', null, 'slot small ability');
  ab.id = 'abilitySlot';
  ab.innerHTML = ICONS[G.cls.icon];
  ab.append(el('kbd', 'E'));
  $('slots').replaceChildren(...items, el('i', null, 'gap'), ...bag, ab);
  $('abilityBtn').innerHTML = ICONS[G.cls.icon];
  G.itemSig = '';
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
  if (open) { chat.close(); G.overlay = !!G.showResult; drawPlayers(); }
  show('pause', open);
  if (open) { input.fire = input.ads = input.sprint = false; input.mx = input.my = 0; keys.clear(); document.exitPointerLock?.(); }
  else if (!isTouch && !G.showResult) lockPointer();
}
// 메뉴의 플레이어 목록 (친구 추가)
function drawPlayers() {
  const rows = (G.room ? everyone() : []).map(p => {
    const row = el('div', null, 'row');
    row.append(el('span', p.n));
    if (p.fc) {
      const b = el('button', ctx.isFriend(p.fc) ? '친구' : '친구 추가');
      b.disabled = ctx.isFriend(p.fc);
      b.onclick = async () => { b.disabled = true; b.textContent = '보내는 중'; b.textContent = await ctx.addFriend(p.fc); };
      row.append(b);
    }
    return row;
  });
  $('pausePlayers').replaceChildren(...rows);
}
function look(dx, dy, sens) {
  if (!G?.me.alive) return;
  const zoom = 1 + ((current().zoom || 1) - 1) * G.ads;
  const k = sens * ctx.settings.sens * (1 + (ctx.settings.adsSens - 1) * G.ads) / zoom * (G.assistNear ? .65 : 1);
  G.me.yaw -= dx * k;
  G.me.pitch = clamp(G.me.pitch - dy * k, -1.5, 1.5);
  G.sway = [clamp(G.sway[0] - dx * .00025, -.05, .05), clamp(G.sway[1] + dy * .00025, -.04, .04)];
}
function toggleCrouch() {
  const m = G.me;
  if (!m.alive || frozen()) return;
  if (m.slide > 0) { m.slide = 0; m.crouch = false; return; } // 슬라이딩 중에 누르면 바로 일어섬
  const t = performance.now();
  if (!m.crouch && m.sprinting && t >= G.slideAt) { // 달리다가 누르면 슬라이딩. 끝나면 다시 달립니다
    const have = Math.hypot(m.vx, m.vz) || 1;
    const speed = Math.min(SLIDE.max, Math.max(have, 6.5) * SLIDE.boost) * (t < G.slowUntil ? WAVE.factor : 1);
    m.vx *= speed / have; m.vz *= speed / have;
    m.slide = SLIDE.time;
    G.slideAt = t + (SLIDE.time + SLIDE.rest) * 1000;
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
    if (e.target.tagName === 'INPUT') return; // 채팅 입력 중에는 게임 키를 받지 않습니다
    if (G.overlay) {
      if (chat.isOpen()) { if (['Escape', 'Enter'].includes(e.code)) { e.preventDefault(); chat.close(); closeOverlay(); } }
      else if (e.code === 'Enter') { e.preventDefault(); openChat(); }
      else if (e.code === 'Escape') openMenu($('pause').hidden);
      return;
    }
    if (['Tab', 'Space', 'F5'].includes(e.code) || ((e.ctrlKey || e.metaKey) && ['KeyR', 'KeyS', 'KeyD', 'KeyW'].includes(e.code))) e.preventDefault();
    if (e.code === 'Escape') return openMenu($('pause').hidden);
    if (!$('pause').hidden || e.repeat) return;
    if (e.code === 'Enter') { e.preventDefault(); return openChat(); }
    if ((G.offer || G.perkOffer) && !$('picks').hidden && /^Digit[123]$/.test(e.code)) return (G.perkOffer ? choosePerk : choose)(+e.code.slice(5) - 1); // 보상·강화 고르기
    keys.add(e.code);
    if (e.code === 'KeyX') cycle(G.inv);
    if (/^Digit[456]$/.test(e.code)) return useUtil(+e.code.slice(5) - 4);
    if (e.code === 'KeyV') ping();
    if (e.code === 'KeyF' && G.pick) return requestTake(G.pick);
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
    if (G.overlay) { chat.close(); return closeOverlay(); }
    if (document.pointerLockElement !== canvas) return lockPointer();
    if (e.button === 1) { e.preventDefault(); ping(); }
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
  document.addEventListener('pointerlockchange', () => { if (G && !isTouch && !G.overlay && !document.pointerLockElement) openMenu(true); });

  // 터치: 왼쪽 = 이동 스틱(위로 끝까지 밀면 달리기), 나머지 = 시점
  const touches = new Map(), knob = $('stick').firstElementChild;
  canvas.addEventListener('pointerdown', e => {
    if (!G || !isTouch) return;
    unlockAudio();
    if (G.overlay) { chat.close(); return closeOverlay(); }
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
  press($('pingBtn'), ping);
  $('slots').addEventListener('pointerdown', e => {
    const b = e.target.closest('button');
    if (!b || !G) return;
    e.preventDefault();
    if (b.dataset.slot) swap(+b.dataset.slot);
    else if (b.dataset.item !== undefined) useUtil(+b.dataset.item);
    else useAbility();
  });
  press($('menuBtn'), () => openMenu(true));
  press($('pickBtn'), () => { if (G.pick) requestTake(G.pick); });
  // 창을 여는 버튼은 손을 뗄 때 열어야 같은 터치가 창을 다시 건드리지 않습니다
  $('chatBtn').onclick = () => openChat();
}

export const notice = text => { if (G) feed(String(text).slice(0, 60)); };
// 새로고침·창 닫기 때 방에서 빠집니다
export const leaveRoomNow = () => G?.room?.leave();
// 확인용 창구는 내 컴퓨터(localhost)에서 시험할 때만 열립니다
export const debug = ['localhost', '127.0.0.1'].includes(location.hostname)
  ? { get game() { return G; }, input, swap, useUtil, useAbility, toggleCrouch, receive, openChat, ping, choose, choosePerk, vote, toRoom }
  : null;
