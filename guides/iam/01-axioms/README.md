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

A protected operation changes who can see or change something. Decide which evidence allows that operation. For one policy revision and one view of state, the contract is:

```text
f(S, A, O, C) -> {Allow, Deny}
```

| Input | Meaning | How the service establishes it | Secure records facility analog |
| --- | --- | --- | --- |
| Subject `S` | Principal whose authority is evaluated, plus the actor when delegated | Verify a credential and map its trusted namespace and identifier to an active principal | Identify the visitor and record any person acting on their behalf |
| Action `A` | Specific operation and its security-relevant parameters | Map a canonical route or command to a server-defined operation. Bind parameters such as export destination | Viewing a file and removing a copy require different permissions |
| Object `O` | Target resource, including attributes and version relevant to access | Resolve the caller's locator within a trusted tenant boundary. Read authoritative object metadata | Resolve a shelf reference to the actual record and inspect its handling label |
| Context `C` | Additional decision facts such as time, authentication strength, device status, approval, or purpose | Use trusted time and attributable, fresh evidence from named sources. Bind approvals to the actual operation | Check the current roster, escort requirement, and authorization for removal |

A **principal** is a person or service the system can identify and give authority to. A **claim** is a statement about a person, a service, or an event. A signature shows that a key approved some bytes. It does not show who holds the key, which statements that issuer may make, or whether those statements have expired. Database rows, the server's chosen operation, and trusted time can be inputs without their own signatures. A signed role does not say who owns a record now. [NIST SP 800-162, ABAC](https://csrc.nist.gov/pubs/sp/800/162/upd2/final), [NIST SP 800-207, Zero Trust Architecture](https://csrc.nist.gov/pubs/sp/800/207/final)

```mermaid
flowchart TD
  Bytes["Presented bytes, for example a token"] --> Sig{"Signature valid for a known key?"}
  Sig -->|No| Bad["Do not treat the claims as authenticated"]
  Sig -->|Yes| Three["Still answer three questions"]
  Three --> Who["Who controls this key?"]
  Three --> Scope["Which claims may this issuer make?"]
  Three --> Life["Are those claims unexpired and unrevoked?"]
  Who --> Use["Use the claim only inside that issuer's authority"]
  Scope --> Use
  Life --> Use
  Owner["Current record owner"] --> Store["Resource store, not the identity token"]
  Route["Server-chosen operation"] --> Other["Trusted inputs that need no signature of their own"]
  Clock["Trusted time"] --> Other
  Store --> Other
  Other --> Decision["Decision inputs S, A, O, C"]
  Use --> Decision
```

Read the diagram from the top. A valid signature answers one question: did this key approve these bytes? The next three questions still have to be answered. The record owner, the operation, and the time come from other trusted sources.

Allow a request only when all five are true: the evidence is valid, the object is in the caller's tenant, every required fact is available, at least one grant matches, and no veto matches. Keep `NoGrant`, `ExplicitDeny`, and `Indeterminate` for diagnosis. Callers see only Allow or Deny. This is one example rule. Write down how your policy engine combines grants, vetoes, and errors.

```mermaid
flowchart TD
  Start["Request"] --> Ev{"Evidence validates?"}
  Ev -->|No| DenyE["External Deny"]
  Ev -->|Yes| Ten{"Object is inside the caller's tenant?"}
  Ten -->|No| DenyT["External Deny"]
  Ten -->|Yes| Facts{"Every required fact is available?"}
  Facts -->|No| Ind["Internal Indeterminate"]
  Ind --> DenyI["External Deny"]
  Facts -->|Yes| Veto{"An applicable veto holds?"}
  Veto -->|Yes| Ex["Internal ExplicitDeny"]
  Ex --> DenyV["External Deny"]
  Veto -->|No| Grant{"At least one applicable grant holds?"}
  Grant -->|No| Ng["Internal NoGrant"]
  Ng --> DenyG["External Deny"]
  Grant -->|Yes| Allow["External Allow, with policy revision"]
```

Each failed check stops the request. A bad credential or the wrong tenant is not reported as a missing grant. Callers see Allow or Deny. Operators keep the internal name: nothing allowed it, a rule forbade it, or the check could not finish.

