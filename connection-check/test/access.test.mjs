import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import test from 'node:test';
import { createAccessGate } from '../api/mcp.mjs';

// Test-only identities and keys. Every gate uses an injected local JWKS fetcher;
// no test contacts Cloudflare or uses an installation's environment credentials.
const issuer = 'https://unit-test.cloudflareaccess.com';
const audience = 'test-application-audience';
const ownerEmail = 'owner@example.test';
const config = {
  issuer,
  audience,
  ownerEmailHash: createHash('sha256').update(ownerEmail).digest('hex'),
};
const trusted = generateKeyPairSync('rsa', { modulusLength: 2048 });
const attacker = generateKeyPairSync('rsa', { modulusLength: 2048 });
const kid = 'test-signing-key';
const publicJwk = { ...trusted.publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' };
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');

function token(claimOverrides = {}, { key = trusted.privateKey, header = {} } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const encodedHeader = encode({ alg: 'RS256', kid, typ: 'JWT', ...header });
  const encodedClaims = encode({
    iss: issuer, aud: [audience], sub: 'synthetic-owner', email: ownerEmail,
    nbf: now - 60, exp: now + 600, ...claimOverrides,
  });
  const input = encodedHeader + '.' + encodedClaims;
  return input + '.' + sign('RSA-SHA256', Buffer.from(input), key).toString('base64url');
}

function request(jwt, extraHeaders = {}) {
  return new Request('https://application.example.test/mcp', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(jwt === undefined ? {} : { 'Cf-Access-Jwt-Assertion': jwt }),
      ...extraHeaders,
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 'access-test', method: 'ping' }),
  });
}

function localKeys(responder = () => Response.json({ keys: [publicJwk] })) {
  const calls = [];
  return {
    calls,
    fetcher: async (url, options) => {
      calls.push({ url, options });
      return responder();
    },
  };
}

async function assertDenied(gate, jwt, headers) {
  const response = await gate.fetch(request(jwt, headers));
  assert.equal(response.status, 401);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(await response.text(), 'Authentication required');
}

test('a correctly signed configured owner reaches the MCP handler', async () => {
  const keys = localKeys();
  const gate = createAccessGate(config, keys.fetcher);
  const response = await gate.fetch(request(token()));

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { jsonrpc: '2.0', id: 'access-test', result: {} });
  assert.equal(keys.calls.length, 1);
  assert.equal(keys.calls[0].url, issuer + '/cdn-cgi/access/certs');
  assert.equal(keys.calls[0].options.redirect, 'error');
});

test('signed owner identity is case insensitive and nbf may be omitted', async () => {
  const keys = localKeys();
  const gate = createAccessGate(config, keys.fetcher);
  const response = await gate.fetch(request(token({ email: 'OWNER@example.test', nbf: undefined })));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { jsonrpc: '2.0', id: 'access-test', result: {} });
});

test('missing or unsafe installation configuration denies before fetching keys', async t => {
  const cases = [
    ['all settings missing', {}],
    ['issuer missing', { ...config, issuer: undefined }],
    ['audience missing', { ...config, audience: undefined }],
    ['owner hash missing', { ...config, ownerEmailHash: undefined }],
    ['insecure issuer', { ...config, issuer: 'http://unit-test.cloudflareaccess.com' }],
    ['untrusted issuer host', { ...config, issuer: 'https://issuer.example.test' }],
    ['issuer credentials', { ...config, issuer: 'https://user:password@unit-test.cloudflareaccess.com' }],
    ['issuer with a path', { ...config, issuer: issuer + '/unexpected' }],
    ['empty audience', { ...config, audience: '' }],
    ['non-string audience', { ...config, audience: 123 }],
    ['invalid owner digest', { ...config, ownerEmailHash: 'not-a-sha256-digest' }],
  ];
  const validToken = token();
  for (const [name, settings] of cases) {
    await t.test(name, async () => {
      const keys = localKeys();
      await assertDenied(createAccessGate(settings, keys.fetcher), validToken);
      assert.equal(keys.calls.length, 0, 'invalid configuration must not initiate a key fetch');
    });
  }
});

