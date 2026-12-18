---
title: "Lifecycle, SCIM and audit contracts"
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
---

# Lifecycle, SCIM and audit contracts

[Module 9](README.md) · [Evidence](RESEARCH.md) · [Master index](../README.md)

## Lifecycle control plane

| Relation | Fields and constraints |
| --- | --- |
| Source identity | Source namespace, immutable external reference, source revision, canonical principal, effective dates and lifecycle generation |
| Desired membership | Tenant, principal, role or relation, desired state, entitlement provenance and source revision |
| Observed target state | Target connector and resource ID, version, last verified state, verification time and outstanding exception |
| Connector job | Source revision, target, intent digest, attempt status, retry time and correlation ID. Deduplicate per intent |
| Review item | Effective grant path, risk, owner, assigned reviewer, decision, rationale, evidence, due date and enforcement result |
| Emergency grant | Requester, canonical distinct approvers, target and destination, purpose, expiry, activation status and use receipt |

A controller reads the authoritative source version, computes desired grants, checks static constraints, and applies downstream differences with durable retry state. Disable local protected access first for a leaver, then reconcile target systems. Record failures per target and repeat observed-state checks even after a success response. Before restoring a stale snapshot of the control plane, preserve termination tombstones and compare with authoritative source state.

## SCIM operation sketch

```http
PATCH /scim/v2/Users/2819
Content-Type: application/scim+json
If-Match: W/"v14"

{
  "schemas": ["urn:ietf:params:scim:api:messages:2.0:PatchOp"],
  "Operations": [{"op": "replace", "path": "active", "value": false}]
}
```

Use the resource ID and version that the server issued. Send conditional requests if the target supports them. Authenticate the provisioner under a tenant-scoped connection. On a precondition conflict, reload the resource and check the latest desired state. Map `active:false` to the documented local disable policy before acknowledging such a guarantee. Group changes need the same authoritative scope and version treatment. If the result of a create request is unclear, look up the exact binding within its scope. Reconcile the result with the desired state before you retry. [RFC 7644 §§3.4–3.6 and 3.14](https://www.rfc-editor.org/rfc/rfc7644.html)

## Audit verification contract

Each record has a stable event ID, stream and sequence, event time and receipt time, decision and effect identifiers, tenant scope, subject and actor references, and policy and source revisions. For tamper evidence compute a digest from a canonical encoding of a domain and format version, stream, sequence, previous digest and event. Publish signed checkpoints across an independently administered boundary. Record key versions. Drill historical verification after rotation, feed interruption, retention configuration change and backup restore.

```text
Review window -> obtain trusted prior checkpoint
              -> verify sequence and recompute event chain
              -> compare signed later checkpoint
              -> reconcile against acceptance, destination and outbox records
              -> track exceptions to resolution
```

Use a separate producer and retention role. A legitimate retention expiry requires verifiable archival or checkpoint policy so evidence gaps can be distinguished from unauthorized truncation. A break-glass exercise should include a compromised or unavailable normal IdP, two accounts for one canonical person, a mismatched operation digest, and expiry before use. Verify stop time, affected scope and post-use review. Keep case content, raw passwords, session handles and bearer tokens out of the audit pipeline.
