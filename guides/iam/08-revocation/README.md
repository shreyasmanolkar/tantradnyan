---
title: "Session Management, State & Distributed Revocation"
status: review
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
reviewer: pending
last_reviewed: null
open_issues: "Independent review and distributed latency, partition and recovery validation pending"
---

[Master index](../README.md) · [Module 7](../07-enforcement/README.md) · [Implementation reference](IMPLEMENTATION.md) · [Evidence](RESEARCH.md)

# Module 8. Session Management, State & Distributed Revocation

Engineers who can issue and validate an authorization credential now need to answer how long it retains practical authority. Follow browser sessions, internal tokens, live connections, queues and published artifacts independently. For each, define the event that removes authority, what the receiver knows, and what the receiver does when it cannot establish freshness.

## 8.1 Edge vs. Internal Token Patterns

A session connects authenticated evidence over time with requests from a client. An opaque edge session identifier refers to server-side state such as principal, selected tenant, assurance event, idle deadline and absolute expiry. An internal JWT can carry an attributable statement about a specific hop's subject, actor, audience, capabilities, expiration and state revision. Verification of its signature is local. Fresh authorization facts still require a source.

At a secure facility, the entrance desk maintains a current visitor register. Interior departments receive limited passes issued from that register. An interior pass can be independently checked by its recipient for a short period. When the register changes, the effect at any department depends on whether it learns the change or is required to check the register again.

```text
Browser -- opaque cookie --> Edge gateway -- check --> Session authority
                                  |
                                  +-- restricted issuance/exchange
                                  v
                           JWT for Export API
                                  |
                          mTLS or other protected hop
                                  v
                   API verifies audience, actor, time,
                   sender binding and required live state
```

| Pattern | Mechanics | Operational trade-off |
| --- | --- | --- |
| Opaque edge session | High-entropy secret handle resolves to state. Server controls validity and rotates on login or privilege change | Easy to revoke at the edge, subject to read consistency and caches. Store a keyed or cryptographic lookup digest where suitable and never log the cookie |
| Short-lived internal JWT | Local validity check against issuer key and claim profile | Improves routing and verification independence. Withdrawn grants can persist until expiry unless the receiver checks live state or revocation evidence |
| Opaque token at every protected hop | Introspect status and metadata with an authenticated resource server | Tighter centralized control with fresh reads. Additional latency and infrastructure coupling. A cached active reply can delay detection of revocation |
| Sender-constrained token | Client also proves possession of the bound key | Narrows replay exposure. Key compromise, live sessions and stale grants remain separate concerns |

