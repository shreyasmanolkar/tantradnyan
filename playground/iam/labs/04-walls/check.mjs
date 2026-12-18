import assert from 'node:assert/strict';
import { list, read } from './gate.mjs';

const nodes = [
  ['o', 'organization', null, ['ada']],
  ['c', 'client', 'o', []],
  ['m', 'matter', 'c', []],
  ['s', 'space', 'm', []],
  ['f', 'folder', 's', []],
  ['d', 'document', 'f', []],
].map(([id, kind, parent, grants]) =>
  ({ id, tenant: 'T1', kind, parent, grants, inherits: true, conflicted: [] }));
const input = { tenant: 'T1', principal: 'ada', document: 'd',
  snapshot: { nodes, revision: 7 }, minimumRevision: 7,
  context: { authAge: 60, sessionTenant: "T1" } };
assert.equal(read(input).status, 200);
assert.equal(read({ ...input, context: { ...input.context, authAge: 301 } }).status, 404);
nodes[4].inherits = false;
assert.equal(read(input).status, 404);
nodes[5].grants.push('ada');
assert.equal(read(input).status, 200);
nodes[2].conflicted.push('ada');
assert.deepEqual(read(input), read({ ...input, document: 'absent' }));
assert.deepEqual(list(input, ['d', 'absent']), []);
assert.equal(read({ ...input, tenant: 'T2' }).status, 404);
assert.equal(read({ ...input, minimumRevision: 8 }).status, 404);
nodes[2].conflicted.length = 0;
nodes[4].parent = 'missing';
assert.equal(read(input).status, 404);
console.log('Lab 4: nine graph and disclosure assertions passed');
