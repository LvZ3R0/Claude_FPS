// 그 판에서만 쓰는 아이템 칸과 장비
import { ITEMS, DROPS } from './data.js?v=10';

export const BAG_SIZE = 3; // 소모품 칸. 자리는 고정이라 누르던 곳이 바뀌지 않습니다
export const newGear = util => ({
  bag: [{ k: util, n: ITEMS[util].count, found: 0 }, null, null], // found = 주워서 얻은 개수 (죽으면 떨어뜨림)
  sel: 0, head: 0, body: 0, feet: null, weapons: {},
});
export const selected = inv => inv.bag[inv.sel] ?? inv.bag.find(Boolean) ?? null;
export function cycle(inv) {
  for (let i = 1; i <= BAG_SIZE; i++) {
    const j = (inv.sel + i) % BAG_SIZE;
    if (inv.bag[j]) { inv.sel = j; return; }
  }
}

// 'auto' = 밟으면 바로 줍기, 'ask' = 줍기 버튼, null = 못 줍기
export function canTake(inv, k, guns, wantShard = false) {
  const d = DROPS[k];
  if (!d) return null;
  if (d.type === 'shard') return wantShard ? 'auto' : null;
  if (d.type === 'use') {
    const e = inv.bag.find(x => x?.k === k);
    if (e) return e.n < d.max ? 'auto' : null;
    return inv.bag.includes(null) ? 'auto' : 'ask'; // 꽉 차면 눌러서 바꿉니다
  }
  if (d.type === 'head') return inv.head < d.uses ? 'auto' : null;
  if (d.type === 'body') return inv.body < d.points ? 'auto' : null;
  if (d.type === 'feet') return !inv.feet ? 'auto' : inv.feet !== k ? 'ask' : null;
  return guns.some(g => g.id === k) ? null : 'ask';
}

// 소모품과 장비를 넣습니다. 바꾸면서 빠진 것들을 돌려줍니다
export function equip(inv, k) {
  const d = DROPS[k];
  if (d.type === 'use') {
    const e = inv.bag.find(x => x?.k === k);
    if (e) {
      if (e.n < d.max) { e.n++; e.found++; }
      return [];
    }
    let i = inv.bag.indexOf(null), dropped = [];
    if (i < 0) { // 마지막에 쓴 칸과 바꿉니다
      i = inv.sel;
      dropped = Array(inv.bag[i].found).fill(inv.bag[i].k);
    }
    inv.bag[i] = { k, n: 1, found: 1 };
    return dropped;
  }
  if (d.type === 'head') inv.head = d.uses;
  else if (d.type === 'body') inv.body = d.points;
  else if (d.type === 'feet') {
    const old = inv.feet;
    inv.feet = k;
    return old ? [old] : [];
  }
  return [];
}

export function spend(inv, i) {
  const e = inv.bag[i];
  if (!e) return;
  e.n--;
  e.found = Math.min(e.found, e.n);
  if (e.n <= 0) inv.bag[i] = null;
}

// 죽었을 때 떨어뜨릴 것
export function spoils(inv) {
  const out = [];
  for (const e of inv.bag) for (let i = 0; i < (e?.found ?? 0); i++) out.push(e.k);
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
