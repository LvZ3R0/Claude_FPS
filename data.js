// 게임의 수치와 지도. 밸런스를 바꾸고 싶으면 여기를 고치면 됩니다.
export const ROUND = 180;
export const SHIELD_MS = 3000; // 데스매치에서 출격한 직후의 보호막
export const REFLECT = .5;     // 거울병이 되돌리는 비율. 나머지는 거울병이 받습니다
export const START_COINS = 500;
// 유령의 은신: heal = 초당 회복, speed = 이속 배율, near = 적이 이 거리(m) 안에 와야 아주 희미하게 보임
export const STEALTH = { heal: 5, speed: 1.25, near: 2.5 };
export const PRACTICE = .5;    // 봇 연습에서 얻는 것(경험치·코인·해금·미션)은 온라인의 절반
// 연속 처치 보상 배율: 첫 처치 1배, 이어질 때마다 0.25씩 올라 5연속부터 2배. 죽으면 처음부터
export const streakBonus = n => Math.min(2, 1 + .25 * (Math.max(1, n) - 1));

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

  // 살 수 없고 조건을 채우면 계속 쓸 수 있게 해금되는 무기 (봇 연습은 절반으로 셉니다)
  minigun:  { slot: 'primary', special: { stat: 'dmg', need: 8000, label: '피해' }, name: '미니건', price: 0, level: 1, dmg: 10, gap: .05, mag: 150, reload: 4.2, spread: .032, bloom: 0, recoil: .005, spinUp: .5, zoom: 1.2, auto: true, speed: .8, desc: '0.5초 돌린 뒤 발사. 계속 쏴도 더 퍼지지 않습니다' },
  railgun:  { slot: 'primary', special: { stat: 'shards', need: 8, label: '조각' }, name: '레일건', price: 0, level: 1, dmg: 85, gap: 1.3, mag: 4, reload: 2.6, spread: .018, recoil: .055, charge: .4, pierce: true, zoom: 2, desc: '0.4초 모아 쏩니다. 얇은 벽 하나를 뚫습니다' },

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
    passive: '헤드샷 추가 피해 없음', desc: '2.5초 동안 총알 피해의 절반만 받고, 나머지 절반을 쏜 사람에게 되돌립니다', style: '받아치는 타이밍을 즐기는 분', beats: 'hunter', loses: 'berserker', why: '위치를 알고 쏜 총알이 되돌아갑니다' },
  hunter: { name: '사냥꾼', hp: 95, speed: 1, color: [.3, .68, .33], ability: '탐지 파동', icon: 'scan', cd: 18, time: 4,
    passive: '체력이 절반 이하인 적이 벽 너머로 보임', desc: '4초 동안 모든 적이 보입니다. 은신도 드러납니다', style: '추적해서 마무리하는 분', beats: 'ghost', loses: 'mirror', why: '탐지 파동이 은신을 벗깁니다' },
  ghost: { name: '유령', hp: 80, speed: 1.08, color: [.58, .42, .85], ability: '은신', icon: 'ghost', cd: 16, time: 5,
    passive: '앉아서 가만히 있으면 투명', desc: '5초 동안 투명해집니다. 은신 중에는 체력이 차고 빨라집니다. 공격하면 풀립니다', style: '숨어 있다가 뒤를 치는 분', beats: 'acrobat', loses: 'hunter', why: '보이지 않으면 뛰어도 피하기 어렵습니다' },
};

export const xpFor = lv => 150 * lv * (lv - 1);
export const levelOf = xp => Math.floor((1 + Math.sqrt(1 + 8 * xp / 300)) / 2);

