import assert from 'node:assert/strict';
import { vault } from './envelope.mjs';

const store = vault();
const first = { tenant: 'T1', compartment: 'C', keyVersion: 1, record: 'R7', version: 1 };
const second = { ...first, tenant: 'T2' };
store.create(first);
store.create(second);
const one = store.encrypt(first, Buffer.from('T1 synthetic'));
const two = store.encrypt(second, Buffer.from('T2 synthetic'));
assert.equal(store.decrypt(first, one).toString(), 'T1 synthetic');
assert.throws(() => store.decrypt(second, one));
assert.throws(() => store.decrypt({ ...first, version: 2 }, one));
assert.equal(store.destroy(first), true);
assert.throws(() => store.decrypt(first, one), /unavailable/);
assert.equal(store.decrypt(second, two).toString(), 'T2 synthetic');
console.log('Lab 2: six envelope assertions passed');
