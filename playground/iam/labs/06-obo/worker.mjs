import { createHash } from 'node:crypto';

const key = ({ action, record, destination }) => JSON.stringify([action, record, destination]);
export const fingerprint = (certificateDer) =>
  createHash('sha256').update(certificateDer).digest('base64url');

export function exchange({ session, worker, task, userRights, agentRights, requested, now }) {
  if (!session.active || !worker.active || task.subject !== session.subject
    || task.tenant !== session.tenant || worker.id !== task.actor || task.expiresAt <= now
    || session.expiresAt <= now || !worker.thumbprint) return undefined;
  const allowed = requested.map(key).filter((operation) =>
    userRights.has(operation) && agentRights.has(operation) && task.operations.has(operation));
  if (!allowed.length) return undefined;
  return {
    sub: session.subject, act: { sub: worker.id }, tenant: task.tenant, task: task.id,
    aud: 'records-tool', cnf: { 'x5t#S256': worker.thumbprint }, epoch: session.epoch,
    operations: [...new Set(allowed)], exp: Math.min(now + 30, task.expiresAt, session.expiresAt),
  };
}

export async function runBatch({ token, peer, operations, now, commitIfAuthorized }) {
  let committed = 0;
  if (token.aud !== 'records-tool' || token.act.sub !== peer.id
    || token.cnf['x5t#S256'] !== peer.thumbprint) return committed;
  for (const operation of operations) {
    if (now() >= token.exp || !token.operations.includes(key(operation))) break;
    // This adapter owns the release transaction. The live epoch, conflict state,
    // task and permissions must hold when the effect is accepted.
    if (!await commitIfAuthorized(token, operation)) break;
    committed++;
  }
  return committed;
}
