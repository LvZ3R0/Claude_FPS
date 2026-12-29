import { createBackend } from './net.js';

const $ = id => document.getElementById(id);
const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text; // 닉네임은 항상 글자로만 표시 (코드 삽입 방지)
  if (cls) n.className = cls;
  return n;
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ═════════════ 규칙과 수치 (여기를 바꾸면 밸런스가 바뀝니다) ═════════════
const ROUND = 180, BREAK = 10;
const WEAPONS = {
  pistol:  { name: '권총',     level: 1, dmg: 24, gap: .25, mag: 12, reload: 1.2, spread: .012, zoom: 1.3, len: .28 },
  rifle:   { name: '소총',     level: 1, dmg: 21, gap: .11, mag: 30, reload: 2.0, spread: .018, zoom: 1.6, len: .62, auto: true },
  smg:     { name: '기관단총', level: 2, dmg: 15, gap: .07, mag: 35, reload: 1.6, spread: .032, zoom: 1.3, len: .42, auto: true, speed: 1.12 },
  shotgun: { name: '산탄총',   level: 3, dmg: 12, gap: .9,  mag: 6,  reload: 2.4, spread: .07,  zoom: 1.2, len: .55, pellets: 8, range: 22 },
  sniper:  { name: '저격총',   level: 5, dmg: 80, gap: 1.3, mag: 5,  reload: 2.8, spread: .07,  zoom: 4,   len: .85, scope: true },
  lmg:     { name: '중기관총', level: 7, dmg: 20, gap: .09, mag: 80, reload: 4.0, spread: .028, zoom: 1.4, len: .7,  auto: true, speed: .85 },
};
const xpFor = lv => 150 * lv * (lv - 1);
const levelOf = xp => Math.floor((1 + Math.sqrt(1 + 8 * xp / 300)) / 2);

// ═════════════ 지도: [중심x, 중심z, 가로, 높이, 세로, 색] ═════════════
const STONE = [.45, .49, .56], WOOD = [.62, .45, .27], RED = [.66, .30, .26], BLUE = [.25, .42, .66];
const MAP = [
  [0, -21, 43, 4, 1, STONE], [0, 21, 43, 4, 1, STONE], [-21, 0, 1, 4, 41, STONE], [21, 0, 1, 4, 41, STONE],
  [0, 0, 6, 1.1, 6, STONE], [0, 0, 1.4, 3.6, 1.4, RED],
  [-10, -10, 2.4, 1.1, 2.4, WOOD], [10, 10, 2.4, 1.1, 2.4, WOOD], [-10, 10, 2.4, 2.4, 2.4, WOOD], [10, -10, 2.4, 2.4, 2.4, WOOD],
  [-7.8, -10, 1.8, .55, 1.8, WOOD], [7.8, 10, 1.8, .55, 1.8, WOOD],
  [0, -12, 8, 2.6, 1, BLUE], [0, 12, 8, 2.6, 1, BLUE], [-13, 0, 1, 2.6, 8, RED], [13, 0, 1, 2.6, 8, RED],
  [-17, -15, 3, 1.1, 1, WOOD], [17, 15, 3, 1.1, 1, WOOD], [15, -17, 1, 2.6, 3, BLUE], [-15, 17, 1, 2.6, 3, BLUE],
].map(([x, z, w, h, d, color]) => ({ min: [x - w / 2, 0, z - d / 2], max: [x + w / 2, h, z + d / 2], color }));
const SPAWNS = [[-18, -18], [18, 18], [-18, 18], [18, -18], [0, -17], [0, 17], [-17, 0], [17, 0]];

// ═════════════ 그리기 (WebGL, 모든 것을 상자로 표현) ═════════════
const canvas = $('view');
const gl = canvas.getContext('webgl', { antialias: true });
let U, aspect = 1;

function setupGL() {
  const shader = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, `
    attribute vec3 p, n; uniform mat4 vp, m; varying float light, dist; varying vec3 world;
    void main() {
      vec4 w = m * vec4(p, 1.0); world = w.xyz;
      vec3 nn = normalize(mat3(m) * n);
      light = 0.55 + 0.45 * max(dot(nn, normalize(vec3(0.4, 0.9, 0.25))), 0.0) + 0.08 * nn.x;
      gl_Position = vp * w; dist = gl_Position.w;
    }`));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, `
    precision mediump float; uniform vec3 color; uniform float grid, fog;
    varying float light, dist; varying vec3 world;
    void main() {
      vec3 c = color * light;
      if (grid > 0.5) { vec2 g = abs(fract(world.xz / 2.0) - 0.5); if (max(g.x, g.y) > 0.48) c *= 0.8; }
      gl_FragColor = vec4(mix(c, vec3(0.55, 0.68, 0.84), clamp((dist - 18.0) / 60.0, 0.0, 0.7) * fog), 1.0);
    }`));
  gl.linkProgram(prog);
  gl.useProgram(prog);

  const data = [];
  for (let axis = 0; axis < 3; axis++) for (const side of [-1, 1]) {
    const n = [0, 0, 0]; n[axis] = side;
    const a = (axis + 1) % 3, b = (axis + 2) % 3;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      const p = [0, 0, 0]; p[axis] = side * .5; p[a] = u * .5; p[b] = v * .5;
      data.push(...p, ...n);
    }
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  ['p', 'n'].forEach((name, i) => {
    const loc = gl.getAttribLocation(prog, name);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 24, i * 12);
  });
  U = Object.fromEntries(['vp', 'm', 'color', 'grid', 'fog'].map(n => [n, gl.getUniformLocation(prog, n)]));
  gl.enable(gl.DEPTH_TEST);
}

