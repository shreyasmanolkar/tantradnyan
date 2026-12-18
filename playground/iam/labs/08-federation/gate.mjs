import { randomBytes } from 'node:crypto';

export function finishLogin(transaction, verified, grant, now) {
  if (transaction.used || transaction.exp <= now || verified.issuer !== transaction.issuer
    || verified.audience !== transaction.client || verified.nonce !== transaction.nonce
    || grant.scope.tenant !== transaction.tenant || grant.scope.room !== transaction.room
    || grant.issuer !== verified.issuer || grant.subject !== verified.subject
    || grant.sponsorActive !== true || grant.expiresAt <= now) return undefined;
  transaction.used = true;
  return { id: randomBytes(32).toString('base64url'), issuer: verified.issuer,
    subject: verified.subject, ...grant.scope };
}

export function decide({ session, grant, room, network, posture, stepUp, now }) {
  if (!session || session.tenant !== room.tenant || session.room !== room.id
    || grant.issuer !== session.issuer || grant.subject !== session.subject
    || grant.scope.tenant !== room.tenant || grant.scope.room !== room.id
    || !grant.sponsorActive || grant.expiresAt <= now || !network.allowed) return 'deny';
  if (posture.session !== session.id || !posture.compliant || posture.expiresAt <= now) return 'deny';
  if (network.stepUpRequired && (!stepUp || stepUp.session !== session.id
    || stepUp.tenant !== room.tenant || stepUp.room !== room.id || stepUp.action !== 'read-pdf'
    || stepUp.method !== 'verified-local-passkey' || !Number.isSafeInteger(stepUp.time)
    || stepUp.time > now || now - stepUp.time >= 120)) return 'step_up';
  return 'allow';
}

export async function deliver(input, { render, recheckAndDeliver }) {
  if (decide(input) !== 'allow') return false;
  const { session, room } = input;
  const bytes = await render({
    tenant: room.tenant, room: room.id,
    watermark: { viewer: session.subject, issuedAt: input.now, session: session.id.slice(0, 8) },
  });
  return recheckAndDeliver(bytes, input);
}