// ── 드롭 아이템: 그 판에서만 쓰고 사라집니다 ──
// use = 한 번 쓰는 소모품, head·body·feet = 장비, weapon = 무기
export const DROPS = {
  bandage: { type: 'use', name: '붕대', max: 3, desc: '체력 35 회복' },
  medkit:  { type: 'use', name: '구급상자', max: 2, desc: '체력 70 회복' },
  drink:   { type: 'use', name: '에너지 음료', max: 2, desc: '8초 동안 25% 빨라짐' },
  frag:    { type: 'use', name: '수류탄', max: 3, desc: '터지면 주변에 큰 피해' },
  smoke:   { type: 'use', name: '연막탄', max: 3, desc: '10초 동안 시야를 가림' },
  flash:   { type: 'use', name: '섬광탄', max: 3, desc: '바라본 사람의 눈을 가림' },
  helmet:  { type: 'head', name: '헬멧', uses: 3, desc: '헤드샷 피해 40% 감소, 3번까지' },
  vest:    { type: 'body', name: '방탄조끼', points: 60, desc: '피해의 40%를 대신 받음, 합계 60까지' },
  boots:   { type: 'feet', name: '질주화', desc: '이동 속도 12% 증가' },
  springs: { type: 'feet', name: '도약화', desc: '점프가 높아짐' },
  shard:   { type: 'shard', name: '조각', desc: '모으면 레일건 해금' },
  shotgun: { type: 'weapon', name: '산탄총' }, sniper: { type: 'weapon', name: '저격총' }, lmg: { type: 'weapon', name: '중기관총' },
  revolver: { type: 'weapon', name: '리볼버' }, katana: { type: 'weapon', name: '카타나' }, hammer: { type: 'weapon', name: '전투 망치' },
};
// 나오는 비율 (클수록 자주). 무기는 바닥에 나오지 않습니다: 상점에서 사거나 조건을 채워 받습니다
export const LOOT_TABLE = [['bandage', 20], ['medkit', 7], ['drink', 9], ['frag', 9], ['smoke', 6], ['flash', 6], ['helmet', 8], ['vest', 8],
  ['boots', 5], ['springs', 5]];
// 조각은 맵 가운데 단 위에 하나씩 나옵니다. first = 경기 시작 뒤, every = 누가 먹은 뒤 (ms), perMatch = 한 사람이 한 판에 먹는 한도
export const SHARD = { at: [0, 1.1, -2.2], first: 20000, every: 40000, perMatch: 2 };