// 4x4 행렬 (열 우선)
function mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
const translate = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const rotY = a => [Math.cos(a), 0, -Math.sin(a), 0, 0, 1, 0, 0, Math.sin(a), 0, Math.cos(a), 0, 0, 0, 0, 1];
const rotX = a => [1, 0, 0, 0, 0, Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1];
const scale = (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
function perspective(fov, asp, near, far) {
  const f = 1 / Math.tan(fov / 2);
  return [f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0];
}
function box(model, size, color) {
  gl.uniformMatrix4fv(U.m, false, mul(model, scale(...size)));
  gl.uniform3fv(U.color, color);
  gl.drawArrays(gl.TRIANGLES, 0, 36);
}

function resize() {
  const d = Math.min(devicePixelRatio || 1, 1.6);
  canvas.width = innerWidth * d;
  canvas.height = innerHeight * d;
  aspect = innerWidth / innerHeight;
  gl.viewport(0, 0, canvas.width, canvas.height);
}

// ═════════════ 충돌과 조준 판정 ═════════════
const RADIUS = .4, HEIGHT = 1.8, EYE = 1.6;
const overlaps = (p, b) =>
  p[0] + RADIUS > b.min[0] && p[0] - RADIUS < b.max[0] &&
  p[1] + HEIGHT > b.min[1] && p[1] < b.max[1] - 1e-4 &&
  p[2] + RADIUS > b.min[2] && p[2] - RADIUS < b.max[2];

function move(ent, dx, dz, dt) {
  const p = ent.pos;
  for (const [axis, delta] of [[0, dx], [2, dz]]) {
    p[axis] += delta;
    for (const b of MAP) if (overlaps(p, b)) {
      // 낮은 턱은 자동으로 올라갑니다
      const top = b.max[1], rise = top - p[1];
      if (ent.ground && rise <= .6 && !MAP.some(o => overlaps([p[0], top, p[2]], o))) p[1] = top;
      else p[axis] = delta > 0 ? b.min[axis] - RADIUS - 1e-4 : b.max[axis] + RADIUS + 1e-4;
    }
  }
  ent.vy -= 20 * dt;
  p[1] += ent.vy * dt;
  ent.ground = false;
  if (p[1] <= 0) { p[1] = 0; ent.vy = 0; ent.ground = true; }
  for (const b of MAP) if (overlaps(p, b)) {
    if (ent.vy <= 0) { p[1] = b.max[1]; ent.ground = true; }
    else p[1] = b.min[1] - HEIGHT;
    ent.vy = 0;
  }
}

// 광선이 상자에 닿는 거리 (안 닿으면 Infinity)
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
  for (const b of MAP) t = Math.min(t, rayBox(o, d, b.min, b.max));
  return Math.min(t, 80);
}
function hitTest(o, d, p, limit) {
  const body = rayBox(o, d, [p[0] - .4, p[1], p[2] - .4], [p[0] + .4, p[1] + 1.4, p[2] + .4]);
  const head = rayBox(o, d, [p[0] - .26, p[1] + 1.4, p[2] - .26], [p[0] + .26, p[1] + 1.9, p[2] + .26]);
  const t = Math.min(body, head);
  return t < limit ? { t, head: head <= body } : null;
}
function canSee(a, b) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(...d) || 1;
  return wallDistance(a, d.map(v => v / len)) >= len - .05;
}
const dirOf = (yaw, pitch) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
const eyeOf = p => [p[0], p[1] + EYE, p[2]];

// ═════════════ 소리 ═════════════
let audio;
function beep(freq, dur, vol = .12, type = 'square') {
  try {
    audio ??= new AudioContext();
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * .25), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g).connect(audio.destination);
    o.start(t);
    o.stop(t + dur);
  } catch { /* 소리를 못 내는 환경 */ }
}

// ═════════════ 상태 ═════════════
let net, me = null;
let game = null; // 경기 중일 때만 존재
const keys = new Set();
const input = { fire: false, ads: false, pulled: false, mx: 0, my: 0 };
const isTouch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1;
document.body.classList.toggle('touch', isTouch);
let primary = 'rifle';
try { primary = localStorage.getItem('fps.primary') || 'rifle'; } catch {}
if (!WEAPONS[primary] || primary === 'pistol') primary = 'rifle';

const show = (id, on) => { $(id).hidden = !on; };

