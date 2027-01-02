// 시작점: 로그인, 로비, 상점, 클래스, 설정, 그리고 화면 보호(확대·새로고침 방지)
import { ITEMS, CLASSES, SLOTS, CAMOS, MASTERY, levelOf, xpFor } from './data.js?v=12';
import { CHALLENGES, TIER_COINS, titleName, earnedTitles, tierOf, valueOf, masterable, masteryTier, camosFor } from './feats.js?v=12';
import { createRenderer } from './render.js?v=12';
import { createBackend } from './net.js?v=12';
import { createSocial, newIdentity } from './social.js?v=12';
import { createFriends } from './friends.js?v=12';
import { createLobby } from './lobby.js?v=12';
import { ICONS } from './icons.js?v=12';
import { initMatch, startMatch, leaveMatch, leaveRoomNow, notice, updateMatch, drawMatch, openMenu, running, unlockAudio, isTouch, debug } from './match.js?v=12';
import { MISSIONS, today, daily, dailyKeys } from './missions.js?v=12';
import { applyLayout, openEditor } from './layout.js?v=12';

const $ = id => document.getElementById(id);
const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text;
  if (cls) n.className = cls;
  return n;
};
const show = (id, on) => { $(id).hidden = !on; };
const img = (src, alt) => Object.assign(el('img'), { src, alt, draggable: false });
const store = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} },
};

document.body.classList.toggle('touch', isTouch);
for (const node of document.querySelectorAll('[data-icon]')) node.innerHTML = ICONS[node.dataset.icon];

const settings = { sens: 1, volume: .7, assist: true, autofire: false, autorun: false, fov: 1, adsSens: 1, cross: '#ffffff', ...store.get('fps.settings', {}) };
const net = createBackend();
let R, images, me = null, shopSlot = 'primary', entering = false;
const MODES = { dm: '데스매치', round: '5점 내기', team: '팀전', wave: '생존' };
const MODE_NOTES = { dm: '', round: '', team: '', wave: '친구와 한편이 되어 밀려오는 AI를 버팁니다. 혼자서도 할 수 있습니다.' };
// 고른 무늬를 입힌 무기 그림
const picture = id => {
  const camo = me?.profile.camo[id];
  return camo ? R.thumbnail(id, camo) : images[id];
};
let mode = Object.hasOwn(MODES, store.get('fps.mode', 'dm')) ? store.get('fps.mode', 'dm') : 'dm';
let friends, lobby;
const social = createSocial((from, m) => friends.onMessage(from, m));

// ═════════════ 로비 ═════════════
function renderLobby() {
  if (!me) return;
  const p = me.profile, lv = levelOf(p.xp);
  $('pName').textContent = p.nick;
  if (titleName(p.title)) $('pName').prepend(el('small', titleName(p.title), 'title'));
  $('pLevel').textContent = `Lv.${lv}`;
  $('pCoins').textContent = p.coins.toLocaleString();
  $('pBar').style.width = `${100 * (p.xp - xpFor(lv)) / (xpFor(lv + 1) - xpFor(lv))}%`;
  $('pStats').textContent = `내 전적: 경험치 ${p.xp} / ${xpFor(lv + 1)}, 처치 ${p.kills}, 사망 ${p.deaths}, 경기 ${p.matches}, 우승 ${p.wins}`;

  $('loadout').replaceChildren(...['primary', 'secondary', 'melee', 'util'].map(slot => {
    const id = p.load[slot], b = el('button');
    b.append(img(picture(id), ''), ITEMS[id].name);
    b.onclick = () => { shopSlot = slot; openTab('shop'); renderShop(); };
    return b;
  }));
  renderMissions();
  renderShop();
  renderClasses();
  renderFeats();
  friends.badge();
  $('myCode').textContent = social.code || p.identity?.code || '만드는 중';
}

