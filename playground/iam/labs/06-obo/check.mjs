import assert from 'node:assert/strict';
import { exchange, runBatch, fingerprint } from './worker.mjs';

const one = { action: 'export', record: 'R7', destination: 'vault' };
const two = { ...one, record: 'R8' };
const rights = new Set([JSON.stringify(['export', 'R7', 'vault'])]);
const worker = { id: 'agent', active: true, thumbprint: fingerprint(Buffer.from('fixture-cert')) };
const session = { active: true, subject: 'ada', tenant: 'T1', epoch: 1, expiresAt: 50 };
const task = { id: 'task1', subject: 'ada', tenant: 'T1', actor: 'agent', expiresAt: 40, operations: rights };
const inputs = { session, task, worker, userRights: rights, agentRights: rights, requested: [one, two], now: 1 };
const token = exchange(inputs);
assert.equal(token.operations.length, 1);
assert.equal(exchange({ ...inputs, agentRights: new Set() }), undefined);
assert.equal(exchange({ ...inputs, session: { ...session, active: false } }), undefined);
let epoch = 1;
let conflicted = false;
const effects = [];
const batch = {
  token, peer: worker, operations: [one, one], now: () => 2,
  commitIfAuthorized: async (assertion, operation) => {
    if (assertion.epoch !== epoch || conflicted) return false;
    effects.push(operation.record);
    conflicted = true;
    return true;
  },
};
assert.equal(await runBatch(batch), 1);
assert.deepEqual(effects, ['R7']);
assert.equal(await runBatch({ ...batch, peer: { ...worker, thumbprint: 'other' } }), 0);
conflicted = false;
epoch = 2;
assert.equal(await runBatch(batch), 0);
assert.equal(await runBatch({ ...batch, now: () => 32 }), 0);
console.log('Lab 6: scoped exchange and mid-batch stop checks passed');