// ═════════════ 로그인 / 로비 ═════════════
function renderLobby() {
  const p = me.profile, lv = levelOf(p.xp);
  $('pName').textContent = p.nick;
  $('pLevel').textContent = `Lv.${lv}`;
  $('pBar').style.width = `${100 * (p.xp - xpFor(lv)) / (xpFor(lv + 1) - xpFor(lv))}%`;
  $('pStats').textContent = `경험치 ${p.xp} / ${xpFor(lv + 1)} · 처치 ${p.kills} · 사망 ${p.deaths} · 경기 ${p.matches} · 우승 ${p.wins}`;
  if (WEAPONS[primary].level > lv) primary = 'rifle';
  $('guns').replaceChildren(...Object.entries(WEAPONS).filter(([k]) => k !== 'pistol').map(([key, w]) => {
    const b = el('button', w.name, key === primary ? 'on' : '');
    b.dataset.gun = key;
    b.disabled = lv < w.level;
    b.append(el('small', b.disabled ? `Lv.${w.level}에 해금` : `피해 ${w.dmg}${w.pellets ? '×' + w.pellets : ''} · ${w.mag}발`));
    b.onclick = () => {
      primary = key;
      try { localStorage.setItem('fps.primary', key); } catch {}
      renderLobby();
    };
    return b;
  }));
}
async function renderRanks() {
  try {
    const list = await net.top();
    const head = el('tr');
    head.append(...['#', '닉네임', '레벨', '처치', '우승'].map(t => el('th', t)));
    $('ranks').replaceChildren(head, ...list.map((p, i) => {
      const tr = el('tr', null, p.nick === me?.profile.nick ? 'me' : '');
      tr.append(...[i + 1, p.nick, levelOf(p.xp), p.kills, p.wins].map(t => el('td', t)));
      return tr;
    }));
  } catch (e) { console.warn(e); }
}
function goLobby() {
  show('auth', false);
  show('lobby', true);
  renderLobby();
  renderRanks();
}

let entering = false;
async function enter(kind, code) {
  if (entering || game) return;
  entering = true;
  $('lobbyMsg').textContent = '접속 중…';
  try {
    let room = null;
    if (kind === 'quick') {
      for (let i = 1; !room; i++) {
        try { room = await net.join('PUB' + i); }
        catch (e) { if (e.type !== 'full' || i >= 5) throw e; }
      }
    } else if (kind === 'create') {
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      room = await net.join(Array.from({ length: 4 }, () => chars[Math.random() * chars.length | 0]).join(''));
    } else if (kind === 'join') {
      if (!/^[A-Z0-9]{4}$/.test(code)) throw new Error('방 코드 4자리를 입력해주세요.');
      room = await net.join(code, true);
    }
    $('lobbyMsg').textContent = '';
    startGame(room);
  } catch (e) {
    $('lobbyMsg').textContent = e.message;
  } finally { entering = false; }
}

// ═════════════ 경기 ═════════════
const now = () => game.room ? net.now() : Date.now();
const freshGun = key => ({ key, ammo: WEAPONS[key].mag });

function startGame(room) {
  game = {
    room, start: room ? room.createdAt : Date.now(), joined: 0,
    round: -1, over: false, k: 0, d: 0,
    me: { pos: [0, 0, 0], vy: 0, ground: true, yaw: 0, pitch: 0, hp: 100, alive: true, respawn: 0, hurtAt: 0, safeUntil: 0 },
    guns: [freshGun(primary), freshGun('pistol')], slot: 0, cooldown: 0, reloading: 0, kick: 0,
    others: new Map(), bots: [], tracers: [], hitFlash: 0, sendTimer: null,
  };
  game.joined = now();
  if (!room) for (let i = 0; i < 4; i++) {
    const bot = { id: 'bot' + i, n: `봇 ${i + 1}`, pos: [0, 0, 0], vy: 0, ground: true, yaw: 0, k: 0, d: 0, goal: [0, 0], think: 0, shootAt: 0 };
    respawnBot(bot);
    game.bots.push(bot);
  }
  if (room) {
    room.onEvent(onEvent);
    room.onStatus(feed);
    room.onLost(message => { leaveGame(); $('lobbyMsg').textContent = message; });
    game.sendTimer = setInterval(sendState, 80); // 1초에 약 12번 내 위치 전송
  }
  spawn();
  show('lobby', false); show('hud', true); show('quitTop', true); show('touch', isTouch);
  $('feed').replaceChildren(); $('tags').replaceChildren();
  $('roomInfo').textContent = room ? (room.code.startsWith('PUB') ? '공개 방' : `방 코드 ${room.code}`) : '봇 연습';
  if (!isTouch) lockPointer();
}

function leaveGame() {
  if (!game) return;
  clearInterval(game.sendTimer);
  game.room?.leave();
  game = null;
  input.fire = input.ads = false;
  keys.clear();
  document.exitPointerLock?.();
  for (const id of ['hud', 'quitTop', 'touch', 'pause', 'board', 'stick']) show(id, false);
  goLobby();
}

function sendState() {
  if (!game?.room) return;
  const m = game.me, r = v => Math.round(v * 100) / 100;
  game.room.send({
    n: me.profile.nick, x: r(m.pos[0]), y: r(m.pos[1]), z: r(m.pos[2]), ry: r(m.yaw),
    al: m.alive, w: game.guns[game.slot].key, k: game.k, d: game.d, r: game.round, t: Math.floor(net.now()),
  });
}

