// 친구: 요청, 1:1 신청과 초대, 메시지, 끊기. 서버가 없어 둘 다 접속해 있을 때만 전해집니다
import { isCode } from './social.js?v=12';

const $ = id => document.getElementById(id);
const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text; // 남이 보낸 글은 항상 글자로만 표시
  if (cls) n.className = cls;
  return n;
};
const clean = v => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
const newId = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(36)).join('').slice(0, 16);
const pause = ms => new Promise(r => setTimeout(r, ms));

// app = { busy(), notice(text), ask(text), join(code), duel(buddy, status) }
export function createFriends({ net, social, user, app }) {
  let talking = null, online = false;
  const sending = new Set();

  const profile = () => user()?.profile;
  const buddies = () => profile()?.buddies ?? [];
  const find = code => buddies().find(b => b.code === code);
  const isFriend = code => !!find(code);
  const unfriended = code => !!profile()?.unfriended.includes(code);
  const chats = code => profile()?.chats[code] ?? [];
  const nick = () => profile().nick;

  function save(code, name) {
    net.update(p => {
      p.buddies = [...p.buddies.filter(b => b.code !== code), { code, nick: String(name).slice(0, 12) || '친구' }];
      p.unfriended = p.unfriended.filter(c => c !== code);
    });
  }
  const forget = code => net.update(p => { p.unfriended = p.unfriended.filter(c => c !== code); });
  // 내 쪽에서 친구와 대화를 지웁니다
  function drop(code) {
    net.update(p => {
      p.buddies = p.buddies.filter(b => b.code !== code);
      delete p.chats[code];
      if (p.unread) delete p.unread[code];
    });
    if (talking === code) closeChat();
    render(false);
    badge();
  }
  // 친구 끊기: 상대가 접속해 있으면 바로, 아니면 다음에 만날 때 알립니다
  async function remove(code) {
    net.update(p => { p.unfriended = [...p.unfriended.filter(c => c !== code), code]; });
    drop(code);
    await tellGone(code);
  }
  async function tellGone(code) {
    const reply = await social.send(code, { kind: 'unfriend', nick: nick() });
    if (reply?.ok && unfriended(code)) forget(code);
  }
  async function ping(code) {
    const reply = await social.send(code, { kind: 'ping', nick: nick() });
    if (reply?.unfriended && isFriend(code)) drop(code);
    return reply;
  }
  // 접속했을 때: 끊은 것을 알리고, 끊긴 것을 확인하고, 밀린 메시지를 보냅니다
  async function sync() {
    if (!profile()) return;
    for (const code of [...profile().unfriended]) await tellGone(code);
    await Promise.all(buddies().map(async b => { if (await ping(b.code)) deliver(b.code); }));
  }

  // ── 받기 ──
  async function onMessage(from, m) {
    if (!profile()) return { ok: false };
    if (m.kind === 'ping') return { ok: true, nick: nick(), busy: app.busy(), unfriended: unfriended(from) };
    if (m.kind === 'unfriend') {
      if (isFriend(from)) drop(from);
      return { ok: true };
    }
    if (m.kind === 'request') {
      const ok = isFriend(from) || await app.ask(`${m.nick}님의 친구 요청`);
      if (ok) { save(from, m.nick); render(false); }
      return { ok, nick: nick() };
    }
    if (unfriended(from)) return { ok: false, unfriended: true };
    const friend = find(from);
    if (!friend) return { ok: false }; // 친구가 아닌 사람의 신청과 메시지는 받지 않습니다
    if (m.kind === 'chat') {
      const text = clean(m.text);
      if (!text) return { ok: false };
      if (!chats(from).some(x => !x.me && x.id === m.id)) {
        net.update(p => {
          (p.chats[from] ??= []).push({ id: m.id, me: false, t: text, at: Date.now() });
          if (talking !== from) (p.unread ??= {})[from] = (p.unread?.[from] || 0) + 1;
        });
        if (talking === from) renderChat();
        else { app.notice(`${friend.nick}: ${text.slice(0, 40)}`); render(false); badge(); }
      }
      return { ok: true };
    }
    if (m.kind === 'challenge' || m.kind === 'invite') {
      if (!/^[A-Z0-9]{4}$/.test(m.room)) return { ok: false };
      const ok = await app.ask(`${friend.nick}님의 ${m.kind === 'invite' ? '방 초대' : '1:1 신청'}`);
      if (ok) setTimeout(() => app.join(m.room), 100);
      return { ok, nick: nick() };
    }
    return { ok: false };
  }

  // ── 보내기 ──
  async function add(raw) {
    const code = String(raw).trim().toUpperCase();
    if (!isCode(code)) return '코드는 8자리입니다';
    if (code === social.code) return '내 코드입니다';
    if (isFriend(code)) return '이미 친구입니다';
    const reply = await social.send(code, { kind: 'request', nick: nick() }, 30000);
    if (!reply) return '지금 접속해 있지 않습니다';
    if (!reply.ok) return '거절되었습니다';
    save(code, reply.nick);
    render(false);
    return '친구가 되었습니다';
  }
  async function invite(buddy, room) {
    const reply = await social.send(buddy.code, { kind: 'invite', nick: nick(), room }, 30000);
    if (reply?.unfriended) { drop(buddy.code); return '친구 아님'; }
    return !reply ? '접속 안 함' : reply.ok ? '수락함' : '거절함';
  }
  // 아직 못 보낸 메시지를 순서대로 보냅니다
  async function deliver(code) {
    if (sending.has(code)) return;
    sending.add(code);
    let slow = 0;
    for (;;) {
      const m = chats(code).find(x => x.me && x.wait);
      if (!m) break;
      const reply = await social.send(code, { kind: 'chat', nick: nick(), text: m.t, id: m.id });
      if (reply?.unfriended) { drop(code); break; }
      if (reply?.slow && slow++ < 5) { await pause(300); continue; }
      if (!reply?.ok) break;
      net.update(p => { const x = p.chats[code]?.find(y => y.me && y.id === m.id); if (x) delete x.wait; });
      if (talking === code) renderChat();
    }
    sending.delete(code);
    if (talking === code) renderChat();
  }

  // ── 메시지 창 ──
  function renderChat() {
    const friend = find(talking);
    if (!friend) return;
    $('dmName').textContent = friend.nick;
    $('dmState').textContent = online ? '접속 중' : '오프라인. 보낸 메시지는 상대가 접속하면 전해집니다';
    $('dmState').className = online ? 'online' : '';
    const time = at => new Date(at).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' });
    const list = chats(talking).map(m => {
      const row = el('div', null, m.me ? 'bubble mine' : 'bubble');
      row.append(el('span', m.t), el('small', m.wait ? '전송 대기' : time(m.at)));
      return row;
    });
    $('dmLog').replaceChildren(...(list.length ? list : [el('p', '첫 메시지를 보내 보세요.', 'note')]));
    $('dmLog').scrollTop = 1e6;
  }
  async function check() {
    const code = talking;
    if (!code) return;
    const reply = await ping(code);
    if (talking !== code) return;
    online = !!reply;
    renderChat();
    if (reply) deliver(code);
  }
  let watch = null;
  function openChat(code) {
    talking = code;
    online = false;
    net.update(p => { if (p.unread) delete p.unread[code]; });
    $('dm').hidden = false;
    renderChat();
    render(false);
    badge();
    check();
    clearInterval(watch);
    watch = setInterval(check, 8000);
  }
  function closeChat() {
    talking = null;
    clearInterval(watch);
    $('dm').hidden = true;
    $('dmInput').blur();
  }
  $('dmClose').onclick = closeChat;
  $('dmForm').onsubmit = e => {
    e.preventDefault();
    const text = clean($('dmInput').value), code = talking;
    if (!text || !code) return;
    $('dmInput').value = '';
    net.update(p => { (p.chats[code] ??= []).push({ id: newId(), me: true, t: text, at: Date.now(), wait: true }); });
    renderChat();
    deliver(code);
  };

  // ── 목록 ──
  function badge() {
    const n = Object.values(profile()?.unread ?? {}).reduce((a, b) => a + b, 0);
    $('friendBadge').textContent = n || '';
    $('friendBadge').hidden = !n;
  }
  function render(checkOnline = true) {
    if (!profile()) return;
    $('friendList').replaceChildren(...buddies().map(b => {
      const row = el('div', null, 'entry'), text = el('div'), status = el('small', checkOnline ? '접속 확인 중…' : '');
      text.append(el('b', b.nick), status);
      const unread = profile().unread?.[b.code];
      const talk = el('button', unread ? `메시지 ${unread}` : '메시지', unread ? 'new' : '');
      talk.onclick = () => openChat(b.code);
      const duel = el('button', '1:1 신청', 'duel');
      duel.onclick = () => app.duel(b, status);
      const del = el('button', '끊기');
      del.onclick = () => { if (confirm(`${b.nick}님과 친구를 끊을까요? 대화도 지워지고, 상대의 목록에서도 사라집니다.`)) remove(b.code); };
      row.append(text, talk, duel, del);
      if (checkOnline) ping(b.code).then(r => {
        status.textContent = r ? (r.busy ? '게임 중' : '접속 중') : '오프라인';
        status.className = r ? 'online' : '';
        if (r) deliver(b.code);
      });
      return row;
    }));
    if (!buddies().length) $('friendList').append(el('p', '아직 친구가 없습니다. 친구의 코드를 넣거나, 게임 중 메뉴에서 추가하세요.', 'note'));
    badge();
  }

  return { buddies, isFriend, add, invite, onMessage, render, sync, badge, closeChat };
}
