---
title: "Identity Lifecycle, Provisioning & Governance (IGA)"
status: review
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
reviewer: pending
last_reviewed: null
open_issues: "Independent review and connector, retention and emergency workflow validation pending"
---

[Master index](../README.md) · [Module 8](../08-revocation/README.md) · [Implementation reference](IMPLEMENTATION.md) · [Evidence](RESEARCH.md)

# Module 9. Identity Lifecycle, Provisioning & Governance (IGA)

Authorization facts need owners and an effective lifetime. This chapter is for an engineer who can enforce and revoke access and must now maintain the upstream facts across hiring, contract renewal, transfers, departure and emergencies. It links administration and accounting to the same subject, actor, action, object and context used at runtime.

## 9.1 Joiner–Mover–Leaver (JML) Automation

Model provisioning as changes in desired authority and the observed state of each target. The source of truth is field-specific. Human Resources (HR) may own employment dates and status, a sponsor owns a partner engagement, an identity provider (IdP) owns authenticator state, and a data owner grants access to a case. A join event supplies a new identity candidate. Provisioning must still reconcile enrollment and local authorization.

In the records facility, the personnel desk reports who starts, transfers or leaves. The badge office issues and removes credentials, the compartment custodian sets roster membership, and an auditor checks propagation. A transfer can remove cabinet access without deleting the badge record.

```text
Source events -> normalize + retain source revision -> desired access state
                      |                                   |
                onboarding evidence                        v
                                               compare with observed state
                                                          |
                                              connector actions + retries
                                                          |
                                               verify effective decisions
                                                          |
                                                reconcile discrepancies
```

| State or transition | Authority and event | Implementation and verification |
| --- | --- | --- |
| Pending join | Authoritative record appears with known effective date | Allocate stable principal and approved baseline intent. Prevent premature activation and handle cancelled offers or sponsorship |
| Activate | Relationship becomes effective and enrollment conditions hold | Bind verified credentials and activate permitted memberships. Verify both usable baseline access and absence of unapproved entitlements |
| Move | Department, case, tenant or duty changes | Recompute desired state with provenance. Apply removals before incompatible additions, or make the transition atomic where supported. Test SoD during partial propagation |
| Suspend | HR, sponsor or authorized incident responder pauses access | Block protected effects and new issuance according to policy while preserving records needed for review |
| Leave | Source announces end of authority | Disable internal authority, revoke sessions and grants, cancel dependent work, reconcile targets and record exceptions until closure |
| Rehire or return | New relationship becomes effective | Use a documented identity continuity decision. Create fresh membership and entitlement intent. Review prior access and preserve tombstones from older lifecycle generations |

Use idempotency per source record revision and target operation. Do not use time of arrival as authority when events can arrive late. Track source sequence or explicit version, effective time and source identity. A discontinued connector must not reactivate access with a stale roster after recovery. Keep a tombstone or higher lifecycle generation and require reconciliation before use. When an ordering guarantee is unavailable, query the current authoritative record and keep uncertain privileged state disabled.

