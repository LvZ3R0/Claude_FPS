// 심판: 아이템이 놓이고 주워지는 것, 경기의 시작·라운드·끝, 팀, 리매치를 판정합니다.
// 온라인에서는 방장의 기기에서만 돌아가고, 결과를 모두에게 알려 줍니다.
import { DROPS, LOOT_TABLE, SHARD, ROUND, SURVIVAL, mapOf } from './data.js?v=12';

export const WIN_SCORE = 5, ROUND_LIMIT = 90;
const COUNT_MS = 3000, END_MS = 6000, OVER_MS = 10000, RESPAWN_MS = 25000, DROP_MS = 30000;
const total = LOOT_TABLE.reduce((a, [, w]) => a + w, 0);
function roll() {
  let r = Math.random() * total;
  for (const [k, w] of LOOT_TABLE) if ((r -= w) < 0) return k;
  return LOOT_TABLE[0][0];
}
export const emptyMatch = (game = 0) => ({ phase: 'wait', game, round: 0, scores: {}, until: 0, winner: null, roster: [], teams: {}, seats: [], votes: [], wave: 0, left: 0 });
// 한 웨이브에 나오는 AI 수. 사람이 많으면 더 나옵니다
export const waveSize = (wave, humans) => Math.round((4 + wave * 2) * (.6 + .4 * Math.max(1, humans)));
export const isBot = id => String(id).startsWith('bot'); // AI 의 아이디는 bot0, bot1…
// 점수를 함께 쌓는 편. 팀전이면 팀, 아니면 각자
export const sideOf = (mode, match, id) => (mode === 'team' ? `t${match?.teams[id] ?? 0}` : id);

