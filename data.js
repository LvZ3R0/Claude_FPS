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

export const CLASSES = {
  assault: { name: '돌격병', hp: 100, speed: 1, color: [.95, .55, .16], ability: '대시', icon: 'dash', cd: 6, desc: '보던 방향이나 이동 방향으로 순식간에 돌진' },
  guard:   { name: '방패병', hp: 130, speed: .9, color: [.3, .52, .92], ability: '방어막', icon: 'shield', cd: 18, time: 4, desc: '4초 동안 받는 피해 70% 감소' },
  scout:   { name: '정찰병', hp: 85, speed: 1.12, color: [.2, .75, .5], ability: '레이더', icon: 'scan', cd: 20, time: 4, desc: '4초 동안 벽 너머의 적이 보임' },
  medic:   { name: '의무병', hp: 100, speed: 1, color: [.92, .9, .95], ability: '재생', icon: 'heal', cd: 16, desc: '3초에 걸쳐 체력 60 회복' },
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
