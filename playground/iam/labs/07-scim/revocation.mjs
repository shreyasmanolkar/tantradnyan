const scope = (tenant, id) => JSON.stringify([tenant, id]);

export function authority() {
  const users = new Map();
  const outbox = [];
  return {
    create(tenant, id) {
      const key = scope(tenant, id);
      if (users.has(key)) throw new Error('existing identity');
      users.set(key, { tenant, id, version: 1, epoch: 1, active: true });
    },
    patch(tenant, id, version, body) {
      const key = scope(tenant, id);
      const before = users.get(key);
      if (!before) return 404;
      if (before.version !== version) return 412;
      const ops = body.Operations;
      if (!Array.isArray(ops) || ops.length !== 1 || ops[0]?.op !== 'replace'
        || ops[0]?.path !== 'active' || ops[0]?.value !== false) return 400;
      if (!before.active) return 204;
      const next = { ...before, active: false, version: before.version + 1, epoch: before.epoch + 1 };
      users.set(key, next);
      outbox.push(next);
      return 204;
    },
    current(tenant, id) { return users.get(scope(tenant, id)); },
    events() { return [...outbox]; },
  };
}

export function pod({ fetchState, now }) {
  const entries = new Map();
  const sockets = new Map();
  const deniedTokens = new Map();
  function allow(token) {
    const key = scope(token.tenant, token.sub);
    const entry = entries.get(key);
    const deniedUntil = deniedTokens.get(JSON.stringify([key, token.jti]));
    return token.exp > now() && !(deniedUntil > now())
      && entry?.row.active && entry.row.epoch === token.epoch && entry.deadline > now();
  }
  function closeInvalid() {
    for (const [socket, token] of sockets) {
      if (!allow(token)) {
        sockets.delete(socket);
        socket.close();
      }
    }
  }
  return {
    refresh(tenant, id) {
      const key = scope(tenant, id);
      const row = fetchState(tenant, id);
      if (row && row.epoch >= (entries.get(key)?.row.epoch ?? 0)) {
        entries.set(key, { row, deadline: now() + 2000 });
      }
      closeInvalid();
    },
    onEvent(row) {
      const key = scope(row.tenant, row.id);
      // Pub/Sub can shorten permission. Only authoritative reads renew it.
      if (!row.active && row.epoch >= (entries.get(key)?.row.epoch ?? 0)) {
        entries.set(key, { row, deadline: now() });
      }
      closeInvalid();
    },
    deny(token) {
      deniedTokens.set(JSON.stringify([scope(token.tenant, token.sub), token.jti]), token.exp);
      closeInvalid();
    },
    attach(socket, token) {
      if (!allow(token)) return false;
      sockets.set(socket, token);
      return true;
    },
    tick: closeInvalid,
    allow,
  };
}
