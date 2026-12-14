import { createHash, createPublicKey, verify } from 'node:crypto';
import { handler } from '../server.mjs';

// Each installation supplies its own Access application and allowed owner.
// Missing or invalid configuration fails closed, including on the direct host.
export function createAccessGate(config, fetchKeys = fetch) {
const { issuer, audience, ownerEmailHash } = config;
let configured = false;
try {
  const url = new URL(issuer);
  configured = url.protocol === 'https:' && !url.username && !url.password &&
    !url.port && !url.search && !url.hash && url.pathname === '/' &&
    /^[a-z0-9-]+\.cloudflareaccess\.com$/i.test(url.hostname) &&
    url.origin === issuer && typeof audience === 'string' && audience.length > 0 &&
    audience.length <= 4096 && /^[a-f0-9]{64}$/.test(ownerEmailHash ?? '');
} catch { /* Leave the gate closed. */ }
let signingKeys;
let cacheExpires = 0;

async function getSigningKeys() {
  if (Date.now() >= cacheExpires) {
    const response = await fetchKeys(issuer + '/cdn-cgi/access/certs', {
      redirect: 'error', signal: AbortSignal.timeout(4000)
    });
    if (!response.ok) throw new Error('Issuer unavailable');
    const { keys } = await response.json();
    if (!Array.isArray(keys) || !keys.length) throw new Error('Missing issuer keys');
    signingKeys = keys;
    cacheExpires = Date.now() + 60000;
  }
  return signingKeys;
}

async function isOwner(request) {
  if (!configured) return false;
  const token = request.headers.get('Cf-Access-Jwt-Assertion') || '';
  if (token.length > 16384 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return false;
  const [header, payload, signature] = token.split('.');
  const { alg, kid } = JSON.parse(Buffer.from(header, 'base64url'));
  if (alg !== 'RS256' || typeof kid !== 'string') return false;
  const keys = await getSigningKeys();
  const jwk = keys.find(key => key.kid === kid && key.kty === 'RSA');
  if (!jwk) return false;
  const key = createPublicKey({ key: jwk, format: 'jwk' });
  if (!verify('RSA-SHA256', Buffer.from(header + '.' + payload), key, Buffer.from(signature, 'base64url'))) return false;
  const claims = JSON.parse(Buffer.from(payload, 'base64url'));
  const now = Date.now() / 1000;
  if (claims.iss !== issuer || !Array.isArray(claims.aud) || !claims.aud.includes(audience)) return false;
  if (!Number.isFinite(claims.exp) || claims.exp <= now) return false;
  if (claims.nbf !== undefined && (!Number.isFinite(claims.nbf) || claims.nbf > now)) return false;
  if (typeof claims.email !== 'string' || typeof claims.sub !== 'string' || !claims.sub) return false;
  return createHash('sha256').update(claims.email.toLowerCase()).digest('hex') === ownerEmailHash;
}

return {
  async fetch(request) {
    if (await isOwner(request).catch(() => false)) return handler(request);
    return new Response('Authentication required', { status: 401, headers: { 'cache-control': 'no-store' } });
  }
};
}

export default createAccessGate({
  issuer: process.env.OAK_ACCESS_ISSUER,
  audience: process.env.OAK_ACCESS_AUDIENCE,
  ownerEmailHash: process.env.OAK_OWNER_EMAIL_SHA256
});