function renderMissions() {
  const day = today(), d = daily(me.profile, day);
  const rows = dailyKeys(day).map(k => {
    const m = MISSIONS[k], done = d.done.includes(k), have = done ? m.goal : d.prog[k] || 0;
    const row = el('div', null, done ? 'mission done' : 'mission'), bar = el('div', null, 'bar'), fill = el('i');
    fill.style.width = `${100 * have / m.goal}%`;
    bar.append(fill);
    row.append(el('span', `${m.name} ${have}/${m.goal}`), el('b', done ? '완료' : `+${m.coins} 코인`), bar);
    return row;
  });
  $('missions').replaceChildren(el('h2', '오늘의 미션'), ...rows, el('p', 'AI를 상대로 한 것은 난이도에 따라 50·75·100%로 셉니다.', 'note'));
}

function renderModes() {
  $('modes').replaceChildren(...Object.entries(MODES).map(([id, name]) => {
    const b = el('button', name, id === mode ? 'on' : '');
    b.onclick = () => { mode = id; store.set('fps.mode', id); renderModes(); };
    return b;
  }));
  $('modeNote').textContent = MODE_NOTES[mode];
  $('modeNote').hidden = !MODE_NOTES[mode];
  $('practice').textContent = mode === 'wave' ? '혼자 하기' : '봇 연습';
}

// ═════════════ 방 찾기 ═════════════
let searching = false;
async function renderRooms() {
  if (searching) return;
  searching = true;
  $('refreshRooms').disabled = true;
  $('roomMsg').textContent = '찾는 중…';
  $('roomList').replaceChildren();
  try {
    const rooms = await net.browse();
    $('roomList').replaceChildren(...rooms.map(r => {
      const full = r.n >= r.max, row = el('div', null, 'entry');
      const text = el('div');
      text.append(el('b', `${r.host || '누군가'}의 방`), el('small', `${MODES[r.mode]}  ${r.n}/${r.max}명  ${r.playing ? '게임 중' : '대기 중'}  지연 ${r.ping}ms`));
      const b = el('button', full ? '가득 참' : '입장');
      b.disabled = full;
      b.onclick = () => enter('join', r.code);
      row.append(text, b);
      return row;
    }));
    $('roomMsg').textContent = rooms.length ? '' : '열린 공개 방이 없습니다. ‘공개 방 만들기’로 열어 보세요.';
  } catch (e) { $('roomMsg').textContent = e.message; }
  searching = false;
  $('refreshRooms').disabled = false;
}

// ═════════════ 친구와 알림 ═════════════
let asking = null;
// 화면 위에 수락/거절 창을 띄웁니다
function ask(text) {
  if (asking) return Promise.resolve(false);
  return new Promise(resolve => {
    const finish = ok => { clearTimeout(timer); asking = null; show('toast', false); resolve(ok); };
    const timer = setTimeout(() => finish(false), 28000);
    asking = finish;
    $('toastText').textContent = isTouch ? text : `${text}  (Y 수락, N 거절)`;
    show('toast', true);
    navigator.vibrate?.(80);
  });
}
// 지금 보고 있는 화면에 짧게 알립니다
function tell(text) {
  if (running()) notice(text);
  else if (lobby.isOpen) lobby.note(text);
  else $('lobbyMsg').textContent = text;
}
async function challenge(buddy, status) {
  status.textContent = '확인 중…';
  if (!await social.send(buddy.code, { kind: 'ping', nick: me.profile.nick })) { status.textContent = '접속해 있지 않습니다'; return; }
  const room = await enter('duel');
  if (!room) return;
  tell(`${buddy.nick}님에게 1:1을 신청했습니다`);
  const reply = await social.send(buddy.code, { kind: 'challenge', nick: me.profile.nick, room: room.code }, 30000);
  tell(reply?.ok ? `${buddy.nick}님이 수락했습니다` : `${buddy.nick}님이 받지 않았습니다`);
}
// 초대를 받아들이면 하던 것을 끝내고 그 방으로 갑니다
function joinInvited(code) {
  friends.closeChat();
  if (running()) leaveMatch();
  else if (lobby.isOpen) { lobby.room?.leave(); lobby.close(); onExit(''); }
  enter('join', code);
}

