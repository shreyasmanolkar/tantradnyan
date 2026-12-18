---
title: "Principal store and delegation contracts"
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
---

# Principal store and delegation contracts

[Module 2](README.md) · [Evidence](RESEARCH.md) · [Master index](../README.md)

## Relational model

The [exercise schema](../../../playground/iam/export/schema.sql) implements principals, tenant memberships, action entitlements, versioned records, approval binding, and durable job identity. The extensions below specify where a production platform obtains those facts.

| Relation | Stable key and ownership | Update contract |
| --- | --- | --- |
| Principal | Internal ID allocated by the principal registry | Status changes are auditable. Retirement leaves a tombstone while retained references exist |
| Person | Canonical person reference owned by the organization's authorized proofing process | Restrict link and merge authority. Preserve evidence and review affiliation conflicts before linking |
| External binding | Connection ID plus verified subject. Connection metadata fixes issuer and intended client profile | Prevent rebinding to an unrelated principal through email changes. Record rotation and account recovery separately |
| Membership | Tenant and principal | Store sponsor, lifecycle state, source revision, and validity interval where applicable. Composite foreign keys enforce tenant scope in dependent rows |
| Group edge | Tenant, member node, containing group | Resolve both nodes within the same tenant. Keep creation provenance and graph revision. Check and insert cycle-sensitive edges with a consistency guarantee |
| Task grant | Issuer and opaque task ID | Bind to subject, immediate actor, action constraints, recipient, expiry and optional operation digest. Changes to task scope issue a new grant |
| Credential binding | Local credential reference and trusted issuer/key identity | Store purpose, key public material or managed reference, and status. Keep private material in its authorized custody boundary |

Use durable identifiers in audit records and display names for operator context. Design directory ingestion to handle retries and changes arriving out of order. Apply newer source revisions according to that source's ordering contract, and retain a reconciliation process for feeds whose event order is incomplete. Disable a departed person or a tenant membership at the correct boundary. Verify that their signed tokens and queued work encounter that boundary. When source data goes stale beyond the approved interval, record the authority affected and suspend decisions that require fresh facts.

## Graph resolution

```text
resolve_memberships(tenant, node, minimum_revision):
    read a consistent graph snapshot for tenant at or above minimum_revision
    initialize pending with node and visited with node
    while pending is nonempty:
        take an item from pending
        for each permitted member-to-group edge from the item:
            if group has not been visited:
                record predecessor for explanation
                add group to visited and pending
            enforce limits for edges scanned, nodes visited and elapsed time
    return reachable groups and snapshot revision
```

For a finite graph and a single consistent snapshot, the visited set bounds useful expansion by the number of reachable vertices. With indexed adjacency, work is proportional to the vertices reached and their outgoing edges scanned. The first path suffices to explain an allowed membership. When considering deletion or displaying all independent grants, enumerate or recalculate alternative paths. For budget exhaustion, classify the result as indeterminate unless the specific decision is already safe with incomplete information. In particular, grants found early can still be vetoed by facts beyond the cutoff.

## Delegation contract

```text
         user proof and task request
User ---------------------------------> Task Grant Service
                                         | validates initiating identity
                                         | grants narrow operation
Agent ---> Exchange endpoint <-----------+ reference to task
          validates agent's credential
          verifies subject proof and task binding
          requests intended recipient and scope
Agent <--- bound delegated token
Agent ---> Tool API -> live check -> acceptance transaction
```

At token exchange, the issuer records the authority it grants. The tool's receiver validates token purpose and source, checks the subject and actor mapping, compares task parameters to canonical resource and destination, and evaluates live grants. If a plan delegates work to several tools, issue a child grant for each tool that needs one. Limit each grant to the assigned work. Record cancellation in the authoritative task state and propagate it to child tasks. Preserve the initiating subject and immediate authenticated actor through asynchronous messages. A new worker authenticates itself and proves its role in the task before it can exercise the task grant. [RFC 8693, OAuth Token Exchange](https://www.rfc-editor.org/rfc/rfc8693.html)

Distinguish service restart from identity replacement. On restart, a worker obtains a new short-lived credential for its existing service identity. If the identity was compromised, disable or quarantine it, stop dependent work, replace compromised keys and bindings, and reassess registrations. Exercise both paths. A troubleshooting record should include which authority accepted the issuer, whether the trusted workload selector matched, the task revision at exchange and execution, and whether tenant mapping yielded an active membership. Keep raw credentials out of that record.
