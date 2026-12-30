// 그 판에서만 쓰는 가방과 장비
import { ITEMS, DROPS } from './data.js?v=4';

export const BAG_SIZE = 4;
export const newGear = util => ({
  bag: [{ k: util, n: ITEMS[util].count, found: 0 }], // found = 주워서 얻은 개수 (죽으면 떨어뜨림)
  sel: 0, head: 0, body: 0, feet: null, weapons: {},
});
export const selected = inv => inv.bag[inv.sel] ?? null;
export const cycle = inv => { if (inv.bag.length) inv.sel = (inv.sel + 1) % inv.bag.length; };

// 'auto' = 밟으면 바로 줍기, 'ask' = 줍기 버튼, null = 못 줍기
export function canTake(inv, k, guns) {
  const d = DROPS[k];
  if (!d) return null;
  if (d.type === 'use') {
    const e = inv.bag.find(x => x.k === k);
    return (e ? e.n < d.max : inv.bag.length < BAG_SIZE) ? 'auto' : null;
  }
  if (d.type === 'head') return inv.head < d.uses ? 'auto' : null;
  if (d.type === 'body') return inv.body < d.points ? 'auto' : null;
  if (d.type === 'feet') return !inv.feet ? 'auto' : inv.feet !== k ? 'ask' : null;
  return guns.some(g => g.id === k) ? null : 'ask';
}

// 소모품과 장비를 넣습니다. 바꿔 끼우면서 빠진 것을 돌려줍니다
export function equip(inv, k) {
  const d = DROPS[k];
  if (d.type === 'use') {
    const e = inv.bag.find(x => x.k === k);
    if (e) { e.n = Math.min(d.max, e.n + 1); e.found++; }
    else if (inv.bag.length < BAG_SIZE) inv.bag.push({ k, n: 1, found: 1 });
  } else if (d.type === 'head') inv.head = d.uses;
  else if (d.type === 'body') inv.body = d.points;
  else if (d.type === 'feet') {
    const old = inv.feet;
    inv.feet = k;
    return old;
  }
  return null;
}

export function spend(inv) {
  const e = selected(inv);
  if (!e) return;
  e.n--;
  e.found = Math.min(e.found, e.n);
  if (e.n <= 0) {
    inv.bag.splice(inv.sel, 1);
    inv.sel = Math.max(0, Math.min(inv.sel, inv.bag.length - 1));
  }
}

// 죽었을 때 떨어뜨릴 것
export function spoils(inv) {
  const out = [];
  for (const e of inv.bag) for (let i = 0; i < e.found; i++) out.push(e.k);
  if (inv.head) out.push('helmet');
  if (inv.body) out.push('vest');
  if (inv.feet) out.push(inv.feet);
  out.push(...Object.values(inv.weapons));
  return out;
}

// 헬멧과 조끼가 대신 받는 피해
export function absorb(inv, dmg, head) {
  if (head && inv.head > 0) { inv.head--; dmg = Math.round(dmg * .6); }
  if (inv.body > 0) {
    const part = Math.min(inv.body, Math.round(dmg * .4));
    inv.body -= part;
    dmg -= part;
  }
  return dmg;
}

const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text;
  if (cls) n.className = cls;
  return n;
};
const picture = (src, alt) => Object.assign(el('img'), { src, alt, draggable: false });

// 가방 창 그리기
export function renderBag(box, inv, guns, images, { onSelect, onClose }) {
  const worn = [['머리', inv.head ? 'helmet' : null, inv.head ? `${inv.head}번 남음` : ''],
    ['몸', inv.body ? 'vest' : null, inv.body ? `${inv.body} 남음` : ''],
    ['발', inv.feet, '']];
  const slot = (label, id, note) => {
    const b = el('div', null, id ? 'cell' : 'cell empty');
    b.append(el('small', label));
    if (id) b.append(picture(images[id], ''), el('b', DROPS[id]?.name ?? ITEMS[id].name), el('span', note || DROPS[id]?.desc || ''));
    else b.append(el('span', '비어 있음'));
    return b;
  };
  const gear = el('div', null, 'grid');
  gear.append(...worn.map(([l, id, n]) => slot(l, id, n)));
  const items = el('div', null, 'grid items');
  for (let i = 0; i < BAG_SIZE; i++) {
    const e = inv.bag[i];
    const b = el('button', null, e ? (i === inv.sel ? 'cell on' : 'cell') : 'cell empty');
    if (e) {
      b.append(picture(images[e.k], ''), el('b', `${DROPS[e.k].name} ${e.n}개`), el('span', DROPS[e.k].desc));
      b.onclick = () => onSelect(i);
    } else { b.append(el('span', '빈 칸')); b.disabled = true; }
    items.append(b);
  }
  const weapons = el('p', `무기: ${guns.map(g => ITEMS[g.id].name).join(', ')}`, 'note');
  const close = el('button', '닫기');
  close.onclick = onClose;
  box.replaceChildren(el('h2', '가방'), gear, el('p', '소모품. 누르면 유틸 버튼에 올라갑니다', 'note'), items, weapons,
    el('p', '여기 있는 것은 이번 판에서만 쓸 수 있습니다.', 'note'), close);
}
