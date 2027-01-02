// 게임의 수치와 지도. 밸런스를 바꾸고 싶으면 여기를 고치면 됩니다.
export const ROUND = 180;
export const SHIELD_MS = 3000; // 데스매치에서 출격한 직후의 보호막
export const REFLECT = .5;     // 거울병이 되돌리는 비율. 나머지는 거울병이 받습니다
export const START_COINS = 500;
// 유령의 은신: heal = 초당 회복, speed = 이속 배율, near = 적이 이 거리(m) 안에 와야 아주 희미하게 보임
export const STEALTH = { heal: 5, speed: 1.25, near: 2.5 };
// 연속 처치 보상 배율: 첫 처치 1배, 이어질 때마다 0.25씩 올라 5연속부터 2배. 죽으면 처음부터
export const streakBonus = n => Math.min(2, 1 + .25 * (Math.max(1, n) - 1));

export const SLOTS = { primary: '주무기', secondary: '보조무기', melee: '근접', util: '유틸' };

export const ITEMS = {
  rifle:    { slot: 'primary', name: '돌격소총', price: 0, level: 1, dmg: 22, gap: .11, mag: 30, reload: 1.9, spread: .012, recoil: .014, zoom: 1.5, auto: true, desc: '어느 거리에서나 무난합니다' },
  smg:      { slot: 'primary', name: '기관단총', price: 400, level: 1, dmg: 15, gap: .07, mag: 35, reload: 1.5, spread: .024, recoil: .01, zoom: 1.3, auto: true, speed: 1.08, desc: '가볍고 빠릅니다' },
  shotgun:  { slot: 'primary', name: '산탄총', price: 700, level: 2, dmg: 12, pellets: 8, gap: .8, mag: 6, reload: 2.2, spread: .065, recoil: .055, zoom: 1.15, range: 22, desc: '가까이에서 한 방' },
  sniper:   { slot: 'primary', name: '저격총', price: 1500, level: 4, dmg: 85, gap: 1.25, mag: 5, reload: 2.6, spread: .06, recoil: .07, zoom: 4, scope: true, desc: '조준경으로 멀리서' },
  lmg:      { slot: 'primary', name: '중기관총', price: 2000, level: 6, dmg: 20, gap: .09, mag: 80, reload: 3.8, spread: .022, recoil: .013, zoom: 1.35, auto: true, speed: .86, desc: '탄이 많고 무겁습니다' },
  burst:    { slot: 'primary', name: '점사 소총', price: 1200, level: 3, dmg: 26, burst: 3, burstGap: .065, gap: .42, mag: 30, reload: 2, spread: .008, recoil: .013, zoom: 1.7, desc: '한 번 누르면 3발이 나갑니다. 정확합니다' },
  dmr:      { slot: 'primary', name: '지정사수 소총', price: 1700, level: 5, dmg: 44, head: 1.8, gap: .26, mag: 12, reload: 2.3, spread: .009, recoil: .032, zoom: 2.4, desc: '누를 때마다 한 발. 먼 거리에 강합니다' },
  flamer:   { slot: 'primary', name: '화염방사기', price: 2200, level: 7, dmg: 4, head: 1, pellets: 3, gap: .08, mag: 120, reload: 3.4, spread: .12, bloom: 0, recoil: .002, range: 9, heat: 50, cool: 2, zoom: 1.1, auto: true, speed: .95, desc: '9m 안을 태웁니다. 계속 쏘면 과열됩니다' },
  launcher: { slot: 'primary', name: '유탄 발사기', price: 3500, level: 8, dmg: 90, projectile: 34, radius: 4.5, gap: .9, mag: 4, reload: 3.2, spread: .01, recoil: .06, zoom: 1.2, speed: .9, desc: '부딪히면 터집니다. 가까이 쏘면 나도 다칩니다' },

  pistol:   { slot: 'secondary', name: '권총', price: 0, level: 1, dmg: 24, gap: .2, mag: 12, reload: 1.1, spread: .012, recoil: .018, zoom: 1.25, speed: 1.05, desc: '빠른 장전' },
  revolver: { slot: 'secondary', name: '리볼버', price: 600, level: 2, dmg: 48, gap: .45, mag: 6, reload: 1.9, spread: .008, recoil: .045, zoom: 1.4, speed: 1.05, desc: '강한 한 발' },
  autopistol: { slot: 'secondary', name: '기관권총', price: 900, level: 3, dmg: 13, gap: .065, mag: 22, reload: 1.4, spread: .032, recoil: .011, zoom: 1.2, auto: true, speed: 1.05, desc: '권총 자리에 넣는 연사 무기' },
  sawed:    { slot: 'secondary', name: '쌍열 산탄총', price: 1100, level: 6, dmg: 9, pellets: 8, gap: .22, mag: 2, reload: 1.6, spread: .095, recoil: .07, zoom: 1.1, range: 14, speed: 1.05, desc: '두 발을 빠르게. 코앞에서 강합니다' },

  knife:    { slot: 'melee', name: '단검', price: 0, level: 1, dmg: 55, gap: .42, range: 2.3, melee: true, speed: 1.15, desc: '가장 빠릅니다. 뒤에서 치면 2배' },
  katana:   { slot: 'melee', name: '카타나', price: 900, level: 3, dmg: 70, gap: .55, range: 3.1, melee: true, speed: 1.1, desc: '긴 사거리. 뒤에서 치면 2배' },
  hammer:   { slot: 'melee', name: '전투 망치', price: 1200, level: 5, dmg: 110, gap: 1.0, range: 2.7, melee: true, desc: '느리지만 대부분 한 방' },
  spear:    { slot: 'melee', name: '창', price: 1600, level: 6, dmg: 65, gap: .68, range: 4.3, melee: true, speed: 1.05, desc: '가장 긴 근접 무기. 뒤에서 치면 2배' },

  // 살 수 없고 조건을 채우면 계속 쓸 수 있게 해금되는 무기 (봇 연습은 AI 난이도의 reward 비율로 셉니다)
  minigun:  { slot: 'primary', special: { stat: 'dmg', need: 8000, label: '피해' }, name: '미니건', price: 0, level: 1, dmg: 10, head: 1.3, gap: .06, mag: 150, reload: 4.5, spread: .034, bloom: 0, recoil: .005, spinUp: .8, heat: 45, cool: 2.5, fireSlow: .6, zoom: 1.2, auto: true, speed: .8, desc: '0.8초 돌린 뒤 발사. 45발 쏘면 과열되고, 쏘는 동안 느려집니다' },
  railgun:  { slot: 'primary', special: { stat: 'shards', need: 8, label: '조각' }, name: '레일건', price: 0, level: 1, dmg: 85, gap: 1.3, mag: 4, reload: 2.6, spread: .018, recoil: .055, charge: .4, pierce: true, zoom: 2, desc: '0.4초 모아 쏩니다. 얇은 벽 하나를 뚫습니다' },

  frag:     { slot: 'util', name: '수류탄', price: 0, level: 1, count: 2, desc: '터지면 주변에 큰 피해' },
  smoke:    { slot: 'util', name: '연막탄', price: 300, level: 1, count: 2, desc: '10초 동안 시야를 가립니다' },
  flash:    { slot: 'util', name: '섬광탄', price: 400, level: 1, count: 2, desc: '바라본 사람의 눈을 가립니다' },
  medkit:   { slot: 'util', name: '구급상자', price: 500, level: 2, count: 1, desc: '체력 70 즉시 회복' },
  molotov:  { slot: 'util', name: '화염병', price: 500, level: 2, count: 2, desc: '깨진 자리에 6초 동안 불길이 남습니다' },
  mine:     { slot: 'util', name: '감지 지뢰', price: 600, level: 3, count: 2, desc: '발밑에 설치. 적이 다가오면 터집니다' },
  wall:     { slot: 'util', name: '휴대 방벽', price: 600, level: 2, count: 2, desc: '눈앞에 8초 동안 벽을 세웁니다' },
};
export const FIRE = { radius: 3.2, time: 6, dps: 22 };
export const MINE = { radius: 2.4, arm: 1000, limit: 2, max: 90 };
export const WALL = { time: 8, width: 3.2, height: 2.2, thick: .35, ahead: 1.6 };
export const WAVE = { radius: 7, dmg: 25, push: 17, slow: 2000, factor: .55 };
export const HOOK = { reach: 28, speed: 24, time: .9 };
// 슬라이딩: time = 지속(초), drag = 줄어드는 빠르기(작을수록 멀리), boost = 시작할 때 속도 배율, max = 최고 속도, rest = 끝난 뒤 다시 쓰기까지(초)
export const SLIDE = { time: 1, drag: .85, boost: 1.5, max: 14, rest: .5 };
// 관성: accel = 땅에서 속도가 붙는 빠르기, brake = 손을 뗐을 때 멈추는 빠르기 (작을수록 더 미끄러짐), air = 공중에서 방향을 바꾸는 힘
export const MOVE = { accel: 8.5, brake: 7, air: 2.5, airMax: 14 };
export const REWIND = 3500; // 시간술사가 되돌아가는 시간 (ms)

