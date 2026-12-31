// 시작점: 로그인, 로비, 상점, 클래스, 설정, 그리고 화면 보호(확대·새로고침 방지)
import { ITEMS, CLASSES, SLOTS, levelOf, xpFor } from './data.js?v=6';
import { createRenderer } from './render.js?v=6';
import { createBackend } from './net.js?v=6';
import { createSocial, newIdentity, isCode } from './social.js?v=6';
import { ICONS } from './icons.js?v=6';
import { initMatch, startMatch, leaveMatch, leaveRoomNow, notice, updateMatch, drawMatch, openMenu, running, unlockAudio, isTouch, debug } from './match.js?v=6';
import { MISSIONS, today, daily, dailyKeys } from './missions.js?v=6';
import { applyLayout, openEditor } from './layout.js?v=6';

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

const settings = { sens: 1, volume: .7, assist: true, autofire: false, ...store.get('fps.settings', {}) };
const net = createBackend();
let bots = [1, 3, 5, 7].includes(store.get('fps.bots', 3)) ? store.get('fps.bots', 3) : 3;
let R, images, me = null, shopSlot = 'primary', entering = false;
const MODES = { dm: '데스매치', round: '5점 내기', team: '2:2 팀전' };
let mode = Object.hasOwn(MODES, store.get('fps.mode', 'dm')) ? store.get('fps.mode', 'dm') : 'dm';
const social = createSocial(onFriendMessage);

// ═════════════ 로비 ═════════════
function renderLobby() {
  if (!me) return;
  const p = me.profile, lv = levelOf(p.xp);
  $('pName').textContent = p.nick;
  $('pLevel').textContent = `Lv.${lv}`;
  $('pCoins').textContent = p.coins.toLocaleString();
  $('pBar').style.width = `${100 * (p.xp - xpFor(lv)) / (xpFor(lv + 1) - xpFor(lv))}%`;
  $('pStats').textContent = `내 전적: 경험치 ${p.xp} / ${xpFor(lv + 1)}, 처치 ${p.kills}, 사망 ${p.deaths}, 경기 ${p.matches}, 우승 ${p.wins}`;

  $('loadout').replaceChildren(...['primary', 'secondary', 'melee', 'util'].map(slot => {
    const id = p.load[slot], b = el('button');
    b.append(img(images[id], ''), ITEMS[id].name);
    b.onclick = () => { shopSlot = slot; openTab('shop'); renderShop(); };
    return b;
  }));
  renderMissions();
  renderShop();
  renderClasses();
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
  $('missions').replaceChildren(el('h2', '오늘의 미션'), ...rows, el('p', '봇 연습에서 한 것은 0.5로 셉니다.', 'note'));
}