test('unsigned authenticated-email headers never establish or replace identity', async () => {
  const keys = localKeys();
  const gate = createAccessGate(config, keys.fetcher);
  const header = { 'Cf-Access-Authenticated-User-Email': ownerEmail };

  await assertDenied(gate, undefined, header);
  assert.equal(keys.calls.length, 0, 'an email header alone must not trigger authentication');

  await assertDenied(gate, token({ email: 'different@example.test' }), header);
  assert.equal(keys.calls.length, 1, 'the signed identity, not the email header, is authoritative');
});

test('a forged signature, changed signed payload, or unknown signing key is rejected', async t => {
  const legitimateToken = token();
  const [header, payload, signature] = legitimateToken.split('.');
  const changedPayload = encode({ ...JSON.parse(Buffer.from(payload, 'base64url')), sub: 'changed-after-signing' });
  const cases = [
    ['attacker key impersonating the known kid', token({}, { key: attacker.privateKey })],
    ['payload modified after signing', header + '.' + changedPayload + '.' + signature],
    ['unknown key identifier', token({}, { header: { kid: 'not-an-issuer-key' } })],
  ];
  for (const [name, jwt] of cases) {
    await t.test(name, async () => {
      const keys = localKeys();
      await assertDenied(createAccessGate(config, keys.fetcher), jwt);
    });
  }
});

test('missing, malformed, and algorithm-confused tokens are denied without a key fetch', async t => {
  const cases = [
    ['missing token', undefined],
    ['malformed compact token', 'not-a-jwt'],
    ['non-JSON header', 'bm90LWpzb24.e30.c2lnbmF0dXJl'],
    ['unsigned algorithm', token({}, { header: { alg: 'none' } })],
    ['symmetric algorithm substituted', token({}, { header: { alg: 'HS256' } })],
  ];
  for (const [name, jwt] of cases) {
    await t.test(name, async () => {
      const keys = localKeys();
      await assertDenied(createAccessGate(config, keys.fetcher), jwt);
      assert.equal(keys.calls.length, 0);
    });
  }
});

test('valid signatures still require matching identity, audience, issuer, and token lifetime', async t => {
  const now = Math.floor(Date.now() / 1000);
  const cases = [
    ['wrong issuer', { iss: 'https://other.cloudflareaccess.com' }],
    ['wrong audience', { aud: ['another-application'] }],
    ['wrong owner', { email: 'different@example.test' }],
    ['missing owner email', { email: undefined }],
    ['missing subject', { sub: undefined }],
    ['expired token', { exp: now - 60 }],
    ['missing expiry', { exp: undefined }],
    ['non-numeric expiry', { exp: String(now + 600) }],
    ['not valid yet', { nbf: now + 600 }],
    ['non-numeric not-before', { nbf: String(now - 60) }],
  ];
  for (const [name, claims] of cases) {
    await t.test(name, async () => {
      const keys = localKeys();
      await assertDenied(createAccessGate(config, keys.fetcher), token(claims));
      assert.equal(keys.calls.length, 1, 'claim checks exercise a real verified RSA signature');
    });
  }
});

test('JWKS transport and response failures fail closed', async t => {
  const cases = [
    ['transport error', () => { throw new Error('synthetic connection failure'); }],
    ['non-success response', () => new Response('Unavailable', { status: 503 })],
    ['invalid JSON response', () => new Response('not JSON', { status: 200 })],
    ['empty key set', () => Response.json({ keys: [] })],
    ['missing key set', () => Response.json({})],
  ];
  for (const [name, responder] of cases) {
    await t.test(name, async () => {
      const keys = localKeys(responder);
      await assertDenied(createAccessGate(config, keys.fetcher), token());
      assert.equal(keys.calls.length, 1);
    });
  }
});
