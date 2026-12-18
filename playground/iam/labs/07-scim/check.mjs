import assert from 'node:assert/strict';
import { authority, pod } from './revocation.mjs';

let time = 0;
const directory = authority();
directory.create('T1', 'ada');
const fast = pod({ fetchState: directory.current, now: () => time });
const missed = pod({ fetchState: directory.current, now: () => time });
const token = { tenant: 'T1', sub: 'ada', epoch: 1, jti: 'j1', exp: 30_000 };
let closed = 0;
for (const instance of [fast, missed]) {
  instance.refresh('T1', 'ada');
  assert.equal(instance.attach({ close: () => closed++ }, token), true);
}
fast.deny({ ...token, jti: 'other' });
assert.equal(fast.allow({ ...token, jti: 'other' }), false);
assert.equal(fast.allow(token), true);
const patch = { Operations: [{ op: 'replace', path: 'active', value: false }] };
assert.equal(directory.patch('T2', 'ada', 1, patch), 404);
assert.equal(directory.patch('T1', 'ada', 1, patch), 204);
assert.equal(directory.patch('T1', 'ada', 1, patch), 412);
assert.equal(directory.events().length, 1);
time = 100;
fast.onEvent(directory.events()[0]);
assert.equal(closed, 1);
assert.equal(fast.allow(token), false);
time = 2000;
missed.tick();
assert.equal(closed, 2);
assert.equal(missed.allow(token), false);
missed.refresh('T1', 'ada');
assert.equal(missed.allow(token), false);
console.log('Lab 7: SCIM state, missed-event and socket stop checks passed');