// ── 지도: [중심x, 중심z, 가로, 높이, 세로, 색] ──
export const HALF = 34; // 담장까지의 거리
const STONE = [.72, .64, .56], WOOD = [.78, .54, .29], RED = [.82, .34, .28], BLUE = [.25, .47, .74], TEAL = [.19, .62, .6], SAND = [.83, .7, .45], PURPLE = [.5, .4, .68];
const stairs = (x, z, dx, dz, n, w, color) => Array.from({ length: n }, (_, i) => [x + dx * i, z + dz * i, dz ? w : 1.2, .55 * (i + 1), dx ? w : 1.2, color]);
export const MAP = [
  [0, -34.5, 70, 5, 1, STONE], [0, 34.5, 70, 5, 1, STONE], [-34.5, 0, 1, 5, 68, STONE], [34.5, 0, 1, 5, 68, STONE],
  // 가운데
  [0, 0, 6, 1.1, 6, STONE], [0, 0, 1.4, 3.6, 1.4, RED],
  [-10, -10, 2.4, 1.1, 2.4, WOOD], [10, 10, 2.4, 1.1, 2.4, WOOD], [-10, 10, 2.4, 2.4, 2.4, WOOD], [10, -10, 2.4, 2.4, 2.4, WOOD],
  [-7.8, -10, 1.8, .55, 1.8, WOOD], [7.8, 10, 1.8, .55, 1.8, WOOD],
  [0, -12, 8, 2.6, 1, BLUE], [0, 12, 8, 2.6, 1, BLUE], [-13, 0, 1, 2.6, 8, TEAL], [13, 0, 1, 2.6, 8, TEAL],
  [-17, -15, 3, 1.1, 1, WOOD], [17, 15, 3, 1.1, 1, WOOD], [15, -17, 1, 2.6, 3, BLUE], [-15, 17, 1, 2.6, 3, BLUE],
  // 북쪽: 계단으로 올라가는 망루
  [0, -28, 10, 2.2, 5, SAND], ...stairs(-8.6, -28, 1.2, 0, 3, 3, WOOD), ...stairs(8.6, -28, -1.2, 0, 3, 3, WOOD),
  [0, -25.8, 6, 3.1, .5, SAND], [-12, -22, 6, 2.6, 1, BLUE], [12, -22, 6, 2.6, 1, BLUE],
  // 남쪽: 상자 미로
  [-9, 24, 1, 2.6, 7, PURPLE], [0, 28, 8, 2.6, 1, PURPLE], [9, 24, 1, 2.6, 7, PURPLE], [-4, 23, 2, 1.1, 2, WOOD], [4, 23, 2, 1.1, 2, WOOD], [0, 20, 2.4, .55, 2.4, WOOD],
  // 서쪽: 탑
  [-28, 0, 5, 2.75, 5, TEAL], ...stairs(-28, 7.3, 0, -1.2, 5, 2.6, WOOD), [-24, -9, 1, 2.6, 6, TEAL], [-24, 14, 6, 2.6, 1, TEAL],
  // 동쪽: 컨테이너
  [25, -6, 3, 2.6, 8, RED], [25, 7, 3, 2.6, 8, BLUE], [29, 1, 3, 1.1, 2, WOOD], [21, 0, 2, .55, 2, WOOD], [25, -15, 6, 1.1, 1.5, SAND], [25, 16, 6, 1.1, 1.5, SAND],
  // 모서리
  [-25, -25, 5, 2.6, 1, BLUE], [-27.5, -22.5, 1, 2.6, 4, BLUE], [25, 25, 5, 2.6, 1, RED], [27.5, 22.5, 1, 2.6, 4, RED],
  [-24, 26, 3, 1.1, 3, WOOD], [24, -26, 3, 1.1, 3, WOOD], [-19, 29, 2.4, 2.4, 2.4, WOOD], [19, -29, 2.4, 2.4, 2.4, WOOD],
].map(([x, z, w, h, d, color]) => ({ min: [x - w / 2, 0, z - d / 2], max: [x + w / 2, h, z + d / 2], color, wood: color === WOOD }));
export const SPAWNS = [[-30, -30], [30, 30], [-30, 30], [30, -30], [0, -18], [0, 17], [-18, 0], [17.5, 0], [-31, 10], [31, -10], [-14, -30], [14, 30]];
// 2:2 팀전의 출발점 (라운드마다 두 팀이 자리를 바꿉니다)
export const TEAM_SPAWNS = [[[-30, -6], [-30, 6], [-31, -10], [-31, 10]], [[30, 6], [30, -6], [31, 10], [31, -10]]];
// 좁아지는 구역: 라운드 시작 from초부터 to초까지 담장 안쪽으로 줄어듭니다 (half = 중심에서 경계까지)
export const ZONE = { from: 35, to: 70, half: 9, dps: 8 };
// 아이템이 놓이는 자리 [x, y, z]
export const LOOT_SPOTS = [
  [0, 1.1, 2.2], [-5, 0, -5], [5, 0, 5], [-16, 0, 6], [16, 0, -6], [0, 0, -16], [0, 0, 15],
  [0, 2.2, -28], [-18, 0, -27], [18, 0, -22], [0, 0, 31], [-6, 0, 26], [6, 0, 26],
  [-28, 2.75, 0], [-31, 0, -14], [-20, 0, 20], [29, 0, -3], [22, 0, 11], [-30, 0, -30], [30, 0, 30], [-27, 0, 29], [27, 0, -29],
];

// 개발자 도구 콘솔에서 수치를 바꾸지 못하게 얼립니다
const freeze = o => { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };
[SLOTS, ITEMS, CLASSES, DROPS, LOOT_TABLE, MAP, SPAWNS, TEAM_SPAWNS, ZONE, LOOT_SPOTS, SHARD, STEALTH].forEach(freeze);
