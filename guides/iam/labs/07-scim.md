---
title: "Lab 7 — SCIM Provisioning & a Sub-Five-Second Kill-Switch Target"
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
---

# Lab 7 — SCIM Provisioning & a Sub-Five-Second Kill-Switch Target

[Lab index](README.md) · [Revocation](../08-revocation/README.md) · [Governance](../09-governance/README.md)

## 1. Goal

Build a tenant-scoped provisioning endpoint whose committed deactivation reaches HTTP, cached checks and open WebSocket streams. Separate source state, reliable application history, low-latency notification and proof of active authority. Establish a sub-five-second target for declared conditions and measure it at the last protected effect.

## 2. Scenario and threat model

An enterprise directory disables a departed employee with an open browser session and two active WebSockets. One API pod can miss a notification. Some internal access tokens are still valid by signature and expiry. A stale connector might retry older data. Test that tenant scoping, revision checks and freshness leases prevent stale authority from being renewed.

## 3. Design and build requirements

```text
SCIM client -> tenant provisioner -> PostgreSQL user / group + revoke outbox
                                          |                        |
                                          |                 relay -> Redis Pub/Sub
                                          v                        v
                                  authoritative read <- HTTP / WebSocket pods
                                       bounded lease -> reject or close
```

1. Apply [schema.sql](../../../playground/iam/labs/07-scim/schema.sql) to a disposable database. Register one service credential per tenant connector. Expose SCIM Users and Groups endpoints with server-resource IDs and tenant-scoped external binding. Use versioned reads and return precondition failure for mismatched supported conditional versions.
2. Start with the deactivation transition in [revocation.mjs](../../../playground/iam/labs/07-scim/revocation.mjs). At the HTTP adapter require the SCIM PatchOp schema, supported paths and operations, and connection authorization before invoking it. Support Users create and lookup, then Groups create and membership add/remove within the same tenant. For the integration, patch a group in one transaction. If the group drives permissions, recompute effective grants and advance affected users' epochs. Advertise only the behavior you implement. The executable module demonstrates one supported deactivation operation. [RFC 7644](https://www.rfc-editor.org/rfc/rfc7644.html)
3. Atomically set inactive, advance the epoch and append the outbox event using the [conditional deactivation query](../../../playground/iam/labs/07-scim/deactivate.sql). Publish compact revocation messages to a tenant-scoped Redis channel from a committed outbox relay. Configure Redis access and verify event provenance. Store the latest durable version in PostgreSQL. Pub/Sub is at-most-once delivery and a disconnected receiver can miss a message. Use authoritative refresh or replay from durable history for reconciliation. [Redis Pub/Sub delivery semantics](https://redis.io/docs/latest/develop/pubsub/#delivery-semantics)
4. Require every HTTP request and WebSocket delivery to pass a signed-token check plus current epoch and active state under a bounded lease. Index sockets by identity scope and close or downgrade them on invalidation. For individually revoked signed tokens, store a deny entry keyed by trusted issuer and JTI in the real adapter, with retention through expiry and allowed leeway. Principal offboarding uses the epoch so the authority need not enumerate every outstanding token.
5. Allocate a two-second lease and a periodic expiry check budget short enough to leave headroom below five seconds for scheduling, region propagation and socket close. Fetch fresh lease state from the authority under a bounded deadline. A hint does not renew freshness. Measure authoritative commit to last allowed protected request and last protected frame. Enforce within that bound on dropped events under your declared timing assumptions.

## 4. Design problem

A team marks a user revoked once Redis acknowledges publishing and assumes every WebSocket has closed. Trace the evidence for a disconnected pod and the service that sends protected frames. Identify which state that pod can trust and when it should stop if it hears nothing.

## 5. Verification cases

Run `node playground/iam/labs/07-scim/check.mjs`. It covers tenant-scoped mutation, version conflict, one durable-transition event in the model, individual-token deny behavior, socket closure after a signal and expiry under a missed signal. Time is synthetic.

For integration, connect two distinct service instances and open a protected stream to each. Use your tenant-scoped client to send a `PATCH` request for a Users resource. Set `active` to `false` and use a supported resource version. Issue an HTTP request with the old signed token and record when the service sends protected frames. Disconnect one pod from Redis and repeat. Compare the observations to the committed outbox record and require both paths to stop within the target. Test a delayed stale event, retry after 412, and a Groups removal that changes effective authorization. Redis, PostgreSQL, real sockets and wall-clock performance were not exercised here.

## 6. Reference solution and hardening checks

- Protect connector authority, reject unsupported patches, and serialize state and outbox updates. Reconcile actual target effects.
- Use immediate hints, durable state and bounded freshness leases together. Reload state before serving after restart and close connections whose authority expires.
- Partition denied tokens by issuer and ID, expire entries safely, and monitor active-stream stop times and publisher lag separately.
- Treat the reference timing as a schedule, not a benchmark. Use a destination fence for ordered protection of queued work and external effects.