// solo = 혼자 하는 봇 연습, map = 맵 이름, teams = 대기방에서 정한 팀
export function createReferee(mode, saved, { solo = false, map, teams } = {}) {
  const { loot: LOOT_SPOTS, shard: SHARD_AT } = mapOf(map);
  // wave = 생존 모드: 모두 한편이고 AI 웨이브를 버팁니다
  const rounds = mode === 'round' || mode === 'team', need = rounds ? 2 : 1; // 시작에 필요한 인원
  let loot = Array.isArray(saved?.loot) ? saved.loot.map(x => ({ ...x })) : [];
  let match = saved?.match ? structuredClone(saved.match) : { ...emptyMatch(), teams: { ...teams } };
  let nextId = loot.reduce((a, x) => Math.max(a, x.id), 0) + 1;
  let changed = true;
  const spotAt = LOOT_SPOTS.map(() => 0); // 다시 나올 시각
  const ledger = new Map(); // 플레이어가 주운 것만 다시 떨어뜨릴 수 있습니다

  const add = (k, p, spot = -1, until = 0) => { loot.push({ id: nextId++, k, p, spot, until }); changed = true; };
  let shardAt = 0; // 다음 조각이 나올 시각 (0 = 이미 맵에 있음)
  function resetLoot() {
    loot = loot.filter(x => x.k === 'shard'); // 조각은 라운드가 바뀌어도 남습니다
    ledger.clear();
    LOOT_SPOTS.forEach((p, i) => { spotAt[i] = 0; add(roll(), [...p], i); });
  }
  function resetShard() {
    loot = loot.filter(x => x.k !== 'shard');
    shardAt = Date.now() + SHARD.first;
    changed = true;
  }
  if (!saved) { resetShard(); resetLoot(); }
  else {
    LOOT_SPOTS.forEach((_, i) => { if (!loot.some(x => x.spot === i)) spotAt[i] = Date.now() + RESPAWN_MS; });
    if (!loot.some(x => x.k === 'shard')) shardAt = Date.now() + SHARD.every;
  }

  function phase(name, ms, now) { match.phase = name; match.until = now + ms; changed = true; }

  // 새로 들어온 사람은 인원이 적은 팀으로
  function assignTeams(list) {
    if (mode !== 'team') return;
    const size = [0, 0], fresh = [];
    for (const p of list) match.teams[p.id] === undefined ? fresh.push(p.id) : size[match.teams[p.id]]++;
    for (const id of fresh) {
      const t = size[0] <= size[1] ? 0 : 1;
      match.teams[id] = t;
      size[t]++;
      changed = true;
    }
  }
  // 한 팀이 비었거나, 대기방에서 정하지 않았는데 치우쳤으면 맞춥니다
  function balance(list) {
    if (mode !== 'team') return;
    for (;;) {
      const team = [0, 1].map(t => list.filter(p => match.teams[p.id] === t));
      const big = team[0].length >= team[1].length ? 0 : 1;
      if (team[big].length - team[1 - big].length < 2 || (teams && team[1 - big].length)) return;
      match.teams[team[big].at(-1).id] = 1 - big;
    }
  }

  function startRound(now) {
    match.round++;
    match.winner = null;
    match.roster = [];
    resetLoot();
    phase('count', COUNT_MS, now);
  }
  function startGame(now, list) {
    match = { ...emptyMatch(match.game + 1), teams: match.teams };
    balance(list);
    resetShard();
    if (rounds) return startRound(now);
    if (mode === 'wave') return nextWave(now, SURVIVAL.first);
    resetLoot();
    phase('live', ROUND * 1000, now);
  }
  function nextWave(now, rest) {
    match.wave++;
    match.left = 0;
    resetLoot();
    phase('count', rest * 1000, now);
  }
  function waitAgain() {
    match = { ...emptyMatch(match.game), teams: match.teams };
    changed = true;
  }
  function finish(now, list) {
    match.seats = list.map(p => p.id);
    match.votes = [];
    phase('over', OVER_MS, now);
  }

  // 생존 모드의 진행. here = 사람만
  function survive(now, here) {
    if (!here.length) return;
    if (match.phase === 'wait') startGame(now, here);
    else if (match.phase === 'count') {
      if (now < match.until) return;
      match.roster = here.map(p => p.id);
      match.left = waveSize(match.wave, here.length);
      phase('live', 0, now); // 시간 제한이 없으므로 until 은 시작한 때
    } else if (match.phase === 'live') {
      if (match.left <= 0) return nextWave(now, SURVIVAL.rest);
      if (now < match.until + 1500) return; // 모두의 상태가 도착할 시간
      const fighters = here.filter(p => match.roster.includes(p.id));
      if (!fighters.some(p => p.alive)) finish(now, here);
    } else {
      const seated = here.filter(p => match.seats.includes(p.id));
      if (seated.length && seated.every(p => match.votes.includes(p.id))) startGame(now, here);
    }
  }
  function advance(now, here) {
    if (mode === 'wave') return survive(now, here.filter(p => !isBot(p.id)));
    const n = here.length;
    assignTeams(here);
    if ((match.phase === 'count' || (rounds && match.phase === 'live')) && n < need) return waitAgain(); // 상대가 모두 나감
    if (match.phase === 'wait') {
      if (n >= need) startGame(now, here);
    } else if (match.phase === 'count') {
      if (now >= match.until) { match.roster = here.map(p => p.id); phase('live', ROUND_LIMIT * 1000, now); }
    } else if (match.phase === 'live') {
      if (!rounds) { if (now >= match.until) finish(now, here); return; }
      if (now < match.until - ROUND_LIMIT * 1000 + 1200) return; // 모두의 상태가 도착할 시간
      const inRound = here.filter(p => match.roster.includes(p.id)), alive = inRound.filter(p => p.alive);
      const side = p => sideOf(mode, match, p.id);
      const sides = new Set(alive.map(side));
      if (sides.size > 1 && now < match.until) return;
      const hp = [...sides].map(s => [s, alive.filter(p => side(p) === s).reduce((a, p) => a + p.hp, 0)]).sort((a, b) => b[1] - a[1]); // 시간이 다 되면 남은 체력이 많은 편
      const winner = hp.length && (hp.length === 1 || hp[0][1] > hp[1][1]) ? hp[0][0] : null;
      match.winner = winner;
      if (winner) match.scores[winner] = (match.scores[winner] || 0) + 1;
      phase('end', END_MS, now);
    } else if (match.phase === 'end') {
      if (now < match.until) return;
      if (match.winner && match.scores[match.winner] >= WIN_SCORE) finish(now, here);
      else if (n >= need) startRound(now);
      else waitAgain();
    } else { // 경기 끝: 사람이 모두 리매치를 누르면 다시. 아니면 방장이 대기방으로 돌립니다
      const seated = here.filter(p => !isBot(p.id) && match.seats.includes(p.id));
      const agreed = seated.filter(p => match.votes.includes(p.id));
      if (agreed.length && agreed.length === seated.length && (solo || n >= need)) startGame(now, here);
    }
  }

  return {
    get state() { return { loot, match }; },
    // players: [{ id, alive, hp, pos }]. 바뀐 것이 있으면 true
    tick(now, players) {
      advance(now, players);
      const t = Date.now(), before = loot.length;
      loot = loot.filter(x => !x.until || x.until > t);
      if (loot.length !== before) changed = true;
      LOOT_SPOTS.forEach((p, i) => {
        if (spotAt[i] && t >= spotAt[i]) { spotAt[i] = 0; add(roll(), [...p], i); }
      });
      // 온라인에서는 둘 이상일 때만 나옵니다 (혼자 방을 열고 모으지 못하게)
      if (shardAt && t >= shardAt && match.phase === 'live' && (solo || players.length >= 2)) { // 사람이든 AI 든
        shardAt = 0;
        add('shard', [...SHARD_AT]);
      }
      const was = changed;
      changed = false;
      return was;
    },
    // AI 하나가 쓰러졌습니다 (생존 모드)
    killed() {
      if (mode !== 'wave' || match.phase !== 'live' || match.left <= 0) return;
      match.left--;
      changed = true;
    },
    vote(id, game) {
      if (match.phase !== 'over' || game !== match.game || match.votes.includes(id)) return;
      match.votes.push(id);
      changed = true;
    },
    take(player, iid) {
      const i = loot.findIndex(x => x.id === iid);
      if (i < 0 || !player?.alive) return null;
      const item = loot[i];
      if (Math.hypot(item.p[0] - player.pos[0], item.p[2] - player.pos[2]) > 4 || Math.abs(item.p[1] - player.pos[1]) > 3) return null;
      loot.splice(i, 1);
      if (item.spot >= 0) spotAt[item.spot] = Date.now() + RESPAWN_MS;
      changed = true;
      if (item.k === 'shard') { // 조각은 떨어뜨릴 수 없습니다
        shardAt = Date.now() + SHARD.every;
        return item.k;
      }
      const bag = ledger.get(player.id) ?? [];
      // 소모품·장비 하나는 여러 번 나눠 떨어뜨릴 수 없습니다
      bag.push(item.k);
      ledger.set(player.id, bag);
      return item.k;
    },
    drop(uid, kinds, pos) {
      const bag = ledger.get(uid);
      if (!bag || !Array.isArray(kinds) || !Array.isArray(pos) || !pos.every(Number.isFinite)) return;
      kinds.slice(0, 12).forEach((k, i) => {
        const at = bag.indexOf(k);
        if (at < 0 || !Object.hasOwn(DROPS, k) || loot.length >= 45) return;
        bag.splice(at, 1);
        const a = i * 2.4, r = i ? .9 : 0;
        add(k, [pos[0] + Math.cos(a) * r, Math.max(0, pos[1]), pos[2] + Math.sin(a) * r], -1, Date.now() + DROP_MS);
      });
    },
  };
}
