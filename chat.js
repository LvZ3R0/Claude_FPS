// 경기 중 채팅
const QUICK = ['ㅎㅇ', '나이스', '한 판 더', 'gg', 'ㅋㅋㅋ', '어디 있어'];
const $ = id => document.getElementById(id);
const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text; // 남이 보낸 글은 항상 글자로만 표시
  if (cls) n.className = cls;
  return n;
};
export const cleanText = v => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);

export function createChat({ send, onClose }) {
  const box = $('chatBox'), input = $('chatInput'), log = $('chatLog');
  let times = [];
  const close = () => {
    if (box.hidden) return;
    box.hidden = true;
    input.blur();
    scrollTo(0, 0);
    onClose();
  };
  const say = raw => {
    const text = cleanText(raw);
    if (!text) return close();
    const t = Date.now();
    times = times.filter(x => t - x < 5000);
    if (times.length >= 4) return add('', '잠시 후에 다시 보내 주세요');
    times.push(t);
    send(text);
    input.value = '';
    close();
  };
  function add(name, text, mine = false) {
    const line = el('div', null, mine ? 'mine' : '');
    if (name) line.append(el('b', name + ' '));
    line.append(cleanText(text));
    log.append(line);
    while (log.children.length > 5) log.firstChild.remove();
    setTimeout(() => line.remove(), 9000);
  }
  $('chatQuick').replaceChildren(...QUICK.map(t => {
    const b = el('button', t);
    b.type = 'button';
    b.onclick = () => say(t);
    return b;
  }));
  $('chatForm').onsubmit = e => { e.preventDefault(); say(input.value); };
  $('chatClose').onclick = close;
  input.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); close(); } });
  return {
    add,
    close,
    get isOpen() { return !box.hidden; },
    open(focus) { box.hidden = false; if (focus) setTimeout(() => input.focus(), 0); },
    clear() { log.replaceChildren(); box.hidden = true; input.value = ''; },
  };
}
