import { verify } from 'node:crypto';

export const transcript = (r) => Buffer.from(JSON.stringify([
  'iam-lab-release-v1', r.id, r.tenant, r.subject, r.action, r.record,
  r.version, r.destination, r.policyRevision, r.expiresAt,
]));

export function release({ request, approvals, officers, committed, policyAllows, now }) {
  // All parameters except signatures come from scheduled operation or trusted services.
  if (request.expiresAt <= now || !policyAllows(request) || committed.has(request.id)) return false;
  const distinct = new Set();
  const bytes = transcript(request);
  for (const approval of approvals) {
    const officer = officers.get(approval.credential);
    if (!officer?.active || officer.person === request.subject) continue;
    if (verify(null, bytes, officer.key, approval.signature)) distinct.add(officer.person);
  }
  if (distinct.size < 2) return false;
  committed.add(request.id);
  return true;
}