Use appropriate `Secure`, `HttpOnly`, and `SameSite` cookie settings for the application. Implement CSRF protection for cookie-authenticated state changes. Rotate the session identifier at authentication or scope transitions, enforce idle and absolute timeouts server-side, and prevent a pre-authentication identifier from inheriting authenticated state. A deliberate logout invalidates relevant server-side state and expires the browser cookie. Closing a browser or deleting a cookie alone conveys no revocation to another holder of a copied credential. For OAuth, token revocation and introspection have distinct interfaces, and caching or propagation affects actual enforcement. [NIST SP 800-63B-4, Session Management](https://pages.nist.gov/800-63-4/sp800-63b.html), [RFC 7009](https://www.rfc-editor.org/rfc/rfc7009.html), [RFC 7662](https://www.rfc-editor.org/rfc/rfc7662.html)

An opaque-to-JWT gateway resolves browser state, validates connector identity and emits an audience-limited assertion through an authorized minting path. Do not circulate an inbound token simply because a downstream service understands JWT. Give each audience a separate contract, bound internal token lifetime to the edge session and task, and include only needed attributes. Authenticate protected internal hops and avoid sending the internal access token back to the browser. Rotate token signing keys and limit issuance authority in the gateway or issuer.

## 8.2 The Distributed Revocation Problem

Define the revocation point as the authority's committed state change. Define enforcement delay as time from that commit to the last protected effect relying on invalid authority, across all relevant paths. Expiration constrains future verification. It cannot undo accepted requests, detach subscriptions, or retract disclosed data. Under a partition, a service continuing to honor cached grants cannot distinguish “no revocation occurred” from “revocation occurred but I have not received it.” A strict guarantee needs coordination at the effect or a freshness policy that stops use when the verifier loses authoritative contact.

In the facility, the badge office places a badge on the exclusion roster. Readers using an offline list see the change at their next trusted update. A guard at the exit can stop a checkout by consulting the current list, while an already removed copy is outside the gate's control.

```text
t0 revoke committed -> relay -> service applies revision -> close or recheck
           |                                            |
           +-> durable state queried at protected effect
           +-> expiry/lease bounds paths missing events
```

| Target | What must change | Diagnostic question |
| --- | --- | --- |
| Principal or tenant membership | Stop new issuance and deny affected operations even under surviving credentials | Does every path check the right scope, including tenancy and delegated subjects? |
| Session or refresh family | Remove session and prevent further token minting. Rotate or disable related state under the chosen policy | Can a concurrent refresh commit after revocation under the same old state? |
| Single token | Check token ID deny state, current grant revision or introspection, or wait for bounded expiry | Is deny retention at least the remaining token acceptance window? |
| WebSocket / stream | Remove subscriptions, reauthorize messages, stop protected delivery and close or downgrade the connection | Can bytes already buffered or queued still be sent? |
| Job / staged file | Cancel pending work where possible and gate commit or release against current grant state | Does the storage destination enforce the current fence at the effect? |
| Pre-signed link | Disable underlying access at a controlled release point or wait for a bounded expiry | Can a client bypass the application and retrieve from storage directly? |

WebSocket authenticates the connection according to the application and transport configuration. Its framing protocol gives no built-in user grant revocation. Maintain a session-to-connection index, authorize subscription creation and delivery, and recheck on policy updates, reconnect, and lease expiry. Close with a suitable policy outcome and make reconnection require fresh validation. Draining a connection differs from stopping an active export stream whose output is buffered elsewhere. [RFC 6455](https://www.rfc-editor.org/rfc/rfc6455.html)

One method is an **epoch**, a monotonically advancing version for a revocable namespace such as a tenant membership, identity or session. A token with epoch 17 cannot pass an effect fence requiring 18. The value only matters if the fence learns 18. Commit the epoch update and a durable change event together. Apply versioned updates idempotently. Prevent old snapshots and lagging replicas from reviving a lower state. After withdrawal, issue a fresh epoch on explicit reinstatement and require new credentials or enrollment as policy dictates.

**Compute the bound under stated assumptions.** For a token accepted locally with 60 seconds remaining and a five-second permitted expiry leeway, time validation can bound new checks to roughly 65 seconds if the verifier's clock assumptions hold. If a separate 10-second freshness lease is anchored to current authoritative state and the service stops use when the lease expires, a receiver disconnected immediately after lease acquisition can continue until that lease expires, subject to clock/scheduling assumptions. For an end-to-end effect, add time to reach and execute the enforcement point, or recheck at a later release boundary. If leases can be renewed from a stale replica, the claimed bound fails. For a cached introspection result, account for authority lag and cache reuse, and cap reuse at token expiry. These numbers illustrate arithmetic, not measured latency.

## 8.3 Continuous Access Evaluation

The OpenID Shared Signals Framework (SSF) defines event-stream management and delivery profiles between a transmitter and receiver. The Continuous Access Evaluation Profile (CAEP) defines event types such as session revocation, token claims change and device compliance change. A Security Event Token (SET) communicates facts from the transmitter to an intended audience. In the facility, one authoritative desk sends signed updates to the readers it serves. A reader validates the sender and maps the update to the right roster, then updates its own enforcement state.

```text
Identity/device authority -> durable event -> SSF transmitter
                                              |
                                      signed SET (push/poll)
                                              v
Receiver -> validate issuer/audience/type -> resolve subject scope
         -> persist and deduplicate -> apply revocation state
         -> notify PEPs -> close, block, step up, cancel or recheck
         -> reconcile with authority after loss or restart
```

Validate protocol and stream configuration, signature, intended recipient, trusted event types, and subject identifier mapping. Authenticate transport according to the profile. Store received events before acknowledging successful durable intake where supported by the deployment. Deduplicate by appropriate issuer and event ID. Treat timestamps as event data, not a universal monotonic sequence. When the signal source lacks a comparable application revision, consult authoritative state rather than applying old or conflicting events blindly. After a pause or a gap in the sequence, replay events where possible, compare local state with the authority, and check that state periodically. [SSF 1.0](https://openid.net/specs/openid-sharedsignals-framework-1_0-final.html), [CAEP 1.0](https://openid.net/specs/openid-caep-1_0-final.html), [RFC 8417](https://www.rfc-editor.org/rfc/rfc8417.html), [RFC 8935](https://www.rfc-editor.org/rfc/rfc8935.html), [RFC 8936](https://www.rfc-editor.org/rfc/rfc8936.html)

| Design goal | Enforcement design |
| --- | --- |
| Sub-second regional target | Place authoritative revocation and hot-path enforcement near each other, use durable low-latency fan-out, apply local epochs inline and index long-lived connections by revoked scope |
| Safe isolation during a partition | Require a fresh lease or synchronous authoritative check at sensitive effects. Stop accepting dependent operations when the bound expires |
| Measurement | Trace authoritative commit, durable receipt, apply, close or release denial with a common correlation ID. Record clock uncertainty, p50/p95/p99 and worst observed regional lag |
| Recovery | Rebuild authority state before accepting service traffic, replay and reconcile durable changes, and verify a test denial before reopening |

Sub-second is a design target for declared workload and network conditions. Derive the budget per stage including admission, signal distribution, state apply, worker scheduling and effect stop. During partitions distinguish a freshness deadline from a propagation target. No receiver can promise immediate action on a change it has never observed while relying on older state.

### Worked example — end Ada's active export session

1. Disable T1 membership and advance its epoch atomically with a durable event. From this commit stop new internal tokens under the disabled membership.
2. Propagate the change to gateways, APIs, workers and connection managers. Each records the applied version and invalidates relevant caches and subscriptions.
3. Submit a request with the old unexpired JWT and attempt to release an already staged R7 file. The API and destination fence reject epoch 17 when 18 is required. No new disclosure occurs through those controlled paths.
4. Drop a notification for one receiver. Verify reconciliation or lease expiry closes that path in the declared interval. Restore from an older snapshot and require catch-up before returning to service.

| Variation | Expected result |
| --- | --- |
| Duplicate revocation | Same effective state, no epoch rollback |
| Out-of-order earlier enablement | Ignored or reconciled against current state |
| Gateway knows earlier state while destination is current | Destination denies release |
| Subscriber disconnected during revocation | Reconnect performs fresh validation and denies stale session |
| Link or file previously delivered outside the gate | Record residual exposure and handle it under the applicable incident process |

> **Anti-patterns.** Logging out only the browser, allowing indefinite introspection caches, validating a WebSocket once at connect, assuming signal delivery is ordered and complete, and describing short-lived JWTs as instant revocation conceal the real stop time.

[Continue to Module 9](../09-governance/README.md)