const enemies = () => game.room ? [...game.others.values()] : game.bots;

function safeSpot() {
  // 다른 사람에게서 가장 먼 출발점 (약간의 무작위)
  let best = SPAWNS[0], score = -1;
  for (const [x, z] of SPAWNS) {
    const s = Math.min(50, ...enemies().filter(e => e.alive !== false).map(e => Math.hypot(e.pos[0] - x, e.pos[2] - z))) + Math.random() * 8;
    if (s > score) { score = s; best = [x, z]; }
  }
  return best;
}
function spawn() {
  const m = game.me, [x, z] = safeSpot();
  Object.assign(m, { pos: [x, 0, z], vy: 0, yaw: Math.atan2(x, z), pitch: 0, hp: 100, alive: true, safeUntil: performance.now() + 1500 });
  game.guns = [freshGun(primary), freshGun('pistol')];
  game.slot = 0;
  game.reloading = 0;
}
function respawnBot(b) {
  const [x, z] = game.bots.length ? safeSpot() : SPAWNS[1 + Math.floor(Math.random() * 7)];
  Object.assign(b, { pos: [x, 0, z], vy: 0, hp: 100, alive: true, respawn: 0 });
}

function feed(text) {
  const line = el('div', text);
  $('feed').append(line);
  setTimeout(() => line.remove(), 4000);
}

function hurtMe(dmg, fromId, fromName, head) {
  const m = game.me;
  if (!m.alive || game.over || performance.now() < m.safeUntil) return;
  m.hp -= dmg;
  m.hurtAt = performance.now();
  beep(110, .15, .15, 'sawtooth');
  if (m.hp > 0) return;
  m.hp = 0;
  m.alive = false;
  m.respawn = 3;
  game.d++;
  input.ads = false;
  net.addStats({ deaths: 1 });
  feed(`${fromName} → ${me.profile.nick}${head ? ' (헤드샷)' : ''}`);
  if (game.room) {
    game.room.emit({ type: 'kill', from: me.uid, to: fromId, kn: fromName, vn: me.profile.nick, head, t: Math.floor(now()) });
  } else {
    const b = game.bots.find(x => x.id === fromId);
    if (b) b.k++;
  }
}

function gotKill(name, head) {
  game.k++;
  net.addStats({ kills: 1, xp: game.room ? 100 : 20 }); // 봇은 경험치가 적습니다
  beep(880, .2, .12, 'triangle');
  feed(`${me.profile.nick} → ${name}${head ? ' (헤드샷)' : ''}`);
}

function onEvent(e) {
  if (!game) return;
  if (e.type === 'shot') {
    addTracer(e.o, e.e);
    const dist = Math.hypot(e.o[0] - game.me.pos[0], e.o[2] - game.me.pos[2]);
    beep(200, .08, .08 * Math.max(0, 1 - dist / 45));
    const hit = e.hits?.[me.uid];
    if (hit) hurtMe(clamp(hit.dmg, 0, 200), e.from, e.n, hit.head);
  } else if (e.type === 'kill') {
    if (e.to === me.uid) gotKill(e.vn, e.head);
    else feed(`${e.kn} → ${e.vn}`);
  }
}

const addTracer = (a, b) => game.tracers.push({ a, b, life: .07 });

function shoot() {
  const g = game.guns[game.slot], w = WEAPONS[g.key], m = game.me;
  if (g.ammo <= 0) return reload();
  g.ammo--;
  game.cooldown = w.gap;
  game.kick = 1;
  m.safeUntil = 0; // 쏘면 무적 해제
  beep(g.key === 'shotgun' || g.key === 'sniper' ? 130 : 240, g.key === 'sniper' ? .25 : .09, .12);

  const origin = eyeOf(m.pos), hits = {};
  let spread = w.spread * (input.ads ? (w.scope ? 0 : .5) : 1);
  if (!m.ground) spread += .03;
  let end;
  for (let i = 0; i < (w.pellets || 1); i++) {
    const d = dirOf(m.yaw + (Math.random() - .5) * 2 * spread, m.pitch + (Math.random() - .5) * 2 * spread);
    let best = null, dist = Math.min(wallDistance(origin, d), w.range || 80);
    for (const t of enemies()) {
      if (t.alive === false) continue;
      const h = hitTest(origin, d, t.pos, dist);
      if (h) { best = { t, head: h.head }; dist = h.t; }
    }
    end = origin.map((v, a) => v + d[a] * dist);
    if (best) {
      const h = hits[best.t.id] ??= { dmg: 0, head: false, target: best.t };
      h.dmg += Math.round(w.dmg * (best.head ? 2 : 1));
      h.head ||= best.head;
    }
    if (i < 3) addTracer([origin[0], origin[1] - .15, origin[2]], end);
  }
  if (Object.keys(hits).length) {
    game.hitFlash = .12;
    beep(1400, .04, .07, 'sine');
  }
  if (game.room) {
    const out = {};
    for (const id in hits) out[id] = { dmg: hits[id].dmg, head: hits[id].head };
    game.room.emit({ type: 'shot', from: me.uid, n: me.profile.nick, o: [origin[0], origin[1] - .15, origin[2]], e: end, hits: out, t: Math.floor(now()) });
  } else {
    for (const { target, dmg, head } of Object.values(hits)) {
      target.hp -= dmg;
      if (target.hp <= 0 && target.alive) {
        target.alive = false;
        target.respawn = 3;
        target.d++;
        gotKill(target.n, head);
      }
    }
  }
}