async function startSocial() {
  if (!me) return;
  try {
    if (!me.profile.identity) {
      const identity = await newIdentity();
      if (!me.profile.identity) net.update(p => { p.identity = identity; });
    }
    await social.start(me.profile.identity);
    $('myCode').textContent = social.code;
    friends.sync();
  } catch { $('myCode').textContent = me?.profile.identity?.code ?? '연결 실패'; }
}

function renderShop() {
  if (!me) return;
  const p = me.profile, lv = levelOf(p.xp);
  $('shopTabs').replaceChildren(...Object.entries({ ...SLOTS, camo: '무늬' }).map(([slot, name]) => {
    const b = el('button', name, slot === shopSlot ? 'on' : '');
    b.onclick = () => { shopSlot = slot; $('shopMsg').textContent = ''; renderShop(); };
    return b;
  }));
  if (shopSlot === 'camo') return renderCamos();
  $('shopList').replaceChildren(...Object.entries(ITEMS).filter(([, w]) => w.slot === shopSlot).map(([id, w]) => {
    const owned = p.owned.includes(id), equipped = p.load[w.slot] === id;
    const card = el('div', null, equipped ? 'card on' : 'card');
    const title = el('h3', w.name);
    title.append(el('span', w.mag ? `${w.mag}발` : w.count ? `${w.count}개` : ''));
    card.append(img(picture(id), w.name), title, el('p', w.desc));
    const stats = w.slot === 'util' ? []
      : w.melee ? [['피해', w.dmg / 110], ['속도', .4 / w.gap], ['거리', w.range / 4.3]]
        : [['피해', w.dmg * (w.pellets || 1) / 96], ['연사', .07 / (w.gap / (w.burst || 1))], ['거리', w.range ? w.range / 55 : w.scope ? 1 : .012 / w.spread * .65]];
    for (const [name, v] of stats) {
      const row = el('div', null, 'stat'), bar = el('div', null, 'bar'), fill = el('i');
      fill.style.width = `${Math.round(Math.min(1, v) * 100)}%`;
      bar.append(fill);
      row.append(el('span', name), bar);
      card.append(row);
    }
    const button = el('button');
    if (equipped) { button.textContent = '장착 중'; button.disabled = true; }
    else if (owned) {
      button.textContent = '장착하기';
      button.onclick = () => net.update(x => { x.load[w.slot] = id; });
    } else if (w.special) { // 살 수 없고 조건을 채워야 합니다
      const { stat, need, label } = w.special, have = p.unlock[stat];
      button.textContent = `잠김  ${label} ${have}/${need}`;
      button.disabled = true;
      const bar = el('div', null, 'bar'), fill = el('i');
      fill.style.width = `${100 * have / need}%`;
      bar.append(fill);
      card.append(el('p', stat === 'dmg' ? `누적 피해 ${need}을 주면 해금 (AI 상대는 난이도에 따라 50~100%)` : `맵 가운데 조각 ${need}개를 모으면 해금 (AI 상대는 난이도에 따라 50~100%)`, 'lock'), bar);
    } else if (lv < w.level) { button.textContent = `Lv.${w.level}에 구매 가능`; button.disabled = true; }
    else {
      button.className = 'price';
      const coin = el('span');
      coin.innerHTML = ICONS.coin;
      coin.dataset.icon = 'coin';
      button.append(coin, ` ${w.price.toLocaleString()} 구매`);
      button.onclick = () => {
        if (me.profile.coins < w.price) {
          $('shopMsg').textContent = `코인이 ${(w.price - me.profile.coins).toLocaleString()}개 부족합니다. 처치와 경기로 모을 수 있습니다.`;
          return;
        }
        $('shopMsg').textContent = `${w.name} 구매 완료. 장착했습니다.`;
        net.update(x => { x.coins -= w.price; x.owned.push(id); x.load[w.slot] = id; });
      };
    }
    card.append(button);
    if (owned && masterable(id)) card.append(...masteryRows(id));
    return card;
  }));
}
// 무기 숙련도(처치 수)와 무늬 고르기
function masteryRows(id) {
  const p = me.profile, tier = masteryTier(p.stats, id), have = Math.floor(p.stats.gun[id] || 0), goal = MASTERY.goals[Math.min(tier, MASTERY.goals.length - 1)];
  const text = el('p', tier >= MASTERY.goals.length ? `숙련 ${'★'.repeat(tier)}  처치 ${have.toLocaleString()}` : `숙련 ${'★'.repeat(tier)}${'☆'.repeat(MASTERY.goals.length - tier)}  처치 ${have}/${goal}`, 'mastery');
  if (tier < MASTERY.goals.length) text.append(el('small', `다음: ${MASTERY.coins[tier]} 코인, '${CAMOS[MASTERY.camos[tier]].name}' 무늬`));
  const bar = el('div', null, 'bar'), fill = el('i');
  fill.style.width = `${Math.min(100, 100 * have / goal)}%`;
  bar.append(fill);
  const camos = camosFor(p, id);
  if (!camos.length) return [text, bar];
  const label = el('label', '무늬'), select = el('select');
  select.append(...['', ...camos].map(c => Object.assign(el('option', c ? CAMOS[c].name : '기본'), { value: c, selected: (p.camo[id] ?? '') === c })));
  select.onchange = () => net.update(x => { if (select.value) x.camo[id] = select.value; else delete x.camo[id]; });
  label.append(select);
  return [text, bar, label];
}
// 코인으로 사는 무늬와, 숙련으로 얻는 무늬 안내
function renderCamos() {
  const p = me.profile, sample = p.load.primary;
  $('shopList').replaceChildren(...Object.entries(CAMOS).map(([id, c]) => {
    const owned = p.camos.includes(id), card = el('div', null, owned ? 'card on' : 'card');
    card.append(img(R.thumbnail(sample, id), c.name), el('h3', c.name),
      el('p', c.tier ? `무기마다 처치 ${MASTERY.goals[c.tier - 1]}번을 채우면 그 무기에 쓸 수 있습니다` : c.rainbow ? '색이 계속 바뀝니다. 모든 무기에 쓸 수 있습니다' : '한 번 사면 모든 무기에 쓸 수 있습니다'));
    const button = el('button');
    if (c.tier) { button.textContent = '숙련 보상'; button.disabled = true; }
    else if (owned) { button.textContent = '보유 중. 무기 카드에서 고르세요'; button.disabled = true; }
    else {
      button.className = 'price';
      const coin = el('span');
      coin.innerHTML = ICONS.coin;
      coin.dataset.icon = 'coin';
      button.append(coin, ` ${c.price.toLocaleString()} 구매`);
      button.onclick = () => {
        if (me.profile.coins < c.price) {
          $('shopMsg').textContent = `코인이 ${(c.price - me.profile.coins).toLocaleString()}개 부족합니다.`;
          return;
        }
        // 지금 든 주무기에는 바로 입힙니다
        $('shopMsg').textContent = `'${c.name}' 무늬를 샀습니다. ${ITEMS[sample].name}에 바로 입혔습니다.`;
        net.update(x => { x.coins -= c.price; x.camos.push(id); x.camo[x.load.primary] = id; });
      };
    }
    card.append(button);
    return card;
  }));
}

