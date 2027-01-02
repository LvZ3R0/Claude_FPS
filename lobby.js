// 대기방: 자리·팀·AI·맵을 정하고 함께 출발합니다. 설정은 방장이 정하고 모두에게 알려 줍니다
import { ITEMS, CLASSES, MAPS, BOT_LEVELS } from './data.js?v=12';
import { titleName } from './feats.js?v=12';
import { MAX_PLAYERS, cleanSetup } from './net.js?v=12';
import { cleanText } from './chat.js?v=12';

const $ = id => document.getElementById(id);
const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text; // 남이 보낸 글은 항상 글자로만 표시
  if (cls) n.className = cls;
  return n;
};
const MODES = { dm: '데스매치', round: '5점 내기', team: '팀전', wave: '생존' };
const TEAMS = ['A팀', 'B팀'];
const BOT_GUNS = ['rifle', 'smg', 'lmg', 'burst', 'dmr'];
const SLOT_NAMES = { cls: '클래스', primary: '주무기', secondary: '보조', melee: '근접', util: '유틸' };

export function createLobby({ net, user, store, onStart, onLeave, friends, invite }) {
  let room = null, setup = null, open = false, ready = false, timer = null, shown = '', loadShown = '', publishedAt = 0, duel = false;
  let practice = null; // 혼자 연습할 때의 설정 (다시 돌아왔을 때 그대로)

  const uid = () => user().uid;
  const hosting = () => !room || room.isHost;
  const people = () => {
    const me = { id: uid(), n: user().profile.nick, cls: user().profile.load.cls, ti: user().profile.title, me: true, ready, away: false };
    if (!room) return [me];
    const others = [...room.players()].filter(([, s]) => !s.ai).map(([id, s]) => ({ id, n: s.n, cls: s.c, ti: s.ti, ready: s.rd, away: !s.lb }));
    return [me, ...others].sort((a, b) => (a.id === setup.host ? -1 : b.id === setup.host ? 1 : a.id < b.id ? -1 : 1));
  };
  // 생존 모드는 사람만 자리를 잡습니다 (AI 는 웨이브마다 나옵니다)
  const wave = () => setup.mode === 'wave';
  const everyone = () => (wave() ? people() : [...people(), ...setup.bots]);
  const teamSize = () => everyone().reduce((n, p) => { n[setup.teams[p.id] ?? 0]++; return n; }, [0, 0]);

  function remember() {
    if (!duel) store.set('fps.setup', { map: setup.map, level: setup.level, bots: setup.bots.length });
  }
  function addBot() {
    if (everyone().length >= setup.max) return;
    let i = 0;
    while (setup.bots.some(b => b.id === 'bot' + i)) i++;
    const kinds = Object.keys(CLASSES), id = 'bot' + i;
    const size = teamSize();
    setup.bots.push({ id, cls: kinds[(i * 4 + 2) % kinds.length], w: BOT_GUNS[i % BOT_GUNS.length], level: setup.level });
    setup.teams[id] = size[0] <= size[1] ? 0 : 1;
  }
  const fill = () => { while (everyone().length < setup.max) addBot(); };
  // 사람이 들어오고 나가는 것에 맞춰 팀과 AI 자리를 정리합니다 (방장만)
  function tidy() {
    const here = people();
    setup.bots = setup.bots.slice(0, Math.max(0, setup.max - here.length));
    const ids = new Set([...here, ...setup.bots].map(p => p.id));
    for (const id of Object.keys(setup.teams)) if (!ids.has(id)) delete setup.teams[id];
    for (const p of here) if (setup.teams[p.id] === undefined) {
      const size = teamSize();
      setup.teams[p.id] = size[0] <= size[1] ? 0 : 1;
    }
  }
  // 바꾼 것을 저장하고 모두에게 알립니다
  function changed() {
    if (!open) return;
    tidy();
    if (room) {
      room.setup = setup;
      room.info = { ...room.info, mode: setup.mode, max: setup.max };
      publishedAt = performance.now();
      room.publish();
    } else practice = setup;
    remember();
    render();
  }

  // ── 출발 ──
  function blocker() {
    const here = people(), total = everyone().length;
    if (setup.mode !== 'dm' && !wave() && total < 2) return '상대가 필요합니다. AI를 넣거나 기다리세요';
    if (setup.mode === 'team' && teamSize().some(n => !n)) return '두 팀 모두 한 명 이상 있어야 합니다';
    if (here.some(p => !p.me && (p.away || !p.ready))) return '모두 준비하면 시작할 수 있습니다';
    return '';
  }
  function start() {
    if (!open || !hosting() || blocker()) return;
    setup.state = 'play';
    setup.run++;
    setup.order = people().map(p => p.id);
    if (room) { room.setup = setup; room.publish(); }
    go();
  }
  function go() {
    const copy = structuredClone(setup), r = room;
    close();
    onStart(r, copy);
  }

  // ── 화면 ──
  function chips(label, options, value, pick, locked) {
    const row = el('div', null, 'chips');
    row.append(el('span', label), ...Object.entries(options).map(([id, name]) => {
      const b = el('button', name, id === value ? 'on' : '');
      b.type = 'button';
      b.disabled = locked && id !== value;
      b.onclick = () => { if (!locked) pick(id); };
      return b;
    }));
    return row;
  }
  function slotRow(i, p) {
    const row = el('div', null, p ? 'slotRow' : 'slotRow empty');
    row.append(el('span', i + 1, 'no'));
    if (!p) {
      row.append(el('span', '열린 자리', 'who2'));
      if (hosting() && !wave()) {
        const b = el('button', 'AI 넣기');
        b.onclick = () => { addBot(); changed(); };
        row.append(b);
      }
      return row;
    }
    const bot = p.id.startsWith('bot'), team = setup.teams[p.id] ?? 0;
    const name = el('span', null, 'who2');
    name.append(el('b', bot ? `AI ${+p.id.slice(3) + 1}` : p.n), el('small', `${CLASSES[p.cls]?.name ?? ''}${bot ? `  ${BOT_LEVELS[p.level].name}` : ''}`));
    if (titleName(p.ti)) name.append(el('small', titleName(p.ti), 'title'));
    if (p.me) row.classList.add('me');
    row.append(name);
    if (setup.mode === 'team') {
      row.classList.add('t' + team);
      const b = el('button', TEAMS[team], 'team t' + team);
      b.disabled = !(hosting() || p.me);
      b.onclick = () => {
        if (hosting()) { setup.teams[p.id] = 1 - team; changed(); }
        else room.emit({ type: 'team', team: 1 - team });
      };
      row.append(b);
    }
    if (bot) {
      if (hosting()) {
        const kind = el('button', '클래스');
        kind.onclick = () => { const all = Object.keys(CLASSES); p.cls = all[(all.indexOf(p.cls) + 1) % all.length]; changed(); };
        const out = el('button', '빼기');
        out.onclick = () => { setup.bots = setup.bots.filter(b => b.id !== p.id); changed(); };
        row.append(kind, out);
      }
    } else if (room) {
      const state = p.id === setup.host ? '방장' : p.away ? '게임 중' : p.ready ? '준비 완료' : '준비 중';
      row.append(el('span', state, p.ready || p.id === setup.host ? 'state ok' : 'state'));
    }
    return row;
  }
  // 내 클래스와 무기. 바뀌었을 때만 다시 그려야 고르는 창이 닫히지 않습니다
  function renderLoad() {
    const p = user().profile, sig = JSON.stringify([p.load, p.owned]);
    if (sig === loadShown) return;
    loadShown = sig;
    $('roomLoad').replaceChildren(...Object.entries(SLOT_NAMES).map(([slot, label]) => {
      const wrap = el('label', label), select = el('select');
      const list = slot === 'cls' ? Object.entries(CLASSES) : Object.entries(ITEMS).filter(([id, w]) => w.slot === slot && p.owned.includes(id));
      select.append(...list.map(([id, v]) => Object.assign(el('option', v.name), { value: id, selected: p.load[slot] === id })));
      select.onchange = () => { net.update(x => { x.load[slot] = select.value; }); announce(); render(); };
      wrap.append(select);
      return wrap;
    }));
  }
  function render() {
    if (!open) return;
    renderLoad();
    const here = everyone(), why = hosting() ? blocker() : '';
    const sig = JSON.stringify([setup, here, hosting(), ready, why]);
    if (sig === shown) return;
    shown = sig;
    $('roomTitle').textContent = !room ? (wave() ? '혼자 생존' : '봇 연습') : setup.max === 2 ? `1:1 대결  ${room.code}` : room.info.listed ? `공개 방  ${room.code}` : `친구 방  ${room.code}`;
    $('roomSub').textContent = `${here.length}/${setup.max}명  ${MAPS[setup.map].desc}`;
    const locked = !hosting();
    const settings = [
      chips('방식', setup.max === 2 ? { round: MODES.round } : MODES, setup.mode, id => { setup.mode = id; changed(); }, locked),
      chips('맵', Object.fromEntries(Object.entries(MAPS).map(([id, m]) => [id, m.name])), setup.map, id => { setup.map = id; changed(); }, locked),
      chips('AI', Object.fromEntries(Object.entries(BOT_LEVELS).map(([id, l]) => [id, `${l.name} ${l.reward * 100}%`])), setup.level, id => { setup.level = id; for (const b of setup.bots) b.level = id; changed(); }, locked),
    ];
    if (wave()) settings.push(el('p', 'AI는 웨이브마다 알아서 나옵니다. 혼자서도 시작할 수 있습니다.', 'note'));
    if (locked) settings.push(el('p', '방식과 맵, AI는 방장이 정합니다.', 'note'));
    else if (!wave()) {
      const row = el('div', null, 'row'), add = el('button', '빈자리 AI로 채우기'), clear = el('button', 'AI 모두 빼기');
      add.onclick = () => { fill(); changed(); };
      clear.onclick = () => { setup.bots = []; changed(); };
      add.disabled = here.length >= setup.max;
      clear.disabled = !setup.bots.length;
      row.append(add, clear);
      settings.push(row);
    }
    $('roomSettings').replaceChildren(...settings);
    $('roomSlots').replaceChildren(...Array.from({ length: setup.max }, (_, i) => slotRow(i, here[i])));
    const button = $('roomGo');
    button.textContent = hosting() ? '게임 시작' : ready ? '준비 취소' : '준비';
    button.disabled = !!why;
    $('roomWhy').textContent = why || (!hosting() && ready ? '방장이 시작하기를 기다리는 중' : '');
    $('roomTalk').hidden = !room;
    $('roomInvite').hidden = !room;
  }

  function say(name, text, cls) {
    const line = el('div', null, cls);
    if (name) line.append(el('b', name + ' '));
    line.append(text);
    $('roomLog').append(line);
    while ($('roomLog').children.length > 40) $('roomLog').firstChild.remove();
    $('roomLog').scrollTop = 1e6;
  }
  let lastSent = 0;
  // 대기방에 있다는 것을 알립니다
  function announce() {
    if (!room || !open) return;
    lastSent = performance.now();
    const p = user().profile;
    room.send({ n: p.nick, x: 0, y: 0, z: 0, ry: 0, al: false, lb: true, rd: ready, c: p.load.cls, w: p.load.primary, ti: p.title ?? '', fc: p.identity?.code ?? '', k: 0, d: 0, dm: 0, hp: 0, r: 0 });
  }
  function onEvent(e) {
    if (!open || !e?.from) return;
    const sender = room.players().get(e.from);
    if (!sender) return;
    if (e.type === 'chat') say(sender.n, cleanText(e.text));
    else if (e.type === 'team' && room.isHost) { setup.teams[e.from] = e.team === 1 ? 1 : 0; changed(); }
  }
  function tick() {
    if (!open || !room) return;
    if (performance.now() - lastSent > 450) announce();
    if (room.isHost) {
      if (setup.host !== uid()) { setup.host = uid(); ready = false; say('', '이제 내가 방장입니다', 'sys'); }
      const before = JSON.stringify([setup.bots, setup.teams]);
      tidy();
      if (before !== JSON.stringify([setup.bots, setup.teams]) || performance.now() - publishedAt > 1000) {
        room.setup = setup;
        room.info = { ...room.info, mode: setup.mode, max: setup.max };
        publishedAt = performance.now();
        room.publish();
      }
    } else if (room.setup) {
      setup = room.setup;
      if (setup.state === 'play') return go();
    }
    render();
  }

  function initial(mode, isDuel) {
    const saved = store.get('fps.setup', {});
    return cleanSetup({ state: 'wait', mode: isDuel ? 'round' : mode, map: saved.map, level: saved.level, max: isDuel ? 2 : MAX_PLAYERS, bots: [], teams: {}, host: uid(), order: [], run: 0 });
  }
  function close() {
    open = false;
    clearInterval(timer);
    $('room').hidden = true;
    $('invitePanel').hidden = true;
    $('roomInput').blur();
  }

  $('roomGo').onclick = () => {
    if (hosting()) return start();
    ready = !ready;
    announce();
    render();
  };
  $('roomLeave').onclick = () => {
    room?.leave();
    close();
    onLeave('');
  };
  $('roomForm').onsubmit = e => {
    e.preventDefault();
    const text = cleanText($('roomInput').value);
    if (!text || !room) return;
    $('roomInput').value = '';
    say(user().profile.nick, text, 'mine');
    room.emit({ type: 'chat', from: uid(), text });
  };
  $('roomInvite').onclick = () => {
    const panel = $('invitePanel');
    if (!panel.hidden) { panel.hidden = true; return; }
    const list = friends().map(b => {
      const row = el('div', null, 'row'), button = el('button', '초대');
      button.onclick = async () => { button.disabled = true; button.textContent = '보내는 중'; button.textContent = await invite(b, room.code); };
      row.append(el('span', b.nick), button);
      return row;
    });
    const shut = el('button', '닫기');
    shut.onclick = () => { panel.hidden = true; };
    panel.replaceChildren(el('h2', '친구 초대'), ...(list.length ? list : [el('p', '아직 친구가 없습니다. 방 코드를 알려 주세요.', 'note')]), shut);
    panel.hidden = false;
  };

  return {
    get isOpen() { return open; },
    get room() { return open ? room : null; },
    get setup() { return setup; },
    note(text) { if (open) say('', text, 'sys'); },
    refresh() { if (open) render(); },
    close,
    // r = 방 (혼자 연습이면 null). again = 경기를 마치고 돌아온 경우
    open(r, { mode = 'dm', isDuel = false, again = false } = {}) {
      room = r;
      open = true;
      ready = false;
      shown = loadShown = '';
      if (!again) { duel = isDuel; $('roomLog').replaceChildren(); }
      if (!room) {
        if (again && practice) setup = practice;
        else {
          setup = initial(mode, false);
          const count = Math.min(MAX_PLAYERS - 1, Math.max(1, store.get('fps.setup', {}).bots || 3));
          for (let i = 0; i < count; i++) addBot();
        }
        setup.state = 'wait';
        practice = setup;
      } else {
        setup = room.setup ?? (room.isHost ? initial(mode, isDuel) : null);
        if (!setup) setup = { ...initial(mode, isDuel), host: '' };
        if (room.isHost) { setup.state = 'wait'; setup.host = uid(); }
        room.onEvent(onEvent);
        room.onStatus(text => say('', text, 'sys'));
        room.onLost(message => { close(); room.leave(); onLeave(message); });
      }
      $('room').hidden = false;
      // 이미 경기 중인 방에 들어온 경우에는 바로 따라갑니다
      if (room && !room.isHost && setup.state === 'play') return go();
      tidy();
      announce();
      if (room?.isHost) changed();
      render();
      clearInterval(timer);
      timer = setInterval(tick, 250);
    },
  };
}
