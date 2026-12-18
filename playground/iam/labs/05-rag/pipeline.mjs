function identity(row) {
  return JSON.stringify([row.tenant, row.document, row.version, row.chunk]);
}

export async function answer({ request, authorize, retrieve, load, generate, send }) {
  const scope = await authorize(request);
  if (scope.tenant !== request.tenant || !scope.documents.length) return false;

  // The adapter must apply this scope before ranking. This check also protects
  // callers from an adapter returning IDs outside its query contract.
  const allowed = new Set(scope.documents.map(({ id, version }) => JSON.stringify([id, version])));
  const matches = await retrieve(scope, request.vector);
  if (!matches.length || matches.some((row) => row.tenant !== scope.tenant
    || !allowed.has(JSON.stringify([row.document, row.version])))) return false;

  const context = await load(matches, request, scope.revision);
  if (!context || context.length !== matches.length) return false;
  const expected = new Set(matches.map(identity));
  const supplied = new Map(context.map((row) => [identity(row), row.text]));
  if (expected.size !== matches.length || supplied.size !== expected.size
    || [...supplied].some(([id, text]) => !expected.has(id) || typeof text !== 'string')) return false;

  const draft = await generate(context);
  // This fixture has an extractive answer contract. Only verified source
  // excerpts are emitted. The renderer never emits free-form model prose.
  if (!Array.isArray(draft) || !draft.length || draft.some(({ source, quote }) =>
    !supplied.has(source) || typeof quote !== 'string' || !quote.trim()
    || !supplied.get(source).includes(quote))) return false;

  const current = await authorize(request);
  if (current.tenant !== scope.tenant || current.revision !== scope.revision) return false;
  await send(draft.map(({ source, quote }) => ({ source, quote })), scope.revision);
  return true;
}
