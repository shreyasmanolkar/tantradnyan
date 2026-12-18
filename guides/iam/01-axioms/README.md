---
title: "The Mathematical & Conceptual Axioms of IAM"
status: review
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
reviewer: pending
last_reviewed: null
open_issues: "Independent technical review pending"
---

[Master index](../README.md)

# Module 1. The Mathematical & Conceptual Axioms of IAM

[Implementation reference](IMPLEMENTATION.md) · [Evidence and review notes](RESEARCH.md)

## 1.1 The Universal Access Equation

A protected operation changes who can observe or affect something. Start with the operation, then decide which evidence gives someone authority to perform it. For a fixed policy revision and a defined view of state, write the enforcement contract as:

```text
f(S, A, O, C) -> {Allow, Deny}
```

| Input | Meaning | How the service establishes it | Secure records facility analog |
| --- | --- | --- | --- |
| Subject `S` | Principal whose authority is evaluated, plus the actor when delegated | Verify a credential and map its trusted namespace and identifier to an active principal | Identify the visitor and record any person acting on their behalf |
| Action `A` | Specific operation and its security-relevant parameters | Map a canonical route or command to a server-defined operation. Bind parameters such as export destination | Viewing a file and removing a copy require different permissions |
| Object `O` | Target resource, including attributes and version relevant to access | Resolve the caller's locator within a trusted tenant boundary. Read authoritative object metadata | Resolve a shelf reference to the actual record and inspect its handling label |
| Context `C` | Additional decision facts such as time, authentication strength, device status, approval, or purpose | Use trusted time and attributable, fresh evidence from named sources. Bind approvals to the actual operation | Check the current roster, escort requirement, and authorization for removal |

A **principal** is an entity the system can authenticate or assign authority to. A **claim** is an assertion about an entity or event. A signature gives evidence that a key authenticated some bytes. The verifier still needs to know who controls the key, which claims the issuer may make, and when those claims expire. The verifier can use database state, server routing, and time as inputs. These inputs do not each need a signature. For example, a signed role from the identity provider cannot establish a record's current owner. [NIST SP 800-162, ABAC](https://csrc.nist.gov/pubs/sp/800/162/upd2/final), [NIST SP 800-207, Zero Trust Architecture](https://csrc.nist.gov/pubs/sp/800/207/final)

For this guide, let a request be allowed only when evidence validates, the tenant boundary holds, required facts are available, at least one applicable grant holds, and no applicable veto holds. Keep internal outcomes such as `NoGrant`, `ExplicitDeny`, and `Indeterminate` for diagnosis. Map them to the external enforcement decision. This is an example combining rule. Document how any chosen policy engine combines permits, vetoes, and evaluation errors.

```text
Caller -> Enforcement point : credential, request and object locator
          Enforcement point -> Identity authority : verify or resolve subject
          Enforcement point -> Resource store     : tenant-scoped metadata
          Enforcement point -> Decision logic     : trusted S, A, O, C
          Enforcement point <- Decision logic     : result, policy revision
          Enforcement point -> Resource store     : execute only allowed effect
          Enforcement point -> Audit pipeline     : decision and effect evidence
```

**Bind the decision to the effect.** If a record can change tenant, status, or classification between check and use, a correct decision on the old version can produce a forbidden effect. For a database-backed write, guard the effect by the relevant row version and tenant in the write transaction, and choose a consistency mechanism for external facts such as grants. For a queued export, bind the job to the approved operation and recheck mutable authority at execution and before releasing the output.

## 1.2 The 5 As Lifecycle

The five As are a teaching model for distinct responsibilities. Each can fail independently.

| Stage | Mechanism and engineering outcome | Physical analog |
| --- | --- | --- |
| Identification | Resolve a presented identifier in an explicit namespace. Enrollment can bind a real-world identity to a record at an appropriate proofing level | Find the visitor in the access register |
| Authentication (AuthN) | Verify control of an authenticator or validate evidence from a trusted authentication service. Record the method, time, and binding to the session | Check the badge and require the holder to prove possession of its protected credential |
| Authorization (AuthZ) | Evaluate the requested operation against grants, object state, and context. Enforce the result at the point of effect | Decide whether the authenticated visitor may remove this file today |
| Administration (IGA) | Identity governance and administration owns enrollment, role assignments, temporary elevation, reviews, and removal. Record who approved each change | A sponsor requests access and an authorized official grants or withdraws it |
| Accounting | Record the subject, actor, operation, decision, and actual effect. Correlate events through a server-generated request ID | The entry log, approval record, and checkout log establish a timeline |