function renderModes() {
  $('modes').replaceChildren(...Object.entries(MODES).map(([id, name]) => {
    const b = el('button', name, id === mode ? 'on' : '');
    b.onclick = () => { mode = id; store.set('fps.mode', id); renderModes(); };
    return b;
  }));
  // 연습 상대 수. 팀전은 내 편 1, 상대 2로 정해져 있습니다
  $('botChips').hidden = mode === 'team';
  $('botChips').replaceChildren(el('span', '연습 봇'), ...[1, 3, 5, 7].map(n => {
    const b = el('button', `${n}명`, n === bots ? 'on' : '');
    b.onclick = () => { bots = n; store.set('fps.bots', n); renderModes(); };
    return b;
  }));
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
      text.append(el('b', `${r.host || '누군가'}의 방`), el('small', `${MODES[r.mode]}  ${r.n}/${r.max}명  지연 ${r.ping}ms`));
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

// ═════════════ 친구와 1:1 ═════════════
const buddies = () => me?.profile.buddies ?? [];
const isFriend = code => buddies().some(b => b.code === code);
function saveFriend(code, nick) {
  net.update(p => {
    p.buddies = [...p.buddies.filter(b => b.code !== code), { code, nick: String(nick).slice(0, 12) || '친구' }];
  });
}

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

async function onFriendMessage(from, m) {
  if (!me) return { ok: false };
  const nick = me.profile.nick;
  if (m.kind === 'ping') return { ok: true, nick, busy: running() };
  if (m.kind === 'request') {
    const ok = isFriend(from) || await ask(`${m.nick}님의 친구 요청`);
    if (ok) { saveFriend(from, m.nick); renderFriends(false); }
    return { ok, nick };
  }
  if (m.kind === 'challenge') { // 친구가 아닌 사람의 신청은 받지 않습니다
    const friend = buddies().find(b => b.code === from);
    if (!friend || !/^[A-Z0-9]{4}$/.test(m.room)) return { ok: false };
    const ok = await ask(`${friend.nick}님의 1:1 신청`);
    if (ok) setTimeout(() => { if (running()) leaveMatch(); enter('join', m.room); }, 100);
    return { ok, nick };
  }
  return { ok: false };
}

// 친구 추가를 요청하고 결과를 짧은 말로 돌려줍니다
async function addFriend(raw) {
  const code = String(raw).trim().toUpperCase();
  if (!isCode(code)) return '코드는 8자리입니다';
  if (code === social.code) return '내 코드입니다';
  if (isFriend(code)) return '이미 친구입니다';
  const reply = await social.send(code, { kind: 'request', nick: me.profile.nick }, 30000);
  if (!reply) return '지금 접속해 있지 않습니다';
  if (!reply.ok) return '거절되었습니다';
  saveFriend(code, reply.nick);
  renderFriends(false);
  return '친구가 되었습니다';
}

async function challenge(buddy, status) {
  status.textContent = '확인 중…';
  if (!await social.send(buddy.code, { kind: 'ping', nick: me.profile.nick })) { status.textContent = '접속해 있지 않습니다'; return; }
  const room = await enter('duel');
  if (!room) return;
  notice(`${buddy.nick}님에게 1:1을 신청했습니다`);
  const reply = await social.send(buddy.code, { kind: 'challenge', nick: me.profile.nick, room: room.code }, 30000);
  notice(reply?.ok ? `${buddy.nick}님이 수락했습니다` : `${buddy.nick}님이 받지 않았습니다`);
}

function renderFriends(check = true) {
  if (!me) return;
  $('friendList').replaceChildren(...buddies().map(b => {
    const row = el('div', null, 'entry'), text = el('div'), status = el('small', check ? '접속 확인 중…' : '');
    text.append(el('b', b.nick), status);
    const duel = el('button', '1:1 신청', 'duel');
    duel.onclick = () => challenge(b, status);
    const del = el('button', '삭제');
    del.onclick = () => { if (confirm(`${b.nick}님을 친구 목록에서 지울까요?`)) { net.update(p => { p.buddies = p.buddies.filter(x => x.code !== b.code); }); renderFriends(false); } };
    row.append(text, duel, del);
    if (check) social.send(b.code, { kind: 'ping', nick: me.profile.nick }).then(r => {
      status.textContent = r ? (r.busy ? '게임 중' : '접속 중') : '오프라인';
      status.className = r ? 'online' : '';
    });
    return row;
  }));
  if (!buddies().length) $('friendList').append(el('p', '아직 친구가 없습니다. 친구의 코드를 넣거나, 게임 중 메뉴에서 추가하세요.', 'note'));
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
  } catch { $('myCode').textContent = me?.profile.identity?.code ?? '연결 실패'; }
}

