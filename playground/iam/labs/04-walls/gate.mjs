export function mayRead({ tenant, principal, document, snapshot, minimumRevision, context }) {
  if (!Number.isSafeInteger(context?.authAge) || context.authAge < 0
    || context.authAge > 300 || context.sessionTenant !== tenant) return false;
  if (!Number.isSafeInteger(snapshot.revision) || snapshot.revision < minimumRevision) return false;
  const byId = new Map(snapshot.nodes.filter((n) => n.tenant === tenant).map((n) => [n.id, n]));
  let id = document;
  let inherited = true;
  let permit = false;
  for (const kind of ['document', 'folder', 'space', 'matter', 'client', 'organization']) {
    const node = byId.get(id);
    if (!node || node.kind !== kind) return false;
    if (kind === 'matter' && node.conflicted.includes(principal)) return false;
    permit ||= inherited && node.grants.includes(principal);
    inherited &&= node.inherits;
    id = node.parent;
  }
  return id === null && permit;
}

export function read(input) {
  return mayRead(input) ? { status: 200, body: { id: input.document } }
    : { status: 404, body: { error: 'not_found' } };
}

export function list(input, candidates) {
  return candidates.filter((document) => mayRead({ ...input, document }));
}
