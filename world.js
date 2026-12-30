// 심판: 아이템이 놓이고 주워지는 것, 5점 내기의 라운드를 판정합니다.
// 온라인에서는 방장의 기기에서만 돌아가고, 결과를 모두에게 알려 줍니다.
import { DROPS, LOOT_TABLE, LOOT_SPOTS } from './data.js?v=4';

export const WIN_SCORE = 5, ROUND_LIMIT = 90;
const COUNT_MS = 3000, END_MS = 3500, OVER_MS = 9000, RESPAWN_MS = 25000, DROP_MS = 30000;
const total = LOOT_TABLE.reduce((a, [, w]) => a + w, 0);
function roll() {
  let r = Math.random() * total;
  for (const [k, w] of LOOT_TABLE) if ((r -= w) < 0) return k;
  return LOOT_TABLE[0][0];
}
const emptyMatch = () => ({ phase: 'wait', round: 0, scores: {}, until: 0, winner: null, roster: [] });

export function createReferee(mode, saved) {
  let loot = Array.isArray(saved?.loot) ? saved.loot.map(x => ({ ...x })) : [];
  let match = saved?.match ? structuredClone(saved.match) : emptyMatch();
  let nextId = loot.reduce((a, x) => Math.max(a, x.id), 0) + 1;
  let changed = true;
  const spotAt = LOOT_SPOTS.map(() => 0); // 다시 나올 시각
  const ledger = new Map(); // 플레이어가 주운 것만 다시 떨어뜨릴 수 있습니다

  const add = (k, p, spot = -1, until = 0) => { loot.push({ id: nextId++, k, p, spot, until }); changed = true; };
  function resetLoot() {
    loot = [];
    ledger.clear();
    LOOT_SPOTS.forEach((p, i) => { spotAt[i] = 0; add(roll(), [...p], i); });
  }
  if (!saved) resetLoot();
  else LOOT_SPOTS.forEach((_, i) => { if (!loot.some(x => x.spot === i)) spotAt[i] = Date.now() + RESPAWN_MS; });

  function phase(name, ms, now) { match.phase = name; match.until = now + ms; changed = true; }
  function startRound(now) {
    match.round++;
    match.winner = null;
    match.roster = [];
    resetLoot();
    phase('count', COUNT_MS, now);
  }
  function restart(now) { match = emptyMatch(); startRound(now); }

  function rounds(now, players) {
    const n = players.length;
    if (match.phase !== 'wait' && match.phase !== 'end' && match.phase !== 'over' && n < 2) {
      // 상대가 모두 나가면 처음부터 기다립니다
      match = emptyMatch();
      changed = true;
      return;
    }
    if (match.phase === 'wait') {
      if (n >= 2) restart(now);
    } else if (match.phase === 'count') {
      if (now >= match.until) { match.roster = players.map(p => p.id); phase('live', ROUND_LIMIT * 1000, now); }
    } else if (match.phase === 'live') {
      if (now < match.until - ROUND_LIMIT * 1000 + 1200) return; // 모두의 상태가 도착할 시간
      const inRound = players.filter(p => match.roster.includes(p.id)), alive = inRound.filter(p => p.alive);
      if (alive.length > 1 && inRound.length > 1 && now < match.until) return;
      const best = [...alive].sort((a, b) => b.hp - a.hp); // 시간이 다 되면 체력이 많은 쪽
      const winner = best.length && (best.length === 1 || best[0].hp > best[1].hp) ? best[0].id : null;
      match.winner = winner;
      if (winner) match.scores[winner] = (match.scores[winner] || 0) + 1;
      phase('end', END_MS, now);
    } else if (match.phase === 'end') {
      if (now < match.until) return;
      if (match.winner && match.scores[match.winner] >= WIN_SCORE) phase('over', OVER_MS, now);
      else if (n >= 2) startRound(now);
      else { match = emptyMatch(); changed = true; }
    } else if (now >= match.until) {
      if (n >= 2) restart(now);
      else { match = emptyMatch(); changed = true; }
    }
  }

  return {
    get state() { return { loot, match }; },
    // players: [{ id, alive, hp, pos }]. 바뀐 것이 있으면 true
    tick(now, players) {
      if (mode === 'round') rounds(now, players);
      const t = Date.now(), before = loot.length;
      loot = loot.filter(x => !x.until || x.until > t);
      if (loot.length !== before) changed = true;
      LOOT_SPOTS.forEach((p, i) => {
        if (spotAt[i] && t >= spotAt[i]) { spotAt[i] = 0; add(roll(), [...p], i); }
      });
      const was = changed;
      changed = false;
      return was;
    },
    take(player, iid) {
      const i = loot.findIndex(x => x.id === iid);
      if (i < 0 || !player?.alive) return null;
      const item = loot[i];
      if (Math.hypot(item.p[0] - player.pos[0], item.p[2] - player.pos[2]) > 4 || Math.abs(item.p[1] - player.pos[1]) > 3) return null;
      loot.splice(i, 1);
      if (item.spot >= 0) spotAt[item.spot] = Date.now() + RESPAWN_MS;
      const bag = ledger.get(player.id) ?? [];
      // 소모품·장비 하나는 여러 번 나눠 떨어뜨릴 수 없습니다
      bag.push(item.k);
      ledger.set(player.id, bag);
      changed = true;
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
