// 게임의 수치와 지도. 밸런스를 바꾸고 싶으면 여기를 고치면 됩니다.
export const ROUND = 180, BREAK = 10;
export const START_COINS = 500;

export const SLOTS = { primary: '주무기', secondary: '보조무기', melee: '근접', util: '유틸' };

export const ITEMS = {
  rifle:    { slot: 'primary', name: '돌격소총', price: 0, level: 1, dmg: 22, gap: .11, mag: 30, reload: 1.9, spread: .012, recoil: .014, zoom: 1.5, auto: true, desc: '어느 거리에서나 무난합니다' },
  smg:      { slot: 'primary', name: '기관단총', price: 400, level: 1, dmg: 15, gap: .07, mag: 35, reload: 1.5, spread: .024, recoil: .01, zoom: 1.3, auto: true, speed: 1.08, desc: '가볍고 빠릅니다' },
  shotgun:  { slot: 'primary', name: '산탄총', price: 700, level: 2, dmg: 12, pellets: 8, gap: .8, mag: 6, reload: 2.2, spread: .065, recoil: .055, zoom: 1.15, range: 22, desc: '가까이에서 한 방' },
  sniper:   { slot: 'primary', name: '저격총', price: 1500, level: 4, dmg: 85, gap: 1.25, mag: 5, reload: 2.6, spread: .06, recoil: .07, zoom: 4, scope: true, desc: '조준경으로 멀리서' },
  lmg:      { slot: 'primary', name: '중기관총', price: 2000, level: 6, dmg: 20, gap: .09, mag: 80, reload: 3.8, spread: .022, recoil: .013, zoom: 1.35, auto: true, speed: .86, desc: '탄이 많고 무겁습니다' },

  pistol:   { slot: 'secondary', name: '권총', price: 0, level: 1, dmg: 24, gap: .2, mag: 12, reload: 1.1, spread: .012, recoil: .018, zoom: 1.25, speed: 1.05, desc: '빠른 장전' },
  revolver: { slot: 'secondary', name: '리볼버', price: 600, level: 2, dmg: 48, gap: .45, mag: 6, reload: 1.9, spread: .008, recoil: .045, zoom: 1.4, speed: 1.05, desc: '강한 한 발' },

  knife:    { slot: 'melee', name: '단검', price: 0, level: 1, dmg: 55, gap: .42, range: 2.3, melee: true, speed: 1.15, desc: '가장 빠릅니다. 뒤에서 치면 2배' },
  katana:   { slot: 'melee', name: '카타나', price: 900, level: 3, dmg: 70, gap: .55, range: 3.1, melee: true, speed: 1.1, desc: '긴 사거리. 뒤에서 치면 2배' },
  hammer:   { slot: 'melee', name: '전투 망치', price: 1200, level: 5, dmg: 110, gap: 1.0, range: 2.7, melee: true, desc: '느리지만 대부분 한 방' },

  frag:     { slot: 'util', name: '수류탄', price: 0, level: 1, count: 2, desc: '터지면 주변에 큰 피해' },
  smoke:    { slot: 'util', name: '연막탄', price: 300, level: 1, count: 2, desc: '10초 동안 시야를 가립니다' },
  flash:    { slot: 'util', name: '섬광탄', price: 400, level: 1, count: 2, desc: '바라본 사람의 눈을 가립니다' },
  medkit:   { slot: 'util', name: '구급상자', price: 500, level: 2, count: 1, desc: '체력 70 즉시 회복' },
};

