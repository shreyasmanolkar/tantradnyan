---
title: "Lab 2 — Push-Down Multi-Tenant Isolation & Cryptographic Shredding"
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
---

# Lab 2 — Push-Down Multi-Tenant Isolation & Cryptographic Shredding

[Lab index](README.md) · [Principal modeling](../02-principals/README.md) · [Data enforcement](../07-enforcement/README.md)

## 1. Goal

Build tenant-qualified storage in PostgreSQL with polymorphic principals and encrypted compartment records. Show that the tenant constraint applies to row reads and proposed writes, and that encrypted content depends on the correct key and context.

## 2. Scenario and threat model

Two legal customers both have a record called R7. Support workers reuse database connections, and a background agent retrieves ciphertext for authorized export. A wrong tenant, pool context leak, stale compartment key, or swapped ciphertext must fail. Assume the query process uses a restricted role and accepts no arbitrary SQL from callers. The key service and key custody roles are separate from row access. Estimate destruction time only after accounting for recovery copies and caches.

## 3. Design and build requirements

```text
Verified identity -> active tenant membership -> begin pool transaction
   -> transaction-local tenant context -> RLS -> encrypted blob
   -> authority check -> KEK unwrap compartment DEK -> AEAD verify and read
```

1. Install [schema.sql](../../../playground/iam/labs/02-isolation/schema.sql) on a new disposable PostgreSQL database using a separate migration administrator. The schema includes tenant, principal kind, membership, compartment and blob tables. Keep tenant-qualified foreign keys and grant the runtime role only the access required. Set up application authentication separately and explicitly grant role membership to the intended runtime login.
2. Write a transaction wrapper that receives a resolved, verified tenant from the service and binds it using `SELECT set_config('iam.tenant', $1, true)` with the database driver's parameter API. Execute all scoped queries after setting context, on the same connection and transaction, then commit or roll back before returning it. Never derive the trusted setting directly from a query parameter.
3. Resolve action, object and compartment locally. Check live membership and compartment authorization before fetching a key. RLS enforces tenant scope; compartment-to-key authorization sits in the service and key-access boundary in this exercise.
4. Run [envelope.mjs](../../../playground/iam/labs/02-isolation/envelope.mjs) through its check runner. It generates a compartment DEK, wraps it under an in-memory KEK and binds ciphertext to tenant, compartment, key version, record ID and record version as AEAD associated data. In the durable build, use a key service with wrapping permissions scoped by tenant and compartment. Store the wrapped key reference separately and use an explicit rotation and destruction lifecycle.
5. Persist nonce, tag, key version and ciphertext. Enforce nonce uniqueness under each DEK and a per-key volume limit. The sample uses random 96-bit nonces for small fixtures. In the durable build, reserve uniqueness before exposing ciphertext and retry with a fresh nonce if a reservation collides. Treat restoration as part of nonce allocation and key rotation policy. [PostgreSQL 18 RLS](https://www.postgresql.org/docs/18/ddl-rowsecurity.html), [NIST SP 800-38D](https://csrc.nist.gov/pubs/sp/800/38/d/final)

## 4. Design problem

A review checklist says the pool resets context when connections are returned, but the service sets tenant once when the connection is created. Its disposal log records “deleted key handle” while overnight backups still include wrapped DEKs. Trace which authority applies to each queued operation and which key copies can survive the declared disposal event. Identify the missing controls and expected safe outcomes before looking at the reference.

## 5. Verification cases

Run `node playground/iam/labs/02-isolation/check.mjs`. It checks permitted decrypt, ciphertext swap across tenants, wrong record version, key withdrawal and unaffected access in the other tenant.

With a fresh disposable database and migration administrator, run:

```sh
psql -X -v ON_ERROR_STOP=1 "$IAM_LAB_DATABASE_URL" -f playground/iam/labs/02-isolation/schema.sql
psql -X -v ON_ERROR_STOP=1 "$IAM_LAB_DATABASE_URL" -f playground/iam/labs/02-isolation/check.sql
```

The SQL script seeds two tenants with equal record IDs, switches to the runtime role, asserts that missing context reveals zero rows, checks visibility for T1, checks RLS denies a proposed T2 row, and checks context disappearance after rollback. Treat any exception outside the expected policy error as failure. Repeat with a real connection pool, alternating authorized T1 and T2 transactions and forcing rollback immediately after context assignment. Check observed rows on each call. Verify key withdrawal via decrypt denial and a representative restore of every retained backup class. PostgreSQL checks were supplied for local execution and were not run here.

## 6. Reference solution and hardening checks

- Force RLS where appropriate and use a non-owner runtime role. Keep migrations and maintenance separate. Inspect privileged views and functions.
- Bind verified tenant context within the same transaction as the query, parameterize SQL, and enforce tenant-qualified foreign keys.
- Bind encryption to authoritative metadata and keep a per-compartment key inventory. Check key provenance, rotation and service unavailability.
- The local key removal demonstrates loss of access through the in-memory key path. Actual crypto-erasure depends on authoritative destruction of all recoverable keys, restored key backups, caches and any plaintext copies. Measure immediate access disable separately from verified sanitization. [NIST SP 800-88 Rev. 2](https://csrc.nist.gov/pubs/sp/800/88/r2/final)