function renderClasses() {
  $('classList').replaceChildren(...Object.entries(CLASSES).map(([id, c]) => {
    const on = me.profile.load.cls === id;
    const card = el('div', null, on ? 'card cls on' : 'card cls');
    const title = el('h3', c.name);
    title.append(el('span', `체력 ${c.hp} 속도 ${Math.round(c.speed * 100)}%`));
    const ab = el('div', null, 'ab');
    ab.innerHTML = ICONS[c.icon];
    ab.append(`${c.ability} (${c.cd}초)`);
    const info = el('div', null, 'info');
    info.append(
      el('p', c.desc),
      el('p', `패시브: ${c.passive}`),
      el('p', `유리: ${CLASSES[c.beats].name}. ${c.why}`, 'good'),
      el('p', `불리: ${CLASSES[c.loses].name}`, 'bad'),
      el('p', `추천: ${c.style}`),
    );
    const button = el('button', on ? '선택됨' : '선택하기');
    button.disabled = on;
    button.onclick = () => net.update(x => { x.load.cls = id; });
    card.append(img(images[id], c.name), title, ab, button, info);
    return card;
  }));
}

async function renderRanks() {
  const list = await net.top();
  const head = el('tr');
  head.append(...['#', '닉네임', '레벨', '처치', '우승'].map(t => el('th', t)));
  $('ranks').replaceChildren(head, ...list.map((p, i) => {
    const tr = el('tr', null, p.nick === me?.profile.nick ? 'me' : '');
    tr.append(...[i + 1, p.nick, levelOf(p.xp), p.kills, p.wins].map(t => el('td', t)));
    return tr;
  }));
}