// 광전사가 덜 받는 총알·폭발 피해. 광폭화 중 35%, 근접 무기를 들고 있으면 20%
export const armorOf = (cls, weapon, raging) => (cls !== 'berserker' ? 1 : raging ? .65 : ITEMS[weapon]?.melee ? .8 : 1);

// AI 난이도: acc = 명중 배율, dmg = 한 발 피해, gap = 발사 간격(초), react = 발견하고 쏘기까지(ms)
// reward = AI 를 상대로 얻는 것(경험치·코인·해금·미션·도전 과제)의 비율. 1 = 사람 상대와 같음
export const BOT_LEVELS = {
  easy:   { name: '쉬움', reward: .5, acc: .7, dmg: 7, gap: [.6, 1.1], react: 950, pace: 3 },
  normal: { name: '보통', reward: .75, acc: 1, dmg: 10, gap: [.45, .9], react: 650, pace: 3.3 },
  hard:   { name: '어려움', reward: 1, acc: 1.3, dmg: 13, gap: [.32, .62], react: 380, pace: 3.8 },
};

// 상성: 곡예사 → 설계자 → 광전사 → 거울병 → 사냥꾼 → 유령 → 시간술사 → 충격술사 → 갈고리꾼 → 곡예사 (화살표 앞이 유리)
// 피해 배율이 아니라 능력의 성질에서 생기는 상성입니다
export const CLASSES = {
  acrobat: { name: '곡예사', hp: 90, speed: 1.06, color: [.16, .76, .74], ability: '공중 대시', icon: 'dash', cd: 6,
    passive: '2단 점프', desc: '보던 방향이나 이동 방향으로 돌진합니다. 공중에서도 됩니다', style: '뛰어다니며 빈틈을 노리는 분', beats: 'builder', loses: 'grappler', why: '2단 점프로 발판 위까지 따라갑니다' },
  builder: { name: '설계자', hp: 100, speed: 1, color: [.96, .66, .14], ability: '공중 발판', icon: 'pad', cd: 10, time: 9,
    passive: '폭발 피해 절반', desc: '발밑에 발판을 만들어 올라섭니다. 총알도 막아줍니다', style: '높은 곳에서 판을 짜는 분', beats: 'berserker', loses: 'acrobat', why: '보통 점프로는 발판에 닿지 않습니다' },
  berserker: { name: '광전사', hp: 130, speed: 1.02, color: [.86, .24, .22], ability: '광폭화', icon: 'rage', cd: 12, time: 6,
    passive: '근접 무기를 들면 12% 빨라지고 피해 20% 감소. 처치하면 체력 50 회복', desc: '6초 동안 35% 빨라지고 피해를 35% 덜 받습니다. 근접 공격이 8m 앞의 적에게 달려들며 피해 1.5배', style: '일단 붙고 보는 분', beats: 'mirror', loses: 'builder', why: '근접 공격은 반사되지 않습니다' },
  mirror: { name: '거울병', hp: 115, speed: .93, color: [.45, .62, .95], ability: '반사막', icon: 'mirror', cd: 14, time: 2.5,
    passive: '헤드샷 추가 피해 없음', desc: '2.5초 동안 총알 피해의 절반만 받고, 나머지 절반을 쏜 사람에게 되돌립니다', style: '받아치는 타이밍을 즐기는 분', beats: 'hunter', loses: 'berserker', why: '위치를 알고 쏜 총알이 되돌아갑니다' },
  hunter: { name: '사냥꾼', hp: 95, speed: 1, color: [.3, .68, .33], ability: '탐지 파동', icon: 'scan', cd: 18, time: 4,
    passive: '체력이 절반 이하인 적이 벽 너머로 보임', desc: '4초 동안 모든 적이 보입니다. 은신도 드러납니다', style: '추적해서 마무리하는 분', beats: 'ghost', loses: 'mirror', why: '탐지 파동이 은신을 벗깁니다' },
  ghost: { name: '유령', hp: 80, speed: 1.08, color: [.58, .42, .85], ability: '은신', icon: 'ghost', cd: 16, time: 5,
    passive: '앉아서 가만히 있으면 투명', desc: '5초 동안 투명해집니다. 은신 중에는 체력이 차고 빨라집니다. 공격하면 풀립니다', style: '숨어 있다가 뒤를 치는 분', beats: 'chrono', loses: 'hunter', why: '뒤에서 치면 되감을 틈이 없습니다' },
  chrono: { name: '시간술사', hp: 90, speed: 1, color: [.93, .45, .72], ability: '되감기', icon: 'rewind', cd: 14,
    passive: '장전이 30% 빠름', desc: '3.5초 전에 있던 자리로, 그때의 체력으로 돌아갑니다', style: '치고 빠지는 분', beats: 'shock', loses: 'ghost', why: '밀려나도 되감아 원래 자리로 돌아옵니다' },
  shock: { name: '충격술사', hp: 105, speed: 1, color: [.22, .34, .72], ability: '충격파', icon: 'wave', cd: 13,
    passive: '섬광탄에 눈이 멀지 않음', desc: '주변 7m의 적에게 25 피해를 주고 밀쳐낸 뒤 2초 동안 느리게 만듭니다. 은신도 풀립니다', style: '달려드는 적을 받아내는 분', beats: 'grappler', loses: 'chrono', why: '날아오는 순간 튕겨 냅니다' },
  grappler: { name: '갈고리꾼', hp: 100, speed: 1.02, color: [.66, .7, .76], ability: '갈고리', icon: 'hook', cd: 8,
    passive: '무기를 2배 빨리 꺼냄', desc: '조준한 벽이나 바닥(28m 안)에 갈고리를 걸고 날아갑니다', style: '지형을 타고 다니는 분', beats: 'acrobat', loses: 'shock', why: '더 멀리, 더 높이 따라붙습니다' },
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
  molotov: { type: 'use', name: '화염병', max: 2, desc: '6초 동안 불길' },
  mine:    { type: 'use', name: '감지 지뢰', max: 2, desc: '적이 다가오면 터짐' },
  wall:    { type: 'use', name: '휴대 방벽', max: 2, desc: '8초 동안 벽' },
  helmet:  { type: 'head', name: '헬멧', uses: 3, desc: '헤드샷 피해 40% 감소, 3번까지' },
  vest:    { type: 'body', name: '방탄조끼', points: 60, desc: '피해의 40%를 대신 받음, 합계 60까지' },
  boots:   { type: 'feet', name: '질주화', desc: '이동 속도 12% 증가' },
  springs: { type: 'feet', name: '도약화', desc: '점프가 높아짐' },
  shard:   { type: 'shard', name: '조각', desc: '모으면 레일건 해금' },
  shotgun: { type: 'weapon', name: '산탄총' }, sniper: { type: 'weapon', name: '저격총' }, lmg: { type: 'weapon', name: '중기관총' },
  revolver: { type: 'weapon', name: '리볼버' }, katana: { type: 'weapon', name: '카타나' }, hammer: { type: 'weapon', name: '전투 망치' },
  burst: { type: 'weapon', name: '점사 소총' }, dmr: { type: 'weapon', name: '지정사수 소총' }, flamer: { type: 'weapon', name: '화염방사기' }, launcher: { type: 'weapon', name: '유탄 발사기' },
  autopistol: { type: 'weapon', name: '기관권총' }, sawed: { type: 'weapon', name: '쌍열 산탄총' }, spear: { type: 'weapon', name: '창' },
};
// 나오는 비율 (클수록 자주). 무기는 바닥에 나오지 않습니다: 상점에서 사거나 조건을 채워 받습니다
export const LOOT_TABLE = [['bandage', 18], ['medkit', 7], ['drink', 8], ['frag', 7], ['smoke', 5], ['flash', 5], ['molotov', 5], ['mine', 5], ['wall', 6],
  ['helmet', 7], ['vest', 7], ['boots', 5], ['springs', 5]];