Identity proofing establishes an enrollment binding. Authentication establishes control of an authenticator at a later time. Authorization can change while that authenticator remains valid. Removing an employee's export grant therefore requires updating policy inputs and invalidating stale decisions within a defined interval. [NIST SP 800-63-4, Digital Identity Guidelines (2025)](https://pages.nist.gov/800-63-4/sp800-63.html)

**Non-repudiation** describes the ability to produce evidence against a later denial. A signed event can support origin and integrity claims, but the strength of attribution depends on key custody, compromise evidence, time, and how the operation was bound to the signature. Ordinary server logs establish what the server recorded. For high-value operations, store approval evidence and effect separately, protect timestamps and sequencing, restrict log access, and use a transactional outbox when a successful database change must leave durable audit evidence. Record denied attempts outside transactions that roll back. Avoid logging credentials and unnecessary sensitive attributes. [NIST SP 800-53 Rev. 5, AU family](https://csrc.nist.gov/pubs/sp/800/53/r5/upd1/final), [FIPS 186-5, Digital Signature Standard](https://csrc.nist.gov/pubs/fips/186-5/final)

## 1.3 Core Security Invariants

An invariant is a property the implementation must preserve across every entry point, including retries, background jobs, and administrative paths.

| Invariant | Theory and mechanism | Physical analog | Implementation and verification |
| --- | --- | --- | --- |
| Least privilege | Minimize authority across operation, resource, time, and delegation | Give a courier custody of one package for one delivery | Scope and expire grants. Verify direct access to neighboring objects and stronger actions is denied |
| Zero standing privileges (ZSP) | Privileged human access activates only for a bounded task and interval. An activation mechanism still has authority to issue it | An authorized custodian issues temporary access for approved work | Issue a short-lived elevation after independent approval. Check expiry on active connections and jobs. Monitor lasting grants and overdue elevations |
| Separation of duties (SoD) | Separate conflicting powers across principals. Static SoD limits assignments. Dynamic SoD limits actions on the same workflow | Independent officials attest to the same checkout | Compare canonical identities and enforce distinct approvers in the transaction. Bind approval to object, version, purpose, destination, and expiry. Recheck when parameters change |
| Defense in depth | Independent controls reduce the effect of a single failure | A controlled entrance, locked cabinet, and custody ledger cover different failures | Apply service checks and data-layer isolation. Check whether both layers trust the same forgeable tenant input |
| Fail closed and fail open | Decide what happens when required evidence or enforcement becomes unavailable | Suspend checkout when authorization cannot be verified. Emergency egress follows its own safety policy | Deny protected exports on stale or unavailable facts. If continuity requires degraded service, define an explicit, bounded policy for lower-risk actions and exercise the outage path |
| Existence blindness | Limit observations that distinguish forbidden objects from absent objects | An inquiry desk gives the same public response for inaccessible and unknown records | Where policy hides existence, return `404` for both cases. Compare timing, size, headers, caching, search counts, and indirect references. Use `403` where disclosure is permitted and useful |

HTTP explicitly permits concealing a forbidden resource with a 404. Response equivalence must extend beyond the code. For user-specific concealment, set cache controls appropriate to the deployment and check shared caches. Dual authorization is a control pattern with explicit independence and operation binding requirements. [RFC 9110 §§15.5.4–15.5.5](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.5.4), [NIST dual authorization](https://csrc.nist.gov/glossary/term/dual_authorization)

## 1.4 Threat Modeling IAM

Trace trust boundaries before selecting controls. Identify who can create or change identities, grants, resources, context, and verifier keys. Include browser-to-edge, service-to-service, worker-to-storage, federation, and administration paths. For every boundary, ask what happens when evidence is copied, stale, delivered out of order, or unavailable.

| Threat | Mechanism and physical analog | Defensive design and diagnostic evidence |
| --- | --- | --- |
| Spoofing | A caller presents another principal's identity. A visitor claims another person's badge number | Accept identity only from validated credentials or an authenticated upstream hop with a defined trust contract. Detect failed bindings and unexpected issuers |
| Token replay | Previously valid evidence is reused. A copied single-use admission voucher appears again | Use short lifetimes and sender constraints where warranted. For single-use decisions, consume a nonce or approval atomically. Correlate duplicate use against issuer, recipient, and operation |
| Vertical escalation | A principal gains a stronger operation. A viewer attempts to approve removal | Enforce action-level policy on every endpoint and worker. Review who can grant roles or change policy and test low-privilege callers against privileged operations |
| Horizontal escalation | A principal keeps the same action but changes the target. One visitor requests another team's file | Resolve the object within the tenant and check object relationships on every access. Cover lists, bulk jobs, exports, and pre-signed links |
| Confused deputy | A service uses its own authority for a caller who lacks that authority. A clerk with cabinet access fetches a file for an unauthorized visitor | Preserve actor and subject across hops. Evaluate authority for the precise target and destination. Compare initiating and effective identities in audit records |
| Cross-tenant leakage | Tenant identity is lost or substituted on a shared path. Records for parallel customers enter the same dispatch tray | Include tenant in data keys, caches, jobs, and destination checks. Test mixed-tenant concurrency and same-looking object IDs |
| Side-channel enumeration | Observable behavior reveals a protected fact. The inquiry desk takes longer when a hidden record exists | Measure response distributions, counts, and cache behavior using synthetic data. Scope work early and suppress cross-boundary aggregates |

[NIST SP 800-207](https://csrc.nist.gov/pubs/sp/800/207/final), [Norm Hardy, The Confused Deputy](https://doi.org/10.1145/54289.871709), [RFC 9700, OAuth 2.0 Security BCP](https://www.rfc-editor.org/rfc/rfc9700.html)

### Worked example — approve and export a record

Assume Ada belongs to tenant T1, record R7 is at version 12, and T1 requires approval by someone other than the requester. Export sends data to a tenant-controlled destination. Authorization facts used for commit are read or validated in the same consistency boundary as the export state change.

1. Resolve Ada from validated credentials. Read active membership in T1. Resolve R7 by `(T1, R7)`.
2. Derive `record.export` from the operation and canonicalize the destination. Read any applicable export grant and vetoes.
3. Find an unused, unexpired approval by a distinct authorized principal for `(Ada, T1, R7, 12, record.export, destination)`.
4. Create the export job and consume the approval in one transaction. Verify that concurrent requests cannot consume the same approval twice. Log the outcome through an outbox with the policy revision and request ID.
5. Before publication, have the worker verify that the relevant record version and mutable authority still permit release. Store the result under the approved destination and record the delivery outcome. Use an idempotency key at the output boundary so retries cannot cause repeated delivery.

| Variation | Expected observation |
| --- | --- |
| Authorized request with valid approval | One job and one effect, with correlated decision and delivery records |
| Same approval races in two requests | At most one consumption and one job |
| Ada and the approver resolve to the same principal | Denial when the accounts resolve to the same canonical person |
| The record changes before delivery or membership is removed | Worker suppresses release under the stated recheck policy |
| The policy data source is unavailable | Protected export fails closed and operations sees an evidence-availability error |
| Same record locator in T2 | The response follows T2's visibility policy and returns no T1-derived content or counts |

When a forbidden operation succeeds, stop the affected publication path, preserve restricted diagnostic records, invalidate affected grants or sessions as appropriate, and trace the request from evidence resolution to side effect. When legitimate exports are denied, compare the recorded versions and fact ages before changing policy. Measure decision latency, conflicting approval attempts, and time from grant removal to enforced denial.

> **Anti-patterns.** Treating login as blanket authorization, using a UUID as proof of access, enforcing only in the UI, recording a successful decision as a completed effect, and checking expiry only when a connection opens all break the enforcement contract.