// 전적, 칭호, 도전 과제
function renderFeats() {
  const p = me.profile, s = p.stats, pct = (a, b) => (b ? `${Math.round(100 * a / b)}%` : '-');
  $('stats').replaceChildren(...[
    ['처치 / 사망', `${p.kills} / ${p.deaths}`], ['K/D', p.deaths ? (p.kills / p.deaths).toFixed(2) : String(p.kills)],
    ['명중률', pct(s.hits, s.shots)], ['헤드샷 처치', pct(s.heads, s.kills)], ['최고 연속', s.top], ['승리 / 경기', `${p.wins} / ${p.matches}`],
    ['생존 최고 웨이브', Math.floor(s.wave)],
    ['무기 숙련 별', Object.keys(s.gun).reduce((n, id) => n + masteryTier(s, id), 0)],
    ['모은 무늬', `${new Set([...p.camos, ...Object.keys(s.gun).flatMap(id => camosFor(p, id))]).size} / ${Object.keys(CAMOS).length}`],
  ].map(([k, v]) => {
    const box = el('div');
    box.append(el('small', k), el('b', v));
    return box;
  }));
  const titles = ['', ...earnedTitles(s)];
  $('titles').replaceChildren(...titles.map(id => {
    const b = el('button', titleName(id) || '없음', id === p.title ? 'on' : '');
    b.onclick = () => net.update(x => { x.title = id; });
    return b;
  }));
  $('titleHint').textContent = titles.length > 1 ? '' : '도전 과제를 채우면 칭호가 생깁니다.';
  $('feats').replaceChildren(...Object.entries(CHALLENGES).map(([key, c]) => {
    const tier = tierOf(s, key), done = tier >= c.goals.length, goal = c.goals[Math.min(tier, c.goals.length - 1)];
    const have = Math.min(goal, Math.floor(valueOf(s, key)));
    const row = el('div', null, done ? 'feat done' : 'feat');
    const bar = el('div', null, 'bar'), fill = el('i');
    fill.style.width = `${100 * have / goal}%`;
    bar.append(fill);
    const next = done ? '모두 달성' : `보상 ${TIER_COINS[tier]} 코인${c.titles[tier] ? `, 칭호 '${c.titles[tier]}'` : ''}`;
    row.append(el('b', `${c.name}  ${'★'.repeat(tier)}${'☆'.repeat(c.goals.length - tier)}`), el('span', `${have.toLocaleString()} / ${goal.toLocaleString()}`), bar, el('small', next));
    return row;
  }));
}

function openTab(name) {
  for (const b of $('tabs').children) b.classList.toggle('on', b.dataset.tab === name);
  for (const page of document.querySelectorAll('[data-page]')) page.hidden = page.dataset.page !== name;
  if (name === 'rooms') renderRooms();
  if (name === 'feats' && me) renderFeats();
  if (name === 'friends') { friends.render(); renderRanks(); }
}

// 새로고침되거나 꺼졌을 때 하던 방으로 돌아갈 수 있게 합니다
function renderResume() {
  const last = store.get('fps.resume', null);
  const ok = last && Date.now() - last.at < 180000 && !last.code.startsWith('PB');
  show('resumeRoom', !!ok);
  if (ok) {
    $('resumeRoom').textContent = `방 ${last.code}에 다시 들어가기`;
    $('resumeRoom').onclick = () => enter('join', last.code);
  }
}

function goLobby(message = '') {
  show('auth', false);
  show('lobby', true);
  $('lobbyMsg').textContent = message;
  renderModes();
  renderLobby();
  renderResume();
}