// 조각은 맵 가운데(각 맵의 shard 자리)에 하나씩 나옵니다. first = 경기 시작 뒤, every = 누가 먹은 뒤 (ms), perMatch = 한 사람이 한 판에 먹는 한도
export const SHARD = { first: 20000, every: 40000, perMatch: 2 };

// ── 지도: 상자 하나 = [중심x, 중심z, 가로, 높이, 세로, 색] ──
export const HALF = 34; // 담장까지의 거리 (모든 맵이 같습니다)
const STONE = [.72, .64, .56], WOOD = [.78, .54, .29], RED = [.82, .34, .28], BLUE = [.25, .47, .74], TEAL = [.19, .62, .6], SAND = [.83, .7, .45], PURPLE = [.5, .4, .68];
const IRON = [.36, .39, .46], RUST = [.7, .42, .26], MOSS = [.46, .56, .36], CLAY = [.86, .66, .44], PALE = [.9, .82, .64];
const stairs = (x, z, dx, dz, n, w, color) => Array.from({ length: n }, (_, i) => [x + dx * i, z + dz * i, dz ? w : 1.2, .55 * (i + 1), dx ? w : 1.2, color]);
const walls = color => [[0, -34.5, 70, 5, 1, color], [0, 34.5, 70, 5, 1, color], [-34.5, 0, 1, 5, 68, color], [34.5, 0, 1, 5, 68, color]];
// 가운데를 기준으로 180도 돌린 짝을 함께 놓아 양쪽이 공평하게 합니다
const mirrored = list => list.flatMap(([x, z, w, h, d, c, c2]) => [[x, z, w, h, d, c], [-x, -z, w, h, d, c2 ?? c]]);
const solid = list => list.map(([x, z, w, h, d, color]) => ({ min: [x - w / 2, 0, z - d / 2], max: [x + w / 2, h, z + d / 2], color, wood: color === WOOD }));
const pair = points => points.flatMap(([x, y, z]) => [[x, y, z], [-x, y, -z]]);

