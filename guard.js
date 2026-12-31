// 상대가 "너를 맞혔다"고 보낸 내용을 내 기기에서 한 번 더 확인합니다.
// 무기 위력·연사 속도·거리·벽을 벗어난 공격은 무시합니다.
import { ITEMS } from './data.js?v=7';

const finite3 = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const maxDamage = w => (w.melee ? w.dmg * 2 * 1.5 : w.dmg * (w.pellets || 1) * (w.scope ? 2 : 1.6)) + 1;

export function createGuard(canSee, canPierce = canSee) {
  const tokens = new Map(), threw = new Map(), trail = [];
  // 정해진 간격보다 자주 오면 거절. 통신이 몰려 올 수 있어 여유를 둡니다
  function paced(key, gap, burst) {
    const t = performance.now(), b = tokens.get(key) ?? { n: burst, t };
    b.n = Math.min(burst, b.n + (t - b.t) / (gap * 1000));
    b.t = t;
    tokens.set(key, b);
    if (b.n < 1) return false;
    b.n--;
    return true;
  }
  return {
    paced,
    // 최근 내 위치. 지연 때문에 방금 벽 뒤로 숨은 경우는 인정합니다
    track(pos) {
      const t = performance.now();
      trail.push({ p: [...pos], t });
      while (trail.length && t - trail[0].t > 700) trail.shift();
    },
    shot(e, hit, sender, me) {
      const w = ITEMS[e.w];
      if (!w || w.slot === 'util' || !sender || !finite3(e.o) || !finite3(e.e)) return false;
      if (!paced(`${e.from}:${e.w}`, w.gap * .7, 6)) return false;
      if (dist(e.o, [sender.pos[0], sender.pos[1] + 1.4, sender.pos[2]]) > 7) return false; // 엉뚱한 곳에서 쏨
      if (!hit) return true;
      if (!Number.isFinite(hit.dmg) || hit.dmg < 0 || hit.dmg > maxDamage(w)) return false;
      const reach = w.melee ? w.range + 3.5 : w.range ? w.range + 6 : 110;
      if (dist(sender.pos, me.pos) > reach) return false;
      const see = w.pierce ? canPierce : canSee;
      return [...trail.map(x => x.p), me.pos].some(p => [.5, 1.1, 1.6].some(h => see(e.o, [p[0], p[1] + h, p[2]])));
    },
    noteThrow(from) {
      if (!paced(`${from}:throw`, .5, 2)) return false;
      threw.set(from, performance.now());
      return true;
    },
    boom(e, hit, me) {
      if (!finite3(e.p) || performance.now() - (threw.get(e.from) ?? -1e9) > 5000 || !paced(`${e.from}:boom`, .5, 2)) return false;
      return !hit || (Number.isFinite(hit.dmg) && hit.dmg >= 0 && hit.dmg <= 121 && dist(e.p, me.pos) < 9);
    },
  };
}
