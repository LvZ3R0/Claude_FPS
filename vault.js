// 계정 저장소. 브라우저의 IndexedDB 에 암호화해서 넣습니다.
// 개발자 도구의 저장소 화면에서 코인·레벨을 바로 고칠 수 없게 하기 위한 것입니다.
// (암호 열쇠는 밖으로 꺼낼 수 없게 만듭니다. 다만 서버가 없으므로 완벽한 방어는 아닙니다.)

const LEGACY = 'fps.accounts';
const legacy = () => { try { return JSON.parse(localStorage.getItem(LEGACY)) ?? {}; } catch { return {}; } };
const request = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

// IndexedDB 를 못 쓰는 환경에서는 예전처럼 저장합니다
function plainVault() {
  const accounts = legacy(), keys = new Map();
  return {
    accounts,
    async put(id, account) { localStorage.setItem(LEGACY, JSON.stringify({ ...legacy(), [id]: account })); },
    async setKey(id, key) { keys.set(id, key); },
    async getKey(id) { return keys.get(id); },
    onChange() {},
  };
}

async function secureVault() {
  const open = indexedDB.open('fps-vault', 1);
  open.onupgradeneeded = () => { open.result.createObjectStore('keys'); open.result.createObjectStore('accounts'); };
  const db = await request(open);
  const store = (name, mode = 'readonly') => db.transaction(name, mode).objectStore(name);

  let key = await request(store('keys').get('main'));
  const fresh = !key;
  if (fresh) {
    key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    await request(store('keys', 'readwrite').add(key, 'main')).catch(() => {});
    key = await request(store('keys').get('main')); // 다른 탭이 먼저 만들었으면 그것을 씁니다
  }
  const accounts = {};
  async function read(id) {
    const box = await request(store('accounts').get(id));
    if (!box) return;
    try {
      const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: box.iv }, key, box.data);
      accounts[id] = JSON.parse(new TextDecoder().decode(raw));
    } catch {} // 손상된 기록은 읽지 않습니다
  }
  async function put(id, account) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(account)));
    await request(store('accounts', 'readwrite').put({ iv, data }, id));
    channel?.postMessage(id);
  }
  const channel = window.BroadcastChannel ? new BroadcastChannel('fps-vault') : null;

  for (const id of await request(store('accounts').getAllKeys())) await read(id);
  // 처음 한 번만 예전 저장 방식에서 옮깁니다. 그 뒤에 localStorage 를 고쳐도 반영되지 않습니다
  if (fresh) for (const [id, a] of Object.entries(legacy())) if (!accounts[id]) await put(id, accounts[id] = a);
  localStorage.removeItem(LEGACY);

  return {
    accounts,
    put,
    async setKey(id, k) { await request(store('keys', 'readwrite').put(k, 'backup:' + id)); },
    getKey: id => request(store('keys').get('backup:' + id)),
    onChange(cb) { if (channel) channel.onmessage = async e => { await read(e.data); cb(e.data); }; },
  };
}

// 지울 수 없는 표시를 남겨, 콘솔에서 이 파일을 다시 불러와도 저장소를 또 열지 못하게 합니다
const OPENED = Symbol.for('fps.vault');
export async function openVault() {
  if (OPENED in window) throw new Error('저장소는 한 번만 열 수 있습니다.');
  Object.defineProperty(window, OPENED, { value: true });
  try { return await secureVault(); }
  catch { return plainVault(); }
}
