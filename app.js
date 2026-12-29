// 시작점: 로그인, 로비, 상점, 클래스, 설정, 그리고 화면 보호(확대·새로고침 방지)
import { ITEMS, CLASSES, SLOTS, levelOf, xpFor } from './data.js?v=3';
import { createRenderer } from './render.js?v=3';
import { createBackend } from './net.js?v=3';
import { ICONS } from './icons.js?v=3';
import { initMatch, startMatch, leaveMatch, updateMatch, drawMatch, openMenu, running, unlockAudio, isTouch, debug } from './match.js?v=3';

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
let R, images, me = null, shopSlot = 'primary', entering = false;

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
  renderShop();
  renderClasses();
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
  if (name === 'rank') renderRanks();
}

// 새로고침되거나 꺼졌을 때 하던 방으로 돌아갈 수 있게 합니다
function renderResume() {
  const last = store.get('fps.resume', null);
  const ok = last && Date.now() - last.at < 180000 && !last.code.startsWith('PUB');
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
  renderLobby();
  renderResume();
}

// ═════════════ 입장 ═════════════
let wakeLock = null, heartbeat = null;
async function enter(kind, code) {
  if (entering || running()) return;
  entering = true;
  unlockAudio();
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
    document.activeElement?.blur();
    show('lobby', false);
    startMatch(room);
    history.pushState({ match: true }, ''); // 뒤로 가기로 나가지지 않게
    if (room) {
      const save = () => store.set('fps.resume', { code: room.code, at: Date.now() });
      save();
      heartbeat = setInterval(save, 5000);
    }
    navigator.wakeLock?.request('screen').then(l => { wakeLock = l; }, () => {});
    if (isTouch) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
    checkRotation();
  } catch (e) {
    $('lobbyMsg').textContent = e.message;
    openTab('play');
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
  $('restore').onclick = () => {
    const code = prompt('백업 코드를 붙여넣으세요');
    if (!code) return;
    try {
      $('uid').value = net.restore(code);
      $('authMsg').textContent = '계정을 가져왔습니다. 비밀번호를 넣고 로그인하세요.';
    } catch (e) { $('authMsg').textContent = e.message; }
  };
  for (const b of $('tabs').children) b.onclick = () => openTab(b.dataset.tab);
  $('quick').onclick = () => enter('quick');
  $('create').onclick = () => enter('create');
  $('practice').onclick = () => enter('practice');
  $('join').onclick = () => enter('join', $('code').value.trim().toUpperCase());
  $('resume').onclick = () => openMenu(false);
  $('leave').onclick = () => leaveMatch();
  $('logout').onclick = () => net.logout();
  $('stayPortrait').onclick = () => { portraitOK = true; checkRotation(); };
  $('backup').onclick = async () => {
    const code = net.backupCode();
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
  addEventListener('resize', () => { R.resize(); checkRotation(); });
  addEventListener('orientationchange', () => setTimeout(() => { scrollTo(0, 0); R.resize(); checkRotation(); }, 300));
  initMatch({ net, R, settings, images, user: () => me, onExit });
  bindMenus();
  net.onUser((user, statsOnly) => {
    me = user;
    if (statsOnly) { if (!running()) renderLobby(); return; }
    if (user) goLobby();
    else {
      if (running()) leaveMatch();
      show('lobby', false);
      show('auth', true);
      $('authMsg').textContent = '';
    }
  });
  addEventListener('pagehide', () => { if (running()) debug.game.room?.leave(); });
  addEventListener('pageshow', e => { if (e.persisted && running()) leaveMatch(); });
  requestAnimationFrame(loop);
}

try { main(); }
catch (e) {
  show('auth', true);
  $('authMsg').textContent = '시작하지 못했습니다: ' + e.message;
}

// 내 컴퓨터에서 시험할 때만 쓰는 확인용 창구
if (['localhost', '127.0.0.1'].includes(location.hostname)) {
  window.__test = { get game() { return debug.game; }, get me() { return me; }, debug, images: () => images };
}
