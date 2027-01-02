// 상대가 "너를 맞혔다"고 보낸 내용을 내 기기에서 한 번 더 확인합니다.
// 무기 위력·연사 속도·거리·벽을 벗어난 공격은 무시합니다.
import { ITEMS, MINE } from './data.js?v=12';

const finite3 = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const maxDamage = w => (w.melee ? w.dmg * 2 * 1.5 : w.dmg * (w.pellets || 1) * (w.scope ? 2 : 1.6)) + 1;

// boost = 생존 모드의 강화(화력·정밀)를 감안해 피해 한도를 늘리는 배율 (상대는 AI 뿐입니다)
export function createGuard(canSee, canPierce = canSee, boost = 1) {
  const tokens = new Map(), threw = new Map(), mines = new Map(), trail = [];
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
      if (!paced(`${e.from}:${e.w}`, w.gap / (w.burst || 1) * .7, 6)) return false;
      if (dist(e.o, [sender.pos[0], sender.pos[1] + 1.4, sender.pos[2]]) > 9) return false; // 엉뚱한 곳에서 쏨
      return !hit || this.reaches(e, hit, sender, me, [...trail.map(x => x.p), me.pos]);
    },
    // 그 무기로 그 상대를 맞힐 수 있었는지. spots = 상대가 방금 있던 자리들
    reaches(e, hit, sender, target, spots = [target.pos]) {
      const w = ITEMS[e.w];
      if (!w || w.slot === 'util' || !sender || !finite3(e.o)) return false;
      if (!Number.isFinite(hit.dmg) || hit.dmg < 0 || hit.dmg > maxDamage(w) * boost) return false;
      // 광전사는 달려들며 치므로 거리를 더 넉넉히 봅니다
      const reach = w.melee ? w.range + 3.5 + (sender.cls === 'berserker' ? 8 : 0) : w.range ? w.range + 6 : 110;
      if (dist(sender.pos, target.pos) > reach) return false;
      const see = w.pierce ? canPierce : canSee;
      return spots.some(p => [.5, 1.1, 1.6].some(h => see(e.o, [p[0], p[1] + h, p[2]])));
    },
    noteThrow(from) {
      if (!paced(`${from}:throw`, .5, 2)) return false;
      threw.set(from, performance.now());
      return true;
    },
    boom(e, hit, me) {
      if (!finite3(e.p)) return false;
      if (e.kind === 'mine') { // 놓았다고 알린 지뢰만 터질 수 있습니다
        const list = mines.get(e.from) ?? [], i = list.findIndex(m => dist(m, e.p) < 1.5);
        if (i < 0) return false;
        list.splice(i, 1);
        return !hit || (Number.isFinite(hit.dmg) && hit.dmg >= 0 && hit.dmg <= (MINE.max + 1) * boost && dist(e.p, me.pos) < 8);
      }
      if (performance.now() - (threw.get(e.from) ?? -1e9) > 5000 || !paced(`${e.from}:boom`, .5, 2)) return false;
      return !hit || (Number.isFinite(hit.dmg) && hit.dmg >= 0 && hit.dmg <= 121 * boost && dist(e.p, me.pos) < 9);
    },
    noteMine(from, p) {
      if (!finite3(p) || !paced(`${from}:mine`, 1, 3)) return false;
      const list = mines.get(from) ?? [];
      list.push([...p]);
      mines.set(from, list.slice(-MINE.limit));
      return true;
    },
  };
}
