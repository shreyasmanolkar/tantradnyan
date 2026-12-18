---
title: "Revocation state and delivery contracts"
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
---

# Revocation state and delivery contracts

[Module 8](README.md) · [Evidence](RESEARCH.md) · [Master index](../README.md)

| Record | Key and invariants |
| --- | --- |
| Edge session | Digest of opaque ID, principal, tenant, authentication event, idle and absolute expiry, epoch and state. Never reveal secret handles in logs |
| Authority revision | Typed scope plus stable local ID and epoch. Serialize state transitions and atomically append their outbox records |
| Event inbox | Issuer, stream and event ID. Store authenticated envelope references and deduplicate. Apply a source revision or reconcile ambiguous signals |
| Connection or task index | Scope to live connection or work references. Include active revision and lease deadline. Remove stale entries and enforce again on reconnect |
| Release fence | Scoped minimum allowed revision or current authoritative state. Evaluate atomically with actual publication where strong ordering is required |

```text
disable(scope):
    begin authority transaction
    load current state with serialization for scope
    set inactive at next epoch
    append durable outbox update at that epoch
    commit

publish(job, observed_epoch):
    resolve current release fence and required freshness
    require active authority, exact required epoch and unexpired lease
    bind tenant, destination, subject, actor and job operation
    publish under fence with destination idempotency
```

Map browser sessions and tokens to the narrower revocation scope so stopping one tenancy need not disable others. For a strongly ordered effect, compare the fence and authorize release in the storage boundary that can reject a stale writer. If a destination lacks such a primitive, publish a reference whose retrieval checks live authorization, or document the maximum time the destination can honor an old grant. Avoid claiming external copies are revocable.

The [lease exercise](../../../playground/iam/revocation/demo.py) models an already-authenticated authority snapshot with a scope, monotonic epoch, active flag and absolute lease expiry. From the repository root, run `python3 playground/iam/revocation/demo.py`. It prints `12 assertions passed for leased revocation and release fencing`. It checks stale and duplicate snapshots, reinstatement at a new epoch, expired token and lease boundaries, and cross-tenant mismatch. It uses a supplied clock and models the fence check, without simulating transport, destination transactions or true distributed latency.

## Operational schedule

Inject duplicates, reordered updates, dropped notifications, replica lag, process restart, source reinitialization and old snapshot restore. Report time from authoritative commit to last observed protected effect, separately from receiver-add and connection-close latency. Use a safe synthetic long-lived stream to test buffered data at close. Confirm that partitions trigger lease failure under the expiry budget. Verify that restarted components cannot serve protected traffic before loading a current revision, and that re-enablement requires an explicit higher epoch.

For CAEP intake, track stream configuration, subject translation, verification failures, durable inbox depth, unapplied event age and reconciliation health. If translation fails, hold sensitive operations for affected known scopes where policy requires, investigate issuer and subject mapping, and reconcile. Avoid allowing delayed account-disable events to overwrite a verified newer reinstatement silently. [OpenID SSF 1.0](https://openid.net/specs/openid-sharedsignals-framework-1_0-final.html), [OpenID CAEP 1.0](https://openid.net/specs/openid-caep-1_0-final.html)
