// 일일 미션과 조건형 무기 해금. 봇 연습에서 한 것은 PRACTICE 비율로 셉니다
import { ITEMS } from './data.js?v=10';

// 누적 기록을 더하고, 이번에 해금된 무기를 돌려줍니다
export function unlock(profile, stat, n) {
  const before = profile.unlock[stat], after = profile.unlock[stat] = before + n;
  return Object.keys(ITEMS).filter(id => {
    const c = ITEMS[id].special;
    if (c?.stat !== stat || before >= c.need || after < c.need || profile.owned.includes(id)) return false;
    profile.owned.push(id);
    return true;
  });
}
export const MISSIONS = {
  kills: { name: '상대 처치', goal: 8, coins: 120 },
  heads: { name: '헤드샷 처치', goal: 3, coins: 120 },
  dmg: { name: '상대에게 피해 주기', goal: 800, coins: 100 },
  loot: { name: '아이템 줍기', goal: 8, coins: 80 },
  matches: { name: '경기 끝까지 하기', goal: 3, coins: 150 },
  wins: { name: '경기에서 승리', goal: 1, coins: 150 },
};

export const today = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
export function dailyKeys(day) {
  let seed = [...day].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const left = Object.keys(MISSIONS), out = [];
  while (out.length < 3) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    out.push(left.splice((seed >>> 16) % left.length, 1)[0]);
  }
  return out;
}
// 저장된 것이 오늘 것이 아니면 새로 시작합니다
export function daily(profile, day = today()) {
  const d = profile.daily;
  if (d?.day === day && d.prog && Array.isArray(d.done)) return d;
  return { day, prog: {}, done: [] };
}
// 진행을 더하고, 이번에 끝낸 미션을 돌려줍니다 (보상 코인은 바로 지급)
export function advance(profile, deltas, day = today()) {
  const d = daily(profile, day), finished = [];
  for (const k of dailyKeys(day)) {
    if (!(deltas[k] > 0) || d.done.includes(k)) continue;
    d.prog[k] = Math.min(MISSIONS[k].goal, (d.prog[k] || 0) + Math.round(deltas[k] * 4) / 4);
    if (d.prog[k] >= MISSIONS[k].goal) {
      d.done.push(k);
      profile.coins += MISSIONS[k].coins;
      finished.push(MISSIONS[k]);
    }
  }
  profile.daily = d;
  return finished;
}
