---
title: "Lab 6 — Zero-Trust Microservices, mTLS & On-Behalf-Of Agents"
asd_ste_reference: "Issue 9 (January 2025), consulted 2026-12-18 for plain-language guidance"
---

# Lab 6 — Zero-Trust Microservices, mTLS & On-Behalf-Of Agents

[Lab index](README.md) · [Token exchange](../05-federation/README.md) · [Agent mesh blueprint](../10-capstones/README.md)

## 1. Goal

Build a worker that acts on behalf of a user while preserving its own identity. The effective permission set is user authority intersected with agent authority, the task grant, and tool policy. Bind the issued credential to its intended service and sender, then require live evidence for each batch effect.

## 2. Scenario and threat model

Ada authorizes a batch of record exports. The agent can process some records that Ada cannot read, and vice versa. An untrusted task planner can propose arbitrary parameters. During a batch, an ethical wall or departure can invalidate the initiating authority. The tool must stop new effects after its authoritative release fence advances, even when an older credential has not expired. A prior delivered item remains a completed effect.

## 3. Design and build requirements

```text
Workload attestation -> agent certificate -> mTLS to issuer and tool
User session -> restricted subject evidence -> token exchange
                 -> scoped token (sub + act + aud + cnf)
Worker item -> tool PEP -> fresh task and grant fence -> destination effect
```

1. Provision lab service certificates from a dedicated CA or use a local SPIRE environment. Configure client authentication on the issuer and tool and validate the precise peer identity. With a client cert, compute the SHA-256 thumbprint over the DER certificate verified at the transport boundary. Rotate certificates and reissue bound tokens as needed. Do not accept proof of peer identity through a caller-controlled header. [SPIRE Concepts](https://spiffe.io/docs/latest/spire-about/spire-concepts/), [RFC 8705](https://www.rfc-editor.org/rfc/rfc8705.html)
2. Use [schema.sql](../../../playground/iam/labs/06-obo/schema.sql) for task intent, ordered operations and effect receipts. Keep authoritative job input immutable and scope by tenant, user, worker, action, exact record and destination.
3. Give the issuer a trusted subject evidence path. Resolve the browser's opaque session at the edge, then provide narrowly scoped subject evidence the AS accepts. Keep browser cookies out of worker jobs. On the AS token endpoint, accept RFC 8693 grant type, subject token type and token, requested resource and scope after authenticating the worker. Resolve requested operations from registered task state and intersect all three sets. Sign a short-lived internal token with the claims output modeled by [worker.mjs](../../../playground/iam/labs/06-obo/worker.mjs). [RFC 8693](https://www.rfc-editor.org/rfc/rfc8693.html)
4. At the tool, validate signature, issuer, type, time and audience. Verify certificate confirmation and the immediate actor before evaluating the batch. Do not treat a serialized object with the expected claim names as a verified token. The reference works on claims and peer facts after those checks.
5. Implement the commit adapter as a transaction that verifies active subject membership, worker permission, task, current wall state and epoch, then inserts a unique receipt or outbox. If publication is separate, recheck at destination release with the same fence and deduplicate by task item. Fan out cancellation as a performance hint. The live check is the correctness boundary.

## 4. Design problem

A design authorizes the whole batch on the first item and records only the worker service in audit. Identify which authority is missing from the record, and which decision premise can become stale while the worker is still executing. State where and with which object version a new check should occur.

## 5. Verification cases

Run `node playground/iam/labs/06-obo/check.mjs`. It verifies scope intersection, denial for a disabled user or empty worker rights, rejection of a mismatched peer, and a batch that stops after the first item when the conflict becomes active. An incremented epoch and expiration also block the remaining effect.

For integration, issue a real certificate-bound token, verify it with the expected peer, and check that the service rejects a different synthetic peer. Insert a test barrier between two items, revoke Ada in the authority and release the barrier. Check that the worker produces no receipt for the second item. Check that the destination receives no output for that item. Repeat with a held packet or disconnected event subscriber and with a worker retry after a lost acknowledgement. CA, TLS, issuer and database integrations remain unexecuted here.

## 6. Reference solution and hardening checks

- Bind transport peer to token confirmation, and keep actor and subject distinct in audit and policy.
- Use exact operation scope and active task state. Reject amplification by delegation and deny if live facts are unavailable where a fresh decision is required.
- Recheck at effect, not merely at exchange or batch startup. Coordinate cancellation and publication at an authoritative boundary.
- Separate issuer signing keys, workload keys and user credentials. Rehearse trust-bundle rotation and queue replay with deduplicated receipts.
