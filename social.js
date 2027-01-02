// 친구와 1:1 신청. 로그인해 있는 동안 '친구 코드'로 된 연결 창구를 열어 둡니다.
// 친구 코드는 계정의 공개 열쇠에서 만들어지고, 연결할 때 서명을 확인하므로 남이 사칭할 수 없습니다.
import { PREFIX, loadPeerJS } from './net.js?v=12';

const ME = PREFIX + 'u-';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ALGO = { name: 'ECDSA', namedCurve: 'P-256' }, SIGN = { name: 'ECDSA', hash: 'SHA-256' };
const bytes = text => new TextEncoder().encode(text);
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const nonce = () => b64(crypto.getRandomValues(new Uint8Array(12)));
export const isCode = c => typeof c === 'string' && /^[A-HJ-NP-Z2-9]{8}$/.test(c);

async function codeOf(pub) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', unb64(pub)));
  return [...hash.slice(0, 8)].map(b => ALPHABET[b % 32]).join('');
}
export async function newIdentity() {
  const pair = await crypto.subtle.generateKey(ALGO, true, ['sign', 'verify']);
  const pub = b64(await crypto.subtle.exportKey('raw', pair.publicKey));
  return { pub, priv: await crypto.subtle.exportKey('jwk', pair.privateKey), code: await codeOf(pub) };
}
const signer = async id => {
  const key = await crypto.subtle.importKey('jwk', id.priv, ALGO, false, ['sign']);
  return async text => b64(await crypto.subtle.sign(SIGN, key, bytes(text)));
};
async function verify(pub, code, text, sig) {
  try {
    if (await codeOf(pub) !== code) return false;
    const key = await crypto.subtle.importKey('raw', unb64(pub), ALGO, false, ['verify']);
    return await crypto.subtle.verify(SIGN, key, unb64(sig), bytes(text));
  } catch { return false; }
}

let created = false;
export function createSocial(handle) { // handle(상대코드, 메시지) -> 답장
  if (created) throw new Error('이미 만들었습니다.');
  created = true;
  let peer = null, identity = null, sign = null, generation = 0;
  const recent = new Map(); // 같은 사람의 연달은 요청 막기
  const GAP = { ping: 0, chat: 250, unfriend: 500 }; // 종류별 최소 간격 (ms). 나머지는 5초

  function incoming(conn) {
    const theirs = String(conn.peer).slice(ME.length);
    if (!String(conn.peer).startsWith(ME) || !isCode(theirs)) return conn.close();
    const mine = identity.code, challenge = nonce();
    let pub = null, done = false;
    setTimeout(() => conn.close(), 40000);
    conn.on('data', async m => {
      if (m?.t === 'hi' && !pub && typeof m.pub === 'string') {
        pub = m.pub;
        conn.send({ t: 'hi2', pub: identity.pub, nonce: challenge, sig: await sign(`${m.nonce}|${mine}|${theirs}`) });
      } else if (m?.t === 'msg' && pub && !done) {
        done = true;
        if (!await verify(pub, theirs, `${challenge}|${theirs}|${mine}`, m.sig)) return conn.close();
        const kind = String(m.kind), gap = Object.hasOwn(GAP, kind) ? GAP[kind] : 5000, key = `${theirs}:${kind}`;
        if (gap) {
          if (Date.now() - (recent.get(key) ?? 0) < gap) return conn.send({ t: 'reply', reply: { ok: false, slow: true } });
          recent.set(key, Date.now());
        }
        const reply = await handle(theirs, { kind, nick: String(m.nick).slice(0, 12), room: String(m.room ?? '').slice(0, 8), text: String(m.text ?? '').slice(0, 200), id: String(m.id ?? '').slice(0, 24) });
        if (conn.open) conn.send({ t: 'reply', reply });
      }
    });
  }

  return {
    get code() { return identity?.code ?? ''; },
    async start(id) {
      if (identity?.code === id.code && peer && !peer.destroyed) return;
      this.stop();
      const mine = ++generation;
      identity = id;
      sign = await signer(id);
      await loadPeerJS();
      if (mine !== generation) return;
      peer = new window.Peer(ME + id.code);
      const opened = new Promise(done => { peer.once('open', done); setTimeout(done, 8000); });
      peer.on('connection', incoming);
      peer.on('error', e => {
        // 다른 탭에서 이미 열려 있거나 연결 서버가 잠깐 끊긴 경우
        if (e.type === 'unavailable-id' && mine === generation) { peer.destroy(); setTimeout(() => { if (mine === generation) { identity = null; this.start(id).catch(() => {}); } }, 8000); }
      });
      peer.on('disconnected', () => { if (mine === generation && !peer.destroyed) peer.reconnect(); });
      await opened; // 연결 창구가 열린 뒤에야 친구에게 말을 걸 수 있습니다
    },
    stop() {
      generation++;
      peer?.destroy();
      peer = identity = null;
    },
    // 상대에게 메시지를 보내고 답을 기다립니다. 접속해 있지 않으면 null
    send(code, message, waitMs = 6000) {
      return new Promise(resolve => {
        if (!peer?.open || !isCode(code) || code === identity.code) return resolve(null);
        const conn = peer.connect(ME + code, { reliable: true, serialization: 'json' });
        const mine = identity.code, challenge = nonce();
        let finished = false;
        const finish = reply => { if (finished) return; finished = true; clearTimeout(timer); resolve(reply); setTimeout(() => conn.close(), 300); };
        let timer = setTimeout(() => finish(null), 6000);
        conn.on('open', () => conn.send({ t: 'hi', pub: identity.pub, nonce: challenge }));
        conn.on('close', () => finish(null));
        conn.on('data', async m => {
          if (m?.t === 'hi2') {
            if (!await verify(m.pub, code, `${challenge}|${code}|${mine}`, m.sig)) return finish(null);
            clearTimeout(timer);
            timer = setTimeout(() => finish(null), waitMs);
            conn.send({ t: 'msg', ...message, sig: await sign(`${m.nonce}|${mine}|${code}`) });
          } else if (m?.t === 'reply') finish(m.reply ?? null);
        });
      });
    },
  };
}