A leaver workflow is a distributed operation. A successful HR update can coexist with a failed SCIM call or a worker retaining a token. Contain at the platform PEP first, run downstream actions with bounded retries, and compare effective decisions to approved intent. Investigate drift by comparing desired revision, target acknowledgement, observed entitlement and enforcement state. Measure time from source-effective termination to actual denial, stale orphaned memberships and repeat failures by connector. [NIST SP 800-53 Rev. 5, AC-2 and PS controls](https://csrc.nist.gov/pubs/sp/800/53/r5/upd1/final)

## 9.2 Provisioning Protocols

SCIM 2.0 defines resource schemas and an HTTP protocol for identity provisioning. A client operating under an authorized provisioning connection manages resource state such as Users and Groups on a service. It does not authenticate the end user to the application. The physical analog is the personnel office sending authorized roster changes before a visitor arrives. Just-in-time (JIT) creation makes a local entry at the gate when a verified visitor first presents credentials.

```text
Directory / HR -> provisioning client -> tenant-bound SCIM endpoint
                                               |
                              /Users, /Groups, PATCH and filters
                                               |
                               map to principals and memberships
                                               |
                                  verify grants and apply removals

User -> IdP -> verified federated login -> JIT candidate, local eligibility
```

| SCIM contract | Mechanics and practical handling |
| --- | --- |
| `/Users` | Create, read and manage User resources. Distinguish server-generated `id` from client-controlled `externalId`. Scope lookup and matching to the authorized connection and avoid email-based automatic merges |
| `/Groups` | Store membership references under the Group resource. Map permitted groups to local entitlements by approved config. Define nesting and transitive semantics locally |
| PATCH | Operations add, replace or remove resource attributes, optionally by filtered path. A PATCH request is atomic for the resource under the protocol. Authenticate and validate the whole request, including path, mutability and tenant scope |
| Filtering and pagination | Use supported filter comparisons and list metadata. Build or encode filters through a bounded parser; validate supported paths and operators. Reconcile across pages under churn |
| Versions | When supported, ETags and `If-Match` let clients condition changes on the resource version. Handle conflicts by reloading the target and recomputing desired state |
| Deactivation and removal | Map `active:false` and deletion according to documented target behavior. Apply access withdrawal promptly and retain required audit references separately |

[RFC 7643, SCIM Core Schema](https://www.rfc-editor.org/rfc/rfc7643.html), [RFC 7644, SCIM Protocol](https://www.rfc-editor.org/rfc/rfc7644.html)

A `POST` may succeed while its acknowledgement is lost. Reconcile against an immutable, scoped external binding before creating another principal. Pin the credential to the tenant and connector's allowed actions. Expose only the supported schema, filter and patch behavior. Protect service accounts from assigning privileged roles through arbitrary group names. Track connector secrets like any other non-human identity. Keep mutation and reconciliation traces without unnecessary profile data.

JIT suits low-friction onboarding when a verified issuer, invitation and local policy can establish the minimal account. It cannot proactively remove access by itself, because a person who never logs in again supplies no deprovisioning event to the RP. Pair JIT with bounded memberships, direct deprovisioning, or authoritative reconciliation. Combine SCIM lifecycle intent with federation using deliberately mapped identifiers. An authenticated login must not recreate a SCIM-disabled membership. SCIM adds integration and reconciliation cost while providing proactive provisioning and group updates. Evaluate success by covered sources, absent duplicate principals, and measured time to effective withdrawal.

## 9.3 Governance & Compliance

Governance controls who can change access, how long the change is justified, and how a reviewer reconstructs the evidence. The facility uses roster certification, temporary custody grants, independent emergency approval and protected custody records. In software, distinguish issuing access from exercising it, and collect evidence from both paths.

| Control | First principles | Physical analog | Implementation and failure handling |
| --- | --- | --- | --- |
| Access review / certification | Compare effective authority with business need and explicitly resolve discrepancies | Case owner certifies the current roster with obligation to correct it | Present direct, inherited, delegated and privileged paths with provenance and last-use context. Record reviewer and justification. Route unresolved or expired grants to a defined disposition and verify enforcement |
| Privileged access management (PAM) | Bound elevated access by identity, purpose, operation and time | Issue temporary cabinet access after checking the maintenance order | Require strong authentication, peer or owner approval as applicable, short-lived elevation, scope and expiry. Observe command or session activity as permitted and withdraw authority when the task closes |
| Break-glass dual control | A separate, scoped emergency workflow requires independent authorized people for protected actions | Two authorized custodians attest to the exact emergency checkout | Use distinct canonical person identities, state the emergency, bind approvals to the request and expiry, and make consumption atomic. Use protected recovery credentials, restrict allowed effects and review afterwards |
| WORM retention | Write once, read many storage protects committed records from ordinary modification under a retention policy | Custody log pages are sealed under an independently managed retention process | Separate producer, collector and retention administration. Confirm actual retention mode, allowed exceptions and restore behavior. Use legal hold workflow where policy requires |
| Hash-chained events | Each event links to a preceding digest, making divergence detectable relative to authenticated checkpoints | A numbered log references the seal on the previous sheet and an independent office keeps checkpoint copies | Hash deterministic encodings with sequence and stream identity. Sign and publish checkpoints to a separate trust boundary. Validate inclusion, continuity and freshness. Record gaps and reconcile against effects |

[NIST SP 800-53 Rev. 5, AC-2, AC-3, AC-5, AC-6, and AU-9](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-53r5.pdf)

```text
event_i -> canonical bytes --+
                              +-> hash(stream, i, hash_(i-1), event_i)
prior hash -------------------+
                                 |
                                 +-> append and protect retention
                                 +-> sign checkpoint, publish independently
effect ledger ----------------------> reconcile and investigate gaps
```

An attacker who controls storage can rewrite a hash chain and recalculate its hashes if you keep no trusted copy of the chain head. An external checkpoint detects divergence for the anchored prefix. An attacker can remove entries after the last known checkpoint unless you have independent evidence of how many entries to expect. If a producer omits an event before it reaches the log, verify completeness by comparing effect receipts and outbox records. Record decision and actual delivery separately. For partitioned writers, maintain ordered sequences per stream and periodically publish a signed manifest or a transparency-style root covering stream heads. Use domain separation and unambiguous encoding. An audit record establishes what its producer reported and what was retained. Human attribution depends on custody and the evidence bound to the operation. [RFC 9162, Certificate Transparency v2, as an append-only verification example](https://www.rfc-editor.org/rfc/rfc9162.html)

A break-glass path should survive the dependency failures it is designed for. If normal federation or policy distribution is unavailable, define which local authorities and trust anchors can still attest and which actions they can approve. Use isolated recovery channels, limited activation and alerting. Test the workflow using harmless protected actions in a representative environment. Record required review, expiration and key or credential recovery. Preserve independent authority when a person has several accounts or roles.

### Worked example — move, revoke, and review Ada's export authority

1. HR changes Ada's job and supplies its authoritative revision. Governance removes her old export entitlement and evaluates new assignments for SoD.
2. Send tenant-bound provisioning changes. The SCIM connector applies version-aware membership changes. A timeout triggers reconciliation against current desired and target state.
3. Advance Ada's membership or grant epoch and stop protected exports and active release paths as in Module 8. Recheck any staged job before publication.
4. Show the reviewer the original assignment, trigger, connector outcomes, decision and delivery audit, outstanding exceptions, and the latest independent log checkpoint.

| Variation | Expected result |
| --- | --- |
| Old event arrives after departure | No revival of terminated membership |
| Target account still has direct grant | Drift alert and remediation tracked to effective denial |
| Connector applies `active:false` but active stream survives | Revocation path has a verifiable gap and closure is incomplete |
| Same approver uses two accounts for emergency access | One canonical person cannot satisfy dual control |
| Stored audit prefix is replaced or truncated | Compare with an independent checkpoint and effect evidence to detect discrepancy |

> **Anti-patterns.** Treating JIT as offboarding, accepting group names as privileged role requests, calling a connector acknowledgement proof of effective denial, reusable emergency credentials with standing scope, and calling a standalone hash chain immutable all confuse administrative intent with enforcement evidence.

[Continue to Module 10](../10-capstones/README.md)