function reload() {
  const g = game.guns[game.slot];
  if (!game.reloading && game.me.alive && g.ammo < WEAPONS[g.key].mag) game.reloading = WEAPONS[g.key].reload;
}
function swap(slot) {
  if (slot === game.slot) return;
  game.slot = slot;
  game.reloading = 0;
  game.cooldown = .35;
  input.ads = false;
}

function updateBots(dt) {
  const m = game.me, t = performance.now();
  for (const b of game.bots) {
    if (!b.alive) { if ((b.respawn -= dt) <= 0) respawnBot(b); continue; }
    const see = m.alive && canSee(eyeOf(b.pos), eyeOf(m.pos));
    if ((b.think -= dt) <= 0 || Math.hypot(b.goal[0] - b.pos[0], b.goal[1] - b.pos[2]) < 1) {
      b.think = 2 + Math.random() * 3;
      b.goal = [Math.random() * 36 - 18, Math.random() * 36 - 18];
    }
    const gx = b.goal[0] - b.pos[0], gz = b.goal[1] - b.pos[2], len = Math.hypot(gx, gz) || 1;
    const bx = b.pos[0], bz = b.pos[2];
    move(b, gx / len * 3 * dt, gz / len * 3 * dt, dt);
    if (b.ground && Math.hypot(b.pos[0] - bx, b.pos[2] - bz) < dt) { b.vy = 6.5; b.think = Math.min(b.think, .8); }
    b.yaw = see ? Math.atan2(b.pos[0] - m.pos[0], b.pos[2] - m.pos[2]) : Math.atan2(-gx, -gz);
    if (!see) b.shootAt = t + 700; // 발견 후 잠깐 뜸을 들입니다
    else if (t > b.shootAt && !game.over) {
      b.shootAt = t + 500 + Math.random() * 500;
      const dist = Math.hypot(m.pos[0] - b.pos[0], m.pos[2] - b.pos[2]);
      const hit = Math.random() < clamp(.75 - dist / 50, .1, .65);
      addTracer([b.pos[0], b.pos[1] + 1.3, b.pos[2]], [m.pos[0] + (hit ? 0 : 1.2), m.pos[1] + 1.2, m.pos[2]]);
      beep(200, .08, .06);
      if (hit) hurtMe(9, b.id, b.n, false);
    }
  }
}

function syncOthers(dt) {
  const list = game.room.players();
  for (const [id, s] of list) {
    let o = game.others.get(id);
    if (!o) game.others.set(id, o = { id, pos: [s.x, s.y, s.z], yaw: s.ry });
    const k = Math.min(1, dt * 12); // 부드럽게 따라가기
    [s.x, s.y, s.z].forEach((v, i) => { o.pos[i] += (v - o.pos[i]) * (Math.abs(v - o.pos[i]) > 6 ? 1 : k); });
    o.yaw += Math.atan2(Math.sin(s.ry - o.yaw), Math.cos(s.ry - o.yaw)) * k;
    Object.assign(o, { n: s.n, alive: s.al, w: s.w, k: s.r === game.round ? s.k : 0, d: s.r === game.round ? s.d : 0 });
  }
  for (const id of game.others.keys()) if (!list.has(id)) game.others.delete(id);
}

const standings = () => [
  { n: me.profile.nick, k: game.k, d: game.d, mine: true },
  ...enemies().map(e => ({ n: e.n, k: e.k || 0, d: e.d || 0 })),
].sort((a, b) => b.k - a.k || a.d - b.d);

function renderBoard(title) {
  const table = el('table'), head = el('tr');
  head.append(...['닉네임', '처치', '사망'].map(t => el('th', t)));
  table.append(head, ...standings().map(s => {
    const tr = el('tr', null, s.mine ? 'me' : '');
    tr.append(el('td', s.n), el('td', s.k), el('td', s.d));
    return tr;
  }));
  $('board').replaceChildren(el('h2', title), table);
}

// 경기 시간은 방이 만들어진 시각으로부터 계산하므로 모두가 같은 시계를 봅니다
function updateRound() {
  if (game.room) game.start = game.room.createdAt;
  const elapsed = Math.max(0, (now() - game.start) / 1000);
  const round = Math.floor(elapsed / (ROUND + BREAK)), t = elapsed % (ROUND + BREAK);
  if (round !== game.round) {
    game.round = round;
    game.over = false;
    game.k = game.d = 0;
    for (const b of game.bots) b.k = b.d = 0;
    spawn();
  }
  if (t >= ROUND && !game.over) {
    game.over = true;
    input.ads = false;
    const table = standings();
    const playedFrom = Math.max(game.joined, game.start + round * (ROUND + BREAK) * 1000);
    const played = (now() - playedFrom) / 1000;
    if (played >= 60 && (game.k || game.d)) {
      const won = enemies().length > 0 && game.k > 0 && table[0].k === game.k;
      net.addStats({ matches: 1, wins: won ? 1 : 0, xp: game.room ? 50 + (won ? 200 : 0) : 20 });
    }
  }
  const left = Math.max(0, Math.ceil((t < ROUND ? ROUND : ROUND + BREAK) - t));
  $('clock').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
}

