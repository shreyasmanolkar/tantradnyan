import assert from 'node:assert/strict';
import { createHash, randomBytes, sign } from 'node:crypto';
import { fixture, proofBytes, service } from './server.mjs';

const pair = fixture();
let now = 100;
const server = service(pair.publicKey, () => now);
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port;
async function post(path, input = {}) {
  const response = await fetch(base + path, { method: 'POST', body: JSON.stringify(input) });
  return { status: response.status, body: await response.json() };
}
try {
  const { body: input } = await post('/challenge');
  const signature = sign(null, proofBytes(input.id, input.nonce), pair.privateKey).toString('base64url');
  const replies = await Promise.all([post('/finish', { ...input, signature }),
    post('/finish', { ...input, signature })]);
  assert.deepEqual(replies.map((r) => r.status).sort(), [200, 401]);
  const { edge } = replies.find((r) => r.status === 200).body;
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const binding = { client: 'lab-bff', redirect: 'https://records.example/callback' };
  const { body: { code } } = await post('/code', { ...binding, edge, challenge });
  assert.equal((await post('/redeem', { ...binding, code, verifier: 'z'.repeat(43) })).status, 401);
  const { body: { token } } = await post('/redeem', { ...binding, code, verifier });
  assert.equal((await post('/resource', { token })).status, 200);
  assert.equal((await post('/redeem', { ...binding, code, verifier })).status, 401);
  now += 30;
  assert.equal((await post('/resource', { token })).status, 401);
  const next = await post('/code', { ...binding, edge, challenge });
  const second = await post('/redeem', { ...binding, code: next.body.code, verifier });
  assert.equal((await post('/resource', second.body)).status, 200);
  await post('/logout', { edge });
  assert.equal((await post('/resource', second.body)).status, 401);
  console.log('Lab 1: seven HTTP acceptance and rejection checks passed');
} finally {
  await new Promise((resolve) => server.close(resolve));
}
