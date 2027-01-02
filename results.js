// 경기 결과 화면과 라운드 사이 보상
import { DROPS, PERKS } from './data.js?v=12';

const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text;
  if (cls) n.className = cls;
  return n;
};

const COMMON = [['bandage', 2], ['frag', 1], ['flash', 1], ['smoke', 1], ['drink', 1]];
const GOOD = [['medkit', 1], ['vest', 1], ['helmet', 1], ['boots', 1], ['springs', 1]];
const EXTRA = [['medkit', 2], ['frag', 3], ['drink', 2]];

// behind = 상대보다 뒤진 점수. 지고 있을수록 좋은 것이 나옵니다
// 무기는 상점에서 산 것(owned) 중에 지금 안 든 것만 나옵니다
export function makeOffer(behind, holding, owned) {
  const RARE = owned.filter(k => DROPS[k]?.type === 'weapon' && !holding.includes(k)).map(k => [k, 1]);
  const pools = behind >= 2 ? [GOOD, RARE, RARE] : behind === 1 ? [GOOD, GOOD, RARE] : behind === 0 ? [COMMON, GOOD, GOOD] : [COMMON, COMMON, GOOD];
  const out = [];
  for (const pool of pools) {
    const open = list => list.filter(([k]) => !out.some(o => o[0] === k));
    const left = open(pool).length ? open(pool) : open(EXTRA);
    out.push(left[Math.random() * left.length | 0]);
  }
  return out;
}

export function renderPicks(box, offer, chosen, images, onPick) {
  const cards = offer.map(([k, n], i) => {
    const b = el('button', null, i === chosen ? 'pick on' : 'pick');
    b.append(el('kbd', i + 1), Object.assign(el('img'), { src: images[k], alt: '', draggable: false }), el('b', n > 1 ? `${DROPS[k].name} ${n}개` : DROPS[k].name));
    b.onclick = () => onPick(i);
    return b;
  });
  const row = el('div', null, 'row');
  row.append(...cards);
  box.className = 'panel';
  box.replaceChildren(el('p', '다음 라운드에 가져갈 것을 고르세요'), row);
}

// 생존 모드: 웨이브 사이에 강화를 하나 고릅니다. 누르면 바로 적용되고 창은 닫힙니다
export function renderPerks(box, offer, have, onPick, headline) {
  const cards = offer.map((k, i) => {
    const b = el('button', null, 'pick perk');
    b.append(el('kbd', i + 1), el('b', have[k] ? `${PERKS[k].name} ${have[k] + 1}단계` : PERKS[k].name), el('span', PERKS[k].desc));
    b.onclick = () => onPick(i);
    return b;
  });
  const row = el('div', null, 'row');
  row.append(...cards);
  box.className = 'panel perks'; // 조준점과 알림을 가리지 않는 자리에 둡니다
  box.replaceChildren(el('p', headline), row);
}

// 한 번 만들고, 돌려주는 함수로 안내 문구와 버튼만 갱신합니다
export function renderResult(box, { title, reward, rows, rounds, mine }, { onRematch, onLeave, onRoom }) {
  const table = el('table'), head = el('tr');
  head.append(...['닉네임', ...(rounds ? ['승점'] : []), '처치', '사망', '준 피해'].map(t => el('th', t)));
  table.append(head, ...rows.map((s, i) => {
    const tr = el('tr', null, s.mine ? 'me' : s.mate ? 'mate' : '');
    const who = el('td', s.n);
    if (s.title) who.append(el('small', s.title, 'title'));
    if (i === 0 && s.k > 0) who.append(el('small', 'MVP', 'mvp'));
    tr.append(who, ...(rounds ? [el('td', s.w)] : []), el('td', s.k), el('td', s.d), el('td', s.dmg));
    return tr;
  }));
  const note = el('p', '', 'note');
  const again = el('button', '리매치', 'go'), leave = el('button', '나가기');
  again.onclick = onRematch;
  leave.onclick = onLeave;
  const buttons = el('div', null, 'row');
  buttons.append(again);
  if (onRoom) { // 방장(과 연습)만 모두를 대기방으로 돌릴 수 있습니다
    const back = el('button', '대기방으로');
    back.onclick = onRoom;
    buttons.append(back);
  }
  buttons.append(leave);
  box.replaceChildren(el('h2', title), el('p', reward, 'reward'), table, el('p', mine, 'myStats'), note, buttons);
  return ({ text, voted, able }) => {
    if (note.textContent !== text) note.textContent = text;
    const label = voted ? '기다리는 중' : '리매치';
    if (again.textContent !== label) again.textContent = label;
    again.disabled = voted || !able;
  };
}
