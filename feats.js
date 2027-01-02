// 도전 과제, 칭호, 전적 기록. 목표와 보상을 바꾸고 싶으면 여기를 고치면 됩니다
import { CLASSES, ITEMS, CAMOS, MASTERY } from './data.js?v=12';

// goals = 단계별 목표, titles = 그 단계를 채우면 얻는 칭호 (null = 코인만)
// best = 쌓는 것이 아니라 가장 높았던 기록
export const CHALLENGES = {
  kills:   { name: '처치', goals: [10, 100, 500], titles: ['신병', '베테랑', '전쟁 기계'] },
  heads:   { name: '헤드샷 처치', goals: [5, 50, 200], titles: [null, '명사수', '백발백중'] },
  melee:   { name: '근접 무기로 처치', goals: [5, 30, 120], titles: [null, '칼잡이', '검귀'] },
  boom:    { name: '폭발·불길로 처치', goals: [3, 20, 80], titles: [null, '폭파 전문가', '불꽃놀이 장인'] },
  slide:   { name: '슬라이딩 중 처치', goals: [3, 20, 80], titles: ['미끄럼틀', '미끄럼 장인', '빙판의 지배자'] },
  air:     { name: '공중에서 처치', goals: [3, 20, 80], titles: [null, '공중전 에이스', '중력 무시'] },
  long:    { name: '25m 밖에서 총으로 처치', goals: [3, 20, 80], titles: [null, '매의 눈', '천리안'] },
  streak:  { name: '최고 연속 처치', best: true, goals: [3, 5, 10], titles: [null, '무쌍', '전설'] },
  multi:   { name: '4초 안에 이어서 처치', goals: [1, 10, 50], titles: [null, '연쇄 반응', '싹쓸이'] },
  revenge: { name: '나를 쓰러뜨린 상대에게 복수', goals: [3, 15, 60], titles: [null, '뒤끝 있음', '반드시 갚는다'] },
  wins:    { name: '경기 승리', goals: [1, 15, 60], titles: ['첫 승', '승부사', '챔피언'] },
  matches: { name: '경기 끝까지 하기', goals: [5, 30, 120], titles: [null, '단골', '터줏대감'] },
  slid:    { name: '슬라이딩한 거리 (m)', goals: [300, 3000, 15000], titles: [null, '썰매 선수', '멈추지 않는 자'] },
  classes: { name: '처치해 본 클래스 수', best: true, goals: [3, 6, 9], titles: [null, '다재다능', '팔방미인'] },
  wave:    { name: '생존 모드에서 넘긴 웨이브', best: true, goals: [5, 10, 20], titles: ['생존자', '철벽', '불사신'] },
};
export const TIER_COINS = [100, 300, 1000];
const TITLES = Object.fromEntries(Object.entries(CHALLENGES).flatMap(([key, c]) => c.titles.map((t, i) => t && [`${key}${i}`, t]).filter(Boolean)));
export const titleName = id => (Object.hasOwn(TITLES, id) ? TITLES[id] : '');

const COUNTERS = [...Object.keys(CHALLENGES).filter(k => k !== 'classes'), 'shots', 'hits', 'top']; // top = 화면에 보여 줄 실제 최고 연속 (AI 비율 적용 안 함)
const quarters = v => (Number.isFinite(v) && v > 0 ? Math.round(v * 4) / 4 : 0);
// 무기 숙련도를 쌓는 무기 (유틸은 제외)
export const masterable = id => Object.hasOwn(ITEMS, id) && ITEMS[id].slot !== 'util';
export const masteryTier = (stats, id) => MASTERY.goals.filter(g => (stats.gun[id] || 0) >= g).length;
// 그 무기에 지금 쓸 수 있는 무늬: 숙련으로 얻은 것 + 산 것
export const camosFor = (profile, id) => Object.keys(CAMOS).filter(k => (CAMOS[k].tier ? masteryTier(profile.stats, id) >= CAMOS[k].tier : profile.camos.includes(k)));

export function cleanStats(raw) {
  const out = Object.fromEntries(COUNTERS.map(k => [k, quarters(raw?.[k])]));
  out.cls = [...new Set(Array.isArray(raw?.cls) ? raw.cls : [])].filter(id => Object.hasOwn(CLASSES, id));
  out.gun = Object.fromEntries(Object.entries(raw?.gun ?? {}).filter(([id]) => masterable(id)).map(([id, n]) => [id, quarters(n)]));
  return out;
}
export const valueOf = (stats, key) => (key === 'classes' ? stats.cls.length : stats[key]);
export const tierOf = (stats, key) => CHALLENGES[key].goals.filter(g => valueOf(stats, key) >= g).length;
export const earnedTitles = stats => Object.keys(TITLES).filter(id => {
  const key = id.slice(0, -1);
  return tierOf(stats, key) > +id.slice(-1);
});

// 기록을 더하고, 이번에 넘은 단계를 돌려줍니다 (보상 코인은 바로 지급)
export function progress(profile, deltas) {
  const s = profile.stats, keys = Object.keys(CHALLENGES);
  const before = keys.map(k => tierOf(s, k));
  const mastered = [];
  for (const [id, n] of Object.entries(deltas.gun ?? {})) {
    if (!masterable(id) || !(n > 0)) continue;
    const from = masteryTier(s, id);
    s.gun[id] = quarters((s.gun[id] || 0) + n);
    for (let tier = from; tier < masteryTier(s, id); tier++) {
      profile.coins += MASTERY.coins[tier];
      mastered.push({ name: `${ITEMS[id].name} 숙련`, goal: MASTERY.goals[tier], coins: MASTERY.coins[tier], camo: CAMOS[MASTERY.camos[tier]].name });
    }
  }
  for (const [k, n] of Object.entries(deltas)) {
    if (k === 'cls') s.cls = [...new Set([...s.cls, ...n])].filter(id => Object.hasOwn(CLASSES, id));
    else if (COUNTERS.includes(k) && n > 0) s[k] = CHALLENGES[k]?.best || k === 'top' ? Math.max(s[k], quarters(n)) : quarters(s[k] + n);
  }
  return mastered.concat(keys.flatMap((k, i) => {
    const c = CHALLENGES[k], done = [];
    for (let tier = before[i]; tier < tierOf(s, k); tier++) {
      profile.coins += TIER_COINS[tier];
      done.push({ name: c.name, goal: c.goals[tier], coins: TIER_COINS[tier], title: c.titles[tier] });
    }
    return done;
  }));
}