// ═════════════ 입장: 대기방 → 경기 ═════════════
let wakeLock = null, heartbeat = null;
const inside = () => running() || !!lobby?.isOpen;
async function enter(kind, code) {
  if (entering || inside() || !me) return null;
  entering = true;
  unlockAudio();
  $('lobbyMsg').textContent = '접속 중…';
  openTab('play');
  try {
    let room = null;
    const nick = me.profile.nick;
    if (kind === 'quick') {
      // 같은 방식의 공개 방 중 빠른 곳부터, 없으면 새로 엽니다
      const open = (await net.browse()).filter(r => r.mode === mode && r.n < r.max);
      for (const r of open) {
        try { room = await net.join(r.code, true); break; } catch {}
      }
      room ??= await net.createPublic({ mode, name: nick });
    } else if (kind === 'public') {
      room = await net.createPublic({ mode, name: nick });
    } else if (kind === 'create' || kind === 'duel') {
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      const id = Array.from({ length: 4 }, () => chars[Math.random() * chars.length | 0]).join('');
      room = await net.join(id, false, kind === 'duel' ? { mode: 'round', max: 2, name: nick } : { mode, name: nick });
    } else if (kind === 'join') {
      if (!/^[A-Z0-9]{4}$/.test(code)) throw new Error('방 코드 4자리를 입력해주세요.');
      room = await net.join(code, true);
    }
    document.activeElement?.blur();
    $('lobbyMsg').textContent = '';
    show('lobby', false);
    history.pushState({ match: true }, ''); // 뒤로 가기로 나가지지 않게
    if (room) {
      const save = () => store.set('fps.resume', { code: room.code, at: Date.now() });
      save();
      clearInterval(heartbeat);
      heartbeat = setInterval(save, 5000);
    }
    navigator.wakeLock?.request('screen').then(l => { wakeLock = l; }, () => {});
    if (isTouch) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
    lobby.open(room, { mode, isDuel: room ? room.info.max === 2 : false });
    return room;
  } catch (e) {
    $('lobbyMsg').textContent = e.message;
    return null;
  } finally { entering = false; }
}
function begin(room, setup) {
  friends.closeChat();
  startMatch(room, setup);
  checkRotation();
}

// 방에서 완전히 나왔을 때
function onExit(message) {
  clearInterval(heartbeat);
  store.set('fps.resume', null);
  wakeLock?.release().catch(() => {});
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  show('rotate', false);
  goLobby(message);
}
// 경기를 마치고 대기방으로 돌아왔을 때
function onRoom(room) {
  show('rotate', false);
  lobby.open(room, { again: true });
}

let portraitOK = false;
function checkRotation() {
  show('rotate', running() && isTouch && !portraitOK && innerHeight > innerWidth);
}