// 상성: 곡예사 → 설계자 → 광전사 → 거울병 → 사냥꾼 → 유령 → 곡예사 (화살표 앞이 유리)
// 피해 배율이 아니라 능력의 성질에서 생기는 상성입니다
export const CLASSES = {
  acrobat: { name: '곡예사', hp: 90, speed: 1.06, color: [.16, .76, .74], ability: '공중 대시', icon: 'dash', cd: 6,
    passive: '2단 점프', desc: '보던 방향이나 이동 방향으로 돌진합니다. 공중에서도 됩니다', style: '뛰어다니며 빈틈을 노리는 분', beats: 'builder', loses: 'ghost', why: '2단 점프로 발판 위까지 따라갑니다' },
  builder: { name: '설계자', hp: 100, speed: 1, color: [.96, .66, .14], ability: '공중 발판', icon: 'pad', cd: 10, time: 9,
    passive: '폭발 피해 절반', desc: '발밑에 발판을 만들어 올라섭니다. 총알도 막아줍니다', style: '높은 곳에서 판을 짜는 분', beats: 'berserker', loses: 'acrobat', why: '보통 점프로는 발판에 닿지 않습니다' },
  berserker: { name: '광전사', hp: 120, speed: 1, color: [.86, .24, .22], ability: '광폭화', icon: 'rage', cd: 16, time: 5,
    passive: '처치하면 체력 50 회복', desc: '5초 동안 35% 빨라지고 근접 피해가 1.5배', style: '일단 붙고 보는 분', beats: 'mirror', loses: 'builder', why: '근접 공격은 반사되지 않습니다' },
  mirror: { name: '거울병', hp: 115, speed: .93, color: [.45, .62, .95], ability: '반사막', icon: 'mirror', cd: 14, time: 2.5,
    passive: '헤드샷 추가 피해 없음', desc: '2.5초 동안 총알을 막고, 그 절반을 쏜 사람에게 되돌립니다', style: '받아치는 타이밍을 즐기는 분', beats: 'hunter', loses: 'berserker', why: '위치를 알고 쏜 총알이 되돌아갑니다' },
  hunter: { name: '사냥꾼', hp: 95, speed: 1, color: [.3, .68, .33], ability: '탐지 파동', icon: 'scan', cd: 18, time: 4,
    passive: '체력이 절반 이하인 적이 벽 너머로 보임', desc: '4초 동안 모든 적이 보입니다. 은신도 드러납니다', style: '추적해서 마무리하는 분', beats: 'ghost', loses: 'mirror', why: '탐지 파동이 은신을 벗깁니다' },
  ghost: { name: '유령', hp: 80, speed: 1.08, color: [.58, .42, .85], ability: '은신', icon: 'ghost', cd: 16, time: 5,
    passive: '앉아서 가만히 있으면 투명', desc: '5초 동안 투명해집니다. 공격하면 풀립니다', style: '숨어 있다가 뒤를 치는 분', beats: 'acrobat', loses: 'hunter', why: '보이지 않으면 뛰어도 피하기 어렵습니다' },
};

export const xpFor = lv => 150 * lv * (lv - 1);
export const levelOf = xp => Math.floor((1 + Math.sqrt(1 + 8 * xp / 300)) / 2);

// ── 지도: [중심x, 중심z, 가로, 높이, 세로, 색] ──
const STONE = [.72, .64, .56], WOOD = [.78, .54, .29], RED = [.82, .34, .28], BLUE = [.25, .47, .74], TEAL = [.19, .62, .6];
export const MAP = [
  [0, -21, 43, 4, 1, STONE], [0, 21, 43, 4, 1, STONE], [-21, 0, 1, 4, 41, STONE], [21, 0, 1, 4, 41, STONE],
  [0, 0, 6, 1.1, 6, STONE], [0, 0, 1.4, 3.6, 1.4, RED],
  [-10, -10, 2.4, 1.1, 2.4, WOOD], [10, 10, 2.4, 1.1, 2.4, WOOD], [-10, 10, 2.4, 2.4, 2.4, WOOD], [10, -10, 2.4, 2.4, 2.4, WOOD],
  [-7.8, -10, 1.8, .55, 1.8, WOOD], [7.8, 10, 1.8, .55, 1.8, WOOD],
  [0, -12, 8, 2.6, 1, BLUE], [0, 12, 8, 2.6, 1, BLUE], [-13, 0, 1, 2.6, 8, TEAL], [13, 0, 1, 2.6, 8, TEAL],
  [-17, -15, 3, 1.1, 1, WOOD], [17, 15, 3, 1.1, 1, WOOD], [15, -17, 1, 2.6, 3, BLUE], [-15, 17, 1, 2.6, 3, BLUE],
].map(([x, z, w, h, d, color]) => ({ min: [x - w / 2, 0, z - d / 2], max: [x + w / 2, h, z + d / 2], color, wood: color === WOOD }));
export const SPAWNS = [[-18, -18], [18, 18], [-18, 18], [18, -18], [0, -17], [0, 17], [-17, 0], [17, 0]];