export const MAPS = {
  yard: {
    name: '마을 광장', desc: '계단 망루와 상자 미로가 있는 기본 맵', ground: [.62, .53, .47], skyline: [.36, .3, .48],
    boxes: solid([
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
    ]),
    spawns: [[-30, -30], [30, 30], [-30, 30], [30, -30], [0, -18], [0, 17], [-18, 0], [17.5, 0], [-31, 10], [31, -10], [-14, -30], [14, 30]],
    teamSpawns: [[[-30, -6], [-30, 6], [-31, -10], [-31, 10]], [[30, 6], [30, -6], [31, 10], [31, -10]]],
    shard: [0, 1.1, -2.2],
    loot: [
      [0, 1.1, 2.2], [-5, 0, -5], [5, 0, 5], [-16, 0, 6], [16, 0, -6], [0, 0, -16], [0, 0, 15],
      [0, 2.2, -28], [-18, 0, -27], [18, 0, -22], [0, 0, 31], [-6, 0, 26], [6, 0, 26],
      [-28, 2.75, 0], [-31, 0, -14], [-20, 0, 20], [29, 0, -3], [22, 0, 11], [-30, 0, -30], [30, 0, 30], [-27, 0, 29], [27, 0, -29],
    ],
  },
  dock: {
    name: '컨테이너 부두', desc: '긴 골목 세 개. 컨테이너 위로 올라갈 수 있습니다', ground: [.47, .5, .56], skyline: [.24, .3, .46],
    boxes: solid([
      ...walls(IRON),
      [0, 0, 5, 1.1, 5, IRON],
      ...mirrored([
        [-23, -11, 9, 2.6, 2.6, RED, BLUE], [-6, -11, 8, 2.6, 2.6, TEAL, RUST], [12, -11, 10, 2.6, 2.6, BLUE, RED],
        [-6, -11, 2.6, 5.2, 2.6, RUST, TEAL], ...stairs(-14.2, -11, 1.2, 0, 4, 2.6, WOOD),
        [-20, 22, 2.6, 2.6, 8, RUST, TEAL], [-8, -4, 2, 1.1, 2, WOOD], [-18, 1, 2.6, 1.1, 2.6, WOOD], [0, -22, 3, 1.1, 3, WOOD],
        [-28, 0, 4, 2.2, 14, IRON], ...stairs(-28, -10, 0, 1.2, 3, 4, WOOD), ...stairs(-28, 10, 0, -1.2, 3, 4, WOOD),
        [-10, -27, 7, 2.6, 1, PURPLE], [13, -24, 1, 2.6, 7, RUST], [7, -3, 1, 2.6, 6, IRON], [24, -29, 2.4, 2.4, 2.4, WOOD],
      ]),
    ]),
    spawns: pair([[-30, 0, -30], [-30, 0, 30], [-3, 0, -30], [-31, 0, -15], [-17, 0, -20], [-31, 0, 17]]).map(([x, , z]) => [x, z]),
    teamSpawns: [[[-31, -20], [-31, -24], [-31, -28], [-27, -24]], [[31, 20], [31, 24], [31, 28], [27, 24]]],
    shard: [0, 1.1, 0],
    loot: pair([[-4, 0, -5], [-18, 0, -5], [-28, 2.2, -3], [0, 0, -16], [-14, 0, -17], [-23, 0, -30], [8, 0, -30], [17, 0, -18], [-15, 0, 5], [-27, 0, 27], [-10, 0, -24]]),
  },
  ruins: {
    name: '사막 유적', desc: '기둥과 낮은 담. 가운데 계단 제단이 높습니다', ground: [.86, .72, .5], skyline: [.66, .45, .34],
    boxes: solid([
      ...walls(CLAY),
      [0, 0, 11, .55, 11, PALE], [0, 0, 8, 1.1, 8, CLAY], [0, 0, 5, 1.65, 5, PALE],
      ...mirrored([
        [-11, -11, 1.8, 4.2, 1.8, PALE], [11, -11, 1.8, 4.2, 1.8, PALE], [-20, -5, 1.6, 4.2, 1.6, CLAY], [-20, 8, 1.6, 4.2, 1.6, CLAY],
        [0, -16, 11, 1.1, 1.2, CLAY], [-16, 0, 1.2, 1.1, 9, CLAY],
        [-21, -20, 11, 2.6, 1, SAND], [-27, -14, 1, 2.6, 8, SAND], [-8, -25, 1, 2.6, 8, SAND], [10, -22, 7, 2.6, 1, MOSS],
        [-24, 24, 8, 2.2, 8, SAND], ...stairs(-24, 17, 0, 1.2, 3, 3, PALE), [-20.2, 24, .6, 3.2, 8, CLAY],
        [-12, 9, 2.4, 1.1, 2.4, MOSS], [-4, 26, 3, 2.4, 3, CLAY], [-31, 2, 2, 1.1, 2, PALE], [14, -30, 2.4, 2.4, 2.4, PALE],
      ]),
    ]),
    spawns: pair([[-30, 0, -30], [-31, 0, 31], [0, 0, -30], [-31, 0, -5], [-14, 0, -30], [-16, 0, 16]]).map(([x, , z]) => [x, z]),
    teamSpawns: [[[-31, -6], [-31, 6], [-31, 10], [-28, 0]], [[31, 6], [31, -6], [31, -10], [28, 0]]],
    shard: [0, 1.65, 0],
    loot: pair([[0, 0, -12], [-9, 0, 0], [-24, 2.2, 24], [-23, 0, -26], [-14, 0, -6], [-4, 0, -22], [7, 0, -28], [18, 0, -16], [-28, 0, 12], [-10, 0, 20], [-24, 0, -10]]),
  },
};
export const mapOf = id => MAPS[Object.hasOwn(MAPS, id) ? id : 'yard'];