| What happened | Internal outcome | External decision | What to inspect |
| --- | --- | --- | --- |
| Credential, issuer, or expiry check failed | Reject before policy | Deny | Issuer, key, audience, lifetime |
| Locator resolved outside the caller's tenant | Reject before policy | Deny | Tenant on the locator and on the row |
| A required fact was missing or its source failed | `Indeterminate` | Deny | Which fact, its age, and whether the source was reachable |
| A veto matched this subject, action, and object | `ExplicitDeny` | Deny | Veto scope and whether a grant also matched |
| Facts were present and no veto matched, but no grant did | `NoGrant` | Deny | Grant scope, action name, and object attributes |
| One or more grants matched and no veto matched | Permit | Allow | Policy revision recorded with the effect |

Another engine may treat grants, vetoes, and errors differently. Record that rule beside this table before you rely on it. The effect runs only on Allow.

```mermaid
sequenceDiagram
  participant Caller
  participant EP as Enforcement point
  participant Id as Identity authority
  participant Store as Resource store
  participant Logic as Decision logic
  participant Audit as Audit pipeline
  Caller->>EP: Credential, request, object locator
  EP->>Id: Verify or resolve subject S
  EP->>Store: Tenant-scoped metadata for O
  Note over EP: Derive action A and context C on the server
  EP->>Logic: Trusted S, A, O, C
  Logic-->>EP: Allow or Deny, plus policy revision
  alt Allow
    EP->>Store: Execute only the allowed effect
  else Deny
    EP->>Store: Do not execute the effect
  end
  EP->>Audit: Decision and the effect that actually occurred
```

The caller sends a credential and a locator. The server turns those into a trusted subject, action, object, and context, then asks for a decision. Only the enforcement point both decides and performs the effect. Audit records the decision and the effect separately. An Allow that never ran is not an export.

**Bind the decision to the effect.** The record can change tenant, status, or classification after the check. A correct Allow on the old version can then cause a forbidden change. For a database write, update the row only if the tenant and version are still the ones you checked, in the same transaction. Choose how grants stored outside that database stay consistent. For a queued export, bind the job to the approved operation. Check mutable authority again when the job runs, and again before the output is released.

```mermaid
flowchart LR
  subgraph Gap["Check and effect are different moments"]
    V12["Decision on version 12 in tenant T1"] --> Wait["Time passes"]
    Wait --> Move["Row is now version 13, another tenant, or a higher classification"]
    Move --> Bad["Writing from the old Allow changes the new row"]
  end
```

```mermaid
flowchart TD
  Read["Read tenant T1 and version 12 inside the transaction"] --> Decide["Evaluate S, A, O, C"]
  Decide -->|Deny| Stop["Roll back and write no effect"]
  Decide -->|Allow| Write["Update only where tenant and version are still T1 and 12"]
  Write --> Lost{"Row still matched?"}
  Lost -->|No| Stop2["Write matches zero rows; treat as a new decision, not a success"]
  Lost -->|Yes| Ext{"External facts such as grants still consistent with the chosen mechanism?"}
  Ext -->|No| Stop3["Abort or compensate under that mechanism"]
  Ext -->|Yes| Done["Commit the effect and the decision record together"]
```

The write condition is the guard. If the row moved, the update changes nothing. A grant in another database is not locked with the row. Read it in the same transaction when you can. Otherwise check it again and deny the write if the check fails.

```mermaid
flowchart TD
  Approve["Allow names subject, tenant, record, version, operation, and destination"] --> Job["Queue a job bound to that exact operation"]
  Job --> Run["Worker starts"]
  Run --> Recheck1{"Version and mutable authority still permit this operation?"}
  Recheck1 -->|No| Hold["Do not produce the output"]
  Recheck1 -->|Yes| Build["Build the output"]
  Build --> Recheck2{"Same checks still hold immediately before release?"}
  Recheck2 -->|No| Drop["Discard the output and record the suppression"]
  Recheck2 -->|Yes| Release["Release only to the approved destination, once"]
```

The job may do only the approved operation. Membership, classification, and destination can change while it waits, so the worker checks again at start and again before release. A retry uses an idempotency key so the output is delivered once.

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