function renderShop() {
  if (!me) return;
  const p = me.profile, lv = levelOf(p.xp);
  $('shopTabs').replaceChildren(...Object.entries(SLOTS).map(([slot, name]) => {
    const b = el('button', name, slot === shopSlot ? 'on' : '');
    b.onclick = () => { shopSlot = slot; $('shopMsg').textContent = ''; renderShop(); };
    return b;
  }));
  $('shopList').replaceChildren(...Object.entries(ITEMS).filter(([, w]) => w.slot === shopSlot).map(([id, w]) => {
    const owned = p.owned.includes(id), equipped = p.load[w.slot] === id;
    const card = el('div', null, equipped ? 'card on' : 'card');
    const title = el('h3', w.name);
    title.append(el('span', w.mag ? `${w.mag}발` : w.count ? `${w.count}개` : ''));
    card.append(img(images[id], w.name), title, el('p', w.desc));
    const stats = w.slot === 'util' ? []
      : w.melee ? [['피해', w.dmg / 110], ['속도', .4 / w.gap], ['거리', w.range / 3.2]]
        : [['피해', w.dmg * (w.pellets || 1) / 96], ['연사', .07 / w.gap], ['거리', w.range ? .2 : w.scope ? 1 : .012 / w.spread * .65]];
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
      card.append(el('p', stat === 'dmg' ? `누적 피해 ${need}을 주면 해금 (봇 연습은 0.5)` : `맵 가운데 조각 ${need}개를 모으면 해금 (봇 연습은 0.5)`, 'lock'), bar);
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

function openTab(name) {
  for (const b of $('tabs').children) b.classList.toggle('on', b.dataset.tab === name);
  for (const page of document.querySelectorAll('[data-page]')) page.hidden = page.dataset.page !== name;
  if (name === 'rooms') renderRooms();
  if (name === 'friends') { renderFriends(); renderRanks(); }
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

// ═════════════ 입장 ═════════════
let wakeLock = null, heartbeat = null;
async function enter(kind, code) {
  if (entering || running() || !me) return null;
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
    startMatch(room, { mode, bots });
    history.pushState({ match: true }, ''); // 뒤로 가기로 나가지지 않게
    if (room) {
      const save = () => store.set('fps.resume', { code: room.code, at: Date.now() });
      save();
      heartbeat = setInterval(save, 5000);
    }
    navigator.wakeLock?.request('screen').then(l => { wakeLock = l; }, () => {});
    if (isTouch) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
    checkRotation();
    return room;
  } catch (e) {
    $('lobbyMsg').textContent = e.message;
    return null;
  } finally { entering = false; }
}

function onExit(message) {
  clearInterval(heartbeat);
  store.set('fps.resume', null);
  wakeLock?.release().catch(() => {});
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  show('rotate', false);
  goLobby(message);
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
    const box = e.target.closest?.('.scroll');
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

  addEventListener('beforeunload', e => { if (running()) { e.preventDefault(); e.returnValue = ''; } });
  addEventListener('popstate', () => { if (running()) { history.pushState({ match: true }, ''); openMenu(true); } });
  addEventListener('keydown', e => {
    if (running() && (e.code === 'F5' || ((e.ctrlKey || e.metaKey) && e.code === 'KeyR'))) stop(e);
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
    $('friendMsg').textContent = await addFriend($('friendCode').value);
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
  };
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
  initMatch({ net, R, settings, images, user: () => me, onExit, isFriend, addFriend });
  bindMenus();
  applyLayout();
  net.onUser((user, statsOnly) => {
    me = user;
    if (statsOnly) { if (!running()) renderLobby(); return; }
    if (user) { goLobby(); startSocial(); }
    else {
      social.stop();
      if (running()) leaveMatch();
      show('lobby', false);
      show('auth', true);
      $('authMsg').textContent = '';
    }
  });
  addEventListener('pagehide', () => { leaveRoomNow(); social.stop(); });
  addEventListener('pageshow', e => { if (e.persisted) { if (running()) leaveMatch(); startSocial(); } });
  requestAnimationFrame(loop);
}

try { main(); }
catch (e) {
  show('auth', true);
  $('authMsg').textContent = '시작하지 못했습니다: ' + e.message;
}

// 내 컴퓨터에서 시험할 때만 쓰는 확인용 창구
if (debug) {
  window.__test = { get game() { return debug.game; }, get me() { return me; }, debug, images: () => images, social };
}
