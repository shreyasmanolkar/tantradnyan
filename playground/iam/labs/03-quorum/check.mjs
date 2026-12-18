import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { release, transcript } from './quorum.mjs';

const roster = new Map();
const keys = new Map();
for (const [id, person] of [['a', 'A'], ['a-alt', 'A'], ['b', 'B'], ['c', 'C']]) {
  const key = generateKeyPairSync('ed25519');
  keys.set(id, key.privateKey);
  roster.set(id, { person, key: key.publicKey, active: true });
}
const request = { id: 'fixed-job', tenant: 'T1', subject: 'Ada', action: 'copy', record: 'R7',
  version: 1, destination: 'C1', policyRevision: 3, expiresAt: 100 };
const approval = (credential) => ({
  credential, signature: sign(null, transcript(request), keys.get(credential)),
});
const committed = new Set();
const input = { request, officers: roster, committed, policyAllows: () => true, now: 90 };
const approvals = [approval('a'), approval('b')];
assert.equal(release({ ...input, approvals: [approval('a'), approval('a-alt')] }), false);
assert.equal(release({ ...input, approvals, policyAllows: () => false }), false);
assert.equal(release({ ...input, request: { ...request, destination: 'C2' }, approvals }), false);
assert.equal(release({ ...input, approvals, now: 100 }), false);
assert.equal(release({ ...input, approvals }), true);
assert.equal(release({ ...input, approvals }), false);
console.log('Lab 3: six quorum assertions passed');
