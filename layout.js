// 터치 버튼 위치와 크기 바꾸기. 가로·세로 화면을 따로 기억합니다
const KEY = 'fps.layout';
const IDS = ['tFire', 'tFire2', 'tAds', 'tJump', 'tCrouch', 'tReload', 'abilityBtn', 'pingBtn', 'slots'];
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const side = () => (innerHeight > innerWidth ? 'tall' : 'wide');
function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
let saved = load();

export function applyLayout() {
  for (const id of IDS) {
    const node = $(id), s = saved[side()]?.[id];
    const ok = s && [s.x, s.y, s.s].every(Number.isFinite);
    Object.assign(node.style, ok
      ? { left: `${clamp(s.x, .02, .98) * 100}%`, top: `${clamp(s.y, .02, .98) * 100}%`, right: 'auto', bottom: 'auto', translate: '-50% -50%', scale: String(clamp(s.s, .6, 1.8)), transform: id === 'slots' ? 'none' : '' }
      : { left: '', top: '', right: '', bottom: '', translate: '', scale: '', transform: '' });
  }
}

let editing = null;
export function openEditor() {
  if (editing) return;
  const restore = ['hud', 'touch', 'pingBtn'].map(id => [id, $(id).hidden]);
  for (const [id] of restore) $(id).hidden = false;
  const filled = $('slots').childElementCount === 0;
  if (filled) $('slots').replaceChildren(...['무기', '무기', '무기', '템', '템', '템'].map((t, i) => Object.assign(document.createElement('button'), { className: i < 3 ? 'slot' : 'slot item', textContent: t })));
  document.body.classList.add('editing');
  $('editor').hidden = false;
  applyLayout();
  let picked = null, drag = null;
  const entry = id => {
    const all = (saved[side()] ??= {});
    if (!all[id]) {
      const r = $(id).getBoundingClientRect();
      all[id] = { x: (r.left + r.width / 2) / innerWidth, y: (r.top + r.height / 2) / innerHeight, s: 1 };
    }
    return all[id];
  };
  const select = id => {
    if (picked) $(picked).classList.remove('picked');
    picked = id;
    if (id) $(id).classList.add('picked');
  };
  const down = e => {
    if (e.target.closest('.tools')) return;
    const hit = IDS.map(id => [id, $(id).getBoundingClientRect()])
      .filter(([, r]) => e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom)
      .sort((a, b) => a[1].width * a[1].height - b[1].width * b[1].height)[0];
    select(hit?.[0] ?? null);
    if (!hit) return;
    $('editor').setPointerCapture(e.pointerId);
    drag = [e.clientX - (hit[1].left + hit[1].width / 2), e.clientY - (hit[1].top + hit[1].height / 2)];
  };
  const moveIt = e => {
    if (!drag || !picked) return;
    const s = entry(picked);
    s.x = clamp((e.clientX - drag[0]) / innerWidth, .02, .98);
    s.y = clamp((e.clientY - drag[1]) / innerHeight, .02, .98);
    applyLayout();
  };
  const up = () => { drag = null; };
  const resize = d => () => {
    if (!picked) return;
    const s = entry(picked);
    s.s = clamp(s.s + d, .6, 1.8);
    applyLayout();
  };
  const close = () => {
    select(null);
    try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch {}
    $('editor').hidden = true;
    document.body.classList.remove('editing');
    if (filled) $('slots').replaceChildren();
    for (const [id, was] of restore) $(id).hidden = was;
    editing = null;
  };
  Object.assign($('editor'), { onpointerdown: down, onpointermove: moveIt, onpointerup: up, onpointercancel: up });
  $('smaller').onclick = resize(-.1);
  $('bigger').onclick = resize(.1);
  $('layoutReset').onclick = () => { select(null); delete saved[side()]; applyLayout(); };
  $('layoutDone').onclick = close;
  editing = { close };
}
export const closeEditor = () => editing?.close();
