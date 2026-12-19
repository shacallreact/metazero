// Token assinado para downloads: evita proxy aberto (SSRF) e limita validade.
import crypto from 'node:crypto';

const SECRET = process.env.MEDIA_SECRET || crypto.randomBytes(32).toString('hex');
const TTL_MS = 30 * 60 * 1000;

const b64u = (buf) => Buffer.from(buf).toString('base64url');

export function sign(payload) {
  const body = { ...payload, e: Date.now() + TTL_MS };
  const data = b64u(JSON.stringify(body));
  const mac = crypto.createHmac('sha256', SECRET).update(data).digest('base64url');
  return `${data}.${mac}`;
}

export function verify(token) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [data, mac] = token.split('.');
  const expect = crypto.createHmac('sha256', SECRET).update(data).digest('base64url');
  const a = Buffer.from(mac);
  const b = Buffer.from(expect);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  let payload;
  try {
    payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!payload || typeof payload.e !== 'number' || payload.e < Date.now()) return null;
  return payload;
}