// 좁아지는 구역: 라운드 시작 from초부터 to초까지 담장 안쪽으로 줄어듭니다 (half = 중심에서 경계까지)
export const ZONE = { from: 35, to: 70, half: 9, dps: 8 };
// ── 무기 숙련도: 무기별 처치 수. 단계를 넘길 때마다 코인과 그 무기 전용 무늬 ──
export const MASTERY = { goals: [10, 40, 100, 250], coins: [50, 150, 300, 600], camos: ['forest', 'crimson', 'neon', 'gold'] };
// 무늬: body = 몸통, metal = 쇠, dark = 어두운 부분. tier = 숙련 단계로 얻음, price = 코인으로 사면 모든 무기에 쓸 수 있음
export const CAMOS = {
  forest:   { name: '숲', tier: 1, body: [.36, .5, .24], metal: [.5, .56, .4], dark: [.2, .27, .14] },
  crimson:  { name: '진홍', tier: 2, body: [.72, .14, .2], metal: [.55, .5, .52], dark: [.3, .07, .1] },
  neon:     { name: '네온', tier: 3, body: [.1, .95, .85], metal: [.95, .25, .8], dark: [.12, .1, .3] },
  gold:     { name: '황금', tier: 4, body: [.98, .75, .16], metal: [1, .9, .48], dark: [.56, .38, .06] },
  sakura:   { name: '벚꽃', price: 1500, body: [1, .68, .8], metal: [1, .9, .93], dark: [.6, .32, .45] },
  ocean:    { name: '심해', price: 2500, body: [.14, .38, .78], metal: [.45, .85, .92], dark: [.05, .12, .32] },
  lava:     { name: '용암', price: 4000, body: [.98, .42, .06], metal: [1, .78, .15], dark: [.2, .05, .04] },
  obsidian: { name: '흑요석', price: 7000, body: [.13, .1, .18], metal: [.62, .42, .92], dark: [.05, .03, .08] },
  rainbow:  { name: '무지개', price: 15000, rainbow: true, body: [1, .4, .4], metal: [.4, 1, .6], dark: [.3, .3, .8] },
};