function update(dt) {
  const m = game.me;
  if (game.room) syncOthers(dt);
  updateRound();
  game.cooldown -= dt;
  game.kick = Math.max(0, game.kick - dt * 8);
  game.hitFlash -= dt;
  game.tracers = game.tracers.filter(t => (t.life -= dt) > 0);

  if (!m.alive) {
    if ((m.respawn -= dt) <= 0) spawn();
  } else {
    if (m.hp < 100 && performance.now() - m.hurtAt > 4000) m.hp = Math.min(100, m.hp + 20 * dt);
    let f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0) - input.my;
    let s = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) + input.mx;
    const len = Math.max(1, Math.hypot(f, s));
    f /= len; s /= len;
    const speed = 6 * (WEAPONS[game.guns[game.slot].key].speed || 1) * (input.ads ? .55 : 1);
    const sin = Math.sin(m.yaw), cos = Math.cos(m.yaw);
    move(m, (-sin * f + cos * s) * speed * dt, (-cos * f - sin * s) * speed * dt, dt);
    if (keys.has('Space') && m.ground) m.vy = 7.2;

    const g = game.guns[game.slot], w = WEAPONS[g.key];
    if (game.reloading && (game.reloading -= dt) <= 0) { game.reloading = 0; g.ammo = w.mag; }
    if (input.fire && !game.over && !game.reloading && game.cooldown <= 0 && (w.auto || !input.pulled)) {
      input.pulled = true;
      shoot();
    }
  }
  if (game.bots.length && !game.over) updateBots(dt);
}