// ═════════════ 확대·새로고침·뒤로 가기 방지 ═════════════
function guard() {
  const stop = e => e.preventDefault();
  for (const type of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick', 'selectstart', 'dragstart'])
    document.addEventListener(type, e => { if (!e.target.closest?.('input')) stop(e); }, { passive: false });

  let start = [0, 0], moved = false, lastTap = 0;
  document.addEventListener('touchstart', e => {
    start = [e.touches[0].clientX, e.touches[0].clientY];
    moved = false;
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    const x = e.touches[0].clientX - start[0], y = e.touches[0].clientY - start[1];
    if (Math.hypot(x, y) > 10) moved = true;
    if (e.target.closest?.('input[type=range]')) return;
    let box = e.target.closest?.('.scroll');
    // 안쪽에 더 넘길 것이 없으면 바깥의 스크롤 영역을 찾습니다
    while (box && box.scrollHeight <= box.clientHeight + 1) box = box.parentElement?.closest('.scroll');
    // 스크롤 영역 밖이거나, 끝에서 더 당기는 동작(새로고침)은 막습니다
    const pulling = box && ((y > 0 && box.scrollTop <= 0) || (y < 0 && box.scrollTop + box.clientHeight >= box.scrollHeight - 1));
    if (e.cancelable && (e.touches.length > 1 || !box || pulling)) stop(e);
  }, { passive: false });
  // 빠르게 두 번 누를 때의 확대를 막고, 누른 버튼은 그대로 동작시킵니다
  document.addEventListener('touchend', e => {
    const t = Date.now(), quick = t - lastTap < 350;
    lastTap = t;
    if (!quick || moved || e.target.closest?.('input, label')) return;
    if (e.cancelable) {
      stop(e);
      e.target.closest?.('button')?.click();
    }
  }, { passive: false });

  addEventListener('beforeunload', e => { if (inside()) { e.preventDefault(); e.returnValue = ''; } });
  addEventListener('popstate', () => { if (inside()) { history.pushState({ match: true }, ''); if (running()) openMenu(true); } });
  addEventListener('keydown', e => {
    if (inside() && (e.code === 'F5' || ((e.ctrlKey || e.metaKey) && e.code === 'KeyR'))) stop(e);
  });
}

// ═════════════ 계정 ═════════════
async function authAction(kind) {
  const id = $('uid').value.trim().toLowerCase(), pw = $('pw').value, nick = $('nick').value.trim();
  unlockAudio();
  $('authMsg').textContent = '확인 중…';
  try {
    await (kind === 'register' ? net.register(id, pw, nick) : net.login(id, pw));
    $('pw').value = '';
    document.activeElement?.blur();
    scrollTo(0, 0);
  } catch (e) { $('authMsg').textContent = e.message; }
}

function bindMenus() {
  $('authForm').onsubmit = e => { e.preventDefault(); authAction('login'); };
  $('register').onclick = () => authAction('register');
  $('restore').onclick = async () => {
    const code = prompt('백업 코드를 붙여넣으세요');
    if (!code) return;
    const pw = prompt('그 계정의 비밀번호를 넣으세요');
    if (!pw) return;
    try {
      const { id, signed } = await net.restore(code, pw);
      $('uid').value = id;
      $('authMsg').textContent = signed ? '계정을 가져왔습니다. 로그인하세요.' : '예전 형식의 코드라 닉네임만 가져왔습니다. 로그인하세요.';
    } catch (e) { $('authMsg').textContent = e.message; }
  };
  for (const b of $('tabs').children) b.onclick = () => openTab(b.dataset.tab);
  $('quick').onclick = () => enter('quick');
  $('create').onclick = () => enter('create');
  $('public').onclick = () => enter('public');
  $('refreshRooms').onclick = () => renderRooms();
  $('copyCode').onclick = async () => {
    try { await navigator.clipboard.writeText(social.code); $('friendMsg').textContent = '내 코드를 복사했습니다.'; }
    catch { $('friendMsg').textContent = '코드를 길게 눌러 적어 주세요.'; }
  };
  $('addFriend').onclick = async () => {
    $('addFriend').disabled = true;
    $('friendMsg').textContent = '상대가 수락하기를 기다리는 중…';
    $('friendMsg').textContent = await friends.add($('friendCode').value);
    $('addFriend').disabled = false;
  };
  $('toastYes').onclick = () => asking?.(true);
  $('toastNo').onclick = () => asking?.(false);
  addEventListener('keydown', e => {
    if (!asking || e.target.tagName === 'INPUT') return;
    if (e.code === 'KeyY') asking(true);
    if (e.code === 'KeyN') asking(false);
  });
  $('practice').onclick = () => enter('practice');
  $('join').onclick = () => enter('join', $('code').value.trim().toUpperCase());
  $('resume').onclick = () => openMenu(false);
  for (const id of ['layoutBtn', 'layoutBtn2']) {
    $(id).hidden = !isTouch;
    $(id).onclick = () => openEditor();
  }
  $('leave').onclick = () => leaveMatch();
  $('logout').onclick = () => net.logout();
  $('stayPortrait').onclick = () => { portraitOK = true; checkRotation(); };
  $('backup').onclick = async () => {
    let code;
    try { code = await net.backupCode(); }
    catch (e) { $('backup').textContent = e.message; return; }
    try {
      await navigator.clipboard.writeText(code);
      $('backup').textContent = '복사했습니다. 남에게 보내지 마세요';
    } catch { prompt('이 코드를 복사해서 보관하세요', code); }
  };

  const save = () => {
    store.set('fps.settings', settings);
    $('sensOut').textContent = settings.sens.toFixed(1);
    $('sens').value = $('sens2').value = settings.sens;
    $('autorun').checked = $('autorun2').checked = !!settings.autorun;
  };
  for (const id of ['autorun', 'autorun2']) $(id).onchange = e => { settings.autorun = e.target.checked; save(); };
  for (const key of ['fov', 'adsSens', 'cross']) {
    $(key).value = settings[key];
    $(key).oninput = e => { settings[key] = key === 'cross' ? e.target.value : +e.target.value; save(); };
  }
  for (const id of ['sens', 'sens2']) $(id).oninput = e => { settings.sens = +e.target.value; save(); };
  $('volume').value = settings.volume;
  $('volume').oninput = e => { settings.volume = +e.target.value; save(); };
  for (const key of ['assist', 'autofire']) {
    $(key).checked = settings[key];
    $(key).onchange = e => { settings[key] = e.target.checked; save(); };
  }
  save();
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent);
  show('installTip', ios && !navigator.standalone);
}