// ── 생존 모드 ──
// rest = 웨이브 사이 쉬는 시간(초), boss = 몇 웨이브마다 보스, reward = 처치 보상 배율(적이 많이 나와서 낮춥니다), clear = 웨이브를 넘길 때의 보상(웨이브 번호를 곱함)
export const SURVIVAL = { first: 5, rest: 12, boss: 5, reward: .4, clear: { xp: 20, coins: 12 } };
// 웨이브 사이에 하나를 고릅니다. 같은 것을 또 고르면 쌓입니다
export const PERKS = {
  dmg:    { name: '화력', desc: '주는 피해 +15%' },
  head:   { name: '정밀', desc: '헤드샷 피해 +25%' },
  hp:     { name: '튼튼함', desc: '최대 체력 +25, 전부 회복' },
  armor:  { name: '방어', desc: '받는 피해 -10%' },
  speed:  { name: '날쌘 발', desc: '이동 속도 +8%' },
  reload: { name: '빠른 손', desc: '장전 시간 -20%' },
  mag:    { name: '대용량 탄창', desc: '탄창 +30%' },
  leech:  { name: '흡수', desc: '처치할 때 체력 +10' },
  cd:     { name: '집중', desc: '어빌리티 대기 시간 -20%' },
  life:   { name: '예비 목숨', desc: '쓰러져도 한 번 더 일어섭니다' },
};

// 개발자 도구 콘솔에서 수치를 바꾸지 못하게 얼립니다
const freeze = o => { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };
[SLOTS, ITEMS, CLASSES, DROPS, LOOT_TABLE, MAPS, ZONE, SHARD, STEALTH, FIRE, MINE, WALL, WAVE, HOOK, BOT_LEVELS, SLIDE, MOVE, MASTERY, CAMOS, SURVIVAL, PERKS].forEach(freeze);
