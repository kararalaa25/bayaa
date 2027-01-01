/** WebCrypto only, so the same code runs on Node, edge runtimes and in the preview. */
const te = new TextEncoder(),
  td = new TextDecoder();
export const b64 = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
export const unb64 = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
export const randomToken = () => b64(crypto.getRandomValues(new Uint8Array(32)));
export const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', te.encode(s)));

export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function mac(key: string, data: string) {
  const k = await crypto.subtle.importKey('raw', te.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  return crypto.subtle.sign('HMAC', k, te.encode(data));
}
export const hmacHex = async (key: string, data: string) => hex(await mac(key, data));
export const hmacB64 = async (key: string, data: string) => b64(await mac(key, data));

const ITER = 100_000;
async function derive(pw: string, salt: Uint8Array, iterations: number) {
  const k = await crypto.subtle.importKey('raw', te.encode(pw), 'PBKDF2', false, ['deriveBits']);
  return b64(
    await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
      k,
      256,
    ),
  );
}
export async function hashPassword(pw: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `${ITER}.${b64(salt)}.${await derive(pw, salt, ITER)}`;
}
export async function checkPassword(pw: string, stored: string) {
  const [n, salt, h] = stored.split('.');
  return safeEqual(await derive(pw, unb64(salt), Number(n)), h);
}

async function aes(secret: string) {
  return crypto.subtle.importKey(
    'raw',
    await crypto.subtle.digest('SHA-256', te.encode('token:' + secret)),
    'AES-GCM',
    false,
    ['encrypt', 'decrypt'],
  );
}
export async function seal(secret: string, text: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return (
    b64(iv) +
    '.' +
    b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(secret), te.encode(text)))
  );
}
export async function open(secret: string, sealed: string) {
  const [iv, ct] = sealed.split('.').map(unb64);
  return td.decode(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      await aes(secret),
      ct as BufferSource,
    ),
  );
}
export async function signState(secret: string, data: object) {
  const p = b64(te.encode(JSON.stringify(data)));
  return `${p}.${await hmacB64(secret, p)}`;
}
export async function readState(secret: string, s: string, now: number): Promise<any | null> {
  const [p, sig] = s.split('.');
  if (!p || !sig || !safeEqual(sig, await hmacB64(secret, p))) return null;
  const d = JSON.parse(td.decode(unb64(p)));
  return d.exp > now ? d : null;
}