// ═════════════ 화면 그리기 ═════════════
function drawLobby(t) {
  const load = me?.profile.load ?? { cls: 'acrobat', primary: 'rifle' };
  const portrait = innerHeight > innerWidth;
  const shift = !me ? [0, 0] : portrait ? [0, .52] : [-.55, 0];
  R.scene({ eye: [0, 1.55, -10.9], yaw: Math.PI, pitch: -.1, fov: portrait ? 1.5 : .92, shift });
  if (me) R.player({ pos: [0, 0, -7.6], yaw: Math.sin(t / 2600) * .45 + .35, cls: load.cls, w: load.primary });
}

let last = performance.now();
function loop(t) {
  const dt = Math.min(.05, (t - last) / 1000);
  last = t;
  if (running()) { updateMatch(dt); drawMatch(); }
  else drawLobby(t);
  requestAnimationFrame(loop);
}

function main() {
  guard();
  R = createRenderer($('view'));
  images = R.thumbnails();
  addEventListener('resize', () => { R.resize(); applyLayout(); checkRotation(); });
  addEventListener('orientationchange', () => setTimeout(() => { scrollTo(0, 0); R.resize(); applyLayout(); checkRotation(); }, 300));
  friends = createFriends({ net, social, user: () => me, app: { busy: running, notice: tell, ask, join: joinInvited, duel: challenge } });
  lobby = createLobby({ net, user: () => me, store, onStart: begin, onLeave: onExit, friends: () => friends.buddies(), invite: friends.invite });
  initMatch({ net, R, settings, images, user: () => me, onExit, onRoom, isFriend: friends.isFriend, addFriend: friends.add });
  bindMenus();
  applyLayout();
  net.onUser((user, statsOnly) => {
    me = user;
    if (statsOnly) { if (!inside()) renderLobby(); else lobby.refresh(); return; }
    if (user) { goLobby(); startSocial(); }
    else {
      social.stop();
      friends.closeChat();
      if (running()) leaveMatch();
      if (lobby.isOpen) { lobby.room?.leave(); lobby.close(); }
      show('lobby', false);
      show('auth', true);
      $('authMsg').textContent = '';
    }
  });
  addEventListener('pagehide', () => { leaveRoomNow(); lobby.room?.leave(); social.stop(); });
  addEventListener('pageshow', e => {
    if (!e.persisted) return;
    if (running()) leaveMatch();
    else if (lobby.isOpen) { lobby.close(); onExit(''); }
    startSocial();
  });
  requestAnimationFrame(loop);
}

try { main(); }
catch (e) {
  show('auth', true);
  $('authMsg').textContent = '시작하지 못했습니다: ' + e.message;
}

// 내 컴퓨터에서 시험할 때만 쓰는 확인용 창구
if (debug) {
  window.__test = { get game() { return debug.game; }, get me() { return me; }, get lobby() { return lobby; }, get friends() { return friends; }, debug, images: () => images, social };
}
