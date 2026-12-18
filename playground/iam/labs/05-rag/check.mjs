import assert from 'node:assert/strict';
import { answer } from './pipeline.mjs';

const row = { tenant: 'T1', document: 'R7', version: 1, chunk: 0, text: 'The date is June 4.' };
const source = JSON.stringify(['T1', 'R7', 1, 0]);
let output = [];
const input = {
  request: { tenant: 'T1', vector: [1, 0, 0] },
  authorize: async () => ({ tenant: 'T1', revision: 1, documents: [{ id: 'R7', version: 1 }] }),
  retrieve: async (scope) => {
    assert.deepEqual(scope.documents, [{ id: 'R7', version: 1 }]);
    return [row];
  },
  load: async () => [row],
  generate: async () => [{ source, quote: 'June 4' }],
  send: async (draft) => { output.push(draft); },
};
assert.equal(await answer(input), true);
assert.equal(await answer({ ...input, retrieve: async () => [{ ...row, tenant: 'T2' }] }), false);
assert.equal(await answer({ ...input, load: async () => undefined }), false);
assert.equal(await answer({ ...input, generate: async () => [{ source, quote: 'June 5' }] }), false);
assert.equal(await answer({ ...input, generate: async () => [{ source: 'unknown', quote: 'June 4' }] }), false);
let revision = 0;
assert.equal(await answer({ ...input, authorize: async () => ({
  ...await input.authorize(), revision: ++revision,
}) }), false);
assert.equal(output.length, 1);
console.log('Lab 5: retrieval and citation checks passed');
