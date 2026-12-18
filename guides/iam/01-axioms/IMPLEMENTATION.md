---
title: "Decision and effect contracts"
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
---

# Decision and effect contracts

[Module 1](README.md) · [Evidence](RESEARCH.md) · [Master index](../README.md)

## API boundary

This reference designs the records-export platform used in the first three modules. The acceptance exercise starts with trusted caller and task facts and implements the acceptance transaction.

```text
Client -> Export API -> validate caller and delegated task
                   -> accept export transaction
                         |-- tenant and live authority tables
                         |-- approval and unique job
                         +-- durable outbox
                   <- HTTP receipt after commit

Outbox relay -> queue -> export worker -> gated publication -> destination
                              +--------> audit outcome
```

| Interface | Request contract | Effect and error semantics |
| --- | --- | --- |
| `POST /tenants/{tenant}/records/{record}/exports` | Authenticated caller, delegated grant for this API when applicable, record version, approval ID, registered destination ID, idempotency key | `202` after durable acceptance. Return the same job on an equivalent retry if the caller still has visibility. Return `409` when a visible key binds a different request. Report unauthorized or hidden objects under the endpoint's disclosure policy |
| `GET /tenants/{tenant}/exports/{job}` | Authenticated caller and current job visibility | Return acceptance or delivery state. Resolve the job inside the tenant and authorize disclosure independently |
| Approval creation | Canonical subject, actor, operation, record version, destination, expiry and approver | Authorize approval against the exact operation. Persist as immutable evidence. Withdrawal changes a separate status and participates in the current decision |
| Outbox relay | Durable event with job ID and operation version | Deliver at least once. Worker reloads durable state with service credentials and compares the current policy inputs. The job ID identifies retries |

Canonicalize destination to a registered identifier before approval. Route variables and JSON values are requests to resolve values. Resolve the authenticated subject and actor from trusted evidence. Reject ambiguous input representations and unexpected fields when they could change the approved intent. If an approval or operation is signed, define a deterministic encoding and version it. [RFC 8949 §4.2](https://www.rfc-editor.org/rfc/rfc8949.html#section-4.2)

## Acceptance and delivery are separate commits

Use a local authority store to make a small acceptance transaction intelligible. Resolve current membership and grants, read the record version, and look up the exact approval. In the same transaction enforce uniqueness for both approval consumption and the idempotency namespace, insert the job, and insert its outbox event. Pin approval contents to the job through an immutable referenced record or a copied, versioned snapshot. A failed insert of the outbox event must roll back the job. A retry after a lost response must discover the earlier committed job without running a second export.

In a distributed deployment, a worker may stage bytes before final authorization. Keep staging private and bind it to the exact approved version. Check live state again when making the output accessible. A check immediately before an independent remote publish still has a race with revocation. To promise a strict ordering, coordinate release and revocation at the protected destination, for example with a transaction or a fence that the destination checks atomically. Where that is infeasible, specify a bounded exposure interval and use a destination-side retrieval check. A destination that can accept a request and lose the reply needs its own durable idempotency contract. An effect already observed outside the boundary cannot be recalled by revocation.

| Configuration | Example policy for the reference platform | How to determine a production value |
| --- | --- | --- |
| Approval lifetime | Exclusive upper bound, with time supplied by the service | Work backward from approval turnaround and the maximum interval during which approved intent can remain usable |
| Policy freshness | Current durable state at acceptance and gated release | Define consistency per operation. For cached facts, account for source lag, polling, TTL, skew and partition behavior |
| Retry identity | Key scoped by tenant and authenticated actor, with exact approved intent compared before replay | Retain keys across the longest supported client retry period |
| Disclosure | Hidden objects and absent objects follow a common response policy | Test body, latency distributions, response headers, cross-user caching and aggregate endpoints |
| Service recovery | Queue may redeliver, destination deduplicates by job | Define what can be retried after an ambiguous result and when operators must reconcile state |

## Run the acceptance exercise

From the repository root, run `python3 playground/iam/export/demo.py`. The [Python exercise](../../../playground/iam/export/demo.py) loads the [SQLite schema](../../../playground/iam/export/schema.sql) into memory. It enables foreign keys and uses one transaction for acceptance. SQLite's immediate transaction starts the write transaction before authorization reads. A separate connection attempting to begin a write may wait or receive a busy error. Retry the whole transaction with a bounded request budget in a multi-connection deployment. The included run uses a single connection and exercises sequential scenarios. [SQLite Transaction Control](https://www.sqlite.org/lang_transaction.html), [SQLite Foreign Key Support](https://www.sqlite.org/foreignkeys.html)

Expected output is `12 assertions passed with SQLite <version>`. They cover acceptance and replay, mismatched intent, approval reuse, cross-tenant access, expiry, distinct human approvers, live membership, record version, and durable state within the in-memory exercise. The example assumes immutable approval rows and trusted application time. It implements the export-specific allow rule with eligibility, scope, and current state. Extend it with explicit veto policies and a decision trace before generalizing it to other operations.

For an integration test, run two real connections against a disposable file database and submit the same approval concurrently. Accept one durable job, then check the second response after any busy retry. Inject an exception before outbox insertion and after commit. In the former case, expect no job. In the latter, recover the job by retrying. For delivery tests, inject a lost acknowledgement and revocation at each transition, then compare destination effects and the audit trail with the documented guarantees.
