import assert from 'node:assert/strict';
import { finishLogin, decide, deliver } from './gate.mjs';

const transaction = { issuer: 'https://partner.example', client: 'room-app', nonce: 'n1',
  tenant: 'T1', room: 'deal', exp: 100, used: false };
const verified = { issuer: transaction.issuer, audience: 'room-app', nonce: 'n1', subject: 'guest' };
const grant = { issuer: verified.issuer, subject: 'guest', scope: { tenant: 'T1', room: 'deal' },
  sponsorActive: true, expiresAt: 90 };
assert.equal(finishLogin(transaction, { ...verified, issuer: 'https://other.example' }, grant, 1), undefined);
const session = finishLogin(transaction, verified, grant, 1);
assert.ok(session);
assert.equal(finishLogin(transaction, verified, grant, 1), undefined);
const input = { session, grant, room: { tenant: 'T1', id: 'deal' },
  network: { allowed: true, stepUpRequired: true },
  posture: { session: session.id, compliant: true, expiresAt: 89 }, now: 8 };
assert.equal(decide(input), 'step_up');
const elevated = { ...input, stepUp: { session: session.id, tenant: 'T1', room: 'deal',
  action: 'read-pdf', method: 'verified-local-passkey', time: 7 } };
assert.equal(decide(elevated), 'allow');
assert.equal(decide({ ...elevated, room: { ...input.room, tenant: 'T2' } }), 'deny');
assert.equal(decide({ ...elevated, grant: { ...grant, expiresAt: 8 } }), 'deny');
assert.equal(decide({ ...elevated, network: { allowed: false } }), 'deny');
assert.equal(decide({ ...elevated, posture: { ...input.posture, expiresAt: 8 } }), 'deny');
let emitted = false;
assert.equal(await deliver(elevated, {
  render: async (request) => {
    assert.equal(request.watermark.viewer, 'guest');
    grant.sponsorActive = false;
    return Buffer.from('rendered fixture');
  },
  recheckAndDeliver: async (_bytes, current) => {
    emitted = decide(current) === 'allow';
    return emitted;
  },
}), false);
assert.equal(emitted, false);
console.log('Lab 8: partner binding, contextual step-up and release checks passed');
