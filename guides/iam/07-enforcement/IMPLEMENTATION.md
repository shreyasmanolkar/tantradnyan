---
title: "Policy, row isolation and retrieval contracts"
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
---

# Policy, row isolation and retrieval contracts

[Module 7](README.md) · [Evidence](RESEARCH.md) · [Master index](../README.md)

## Decision API

A trusted PEP sends a canonical operation and references to evidence. The decision response supplies enough information to bind enforcement to that operation. An example interface:

```text
POST /decisions
  operation: {tenant, subject, actor, action, object_id, version, destination}
  constraints: {minimum_policy_revision, minimum_relationship_revision}
  evidence: {authentication_event, task_id, approval_id}

Response
  decision: Allow | Deny | Indeterminate
  binding: {operation_digest, enforcement_service, expires_at}
  revisions: {policy, relationships, object}
  obligations: {audit, delivery_fence, ...}
```

Authenticate both services. Verify that the caller is allowed to request a decision for the named enforcement surface. Use canonical versioned inputs for the digest. Make the effect validate the binding and enforce each obligation. Trace policy bundle publication separately from rollout acknowledgement and from effect-time policy use. A rollout test should compare grants, denials, missing facts and obligations under both revisions.

## PostgreSQL 18 reference policy

The following SQL is an adaptation pattern for a new illustrative table. Apply the DDL as a migration owner, then query exclusively through a separately configured non-owner runtime role with no RLS bypass, no owner-role membership and only the table privileges it needs. The snippets are documentation examples and were not exercised in a PostgreSQL instance.

```sql
CREATE TABLE case_record (
    tenant_id uuid NOT NULL,
    record_id uuid NOT NULL,
    case_id uuid NOT NULL,
    version bigint NOT NULL,
    body text NOT NULL,
    PRIMARY KEY (tenant_id, record_id)
);

ALTER TABLE case_record ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_record FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_scope ON case_record
    USING (tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (tenant_id::text = current_setting('app.tenant_id', true));
```

Begin a transaction. Set the tenant with `SELECT set_config('app.tenant_id', $1, true)`. Use the driver to bind the verified tenant UUID in canonical text form. Read or write only within that transaction. Commit or roll back before returning the connection. A missing setting or empty setting matches no canonical tenant UUID. Do not grant callers arbitrary SQL under that role. For large tables, also use a typed, indexed tenant predicate in application queries and check representative plans. If policies expand, preserve the tenant boundary as an independent restrictive condition or ensure every permissive branch repeats it. [PostgreSQL 18 Row Security Policies](https://www.postgresql.org/docs/18/ddl-rowsecurity.html), [PostgreSQL 18 Configuration Settings Functions](https://www.postgresql.org/docs/18/functions-admin.html#FUNCTIONS-ADMIN-SET)

Run integration tests under actual runtime credentials. Cover missing context, reused connections after commit and rollback, cross-tenant updates that change the tenant field, identical object IDs per tenant, conflicting unique keys, owner and backup paths, functions and views, restore, and migrations with old and new policies. Measure latency and query plan behavior for both small and highly skewed tenants.

## Retrieval and erasure contracts

| Entity | Identity and enforcement |
| --- | --- |
| Chunk | Tenant, document, version, chunk index, current content pointer, label and index revision. Include scope constraints during retrieval |
| Retrieval response | Authorized candidate IDs, scoped result count and required policy revision. Resolve current labels before reading payload |
| Answer | Caller scope, exact input source set, citation list, generation version and classification if applicable. Revalidate scope before caching or sharing |
| Disposal record | Tenant or data scope, ciphertext and key locations, hold status, approvals, destruction evidence and restore test results |

Validate that cross-tenant chunks never reach the prompt or reranker, including when approximate search misses eligible neighbors. Simulate late indexing of previously visible content after an ACL change and ensure metadata cannot bypass the current scope check. If the index is outside the primary database, protect its direct credentials and apply equivalent filtering to fetch-by-ID and bulk paths. A disposal drill must check recoverability of backups and wrapped keys using an approved synthetic data set before destructive operations on retained data.