const colorOf = id => {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360;
  const f = n => { const k = (n + h / 30) % 12; return .55 - .3 * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return [f(0), f(8), f(4)];
};

function drawPlayer(p) {
  const base = mul(translate(...p.pos), rotY(p.yaw)), color = colorOf(p.id);
  const part = (x, y, z, size, c) => box(mul(base, translate(x, y, z)), size, c);
  part(-.18, .35, 0, [.26, .7, .3], [.2, .23, .3]);
  part(.18, .35, 0, [.26, .7, .3], [.2, .23, .3]);
  part(0, 1.05, 0, [.72, .7, .42], color);
  part(0, 1.65, 0, [.48, .48, .48], [.93, .76, .62]);
  part(0, 1.7, -.25, [.34, .1, .04], [.08, .1, .14]); // 눈(바라보는 방향)
  part(.3, 1.15, -.42, [.1, .12, WEAPONS[p.w]?.len || .6], [.1, .1, .12]);
}

function render() {
  const m = game.me, w = WEAPONS[game.guns[game.slot].key];
  const ads = input.ads && m.alive;
  const tanHalf = Math.tan(40 * Math.PI / 180) * (aspect < 1 ? 1.25 : 1) / (ads ? w.zoom : 1);
  const eye = [m.pos[0], m.pos[1] + (m.alive ? EYE : .4), m.pos[2]];
  const view = mul(mul(rotX(-m.pitch), rotY(-m.yaw)), translate(-eye[0], -eye[1], -eye[2]));
  const vp = mul(perspective(2 * Math.atan(tanHalf), aspect, .08, 120), view);

  gl.clearColor(.55, .68, .84, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.uniformMatrix4fv(U.vp, false, vp);
  gl.uniform1f(U.fog, 1);
  gl.uniform1f(U.grid, 1);
  box(translate(0, -.5, 0), [42, 1, 42], [.36, .48, .36]);
  gl.uniform1f(U.grid, 0);
  for (const b of MAP) {
    const size = b.max.map((v, i) => v - b.min[i]);
    box(translate(...b.min.map((v, i) => v + size[i] / 2)), size, b.color);
  }
  for (const p of enemies()) if (p.alive !== false) drawPlayer(p);
  for (const t of game.tracers) {
    const d = t.b.map((v, i) => v - t.a[i]), len = Math.hypot(...d) || 1;
    const mid = t.a.map((v, i) => v + d[i] / 2);
    const model = mul(mul(translate(...mid), rotY(Math.atan2(-d[0], -d[2]))), rotX(Math.asin(d[1] / len)));
    box(model, [.025, .025, len], [1.6, 1.4, .5]);
  }

  // 손에 든 총
  const scoped = ads && w.scope;
  if (m.alive && !scoped) {
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(U.fog, 0);
    gl.uniformMatrix4fv(U.vp, false, perspective(1.2, aspect, .05, 10));
    const x = ads ? 0 : Math.min(.3, .26 * aspect);
    const y = (ads ? -.17 : -.27) - (game.reloading ? .18 : 0);
    const z = -.55 + game.kick * .06;
    const base = mul(translate(x, y, z), rotX(game.reloading ? -.5 : game.kick * .08));
    const part = (px, py, pz, size, c) => box(mul(base, translate(px, py, pz)), size, c);
    part(0, 0, -w.len / 2 + .15, [.08, .1, w.len], [.2, .22, .26]);
    part(0, -.1, .05, [.06, .14, .09], [.42, .3, .2]);
    part(0, .065, .1, [.03, .04, .04], [.9, .5, .2]);
    if (w.mag > 6 && w.len > .3) part(0, -.12, -.14, [.05, .16, .08], [.12, .13, .16]);
    if (w.scope) part(0, .09, -.1, [.06, .06, .3], [.08, .08, .1]);
  }

  // 화면 글자
  show('scope', scoped);
  show('cross', m.alive && !game.over);
  $('cross').classList.toggle('hit', game.hitFlash > 0);
  const g = game.guns[game.slot];
  setText('hp', `♥ ${Math.ceil(m.hp)}`, `Lv.${levelOf(me.profile.xp)} · ${game.k}처치 ${game.d}사망`);
  setText('ammo', game.reloading ? '장전 중' : `${g.ammo} / ${w.mag}`, w.name);
  $('hurt').style.opacity = m.alive ? clamp((100 - m.hp) / 120 + Math.max(0, .5 - (performance.now() - m.hurtAt) / 600), 0, .9) : .7;
  $('center').textContent = game.over ? '' : !m.alive ? `${Math.ceil(m.respawn)}초 후 부활` : g.ammo === 0 && !game.reloading ? '재장전하세요' : '';

  const showBoard = game.over || keys.has('Tab');
  show('board', showBoard);
  if (showBoard) renderBoard(game.over ? '경기 종료 · 곧 다음 경기' : '점수판');

  // 이름표 (벽 뒤에 있으면 숨김)
  const tags = [];
  for (const p of enemies()) {
    const head = [p.pos[0], p.pos[1] + 2.1, p.pos[2]];
    if (p.alive === false || !canSee(eye, [head[0], head[1] - .5, head[2]])) continue;
    const c = [0, 1, 3].map(r => vp[r] * head[0] + vp[4 + r] * head[1] + vp[8 + r] * head[2] + vp[12 + r]);
    if (c[2] <= 0) continue;
    const tag = el('div', p.n, 'tag');
    tag.style.left = `${(c[0] / c[2] + 1) * 50}%`;
    tag.style.top = `${(1 - c[1] / c[2]) * 50}%`;
    tags.push(tag);
  }
  $('tags').replaceChildren(...tags);
}

function setText(id, big, small) {
  const node = $(id), key = big + '|' + small;
  if (node.dataset.key === key) return;
  node.dataset.key = key;
  node.replaceChildren(document.createTextNode(big), el('small', small));
}

let last = performance.now();
function loop(t) {
  const dt = Math.min(.05, (t - last) / 1000);
  last = t;
  if (game) { update(dt); render(); }
  requestAnimationFrame(loop);
}

// ═════════════ 조작 ═════════════
function lockPointer() {
  try { canvas.requestPointerLock()?.catch?.(() => {}); } catch {}
}
function openMenu(open) {
  if (!game) return;
  show('pause', open);
  if (open) { input.fire = input.ads = false; keys.clear(); document.exitPointerLock?.(); }
  else if (!isTouch) lockPointer();
}
function look(dx, dy, sens) {
  if (!game || !game.me.alive) return;
  const k = sens / (input.ads ? WEAPONS[game.guns[game.slot].key].zoom : 1);
  game.me.yaw -= dx * k;
  game.me.pitch = clamp(game.me.pitch - dy * k, -1.5, 1.5);
}

addEventListener('keydown', e => {
  if (!game) return;
  if (['Tab', 'Space'].includes(e.code)) e.preventDefault();
  if (e.code === 'Escape') return openMenu($('pause').hidden);
  if (!$('pause').hidden) return;
  keys.add(e.code);
  if (e.code === 'KeyR') reload();
  if (e.code === 'Digit1') swap(0);
  if (e.code === 'Digit2') swap(1);
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); input.fire = false; });
canvas.addEventListener('mousedown', e => {
  if (!game || isTouch || !$('pause').hidden) return;
  if (document.pointerLockElement !== canvas) lockPointer();
  if (e.button === 0) { input.fire = true; input.pulled = false; }
  if (e.button === 2) input.ads = true;
});
addEventListener('mouseup', e => {
  if (e.button === 0) input.fire = false;
  if (e.button === 2 && !isTouch) input.ads = false;
});
addEventListener('contextmenu', e => { if (game) e.preventDefault(); });
addEventListener('mousemove', e => { if (document.pointerLockElement === canvas) look(e.movementX, e.movementY, .0023); });
document.addEventListener('pointerlockchange', () => {
  if (game && !isTouch && !document.pointerLockElement) openMenu(true);
});

// 터치: 왼쪽 = 이동 조이스틱, 오른쪽 = 시점
const touches = new Map();
canvas.addEventListener('pointerdown', e => {
  if (!game || !isTouch) return;
  const movePad = e.clientX < innerWidth / 2 && ![...touches.values()].some(t => t.movePad);
  touches.set(e.pointerId, { movePad, x: e.clientX, y: e.clientY });
  canvas.setPointerCapture(e.pointerId);
  if (movePad) {
    show('stick', true);
    Object.assign($('stick').style, { left: e.clientX + 'px', top: e.clientY + 'px' });
  }
});
canvas.addEventListener('pointermove', e => {
  const t = touches.get(e.pointerId);
  if (!t) return;
  if (t.movePad) {
    input.mx = clamp((e.clientX - t.x) / 45, -1, 1);
    input.my = clamp((e.clientY - t.y) / 45, -1, 1);
    $('stick').firstElementChild.style.transform = `translate(${input.mx * 35}px, ${input.my * 35}px)`;
  } else {
    look(e.clientX - t.x, e.clientY - t.y, .006);
    t.x = e.clientX; t.y = e.clientY;
  }
});
for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, e => {
  const t = touches.get(e.pointerId);
  touches.delete(e.pointerId);
  if (t?.movePad) {
    input.mx = input.my = 0;
    show('stick', false);
    $('stick').firstElementChild.style.transform = '';
  }
});
function touchButton(id, down, up = () => {}, drag = false) {
  const b = $(id);
  let at = null;
  b.addEventListener('pointerdown', e => {
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    at = [e.clientX, e.clientY];
    if (game) down();
  });
  if (drag) b.addEventListener('pointermove', e => { // 발사 버튼을 누른 채 끌면 조준
    if (!at) return;
    look(e.clientX - at[0], e.clientY - at[1], .006);
    at = [e.clientX, e.clientY];
  });
  for (const type of ['pointerup', 'pointercancel']) b.addEventListener(type, () => { at = null; if (game) up(); });
}
touchButton('tFire', () => { input.fire = true; input.pulled = false; }, () => { input.fire = false; }, true);
touchButton('tJump', () => keys.add('Space'), () => keys.delete('Space'));
touchButton('tAds', () => { input.ads = !input.ads; });
touchButton('tReload', () => reload());
touchButton('tSwap', () => swap(1 - game.slot));

$('quitTop').onclick = () => openMenu(true);
$('resume').onclick = () => openMenu(false);
$('leave').onclick = leaveGame;
$('quick').onclick = () => enter('quick');
$('create').onclick = () => enter('create');
$('practice').onclick = () => enter('practice');
$('join').onclick = () => enter('join', $('code').value.trim().toUpperCase());
addEventListener('pagehide', () => game?.room?.leave());
addEventListener('pageshow', e => { if (e.persisted && game?.room) leaveGame(); });

// ═════════════ 시작 ═════════════
async function authAction(kind) {
  const id = $('uid').value.trim().toLowerCase(), pw = $('pw').value, nick = $('nick').value.trim();
  $('authMsg').textContent = '확인 중…';
  try {
    await (kind === 'register' ? net.register(id, pw, nick) : net.login(id, pw));
    $('pw').value = '';
  } catch (e) { $('authMsg').textContent = e.message; }
}
$('authForm').onsubmit = e => { e.preventDefault(); authAction('login'); };
$('register').onclick = () => authAction('register');
$('logout').onclick = () => net.logout();
$('backup').onclick = async () => {
  const code = net.backupCode();
  try {
    await navigator.clipboard.writeText(code);
    $('lobbyMsg').textContent = '백업 코드를 복사했습니다. 메모장에 붙여넣어 보관하세요. 남에게 보내지 마세요.';
  } catch { prompt('이 코드를 복사해서 보관하세요', code); }
};
$('restore').onclick = () => {
  const code = prompt('백업 코드를 붙여넣으세요');
  if (!code) return;
  try {
    $('uid').value = net.restore(code);
    $('authMsg').textContent = '계정을 가져왔습니다. 비밀번호를 넣고 로그인하세요.';
  } catch (e) { $('authMsg').textContent = e.message; }
};

async function main() {
  if (!gl) throw new Error('이 브라우저는 3D(WebGL)를 지원하지 않습니다.');
  setupGL();
  resize();
  addEventListener('resize', resize);
  requestAnimationFrame(loop);
  net = createBackend();
  net.onUser((user, statsOnly) => {
    me = user;
    if (statsOnly) return;
    if (user) { $('authMsg').textContent = ''; goLobby(); }
    else {
      if (game) leaveGame();
      show('lobby', false);
      show('auth', true);
      $('authMsg').textContent = '';
    }
  });
}
main().catch(e => {
  show('auth', true);
  $('authMsg').textContent = '시작하지 못했습니다: ' + e.message;
});

// 내 컴퓨터에서 시험할 때만 쓰는 확인용 창구
if (['localhost', '127.0.0.1'].includes(location.hostname)) {
  window.__test = { get game() { return game; }, get me() { return me; }, look, ROUND, BREAK };
}
